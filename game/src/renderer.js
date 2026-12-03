// Frame composition: ground, sea/lake, run-off, textured asphalt, kerbs, the chequered line and
// grid boxes, skid marks, 3D barriers, shadows, cars with lights and exhaust flames, smoke and
// sparks, trackside props, then screen-space speed streaks and a vignette.

import { drawCarBody, drawCarLights, drawCarShadow, drawExhaustFlame } from './carArt.js';
import { createRng } from './random.js';
import { drawGroundLayers, drawLightPools, drawPropShadows, drawProps, visibleProps } from './scenery.js';

const P = [0, 0];

function makeNoiseCanvas(size, base, specks, seed, stripes) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  if (stripes) {
    g.fillStyle = stripes;
    g.fillRect(0, 0, size, size / 2);
  }
  const rng = createRng(seed);
  for (let i = 0; i < size * size * 0.05; i++) {
    g.fillStyle = specks[i % specks.length];
    const s = rng.range(1, 3.2);
    g.fillRect(rng.range(0, size), rng.range(0, size), s, s);
  }
  return c;
}

/** Builds a closed Path2D through the centreline shifted `offset` units to the right. */
function offsetPath(track, offset, from = 0, to = track.count, closed = true) {
  const path = new Path2D();
  for (let k = from; k <= to; k++) {
    const i = k % track.count;
    const x = track.xs[i] - track.ty[i] * offset;
    const y = track.ys[i] + track.tx[i] * offset;
    k === from ? path.moveTo(x, y) : path.lineTo(x, y);
  }
  if (closed) path.closePath();
  return path;
}

/** Contiguous [from, to] sample runs where `test(i)` holds. */
function runsWhere(track, test) {
  const runs = [];
  let start = -1;
  for (let i = 0; i <= track.count; i++) {
    const ok = i < track.count && test(i);
    if (ok && start < 0) start = i;
    if (!ok && start >= 0) {
      runs.push([start, i]);
      start = -1;
    }
  }
  return runs;
}

/** Everything about a track that never changes frame to frame. */
function buildTrackArt(ctx, track, theme) {
  const centre = offsetPath(track, 0);
  const curbRuns = runsWhere(track, (i) => track.curbs[i] !== 0);
  // Gravel traps sit on the outside of each slow corner, through the apex and exit.
  const outside = (c) => -c.direction * (track.halfWidth + track.runoff * 0.5);
  return {
    centre,
    leftEdge: offsetPath(track, -track.halfWidth + 6),
    rightEdge: offsetPath(track, track.halfWidth - 6),
    curbs: curbRuns.flatMap(([a, b]) => [offsetPath(track, -track.halfWidth - 4, a, b, false), offsetPath(track, track.halfWidth + 4, a, b, false)]),
    gravel: track.corners.map((c) => offsetPath(track, outside(c), c.apex - 30 + track.count, c.apex + 55 + track.count, false)),
    ground: ctx.createPattern(makeNoiseCanvas(256, theme.ground, theme.speckle, 11, theme.groundAlt), 'repeat'),
    asphalt: ctx.createPattern(makeNoiseCanvas(128, theme.road, ['rgba(255,255,255,0.07)', 'rgba(0,0,0,0.16)', theme.roadSpeck], 5), 'repeat'),
  };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.width = 1280;
    this.height = 800;
    this.art = null;
    this.artTrack = null;
    this.streaks = Array.from({ length: 34 }, (_, i) => {
      const rng = createRng(i * 31 + 7);
      const edge = rng.next();
      return { x: edge < 0.5 ? edge * 0.3 : 0.7 + (edge - 0.5) * 0.6, phase: rng.next(), len: rng.range(0.06, 0.16), w: rng.range(1.2, 2.4) };
    });
  }

  resize(width, height, dpr) {
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.vignette = null;
  }

  ensureArt(track, theme) {
    if (this.artTrack !== track) {
      this.art = buildTrackArt(this.ctx, track, theme);
      this.artTrack = track;
    }
    return this.art;
  }

  /** Draws one complete frame of the race world (HUD is drawn separately). */
  render(race, camera, particles, scenery, time) {
    const { ctx, dpr } = this;
    const track = race.track;
    const theme = scenery.theme;
    const art = this.ensureArt(track, theme);
    camera.update();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = theme.ground;
    ctx.fillRect(0, 0, this.width, this.height);

    camera.applyWorld(ctx, dpr);
    const R = camera.viewRadius();
    ctx.fillStyle = art.ground;
    ctx.fillRect(camera.x - R, camera.y - R, R * 2, R * 2);
    drawGroundLayers(ctx, scenery, track, time);
    drawLightPools(ctx, scenery, camera);
    this.drawSurface(ctx, track, theme, art);
    this.drawMarkings(ctx, track, theme);
    particles.drawSkids(ctx, theme.night);

    const visible = visibleProps(scenery, camera);
    drawPropShadows(ctx, scenery, visible);
    for (const car of race.cars) {
      ctx.save();
      ctx.translate(car.x + 7, car.y + 10);
      ctx.rotate(car.angle);
      drawCarShadow(ctx, car);
      ctx.restore();
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawBarriers(ctx, track, theme, camera);
    camera.applyWorld(ctx, dpr);

    const flicker = 0.5 + 0.5 * Math.sin(time * 61);
    for (const car of race.cars) {
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.rotate(car.angle);
      const launch = race.phase !== 'countdown' && time - race.goTime < 0.9 && car.forwardSpeed > 5 ? 0.9 : 0;
      const flame = Math.max(car.boostTime > 0 ? 1 : 0, car.shiftFlash * 5, launch);
      drawExhaustFlame(ctx, car, flame, flicker);
      drawCarBody(ctx, car);
      drawCarLights(ctx, car, theme.night);
      if (car.isPlayer && !race.attract) this.drawPlayerMarker(ctx, car);
      ctx.restore();
    }
    this.drawSlipstreams(ctx, race, time);
    particles.drawSmoke(ctx);
    particles.drawSparks(ctx);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawProps(ctx, camera, visible, race, theme, time);
    this.drawSpeedStreaks(ctx, race, camera, time);
    this.drawVignette(ctx, theme);
  }

  drawSurface(ctx, track, theme, art) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';
    // run-off band and gravel traps at slow corners
    ctx.strokeStyle = theme.verge;
    ctx.lineWidth = track.wallDistance * 2;
    ctx.stroke(art.centre);
    ctx.strokeStyle = theme.gravel;
    ctx.lineWidth = track.runoff - 6;
    ctx.lineCap = 'round';
    for (const g of art.gravel) ctx.stroke(g);
    ctx.lineCap = 'butt';
    // asphalt with a darker shoulder
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = track.halfWidth * 2 + 10;
    ctx.stroke(art.centre);
    ctx.strokeStyle = art.asphalt;
    ctx.lineWidth = track.halfWidth * 2;
    ctx.stroke(art.centre);
    // rubbered-in racing line
    const line = new Path2D();
    const { lineX, lineY } = track.speedProfile;
    for (let i = 0; i <= track.count; i += 2) {
      const k = i % track.count;
      i ? line.lineTo(lineX[k], lineY[k]) : line.moveTo(lineX[k], lineY[k]);
    }
    ctx.strokeStyle = theme.night ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.1)';
    ctx.lineWidth = 34;
    ctx.stroke(line);
    // white edge lines
    ctx.strokeStyle = theme.roadLine;
    ctx.lineWidth = 3.5;
    ctx.stroke(art.leftEdge);
    ctx.stroke(art.rightEdge);
    // kerbs: red/white blocks (glowing on the night circuit)
    ctx.lineWidth = 14;
    if (theme.curbGlow) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(255,45,111,0.28)';
      ctx.lineWidth = 34;
      for (const c of art.curbs) ctx.stroke(c);
      ctx.restore();
      ctx.lineWidth = 14;
    }
    ctx.strokeStyle = theme.curbB;
    for (const c of art.curbs) ctx.stroke(c);
    ctx.strokeStyle = theme.curbA;
    ctx.setLineDash([22, 22]);
    for (const c of art.curbs) ctx.stroke(c);
    ctx.setLineDash([]);
  }

  /** Chequered start/finish band, grid boxes and painted braking stripes. */
  drawMarkings(ctx, track, theme) {
    const i = 0;
    const tx = track.tx[i];
    const ty = track.ty[i];
    const nx = -ty;
    const ny = tx;
    const cx = track.xs[i];
    const cy = track.ys[i];
    const cells = 14;
    const cell = (track.halfWidth * 2) / cells;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < cells; c++) {
        const lat = -track.halfWidth + c * cell;
        const lon = (r - 1.5) * cell;
        ctx.fillStyle = (r + c) % 2 ? '#111111' : '#fbfbfb';
        ctx.beginPath();
        ctx.moveTo(cx + nx * lat + tx * lon, cy + ny * lat + ty * lon);
        ctx.lineTo(cx + nx * (lat + cell) + tx * lon, cy + ny * (lat + cell) + ty * lon);
        ctx.lineTo(cx + nx * (lat + cell) + tx * (lon + cell), cy + ny * (lat + cell) + ty * (lon + cell));
        ctx.lineTo(cx + nx * lat + tx * (lon + cell), cy + ny * lat + ty * (lon + cell));
        ctx.closePath();
        ctx.fill();
      }
    }
    // grid slots
    ctx.strokeStyle = theme.roadLine;
    ctx.lineWidth = 3;
    ctx.fillStyle = theme.roadLine;
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    track.grid.forEach((g, slot) => {
      const c = Math.cos(g.angle);
      const s = Math.sin(g.angle);
      const fx = g.x + c * 36;
      const fy = g.y + s * 36;
      ctx.beginPath();
      ctx.moveTo(fx - s * -20 - c * 12, fy + c * -20 - s * 12);
      ctx.lineTo(fx - s * -20, fy + c * -20);
      ctx.lineTo(fx - s * 20, fy + c * 20);
      ctx.lineTo(fx - s * 20 - c * 12, fy + c * 20 - s * 12);
      ctx.stroke();
      ctx.save();
      ctx.translate(g.x - c * 44, g.y - s * 44);
      ctx.rotate(g.angle + Math.PI / 2);
      ctx.fillText(String(slot + 1), 0, 0);
      ctx.restore();
    });
  }

  /** 3D barriers along both edges: armco, neon-lit concrete or snow banks. */
  drawBarriers(ctx, track, theme, camera) {
    const R = camera.viewRadius() + 60;
    const R2 = R * R;
    const height = theme.night ? 22 : 16;
    const n = track.count;
    const step = 2;
    for (const side of [-1, 1]) {
      const off = side * (track.wallDistance + 3);
      let run = [];
      const flush = () => {
        if (run.length < 2) {
          run = [];
          return;
        }
        const base = run.map(([x, y]) => camera.project(x, y, 0, [0, 0]));
        const top = run.map(([x, y]) => camera.project(x, y, height, [0, 0]));
        ctx.fillStyle = theme.wallFace;
        ctx.beginPath();
        base.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        for (let k = top.length - 1; k >= 0; k--) ctx.lineTo(top[k][0], top[k][1]);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = theme.wallTop;
        ctx.lineWidth = Math.max(2, 5 * camera.scale);
        ctx.beginPath();
        top.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
        if (theme.night) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = 'rgba(34,211,238,0.85)';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.strokeStyle = 'rgba(34,211,238,0.22)';
          ctx.lineWidth = 9;
          ctx.stroke();
          ctx.restore();
        } else {
          // posts / stripes
          ctx.strokeStyle = theme.wallAccent;
          ctx.lineWidth = Math.max(1.5, 3 * camera.scale);
          ctx.beginPath();
          for (let k = 0; k < top.length; k += 3) {
            ctx.moveTo(base[k][0], base[k][1]);
            ctx.lineTo(top[k][0], top[k][1]);
          }
          ctx.stroke();
        }
        run = [];
      };
      for (let i = 0; i <= n; i += step) {
        const k = i % n;
        const x = track.xs[k] - track.ty[k] * off;
        const y = track.ys[k] + track.tx[k] * off;
        const dx = x - camera.x;
        const dy = y - camera.y;
        if (dx * dx + dy * dy < R2) run.push([x, y]);
        else flush();
      }
      flush();
    }
  }

  /** Air streaks from the tow car's tail to the nose of the car tucked in behind it. */
  drawSlipstreams(ctx, race, time) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const car of race.cars) {
      const lead = car.draftFrom;
      if (!lead || car.draft < 0.12) continue;
      const lc = Math.cos(lead.angle);
      const ls = Math.sin(lead.angle);
      const fc = Math.cos(car.angle);
      const fs = Math.sin(car.angle);
      const tailX = lead.x - lc * lead.spec.length * 0.55;
      const tailY = lead.y - ls * lead.spec.length * 0.55;
      const noseX = car.x + fc * car.spec.length * 0.55;
      const noseY = car.y + fs * car.spec.length * 0.55;
      const a = Math.min(0.75, 0.25 + car.draft * 0.6);
      ctx.setLineDash([26, 18]);
      ctx.lineDashOffset = -time * 900;
      for (const lane of [-10, 0, 10]) {
        const ox = -ls * lane;
        const oy = lc * lane;
        const g = ctx.createLinearGradient(tailX, tailY, noseX, noseY);
        g.addColorStop(0, `rgba(255,255,255,${a})`);
        g.addColorStop(1, 'rgba(255,255,255,0.05)');
        ctx.strokeStyle = g;
        ctx.lineWidth = lane === 0 ? 3 : 2;
        ctx.beginPath();
        ctx.moveTo(tailX + ox, tailY + oy);
        ctx.quadraticCurveTo((tailX + noseX) / 2 + ox * 1.6, (tailY + noseY) / 2 + oy * 1.6, noseX + ox * 0.6, noseY + oy * 0.6);
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  drawPlayerMarker(ctx, car) {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(car.spec.length / 2 + 16, 0);
    ctx.lineTo(car.spec.length / 2 + 8, -5);
    ctx.lineTo(car.spec.length / 2 + 8, 5);
    ctx.closePath();
    ctx.fill();
  }

  /** Streaks racing down the screen edges once the car is really moving. */
  drawSpeedStreaks(ctx, race, camera, time) {
    const car = race.attract ? race.order[0] : race.player;
    const kmh = Math.hypot(car.vx, car.vy) * 0.36;
    const strength = Math.min(1, Math.max(0, (kmh - 120) / 140)) + (car.boostTime > 0 ? 0.35 : 0);
    if (strength <= 0) return;
    const { width: w, height: h } = this;
    ctx.save();
    ctx.lineCap = 'round';
    for (const s of this.streaks) {
      const y = ((s.phase + time * (1.4 + strength * 1.6)) % 1.3) - 0.15;
      const len = s.len * (0.6 + strength);
      const x = s.x * w;
      const edge = Math.abs(x - w / 2) / (w / 2);
      const pull = Math.sign(x - w / 2) * 10 * len;
      const g = ctx.createLinearGradient(0, y * h, 0, (y + len) * h);
      const a = (0.42 * strength * edge).toFixed(3);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(1, `rgba(255,255,255,${a})`);
      ctx.strokeStyle = g;
      ctx.lineWidth = s.w;
      ctx.beginPath();
      ctx.moveTo(x, y * h);
      ctx.lineTo(x + pull, (y + len) * h);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawVignette(ctx, theme) {
    const { width: w, height: h } = this;
    if (!this.vignette || this.vignetteTheme !== theme) {
      const g = ctx.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.35, w / 2, h * 0.55, Math.hypot(w, h) * 0.62);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, theme.night ? 'rgba(0,0,10,0.62)' : 'rgba(0,10,30,0.34)');
      this.vignette = g;
      this.vignetteTheme = theme;
    }
    ctx.fillStyle = this.vignette;
    ctx.fillRect(0, 0, w, h);
  }
}
