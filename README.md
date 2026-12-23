# makefun-kart-racer-game

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/zycy070111/makefun-kart-racer-game/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/zycy070111/makefun-kart-racer-game/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

**Ember Bay Grand Prix** — an original kart racer that plays offline in a desktop browser from static files, with keyboard and mouse. Eight karts line up on a sunset harbour circuit — grandstands, palms, lighthouses, sailboats, a skyline going gold — and race three laps: Harbour Rise, the Lighthouse Hairpin, the Marina Sweep, the S-bends and Sunset Bend back to the gantry. You start sixth of eight; the other seven are AI rivals who follow the racing line, fight for item crates, and use what they find.

## The race

- **Grid & lights** — two-column starting grid under the Ember Bay gantry, five-light countdown; hold the gas through the lights for a launch boost.
- **Items** — gold crates hand out four original tools: the **Sunburst Boost**, a **Bubble Shield** that eats one hit, a **Kelp Slick** dropped behind you, and a **Seeker Buoy** that homes in on the kart ahead. What you get depends on where you're running: leaders get defensive kit, the back of the pack gets rockets.
- **Drifting** — hold Shift and steer through a corner to charge sparks (white → blue → orange); release for a boost, longer at full charge. Running wide onto the sand scrub bleeds speed, and every bend throws you toward the outside.
- **HUD** — position and lap with a live standings tower, race timer and best lap, a circuit minimap with every kart as a dot, an item slot, an analogue speedometer, and a drift meter. Cross the line first and it's a confetti podium with full results and best laps.

All art is drawn in code on a 1280×720 canvas (segment-projection pseudo-3D road, kerbs, chequered line, crowd-dotted grandstands, name-tagged karts with shadows, drift smoke, boost flames) and all sound is synthesized WebAudio — engine hum that tracks your speed, countdown beeps, pickup and boost cues, a finish jingle. No external assets, no network requests.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
# or simply open game/index.html in a desktop browser
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/game, out/screenshots, out/dossier.json
node tools/race-test.mjs                             # headless proof a full race runs
```

Controls: **W/↑** accelerate, **S/↓** brake/reverse, **A D/← →** steer, **Shift** + steer to drift (release for boost), **Space** (or click) to use an item, **P/Esc** pause, **R** restart, **M** mute, **Enter** to start.

## Code layout

- `game/src/engine.js` — all race rules, DOM-free: the segment-built circuit, kart physics, AI rivals with rubber-banding, items, hazards, seekers, laps, standings, particles. The same module runs in the browser, the screenshot presets and the headless test.
- `game/src/render.js` — every screen drawn to a 1280×720 canvas with plain 2D calls: sunset harbour backdrop, pseudo-3D road with roadside sprites, item crates, rival karts, the full HUD, title grid, countdown, pause and podium. Returns clickable hit-regions each frame.
- `game/src/presets.js` — deterministic screenshot states (`?shot=grid|race|drift|finish`): the starting grid, a lap-2 pack fight, a max-charge final-lap drift, and the winner's podium.
- `game/src/audio.js` — synthesized WebAudio engine hum and cues.
- `game/src/main.js` — canvas sizing, keyboard + mouse input, the animation loop, `?shot=` handling.
- `tools/race-test.mjs` — simulates a full eight-kart race to the flag and asserts lap counting, item use, drift boosts, shield saves and spins.
- `tools/record-shots.mjs` + `tools/rasterize-shots.py` — screenshot pipeline (below).

## Screenshots

No browser was available in the build environment, so `screenshots/` are real renders of the game's own `render()` code: `tools/record-shots.mjs` records its draw calls for the four pinned `?shot=` preset states (built through the real engine), and `tools/rasterize-shots.py` rasterizes those commands with PIL. The identical states open in a browser at `game/index.html?shot=grid`, `?shot=race`, `?shot=drift` and `?shot=finish`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=6syxhnzg&utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
