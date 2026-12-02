// Circuit definitions and the geometry built from them: a smooth closed centreline sampled
// every SAMPLE_SPACING world units, a minimum-curvature racing line, a target-speed profile,
// corner apexes with their braking boards, curb zones and the starting grid.
// World units: 10 units = 1 metre, so 1 unit/s = 0.36 km/h.

import { clamp, wrapAngle } from './mathx.js';

export const UNITS_PER_METRE = 10;
export const SAMPLE_SPACING = 10;
export const KMH_PER_UNIT = 0.36;
/** Grip and braking the shared speed profile is computed for; each car rescales it. */
export const PROFILE_GRIP = 260;
export const PROFILE_BRAKE = 360;
export const PROFILE_TOP_SPEED = 860;

/**
 * Three original circuits. Points are in metres, listed in driving order; the start/finish
 * line sits `startMetres` along the centreline from the first point. Landmarks either sit at
 * metres `at` along the lap (side -1 = left of travel, gap = metres beyond the barrier) or at x/y.
 */
export const TRACKS = [
  {
    id: 'solara',
    name: 'Solara Coast',
    tagline: 'Sun-baked seaside sprint · Faro hairpin · Lantern esses',
    theme: 'coast',
    laps: 3,
    widthMetres: 14,
    runoffMetres: 9,
    startMetres: 40,
    points: [
      [0, 300], [200, 304], [400, 300], [500, 292],
      [552, 268], [574, 222], [556, 180], [512, 168],
      [462, 182], [420, 150], [370, 168], [322, 140], [272, 160], [222, 128],
      [178, 84], [162, 26], [122, -24], [52, -36], [-18, -10],
      [-66, 48], [-88, 120], [-92, 190], [-78, 248], [-40, 288],
    ],
    water: [
      [[-420, 352], [-200, 344], [0, 350], [200, 356], [400, 350], [560, 336], [660, 300], [760, 260], [900, 250], [900, 700], [-420, 700]],
    ],
    beach: 22,
    landmarks: [
      { kind: 'grandstand', at: 40, side: -1, gap: 4, length: 70 },
      { kind: 'grandstand', at: 1640, side: -1, gap: 4, length: 46 },
      { kind: 'lighthouse', x: 632, y: 214 },
      { kind: 'villa', x: 300, y: 40 }, { kind: 'villa', x: 352, y: 66 }, { kind: 'villa', x: 250, y: 64 },
      { kind: 'villa', x: 60, y: 120 }, { kind: 'villa', x: 6, y: 160 }, { kind: 'villa', x: 90, y: 200 },
      { kind: 'villa', x: 330, y: 244 }, { kind: 'villa', x: 248, y: 236 },
      { kind: 'bridge', at: 820 },
    ],
  },
  {
    id: 'kurogane',
    name: 'Kurogane Night Ring',
    tagline: 'Neon harbour street circuit · Pier hairpin · Container canyon',
    theme: 'night',
    laps: 3,
    widthMetres: 13,
    runoffMetres: 7,
    startMetres: 120,
    points: [
      [0, 0], [250, 0], [460, 0], [510, 8], [538, 38], [545, 140], [545, 236],
      [535, 276], [500, 296], [420, 300], [338, 302], [304, 318], [292, 352], [292, 440],
      [284, 492], [252, 516], [218, 500], [208, 458], [208, 330], [204, 210], [190, 150],
      [160, 116], [104, 104], [40, 112], [-14, 92], [-40, 52], [-32, 16],
    ],
    water: [
      [[-300, 360], [168, 360], [168, 580], [340, 580], [340, 360], [900, 360], [900, 800], [-300, 800]],
    ],
    beach: 0,
    landmarks: [
      { kind: 'grandstand', at: 30, side: -1, gap: 4, length: 66 },
      { kind: 'grandstand', at: 940, side: -1, gap: 4, length: 44 },
      { kind: 'crane', x: 140, y: 400 }, { kind: 'crane', x: 380, y: 410 }, { kind: 'crane', x: 620, y: 380 },
      { kind: 'bridge', at: 1500 },
    ],
  },
  {
    id: 'aether',
    name: 'Aether Alpine Pass',
    tagline: 'Snowline mountain pass · Twin switchbacks · Ridge straight',
    theme: 'alpine',
    laps: 3,
    widthMetres: 13,
    runoffMetres: 8,
    startMetres: 110,
    points: [
      [0, 0], [240, -12], [420, 8], [516, 66], [560, 166], [544, 276], [482, 350],
      [380, 388], [250, 382], [172, 378], [134, 354], [136, 316], [176, 298], [262, 290],
      [322, 280], [348, 246], [324, 210], [270, 204], [170, 204], [80, 200], [8, 182],
      [-44, 140], [-56, 80], [-34, 24],
    ],
    water: [
      [[176, 74], [240, 56], [320, 62], [372, 92], [360, 136], [290, 152], [210, 146], [168, 116]],
    ],
    beach: 0,
    landmarks: [
      { kind: 'grandstand', at: 30, side: -1, gap: 4, length: 64 },
      { kind: 'grandstand', at: 1380, side: 1, gap: 4, length: 44 },
      { kind: 'chalet', x: 420, y: 160 }, { kind: 'chalet', x: 460, y: 216 },
      { kind: 'chalet', x: -150, y: 60 }, { kind: 'chalet', x: 60, y: 300 },
      { kind: 'bridge', at: 760 },
    ],
  },
];

export function findTrackDef(id) {
  return TRACKS.find((t) => t.id === id) ?? TRACKS[0];
}

// ------------------------------------------------------------------ centreline

function lerpKnot(a, b, ta, tb, t) {
  const span = tb - ta || 1e-6;
  const u = (t - ta) / span;
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
}

/** Centripetal Catmull–Rom through a closed list of points (no loops or overshoot). */
function catmullRomLoop(points, stepsPerSpan) {
  const n = points.length;
  const out = [];
  const knot = (a, b) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1e-3;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    const t0 = 0;
    const t1 = t0 + knot(p0, p1);
    const t2 = t1 + knot(p1, p2);
    const t3 = t2 + knot(p2, p3);
    for (let k = 0; k < stepsPerSpan; k++) {
      const t = t1 + ((t2 - t1) * k) / stepsPerSpan;
      const a1 = lerpKnot(p0, p1, t0, t1, t);
      const a2 = lerpKnot(p1, p2, t1, t2, t);
      const a3 = lerpKnot(p2, p3, t2, t3, t);
      const b1 = lerpKnot(a1, a2, t0, t2, t);
      const b2 = lerpKnot(a2, a3, t1, t3, t);
      out.push(lerpKnot(b1, b2, t1, t2, t));
    }
  }
  return out;
}

/** Re-samples a closed polyline at an even arc-length spacing. */
function resampleLoop(poly, spacing) {
  const n = poly.length;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const count = Math.max(8, Math.round(total / spacing));
  const step = total / count;
  const out = [];
  let seg = 0;
  let segStart = 0;
  let segLen = Math.hypot(poly[1][0] - poly[0][0], poly[1][1] - poly[0][1]);
  for (let k = 0; k < count; k++) {
    const d = k * step;
    while (d > segStart + segLen && seg < n - 1) {
      segStart += segLen;
      seg++;
      const a = poly[seg];
      const b = poly[(seg + 1) % n];
      segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    const a = poly[seg];
    const b = poly[(seg + 1) % n];
    const u = segLen > 0 ? (d - segStart) / segLen : 0;
    out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
  }
  return { points: out, length: total };
}

function smoothLoop(points, passes) {
  let cur = points;
  const n = cur.length;
  for (let p = 0; p < passes; p++) {
    const next = new Array(n);
    for (let i = 0; i < n; i++) {
      const a = cur[(i - 1 + n) % n];
      const b = cur[i];
      const c = cur[(i + 1) % n];
      next[i] = [(a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4];
    }
    cur = next;
  }
  return cur;
}

/** Signed curvature (1/units, positive = right-hand turn on screen) from neighbours `span` apart. */
function curvatureAt(xs, ys, i, span) {
  const n = xs.length;
  const a = (i - span + n) % n;
  const c = (i + span) % n;
  const h1 = Math.atan2(ys[i] - ys[a], xs[i] - xs[a]);
  const h2 = Math.atan2(ys[c] - ys[i], xs[c] - xs[i]);
  const ds = Math.hypot(xs[i] - xs[a], ys[i] - ys[a]) + Math.hypot(xs[c] - xs[i], ys[c] - ys[i]);
  return (2 * wrapAngle(h2 - h1)) / Math.max(ds, 1e-3);
}

// ------------------------------------------------------------------ build

/** Builds the full drivable model of a circuit definition. */
export function buildTrack(def) {
  const scaled = def.points.map(([x, y]) => [x * UNITS_PER_METRE, y * UNITS_PER_METRE]);
  const dense = catmullRomLoop(scaled, 24);
  let { points } = resampleLoop(dense, SAMPLE_SPACING);
  points = smoothLoop(points, 6);
  const even = resampleLoop(points, SAMPLE_SPACING);
  // Rotate the loop so sample 0 is the start/finish line.
  const shift = Math.round((def.startMetres * UNITS_PER_METRE) / (even.length / even.points.length));
  const pts = even.points.slice(shift).concat(even.points.slice(0, shift));
  const n = pts.length;
  const length = even.length;
  const ds = length / n;

  const xs = new Float32Array(n);
  const ys = new Float32Array(n);
  const tx = new Float32Array(n);
  const ty = new Float32Array(n);
  const curvature = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    xs[i] = pts[i][0];
    ys[i] = pts[i][1];
  }
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n;
    const c = (i + 1) % n;
    const dx = xs[c] - xs[a];
    const dy = ys[c] - ys[a];
    const len = Math.hypot(dx, dy) || 1;
    tx[i] = dx / len;
    ty[i] = dy / len;
    curvature[i] = curvatureAt(xs, ys, i, 4);
  }

  const halfWidth = (def.widthMetres * UNITS_PER_METRE) / 2;
  const runoff = def.runoffMetres * UNITS_PER_METRE;
  const track = {
    def,
    id: def.id,
    name: def.name,
    theme: def.theme,
    laps: def.laps,
    count: n,
    length,
    spacing: ds,
    xs,
    ys,
    tx,
    ty,
    curvature,
    halfWidth,
    runoff,
    wallDistance: halfWidth + runoff,
  };
  track.racingOffset = computeRacingLine(track);
  track.speedProfile = computeSpeedProfile(track);
  track.corners = findCorners(track);
  track.curbs = markCurbs(track);
  track.grid = buildGrid(track, 6);
  track.bounds = computeBounds(track);
  return track;
}

/** Iteratively straightens the line inside the track ("elastic band"), giving outside–apex–outside. */
function computeRacingLine(track) {
  const { count: n, xs, ys, tx, ty, halfWidth } = track;
  const limit = halfWidth - 24;
  const offset = new Float32Array(n);
  const span = 6;
  for (let pass = 0; pass < 260; pass++) {
    for (let i = 0; i < n; i++) {
      const a = (i - span + n) % n;
      const c = (i + span) % n;
      const ax = xs[a] - ty[a] * offset[a];
      const ay = ys[a] + tx[a] * offset[a];
      const cx = xs[c] - ty[c] * offset[c];
      const cy = ys[c] + tx[c] * offset[c];
      const mx = (ax + cx) / 2 - xs[i];
      const my = (ay + cy) / 2 - ys[i];
      // Right-hand normal is (-ty, tx).
      const target = mx * -ty[i] + my * tx[i];
      offset[i] = clamp(offset[i] + (target - offset[i]) * 0.5, -limit, limit);
    }
  }
  return offset;
}

/** Corner speeds from racing-line curvature, then a backward braking pass. */
function computeSpeedProfile(track) {
  const { count: n, xs, ys, tx, ty, racingOffset, spacing } = track;
  const lx = new Float32Array(n);
  const ly = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    lx[i] = xs[i] - ty[i] * racingOffset[i];
    ly[i] = ys[i] + tx[i] * racingOffset[i];
  }
  const speed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = Math.abs(curvatureAt(lx, ly, i, 5));
    speed[i] = Math.min(PROFILE_TOP_SPEED, Math.sqrt(PROFILE_GRIP / Math.max(k, 1e-6)));
  }
  const smoothed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let m = speed[i];
    for (let k = -2; k <= 2; k++) m = Math.min(m, speed[(i + k + n) % n] * 1.02);
    smoothed[i] = m;
  }
  for (let lap = 0; lap < 2; lap++) {
    for (let k = n - 1; k >= 0; k--) {
      const next = smoothed[(k + 1) % n];
      const reachable = Math.sqrt(next * next + 2 * PROFILE_BRAKE * spacing);
      if (smoothed[k] > reachable) smoothed[k] = reachable;
    }
  }
  return { speed: smoothed, lineX: lx, lineY: ly };
}

/** Finds the slow corners: apex, turn-in point, direction and braking-board spots. */
function findCorners(track) {
  const { count: n, curvature, spacing } = track;
  const cornerSpeed = new Float32Array(n);
  for (let i = 0; i < n; i++) cornerSpeed[i] = Math.sqrt(PROFILE_GRIP / Math.max(Math.abs(curvature[i]), 1e-6));
  const window = Math.round(700 / spacing);
  const corners = [];
  for (let i = 0; i < n; i++) {
    if (cornerSpeed[i] > PROFILE_TOP_SPEED * 0.62) continue;
    let isMin = true;
    for (let k = -window; k <= window && isMin; k++) {
      if (k === 0) continue;
      const j = (i + k + n) % n;
      if (cornerSpeed[j] < cornerSpeed[i] || (cornerSpeed[j] === cornerSpeed[i] && k < 0)) isMin = false;
    }
    if (!isMin) continue;
    let entry = i;
    for (let k = 0; k < 160; k++) {
      const j = (i - k + n) % n;
      if (Math.abs(curvature[j]) < 1 / 1400) {
        entry = j;
        break;
      }
    }
    const direction = Math.sign(curvature[i]) || 1;
    corners.push({ apex: i, entry, direction, apexSpeed: track.speedProfile.speed[i], number: 0, boards: [] });
  }
  corners.sort((a, b) => a.apex - b.apex);
  corners.forEach((c, idx) => {
    c.number = idx + 1;
    const prev = corners[(idx - 1 + corners.length) % corners.length];
    // Distance boards count down to the apex, on the outside of the corner.
    const straight = (c.apex - prev.apex + n) % n;
    const metresPerSample = spacing / UNITS_PER_METRE;
    for (const metres of [150, 100, 50]) {
      const back = Math.round(metres / metresPerSample);
      if (corners.length > 1 && back > straight - 40) continue;
      c.boards.push({ index: (c.apex - back + n) % n, metres, side: -c.direction });
    }
  });
  return corners;
}

/** Marks samples that carry kerbs: +1 right edge, -1 left edge, 2 both, 0 none. */
function markCurbs(track) {
  const { count: n, curvature } = track;
  const marks = new Int8Array(n);
  for (let i = 0; i < n; i++) {
    if (Math.abs(curvature[i]) < 1 / 1300) continue;
    for (let k = -10; k <= 10; k++) marks[(i + k + n) % n] = 2;
  }
  return marks;
}

/** Staggered two-by-two starting grid behind the line. */
function buildGrid(track, slots) {
  const grid = [];
  for (let i = 0; i < slots; i++) {
    const row = Math.floor(i / 2);
    const back = 60 + row * 110 + (i % 2) * 48;
    const index = (track.count - Math.round(back / track.spacing)) % track.count;
    const lateral = (i % 2 === 0 ? -1 : 1) * track.halfWidth * 0.42;
    grid.push(pointAt(track, index, lateral));
  }
  return grid;
}

function computeBounds(track) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < track.count; i++) {
    minX = Math.min(minX, track.xs[i]);
    maxX = Math.max(maxX, track.xs[i]);
    minY = Math.min(minY, track.ys[i]);
    maxY = Math.max(maxY, track.ys[i]);
  }
  return { minX, minY, maxX, maxY };
}

// ------------------------------------------------------------------ queries

/** World position and heading of a sample shifted `lateral` units to the right. */
export function pointAt(track, index, lateral = 0) {
  const i = ((index % track.count) + track.count) % track.count;
  return {
    index: i,
    x: track.xs[i] - track.ty[i] * lateral,
    y: track.ys[i] + track.tx[i] * lateral,
    angle: Math.atan2(track.ty[i], track.tx[i]),
  };
}

/**
 * Projects a world point onto the centreline. Searches near `hint` first; returns the sample
 * index, the distance along the lap `s`, the signed lateral `offset` (positive = right) and
 * the local direction.
 */
export function locateOnTrack(track, x, y, hint = -1, out = {}) {
  const { count: n, xs, ys } = track;
  let best = -1;
  let bestD = Infinity;
  if (hint >= 0) {
    for (let k = -28; k <= 28; k++) {
      const i = (hint + k + n) % n;
      const dx = x - xs[i];
      const dy = y - ys[i];
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  const far = track.wallDistance * 2.2;
  if (best < 0 || bestD > far * far) {
    bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const dx = x - xs[i];
      const dy = y - ys[i];
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  const i = best;
  const along = (x - xs[i]) * track.tx[i] + (y - ys[i]) * track.ty[i];
  const offset = (x - xs[i]) * -track.ty[i] + (y - ys[i]) * track.tx[i];
  let s = i * track.spacing + along;
  if (s < 0) s += track.length;
  if (s >= track.length) s -= track.length;
  out.index = i;
  out.s = s;
  out.offset = offset;
  out.tx = track.tx[i];
  out.ty = track.ty[i];
  return out;
}

/** Distance from a world point to the nearest centreline sample (full scan; for scenery placement). */
export function distanceToCentreline(track, x, y) {
  let best = Infinity;
  for (let i = 0; i < track.count; i += 2) {
    const dx = x - track.xs[i];
    const dy = y - track.ys[i];
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}
