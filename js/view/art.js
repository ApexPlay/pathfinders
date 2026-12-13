// Code-drawn art: trees, rocks, goods, settlers and buildings.
// Every picture in the game comes from this file, so it can later be
// swapped for sprite images without touching the rest of the code.
import { S } from '../sim/settler.js';
import { diamond } from './iso.js';

const TAU = Math.PI * 2;

// --- Colors are [r, g, b] in 0..1 -------------------------------------------------
export const css = (c, a = 1) => {
  const f = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  return `rgba(${f(c[0])},${f(c[1])},${f(c[2])},${a})`;
};
export const darken = (c, a) => [c[0] * (1 - a), c[1] * (1 - a), c[2] * (1 - a)];
export const lighten = (c, a) => [c[0] + (1 - c[0]) * a, c[1] + (1 - c[1]) * a, c[2] + (1 - c[2]) * a];
export const shift = (c, a) => [c[0] + a, c[1] + a, c[2] + a];

export function hash01(x, y, salt = 0) {
  const h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(salt, 83492791);
  return (Math.abs(h) % 1000) / 1000;
}

// --- Drawing helpers ------------------------------------------------------------
export function poly(ctx, pts, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fill();
}
export function outline(ctx, pts, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.stroke();
}
export function circle(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}
export function ellipse(ctx, x, y, rx, ry, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
}
export function line(ctx, x1, y1, x2, y2, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}
export function rect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}
const lerpPt = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const up = (p, h) => [p[0], p[1] - h];
const SHADOW = 'rgba(0,0,0,0.22)';

// --- Nature -----------------------------------------------------------------------
export function drawTree(ctx, px, py, logs, cx, cy) {
  const s = 0.7 + 0.18 * logs + hash01(cx, cy) * 0.25;
  const bx = px + hash01(cx, cy, 1) * 12 - 6;
  const by = py + hash01(cx, cy, 2) * 6 - 3;
  ellipse(ctx, bx + 3, by + 1, 10 * s, 4 * s, SHADOW);
  rect(ctx, bx - 1.6 * s, by - 12 * s, 3.2 * s, 12 * s, css([0.38, 0.25, 0.14]));
  const tint = hash01(cx, cy, 3) * 0.08;
  const dark = css([0.14 + tint, 0.34 + tint, 0.16]);
  const mid = css([0.2 + tint, 0.47 + tint, 0.2]);
  const light = css([0.34 + tint, 0.6 + tint, 0.28]);
  if (hash01(cx, cy, 4) < 0.45) {
    for (let k = 0; k < 3; k++) {
      const w = (10 - k * 2.6) * s;
      const y0 = by - (8 + k * 7) * s;
      const tip = [bx, y0 - 12 * s];
      poly(ctx, [[bx - w, y0], tip, [bx, y0 + 2 * s]], dark);
      poly(ctx, [[bx, y0 + 2 * s], tip, [bx + w, y0]], mid);
    }
  } else {
    const tx = bx;
    const ty = by - 21 * s;
    circle(ctx, tx - 5 * s, ty + 4 * s, 7.5 * s, dark);
    circle(ctx, tx + 5 * s, ty + 3 * s, 7.5 * s, dark);
    circle(ctx, tx, ty, 8.5 * s, mid);
    circle(ctx, tx - 2.5 * s, ty - 3.5 * s, 4.5 * s, light);
  }
}

export function drawRock(ctx, px, py, amount, cx, cy) {
  ellipse(ctx, px + 1, py + 3, 15, 6, 'rgba(0,0,0,0.2)');
  const offsets = [[-7, 0], [6, 1], [-1, -6], [3, 5]];
  for (let k = 0; k < Math.min(amount, offsets.length); k++) {
    const x = px + offsets[k][0];
    const y = py + offsets[k][1];
    const r = 5.5 + hash01(cx, cy, k + 5) * 3.5;
    poly(ctx, [[x - r, y], [x - r * 0.6, y - r * 0.9], [x + r * 0.5, y - r], [x + r, y - r * 0.2],
      [x + r * 0.7, y + r * 0.5], [x - r * 0.5, y + r * 0.5]], css([0.52, 0.52, 0.55]));
    poly(ctx, [[x - r * 0.6, y - r * 0.9], [x + r * 0.5, y - r], [x + r * 0.2, y - r * 0.3],
      [x - r * 0.4, y - r * 0.4]], css([0.72, 0.72, 0.74]));
  }
}

// --- Goods ------------------------------------------------------------------------
export function drawGood(ctx, x, y, good) {
  switch (good) {
    case 'log':
      rect(ctx, x - 7, y - 2.5, 14, 5, css([0.45, 0.29, 0.14]));
      circle(ctx, x + 7, y, 2.6, css([0.82, 0.66, 0.42]));
      break;
    case 'plank':
      rect(ctx, x - 8, y - 1.8, 16, 3.6, css([0.88, 0.72, 0.46]));
      ctx.strokeStyle = css([0.55, 0.4, 0.22]);
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 8, y - 1.8, 16, 3.6);
      break;
    case 'stone':
      circle(ctx, x, y, 3.8, css([0.58, 0.58, 0.6]));
      circle(ctx, x - 1.2, y - 1.2, 1.6, css([0.78, 0.78, 0.8]));
      break;
    default:
      circle(ctx, x, y, 3, '#fff');
  }
}

// --- Settlers ---------------------------------------------------------------------
const ROLE_COLORS = {
  woodcutter: [0.24, 0.48, 0.24],
  forester: [0.45, 0.66, 0.3],
  stonecutter: [0.48, 0.5, 0.56],
  sawyer: [0.68, 0.46, 0.2],
  soldier: [0.72, 0.16, 0.14],
  carrier: [0.86, 0.76, 0.5],
};
const roleColor = (role) => ROLE_COLORS[role] || ROLE_COLORS.carrier;

export function drawSettler(ctx, x, y, s, t) {
  const moving = s.isMoving();
  const phase = t * 11 + s.id * 1.7;
  const swing = moving ? Math.sin(phase) * 3 : 0;
  const bob = moving ? Math.abs(Math.sin(phase)) * 1.3 : 0;
  ellipse(ctx, x, y, 6, 2.5, 'rgba(0,0,0,0.25)');
  const pants = css([0.3, 0.26, 0.36]);
  line(ctx, x - 2, y - 7 - bob, x - 2 + swing, y, pants, 2.6);
  line(ctx, x + 2, y - 7 - bob, x + 2 - swing, y, pants, 2.6);
  const bodyY = y - 12.5 - bob;
  ellipse(ctx, x, bodyY, 4.6, 6.2, css(roleColor(s.role)));
  const headY = y - 21.5 - bob;
  circle(ctx, x, headY, 3.9, css([0.94, 0.77, 0.6]));
  drawHat(ctx, x, headY, s.role);
  if (s.state === S.WORKING) drawTool(ctx, x, bodyY, s.role, t);
  if (s.carrying) drawGood(ctx, x, headY - 8, s.carrying);
}

function drawHat(ctx, x, y, role) {
  switch (role) {
    case 'carrier':
      rect(ctx, x - 4, y - 4.5, 8, 2.5, css([0.55, 0.4, 0.22]));
      break;
    case 'woodcutter':
    case 'forester':
      poly(ctx, [[x - 5, y - 2], [x, y - 8], [x + 5, y - 2]], css(darken(roleColor(role), 0.3)));
      break;
    case 'stonecutter':
    case 'soldier':
      circle(ctx, x, y - 2, 4.2, css([0.62, 0.62, 0.66]));
      rect(ctx, x - 5, y - 1, 10, 1.5, css([0.45, 0.45, 0.5]));
      break;
    case 'sawyer':
      rect(ctx, x - 4, y - 5, 8, 3, css([0.4, 0.28, 0.16]));
      break;
    default:
      break;
  }
}

function drawTool(ctx, x, bodyY, role, t) {
  const angle = -Math.PI / 2 + Math.sin(t * 9) * 0.9;
  const hx = x + 4;
  const hy = bodyY - 2;
  const tx = hx + Math.cos(angle) * 11;
  const ty = hy + Math.sin(angle) * 11;
  line(ctx, hx, hy, tx, ty, css([0.4, 0.26, 0.12]), 2);
  if (role === 'woodcutter' || role === 'stonecutter') circle(ctx, tx, ty, 2.6, css([0.7, 0.72, 0.76]));
  if (role === 'forester') rect(ctx, tx - 2, ty - 1, 4, 4, css([0.55, 0.55, 0.6]));
}

// --- Buildings --------------------------------------------------------------------
const STYLES = {
  headquarters: { hw: 30, h: 26, roof: 22, wall: [0.84, 0.8, 0.72], roofCol: [0.72, 0.22, 0.18] },
  woodcutter: { hw: 22, h: 16, roof: 15, wall: [0.6, 0.42, 0.25], roofCol: [0.42, 0.52, 0.26] },
  forester: { hw: 20, h: 15, roof: 15, wall: [0.64, 0.48, 0.3], roofCol: [0.24, 0.56, 0.3] },
  stonecutter: { hw: 22, h: 16, roof: 14, wall: [0.64, 0.64, 0.64], roofCol: [0.34, 0.36, 0.44] },
  sawmill: { hw: 26, h: 18, roof: 18, wall: [0.68, 0.52, 0.32], roofCol: [0.62, 0.3, 0.18] },
  guard_tower: { hw: 15, h: 42, roof: 0, wall: [0.72, 0.7, 0.66], roofCol: [0.5, 0.5, 0.5] },
};
const DEFAULT_STYLE = { hw: 22, h: 16, roof: 14, wall: [0.7, 0.6, 0.5], roofCol: [0.5, 0.3, 0.3] };
export const styleOf = (typeId) => STYLES[typeId] || DEFAULT_STYLE;

export function drawBuilding(ctx, x, y, b, t, selected) {
  const st = styleOf(b.typeId);
  const hw = st.hw;
  const hh = hw / 2;
  if (selected) outline(ctx, diamond(x, y, hw / 28), 'rgba(255,230,80,1)', 2.5);
  if (!b.constructed) {
    drawSite(ctx, x, y, b, st);
    return;
  }
  ellipse(ctx, x + 5, y + 2, hw + 6, hh + 3, SHADOW);
  const top = box(ctx, x, y, hw, hh, st.h, st.wall, st.roofCol, st.roof);
  drawDoor(ctx, x, y, hw, hh, st.h);
  switch (b.typeId) {
    case 'headquarters':
      drawFlag(ctx, top, t);
      break;
    case 'woodcutter':
      for (let k = 0; k < 3; k++) drawGood(ctx, x - hw - 2, y + 2 - k * 4, 'log');
      break;
    case 'forester':
      line(ctx, x - hw - 4, y + 4, x - hw - 4, y - 6, css([0.4, 0.26, 0.12]), 2);
      circle(ctx, x - hw - 4, y - 9, 5, css([0.36, 0.62, 0.28]));
      break;
    case 'stonecutter':
      for (let k = 0; k < 3; k++) drawGood(ctx, x - hw - 4 + k * 5, y + 3 - (k % 2) * 4, 'stone');
      break;
    case 'sawmill':
      drawSaw(ctx, x - hw * 0.5, y - st.h * 0.55 + hh * 0.5, b.workTimer > 0, t);
      break;
    case 'guard_tower':
      drawCrenellations(ctx, x, y, hw, hh, st.h);
      if (b.claimed) drawFlag(ctx, top, t);
      break;
    default:
      break;
  }
  if (!b.isStorage) {
    let i = 0;
    for (const good in b.stockOut) {
      for (let k = 0; k < Math.min(b.stockOut[good], 4); k++) {
        drawGood(ctx, x + hw * 0.55 + 4, y + hh + 2 - i * 4, good);
        i++;
      }
    }
  }
}

/** Box with walls and a pyramid roof. Returns the top point of the roof. */
function box(ctx, x, y, hw, hh, height, wall, roof, roofH) {
  const t = [x, y - hh];
  const r = [x + hw, y];
  const bt = [x, y + hh];
  const l = [x - hw, y];
  poly(ctx, [l, bt, up(bt, height), up(l, height)], css(darken(wall, 0.25)));
  poly(ctx, [bt, r, up(r, height), up(bt, height)], css(wall));
  if (roofH <= 0) {
    poly(ctx, [up(l, height), up(t, height), up(r, height), up(bt, height)], css(lighten(wall, 0.15)));
    return up(t, height);
  }
  const apex = [x, y - height - roofH];
  poly(ctx, [up(l, height), up(t, height), apex], css(darken(roof, 0.1)));
  poly(ctx, [up(t, height), up(r, height), apex], css(lighten(roof, 0.12)));
  poly(ctx, [up(l, height), apex, up(bt, height)], css(darken(roof, 0.22)));
  poly(ctx, [up(bt, height), apex, up(r, height)], css(roof));
  ctx.strokeStyle = css(darken(roof, 0.45));
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(...up(l, height));
  ctx.lineTo(...up(bt, height));
  ctx.lineTo(...up(r, height));
  ctx.stroke();
  return apex;
}

function drawDoor(ctx, x, y, hw, hh, height) {
  const bt = [x, y + hh];
  const r = [x + hw, y];
  const l = [x - hw, y];
  const d0 = lerpPt(bt, r, 0.18);
  const d1 = lerpPt(bt, r, 0.42);
  const dh = Math.min(11, height * 0.65);
  poly(ctx, [d0, d1, up(d1, dh), up(d0, dh)], css([0.28, 0.18, 0.1]));
  const w0 = up(lerpPt(l, bt, 0.35), height * 0.45);
  const w1 = up(lerpPt(l, bt, 0.6), height * 0.45);
  poly(ctx, [w0, w1, up(w1, 5), up(w0, 5)], 'rgba(242,217,128,0.8)');
}

function drawFlag(ctx, top, t) {
  const px = top[0];
  const py = top[1] - 18;
  line(ctx, top[0], top[1], px, py, css([0.3, 0.2, 0.12]), 2);
  const pts = [];
  for (let i = 0; i < 5; i++) pts.push([px + i * 3.5, py + Math.sin(t * 5 + i * 0.8) * 1.5]);
  for (let i = 4; i >= 0; i--) pts.push([px + i * 3.5, py + 8 + Math.sin(t * 5 + i * 0.8) * 1.5]);
  poly(ctx, pts, css([0.85, 0.2, 0.15]));
}

function drawSaw(ctx, x, y, spinning, t) {
  circle(ctx, x, y, 6, css([0.72, 0.74, 0.78]));
  const a0 = spinning ? t * 12 : 0;
  for (let k = 0; k < 8; k++) {
    const a = a0 + (TAU * k) / 8;
    line(ctx, x + Math.cos(a) * 5, y + Math.sin(a) * 5, x + Math.cos(a + 0.3) * 8, y + Math.sin(a + 0.3) * 8,
      css([0.55, 0.57, 0.6]), 1.5);
  }
  circle(ctx, x, y, 1.8, css([0.3, 0.3, 0.3]));
}

function drawCrenellations(ctx, x, y, hw, hh, height) {
  const l = [x - hw, y - height];
  const bt = [x, y + hh - height];
  const r = [x + hw, y - height];
  for (let k = 0; k < 3; k++) {
    const a = lerpPt(l, bt, k / 2.5);
    rect(ctx, a[0] - 2, a[1] - 6, 4, 6, css([0.6, 0.58, 0.54]));
    const b = lerpPt(bt, r, k / 2.5);
    rect(ctx, b[0] - 2, b[1] - 6, 4, 6, css([0.78, 0.76, 0.72]));
  }
}

function drawSite(ctx, x, y, b, st) {
  const hw = st.hw;
  const hh = hw / 2;
  const frac = b.constructionFraction();
  const foundation = diamond(x, y, (hw / 32) * 1.1);
  poly(ctx, foundation, css([0.72, 0.6, 0.42]));
  outline(ctx, foundation, css([0.5, 0.38, 0.24]), 1.5);
  if (frac > 0.05) box(ctx, x, y, hw * 0.9, hh * 0.9, st.h * frac, st.wall, st.wall, 0);
  const post = css([0.45, 0.3, 0.16]);
  for (const [cx, cy] of [[-hw, 0], [0, hh], [hw, 0], [0, -hh]]) {
    line(ctx, x + cx * 0.9, y + cy * 0.9, x + cx * 0.9, y + cy * 0.9 - st.h - 4, post, 2);
  }
  let i = 0;
  for (const good in b.delivered) {
    for (let k = 0; k < Math.min(b.delivered[good], 4); k++) {
      drawGood(ctx, x - hw - 6, y + hh - i * 4, good);
      i++;
    }
  }
  const bx = x - 18;
  const by = y - st.h - 14;
  rect(ctx, bx, by, 36, 5, 'rgba(0,0,0,0.55)');
  rect(ctx, bx, by, 36 * frac, 5, css([0.4, 0.85, 0.35]));
}
