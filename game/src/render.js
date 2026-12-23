// Ember Bay Grand Prix — all drawing, plain canvas 2D, no assets.
//
// The road is a classic segment-projection pseudo-3D renderer: the
// circuit is a loop of short segments, each projected from a camera
// behind the player kart, with kerbs, lane paint, roadside sprites
// (palms, lamps, grandstands, lighthouses, sailboats), item crates,
// rival karts with name tags, and a full HUD (position, lap, timer,
// minimap, item slot, speedometer, drift meter). Title, countdown,
// pause and podium screens are drawn here too.
//
// Drawing deliberately uses only paths, ellipses, rects, text and
// linear gradients, so tools/record-shots.mjs can record the exact
// same draw calls headlessly for the screenshots.

import {
  SEGMENTS, SEG_LEN, ROAD_W, CAM_H, CAM_DEPTH, PLAYER_Z, MAX_SPEED,
  TRACK_LEN, LAPS, DRAW_DIST, ITEMS, player, standings, rankOf,
  fmtTime, lapDist,
} from './engine.js';

export const W = 1280, H = 720;
const HORIZON = 372;

// --- small drawing helpers ----------------------------------------------
function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}
function circ(ctx, x, y, r, fill) {
  ctx.beginPath(); ctx.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
  ctx.fillStyle = fill; ctx.fill();
}
function ell(ctx, x, y, rx, ry, fill) {
  ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
  ctx.fillStyle = fill; ctx.fill();
}
function rr(ctx, x, y, w, h, r, fill) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y); ctx.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
  ctx.lineTo(x + w, y + h - r); ctx.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  ctx.lineTo(x + r, y + h); ctx.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  ctx.lineTo(x, y + r); ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
}
function line(ctx, x1, y1, x2, y2, width, color) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  ctx.strokeStyle = color; ctx.lineWidth = Math.max(0.5, width);
  ctx.lineCap = 'round'; ctx.stroke();
}
function text(ctx, s, x, y, size, color, align = 'center', weight = 800) {
  ctx.font = `${weight} ${size}px Verdana, Geneva, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(String(s), x, y);
}
function shadowText(ctx, s, x, y, size, color, align = 'center', weight = 900) {
  text(ctx, s, x + size * 0.045, y + size * 0.06, size, 'rgba(24,10,40,0.55)', align, weight);
  text(ctx, s, x, y, size, color, align, weight);
}
function panel(ctx, x, y, w, h, fill = 'rgba(16,20,44,0.78)') {
  rr(ctx, x + 3, y + 5, w, h, 16, 'rgba(10,6,26,0.35)');
  rr(ctx, x, y, w, h, 16, fill);
  ctx.beginPath();
  ctx.moveTo(x + 16, y + 1.5); ctx.lineTo(x + w - 16, y + 1.5);
  ctx.strokeStyle = 'rgba(255,207,63,0.75)'; ctx.lineWidth = 3; ctx.stroke();
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
function ordinal(n) { return n + (['th', 'st', 'nd', 'rd'][n] || 'th'); }

// Deterministic pseudo-random from an integer (crowd dots, sparkles).
function hash(n) {
  let x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// --- sky, sea, harbour backdrop ------------------------------------------
function drawBackdrop(ctx, state, time) {
  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON + 30);
  sky.addColorStop(0, '#232258');
  sky.addColorStop(0.38, '#6d3a7d');
  sky.addColorStop(0.68, '#d94f70');
  sky.addColorStop(0.9, '#ff8a5c');
  sky.addColorStop(1, '#ffc46b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, HORIZON + 30);

  const off = state.skyOffset;
  // Stars fading in up top.
  for (let i = 0; i < 46; i++) {
    const sx = ((hash(i) * 1500 - off * 0.12) % 1400 + 1400) % 1400 - 60;
    const sy = hash(i + 90) * 150;
    ctx.globalAlpha = 0.25 + hash(i + 7) * 0.6 * (1 - sy / 170);
    circ(ctx, sx, sy, 1.4, '#ffffff');
  }
  ctx.globalAlpha = 1;
  // Sun, low over the harbour, with layered glow.
  const sunX = 905 - ((off * 0.22) % 260), sunY = 318;
  for (const [r, a] of [[150, 0.10], [108, 0.14], [76, 0.20]])
    circ(ctx, sunX, sunY, r, `rgba(255,170,80,${a})`);
  circ(ctx, sunX, sunY, 52, '#ffd98a');
  circ(ctx, sunX, sunY, 44, '#fff0bd');
  // Clouds: flat-bottomed puffs drifting with parallax.
  for (let i = 0; i < 9; i++) {
    const cx = ((hash(i + 31) * 1700 - off * (0.25 + hash(i) * 0.2) + time * 3) % 1600 + 1600) % 1600 - 160;
    const cy = 52 + hash(i + 55) * 190;
    const s = 46 + hash(i + 71) * 70;
    const col = cy < 130 ? 'rgba(88,52,110,0.62)' : 'rgba(255,150,130,0.48)';
    ell(ctx, cx, cy, s, s * 0.24, col);
    circ(ctx, cx - s * 0.42, cy - s * 0.10, s * 0.30, col);
    circ(ctx, cx - s * 0.05, cy - s * 0.20, s * 0.38, col);
    circ(ctx, cx + s * 0.38, cy - s * 0.08, s * 0.28, col);
    ell(ctx, cx, cy + s * 0.15, s * 0.88, s * 0.08, 'rgba(255,205,150,0.30)');
  }
  // Birds.
  ctx.strokeStyle = 'rgba(40,24,60,0.8)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const bx = ((hash(i + 140) * 1500 - off * 0.4 + time * 14) % 1450 + 1450) % 1450 - 80;
    const by = 90 + hash(i + 160) * 130 + Math.sin(time * 2 + i) * 4;
    const f = Math.sin(time * 7 + i * 2) * 4;
    ctx.beginPath();
    ctx.moveTo(bx - 11, by + f); ctx.quadraticCurveTo(bx - 4, by - 5, bx, by);
    ctx.quadraticCurveTo(bx + 4, by - 5, bx + 11, by + f);
    ctx.stroke();
  }
  // Far headland + harbour skyline silhouettes.
  const hillOff = -((off * 0.5) % 640);
  for (let rep = -1; rep < 3; rep++) {
    const bx = hillOff + rep * 640;
    poly(ctx, [[bx, HORIZON], [bx + 120, HORIZON - 74], [bx + 260, HORIZON - 38],
      [bx + 420, HORIZON - 96], [bx + 560, HORIZON - 44], [bx + 640, HORIZON]], 'rgba(62,36,84,0.85)');
  }
  for (let i = 0; i < 26; i++) {
    if (hash(i + 260) < 0.22) continue;
    const bx = ((i * 97 - off * 0.75) % 1500 + 1500) % 1500 - 110;
    const bh = 20 + hash(i + 210) * 58;
    ctx.fillStyle = 'rgba(44,28,72,0.92)';
    ctx.fillRect(bx, HORIZON - bh, 34 + hash(i + 230) * 30, bh);
    for (let wy = 0; wy < 4; wy++)
      for (let wx = 0; wx < 3; wx++)
        if (hash(i * 17 + wy * 3 + wx) > 0.45)
          ctx.fillStyle = 'rgba(255,205,110,0.9)',
          ctx.fillRect(bx + 6 + wx * 13, HORIZON - bh + 8 + wy * 14, 5, 7);
  }
  // Cranes.
  for (const cx0 of [150, 1120]) {
    const cx = cx0 - ((off * 0.75) % 60);
    line(ctx, cx, HORIZON, cx, HORIZON - 118, 6, 'rgba(36,24,64,0.95)');
    line(ctx, cx - 8, HORIZON - 118, cx + 92, HORIZON - 118, 5, 'rgba(36,24,64,0.95)');
    line(ctx, cx, HORIZON - 118, cx + 60, HORIZON - 84, 2.5, 'rgba(36,24,64,0.9)');
    line(ctx, cx + 78, HORIZON - 118, cx + 78, HORIZON - 78, 2, 'rgba(36,24,64,0.9)');
    ctx.fillStyle = 'rgba(36,24,64,0.95)';
    ctx.fillRect(cx + 66, HORIZON - 78, 24, 14);
    circ(ctx, cx, HORIZON - 124, 4, '#ff5252');
  }
  // Ground base (segments paint over most of it): warm sand to dusk grass.
  const gnd = ctx.createLinearGradient(0, HORIZON, 0, H);
  gnd.addColorStop(0, '#c97e52');
  gnd.addColorStop(0.35, '#a9713f');
  gnd.addColorStop(1, '#5d6b35');
  ctx.fillStyle = gnd;
  ctx.fillRect(0, HORIZON, W, H - HORIZON);
  // Sea sparkle band right at the horizon.
  ctx.fillStyle = 'rgba(255,170,110,0.5)';
  ctx.fillRect(0, HORIZON - 3, W, 7);
  for (let i = 0; i < 40; i++) {
    const sx = ((hash(i + 300) * 1400 - off * 0.9) % 1350 + 1350) % 1350 - 35;
    line(ctx, sx, HORIZON + 2 + hash(i + 320) * 5, sx + 14 + hash(i) * 22,
      HORIZON + 2 + hash(i + 320) * 5, 2, 'rgba(255,225,170,0.75)');
  }
}

// --- roadside sprites -----------------------------------------------------
// s is the road half-width in px at the sprite's segment: the natural
// yardstick for how big roadside things should be there.
function drawSprite(ctx, type, sx, baseY, sRaw, segIndex, time) {
  if (sx < -520 || sx > W + 520 || sRaw < 6) return;
  const s = Math.min(sRaw, 540);
  const u = s / 100; // ~1 at a comfortable mid distance
  if (type === 'palm') {
    const hgt = s * 0.92, lean = (hash(segIndex) - 0.5) * s * 0.22;
    ctx.beginPath();
    ctx.moveTo(sx, baseY);
    ctx.quadraticCurveTo(sx + lean * 0.3, baseY - hgt * 0.6, sx + lean, baseY - hgt);
    ctx.strokeStyle = '#7a5230'; ctx.lineWidth = Math.max(2, s * 0.045); ctx.lineCap = 'round';
    ctx.stroke();
    const tx = sx + lean, ty = baseY - hgt;
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.05 + i * 0.11) + hash(segIndex + i) * 0.2;
      const len = s * (0.34 + hash(segIndex + i * 3) * 0.12);
      const ex = tx + Math.cos(a) * len * (i < 4 ? -1 : 1) * 0.9;
      const ey = ty - Math.sin(a) * len * 0.55 + len * 0.34;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo(tx + (ex - tx) * 0.55, ty - len * 0.34, ex, ey);
      ctx.strokeStyle = i % 2 ? '#1f7a4d' : '#2c9a5f';
      ctx.lineWidth = Math.max(1.8, s * 0.046);
      ctx.stroke();
    }
    circ(ctx, tx - s * 0.035, ty + s * 0.03, s * 0.035, '#8a5a2b');
    circ(ctx, tx + s * 0.04, ty + s * 0.045, s * 0.032, '#8a5a2b');
    ell(ctx, sx, baseY + 2, s * 0.16, s * 0.035, 'rgba(60,30,10,0.30)');
  } else if (type === 'lamp') {
    const hgt = s * 0.78;
    line(ctx, sx, baseY, sx, baseY - hgt, Math.max(2, s * 0.028), '#2c2f45');
    const dir = sx < W / 2 ? 1 : -1;
    line(ctx, sx, baseY - hgt, sx + dir * s * 0.16, baseY - hgt + s * 0.03, Math.max(2, s * 0.022), '#2c2f45');
    const lx = sx + dir * s * 0.17, ly = baseY - hgt + s * 0.05;
    circ(ctx, lx, ly, s * 0.085, 'rgba(255,190,90,0.28)');
    circ(ctx, lx, ly, s * 0.045, 'rgba(255,205,110,0.55)');
    circ(ctx, lx, ly, s * 0.026, '#ffe9b0');
  } else if (type === 'sign') {
    const msgs = ['EMBER BAY', 'DRIFT!', 'GO GO GO', '★ ITEMS', '3 LAPS', 'SUNSET GP'];
    const cols = ['#e63b2e', '#0e7c86', '#f28c28', '#7b2ff7', '#1f7a4d', '#d94f70'];
    const k = Math.abs(segIndex) % msgs.length;
    const bw = s * 0.60, bh = s * 0.25, by = baseY - s * 0.58;
    line(ctx, sx - bw * 0.36, baseY, sx - bw * 0.36, by + bh, Math.max(2, s * 0.03), '#4a3826');
    line(ctx, sx + bw * 0.36, baseY, sx + bw * 0.36, by + bh, Math.max(2, s * 0.03), '#4a3826');
    rr(ctx, sx - bw / 2, by, bw, bh, s * 0.04, cols[k]);
    rr(ctx, sx - bw / 2 + 4, by + 4, bw - 8, bh - 8, s * 0.03, 'rgba(255,255,255,0.16)');
    if (bw > 56) text(ctx, msgs[k], sx, by + bh / 2 + 1, Math.min(30, bh * 0.44), '#ffffff');
  } else if (type === 'crates') {
    const bw = s * 0.30;
    ell(ctx, sx, baseY + 2, bw * 0.95, s * 0.04, 'rgba(60,30,10,0.3)');
    rr(ctx, sx - bw * 0.85, baseY - bw * 0.78, bw, bw * 0.78, 3, '#a9763f');
    rr(ctx, sx + bw * 0.05, baseY - bw * 0.62, bw * 0.8, bw * 0.62, 3, '#bf8a4c');
    rr(ctx, sx - bw * 0.45, baseY - bw * 1.42, bw * 0.82, bw * 0.66, 3, '#96682f');
    line(ctx, sx - bw * 0.85, baseY - bw * 0.78, sx + bw * 0.15, baseY, Math.max(1.5, u * 2), 'rgba(90,58,24,0.8)');
    line(ctx, sx + bw * 0.15, baseY - bw * 0.78, sx - bw * 0.85, baseY, Math.max(1.5, u * 2), 'rgba(90,58,24,0.8)');
    ell(ctx, sx + bw * 1.05, baseY - bw * 0.34, bw * 0.30, bw * 0.36, '#0e7c86');
    ell(ctx, sx + bw * 1.05, baseY - bw * 0.68, bw * 0.30, bw * 0.10, '#14a3ad');
  } else if (type === 'umbrella') {
    const hgt = s * 0.52, r = s * 0.42;
    line(ctx, sx, baseY, sx + s * 0.05, baseY - hgt, Math.max(2, s * 0.024), '#e8e2d4');
    for (let i = 0; i < 6; i++) {
      const a1 = Math.PI + (i / 6) * Math.PI, a2 = Math.PI + ((i + 1) / 6) * Math.PI;
      poly(ctx, [[sx + s * 0.05, baseY - hgt],
        [sx + s * 0.05 + Math.cos(a1) * r, baseY - hgt - Math.sin(a1) * r * 0.52],
        [sx + s * 0.05 + Math.cos(a2) * r, baseY - hgt - Math.sin(a2) * r * 0.52]],
        i % 2 ? '#ffffff' : '#ff5d8f');
    }
    rr(ctx, sx - s * 0.22, baseY - s * 0.03, s * 0.5, s * 0.055, 3, '#39c6e8');
  } else if (type === 'rock') {
    poly(ctx, [[sx - s * 0.34, baseY], [sx - s * 0.2, baseY - s * 0.3], [sx + s * 0.02, baseY - s * 0.42],
      [sx + s * 0.3, baseY - s * 0.22], [sx + s * 0.38, baseY]], '#6b6f86');
    poly(ctx, [[sx - s * 0.2, baseY - s * 0.3], [sx + s * 0.02, baseY - s * 0.42],
      [sx + s * 0.1, baseY - s * 0.12], [sx - s * 0.06, baseY - s * 0.1]], '#878ca3');
  } else if (type === 'grandstand') {
    const bw = s * 1.65, bh = s * 0.86, by = baseY - bh;
    ell(ctx, sx, baseY + 3, bw * 0.54, s * 0.05, 'rgba(40,20,40,0.35)');
    rr(ctx, sx - bw / 2, by + bh * 0.18, bw, bh * 0.82, 6, '#33365e');
    for (let row = 0; row < 4; row++) {
      const ry = by + bh * (0.30 + row * 0.17);
      ctx.fillStyle = row % 2 ? '#3f4370' : '#484d80';
      ctx.fillRect(sx - bw / 2 + 6, ry, bw - 12, bh * 0.15);
      const dots = Math.floor(bw / Math.max(9, s * 0.075));
      for (let d = 0; d < dots; d++) {
        const hx = hash(segIndex * 31 + row * 101 + d * 7);
        if (hx < 0.18) continue;
        const cols = ['#ffcf3f', '#ff5d8f', '#7fd8ff', '#ffffff', '#ff7a45', '#a5e89a'];
        circ(ctx, sx - bw / 2 + 12 + d * (bw - 24) / Math.max(1, dots - 1),
          ry + bh * 0.07 + Math.sin(time * 5 + d + row) * s * 0.006,
          Math.max(1.6, s * 0.020), cols[Math.floor(hx * 6) % 6]);
      }
    }
    poly(ctx, [[sx - bw * 0.56, by + bh * 0.20], [sx - bw * 0.44, by], [sx + bw * 0.44, by],
      [sx + bw * 0.56, by + bh * 0.20]], '#e63b2e');
    rr(ctx, sx - bw * 0.40, by + bh * 0.015, bw * 0.80, bh * 0.13, 4, '#fff3d6');
    if (bw > 130) text(ctx, 'EMBER BAY GP', sx, by + bh * 0.085, Math.min(26, bh * 0.095), '#b3271e');
    for (const fx of [-0.5, 0.5]) {
      line(ctx, sx + fx * bw, by + bh * 0.05, sx + fx * bw, by - bh * 0.24, Math.max(2, u * 2.4), '#e8e2d4');
      poly(ctx, [[sx + fx * bw, by - bh * 0.24], [sx + fx * bw + (fx < 0 ? -1 : 1) * s * 0.17, by - bh * 0.185],
        [sx + fx * bw, by - bh * 0.13]], fx < 0 ? '#ffcf3f' : '#39c6e8');
    }
  } else if (type === 'lighthouse') {
    const hgt = s * 1.55, bw = s * 0.34;
    poly(ctx, [[sx - bw * 0.75, baseY], [sx - bw * 0.45, baseY - hgt * 0.82],
      [sx + bw * 0.45, baseY - hgt * 0.82], [sx + bw * 0.75, baseY]], '#f4efe4');
    for (let i = 0; i < 3; i++) {
      const y1 = baseY - hgt * (0.16 + i * 0.24), y2 = y1 - hgt * 0.12;
      const w1 = bw * (0.68 - i * 0.07), w2 = bw * (0.64 - i * 0.07);
      poly(ctx, [[sx - w1, y1], [sx - w2, y2], [sx + w2, y2], [sx + w1, y1]], '#e63b2e');
    }
    rr(ctx, sx - bw * 0.52, baseY - hgt * 0.92, bw * 1.04, hgt * 0.11, 3, '#2c2f45');
    circ(ctx, sx, baseY - hgt * 0.865, s * 0.055, '#ffe9b0');
    circ(ctx, sx, baseY - hgt * 0.865, s * 0.11, 'rgba(255,220,130,0.30)');
    poly(ctx, [[sx - bw * 0.62, baseY - hgt * 0.92], [sx, baseY - hgt * 1.04],
      [sx + bw * 0.62, baseY - hgt * 0.92]], '#2c2f45');
    const beamDir = sx < W / 2 ? 1 : -1;
    poly(ctx, [[sx, baseY - hgt * 0.865],
      [sx + beamDir * s * 1.5, baseY - hgt * 1.02],
      [sx + beamDir * s * 1.5, baseY - hgt * 0.72]], 'rgba(255,230,160,0.13)');
  } else if (type === 'boat') {
    const bw = s * 0.85;
    ell(ctx, sx, baseY + s * 0.02, bw * 0.62, s * 0.05, 'rgba(20,60,90,0.45)');
    poly(ctx, [[sx - bw * 0.5, baseY - s * 0.10], [sx + bw * 0.5, baseY - s * 0.10],
      [sx + bw * 0.34, baseY + s * 0.02], [sx - bw * 0.34, baseY + s * 0.02]], '#8a4a2b');
    line(ctx, sx, baseY - s * 0.10, sx, baseY - s * 0.78, Math.max(2, s * 0.022), '#5a3a22');
    poly(ctx, [[sx + s * 0.03, baseY - s * 0.76], [sx + s * 0.03, baseY - s * 0.16],
      [sx + bw * 0.44, baseY - s * 0.16]], '#ffffff');
    poly(ctx, [[sx - s * 0.03, baseY - s * 0.68], [sx - s * 0.03, baseY - s * 0.16],
      [sx - bw * 0.36, baseY - s * 0.16]], '#ffb3c8');
    poly(ctx, [[sx, baseY - s * 0.78], [sx + s * 0.16, baseY - s * 0.735], [sx, baseY - s * 0.69]], '#ffcf3f');
  } else if (type === 'flags') {
    const hgt = s * 0.66;
    line(ctx, sx, baseY, sx, baseY - hgt, Math.max(2, s * 0.024), '#e8e2d4');
    const cols = ['#ff5d8f', '#ffcf3f', '#39c6e8', '#58c94e'];
    for (let i = 0; i < 3; i++) {
      const fy = baseY - hgt + i * s * 0.13;
      const dir = sx < W / 2 ? 1 : -1;
      poly(ctx, [[sx, fy], [sx + dir * s * 0.20, fy + s * 0.05], [sx, fy + s * 0.10]],
        cols[(segIndex + i) % 4]);
    }
  }
}

// --- karts -----------------------------------------------------------------
// Rear three-quarter-ish view: big rear tyres, wing, driver + helmet,
// exhausts, number plate. lean shifts the top of the kart sideways.
export function drawKart(ctx, cx, baseY, w, kart, time, opts = {}) {
  const spinScale = kart.spinT > 0 ? Math.max(0.22, Math.abs(Math.cos(kart.spinAngle))) : 1;
  const ww = w * spinScale;
  const h = w * 0.80;
  const leanX = (opts.lean ?? kart.lean ?? 0) * w * 0.125;
  ell(ctx, cx, baseY + h * 0.015, w * 0.56, h * 0.085, 'rgba(24,12,28,0.38)');
  // Boost flames first, behind everything.
  if (kart.boostT > 0 && opts.flames !== false) {
    for (const side of [-1, 1]) {
      const fx = cx + side * ww * 0.15, fy = baseY - h * 0.13;
      const fl = h * (0.30 + Math.sin(time * 46 + kart.id * 3 + side) * 0.07);
      poly(ctx, [[fx - ww * 0.055, fy], [fx + ww * 0.055, fy], [fx, fy + fl]], '#ff7a1e');
      poly(ctx, [[fx - ww * 0.032, fy], [fx + ww * 0.032, fy], [fx, fy + fl * 0.66]], '#ffd23f');
      poly(ctx, [[fx - ww * 0.016, fy], [fx + ww * 0.016, fy], [fx, fy + fl * 0.38]], '#fff6d8');
    }
  }
  // Rear tyres.
  for (const side of [-1, 1]) {
    const tx = cx + side * ww * 0.40 - ww * 0.115;
    rr(ctx, tx, baseY - h * 0.36, ww * 0.23, h * 0.36, ww * 0.07, '#1b1d28');
    rr(ctx, tx + ww * 0.03, baseY - h * 0.33, ww * 0.17, h * 0.30, ww * 0.05, '#262936');
    circ(ctx, cx + side * ww * 0.40, baseY - h * 0.17, ww * 0.062, '#c8ccd8');
    circ(ctx, cx + side * ww * 0.40, baseY - h * 0.17, ww * 0.030, '#6b7086');
    for (let t = 0; t < 3; t++)
      line(ctx, tx + ww * 0.02, baseY - h * (0.08 + t * 0.11),
        tx + ww * 0.21, baseY - h * (0.08 + t * 0.11), Math.max(1, w * 0.012), 'rgba(255,255,255,0.14)');
  }
  // Side pods.
  for (const side of [-1, 1]) {
    rr(ctx, cx + side * ww * 0.30 - ww * 0.11 + leanX * 0.4, baseY - h * 0.34,
      ww * 0.22, h * 0.20, ww * 0.06, kart.accent);
  }
  // Body shell.
  poly(ctx, [
    [cx - ww * 0.36, baseY - h * 0.10], [cx - ww * 0.30 + leanX * 0.5, baseY - h * 0.50],
    [cx + ww * 0.30 + leanX * 0.5, baseY - h * 0.50], [cx + ww * 0.36, baseY - h * 0.10],
  ], kart.color);
  poly(ctx, [
    [cx - ww * 0.36, baseY - h * 0.10], [cx - ww * 0.335, baseY - h * 0.26],
    [cx + ww * 0.335, baseY - h * 0.26], [cx + ww * 0.36, baseY - h * 0.10],
  ], 'rgba(0,0,0,0.18)');
  // Centre stripe + number plate.
  poly(ctx, [
    [cx - ww * 0.075 + leanX * 0.3, baseY - h * 0.12], [cx - ww * 0.06 + leanX * 0.5, baseY - h * 0.50],
    [cx + ww * 0.06 + leanX * 0.5, baseY - h * 0.50], [cx + ww * 0.075 + leanX * 0.3, baseY - h * 0.12],
  ], kart.accent);
  if (w > 54) {
    rr(ctx, cx - ww * 0.115 + leanX * 0.35, baseY - h * 0.40, ww * 0.23, h * 0.20, ww * 0.03, '#fff8ea');
    text(ctx, kart.id + 1, cx + leanX * 0.35, baseY - h * 0.295, h * 0.155, '#23233d');
  }
  // Rear lights + exhausts.
  for (const side of [-1, 1]) {
    rr(ctx, cx + side * ww * 0.26 - ww * 0.045, baseY - h * 0.205, ww * 0.09, h * 0.045,
      ww * 0.02, '#ff3b30');
    circ(ctx, cx + side * ww * 0.15, baseY - h * 0.125, ww * 0.045, '#9aa0b4');
    circ(ctx, cx + side * ww * 0.15, baseY - h * 0.125, ww * 0.027, '#2c2f3d');
  }
  // Seat + driver torso + arms.
  rr(ctx, cx - ww * 0.20 + leanX * 0.7, baseY - h * 0.66, ww * 0.40, h * 0.30, ww * 0.08, '#23233d');
  poly(ctx, [
    [cx - ww * 0.17 + leanX * 0.8, baseY - h * 0.42], [cx - ww * 0.13 + leanX, baseY - h * 0.72],
    [cx + ww * 0.13 + leanX, baseY - h * 0.72], [cx + ww * 0.17 + leanX * 0.8, baseY - h * 0.42],
  ], kart.accent);
  poly(ctx, [
    [cx - ww * 0.05 + leanX * 0.9, baseY - h * 0.44], [cx - ww * 0.04 + leanX, baseY - h * 0.72],
    [cx + ww * 0.04 + leanX, baseY - h * 0.72], [cx + ww * 0.05 + leanX * 0.9, baseY - h * 0.44],
  ], kart.color);
  for (const side of [-1, 1]) {
    line(ctx, cx + side * ww * 0.13 + leanX, baseY - h * 0.66,
      cx + side * ww * 0.27 + leanX * 0.6, baseY - h * 0.50,
      Math.max(2, ww * 0.075), kart.color);
    circ(ctx, cx + side * ww * 0.27 + leanX * 0.6, baseY - h * 0.50, ww * 0.045, '#f2c79b');
  }
  // Rear wing on struts.
  for (const side of [-1, 1])
    line(ctx, cx + side * ww * 0.20 + leanX * 0.6, baseY - h * 0.46,
      cx + side * ww * 0.24 + leanX, baseY - h * 0.80, Math.max(2, ww * 0.035), '#23233d');
  rr(ctx, cx - ww * 0.47 + leanX, baseY - h * 0.90, ww * 0.94, h * 0.125, ww * 0.035, kart.accent);
  rr(ctx, cx - ww * 0.47 + leanX, baseY - h * 0.90, ww * 0.94, h * 0.045, ww * 0.02, 'rgba(255,255,255,0.35)');
  for (const side of [-1, 1])
    rr(ctx, cx + side * ww * 0.47 - ww * 0.028 + leanX, baseY - h * 0.945,
      ww * 0.056, h * 0.21, ww * 0.02, kart.color);
  // Helmet (drawn over the wing struts, under nothing else).
  const hx = cx + leanX * 1.05, hy = baseY - h * 0.80, hr = ww * 0.165;
  circ(ctx, hx, hy, hr, kart.helmet);
  poly(ctx, [[hx - hr * 0.34, hy - hr * 0.94], [hx + hr * 0.34, hy - hr * 0.94],
    [hx + hr * 0.30, hy + hr * 0.55], [hx - hr * 0.30, hy + hr * 0.55]], kart.color);
  rr(ctx, hx - hr * 0.98, hy - hr * 0.18, hr * 1.96, hr * 0.42, hr * 0.18, 'rgba(28,30,52,0.88)');
  ell(ctx, hx - hr * 0.42, hy - hr * 0.52, hr * 0.30, hr * 0.16, 'rgba(255,255,255,0.75)');
  // Bubble shield.
  if (kart.shieldT > 0) {
    ell(ctx, cx + leanX * 0.5, baseY - h * 0.46, w * 0.60, h * 0.58, 'rgba(90,210,245,0.16)');
    ctx.beginPath();
    ctx.ellipse(cx + leanX * 0.5, baseY - h * 0.46, w * 0.60, h * 0.58, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(140,230,255,0.85)'; ctx.lineWidth = Math.max(2, w * 0.014); ctx.stroke();
    ell(ctx, cx - w * 0.30, baseY - h * 0.82, w * 0.13, h * 0.07, 'rgba(255,255,255,0.55)');
  }
  if (opts.tag && w > 40) drawNameTag(ctx, cx, baseY - h * 1.16 - 14, kart);
}

export function drawNameTag(ctx, cx, ty, kart) {
  const label = kart.isPlayer ? 'YOU' : kart.name;
  const tw = Math.max(50, label.length * 11 + 30);
  rr(ctx, cx - tw / 2, ty - 12, tw, 24, 12,
    kart.isPlayer ? 'rgba(255,207,63,0.96)' : 'rgba(16,20,44,0.82)');
  circ(ctx, cx - tw / 2 + 14, ty, 6, kart.color);
  text(ctx, label, cx + 8, ty + 1, 14, kart.isPlayer ? '#4a2c00' : '#ffffff');
  poly(ctx, [[cx - 6, ty + 12], [cx + 6, ty + 12], [cx, ty + 20]],
    kart.isPlayer ? 'rgba(255,207,63,0.96)' : 'rgba(16,20,44,0.82)');
}

// --- item crates / hazards / seekers --------------------------------------
function drawItemBox(ctx, cx, cy, size, time, spin) {
  const bob = Math.sin(time * 3.2 + spin) * size * 0.07;
  const y = cy + bob;
  const s = size;
  circ(ctx, cx, y, s * 0.66, 'rgba(255,205,80,0.14)');
  circ(ctx, cx, y, s * 0.52, 'rgba(255,220,130,0.16)');
  const skew = Math.sin(time * 2.4 + spin) * s * 0.10;
  // Side + top faces, then the glowing front.
  poly(ctx, [[cx + s * 0.34, y - s * 0.34], [cx + s * 0.52 + skew, y - s * 0.52],
    [cx + s * 0.52 + skew, y + s * 0.16], [cx + s * 0.34, y + s * 0.34]], '#0e7c86');
  poly(ctx, [[cx - s * 0.34, y - s * 0.34], [cx - s * 0.16 + skew, y - s * 0.52],
    [cx + s * 0.52 + skew, y - s * 0.52], [cx + s * 0.34, y - s * 0.34]], '#ffd23f');
  const g = ctx.createLinearGradient(cx, y - s * 0.36, cx, y + s * 0.36);
  g.addColorStop(0, '#ffe98a'); g.addColorStop(0.55, '#ffb35c'); g.addColorStop(1, '#ff7a45');
  rr(ctx, cx - s * 0.36, y - s * 0.36, s * 0.72, s * 0.72, s * 0.10, g);
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.36, y); ctx.lineTo(cx + s * 0.36, y);
  ctx.moveTo(cx, y - s * 0.36); ctx.lineTo(cx, y + s * 0.36);
  ctx.strokeStyle = 'rgba(146,64,14,0.55)'; ctx.lineWidth = Math.max(1.5, s * 0.045); ctx.stroke();
  // Four-point star.
  const r = s * 0.24, q = s * 0.075;
  poly(ctx, [[cx, y - r], [cx + q, y - q], [cx + r, y], [cx + q, y + q],
    [cx, y + r], [cx - q, y + q], [cx - r, y], [cx - q, y - q]], '#ffffff');
  for (let i = 0; i < 3; i++) {
    const a = time * 2.6 + spin + i * 2.1;
    circ(ctx, cx + Math.cos(a) * s * 0.58, y + Math.sin(a) * s * 0.42,
      Math.max(1.4, s * 0.035), 'rgba(255,240,190,0.9)');
  }
}

function drawKelp(ctx, cx, baseY, s) {
  ell(ctx, cx, baseY, s * 0.42, s * 0.13, 'rgba(38,120,52,0.85)');
  ell(ctx, cx - s * 0.16, baseY - s * 0.03, s * 0.26, s * 0.10, '#58c94e');
  ell(ctx, cx + s * 0.18, baseY - s * 0.02, s * 0.24, s * 0.09, '#3fae4a');
  for (let i = 0; i < 5; i++) {
    const lx = cx + (i - 2) * s * 0.15;
    ctx.beginPath();
    ctx.moveTo(lx, baseY - s * 0.05);
    ctx.quadraticCurveTo(lx + s * 0.10, baseY - s * 0.24, lx + (i % 2 ? s * 0.16 : -s * 0.05), baseY - s * 0.34);
    ctx.strokeStyle = i % 2 ? '#58c94e' : '#2f8f3e';
    ctx.lineWidth = Math.max(1.6, s * 0.045); ctx.lineCap = 'round'; ctx.stroke();
  }
  ell(ctx, cx - s * 0.12, baseY - s * 0.07, s * 0.13, s * 0.035, 'rgba(255,255,255,0.5)');
}

function drawSeeker(ctx, cx, cy, s, time) {
  const bob = Math.sin(time * 9) * s * 0.05;
  const y = cy + bob;
  ell(ctx, cx, y + s * 0.42, s * 0.34, s * 0.09, 'rgba(24,12,28,0.30)');
  poly(ctx, [[cx - s * 0.30, y + s * 0.30], [cx, y - s * 0.42], [cx + s * 0.30, y + s * 0.30]], '#ff5252');
  poly(ctx, [[cx - s * 0.19, y + s * 0.10], [cx + s * 0.19, y + s * 0.10],
    [cx + s * 0.25, y + s * 0.30], [cx - s * 0.25, y + s * 0.30]], '#ffffff');
  circ(ctx, cx, y - s * 0.44, s * 0.11, '#ffd23f');
  circ(ctx, cx, y - s * 0.44, s * 0.20, 'rgba(255,210,63,0.35)');
  for (const side of [-1, 1])
    poly(ctx, [[cx + side * s * 0.24, y + s * 0.18], [cx + side * s * 0.52, y + s * 0.42],
      [cx + side * s * 0.20, y + s * 0.38]], '#c22e2e');
  ell(ctx, cx - s * 0.09, y - s * 0.16, s * 0.07, s * 0.15, 'rgba(255,255,255,0.65)');
}

function drawItemIcon(ctx, cx, cy, s, item, time) {
  if (item === 'boost') {
    circ(ctx, cx, cy, s * 0.42, '#ff9f2e');
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + time * 0.8;
      line(ctx, cx + Math.cos(a) * s * 0.48, cy + Math.sin(a) * s * 0.48,
        cx + Math.cos(a) * s * 0.66, cy + Math.sin(a) * s * 0.66, s * 0.09, '#ffd23f');
    }
    circ(ctx, cx, cy, s * 0.27, '#ffe98a');
    poly(ctx, [[cx - s * 0.05, cy + s * 0.20], [cx + s * 0.16, cy - s * 0.06],
      [cx + s * 0.02, cy - s * 0.06], [cx + s * 0.10, cy - s * 0.24],
      [cx - s * 0.18, cy + s * 0.04], [cx - s * 0.04, cy + s * 0.04]], '#e63b2e');
  } else if (item === 'shield') {
    circ(ctx, cx, cy, s * 0.52, 'rgba(90,210,245,0.35)');
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.52, 0, Math.PI * 2);
    ctx.strokeStyle = '#8fe3ff'; ctx.lineWidth = s * 0.07; ctx.stroke();
    ell(ctx, cx - s * 0.20, cy - s * 0.26, s * 0.16, s * 0.09, 'rgba(255,255,255,0.85)');
    circ(ctx, cx + s * 0.18, cy + s * 0.16, s * 0.07, 'rgba(255,255,255,0.6)');
    circ(ctx, cx - s * 0.05, cy + s * 0.30, s * 0.05, 'rgba(255,255,255,0.5)');
  } else if (item === 'kelp') {
    drawKelp(ctx, cx, cy + s * 0.30, s * 1.15);
  } else if (item === 'seeker') {
    drawSeeker(ctx, cx, cy, s * 0.95, time);
  }
}

// --- road projection --------------------------------------------------------
function project(p, cameraX, cameraY, cameraZ) {
  p.camera.x = (p.world.x || 0) - cameraX;
  p.camera.y = p.world.y - cameraY;
  p.camera.z = p.world.z - cameraZ;
  p.screen.scale = CAM_DEPTH / Math.max(1, p.camera.z);
  p.screen.x = Math.round(W / 2 + p.screen.scale * p.camera.x * W / 2);
  p.screen.y = Math.round(H / 2 - p.screen.scale * p.camera.y * H / 2);
  p.screen.w = Math.round(p.screen.scale * ROAD_W * W / 2);
}

function quad(ctx, x1, y1, x2, y2, x3, y3, x4, y4, fill) {
  poly(ctx, [[x1, y1], [x2, y2], [x3, y3], [x4, y4]], fill);
}

function renderRoad(ctx, state, time) {
  const me = player(state);
  const titleCam = state.mode === 'title';
  const camDist = titleCam ? -8600 : me.dist - PLAYER_Z;
  const baseIndex = Math.floor((((camDist % TRACK_LEN) + TRACK_LEN) % TRACK_LEN) / SEG_LEN);
  const baseSeg = SEGMENTS[baseIndex];
  const basePercent = ((((camDist % SEG_LEN) + SEG_LEN) % SEG_LEN) / SEG_LEN);
  const playerSeg = SEGMENTS[Math.floor(lapDist(me.dist) / SEG_LEN) % SEGMENTS.length];
  const playerPercent = (lapDist(me.dist) % SEG_LEN) / SEG_LEN;
  const playerY = lerp(playerSeg.p1.world.y, playerSeg.p2.world.y, playerPercent);
  const camXBase = titleCam ? 0 : me.x * ROAD_W * 0.92;

  let x = 0, dx = -(baseSeg.curve * basePercent);
  let maxy = H;
  const drawn = [];
  for (let n = 0; n < DRAW_DIST; n++) {
    const seg = SEGMENTS[(baseIndex + n) % SEGMENTS.length];
    seg.looped = seg.index < baseIndex;
    seg.fog = Math.pow(n / DRAW_DIST, 2) * 0.62;
    seg.clip = maxy;
    const loopZ = seg.looped ? TRACK_LEN : 0;
    project(seg.p1, camXBase - x, playerY + CAM_H, lapDist(camDist) - loopZ);
    project(seg.p2, camXBase - x - dx, playerY + CAM_H, lapDist(camDist) - loopZ);
    x += dx; dx += seg.curve;
    seg.visible = false;
    if (seg.p1.camera.z <= CAM_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxy)
      continue;
    seg.visible = true;
    drawn.push(seg);
    const p1 = seg.p1.screen, p2 = seg.p2.screen;
    const band = Math.floor(seg.index / 3) % 2 === 0;
    // Ground strip, kerbs, asphalt, edge paint, centre dashes.
    ctx.fillStyle = band ? '#7d9a4a' : '#749244';
    ctx.fillRect(0, p2.y, W, p1.y - p2.y);
    // Sandy runoff shoulders.
    quad(ctx, p1.x - p1.w * 1.34, p1.y, p1.x + p1.w * 1.34, p1.y,
      p2.x + p2.w * 1.34, p2.y, p2.x - p2.w * 1.34, p2.y, band ? '#e3ac6d' : '#dba361');
    const kerb = band ? '#e63b2e' : '#f6f1e6';
    quad(ctx, p1.x - p1.w * 1.13, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w * 1.13, p2.y, kerb);
    quad(ctx, p1.x + p1.w, p1.y, p1.x + p1.w * 1.13, p1.y, p2.x + p2.w * 1.13, p2.y, p2.x + p2.w, p2.y, kerb);
    quad(ctx, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y,
      band ? '#3e4359' : '#454a63');
    // Sun-warmed centre sheen.
    quad(ctx, p1.x - p1.w * 0.55, p1.y, p1.x + p1.w * 0.55, p1.y,
      p2.x + p2.w * 0.55, p2.y, p2.x - p2.w * 0.55, p2.y, 'rgba(255,170,110,0.07)');
    for (const side of [-1, 1])
      quad(ctx, p1.x + side * p1.w * 0.93 - p1.w * 0.022, p1.y, p1.x + side * p1.w * 0.93 + p1.w * 0.022, p1.y,
        p2.x + side * p2.w * 0.93 + p2.w * 0.022, p2.y, p2.x + side * p2.w * 0.93 - p2.w * 0.022, p2.y,
        'rgba(255,244,214,0.85)');
    if (Math.floor(seg.index / 2) % 2 === 0)
      quad(ctx, p1.x - p1.w * 0.018, p1.y, p1.x + p1.w * 0.018, p1.y,
        p2.x + p2.w * 0.018, p2.y, p2.x - p2.w * 0.018, p2.y, 'rgba(255,226,150,0.75)');
    if (seg.index === 0) {
      // Chequered start/finish line.
      const cols = 10, rows = 2;
      for (let r = 0; r < rows; r++) {
        const t1 = r / rows, t2 = (r + 1) / rows;
        const yA = lerp(p1.y, p2.y, t1), yB = lerp(p1.y, p2.y, t2);
        const xA = lerp(p1.x, p2.x, t1), xB = lerp(p1.x, p2.x, t2);
        const wA = lerp(p1.w, p2.w, t1), wB = lerp(p1.w, p2.w, t2);
        for (let c = 0; c < cols; c++) {
          const f1 = -1 + (c / cols) * 2, f2 = -1 + ((c + 1) / cols) * 2;
          quad(ctx, xA + f1 * wA, yA, xA + f2 * wA, yA, xB + f2 * wB, yB, xB + f1 * wB, yB,
            (c + r) % 2 ? '#20222e' : '#ffffff');
        }
      }
    }
    if (seg.fog > 0.02) {
      ctx.fillStyle = `rgba(255,150,100,${(seg.fog * 0.55).toFixed(3)})`;
      ctx.fillRect(0, p2.y, W, p1.y - p2.y);
    }
    maxy = p1.y;
  }

  // --- things in the world, far to near ---
  const kartScreen = new Map();
  const segScreenAt = (dist) => {
    const idx = Math.floor(lapDist(dist) / SEG_LEN) % SEGMENTS.length;
    const seg = SEGMENTS[idx];
    const pct = (lapDist(dist) % SEG_LEN) / SEG_LEN;
    return {
      seg,
      x: lerp(seg.p1.screen.x, seg.p2.screen.x, pct),
      y: lerp(seg.p1.screen.y, seg.p2.screen.y, pct),
      w: lerp(seg.p1.screen.w, seg.p2.screen.w, pct),
      scale: lerp(seg.p1.screen.scale, seg.p2.screen.scale, pct),
    };
  };
  const relDz = (dist) => {
    let dz = lapDist(dist) - lapDist(camDist);
    if (dz < -TRACK_LEN / 2) dz += TRACK_LEN;
    return dz;
  };

  for (let n = drawn.length - 1; n >= 0; n--) {
    const seg = drawn[n];
    const p1 = seg.p1.screen;
    // Roadside sprites.
    for (const spr of seg.sprites) {
      const sx = p1.x + p1.scale * spr.offset * ROAD_W * W / 2;
      drawSprite(ctx, spr.type, sx, p1.y, p1.w, seg.index, time);
    }
    // Start gantry over segment 0.
    if (seg.index === 0 && p1.w > 26) {
      const gx1 = p1.x - p1.w * 1.22, gx2 = p1.x + p1.w * 1.22;
      const gy = p1.y - p1.w * 1.02;
      line(ctx, gx1, p1.y, gx1, gy, Math.max(3, p1.w * 0.045), '#2c2f45');
      line(ctx, gx2, p1.y, gx2, gy, Math.max(3, p1.w * 0.045), '#2c2f45');
      rr(ctx, gx1 - p1.w * 0.06, gy - p1.w * 0.17, (gx2 - gx1) + p1.w * 0.12, p1.w * 0.21,
        p1.w * 0.04, '#23233d');
      for (let c = 0; c < 16; c++) {
        const cx0 = gx1 - p1.w * 0.06 + c * ((gx2 - gx1) + p1.w * 0.12) / 16;
        ctx.fillStyle = c % 2 ? '#ffffff' : '#20222e';
        ctx.fillRect(cx0, gy + p1.w * 0.015, ((gx2 - gx1) + p1.w * 0.12) / 16, p1.w * 0.028);
      }
      if (p1.w > 90)
        text(ctx, 'EMBER BAY GRAND PRIX', p1.x, gy - p1.w * 0.065, Math.min(34, p1.w * 0.105), '#ffcf3f');
      // Bunting under the banner.
      const cols = ['#ff5d8f', '#ffcf3f', '#39c6e8', '#58c94e', '#ff7a45'];
      const flags = 14;
      for (let i = 0; i < flags; i++) {
        const fx = lerp(gx1, gx2, (i + 0.5) / flags);
        const fy = gy + p1.w * 0.06 + Math.sin((i / flags) * Math.PI) * p1.w * 0.05;
        poly(ctx, [[fx - p1.w * 0.045, fy], [fx + p1.w * 0.045, fy], [fx, fy + p1.w * 0.11]], cols[i % 5]);
      }
    }
    // Kelp slicks in this segment.
    for (const hz of state.hazards) {
      if (Math.floor(hz.dist / SEG_LEN) % SEGMENTS.length !== seg.index) continue;
      const at = segScreenAt(hz.dist);
      drawKelp(ctx, at.x + at.scale * hz.x * ROAD_W * W / 2, at.y, at.w * 0.55);
    }
    // Item crates in this segment.
    for (const box of state.boxes) {
      if (box.taken) continue;
      if (Math.floor(box.dist / SEG_LEN) % SEGMENTS.length !== seg.index) continue;
      const at = segScreenAt(box.dist);
      const size = clamp(at.w * 0.34, 4, 150);
      ell(ctx, at.x + at.scale * box.x * ROAD_W * W / 2, at.y + 3, size * 0.42, size * 0.10,
        'rgba(24,12,28,0.35)');
      drawItemBox(ctx, at.x + at.scale * box.x * ROAD_W * W / 2, at.y - size * 0.62, size, time, box.spin);
    }
    // Rival karts in this segment (player handled separately, except
    // on the title grid where everyone is staged by hand).
    const here = state.karts
      .filter((k) => !k.isPlayer || titleCam)
      .filter((k) => Math.floor(lapDist(k.dist) / SEG_LEN) % SEGMENTS.length === seg.index)
      .filter((k) => { const dz = relDz(k.dist); return dz > -400 && dz < DRAW_DIST * SEG_LEN; })
      .sort((a, b) => b.dist - a.dist);
    for (const kart of here) {
      if (titleCam) continue; // title grid is staged in drawTitle
      const at = segScreenAt(kart.dist);
      const kw = clamp(at.scale * ROAD_W * W / 2 * 0.175, 6, 330);
      const kx = at.x + at.scale * kart.x * ROAD_W * W / 2;
      kartScreen.set(kart.id, { x: kx, y: at.y, w: kw });
      drawKart(ctx, kx, at.y, kw, kart, time, { tag: kw > 52 });
    }
    // Seeker buoys in this segment.
    for (const sk of state.seekers) {
      if (Math.floor(lapDist(sk.dist) / SEG_LEN) % SEGMENTS.length !== seg.index) continue;
      if (relDz(sk.dist) < 0) continue;
      const at = segScreenAt(sk.dist);
      const size = clamp(at.w * 0.17, 5, 82);
      drawSeeker(ctx, at.x + at.scale * sk.x * ROAD_W * W / 2, at.y - size * 0.55, size, time);
    }
  }

  // Player kart, big in the foreground.
  if (!titleCam) {
    const speedRatio = clamp(me.speed / MAX_SPEED, 0, 1.5);
    const shakeX = state.shake > 0 ? Math.sin(time * 71) * state.shake * 9 : 0;
    const bounce = Math.sin(time * 26) * speedRatio * 2.2
      + (Math.abs(me.x) > 1 && me.speed > 2000 ? Math.sin(time * 55) * 3.4 : 0);
    const px = W / 2 + me.x * 86 + me.steerVis * 12 + shakeX;
    const py = 708 + bounce;
    const pw = 252;
    kartScreen.set(0, { x: px, y: py, w: pw });
    drawKart(ctx, px, py, pw, me, time, {});
    // Boost speed lines.
    if (me.boostT > 0) {
      for (let i = 0; i < 14; i++) {
        const side = i % 2 ? 1 : -1;
        const ly = 120 + hash(i + Math.floor(time * 9)) * 520;
        const lx = side < 0 ? hash(i * 3 + Math.floor(time * 9)) * 190
          : W - hash(i * 3 + Math.floor(time * 9)) * 190;
        line(ctx, lx, ly, lx + side * -1 * (46 + hash(i) * 60), ly + 8, 3,
          'rgba(255,240,200,0.55)');
      }
    }
  }

  // Kart-anchored particles.
  for (const p of state.particles) {
    if (p.screen) continue;
    const at = kartScreen.get(p.kartId);
    if (!at) continue;
    const alpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.globalAlpha = p.kind === 'smoke' ? alpha * 0.5 : alpha;
    const px = at.x + p.dx * at.w * 0.55;
    const py = at.y - p.dy * at.w * 0.85;
    const size = Math.max(1.5, p.size * (at.w / 250) * (p.kind === 'smoke' ? (1.6 - alpha * 0.6) : 1));
    if (p.kind === 'spark') {
      line(ctx, px, py, px - p.vx * size * 1.6, py + size * 0.9, Math.max(1.4, size * 0.34), p.color);
    } else {
      circ(ctx, px, py, size * 0.5, p.color);
    }
  }
  ctx.globalAlpha = 1;
  return kartScreen;
}

// --- HUD --------------------------------------------------------------------
const MAP_PTS = [
  [0.14, 0.84], [0.20, 0.46], [0.40, 0.22], [0.62, 0.34],
  [0.84, 0.24], [0.90, 0.58], [0.70, 0.72], [0.78, 0.92],
  [0.46, 0.86], [0.28, 0.96],
];
function mapPoint(t) {
  // Closed Catmull-Rom through MAP_PTS, sampled by arc-ish parameter.
  const n = MAP_PTS.length;
  const f = ((t % 1) + 1) % 1 * n;
  const i = Math.floor(f), u = f - i;
  const p0 = MAP_PTS[(i - 1 + n) % n], p1 = MAP_PTS[i % n];
  const p2 = MAP_PTS[(i + 1) % n], p3 = MAP_PTS[(i + 2) % n];
  const cr = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * u
    + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
  return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])];
}

function drawMinimap(ctx, state, x, y, w, h) {
  panel(ctx, x, y, w, h);
  text(ctx, 'EMBER BAY CIRCUIT', x + w / 2, y + 17, 12.5, '#ffcf3f');
  const mx = x + 14, my = y + 26, mw = w - 28, mh = h - 38;
  const toPx = (t) => {
    const [fx, fy] = mapPoint(t);
    return [mx + fx * mw, my + fy * mh];
  };
  for (const [width, col] of [[13, 'rgba(255,255,255,0.20)'], [8, '#2c2f4d'], [3.5, '#e8e2d4']]) {
    ctx.beginPath();
    for (let i = 0; i <= 90; i++) {
      const [px, py] = toPx(i / 90);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = col; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.stroke();
  }
  const [sx, sy] = toPx(0);
  line(ctx, sx - 7, sy, sx + 7, sy, 4, '#ffffff');
  for (const kart of state.karts) {
    if (kart.isPlayer) continue;
    const [px, py] = toPx(lapDist(kart.dist) / TRACK_LEN);
    circ(ctx, px, py, 6.5, 'rgba(10,10,26,0.85)');
    circ(ctx, px, py, 5, kart.color);
  }
  const me = player(state);
  const [px, py] = toPx(lapDist(me.dist) / TRACK_LEN);
  circ(ctx, px, py, 10, 'rgba(255,207,63,0.45)');
  circ(ctx, px, py, 7.5, '#ffffff');
  circ(ctx, px, py, 5.5, me.color);
}

function drawHUD(ctx, state, time) {
  const me = player(state);
  const rank = rankOf(state, me);
  const regions = [];

  // Position + lap + standings, top left.
  panel(ctx, 18, 16, 216, 252);
  shadowText(ctx, String(rank), 56, 60, 60, rank === 1 ? '#ffcf3f' : '#ffffff');
  text(ctx, '/ 8', 92, 76, 24, '#cfe0ff', 'left');
  text(ctx, `LAP ${me.lap} / ${LAPS}`, 172, 42, 18, '#8fe3ff');
  text(ctx, me.lap === LAPS ? 'FINAL LAP' : 'POSITION', 172, 68, 11.5, '#ffb35c');
  line(ctx, 34, 96, 218, 96, 2, 'rgba(255,255,255,0.22)');
  standings(state).forEach((kart, i) => {
    const ry = 114 + i * 18.5;
    if (kart.isPlayer) rr(ctx, 28, ry - 9, 196, 18, 9, 'rgba(255,207,63,0.28)');
    text(ctx, i + 1, 44, ry, 13.5, kart.isPlayer ? '#ffcf3f' : '#aebadd');
    circ(ctx, 66, ry, 6, kart.color);
    text(ctx, kart.name, 80, ry, 13.5, kart.isPlayer ? '#ffffff' : '#dbe4ff', 'left');
    const leader = standings(state)[0];
    const gap = i === 0 ? '—'
      : kart.finished ? 'FIN'
      : '+' + Math.max(0, (leader.dist - kart.dist) / MAX_SPEED).toFixed(1);
    text(ctx, gap, 216, ry, 12.5, '#8fa3cc', 'right', 700);
  });

  // Timer, top centre.
  panel(ctx, 492, 16, 296, 62);
  text(ctx, 'TIME', 548, 34, 11.5, '#8fa3cc');
  text(ctx, fmtTime(state.raceTime), 548, 58, 25, '#ffffff');
  line(ctx, 640, 28, 640, 66, 2, 'rgba(255,255,255,0.22)');
  text(ctx, 'BEST LAP', 716, 34, 11.5, '#8fa3cc');
  text(ctx, fmtTime(me.bestLap), 716, 58, 25, '#ffcf3f');

  drawMinimap(ctx, state, 1030, 16, 232, 178);

  // Message feed under the timer.
  state.messages.forEach((m, i) => {
    const alpha = clamp(m.t / 0.6, 0, 1);
    ctx.globalAlpha = alpha;
    const wdt = Math.max(210, m.text.length * 10.5 + 44);
    rr(ctx, W / 2 - wdt / 2, 92 + i * 38, wdt, 32, 16, 'rgba(16,20,44,0.80)');
    text(ctx, m.text, W / 2, 108 + i * 38, 16.5, m.color);
    ctx.globalAlpha = 1;
  });

  // Item slot, bottom left.
  panel(ctx, 18, 600, 252, 102);
  rr(ctx, 34, 616, 70, 70, 14, me.item ? 'rgba(255,207,63,0.22)' : 'rgba(255,255,255,0.08)');
  ctx.beginPath();
  ctx.moveTo(48, 616); ctx.lineTo(90, 616); ctx.lineTo(104, 630); ctx.lineTo(104, 672);
  ctx.lineTo(90, 686); ctx.lineTo(48, 686); ctx.lineTo(34, 672); ctx.lineTo(34, 630);
  ctx.closePath();
  ctx.strokeStyle = me.item ? '#ffcf3f' : 'rgba(255,255,255,0.30)';
  ctx.lineWidth = 2.5; ctx.stroke();
  if (me.item) {
    drawItemIcon(ctx, 69, 651, 52, me.item, time);
    text(ctx, ITEMS[me.item].name, 118, 634, 16.5, '#ffffff', 'left');
    text(ctx, 'SPACE / click to use', 118, 660, 12.5, '#8fa3cc', 'left', 700);
  } else {
    text(ctx, '?', 69, 652, 34, 'rgba(255,255,255,0.35)');
    text(ctx, 'NO ITEM', 118, 634, 16.5, '#dbe4ff', 'left');
    text(ctx, 'grab a gold crate', 118, 660, 12.5, '#8fa3cc', 'left', 700);
  }
  regions.push({ id: 'item', x: 18, y: 600, w: 252, h: 102 });

  // Speedometer, bottom right.
  const cx = 1148, cy = 632, r = 76;
  circ(ctx, cx, cy, r + 14, 'rgba(16,20,44,0.80)');
  ctx.beginPath(); ctx.arc(cx, cy, r + 14, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,207,63,0.75)'; ctx.lineWidth = 3; ctx.stroke();
  const kmh = Math.round(Math.abs(me.speed) / MAX_SPEED * 148);
  const frac = clamp(Math.abs(me.speed) / (MAX_SPEED * 1.45), 0, 1);
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.78 + (i / 10) * Math.PI * 1.44;
    const inner = i % 5 === 0 ? r - 17 : r - 11;
    line(ctx, cx + Math.cos(a) * inner, cy + Math.sin(a) * inner,
      cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4),
      i % 5 === 0 ? 3.4 : 2, i / 10 <= frac ? '#ffcf3f' : 'rgba(255,255,255,0.4)');
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r - 24, Math.PI * 0.78, Math.PI * 0.78 + frac * Math.PI * 1.44);
  ctx.strokeStyle = me.boostT > 0 ? '#ff7a1e' : '#39c6e8';
  ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.stroke();
  const na = Math.PI * 0.78 + frac * Math.PI * 1.44;
  line(ctx, cx, cy, cx + Math.cos(na) * (r - 30), cy + Math.sin(na) * (r - 30), 5, '#ffffff');
  circ(ctx, cx, cy, 8, '#ffcf3f');
  shadowText(ctx, kmh, cx - 10, cy + 34, 30, '#ffffff');
  text(ctx, 'km/h', cx + 30, cy + 40, 13, '#8fa3cc', 'left', 700);
  if (me.boostT > 0) text(ctx, 'BOOST!', cx, cy - 44, 15, '#ffb35c');

  // Drift meter, bottom centre.
  if (me.drifting || me.driftCharge > 0) {
    const bw = 252, bx = 288, by = 656;
    rr(ctx, bx - 8, by - 26, bw + 16, 52, 14, 'rgba(16,20,44,0.78)');
    text(ctx, me.driftTier === 2 ? 'DRIFT MAX — RELEASE!' : 'DRIFT', bx + bw / 2, by - 10, 14,
      me.driftTier === 2 ? '#ffb35c' : me.driftTier === 1 ? '#7fd8ff' : '#ffffff');
    rr(ctx, bx, by + 2, bw, 13, 6, 'rgba(255,255,255,0.16)');
    const fillW = bw * clamp(me.driftCharge / 1.25, 0, 1);
    if (fillW > 4)
      rr(ctx, bx, by + 2, fillW, 13, 6,
        me.driftTier === 2 ? '#ff9f2e' : me.driftTier === 1 ? '#39c6e8' : '#e8e2d4');
    for (const mark of [0.45 / 1.25, 1 / 1.25])
      line(ctx, bx + bw * mark, by, bx + bw * mark, by + 17, 2.5, 'rgba(16,20,44,0.9)');
  }
  return regions;
}

// --- title / countdown / pause / podium -------------------------------------
function drawTitle(ctx, state, time) {
  const regions = [];
  // Staged starting grid: two columns receding toward the gantry,
  // every kart named, the player ringed in gold.
  const gridOrder = [1, 2, 3, 4, 5, 0, 6, 7];
  const rows = [
    { y: 416, w: 124, lx: 536, rx: 744 },
    { y: 490, w: 154, lx: 504, rx: 776 },
    { y: 576, w: 190, lx: 464, rx: 816 },
    { y: 708, w: 236, lx: 410, rx: 870 },
  ];
  for (let slot = 0; slot < 8; slot++) {
    const kart = state.karts[gridOrder[slot]];
    const row = rows[Math.floor(slot / 2)];
    const cx = slot % 2 === 0 ? row.lx : row.rx;
    if (kart.isPlayer) {
      ell(ctx, cx, row.y + 4, row.w * 0.62, row.w * 0.13, 'rgba(255,207,63,0.40)');
      ctx.beginPath();
      ctx.ellipse(cx, row.y + 4, row.w * 0.62, row.w * 0.13, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffcf3f'; ctx.lineWidth = 4; ctx.stroke();
    }
    drawKart(ctx, cx, row.y, row.w, kart, time, { flames: false });
  }
  for (let slot = 0; slot < 8; slot++) {
    const kart = state.karts[gridOrder[slot]];
    const row = rows[Math.floor(slot / 2)];
    const cx = (slot % 2 === 0 ? row.lx - row.w * 0.34 : row.rx + row.w * 0.34);
    drawNameTag(ctx, cx, row.y - row.w * 0.80 * 1.16 - 16, kart);
  }
  // Title block.
  const shade = ctx.createLinearGradient(0, 0, 0, 240);
  shade.addColorStop(0, 'rgba(18,12,44,0.72)');
  shade.addColorStop(1, 'rgba(18,12,44,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, 240);
  shadowText(ctx, 'EMBER BAY', W / 2, 74, 84, '#ffcf3f');
  shadowText(ctx, 'G R A N D   P R I X', W / 2, 140, 40, '#ffffff');
  rr(ctx, W / 2 - 252, 168, 504, 34, 17, 'rgba(16,20,44,0.78)');
  text(ctx, '3 laps · 8 karts · one sunset harbour circuit', W / 2, 186, 16.5, '#cfe8ff');
  // Controls, bottom left.
  panel(ctx, 18, 486, 272, 216);
  text(ctx, 'HOW TO RACE', 154, 512, 16, '#ffcf3f');
  const controls = [
    ['W / ↑', 'accelerate'], ['S / ↓', 'brake · reverse'],
    ['A D / ← →', 'steer'], ['SHIFT', 'drift, release = boost'],
    ['SPACE', 'use item'], ['P / R / M', 'pause · restart · mute'],
  ];
  controls.forEach(([key, what], i) => {
    const ry = 542 + i * 26;
    text(ctx, key, 36, ry, 13.5, '#ffffff', 'left');
    text(ctx, what, 132, ry, 12.5, '#aebadd', 'left', 700);
  });
  // The field, bottom right.
  panel(ctx, 990, 486, 272, 216);
  text(ctx, 'THE FIELD', 1126, 512, 16, '#ffcf3f');
  state.karts.forEach((kart, i) => {
    const ry = 540 + i * 20;
    circ(ctx, 1024, ry, 7, kart.color);
    text(ctx, kart.isPlayer ? 'YOU — that\'s you!' : kart.name, 1042, ry, 14,
      kart.isPlayer ? '#ffcf3f' : '#dbe4ff', 'left');
    text(ctx, '#' + (kart.id + 1), 1242, ry, 13, '#8fa3cc', 'right', 700);
  });
  // Start button.
  const bx = W / 2 - 150, by = 622;
  rr(ctx, bx + 3, by + 5, 300, 62, 31, 'rgba(10,6,26,0.4)');
  const g = ctx.createLinearGradient(bx, by, bx, by + 62);
  g.addColorStop(0, '#ffd968'); g.addColorStop(1, '#ff9f2e');
  rr(ctx, bx, by, 300, 62, 31, g);
  text(ctx, '▶  START RACE', W / 2, by + 26, 26, '#4a2c00');
  text(ctx, 'or press Enter', W / 2, by + 48, 12.5, '#7a4d00', 'center', 700);
  regions.push({ id: 'start', x: bx, y: by, w: 300, h: 62 });
  return regions;
}

function drawCountdown(ctx, state, time) {
  const n = Math.ceil(state.countdownT);
  // Five-light gantry board.
  panel(ctx, W / 2 - 170, 120, 340, 92);
  for (let i = 0; i < 5; i++) {
    const lx = W / 2 - 118 + i * 59;
    const lit = i < (4 - n) * 2 + (state.countdownT % 1 < 0.5 ? 1 : 0);
    circ(ctx, lx, 166, 23, lit ? '#ff3b30' : 'rgba(255,255,255,0.16)');
    if (lit) circ(ctx, lx - 7, 158, 7, 'rgba(255,255,255,0.65)');
  }
  shadowText(ctx, n >= 1 ? String(n) : 'GO!', W / 2, 300, 150, '#ffffff');
  rr(ctx, W / 2 - 230, 392, 460, 38, 19, 'rgba(16,20,44,0.82)');
  text(ctx, 'Hold W through the lights for a launch boost!', W / 2, 412, 16.5, '#ffe9b0');
}

function drawPodium(ctx, state, time) {
  const regions = [];
  // Plaza ground over the road view.
  const gnd = ctx.createLinearGradient(0, 430, 0, H);
  gnd.addColorStop(0, '#8a5a3d'); gnd.addColorStop(1, '#4c3a52');
  ctx.fillStyle = gnd;
  ctx.fillRect(0, 430, W, H - 430);
  for (let i = 0; i < 9; i++)
    line(ctx, 0, 452 + i * 34, W, 452 + i * 34, 2, 'rgba(255,220,180,0.14)');
  const order = standings(state);
  const me = player(state);
  const myRank = rankOf(state, me);
  // Banner arch.
  for (const px of [120, 700]) {
    line(ctx, px, 470, px, 150, 12, '#2c2f45');
    circ(ctx, px, 142, 12, '#ffcf3f');
  }
  rr(ctx, 96, 108, 628, 64, 14, '#23233d');
  for (let c = 0; c < 20; c++) {
    ctx.fillStyle = c % 2 ? '#ffffff' : '#20222e';
    ctx.fillRect(96 + c * 31.4, 158, 31.4, 14);
  }
  text(ctx, 'EMBER BAY GRAND PRIX', 410, 136, 30, '#ffcf3f');
  shadowText(ctx, myRank === 1 ? 'YOU WIN!' : `YOU FINISHED ${ordinal(myRank).toUpperCase()}!`,
    410, 224, 52, myRank === 1 ? '#ffcf3f' : '#ffffff');
  // Podium blocks: 2nd, 1st, 3rd.
  const blocks = [
    { kart: order[1], x: 202, top: 530, w: 184, label: '2', col: '#c8ccd8', face: '#3a3e66' },
    { kart: order[0], x: 410, top: 464, w: 212, label: '1', col: '#ffcf3f', face: '#484d80' },
    { kart: order[2], x: 614, top: 562, w: 184, label: '3', col: '#e08a4c', face: '#31345a' },
  ];
  for (const b of blocks) {
    if (!b.kart) continue;
    poly(ctx, [[b.x - b.w / 2, b.top], [b.x - b.w / 2 + 16, b.top - 14],
      [b.x + b.w / 2 + 16, b.top - 14], [b.x + b.w / 2, b.top]], 'rgba(255,255,255,0.22)');
    rr(ctx, b.x - b.w / 2, b.top, b.w, 692 - b.top, 8, b.face);
    rr(ctx, b.x - b.w / 2, b.top, b.w, 12, 6, b.col);
    shadowText(ctx, b.label, b.x, b.top + 66, 58, b.col);
    drawKart(ctx, b.x, b.top - 10, b.label === '1' ? 212 : 178, b.kart, time,
      { tag: b.label !== '1', flames: false });
  }
  // Trophy over the winner.
  const tx = 410, ty = 286 + Math.sin(time * 2.2) * 4;
  circ(ctx, tx, ty, 54, 'rgba(255,207,63,0.25)');
  poly(ctx, [[tx - 30, ty - 34], [tx + 30, ty - 34], [tx + 22, ty + 14], [tx - 22, ty + 14]], '#ffcf3f');
  ell(ctx, tx, ty - 34, 30, 8, '#ffe98a');
  ctx.beginPath(); ctx.arc(tx - 36, ty - 16, 15, Math.PI * 0.4, Math.PI * 1.5);
  ctx.strokeStyle = '#ffcf3f'; ctx.lineWidth = 7; ctx.stroke();
  ctx.beginPath(); ctx.arc(tx + 36, ty - 16, 15, -Math.PI * 0.5, Math.PI * 0.6);
  ctx.strokeStyle = '#ffcf3f'; ctx.lineWidth = 7; ctx.stroke();
  rr(ctx, tx - 7, ty + 14, 14, 20, 3, '#e0a81e');
  rr(ctx, tx - 24, ty + 34, 48, 12, 4, '#b3271e');
  text(ctx, '★', tx, ty - 8, 30, '#b3271e');
  // Confetti (screen-space particles).
  for (const p of state.particles) {
    if (!p.screen) continue;
    ctx.globalAlpha = clamp(p.life / 1.2, 0, 1);
    const c = Math.cos(p.rot || 0), s = Math.sin(p.rot || 0);
    poly(ctx, [
      [p.x - p.size * c, p.y - p.size * s], [p.x + p.size * c, p.y + p.size * s],
      [p.x + p.size * 0.4 * -s + p.size * c * 0.4, p.y + p.size * 0.4 * c + p.size * s * 0.4],
      [p.x - p.size * c * 0.6, p.y - p.size * s * 0.6],
    ], p.color);
  }
  ctx.globalAlpha = 1;
  // Results table.
  panel(ctx, 812, 96, 430, 472);
  text(ctx, 'FINAL RESULTS', 1027, 128, 22, '#ffcf3f');
  text(ctx, `3 laps · Ember Bay Circuit`, 1027, 154, 13.5, '#8fa3cc', 'center', 700);
  order.forEach((kart, i) => {
    const ry = 196 + i * 44;
    if (kart.isPlayer) rr(ctx, 832, ry - 19, 390, 38, 12, 'rgba(255,207,63,0.26)');
    const medal = ['#ffcf3f', '#c8ccd8', '#e08a4c'][i];
    if (medal) { circ(ctx, 862, ry, 15, medal); text(ctx, i + 1, 862, ry + 1, 16, '#4a2c00'); }
    else text(ctx, i + 1, 862, ry, 17, '#aebadd');
    circ(ctx, 898, ry, 9, kart.color);
    text(ctx, kart.name, 916, ry, 18, kart.isPlayer ? '#ffffff' : '#dbe4ff', 'left');
    const when = kart.finished ? fmtTime(kart.finishTime)
      : '+' + Math.max(0, (LAPS * TRACK_LEN - kart.dist) / MAX_SPEED).toFixed(1) + 's';
    text(ctx, when, 1204, ry, 17, '#ffe9b0', 'right');
    if (kart.bestLap) text(ctx, 'best ' + fmtTime(kart.bestLap), 1204, ry + 15, 11, '#8fa3cc', 'right', 700);
  });
  text(ctx, `Your best lap ${fmtTime(me.bestLap)} · items used ${state.stats.itemsUsed}`,
    1027, 552, 13.5, '#cfe8ff', 'center', 700);
  // Buttons.
  const btn = (id, x, label, primary) => {
    const g = ctx.createLinearGradient(x, 596, x, 656);
    if (primary) { g.addColorStop(0, '#ffd968'); g.addColorStop(1, '#ff9f2e'); }
    else { g.addColorStop(0, '#3f4370'); g.addColorStop(1, '#2c2f4d'); }
    rr(ctx, x, 596, 196, 60, 30, g);
    text(ctx, label, x + 98, 627, 20, primary ? '#4a2c00' : '#ffffff');
    regions.push({ id, x, y: 596, w: 196, h: 60 });
  };
  btn('restart', 838, '↻ RACE AGAIN', true);
  btn('title', 1052, 'TITLE', false);
  return regions;
}

// --- entry point --------------------------------------------------------------
export function render(ctx, state, opts = {}) {
  const time = opts.time ?? 0;
  drawBackdrop(ctx, state, time);
  if (state.mode !== 'finished') renderRoad(ctx, state, time);
  // Warm vignette top and bottom for that sunset-photo feel.
  const vg = ctx.createLinearGradient(0, 0, 0, H);
  vg.addColorStop(0, 'rgba(24,12,48,0.20)');
  vg.addColorStop(0.25, 'rgba(24,12,48,0)');
  vg.addColorStop(0.8, 'rgba(24,12,48,0)');
  vg.addColorStop(1, 'rgba(24,12,48,0.28)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  let regions = [];
  if (state.mode === 'title') {
    regions = drawTitle(ctx, state, time);
  } else if (state.mode === 'finished') {
    regions = drawPodium(ctx, state, time);
  } else {
    regions = drawHUD(ctx, state, time);
    if (state.mode === 'countdown') drawCountdown(ctx, state, time);
    if (state.goFlash > 0 && state.mode === 'race') {
      ctx.globalAlpha = clamp(state.goFlash, 0, 1);
      shadowText(ctx, 'GO!', W / 2, 290, 170, '#7dff8a');
      ctx.globalAlpha = 1;
    }
    if (state.mode === 'paused') {
      ctx.fillStyle = 'rgba(14,10,34,0.62)';
      ctx.fillRect(0, 0, W, H);
      panel(ctx, W / 2 - 220, 220, 440, 280);
      shadowText(ctx, 'PAUSED', W / 2, 282, 48, '#ffffff');
      text(ctx, 'P / Esc — resume', W / 2, 348, 19, '#cfe8ff');
      text(ctx, 'R — restart race', W / 2, 386, 19, '#cfe8ff');
      text(ctx, 'M — mute · Enter — title', W / 2, 424, 19, '#cfe8ff');
      const g = ctx.createLinearGradient(0, 448, 0, 488);
      g.addColorStop(0, '#ffd968'); g.addColorStop(1, '#ff9f2e');
      rr(ctx, W / 2 - 110, 448, 220, 42, 21, g);
      text(ctx, 'RESUME', W / 2, 470, 19, '#4a2c00');
      regions.push({ id: 'resume', x: W / 2 - 110, y: 448, w: 220, h: 42 });
    }
  }
  return regions;
}
