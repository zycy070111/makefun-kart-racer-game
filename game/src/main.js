// Ember Bay Grand Prix — browser shell: canvas, keyboard + mouse,
// the animation loop, and ?shot= preset staging for screenshots.

import { newRace, startCountdown, stepRace, useItem, player, MAX_SPEED } from './engine.js';
import { render, W, H } from './render.js';
import { PRESETS } from './presets.js';
import { KartAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = new KartAudio();

const shotName = new URLSearchParams(location.search).get('shot');
let state = shotName && PRESETS[shotName] ? PRESETS[shotName]() : newRace();
let regions = [];
let seed = 20261223;

const keys = new Set();
const input = { up: false, down: false, left: false, right: false, drift: false };
function refreshInput() {
  input.up = keys.has('KeyW') || keys.has('ArrowUp');
  input.down = keys.has('KeyS') || keys.has('ArrowDown');
  input.left = keys.has('KeyA') || keys.has('ArrowLeft');
  input.right = keys.has('KeyD') || keys.has('ArrowRight');
  input.drift = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyL');
}

function freshRace(mode) {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  state = newRace(seed);
  state.muted = audio.muted;
  if (mode === 'countdown') startCountdown(state);
}

function activate(id) {
  audio.ensure();
  if (id === 'start' || id === 'restart') freshRace('countdown');
  else if (id === 'title') freshRace('title');
  else if (id === 'resume' && state.mode === 'paused') state.mode = 'race';
  else if (id === 'item') useItem(state, player(state));
}

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code))
    e.preventDefault();
  if (e.repeat) return;
  audio.ensure();
  keys.add(e.code);
  refreshInput();
  if (e.code === 'Space' || e.code === 'KeyE' || e.code === 'KeyK') {
    if (state.mode === 'race') useItem(state, player(state));
  } else if (e.code === 'Enter') {
    if (state.mode === 'title') activate('start');
    else if (state.mode === 'finished') activate('restart');
    else if (state.mode === 'paused') activate('title');
  } else if (e.code === 'KeyP' || e.code === 'Escape') {
    if (state.mode === 'race') state.mode = 'paused';
    else if (state.mode === 'paused') state.mode = 'race';
  } else if (e.code === 'KeyR') {
    if (state.mode !== 'title') activate('restart');
  } else if (e.code === 'KeyM') {
    audio.setMuted(!audio.muted);
    state.muted = audio.muted;
  }
});
addEventListener('keyup', (e) => { keys.delete(e.code); refreshInput(); });
addEventListener('blur', () => { keys.clear(); refreshInput(); });

canvas.addEventListener('pointerdown', (e) => {
  audio.ensure();
  canvas.focus();
  const rect = canvas.getBoundingClientRect();
  const mx = (e.clientX - rect.left) / rect.width * W;
  const my = (e.clientY - rect.top) / rect.height * H;
  for (const r of regions) {
    if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) {
      activate(r.id);
      return;
    }
  }
  // Clicking the track during a race fires your item, too.
  if (state.mode === 'race') useItem(state, player(state));
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shotName) {
    stepRace(state, input, dt);
    for (const ev of state.events) audio.play(ev.type);
    const me = player(state);
    audio.engine(me.speed / MAX_SPEED, state.mode === 'race' || state.mode === 'countdown');
  }
  regions = render(ctx, state, { time: now / 1000 });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
canvas.focus();
