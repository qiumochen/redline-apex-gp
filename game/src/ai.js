// Rival drivers: follow the racing line, brake for each corner with their own car's brakes and
// grip, pull alongside to pass a slower car, and a gentle catch-up so the pack stays close.

import { clamp, wrapAngle } from './mathx.js';
import { PROFILE_GRIP } from './tracks.js';
import { PHYSICS_STEP as PHYSICS_DT } from './physics.js';

/** Gives a car an AI brain. `style.drift` makes it throw the car sideways into slow corners. */
export function attachAiDriver(car, rng, style = {}) {
  car.ai = {
    phase: rng.range(0, Math.PI * 2),
    wander: rng.range(6, 16),
    passOffset: 0,
    passing: null,
    passSide: 1,
    drift: style.drift ?? false,
    lateBrake: style.lateBrake ?? 1,
    forcedDrift: style.forcedDrift ?? false,
    flickAhead: style.flickAhead ?? 0.25,
    flick: style.flick ?? false,
    catchUp: style.catchUp ?? true,
    handbrakeHold: 0,
    stuckTime: 0,
    recoverUntil: -10,
  };
}

/** Highest speed this car can carry now and still make every corner within its braking reach. */
function safeSpeed(car, track, index) {
  const { speed } = track.speedProfile;
  const n = track.count;
  const gripScale = Math.sqrt(car.spec.grip / PROFILE_GRIP);
  const brake = car.spec.brake * 0.9 * car.ai.lateBrake;
  const v = Math.max(car.forwardSpeed, 0);
  const reach = Math.min(240, Math.ceil((v * v) / (2 * brake) / track.spacing) + 8);
  let best = Infinity;
  for (let k = 0; k <= reach; k += 3) {
    const corner = speed[(index + k) % n] * gripScale;
    const allowed = Math.sqrt(corner * corner + 2 * brake * k * track.spacing);
    if (allowed < best) best = allowed;
  }
  return best;
}

/** Finds the nearest car just ahead on track and close enough to be worth passing. */
function carAhead(car, cars, track) {
  let found = null;
  let bestGap = 260;
  for (const other of cars) {
    if (other === car) continue;
    let gap = other.trackS - car.trackS;
    if (gap < -track.length / 2) gap += track.length;
    if (gap > track.length / 2) gap -= track.length;
    if (gap > 10 && gap < bestGap && Math.abs(other.offset - car.offset) < 46) {
      bestGap = gap;
      found = other;
    }
  }
  return found;
}

/** Writes steering, throttle, brake and handbrake for an AI car into `ctl`. */
export function computeAiControls(car, track, cars, ctl, time, pace = 1) {
  const ai = car.ai;
  const n = track.count;
  const index = car.sampleIndex < 0 ? 0 : car.sampleIndex;
  const v = Math.max(car.forwardSpeed, 0);

  // Overtaking: pick the side with more room behind a slower car and commit to it until clear.
  const limit = track.halfWidth - 22;
  const ahead = carAhead(car, cars, track);
  if (!ai.passing && ahead && ahead.forwardSpeed < v + 25) {
    ai.passing = ahead;
    ai.passSide = ahead.offset > 0 ? -1 : 1;
  }
  let laneTarget = null;
  if (ai.passing) {
    let gap = ai.passing.trackS - car.trackS;
    if (gap < -track.length / 2) gap += track.length;
    if (gap > track.length / 2) gap -= track.length;
    if (gap < -90 || gap > 320) ai.passing = null;
    else laneTarget = clamp(ai.passing.offset + ai.passSide * 62, -limit, limit);
  }
  const look = Math.round((70 + v * 0.3) / track.spacing);
  const t = (index + look) % n;
  const wander = Math.sin(time * 0.6 + ai.phase) * ai.wander;
  const lineTarget = laneTarget ?? track.racingOffset[t] + wander;
  ai.passOffset += clamp(lineTarget - track.racingOffset[t] - ai.passOffset, -140 * PHYSICS_DT, 140 * PHYSICS_DT);
  const lateral = clamp(track.racingOffset[t] + ai.passOffset, -limit, limit);
  const tx = track.xs[t] - track.ty[t] * lateral;
  const ty = track.ys[t] + track.tx[t] * lateral;
  const heading = car.drifting ? Math.atan2(car.vy, car.vx) : car.angle;
  const err = wrapAngle(Math.atan2(ty - car.y, tx - car.x) - heading);
  ctl.steer = clamp(err * 2.8, -1, 1);

  let target = safeSpeed(car, track, index) * car.skill * pace;
  // Not yet alongside: don't drive into the gearbox of the car in front.
  if (ahead && Math.abs(ahead.offset - car.offset) < 34) target = Math.min(target, ahead.forwardSpeed + 25);
  const diff = target - v;
  if (diff > 0) {
    ctl.throttle = clamp(diff / 35, 0.35, 1);
    ctl.brake = 0;
  } else if (diff < -10) {
    ctl.throttle = 0;
    ctl.brake = clamp(-diff / 55, 0.25, 1);
  } else {
    ctl.throttle = 0.3;
    ctl.brake = 0;
  }

  // Drift specialists flick the handbrake when arriving hot into a slow corner.
  const cornerSpeed = track.speedProfile.speed[(index + Math.round((v * ai.flickAhead) / track.spacing)) % n];
  const wantsDrift = (ai.drift || ai.forcedDrift) && v > 280 && v > cornerSpeed * 1.05 && cornerSpeed < 430 && Math.abs(err) > (ai.forcedDrift ? 0.07 : 0.12);
  // A "flick" driver (showcase scenes only) commits to the slide while still braking for the corner.
  const flickIn = ai.flick && v > 300 && v > cornerSpeed * 1.05 && cornerSpeed < 430;
  if ((wantsDrift || flickIn) && ai.handbrakeHold <= 0) ai.handbrakeHold = ai.forcedDrift ? 0.4 : 0.16;
  ai.handbrakeHold = Math.max(0, ai.handbrakeHold - PHYSICS_DT);
  ctl.handbrake = ai.handbrakeHold > 0;
  if (ctl.handbrake) ctl.brake = Math.min(ctl.brake, 0.3);
  if (ctl.handbrake && ai.flick) {
    const turn = Math.sign(track.curvature[(index + Math.round((v * ai.flickAhead) / track.spacing)) % n]);
    ctl.steer = clamp(ctl.steer + turn * 0.5, -1, 1);
  }
}

/** Catch-up pacing: cars behind the player push a little harder, cars far ahead ease off. */
export function paceForGap(gapToPlayer) {
  if (gapToPlayer > 0) return 1 + clamp(gapToPlayer / 2400, 0, 1) * 0.08;
  return 1 - clamp(-gapToPlayer / 1800, 0, 1) * 0.13;
}
