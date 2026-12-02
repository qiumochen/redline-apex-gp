// Title screen (circuit and car pickers drawn from live game data), pause overlay and the
// results card shown after the chequered flag.

import { drawCarPreview } from './carArt.js';
import { CAR_MODELS } from './cars.js';
import { formatRaceTime, ordinal } from './mathx.js';
import { getTrack } from './race.js';
import { THEMES } from './scenery.js';
import { TRACKS } from './tracks.js';

const $ = (id) => document.getElementById(id);

function drawTrackThumb(canvas, track) {
  const ctx = canvas.getContext('2d');
  const theme = THEMES[track.theme];
  const { width: w, height: h } = canvas;
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, theme.ground);
  g.addColorStop(1, theme.night ? '#0b1020' : theme.water);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const b = track.bounds;
  const pad = 12;
  const s = Math.min((w - pad * 2) / (b.maxX - b.minX), (h - pad * 2) / (b.maxY - b.minY));
  const ox = (w - (b.maxX - b.minX) * s) / 2;
  const oy = (h - (b.maxY - b.minY) * s) / 2;
  ctx.beginPath();
  for (let i = 0; i <= track.count; i += 3) {
    const k = i % track.count;
    const x = ox + (track.xs[k] - b.minX) * s;
    const y = oy + (track.ys[k] - b.minY) * s;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.strokeStyle = theme.curbGlow ? '#f472b6' : '#ffffff';
  ctx.lineWidth = 4;
  ctx.stroke();
  const sx = ox + (track.xs[0] - b.minX) * s;
  const sy = oy + (track.ys[0] - b.minY) * s;
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(sx, sy, 4, 0, Math.PI * 2);
  ctx.fill();
}

function statBars(stats) {
  return ['speed', 'grip', 'accel', 'drift']
    .map((k) => `<div class="stat"><span>${k.toUpperCase()}</span><i style="--v:${stats[k] / 5}"></i></div>`)
    .join('');
}

export class GameUi {
  constructor(app) {
    this.app = app;
    this.title = $('title-screen');
    this.results = $('results-screen');
    this.pause = $('pause-screen');
    this.buildTrackCards();
    this.buildCarCards();
    $('start-race').addEventListener('click', () => app.startRace());
    $('btn-retry').addEventListener('click', () => app.startRace());
    $('btn-next').addEventListener('click', () => app.nextTrack());
    $('btn-menu').addEventListener('click', () => app.showMenu());
    $('btn-resume').addEventListener('click', () => app.togglePause());
    $('btn-quit').addEventListener('click', () => app.showMenu());
  }

  buildTrackCards() {
    const list = $('track-list');
    list.innerHTML = '';
    for (const def of TRACKS) {
      const card = document.createElement('button');
      card.className = 'card track-card';
      card.dataset.id = def.id;
      card.innerHTML = `<canvas width="220" height="104"></canvas><b>${def.name}</b><small>${def.tagline}</small>`;
      drawTrackThumb(card.querySelector('canvas'), getTrack(def.id));
      card.addEventListener('click', () => {
        this.app.selectTrack(def.id);
        this.refreshSelection();
      });
      list.appendChild(card);
    }
  }

  buildCarCards() {
    const list = $('car-list');
    list.innerHTML = '';
    for (const model of CAR_MODELS) {
      const card = document.createElement('button');
      card.className = 'card car-card';
      card.dataset.id = model.id;
      card.innerHTML = `<canvas width="200" height="86"></canvas><b>${model.name}</b><small>${model.blurb}</small><div class="stats">${statBars(model.stats)}</div>`;
      drawCarPreview(card.querySelector('canvas'), model);
      card.addEventListener('click', () => {
        this.app.selectCar(model.id);
        this.refreshSelection();
      });
      list.appendChild(card);
    }
  }

  refreshSelection() {
    for (const el of document.querySelectorAll('.track-card')) el.classList.toggle('selected', el.dataset.id === this.app.trackId);
    for (const el of document.querySelectorAll('.car-card')) el.classList.toggle('selected', el.dataset.id === this.app.carId);
  }

  showTitle() {
    this.refreshSelection();
    this.title.classList.remove('hidden');
    this.results.classList.add('hidden');
    this.pause.classList.add('hidden');
  }

  hideAll() {
    this.title.classList.add('hidden');
    this.results.classList.add('hidden');
    this.pause.classList.add('hidden');
  }

  setPaused(paused) {
    this.pause.classList.toggle('hidden', !paused);
  }

  /** Fills and shows the results card from the finished race. */
  showResults(race, rows) {
    const p = race.player;
    const title = $('result-title');
    title.textContent = `${ordinal(p.place)} PLACE`;
    title.dataset.place = String(p.place);
    $('result-kicker').textContent = `${race.track.name.toUpperCase()} · CHEQUERED FLAG`;
    const best = Number.isFinite(p.bestLap) ? formatRaceTime(p.bestLap) : '—';
    const record = race.fastestLapCar === p ? '<em>FASTEST LAP</em>' : '';
    $('result-stats').innerHTML =
      `<div><span>TOTAL</span><b>${formatRaceTime(p.finishTime)}</b></div>` +
      `<div><span>BEST LAP</span><b>${best}</b>${record}</div>` +
      `<div><span>CAR</span><b>${p.model.name}</b></div>`;
    $('result-laps').innerHTML = p.lapTimes
      .slice(0, race.laps)
      .map((t, i) => `<div class="${t === p.bestLap ? 'best' : ''}"><span>LAP ${i + 1}</span><b>${formatRaceTime(t)}</b></div>`)
      .join('');
    $('result-table').innerHTML = rows
      .map((r) => {
        const time = r.total != null ? formatRaceTime(r.total) : `+${r.gap.toFixed(3)}`;
        return `<tr class="${r.isPlayer ? 'me' : ''}"><td>${r.place}</td><td><i style="background:${r.color}"></i>${r.name}</td><td>${r.car}</td><td>${time}</td></tr>`;
      })
      .join('');
    this.results.classList.remove('hidden');
  }
}
