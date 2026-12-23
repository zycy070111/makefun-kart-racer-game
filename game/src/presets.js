// Deterministic screenshot states (?shot=grid|race|drift|finish).
//
// Each preset builds a real race through the engine, then stages it:
// the starting grid under the title, a mid-pack fight on lap 2 with
// item crates ahead, a full-lock drift throwing orange sparks on the
// final lap, and the podium after crossing the line first. The same
// states open in a browser and feed tools/record-shots.mjs.

import { newRace, player, TRACK_LEN, MAX_SPEED, confetti } from './engine.js';

function sparkBurst(state, kart, colors, n, spread = 0.9) {
  for (let i = 0; i < n; i++) {
    const t = i / n;
    state.particles.push({
      kartId: kart.id,
      dx: -0.62 + t * spread, dy: 0.04 + (i % 6) * 0.085,
      vx: -0.9 + t * 0.7, vy: 0.5 + (i % 4) * 0.35,
      life: 0.30, maxLife: 0.32, size: 7 + (i % 4) * 2.5,
      color: colors[i % colors.length], kind: 'spark',
    });
  }
}
function smokeTrail(state, kart, n, color = 'rgba(235,240,245,0.55)') {
  for (let i = 0; i < n; i++) {
    state.particles.push({
      kartId: kart.id,
      dx: -0.45 + (i % 6) * 0.17, dy: 0.05 + Math.floor(i / 6) * 0.13,
      vx: -0.4, vy: 0.6, life: 0.55, maxLife: 0.7,
      size: 15 + (i % 4) * 5, color, kind: 'smoke',
    });
  }
}

export const PRESETS = {
  // Title over the full eight-kart starting grid.
  grid() {
    const state = newRace(7);
    state.mode = 'title';
    state.skyOffset = 40;
    return state;
  },

  // Lap 2, third of eight, item crates ahead, Seeker Buoy in hand.
  race() {
    const state = newRace(11);
    const me = player(state);
    state.mode = 'race';
    state.raceTime = 41.86;
    state.skyOffset = 320;
    const base = TRACK_LEN + 30200; // lap 2, Marina Sweep approach
    const place = (id, dz, x, speedRatio) => {
      const k = state.karts[id];
      k.dist = base + dz; k.x = x; k.speed = MAX_SPEED * speedRatio;
      k.lap = 2; k.lapStart = 22.94; k.bestLap = 21.4 + id * 0.37;
    };
    place(0, 0, -0.18, 0.94);        // you
    place(1, 2650, 0.34, 0.95);      // MIRA ahead
    place(2, 1750, -0.52, 0.93);     // BOLT just ahead, left
    place(3, -900, 0.55, 0.94);      // CORAL on your shoulder
    place(4, -2600, -0.30, 0.92);    // PICO behind
    place(5, 5600, -0.05, 0.96);     // SABLE further up the road
    place(6, -5200, 0.25, 0.90);
    place(7, -8100, -0.55, 0.89);
    // Wait — SABLE at +5600 would make you 4th; pull her back into
    // the pack behind so the HUD honestly reads 3rd of 8.
    state.karts[5].dist = base - 4100;
    me.bestLap = 20.87;
    me.item = 'seeker';
    state.karts[3].shieldT = 6;
    state.karts[2].lean = 0.4;
    // A fresh row of crates right ahead of the pack.
    state.boxes = [-0.55, 0, 0.55].map((x, i) => ({
      dist: (base + 6400) % TRACK_LEN, x, taken: false, respawn: 0, spin: i * 2.1,
    }));
    state.hazards.push({ dist: (base + 4400) % TRACK_LEN, x: -0.48, owner: 1, age: 3 });
    state.messages = [
      { text: 'Got Seeker Buoy — SPACE to use', color: '#ffe9b0', t: 3 },
      { text: 'Lap 2 — 0:20.87', color: '#cfe8ff', t: 3 },
    ];
    smokeTrail(state, state.karts[3], 7);
    sparkBurst(state, state.karts[2], ['#7fd8ff', '#ffffff'], 8, 0.7);
    return state;
  },

  // Final lap, second place, full-lock drift at max charge with a
  // shield up and the leader in reach.
  drift() {
    const state = newRace(13);
    const me = player(state);
    state.mode = 'race';
    state.raceTime = 63.42;
    state.skyOffset = 640;
    const base = 2 * TRACK_LEN + 46800; // lap 3, S-bends
    const place = (id, dz, x, speedRatio) => {
      const k = state.karts[id];
      k.dist = base + dz; k.x = x; k.speed = MAX_SPEED * speedRatio;
      k.lap = 3; k.lapStart = 42.1; k.bestLap = 20.9 + id * 0.3;
    };
    place(0, 0, 0.30, 0.97);
    place(1, 2350, -0.38, 0.94);     // MIRA, the leader
    place(2, -1350, -0.58, 0.95);    // BOLT close behind
    place(3, -3400, 0.45, 0.93);
    place(4, 6100, 0.15, 0.92);      // PICO… would be 2nd; fix below
    place(5, -6100, -0.2, 0.91);
    place(6, -9000, 0.5, 0.90);
    place(7, -12400, -0.45, 0.88);
    state.karts[4].dist = base - 4800;
    me.bestLap = 20.41;
    me.drifting = true;
    me.driftDir = -1;
    me.driftCharge = 1.12;
    me.driftTier = 2;
    me.steerVis = -1;
    me.lean = -1.25;
    me.shieldT = 7;
    me.item = 'boost';
    state.karts[1].lean = -0.5;
    state.karts[2].lean = -0.7;
    state.karts[2].boostT = 1.4;
    state.boxes = [-0.55, 0.55].map((x, i) => ({
      dist: (base + 8200) % TRACK_LEN, x, taken: false, respawn: 0, spin: i * 3,
    }));
    state.seekers.push({ dist: base + 1500, x: -0.08, owner: 0, targetId: 1, age: 0.6 });
    state.messages = [{ text: 'FINAL LAP!', color: '#ffcf3f', t: 3 }];
    sparkBurst(state, me, ['#ff9f2e', '#ffd23f', '#ff7a1e'], 26, 1.15);
    smokeTrail(state, me, 16);
    sparkBurst(state, state.karts[2], ['#7fd8ff', '#ffffff'], 9, 0.7);
    return state;
  },

  // Across the line first: podium, trophy, confetti, full results.
  finish() {
    const state = newRace(17);
    state.mode = 'finished';
    state.skyOffset = 120;
    const times = [64.18, 65.02, 65.87, 67.30, 68.44, 69.91, 71.26, 73.05];
    const order = [0, 1, 3, 2, 5, 4, 6, 7];
    order.forEach((id, i) => {
      const k = state.karts[id];
      k.finished = true;
      k.finishTime = times[i];
      k.dist = 3 * TRACK_LEN + (8 - i) * 900;
      k.lap = 3;
      k.bestLap = 20.41 + i * 0.42;
      k.speed = 0;
    });
    state.raceTime = times[0];
    state.stats.itemsUsed = 5;
    confetti(state, 150);
    // Settle some confetti into the frame for the still.
    for (const p of state.particles) if (p.screen) p.y += 260;
    return state;
  },
};
