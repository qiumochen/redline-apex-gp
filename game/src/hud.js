// Heads-up display, kept to the screen corners so the road stays clear:
// top-left LAP / POS / TIME with a timing tower, top-right minimap, bottom-right speedometer
// with gear, revs and drift-boost meter, top-centre start lights and short race messages.

import { formatRaceTime } from './mathx.js';
import { gapsToLeader, LIGHT_COUNT } from './race.js';
import { KMH_PER_UNIT } from './tracks.js';

const FONT = '"Avenir Next Condensed", "Arial Narrow", "Roboto Condensed", "Segoe UI", Arial, sans-serif';
const MONO = '"SF Mono", "Menlo", "Consolas", "Roboto Mono", monospace';

function panel(ctx, x, y, w, h, r = 12, alpha = 0.62) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = `rgba(8,12,24,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = '#fff', align = 'left', weight = 800, italic = true, font = FONT) {
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

/** Builds a minimap outline scaled to fit a box (cached on the track). */
function minimapShape(track, w, h, pad) {
  const key = `${w}x${h}`;
  if (track.minimapKey === key) return track.minimap;
  const b = track.bounds;
  const sx = (w - pad * 2) / (b.maxX - b.minX);
  const sy = (h - pad * 2) / (b.maxY - b.minY);
  const s = Math.min(sx, sy);
  const ox = pad + (w - pad * 2 - (b.maxX - b.minX) * s) / 2;
  const oy = pad + (h - pad * 2 - (b.maxY - b.minY) * s) / 2;
  const map = (x, y) => [ox + (x - b.minX) * s, oy + (y - b.minY) * s];
  const path = new Path2D();
  for (let i = 0; i <= track.count; i += 4) {
    const [x, y] = map(track.xs[i % track.count], track.ys[i % track.count]);
    i ? path.lineTo(x, y) : path.moveTo(x, y);
  }
  path.closePath();
  track.minimap = { path, map };
  track.minimapKey = key;
  return track.minimap;
}

export class Hud {
  constructor() {
    this.width = 1280;
    this.height = 800;
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
  }

  /** Draws the whole HUD for the current race state in screen pixels. */
  draw(ctx, race, opts = {}) {
    const ui = Math.min(this.width / 1280, this.height / 800);
    ctx.save();
    ctx.scale(ui, ui);
    const W = this.width / ui;
    const H = this.height / ui;
    ctx.textBaseline = 'alphabetic';
    if (race.attract) {
      this.drawMinimap(ctx, race, W);
      ctx.restore();
      return;
    }
    this.drawRaceStatus(ctx, race);
    if (opts.results) {
      ctx.restore();
      return;
    }
    this.drawTimingTower(ctx, race);
    this.drawMinimap(ctx, race, W);
    this.drawSpeedometer(ctx, race.player, W, H);
    this.drawStartLights(ctx, race, W);
    this.drawMessages(ctx, race, W);
    if (race.phase === 'countdown' || race.time - race.goTime < 2.5) this.drawInfoStrip(ctx, race, H, opts);
    if (race.player.wrongWay > 1.2) {
      panel(ctx, W / 2 - 150, H * 0.3, 300, 64, 14, 0.75);
      text(ctx, 'WRONG WAY', W / 2, H * 0.3 + 45, 40, '#f87171', 'center', 900);
    }
    if (opts.muted) text(ctx, '🔇 MUTED (M)', 24, H - 24, 16, 'rgba(255,255,255,0.75)', 'left', 700, false);
    ctx.restore();
  }

  drawRaceStatus(ctx, race) {
    const p = race.player;
    const x = 18;
    const y = 18;
    panel(ctx, x, y, 300, 128, 14);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.roundRect(x, y, 7, 128, [14, 0, 0, 14]);
    ctx.fill();
    const lap = Math.min(race.laps, Math.max(1, p.lap));
    text(ctx, 'LAP', x + 24, y + 30, 17, '#94a3b8', 'left', 800);
    text(ctx, `${lap}`, x + 24, y + 78, 52, '#ffffff', 'left', 900);
    text(ctx, `/${race.laps}`, x + 24 + (lap >= 10 ? 56 : 30), y + 78, 30, '#cbd5e1', 'left', 800);
    text(ctx, 'POS', x + 150, y + 30, 17, '#94a3b8', 'left', 800);
    text(ctx, `${p.place}`, x + 150, y + 78, 52, p.place === 1 ? '#facc15' : '#ffffff', 'left', 900);
    text(ctx, `/${race.cars.length}`, x + 180, y + 78, 30, '#cbd5e1', 'left', 800);
    const elapsed = race.phase === 'countdown' ? 0 : p.finished ? p.finishTime : race.time - race.goTime;
    text(ctx, 'TIME', x + 24, y + 110, 14, '#94a3b8', 'left', 800);
    text(ctx, formatRaceTime(elapsed), x + 64, y + 111, 19, '#ffffff', 'left', 700, false, MONO);
    text(ctx, 'BEST', x + 170, y + 110, 14, '#94a3b8', 'left', 800);
    text(ctx, Number.isFinite(p.bestLap) ? formatRaceTime(p.bestLap) : '-:--.---', x + 208, y + 111, 15, '#c084fc', 'left', 700, false, MONO);
  }

  drawTimingTower(ctx, race) {
    const x = 18;
    let y = 156;
    const gaps = gapsToLeader(race);
    panel(ctx, x, y, 176, race.order.length * 25 + 10, 10, 0.5);
    y += 5;
    for (const [i, car] of race.order.entries()) {
      const me = car.isPlayer;
      if (me) {
        ctx.fillStyle = 'rgba(239,68,68,0.85)';
        ctx.fillRect(x + 3, y + 1, 170, 23);
      }
      text(ctx, String(car.place), x + 16, y + 18, 15, me ? '#fff' : '#e2e8f0', 'center', 900);
      ctx.fillStyle = car.livery.body;
      ctx.fillRect(x + 28, y + 5, 4, 15);
      text(ctx, car.tag, x + 40, y + 18, 15, '#ffffff', 'left', 800, false);
      const gap = i === 0 ? 'LEADER' : `+${Math.min(99.9, gaps[i]).toFixed(1)}`;
      text(ctx, gap, x + 166, y + 18, 13, me ? '#fff' : '#94a3b8', 'right', 700, false, MONO);
      y += 25;
    }
  }

  drawMinimap(ctx, race, W) {
    const w = 236;
    const h = 176;
    const x = W - w - 18;
    const y = 18;
    panel(ctx, x, y, w, h, 14, 0.55);
    const { path, map } = minimapShape(race.track, w, h, 18);
    ctx.save();
    ctx.translate(x, y);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 9;
    ctx.stroke(path);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 5;
    ctx.stroke(path);
    const [sx, sy] = map(race.track.xs[0], race.track.ys[0]);
    ctx.fillStyle = '#111';
    ctx.fillRect(sx - 6, sy - 6, 12, 12);
    ctx.fillStyle = '#fff';
    ctx.fillRect(sx - 6, sy - 6, 6, 6);
    ctx.fillRect(sx, sy, 6, 6);
    const ordered = race.cars.slice().sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
    for (const car of ordered) {
      const [cx, cy] = map(car.x, car.y);
      ctx.beginPath();
      ctx.arc(cx, cy, car.isPlayer && !race.attract ? 6.5 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = car.livery.body;
      ctx.fill();
      ctx.lineWidth = car.isPlayer && !race.attract ? 2.5 : 1.5;
      ctx.strokeStyle = car.isPlayer && !race.attract ? '#ffffff' : 'rgba(0,0,0,0.7)';
      ctx.stroke();
    }
    ctx.restore();
    text(ctx, race.track.name.toUpperCase(), x + 12, y + h - 9, 12, 'rgba(226,232,240,0.85)', 'left', 800);
  }

  drawSpeedometer(ctx, car, W, H) {
    const r = 104;
    const cx = W - r - 28;
    const cy = H - r - 22;
    const kmh = Math.max(0, Math.round(Math.hypot(car.vx, car.vy) * KMH_PER_UNIT));
    ctx.beginPath();
    ctx.arc(cx, cy, r + 10, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8,12,24,0.66)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const start = Math.PI * 0.75;
    const sweep = Math.PI * 1.5;
    const maxKmh = 340;
    // red line zone
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(239,68,68,0.85)';
    ctx.beginPath();
    ctx.arc(cx, cy, r - 6, start + sweep * (290 / maxKmh), start + sweep);
    ctx.stroke();
    // live sweep
    ctx.strokeStyle = car.boostTime > 0 ? '#38bdf8' : '#f97316';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 6, start, start + sweep * Math.min(1, kmh / maxKmh));
    ctx.stroke();
    // ticks + labels
    for (let v = 0; v <= maxKmh; v += 20) {
      const a = start + sweep * (v / maxKmh);
      const major = v % 40 === 0;
      const r0 = r - (major ? 24 : 18);
      ctx.strokeStyle = major ? '#ffffff' : 'rgba(255,255,255,0.5)';
      ctx.lineWidth = major ? 2.5 : 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12));
      ctx.stroke();
      if (major && v % 80 === 0) text(ctx, String(v), cx + Math.cos(a) * (r - 38), cy + Math.sin(a) * (r - 38) + 5, 13, 'rgba(255,255,255,0.7)', 'center', 700, false);
    }
    // needle
    const na = start + sweep * Math.min(1.02, kmh / maxKmh);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(na) * 12, cy - Math.sin(na) * 12);
    ctx.lineTo(cx + Math.cos(na) * (r - 16), cy + Math.sin(na) * (r - 16));
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#e5e7eb';
    ctx.fill();
    // digital readout
    text(ctx, String(kmh), cx + 4, cy + 54, 46, '#ffffff', 'center', 900);
    text(ctx, 'KM/H', cx, cy + 74, 14, '#94a3b8', 'center', 800);
    // gear
    ctx.beginPath();
    // Centred above the hub, clear of every scale label (80 / 160 / 240 sit on the ring).
    ctx.roundRect(cx - 17, cy - 50, 34, 34, 7);
    ctx.fillStyle = car.shiftFlash > 0 ? '#f97316' : 'rgba(255,255,255,0.12)';
    ctx.fill();
    text(ctx, car.forwardSpeed < -5 ? 'R' : String(car.gear), cx, cy - 24, 24, '#ffffff', 'center', 900);
    // drift boost meter
    const charge = car.boostTime > 0 ? Math.min(1, car.boostTime / 1.5) : car.driftCharge;
    const bx = cx - r - 4;
    const by = cy + r - 8;
    const bw = 150;
    panel(ctx, bx - bw - 8, by - 26, bw + 8, 30, 8, 0.6);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(bx - bw, by - 12, bw - 8, 10);
    ctx.fillStyle = car.boostTime > 0 ? '#38bdf8' : '#a78bfa';
    ctx.fillRect(bx - bw, by - 12, (bw - 8) * charge, 10);
    text(ctx, car.boostTime > 0 ? 'BOOST!' : 'DRIFT', bx - bw, by - 15, 11, '#cbd5e1', 'left', 800);
  }

  drawStartLights(ctx, race, W) {
    const sinceGo = race.time - race.goTime;
    if (race.phase !== 'countdown' && sinceGo > 1.4) return;
    const green = race.phase !== 'countdown';
    const pod = 46;
    const gap = 12;
    const total = LIGHT_COUNT * pod + (LIGHT_COUNT - 1) * gap;
    const x0 = W / 2 - total / 2;
    const y0 = 26;
    panel(ctx, x0 - 14, y0 - 10, total + 28, pod + 20, 16, 0.78);
    for (let i = 0; i < LIGHT_COUNT; i++) {
      const cx = x0 + i * (pod + gap) + pod / 2;
      const cy = y0 + pod / 2;
      const lit = green || i < race.lightsOn;
      ctx.beginPath();
      ctx.arc(cx, cy, pod / 2 - 3, 0, Math.PI * 2);
      ctx.fillStyle = lit ? (green ? '#22c55e' : '#ef4444') : '#27272a';
      ctx.fill();
      if (lit) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, pod);
        g.addColorStop(0, green ? 'rgba(74,222,128,0.8)' : 'rgba(248,113,113,0.8)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - pod, cy - pod, pod * 2, pod * 2);
        ctx.restore();
      }
    }
  }

  /** Big banners (GO!, FINAL LAP) under the start lights; small callouts under the minimap. */
  drawMessages(ctx, race, W) {
    let bigY = 150;
    let smallY = 236;
    for (const m of race.messages) {
      const age = race.time - m.born;
      if (age > m.duration || age < 0) continue;
      const alpha = Math.min(1, (m.duration - age) * 3, age * 10);
      ctx.globalAlpha = alpha;
      if (m.big) {
        const size = 64;
        ctx.font = `italic 900 ${size}px ${FONT}`;
        const w = ctx.measureText(m.text).width + 48;
        panel(ctx, W / 2 - w / 2, bigY - size * 0.92, w, size * 1.22, 12, 0.55);
        text(ctx, m.text, W / 2, bigY, size, m.color, 'center', 900);
        bigY += size * 1.35;
      } else {
        const size = 24;
        ctx.font = `italic 900 ${size}px ${FONT}`;
        const w = ctx.measureText(m.text).width + 30;
        panel(ctx, W - 18 - w, smallY - size, w, size * 1.4, 10, 0.62);
        text(ctx, m.text, W - 33, smallY + 1, size, m.color, 'right', 900);
        smallY += size * 1.7;
      }
      ctx.globalAlpha = 1;
    }
  }

  drawInfoStrip(ctx, race, H, opts) {
    const p = race.player;
    const label = `${race.track.name.toUpperCase()}  ·  ${race.laps} LAPS  ·  ${p.model.name.toUpperCase()}`;
    ctx.font = `italic 800 18px ${FONT}`;
    const w = ctx.measureText(label).width + 40;
    panel(ctx, 18, H - 66, w, 44, 10, 0.66);
    ctx.fillStyle = p.livery.body;
    ctx.fillRect(18, H - 66, 6, 44);
    text(ctx, label, 38, H - 37, 18, '#ffffff', 'left', 800);
    if (opts.showHelp) {
      const help = '↑/W GAS   ↓/S BRAKE   ←→/AD STEER   SPACE DRIFT   R RESTART   M MUTE   MOUSE: HOLD L-CLICK GAS, R-CLICK BRAKE, AIM TO STEER';
      ctx.font = `700 13px ${FONT}`;
      const hw = ctx.measureText(help).width + 28;
      panel(ctx, 18, H - 100, hw, 28, 14, 0.66);
      text(ctx, help, 32, H - 81, 13, 'rgba(255,255,255,0.92)', 'left', 700, false);
    }
  }
}
