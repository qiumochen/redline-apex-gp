// Deterministic showcase scenes for `?shot=<name>&seed=<n>`. Each one runs the real race
// simulation from the grid (the player's car on autopilot) until a moment worth showing,
// then freezes that frame so a screenshot tool can capture it. Nothing is faked: the frame is
// the game's own renderer drawing the simulated state.

import { attachAiDriver } from './ai.js';
import { PHYSICS_STEP } from './physics.js';
import { createRace, raceResults, stepRace } from './race.js';
import { createRng } from './random.js';

const SHOTS = {
  /** Lap 2 at Solara Coast: drifting through the last corner, pack close, finish gantry ahead. */
  cover: { track: 'solara', car: 'kestrel', zoom: 0.8, lap: 2, corner: 'last', drift: true, at: 6 },
  /** The launch at Aether Alpine Pass: lights just went green, six cars leave the snowy grid. */
  start: { track: 'aether', car: 'kestrel', zoom: 0.92, launch: 0.42 },
  /** Kurogane Night Ring, lap 1, first corner: late-braking flick into the pack past the boards. */
  drift: { track: 'kurogane', car: 'helios', zoom: 0.7, lap: 1, corner: 'first', drift: true, lateBrake: 1.25, flickAhead: 0.5, at: -12 },
  /** Winning at Solara Coast with the drift-boost technique; the camera holds on the gantry. */
  finish: { track: 'solara', car: 'kestrel', zoom: 0.8, finish: 0.45, drift: true },
};

function pickCorner(track, which) {
  const corners = track.corners;
  return which === 'last' ? corners[corners.length - 1] : corners[0];
}

/** Steps the race (and its effects) until `done()` or a time limit. */
function runUntil(app, race, done, input, limit = 400) {
  const end = race.time + limit;
  while (race.time < end && !done()) {
    stepRace(race, input);
    app.consumeEvents(race, false);
    app.particles.update(PHYSICS_STEP);
    app.camera.follow(race.player, PHYSICS_STEP);
  }
}

/** Builds and freezes the named scene. Returns false for an unknown name. */
export function stageShot(app, name, seed) {
  const spec = SHOTS[name];
  if (!spec) return false;
  app.frozen = true;
  app.trackId = spec.track;
  app.carId = spec.car;
  app.resize();
  const race = createRace({ trackId: spec.track, carId: spec.car, seed });
  app.loadRace(race);
  app.mode = 'shot';
  const player = race.player;
  const rng = createRng(seed * 31 + 5);

  if (spec.launch) {
    runUntil(app, race, () => race.phase === 'racing' && race.time - race.goTime >= spec.launch, { steer: 0, throttle: 1, brake: 0, handbrake: false });
    app.camera.zoom = spec.zoom;
    app.camera.placeAhead(player, 1);
  } else {
    race.autopilot = true;
    attachAiDriver(player, rng, { catchUp: false, forcedDrift: spec.finish ? spec.drift : false });
    if (spec.finish) {
      runUntil(app, race, () => player.finished && race.time - race.playerFinishedAt >= spec.finish, null);
      app.camera.holdOnFinish(race.track, 0, true);
      app.showResultsNow(raceResults(race));
      app.particles.emitConfetti(app.camera.width, app.camera.height, 170);
      for (let i = 0; i < 70; i++) app.particles.update(1 / 60);
    } else {
      const corner = pickCorner(race.track, spec.corner);
      const n = race.track.count;
      const target = ((spec.fromEntry ? corner.entry : corner.apex) + spec.at + n) % n;
      const aheadOf = (index) => (index - player.sampleIndex + n) % n;
      // Race normally until the lap and the run-up to the chosen corner, then commit to the drift.
      runUntil(app, race, () => player.lap >= spec.lap && aheadOf(target) < 260 && aheadOf(target) > 200, null);
      player.ai.forcedDrift = spec.drift;
      player.ai.lateBrake = spec.lateBrake ?? 1;
      player.ai.flickAhead = spec.flickAhead ?? 0.25;
      runUntil(app, race, () => aheadOf(target) === 0 || aheadOf(target) > n - 6, null, 8);
      app.camera.zoom = spec.zoom;
      app.camera.placeAhead(player, 1);
    }
  }
  app.markShotReady(name);
  return true;
}
