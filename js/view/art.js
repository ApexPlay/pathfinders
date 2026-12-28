// Code-drawn art: trees, rocks, goods, settlers and buildings.
// Everything that holds still (trees, rocks, goods, building bodies) is painted
// once into a sprite (see sprites.js) and stamped each frame. Only moving parts
// (settlers, the saw, smoke) are drawn live. Every picture in the game
// comes from this file, so it can later be swapped for image files.
import { gustAt } from './wind.js';
import { S } from '../sim/settler.js';
import { looksOf, DIRTY_TRADES } from './looks.js';
import { diamond, toWorld } from './iso.js';
import { sprite, stamp } from './sprites.js';
import { PING_KINDS } from '../sim/signals.js';
import { APPLE, BERRY, MELON, WHEAT, FLOWERS, MUSHROOMS, REEDS, LILY } from '../sim/map.js';

const TAU = Math.PI * 2;

const ILLUST = {};
export const illust = () => null;
export const onIllustLoad = () => {};

// --- Colors are [r, g, b] in 0..1 -------------------------------------------------
export const css = (c, a = 1) => {
  const f = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  return `rgba(${f(c[0])},${f(c[1])},${f(c[2])},${a})`;
};
export const darken = (c, a) => [c[0] * (1 - a), c[1] * (1 - a), c[2] * (1 - a)];
export const lighten = (c, a) => [c[0] + (1 - c[0]) * a, c[1] + (1 - c[1]) * a, c[2] + (1 - c[2]) * a];
export const shift = (c, a) => [c[0] + a, c[1] + a, c[2] + a];
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function hash01(x, y, salt = 0) {
  const h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(salt, 83492791);
  return (Math.abs(h) % 1000) / 1000;
}

// --- The yard -------------------------------------------------------------------
/** Trodden earth and a cobbled apron under a headquarters; (0,0) is the middle of the yard. */
export function drawYard(c) {
  const blob = (k) => {
    c.beginPath();
    for (let i = 0; i <= 14; i++) {
      const a = ((i % 14) / 14) * Math.PI * 2;
      const r = k * (0.9 + hash01(i % 14, 1, 210) * 0.2);
      const [x, y] = [Math.cos(a) * 84 * r, Math.sin(a) * 48 * r];
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.fill();
  };
  // the edge fades over the outer quarter: thin layers, each a little smaller
  c.fillStyle = 'rgba(164,130,82,0.14)';
  for (let k = 0; k < 6; k++) blob(1 - k * 0.05);
  const middle = c.createRadialGradient(0, 0, 0, 0, 0, 60);
  middle.addColorStop(0, 'rgba(196,164,108,0.45)');
  middle.addColorStop(1, 'rgba(196,164,108,0)');
  c.fillStyle = middle;
  blob(0.75);
  for (let k = 0; k < 16; k++) { // scuffs
    const a = hash01(k, 2, 211) * Math.PI * 2;
    const r = 0.3 + hash01(k, 3, 212) * 0.45;
    ellipse(c, Math.cos(a) * 84 * r, Math.sin(a) * 48 * r, 3 + hash01(k, 4, 213) * 4, 1.6, 'rgba(92,70,44,0.2)');
  }
  // cobbles, reaching a little towards the door
  for (let row = -6; row <= 6; row++) {
    for (let col = -7; col <= 8; col++) {
      const x = col * 7.6 + (row & 1) * 3.8 + (hash01(col, row, 214) - 0.5) * 1.6;
      const y = row * 4.2 + (hash01(col, row, 215) - 0.5);
      const d = Math.hypot((x - 5) / (x > 5 ? 50 : 46), y / 24);
      if (d > 1.15 || (d > 0.85 && hash01(col, row, 216) < 0.7)) continue; // loose stones at the rim
      ellipse(c, x, y, 4.1, 2.5, 'rgba(92,84,72,0.5)');
      ellipse(c, x, y - 0.3, 3.4, 1.9, hash01(col, row, 217) < 0.5 ? 'rgb(176,172,162)' : 'rgb(146,142,134)');
    }
  }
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

/** Fills a polygon with a top-to-bottom gradient. */
function polyGrad(ctx, pts, topColor, bottomColor) {
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, topColor);
  g.addColorStop(1, bottomColor);
  poly(ctx, pts, g);
}

/** A soft round shadow that fades out at the edge. */
export function softShadow(ctx, x, y, rx, ry, a = 0.3) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(10,20,10,${a})`);
  g.addColorStop(0.55, `rgba(10,20,10,${a * 0.65})`);
  g.addColorStop(1, 'rgba(10,20,10,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, TAU);
  ctx.fill();
  ctx.restore();
}

const SHADE = '10,22,12';
const INK = 'rgba(34,22,14,0.9)';

/** The long shadow something round and `size` tall throws to the lower right. */
function castOval(c, size, a = 0.3) {
  c.save();
  c.translate(size * 0.6, size * 0.22);
  c.rotate(0.32);
  ellipse(c, 0, 0, size * 0.85, size * 0.3, `rgba(${SHADE},${a})`);
  c.restore();
}

/** A building's shadow: its footprint swept toward the lower right, with a soft rim. */
function castBlock(c, hw, hh, len) {
  for (const [grow, a] of [[1.1, 0.2], [1, 0.3]]) {
    const dx = len * grow;
    const dy = len * 0.36 * grow;
    const w = hw * grow;
    const h = hh * grow;
    poly(c, [[-w, 0], [0, -h], [dx, -h + dy], [w + dx, dy], [dx, h + dy], [0, h]], `rgba(${SHADE},${a})`);
  }
}

/** A ball lit from the upper left. */
function blob(ctx, x, y, r, light, dark) {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, css(light));
  g.addColorStop(1, css(dark));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

// --- Nature -----------------------------------------------------------------------
/** The picture variants for a tree on a cell: kind, leaf tint and size. */
function treeLook(cx, cy) {
  return {
    kind: hash01(cx, cy, 4) < 0.45 ? 0 : 1,
    tint: Math.floor(hash01(cx, cy, 3) * 3),
    size: Math.floor(hash01(cx, cy, 6) * 3),
  };
}

let island = 'green'; // the kind of island being drawn: trees look different on each
export const setIslandLook = (id) => { island = id; };

/** Trees that are not the green island's: palms and cacti, snowy pines, burnt snags. */
function islandTree(c, kind, tint, size, logs) {
  const s = 0.7 + 0.18 * logs + size * 0.12;
  castOval(c, 24 * s, 0.3);
  ellipse(c, 0.6, 0.8, 5.4 * s, 2.4 * s, `rgba(${SHADE},0.45)`);
  if (island === 'desert') {
    if (kind === 0) {
      // a saguaro: a ribbed green column with two arms
      const g = c.createLinearGradient(-4 * s, 0, 4 * s, 0);
      g.addColorStop(0, css([0.16, 0.38, 0.2]));
      g.addColorStop(1, css([0.4, 0.66, 0.34]));
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(-3.6 * s, 0.5);
      c.lineTo(-3.6 * s, -22 * s);
      c.arc(0, -22 * s, 3.6 * s, Math.PI, 0);
      c.lineTo(3.6 * s, 0.5);
      c.closePath();
      c.fill();
      for (const way of [-1, 1]) {
        const y = -9 * s - (way > 0 ? 3 : 0) * s;
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(way * 3 * s, y);
        c.lineTo(way * 9 * s, y);
        c.lineTo(way * 9 * s, y - 9 * s);
        c.arc(way * 7.2 * s, y - 9 * s, 1.8 * s, 0, Math.PI, way > 0);
        c.lineTo(way * 5.4 * s, y - 3 * s);
        c.lineTo(way * 3 * s, y - 3 * s);
        c.closePath();
        c.fill();
      }
      line(c, 0, -21 * s, 0, -2 * s, 'rgba(10,50,24,0.35)', 1);
      circle(c, 0, -26 * s, 1.4 * s, 'rgb(236,96,128)'); // a flower on top
    } else {
      // a palm: a curved trunk and a head of fronds
      const lean = (tint - 1) * 3.5 * s;
      c.strokeStyle = css([0.5, 0.36, 0.2]);
      c.lineWidth = 3.4 * s;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(lean * 0.6, -12 * s, lean, -23 * s);
      c.stroke();
      c.strokeStyle = 'rgba(40,24,10,0.35)';
      c.lineWidth = 1;
      for (let k = 1; k < 5; k++) { const y = -k * 4.6 * s; c.beginPath(); c.moveTo(lean * k * 0.04 - 1.8 * s, y); c.lineTo(lean * k * 0.04 + 1.8 * s, y); c.stroke(); }
      const top = [lean, -23 * s];
      for (let k = 0; k < 7; k++) {
        const a = -Math.PI * 0.95 + (k / 6) * Math.PI * 0.9;
        const ex = top[0] + Math.cos(a) * 15 * s;
        const ey = top[1] + Math.sin(a) * 6 * s + 7 * s;
        c.strokeStyle = css(k % 2 ? [0.2, 0.5, 0.2] : [0.32, 0.62, 0.26]);
        c.lineWidth = 3 * s;
        c.beginPath();
        c.moveTo(top[0], top[1]);
        c.quadraticCurveTo((top[0] + ex) / 2, top[1] - 8 * s + Math.sin(a) * 3 * s, ex, ey);
        c.stroke();
      }
      circle(c, top[0] - 1.5 * s, top[1] + 2 * s, 1.8 * s, 'rgb(120,84,36)');
      circle(c, top[0] + 1.6 * s, top[1] + 2.4 * s, 1.8 * s, 'rgb(104,70,30)');
    }
    return;
  }
  if (island === 'volcanic') {
    // a burnt snag: black trunk, bare forked branches, a few embers
    c.strokeStyle = 'rgb(34,28,28)';
    c.lineCap = 'round';
    c.lineWidth = 4 * s;
    c.beginPath();
    c.moveTo(0, 0.5);
    c.lineTo(0.8 * s, -17 * s);
    c.stroke();
    c.lineWidth = 2.2 * s;
    c.beginPath();
    c.moveTo(0.6 * s, -9 * s); c.lineTo(-8 * s, -17 * s);
    c.moveTo(0.8 * s, -14 * s); c.lineTo(7 * s, -23 * s);
    if (kind) { c.moveTo(0.8 * s, -17 * s); c.lineTo(-3 * s, -27 * s); }
    c.stroke();
    c.strokeStyle = 'rgb(86,72,66)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(1.4 * s, -1); c.lineTo(2 * s, -16 * s);
    c.stroke();
    circle(c, -7 * s, -16 * s, 1.1, 'rgb(255,130,40)');
    circle(c, 6.4 * s, -22 * s, 1, 'rgb(255,170,60)');
    return;
  }
  // snowy: the usual trees, hung with snow
  treeBody(c, kind, tint, size, logs, true);
}

function treeBody(c, kind, tint, size, logs, snowy = false) {
  const s = 0.7 + 0.18 * logs + size * 0.12;
  // deep pine, warm olive or bright spring
  const [tr, tg0, tb] = [[-0.02, 0, 0.03], [0.11, 0.04, -0.04], [0.06, 0.12, -0.02]][tint];
  const hue = ([r, g, b]) => [r + tr, g + tg0, b + tb];
  castOval(c, 24 * s, 0.32);
  ellipse(c, 0.6, 0.8, 5.4 * s, 2.4 * s, `rgba(${SHADE},0.45)`);
  // trunk, dark on the shaded side
  const tg = c.createLinearGradient(-2.4 * s, 0, 2.4 * s, 0);
  tg.addColorStop(0, css([0.26, 0.17, 0.09]));
  tg.addColorStop(1, css([0.5, 0.34, 0.19]));
  c.fillStyle = tg;
  c.beginPath();
  c.moveTo(-2.6 * s, 0.5);
  c.lineTo(-1.3 * s, -14 * s);
  c.lineTo(1.3 * s, -14 * s);
  c.lineTo(2.6 * s, 0.5);
  c.closePath();
  c.fill();
  // subtle bark/grain lines and crisp INK edge on the trunk
  c.strokeStyle = 'rgba(32,18,8,0.38)';
  c.lineWidth = 0.8;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-0.9 * s, -1 * s);
  c.lineTo(-0.5 * s, -10.5 * s);
  c.moveTo(0.4 * s, -2.5 * s);
  c.lineTo(0.2 * s, -12 * s);
  c.stroke();
  line(c, 1.4 * s, -1.5 * s, 0.9 * s, -11.5 * s, 'rgba(255,220,175,0.18)', 0.7);
  outline(c, [[-2.6 * s, 0.5], [-1.3 * s, -14 * s], [1.3 * s, -14 * s], [2.6 * s, 0.5]], INK, 0.85);
  // small ground-contact grass tufts at the foot of the trunk
  if (!snowy) {
    line(c, -2.4 * s, 0.8, -3.8 * s, -1.4 * s, 'rgba(72,116,44,0.85)', 0.9);
    line(c, 2.2 * s, 0.8, 3.6 * s, -1.2 * s, 'rgba(92,138,54,0.85)', 0.9);
  }
  if (kind === 0) {
    // pine: four stacked tiers, each with a shaded and a lit half
    for (let k = 0; k < 4; k++) {
      const w = (11.5 - k * 2.6) * s;
      const y0 = -(7 + k * 7.4) * s;
      const tip = [0, y0 - 13.2 * s];
      const tipL = [-1.8 * s, y0 - 10.6 * s];
      const tipR = [1.8 * s, y0 - 10.6 * s];
      const l = [-w, y0];
      const r = [w, y0];
      const ml = [-w * 0.5, y0 + 2.4 * s];
      const mm = [0, y0 + 0.7 * s];
      const mr = [w * 0.5, y0 + 2.4 * s];
      const dark = hue([0.14, 0.34, 0.18]);
      const light = hue([0.28, 0.52, 0.26]);
      poly(c, [l, tipL, tip, mm, ml], css(dark));
      poly(c, [mm, tip, tipR, r, mr], css(light));
      // soft sunlit bough highlight
      poly(c, [tip, [r[0] * 0.65, y0 - 4 * s], [r[0] * 0.18, y0 - 1.2 * s]], css(lighten(light, 0.18), 0.45));
      // bold rounded INK rim along the tier silhouette + inner needle curls
      c.strokeStyle = INK;
      c.lineWidth = 1.2;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(l[0], l[1]);
      c.lineTo(tipL[0], tipL[1]);
      c.quadraticCurveTo(tip[0], tip[1] - 1.2 * s, tipR[0], tipR[1]);
      c.lineTo(r[0], r[1]);
      c.moveTo(l[0], l[1]); c.quadraticCurveTo(ml[0], ml[1] + 0.8 * s, mm[0], mm[1]); c.quadraticCurveTo(mr[0], mr[1] + 0.8 * s, r[0], r[1]);
      c.stroke();
      c.lineWidth = 0.75;
      c.beginPath();
      c.arc(-w * 0.28, y0 - 3.2 * s, 2.1 * s, 0.2, 2.1);
      c.stroke();
      c.beginPath();
      c.arc(w * 0.26, y0 - 3.6 * s, 2.1 * s, 0.8, 2.7);
      c.stroke();
      if (snowy) {
        poly(c, [tip, [l[0] * 0.62, y0 - 4.6 * s], [-w * 0.2, y0 - 3 * s], [w * 0.1, y0 - 4.4 * s], [w * 0.62, y0 - 4.6 * s]], 'rgb(246,249,255)');
        poly(c, [tip, [w * 0.1, y0 - 4.4 * s], [w * 0.62, y0 - 4.6 * s]], 'rgba(150,175,215,0.45)');
      }
    }
  } else {
    // broadleaf: matte storybook foliage clusters (shaded underside, sage-olive body, sunlit crown)
    const ty = -22 * s;
    const back = hue([0.2, 0.4, 0.18]);
    const mid = hue([0.34, 0.56, 0.24]);
    const top = hue([0.48, 0.68, 0.28]);
    const lobes = [
      [-6.5 * s, ty + 4.5 * s, 6.8 * s],
      [6.5 * s, ty + 4.0 * s, 6.8 * s],
      [0, ty + 5.6 * s, 7.2 * s],
      [-5.2 * s, ty - 1.6 * s, 6.6 * s],
      [5.2 * s, ty - 2.0 * s, 6.4 * s],
      [0, ty - 5.6 * s, 6.8 * s],
    ];
    // outer ink silhouette first, then flat matte fill + sunlit upper-left patches
    for (const [cx, cy, r] of lobes) circle(c, cx, cy, r + 1.25, INK);
    for (let k = 0; k < 3; k++) circle(c, lobes[k][0], lobes[k][1], lobes[k][2], css(back));
    for (let k = 0; k < 3; k++) circle(c, lobes[k][0], lobes[k][1] - 1.2 * s, lobes[k][2] * 0.92, css(mid));
    for (let k = 3; k < 6; k++) circle(c, lobes[k][0], lobes[k][1], lobes[k][2], css(mid));
    for (let k = 3; k < 6; k++) circle(c, lobes[k][0] - 0.8 * s, lobes[k][1] - 1.2 * s, lobes[k][2] * 0.86, css(top));
    circle(c, -1.8 * s, ty - 6.8 * s, 4.4 * s, css(lighten(top, 0.18)));
    // delicate hand-drawn inner leaf-cluster ink curls
    c.strokeStyle = 'rgba(34,22,14,0.45)';
    c.lineWidth = 0.85;
    c.lineCap = 'round';
    for (const [lx, ly, lr, a0, a1] of [
      [-4.2 * s, ty - 2.2 * s, 3.6 * s, Math.PI * 0.9, Math.PI * 1.8],
      [3.8 * s, ty - 2.6 * s, 3.4 * s, Math.PI * 1.2, Math.PI * 2.1],
      [-0.6 * s, ty + 2.4 * s, 4.0 * s, Math.PI * 0.15, Math.PI * 0.85],
    ]) {
      c.beginPath(); c.arc(lx, ly, lr, a0, a1); c.stroke();
    }
    if (snowy) {
      for (const [cx, cy, r] of [[-2.2 * s, ty - 8 * s, 5.2 * s], [4.4 * s, ty - 3.6 * s, 3.6 * s], [-7 * s, ty + 0.4 * s, 3.0 * s]]) {
        circle(c, cx, cy, r, 'rgb(246,249,255)');
      }
    }
  }
}

export function drawTree(ctx, px, py, logs, cx, cy, time = 0) {
  const { kind, tint, size } = treeLook(cx, cy);
  const l = Math.min(logs, 3);
  const bx = px + hash01(cx, cy, 1) * 12 - 6;
  const by = py + hash01(cx, cy, 2) * 6 - 3;
  const gust = time ? gustAt(time, bx) : 0;
  const lean = gust < 0.02 ? 0 : gust * (0.085 + 0.035 * Math.sin(time * 6 + hash01(cx, cy, 41) * 6.28));
  const img = (island === 'green' || island === 'chain') && ILLUST[kind === 0 ? 'tree_pine' : 'tree_broadleaf'];
  if (img) {
    const s = 0.7 + 0.18 * l + size * 0.12;
    const dh = 60 * s;
    const dw = dh * (img.width / img.height);
    softShadow(ctx, bx + 4, by + 1, dw * 0.42, 5.5 * s, 0.24);
    ctx.save();
    ctx.translate(bx, by);
    if (lean) ctx.transform(1, 0, -lean, 1, 0, 0);
    ctx.drawImage(img, -dw / 2, -dh + 3, dw, dh);
    ctx.restore();
    return;
  }
  const spr = sprite(`tree${island}${kind}${tint}${size}${l}`, 46, 58, 22, (c) => (island === 'green' || island === 'chain' ? treeBody(c, kind, tint, size, l) : islandTree(c, kind, tint, size, l)));
  if (gust < 0.02) {
    stamp(ctx, spr, bx, by);
    return;
  }
  // bend from the foot of the trunk, shivering a little as it goes
  ctx.save();
  ctx.translate(bx, by);
  ctx.transform(1, 0, -lean, 1, 0, 0);
  stamp(ctx, spr, 0, 0);
  ctx.restore();
}

/** A few leaves blown off a broadleaf tree while a gust is on it. */
export function drawLeaves(ctx, x, y, cx, cy, time) {
  const gust = gustAt(time, x);
  if (gust < 0.3 || hash01(cx, cy, 42) > 0.14 || treeLook(cx, cy).kind !== 1) return;
  for (let k = 0; k < 2; k++) {
    const p = (time * 0.55 + hash01(cx, cy, 43 + k)) % 1;
    const lx = x + p * 46 + k * 7;
    const ly = y - 30 + p * p * 30 + Math.sin(p * 11 + k * 2) * 4 + k * 5;
    ctx.globalAlpha = gust * Math.min(1, Math.sin(p * Math.PI) * 2);
    ellipse(ctx, lx, ly, 2.4, 1.3 + Math.abs(Math.sin(p * 17 + k)) * 0.6, k ? 'rgb(196,186,70)' : 'rgb(120,176,62)');
  }
  ctx.globalAlpha = 1;
}

// --- Wild plants and scenery ------------------------------------------------------
function appleBody(c, ripe, v) {
  softShadow(c, 3, 1, 14, 5, 0.28);
  poly(c, [[-2.6, 0.5], [-1.6, -13], [1.6, -13], [2.6, 0.5]], 'rgb(118,82,48)');
  outline(c, [[-2.6, 0.5], [-1.6, -13], [1.6, -13], [2.6, 0.5]], INK, 0.9);
  const dark = 'rgb(64,108,46)';
  const mid = 'rgb(104,148,66)';
  const light = 'rgb(148,186,88)';
  const lobes = [[-7, -18, 7.6], [7, -18.5, 7.6], [0, -16, 8], [0, -23.5, 8.2]];
  for (const [cx, cy, r] of lobes) circle(c, cx, cy, r + 1.1, INK);
  for (const [cx, cy, r] of lobes) circle(c, cx, cy, r, dark);
  for (const [cx, cy, r] of lobes) circle(c, cx - 0.5, cy - 1.1, r * 0.88, mid);
  circle(c, -1.5, -24.5, 5.2, light);
  for (let k = 0; k < 9; k++) {
    const x = (hash01(v, k, 201) - 0.5) * 20;
    const y = -20 + (hash01(v, k, 202) - 0.5) * 12;
    if (!ripe) {
      if (k < 4) circle(c, x, y, 1.1, 'rgb(246,232,236)');
      continue;
    }
    circle(c, x, y, 2.3, 'rgb(196,52,42)');
    circle(c, x - 0.6, y - 0.7, 0.7, 'rgb(255,180,158)');
  }
}

function berryBody(c, ripe, v) {
  softShadow(c, 1, 2, 12, 4.4, 0.26);
  const dark = 'rgb(52,92,44)';
  const mid = 'rgb(84,128,60)';
  const light = 'rgb(120,162,78)';
  const lobes = [[-5.6, -3, 5.2], [5.6, -3, 5.2], [0, -5.8, 6.4], [1, -1, 4.8]];
  for (const [cx, cy, r] of lobes) circle(c, cx, cy, r + 1.0, INK);
  for (const [cx, cy, r] of lobes) circle(c, cx, cy, r, dark);
  for (const [cx, cy, r] of lobes) circle(c, cx - 0.4, cy - 0.8, r * 0.86, mid);
  circle(c, -1, -6.8, 4.0, light);
  if (!ripe) return;
  for (let k = 0; k < 9; k++) {
    const x = (hash01(v, k, 211) - 0.5) * 16;
    const y = -4 + (hash01(v, k, 212) - 0.5) * 8;
    circle(c, x, y, 1.5, 'rgb(104,52,148)');
    circle(c, x - 0.4, y - 0.4, 0.5, 'rgb(212,176,244)');
  }
}

/** Pumpkins and melons: a vine with leaves along the ground, and the fruit on it. */
function vineBody(c, melon, ripe, v) {
  c.strokeStyle = 'rgb(74,112,44)';
  c.lineWidth = 1.2;
  c.beginPath();
  c.moveTo(-15, 1);
  c.bezierCurveTo(-7, -7, -1, 8, 6, 0);
  c.bezierCurveTo(9, -4, 13, -2, 16, -5);
  c.stroke();
  for (const [x, y] of [[-13, -1], [-4, -5], [3, 5], [13, -5], [-9, 5]]) {
    ellipse(c, x, y, 4.2, 2.6, 'rgb(88,136,56)');
    line(c, x - 2.5, y, x + 2.5, y, 'rgba(190,224,134,0.55)', 0.7);
  }
  const spots = [[-5, 1, 1], [8, 2, 0.8], [1 + v, -5, 0.65]];
  for (const [x, y, s] of spots) {
    if (!ripe) {
      circle(c, x, y, 1.6, melon ? 'rgb(250,240,150)' : 'rgb(246,190,40)');
      continue;
    }
    softShadow(c, x + 1, y + 3 * s, 8 * s, 3 * s, 0.25);
    if (melon) {
      ellipse(c, x, y, 8.6 * s, 6.4 * s, INK);
      ellipse(c, x, y, 7.6 * s, 5.5 * s, 'rgb(56,118,64)');
      for (const k of [-4, 0, 4]) ellipse(c, x + k * s, y, 0.7 * s, (k ? 4.4 : 5.4) * s, 'rgb(148,194,106)');
      ellipse(c, x - 2.5 * s, y - 2.8 * s, 2.2 * s, 1.1 * s, 'rgba(235,255,215,0.65)');
    } else {
      ellipse(c, x, y, 7.8 * s, 5.8 * s, INK);
      ellipse(c, x, y, 6.9 * s, 4.9 * s, 'rgb(208,110,32)');
      ellipse(c, x, y, 4.3 * s, 4.9 * s, 'rgb(232,138,44)');
      ellipse(c, x, y, 1.8 * s, 4.9 * s, 'rgb(246,166,68)');
      line(c, x, y - 4.6 * s, x + 1.4, y - 7 * s, 'rgb(84,104,40)', 1.6);
    }
  }
}

export function drawPlant(ctx, px, py, kind, ripe, cx, cy) {
  const v = Math.floor(hash01(cx, cy, 13) * 3);
  const spr = sprite(`plant${kind}${ripe ? 1 : 0}${v}`, 22, 38, 12, (c) => {
    if (kind === APPLE) appleBody(c, ripe, v);
    else if (kind === BERRY) berryBody(c, ripe, v);
    else vineBody(c, kind === MELON, ripe, v);
  });
  stamp(ctx, spr, px + hash01(cx, cy, 14) * 8 - 4, py + hash01(cx, cy, 15) * 4 - 2);
}

function decorBody(c, kind, v) {
  const at = (k, w, h) => [(hash01(v, k, 221) - 0.5) * w, (hash01(v, k, 222) - 0.5) * h];
  if (kind === WHEAT) {
    // loose golden tufts on the grass, with no tilled soil under them
    for (let k = 0; k < 5; k++) {
      const [x, y] = at(k, 30, 13);
      for (const lean of [-3, 0, 3]) {
        line(c, x, y, x + lean, y - 9, 'rgb(186,156,66)', 0.9);
        ellipse(c, x + lean, y - 10, 1.1, 2.4, 'rgb(240,208,100)');
      }
    }
  } else if (kind === FLOWERS) {
    const colors = ['#f06292', '#ffd54f', '#ffffff', '#9575cd'];
    for (let k = 0; k < 6; k++) {
      const [x, y] = at(k, 26, 12);
      line(c, x, y, x, y - 4, 'rgb(64,120,44)', 0.9);
      circle(c, x, y - 5, 2.1, colors[(v + (k % 2)) % 4]);
      circle(c, x, y - 5, 0.8, '#c77d12');
    }
  } else if (kind === MUSHROOMS) {
    for (let k = 0; k < 3; k++) {
      const [x, y] = at(k, 22, 10);
      const s = 1 - k * 0.18;
      rect(c, x - 1.4 * s, y - 4 * s, 2.8 * s, 4 * s, 'rgb(238,228,206)');
      ellipse(c, x, y - 4.6 * s, 4.4 * s, 2.6 * s, 'rgb(184,52,40)');
      circle(c, x - 1.5 * s, y - 5.2 * s, 0.7 * s, '#fff');
      circle(c, x + 1.6 * s, y - 4.6 * s, 0.6 * s, '#fff');
    }
  } else if (kind === REEDS) {
    for (let k = 0; k < 9; k++) {
      const [x, y] = at(k, 24, 10);
      const h = 9 + hash01(v, k, 223) * 8;
      line(c, x, y, x + (x > 0 ? 2 : -2), y - h, 'rgb(96,134,56)', 1.2);
      if (k % 3 === 0) ellipse(c, x + (x > 0 ? 2 : -2), y - h, 1.5, 3.2, 'rgb(122,78,40)');
    }
  } else if (kind === LILY) {
    for (let k = 0; k < 3; k++) {
      const [x, y] = at(k, 28, 12);
      ellipse(c, x, y, 5.4 - k, 2.8 - k * 0.4, 'rgb(62,138,74)');
      line(c, x, y, x + 5 - k, y - 1, 'rgba(20,60,50,0.8)', 1);
      if (k === 0) {
        circle(c, x - 1, y - 1.6, 2, '#f8bbd0');
        circle(c, x - 1, y - 2, 0.8, '#ffd54f');
      }
    }
  }
}

export function drawDecor(ctx, px, py, kind, cx, cy) {
  const v = Math.floor(hash01(cx, cy, 16) * 3);
  stamp(ctx, sprite(`decor${kind}${v}`, 20, 22, 10, (c) => decorBody(c, kind, v)), px, py);
}

function stone(c, x, y, r, seed) {
  const j = (k) => 1 + (hash01(seed, k, 11) - 0.5) * 0.3;
  const pts = [[-r, 0.1 * r], [-r * 0.72 * j(1), -r * 0.85 * j(2)], [r * 0.1, -r * 1.08 * j(3)],
    [r * 0.82 * j(4), -r * 0.7 * j(5)], [r * 1.02, 0.1 * r], [r * 0.5, r * 0.6], [-r * 0.5, r * 0.55]]
    .map((p) => [p[0] + x, p[1] + y]);
  polyGrad(c, pts, 'rgb(218,204,170)', 'rgb(148,130,102)');
  // lit top facet and shaded right facet
  poly(c, [pts[1], pts[2], pts[3], [x + r * 0.2, y - r * 0.35], [x - r * 0.5, y - r * 0.3]], 'rgba(255,250,232,0.65)');
  poly(c, [pts[3], pts[4], pts[5], [x + r * 0.15, y + r * 0.1]], 'rgba(78,58,34,0.32)');
  outline(c, pts, INK, 1.25);
}

function rockBody(c, amount, seed) {
  castOval(c, 19, 0.3);
  softShadow(c, 1, 3, 17, 6.5, 0.3);
  ellipse(c, 0, 3, 15, 6, 'rgba(150,128,92,0.45)'); // trampled earth and chippings
  for (let k = 0; k < 9; k++) {
    const px = hash01(seed, k, 12) * 30 - 15;
    const py = hash01(seed, k, 13) * 10 - 1;
    ellipse(c, px + 0.4, py + 0.5, 1.3, 0.7, 'rgba(52,38,24,0.35)');
    ellipse(c, px, py, 1.2, 0.75, 'rgba(214,200,170,0.92)');
  }
  const offsets = [[-8, 1], [7, 2], [-1, -6], [3, 5]];
  const order = [2, 0, 1, 3]; // back stones first
  for (const k of order) {
    if (k >= amount) continue;
    const r = 5.5 + hash01(seed, k, 5) * 3.5;
    stone(c, offsets[k][0], offsets[k][1], r, seed * 7 + k);
  }
  // small ground-contact grass tufts and pebbles around the base
  for (let k = 0; k < 4; k++) {
    const gx = (hash01(seed, k, 17) - 0.5) * 24;
    const gy = 3 + hash01(seed, k, 18) * 5;
    line(c, gx, gy, gx - 1.5, gy - 3, 'rgba(74,118,46,0.85)', 0.9);
    line(c, gx + 0.5, gy, gx + 1.8, gy - 2.6, 'rgba(104,148,62,0.85)', 0.9);
  }
}

export function drawRock(ctx, px, py, amount, cx, cy) {
  const a = Math.min(amount, 4);
  const rImg = (island === 'green' || island === 'chain') && ILLUST.rock;
  if (rImg) {
    const dw = 28 + a * 8;
    const dh = dw * (rImg.height / rImg.width);
    softShadow(ctx, px + 2, py + 3, dw * 0.48, dh * 0.3, 0.25);
    ctx.drawImage(rImg, px - dw / 2, py - dh * 0.72, dw, dh);
    return;
  }
  const v = Math.floor(hash01(cx, cy, 5) * 3);
  const spr = sprite(`rock${a}${v}`, 30, 19, 14, (c) => rockBody(c, a, v + 1));
  stamp(ctx, spr, px, py);
}

/**
 * A deer standing at (x, y). `way` is 1 to face right, -1 left. `graze` runs from
 * 0 (head up) to 1 (nose in the grass); `chew` nibbles; `step` swings the legs.
 */
export function drawDeer(c, x, y, way, graze = 0, chew = 0, step = 0) {
  softShadow(c, x, y + 1, 9.5, 3.2, 0.25);
  [-5, -2, 3, 6].forEach((dx, k) => {
    const swing = k % 2 ? step : -step;
    line(c, x + dx * way, y - 6, x + (dx + swing) * way, y, 'rgb(96,62,36)', 1.5);
    circle(c, x + (dx + swing) * way, y, 0.9, 'rgb(42,26,18)'); // hoof
  });
  ellipse(c, x, y - 8, 8.6, 4.9, INK);
  ellipse(c, x, y - 8, 8, 4.4, 'rgb(172,118,66)');
  ellipse(c, x + 0.5 * way, y - 6.2, 5.4, 2.0, 'rgb(220,188,144)'); // pale underbelly
  ellipse(c, x - 7 * way, y - 9, 2.2, 2.6, 'rgb(240,230,210)');
  // the neck swings down from the shoulder to reach the grass
  const hx = x + (10 + graze * 3) * way;
  const hy = y - 15.5 + graze * 13 + chew;
  line(c, x + 5 * way, y - 9, hx - way, hy + 0.5, 'rgb(172,118,66)', 3.6);
  poly(c, [[hx - 2.2 * way, hy - 1.5], [hx - 4.2 * way, hy - 4.2], [hx - 0.8 * way, hy - 2.4]], 'rgb(156,104,56)'); // ear
  ellipse(c, hx, hy, 3.9, 2.9, INK);
  ellipse(c, hx, hy, 3.4, 2.4, 'rgb(186,132,78)');
  for (const lean of [-2.6, 1.6]) line(c, hx - way, hy - 1.5, hx + (lean - 1) * way, hy - 7.5, 'rgb(230,214,180)', 1.2);
  circle(c, hx + way, hy - 0.5, 0.75, '#201008');
}

/** A wild boar: low, dark and bristly, rooting with its snout when `graze` is near 1. */
function drawBoar(c, x, y, way, graze = 0, chew = 0, step = 0) {
  softShadow(c, x, y + 1, 9.5, 3.2, 0.25);
  [-5, -2, 2, 5].forEach((dx, k) => {
    const swing = k % 2 ? step : -step;
    line(c, x + dx * way, y - 4, x + (dx + swing * 0.6) * way, y, 'rgb(52,36,28)', 1.9);
  });
  ellipse(c, x - way, y - 7, 9.0, 5.9, INK);
  ellipse(c, x - way, y - 7, 8.4, 5.4, 'rgb(104,74,54)');
  ellipse(c, x - 1.5 * way, y - 9.4, 5.5, 2.0, 'rgb(126,92,68)'); // shoulder highlight
  for (const dx of [-5, -2, 1]) line(c, x + dx * way, y - 11.5, x + (dx - 1) * way, y - 14, 'rgb(62,44,34)', 1.3);
  line(c, x - 9 * way, y - 8, x - 11.5 * way, y - 11 + chew, 'rgb(62,44,34)', 1.1);
  const hx = x + 7.5 * way;
  const hy = y - 8 + graze * 4 + chew * 0.6;
  ellipse(c, hx, hy, 5.1, 4.3, INK);
  ellipse(c, hx, hy, 4.6, 3.8, 'rgb(120,86,62)');
  ellipse(c, hx + 4.2 * way, hy + 1.2, 2.1, 1.8, 'rgb(170,120,100)');
  poly(c, [[hx - 2 * way, hy - 3], [hx - way, hy - 6.5], [hx + way, hy - 3.4]], 'rgb(78,54,40)');
  line(c, hx + 3 * way, hy + 2.4, hx + 4.4 * way, hy - 0.2, 'rgb(244,236,214)', 1.1);
  circle(c, hx + 1.4 * way, hy - 1, 0.75, '#180c08');
}

/** A rabbit that sits and nibbles, and hops when it moves: `step` lifts it off the ground. */
function drawRabbit(c, x, y, way, graze = 0, chew = 0, step = 0) {
  const lift = Math.abs(step) * 2.2;
  softShadow(c, x, y + 1, 5.5, 2, 0.22);
  const by = y - 4 - lift;
  ellipse(c, x - way, by, 5.1, 3.9, INK);
  ellipse(c, x - way, by, 4.6, 3.4, 'rgb(188,176,160)');
  circle(c, x - 5.4 * way, by - 0.6, 1.9, 'rgb(250,248,242)');
  ellipse(c, x - 2 * way, by + 2.6, 2.8, 1.2, 'rgb(160,148,134)');
  const hx = x + 3.6 * way;
  const hy = by - 2.8 + graze * 4 + chew * 0.5;
  for (const lean of [-1.6, 0.4]) {
    line(c, hx + (lean * 0.5) * way, hy - 2, hx + (lean - graze) * way, hy - 7.5 + graze, 'rgb(188,176,160)', 1.9);
    line(c, hx + (lean * 0.6) * way, hy - 3, hx + (lean - graze) * way, hy - 6.6 + graze, 'rgb(226,166,166)', 0.7);
  }
  circle(c, hx, hy, 3.2, INK);
  circle(c, hx, hy, 2.7, 'rgb(200,189,173)');
  circle(c, hx + 1.1 * way, hy - 0.6, 0.65, '#201008');
}

/** Which animal a patch holds: all are game to the hunter, this is only how they look. */
function speciesAt(seed) {
  const roll = hash01(seed, 9, 11);
  return roll < 0.55 ? drawDeer : roll < 0.8 ? drawRabbit : drawBoar;
}

/** A wild animal at `time` seconds: it feeds, looks up, and ambles a little. */
export function drawGrazingAnimal(c, x, y, seed, time, still = false) {
  const draw = speciesAt(seed);
  if (still) { // too small to see it move: one ready-made picture
    stamp(c, sprite(`animal${draw.name}`, 22, 30, 8, (g) => draw(g, 0, 0, 1)), x, y);
    return;
  }
  const t = time + hash01(seed, 3, 7) * 40; // each one on its own clock
  const ease = (v) => v * v * (3 - 2 * v);
  const clamp = (v) => Math.min(1, Math.max(0, v));
  // ambles a few steps one way and back, standing still in between
  const half = 9 + hash01(seed, 4, 7) * 6;
  const leg = t % half;
  const forward = Math.floor(t / half) % 2 === 0;
  const walk = ease(clamp(leg / 2.5));
  const offset = (forward ? walk : 1 - walk) * 12 - 6;
  const walking = leg < 2.5;
  const way = forward ? 1 : -1;
  // head down to feed once it has stopped, up again before it moves on
  const graze = walking ? 0 : ease(clamp((leg - 2.8) / 0.8)) * ease(clamp((half - 0.4 - leg) / 0.8));
  const chew = graze > 0.9 ? Math.abs(Math.sin(t * 7)) * 1.2 : 0;
  draw(c, x + offset, y, way, graze, chew, walking ? Math.sin(t * 9) * 2.2 : 0);
}

// --- Goods ------------------------------------------------------------------------
// Riding animals, facing right when `way` is 1. (x, y) is the ground under the
// belly; `step` swings the legs.
export function drawHorse(c, x, y, way, step = 0) {
  const coat = 'rgb(144,86,44)';
  const light = 'rgb(172,110,60)';
  const dark = 'rgb(58,34,20)';
  [-7, -4, 4, 7].forEach((dx, k) => {
    const swing = k % 2 ? step : -step;
    line(c, x + dx * way, y - 9, x + (dx + swing) * way, y, k < 2 ? dark : coat, 2.1);
    circle(c, x + (dx + swing) * way, y, 1.1, 'rgb(34,22,16)'); // hoof
  });
  line(c, x - 9 * way, y - 13, x - 13.5 * way, y - 4.5, dark, 2.8);
  ellipse(c, x, y - 11.5, 10.6, 5.9, INK);
  ellipse(c, x, y - 11.5, 10, 5.4, coat);
  ellipse(c, x - 1 * way, y - 13.4, 6.2, 2.2, light); // back highlight
  // saddle blanket
  poly(c, [[x - 4.5 * way, y - 16.2], [x + 3.5 * way, y - 16.2], [x + 2.5 * way, y - 11], [x - 3.5 * way, y - 11]], 'rgb(168,48,42)');
  line(c, x - 3.5 * way, y - 11, x + 2.5 * way, y - 11, 'rgb(232,196,82)', 1.0);
  line(c, x + 7 * way, y - 13, x + 11.5 * way, y - 20, coat, 4.8);
  line(c, x + 5.8 * way, y - 15, x + 10.2 * way, y - 22.6, dark, 2.2); // mane
  ellipse(c, x + 13.5 * way, y - 20, 4.7, 3.3, INK);
  ellipse(c, x + 13.5 * way, y - 20, 4.2, 2.8, coat);
  line(c, x + 11.2 * way, y - 21.4, x + 15.8 * way, y - 19.2, 'rgb(76,46,24)', 1.0); // bridle
  poly(c, [[x + 10.5 * way, y - 22], [x + 11 * way, y - 25.8], [x + 13 * way, y - 22.4]], dark);
  circle(c, x + 13.5 * way, y - 20.8, 0.75, '#180c08');
}

export function drawCamel(c, x, y, way, step = 0) {
  const coat = 'rgb(206,166,102)';
  const light = 'rgb(228,194,132)';
  const dark = 'rgb(142,102,56)';
  [-7, -4, 4, 7].forEach((dx, k) => {
    const swing = k % 2 ? step : -step;
    line(c, x + dx * way, y - 11, x + (dx + swing) * way, y, k < 2 ? dark : coat, 1.9);
    ellipse(c, x + (dx + swing) * way, y, 1.5, 0.8, 'rgb(96,72,44)'); // padded foot
  });
  line(c, x - 9 * way, y - 14, x - 11.5 * way, y - 7.5, dark, 1.5);
  circle(c, x - 11.5 * way, y - 7.2, 1.2, dark); // tail tuft
  ellipse(c, x, y - 13.5, 10.6, 5.5, INK);
  ellipse(c, x, y - 13.5, 10, 5, coat);
  // two humps with patterned saddle cloth between them
  ellipse(c, x - 5 * way, y - 18, 4.0, 4.2, INK);
  ellipse(c, x - 5 * way, y - 18, 3.6, 3.8, coat);
  ellipse(c, x + 4.5 * way, y - 18, 3.8, 4.0, INK);
  ellipse(c, x + 4.5 * way, y - 18, 3.4, 3.6, coat);
  ellipse(c, x - 5 * way, y - 19.2, 2.0, 1.6, light);
  ellipse(c, x + 4.5 * way, y - 19.2, 1.8, 1.5, light);
  poly(c, [[x - 3 * way, y - 16.5], [x + 2.5 * way, y - 16.5], [x + 2 * way, y - 12], [x - 2.5 * way, y - 12]], 'rgb(156,48,46)');
  line(c, x + 8 * way, y - 13, x + 13 * way, y - 13.5, coat, 4.2);
  line(c, x + 13 * way, y - 13.5, x + 14 * way, y - 23, coat, 3.4);
  ellipse(c, x + 15.6 * way, y - 23.4, 4.3, 2.9, INK);
  ellipse(c, x + 15.6 * way, y - 23.4, 3.8, 2.4, coat);
  line(c, x + 13.6 * way, y - 25, x + 13.2 * way, y - 27.2, dark, 1.5);
  circle(c, x + 15.4 * way, y - 24, 0.75, '#180c08');
}

/** The cart alone, centred on (x, y) on the ground. */
function drawCart(c, x, y, way) {
  const wood = 'rgb(150,96,50)';
  const dark = 'rgb(70,44,24)';
  poly(c, [[x - 11, y - 12], [x + 11, y - 12], [x + 9, y - 5], [x - 9, y - 5]], wood);
  line(c, x - 11, y - 12, x + 11, y - 12, dark, 1.6);
  line(c, x + 9 * way, y - 7, x + 19 * way, y - 9, dark, 1.6);
  for (const dx of [-6, 6]) {
    circle(c, x + dx, y - 4, 4.4, dark);
    circle(c, x + dx, y - 4, 2.8, wood);
    line(c, x + dx - 3, y - 4, x + dx + 3, y - 4, dark, 0.9);
    line(c, x + dx, y - 7, x + dx, y - 1, dark, 0.9);
  }
}

/** A cart behind a pair of horses; (x, y) is the ground under the cart. */
export function drawCarriage(c, x, y, way, step = 0) {
  drawHorse(c, x + 24 * way, y - 4, way, -step); // the far horse of the pair
  drawCart(c, x, y, way);
  drawHorse(c, x + 21 * way, y + 1, way, step);
}

const ANIMALS = { horse: drawHorse, camel: drawCamel };
const SADDLE = { horse: 15, camel: 18 }; // how high a rider sits

export function goodBody(c, good) {
  switch (good) {
    case 'log': {
      softShadow(c, 1, 2.5, 9, 3, 0.3);
      const g = c.createLinearGradient(0, -3, 0, 3);
      g.addColorStop(0, css([0.62, 0.42, 0.22]));
      g.addColorStop(1, css([0.34, 0.21, 0.1]));
      c.fillStyle = g;
      c.beginPath();
      if (c.roundRect) c.roundRect(-8, -3, 15, 6, 2.5);
      else c.rect(-8, -3, 15, 6);
      c.fill();
      c.strokeStyle = 'rgba(30,15,5,0.35)';
      c.lineWidth = 0.7;
      for (const x of [-4, 0, 3.5]) { c.beginPath(); c.moveTo(x, -2.5); c.lineTo(x + 0.8, 2.5); c.stroke(); }
      ellipse(c, 7, 0, 2.4, 3, css([0.86, 0.7, 0.46]));
      c.strokeStyle = css([0.6, 0.42, 0.22]);
      c.lineWidth = 0.6;
      c.beginPath(); c.ellipse(7, 0, 1.3, 1.7, 0, 0, TAU); c.stroke();
      break;
    }
    case 'plank': {
      softShadow(c, 1, 3, 10, 3, 0.28);
      for (let k = 0; k < 3; k++) {
        const y = 1.5 - k * 2.4;
        polyGrad(c, [[-8.5 + k * 0.6, y - 1.2], [8.5, y - 1.2], [8.5, y + 1.2], [-8.5 + k * 0.6, y + 1.2]],
          css([0.95, 0.8, 0.54]), css([0.78, 0.6, 0.36]));
        line(c, -8 + k * 0.6, y + 1.2, 8.5, y + 1.2, 'rgba(70,40,15,0.45)', 0.6);
      }
      break;
    }
    case 'stone':
      softShadow(c, 1, 2, 7, 2.6, 0.28);
      stone(c, 0, 1.5, 4.8, 3);
      break;
    case 'fish': {
      softShadow(c, 1, 2, 8, 2.8, 0.26);
      polyGrad(c, [[-7, 0], [-3, -3], [3, -3], [6, 0], [3, 3], [-3, 3]], 'rgb(190,205,220)', 'rgb(96,120,150)');
      poly(c, [[6, 0], [10, -3.2], [10, 3.2]], 'rgb(110,136,164)');
      circle(c, -4.4, -0.8, 0.9, '#10202c');
      line(c, -1, -2.4, -1, 2.4, 'rgba(255,255,255,0.35)', 0.7);
      break;
    }
    case 'grain': {
      softShadow(c, 0, 2, 7, 2.4, 0.26);
      for (const dx of [-4, 0, 4]) {
        line(c, dx, 2, dx + (dx > 0 ? 1.5 : dx < 0 ? -1.5 : 0), -8, 'rgb(150,120,50)', 1);
        for (let k = 0; k < 4; k++) {
          ellipse(c, dx + (dx > 0 ? 1.5 : dx < 0 ? -1.5 : 0) * (1 - k * 0.1), -8 + k * 1.8, 1.5, 2.2, 'rgb(224,184,70)');
        }
      }
      line(c, -5, -1, 5, -1, 'rgb(120,80,40)', 1.2);
      break;
    }
    case 'flour': {
      softShadow(c, 0, 3, 7, 2.6, 0.28);
      polyGrad(c, [[-5, 3], [-5.5, -3], [-2, -5.5], [2, -5.5], [5.5, -3], [5, 3]], 'rgb(246,240,226)', 'rgb(200,190,168)');
      line(c, -3.5, -4.6, 3.5, -4.6, 'rgb(150,110,70)', 1.3);
      line(c, -4.2, 0.5, 4.2, 0.5, 'rgba(120,90,60,0.35)', 0.8);
      break;
    }
    case 'olive': {
      softShadow(c, 0, 3, 7, 2.4, 0.25);
      line(c, -4, -3, 4, -5, 'rgb(94,124,64)', 1.3);
      ellipse(c, -2.2, 0.5, 2.8, 2.2, 'rgb(104,138,52)');
      ellipse(c, 2.0, 1.2, 2.7, 2.1, 'rgb(74,98,38)');
      ellipse(c, 0.4, -1.6, 2.6, 2.0, 'rgb(126,160,64)');
      circle(c, -2.8, -0.2, 0.7, 'rgba(255,255,255,0.45)');
      break;
    }
    case 'olive_oil': {
      softShadow(c, 0, 3, 6.5, 2.3, 0.26);
      ellipse(c, 0, -0.6, 4.4, 4.8, 'rgb(186,154,48)');
      ellipse(c, -1.2, -1.4, 2.6, 3.0, 'rgb(228,196,74)');
      rect(c, -1.6, -7.2, 3.2, 2.6, 'rgb(176,142,42)');
      rect(c, -1.2, -8.4, 2.4, 1.4, 'rgb(132,92,52)'); // cork
      outline(c, [[-3.8, -2], [-1.6, -7.2], [1.6, -7.2], [3.8, -2], [3.2, 3.2], [-3.2, 3.2]], INK, 0.9);
      break;
    }
    case 'honey': {
      softShadow(c, 0, 2.6, 6, 2.2, 0.26);
      poly(c, [[-4.6, 2.4], [-5.2, -2.6], [-3, -4.6], [3, -4.6], [5.2, -2.6], [4.6, 2.4]], 'rgb(232,160,28)');
      poly(c, [[-4.6, 2.4], [-5.2, -2.6], [-1, -2.6], [-1.4, 2.4]], 'rgb(255,200,70)');
      rect(c, -3.4, -6.4, 6.8, 2.2, 'rgb(150,96,48)');
      line(c, -2.4, -0.4, 2.8, -0.4, 'rgb(150,90,10)', 1);
      break;
    }
    case 'spell': {
      softShadow(c, 0, 3, 7, 2.2, 0.24);
      circle(c, 0, -2.4, 5.4, 'rgb(120,70,200)');
      circle(c, -1.4, -3.8, 3.2, 'rgb(176,130,250)');
      poly(c, [[0, -7], [1.1, -3.6], [4.4, -3.2], [1.8, -1.4], [2.6, 1.8], [0, 0.2], [-2.6, 1.8], [-1.8, -1.4], [-4.4, -3.2], [-1.1, -3.6]], 'rgb(255,236,120)');
      break;
    }
    case 'bread': {
      softShadow(c, 0, 2.4, 7, 2.4, 0.26);
      polyGrad(c, [[-6, 2], [-6.4, -1], [-3, -4], [3, -4], [6.4, -1], [6, 2]], 'rgb(226,160,82)', 'rgb(160,96,44)');
      for (const x of [-2.8, 0, 2.8]) line(c, x - 0.8, -3, x + 0.8, 0.4, 'rgba(110,60,20,0.6)', 1);
      break;
    }
    case 'horse':
      c.save();
      c.scale(0.55, 0.55);
      drawHorse(c, -1, 9, 1);
      c.restore();
      break;
    case 'camel':
      c.save();
      c.scale(0.52, 0.52);
      drawCamel(c, -2, 11, 1);
      c.restore();
      break;
    case 'carriage':
      c.save();
      c.scale(0.6, 0.6);
      drawCart(c, -2, 8, 1);
      c.restore();
      break;
    case 'boat':
      c.save();
      c.scale(0.5, 0.5);
      drawBoat(c, 0, 8, 0, { still: true });
      c.restore();
      break;
    case 'pig': {
      softShadow(c, 0, 3, 9, 3, 0.26);
      for (const x of [-4, -1, 2, 4]) line(c, x, 0, x, 3, 'rgb(180,108,108)', 1.6);
      ellipse(c, -0.5, -1.5, 7, 4.6, 'rgb(236,160,158)');
      circle(c, 6, -3, 3.4, 'rgb(244,176,172)');
      poly(c, [[4.6, -5.4], [5.4, -8.4], [7, -5.8]], 'rgb(210,126,126)');
      ellipse(c, 9, -2.4, 1.4, 1.8, 'rgb(196,104,110)');
      circle(c, 6.8, -4, 0.7, '#2a1414');
      break;
    }
    case 'cow':
      c.save();
      c.scale(0.62, 0.62);
      drawCow(c, -1, 8, 1);
      c.restore();
      break;
    case 'goat': {
      c.save();
      c.scale(0.74, 0.74);
      drawGoat(c, -1, 7, 1);
      c.restore();
      break;
    }
    case 'chicken': {
      c.save();
      c.scale(0.92, 0.92);
      drawChicken(c, -1, 5, 1);
      c.restore();
      break;
    }
    case 'egg': {
      // straw nest with speckled cream-white eggs
      softShadow(c, 0, 3, 7, 2.4, 0.25);
      ellipse(c, 0, 1.5, 6.2, 2.6, 'rgb(168,128,62)');
      ellipse(c, 0, 0.6, 5.2, 1.9, 'rgb(132,96,42)');
      for (const [ex, ey, col] of [[-2.2, -0.4, 'rgb(252,244,224)'], [2.0, -0.2, 'rgb(246,232,202)'], [0, -1.6, 'rgb(255,248,232)']]) {
        ellipse(c, ex, ey, 2.1, 2.6, col);
        outline(c, [[ex - 2, ey], [ex, ey - 2.5], [ex + 2, ey], [ex, ey + 2.5]], 'rgba(90,70,40,0.28)', 0.6);
      }
      break;
    }
    case 'milk': {
      // a metal churn
      softShadow(c, 0, 3, 6, 2.2, 0.26);
      polyGrad(c, [[-4.4, 3], [-4.4, -3], [-2.4, -5], [-2.4, -7], [2.4, -7], [2.4, -5], [4.4, -3], [4.4, 3]], 'rgb(236,240,244)', 'rgb(150,160,172)');
      line(c, -3.2, -7, 3.2, -7, 'rgb(110,118,130)', 1.4);
      line(c, -4.4, 0, 4.4, 0, 'rgb(110,118,130)', 0.9);
      break;
    }
    case 'butter': {
      softShadow(c, 0, 3, 8, 2.6, 0.26);
      poly(c, [[-6, 2.6], [-6, -1.6], [3, -1.6], [3, 2.6]], 'rgb(240,200,70)');
      poly(c, [[-6, -1.6], [-3, -4.6], [6, -4.6], [3, -1.6]], 'rgb(255,232,130)');
      poly(c, [[3, -1.6], [6, -4.6], [6, -0.4], [3, 2.6]], 'rgb(204,160,40)');
      break;
    }
    case 'cheese': {
      // golden cheese wedge with holes
      softShadow(c, 0, 3, 8, 2.6, 0.26);
      const wedge = [[-6, 2.6], [5.5, 2.6], [5.5, -2.2], [-2.5, -5.2], [-6, -1.6]];
      poly(c, [[-6, 2.6], [5.5, 2.6], [5.5, -2.2], [-6, -1.6]], 'rgb(242,190,48)');
      poly(c, [[-6, -1.6], [5.5, -2.2], [-2.5, -5.2]], 'rgb(255,222,92)');
      outline(c, wedge, INK, 1.0);
      circle(c, -1.5, 0.5, 1.1, 'rgb(198,136,24)');
      circle(c, 2.4, 0.9, 0.85, 'rgb(198,136,24)');
      circle(c, -1.8, -2.8, 0.75, 'rgb(218,162,36)');
      break;
    }
    case 'meat': {
      softShadow(c, 0, 3, 8, 2.8, 0.28);
      line(c, 1, -1, 8, 4, 'rgb(244,236,220)', 2.4);
      circle(c, 8, 4.6, 1.6, 'rgb(244,236,220)');
      ellipse(c, -2, -2.5, 6.4, 5, 'rgb(150,44,40)');
      ellipse(c, -2.6, -3.1, 4.6, 3.4, 'rgb(204,82,66)');
      ellipse(c, -3.6, -4, 1.8, 1.2, 'rgba(255,220,200,0.7)');
      break;
    }
    case 'gold': {
      softShadow(c, 0, 2, 7, 2.6, 0.28);
      for (const [x, y] of [[-3.6, 1], [3.4, 1.2], [0, -2.4]]) {
        polyGrad(c, [[x - 4, y + 1.6], [x - 2.4, y - 1.8], [x + 2.4, y - 1.8], [x + 4, y + 1.6]], 'rgb(255,226,80)', 'rgb(176,124,10)');
        line(c, x - 2, y - 1.4, x + 1.6, y - 1.4, 'rgba(255,255,230,0.85)', 0.9);
      }
      break;
    }
    case 'coal':
    case 'ore':
    case 'copper': {
      softShadow(c, 0, 2, 7, 2.6, 0.28);
      const coal = good === 'coal';
      const rust = good === 'copper';
      for (const [x, y, r] of [[-3.4, 1, 3.4], [3, 1.2, 3.2], [0, -2, 3.6]]) {
        const pts = [[x - r, y + 0.8], [x - r * 0.7, y - r * 0.8], [x + r * 0.3, y - r], [x + r, y - r * 0.2], [x + r * 0.8, y + r * 0.7], [x - r * 0.4, y + r * 0.8]];
        polyGrad(c, pts, coal ? 'rgb(86,86,96)' : rust ? 'rgb(224,120,54)' : 'rgb(214,222,236)', coal ? 'rgb(14,14,18)' : rust ? 'rgb(112,48,20)' : 'rgb(108,118,136)');
        poly(c, [pts[1], pts[2], [x + r * 0.1, y - r * 0.3]], coal ? 'rgba(200,200,220,0.35)' : rust ? 'rgba(255,200,150,0.45)' : 'rgba(255,255,255,0.6)');
        if (!coal) circle(c, x + 0.6, y - 0.4, 0.7, rust ? 'rgb(255,190,110)' : 'rgb(255,255,255)');
      }
      break;
    }
    case 'iron': {
      softShadow(c, 0, 3, 8, 2.8, 0.28);
      for (const [x, y] of [[-3.4, 1.4], [3.4, 1.4], [0, -2.2]]) {
        polyGrad(c, [[x - 5, y + 2], [x - 3.6, y - 1.6], [x + 3.6, y - 1.6], [x + 5, y + 2]], 'rgb(226,230,238)', 'rgb(120,128,144)');
        poly(c, [[x - 3.6, y - 1.6], [x + 3.6, y - 1.6], [x + 3.2, y - 0.6], [x - 3.2, y - 0.6]], 'rgba(255,255,255,0.6)');
      }
      break;
    }
    case 'armor': {
      softShadow(c, 0, 4, 8, 2.8, 0.26);
      poly(c, [[-6, -4], [-3, -6], [3, -6], [6, -4], [5, 4], [0, 6], [-5, 4]], 'rgb(150,158,176)');
      line(c, 0, -5, 0, 5, 'rgb(205,210,222)', 1.2);
      line(c, -4, -1, 4, -1, 'rgb(110,116,132)', 1);
      break;
    }
    case 'sword': {
      softShadow(c, 0, 3, 8, 2.6, 0.26);
      line(c, -5, 4, 5, -6, 'rgb(205,210,222)', 2.2);
      line(c, -5, 4, 5, -6, 'rgb(150,156,170)', 0.8);
      line(c, -2.6, 0.6, 0.6, 3.4, 'rgb(190,150,60)', 2);
      line(c, -6.4, 5.4, -4.2, 3.2, 'rgb(110,70,40)', 2.4);
      break;
    }
    case 'soldier': {
      softShadow(c, 0, 3, 8, 2.6, 0.26);
      circle(c, 0, -1, 5.4, 'rgb(170,174,186)');
      circle(c, -1, -2, 4.4, 'rgb(205,208,218)');
      rect(c, -6, 1, 12, 2, 'rgb(110,114,128)');
      line(c, 0, -6, 0, -9, 'rgb(190,40,34)', 2);
      break;
    }
    case 'archer': {
      softShadow(c, 0, 3, 8, 2.6, 0.26);
      line(c, -4, -7, 3, 0, 'rgb(130,86,46)', 2);
      line(c, 3, 0, -4, 6, 'rgb(130,86,46)', 2);
      line(c, -4, -7, -4, 6, 'rgb(240,236,220)', 0.8);
      line(c, -6, 0, 6, 0, 'rgb(96,64,36)', 1.2);
      poly(c, [[6, -2.2], [9, 0], [6, 2.2]], 'rgb(160,166,178)');
      break;
    }
    case 'copper_ingot': {
      softShadow(c, 0, 3, 8, 2.8, 0.28);
      for (const [x, y] of [[-3.4, 1.4], [3.4, 1.4], [0, -2.2]]) {
        polyGrad(c, [[x - 5, y + 2], [x - 3.6, y - 1.6], [x + 3.6, y - 1.6], [x + 5, y + 2]], 'rgb(240,150,90)', 'rgb(140,66,30)');
        poly(c, [[x - 3.6, y - 1.6], [x + 3.6, y - 1.6], [x + 3.2, y - 0.6], [x - 3.2, y - 0.6]], 'rgba(255,215,180,0.6)');
      }
      break;
    }
    case 'fruit': {
      softShadow(c, 0, 3.6, 7.6, 2.6, 0.28);
      circle(c, -2.4, 0.6, 4, 'rgb(196,34,30)');
      circle(c, 3.2, 1.4, 3.4, 'rgb(240,134,28)');
      circle(c, -3.6, -0.8, 1.2, 'rgb(255,170,150)');
      line(c, -2.4, -3, -1.6, -5.6, 'rgb(96,64,36)', 1.2);
      ellipse(c, 0.8, -5, 2.4, 1.3, 'rgb(90,160,60)');
      break;
    }
    case 'iron_tool':
    case 'copper_tool': {
      const metal = good === 'copper_tool' ? 'rgb(212,112,56)' : 'rgb(150,156,168)';
      softShadow(c, 0, 3, 8, 2.6, 0.26);
      line(c, -5, 3, 4, -5, 'rgb(130,86,46)', 2);
      poly(c, [[1.5, -7.6], [7, -4], [5.4, -1.6], [0, -5.4]], metal);
      line(c, -4, -5, 5, 3, metal, 1.4);
      line(c, 2.4, 2, 5.6, 5.4, 'rgb(130,86,46)', 1.6);
      break;
    }
    case 'herbs': {
      softShadow(c, 0, 3.2, 7, 2.4, 0.26);
      for (const [dx, dy, ang] of [[-2, 0, -0.5], [2, 0, 0.5], [0, -1, 0]]) {
        line(c, dx, 3, dx + Math.sin(ang) * 4, -5, 'rgb(64,132,54)', 1.4);
        ellipse(c, dx + Math.sin(ang) * 3.2, -3.6 + dy, 2.4, 1.3, 'rgb(88,168,70)');
      }
      line(c, -2.5, 1.6, 2.5, 1.6, 'rgb(156,112,62)', 1.4);
      break;
    }
    case 'spices': {
      softShadow(c, 0, 3.2, 7, 2.4, 0.26);
      polyGrad(c, [[-5.2, 2.6], [-4, -2.2], [4, -2.2], [5.2, 2.6]], 'rgb(176,120,66)', 'rgb(112,72,36)');
      ellipse(c, 0, -2.2, 4.2, 1.6, 'rgb(214,82,36)');
      circle(c, -1.2, -2.4, 1.1, 'rgb(236,158,42)');
      circle(c, 1.4, -2, 1.0, 'rgb(186,46,28)');
      break;
    }
    case 'salt': {
      softShadow(c, 0, 3.2, 7, 2.4, 0.26);
      poly(c, [[-5.5, 2.6], [-2.5, -2.4], [0.5, -4.4], [3.5, -2], [5.5, 2.6]], 'rgb(244,246,250)');
      outline(c, [[-5.5, 2.6], [-2.5, -2.4], [0.5, -4.4], [3.5, -2], [5.5, 2.6]], 'rgba(130,140,160,0.45)', 0.8);
      circle(c, -1.5, -0.5, 0.9, '#ffffff');
      circle(c, 1.6, 0.4, 0.8, '#ffffff');
      break;
    }
    case 'rations': {
      softShadow(c, 0, 3.4, 7.6, 2.4, 0.28);
      polyGrad(c, [[-5.4, 2.8], [-5, -3.4], [5, -3.4], [5.4, 2.8]], 'rgb(196,152,96)', 'rgb(138,98,52)');
      outline(c, [[-5.4, 2.8], [-5, -3.4], [5, -3.4], [5.4, 2.8]], 'rgb(96,64,32)', 0.9);
      line(c, -5, -0.2, 5, -0.2, 'rgb(148,54,42)', 1.5);
      line(c, 0, -3.4, 0, 2.8, 'rgb(148,54,42)', 1.5);
      break;
    }
    case 'salve': {
      softShadow(c, 0, 3.2, 6.8, 2.4, 0.26);
      polyGrad(c, [[-4.4, 2.8], [-4.6, -2.2], [4.6, -2.2], [4.4, 2.8]], 'rgb(112,164,132)', 'rgb(64,108,82)');
      ellipse(c, 0, -2.2, 4.6, 1.6, 'rgb(154,220,168)');
      rect(c, -0.8, -0.6, 1.6, 2.2, 'rgb(245,248,244)');
      rect(c, -1.4, -0.1, 2.8, 1.1, 'rgb(245,248,244)');
      break;
    }
    default:
      circle(c, 0, 0, 3, '#fff');
  }
}

export function drawGood(ctx, x, y, good) {
  stamp(ctx, sprite(`good:${good}`, 12, 12, 8, (c) => goodBody(c, good)), x, y);
}

/** A black and white dairy cow, facing `way`. */
export function drawCow(c, x, y, way) {
  softShadow(c, x, y + 1, 11.5, 3.6, 0.25);
  for (const dx of [-7, -4, 3, 6]) {
    line(c, x + dx * way, y - 6, x + dx * way, y, 'rgb(70,56,50)', 2.1);
    circle(c, x + dx * way, y, 1.0, 'rgb(34,26,22)'); // hoof
  }
  line(c, x - 9.5 * way, y - 10, x - 11.8 * way, y - 4.5, 'rgb(70,56,50)', 1.3); // tail
  circle(c, x - 11.8 * way, y - 4.2, 1.2, 'rgb(46,38,36)');
  ellipse(c, x, y - 9, 10.6, 6.5, INK);
  ellipse(c, x, y - 9, 10, 6, 'rgb(244,240,232)');
  ellipse(c, x - 3 * way, y - 10, 4, 3, 'rgb(46,38,36)');
  ellipse(c, x + 4 * way, y - 7, 2.6, 2.2, 'rgb(46,38,36)');
  ellipse(c, x - 4 * way, y - 4, 3, 2, 'rgb(236,160,158)'); // udder
  poly(c, [[x + 7.2 * way, y - 12], [x + 5.0 * way, y - 14], [x + 7.4 * way, y - 10.5]], 'rgb(214,204,192)'); // ear
  ellipse(c, x + 10 * way, y - 12, 4.5, 4.1, INK);
  ellipse(c, x + 10 * way, y - 12, 4, 3.6, 'rgb(244,240,232)');
  ellipse(c, x + 12.6 * way, y - 10.8, 2.4, 2, 'rgb(236,170,160)');
  circle(c, x + 8.6 * way, y - 8.2, 1.2, 'rgb(228,184,64)'); // brass bell
  for (const lean of [-2, 2]) line(c, x + 10 * way + lean * 0.6, y - 15, x + 10 * way + lean * 1.6, y - 18, 'rgb(222,206,170)', 1.4);
  circle(c, x + 11 * way, y - 13, 0.8, '#201008');
}

/** A cream-and-tan dairy goat with curved horns, a goatee, and a collar bell, facing `way`. */
export function drawGoat(c, x, y, way) {
  softShadow(c, x, y + 1, 9, 2.8, 0.24);
  for (const dx of [-5, -2.5, 2, 4.5]) {
    line(c, x + dx * way, y - 5, x + dx * way, y, 'rgb(88,68,52)', 1.7);
    circle(c, x + dx * way, y, 0.85, 'rgb(42,30,22)');
  }
  ellipse(c, x, y - 7.4, 8.1, 4.9, INK);
  ellipse(c, x, y - 7.4, 7.6, 4.4, 'rgb(244,238,224)');
  ellipse(c, x - 2.4 * way, y - 8, 3.2, 2.4, 'rgb(198,176,144)');
  line(c, x - 6.8 * way, y - 8.5, x - 8.2 * way, y - 11.2, 'rgb(224,214,196)', 1.6); // short tail up
  poly(c, [[x + 5.6 * way, y - 10.6], [x + 3.4 * way, y - 11.8], [x + 5.8 * way, y - 9.2]], 'rgb(198,176,144)'); // ear
  ellipse(c, x + 7.6 * way, y - 10.4, 3.7, 3.2, INK);
  ellipse(c, x + 7.6 * way, y - 10.4, 3.2, 2.7, 'rgb(244,238,224)');
  ellipse(c, x + 9.4 * way, y - 9.4, 1.8, 1.4, 'rgb(218,196,174)'); // muzzle
  poly(c, [[x + 7.8 * way, y - 8.2], [x + 9.2 * way, y - 5.2], [x + 6.8 * way, y - 6.8]], 'rgb(216,204,182)'); // goatee
  circle(c, x + 6.2 * way, y - 7.6, 1.0, 'rgb(228,184,64)'); // brass bell
  for (const off of [-1.2, 1.2]) line(c, x + 7.2 * way + off, y - 12.6, x + 5.2 * way + off, y - 16.4, 'rgb(138,108,74)', 1.3); // horns
  circle(c, x + 8.4 * way, y - 11.0, 0.75, '#201008');
}

/** A plump speckled hen with a red comb, wattle, and beak, facing `way`. */
export function drawChicken(c, x, y, way) {
  softShadow(c, x, y + 0.8, 5.5, 2.0, 0.22);
  for (const dx of [-1.4, 1.4]) line(c, x + dx * way, y - 2.6, x + dx * way, y, 'rgb(210,148,46)', 1.3);
  poly(c, [[x - 4 * way, y - 5], [x - 7.6 * way, y - 8.8], [x - 2.8 * way, y - 7.4]], 'rgb(148,88,42)'); // tail
  ellipse(c, x, y - 5.2, 5.3, 3.8, INK);
  ellipse(c, x, y - 5.2, 4.8, 3.3, 'rgb(236,210,164)'); // body
  ellipse(c, x - 0.8 * way, y - 5.2, 2.6, 1.9, 'rgb(198,158,102)'); // wing
  circle(c, x + 4.2 * way, y - 8.2, 2.6, INK);
  circle(c, x + 4.2 * way, y - 8.2, 2.1, 'rgb(244,222,180)'); // head
  circle(c, x + 4.0 * way, y - 10.6, 1.3, 'rgb(208,48,38)'); // comb
  circle(c, x + 5.2 * way, y - 7.0, 0.85, 'rgb(208,48,38)'); // wattle
  poly(c, [[x + 6.0 * way, y - 8.5], [x + 8.2 * way, y - 7.8], [x + 6.0 * way, y - 7.2]], 'rgb(232,164,42)'); // beak
  circle(c, x + 4.8 * way, y - 8.4, 0.65, '#201008');
}

/** A small dog or cat near its house, for show only. `p` is where it is (see petAt). */
const PET_COATS = [[0.95, 0.62, 0.28], [0.55, 0.57, 0.62], [0.97, 0.95, 0.9], [0.82, 0.62, 0.38]]; // ginger, grey, white, tan
export function drawPet(ctx, x0, y0, pet, p, t) {
  ctx.save(); // a third larger than the first drawing, so it can be seen
  ctx.translate(x0, y0);
  ctx.scale(1.35, 1.35);
  drawPetAt(ctx, 0, 0, pet, p, t);
  ctx.restore();
}
function drawPetAt(ctx, x, y, pet, p, t) {
  const coat = css(PET_COATS[pet.tone]);
  const dark = css(darken(PET_COATS[pet.tone], 0.3));
  const w = p.way;
  const step = p.rest ? 0 : Math.sin(t * 12 + pet.seed) * 1.2;
  ellipse(ctx, x, y + 0.6, 4.6, 1.5, 'rgba(0,0,0,0.25)');
  if (p.rest) { // sitting
    ellipse(ctx, x, y - 2.2, 2.6, 2.6, coat);
    circle(ctx, x + 1.6 * w, y - 5.2, 1.7, coat);
    if (pet.kind === 'dog') ellipse(ctx, x + 2.6 * w, y - 5.6, 0.9, 1.6, dark); else poly(ctx, [[x + 0.8 * w, y - 6.4], [x + 1.2 * w, y - 8], [x + 2 * w, y - 6.6]], coat);
    line(ctx, x - 2.4 * w, y - 0.6, x - 5 * w, y - 1.4, dark, 0.9);
    return;
  }
  line(ctx, x - 2 * w, y - 2, x - 2 * w + step, y, dark, 0.9);
  line(ctx, x + 2 * w, y - 2, x + 2 * w - step, y, dark, 0.9);
  ellipse(ctx, x, y - 2.8, 3.6, 1.8, coat);
  circle(ctx, x + 3.4 * w, y - 4, 1.6, coat);
  if (pet.kind === 'dog') {
    ellipse(ctx, x + 3.6 * w, y - 5.2, 0.8, 1.5, dark);
    ellipse(ctx, x + 5 * w, y - 3.6, 1, 0.7, dark);
    line(ctx, x - 3.4 * w, y - 3.4, x - 5.4 * w, y - 5.2 + Math.sin(t * 14) * 0.8, coat, 0.9);
  } else {
    poly(ctx, [[x + 2.4 * w, y - 5], [x + 2.8 * w, y - 6.6], [x + 3.6 * w, y - 5.2]], coat);
    line(ctx, x - 3.4 * w, y - 3.2, x - 5.6 * w, y - 6.6, coat, 0.9); // tail up
  }
}

// --- Settlers ---------------------------------------------------------------------
const SIDE_COLORS = { 1: [0.72, 0.16, 0.14], 2: [0.22, 0.32, 0.76], 3: [0.2, 0.56, 0.24], 4: [0.8, 0.58, 0.08] };
let townFlag = null; // { rgb, emblem, name }: how the viewer's own town is dressed (see ui/town.js)
export const setTownFlag = (f) => { townFlag = f; };
const FLAG_COLORS = { 1: [0.86, 0.2, 0.15], 2: [0.2, 0.32, 0.86], 3: [0.22, 0.66, 0.26], 4: [0.94, 0.7, 0.1] };
let viewer = 1; // whose screen this is: their settlers are coloured by trade, the others by side
export const setViewer = (player) => { viewer = player; };
export const ROLE_COLORS = {
  weaponsmith: [0.28, 0.3, 0.34],
  forager: [0.6, 0.3, 0.55],
  beekeeper: [0.95, 0.62, 0.12],
  mage: [0.4, 0.26, 0.7],
  scholar: [0.28, 0.42, 0.74],
  healer: [0.62, 0.88, 0.74],
  hunter: [0.46, 0.44, 0.22],
  pigfarmer: [0.9, 0.6, 0.66],
  cowherd: [0.55, 0.36, 0.22],
  goatherd: [0.62, 0.54, 0.36],
  poulterer: [0.84, 0.64, 0.32],
  dairymaid: [0.66, 0.82, 0.94],
  cheesemaker: [0.88, 0.78, 0.42],
  oilmaker: [0.46, 0.56, 0.28],
  butcher: [0.62, 0.14, 0.2],
  trainer: [0.8, 0.36, 0.22],
  woodcutter: [0.2, 0.4, 0.2],
  forester: [0.45, 0.66, 0.3],
  stonecutter: [0.48, 0.5, 0.56],
  sawyer: [0.8, 0.52, 0.36],
  soldier: [0.72, 0.16, 0.14],
  archer: [0.16, 0.5, 0.44],
  carrier: [0.86, 0.76, 0.5],
  fisher: [0.3, 0.5, 0.7],
  farmer: [0.78, 0.66, 0.3],
  miller: [0.7, 0.76, 0.86],
  baker: [0.95, 0.93, 0.9],
  miner: [0.38, 0.36, 0.42],
  stablehand: [0.42, 0.36, 0.3],
  wainwright: [0.45, 0.28, 0.2],
  shipwright: [0.2, 0.36, 0.5],
  smelter: [0.8, 0.28, 0.14],
  toolsmith: [0.2, 0.42, 0.55],
  explorer: [0.24, 0.48, 0.38],
  artisan: [0.68, 0.44, 0.24],
  thief: [0.18, 0.16, 0.22],
};
const roleColor = (role) => ROLE_COLORS[role] || ROLE_COLORS.carrier;
export { looksOf } from './looks.js';

/** How grimy each settler has got: they pick up soot while working and slowly wash it off. */
const grime = new Map();
function grimeOf(s, t, dirtyTrade) {
  let g = grime.get(s.id);
  if (!g) grime.set(s.id, (g = { v: 0, t }));
  const dt = Math.min(1, Math.max(0, t - g.t));
  g.t = t;
  g.v = Math.min(1, Math.max(0, g.v + (s.state === S.WORKING ? dt * (dirtyTrade ? 0.04 : 0.012) : -dt * 0.004)));
  return g.v;
}

export function drawSettler(ctx, x, y, s, t, mapWidth, detail = true) {
  const size = looksOf(s.id, s.role).size;
  if (size === 1) return drawPerson(ctx, x, y, s, t, mapWidth, detail);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  drawPerson(ctx, 0, 0, s, t, mapWidth, detail);
  ctx.restore();
}

const lastFacing = new Map();
function settlerFacing(s, mapWidth) {
  if (s.fromCell !== s.toCell) {
    const w = facing(s, mapWidth);
    lastFacing.set(s.id, w);
    return w;
  }
  return lastFacing.get(s.id) ?? (s.id % 2 ? 1 : -1);
}

function drawPerson(ctx, x, y, s, t, mapWidth, detail) {
  const moving = s.isMoving();
  const phase = t * 11 + s.id * 1.7;
  const swing = moving ? Math.sin(phase) * 3.1 : 0;
  const breath = moving ? 0 : Math.sin(t * 2.4 + s.id * 1.3) * 0.35;
  const bob = moving ? Math.abs(Math.sin(phase)) * 1.35 : party && s.player === viewer ? Math.abs(Math.sin(t * 6 + s.id)) * 2.2 : breath;
  // a soldier's coat is red by trade: blue's and green's stay their colour on their own screen
  const marching = s.home < 0 && (s.role === 'soldier' || s.role === 'archer'); // one of an army
  const bySide = s.player !== viewer || (marching && viewer !== 1);
  const col = bySide ? SIDE_COLORS[s.player] : roleColor(s.role);
  const pants = css([0.28, 0.25, 0.34]);
  const pantsDark = css([0.2, 0.18, 0.26]);
  const bootCol = css([0.26, 0.17, 0.1]);
  const ride = ANIMALS[s.mount];
  const driving = s.mount === 'carriage';
  let way = 1;
  if (driving) {
    way = facing(s, mapWidth);
    ellipse(ctx, x + 10 * way, y + 0.5, 26, 4.6, 'rgba(0,0,0,0.28)');
    drawCarriage(ctx, x, y, way, swing);
    // the load rides in the back, the driver sits at the front
    s.held().forEach((good, k) => drawGood(ctx, x + (k % 2 ? 0 : -7) * way, y - 15 - (k > 1 ? 6 : 0), good));
    x += 7 * way;
    y -= 6;
    line(ctx, x, y - 8, x + 4 * way, y - 5, pants, 2.8);
  } else if (ride) {
    ellipse(ctx, x + 1, y + 0.5, 12, 3.6, 'rgba(0,0,0,0.28)');
    way = facing(s, mapWidth);
    ride(ctx, x, y, way, swing);
    // a war horse wears a cloth in its side's colour
    if (marching) poly(ctx, [[x - 8, y - 14], [x + 6, y - 14], [x + 8, y - 6], [x - 10, y - 6]], css(SIDE_COLORS[s.player]));
    y -= SADDLE[s.mount] - 7 + (s.mount === 'camel' ? 2 : 0); // sit up on its back
    line(ctx, x, y - 8 - bob, x + 2 * way, y - 1, pants, 2.8);
    ellipse(ctx, x + 2.4 * way, y - 0.8, 2.1, 1.2, bootCol);
  } else {
    way = settlerFacing(s, mapWidth);
    ellipse(ctx, x + 5.5 * way, y + 2, 9.5, 2.8, `rgba(${SHADE},0.28)`);
    ellipse(ctx, x + 0.5, y + 0.5, 5.8, 2.4, `rgba(${SHADE},0.38)`);
    const liftL = moving ? Math.max(0, Math.sin(phase)) * 1.6 : 0;
    const liftR = moving ? Math.max(0, -Math.sin(phase)) * 1.6 : 0;
    const lx = x - 1.9 + swing;
    const ly = y - liftL;
    const rx = x + 1.9 - swing;
    const ry = y - liftR;
    // back leg slightly darker for depth, then front leg
    const backFirst = way > 0;
    const legs = backFirst
      ? [[x - 1.9, y - 7.2 - bob, lx, ly, pantsDark], [x + 1.9, y - 7.2 - bob, rx, ry, pants]]
      : [[x + 1.9, y - 7.2 - bob, rx, ry, pantsDark], [x - 1.9, y - 7.2 - bob, lx, ly, pants]];
    for (const [hx0, hy0, fx, fy, pCol] of legs) {
      line(ctx, hx0, hy0, fx, fy + 0.4, INK, 4.4);
      line(ctx, hx0, hy0, fx, fy - 0.4, pCol, 2.7);
      ellipse(ctx, fx + 0.6 * way, fy + 0.1, 2.3, 1.4, INK);
      ellipse(ctx, fx + 0.6 * way, fy - 0.2, 1.7, 1.0, bootCol);
    }
  }
  const bodyY = y - 12.5 - bob;
  const look = looksOf(s.id, s.role);
  const standing = !driving && !ride;
  const bw = look.build === 0 ? 0.88 : look.build === 2 ? 1.15 : 1; // slim or stocky
  const elder = look.age === 2;
  const skin = css(look.skin);
  const skinShade = css(darken(look.skin, 0.1));
  const tunic = look.shade ? [col[0] + look.shade, col[1] + look.shade, col[2] + look.shade] : col;
  const tunicDark = css(darken(tunic, 0.22));
  const tunicLit = css(lighten(tunic, 0.16));
  const trimCol = css(look.trim);
  const holding = !driving && s.held().length > 0;
  const dirty = detail ? grimeOf(s, t, DIRTY_TRADES.has(s.role)) : 0;
  const lean = elder ? 1.0 * way : 0;
  const headY = y - 21.5 - bob + (elder ? 0.9 : 0);
  const hx = x + lean;

  // flowing cloak behind torso for soldiers, archers and mages
  if (s.role === 'soldier' || s.role === 'archer' || s.role === 'mage') {
    const capeCol = s.role === 'mage' ? css([0.24, 0.14, 0.48]) : s.role === 'archer' ? css([0.1, 0.3, 0.24]) : css(darken(col, 0.28));
    const sway = -way * (1.8 + (moving ? Math.abs(Math.sin(phase)) * 1.6 : 0));
    const cape = [[x - 3.6 * bw, bodyY - 5], [x + 3.6 * bw, bodyY - 5], [x + 5.2 * bw + sway, bodyY + 6.5], [x - 5.2 * bw + sway, bodyY + 6.5]];
    poly(ctx, cape, capeCol);
    outline(ctx, cape, INK, 1.1);
  }

  // archer quiver peeking behind the back shoulder
  if (s.role === 'archer') {
    const qx = x - 4.2 * way;
    line(ctx, qx, bodyY - 6.5, qx + 2.2 * way, bodyY + 1, INK, 3.2);
    line(ctx, qx, bodyY - 6.5, qx + 2.2 * way, bodyY + 1, 'rgb(126,82,42)', 1.9);
    line(ctx, qx - 0.8 * way, bodyY - 8.2, qx, bodyY - 6.2, 'rgb(235,235,220)', 1);
    line(ctx, qx + 0.8 * way, bodyY - 8.0, qx + 0.5 * way, bodyY - 6.0, 'rgb(220,70,50)', 1);
  }

  // back arm (behind torso)
  const backShoulderX = x - 4.1 * bw * way;
  const backHandX = holding ? x - 4.4 * bw * way : backShoulderX - (swing * 0.55 + 0.8) * way;
  const backHandY = holding ? headY - 4 : bodyY + 3.0;
  line(ctx, backShoulderX, bodyY - 2.6, backHandX, backHandY, INK, 3.4);
  line(ctx, backShoulderX, bodyY - 2.6, backHandX, backHandY, tunicDark, 2.0);
  if (detail) {
    circle(ctx, backHandX, backHandY, 1.25, INK);
    circle(ctx, backHandX, backHandY, 0.95, skinShade);
  }

  // sculpted tunic torso with dark outline and directional shading
  const tunicPts = [
    [x - 4.2 * bw, bodyY - 5.2],
    [x + 4.2 * bw, bodyY - 5.2],
    [x + 5.1 * bw, bodyY + 4.2],
    [x - 5.1 * bw, bodyY + 4.2],
  ];
  poly(ctx, tunicPts, tunicDark);
  poly(ctx, [
    [x - 3.8 * bw, bodyY - 4.8],
    [x + 3.8 * bw, bodyY - 4.8],
    [x + 4.3 * bw, bodyY + 3.8],
    [x - 4.3 * bw, bodyY + 3.8],
  ], css(tunic));
  // lit shoulder/chest highlight on facing side
  poly(ctx, [
    [x - 0.5 * way, bodyY - 4.7],
    [x + 3.4 * bw * way, bodyY - 4.7],
    [x + 3.6 * bw * way, bodyY + 1.5],
    [x - 0.3 * way, bodyY + 1.5],
  ], tunicLit);
  outline(ctx, tunicPts, INK, 1.3);

  // V-neck collar showing undershirt/skin
  poly(ctx, [[x - 1.8, bodyY - 5.2], [x + 1.8, bodyY - 5.2], [x + 0.3 * way, bodyY - 2.4]], skinShade);

  // outfit details (vest/satchel, stripe, pocket)
  if (detail && s.role !== 'weaponsmith') {
    if (look.outfit === 1) {
      // leather satchel strap across the chest
      line(ctx, x - 3.4 * bw * way, bodyY - 4.6, x + 3.6 * bw * way, bodyY + 2.2, 'rgb(96,62,34)', 1.3);
    } else if (look.outfit === 2) {
      rect(ctx, x - 4.2 * bw, bodyY - 2.2, 8.4 * bw, 1.1, css(lighten(tunic, 0.32)));
    } else if (look.outfit === 3) {
      rect(ctx, x + 0.6 * way, bodyY - 0.8, 2.3, 2.1, css(mix(tunic, [0.7, 0.6, 0.4], 0.5)));
    }
  }

  // soldier breastplate sheen
  if (s.role === 'soldier') {
    poly(ctx, [[x - 3.1 * bw, bodyY - 4.4], [x + 3.1 * bw, bodyY - 4.4], [x + 2.6 * bw, bodyY + 1.2], [x - 2.6 * bw, bodyY + 1.2]], 'rgba(210,218,230,0.28)');
  }

  // belt and brass buckle
  rect(ctx, x - 4.6 * bw, bodyY + 1.4, 9.2 * bw, 1.4, trimCol);
  if (detail) rect(ctx, x + 0.7 * way - 1.1, bodyY + 1.2, 2.2, 1.8, 'rgb(225,188,78)');

  if (detail && dirty > 0.05) {
    // soot and dust on the front of the tunic, thicker the longer they have worked
    ellipse(ctx, x + 0.4 * way, bodyY + 2.8, 3.4 * bw, 2.2, `rgba(30,24,20,${(dirty * 0.48).toFixed(2)})`);
    circle(ctx, x - 1.6 * way, bodyY - 1.2, 1.0 + dirty * 0.8, `rgba(30,24,20,${(dirty * 0.38).toFixed(2)})`);
  }

  // trade aprons (weaponsmith leather apron, baker/dairymaid/butcher apron)
  if (s.role === 'weaponsmith') {
    const apron = [[x - 3.5, bodyY - 3.2], [x + 3.5, bodyY - 3.2], [x + 4.3, bodyY + 5.2], [x - 4.3, bodyY + 5.2]];
    poly(ctx, apron, css([0.56, 0.36, 0.18]));
    outline(ctx, apron, INK, 1.0);
    rect(ctx, x - 3.6, bodyY - 3.5, 7.2, 1, css([0.38, 0.24, 0.11]));
  } else if (s.role === 'baker' || s.role === 'dairymaid' || s.role === 'cheesemaker' || s.role === 'butcher') {
    const aCol = s.role === 'butcher' ? 'rgba(240,234,228,0.92)' : 'rgba(250,248,242,0.92)';
    const apron = [[x - 3.0, bodyY - 2.4], [x + 3.0, bodyY - 2.4], [x + 3.8, bodyY + 5.0], [x - 3.8, bodyY + 5.0]];
    poly(ctx, apron, aCol);
    outline(ctx, apron, 'rgba(60,45,35,0.45)', 0.8);
    if (s.role === 'butcher') rect(ctx, x - 2.2, bodyY + 1.4, 4.4, 1.5, 'rgba(170,40,38,0.45)');
  }

  if (look.woman && standing) {
    // a skirt in the tunic's colour, swaying as she walks, with outline and fold highlight
    const sk = [[x - 4.6 * bw, bodyY + 2.6], [x + 4.6 * bw, bodyY + 2.6], [x + 6.2 + swing * 0.32, y - 2.4], [x - 6.2 + swing * 0.32, y - 2.4]];
    poly(ctx, sk, css(darken(tunic, 0.08)));
    poly(ctx, [[x + 0.5 * way, bodyY + 2.6], [x + 4.4 * bw * way, bodyY + 2.6], [x + 5.6 * way + swing * 0.32, y - 2.4], [x + 1.0 * way + swing * 0.32, y - 2.4]], 'rgba(255,255,255,0.08)');
    outline(ctx, sk, INK, 1.2);
    line(ctx, x - 6.0 + swing * 0.32, y - 2.6, x + 6.0 + swing * 0.32, y - 2.6, trimCol, 1.1);
  }

  // front arm
  const frontShoulderX = x + 4.1 * bw * way;
  const frontHandX = holding ? x + 4.4 * bw * way : frontShoulderX + (swing * 0.55 + 0.6) * way;
  const frontHandY = holding ? headY - 4 : bodyY + 3.0;
  line(ctx, frontShoulderX, bodyY - 2.6, frontHandX, frontHandY, INK, 3.5);
  line(ctx, frontShoulderX, bodyY - 2.6, frontHandX, frontHandY, css(darken(tunic, 0.04)), 2.1);
  if (detail) {
    // cuff in trim color + hand
    circle(ctx, frontHandX - 0.3 * way, frontHandY - 0.5, 1.15, trimCol);
    circle(ctx, frontHandX, frontHandY, 1.3, INK);
    circle(ctx, frontHandX, frontHandY, 1.0, skin);
  }

  if (elder && standing && !holding && s.state !== S.WORKING && s.role !== 'soldier') {
    // a walking stick with a curved crook
    const sx = frontHandX + 0.8 * way;
    line(ctx, sx, frontHandY - 1, sx + 1.2 * way, y, 'rgb(112,76,42)', 1.4);
    circle(ctx, sx, frontHandY - 1.2, 1.1, 'rgb(90,60,32)');
  }

  // head with dark outline at the actual stooped hx/headY position
  const hair = css(look.hair);
  const hairHi = css(lighten(look.hair, 0.2));
  if (look.woman && look.style === 0) {
    ellipse(ctx, hx - 0.5 * way, headY + 2.8, 4.9, 6.4, INK);
    ellipse(ctx, hx - 0.5 * way, headY + 2.8, 4.3, 5.8, hair); // long hair behind the head
  }
  if (look.woman && look.style === 2) {
    const px = hx - 3.2 * way;
    line(ctx, px, headY + 1, px - 1.5 * way, headY + 8, INK, 3.0);
    line(ctx, px, headY + 1, px - 1.5 * way, headY + 8, hair, 1.9); // a plait
  }
  // head outline + ear + sculpted face
  ellipse(ctx, hx, headY, 4.9, 5.1, INK);
  if (detail) circle(ctx, hx - 3.5 * way, headY + 0.4, 1.1, skinShade); // back ear
  ellipse(ctx, hx, headY, 4.0, 4.2, skin);
  ellipse(ctx, hx - 0.9 * way, headY + 0.6, 3.1, 3.2, skinShade);
  ellipse(ctx, hx + 0.4 * way, headY - 0.3, 3.4, 3.6, skin);

  // hair & beard
  if (look.woman) {
    ellipse(ctx, hx - 0.2 * way, headY - 2.5, 4.1, 2.0, hair); // fringe
    ellipse(ctx, hx + 0.5 * way, headY - 3.1, 2.4, 0.8, hairHi);
    if (look.style === 0) {
      line(ctx, hx - 3.8, headY - 1.4, hx - 4.1, headY + 4.4, hair, 1.8);
      line(ctx, hx + 3.8, headY - 1.4, hx + 4.1, headY + 4.4, hair, 1.8);
    } else if (look.style === 1) {
      circle(ctx, hx - 2.8 * way, headY - 4.4, 2.1, INK);
      circle(ctx, hx - 2.8 * way, headY - 4.4, 1.7, hair); // a bun
    } else if (look.style === 3) {
      ellipse(ctx, hx - 0.2 * way, headY + 0.4, 4.3, 3.3, hair);
      ellipse(ctx, hx + 0.4 * way, headY - 0.2, 3.2, 2.9, skin);
    } else {
      line(ctx, hx + 3.6 * way, headY - 1.4, hx + 3.9 * way, headY + 2.8, hair, 1.5);
    }
  } else {
    if (look.style !== 2 || elder) {
      ellipse(ctx, hx - 0.2 * way, headY - 2.7, 3.9, look.style === 1 ? 2.3 : 1.7, hair); // short/shaggy hair
      ellipse(ctx, hx + 0.4 * way, headY - 3.2, 2.2, 0.7, hairHi);
    } else if (detail) {
      // subtle scalp shine for bald heads
      ellipse(ctx, hx + 0.7 * way, headY - 2.4, 1.4, 0.6, 'rgba(255,255,255,0.28)');
    }
    if (look.style === 1) line(ctx, hx - 3.5 * way, headY - 1.4, hx - 3.7 * way, headY + 1.4, hair, 1.4);
    if (look.beard) {
      poly(ctx, [[hx - 2.8, headY + 1.2], [hx + 2.8, headY + 1.2], [hx + 1.6 * way, headY + 4.4], [hx - 1.2 * way, headY + 4.4]], hair);
      line(ctx, hx - 1.2 * way, headY + 1.4, hx + 2.0 * way, headY + 1.4, hairHi, 0.9);
    }
  }

  // a young helper wears a bright scarf under the chin (a cap would vanish under the hat)
  if (look.age === 0) {
    const scarf = css([[0.9, 0.3, 0.25], [0.25, 0.6, 0.85], [0.95, 0.75, 0.2], [0.35, 0.7, 0.4]][s.id % 4]);
    ellipse(ctx, hx - 0.1 * way, headY + 4.3, 3.6, 1.5, scarf);
    line(ctx, hx - 0.8 * way, headY + 5, hx - 1.4 * way, headY + 8, scarf, 1.4);
  }

  // expressive face: cheek blush, blinking eyes with glint, eyebrows, nose & mouth
  if (detail) {
    const ex = look.age === 0 ? 1.45 : 1.25;
    const faceShift = 0.95 * way;
    const blink = ((t * 0.7 + s.id * 1.9) % 4.6) < 0.12;
    ellipse(ctx, hx - 1.4 + faceShift, headY + 1.5, 0.85, 0.55, 'rgba(220,95,85,0.25)');
    ellipse(ctx, hx + 1.4 + faceShift, headY + 1.5, 0.85, 0.55, 'rgba(220,95,85,0.25)');
    if (blink) {
      line(ctx, hx - ex + faceShift - 0.5, headY + 0.2, hx - ex + faceShift + 0.5, headY + 0.2, '#24160e', 0.7);
      line(ctx, hx + ex + faceShift - 0.5, headY + 0.2, hx + ex + faceShift + 0.5, headY + 0.2, '#24160e', 0.7);
    } else {
      circle(ctx, hx - ex + faceShift, headY + 0.2, 0.65, '#1c120c');
      circle(ctx, hx + ex + faceShift, headY + 0.2, 0.65, '#1c120c');
      circle(ctx, hx - ex + faceShift + 0.2 * way, headY - 0.05, 0.22, '#ffffff');
      circle(ctx, hx + ex + faceShift + 0.2 * way, headY - 0.05, 0.22, '#ffffff');
    }
    // eyebrows
    const browCol = look.style === 2 && !elder ? 'rgba(60,40,30,0.65)' : hair;
    if (look.mood === 'tired' || dirty > 0.6) {
      line(ctx, hx - ex + faceShift - 0.6, headY - 0.8, hx - ex + faceShift + 0.7, headY - 0.5, browCol, 0.6);
      line(ctx, hx + ex + faceShift - 0.7, headY - 0.5, hx + ex + faceShift + 0.6, headY - 0.8, browCol, 0.6);
    } else {
      const lift = look.mood === 'cheerful' ? -0.25 : 0;
      line(ctx, hx - ex + faceShift - 0.6, headY - 0.8 + lift, hx - ex + faceShift + 0.6, headY - 0.9 + lift, browCol, 0.6);
      line(ctx, hx + ex + faceShift - 0.6, headY - 0.9 + lift, hx + ex + faceShift + 0.6, headY - 0.8 + lift, browCol, 0.6);
    }
    // tiny nose shadow & mouth
    circle(ctx, hx + faceShift + 0.25 * way, headY + 1.0, 0.35, skinShade);
    const my = headY + 2.2;
    if (look.mood === 'cheerful' && s.state !== S.WORKING) {
      ctx.strokeStyle = '#5a2a22'; ctx.lineWidth = 0.65; ctx.beginPath(); ctx.arc(hx + faceShift, my - 0.6, 1.1, 0.2, Math.PI - 0.2); ctx.stroke();
    } else if (look.mood === 'tired' || dirty > 0.6) {
      line(ctx, hx + faceShift - 0.8, my + 0.4, hx + faceShift + 0.8, my + 0.4, '#5a2a22', 0.6);
    } else {
      line(ctx, hx + faceShift - 0.7, my, hx + faceShift + 0.7, my, '#5a2a22', 0.55);
    }
    if (dirty > 0.25) circle(ctx, hx - 1.5 * way, headY + 1.6, 0.85 + dirty * 0.45, `rgba(40,30,24,${(dirty * 0.48).toFixed(2)})`); // a sooty cheek
  }

  drawHat(ctx, hx, headY, s.role, way, look.rank);
  // a mounted soldier is a knight, with a plume on the helmet
  if (ride && s.role === 'soldier') {
    const plume = [[hx - 1 * way, headY - 6], [hx - 7 * way, headY - 13], [hx + 2 * way, headY - 8]];
    poly(ctx, plume, 'rgb(232,188,62)');
    outline(ctx, plume, INK, 0.9);
  }
  if (s.state === S.WORKING) drawTool(ctx, x, bodyY, s.role, t, s.id, way);
  if (s.role === 'archer') drawBow(ctx, x, bodyY, way);
  if (s.role === 'mage') drawMageStaff(ctx, x, bodyY, way, t + s.id);
  if (detail && s.role === 'soldier' && look.rank > 0) {
    // chevrons on the sleeve, one to three by rank
    for (let k = 0; k < look.rank; k++) poly(ctx, [[x - 4.4, bodyY - 3.2 + k * 1.7], [x - 2.2, bodyY - 2.2 + k * 1.7], [x, bodyY - 3.2 + k * 1.7], [x, bodyY - 2.4 + k * 1.7], [x - 2.2, bodyY - 1.4 + k * 1.7], [x - 4.4, bodyY - 2.4 + k * 1.7]], 'rgb(238,200,70)');
  }
  if (s.role === 'soldier') {
    drawShield(ctx, x - 4.4 * bw * way, bodyY + 0.5, col, way);
    drawSword(ctx, x, bodyY, s.state === S.FIGHTING || s.state === S.SKIRMISH, t + s.id, way);
  }
  // a load is stacked side by side, then on top
  if (holding) s.held().forEach((good, k, all) => {
    const gx = x + (all.length > 1 && k < 2 ? k * 11 - 5.5 : 0);
    const gy = headY - 10 - (k === 2 ? 11 : 0);
    ctx.save();
    ctx.translate(gx, gy);
    ctx.scale(1.35, 1.35); // loads stay easy to see on a small person
    ellipse(ctx, 0, 0, 7.4, 5.4, 'rgba(24,16,8,0.45)');
    drawGood(ctx, 0, 0, good);
    ctx.restore();
  });
}

/** 1 if the way the settler is heading goes right on screen, else -1. */
function facing(s, mapWidth) {
  const [ax, ay] = s.visual(0, mapWidth);
  const [bx, by] = s.visual(1, mapWidth);
  return toWorld(bx, by).x - toWorld(ax, ay).x < 0 ? -1 : 1; // on screen, so the turn of the map counts
}

function drawShield(ctx, sx, sy, col, way) {
  const shield = [
    [sx - 2.4, sy - 3.6],
    [sx + 2.4, sy - 3.6],
    [sx + 2.2, sy + 1.2],
    [sx, sy + 4.0],
    [sx - 2.2, sy + 1.2],
  ];
  poly(ctx, shield, css(col));
  outline(ctx, shield, 'rgb(198,204,214)', 1.2);
  outline(ctx, shield, INK, 0.7);
  circle(ctx, sx + 0.3 * way, sy - 0.5, 1.0, 'rgb(225,192,82)');
}

function drawSword(ctx, x, bodyY, fighting, t, way = 1) {
  const baseA = fighting ? -1.9 + Math.sin(t * 14) * 1.1 : -0.65;
  const a = way > 0 ? baseA : Math.PI - baseA;
  const hx = x + 5 * way;
  const hy = bodyY;
  const tipX = hx + Math.cos(a) * 12.5;
  const tipY = hy + Math.sin(a) * 12.5;
  line(ctx, hx, hy, tipX, tipY, INK, 3.3);
  line(ctx, hx, hy, tipX, tipY, 'rgb(218,224,236)', 1.9);
  line(ctx, hx, hy, hx + Math.cos(a) * 9, hy + Math.sin(a) * 9, 'rgba(255,255,255,0.65)', 0.7);
  line(ctx, hx - Math.sin(a) * 2.8, hy + Math.cos(a) * 2.8, hx + Math.sin(a) * 2.8, hy - Math.cos(a) * 2.8, 'rgb(198,158,64)', 1.7);
  if (fighting && Math.sin(t * 14) > 0.7) circle(ctx, hx + 8 * way, hy - 8, 3, 'rgba(255,240,150,0.85)');
}

function drawBow(ctx, x, bodyY, way = 1) {
  const bx = x + 5.2 * way;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(bx, bodyY - 9);
  ctx.quadraticCurveTo(bx + 5.5 * way, bodyY - 1, bx, bodyY + 7);
  ctx.stroke();
  ctx.strokeStyle = 'rgb(138,90,46)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  line(ctx, bx, bodyY - 9, bx, bodyY + 7, 'rgba(240,236,220,0.85)', 0.75);
}

function drawMageStaff(ctx, x, bodyY, way, t) {
  const sx = x + 5.5 * way;
  line(ctx, sx, bodyY + 9, sx + 0.8 * way, bodyY - 11, INK, 2.8);
  line(ctx, sx, bodyY + 9, sx + 0.8 * way, bodyY - 11, 'rgb(118,74,40)', 1.6);
  const pulse = 0.75 + 0.25 * Math.sin(t * 4);
  circle(ctx, sx + 0.9 * way, bodyY - 12.2, 2.8, `rgba(120,200,255,${(0.32 * pulse).toFixed(2)})`);
  circle(ctx, sx + 0.9 * way, bodyY - 12.2, 1.5, 'rgb(165,232,255)');
}

function drawHat(ctx, x, y, role, way = 1, rank = 0) {
  switch (role) {
    case 'archer': {
      // a pointed hood with a white feather
      const hood = [[x - 4.8, y - 1], [x - 1.5 * way, y - 6.6], [x + 4.8, y - 1]];
      poly(ctx, hood, css([0.12, 0.42, 0.36]));
      outline(ctx, hood, INK, 1.1);
      const feather = [[x - 0.5 * way, y - 5.2], [x - 5.8 * way, y - 9.8], [x - 2.6 * way, y - 4.2]];
      poly(ctx, feather, 'rgb(246,246,238)');
      outline(ctx, feather, INK, 0.7);
      break;
    }
    case 'carrier':
      ellipse(ctx, x + 0.8 * way, y - 2.4, 5.2, 1.9, INK);
      ellipse(ctx, x + 0.8 * way, y - 2.5, 4.7, 1.5, css([0.46, 0.32, 0.18]));
      ellipse(ctx, x, y - 3.6, 3.6, 2.0, INK);
      ellipse(ctx, x, y - 3.6, 3.1, 1.6, css([0.64, 0.48, 0.28]));
      break;
    case 'woodcutter':
    case 'forester': {
      const cap = [[x - 5.2, y - 1.8], [x - 0.5 * way, y - 8.6], [x + 5.2, y - 1.8]];
      poly(ctx, cap, css(darken(roleColor(role), 0.28)));
      outline(ctx, cap, INK, 1.1);
      line(ctx, x - 4.6, y - 1.8, x + 4.6, y - 1.8, css(darken(roleColor(role), 0.45)), 1.2);
      break;
    }
    case 'stonecutter':
    case 'soldier':
      circle(ctx, x, y - 2.1, 4.6, INK);
      circle(ctx, x, y - 2.1, 4.0, css([0.62, 0.65, 0.72]));
      ellipse(ctx, x + 1.0 * way, y - 3.4, 2.0, 1.0, 'rgba(255,255,255,0.45)');
      rect(ctx, x - 5.2, y - 1.2, 10.4, 1.5, css([0.42, 0.44, 0.52]));
      if (role === 'soldier' && rank > 0) {
        const crestCol = rank >= 3 ? 'rgb(242,198,64)' : 'rgb(214,48,44)';
        poly(ctx, [[x - 1.2 * way, y - 5.6], [x - 3.4 * way, y - 9.2], [x + 1.6 * way, y - 6.2]], crestCol);
      }
      break;
    case 'sawyer':
      // a light flat cap with visor
      rect(ctx, x - 4.6, y - 5.2, 9.2, 2.8, css([0.9, 0.82, 0.62]));
      ctx.strokeStyle = INK; ctx.lineWidth = 1.0; ctx.strokeRect(x - 4.6, y - 5.2, 9.2, 2.8);
      rect(ctx, x - 4.6 + 1.2 * way, y - 2.8, 9.2, 0.9, css([0.66, 0.56, 0.36]));
      break;
    case 'wainwright':
      // a wide dark hat
      ellipse(ctx, x, y - 2.4, 6.8, 2.1, INK);
      ellipse(ctx, x, y - 2.5, 6.2, 1.7, css([0.28, 0.19, 0.13]));
      rect(ctx, x - 3.5, y - 6.5, 7.0, 4.1, css([0.36, 0.24, 0.16]));
      ctx.strokeStyle = INK; ctx.lineWidth = 1.0; ctx.strokeRect(x - 3.5, y - 6.5, 7.0, 4.1);
      break;
    case 'shipwright':
      // a sailor's cap: white crown, blue band
      circle(ctx, x, y - 2.6, 4.4, INK);
      circle(ctx, x, y - 2.8, 3.9, css([0.94, 0.94, 0.9]));
      rect(ctx, x - 4.2, y - 1.6, 8.4, 1.5, css([0.16, 0.3, 0.56]));
      break;
    case 'stablehand':
      circle(ctx, x, y - 2, 4.4, INK);
      circle(ctx, x, y - 2, 3.9, css([0.52, 0.38, 0.24]));
      rect(ctx, x - 4.8 + 0.8 * way, y - 1.2, 9.4, 1.3, css([0.34, 0.24, 0.15]));
      break;
    case 'trainer':
      // a cap with a tall red plume
      circle(ctx, x, y - 2, 4.5, INK);
      circle(ctx, x, y - 2, 4.0, css([0.24, 0.22, 0.32]));
      line(ctx, x, y - 5, x - 3.8 * way, y - 11.5, INK, 3.0);
      line(ctx, x, y - 5, x - 3.8 * way, y - 11.5, 'rgb(218,42,38)', 2.0);
      break;
    case 'toolsmith':
      // a red kerchief with a knot
      rect(ctx, x - 4.2, y - 4.6, 8.4, 2.6, 'rgb(190,44,40)');
      ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.strokeRect(x - 4.2, y - 4.6, 8.4, 2.6);
      circle(ctx, x - 4.2 * way, y - 3, 1.5, 'rgb(190,44,40)');
      break;
    case 'fisher':
    case 'farmer':
    case 'pigfarmer':
    case 'cowherd': {
      const brimCol = role === 'cowherd' ? css([0.42, 0.27, 0.16]) : role === 'pigfarmer' ? css([0.7, 0.5, 0.3]) : css([0.88, 0.78, 0.44]);
      const crownCol = role === 'cowherd' ? css([0.52, 0.34, 0.2]) : role === 'pigfarmer' ? css([0.8, 0.6, 0.38]) : css([0.94, 0.86, 0.5]);
      ellipse(ctx, x, y - 2.3, 7.0, 2.2, INK);
      ellipse(ctx, x, y - 2.4, 6.4, 1.8, brimCol);
      ellipse(ctx, x, y - 4.0, 3.7, 2.3, INK);
      ellipse(ctx, x, y - 4.0, 3.2, 1.9, crownCol);
      rect(ctx, x - 3.0, y - 3.2, 6.0, 0.8, 'rgba(90,50,25,0.55)');
      break;
    }
    case 'forager': {
      const cap = [[x - 5, y - 1.5], [x, y - 7.2], [x + 5, y - 1.5]];
      poly(ctx, cap, css([0.62, 0.3, 0.5]));
      outline(ctx, cap, INK, 1.0);
      circle(ctx, x + 2.6 * way, y - 4.8, 1.5, 'rgb(196,34,30)');
      break;
    }
    case 'beekeeper':
      // wide straw hat with a veil
      ellipse(ctx, x, y - 2.5, 7.2, 2.3, INK);
      ellipse(ctx, x, y - 2.6, 6.6, 1.9, css([0.9, 0.82, 0.5]));
      ellipse(ctx, x, y - 4.2, 3.6, 2.2, INK);
      ellipse(ctx, x, y - 4.2, 3.1, 1.8, css([0.94, 0.86, 0.54]));
      rect(ctx, x - 4.4, y - 2.2, 8.8, 5.2, 'rgba(255,255,255,0.28)');
      break;
    case 'mage': {
      // tall pointed hat with curved tip, gold band and star
      const hat = [[x - 5.6, y - 2], [x - 1.8 * way, y - 13.5], [x + 5.6, y - 2]];
      poly(ctx, hat, css([0.34, 0.2, 0.62]));
      outline(ctx, hat, INK, 1.1);
      ellipse(ctx, x, y - 2, 6.8, 1.9, INK);
      ellipse(ctx, x, y - 2, 6.2, 1.5, css([0.26, 0.15, 0.5]));
      line(ctx, x - 3.6, y - 2.6, x + 3.6, y - 2.6, 'rgb(235,195,70)', 1.1);
      circle(ctx, x + 0.4 * way, y - 7.2, 1.1, 'rgb(255,230,110)');
      break;
    }
    case 'scholar': {
      // a flat blue cap with a tassel
      ellipse(ctx, x, y - 2.4, 6.4, 2.0, INK);
      ellipse(ctx, x, y - 2.6, 5.8, 1.6, css([0.2, 0.32, 0.66]));
      line(ctx, x, y - 2.6, x + 5 * way, y - 0.4, 'rgb(235,195,70)', 1.1);
      break;
    }
    case 'healer':
      rect(ctx, x - 4.1, y - 5.7, 8.2, 3.5, css([0.97, 0.97, 0.95]));
      ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.strokeRect(x - 4.1, y - 5.7, 8.2, 3.5);
      rect(ctx, x - 0.7, y - 5.2, 1.4, 2.6, 'rgb(200,40,40)');
      rect(ctx, x - 1.6, y - 4.5, 3.2, 1.2, 'rgb(200,40,40)');
      break;
    case 'hunter': {
      // green cap with a feather
      const hcap = [[x - 4.8, y - 1.6], [x - 1 * way, y - 6.8], [x + 4.8, y - 1.6]];
      poly(ctx, hcap, css([0.2, 0.42, 0.24]));
      outline(ctx, hcap, INK, 1.0);
      line(ctx, x - 0.5 * way, y - 5.6, x - 4.6 * way, y - 9.2, 'rgb(220,70,50)', 1.3);
      break;
    }
    case 'goatherd':
      ellipse(ctx, x, y - 2.3, 6.6, 2.0, INK);
      ellipse(ctx, x, y - 2.4, 6.0, 1.6, css([0.52, 0.44, 0.3]));
      ellipse(ctx, x, y - 3.9, 3.5, 2.2, INK);
      ellipse(ctx, x, y - 3.9, 3.0, 1.8, css([0.62, 0.54, 0.36]));
      break;
    case 'poulterer':
      ellipse(ctx, x, y - 2.3, 6.8, 2.0, INK);
      ellipse(ctx, x, y - 2.4, 6.2, 1.6, css([0.84, 0.68, 0.34]));
      ellipse(ctx, x, y - 3.8, 3.4, 2.0, INK);
      ellipse(ctx, x, y - 3.8, 2.9, 1.6, css([0.92, 0.78, 0.42]));
      break;
    case 'dairymaid':
    case 'cheesemaker':
      // a white bonnet / cap
      circle(ctx, x, y - 2.6, 4.9, INK);
      circle(ctx, x, y - 2.6, 4.4, css([0.96, 0.96, 0.94]));
      rect(ctx, x - 5, y - 1.4, 10, 1.4, css(role === 'cheesemaker' ? [0.88, 0.76, 0.38] : [0.82, 0.84, 0.88]));
      break;
    case 'oilmaker':
      circle(ctx, x, y - 2.2, 4.6, INK);
      circle(ctx, x, y - 2.2, 4.1, css([0.42, 0.52, 0.26]));
      rect(ctx, x - 4.8 + 0.8 * way, y - 1.2, 9.4, 1.3, css([0.3, 0.38, 0.18]));
      break;
    case 'butcher':
      rect(ctx, x - 4.1, y - 7.4, 8.2, 5, css([0.97, 0.97, 0.95]));
      ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.strokeRect(x - 4.1, y - 7.4, 8.2, 5);
      rect(ctx, x - 4.6, y - 3, 9.2, 1.2, css([0.85, 0.85, 0.85]));
      break;
    case 'miner':
      circle(ctx, x, y - 2.1, 4.6, INK);
      circle(ctx, x, y - 2.1, 4.1, css([0.9, 0.78, 0.2]));
      rect(ctx, x - 5, y - 1, 10, 1.5, css([0.7, 0.6, 0.15]));
      circle(ctx, x + 2.0 * way, y - 3.9, 1.4, '#fff6b0');
      break;
    case 'smelter':
      rect(ctx, x - 4.2, y - 5.2, 8.4, 3.1, css([0.22, 0.2, 0.22]));
      ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.strokeRect(x - 4.2, y - 5.2, 8.4, 3.1);
      break;
    case 'miller':
      // a soft grey-blue cap
      circle(ctx, x, y - 2.2, 4.6, INK);
      circle(ctx, x, y - 2.2, 4.1, css([0.55, 0.63, 0.78]));
      break;
    case 'baker':
      // puffy chef's toque
      ellipse(ctx, x, y - 6.2, 4.4, 2.5, INK);
      ellipse(ctx, x, y - 6.2, 3.9, 2.1, css([0.98, 0.98, 0.96]));
      rect(ctx, x - 3.6, y - 5.2, 7.2, 2.8, css([0.95, 0.95, 0.92]));
      ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.strokeRect(x - 3.6, y - 5.2, 7.2, 2.8);
      break;
    case 'explorer':
      // wide-brimmed adventure hat with a compass/buckle band
      ellipse(ctx, x, y - 2.3, 7.2, 2.1, INK);
      ellipse(ctx, x, y - 2.4, 6.6, 1.7, css([0.32, 0.52, 0.36]));
      ellipse(ctx, x, y - 4.0, 3.8, 2.2, INK);
      ellipse(ctx, x, y - 4.0, 3.3, 1.8, css([0.4, 0.62, 0.44]));
      rect(ctx, x - 3.0, y - 3.1, 6.0, 0.9, 'rgb(212,174,78)');
      break;
    case 'artisan':
      // warm leather-banded craftsman cap
      circle(ctx, x, y - 2.2, 4.7, INK);
      circle(ctx, x, y - 2.2, 4.2, css([0.74, 0.48, 0.26]));
      rect(ctx, x - 4.4, y - 1.3, 8.8, 1.3, css([0.46, 0.28, 0.14]));
      break;
    case 'thief':
      // dark pointed hood and face mask
      poly(ctx, [[x - 5.4, y - 0.5], [x - 1.5 * way, y - 7.8], [x + 5.4, y - 0.5]], css([0.16, 0.14, 0.22]));
      outline(ctx, [[x - 5.4, y - 0.5], [x - 1.5 * way, y - 7.8], [x + 5.4, y - 0.5]], INK, 1.0);
      rect(ctx, x - 3.6, y + 0.2, 7.2, 2.4, css([0.12, 0.1, 0.16]));
      break;
    default:
      break;
  }
}

/** Where a worker is in a swing: 0 to 1, with the blow landing as it wraps round. */
export const swingPhase = (id, t) => (t * 1.5 + id * 0.37) % 1;

/** What flies off when a blow lands. */
const CHIPS = { woodcutter: 'rgb(232,190,128)', stonecutter: 'rgb(238,232,212)', forester: 'rgb(150,108,68)',
  farmer: 'rgb(244,214,96)', fisher: 'rgb(226,244,255)' };

/** Chips, earth or spray thrown up just after a worker's blow lands. */
export function drawChips(ctx, x, y, s, t) {
  const color = CHIPS[s.role];
  const p = swingPhase(s.id, t) / 0.45;
  if (!color || p >= 1) return;
  for (let k = 0; k < 6; k++) {
    const way = hash01(s.id, k, 301) * 2 - 0.7;
    const cx = x + way * 17 * p;
    const cy = y - 6 - hash01(s.id, k, 302) * 14 * Math.sin(p * Math.PI) + p * p * 8;
    rect(ctx, cx - 1.7, cy - 1.7, 3.4, 3.4, 'rgba(30,20,10,0.55)');
    rect(ctx, cx - 1.1, cy - 1.1, 2.2, 2.2, color);
  }
}

function drawTool(ctx, x, bodyY, role, t, id, way = 1) {
  // a slow lift, then a quick strike
  const p = swingPhase(id, t);
  const rawAngle = p < 0.72 ? 0.35 - (p / 0.72) * 2.6 : -2.25 + ((p - 0.72) / 0.28) * 2.6;
  const angle = way > 0 ? rawAngle : Math.PI - rawAngle;
  const hx = x + 4 * way;
  const hy = bodyY - 1;
  const tx = hx + Math.cos(angle) * 14;
  const ty = hy + Math.sin(angle) * 14;
  line(ctx, hx, hy, tx, ty, INK, 4);
  line(ctx, hx, hy, tx, ty, css([0.56, 0.38, 0.18]), 2.2);
  if (role === 'woodcutter' || role === 'stonecutter') {
    // the head sits across the end of the haft: a blade for wood, a pick for stone
    const nx = -Math.sin(angle) * way;
    const ny = Math.cos(angle) * way;
    const at = (along, across) => [tx + Math.cos(angle) * along + nx * across, ty + Math.sin(angle) * along + ny * across];
    const head = role === 'woodcutter'
      ? [at(-3, 0), at(-5, 6), at(2, 6), at(1, 0)]
      : [at(-1.5, -7), at(1.5, 0), at(-1.5, 7), at(-2.5, 0)];
    poly(ctx, head, css([0.86, 0.88, 0.92]));
    outline(ctx, head, INK, 1.2);
  }
  if (role === 'forester') rect(ctx, tx - 2, ty - 1, 4, 4, css([0.55, 0.55, 0.6]));
  if (role === 'farmer') {
    line(ctx, tx - 3, ty + 1, tx + 3, ty - 1, css([0.72, 0.72, 0.76]), 1.6);
  }
  if (role === 'fisher') {
    line(ctx, tx, ty, tx + 6 * way, ty + 9, 'rgba(255,255,255,0.7)', 0.7);
  }
}

// --- Buildings --------------------------------------------------------------------
const LIFT = 3; // height of the stone plinth the walls stand on
export const STYLES = {
  headquarters: { hw: 30, h: 26, roof: 22, wall: [0.94, 0.89, 0.78], roofCol: [0.76, 0.3, 0.22], tex: 'plaster' },
  storage: { hw: 28, h: 17, roof: 17, wall: [0.72, 0.54, 0.34], roofCol: [0.56, 0.38, 0.24], tex: 'plank' },
  house: { hw: 20, h: 18, roof: 15, wall: [0.93, 0.88, 0.76], roofCol: [0.74, 0.32, 0.22], tex: 'plaster' },
  woodcutter: { hw: 22, h: 16, roof: 15, wall: [0.92, 0.86, 0.74], roofCol: [0.74, 0.34, 0.22], tex: 'plaster' },
  forester: { hw: 20, h: 15, roof: 15, wall: [0.93, 0.88, 0.76], roofCol: [0.3, 0.48, 0.64], tex: 'plaster' },
  stonecutter: { hw: 22, h: 16, roof: 14, wall: [0.76, 0.75, 0.72], roofCol: [0.32, 0.46, 0.66], tex: 'stone' },
  sawmill: { hw: 26, h: 18, roof: 18, wall: [0.93, 0.87, 0.75], roofCol: [0.76, 0.34, 0.22], tex: 'plaster' },
  beekeeper: { hw: 19, h: 14, roof: 14, wall: [0.94, 0.89, 0.76], roofCol: [0.82, 0.54, 0.22], tex: 'plaster' },
  olive_grove: { hw: 21, h: 14, roof: 13, wall: [0.94, 0.89, 0.76], roofCol: [0.46, 0.58, 0.3], tex: 'plaster' },
  oil_press: { hw: 21, h: 15, roof: 14, wall: [0.82, 0.76, 0.64], roofCol: [0.64, 0.46, 0.24], tex: 'stone' },
  mage_hut: { hw: 18, h: 26, roof: 22, wall: [0.62, 0.56, 0.72], roofCol: [0.34, 0.26, 0.66], tex: 'stone' },
  library: { hw: 21, h: 20, roof: 16, wall: [0.95, 0.9, 0.79], roofCol: [0.3, 0.46, 0.68], tex: 'plaster' },
  healer: { hw: 20, h: 15, roof: 14, wall: [0.96, 0.94, 0.86], roofCol: [0.32, 0.62, 0.44], tex: 'plaster' },
  forager: { hw: 20, h: 14, roof: 15, wall: [0.93, 0.87, 0.75], roofCol: [0.74, 0.34, 0.24], tex: 'plaster' },
  fisher: { hw: 20, h: 14, roof: 14, wall: [0.92, 0.87, 0.76], roofCol: [0.32, 0.48, 0.66], tex: 'plaster' },
  farm: { hw: 28, h: 15, roof: 16, wall: [0.94, 0.88, 0.76], roofCol: [0.78, 0.34, 0.22], tex: 'plaster' },
  water_mill: { hw: 22, h: 20, roof: 16, wall: [0.84, 0.79, 0.69], roofCol: [0.32, 0.46, 0.64], tex: 'stone' },
  mill: { hw: 20, h: 32, roof: 12, wall: [0.94, 0.9, 0.81], roofCol: [0.64, 0.36, 0.24], tex: 'stone' },
  bakery: { hw: 22, h: 16, roof: 15, wall: [0.95, 0.9, 0.78], roofCol: [0.3, 0.46, 0.68], tex: 'plaster' },
  pig_farm: { hw: 24, h: 13, roof: 13, wall: [0.92, 0.86, 0.74], roofCol: [0.76, 0.38, 0.28], tex: 'plaster' },
  horse_stable: { hw: 27, h: 15, roof: 14, wall: [0.92, 0.86, 0.74], roofCol: [0.68, 0.32, 0.22], tex: 'plaster' },
  camel_stable: { hw: 27, h: 16, roof: 11, wall: [0.9, 0.8, 0.6], roofCol: [0.76, 0.54, 0.3], tex: 'stone' },
  carriage_works: { hw: 27, h: 16, roof: 13, wall: [0.93, 0.87, 0.75], roofCol: [0.32, 0.46, 0.64], tex: 'plaster' },
  shipyard: { hw: 27, h: 15, roof: 12, wall: [0.82, 0.74, 0.6], roofCol: [0.28, 0.46, 0.66], tex: 'plank' },
  cattle_farm: { hw: 26, h: 15, roof: 15, wall: [0.93, 0.88, 0.76], roofCol: [0.76, 0.32, 0.22], tex: 'plaster' },
  goat_farm: { hw: 24, h: 14, roof: 14, wall: [0.94, 0.88, 0.76], roofCol: [0.34, 0.48, 0.64], tex: 'plaster' },
  chicken_coop: { hw: 21, h: 12, roof: 13, wall: [0.94, 0.88, 0.75], roofCol: [0.78, 0.4, 0.24], tex: 'plaster' },
  dairy: { hw: 20, h: 15, roof: 14, wall: [0.96, 0.92, 0.83], roofCol: [0.32, 0.5, 0.7], tex: 'plaster' },
  cheesery: { hw: 20, h: 15, roof: 14, wall: [0.95, 0.9, 0.78], roofCol: [0.8, 0.56, 0.22], tex: 'plaster' },
  butcher: { hw: 21, h: 15, roof: 14, wall: [0.94, 0.88, 0.77], roofCol: [0.74, 0.28, 0.22], tex: 'plaster' },
  gold_mine: { hw: 19, h: 12, roof: 9, wall: [0.58, 0.52, 0.42], roofCol: [0.84, 0.68, 0.22], tex: 'stone' },
  hunter: { hw: 19, h: 13, roof: 14, wall: [0.62, 0.46, 0.3], roofCol: [0.4, 0.48, 0.26], tex: 'log' },
  quarry: { hw: 19, h: 12, roof: 9, wall: [0.74, 0.73, 0.7], roofCol: [0.46, 0.52, 0.62], tex: 'stone' },
  coal_mine: { hw: 19, h: 12, roof: 9, wall: [0.46, 0.42, 0.38], roofCol: [0.34, 0.26, 0.22], tex: 'stone' },
  iron_mine: { hw: 19, h: 12, roof: 9, wall: [0.54, 0.48, 0.42], roofCol: [0.62, 0.32, 0.22], tex: 'stone' },
  copper_mine: { hw: 19, h: 12, roof: 9, wall: [0.58, 0.5, 0.4], roofCol: [0.28, 0.52, 0.46], tex: 'stone' },
  smelter: { hw: 22, h: 20, roof: 10, wall: [0.6, 0.54, 0.5], roofCol: [0.34, 0.36, 0.44], tex: 'stone' },
  toolsmith: { hw: 20, h: 15, roof: 14, wall: [0.93, 0.87, 0.75], roofCol: [0.34, 0.46, 0.62], tex: 'plaster' },
  weaponsmith: { hw: 21, h: 15, roof: 13, wall: [0.6, 0.58, 0.6], roofCol: [0.34, 0.36, 0.48], tex: 'stone' },
  barracks: { hw: 26, h: 17, roof: 14, wall: [0.92, 0.86, 0.74], roofCol: [0.74, 0.28, 0.22], tex: 'plaster' },
  stronghold: { hw: 30, h: 28, roof: 22, wall: [0.54, 0.54, 0.6], roofCol: [0.26, 0.4, 0.74], tex: 'stone' },
  archery_range: { hw: 25, h: 13, roof: 13, wall: [0.92, 0.86, 0.74], roofCol: [0.32, 0.52, 0.3], tex: 'plaster' },
  watchtower: { hw: 13, h: 46, roof: 16, wall: [0.68, 0.5, 0.32], roofCol: [0.36, 0.52, 0.28], tex: 'log' },
  trading_post: { hw: 21, h: 14, roof: 14, wall: [0.94, 0.89, 0.77], roofCol: [0.76, 0.3, 0.22], tex: 'plaster' },
  bench: { hw: 12, h: 8, roof: 0, wall: [0.55, 0.38, 0.22], roofCol: [0.5, 0.35, 0.2], tex: 'plank', deco: 'bench' },
  lamp_post: { hw: 9, h: 28, roof: 0, wall: [0.25, 0.22, 0.22], roofCol: [0.4, 0.3, 0.2], tex: 'stone', deco: 'lamp' },
  flower_bed: { hw: 14, h: 5, roof: 0, wall: [0.4, 0.28, 0.16], roofCol: [0.5, 0.3, 0.3], tex: 'plank', deco: 'flowers' },
  fountain: { hw: 18, h: 18, roof: 0, wall: [0.72, 0.72, 0.72], roofCol: [0.5, 0.6, 0.8], tex: 'stone', deco: 'fountain' },
  monument: { hw: 26, h: 52, roof: 28, wall: [0.94, 0.91, 0.83], roofCol: [0.88, 0.72, 0.26], tex: 'stone' },
  guard_tower: { hw: 15, h: 42, roof: 0, wall: [0.82, 0.79, 0.73], roofCol: [0.56, 0.54, 0.52], tex: 'stone' },
  explorer_post: { hw: 22, h: 15, roof: 15, wall: [0.93, 0.87, 0.75], roofCol: [0.3, 0.54, 0.38], tex: 'plaster' },
  workshop: { hw: 25, h: 17, roof: 15, wall: [0.95, 0.9, 0.78], roofCol: [0.76, 0.34, 0.22], tex: 'plaster' },
  thief_den: { hw: 20, h: 14, roof: 13, wall: [0.48, 0.46, 0.52], roofCol: [0.26, 0.24, 0.36], tex: 'stone' },
};
// Buildings are drawn bigger than the sizes above, mostly taller, so that a settler
// stands about half as high as a small house without the houses crowding their neighbours.
const WIDER = 1.15;
const TALLER = 1.6;
const ROOFIER = 1.35;
const TOWER_TALLER = 1.3; // towers are tall already
for (const [typeId, st] of Object.entries(STYLES)) {
  const tower = typeId === 'watchtower' || typeId === 'guard_tower';
  st.hw = Math.round(st.hw * WIDER);
  st.h = Math.round(st.h * (tower ? TOWER_TALLER : TALLER));
  st.roof = Math.round(st.roof * ROOFIER);
}
const DEFAULT_STYLE = { hw: 22, h: 16, roof: 14, wall: [0.7, 0.6, 0.5], roofCol: [0.5, 0.3, 0.3], tex: 'plank' };
export const styleOf = (typeId) => STYLES[typeId] || DEFAULT_STYLE;

/** Where the moving parts attach, relative to the building's ground point. */
function anchorsOf(typeId) {
  const st = styleOf(typeId);
  const hh = st.hw / 2;
  const topY = -LIFT - st.h - st.roof;
  return {
    flag: st.roof > 0 ? [0, topY - st.roof * 0.05] : [0, -LIFT - st.h - hh * 0.2],
    chimney: [st.hw * 0.34, -LIFT - st.h - st.roof * 0.58 - 9],
    saw: [-st.hw * 0.5, -LIFT - st.h * 0.55 + hh * 0.5],
    sails: [st.hw * 0.5, -LIFT + hh * 0.5 - st.h * 0.72],
  };
}

// A wall pattern drawn inside a clipped face. p0 -> p1 is the bottom edge.
function texture(c, kind, p0, p1, height) {
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const at = (u, v) => [p0[0] + (p1[0] - p0[0]) * u, p0[1] + (p1[1] - p0[1]) * u - v];
  c.lineCap = 'butt';
  if (kind === 'log') {
    for (let v = 3.5; v < height; v += 4) {
      const a = at(0, v);
      const b = at(1, v);
      line(c, a[0], a[1], b[0], b[1], 'rgba(30,15,5,0.4)', 1.3);
      line(c, a[0], a[1] - 1.5, b[0], b[1] - 1.5, 'rgba(255,230,190,0.14)', 1);
    }
  } else if (kind === 'stone') {
    let row = 0;
    for (let v = 0; v < height; v += 5, row++) {
      const a = at(0, v);
      const b = at(1, v);
      line(c, a[0], a[1], b[0], b[1], 'rgba(30,30,40,0.3)', 0.9);
      const step = 8 / len;
      for (let u = (row % 2) * step * 0.5 + step * 0.4; u < 1; u += step) {
        const q = at(u, v);
        line(c, q[0], q[1], q[0], q[1] - 5, 'rgba(30,30,40,0.26)', 0.9);
      }
    }
  } else if (kind === 'plank') {
    for (let u = 0.04; u < 1; u += 4.6 / len) {
      const a = at(u, 0);
      line(c, a[0], a[1], a[0], a[1] - height, 'rgba(40,20,5,0.26)', 0.9);
    }
    const a = at(0, height * 0.5);
    const b = at(1, height * 0.5);
    line(c, a[0], a[1], b[0], b[1], 'rgba(40,20,5,0.18)', 0.8);
  } else if (kind === 'plaster') {
    const beam = 'rgba(78,50,28,0.92)';
    for (const u of [0.025, 0.5, 0.975]) {
      const a = at(u, 0);
      line(c, a[0], a[1], a[0], a[1] - height, beam, 2.2);
    }
    for (const v of [height * 0.5, height - 1.2]) {
      const a = at(0, v);
      const b = at(1, v);
      line(c, a[0], a[1], b[0], b[1], beam, 2.2);
    }
    for (const [u0, u1] of [[0.025, 0.5], [0.975, 0.5]]) {
      const a = at(u0, height * 0.5);
      const b = at(u1, height - 1.2);
      line(c, a[0], a[1], b[0], b[1], 'rgba(78,50,28,0.7)', 1.6);
    }
  }
}

/** One lit window: a quad on a wall, from u0..u1 along the bottom edge, v0..v1 up it. */
function windowOn(c, p0, p1, u0, u1, v0, v1) {
  const at = (u, v) => [p0[0] + (p1[0] - p0[0]) * u, p0[1] + (p1[1] - p0[1]) * u - v];
  const q = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
  const ctr = at((u0 + u1) / 2, (v0 + v1) / 2);
  softGlow(c, ctr[0], ctr[1], 9, 0.32);
  // subtle timber shutters flanking the window
  const sw = (u1 - u0) * 0.28;
  const sl = [at(u0 - sw, v0), at(u0, v0), at(u0, v1), at(u0 - sw, v1)];
  const sr = [at(u1, v0), at(u1 + sw, v0), at(u1 + sw, v1), at(u1, v1)];
  poly(c, sl, 'rgba(92,58,34,0.85)');
  poly(c, sr, 'rgba(92,58,34,0.85)');
  outline(c, sl, 'rgba(38,22,12,0.75)', 0.8);
  outline(c, sr, 'rgba(38,22,12,0.75)', 0.8);
  // warm lit glass pane
  polyGrad(c, q, 'rgb(255,232,150)', 'rgb(228,158,64)');
  const m0 = at((u0 + u1) / 2, v0);
  const m1 = at((u0 + u1) / 2, v1);
  line(c, m0[0], m0[1], m1[0], m1[1], 'rgba(60,35,15,0.75)', 0.9);
  const h0 = at(u0, (v0 + v1) / 2);
  const h1 = at(u1, (v0 + v1) / 2);
  line(c, h0[0], h0[1], h1[0], h1[1], 'rgba(60,35,15,0.75)', 0.9);
  outline(c, q, 'rgba(54,30,14,0.95)', 1.4);
  // projecting stone/timber window sill
  const sill0 = at(u0 - sw * 0.5, v0);
  const sill1 = at(u1 + sw * 0.5, v0);
  poly(c, [sill0, sill1, [sill1[0], sill1[1] + 1.8], [sill0[0], sill0[1] + 1.8]], 'rgb(164,154,138)');
  line(c, sill0[0], sill0[1] + 1.8, sill1[0], sill1[1] + 1.8, 'rgba(28,18,12,0.65)', 0.8);
}

function doorOn(c, p0, p1, u0, u1, h) {
  const at = (u, v) => [p0[0] + (p1[0] - p0[0]) * u, p0[1] + (p1[1] - p0[1]) * u - v];
  // outer timber doorframe
  const fw = (u1 - u0) * 0.14;
  const f = [at(u0 - fw, 0), at(u1 + fw, 0), at(u1 + fw, h + 1.6), at(u0 - fw, h + 1.6)];
  poly(c, f, 'rgb(74,46,24)');
  outline(c, f, 'rgba(24,14,8,0.85)', 1.0);
  // recessed plank door
  const q = [at(u0, 0), at(u1, 0), at(u1, h), at(u0, h)];
  polyGrad(c, q, 'rgb(108,68,36)', 'rgb(56,32,16)');
  for (const frac of [0.28, 0.5, 0.72]) {
    const pm0 = at(u0 + (u1 - u0) * frac, 0);
    const pm1 = at(u0 + (u1 - u0) * frac, h);
    line(c, pm0[0], pm0[1], pm1[0], pm1[1], 'rgba(20,10,4,0.5)', 0.75);
  }
  outline(c, q, 'rgba(24,14,8,0.95)', 1.3);
  // iron hinge straps + brass knob
  for (const hv of [0.25, 0.72]) {
    const hs0 = at(u0, h * hv);
    const hs1 = at(u0 + (u1 - u0) * 0.35, h * hv);
    line(c, hs0[0], hs0[1], hs1[0], hs1[1], 'rgba(38,40,44,0.9)', 1.3);
  }
  const k = at(u1 - (u1 - u0) * 0.2, h * 0.45);
  circle(c, k[0], k[1], 1.0, 'rgb(235,205,115)');
  // stone doorstep
  const s0 = at(u0 - fw - 0.02, 0);
  const s1 = at(u1 + fw + 0.02, 0);
  poly(c, [s0, s1, [s1[0], s1[1] + 2.2], [s0[0], s0[1] + 2.2]], 'rgb(154,150,142)');
  line(c, s0[0], s0[1] + 2.2, s1[0], s1[1] + 2.2, 'rgba(24,16,10,0.6)', 0.8);
}

/** Four posts and a floor, with a log on trestles under the roof. */
function openShed(c, hw, hh, base, h) {
  const post = (x, y) => {
    rect(c, x - 2, y - h, 4, h, 'rgb(112,76,40)');
    rect(c, x - 2, y - h, 1.4, h, 'rgb(160,116,66)');
  };
  poly(c, [[-hw, base], [0, base - hh], [hw, base], [0, base + hh]], 'rgb(196,162,112)');
  post(0, base - hh);
  // trestles and the log being sawn
  for (const x of [-7, 9]) {
    line(c, x - 4, base + 5, x, base - 4, 'rgb(86,56,30)', 1.8);
    line(c, x + 4, base + 5, x, base - 4, 'rgb(86,56,30)', 1.8);
  }
  line(c, -12, base - 6, 13, base - 3, 'rgb(128,86,46)', 7);
  ellipse(c, 13, base - 3, 2.6, 3.5, 'rgb(226,188,130)');
  for (let k = 0; k < 3; k++) drawGood(c, hw * 0.45, base + 3 - k * 3, 'plank');
  post(-hw, base);
  post(hw, base);
  post(0, base + hh);
  line(c, -hw, base - h + 7, -hw + 8, base - h, 'rgb(112,76,40)', 2);
  line(c, hw, base - h + 7, hw - 8, base - h, 'rgb(112,76,40)', 2);
}

/** A forge mouth glowing in the right-hand wall. */
function forgeAt(c, p0, p1, h) {
  const at = (u, v) => [p0[0] + (p1[0] - p0[0]) * u, p0[1] + (p1[1] - p0[1]) * u - v];
  const mouth = [at(0.52, 0), at(0.9, 0), at(0.9, h * 0.5), at(0.71, h * 0.72), at(0.52, h * 0.5)];
  poly(c, mouth, 'rgb(48,20,12)');
  const m = at(0.71, h * 0.22);
  softGlow(c, m[0], m[1], 15, 0.75);
  ellipse(c, m[0], m[1] + 1, 5, 3, 'rgb(255,150,40)');
  ellipse(c, m[0], m[1] + 1.4, 2.6, 1.6, 'rgb(255,234,150)');
  outline(c, mouth, 'rgb(62,44,36)', 1.8);
}

function softGlow(c, x, y, r, a) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,170,60,${a})`);
  g.addColorStop(1, 'rgba(255,120,30,0)');
  circle(c, x, y, r, g);
}

/** A round grain silo with a domed cap. */
function siloAt(c, x, y) {
  c.save();
  c.translate(x, y);
  c.scale(1.1, 1.4); // as much taller as the barn beside it
  c.translate(-x, -y);
  ellipse(c, x + 3, y + 1, 12, 5, 'rgba(10,25,8,0.35)');
  const g = c.createLinearGradient(x - 9, 0, x + 9, 0);
  g.addColorStop(0, 'rgb(138,128,112)');
  g.addColorStop(0.6, 'rgb(226,216,192)');
  g.addColorStop(1, 'rgb(168,156,136)');
  rect(c, x - 9, y - 36, 18, 36, g);
  ellipse(c, x, y, 9, 3.6, g);
  for (const at of [9, 21, 31]) line(c, x - 9, y - at, x + 9, y - at, 'rgba(90,70,48,0.55)', 1.2);
  ellipse(c, x, y - 36, 10, 4, 'rgb(120,44,34)');
  c.fillStyle = 'rgb(172,62,46)';
  c.beginPath();
  c.ellipse(x, y - 36, 10, 10, 0, Math.PI, 0);
  c.fill();
  circle(c, x, y - 47, 1.6, 'rgb(230,196,90)');
  c.restore();
}

function chimneyAt(c, x, y) {
  poly(c, [[x - 3.5, y], [x, y + 1.8], [x, y - 9], [x - 3.5, y - 10.8]], 'rgb(112,92,84)');
  poly(c, [[x, y + 1.8], [x + 3.5, y], [x + 3.5, y - 10.8], [x, y - 9]], 'rgb(150,126,114)');
  // brick mortar courses
  for (const dy of [-3, -6]) {
    line(c, x - 3.5, y + dy, x, y + 1.8 + dy, 'rgba(60,40,34,0.45)', 0.7);
    line(c, x, y + 1.8 + dy, x + 3.5, y + dy, 'rgba(60,40,34,0.35)', 0.7);
  }
  // projecting stone cap + terracotta pot
  poly(c, [[x - 4.4, y - 10.6], [x, y - 8.6], [x + 4.4, y - 10.6], [x, y - 12.6]], 'rgb(164,154,142)');
  outline(c, [[x - 4.4, y - 10.6], [x, y - 8.6], [x + 4.4, y - 10.6], [x, y - 12.6]], 'rgba(28,18,12,0.75)', 0.8);
  ellipse(c, x, y - 12.4, 2.0, 0.9, 'rgb(172,96,68)');
  rect(c, x - 1.6, y - 15.2, 3.2, 2.8, 'rgb(164,86,58)');
  ellipse(c, x, y - 15.2, 1.6, 0.7, 'rgb(52,38,34)');
}

function hipRoof(c, hw, hh, base, roofH, color, tiles) {
  const k = 1.13;
  const cy = base;
  const L = [-hw * k, cy + 1];
  const T = [0, cy - hh * k + 1];
  const R = [hw * k, cy + 1];
  const B = [0, cy + hh * k + 1];
  const ctr = [0, cy - roofH];
  const A = [ctr[0] - hw * k * 0.34, ctr[1] - hh * k * 0.34];
  const P = [ctr[0] + hw * k * 0.34, ctr[1] + hh * k * 0.34];
  const dark = darken(color, 0.3);
  // back faces first, then the two we see
  polyGrad(c, [A, P, R, T], css(darken(color, 0.12)), css(dark));
  polyGrad(c, [L, T, A], css(darken(color, 0.1)), css(darken(color, 0.28)));
  polyGrad(c, [L, B, P, A], css(lighten(color, 0.08)), css(darken(color, 0.1)));
  polyGrad(c, [B, R, P], css(darken(color, 0.1)), css(darken(color, 0.34)));
  // eave thickness with crisp INK trim
  poly(c, [L, B, [B[0], B[1] + 2.4], [L[0], L[1] + 2.4]], css(darken(color, 0.5)));
  poly(c, [B, R, [R[0], R[1] + 2.4], [B[0], B[1] + 2.4]], css(darken(color, 0.62)));
  line(c, L[0], L[1] + 2.4, B[0], B[1] + 2.4, INK, 0.9);
  line(c, B[0], B[1] + 2.4, R[0], R[1] + 2.4, INK, 0.9);
  // tile rows with subtle sunlit upper edge for layered shingle depth
  c.lineCap = 'butt';
  for (let r = 1; r < tiles; r++) {
    const u = r / tiles;
    const a = lerpPt(L, A, u);
    const b = lerpPt(B, P, u);
    line(c, a[0], a[1] - 0.8, b[0], b[1] - 0.8, css(lighten(color, 0.22), 0.35), 0.8);
    line(c, a[0], a[1], b[0], b[1], css(darken(color, 0.45), 0.58), 1.0);
    const d = lerpPt(B, P, u);
    const e = lerpPt(R, P, u);
    line(c, d[0], d[1] - 0.8, e[0], e[1] - 0.8, css(lighten(color, 0.12), 0.25), 0.8);
    line(c, d[0], d[1], e[0], e[1], css(darken(color, 0.55), 0.58), 1.0);
  }
  // ridge cap and crisp storybook INK edges
  line(c, A[0], A[1], P[0], P[1], css(lighten(color, 0.35)), 2.8);
  c.strokeStyle = INK;
  c.lineWidth = 1.45;
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(L[0], L[1]); c.lineTo(A[0], A[1]); c.lineTo(P[0], P[1]); c.lineTo(R[0], R[1]);
  c.moveTo(L[0], L[1]); c.lineTo(B[0], B[1]); c.lineTo(R[0], R[1]);
  c.moveTo(B[0], B[1]); c.lineTo(P[0], P[1]);
  c.stroke();
}

function gableRoof(c, hw, hh, base, roofH, color, wall, tiles) {
  const k = 1.13;
  const cy = base;
  const L = [-hw * k, cy + 1];
  const T = [0, cy - hh * k + 1];
  const R = [hw * k, cy + 1];
  const B = [0, cy + hh * k + 1];
  const Pf = [(L[0] + B[0]) / 2, (L[1] + B[1]) / 2 - roofH];
  const Pb = [(T[0] + R[0]) / 2, (T[1] + R[1]) / 2 - roofH];
  // back-left slope (slightly visible at the top-left)
  polyGrad(c, [L, Pf, Pb, T], css(lighten(color, 0.06)), css(darken(color, 0.14)));
  // front-left half-timbered gable wall triangle
  const gL = [-hw, cy];
  const gB = [0, cy + hh];
  const gP = [(gL[0] + gB[0]) / 2, (gL[1] + gB[1]) / 2 - roofH * 0.88];
  polyGrad(c, [gL, gB, gP], css(darken(wall, 0.18)), css(darken(wall, 0.28)));
  const beam = 'rgba(78,50,28,0.92)';
  const mColL = lerpPt(gL, gP, 0.45);
  const mColR = lerpPt(gB, gP, 0.45);
  line(c, mColL[0], mColL[1], mColR[0], mColR[1], beam, 1.8);
  line(c, (gL[0] + gB[0]) / 2, (gL[1] + gB[1]) / 2, gP[0], gP[1], beam, 1.8);
  // cute lit attic window in the gable
  const wx = (gL[0] + gB[0]) / 2;
  const wy = (gL[1] + gB[1]) / 2 - roofH * 0.36;
  rect(c, wx - 2.6, wy - 3.2, 5.2, 5.2, 'rgb(252,226,136)');
  outline(c, [[wx - 2.6, wy - 3.2], [wx + 2.6, wy - 3.2], [wx + 2.6, wy + 2], [wx - 2.6, wy + 2]], 'rgba(54,30,14,0.92)', 1.1);
  // main front-right shingled roof slope
  polyGrad(c, [B, R, Pb, Pf], css(lighten(color, 0.06)), css(darken(color, 0.22)));
  // eave thickness along B -> R
  poly(c, [B, R, [R[0], R[1] + 2.6], [B[0], B[1] + 2.6]], css(darken(color, 0.55)));
  line(c, B[0], B[1] + 2.6, R[0], R[1] + 2.6, INK, 1.0);
  // shingle courses on the front-right slope
  c.lineCap = 'butt';
  for (let r = 1; r < tiles; r++) {
    const u = r / tiles;
    const a = lerpPt(B, Pf, u);
    const b = lerpPt(R, Pb, u);
    line(c, a[0], a[1] - 0.8, b[0], b[1] - 0.8, css(lighten(color, 0.22), 0.35), 0.8);
    line(c, a[0], a[1], b[0], b[1], css(darken(color, 0.45), 0.6), 1.0);
  }
  // overhanging wooden bargeboards on the gable end + ridge cap
  line(c, L[0], L[1], Pf[0], Pf[1], 'rgb(98,64,34)', 2.8);
  line(c, Pf[0], Pf[1], B[0], B[1], 'rgb(98,64,34)', 2.8);
  line(c, Pf[0], Pf[1], Pb[0], Pb[1], css(lighten(color, 0.32)), 2.6);
  c.strokeStyle = INK;
  c.lineWidth = 1.4;
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(L[0], L[1]); c.lineTo(Pf[0], Pf[1]); c.lineTo(B[0], B[1]); c.lineTo(R[0], R[1]);
  c.lineTo(Pb[0], Pb[1]); c.lineTo(Pf[0], Pf[1]);
  c.stroke();
}

function battlements(c, hw, hh, top, wall) {
  const L = [-hw, top];
  const T = [0, top - hh];
  const R = [hw, top];
  const B = [0, top + hh];
  const merlon = (p, light) => {
    poly(c, [[p[0] - 2.4, p[1]], [p[0] + 2.4, p[1]], [p[0] + 2.4, p[1] - 6], [p[0] - 2.4, p[1] - 6]],
      css(light ? lighten(wall, 0.05) : darken(wall, 0.2)));
    poly(c, [[p[0] - 2.4, p[1] - 6], [p[0] + 2.4, p[1] - 6], [p[0] + 3.2, p[1] - 7.4], [p[0] - 1.6, p[1] - 7.4]],
      css(lighten(wall, 0.3)));
  };
  for (let i = 0; i < 4; i++) {
    merlon(lerpPt(L, T, 0.1 + i * 0.27), false);
    merlon(lerpPt(T, R, 0.1 + i * 0.27), true);
  }
  for (let i = 0; i < 4; i++) {
    merlon(lerpPt(L, B, 0.08 + i * 0.28), false);
    merlon(lerpPt(B, R, 0.08 + i * 0.28), true);
  }
}

let party = false; // a festival is on for the viewer: bunting on the headquarters, people hopping
export const setParty = (on) => { party = on; };

/** A ping on the map: rings spreading out from the spot, a pin above it and what it says. */
export function drawPing(ctx, x, y, ping, t, tick) {
  const color = ping.kind === 'attack' ? [255, 90, 80] : ping.kind === 'help' ? [255, 205, 70] : [90, 200, 255];
  const rgb = color.join(',');
  const left = Math.max(0, Math.min(1, (ping.until - tick) / 20)); // fades over the last two seconds
  ctx.save();
  ctx.globalAlpha = left;
  for (let k = 0; k < 3; k++) {
    const ph = (t * 0.9 + k / 3) % 1;
    ctx.strokeStyle = `rgba(${rgb},${(1 - ph) * 0.9})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(x, y, 8 + ph * 36, (8 + ph * 36) / 2, 0, 0, TAU);
    ctx.stroke();
  }
  const bob = Math.sin(t * 5) * 2.5;
  poly(ctx, [[x - 6, y - 22 + bob], [x + 6, y - 22 + bob], [x, y - 8 + bob]], `rgb(${rgb})`);
  circle(ctx, x, y - 24 + bob, 6, `rgb(${rgb})`);
  circle(ctx, x, y - 24 + bob, 2.4, 'rgba(255,255,255,0.95)');
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(20,14,8,0.85)';
  ctx.fillStyle = '#fff';
  const text = PING_KINDS[ping.kind];
  ctx.strokeText(text, x, y - 36 + bob);
  ctx.fillText(text, x, y - 36 + bob);
  ctx.restore();
}

/** Something to find: ruins, buried treasure, a cave mouth or a wreck, with a twinkle so it catches the eye. */
export function drawFind(ctx, x, y, find, t) {
  ctx.save();
  ctx.translate(x, y);
  ellipse(ctx, 0, 2, 15, 6, 'rgba(10,22,12,0.3)');
  const stone = css([0.72, 0.7, 0.64]), stoneDark = css([0.5, 0.48, 0.44]), wood = css([0.5, 0.34, 0.2]), woodDark = css([0.34, 0.22, 0.13]);
  if (find.kind === 'ruins') {
    for (const [px, h, w] of [[-9, 16, 4.5], [0, 22, 5], [9, 11, 4.5]]) {
      rect(ctx, px - w / 2, -h, w, h, stone);
      rect(ctx, px + w / 2 - 1.4, -h, 1.4, h, stoneDark);
      poly(ctx, [[px - w / 2, -h], [px + w / 2, -h], [px + w / 2 - 1.5, -h - 3]], stone);
    }
    rect(ctx, -12, -4, 11, 4, stoneDark);
    rect(ctx, 3, -2.5, 9, 2.5, stone);
  } else if (find.kind === 'treasure') {
    ellipse(ctx, 0, 0, 13, 5.5, css([0.42, 0.3, 0.18]));
    ellipse(ctx, 0, -1.4, 10.5, 4, css([0.5, 0.36, 0.22]));
    rect(ctx, -6, -10, 12, 7, wood);
    poly(ctx, [[-6, -10], [-4, -14], [4, -14], [6, -10]], css([0.58, 0.4, 0.24]));
    rect(ctx, -1.2, -10, 2.4, 7, css([0.9, 0.74, 0.25]));
    rect(ctx, -6, -7.5, 12, 1.5, css([0.9, 0.74, 0.25]));
  } else if (find.kind === 'cave') {
    ellipse(ctx, 0, -1, 15, 7, stoneDark);
    poly(ctx, [[-14, 0], [-10, -14], [-3, -20], [6, -19], [12, -12], [15, 0]], css([0.46, 0.44, 0.42]));
    poly(ctx, [[-6, 0], [-6, -9], [-2, -13], [4, -13], [7, -9], [7, 0]], 'rgb(18,14,12)');
    ellipse(ctx, 0.5, -3, 6, 2.2, 'rgb(8,6,5)');
  } else {
    // a wreck: the ribs and a few planks of a hull, half in the sand
    ellipse(ctx, 0, 0, 14, 5.5, css([0.86, 0.8, 0.6]));
    for (let i = -2; i <= 2; i++) line(ctx, i * 5, -1, i * 5 + (i < 0 ? -2 : 2), -13 + Math.abs(i) * 2.5, wood, 2.2);
    line(ctx, -12, -4, 12, -2, woodDark, 2);
    poly(ctx, [[-14, -1], [-9, -6], [-9, -2]], woodDark);
    rect(ctx, 6, -16, 2, 12, woodDark);
  }
  // a twinkle: a small star that pulses, so a find can be spotted from afar
  const k = 0.5 + 0.5 * Math.sin(t * 3 + find.cell);
  const sy = -26 - (find.kind === 'ruins' ? 4 : 0);
  ctx.globalAlpha = 0.45 + 0.55 * k;
  line(ctx, -4 * k - 1, sy, 4 * k + 1, sy, 'rgb(255,236,150)', 1.4);
  line(ctx, 0, sy - 4 * k - 1, 0, sy + 4 * k + 1, 'rgb(255,236,150)', 1.4);
  circle(ctx, 0, sy, 1.6, 'rgb(255,250,215)');
  ctx.restore();
}

/** The small pretty things you can put in a town. They have no walls, so they are drawn by hand. */
function decoBody(c, kind) {
  ellipse(c, 0, 1, 15, 6, 'rgba(10,22,12,0.28)');
  const wood = css([0.58, 0.4, 0.22]), woodDark = css([0.38, 0.25, 0.14]), woodLight = css([0.72, 0.52, 0.3]);
  if (kind === 'bench') {
    line(c, -8, -1, -8, -6, woodDark, 2); line(c, 8, -4, 8, -9, woodDark, 2);
    poly(c, [[-12, -6], [8, -10], [12, -8], [-8, -4]], woodLight);
    poly(c, [[-12, -6], [8, -10], [8, -16], [-12, -12]], wood);
    line(c, -12, -9, 8, -13, woodDark, 0.8);
  } else if (kind === 'lamp') {
    ellipse(c, 0, 0, 4, 2, css([0.3, 0.28, 0.28]));
    line(c, 0, -1, 0, -26, css([0.2, 0.18, 0.18]), 2.2);
    poly(c, [[-4, -26], [4, -26], [3, -34], [-3, -34]], 'rgb(255,214,120)');
    poly(c, [[-5, -34], [5, -34], [0, -39]], css([0.2, 0.18, 0.18]));
    softGlow(c, 0, -30, 14, 0.28);
  } else if (kind === 'flowers') {
    ellipse(c, 0, -1, 13, 6.5, css([0.34, 0.22, 0.12]));
    ellipse(c, 0, -2, 11, 5, css([0.3, 0.2, 0.1]));
    const cols = ['rgb(236,80,96)', 'rgb(250,210,70)', 'rgb(240,240,250)', 'rgb(170,110,230)', 'rgb(250,150,60)'];
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4, r = 2 + (i % 4) * 2.2;
      const fx = Math.cos(a) * r * 1.15, fy = -2 + Math.sin(a) * r * 0.55;
      line(c, fx, fy, fx, fy - 3.5, 'rgb(60,130,60)', 0.9);
      circle(c, fx, fy - 4, 1.9, cols[i % cols.length]);
    }
  } else {
    // fountain: a round stone basin, water, a pillar and a small bowl
    ellipse(c, 0, 1, 17, 8.5, css([0.62, 0.62, 0.6]));
    ellipse(c, 0, -2, 17, 8.5, css([0.78, 0.78, 0.76]));
    ellipse(c, 0, -2.6, 14, 6.8, css([0.36, 0.62, 0.84]));
    rect(c, -2, -17, 4, 14, css([0.74, 0.74, 0.72]));
    ellipse(c, 0, -17, 7, 3, css([0.8, 0.8, 0.78]));
    ellipse(c, 0, -17.6, 5.6, 2.2, css([0.4, 0.66, 0.88]));
  }
}

/** Spray rising from a fountain's top bowl and falling into the basin. */
function drawSpray(ctx, x, y, t) {
  for (let i = 0; i < 7; i++) {
    const ph = (t * 1.6 + i / 7) % 1;
    const dir = (i % 2 ? 1 : -1) * (0.4 + (i % 3) * 0.3);
    circle(ctx, x + dir * ph * 11, y - 19 - Math.sin(ph * Math.PI) * 9 + ph * ph * 9, 1.1, 'rgba(210,235,255,0.85)');
  }
}

/** A string of little flags across the front of a building while a festival is on. */
function drawBunting(ctx, x, y, t, st) {
  const colors = ['rgb(236,80,96)', 'rgb(250,210,70)', 'rgb(80,170,230)', 'rgb(120,200,100)'];
  const x0 = x - st.hw * 0.95, x1 = x + st.hw * 0.95, yy = y - st.h * 0.55;
  const sag = (k) => 5 * Math.sin(k * Math.PI);
  const at = (k) => [x0 + (x1 - x0) * k, yy + (k - 0.5) * 6 + sag(k)];
  for (let i = 0; i < 12; i++) {
    const [ax, ay] = at(i / 12), [bx, by] = at((i + 1) / 12);
    line(ctx, ax, ay, bx, by, 'rgba(60,40,30,0.8)', 0.8);
    const wave = Math.sin(t * 3 + i) * 0.8;
    poly(ctx, [[ax, ay], [bx, by], [(ax + bx) / 2 + wave, (ay + by) / 2 + 6]], colors[i % colors.length]);
  }
}

function buildingBody(c, typeId, cast) {
  const st = styleOf(typeId);
  if (st.deco) { decoBody(c, st.deco); return; }
  const hw = st.hw;
  const hh = hw / 2;
  const wall = st.wall;
  const base = -LIFT;
  if (cast) softShadow(c, hw * 0.45, hh * 0.35, hw * 1.35, hh * 1.15, 0.24);
  softShadow(c, 1, 2, hw * 1.25, hh * 1.2, 0.26);

  // props that sit behind or beside the building
  if (typeId === 'woodcutter') {
    for (let k = 0; k < 3; k++) drawGood(c, -hw - 6, 5 - k * 3.2, 'log');
    drawGood(c, -hw - 3, 8, 'log');
  } else if (typeId === 'stonecutter') {
    for (let k = 0; k < 4; k++) drawGood(c, -hw - 5 + k * 4.5, 5 - (k % 2) * 3.5, 'stone');
  } else if (typeId === 'farm') {
    siloAt(c, -hw - 8, 4);
  } else if (typeId === 'sawmill') {
    for (let k = 0; k < 3; k++) drawGood(c, -hw - 6, 7 - k * 3.2, 'log');
    drawGood(c, hw + 4, 4, 'plank');
    drawGood(c, hw + 4, 1.5, 'plank');
  } else if (typeId === 'headquarters' || typeId === 'bakery' || typeId === 'trading_post' || typeId === 'workshop') {
    // stacked wooden barrel & crate by the wall
    rect(c, hw + 2, 1.5, 5.5, 4.5, 'rgb(164,116,66)');
    outline(c, [[hw + 2, 1.5], [hw + 7.5, 1.5], [hw + 7.5, 6], [hw + 2, 6]], INK, 0.85);
    ellipse(c, hw + 10, 5.5, 2.6, 3.2, 'rgb(142,96,52)');
    line(c, hw + 7.6, 4.6, hw + 12.4, 4.6, 'rgb(64,60,64)', 0.9);
    line(c, hw + 7.6, 6.4, hw + 12.4, 6.4, 'rgb(64,60,64)', 0.9);
  }

  // plinth with stone block joints and crisp base outline
  const pk = 1.07;
  const pl = [-hw * pk, 0];
  const pb = [0, hh * pk];
  const pr = [hw * pk, 0];
  poly(c, [pl, pb, up(pb, LIFT), up(pl, LIFT)], 'rgb(108,104,98)');
  poly(c, [pb, pr, up(pr, LIFT), up(pb, LIFT)], 'rgb(146,142,134)');
  for (const frac of [0.25, 0.5, 0.75]) {
    const jl = lerpPt(pl, pb, frac);
    line(c, jl[0], jl[1], jl[0], jl[1] - LIFT, 'rgba(32,26,22,0.4)', 0.8);
    const jr = lerpPt(pb, pr, frac);
    line(c, jr[0], jr[1], jr[0], jr[1] - LIFT, 'rgba(42,36,30,0.3)', 0.8);
  }
  line(c, pl[0], pl[1] - LIFT, pb[0], pb[1] - LIFT, 'rgba(220,214,200,0.35)', 0.8);
  line(c, pb[0], pb[1] - LIFT, pr[0], pr[1] - LIFT, 'rgba(240,234,220,0.45)', 0.8);
  line(c, pl[0], pl[1], pb[0], pb[1], INK, 1.0);
  line(c, pb[0], pb[1], pr[0], pr[1], INK, 1.0);

  // walls
  const L = [-hw, base];
  const B = [0, base + hh];
  const R = [hw, base];
  const open = typeId === 'sawmill'; // a timber shed with no walls
  if (open) openShed(c, hw, hh, base, st.h);
  else {
  const lc = darken(wall, 0.26);
  polyGrad(c, [L, B, up(B, st.h), up(L, st.h)], css(lighten(lc, 0.05)), css(darken(lc, 0.12)));
  polyGrad(c, [B, R, up(R, st.h), up(B, st.h)], css(lighten(wall, 0.04)), css(darken(wall, 0.1)));
  for (const [p0, p1, shade] of [[L, B, 0.26], [B, R, 0]]) {
    c.save();
    c.beginPath();
    c.moveTo(p0[0], p0[1]);
    c.lineTo(p1[0], p1[1]);
    c.lineTo(p1[0], p1[1] - st.h);
    c.lineTo(p0[0], p0[1] - st.h);
    c.closePath();
    c.clip();
    texture(c, st.tex, p0, p1, st.h);
    if (shade) { c.fillStyle = 'rgba(20,10,30,0.10)'; c.fillRect(-hw - 2, base - st.h - 2, hw * 2 + 4, st.h + hh + 6); }
    c.restore();
  }
  // under-eave ambient occlusion shadow and corner timber framing
  if (st.roof > 0) {
    poly(c, [up(L, st.h), up(B, st.h), up(B, st.h - 3.6), up(L, st.h - 3.6)], 'rgba(22,12,8,0.28)');
    poly(c, [up(B, st.h), up(R, st.h), up(R, st.h - 3.6), up(B, st.h - 3.6)], 'rgba(22,12,8,0.22)');
    for (const p of [L, B, R]) line(c, p[0], p[1], p[0], p[1] - st.h, 'rgba(62,40,22,0.45)', 1.4);
    for (const [p0, p1] of [[L, B], [B, R]]) {
      const m = lerpPt(p0, p1, 0.5);
      line(c, m[0], m[1] - st.h + 4, m[0], m[1] - st.h, 'rgba(62,40,22,0.55)', 1.2);
    }
  }
  // corner edge highlight and crisp storybook INK base line
  line(c, B[0], B[1], B[0], B[1] - st.h, css(lighten(wall, 0.35), 0.55), 1);
  outline(c, [L, B, R], INK, 1.2);

  }

  // doors and windows
  if (open) {
    // nothing to hang a door on
  } else if (typeId === 'guard_tower' || typeId === 'watchtower') {
    doorOn(c, B, R, 0.18, 0.48, 19);
    for (const [p0, p1, u] of [[L, B, 0.5], [B, R, 0.68]]) {
      const at = (uu, v) => [p0[0] + (p1[0] - p0[0]) * uu, p0[1] + (p1[1] - p0[1]) * uu - v];
      poly(c, [at(u - 0.05, st.h * 0.55), at(u + 0.05, st.h * 0.55), at(u + 0.05, st.h * 0.55 + 11), at(u - 0.05, st.h * 0.55 + 11)], 'rgb(24,18,16)');
    }
  } else if (typeId === 'headquarters' || typeId === 'stronghold') {
    doorOn(c, B, R, 0.2, 0.42, 23);
    windowOn(c, B, R, 0.58, 0.72, st.h * 0.36, st.h * 0.36 + 11);
    windowOn(c, B, R, 0.78, 0.92, st.h * 0.36, st.h * 0.36 + 11);
    windowOn(c, L, B, 0.18, 0.32, st.h * 0.36, st.h * 0.36 + 11);
    windowOn(c, L, B, 0.42, 0.56, st.h * 0.36, st.h * 0.36 + 11);
    windowOn(c, L, B, 0.66, 0.8, st.h * 0.36, st.h * 0.36 + 11);
  } else {
    doorOn(c, B, R, 0.16, 0.44, Math.min(20, st.h * 0.72));
    windowOn(c, L, B, 0.38, 0.62, st.h * 0.42, st.h * 0.42 + 9);
    if (typeId === 'house' || typeId === 'bakery' || typeId === 'cheesery' || typeId === 'dairy' || typeId === 'workshop' || typeId === 'library') {
      const fx = L[0] + (B[0] - L[0]) * 0.5;
      const fy = L[1] + (B[1] - L[1]) * 0.5 - st.h * 0.42 + 1.8;
      rect(c, fx - 4.2, fy, 8.4, 2.2, 'rgb(112,72,38)');
      for (const [dx, col] of [[-2.4, 'rgb(232,74,92)'], [0, 'rgb(248,208,72)'], [2.4, 'rgb(220,96,158)']]) {
        circle(c, fx + dx, fy - 0.6, 1.3, 'rgb(64,132,52)');
        circle(c, fx + dx, fy - 1.2, 0.9, col);
      }
    }
    if (typeId === 'bakery' || typeId === 'trading_post') {
      // striped storybook shop awning on the front-right wall
      const at = (u, v) => [B[0] + (R[0] - B[0]) * u, B[1] + (R[1] - B[1]) * u - v];
      const topY = Math.min(20, st.h * 0.72) + 2;
      const stripeCol = typeId === 'bakery' ? 'rgb(58,96,158)' : 'rgb(186,52,44)';
      for (let k = 0; k < 5; k++) {
        const u0 = 0.44 + k * 0.095, u1 = u0 + 0.095;
        const a0 = at(u0, topY), a1 = at(u1, topY);
        const b0 = [a0[0] + 4, a0[1] + 4.5], b1 = [a1[0] + 4, a1[1] + 4.5];
        poly(c, [a0, a1, b1, b0], k % 2 === 0 ? stripeCol : 'rgb(248,244,232)');
      }
      const pL = at(0.44, topY), pR = at(0.915, topY);
      outline(c, [pL, pR, [pR[0] + 4, pR[1] + 4.5], [pL[0] + 4, pL[1] + 4.5]], INK, 0.9);
    }
    if (typeId === 'bakery' || typeId === 'toolsmith' || typeId === 'weaponsmith' || typeId === 'cheesery' || typeId === 'butcher' || typeId === 'barracks') {
      const sx = B[0] + (R[0] - B[0]) * 0.68;
      const sy = B[1] + (R[1] - B[1]) * 0.68 - st.h * 0.55;
      line(c, sx - 2, sy - 3, sx + 3.5, sy - 3, 'rgb(52,38,28)', 1.2);
      rect(c, sx + 0.5, sy - 2.6, 5.2, 4.4, 'rgb(218,196,152)');
      outline(c, [[sx + 0.5, sy - 2.6], [sx + 5.7, sy - 2.6], [sx + 5.7, sy + 1.8], [sx + 0.5, sy + 1.8]], 'rgba(42,26,14,0.8)', 0.8);
      const badge = typeId === 'bakery' ? 'rgb(196,126,52)' : typeId === 'cheesery' ? 'rgb(238,194,54)'
        : typeId === 'butcher' || typeId === 'barracks' ? 'rgb(186,46,42)' : 'rgb(76,84,94)';
      circle(c, sx + 3.1, sy - 0.4, 1.3, badge);
    }
    if (typeId === 'toolsmith') forgeAt(c, B, R, st.h);
  }

  if (st.roof > 0) {
    const gable = st.tex === 'plaster';
    if (gable) gableRoof(c, hw, hh, base - st.h, st.roof, st.roofCol, wall, typeId === 'woodcutter' ? 6 : 5);
    else hipRoof(c, hw, hh, base - st.h, st.roof, st.roofCol, typeId === 'woodcutter' ? 6 : 5);
    if (typeId === 'house' || typeId === 'bakery' || typeId === 'library' || typeId === 'workshop' || typeId === 'trading_post' || typeId === 'headquarters') {
      // gabled roof dormer jutting out of the shingled roof slope
      const dx = gable ? hw * 0.14 : -hw * 0.34;
      const dy = base - st.h - st.roof * 0.24;
      poly(c, [[dx - 4.5, dy + 2], [dx + 4.5, dy + 4], [dx + 4.5, dy - 3], [dx, dy - 7.5], [dx - 4.5, dy - 3]], 'rgb(240,230,206)');
      outline(c, [[dx - 4.5, dy + 2], [dx + 4.5, dy + 4], [dx + 4.5, dy - 3], [dx, dy - 7.5], [dx - 4.5, dy - 3]], INK, 1.0);
      rect(c, dx - 2.2, dy - 3.5, 4.4, 4.2, 'rgb(252,224,132)');
      line(c, dx - 5.5, dy - 2.5, dx, dy - 8.2, css(darken(st.roofCol, 0.25)), 2.2);
      line(c, dx, dy - 8.2, dx + 5.5, dy - 2, css(darken(st.roofCol, 0.35)), 2.2);
    }
    if (typeId === 'headquarters' || typeId === 'stronghold' || typeId === 'weaponsmith' || typeId === 'stonecutter' || typeId === 'bakery' || typeId === 'smelter' || typeId === 'toolsmith') {
      const a = anchorsOf(typeId).chimney;
      chimneyAt(c, a[0], a[1] + 9 + 3);
    }
  } else {
    // flat top with battlements
    const top = base - st.h;
    poly(c, [[-hw, top], [0, top - hh], [hw, top], [0, top + hh]], css(lighten(wall, 0.12)));
    battlements(c, hw * 0.9, hh * 0.9, top, wall);
  }

  // little extras by type
  if (typeId === 'archery_range') {
    // straw targets in the yard
    for (const [x, y] of [[hw + 7, 4], [-hw - 5, 6]]) {
      line(c, x - 3, y + 4, x, y - 4, 'rgb(96,64,36)', 1.4);
      line(c, x + 3, y + 4, x, y - 4, 'rgb(96,64,36)', 1.4);
      circle(c, x, y - 5, 5.6, 'rgb(236,206,110)');
      circle(c, x, y - 5, 3.6, 'rgb(244,240,226)');
      circle(c, x, y - 5, 1.8, 'rgb(196,50,40)');
    }
  }
  if (typeId === 'storage') {
    // wide double doors, with stacked goods outside
    doorOn(c, B, R, 0.48, 0.74, Math.min(20, st.h * 0.72));
    for (let k = 0; k < 3; k++) drawGood(c, -hw - 5, 7 - k * 3.2, 'plank');
    drawGood(c, hw + 5, 5, 'stone');
    drawGood(c, hw + 9, 3, 'stone');
    drawGood(c, hw + 6, 1, 'log');
  }
  if (typeId === 'forester') {
    for (const [x, y] of [[-hw - 3, 5], [-hw + 4, 9]]) {
      poly(c, [[x - 2.5, y - 3], [x + 2.5, y - 3], [x + 1.8, y + 1], [x - 1.8, y + 1]], 'rgb(150,90,50)');
      blob(c, x, y - 6.5, 4, [0.45, 0.78, 0.35], [0.16, 0.45, 0.2]);
    }
  }
  if (typeId === 'beekeeper') {
    // three straw hives, and a bee or two
    for (const [x, y] of [[-hw - 5, 6], [hw + 6, 7], [hw + 13, 3]]) {
      ellipse(c, x, y + 1, 5.2, 2.4, 'rgba(0,0,0,0.22)');
      poly(c, [[x - 4, y], [x - 3.2, y - 5], [x + 3.2, y - 5], [x + 4, y]], 'rgb(224,176,60)');
      poly(c, [[x - 3.4, y - 5], [x, y - 9], [x + 3.4, y - 5]], 'rgb(200,146,40)');
      line(c, x - 3.6, y - 2.4, x + 3.6, y - 2.4, 'rgb(140,90,20)', 0.9);
      circle(c, x, y - 1.2, 1, 'rgb(40,28,16)');
    }
  }
  if (typeId === 'olive_grove') {
    line(c, -hw - 5, 6, -hw - 5, -5, 'rgb(104,76,48)', 2.4);
    ellipse(c, -hw - 5, -8, 7, 5, 'rgb(106,136,72)');
    ellipse(c, -hw - 6.5, -9.5, 4.5, 3, 'rgb(134,164,92)');
    drawGood(c, hw + 5, 5, 'olive');
  }
  if (typeId === 'oil_press') {
    drawGood(c, -hw - 4, 6, 'olive');
    drawGood(c, hw + 6, 5, 'olive_oil');
  }
  if (typeId === 'mage_hut') {
    circle(c, 0, -LIFT - st.h - st.roof - 3, 2.4, 'rgb(255,232,110)');
    drawGood(c, hw + 7, 6, 'spell');
  }
  if (typeId === 'library') {
    // a lectern with an open book by the door, and a lamp over it
    rect(c, hw + 2, 0, 7, 2, 'rgb(110,76,44)');
    poly(c, [[hw + 1, -3], [hw + 5.5, -5], [hw + 10, -3], [hw + 10, -1], [hw + 5.5, -3], [hw + 1, -1]], 'rgb(246,240,222)');
    circle(c, -hw * 0.55, -LIFT - st.h * 0.62, 2, 'rgb(255,226,120)');
  }
  if (typeId === 'healer') {
    // a green cross by the door and a bench of herbs
    rect(c, hw * 0.55, -LIFT - st.h * 0.72, 9, 3, 'rgb(46,150,80)');
    rect(c, hw * 0.55 + 3, -LIFT - st.h * 0.72 - 3, 3, 9, 'rgb(46,150,80)');
    for (const x of [-hw - 4, -hw + 3]) blob(c, x, 4, 3.2, [0.5, 0.82, 0.4], [0.2, 0.5, 0.26]);
  }
  if (typeId === 'forager') {
    // two baskets of the day's picking
    for (const [x, y] of [[-hw - 4, 6], [hw + 7, 5]]) {
      for (const dx of [-3, 2, 0]) drawGood(c, x + dx, y - 5, 'fruit');
      poly(c, [[x - 6, y - 4], [x + 6, y - 4], [x + 4, y + 2], [x - 4, y + 2]], 'rgb(160,112,58)');
      line(c, x - 6, y - 4, x + 6, y - 4, 'rgb(96,64,36)', 1.4);
    }
  }
  if (typeId === 'fisher') {
    // drying rack with fish, and a net
    line(c, -hw - 8, 7, -hw - 8, -4, 'rgb(96,64,36)', 1.4);
    line(c, -hw + 2, 9, -hw + 2, -2, 'rgb(96,64,36)', 1.4);
    line(c, -hw - 8, -3, -hw + 2, -1, 'rgb(96,64,36)', 1.2);
    for (let k = 0; k < 3; k++) drawGood(c, -hw - 6 + k * 3.2, 3 + k * 0.6, 'fish');
  }
  if (typeId === 'farm') {
    for (const [x, y] of [[hw + 6, 6], [hw + 12, 3]]) {
      ellipse(c, x, y, 5, 3.4, 'rgb(200,160,64)');
      poly(c, [[x - 5, y], [x + 5, y], [x + 5, y - 5], [x - 5, y - 5]], 'rgb(222,184,84)');
      ellipse(c, x, y - 5, 5, 3, 'rgb(236,204,100)');
    }
  }
  if (typeId === 'hunter') drawDeer(c, hw + 9, 8, 1);
  if (typeId === 'quarry' || typeId === 'coal_mine' || typeId === 'iron_mine' || typeId === 'copper_mine' || typeId === 'gold_mine') {
    const g = { quarry: 'stone', coal_mine: 'coal', iron_mine: 'ore', copper_mine: 'copper', gold_mine: 'gold' }[typeId];
    drawGood(c, -hw - 4, 6, g);
    drawGood(c, -hw + 4, 9, g);
    // arched dark tunnel mouth with timber pithead frame and ore-cart rails
    const mx = hw * 0.28, my = hh * 0.72;
    poly(c, [[mx - 6, my + 2], [mx + 6, my - 2], [mx + 6, my - 18], [mx - 6, my - 14]], 'rgb(20,16,16)');
    line(c, mx - 6, my + 2, mx - 6, my - 15, 'rgb(112,74,40)', 2.0);
    line(c, mx + 6, my - 2, mx + 6, my - 19, 'rgb(112,74,40)', 2.0);
    line(c, mx - 7, my - 15, mx + 7, my - 19, 'rgb(126,84,46)', 2.2);
    // wooden rail ties & steel rails leading out to the cart
    for (let t = 0; t < 4; t++) {
      const rx = mx + 3 + t * 3.6, ry = my + t * 2.2;
      line(c, rx - 2.4, ry + 1.2, rx + 2.4, ry - 1.2, 'rgb(96,64,36)', 1.3);
    }
    line(c, mx + 1, my - 1, hw + 13, 8, 'rgb(156,162,174)', 1.0);
    line(c, mx + 4, my + 1, hw + 15, 6, 'rgb(156,162,174)', 1.0);
    // ore cart
    ellipse(c, hw + 6, 6, 5.6, 3.2, 'rgb(70,58,50)');
    poly(c, [[hw + 1, 6], [hw + 11, 6], [hw + 10, 1.4], [hw + 2, 1.4]], 'rgb(112,92,80)');
    outline(c, [[hw + 1, 6], [hw + 11, 6], [hw + 10, 1.4], [hw + 2, 1.4]], INK, 0.9);
    circle(c, hw + 3, 7.4, 1.5, 'rgb(40,36,36)');
    circle(c, hw + 9, 7.4, 1.5, 'rgb(40,36,36)');
  }
  if (typeId === 'house' || typeId === 'library' || typeId === 'healer') {
    // neat storybook wooden fence & flowers along the left yard
    for (let k = 0; k < 3; k++) {
      const fx = -hw - 10 + k * 4.5, fy = 5 + k * 2.2;
      line(c, fx, fy, fx, fy - 5.2, 'rgb(104,70,38)', 1.3);
    }
    line(c, -hw - 10, 1.5, -hw - 1, 6, 'rgb(152,110,64)', 1.2);
    line(c, -hw - 10, 3.5, -hw - 1, 8, 'rgb(152,110,64)', 1.1);
    circle(c, -hw - 6, 6, 2.2, 'rgb(76,142,54)');
    circle(c, -hw - 7, 5.4, 1.0, 'rgb(240,92,112)');
    circle(c, -hw - 5, 6.2, 0.9, 'rgb(250,214,76)');
  }
  if (typeId === 'smelter') {
    windowOn(c, B, R, 0.56, 0.8, 7, 18);
    poly(c, [[-3, -LIFT - 5], [3, -LIFT - 5], [3, -LIFT - 10], [-3, -LIFT - 10]], 'rgba(255,140,40,0.0)');
    drawGood(c, -hw - 4, 6, 'ore');
    drawGood(c, hw + 5, 5, 'iron');
  }
  if (typeId === 'toolsmith') {
    // anvil on a stump
    poly(c, [[hw + 1, 8], [hw + 9, 8], [hw + 8, 3], [hw + 2, 3]], 'rgb(110,78,48)');
    poly(c, [[hw - 1, 3], [hw + 11, 3], [hw + 8, -0.6], [hw + 2, -0.6]], 'rgb(66,70,80)');
    poly(c, [[hw + 11, 3], [hw + 14, 1], [hw + 11, 0]], 'rgb(66,70,80)');
    drawGood(c, -hw - 4, 6, 'iron_tool');
  }
  const drawPen = (cx, cy, rx, ry, groundCol, drawInside, railCol = 'rgb(144,102,62)', postCol = 'rgb(96,64,36)') => {
    const top = [cx, cy - ry], right = [cx + rx, cy], bot = [cx, cy + ry], left = [cx - rx, cy];
    poly(c, [top, right, bot, left], groundCol);
    const fence = (a, b) => {
      for (const t of [0, 0.5, 1]) {
        const px = a[0] + (b[0] - a[0]) * t;
        const py = a[1] + (b[1] - a[1]) * t;
        line(c, px, py, px, py - 5, postCol, 1.3);
      }
      line(c, a[0], a[1] - 4, b[0], b[1] - 4, railCol, 1.2);
      line(c, a[0], a[1] - 2, b[0], b[1] - 2, railCol, 1.0);
    };
    fence(left, top);
    fence(top, right);
    drawInside();
    fence(left, bot);
    fence(bot, right);
  };
  if (typeId === 'pig_farm') {
    // muddy rearing pen with trough and pigs
    drawGood(c, -hw - 4, 6, 'pig');
    drawPen(hw + 8, 8, 16, 8, 'rgba(136,100,64,0.72)', () => {
      rect(c, hw + 1, 5, 7, 2.5, 'rgb(104,70,40)');
      drawGood(c, hw + 10, 8, 'pig');
    });
  }
  if (typeId === 'horse_stable' || typeId === 'camel_stable') {
    // a bale of hay, and an enclosed paddock with the animal
    ellipse(c, -hw - 5, 6, 5.4, 3.4, 'rgb(222,184,84)');
    ellipse(c, -hw - 5, 4, 5, 2.6, 'rgb(236,204,100)');
    drawPen(hw + 8, 8, 16, 8, typeId === 'camel_stable' ? 'rgba(196,166,108,0.55)' : 'rgba(122,148,74,0.55)', () => {
      (typeId === 'horse_stable' ? drawHorse : drawCamel)(c, hw + 7, 10, -1);
    });
  }
  if (typeId === 'carriage_works') {
    // a spare wheel, and a finished cart in the yard
    circle(c, -hw - 4, 3, 5.4, 'rgb(70,44,24)');
    circle(c, -hw - 4, 3, 3.6, 'rgb(176,124,70)');
    line(c, -hw - 8, 3, -hw, 3, 'rgb(70,44,24)', 1);
    line(c, -hw - 4, -1, -hw - 4, 7, 'rgb(70,44,24)', 1);
    drawCart(c, hw + 6, 10, -1);
  }
  if (typeId === 'shipyard') {
    // a boat on the stocks, a coil of rope and a few planks
    drawBoat(c, hw + 9, 11, 0, { still: true });
    line(c, hw - 1, 14, hw + 19, 14, 'rgb(96,64,36)', 1.6);
    line(c, hw + 1, 16, hw + 21, 16, 'rgb(96,64,36)', 1.6);
    ellipse(c, -hw - 5, 6, 4.6, 2.6, 'rgb(190,160,100)');
    ellipse(c, -hw - 5, 4.6, 4, 2, 'rgb(214,184,120)');
    for (let k = 0; k < 3; k++) rect(c, -hw - 12, 8 + k * 2.2, 11, 1.8, 'rgb(188,150,96)');
  }
  if (typeId === 'cattle_farm') {
    // pasture pen with trough and cows
    drawCow(c, -hw - 6, 8, 1);
    drawPen(hw + 8, 8, 16, 8, 'rgba(104,148,74,0.58)', () => {
      rect(c, hw + 1, 5, 7, 2.5, 'rgb(112,76,42)');
      drawCow(c, hw + 10, 9, -1);
    });
  }
  if (typeId === 'goat_farm') {
    // grassy hillside pen with goats
    drawGoat(c, -hw - 5, 8, 1);
    drawPen(hw + 8, 8, 15, 7.5, 'rgba(126,154,78,0.55)', () => {
      drawGoat(c, hw + 8, 9, -1);
    });
  }
  if (typeId === 'chicken_coop') {
    // straw-lined chicken run with nesting eggs and hens
    drawChicken(c, -hw - 4, 7, 1);
    drawPen(hw + 7, 8, 14, 7, 'rgba(176,148,84,0.58)', () => {
      drawChicken(c, hw + 5, 8, -1);
      drawGood(c, hw + 10, 10, 'egg');
    }, 'rgb(154,112,66)', 'rgb(112,76,42)');
  }
  if (typeId === 'dairy') {
    drawGood(c, -hw - 4, 6, 'milk');
    drawGood(c, -hw + 3, 9, 'milk');
    drawGood(c, hw + 6, 5, 'butter');
  }
  if (typeId === 'cheesery') {
    drawGood(c, -hw - 4, 6, 'milk');
    drawGood(c, hw + 6, 5, 'cheese');
    drawGood(c, hw + 12, 8, 'cheese');
  }
  if (typeId === 'butcher') {
    drawGood(c, -hw - 4, 6, 'meat');
    drawGood(c, hw + 6, 5, 'meat');
  }
  if (typeId === 'bakery') {
    drawGood(c, hw + 5, 5, 'bread');
    drawGood(c, hw + 5, 1.5, 'bread');
  }
  if (typeId === 'woodcutter') {
    // chopping block with an axe
    ellipse(c, hw + 4, 6, 4.4, 2, 'rgb(96,64,36)');
    poly(c, [[hw, 6], [hw + 8.8, 6], [hw + 8.8, 2.4], [hw, 2.4]], 'rgb(136,96,58)');
    ellipse(c, hw + 4.4, 2.4, 4.4, 2, 'rgb(190,150,100)');
    line(c, hw + 3, 1.5, hw + 8, -4, css([0.4, 0.26, 0.12]), 1.4);
    poly(c, [[hw + 6.6, -5.4], [hw + 10, -3.6], [hw + 8.6, -1.6]], 'rgb(190,194,202)');
  }
  if (typeId === 'explorer_post') {
    // signpost with compass map board, herbs, and spices by the door
    line(c, -hw - 5, 6, -hw - 5, -7, 'rgb(104,76,44)', 1.8);
    poly(c, [[-hw - 10, -5], [-hw - 1, -6.5], [-hw - 1, -2], [-hw - 10, -0.5]], 'rgb(232,216,178)');
    circle(c, -hw - 5.5, -3.5, 1.5, 'rgb(186,62,48)');
    drawGood(c, hw + 5, 5, 'herbs');
    drawGood(c, hw + 11, 7, 'spices');
  }
  if (typeId === 'workshop') {
    // outdoor craft bench with rations and healing salve
    rect(c, -hw - 10, 1, 10, 2.2, 'rgb(132,92,52)');
    line(c, -hw - 9, 3.2, -hw - 9, 6.5, 'rgb(96,64,36)', 1.4);
    line(c, -hw - 1, 3.2, -hw - 1, 6.5, 'rgb(96,64,36)', 1.4);
    drawGood(c, -hw - 5, -0.5, 'salve');
    drawGood(c, hw + 6, 5, 'rations');
    drawGood(c, hw + 12, 7.5, 'salve');
  }
  if (typeId === 'thief_den') {
    // shadowy lantern, dagger emblem on the wall, and hidden loot by the side
    circle(c, hw * 0.55, -LIFT - st.h * 0.65, 2.1, 'rgb(142,102,196)');
    line(c, -hw * 0.55, -LIFT - st.h * 0.5, -hw * 0.55 + 4, -LIFT - st.h * 0.72, 'rgb(196,204,218)', 1.4);
    drawGood(c, -hw - 5, 5.5, 'gold');
    drawGood(c, hw + 6, 5.5, 'spices');
  }
  if (typeId === 'mill' || typeId === 'water_mill') {
    drawGood(c, -hw - 5, 5.5, 'grain');
    drawGood(c, hw + 6, 5, 'flour');
  }
  if (typeId === 'monument') {
    rect(c, -hw - 2, 2.5, hw * 2 + 4, 3, 'rgb(234,230,218)');
    circle(c, 0, -LIFT - st.h - st.roof - 3, 2.8, 'rgb(255,224,96)');
  }
}

export function buildingSprite(typeId, cast = true) {
  const st = styleOf(typeId);
  const reach = st.h + st.roof; // how far the shadow can stretch past the walls
  return sprite(`b:${typeId}:${cast}`, st.hw + 30 + (cast ? reach : 0), st.h + st.roof + 40, st.hw * 0.5 + 22 + (cast ? reach * 0.4 : 0),
    (c) => buildingBody(c, typeId, cast));
}

function stampIllustBuilding(ctx, typeId, x, y, st, cast) {
  const img = ILLUST[typeId];
  if (!img) return 0;
  const dw = st.hw * 2.25;
  const dh = dw * (img.height / img.width);
  if (cast) softShadow(ctx, x + st.hw * 0.35, y + st.hw * 0.18, st.hw * 1.25, st.hw * 0.55, 0.25);
  softShadow(ctx, x, y + 2, st.hw * 1.1, st.hw * 0.5, 0.24);
  ctx.drawImage(img, x - dw / 2, y + st.hw * 0.45 - dh, dw, dh);
  return dh;
}

/** A finished building with its sails or saw at rest, for pictures outside the map. */
export function drawBuildingStill(ctx, typeId) {
  const st = styleOf(typeId);
  if (stampIllustBuilding(ctx, typeId, 0, 0, st, false)) return;
  stamp(ctx, buildingSprite(typeId, false), 0, 0);
  const a = anchorsOf(typeId);
  if (typeId === 'mill') drawSails(ctx, a.sails[0], a.sails[1], false, Math.PI / 4 / 0.35);
  if (typeId === 'water_mill') drawWheel(ctx, STYLES.water_mill.hw, 0, false, 0);
  if (typeId === 'sawmill') drawSaw(ctx, a.saw[0], a.saw[1], false, 0);
}

export function drawBuilding(ctx, x, y, b, t, selected) {
  const st = styleOf(b.typeId);
  const hw = st.hw;
  const hh = hw / 2;
  if (selected) outline(ctx, diamond(x, y, (hw / 28) * 1.1), 'rgba(255,230,80,1)', 2.5);
  if (!b.constructed) {
    drawSite(ctx, x, y, b, st, t);
    return;
  }
  const hasIllust = stampIllustBuilding(ctx, b.typeId, x, y, st, true);
  if (!hasIllust) stamp(ctx, buildingSprite(b.typeId), x, y);
  const a = anchorsOf(b.typeId);
  const gust = gustAt(t, x);
  if (b.level > 0) drawUpgrade(ctx, x, y, st, b.level, t);
  const working = b.working || b.workTimer > 0;
  // subtle warm window glow on constructed buildings with lit windows
  if (!hasIllust && st.roof > 0 && b.typeId !== 'sawmill') {
    const pulse = 0.22 + (working ? 0.14 : 0) + Math.sin(t * 2.4 + b.id) * 0.04;
    softGlow(ctx, x - hw * 0.48, y - LIFT + hh * 0.48 - st.h * 0.48, 12, pulse);
  }
  if (hasIllust && b.typeId === 'mill') return;
  switch (b.typeId) {
    case 'monument':
      drawFlag(ctx, x + a.flag[0], y + a.flag[1] - 8, t, b.player, gust);
      softGlow(ctx, x, y - st.h - st.roof * 0.6, 26 + Math.sin(t * 2) * 3, 0.45);
      break;
    case 'fountain':
      drawSpray(ctx, x, y, t);
      break;
    case 'stronghold':
      drawFlag(ctx, x + a.flag[0], y + a.flag[1], t, b.player, gust);
      drawSmoke(ctx, x + a.chimney[0], y + a.chimney[1], t, 0, gust);
      break;
    case 'weaponsmith':
      if (working) {
        softGlow(ctx, x + hw * 0.29, y - LIFT + hh * 0.29 - st.h * 0.22, 14 + Math.sin(t * 9 + b.id) * 2.5, 0.42);
        drawSmoke(ctx, x + a.chimney[0], y + a.chimney[1], t, b.id, gust);
        drawSparks(ctx, x + a.chimney[0], y + a.chimney[1], t, b.id, gust);
      }
      break;
    case 'headquarters': {
      const fx = hasIllust ? -hw * 0.1 : a.flag[0];
      const fy = hasIllust ? hw * 0.45 - hasIllust * 0.68 : a.flag[1];
      const cx = hasIllust ? hw * 0.28 : a.chimney[0];
      const cy = hasIllust ? hw * 0.45 - hasIllust * 0.88 : a.chimney[1];
      if (party && b.player === viewer) drawBunting(ctx, x, y, t, st);
      drawFlag(ctx, x + fx, y + fy, t, b.player, gust);
      if (b.player === viewer && townFlag && townFlag.name) drawTownName(ctx, x + fx + 9, y + fy - 26, townFlag.name);
      drawSmoke(ctx, x + cx, y + cy, t, 0, gust);
      break;
    }
    case 'sawmill':
      drawSaw(ctx, x + a.saw[0], y + a.saw[1], working, t);
      break;
    case 'water_mill':
      drawWheel(ctx, x + (b.wheelSide || 1) * hw * 1.05, y, working, t);
      break;
    case 'mill':
      drawSails(ctx, x + a.sails[0], y + a.sails[1], working, t);
      break;
    case 'smelter':
      if (working) {
        softGlow(ctx, x + hw * 0.65, y - LIFT + hh * 0.35 - 12, 15 + Math.sin(t * 8 + b.id) * 2.5, 0.48);
        drawSmoke(ctx, x + a.chimney[0], y + a.chimney[1], t, b.id, gust);
        drawSparks(ctx, x + a.chimney[0], y + a.chimney[1], t, b.id, gust);
      }
      break;
    case 'toolsmith':
      if (working) {
        // the fire flares while the smith is at work
        softGlow(ctx, x + hw * 0.29, y - LIFT + hh * 0.29 - st.h * 0.22, 17 + Math.sin(t * 11 + b.id) * 3, 0.55);
        drawSmoke(ctx, x + a.chimney[0], y + a.chimney[1], t, b.id, gust);
        drawSparks(ctx, x + a.chimney[0], y + a.chimney[1], t, b.id, gust);
      }
      break;
    case 'bakery':
      if (working) {
        drawSmoke(ctx, x + a.chimney[0], y + a.chimney[1], t, b.id, gust);
        drawSteam(ctx, x + a.chimney[0], y + a.chimney[1], t, b.id, gust);
      }
      break;
    case 'stonecutter':
      if (working) drawSmoke(ctx, x + a.chimney[0], y + a.chimney[1], t, b.id, gust);
      break;
    case 'watchtower':
    case 'guard_tower':
      if (b.claimed) drawFlag(ctx, x + a.flag[0], y + a.flag[1] - 4, t, b.player, gust);
      break;
    default:
      break;
  }
  // the enemy's (and an ally's) ordinary buildings fly their colour, so you can tell them from yours
  if (b.player !== viewer && b.typeId !== 'stronghold' && b.typeId !== 'guard_tower') {
    drawFlag(ctx, x - hw * 0.7, y - st.h - 4, t, b.player, gust);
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

/** What an upgrade adds: a gold band round the walls, then a gold-capped banner pole for level 2. */
function drawUpgrade(ctx, x, y, st, level, t) {
  const hw = st.hw;
  const hh = hw / 2;
  const gold = css([0.94, 0.78, 0.28]);
  const dark = css([0.58, 0.4, 0.1]);
  const top = st.h * 0.84;
  for (const [p0, p1] of [[[x - hw, y - LIFT], [x, y - LIFT + hh]], [[x, y - LIFT + hh], [x + hw, y - LIFT]]]) {
    line(ctx, p0[0], p0[1] - top, p1[0], p1[1] - top, gold, level > 1 ? 3 : 2.2);
    line(ctx, p0[0], p0[1] - top + 2, p1[0], p1[1] - top + 2, dark, 1);
    if (st.roof > 0) line(ctx, p0[0], p0[1] - st.h, p1[0], p1[1] - st.h, gold, level > 1 ? 2 : 1.3);
  }
  // gilded corner quoins at the front edge
  for (let q = 0; q < level; q++) {
    const qy = y + hh - LIFT - 4 - q * 5;
    rect(ctx, x - 2, qy - 2, 4, 3, gold);
  }
  // a pip of gold for each level, on the front corner
  for (let k = 0; k < level; k++) poly(ctx, [[x - 5 + k * 10 - 3, y + hh - LIFT - top * 0.45 + 1.5], [x - 5 + k * 10, y + hh - LIFT - top * 0.45 - 3],
    [x - 5 + k * 10 + 3, y + hh - LIFT - top * 0.45 + 1.5], [x - 5 + k * 10, y + hh - LIFT - top * 0.45 + 6]], gold);
  if (level > 1) {
    const px = x + hw * 0.62;
    const py = y + hh * 0.55;
    line(ctx, px, py, px, py - st.h - st.roof * 0.9, css([0.4, 0.28, 0.14]), 2);
    circle(ctx, px, py - st.h - st.roof * 0.9, 2.8, gold);
    const fy = py - st.h - st.roof * 0.9 + 3;
    const wave = Math.sin(t * 4) * 1.3;
    poly(ctx, [[px + 1, fy], [px + 14, fy + 3 + wave], [px + 1, fy + 7.5]], css([0.82, 0.2, 0.18]));
    line(ctx, px + 1, fy, px + 14, fy + 3 + wave, gold, 0.9);
  }
}

/** A small white mark on the flag's cloth. */
function drawEmblem(ctx, x, y, kind) {
  const white = 'rgba(255,255,255,0.93)';
  if (kind === 'star') {
    const pts = [];
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 1.4 : 3.3, a = -Math.PI / 2 + (i * Math.PI) / 5; pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); }
    poly(ctx, pts, white);
  } else if (kind === 'circle') circle(ctx, x, y, 2.5, white);
  else if (kind === 'cross') { line(ctx, x - 3, y, x + 3, y, white, 1.6); line(ctx, x, y - 3, x, y + 3, white, 1.6); }
  else if (kind === 'tree') { poly(ctx, [[x - 2.8, y + 1.6], [x, y - 3.2], [x + 2.8, y + 1.6]], white); line(ctx, x, y + 1.6, x, y + 3.4, white, 1.2); }
  else if (kind === 'diamond') poly(ctx, [[x, y - 3.2], [x + 3, y], [x, y + 3.2], [x - 3, y]], white);
}

/** The town's name, written above its headquarters. */
function drawTownName(ctx, x, y, text) {
  ctx.save();
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(20,14,8,0.85)';
  ctx.fillStyle = '#ffe9a8';
  ctx.strokeText(text, x, y);
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawFlag(ctx, px, py, t, owner = 1, gust = 0) {
  line(ctx, px, py, px, py - 20, css([0.3, 0.2, 0.12]), 2);
  const top = py - 20;
  const pts = [];
  // in a gust a second, quicker ripple runs out along the cloth
  const wave = (i) => Math.sin(t * 5 + i * 0.8) * 1.6 + Math.sin(t * 13 - i * 1.3) * gust * i * 0.45;
  for (let i = 0; i < 6; i++) pts.push([px + 1 + i * 3.2, top + wave(i)]);
  for (let i = 5; i >= 0; i--) pts.push([px + 1 + i * 3.2, top + 8 + wave(i)]);
  const mine = owner === viewer && townFlag;
  poly(ctx, pts, css(mine && mine.rgb ? mine.rgb : FLAG_COLORS[owner] || FLAG_COLORS[1]));
  if (mine && mine.emblem) drawEmblem(ctx, px + 9, top + 4 + wave(3) * 0.5, mine.emblem);
  line(ctx, px + 1, top + 1, px + 19, top + 1 + wave(5), 'rgba(255,255,255,0.35)', 1);
  circle(ctx, px, top - 1, 1.8, css([0.9, 0.78, 0.3]));
}

function drawSaw(ctx, x, y, spinning, t) {
  circle(ctx, x, y, 6.4, css([0.5, 0.52, 0.56]));
  circle(ctx, x, y, 5.6, css([0.76, 0.78, 0.82]));
  const a0 = spinning ? t * 12 : 0;
  for (let k = 0; k < 8; k++) {
    const a = a0 + (TAU * k) / 8;
    line(ctx, x + Math.cos(a) * 5, y + Math.sin(a) * 5, x + Math.cos(a + 0.3) * 8, y + Math.sin(a + 0.3) * 8,
      css([0.55, 0.57, 0.6]), 1.5);
  }
  circle(ctx, x, y, 1.8, css([0.3, 0.3, 0.3]));
}

function drawSails(ctx, x, y, working, t) {
  const a0 = t * (working ? 1.6 : 0.35);
  for (let k = 0; k < 4; k++) {
    const a = a0 + k * Math.PI / 2;
    const ex = x + Math.cos(a) * 35;
    const ey = y + Math.sin(a) * 23; // squashed to sit on the slanted wall // squashed to sit on the slanted wall
    line(ctx, x, y, ex, ey, css([0.4, 0.27, 0.14]), 2.4);
    const nx = -Math.sin(a) * 7;
    const ny = Math.cos(a) * 4.2;
    poly(ctx, [[x + Math.cos(a) * 5, y + Math.sin(a) * 2.5], [ex, ey], [ex + nx, ey + ny],
      [x + Math.cos(a) * 7 + nx, y + Math.sin(a) * 4 + ny]], 'rgba(244,240,226,0.92)');
  }
  circle(ctx, x, y, 2.4, css([0.35, 0.24, 0.12]));
}

/** A wooden wheel in a mill race beside the wall; it turns while the miller works. */
function drawWheel(ctx, x, y, working, t) {
  ellipse(ctx, x, y + 9, 13, 5.5, 'rgb(72,138,166)');
  const turn = working ? t * 1.8 : 0;
  const rim = (r, color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.ellipse(x, y - 3, r * 0.68, r, 0, 0, Math.PI * 2);
    ctx.stroke();
  };
  for (let k = 0; k < 8; k++) {
    const a = turn + k * Math.PI / 4;
    const ex = x + Math.cos(a) * 9.5;
    const ey = y - 3 + Math.sin(a) * 14;
    line(ctx, x, y - 3, ex, ey, 'rgb(122,82,44)', 1.6);
    line(ctx, ex - 2.5, ey, ex + 2.5, ey, 'rgb(150,104,58)', 3);
  }
  rim(14, 'rgb(96,62,32)', 2.6);
  rim(9, 'rgb(96,62,32)', 1.4);
  circle(ctx, x, y - 3, 2.2, 'rgb(60,40,22)');
  // water over the foot of the wheel
  ellipse(ctx, x, y + 11, 11, 3.6, 'rgba(96,170,196,0.85)');
  if (working) for (let k = 0; k < 3; k++) circle(ctx, x - 7 + k * 7, y + 8 + Math.sin(t * 9 + k * 2) * 1.6, 1.3, 'rgba(255,255,255,0.8)');
}

function drawSmoke(ctx, x, y, t, seed, gust = 0) {
  for (let k = 0; k < 3; k++) {
    const p = (t * 0.32 + k / 3 + seed * 0.13) % 1;
    const px = x + Math.sin(p * 5 + k + seed) * 2.5 + p * 7 + p * p * gust * 26;
    const py = y - p * 26 + p * p * gust * 10;
    circle(ctx, px, py, 2 + p * 4.5, `rgba(236,236,240,${(1 - p) * 0.4})`);
  }
}

function drawSparks(ctx, x, y, t, seed, gust = 0) {
  for (let k = 0; k < 4; k++) {
    const p = (t * 0.72 + k * 0.25 + seed * 0.19) % 1;
    const px = x + Math.sin(p * 9 + k * 2.3 + seed) * 3.5 + p * 5 + p * p * gust * 18;
    const py = y - p * 19 + p * p * gust * 6;
    const a = Math.sin(p * Math.PI) * 0.85;
    circle(ctx, px, py, 1.15 - p * 0.4, k % 2 ? `rgba(255,205,85,${a.toFixed(2)})` : `rgba(255,125,40,${a.toFixed(2)})`);
  }
}

function drawSteam(ctx, x, y, t, seed, gust = 0) {
  for (let k = 0; k < 3; k++) {
    const p = (t * 0.44 + k / 3 + seed * 0.17) % 1;
    const px = x - 1.5 + Math.cos(p * 6 + k + seed) * 2 + p * 5 + p * p * gust * 20;
    const py = y - 2 - p * 17 + p * p * gust * 7;
    circle(ctx, px, py, 1.8 + p * 2.6, `rgba(255,248,236,${((1 - p) * 0.32).toFixed(2)})`);
  }
}

function drawSiteBuilder(ctx, x, y, id, t, way) {
  const p = swingPhase(id, t);
  const rawAngle = p < 0.72 ? 0.35 - (p / 0.72) * 2.5 : -2.15 + ((p - 0.72) / 0.28) * 2.5;
  const angle = way > 0 ? rawAngle : Math.PI - rawAngle;
  const lean = p < 0.72 ? -0.6 * (p / 0.72) : 1.1 * (1 - (p - 0.72) / 0.28);
  const bob = p < 0.25 ? 0.8 * (1 - p / 0.25) : 0;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(0.82, 0.82);

  // ground shadow
  ellipse(ctx, 0.5, 0.5, 5.2, 2.1, `rgba(${SHADE},0.35)`);

  // legs and boots
  const bootCol = css([0.26, 0.17, 0.1]);
  const pants = css([0.28, 0.25, 0.34]);
  const pantsDark = css([0.2, 0.18, 0.26]);
  for (const [lx, pCol] of [[-1.9 * way, pantsDark], [1.9 * way, pants]]) {
    line(ctx, lx, -7.2 + bob, lx, 0.2, INK, 4.2);
    line(ctx, lx, -7.2 + bob, lx, -0.3, pCol, 2.6);
    ellipse(ctx, lx + 0.6 * way, 0.1, 2.2, 1.3, INK);
    ellipse(ctx, lx + 0.6 * way, -0.2, 1.6, 0.9, bootCol);
  }

  // torso & carpenter's apron
  const bodyY = -12.0 + bob;
  const bx = lean * way;
  const shirt = [0.76, 0.68, 0.54];
  const tunicPts = [[bx - 4.0, bodyY - 5.0], [bx + 4.0, bodyY - 5.0], [bx + 4.7, bodyY + 4.0], [bx - 4.7, bodyY + 4.0]];
  poly(ctx, tunicPts, css(shirt));
  outline(ctx, tunicPts, INK, 1.3);

  const apron = [[bx - 3.2, bodyY - 2.6], [bx + 3.2, bodyY - 2.6], [bx + 4.0, bodyY + 5.0], [bx - 4.0, bodyY + 5.0]];
  poly(ctx, apron, css([0.56, 0.36, 0.18]));
  outline(ctx, apron, INK, 1.0);
  rect(ctx, bx - 3.3, bodyY - 2.9, 6.6, 1.0, css([0.38, 0.24, 0.11]));

  // head & carpenter's cap
  const headY = -20.5 + bob;
  const hx = bx + 0.4 * way;
  const skin = css([0.92, 0.74, 0.58]);
  const skinShade = css([0.82, 0.63, 0.48]);
  ellipse(ctx, hx, headY, 4.7, 4.9, INK);
  ellipse(ctx, hx, headY, 3.8, 4.0, skin);
  ellipse(ctx, hx - 0.8 * way, headY + 0.5, 2.9, 3.0, skinShade);
  ellipse(ctx, hx + 0.4 * way, headY - 0.3, 3.2, 3.4, skin);
  circle(ctx, hx + 1.8 * way, headY - 0.3, 0.7, INK);

  const cap = [[hx - 4.3, headY - 2.0], [hx - 3.5, headY - 5.4], [hx + 3.5, headY - 5.4], [hx + 4.3, headY - 2.0]];
  poly(ctx, cap, css([0.46, 0.32, 0.19]));
  outline(ctx, cap, INK, 1.0);
  ellipse(ctx, hx + 2.4 * way, headY - 2.1, 3.4, 1.2, INK);
  ellipse(ctx, hx + 2.4 * way, headY - 2.2, 2.8, 0.85, css([0.36, 0.24, 0.14]));

  // swinging arm & hammer
  const sx = bx + 3.2 * way;
  const sy = bodyY - 2.4;
  const handX = sx + Math.cos(angle) * 5.2;
  const handY = sy + Math.sin(angle) * 5.2;
  line(ctx, sx, sy, handX, handY, INK, 3.3);
  line(ctx, sx, sy, handX, handY, css(shirt), 1.9);
  circle(ctx, handX, handY, 1.2, INK);
  circle(ctx, handX, handY, 0.9, skin);

  const tipX = handX + Math.cos(angle) * 10.5;
  const tipY = handY + Math.sin(angle) * 10.5;
  line(ctx, handX, handY, tipX, tipY, INK, 3.4);
  line(ctx, handX, handY, tipX, tipY, css([0.56, 0.38, 0.18]), 1.9);

  const nx = -Math.sin(angle) * way;
  const ny = Math.cos(angle) * way;
  const at = (along, across) => [tipX + Math.cos(angle) * along + nx * across, tipY + Math.sin(angle) * along + ny * across];
  const head = [at(-1.8, -3.6), at(1.6, -3.6), at(1.6, 3.2), at(-1.8, 3.2)];
  poly(ctx, head, css([0.74, 0.77, 0.82]));
  outline(ctx, head, INK, 1.0);

  // tiny wood/dust sparks when the hammer strike lands
  if (p < 0.35) {
    const sp = p / 0.35;
    const strikeAngle = way > 0 ? 0.35 : Math.PI - 0.35;
    const ix = sx + Math.cos(strikeAngle) * 15.5;
    const iy = sy + Math.sin(strikeAngle) * 15.5;
    const alpha = (1 - sp).toFixed(2);
    for (let j = 0; j < 5; j++) {
      const dir = (hash01(id, j, 401) - 0.5) * 2.2 - 0.4 * way;
      const lift = (0.5 + hash01(id, j, 402) * 0.9) * 12;
      const px = ix + dir * 13 * sp;
      const py = iy - lift * Math.sin(sp * Math.PI) + sp * sp * 6;
      const col = j % 2 === 0 ? `rgba(244,206,132,${alpha})` : `rgba(232,224,205,${alpha})`;
      rect(ctx, px - 1.1, py - 1.1, 2.2, 2.2, col);
    }
  }

  ctx.restore();
}

function drawSite(ctx, x, y, b, st, t = 0) {
  const hw = st.hw;
  const hh = hw / 2;
  const frac = b.constructionFraction();
  softShadow(ctx, x + 3, y + 2, hw * 1.3, hh * 1.3, 0.3);
  const foundation = diamond(x, y, (hw / 32) * 1.1);
  poly(ctx, foundation, css([0.72, 0.6, 0.42]));
  outline(ctx, foundation, css([0.5, 0.38, 0.24]), 1.5);
  if (frac > 0.05) {
    const h = st.h * frac;
    const w = hw * 0.9;
    const v = hh * 0.9;
    const l = [x - w, y];
    const bt = [x, y + v];
    const r = [x + w, y];
    polyGrad(ctx, [l, bt, up(bt, h), up(l, h)], css(darken(st.wall, 0.15)), css(darken(st.wall, 0.3)));
    polyGrad(ctx, [bt, r, up(r, h), up(bt, h)], css(st.wall), css(darken(st.wall, 0.15)));
    poly(ctx, [up(l, h), [x, y - v - h], up(r, h), up(bt, h)], css(lighten(st.wall, 0.15)));
  }
  const post = css([0.45, 0.3, 0.16]);
  const corners = [[-hw, 0], [0, hh], [hw, 0], [0, -hh]];
  for (const [cx, cy] of corners) {
    line(ctx, x + cx * 0.9, y + cy * 0.9, x + cx * 0.9, y + cy * 0.9 - st.h - 4, post, 2);
  }
  // cross beams between the posts
  for (const [i, j] of [[0, 1], [1, 2]]) {
    line(ctx, x + corners[i][0] * 0.9, y + corners[i][1] * 0.9 - st.h * 0.6,
      x + corners[j][0] * 0.9, y + corners[j][1] * 0.9 - st.h * 0.6, post, 1.5);
  }
  let i = 0;
  for (const good in b.delivered) {
    for (let k = 0; k < Math.min(b.delivered[good], 4); k++) {
      drawGood(ctx, x - hw - 6, y + hh - i * 4, good);
      i++;
    }
  }
  if (b.materialsComplete()) {
    const spots = hw >= 24
      ? [[x + hw * 0.55, y + hh * 0.55 + 2, -1], [x - hw * 0.35, y + hh * 0.72 + 2, 1]]
      : [[x + hw * 0.52, y + hh * 0.58 + 2, -1]];
    for (let k = 0; k < spots.length; k++) {
      drawSiteBuilder(ctx, spots[k][0], spots[k][1], b.id + k, t, spots[k][2]);
    }
  }
  const bx = x - 18;
  const by = y - st.h - 14;
  rect(ctx, bx - 1, by - 1, 38, 7, 'rgba(0,0,0,0.6)');
  rect(ctx, bx, by, 36 * frac, 5, css([0.4, 0.85, 0.35]));
}

// --- Fields -----------------------------------------------------------------------
function fieldBody(c, state, variant, part) {
  const hw = 29;
  const hh = 14.5;
  const dia = [[0, -hh], [hw, 0], [0, hh], [-hw, 0]];
  if (part === 'soil') polyGrad(c, dia, 'rgb(134,98,60)', 'rgb(102,70,42)');
  // rows run parallel to the lower-left edge
  for (let k = 0; k < 7; k++) {
    const f = (k + 0.5) / 7;
    const p0 = [-hw * (1 - f), -hh * f];
    const p1 = [hw * f, hh * (1 - f)];
    if (part === 'soil') line(c, p0[0], p0[1], p1[0], p1[1], 'rgba(58,36,18,0.45)', 1.2);
    for (let n = 0; n < 6 && part === k % 2; n++) {
      const g = (n + 0.5) / 6 + (hash01(variant, k * 7 + n, 3) - 0.5) * 0.08;
      const px = p0[0] + (p1[0] - p0[0]) * g;
      const py = p0[1] + (p1[1] - p0[1]) * g;
      if (state === 1) {
        line(c, px, py, px - 1, py - 3.4, 'rgb(96,170,64)', 1.1);
        line(c, px, py, px + 1.2, py - 3, 'rgb(128,196,80)', 1.1);
      } else {
        line(c, px, py, px - 0.8, py - 7, 'rgb(190,150,56)', 1);
        ellipse(c, px - 0.8, py - 8, 1.3, 2.6, 'rgb(236,196,78)');
        line(c, px + 1.4, py, px + 2, py - 6, 'rgb(200,160,60)', 1);
        ellipse(c, px + 2, py - 7, 1.2, 2.3, 'rgb(244,206,92)');
      }
    }
  }
  if (part === 'soil') outline(c, dia, 'rgba(50,30,14,0.45)', 1);
}

export function drawField(ctx, x, y, state, cx, cy, time = 0) {
  const v = Math.floor(hash01(cx, cy, 12) * 3);
  const layer = (part) => sprite(`field${state}${v}${part}`, 31, 26, 17, (c) => fieldBody(c, state, v, part));
  stamp(ctx, layer('soil'), x, y);
  const gust = time ? gustAt(time, x) : 0;
  for (const rows of [0, 1]) {
    const push = gust * (state === 1 ? 1 : 2.6) * (0.7 + Math.sin(time * 7 + x * 0.05 + y * 0.08 + rows * 2.2));
    stamp(ctx, layer(rows), x + push, y);
  }
}

/** Three fish circling under spreading ripples; now and then one leaps. */
export function drawShoal(c, x, y, seed, time) {
  c.save();
  c.translate(x, y);
  c.scale(0.58, 0.58); // small against the coastline
  c.translate(-x, -y);
  const off = hash01(seed, 3, 150) * 100; // so no two shoals move together
  const t = time + off;
  // ripples that spread and fade
  c.lineWidth = 1;
  for (let k = 0; k < 2; k++) {
    const grow = (t * 0.35 + k * 0.5) % 1;
    c.strokeStyle = `rgba(255,255,255,${(0.35 * (1 - grow)).toFixed(3)})`;
    c.beginPath();
    c.ellipse(x, y, 8 + grow * 15, 4 + grow * 7, 0, 0, Math.PI * 2);
    c.stroke();
    // lightweight sine-animated shimmer dash on the ripple arc
    const a0 = Math.sin(t * 1.8 + k * 2.1) * 0.6 + k * Math.PI;
    c.strokeStyle = `rgba(225,248,255,${(0.45 * (1 - grow)).toFixed(3)})`;
    c.beginPath();
    c.ellipse(x, y, 8 + grow * 15, 4 + grow * 7, 0, a0, a0 + 0.55);
    c.stroke();
  }
  const way = hash01(seed, 4, 160) < 0.5 ? -1 : 1; // which way round they swim
  const cycle = 7; // seconds between leaps
  const leaper = Math.floor(t / cycle) % 3;
  const jump = (t % cycle) / 0.8; // under 1 while a fish is in the air
  for (let k = 0; k < 3; k++) {
    const a = way * t * (0.9 + k * 0.12) + k * 2.1;
    const fx = x + Math.cos(a) * (10 - k);
    let fy = y + Math.sin(a) * (5 - k * 0.6);
    const face = -Math.sin(a) * way >= 0 ? 1 : -1; // nose first
    const wag = Math.sin(t * 9 + k * 2) * 1.4;
    const up = k === leaper && jump < 1 ? Math.sin(jump * Math.PI) * 11 : 0;
    if (up > 0) ellipse(c, fx, fy, 4, 1.5, 'rgba(10,30,45,0.35)');
    fy -= up;
    ellipse(c, fx, fy, 5.6, 2.8, '#173a52');
    ellipse(c, fx, fy - 0.3, 4.6, 2, '#dfeaf2');
    poly(c, [[fx - face * 4, fy], [fx - face * 8.5, fy - 3 + wag], [fx - face * 8.5, fy + 3 + wag]], '#dfeaf2');
    circle(c, fx + face * 2.6, fy - 0.6, 0.8, '#173a52');
  }
  c.restore();
}

/**
 * A small boat on the water at (x, y): a dark hull, a bench and a sail. It rocks a little as
 * time goes by. `still` draws it without the rocking or the water around it (for icons and
 * the shipyard); `catch` heaps fish in it.
 */
export function drawBoat(c, x, y, time = 0, { still = false, catch: haul = 0, sail = true } = {}) {
  const rock = still ? 0 : Math.sin(time * 2.2 + x * 0.05) * 1.2;
  c.save();
  c.translate(x, y + rock * 0.4);
  if (!still) {
    // a little wake and shadow on the water
    ellipse(c, 0, 3.4, 17, 4.4, 'rgba(10,40,60,0.28)');
    c.strokeStyle = 'rgba(255,255,255,0.5)';
    c.lineWidth = 1;
    c.beginPath();
    c.ellipse(0, 3.2, 16 + Math.sin(time * 3) * 1.2, 4.2, 0, 0, Math.PI * 2);
    c.stroke();
  }
  c.rotate(rock * 0.02);
  // hull: a curved dark outside, a lighter inside rim
  poly(c, [[-15, -3], [-11, 4], [11, 4], [16, -4], [12, -2.4], [-11, -1.8]], 'rgb(96,58,30)');
  poly(c, [[-15, -3], [-11, -1.8], [12, -2.4], [16, -4], [0, -5.2]], 'rgb(176,126,74)');
  line(c, -11, 4, 11, 4, 'rgba(30,16,8,0.5)', 1);
  for (let k = 0; k < haul; k++) ellipse(c, -4 + k * 4.5, -3.4, 2.6, 1.2, k % 2 ? 'rgb(170,200,226)' : 'rgb(204,222,240)');
  if (sail) {
    line(c, 0, -3, 0, -21, 'rgb(84,54,30)', 1.6);
    poly(c, [[1, -20], [11, -6], [1, -6]], 'rgb(246,240,226)');
    poly(c, [[-1, -18], [-9, -7], [-1, -7]], 'rgb(226,218,200)');
  }
  c.restore();
}

/** The wandering trader's cart, with a bundle of what it brought, and the trader beside it with a lantern. */
export function drawTrader(c, x, y, time = 0, good = 'plank') {
  c.save();
  c.translate(x, y);
  c.scale(1.25, 1.25);
  softShadow(c, 0, 4, 22, 6, 0.3);
  drawCart(c, 0, 4, 1);
  // a striped cloth over the load, and the good itself on top
  poly(c, [[-12, -8], [10, -9], [12, -3], [-13, -2]], 'rgb(196,72,52)');
  for (let k = 0; k < 4; k++) line(c, -10 + k * 6, -8.4 + k * 0.2, -11 + k * 6, -2.4, 'rgba(255,240,210,0.8)', 1.6);
  c.save();
  c.translate(-1, -9);
  goodBody(c, good);
  c.restore();
  // the trader: a long coat, a wide hat, and a swinging lantern
  const bob = Math.sin(time * 3) * 0.8;
  poly(c, [[16, 5], [17, -9 + bob], [23, -9 + bob], [24, 5]], 'rgb(74,60,110)');
  circle(c, 20, -12 + bob, 3.4, 'rgb(232,194,156)');
  ellipse(c, 20, -14.2 + bob, 6.4, 1.8, 'rgb(40,28,22)');
  poly(c, [[16.6, -14.4 + bob], [20, -20 + bob], [23.4, -14.4 + bob]], 'rgb(52,38,30)');
  line(c, 24, -6 + bob, 28, -3 + Math.sin(time * 4) * 1.2, 'rgb(60,50,40)', 1.2);
  circle(c, 28.4, -1.4 + Math.sin(time * 4) * 1.2, 2.4, 'rgb(255,214,96)');
  c.restore();
}
