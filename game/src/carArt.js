// Top-down car silhouettes, drawn in the car's local frame (+x = nose, +y = right side).
// Each model has its own outline so the field reads apart even as thumbnails:
// open-wheel formula, wide-body GT with a big wing, low wedge hyper-car, boxy rally car.

import { CAR_ART_SCALE } from './cars.js';

const shadeCache = new Map();

/** Lightens (amount > 0) or darkens (amount < 0) a #rrggbb or rgb() colour. */
export function shade(hex, amount) {
  const key = hex + amount;
  const hit = shadeCache.get(key);
  if (hit) return hit;
  let n;
  if (hex.startsWith('rgb')) {
    const [r, g, b] = hex.match(/\d+/g).map(Number);
    n = (r << 16) | (g << 8) | b;
  } else n = parseInt(hex.slice(1), 16);
  const mix = (c) => {
    const v = amount >= 0 ? c + (255 - c) * amount : c * (1 + amount);
    return Math.max(0, Math.min(255, Math.round(v)));
  };
  const out = `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
  shadeCache.set(key, out);
  return out;
}

function bodyGradient(ctx, color, halfWidth) {
  const g = ctx.createLinearGradient(0, -halfWidth, 0, halfWidth);
  g.addColorStop(0, shade(color, -0.42));
  g.addColorStop(0.22, shade(color, 0.08));
  g.addColorStop(0.42, shade(color, 0.32));
  g.addColorStop(0.7, color);
  g.addColorStop(1, shade(color, -0.5));
  return g;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function polygon(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
}

function tyre(ctx, cx, cy, len, wid, angle) {
  ctx.save();
  ctx.translate(cx, cy);
  if (angle) ctx.rotate(angle);
  ctx.fillStyle = '#111216';
  roundRect(ctx, -len / 2, -wid / 2, len, wid, 1.6);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  ctx.fillRect(-len / 2 + 1, -wid / 2 + 0.6, len - 2, 1.1);
  ctx.restore();
}

function glass(ctx, pts) {
  polygon(ctx, pts);
  const g = ctx.createLinearGradient(pts[0], 0, pts[pts.length - 2], 0);
  g.addColorStop(0, '#2a3a52');
  g.addColorStop(0.5, '#0d1420');
  g.addColorStop(1, '#3d5674');
  ctx.fillStyle = g;
  ctx.fill();
}

function drawFormula(ctx, car, steerAngle) {
  const { body, trim, accent } = car.livery;
  tyre(ctx, -20, -10.5, 12, 6.4, 0);
  tyre(ctx, -20, 10.5, 12, 6.4, 0);
  tyre(ctx, 17.5, -10.2, 9.5, 5.2, steerAngle);
  tyre(ctx, 17.5, 10.2, 9.5, 5.2, steerAngle);
  // suspension arms
  ctx.strokeStyle = '#2b2d33';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(17.5, -8); ctx.lineTo(10, -3); ctx.moveTo(17.5, 8); ctx.lineTo(10, 3);
  ctx.moveTo(-20, -8); ctx.lineTo(-14, -4); ctx.moveTo(-20, 8); ctx.lineTo(-14, 4);
  ctx.stroke();
  // front wing
  ctx.fillStyle = accent;
  polygon(ctx, [22.5, -13.5, 27, -13.5, 28.5, -5, 28.5, 5, 27, 13.5, 22.5, 13.5, 24, 0]);
  ctx.fill();
  ctx.fillStyle = trim;
  ctx.fillRect(25.8, -13.5, 1.6, 27);
  // body, sidepods and nose
  ctx.fillStyle = bodyGradient(ctx, body, 9);
  polygon(ctx, [29.5, -1.5, 29.5, 1.5, 14, 3.6, 6, 5, 2, 9, -13, 9, -20, 5.2, -25, 3, -25, -3, -20, -5.2, -13, -9, 2, -9, 6, -5, 14, -3.6]);
  ctx.fill();
  ctx.fillStyle = trim;
  polygon(ctx, [29.5, -0.7, 29.5, 0.7, 6, 2, 6, -2]);
  ctx.fill();
  // engine cover spine
  ctx.fillStyle = shade(body, -0.25);
  polygon(ctx, [-4, -2.4, -22, -1.6, -22, 1.6, -4, 2.4]);
  ctx.fill();
  // cockpit + helmet
  ctx.fillStyle = '#0b0d12';
  ctx.beginPath();
  ctx.ellipse(-0.5, 0, 6.2, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = accent === '#1d1d24' ? '#ffd23f' : accent;
  ctx.beginPath();
  ctx.arc(-1.8, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();
  // rear wing
  ctx.fillStyle = '#16171c';
  ctx.fillRect(-29.5, -12.5, 5, 25);
  ctx.fillStyle = body;
  ctx.fillRect(-29.5, -12.5, 2, 25);
  ctx.fillStyle = trim;
  ctx.fillRect(-29.5, -12.5, 5, 1.6);
  ctx.fillRect(-29.5, 10.9, 5, 1.6);
}

function drawGt(ctx, car, steerAngle) {
  const { body, trim, accent } = car.livery;
  tyre(ctx, 17, -12.6, 10, 4.2, steerAngle);
  tyre(ctx, 17, 12.6, 10, 4.2, steerAngle);
  tyre(ctx, -17, -12.8, 11, 4.4, 0);
  tyre(ctx, -17, 12.8, 11, 4.4, 0);
  ctx.beginPath();
  ctx.moveTo(30.5, -7);
  ctx.quadraticCurveTo(30.5, -13, 23, -13.2);
  ctx.lineTo(10, -13.4);
  ctx.quadraticCurveTo(0, -12.4, -10, -14.2);
  ctx.lineTo(-25, -14.2);
  ctx.quadraticCurveTo(-30.5, -14, -30.5, -9);
  ctx.lineTo(-30.5, 9);
  ctx.quadraticCurveTo(-30.5, 14, -25, 14.2);
  ctx.lineTo(-10, 14.2);
  ctx.quadraticCurveTo(0, 12.4, 10, 13.4);
  ctx.lineTo(23, 13.2);
  ctx.quadraticCurveTo(30.5, 13, 30.5, 7);
  ctx.closePath();
  ctx.fillStyle = bodyGradient(ctx, body, 14);
  ctx.fill();
  // twin racing stripes
  ctx.fillStyle = trim;
  ctx.fillRect(-30.5, -3.6, 61, 2.4);
  ctx.fillRect(-30.5, 1.2, 61, 2.4);
  // hood vents
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(16, -8, 7, 1.4);
  ctx.fillRect(16, 6.6, 7, 1.4);
  // greenhouse
  glass(ctx, [14, -8.6, 5, -10.4, 5, 10.4, 14, 8.6]);
  ctx.fillStyle = shade(body, -0.12);
  roundRect(ctx, -11, -9.6, 16, 19.2, 3);
  ctx.fill();
  ctx.fillStyle = trim;
  ctx.fillRect(-11, -3.6, 16, 2.4);
  ctx.fillRect(-11, 1.2, 16, 2.4);
  glass(ctx, [-11, -9, -17, -8, -17, 8, -11, 9]);
  // headlights and tail lights
  ctx.fillStyle = '#fff4cf';
  polygon(ctx, [29.4, -11.5, 26, -12.6, 25.4, -9, 29.8, -7.4]);
  ctx.fill();
  polygon(ctx, [29.4, 11.5, 26, 12.6, 25.4, 9, 29.8, 7.4]);
  ctx.fill();
  ctx.fillStyle = '#b3121f';
  ctx.fillRect(-30.6, -12.5, 1.6, 6.5);
  ctx.fillRect(-30.6, 6, 1.6, 6.5);
  // big rear wing with endplates
  ctx.fillStyle = '#15171d';
  ctx.fillRect(-29.5, -15.4, 4.6, 30.8);
  ctx.fillStyle = accent;
  ctx.fillRect(-28.6, -15.4, 1.4, 30.8);
  ctx.fillStyle = trim;
  ctx.fillRect(-30.5, -16, 6.5, 1.8);
  ctx.fillRect(-30.5, 14.2, 6.5, 1.8);
  // twin exhaust
  ctx.fillStyle = '#9aa0a8';
  ctx.beginPath();
  ctx.arc(-31, -3.8, 1.5, 0, Math.PI * 2);
  ctx.arc(-31, 3.8, 1.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawWedge(ctx, car, steerAngle) {
  const { body, trim, accent } = car.livery;
  tyre(ctx, 17, -12, 9, 4, steerAngle);
  tyre(ctx, 17, 12, 9, 4, steerAngle);
  tyre(ctx, -17, -12.6, 11, 4.4, 0);
  tyre(ctx, -17, 12.6, 11, 4.4, 0);
  ctx.fillStyle = bodyGradient(ctx, body, 13.5);
  polygon(ctx, [31.5, 0, 25, -6.5, 14, -11, -4, -13.8, -26, -13.2, -30.5, -10, -30.5, 10, -26, 13.2, -4, 13.8, 14, 11, 25, 6.5]);
  ctx.fill();
  // raised centre facet
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  polygon(ctx, [28, 0, 14, -6.8, -20, -8, -20, 8, 14, 6.8]);
  ctx.fill();
  // nose chevron
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(18, -5.2); ctx.lineTo(28.5, 0); ctx.lineTo(18, 5.2);
  ctx.stroke();
  // forward canopy
  glass(ctx, [13, -5.6, 3, -8.2, -6, -7.4, -6, 7.4, 3, 8.2, 13, 5.6]);
  // centre and side intakes
  ctx.fillStyle = '#07080b';
  ctx.fillRect(-17, -3.2, 9, 6.4);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  for (let i = 0; i < 3; i++) ctx.fillRect(-16 + i * 3, -3.2, 0.8, 6.4);
  ctx.fillStyle = '#07080b';
  polygon(ctx, [-2, -12.6, -15, -13.2, -15, -9.6]);
  ctx.fill();
  polygon(ctx, [-2, 12.6, -15, 13.2, -15, 9.6]);
  ctx.fill();
  // ducktail + light bar
  ctx.fillStyle = trim;
  ctx.fillRect(-29.5, -12, 3, 24);
  ctx.fillStyle = '#d0102a';
  ctx.fillRect(-30.8, -10.5, 1.5, 21);
}

function drawRally(ctx, car, steerAngle) {
  const { body, trim, accent } = car.livery;
  tyre(ctx, 15, -12.8, 9.5, 4.6, steerAngle);
  tyre(ctx, 15, 12.8, 9.5, 4.6, steerAngle);
  tyre(ctx, -15, -12.8, 9.5, 4.6, 0);
  tyre(ctx, -15, 12.8, 9.5, 4.6, 0);
  // fender flares
  ctx.fillStyle = shade(body, -0.3);
  for (const fx of [15, -15]) {
    roundRect(ctx, fx - 7, -14.6, 14, 4, 2);
    ctx.fill();
    roundRect(ctx, fx - 7, 10.6, 14, 4, 2);
    ctx.fill();
  }
  ctx.fillStyle = bodyGradient(ctx, body, 12.6);
  roundRect(ctx, -26, -12.6, 52, 25.2, 5.5);
  ctx.fill();
  // diagonal livery slash
  ctx.fillStyle = trim;
  polygon(ctx, [26, -12.6, 18, -12.6, 6, 12.6, 14, 12.6]);
  ctx.fill();
  // cabin
  glass(ctx, [12, -9.4, 6, -10.6, 6, 10.6, 12, 9.4]);
  ctx.fillStyle = shade(body, 0.12);
  roundRect(ctx, -15, -10.4, 21, 20.8, 2.5);
  ctx.fill();
  glass(ctx, [-15, -9.6, -19.5, -9, -19.5, 9, -15, 9.6]);
  // roof scoop and number roundel
  ctx.fillStyle = '#121418';
  ctx.fillRect(1, -2.6, 4.5, 5.2);
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(-6.5, 0, 5.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111';
  ctx.font = 'bold 7px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.translate(-6.5, 0);
  ctx.rotate(Math.PI / 2);
  ctx.fillText(String(car.number ?? 1), 0, 0.5);
  ctx.restore();
  // roof spoiler, mud flaps
  ctx.fillStyle = trim;
  ctx.fillRect(-23.5, -11, 3, 22);
  ctx.fillStyle = '#0c0d10';
  ctx.fillRect(-22, -14.6, 1.6, 3.6);
  ctx.fillRect(-22, 11, 1.6, 3.6);
  // four-lamp rally light pod
  ctx.fillStyle = '#1a1c22';
  ctx.fillRect(24.4, -11.5, 2.6, 23);
  ctx.fillStyle = '#fff6c4';
  for (const ly of [-8.6, -2.9, 2.9, 8.6]) {
    ctx.beginPath();
    ctx.arc(26.2, ly, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#c3141f';
  ctx.fillRect(-26.4, -11.5, 1.6, 5);
  ctx.fillRect(-26.4, 6.5, 1.6, 5);
}

const DRAWERS = { formula: drawFormula, gt: drawGt, wedge: drawWedge, rally: drawRally };

/** Draws a car body at the current transform (already translated and rotated to the car). */
export function drawCarBody(ctx, car) {
  const draw = DRAWERS[car.model.kind] ?? drawGt;
  ctx.save();
  ctx.scale(CAR_ART_SCALE, CAR_ART_SCALE);
  draw(ctx, car, car.steer * 0.42);
  ctx.restore();
}

/** Soft drop shadow under a car, offset away from the sun. */
export function drawCarShadow(ctx, car) {
  const L = car.model.length;
  const W = car.model.width;
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  roundRect(ctx, -L / 2 + 3, -W / 2 + 4, L + 2, W + 1, 8);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  roundRect(ctx, -L / 2, -W / 2 + 1, L + 9, W + 7, 11);
  ctx.fill();
}

/** Additive light glows: brake lights, boost exhaust, headlights at night. */
export function drawCarLights(ctx, car, night) {
  const L = car.model.length;
  const rear = -L / 2 - 1;
  const braking = car.brake > 0.1 || car.handbrake;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (braking || night) {
    const strength = braking ? 1 : 0.35;
    for (const side of [-1, 1]) {
      const g = ctx.createRadialGradient(rear, side * 8, 0, rear, side * 8, braking ? 22 : 12);
      g.addColorStop(0, `rgba(255,60,50,${0.95 * strength})`);
      g.addColorStop(0.35, `rgba(255,20,30,${0.45 * strength})`);
      g.addColorStop(1, 'rgba(255,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(rear - 24, side * 8 - 24, 48, 48);
    }
  }
  if (night) {
    const g = ctx.createRadialGradient(L / 2 + 60, 0, 8, L / 2 + 60, 0, 120);
    g.addColorStop(0, 'rgba(255,244,200,0.36)');
    g.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(L / 2, -9);
    ctx.lineTo(L / 2 + 190, -70);
    ctx.lineTo(L / 2 + 190, 70);
    ctx.lineTo(L / 2, 9);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Exhaust flame cone used on launch, upshift pops and drift boost. */
export function drawExhaustFlame(ctx, car, power, flicker) {
  if (power <= 0.02) return;
  const L = car.model.length;
  const rear = -L / 2 - 1;
  const len = 10 + 26 * power * (0.75 + 0.25 * flicker);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const side of car.model.kind === 'formula' ? [0] : [-3.8, 3.8]) {
    const g = ctx.createLinearGradient(rear, 0, rear - len, 0);
    g.addColorStop(0, 'rgba(190,230,255,0.95)');
    g.addColorStop(0.25, 'rgba(255,170,60,0.9)');
    g.addColorStop(1, 'rgba(255,60,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(rear, side - 2.6);
    ctx.quadraticCurveTo(rear - len * 0.6, side - 4.2, rear - len, side);
    ctx.quadraticCurveTo(rear - len * 0.6, side + 4.2, rear, side + 2.6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Renders a standalone preview of a car model (menu cards). */
export function drawCarPreview(canvas, model, livery, number = 1) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const scale = Math.min(w / 74, h / 40) / CAR_ART_SCALE;
  const fake = { model, livery: livery ?? model.livery, steer: 0.35, number, brake: 0, handbrake: false };
  ctx.save();
  ctx.translate(w / 2, h / 2 + 2);
  ctx.scale(scale, scale);
  ctx.rotate(-0.18);
  ctx.save();
  ctx.translate(3, 3);
  drawCarShadow(ctx, fake);
  ctx.restore();
  drawCarBody(ctx, fake);
  ctx.restore();
}
