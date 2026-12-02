// Visual effects that make a slide or a scrape read without sound: persistent skid marks,
// layered tyre smoke, kerb and grass dust, barrier sparks, launch smoke and finish confetti.

const MAX_SKIDS = 6000;

export class ParticleSystem {
  constructor(rng) {
    this.rng = rng;
    this.smoke = [];
    this.sparks = [];
    this.confetti = [];
    this.skids = new Float32Array(MAX_SKIDS * 5);
    this.skidCount = 0;
    this.skidHead = 0;
    this.smokeColor = [236, 238, 242];
    this.dustColor = [200, 180, 130];
    this.time = 0;
  }

  setTheme(theme) {
    this.smokeColor = theme.smoke;
    this.dustColor = theme.dust;
  }

  clear() {
    this.smoke.length = 0;
    this.sparks.length = 0;
    this.confetti.length = 0;
    this.skidCount = 0;
    this.skidHead = 0;
  }

  emitSmoke(x, y, vx, vy, radius, life, alpha = 0.5, color = this.smokeColor) {
    if (this.smoke.length > 900) this.smoke.shift();
    this.smoke.push({ x, y, vx, vy, r: radius, grow: radius * 1.6, age: 0, life, alpha, color });
  }

  emitSparks(x, y, nx, ny, count, power) {
    const rng = this.rng;
    for (let i = 0; i < count; i++) {
      const spread = rng.range(-1.1, 1.1);
      const back = rng.range(0.2, 1);
      const sp = power * rng.range(0.4, 1.2);
      const dx = -nx * back + -ny * spread;
      const dy = -ny * back + nx * spread;
      if (this.sparks.length > 500) this.sparks.shift();
      this.sparks.push({ x, y, vx: dx * sp, vy: dy * sp, age: 0, life: rng.range(0.18, 0.5) });
    }
  }

  addSkid(x1, y1, x2, y2, strength) {
    const o = this.skidHead * 5;
    this.skids[o] = x1;
    this.skids[o + 1] = y1;
    this.skids[o + 2] = x2;
    this.skids[o + 3] = y2;
    this.skids[o + 4] = strength;
    this.skidHead = (this.skidHead + 1) % MAX_SKIDS;
    this.skidCount = Math.min(MAX_SKIDS, this.skidCount + 1);
  }

  /** Rear wheel contact points of a car in world space. */
  rearWheels(car) {
    const c = Math.cos(car.angle);
    const s = Math.sin(car.angle);
    const back = -car.spec.length * 0.3;
    const side = car.spec.width * 0.38;
    return [
      car.x + c * back - s * -side, car.y + s * back + c * -side,
      car.x + c * back - s * side, car.y + s * back + c * side,
    ];
  }

  /** Turns one physics step's events into marks, smoke and sparks. */
  handleEvents(events, time) {
    const rng = this.rng;
    for (const e of events) {
      if (e.type === 'skid') {
        const car = e.car;
        const w = this.rearWheels(car);
        const trail = car.wheelTrail;
        if (trail && time - trail.t < 0.03) {
          this.addSkid(trail.a, trail.b, w[0], w[1], e.intensity);
          this.addSkid(trail.c, trail.d, w[2], w[3], e.intensity);
        }
        car.wheelTrail = { a: w[0], b: w[1], c: w[2], d: w[3], t: time };
        if (e.intensity > 0.42 && rng.chance(0.55)) {
          const k = rng.chance(0.5) ? 0 : 2;
          this.emitSmoke(w[k], w[k + 1], car.vx * 0.12 + rng.range(-20, 20), car.vy * 0.12 + rng.range(-20, 20), rng.range(9, 15), rng.range(0.9, 1.7), 0.3 + e.intensity * 0.3);
        }
      } else if (e.type === 'scrape') {
        const n = Math.min(8, 1 + Math.floor(e.impact / 60 + e.speed / 260));
        this.emitSparks(e.x, e.y, -e.nx, -e.ny, n, 260 + e.speed * 0.5);
        if (e.impact > 120) this.emitSmoke(e.x, e.y, 0, 0, 14, 0.8, 0.35);
      } else if (e.type === 'contact') {
        if (e.impact > 25) this.emitSparks(e.x, e.y, e.nx, e.ny, Math.min(10, 2 + Math.floor(e.impact / 30)), 300);
      } else if (e.type === 'curb') {
        // A sliding car bottoming out on the kerb throws golden sparks.
        if (e.sliding && rng.chance(0.35)) {
          const w = this.rearWheels(e.car);
          const k = rng.chance(0.5) ? 0 : 2;
          const sp = Math.hypot(e.car.vx, e.car.vy) || 1;
          this.emitSparks(w[k], w[k + 1], e.car.vx / sp, e.car.vy / sp, 2, 220 + sp * 0.3);
        }
        if (rng.chance(0.3)) {
          const w = this.rearWheels(e.car);
          this.emitSmoke(w[0], w[1], 0, 0, 7, 0.5, 0.25, this.dustColor);
        }
      } else if (e.type === 'launch') {
        if (rng.chance(0.5)) {
          const w = this.rearWheels(e.car);
          const k = rng.chance(0.5) ? 0 : 2;
          this.emitSmoke(w[k], w[k + 1], rng.range(-30, 30), rng.range(-30, 30), rng.range(10, 16), rng.range(1, 1.8), 0.55);
        }
      }
    }
  }

  /** Continuous per-car effects: grass/snow spray when off the road. */
  emitCarEffects(cars) {
    const rng = this.rng;
    for (const car of cars) {
      const speed = Math.hypot(car.vx, car.vy);
      if (car.offRoad && speed > 90 && rng.chance(0.6)) {
        const w = this.rearWheels(car);
        const k = rng.chance(0.5) ? 0 : 2;
        this.emitSmoke(w[k], w[k + 1], -car.vx * 0.1, -car.vy * 0.1, rng.range(8, 14), rng.range(0.5, 1.0), 0.45, this.dustColor);
      }
    }
  }

  emitConfetti(width, height, count) {
    const rng = this.rng;
    const colors = ['#f43f5e', '#facc15', '#22d3ee', '#4ade80', '#ffffff', '#a78bfa', '#fb923c'];
    for (let i = 0; i < count; i++) {
      this.confetti.push({
        x: rng.range(0, width),
        y: rng.range(-height * 0.9, -10),
        vx: rng.range(-40, 40),
        vy: rng.range(110, 230),
        spin: rng.range(-9, 9),
        angle: rng.range(0, 6.28),
        size: rng.range(6, 12),
        color: rng.pick(colors),
        phase: rng.range(0, 6.28),
      });
    }
  }

  update(dt) {
    this.time += dt;
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const p = this.smoke[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.smoke.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - dt * 1.5;
      p.vy *= 1 - dt * 1.5;
      p.r += p.grow * dt;
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.sparks.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - dt * 3;
      p.vy *= 1 - dt * 3;
    }
    for (const c of this.confetti) {
      c.y += c.vy * dt;
      c.x += (c.vx + Math.sin(this.time * 3 + c.phase) * 40) * dt;
      c.angle += c.spin * dt;
    }
  }

  /** Skid marks, world space; older marks are fainter. */
  drawSkids(ctx, dark) {
    if (!this.skidCount) return;
    ctx.lineCap = 'round';
    ctx.lineWidth = 4.5;
    const buckets = [0.22, 0.42];
    for (let b = 0; b < 2; b++) {
      ctx.beginPath();
      const half = this.skidCount / 2;
      for (let k = 0; k < this.skidCount; k++) {
        const idx = (this.skidHead - this.skidCount + k + MAX_SKIDS) % MAX_SKIDS;
        const newer = k >= half ? 1 : 0;
        if (newer !== b) continue;
        const o = idx * 5;
        ctx.moveTo(this.skids[o], this.skids[o + 1]);
        ctx.lineTo(this.skids[o + 2], this.skids[o + 3]);
      }
      ctx.strokeStyle = dark ? `rgba(4,4,8,${buckets[b] + 0.15})` : `rgba(18,18,22,${buckets[b]})`;
      ctx.stroke();
    }
  }

  drawSmoke(ctx) {
    for (const p of this.smoke) {
      const t = p.age / p.life;
      const a = p.alpha * (1 - t) * (1 - t) * Math.min(1, p.age * 12);
      if (a < 0.01) continue;
      const [r, g, b] = p.color;
      ctx.fillStyle = `rgba(${r},${g},${b},${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${(a * 0.35).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x - p.r * 0.25, p.y - p.r * 0.25, p.r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawSparks(ctx) {
    if (!this.sparks.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const p of this.sparks) {
      const t = 1 - p.age / p.life;
      ctx.strokeStyle = `rgba(255,${Math.round(170 + 80 * t)},${Math.round(60 * t)},${t.toFixed(3)})`;
      ctx.lineWidth = 2.6 * t + 0.8;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawConfetti(ctx, height) {
    for (const c of this.confetti) {
      if (c.y > height + 20) continue;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);
      ctx.scale(1, Math.abs(Math.cos(c.angle * 1.3)) * 0.8 + 0.2);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
      ctx.restore();
    }
  }
}
