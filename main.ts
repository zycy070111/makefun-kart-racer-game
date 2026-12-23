// Ember Bay Grand Prix — an original kart racer (Node 22, stdlib only).
//
// The game is this directory's game/ folder: plain static files a
// desktop browser loads offline (game/index.html plus its ES modules,
// no library and no network request). Eight karts race three laps of
// a sunset harbour circuit in pseudo-3D: a starting grid and countdown
// lights, seven AI rivals on the racing line, item crates (Sunburst
// boost, Bubble shield, Kelp Slick, Seeker Buoy), drift-charged
// boosts, off-track sand, a minimap, speedometer, lap timer and a
// confetti podium.
//
// This program hands the entry in: it copies game/ and screenshots/
// to /output and writes /output/dossier.json with the vendored
// make.fun library. Screenshots are real renders of the game's own
// render() code (tools/record-shots.mjs + tools/rasterize-shots.py;
// the same states open in a browser at
// game/index.html?shot=grid|race|drift|finish).
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps: 160 KiB of dossier text, at most 4 screenshots
// of 256 KiB, game/ within 993 entries / 48 MiB / 1000-byte paths.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`dossier written to ${join(out, 'dossier.json')}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
