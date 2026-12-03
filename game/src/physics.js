// Arcade-sim car handling: engine and brakes, grip-limited steering (understeer when a corner
// is taken too fast), handbrake drifts that charge a boost, kerbs, grass, barrier impacts and
// car-to-car contact. Every effect worth showing is pushed to `events` for particles/audio.

import { clamp, wrapAngle } from './mathx.js';
import { locateOnTrack } from './tracks.js';

export const PHYSICS_STEP = 1 / 120;
const GEAR_COUNT = 6;
const GEAR_TOPS = [0.22, 0.38, 0.53, 0.68, 0.84, 1.08];
const MAX_DRIFT_ANGLE = 0.6;

/** Per-car control input. */
export function createControls() {
  return { steer: 0, throttle: 0, brake: 0, handbrake: false };
}

function surfaceUnder(car, track) {
  const absOffset = Math.abs(car.offset);
  const edge = track.halfWidth;
  const kerbed = track.curbs[car.sampleIndex] !== 0;
  car.onCurb = kerbed && absOffset > edge - 12 && absOffset < edge + 10;
  car.offRoad = absOffset > edge + (kerbed ? 10 : 4);
}

function updateGearbox(car, forward, events) {
  const ratio = Math.max(0, forward) / car.spec.maxSpeed;
  let gear = 1;
  while (gear < GEAR_COUNT && ratio > GEAR_TOPS[gear - 1]) gear++;
  const low = gear === 1 ? 0 : GEAR_TOPS[gear - 2];
  const high = GEAR_TOPS[gear - 1];
  const within = clamp((ratio - low) / (high - low), 0, 1);
  const targetRpm = 1100 + within * 7300 + (car.throttle > 0.1 && forward < 40 ? 2600 * car.throttle : 0);
  car.rpm += (targetRpm - car.rpm) * 0.25;
  if (gear > car.gear && forward > 60) {
    car.shiftFlash = 0.16;
    events.push({ type: 'shift', car, x: car.x, y: car.y });
  }
  car.gear = gear;
}

/** Advances one car by `dt` seconds under `ctl` on `track`. */
export function stepCarPhysics(car, ctl, track, dt, events, time) {
  const spec = car.spec;
  locateOnTrack(track, car.x, car.y, car.sampleIndex, car);
  car.sampleIndex = car.index;
  car.trackS = car.s;
  surfaceUnder(car, track);

  let grip = spec.grip;
  let topSpeed = spec.maxSpeed;
  let drag = 0.06;
  if (car.offRoad) {
    grip *= spec.offroadGrip;
    topSpeed *= spec.offroadSpeed;
    drag = 0.9 * (1 - spec.offroadSpeed);
  } else if (car.onCurb) {
    grip *= spec.curbGrip;
    drag += (1 - spec.curbGrip) * 1.2;
  }
  // Tow from the car ahead: a little more top speed and pull (see race.js updateSlipstream).
  const draft = car.draft ?? 0;
  if (draft > 0) topSpeed *= 1 + 0.045 * draft;
  if (car.boostTime > 0) {
    topSpeed *= 1.1;
    car.boostTime = Math.max(0, car.boostTime - dt);
  }

  car.throttle = ctl.throttle;
  car.brake = ctl.brake;
  car.handbrake = ctl.handbrake;
  const steerRate = Math.abs(ctl.steer) > Math.abs(car.steer) ? 5.5 : 8;
  car.steer += clamp(ctl.steer - car.steer, -steerRate * dt, steerRate * dt);

  const cos = Math.cos(car.angle);
  const sin = Math.sin(car.angle);
  let forward = car.vx * cos + car.vy * sin;
  let lateral = -car.vx * sin + car.vy * cos;

  // ---- longitudinal: engine, boost, brakes, drag
  if (ctl.throttle > 0 && forward < -5) {
    forward = Math.min(0, forward + spec.brake * 0.7 * ctl.throttle * dt);
  } else if (ctl.throttle > 0) {
    const ratio = clamp(forward / topSpeed, 0, 1.3);
    let push = spec.accel * ctl.throttle * Math.max(0, 1.08 - ratio * ratio) * (1 + 0.55 * (1 - ratio));
    if (car.boostTime > 0) push += spec.accel * 0.75;
    push += spec.accel * 0.4 * draft;
    forward += push * dt;
  } else if (car.boostTime > 0) {
    forward += spec.accel * 0.5 * dt;
  }
  if (ctl.brake > 0) {
    if (forward > 15) forward = Math.max(0, forward - spec.brake * ctl.brake * (car.offRoad ? 0.6 : 1) * dt);
    else forward = Math.max(-190, forward - 170 * ctl.brake * dt);
  }
  if (ctl.handbrake) forward -= Math.sign(forward) * Math.min(Math.abs(forward), 75 * dt);
  forward -= forward * drag * dt;
  if (forward > topSpeed) forward -= (forward - topSpeed) * 1.6 * dt;
  if (ctl.throttle === 0 && ctl.brake === 0) forward -= Math.sign(forward) * Math.min(Math.abs(forward), 22 * dt);

  // ---- drift state
  const speed = Math.hypot(forward, lateral);
  if (ctl.handbrake && speed > 220 && Math.abs(car.steer) > 0.2) car.drifting = true;
  if (car.drifting && !ctl.handbrake && (Math.abs(car.slip) < 0.08 || speed < 140)) {
    car.drifting = false;
    if (car.driftCharge > 0.22) {
      car.boostTime = Math.max(car.boostTime, car.driftCharge * 1.5 * spec.driftBoost);
      events.push({ type: 'boost', car, x: car.x, y: car.y, amount: car.driftCharge });
    }
    car.driftCharge = 0;
  }
  if (car.drifting && speed > 200 && Math.abs(car.slip) > 0.12) {
    car.driftCharge = Math.min(1, car.driftCharge + dt * 0.5 * spec.driftBoost);
  }

  // ---- yaw: driver demand, limited by grip unless drifting (understeer when too fast)
  const authority = clamp(Math.abs(forward) / 110, 0, 1) / (1 + Math.abs(forward) / 1500);
  const driftGripAccel = grip * (0.9 + spec.driftGrip * 0.36);
  let yawTarget;
  if (car.drifting) {
    // Steering sets the drift angle; the nose is held that far ahead of the direction of travel,
    // which itself swings round at the drift's grip. Counter-steer straightens the car.
    const targetSlip = -car.steer * MAX_DRIFT_ANGLE;
    const travelTurn = Math.abs(car.slip) > 0.02 ? -Math.sign(car.slip) * driftGripAccel / Math.max(speed, 60) : 0;
    yawTarget = clamp(travelTurn + (car.slip - targetSlip) * 6, -4, 4);
  } else {
    const maxYaw = (grip * 1.05) / Math.max(Math.abs(forward), 70);
    yawTarget = clamp(car.steer * spec.steerRate * authority * Math.sign(forward || 1), -maxYaw, maxYaw);
  }
  car.angVel += (yawTarget - car.angVel) * Math.min(1, dt * 12);
  car.angle = wrapAngle(car.angle + car.angVel * dt);

  // ---- lateral grip: friction removes sideways velocity, less of it while sliding
  const ncos = Math.cos(car.angle);
  const nsin = Math.sin(car.angle);
  // Re-express the (unchanged) world velocity in the rotated frame.
  const wvx = cos * forward - sin * lateral;
  const wvy = sin * forward + cos * lateral;
  forward = wvx * ncos + wvy * nsin;
  lateral = -wvx * nsin + wvy * ncos;
  // A committed drift carves a slightly tighter line than pure grip, paid for in scrubbed speed.
  const lateralGrip = (car.drifting ? driftGripAccel : grip * 1.25) * dt;
  const removed = clamp(lateral, -lateralGrip, lateralGrip);
  lateral -= removed;
  // While drifting, part of the scrubbed sideways speed is pushed forward (keeps the drift flowing).
  if (car.drifting && forward > 0) forward += Math.abs(removed) * 0.35;
  car.slip = Math.atan2(lateral, Math.max(Math.abs(forward), 1));
  if (Math.abs(car.slip) > 0.05) forward -= Math.sign(forward) * Math.abs(Math.sin(car.slip)) * (car.drifting ? 70 : 120) * dt;

  car.forwardSpeed = forward;
  car.lateralSpeed = lateral;
  car.vx = ncos * forward - nsin * lateral;
  car.vy = nsin * forward + ncos * lateral;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  updateGearbox(car, forward, events);
  car.shiftFlash = Math.max(0, car.shiftFlash - dt);

  if (car.onCurb && speed > 180) events.push({ type: 'curb', car, x: car.x, y: car.y, speed, sliding: car.drifting || Math.abs(lateral) > 60 });
  if (Math.abs(lateral) > 70 || (ctl.brake > 0.6 && forward > 260) || (car.drifting && speed > 150)) {
    const lockup = ctl.brake > 0.85 && forward > 330 ? 0.3 : 0;
    events.push({ type: 'skid', car, intensity: clamp(Math.abs(lateral) / 260 + (car.drifting ? 0.45 : 0.2) + lockup, 0, 1) });
  }
  collideWithBarrier(car, track, events, time);
}

/** Keeps a car inside the barriers; impacts bounce, scrub speed and throw sparks. */
function collideWithBarrier(car, track, events, time) {
  locateOnTrack(track, car.x, car.y, car.sampleIndex, car);
  const limit = track.wallDistance - car.spec.width * 0.5;
  const over = Math.abs(car.offset) - limit;
  if (over <= 0) {
    car.wallContact = 0;
    return;
  }
  const side = Math.sign(car.offset);
  // Outward normal (right normal is (-ty, tx)).
  const nx = -car.ty * side;
  const ny = car.tx * side;
  car.x -= nx * over;
  car.y -= ny * over;
  const into = car.vx * nx + car.vy * ny;
  const along = Math.hypot(car.vx, car.vy);
  if (into > 0) {
    car.vx -= nx * into * 1.4;
    car.vy -= ny * into * 1.4;
    const scrub = 1 - Math.min(0.32, into / 1800 + 0.04);
    car.vx *= scrub;
    car.vy *= scrub;
    // Nudge the nose back along the barrier.
    const tangentAngle = Math.atan2(car.ty, car.tx);
    const facing = Math.cos(car.angle - tangentAngle) >= 0 ? tangentAngle : tangentAngle + Math.PI;
    car.angle = wrapAngle(car.angle + wrapAngle(facing - car.angle) * Math.min(0.5, into / 900));
    car.angVel *= 0.5;
  }
  car.wallContact = Math.max(into, 0) + along * 0.08;
  car.lastWallHit = time;
  const cx = car.x + nx * car.spec.width * 0.5;
  const cy = car.y + ny * car.spec.width * 0.5;
  events.push({ type: 'scrape', car, x: cx, y: cy, nx, ny, impact: Math.max(0, into), speed: along });
}

/** Two-circle bodies per car; overlapping cars are pushed apart and trade momentum. */
export function resolveCarContacts(cars, events) {
  const offsets = [-0.27, 0.27];
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx0 = b.x - a.x;
      const dy0 = b.y - a.y;
      if (dx0 * dx0 + dy0 * dy0 > 90 * 90) continue;
      const ra = a.spec.width * 0.52;
      const rb = b.spec.width * 0.52;
      for (const oa of offsets) {
        for (const ob of offsets) {
          const ax = a.x + Math.cos(a.angle) * a.spec.length * oa;
          const ay = a.y + Math.sin(a.angle) * a.spec.length * oa;
          const bx = b.x + Math.cos(b.angle) * b.spec.length * ob;
          const by = b.y + Math.sin(b.angle) * b.spec.length * ob;
          const dx = bx - ax;
          const dy = by - ay;
          const d = Math.hypot(dx, dy);
          const min = ra + rb;
          if (d >= min || d < 1e-4) continue;
          const nx = dx / d;
          const ny = dy / d;
          const push = (min - d) * 0.5;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rel < 0) {
            const impulse = -rel * 0.65;
            a.vx -= nx * impulse;
            a.vy -= ny * impulse;
            b.vx += nx * impulse;
            b.vy += ny * impulse;
            events.push({ type: 'contact', a, b, x: (ax + bx) / 2, y: (ay + by) / 2, nx, ny, impact: -rel });
          }
        }
      }
    }
  }
}
