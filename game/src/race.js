// Race director: grid placement, the five-light start, lap timing, live positions, corner
// judging (clean apex vs. too hot), the finish and the results table. No DOM here, so a whole
// race can be simulated headless.

import { attachAiDriver, computeAiControls, paceForGap } from './ai.js';
import { createField } from './cars.js';
import { clamp } from './mathx.js';
import { createControls, PHYSICS_STEP, resolveCarContacts, stepCarPhysics } from './physics.js';
import { createRng } from './random.js';
import { buildTrack, findTrackDef, PROFILE_GRIP } from './tracks.js';

export const LIGHT_INTERVAL = 0.62;
export const LIGHT_COUNT = 5;

const trackCache = new Map();

/** Builds (once) and returns the drivable model of a track id. */
export function getTrack(id) {
  if (!trackCache.has(id)) trackCache.set(id, buildTrack(findTrackDef(id)));
  return trackCache.get(id);
}

/** Lines the field up on the grid and arms the start lights. */
export function createRace({ trackId, carId, seed = 1, attract = false }) {
  const track = getTrack(trackId);
  const rng = createRng(seed * 7919 + track.count);
  const { cars, player } = createField(carId);
  cars.forEach((car, slot) => {
    const g = track.grid[slot];
    car.x = g.x;
    car.y = g.y;
    car.angle = g.angle;
    car.sampleIndex = g.index;
    car.trackS = g.index * track.spacing;
    car.lap = 0;
    car.launchDelay = car.isPlayer ? 0 : rng.range(0.08, 0.32);
    car.controls = createControls();
    if (!car.isPlayer || attract) attachAiDriver(car, rng);
  });
  const race = {
    track,
    cars,
    player,
    attract,
    rng,
    seed,
    laps: track.laps,
    time: 0,
    phase: 'countdown',
    goTime: LIGHT_INTERVAL * (LIGHT_COUNT + 1) + rng.range(0.25, 0.8),
    lightsOn: 0,
    events: [],
    messages: [],
    fastestLap: Infinity,
    fastestLapCar: null,
    finishOrder: [],
    playerFinishedAt: -1,
    lastApexIndex: -1,
    accumulator: 0,
  };
  updatePositions(race);
  return race;
}

/** Shows a short HUD message (positions, apex verdicts, lap banners). */
export function pushMessage(race, text, color = '#ffffff', duration = 1.6, big = false, kind = text) {
  // A newer message of the same kind (e.g. position change) replaces the old one.
  race.messages = race.messages.filter((m) => m.kind !== kind);
  race.messages.push({ text, color, born: race.time, duration, big, kind });
  if (race.messages.length > 2) race.messages.shift();
}

function updateCountdown(race) {
  const lit = Math.min(LIGHT_COUNT, Math.floor(race.time / LIGHT_INTERVAL));
  if (lit !== race.lightsOn && race.time < race.goTime) {
    race.lightsOn = lit;
    if (lit > 0) race.events.push({ type: 'light', count: lit });
  }
  if (race.time >= race.goTime) {
    race.phase = 'racing';
    race.lightsOn = 0;
    for (const car of race.cars) car.lapStart = race.goTime;
    race.events.push({ type: 'go' });
    if (!race.attract) pushMessage(race, 'GO!', '#4ade80', 1.1, true);
  }
}

function updateLap(race, car, prevS) {
  const L = race.track.length;
  const delta = car.trackS - prevS;
  if (delta < -L / 2) {
    car.lap += 1;
    if (car.lap >= 2) {
      const lapTime = race.time - car.lapStart;
      car.lapTimes.push(lapTime);
      car.lapStart = race.time;
      if (lapTime < car.bestLap) car.bestLap = lapTime;
      if (lapTime < race.fastestLap) {
        race.fastestLap = lapTime;
        race.fastestLapCar = car;
        if (car.isPlayer && !race.attract && car.lap <= race.laps) pushMessage(race, 'FASTEST LAP', '#c084fc', 1.8);
      }
    }
    if (car.lap > race.laps && !car.finished) {
      car.finished = true;
      car.finishTime = race.time - race.goTime;
      race.finishOrder.push(car);
      if (car.isPlayer) {
        race.playerFinishedAt = race.time;
        race.events.push({ type: 'finish', car });
      }
    } else if (car.isPlayer && !race.attract && car.lap === race.laps) {
      pushMessage(race, 'FINAL LAP', '#facc15', 2.0, true);
    }
  } else if (delta > L / 2) {
    car.lap -= 1;
  }
  car.progress = (car.lap - 1) * L + car.trackS;
}

/** Ranks finished cars by finish time, the rest by distance covered. */
export function updatePositions(race) {
  const order = race.cars.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  const player = race.player;
  const before = player.place;
  order.forEach((car, i) => {
    car.place = i + 1;
  });
  race.order = order;
  const settled = race.time - race.goTime > 4;
  if (race.phase === 'racing' && !race.attract && settled && before && player.place !== before && !player.finished) {
    const up = player.place < before;
    pushMessage(race, `P${player.place} ${up ? '▲' : '▼'}`, up ? '#4ade80' : '#f87171', 1.2, false, 'position');
  }
}

/** Judges the player's speed at each apex: brake right and carry speed, or run wide. */
function judgeCorners(race) {
  const car = race.player;
  const track = race.track;
  for (const corner of track.corners) {
    const ahead = (corner.apex - car.sampleIndex + track.count) % track.count;
    if (ahead <= 1 && race.lastApexIndex !== corner.apex) {
      race.lastApexIndex = corner.apex;
      const ideal = corner.apexSpeed * Math.sqrt(car.spec.grip / PROFILE_GRIP);
      const recentWall = race.time - car.lastWallHit < 1.2;
      if (car.offRoad || recentWall) {
        pushMessage(race, 'TOO HOT!', '#fb923c', 1.3);
      } else if (car.forwardSpeed > ideal * 0.86 || car.drifting) {
        pushMessage(race, car.drifting ? 'DRIFT APEX +BOOST' : 'CLEAN APEX +BOOST', '#38bdf8', 1.3);
        car.boostTime = Math.max(car.boostTime, 0.55);
        race.events.push({ type: 'boost', car, x: car.x, y: car.y, amount: 0.3 });
      }
    }
  }
}

function trackWrongWay(race, dt) {
  const car = race.player;
  const dot = Math.cos(car.angle) * race.track.tx[car.sampleIndex] + Math.sin(car.angle) * race.track.ty[car.sampleIndex];
  if (dot < -0.35 && Math.hypot(car.vx, car.vy) > 40) car.wrongWay += dt;
  else car.wrongWay = 0;
}

/**
 * Slipstream: a car running above 130 km/h within ~22 m behind another and roughly in line
 * with it gets `draft` (0..1), which physics turns into a small tow; `draftFrom` is the car
 * it is tucked behind (the renderer draws the air streaks between them).
 */
export function updateSlipstream(race) {
  for (const car of race.cars) {
    car.draft = 0;
    car.draftFrom = null;
    const speed = Math.hypot(car.vx, car.vy);
    if (speed < SLIPSTREAM_MIN_SPEED) continue;
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    for (const other of race.cars) {
      if (other === car) continue;
      const dx = other.x - car.x;
      const dy = other.y - car.y;
      const ahead = dx * fx + dy * fy;
      const side = Math.abs(-dx * fy + dy * fx);
      if (ahead < 50 || ahead > SLIPSTREAM_RANGE || side > 34) continue;
      const strength = (1 - (ahead - 50) / (SLIPSTREAM_RANGE - 50)) * (1 - side / 34);
      if (strength > car.draft) {
        car.draft = strength;
        car.draftFrom = other;
      }
    }
  }
}

const SLIPSTREAM_MIN_SPEED = 361;
const SLIPSTREAM_RANGE = 220;

/** One fixed physics step for the whole field. */
export function stepRace(race, playerInput) {
  const dt = PHYSICS_STEP;
  race.time += dt;
  if (race.phase === 'countdown') {
    updateCountdown(race);
    const revs = playerInput?.throttle ?? 0;
    for (const car of race.cars) {
      const want = car.isPlayer && !race.attract ? 1100 + revs * 6800 : 1100 + (Math.sin(race.time * 3 + car.number) * 0.5 + 0.5) * 2500;
      car.rpm += (want - car.rpm) * 0.08;
      car.throttle = car.isPlayer ? revs : 0.3;
    }
    return;
  }
  const player = race.player;
  updateSlipstream(race);
  for (const car of race.cars) {
    const ctl = car.controls;
    const sinceGo = race.time - race.goTime;
    if (sinceGo < car.launchDelay) {
      // Reaction time: the car sits on the line revving.
      car.rpm += (5200 - car.rpm) * 0.1;
      continue;
    } else if (car.ai && (!car.isPlayer || race.attract || race.autopilot)) {
      let pace = 1;
      if (!race.attract && !car.isPlayer && car.ai.catchUp) pace = paceForGap(player.progress - car.progress);
      if (car.finished) pace = 0.72;
      computeAiControls(car, race.track, race.cars, ctl, race.time, pace);
    } else if (car.isPlayer && car.finished) {
      if (!car.ai) attachAiDriver(car, race.rng, { drift: false, catchUp: false });
      computeAiControls(car, race.track, race.cars, ctl, race.time, 0.7);
    } else if (playerInput) {
      ctl.steer = playerInput.steer;
      ctl.throttle = playerInput.throttle;
      ctl.brake = playerInput.brake;
      ctl.handbrake = playerInput.handbrake;
    }
    const prevS = car.trackS;
    if (sinceGo < 0.6 && ctl.throttle > 0.5) race.events.push({ type: 'launch', car });
    stepCarPhysics(car, ctl, race.track, dt, race.events, race.time);
    updateLap(race, car, prevS);
  }
  resolveCarContacts(race.cars, race.events);
  updatePositions(race);
  if (!race.attract && !player.finished) {
    judgeCorners(race);
    trackWrongWay(race, dt);
  }
  if (!race.attract && player.finished && race.phase === 'racing') race.phase = 'finished';
}

/** Average race pace so far (units/s), a stable yardstick for converting distance to time. */
function referencePace(race) {
  const leader = race.order[0];
  const elapsed = (leader.finished ? leader.finishTime : race.time - race.goTime) || 0;
  const covered = leader.progress + race.track.spacing;
  return elapsed > 1 && covered > 0 ? Math.max(300, covered / elapsed) : 500;
}

/**
 * Seconds each car is behind the leader, in running order: real finish-time gaps between
 * finished cars, distance at the race's average pace otherwise, never smaller than the gap of
 * the car ahead. The leader's entry is 0.
 */
export function gapsToLeader(race) {
  const order = race.order;
  const leader = order[0];
  const pace = referencePace(race);
  let previous = 0;
  return order.map((car, i) => {
    if (i === 0) return 0;
    let gap;
    if (car.finished && leader.finished) gap = car.finishTime - leader.finishTime;
    else gap = (leader.progress - car.progress) / pace;
    gap = Math.max(gap, previous + 0.001);
    previous = gap;
    return gap;
  });
}

/** Results rows: place, driver, car, total time (winner) or gap to the winner, best lap. */
export function raceResults(race) {
  const gaps = gapsToLeader(race);
  return race.order.map((car, i) => ({
    place: car.place,
    name: car.name,
    tag: car.tag,
    car: car.model.name,
    color: car.livery.body,
    isPlayer: car.isPlayer,
    finished: car.finished,
    total: i === 0 ? car.finishTime : null,
    gap: i === 0 ? null : clamp(gaps[i], 0, 999),
    bestLap: car.bestLap,
  }));
}
