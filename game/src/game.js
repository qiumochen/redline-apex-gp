// Redline Apex GP — application entry: owns the canvas, the race, the camera and the
// effects; runs a fixed-step simulation under a requestAnimationFrame render loop; switches
// between the title screen (with a live attract-mode race behind it), racing, pause and results.

import { AudioEngine } from './audio.js';
import { ChaseCamera } from './camera.js';
import { Hud } from './hud.js';
import { InputController } from './input.js';
import { ParticleSystem } from './particles.js';
import { PHYSICS_STEP } from './physics.js';
import { createRace, raceResults, stepRace } from './race.js';
import { createRng } from './random.js';
import { Renderer } from './renderer.js';
import { buildScenery } from './scenery.js';
import { stageShot } from './shots.js';
import { TRACKS } from './tracks.js';
import { GameUi } from './ui.js';

const sceneryCache = new Map();

function sceneryFor(track) {
  if (!sceneryCache.has(track.id)) sceneryCache.set(track.id, buildScenery(track));
  return sceneryCache.get(track.id);
}

class RacingApp {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.hud = new Hud();
    this.camera = new ChaseCamera();
    this.input = new InputController(canvas);
    this.audio = new AudioEngine();
    this.particles = new ParticleSystem(createRng(99));
    const params = new URLSearchParams(window.location.search);
    this.trackId = TRACKS.some((t) => t.id === params.get('track')) ? params.get('track') : 'solara';
    this.carId = params.get('car') || 'kestrel';
    this.mode = 'menu';
    this.paused = false;
    this.frozen = false;
    this.muted = false;
    this.accumulator = 0;
    this.ui = new GameUi(this);
    this.bindKeys();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    const shot = params.get('shot');
    if (!(shot && stageShot(this, shot, Number(params.get('seed')) || 1))) this.showMenu();
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  resize() {
    const dpr = this.frozen ? 1 : Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.resize(w, h, dpr);
    this.hud.resize(w, h);
    this.camera.resize(w, h);
  }

  bindKeys() {
    const input = this.input;
    input.onPress('KeyR', () => {
      if (this.mode === 'race' || this.mode === 'results') this.startRace();
    });
    input.onPress('KeyM', () => {
      this.audio.unlock();
      this.muted = this.audio.toggleMute();
    });
    input.onPress('Escape', () => this.togglePause());
    input.onPress('KeyP', () => this.togglePause());
    input.onPress('Enter', () => {
      if (this.mode === 'menu') this.startRace();
      else if (this.mode === 'results') this.nextTrack();
    });
    input.onPress('PointerDown', () => this.audio.unlock());
  }

  selectTrack(id) {
    this.trackId = id;
    this.startAttract();
  }

  selectCar(id) {
    this.carId = id;
  }

  /** Makes `race` current: scenery, effects and camera follow it. */
  loadRace(race) {
    this.race = race;
    this.scenery = sceneryFor(race.track);
    this.particles.clear();
    this.particles.setTheme(this.scenery.theme);
    this.accumulator = 0;
    this.camera.snapTo(this.focusCar(), 0.92);
  }

  startAttract() {
    const race = createRace({ trackId: this.trackId, carId: this.carId, seed: 3, attract: true });
    race.time = race.goTime - 0.05;
    this.loadRace(race);
  }

  showMenu() {
    this.mode = 'menu';
    this.paused = false;
    this.startAttract();
    this.ui.showTitle();
    this.audio.update(null);
  }

  startRace() {
    this.audio.unlock();
    this.ui.hideAll();
    this.mode = 'race';
    this.paused = false;
    this.loadRace(createRace({ trackId: this.trackId, carId: this.carId, seed: (Date.now() & 0xffff) || 1 }));
  }

  nextTrack() {
    const i = TRACKS.findIndex((t) => t.id === this.trackId);
    this.trackId = TRACKS[(i + 1) % TRACKS.length].id;
    this.startRace();
  }

  togglePause() {
    if (this.mode !== 'race') return;
    this.paused = !this.paused;
    this.ui.setPaused(this.paused);
    if (this.paused) this.audio.update(null);
  }

  focusCar() {
    return this.race.attract ? this.race.order[0] : this.race.player;
  }

  /** Feeds one physics step's events to particles, sound and camera shake. */
  consumeEvents(race, withAudio = true) {
    const events = race.events;
    this.particles.handleEvents(events, race.time);
    this.particles.emitCarEffects(race.cars);
    const player = race.attract ? null : race.player;
    if (withAudio && player) this.audio.handleEvents(events, player);
    if (player) {
      for (const e of events) {
        if (e.type === 'scrape' && e.car === player) this.camera.addShake(Math.min(0.45, e.impact / 700 + 0.01));
        else if (e.type === 'contact' && (e.a === player || e.b === player)) this.camera.addShake(Math.min(0.4, e.impact / 500));
        else if (e.type === 'curb' && e.car === player) this.camera.addShake(e.sliding ? 0.02 : 0.006);
      }
    }
    events.length = 0;
  }

  simulate(dt) {
    const race = this.race;
    this.accumulator += dt;
    const controls = this.mode === 'race' ? this.input.read() : null;
    let steps = 0;
    while (this.accumulator >= PHYSICS_STEP && steps < 8) {
      stepRace(race, controls);
      this.consumeEvents(race, this.mode === 'race' || this.mode === 'results');
      this.accumulator -= PHYSICS_STEP;
      steps++;
    }
    if (steps >= 8) this.accumulator = 0;
    this.particles.update(dt);
    if (this.mode === 'results') this.camera.holdOnFinish(race.track, dt);
    else this.camera.follow(this.focusCar(), dt);
    this.audio.update(this.mode === 'race' || this.mode === 'results' ? race.player : null);
    if (race.attract && race.order[0].lap > race.laps) this.startAttract();
    if (this.mode === 'race' && race.phase === 'finished' && race.time - race.playerFinishedAt > 0.5) this.finishRace();
  }

  finishRace() {
    this.mode = 'results';
    this.showResultsNow(raceResults(this.race));
    this.particles.emitConfetti(this.camera.width, this.camera.height, 170);
  }

  showResultsNow(rows) {
    this.ui.showResults(this.race, rows);
  }

  markShotReady(name) {
    this.draw();
    document.body.dataset.shot = name;
    requestAnimationFrame(() => requestAnimationFrame(() => (document.body.dataset.ready = '1')));
  }

  frame(t) {
    const dt = Math.min(0.05, Math.max(0, (t - this.last) / 1000));
    this.last = t;
    if (!this.frozen && !this.paused) this.simulate(dt);
    this.draw();
    requestAnimationFrame((n) => this.frame(n));
  }

  draw() {
    const race = this.race;
    const ctx = this.renderer.ctx;
    this.renderer.render(race, this.camera, this.particles, this.scenery, race.time);
    ctx.setTransform(this.renderer.dpr, 0, 0, this.renderer.dpr, 0, 0);
    const results = this.mode === 'results' || (this.mode === 'shot' && race.player.finished);
    if (this.mode !== 'menu') this.hud.draw(ctx, race, { muted: this.muted, results, showHelp: race.phase === 'countdown' || this.mode === 'shot' });
    else this.hud.draw(ctx, race, {});
    this.particles.drawConfetti(ctx, this.camera.height);
  }
}

window.redlineApexGp = new RacingApp(document.getElementById('game-canvas'));
