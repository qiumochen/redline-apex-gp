// The four original car models, the rival roster and car state creation.
// Speeds are world units per second (x0.36 = km/h); accelerations units/s².

/** Cars are drawn (and collide) 1.3x their base art size so silhouettes read at a glance. */
export const CAR_ART_SCALE = 1.3;

export const CAR_MODELS = [
  {
    id: 'valkyrie',
    name: 'Valkyrie F-01',
    kind: 'formula',
    blurb: 'Open-wheel downforce queen. Brakes late, carves corners.',
    length: 75,
    width: 34,
    maxSpeed: 845,
    accel: 117,
    brake: 430,
    grip: 266,
    steerRate: 2.7,
    driftGrip: 0.62,
    driftBoost: 0.9,
    curbGrip: 0.9,
    offroadGrip: 0.55,
    offroadSpeed: 0.5,
    livery: { body: '#e23b3b', trim: '#f5f5f5', accent: '#1d1d24' },
    stats: { speed: 4, grip: 5, accel: 4, drift: 2 },
  },
  {
    id: 'kestrel',
    name: 'Kestrel GT-R',
    kind: 'gt',
    blurb: 'Wide-body GT. Loves to slide and fires out of drifts.',
    length: 78,
    width: 36,
    maxSpeed: 835,
    accel: 114,
    brake: 365,
    grip: 262,
    steerRate: 2.6,
    driftGrip: 0.78,
    driftBoost: 1.45,
    curbGrip: 0.92,
    offroadGrip: 0.6,
    offroadSpeed: 0.55,
    livery: { body: '#ff8a1f', trim: '#1b1e2b', accent: '#fff3d6' },
    stats: { speed: 4, grip: 3, accel: 3, drift: 5 },
  },
  {
    id: 'helios',
    name: 'Helios Wedge',
    kind: 'wedge',
    blurb: 'Hyper-car wedge. Fastest flat out; brake early or pay.',
    length: 78,
    width: 35,
    maxSpeed: 905,
    accel: 110,
    brake: 318,
    grip: 258,
    steerRate: 2.4,
    driftGrip: 0.66,
    driftBoost: 1.05,
    curbGrip: 0.86,
    offroadGrip: 0.5,
    offroadSpeed: 0.48,
    livery: { body: '#2c8cff', trim: '#0d1530', accent: '#9ff3ff' },
    stats: { speed: 5, grip: 2, accel: 3, drift: 3 },
  },
  {
    id: 'boreal',
    name: 'Boreal Rally',
    kind: 'rally',
    blurb: 'Compact rally brawler. Explosive launch, shrugs off kerbs.',
    length: 68,
    width: 35,
    maxSpeed: 790,
    accel: 138,
    brake: 372,
    grip: 266,
    steerRate: 2.9,
    driftGrip: 0.72,
    driftBoost: 1.2,
    curbGrip: 1,
    offroadGrip: 0.85,
    offroadSpeed: 0.78,
    livery: { body: '#ffd23f', trim: '#173a2e', accent: '#ffffff' },
    stats: { speed: 3, grip: 4, accel: 5, drift: 4 },
  },
];

/** Five rival drivers; each brings a fixed model and livery so the grid is told apart at a glance. */
export const RIVALS = [
  { name: 'R. Valdés', tag: 'VAL', number: 7, model: 'valkyrie', skill: 0.965, livery: { body: '#14b8a6', trim: '#f8fafc', accent: '#0f172a' } },
  { name: 'K. Moriyama', tag: 'MOR', number: 21, model: 'helios', skill: 0.985, livery: { body: '#e11d48', trim: '#111827', accent: '#fde68a' } },
  { name: 'L. Brandt', tag: 'BRA', number: 33, model: 'kestrel', skill: 0.98, livery: { body: '#f1f5f9', trim: '#2563eb', accent: '#dc2626' } },
  { name: 'A. Novak', tag: 'NOV', number: 12, model: 'boreal', skill: 0.98, livery: { body: '#84cc16', trim: '#1f2937', accent: '#fef08a' } },
  { name: 'S. Duarte', tag: 'DUA', number: 4, model: 'gt-alt', skill: 0.97, livery: { body: '#a855f7', trim: '#fafafa', accent: '#22d3ee' } },
];

export function findCarModel(id) {
  if (id === 'gt-alt') return CAR_MODELS[1];
  return CAR_MODELS.find((m) => m.id === id) ?? CAR_MODELS[1];
}

/** Creates the mutable racing state for one car. */
export function createCar({ model, livery, name, tag, number, isPlayer = false, skill = 1, colorKey }) {
  return {
    model,
    spec: model,
    livery: livery ?? model.livery,
    name,
    tag,
    number,
    isPlayer,
    skill,
    colorKey: colorKey ?? (livery ?? model.livery).body,
    x: 0,
    y: 0,
    angle: 0,
    vx: 0,
    vy: 0,
    angVel: 0,
    steer: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    slip: 0,
    throttle: 0,
    brake: 0,
    handbrake: false,
    drifting: false,
    driftCharge: 0,
    boostTime: 0,
    gear: 1,
    rpm: 900,
    shiftFlash: 0,
    onCurb: false,
    offRoad: false,
    wallContact: 0,
    lastWallHit: -10,
    sampleIndex: -1,
    trackS: 0,
    offset: 0,
    lap: 0,
    lapStart: 0,
    lapTimes: [],
    bestLap: Infinity,
    progress: 0,
    finished: false,
    finishTime: 0,
    place: 0,
    wrongWay: 0,
    launchDelay: 0,
    ai: null,
    wheelTrail: null,
  };
}

/** Builds the six-car field: the player's pick plus the rival roster. */
export function createField(playerModelId) {
  const playerModel = findCarModel(playerModelId);
  const cars = RIVALS.map((r) =>
    createCar({ model: findCarModel(r.model), livery: r.livery, name: r.name, tag: r.tag, number: r.number, skill: r.skill }),
  );
  const player = createCar({ model: playerModel, name: 'YOU', tag: 'YOU', number: 1, isPlayer: true, skill: 1 });
  // Player starts mid-grid (slot 4) so the opening laps are a fight.
  cars.splice(3, 0, player);
  return { cars, player };
}
