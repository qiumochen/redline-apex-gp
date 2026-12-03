// Trackside world for each theme: palettes, deterministic prop placement (trees, villas,
// containers, chalets, grandstands, bridges, braking boards, chevrons) and their 2.5D drawing.
// Ground layers (sea, beach, quay, frozen lake, floodlight pools) are drawn in world space;
// props are extruded toward the viewer with the camera's height projection.

import { createRng, hashString } from './random.js';
import { distanceToCentreline, pointAt, UNITS_PER_METRE } from './tracks.js';
import { shade } from './carArt.js';

export const THEMES = {
  coast: {
    sky: '#8cc9e8',
    ground: '#8dbb55',
    groundAlt: '#82b04d',
    speckle: ['rgba(60,110,30,0.25)', 'rgba(220,230,140,0.22)'],
    verge: '#9fc463',
    gravel: '#e7d7ab',
    road: '#55585f',
    roadSpeck: 'rgba(255,255,255,0.05)',
    roadLine: '#f6f6f2',
    curbA: '#e3342f',
    curbB: '#f8f8f8',
    curbGlow: false,
    water: '#1d9bd8',
    waterDeep: '#0d5f9f',
    foam: 'rgba(240,252,255,0.85)',
    sand: '#f2dca4',
    wallFace: '#c6ccd4',
    wallTop: '#f7f9fb',
    wallAccent: '#d63a32',
    smoke: [238, 238, 240],
    dust: [214, 196, 140],
    night: false,
    shadow: 'rgba(20,40,10,0.28)',
  },
  night: {
    sky: '#060a14',
    ground: '#1b2433',
    groundAlt: '#18202d',
    speckle: ['rgba(255,255,255,0.03)', 'rgba(0,0,0,0.25)'],
    verge: '#1f2736',
    gravel: '#2a3242',
    road: '#2c313c',
    roadSpeck: 'rgba(160,190,255,0.06)',
    roadLine: '#e6ecff',
    curbA: '#ff2d6f',
    curbB: '#e9f0ff',
    curbGlow: true,
    water: '#0a1d33',
    waterDeep: '#05101e',
    foam: 'rgba(60,140,200,0.45)',
    sand: '#3a4150',
    wallFace: '#3c4455',
    wallTop: '#677186',
    wallAccent: '#22d3ee',
    smoke: [176, 190, 215],
    dust: [120, 130, 150],
    night: true,
    shadow: 'rgba(0,0,0,0.42)',
  },
  alpine: {
    sky: '#cfe3f5',
    ground: '#eef3f8',
    groundAlt: '#e6edf5',
    speckle: ['rgba(140,170,210,0.18)', 'rgba(255,255,255,0.6)'],
    verge: '#dce6f0',
    gravel: '#cfd8e2',
    road: '#5b5f68',
    roadSpeck: 'rgba(255,255,255,0.06)',
    roadLine: '#ffffff',
    curbA: '#d7263d',
    curbB: '#ffffff',
    curbGlow: false,
    water: '#a6d4ec',
    waterDeep: '#7fb7d9',
    foam: 'rgba(255,255,255,0.8)',
    sand: '#f6f9fc',
    wallFace: '#d9e4ef',
    wallTop: '#ffffff',
    wallAccent: '#8b5a2b',
    smoke: [246, 248, 252],
    dust: [250, 252, 255],
    night: false,
    shadow: 'rgba(40,70,120,0.24)',
  },
};

/** Direction shadows fall in world space (sun high in the north-west). */
export const SHADOW_DIR = [0.5, 0.74];

function insidePolygon(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ------------------------------------------------------------------ placement

/** Builds every prop and ground layer for a track, identically on every run. */
export function buildScenery(track) {
  const theme = THEMES[track.theme];
  const rng = createRng(hashString(track.id));
  const water = (track.def.water ?? []).map((poly) => poly.map(([x, y]) => [x * UNITS_PER_METRE, y * UNITS_PER_METRE]));
  const props = [];
  const blockers = [];
  const inWater = (x, y) => water.some((p) => insidePolygon(p, x, y));
  const clearOfTrack = (x, y, r, margin = 50) => distanceToCentreline(track, x, y) > track.wallDistance + margin + r;
  const clearOfProps = (x, y, r) => blockers.every((b) => Math.hypot(b.x - x, b.y - y) > b.r + r);
  const add = (prop, block = true) => {
    props.push(prop);
    if (block) blockers.push(prop);
    return prop;
  };
  const indexAt = (metres) => Math.round((metres * UNITS_PER_METRE) / track.spacing) % track.count;

  // Start/finish gantry spans the track at sample 0.
  add(makeSpan(track, 0, 'gantry'), false);

  for (const lm of track.def.landmarks ?? []) {
    if (lm.kind === 'grandstand') {
      const i = indexAt(lm.at);
      const depth = 95;
      const p = pointAt(track, i, lm.side * (track.wallDistance + lm.gap * UNITS_PER_METRE + depth / 2));
      add({ kind: 'grandstand', x: p.x, y: p.y, angle: p.angle, w: lm.length * UNITS_PER_METRE, d: depth, h: 95, side: lm.side, r: (lm.length * UNITS_PER_METRE) / 2, seed: rng.int(1, 1e6) });
    } else if (lm.kind === 'bridge') {
      add(makeSpan(track, indexAt(lm.at), 'bridge'), false);
    } else {
      const x = lm.x * UNITS_PER_METRE;
      const y = lm.y * UNITS_PER_METRE;
      if (lm.kind === 'villa') add({ kind: 'villa', x, y, angle: rng.range(-0.5, 0.5), w: rng.range(110, 150), d: rng.range(80, 110), h: rng.range(55, 80), r: 90, roof: rng.pick(['#d2693c', '#c85a32', '#e07a48']) });
      if (lm.kind === 'chalet') add({ kind: 'chalet', x, y, angle: rng.range(-0.4, 0.4), w: 120, d: 90, h: 70, r: 85 });
      if (lm.kind === 'lighthouse') add({ kind: 'lighthouse', x, y, h: 300, rr: 30, r: 40 });
      if (lm.kind === 'crane') add({ kind: 'crane', x, y, h: 330, r: 90, angle: -Math.PI / 2 });
    }
  }

  // Braking boards before slow corners and chevrons on the outside of each apex.
  for (const corner of track.corners) {
    for (const b of corner.boards) {
      const p = pointAt(track, b.index, b.side * (track.wallDistance + 34));
      add({ kind: 'board', x: p.x, y: p.y, metres: b.metres, h: 70, r: 30 }, false);
    }
    for (const k of [-14, 0, 14]) {
      const p = pointAt(track, corner.apex + k, -corner.direction * (track.wallDistance + 20));
      add({ kind: 'chevron', x: p.x, y: p.y, angle: p.angle, dir: corner.direction, h: 48, r: 26 }, false);
    }
  }

  // Theme-specific fill.
  const b = track.bounds;
  const pad = 1300;
  const scatter = (count, radius, make, wantWater = false) => {
    for (let n = 0, tries = 0; n < count && tries < count * 12; tries++) {
      const x = rng.range(b.minX - pad, b.maxX + pad);
      const y = rng.range(b.minY - pad, b.maxY + pad);
      const r = typeof radius === 'function' ? radius() : radius;
      if (inWater(x, y) !== wantWater) continue;
      if (!clearOfTrack(x, y, r)) continue;
      if (!clearOfProps(x, y, r)) continue;
      add(make(x, y, r));
      n++;
    }
  };

  // Props packed close to the barriers so the trackside always has depth.
  const alongside = (count, radius, gapMin, gapMax, make) => {
    for (let n = 0, tries = 0; n < count && tries < count * 10; tries++) {
      const r = typeof radius === 'function' ? radius() : radius;
      const side = rng.chance(0.5) ? -1 : 1;
      const p = pointAt(track, rng.int(0, track.count - 1), side * (track.wallDistance + r + rng.range(gapMin, gapMax)));
      if (inWater(p.x, p.y) || !clearOfTrack(p.x, p.y, r, gapMin) || !clearOfProps(p.x, p.y, r)) continue;
      add(make(p.x, p.y, r, p.angle));
      n++;
    }
  };

  if (track.theme === 'coast') {
    alongside(150, () => rng.range(30, 50), 40, 420, (x, y, r) => (rng.chance(0.7) ? { kind: 'umbrellaPine', x, y, r, h: rng.range(90, 130), tint: rng.range(-0.1, 0.1) } : { kind: 'cypress', x, y, r: r * 0.35, h: rng.range(120, 170), tint: rng.range(-0.1, 0.1) }));
    scatter(150, () => rng.range(34, 56), (x, y, r) => ({ kind: 'umbrellaPine', x, y, r, h: rng.range(90, 130), tint: rng.range(-0.1, 0.1) }));
    scatter(90, () => rng.range(12, 16), (x, y, r) => ({ kind: 'cypress', x, y, r, h: rng.range(120, 170), tint: rng.range(-0.1, 0.1) }));
    scatter(16, 40, (x, y, r) => ({ kind: 'boat', x, y, r, angle: rng.range(-0.4, 0.4), color: rng.pick(['#ffffff', '#f4f4f4', '#ffd8a8']) }), true);
    // Beach umbrellas along the shore.
    for (const poly of water) {
      for (let i = 0; i < poly.length - 1; i++) {
        const [ax, ay] = poly[i];
        const [bx, by] = poly[i + 1];
        const len = Math.hypot(bx - ax, by - ay);
        for (let d = 60; d < len; d += rng.range(90, 160)) {
          const t = d / len;
          const x = ax + (bx - ax) * t + rng.range(-20, 20);
          const y = ay + (by - ay) * t - rng.range(60, 140);
          if (inWater(x, y) || !clearOfTrack(x, y, 16, 20)) continue;
          add({ kind: 'parasol', x, y, r: 16, h: 30, color: rng.pick(['#ef4444', '#f59e0b', '#3b82f6', '#10b981', '#ec4899']) }, false);
        }
      }
    }
  } else if (track.theme === 'night') {
    alongside(70, 66, 60, 380, (x, y, r, angle) => ({ kind: 'container', x, y, angle, w: 125, d: 50, h: 50 * rng.int(1, 3), r, color: rng.pick(['#c2410c', '#1d4ed8', '#15803d', '#b91c1c', '#6d28d9', '#0f766e', '#ca8a04']) }));
    for (let c = 0; c < 26; c++) {
      const x0 = rng.range(b.minX - pad, b.maxX + pad);
      const y0 = rng.range(b.minY - pad, b.maxY + pad);
      const angle = rng.pick([0, Math.PI / 2]) + rng.range(-0.05, 0.05);
      const cols = rng.int(2, 5);
      const rows = rng.int(1, 3);
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          const lx = (i - cols / 2) * 135;
          const ly = (j - rows / 2) * 58;
          const x = x0 + ca * lx - sa * ly;
          const y = y0 + sa * lx + ca * ly;
          if (inWater(x, y) || !clearOfTrack(x, y, 70, 40) || !clearOfProps(x, y, 50)) continue;
          add({ kind: 'container', x, y, angle, w: 125, d: 50, h: 50 * rng.int(1, 3), r: 66, color: rng.pick(['#c2410c', '#1d4ed8', '#15803d', '#b91c1c', '#6d28d9', '#0f766e', '#ca8a04']) });
        }
      }
    }
    scatter(10, 120, (x, y, r) => ({ kind: 'warehouse', x, y, r, angle: rng.pick([0, Math.PI / 2]), w: 260, d: 170, h: 110 }));
    // Floodlight towers just beyond the barriers.
    for (let i = 0; i < track.count; i += 60) {
      const side = (i / 60) % 2 === 0 ? -1 : 1;
      const p = pointAt(track, i, side * (track.wallDistance + 46));
      if (inWater(p.x, p.y) || !clearOfProps(p.x, p.y, 20)) continue;
      add({ kind: 'floodlight', x: p.x, y: p.y, r: 20, h: 230, side, angle: p.angle }, false);
    }
    for (let i = 40; i < track.count; i += 150) {
      const p = pointAt(track, i, (track.wallDistance + 30));
      if (inWater(p.x, p.y) || !clearOfProps(p.x, p.y, 40)) continue;
      add({ kind: 'neon', x: p.x, y: p.y, angle: p.angle, r: 60, h: 80, text: rng.pick(['KUROGANE', 'NIGHT RING', 'APEX 24H', 'HARBOR 7']), color: rng.pick(['#f472b6', '#22d3ee', '#a3e635', '#fbbf24']) }, false);
    }
  } else if (track.theme === 'alpine') {
    alongside(240, () => rng.range(24, 40), 30, 400, (x, y, r) => ({ kind: 'pine', x, y, r, h: r * rng.range(3.6, 4.6), tint: rng.range(-0.12, 0.08) }));
    scatter(420, () => rng.range(24, 40), (x, y, r) => ({ kind: 'pine', x, y, r, h: r * rng.range(3.6, 4.6), tint: rng.range(-0.12, 0.08) }));
    scatter(40, () => rng.range(30, 60), (x, y, r) => ({ kind: 'rock', x, y, r, h: r * 0.8, seed: rng.int(1, 1e6) }));
  }

  return { theme, props, water };
}

/** A structure spanning the track: the start/finish gantry or a footbridge. */
function makeSpan(track, index, kind) {
  const p = pointAt(track, index, 0);
  const half = track.wallDistance + 18;
  const nx = -track.ty[p.index];
  const ny = track.tx[p.index];
  return {
    kind,
    x: p.x,
    y: p.y,
    ax: p.x - nx * half,
    ay: p.y - ny * half,
    bx: p.x + nx * half,
    by: p.y + ny * half,
    angle: p.angle,
    h: kind === 'gantry' ? 150 : 120,
    r: half,
    index: p.index,
  };
}

// ------------------------------------------------------------------ ground layers

/** Water, beach and floodlight pools; world transform must be applied. */
export function drawGroundLayers(ctx, scenery, track, time) {
  const { theme, water } = scenery;
  for (const poly of water) {
    const path = new Path2D();
    poly.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
    path.closePath();
    if (track.def.beach) {
      ctx.strokeStyle = theme.sand;
      ctx.lineWidth = track.def.beach * UNITS_PER_METRE * 2;
      ctx.lineJoin = 'round';
      ctx.stroke(path);
    } else if (theme.night) {
      ctx.strokeStyle = '#4b5563';
      ctx.lineWidth = 26;
      ctx.stroke(path);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      ctx.setLineDash([40, 30]);
      ctx.stroke(path);
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 30;
      ctx.stroke(path);
    }
    ctx.fillStyle = theme.water;
    ctx.fill(path);
    // depth bands and moving foam lines
    ctx.save();
    ctx.clip(path);
    ctx.strokeStyle = theme.waterDeep;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 900;
    ctx.stroke(path);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = theme.foam;
    ctx.lineWidth = 7;
    ctx.setLineDash([60, 46]);
    ctx.lineDashOffset = -time * 18;
    ctx.stroke(path);
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.5;
    ctx.setLineDash([24, 90]);
    ctx.lineDashOffset = time * 10;
    ctx.translate(0, 34);
    ctx.stroke(path);
    ctx.restore();
    ctx.setLineDash([]);
  }
}

/** Additive pools of light under the floodlight towers (night circuit). */
export function drawLightPools(ctx, scenery, camera) {
  if (!scenery.theme.night) return;
  const radius = camera.viewRadius() + 400;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of scenery.props) {
    if (p.kind !== 'floodlight') continue;
    if (Math.abs(p.x - camera.x) > radius || Math.abs(p.y - camera.y) > radius) continue;
    const cx = p.x + Math.cos(p.angle + (Math.PI / 2) * -p.side) * 140;
    const cy = p.y + Math.sin(p.angle + (Math.PI / 2) * -p.side) * 140;
    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 330);
    g.addColorStop(0, 'rgba(255,236,190,0.42)');
    g.addColorStop(0.5, 'rgba(255,220,160,0.17)');
    g.addColorStop(1, 'rgba(255,220,160,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 330, cy - 330, 660, 660);
  }
  ctx.restore();
}

// ------------------------------------------------------------------ shadows

function boxCorners(p) {
  const c = Math.cos(p.angle ?? 0);
  const s = Math.sin(p.angle ?? 0);
  const hw = p.w / 2;
  const hd = p.d / 2;
  return [
    [p.x + c * -hw - s * -hd, p.y + s * -hw + c * -hd],
    [p.x + c * hw - s * -hd, p.y + s * hw + c * -hd],
    [p.x + c * hw - s * hd, p.y + s * hw + c * hd],
    [p.x + c * -hw - s * hd, p.y + s * -hw + c * hd],
  ];
}

/** Ground shadows of every visible prop in one translucent fill (world transform applied). */
export function drawPropShadows(ctx, scenery, visible) {
  ctx.fillStyle = scenery.theme.shadow;
  ctx.beginPath();
  for (const p of visible) {
    const len = (p.h ?? 40) * 0.42;
    const ox = SHADOW_DIR[0] * len;
    const oy = SHADOW_DIR[1] * len;
    if (p.w && p.d) {
      const cs = boxCorners(p);
      ctx.moveTo(cs[0][0], cs[0][1]);
      for (let i = 1; i < 4; i++) ctx.lineTo(cs[i][0], cs[i][1]);
      ctx.closePath();
      ctx.moveTo(cs[0][0] + ox, cs[0][1] + oy);
      for (let i = 1; i < 4; i++) ctx.lineTo(cs[i][0] + ox, cs[i][1] + oy);
      ctx.closePath();
      for (let i = 0; i < 4; i++) {
        const a = cs[i];
        const b2 = cs[(i + 1) % 4];
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b2[0], b2[1]);
        ctx.lineTo(b2[0] + ox, b2[1] + oy);
        ctx.lineTo(a[0] + ox, a[1] + oy);
        ctx.closePath();
      }
    } else if (p.kind === 'gantry' || p.kind === 'bridge') {
      const sx = SHADOW_DIR[0] * p.h * 0.42;
      const sy = SHADOW_DIR[1] * p.h * 0.42;
      const tx = Math.cos(p.angle) * 14;
      const ty = Math.sin(p.angle) * 14;
      ctx.moveTo(p.ax + sx - tx, p.ay + sy - ty);
      ctx.lineTo(p.bx + sx - tx, p.by + sy - ty);
      ctx.lineTo(p.bx + sx + tx, p.by + sy + ty);
      ctx.lineTo(p.ax + sx + tx, p.ay + sy + ty);
      ctx.closePath();
    } else if (p.kind !== 'boat' && p.kind !== 'neon') {
      const r = p.kind === 'cypress' ? p.r * 1.1 : p.r;
      ctx.moveTo(p.x + ox * 0.8 + r, p.y + oy * 0.8);
      ctx.ellipse(p.x + ox * 0.8, p.y + oy * 0.8, r * 1.05, r * 0.9, 0.6, 0, Math.PI * 2);
    }
  }
  ctx.fill('nonzero');
}

// ------------------------------------------------------------------ 3D props

const P = [0, 0];
const Q = [0, 0];

function projected(camera, x, y, h) {
  camera.project(x, y, h, P);
  return [P[0], P[1]];
}

/** Extruded box: side faces then a lid. */
function drawBox(ctx, camera, p, top, side, h = p.h) {
  const cs = boxCorners(p);
  const base = cs.map(([x, y]) => projected(camera, x, y, 0));
  const lid = cs.map(([x, y]) => projected(camera, x, y, h));
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const ex = cs[j][0] - cs[i][0];
    const ey = cs[j][1] - cs[i][1];
    const light = (ey * -0.6 - ex * 0.8) / (Math.hypot(ex, ey) || 1);
    ctx.fillStyle = shade(side, light > 0 ? 0.08 : -0.28);
    ctx.beginPath();
    ctx.moveTo(base[i][0], base[i][1]);
    ctx.lineTo(base[j][0], base[j][1]);
    ctx.lineTo(lid[j][0], lid[j][1]);
    ctx.lineTo(lid[i][0], lid[i][1]);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = top;
  ctx.beginPath();
  ctx.moveTo(lid[0][0], lid[0][1]);
  for (let i = 1; i < 4; i++) ctx.lineTo(lid[i][0], lid[i][1]);
  ctx.closePath();
  ctx.fill();
  return lid;
}

function circleAt(ctx, camera, x, y, h, r, color) {
  camera.project(x, y, h, P);
  const k = camera.scale * (1 + h * 0.0017);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(P[0], P[1], Math.max(0.5, r * k), 0, Math.PI * 2);
  ctx.fill();
}

function drawUmbrellaPine(ctx, camera, p) {
  const base = shade('#2f6b2a', p.tint);
  circleAt(ctx, camera, p.x, p.y, p.h * 0.35, 6, '#6b4a2b');
  circleAt(ctx, camera, p.x, p.y, p.h * 0.82, p.r, shade(base, -0.25));
  circleAt(ctx, camera, p.x - p.r * 0.12, p.y - p.r * 0.12, p.h * 0.92, p.r * 0.86, base);
  circleAt(ctx, camera, p.x - p.r * 0.3, p.y - p.r * 0.3, p.h, p.r * 0.48, shade(base, 0.22));
}

function drawCypress(ctx, camera, p) {
  // Slim Mediterranean cypress: a tight cone of three rings, kept short so it doesn't over-lean.
  const base = shade('#1f4d2b', p.tint);
  const h = Math.min(p.h, 80);
  circleAt(ctx, camera, p.x, p.y, h * 0.45, p.r * 1.25, shade(base, -0.2));
  circleAt(ctx, camera, p.x - 2, p.y - 2, h * 0.75, p.r * 0.95, base);
  circleAt(ctx, camera, p.x - 4, p.y - 4, h, p.r * 0.55, shade(base, 0.25));
}

function drawPine(ctx, camera, p) {
  const base = shade('#1d4a35', p.tint);
  const tiers = 4;
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1);
    const h = p.h * (0.25 + 0.75 * t);
    const r = p.r * (1.1 - 0.82 * t);
    camera.project(p.x, p.y, h, P);
    const s = camera.scale * (1 + h * 0.0017) * r;
    ctx.fillStyle = shade(base, -0.15 + t * 0.25);
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + k * 0.4;
      const rr = i % 2 ? s * 0.68 : s;
      i ? ctx.lineTo(P[0] + Math.cos(a) * rr, P[1] + Math.sin(a) * rr) : ctx.moveTo(P[0] + Math.cos(a) * rr, P[1] + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    // snow on the sun side
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.beginPath();
    ctx.arc(P[0] - s * 0.28, P[1] - s * 0.28, s * 0.42, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRock(ctx, camera, p) {
  const rng = createRng(p.seed);
  const pts = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const rr = p.r * rng.range(0.7, 1.05);
    pts.push([p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr]);
  }
  ctx.fillStyle = '#6b7280';
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    camera.project(x, y, 0, P);
    i ? ctx.lineTo(P[0], P[1]) : ctx.moveTo(P[0], P[1]);
  });
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#9ca3af';
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    camera.project(p.x + (x - p.x) * 0.7, p.y + (y - p.y) * 0.7, p.h, P);
    i ? ctx.lineTo(P[0], P[1]) : ctx.moveTo(P[0], P[1]);
  });
  ctx.closePath();
  ctx.fill();
  circleAt(ctx, camera, p.x - p.r * 0.15, p.y - p.r * 0.15, p.h + 2, p.r * 0.38, '#f8fafc');
}

function drawVilla(ctx, camera, p) {
  drawBox(ctx, camera, p, '#f8f4ec', '#efe6d6');
  // terracotta roof inset on top
  const inset = { ...p, w: p.w * 0.84, d: p.d * 0.8 };
  const roof = boxCorners(inset).map(([x, y]) => projected(camera, x, y, p.h + 2));
  ctx.fillStyle = p.roof;
  ctx.beginPath();
  roof.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = shade(p.roof, -0.25);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = 1; k < 6; k++) {
    const t = k / 6;
    ctx.moveTo(roof[0][0] + (roof[1][0] - roof[0][0]) * t, roof[0][1] + (roof[1][1] - roof[0][1]) * t);
    ctx.lineTo(roof[3][0] + (roof[2][0] - roof[3][0]) * t, roof[3][1] + (roof[2][1] - roof[3][1]) * t);
  }
  ctx.stroke();
}

function drawChalet(ctx, camera, p) {
  drawBox(ctx, camera, p, '#ffffff', '#7c4a26');
  const ridgeA = projected(camera, p.x - Math.cos(p.angle) * p.w * 0.5, p.y - Math.sin(p.angle) * p.w * 0.5, p.h + 26);
  const ridgeB = projected(camera, p.x + Math.cos(p.angle) * p.w * 0.5, p.y + Math.sin(p.angle) * p.w * 0.5, p.h + 26);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ridgeA[0], ridgeA[1]);
  ctx.lineTo(ridgeB[0], ridgeB[1]);
  ctx.stroke();
}

function drawContainer(ctx, camera, p) {
  const lid = drawBox(ctx, camera, p, shade(p.color, 0.12), p.color);
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = 1; k < 8; k++) {
    const t = k / 8;
    ctx.moveTo(lid[0][0] + (lid[1][0] - lid[0][0]) * t, lid[0][1] + (lid[1][1] - lid[0][1]) * t);
    ctx.lineTo(lid[3][0] + (lid[2][0] - lid[3][0]) * t, lid[3][1] + (lid[2][1] - lid[3][1]) * t);
  }
  ctx.stroke();
}

function drawWarehouse(ctx, camera, p) {
  const lid = drawBox(ctx, camera, p, '#2b3342', '#262d3a');
  ctx.fillStyle = 'rgba(255,214,120,0.55)';
  for (let k = 0; k < 5; k++) {
    const t = (k + 0.5) / 5;
    const x = lid[0][0] + (lid[1][0] - lid[0][0]) * t;
    const y = lid[0][1] + (lid[1][1] - lid[0][1]) * t;
    ctx.fillRect(x - 6, y - 2, 12, 4);
  }
}

function drawLighthouse(ctx, camera, p) {
  const steps = 16;
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const band = Math.floor(t * 6) % 2 === 0;
    circleAt(ctx, camera, p.x, p.y, p.h * t, p.rr * (1 - t * 0.35), band ? (k === steps ? '#ffffff' : '#f3f4f6') : '#dc2626');
  }
  circleAt(ctx, camera, p.x, p.y, p.h + 10, p.rr * 0.75, '#1f2937');
  circleAt(ctx, camera, p.x, p.y, p.h + 22, p.rr * 0.55, '#fde68a');
  circleAt(ctx, camera, p.x, p.y, p.h + 34, p.rr * 0.45, '#b91c1c');
}

function drawCrane(ctx, camera, p) {
  const c = Math.cos(p.angle);
  const s = Math.sin(p.angle);
  for (const [lx, ly] of [[-60, -40], [60, -40], [-60, 40], [60, 40]]) {
    const x = p.x + c * lx - s * ly;
    const y = p.y + s * lx + c * ly;
    const a = projected(camera, x, y, 0);
    const b = projected(camera, x, y, p.h);
    ctx.strokeStyle = '#e11d48';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }
  const boom = { x: p.x + c * 120, y: p.y + s * 120, angle: p.angle, w: 420, d: 40, h: 22 };
  const lid = boxCorners(boom).map(([x, y]) => projected(camera, x, y, p.h + 22));
  const low = boxCorners(boom).map(([x, y]) => projected(camera, x, y, p.h));
  ctx.fillStyle = '#9f1239';
  ctx.beginPath();
  low.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f43f5e';
  ctx.beginPath();
  lid.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
  camera.project(p.x + c * 320, p.y + s * 320, p.h + 24, P);
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(P[0], P[1], 4, 0, Math.PI * 2);
  ctx.fill();
}

function drawGrandstand(ctx, camera, p) {
  const rng = createRng(p.seed);
  const rows = 4;
  // rows rise away from the track
  for (let k = 0; k < rows; k++) {
    const t = k / rows;
    const offset = (t - 0.5 + 0.5 / rows) * p.d * p.side;
    const nx = -Math.sin(p.angle) * offset;
    const ny = Math.cos(p.angle) * offset;
    const row = { x: p.x + nx, y: p.y + ny, angle: p.angle, w: p.w, d: p.d / rows + 1, h: 16 + k * 22 };
    const lid = drawBox(ctx, camera, row, k % 2 ? '#1d4ed8' : '#dc2626', '#1e293b');
    const palette = ['#fde68a', '#fbbf24', '#ffffff', '#f9a8d4', '#a7f3d0', '#fed7aa', '#e0e7ff'];
    const n = Math.round(p.w / 9);
    for (let i = 0; i < n; i++) {
      if (rng.chance(0.18)) continue;
      const u = (i + 0.5) / n;
      const v = rng.range(0.25, 0.75);
      const x = lid[0][0] + (lid[1][0] - lid[0][0]) * u + (lid[3][0] - lid[0][0]) * v;
      const y = lid[0][1] + (lid[1][1] - lid[0][1]) * u + (lid[3][1] - lid[0][1]) * v;
      ctx.fillStyle = rng.pick(palette);
      ctx.fillRect(x - 1.6, y - 1.6, 3.2, 3.2);
    }
  }
  // roof canopy edge
  const back = (0.5 * p.d + 6) * p.side;
  const bx = -Math.sin(p.angle) * back;
  const by = Math.cos(p.angle) * back;
  const ca = Math.cos(p.angle) * p.w * 0.5;
  const sa = Math.sin(p.angle) * p.w * 0.5;
  const a = projected(camera, p.x + bx - ca, p.y + by - sa, 120);
  const b = projected(camera, p.x + bx + ca, p.y + by + sa, 120);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
}

function drawBoat(ctx, camera, p) {
  ctx.save();
  camera.project(p.x, p.y, 0, P);
  ctx.translate(P[0], P[1]);
  ctx.rotate(camera.screenAngle(p.angle));
  const k = camera.scale;
  ctx.scale(k, k);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.moveTo(-40, 0);
  ctx.lineTo(-140, -22);
  ctx.lineTo(-140, 22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = p.color;
  ctx.beginPath();
  ctx.moveTo(42, 0);
  ctx.quadraticCurveTo(20, -14, -36, -12);
  ctx.lineTo(-36, 12);
  ctx.quadraticCurveTo(20, 14, 42, 0);
  ctx.fill();
  ctx.fillStyle = '#93c5fd';
  ctx.fillRect(-14, -6, 22, 12);
  ctx.restore();
}

function drawParasol(ctx, camera, p) {
  camera.project(p.x, p.y, p.h, P);
  const r = p.r * camera.scale * 1.05;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? '#ffffff' : p.color;
    ctx.beginPath();
    ctx.moveTo(P[0], P[1]);
    ctx.arc(P[0], P[1], r, (i / 8) * Math.PI * 2, ((i + 1) / 8) * Math.PI * 2);
    ctx.closePath();
    ctx.fill();
  }
}

function drawFloodlight(ctx, camera, p) {
  const a = projected(camera, p.x, p.y, 0);
  const b = projected(camera, p.x, p.y, p.h);
  ctx.strokeStyle = '#4b5563';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
  ctx.fillStyle = '#111827';
  ctx.fillRect(b[0] - 10, b[1] - 6, 20, 12);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(b[0], b[1], 0, b[0], b[1], 34);
  g.addColorStop(0, 'rgba(255,250,225,1)');
  g.addColorStop(0.3, 'rgba(255,230,170,0.5)');
  g.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.fillStyle = g;
  ctx.fillRect(b[0] - 34, b[1] - 34, 68, 68);
  ctx.restore();
}

function drawNeon(ctx, camera, p) {
  const a = projected(camera, p.x, p.y, p.h);
  ctx.save();
  ctx.translate(a[0], a[1]);
  ctx.rotate(camera.screenAngle(p.angle) + Math.PI / 2);
  const k = camera.scale * 1.1;
  ctx.scale(k, k);
  ctx.fillStyle = 'rgba(8,10,20,0.9)';
  ctx.fillRect(-62, -14, 124, 28);
  ctx.globalCompositeOperation = 'lighter';
  ctx.font = '900 17px "Trebuchet MS", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = p.color;
  ctx.globalAlpha = 0.45;
  ctx.fillText(p.text, 0, 1);
  ctx.fillText(p.text, 1, 0);
  ctx.globalAlpha = 1;
  ctx.fillText(p.text, 0, 0.5);
  ctx.strokeStyle = p.color;
  ctx.lineWidth = 2;
  ctx.strokeRect(-62, -14, 124, 28);
  ctx.restore();
}

/** Braking distance board: post plus a face-on number board. */
function drawBoard(ctx, camera, p, night) {
  const a = projected(camera, p.x, p.y, 0);
  const b = projected(camera, p.x, p.y, p.h);
  ctx.strokeStyle = '#374151';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
  const k = camera.scale * (1 + p.h * 0.0017);
  const w = 76 * k;
  const h = 50 * k;
  if (night) {
    // Back-lit at night so the countdown to the corner still reads.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(b[0], b[1], 0, b[0], b[1], w * 1.1);
    g.addColorStop(0, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(b[0] - w * 1.1, b[1] - w * 1.1, w * 2.2, w * 2.2);
    ctx.restore();
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(b[0] - w / 2, b[1] - h / 2, w, h);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(b[0] - w / 2, b[1] - h / 2, w, h * 0.2);
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = Math.max(1, 2 * k);
  ctx.strokeRect(b[0] - w / 2, b[1] - h / 2, w, h);
  ctx.fillStyle = '#111827';
  ctx.font = `900 ${Math.round(30 * k)}px "Arial Black", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.metres), b[0], b[1] + h * 0.12);
}

/** Yellow chevron arrows on the outside of an apex, pointing the way the corner turns. */
function drawChevron(ctx, camera, p, night, time) {
  const b = projected(camera, p.x, p.y, p.h);
  const k = camera.scale * (1 + p.h * 0.0017);
  ctx.save();
  ctx.translate(b[0], b[1]);
  ctx.rotate(camera.screenAngle(p.angle + (Math.PI / 2) * p.dir));
  ctx.scale(k, k);
  ctx.fillStyle = '#111827';
  ctx.fillRect(-24, -24, 48, 48);
  const pulse = night ? 0.75 + 0.25 * Math.sin(time * 6) : 1;
  ctx.fillStyle = night ? `rgba(253,224,71,${pulse})` : '#facc15';
  for (const off of [-10, 6]) {
    ctx.beginPath();
    ctx.moveTo(off - 4, -16);
    ctx.lineTo(off + 10, 0);
    ctx.lineTo(off - 4, 16);
    ctx.lineTo(off + 2, 16);
    ctx.lineTo(off + 16, 0);
    ctx.lineTo(off + 2, -16);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  if (night) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(b[0], b[1], 0, b[0], b[1], 40 * k);
    g.addColorStop(0, 'rgba(250,204,21,0.45)');
    g.addColorStop(1, 'rgba(250,204,21,0)');
    ctx.fillStyle = g;
    ctx.fillRect(b[0] - 40 * k, b[1] - 40 * k, 80 * k, 80 * k);
    ctx.restore();
  }
}

/** Start/finish gantry (chequered banner + five start lights) or a footbridge. */
function drawSpan(ctx, camera, p, race, theme) {
  const isGantry = p.kind === 'gantry';
  const pillar = (x, y) => {
    const box = { x, y, angle: p.angle, w: 22, d: 22, h: p.h + 8 };
    drawBox(ctx, camera, box, '#e5e7eb', isGantry ? '#9ca3af' : '#64748b');
  };
  pillar(p.ax, p.ay);
  pillar(p.bx, p.by);
  const lo = p.h - (isGantry ? 40 : 26);
  const hi = p.h;
  const cols = isGantry ? 22 : 1;
  const tx = Math.cos(p.angle) * 10;
  const ty = Math.sin(p.angle) * 10;
  // beam underside (depth)
  const u0 = projected(camera, p.ax + tx, p.ay + ty, lo);
  const u1 = projected(camera, p.bx + tx, p.by + ty, lo);
  const u2 = projected(camera, p.bx - tx, p.by - ty, lo);
  const u3 = projected(camera, p.ax - tx, p.ay - ty, lo);
  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.moveTo(u0[0], u0[1]);
  ctx.lineTo(u1[0], u1[1]);
  ctx.lineTo(u2[0], u2[1]);
  ctx.lineTo(u3[0], u3[1]);
  ctx.closePath();
  ctx.fill();
  const corner = (t, h, side) => projected(camera, p.ax + (p.bx - p.ax) * t + tx * side, p.ay + (p.by - p.ay) * t + ty * side, h);
  if (isGantry) {
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < 2; r++) {
        const h1 = lo + ((hi - lo) * (r + 1)) / 2;
        const a = corner(c / cols, h1, 1);
        const b = corner((c + 1) / cols, h1, 1);
        const d = corner(c / cols, h1, -1);
        const e = corner((c + 1) / cols, h1, -1);
        ctx.fillStyle = (c + r) % 2 ? '#111111' : '#fafafa';
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.lineTo(e[0], e[1]);
        ctx.lineTo(d[0], d[1]);
        ctx.closePath();
        ctx.fill();
      }
    }
    // centre title panel
    const m0 = corner(0.3, hi + 1, 1);
    const m1 = corner(0.7, hi + 1, 1);
    const m2 = corner(0.7, hi + 1, -1);
    const m3 = corner(0.3, hi + 1, -1);
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(m0[0], m0[1]);
    ctx.lineTo(m1[0], m1[1]);
    ctx.lineTo(m2[0], m2[1]);
    ctx.lineTo(m3[0], m3[1]);
    ctx.closePath();
    ctx.fill();
    const mid = corner(0.5, hi + 1, 0);
    const span = Math.hypot(m1[0] - m0[0], m1[1] - m0[1]);
    ctx.save();
    ctx.translate(mid[0], mid[1]);
    ctx.rotate(Math.atan2(m1[1] - m0[1], m1[0] - m0[0]));
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${Math.max(6, Math.round(span * 0.12))}px "Arial Black", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FINISH', 0, 0);
    ctx.restore();
    // five start lights hanging under the beam
    const lightsOn = race ? race.lightsOn : 0;
    const green = race && race.phase !== 'countdown' && race.time - race.goTime < 1.6;
    for (let i = 0; i < 5; i++) {
      const pt = corner(0.38 + i * 0.06, lo - 6, -2.6);
      const k = camera.scale * 1.25;
      ctx.fillStyle = '#0b0b0f';
      ctx.fillRect(pt[0] - 7 * k, pt[1] - 7 * k, 14 * k, 14 * k);
      const lit = green || i < lightsOn;
      ctx.fillStyle = lit ? (green ? '#4ade80' : '#ef4444') : '#3f3f46';
      ctx.beginPath();
      ctx.arc(pt[0], pt[1], 5 * k, 0, Math.PI * 2);
      ctx.fill();
      if (lit) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(pt[0], pt[1], 0, pt[0], pt[1], 22 * k);
        g.addColorStop(0, green ? 'rgba(74,222,128,0.9)' : 'rgba(239,68,68,0.9)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(pt[0] - 22 * k, pt[1] - 22 * k, 44 * k, 44 * k);
        ctx.restore();
      }
    }
  } else {
    const a = corner(0, hi, 1);
    const b = corner(1, hi, 1);
    const e = corner(1, hi, -1);
    const d = corner(0, hi, -1);
    ctx.fillStyle = theme.night ? '#312e81' : '#1d4ed8';
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.lineTo(e[0], e[1]);
    ctx.lineTo(d[0], d[1]);
    ctx.closePath();
    ctx.fill();
    const mid = corner(0.5, hi, 0);
    ctx.save();
    ctx.translate(mid[0], mid[1]);
    ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
    ctx.fillStyle = theme.night ? '#67e8f9' : '#ffffff';
    ctx.font = `900 ${Math.max(6, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.07))}px "Arial Black", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(race ? race.track.name.toUpperCase() : '', 0, 0);
    ctx.restore();
  }
}

const DRAW_PROP = {
  umbrellaPine: drawUmbrellaPine,
  cypress: drawCypress,
  pine: drawPine,
  rock: drawRock,
  villa: drawVilla,
  chalet: drawChalet,
  container: drawContainer,
  warehouse: drawWarehouse,
  lighthouse: drawLighthouse,
  crane: drawCrane,
  grandstand: drawGrandstand,
  boat: drawBoat,
  parasol: drawParasol,
  floodlight: drawFloodlight,
  neon: drawNeon,
  board: drawBoard,
};

/** Props near the camera, for shadows and drawing. */
export function visibleProps(scenery, camera) {
  const radius = camera.viewRadius();
  const out = [];
  for (const p of scenery.props) {
    const r = radius + (p.r ?? 0) + (p.h ?? 0) * 0.6;
    const dx = p.x - camera.x;
    const dy = p.y - camera.y;
    if (dx * dx + dy * dy < r * r) out.push(p);
  }
  return out;
}

/** Draws props in screen space, far-from-centre first so nearer, taller things overlap. */
export function drawProps(ctx, camera, visible, race, theme, time) {
  const cx = camera.width / 2;
  const cy = camera.height / 2;
  const keyed = visible.map((p) => {
    camera.worldToScreen(p.x, p.y, Q);
    return { p, d: (Q[0] - cx) ** 2 + (Q[1] - cy) ** 2 - (p.kind === 'gantry' || p.kind === 'bridge' ? 1e7 : 0) };
  });
  keyed.sort((a, b) => b.d - a.d);
  for (const { p } of keyed) {
    if (p.kind === 'gantry' || p.kind === 'bridge') drawSpan(ctx, camera, p, race, theme);
    else if (p.kind === 'chevron') drawChevron(ctx, camera, p, theme.night, time);
    else if (p.kind === 'board') drawBoard(ctx, camera, p, theme.night);
    else DRAW_PROP[p.kind]?.(ctx, camera, p);
  }
}
