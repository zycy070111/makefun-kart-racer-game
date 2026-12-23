// Ember Bay Grand Prix — race engine (DOM-free).
//
// A pseudo-3D kart racer on a sunset harbour circuit. Eight karts race
// three laps: you plus seven AI rivals who follow the racing line,
// pick up item boxes, and use what they find. Items are original to
// Ember Bay: a Sunburst boost, a Bubble shield, a Kelp Slick dropped
// behind you, and a Seeker Buoy that homes in on the kart ahead.
// Drifting through a corner charges sparks; releasing the drift
// fires a boost. Running wide onto the sand scrub bleeds speed.
//
// Everything here is plain state + step functions, so the same module
// drives the browser game, the screenshot presets and the headless
// race test. Distances are in world units along the track centreline;
// lateral position x is in road half-widths (-1..1 is on the asphalt).

export const SEG_LEN = 420;
export const ROAD_W = 2300;
export const CAM_H = 1150;
export const CAM_DEPTH = 0.84;
export const PLAYER_Z = CAM_H * CAM_DEPTH;
export const MAX_SPEED = 11500;
export const LAPS = 3;
export const DRAW_DIST = 84;

export const ITEMS = {
  boost: { name: 'Sunburst Boost', short: 'BOOST', color: '#ff9f2e' },
  shield: { name: 'Bubble Shield', short: 'SHIELD', color: '#39c6e8' },
  kelp: { name: 'Kelp Slick', short: 'KELP', color: '#58c94e' },
  seeker: { name: 'Seeker Buoy', short: 'SEEKER', color: '#ff5252' },
};

const RACERS = [
  { name: 'YOU', color: '#ffcf3f', accent: '#e63b2e', helmet: '#fff3d6', skill: 1 },
  { name: 'MIRA', color: '#ff5d8f', accent: '#7b2ff7', helmet: '#ffd7e6', skill: 0.985 },
  { name: 'BOLT', color: '#2e9bff', accent: '#0b3d91', helmet: '#d9efff', skill: 0.972 },
  { name: 'CORAL', color: '#ff7a45', accent: '#0e7c86', helmet: '#ffe3d3', skill: 0.96 },
  { name: 'PICO', color: '#37c978', accent: '#f2e33c', helmet: '#e4ffe9', skill: 0.95 },
  { name: 'SABLE', color: '#8a5cf6', accent: '#ffcf3f', helmet: '#e9e2ff', skill: 0.94 },
  { name: 'JUNO', color: '#17b8b0', accent: '#ff5d8f', helmet: '#dcfffc', skill: 0.93 },
  { name: 'TANGO', color: '#f2504c', accent: '#2b2d5c', helmet: '#ffe0de', skill: 0.92 },
];

// --- track ---------------------------------------------------------------
// The circuit is built from eased sections: each addRoad() blends the
// curve (and the hill) in, holds it, then blends back out, which is
// what makes the road sweep instead of kink.
function buildTrack() {
  const segments = [];
  let lastY = 0;
  const easeIn = (a, b, t) => a + (b - a) * t * t;
  const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);
  const last = () => segments[segments.length - 1];
  function addSegment(curve, y) {
    const n = segments.length;
    segments.push({
      index: n, curve, sprites: [],
      p1: { world: { y: lastY, z: n * SEG_LEN }, camera: {}, screen: {} },
      p2: { world: { y, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
      looped: false, fog: 0, clip: 0,
    });
    lastY = y;
  }
  function addRoad(enter, hold, leave, curve, dy = 0) {
    const startY = lastY, endY = startY + dy, total = enter + hold + leave;
    for (let n = 0; n < enter; n++)
      addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
    for (let n = 0; n < hold; n++)
      addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
    for (let n = 0; n < leave; n++)
      addSegment(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
  }
  addRoad(25, 0, 0, 0, 0);            // start/finish straight, grandstands
  addRoad(20, 20, 20, 2.0, 420);      // Harbour Rise, sweeping right
  addRoad(15, 0, 0, 0, -220);         // crest straight
  addRoad(18, 18, 18, -5.0, 620);     // Lighthouse Hairpin, hard left
  addRoad(20, 0, 0, 0, -820);         // plunge to the waterfront
  addRoad(22, 22, 22, 3.4, 320);      // Marina Sweep, long right
  addRoad(14, 10, 14, -3.0, 0);       // S-bend left…
  addRoad(14, 10, 14, 3.0, -320);     // …and right, downhill
  addRoad(18, 0, 0, 0, 0);            // beach straight
  addRoad(20, 16, 20, -2.6, 500);     // Sunset Bend, climbing left
  addRoad(25, 0, 0, 0, -500);         // run to the line (net height 0)
  decorate(segments);
  return segments;
}

// Roadside dressing, placed by hand-ish rules so every screenshot has
// palms, lamps, signs and harbour clutter in frame.
function decorate(segments) {
  const N = segments.length;
  const put = (i, type, offset) => segments[((i % N) + N) % N].sprites.push({ type, offset });
  for (let i = 4; i < N; i += 7) put(i, 'palm', i % 14 < 7 ? -1.9 : 2.05);
  for (let i = 9; i < N; i += 11) put(i, 'lamp', i % 22 < 11 ? 1.45 : -1.45);
  for (let i = 16; i < N; i += 23) put(i, 'sign', i % 46 < 23 ? -1.75 : 1.8);
  for (let i = 30; i < N; i += 31) put(i, 'crates', i % 62 < 31 ? 1.7 : -1.7);
  for (let i = 44; i < N; i += 37) put(i, 'umbrella', -2.3);
  for (let i = 60; i < N; i += 41) put(i, 'rock', 2.25);
  for (let i = 3; i <= 21; i += 6) { put(i, 'grandstand', -2.9); put(i + 3, 'grandstand', 2.9); }
  put(96, 'lighthouse', -3.4);
  put(210, 'lighthouse', 3.6);
  put(150, 'boat', -3.8); put(300, 'boat', -3.8); put(355, 'boat', 3.8);
  for (let i = 0; i < N; i += 52) { put(i + 26, 'flags', -1.35); put(i + 26, 'flags', 1.35); }
}

export const SEGMENTS = buildTrack();
export const TRACK_LEN = SEGMENTS.length * SEG_LEN;

export function segmentAt(dist) {
  const i = Math.floor((((dist % TRACK_LEN) + TRACK_LEN) % TRACK_LEN) / SEG_LEN);
  return SEGMENTS[i];
}
export function lapDist(dist) {
  return ((dist % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;
}

// --- race state ----------------------------------------------------------
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function newRace(seed = 20261223) {
  const rng = mulberry(seed);
  // Grid: two columns behind the line, player in slot 6 of 8.
  const gridOrder = [1, 2, 3, 4, 5, 0, 6, 7];
  const karts = RACERS.map((r, id) => {
    const slot = gridOrder.indexOf(id);
    return {
      id, ...r, isPlayer: id === 0,
      dist: -1400 - Math.floor(slot / 2) * 1150,
      x: slot % 2 === 0 ? -0.46 : 0.46,
      speed: 0, steerVis: 0, lean: 0,
      item: null, itemTimer: 0,
      shieldT: 0, boostT: 0, spinT: 0, spinAngle: 0,
      drifting: false, driftDir: 0, driftCharge: 0, driftTier: 0,
      finished: false, finishTime: null,
      lap: 1, lapStart: 0, bestLap: null, lastLap: null,
      lanePhase: rng() * Math.PI * 2, wobble: 0.85 + rng() * 0.3,
    };
  });
  const boxes = [];
  for (const seg of [52, 128, 204, 282, 358])
    for (const x of [-0.55, 0, 0.55])
      boxes.push({ dist: seg * SEG_LEN + 100, x, taken: false, respawn: 0, spin: rng() * 6 });
  return {
    mode: 'title', // title | countdown | race | paused | finished
    karts, boxes, hazards: [], seekers: [], particles: [], messages: [],
    raceTime: 0, countdownT: 0, countdownBeep: 4, goFlash: 0,
    skyOffset: 0, shake: 0, finalLapShown: false,
    events: [], rng, autoAll: false,
    stats: { pickups: 0, itemsUsed: 0, spins: 0, boosts: 0, drifts: 0 },
    muted: false,
  };
}

export function player(state) { return state.karts[0]; }

export function standings(state) {
  return [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.dist - a.dist;
  });
}
export function rankOf(state, kart) {
  return standings(state).indexOf(kart) + 1;
}

export function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

function say(state, text, color = '#ffe9b0') {
  state.messages.unshift({ text, color, t: 3.2 });
  state.messages = state.messages.slice(0, 3);
}
function emit(state, type, kart) { state.events.push({ type, kartId: kart?.id }); }

export function startCountdown(state) {
  state.mode = 'countdown';
  state.countdownT = 3.6;
  state.countdownBeep = 4;
}

// --- items ---------------------------------------------------------------
function rollItem(state, kart) {
  const rank = rankOf(state, kart);
  const r = state.rng();
  if (rank <= 2) return r < 0.4 ? 'kelp' : r < 0.75 ? 'shield' : 'boost';
  if (rank <= 5) return r < 0.3 ? 'boost' : r < 0.55 ? 'seeker' : r < 0.8 ? 'shield' : 'kelp';
  return r < 0.45 ? 'boost' : r < 0.8 ? 'seeker' : 'shield';
}

export function useItem(state, kart) {
  if (!kart.item || kart.finished || state.mode !== 'race') return false;
  const item = kart.item;
  kart.item = null;
  state.stats.itemsUsed++;
  if (item === 'boost') {
    kart.boostT = Math.max(kart.boostT, 2.3);
    state.stats.boosts++;
    if (kart.isPlayer) say(state, 'Sunburst Boost!', '#ffb35c');
  } else if (item === 'shield') {
    kart.shieldT = 9;
    if (kart.isPlayer) say(state, 'Bubble Shield up', '#8fe3ff');
  } else if (item === 'kelp') {
    state.hazards.push({
      dist: lapDist(kart.dist - 900), x: kart.x, owner: kart.id, age: 0,
    });
    if (kart.isPlayer) say(state, 'Kelp Slick dropped', '#a5e89a');
  } else if (item === 'seeker') {
    const ahead = standings(state).filter((k) => k.dist > kart.dist + 400 && !k.finished);
    const target = ahead[ahead.length - 1] || null;
    state.seekers.push({
      dist: kart.dist + 700, x: kart.x, owner: kart.id,
      targetId: target ? target.id : -1, age: 0,
    });
    if (kart.isPlayer) say(state, target ? `Seeker Buoy → ${target.name}` : 'Seeker Buoy away!', '#ff9a94');
    else if (target?.isPlayer) say(state, `${kart.name}'s Seeker Buoy is coming!`, '#ff9a94');
  }
  emit(state, 'item-' + item, kart);
  return true;
}

function spinKart(state, kart, cause) {
  if (kart.shieldT > 0) {
    kart.shieldT = 0;
    emit(state, 'shield-pop', kart);
    if (kart.isPlayer) say(state, 'Shield saved you!', '#8fe3ff');
    return false;
  }
  if (kart.spinT > 0 || kart.finished) return false;
  kart.spinT = 1.5;
  kart.drifting = false; kart.driftCharge = 0;
  state.stats.spins++;
  emit(state, 'spin', kart);
  if (kart.isPlayer) { say(state, cause === 'kelp' ? 'Kelp! You spun out' : 'Hit! You spun out', '#ff9a94'); state.shake = 0.5; }
  return true;
}

// --- particles -----------------------------------------------------------
// Kart-anchored puffs (smoke, sparks, flames) ride with their kart;
// screen-space confetti is flagged. Render projects the anchor.
function puff(state, kart, opts) {
  if (state.particles.length > 420) return;
  state.particles.push({
    kartId: kart.id, dx: 0, dy: 0, vx: 0, vy: 0,
    life: 0.6, maxLife: 0.6, size: 8, color: '#ffffff', kind: 'smoke', ...opts,
  });
}
export function confetti(state, n = 130) {
  const colors = ['#ffcf3f', '#ff5d8f', '#39c6e8', '#58c94e', '#ff7a45', '#b18cff'];
  for (let i = 0; i < n; i++) {
    state.particles.push({
      screen: true, x: state.rng() * 1280, y: -30 - state.rng() * 320,
      vx: -40 + state.rng() * 80, vy: 90 + state.rng() * 150,
      life: 4.5, maxLife: 4.5, size: 5 + state.rng() * 7,
      color: colors[i % colors.length], kind: 'confetti', rot: state.rng() * 6.3,
    });
  }
}

// --- stepping ------------------------------------------------------------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const approach = (v, target, rate, dt) =>
  v < target ? Math.min(target, v + rate * dt) : Math.max(target, v - rate * dt);

function driveAI(state, kart, dt) {
  const seg = segmentAt(kart.dist + 2600);
  const me = player(state);
  let target = MAX_SPEED * (0.84 + kart.skill * 0.13);
  // Mild rubber-banding keeps the pack honest without feeling rigged.
  const gap = kart.dist - me.dist;
  if (!kart.isPlayer && state.mode === 'race') {
    if (gap < -7000) target *= 1.045;
    else if (gap > 9000) target *= 0.965;
  }
  target *= 1 - Math.min(0.30, Math.abs(seg.curve) * 0.045);
  if (Math.abs(kart.x) > 1) target = Math.min(target, MAX_SPEED * 0.45);
  if (kart.boostT > 0) target = MAX_SPEED * 1.42;
  if (kart.spinT > 0) target = MAX_SPEED * 0.12;
  kart.speed = approach(kart.speed, target, kart.speed < target ? 5200 : 9000, dt);

  // Racing line: drift toward the inside of the bend ahead, with a
  // personal wobble so the field doesn't move as one.
  let lane = clamp(-seg.curve * 0.10, -0.62, 0.62)
    + Math.sin(kart.dist * 0.000045 * kart.wobble + kart.lanePhase) * 0.30;
  // Steer around the kart directly ahead, and toward a nearby item box.
  for (const other of state.karts) {
    if (other === kart) continue;
    const dz = other.dist - kart.dist;
    if (dz > 0 && dz < 1500 && Math.abs(other.x - kart.x) < 0.42)
      lane = clamp(other.x + (kart.x <= other.x ? -0.62 : 0.62), -0.85, 0.85);
  }
  if (!kart.item) {
    for (const box of state.boxes) {
      if (box.taken) continue;
      let dz = box.dist - lapDist(kart.dist);
      if (dz < -TRACK_LEN / 2) dz += TRACK_LEN;
      if (dz > 600 && dz < 5200) { lane = box.x; break; }
    }
  }
  const steerRate = 1.15 + (kart.speed / MAX_SPEED) * 0.9;
  const dx = clamp(lane - kart.x, -steerRate * dt, steerRate * dt);
  kart.x = clamp(kart.x + dx, -1.65, 1.65);
  kart.steerVis = clamp(dx / Math.max(dt, 0.001) / 2.2, -1, 1);
  kart.lean = kart.steerVis * 0.5 - seg.curve * 0.03;

  // AI uses what it picks up, after a beat.
  if (kart.item && state.mode === 'race') {
    kart.itemTimer -= dt;
    if (kart.itemTimer <= 0) useItem(state, kart);
  }
  // Occasional AI drift sparks in hard corners, for show.
  if (Math.abs(seg.curve) > 3.4 && kart.speed > MAX_SPEED * 0.6 && state.rng() < dt * 14)
    puff(state, kart, {
      dx: (state.rng() - 0.5) * 0.7, dy: 0.02, vx: -kart.steerVis * 0.8,
      vy: 0.5 + state.rng(), life: 0.35, maxLife: 0.35,
      size: 5 + state.rng() * 5, color: state.rng() < 0.5 ? '#7fd8ff' : '#ffc46b', kind: 'spark',
    });
}

function drivePlayer(state, kart, input, dt) {
  const seg = segmentAt(kart.dist);
  const speedRatio = kart.speed / MAX_SPEED;
  const offroad = Math.abs(kart.x) > 1;
  let maxSpeed = MAX_SPEED;
  if (kart.boostT > 0) maxSpeed = MAX_SPEED * 1.45;
  if (offroad && kart.boostT <= 0) maxSpeed = MAX_SPEED * 0.46;
  if (kart.spinT > 0) maxSpeed = MAX_SPEED * 0.14;

  if (input.up && kart.spinT <= 0)
    kart.speed = approach(kart.speed, maxSpeed, kart.boostT > 0 ? 9500 : 5600, dt);
  else if (input.down)
    kart.speed = approach(kart.speed, -MAX_SPEED * 0.22, 11000, dt);
  else
    kart.speed = approach(kart.speed, 0, offroad ? 5200 : 1500, dt);
  if (kart.speed > maxSpeed)
    kart.speed = approach(kart.speed, maxSpeed, offroad ? 7000 : 2600, dt);

  const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const wantDrift = input.drift && steer !== 0 && kart.speed > MAX_SPEED * 0.42 && kart.spinT <= 0;
  if (wantDrift && !kart.drifting) {
    kart.drifting = true; kart.driftDir = steer; kart.driftCharge = 0;
    state.stats.drifts++;
    emit(state, 'drift-start', kart);
  }
  if (kart.drifting) {
    if (!input.drift || kart.speed < MAX_SPEED * 0.3) {
      // Release: charged sparks become a boost.
      if (kart.driftCharge >= 0.45) {
        kart.boostT = Math.max(kart.boostT, kart.driftCharge >= 1 ? 1.7 : 0.95);
        state.stats.boosts++;
        emit(state, 'drift-boost', kart);
        if (kart.driftCharge >= 1) say(state, 'Perfect drift boost!', '#ffc46b');
      }
      kart.drifting = false; kart.driftCharge = 0; kart.driftTier = 0;
    } else {
      kart.driftCharge = Math.min(1.25, kart.driftCharge + dt * 0.62);
      kart.driftTier = kart.driftCharge >= 1 ? 2 : kart.driftCharge >= 0.45 ? 1 : 0;
      const sparkColor = kart.driftTier === 2 ? '#ff9f2e' : kart.driftTier === 1 ? '#7fd8ff' : '#ffffff';
      for (let i = 0; i < 2; i++)
        puff(state, kart, {
          dx: -kart.driftDir * (0.25 + state.rng() * 0.3), dy: 0.03,
          vx: -kart.driftDir * (0.6 + state.rng()), vy: 0.4 + state.rng() * 1.1,
          life: 0.32, maxLife: 0.32, size: 5 + state.rng() * 6, color: sparkColor, kind: 'spark',
        });
      if (state.rng() < dt * 22)
        puff(state, kart, {
          dx: (state.rng() - 0.5) * 0.8, dy: 0.05, vx: -kart.driftDir * 0.5, vy: 0.7,
          life: 0.7, maxLife: 0.7, size: 13 + state.rng() * 10,
          color: 'rgba(235,240,245,0.55)', kind: 'smoke',
        });
    }
  }
  const steerRate = (1.35 + speedRatio * 1.25) * (kart.drifting ? 1.45 : 1);
  if (kart.spinT <= 0 && kart.speed > 60)
    kart.x += steer * steerRate * dt * Math.min(1, kart.speed / (MAX_SPEED * 0.35));
  // Centrifugal push: the bend throws you toward the outside.
  kart.x -= seg.curve * speedRatio * dt * 0.34;
  kart.x = clamp(kart.x, -1.8, 1.8);
  kart.steerVis = steer;
  kart.lean = steer * 0.55 + (kart.drifting ? kart.driftDir * 0.75 : 0);
  if (offroad && kart.speed > MAX_SPEED * 0.25 && state.rng() < dt * 26)
    puff(state, kart, {
      dx: (state.rng() - 0.5) * 0.9, dy: 0.04, vx: (state.rng() - 0.5) * 0.6, vy: 0.8,
      life: 0.6, maxLife: 0.6, size: 11 + state.rng() * 9,
      color: 'rgba(232,196,138,0.7)', kind: 'smoke',
    });
}

function moveKart(state, kart, dt) {
  const prevDist = kart.dist;
  kart.dist += kart.speed * dt;
  kart.shieldT = Math.max(0, kart.shieldT - dt);
  kart.boostT = Math.max(0, kart.boostT - dt);
  if (kart.spinT > 0) {
    kart.spinT -= dt;
    kart.spinAngle += dt * 11;
    if (kart.spinT <= 0) kart.spinAngle = 0;
  }
  if (kart.boostT > 0 && kart.speed > MAX_SPEED * 0.5) {
    for (let i = 0; i < 2; i++)
      puff(state, kart, {
        dx: (i === 0 ? -0.16 : 0.16), dy: 0.10, vx: (state.rng() - 0.5) * 0.3, vy: -0.4,
        life: 0.22, maxLife: 0.22, size: 12 + state.rng() * 9,
        color: state.rng() < 0.5 ? '#ff9f2e' : '#ffd23f', kind: 'flame',
      });
  }
  // Lap / finish bookkeeping.
  const lapBefore = Math.floor(Math.max(0, prevDist) / TRACK_LEN);
  const lapAfter = Math.floor(Math.max(0, kart.dist) / TRACK_LEN);
  if (lapAfter > lapBefore && !kart.finished) {
    const lapTime = state.raceTime - kart.lapStart;
    if (lapTime > 3) {
      kart.lastLap = lapTime;
      if (kart.bestLap == null || lapTime < kart.bestLap) kart.bestLap = lapTime;
    }
    kart.lapStart = state.raceTime;
    kart.lap = Math.min(LAPS, lapAfter + 1);
    if (kart.isPlayer) {
      if (lapAfter === LAPS - 1 && !state.finalLapShown) {
        state.finalLapShown = true;
        say(state, 'FINAL LAP!', '#ffcf3f');
        emit(state, 'final-lap', kart);
      } else if (lapAfter < LAPS) {
        say(state, `Lap ${kart.lap} — ${fmtTime(lapTime)}`, '#cfe8ff');
        emit(state, 'lap', kart);
      }
    }
  }
  if (!kart.finished && kart.dist >= LAPS * TRACK_LEN) {
    kart.finished = true;
    kart.finishTime = state.raceTime;
    kart.lap = LAPS;
    emit(state, 'finish', kart);
    if (kart.isPlayer) {
      state.mode = 'finished';
      confetti(state, 170);
      say(state, 'FINISH!', '#ffcf3f');
    } else if (state.mode === 'race') {
      say(state, `${kart.name} finished`, '#cfe8ff');
    }
  }
  // Item boxes.
  if (!kart.item && state.mode === 'race') {
    const here = lapDist(kart.dist);
    for (const box of state.boxes) {
      if (box.taken) continue;
      let dz = here - box.dist;
      if (dz < -TRACK_LEN / 2) dz += TRACK_LEN;
      if (dz > -140 && dz < 420 && Math.abs(kart.x - box.x) < 0.34) {
        box.taken = true; box.respawn = 9;
        kart.item = rollItem(state, kart);
        kart.itemTimer = 2.4 + state.rng() * 4.2;
        state.stats.pickups++;
        emit(state, 'pickup', kart);
        if (kart.isPlayer) say(state, `Got ${ITEMS[kart.item].name} — SPACE to use`, '#ffe9b0');
        for (let i = 0; i < 8; i++)
          puff(state, kart, {
            dx: (state.rng() - 0.5) * 0.8, dy: 0.3 + state.rng() * 0.4,
            vx: (state.rng() - 0.5) * 1.4, vy: 0.8 + state.rng(),
            life: 0.5, maxLife: 0.5, size: 6 + state.rng() * 5, color: '#ffe066', kind: 'spark',
          });
        break;
      }
    }
  }
}

export function stepRace(state, input, dt) {
  dt = Math.min(dt, 0.05);
  state.events.length = 0;
  for (const m of state.messages) m.t -= dt;
  state.messages = state.messages.filter((m) => m.t > 0);
  state.shake = Math.max(0, state.shake - dt * 1.6);
  state.goFlash = Math.max(0, state.goFlash - dt);

  // Particles always drift, whatever the mode.
  for (const p of state.particles) {
    p.life -= dt;
    if (p.screen) { p.x += p.vx * dt; p.y += p.vy * dt; p.rot = (p.rot || 0) + dt * 4; }
    else { p.dx += p.vx * dt; p.dy += p.vy * dt; p.vy -= dt * 0.6; }
  }
  state.particles = state.particles.filter((p) => p.life > 0 && (!p.screen || p.y < 760));

  if (state.mode === 'title' || state.mode === 'paused') return state;

  if (state.mode === 'countdown') {
    state.countdownT -= dt;
    const n = Math.ceil(state.countdownT);
    if (n < state.countdownBeep && n >= 1) {
      state.countdownBeep = n;
      emit(state, 'count-' + n, null);
    }
    if (state.countdownT <= 0) {
      state.mode = 'race';
      state.raceTime = 0;
      state.goFlash = 1.1;
      for (const k of state.karts) k.lapStart = 0;
      emit(state, 'go', null);
      say(state, 'GO! GO! GO!', '#7dff8a');
      // Holding the gas through the lights earns a small launch boost.
      if (input.up && !state.autoAll) player(state).boostT = 0.8;
    }
    return state;
  }

  // race or finished (AI keeps circulating behind the podium)
  if (state.mode === 'race') state.raceTime += dt;
  else state.raceTime += dt; // clock keeps running for AI finish times

  for (const box of state.boxes) {
    if (box.taken) { box.respawn -= dt; if (box.respawn <= 0) box.taken = false; }
  }
  for (const kart of state.karts) {
    if (kart.isPlayer && !state.autoAll && state.mode === 'race') drivePlayer(state, kart, input, dt);
    else if (!(kart.isPlayer && state.mode === 'finished')) driveAI(state, kart, dt);
    moveKart(state, kart, dt);
  }
  // Kart-on-kart nudges.
  for (let i = 0; i < state.karts.length; i++) {
    for (let j = i + 1; j < state.karts.length; j++) {
      const a = state.karts[i], b = state.karts[j];
      const dz = a.dist - b.dist;
      if (Math.abs(dz) < 620 && Math.abs(a.x - b.x) < 0.40) {
        const push = (0.40 - Math.abs(a.x - b.x)) * 0.5 * (a.x <= b.x ? -1 : 1);
        a.x = clamp(a.x + push, -1.8, 1.8);
        b.x = clamp(b.x - push, -1.8, 1.8);
        const avg = (a.speed + b.speed) / 2;
        a.speed += (avg - a.speed) * 0.25;
        b.speed += (avg - b.speed) * 0.25;
        if (a.isPlayer || b.isPlayer) emit(state, 'bump', a.isPlayer ? a : b);
      }
    }
  }
  // Kelp slicks.
  for (const hz of state.hazards) {
    hz.age += dt;
    for (const kart of state.karts) {
      if (kart.finished || kart.spinT > 0) continue;
      if (hz.owner === kart.id && hz.age < 2) continue;
      let dz = lapDist(kart.dist) - hz.dist;
      if (dz < -TRACK_LEN / 2) dz += TRACK_LEN;
      if (dz > TRACK_LEN / 2) dz -= TRACK_LEN;
      if (Math.abs(dz) < 300 && Math.abs(kart.x - hz.x) < 0.30) {
        if (spinKart(state, kart, 'kelp')) hz.age = 999;
        else hz.age = 999;
      }
    }
  }
  state.hazards = state.hazards.filter((h) => h.age < 26);
  // Seeker buoys.
  for (const sk of state.seekers) {
    sk.age += dt;
    const target = state.karts[sk.targetId];
    sk.dist += MAX_SPEED * 1.38 * dt;
    if (target && !target.finished) {
      sk.x += clamp(target.x - sk.x, -2.4 * dt, 2.4 * dt);
      if (sk.dist >= target.dist - 260 && sk.dist < target.dist + 900) {
        spinKart(state, target, 'seeker');
        sk.age = 999;
        for (let i = 0; i < 12; i++)
          puff(state, target, {
            dx: (state.rng() - 0.5) * 1.1, dy: 0.2 + state.rng() * 0.6,
            vx: (state.rng() - 0.5) * 2, vy: 0.6 + state.rng() * 1.4,
            life: 0.55, maxLife: 0.55, size: 7 + state.rng() * 7,
            color: i % 2 ? '#ff9a94' : '#ffd23f', kind: 'spark',
          });
      }
    }
    if (state.rng() < dt * 30) {
      const owner = state.karts[sk.owner];
      puff(state, owner, {
        dx: sk.x - owner.x, dy: 0.25, vx: 0, vy: 0.5,
        life: 0.4, maxLife: 0.4, size: 6, color: 'rgba(180,235,255,0.8)', kind: 'smoke',
      });
    }
  }
  state.seekers = state.seekers.filter((s) => s.age < 9);

  const me = player(state);
  state.skyOffset += segmentAt(me.dist).curve * (me.speed / MAX_SPEED) * dt * 14;
  return state;
}
