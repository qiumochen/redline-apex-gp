// Procedural WebAudio sound: an engine that follows rpm and throttle, tyre squeal from slip,
// wind with speed, gear-change pops, barrier scrapes, contact thumps, start beeps and a finish
// fanfare. Nothing is loaded; every sound is synthesised. Starts on the first user gesture.

import { clamp } from './mathx.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastScrape = 0;
    this.lastThump = 0;
  }

  /** Creates the audio graph; must run inside a user gesture. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.7;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      data[i] = (seed / 0x7fffffff) * 2 - 1;
    }

    // engine: two detuned oscillators through a throttle-driven low-pass
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.Q.value = 4;
    this.oscA = ctx.createOscillator();
    this.oscA.type = 'sawtooth';
    this.oscB = ctx.createOscillator();
    this.oscB.type = 'square';
    const mixB = ctx.createGain();
    mixB.gain.value = 0.45;
    this.oscA.connect(this.engineFilter);
    this.oscB.connect(mixB).connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.oscA.start();
    this.oscB.start();

    this.skidGain = this.loopNoise('bandpass', 1100, 1.4);
    this.windGain = this.loopNoise('lowpass', 420, 0.7);
  }

  loopNoise(type, freq, q) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    return gain;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.7, this.ctx.currentTime, 0.05);
    return this.muted;
  }

  /** Continuous sounds from the player's car; pass null to silence (menus). */
  update(car) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (!car) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.1);
      this.skidGain.gain.setTargetAtTime(0, t, 0.1);
      this.windGain.gain.setTargetAtTime(0, t, 0.1);
      return;
    }
    const rpm = clamp(car.rpm, 800, 9000);
    const f = 34 + (rpm / 9000) * 200;
    this.oscA.frequency.setTargetAtTime(f, t, 0.03);
    this.oscB.frequency.setTargetAtTime(f * 0.5 + 1.5, t, 0.03);
    this.engineFilter.frequency.setTargetAtTime(380 + car.throttle * 1900 + rpm * 0.12, t, 0.05);
    this.engineGain.gain.setTargetAtTime(0.05 + car.throttle * 0.07 + (car.boostTime > 0 ? 0.03 : 0), t, 0.05);
    const slip = clamp(Math.abs(car.lateralSpeed) / 260 + (car.drifting ? 0.35 : 0), 0, 1);
    this.skidGain.gain.setTargetAtTime(slip > 0.25 ? slip * 0.16 : 0, t, 0.04);
    const speed = Math.hypot(car.vx, car.vy);
    this.windGain.gain.setTargetAtTime(clamp(speed / 900, 0, 1) * 0.12, t, 0.1);
  }

  burst(type, freq, duration, volume, q = 1) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t, Math.random() * 1.5);
    src.stop(t + duration + 0.05);
  }

  tone(freq, duration, volume, type = 'square', when = 0) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    const t = ctx.currentTime + when;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  /** One-shot sounds for race events near the player. */
  handleEvents(events, player) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    for (const e of events) {
      if (e.type === 'light') this.tone(440, 0.22, 0.18, 'square');
      else if (e.type === 'go') this.tone(880, 0.6, 0.22, 'square');
      else if (e.type === 'shift' && e.car === player) {
        this.burst('bandpass', 260, 0.12, 0.5, 2);
        this.tone(70, 0.1, 0.25, 'sine');
      } else if (e.type === 'scrape' && (e.car === player) && now - this.lastScrape > 0.07) {
        this.lastScrape = now;
        this.burst('highpass', 2400, 0.16, clamp(0.08 + e.impact / 600, 0.08, 0.6), 0.7);
      } else if (e.type === 'contact' && (e.a === player || e.b === player) && now - this.lastThump > 0.12) {
        this.lastThump = now;
        this.burst('lowpass', 180, 0.2, clamp(e.impact / 200, 0.1, 0.8), 1);
        this.burst('highpass', 3000, 0.1, 0.2, 0.7);
      } else if (e.type === 'boost' && e.car === player) {
        this.burst('bandpass', 700, 0.5, 0.35, 0.6);
        this.tone(220, 0.18, 0.12, 'sawtooth');
      } else if (e.type === 'finish' && e.car === player) {
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.35, 0.18, 'triangle', i * 0.13));
      }
    }
  }
}
