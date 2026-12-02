// Chase camera: rotates so the car's direction of travel points up the screen, looks ahead
// with speed, pulls back as speed builds, and shakes on impacts. Also projects world points
// with a height to the screen (2.5D: tall things lean away from the view centre).

import { clamp, damp, wrapAngle } from './mathx.js';

const PERSPECTIVE = 0.0017;

export class ChaseCamera {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.heading = 0;
    this.zoom = 0.9;
    this.width = 1280;
    this.height = 800;
    this.shake = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.anchor = 0.64;
    this.cos = 1;
    this.sin = 0;
    this.time = 0;
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
  }

  /** Pixels per world unit at the current zoom, normalised to an 800 px tall view. */
  get scale() {
    return this.zoom * (this.height / 800);
  }

  /** Snaps behind a car with no easing (race start, screenshots). */
  snapTo(car, zoom = 0.9) {
    this.heading = Math.hypot(car.vx, car.vy) > 80 ? Math.atan2(car.vy, car.vx) : car.angle;
    this.zoom = zoom;
    this.placeAhead(car, 1);
  }

  placeAhead(car, blend) {
    const speed = Math.hypot(car.vx, car.vy);
    const ahead = (this.height * (this.anchor - 0.5)) / this.scale + Math.min(speed * 0.22, 190);
    const tx = car.x + Math.cos(this.heading) * ahead;
    const ty = car.y + Math.sin(this.heading) * ahead;
    this.x += (tx - this.x) * blend;
    this.y += (ty - this.y) * blend;
  }

  /** Eases toward the car: heading follows travel direction, zoom pulls back with speed. */
  follow(car, dt, zoomBias = 0) {
    this.time += dt;
    const speed = Math.hypot(car.vx, car.vy);
    const travel = speed > 80 ? Math.atan2(car.vy, car.vx) : car.angle;
    const want = wrapAngle(travel + wrapAngle(car.angle - travel) * 0.35);
    this.heading = wrapAngle(this.heading + wrapAngle(want - this.heading) * damp(3.2, dt));
    const targetZoom = clamp(0.98 - speed / 2600, 0.66, 0.98) + zoomBias;
    this.zoom += (targetZoom - this.zoom) * damp(1.6, dt);
    this.placeAhead(car, damp(7, dt));
    this.shake = Math.max(0, this.shake - dt * 2.6);
    const s = this.shake * this.shake * 14;
    this.shakeX = Math.sin(this.time * 71) * s;
    this.shakeY = Math.cos(this.time * 53) * s;
  }

  /** Broadcast-style hold over the finish gantry while the field crosses the line. */
  holdOnFinish(track, dt, snap = false) {
    const heading = Math.atan2(track.ty[0], track.tx[0]);
    const ahead = 150;
    const tx = track.xs[0] + track.tx[0] * ahead;
    const ty = track.ys[0] + track.ty[0] * ahead;
    const k = snap ? 1 : damp(2.4, dt);
    this.heading = wrapAngle(this.heading + wrapAngle(heading - this.heading) * k);
    this.zoom += (0.8 - this.zoom) * k;
    this.x += (tx - this.x) * k;
    this.y += (ty - this.y) * k;
    this.shake = 0;
    this.shakeX = 0;
    this.shakeY = 0;
  }

  addShake(amount) {
    this.shake = Math.min(1, this.shake + amount);
  }

  /** Recomputes the rotation terms; call once per frame before drawing. */
  update() {
    const rot = -Math.PI / 2 - this.heading;
    this.cos = Math.cos(rot);
    this.sin = Math.sin(rot);
  }

  /** Applies the world transform to a 2D context (dpr = device pixel ratio). */
  applyWorld(ctx, dpr = 1) {
    const k = this.scale * dpr;
    const a = this.cos * k;
    const b = this.sin * k;
    const ox = (this.width / 2 + this.shakeX) * dpr;
    const oy = (this.height / 2 + this.shakeY) * dpr;
    ctx.setTransform(a, b, -b, a, ox - (a * this.x - b * this.y), oy - (b * this.x + a * this.y));
  }

  worldToScreen(x, y, out = [0, 0]) {
    const dx = x - this.x;
    const dy = y - this.y;
    const k = this.scale;
    out[0] = (this.cos * dx - this.sin * dy) * k + this.width / 2 + this.shakeX;
    out[1] = (this.sin * dx + this.cos * dy) * k + this.height / 2 + this.shakeY;
    return out;
  }

  /** Screen position of a point `h` world units above the ground. */
  project(x, y, h, out = [0, 0]) {
    this.worldToScreen(x, y, out);
    const f = 1 + h * PERSPECTIVE;
    const cx = this.width / 2;
    const cy = this.height / 2;
    out[0] = cx + (out[0] - cx) * f;
    out[1] = cy + (out[1] - cy) * f;
    return out;
  }

  /** Screen direction angle of a world direction. */
  screenAngle(worldAngle) {
    return worldAngle - Math.PI / 2 - this.heading;
  }

  /** World-space radius that covers the whole view (for culling). */
  viewRadius() {
    return Math.hypot(this.width, this.height) / 2 / this.scale + 60;
  }
}
