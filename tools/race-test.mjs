// Headless proof the race works: a full eight-kart simulation to the
// flag, plus unit checks for drift boosts, items, shields and spins.
//   node tools/race-test.mjs

import assert from 'node:assert';
import {
  newRace, startCountdown, stepRace, useItem, player, standings,
  rankOf, TRACK_LEN, LAPS, MAX_SPEED, SEGMENTS,
} from '../game/src/engine.js';
import { PRESETS } from '../game/src/presets.js';
import { render } from '../game/src/render.js';

const IDLE = { up: false, down: false, left: false, right: false, drift: false };
const GAS = { ...IDLE, up: true };

assert.ok(SEGMENTS.length > 300, 'circuit has hundreds of segments');
assert.ok(TRACK_LEN > 60000, 'circuit is a proper lap long');

// Countdown gates the start, then GO.
{
  const s = newRace(42);
  startCountdown(s);
  for (let i = 0; i < 60; i++) stepRace(s, GAS, 1 / 60);
  assert.equal(s.mode, 'countdown', 'still counting down after 1s');
  assert.equal(player(s).speed, 0, 'no moving before the lights');
  for (let i = 0; i < 200 && s.mode === 'countdown'; i++) stepRace(s, GAS, 1 / 60);
  assert.equal(s.mode, 'race', 'lights out -> racing');
  assert.ok(player(s).boostT > 0, 'holding gas earns the launch boost');
}

// Full race: all eight AI-driven karts finish three laps, positions
// are a clean 1..8, items get picked up and used along the way.
{
  const s = newRace(20261223);
  s.autoAll = true;
  startCountdown(s);
  let steps = 0;
  while (!s.karts.every((k) => k.finished) && steps < 60 * 240) {
    stepRace(s, IDLE, 1 / 60);
    steps++;
  }
  assert.ok(s.karts.every((k) => k.finished), `every kart finished (${steps} steps)`);
  const order = standings(s);
  assert.equal(new Set(order.map((k) => k.id)).size, 8, 'standings cover all 8 karts');
  for (let i = 1; i < 8; i++)
    assert.ok(order[i].finishTime >= order[i - 1].finishTime, 'finish times are ordered');
  for (const k of s.karts) {
    assert.equal(k.lap, LAPS, `${k.name} counted ${LAPS} laps`);
    assert.ok(k.bestLap > 8 && k.bestLap < 60, `${k.name} best lap sane (${k.bestLap})`);
    assert.ok(k.dist >= LAPS * TRACK_LEN, `${k.name} crossed the line`);
  }
  assert.ok(s.stats.pickups >= 8, `item crates picked up (${s.stats.pickups})`);
  assert.ok(s.stats.itemsUsed >= 5, `items used (${s.stats.itemsUsed})`);
  const winner = order[0];
  console.log(`full race: winner ${winner.name} in ${winner.finishTime.toFixed(2)}s, ` +
    `player P${rankOf(s, player(s))}, pickups ${s.stats.pickups}, ` +
    `items used ${s.stats.itemsUsed}, spins ${s.stats.spins}`);
}

// Player driving: accelerate, drift-charge, release for boost;
// off-track sand caps speed.
{
  const s = newRace(7);
  s.mode = 'race';
  const me = player(s);
  me.dist = 20000; me.x = 0;
  for (let i = 0; i < 240; i++) stepRace(s, GAS, 1 / 60);
  assert.ok(me.speed > MAX_SPEED * 0.75, `player reaches speed (${Math.round(me.speed)})`);
  const driftInput = { ...GAS, left: true, drift: true };
  for (let i = 0; i < 130; i++) stepRace(s, driftInput, 1 / 60);
  assert.ok(me.drifting && me.driftCharge >= 0.45,
    `drift charges (${me.driftCharge.toFixed(2)})`);
  stepRace(s, GAS, 1 / 60); // release the drift
  assert.ok(!me.drifting && me.boostT > 0, 'releasing drift fires the boost');
  me.boostT = 0; me.x = 1.5; me.speed = MAX_SPEED;
  for (let i = 0; i < 180; i++) { me.x = 1.5; stepRace(s, GAS, 1 / 60); }
  assert.ok(me.speed < MAX_SPEED * 0.62, `sand scrub slows you (${Math.round(me.speed)})`);
}

// Items: boost, shield save, kelp spin, seeker hit.
{
  const s = newRace(9);
  s.mode = 'race';
  const me = player(s);
  const rival = s.karts[1];
  me.dist = 30000; me.x = 0; me.speed = MAX_SPEED * 0.8;
  rival.dist = 33500; rival.x = 0.1; rival.speed = MAX_SPEED * 0.8;

  me.item = 'boost';
  assert.ok(useItem(s, me) && me.boostT > 0 && !me.item, 'Sunburst Boost fires');

  me.item = 'kelp';
  assert.ok(useItem(s, me) && s.hazards.length === 1, 'Kelp Slick drops behind');
  const victim = s.karts[2];
  victim.dist = me.dist - 900; victim.x = me.x; victim.speed = MAX_SPEED * 0.8;
  victim.shieldT = 0;
  stepRace(s, GAS, 1 / 60);
  assert.ok(victim.spinT > 0, 'kelp spins the kart that hits it');

  const shielded = s.karts[3];
  shielded.dist = me.dist - 900; shielded.x = me.x; shielded.speed = MAX_SPEED * 0.8;
  shielded.shieldT = 5;
  s.hazards.push({ dist: ((me.dist - 900) % TRACK_LEN + TRACK_LEN) % TRACK_LEN, x: me.x, owner: 0, age: 3 });
  stepRace(s, GAS, 1 / 60);
  assert.equal(shielded.spinT, 0, 'Bubble Shield eats the kelp');
  assert.equal(shielded.shieldT, 0, 'shield is consumed saving you');

  me.item = 'seeker';
  assert.ok(useItem(s, me) && s.seekers.length === 1, 'Seeker Buoy launches');
  assert.equal(s.seekers[0].targetId, rival.id, 'seeker targets the kart ahead');
  let hit = false;
  for (let i = 0; i < 60 * 6 && !hit; i++) {
    rival.speed = MAX_SPEED * 0.55; // keep the target catchable
    stepRace(s, GAS, 1 / 60);
    hit = rival.spinT > 0;
  }
  assert.ok(hit, 'Seeker Buoy homes in and spins its target');
}

// Lap counter and final-lap flag as the player crosses the line.
{
  const s = newRace(3);
  s.mode = 'race';
  const me = player(s);
  me.dist = TRACK_LEN - 300; me.speed = MAX_SPEED * 0.9; me.lapStart = 0;
  s.raceTime = 21;
  for (let i = 0; i < 30; i++) stepRace(s, GAS, 1 / 60);
  assert.equal(me.lap, 2, 'crossing the line starts lap 2');
  assert.ok(me.bestLap > 15 && me.bestLap < 30, `lap time recorded (${me.bestLap})`);
  me.dist = 2 * TRACK_LEN - 300; me.lap = 2;
  for (let i = 0; i < 30; i++) stepRace(s, GAS, 1 / 60);
  assert.equal(me.lap, 3, 'final lap counted');
  assert.ok(s.finalLapShown, 'FINAL LAP announced');
  me.dist = 3 * TRACK_LEN - 300;
  for (let i = 0; i < 60 && s.mode !== 'finished'; i++) stepRace(s, GAS, 1 / 60);
  assert.equal(s.mode, 'finished', 'crossing after lap 3 finishes the race');
  assert.ok(me.finished && me.finishTime > 0, 'player finish time recorded');
}

// Every screenshot preset renders without throwing and stages the
// state it promises (grid of 8, lap 2 P3, final lap P2 drifting,
// player winning the podium).
{
  const stubCtx = () => {
    const grad = { addColorStop() {} };
    return new Proxy({}, {
      get: (t, prop) => {
        if (prop === 'createLinearGradient') return () => grad;
        if (prop === 'measureText') return () => ({ width: 50 });
        return typeof prop === 'string' ? () => {} : undefined;
      },
      set: () => true,
    });
  };
  for (const name of ['grid', 'race', 'drift', 'finish']) {
    const regions = render(stubCtx(), PRESETS[name](), { time: 0.4 });
    assert.ok(Array.isArray(regions), `${name} preset renders`);
  }
  const race = PRESETS.race();
  assert.equal(player(race).lap, 2);
  assert.equal(rankOf(race, player(race)), 3, 'race preset is P3 of 8');
  assert.ok(player(race).item, 'race preset holds an item');
  const drift = PRESETS.drift();
  assert.equal(player(drift).lap, 3);
  assert.equal(rankOf(drift, player(drift)), 2, 'drift preset is P2 of 8');
  assert.ok(player(drift).drifting && player(drift).driftTier === 2, 'drift preset at max charge');
  const finish = PRESETS.finish();
  assert.equal(rankOf(finish, player(finish)), 1, 'finish preset crosses first');
  assert.ok(finish.karts.every((k) => k.finished), 'finish preset has full results');
}

console.log('race-test: all checks passed');
