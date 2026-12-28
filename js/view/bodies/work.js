// Silhouettes for the mines, the metal and wood workshops, the stables and the yards.
// Nothing here imports from art.js, so art.js can import this file.
//
// BODIES[id](c, st)  the still picture, drawn at the ground point (0, 0), for a
//                    sprite. No soft shadows: the caller draws those first.
//                    `st` is the style after art.js's own scaling.
// STYLE_FIX[id]      raw STYLES values (before scaling) that describe the picture.
// MOVING[id](c, st, time, working = true, seed = 0, gust = 0)
//                    the live parts, at the same origin. Call it for stills too
//                    (time 0, working false): the horse and camel heads and the
//                    workshop gear are only drawn here. It draws the smoke,
//                    sparks and glow of these types itself.
// ANCHORS[id]        where each live part sits, from the ground point.

import { lit } from './lights.js';

const INK = 'rgba(34,22,14,0.9)';
const SHADE = [0.08, 0.05, 0.1];
const TAU = Math.PI * 2;
const BASE = -3; // top of the stone plinth, as LIFT in art.js

function css(c, a = 1) {
  return `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
}
const darken = (c, a) => c.map(v => v * (1 - a));
const lighten = (c, a) => c.map(v => v + (1 - v) * a);
const up = (p, h) => [p[0], p[1] - h];
const lerpPt = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const move = (p, d) => [p[0] + d[0], p[1] + d[1]];

function path(c, pts) {
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
}
function poly(c, pts, color) {
  path(c, pts);
  c.closePath();
  c.fillStyle = color;
  c.fill();
}
function outline(c, pts, color = INK, width = 1.1) {
  path(c, pts);
  c.closePath();
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineJoin = 'round';
  c.stroke();
}
function shape(c, pts, color, width = 1.1) {
  poly(c, pts, color);
  outline(c, pts, INK, width);
}
function line(c, x1, y1, x2, y2, color, width = 1) {
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.stroke();
}
function ellipse(c, x, y, rx, ry, color, rot = 0) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, rot, 0, TAU);
  c.fillStyle = color;
  c.fill();
}
const circle = (c, x, y, r, color) => ellipse(c, x, y, r, r, color);
function ring(c, x, y, r, color, width) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
/** An outlined timber: a dark stroke with a lighter one on top. */
function beam(c, a, b, width, color = 'rgb(128,86,46)') {
  line(c, a[0], a[1], b[0], b[1], INK, width + 1.8);
  line(c, a[0], a[1], b[0], b[1], color, width);
}

function smoke(c, x, y, t, seed, gust, heavy) {
  const n = heavy ? 5 : 3;
  for (let k = 0; k < n; k++) {
    const p = (t * 0.32 + k / n + seed * 0.13) % 1;
    circle(c, x + gust * p * 22 + Math.sin(p * 5 + seed) * 2.5, y - p * 26,
      2 + p * (heavy ? 6 : 4.5), heavy ? `rgba(120,116,118,${(1 - p) * 0.55})` : `rgba(236,236,240,${(1 - p) * 0.4})`);
  }
}
function sparks(c, x, y, t, seed) {
  for (let k = 0; k < 4; k++) {
    const p = (t * 0.72 + k * 0.25 + seed * 0.19) % 1;
    const sx = x + Math.sin(k * 2.4 + seed) * p * 12;
    const sy = y - p * 19 + p * p * 8;
    circle(c, sx, sy, 1.5 * (1 - p) + 0.4, p < 0.45 ? 'rgb(255,205,85)' : 'rgb(255,125,40)');
  }
}
function glow(c, x, y, r, a) {
  circle(c, x, y, r, `rgba(255,140,40,${a * 0.35})`);
  circle(c, x, y, r * 0.6, `rgba(255,190,70,${a * 0.5})`);
}

/** The stone footing under a building, on the usual diamond. */
function plinth(c, hw) {
  const k = 1.05, hh = hw / 2;
  const l = [-hw * k, 0], b = [0, hh * k], r = [hw * k, 0], t = [0, -hh * k];
  shape(c, [l, b, up(b, 3), up(l, 3)], 'rgb(108,104,98)');
  shape(c, [b, r, up(r, 3), up(b, 3)], 'rgb(146,142,134)');
  shape(c, [up(l, 3), up(b, 3), up(r, 3), up(t, 3)], 'rgb(168,152,122)', 0.8);
}

/**
 * The corners of an iso box whose nearest corner is B: the left face runs `a`
 * back to the left, the right face runs `b` back to the right.
 */
function corners(bx, by, a, b) {
  const B = [bx, by];
  const L = [bx - a, by - a / 2];
  const R = [bx + b, by - b / 2];
  const T = [bx - a + b, by - a / 2 - b / 2];
  return { L, B, R, T };
}
function walls(c, { L, B, R }, h, wall, courses = 0) {
  shape(c, [L, B, up(B, h), up(L, h)], css(darken(wall, 0.26)));
  shape(c, [B, R, up(R, h), up(B, h)], css(wall));
  for (let k = 1; k < courses; k++) {
    const v = h * k / courses;
    line(c, L[0], L[1] - v, B[0], B[1] - v, 'rgba(30,20,14,0.3)', 0.8);
    line(c, B[0], B[1] - v, R[0], R[1] - v, 'rgba(30,20,14,0.25)', 0.8);
  }
}
/** A point on the wall from p0 to p1: u along it, v up it. */
const on = (p0, p1, u, v) => up(lerpPt(p0, p1, u), v);
const quad = (p0, p1, u0, u1, v0, v1) =>
  [on(p0, p1, u0, v0), on(p0, p1, u1, v0), on(p0, p1, u1, v1), on(p0, p1, u0, v1)];
function arch(p0, p1, u0, u1, h) {
  const um = (u0 + u1) / 2, q = (u1 - u0) * 0.17;
  return [on(p0, p1, u0, 0), on(p0, p1, u1, 0), on(p0, p1, u1, h * 0.65), on(p0, p1, um + q, h * 0.93),
    on(p0, p1, um, h), on(p0, p1, um - q, h * 0.93), on(p0, p1, u0, h * 0.65)];
}
function door(c, p0, p1, u0, u1, h) {
  shape(c, quad(p0, p1, u0, u1, 0, h), 'rgb(92,58,32)', 1.6);
  const a = on(p0, p1, (u0 + u1) / 2, 0), b = on(p0, p1, (u0 + u1) / 2, h);
  line(c, a[0], a[1], b[0], b[1], 'rgba(20,10,4,0.6)', 1);
  const k = on(p0, p1, u0 + (u1 - u0) * 0.75, h * 0.45);
  circle(c, k[0], k[1], 1, 'rgb(235,205,115)');
}
function windowAt(c, p0, p1, u0, u1, v0, v1) {
  shape(c, quad(p0, p1, u0, u1, v0, v1), 'rgb(252,222,128)', 1.2);
  const [mx, my] = on(p0, p1, (u0 + u1) / 2, (v0 + v1) / 2);
  lit(mx, my);
}
/** A pitched roof on a box, ridge running along the right face. */
function gable(c, { L, B, R, T }, h, rise, roof, wall) {
  const G1 = up(lerpPt(L, B, 0.5), h + rise);
  const G2 = up(lerpPt(T, R, 0.5), h + rise);
  const e = (p, q) => up([p[0] + (p[0] - q[0]) * 0.1, p[1] + (p[1] - q[1]) * 0.1], h - 1);
  shape(c, [e(L, B), e(T, R), G2, G1], css(darken(roof, 0.28)));
  shape(c, [up(L, h), up(B, h), G1], css(darken(wall, 0.2)));
  const fb = e(B, L), fr = e(R, T);
  shape(c, [fb, fr, G2, G1], css(roof), 1.3);
  for (const u of [0.3, 0.55, 0.8]) {
    const a = lerpPt(fb, G1, u), b = lerpPt(fr, G2, u);
    line(c, a[0], a[1], b[0], b[1], css(darken(roof, 0.4), 0.7), 1);
  }
  line(c, G1[0], G1[1], G2[0], G2[1], css(lighten(roof, 0.35)), 2.4);
  line(c, e(L, B)[0], e(L, B)[1], G1[0], G1[1], INK, 1.6);
}

// ---------------------------------------------------------------- the mines

/** A rock face with a few facets, lit from the left. */
function rock(c, pts, ridge, color) {
  shape(c, pts, css(color), 1.4);
  const foot = [2, 6];
  poly(c, [...ridge, foot], css(darken(color, 0.18)));
  poly(c, [ridge[ridge.length - 1], pts[pts.length - 1], foot], css(darken(color, 0.3)));
  poly(c, [pts[1], pts[2], ridge[0]], css(lighten(color, 0.16)));
  for (const p of ridge) line(c, p[0], p[1], foot[0], foot[1], 'rgba(30,20,14,0.3)', 0.9);
  outline(c, pts, INK, 1.4);
}
/** The opening people walk into, lower right, with a plain timber frame. */
function mouth(c, thick = 2.6, wood = 'rgb(128,86,46)') {
  shape(c, [[4, 6], [4, -9], [9, -14], [17, -14], [19, -8], [19, 1]], 'rgb(20,14,14)', 1.4);
  beam(c, [4, 6], [4, -11], thick, wood);
  beam(c, [19, 1], [19, -13], thick, wood);
  beam(c, [3, -11], [20, -13], thick + 0.6, wood);
}
function heap(c, x, y, w, h, color) {
  shape(c, [[x - w, y], [x - w * 0.55, y - h * 0.6], [x - w * 0.1, y - h], [x + w * 0.45, y - h * 0.55],
    [x + w, y - 1], [x + w * 0.4, y + 3], [x - w * 0.4, y + 3]], css(color), 1.2);
  poly(c, [[x - w, y], [x - w * 0.55, y - h * 0.6], [x - w * 0.1, y - h], [x - w * 0.15, y]], css(lighten(color, 0.16)));
  for (const [dx, dy] of [[-0.45, 0.15], [0.1, 0.45], [0.4, 0.12], [-0.05, 0.72], [-0.65, 0.05]]) {
    circle(c, x + dx * w, y - dy * h, 1.3, css(darken(color, 0.4)));
  }
}

function coalMine(c) {
  rock(c, [[-23, 2], [-22, -15], [-13, -26], [-3, -23], [7, -33], [17, -24], [24, -10], [23, 3], [10, 8], [-9, 8]],
    [[-13, -26], [-3, -23], [7, -33], [17, -24]], [0.46, 0.42, 0.38]);
  mouth(c);
  // headframe: the wheel's rim is still, its spokes turn
  beam(c, [-22, 3], [-10, -48], 3.2);
  beam(c, [1, -4], [-7, -48], 3.2);
  beam(c, [-19, -10], [0, -14], 1.8);
  beam(c, [-15, -27], [-2, -30], 1.8);
  beam(c, [-19, -10], [-2, -30], 1.2);
  line(c, -18.5, -48, -15, -2, 'rgb(36,30,28)', 1);
  ring(c, -9, -49, 9.5, INK, 4.2);
  ring(c, -9, -49, 9.5, 'rgb(150,108,62)', 2.2);
  heap(c, -17, 9, 14, 17, [0.16, 0.15, 0.17]);
}

function ironMine(c) {
  rock(c, [[-23, 2], [-21, -20], [-12, -29], [-2, -36], [6, -25], [15, -27], [23, -12], [23, 3], [10, 8], [-9, 8]],
    [[-12, -29], [-2, -36], [6, -25], [15, -27]], [0.54, 0.46, 0.4]);
  mouth(c);
  heap(c, 23, 6, 12, 20, [0.64, 0.27, 0.17]);
  // rails running out to the lower left; the cart rides on them
  for (const d of [-3, 3]) {
    line(c, 9 + d, 3 + d * 0.5, -26 + d, 17 + d * 0.5, INK, 2.2);
    line(c, 9 + d, 3 + d * 0.5, -26 + d, 17 + d * 0.5, 'rgb(150,152,160)', 0.9);
  }
}

function copperMine(c) {
  rock(c, [[-24, 2], [-20, -13], [-21, -25], [-9, -33], [1, -27], [11, -30], [19, -17], [21, 3], [10, 8], [-9, 8]],
    [[-9, -33], [1, -27], [11, -30]], [0.56, 0.48, 0.38]);
  for (const [a, b, d, e] of [[-19, -20, -8, -12], [-8, -12, -4, -1], [-9, -30, 0, -20], [6, -26, 15, -17], [-21, -6, -12, 3]]) {
    line(c, a, b, d, e, 'rgb(58,150,122)', 3);
    line(c, a, b - 1, d, e - 1, 'rgb(128,208,176)', 1);
  }
  mouth(c);
  // wooden hoist: mast, long jib and counter-brace over the heap
  beam(c, [-20, 6], [-20, -46], 4);
  beam(c, [-28, 4], [-20, -26], 2.4);
  beam(c, [-26, -44], [6, -52], 3.4);
  beam(c, [-20, -30], [-6, -48], 2.2);
  circle(c, 4, -51.5, 2.4, 'rgb(64,60,64)');
  heap(c, -14, 10, 12, 11, [0.38, 0.56, 0.45]);
}

function goldMine(c) {
  rock(c, [[-23, 2], [-19, -19], [-8, -23], [0, -34], [12, -36], [21, -24], [25, -6], [23, 3], [10, 8], [-9, 8]],
    [[-8, -23], [0, -34], [12, -36], [21, -24]], [0.6, 0.52, 0.38]);
  for (const [x, y] of [[-10, -17], [2, -28], [15, -29], [22, -12]]) {
    poly(c, [[x - 2.4, y], [x, y - 2.4], [x + 2.6, y], [x, y + 2]], 'rgb(246,204,64)');
  }
  mouth(c, 5.2, 'rgb(150,96,44)');
  beam(c, [-1, -19], [25, -23], 4.6, 'rgb(150,96,44)');
  beam(c, [3, -13], [2, -20], 3, 'rgb(150,96,44)');
  beam(c, [20, -15], [21, -22], 3, 'rgb(150,96,44)');
  // lantern
  line(c, 11.5, -14, 11.5, -9, INK, 1);
  shape(c, [[9, -9], [14, -9], [13, -3], [10, -3]], 'rgb(255,216,100)', 1.2);
  // sluice box on trestles, high at the back and low at the front
  for (const [x, y, gy] of [[-23, -16, 6], [-12, -7, 11]]) {
    beam(c, [x - 4, gy], [x, y], 1.8);
    beam(c, [x + 4, gy], [x, y], 1.8);
  }
  shape(c, [[-30, -25], [-1, -2], [-1, 6], [-30, -17]], 'rgb(132,90,48)', 1.4);
  shape(c, [[-30, -25], [-25, -28], [4, -5], [-1, -2]], 'rgb(98,162,200)', 1.4);
  line(c, -30, -21, -1, 2, 'rgba(40,24,12,0.6)', 1);
  ellipse(c, 2, 8, 9, 4, 'rgb(92,156,196)');
}

// ---------------------------------------------------------------- the metal works

/** A tall bottle kiln and no house at all. */
function smelter(c, st) {
  plinth(c, st.hw);
  const clay = [0.7, 0.42, 0.3];
  const body = [[-19, 1], [-20, -14], [-18, -27], [-10, -40], [-7, -46], [-7.5, -61], [7.5, -61], [7, -46],
    [10, -40], [18, -27], [20, -14], [19, 1], [10, 8], [0, 10], [-10, 8]];
  shape(c, body, css(clay), 1.5);
  poly(c, [[6, -46], [10, -40], [18, -27], [20, -14], [19, 1], [10, 8], [7, -12], [8, -28], [4, -44]], css(darken(clay, 0.24)));
  poly(c, [[-19, -3], [-18, -25], [-10, -39], [-6, -45], [-6, -58], [-4, -58], [-4, -44], [-13, -27], [-14, -2]], css(lighten(clay, 0.18)));
  // iron bands and the rim of the neck
  for (const [y, w] of [[-12, 20], [-30, 16], [-46, 7.4]]) {
    c.beginPath();
    c.moveTo(-w, y);
    c.quadraticCurveTo(0, y + w * 0.4, w, y);
    c.strokeStyle = 'rgb(66,58,62)';
    c.lineWidth = 2.4;
    c.stroke();
  }
  shape(c, [[-9, -64], [9, -64], [8.5, -59], [-8.5, -59]], 'rgb(92,82,80)', 1.3);
  ellipse(c, 0, -64, 7.4, 2, 'rgb(30,20,20)');
  outline(c, body, INK, 1.5);
  // glowing arch at the foot
  const hole = [[2, 9], [2, -5], [5, -11], [10, -13], [15, -10], [17, -4], [17, 2]];
  shape(c, hole, 'rgb(48,20,12)', 1);
  poly(c, [[5, 8], [5, -3], [10, -8], [14, -4], [14, 3]], 'rgb(255,146,40)');
  poly(c, [[7, 7], [8, 0], [10, -3], [12, 1], [12, 4]], 'rgb(255,232,140)');
  outline(c, hole, 'rgb(84,62,54)', 2.6);
}

/** Open-front forge: a half roof over the back and a big anvil out front. */
function toolsmith(c, st) {
  plinth(c, st.hw);
  const { L, B, R, T } = corners(0, 10, 22, 22);
  const wall = [0.9, 0.83, 0.7], roof = [0.34, 0.46, 0.62];
  // back walls only
  shape(c, [L, T, up(T, 24), up(L, 24)], css(wall));
  shape(c, [T, R, up(R, 24), up(T, 24)], css(darken(wall, 0.24)));
  // the hearth in the back corner
  shape(c, [[-3, -10], [-3, -17], [6, -21], [15, -17], [15, -10], [6, -6]], 'rgb(120,104,96)');
  ellipse(c, 6, -17, 6, 2.6, 'rgb(255,146,40)');
  ellipse(c, 6, -17.4, 3, 1.4, 'rgb(255,232,140)');
  // chimney, then the half roof on two posts
  shape(c, [[5, -38], [11, -35], [11, -57], [5, -60]], 'rgb(124,100,92)');
  shape(c, [[11, -35], [17, -38], [17, -60], [11, -57]], 'rgb(160,134,122)');
  shape(c, [[4, -60], [11, -56], [18, -60], [11, -64]], 'rgb(74,64,62)');
  const f0 = up(lerpPt(L, B, 0.5), 28), f1 = up(lerpPt(T, R, 0.5), 28);
  beam(c, lerpPt(L, B, 0.5), f0, 3);
  beam(c, lerpPt(T, R, 0.5), f1, 3);
  const e0 = up(L, 24), e1 = up(T, 24);
  const top0 = up(lerpPt(L, T, 0.12), 40), top1 = up(lerpPt(L, T, 0.88), 40);
  shape(c, [e0, e1, top1, top0], css(darken(roof, 0.25)));
  shape(c, [f0, f1, top1, top0], css(roof), 1.4);
  for (const u of [0.33, 0.66]) {
    const a = lerpPt(f0, top0, u), b = lerpPt(f1, top1, u);
    line(c, a[0], a[1], b[0], b[1], css(darken(roof, 0.4), 0.7), 1);
  }
  // the block and the anvil
  shape(c, [[-17, 1], [-17, 9], [-10, 12.5], [-3, 9], [-3, 1]], 'rgb(124,82,44)', 1.4);
  ellipse(c, -10, 1, 7, 3, 'rgb(212,170,112)');
  shape(c, [[-27, -15], [-18, -17], [3, -17], [3, -11], [-4, -10], [-6, -5], [-3, -1], [-3, 2], [-17, 2], [-17, -1],
    [-14, -5], [-16, -10], [-21, -11]], 'rgb(72,76,88)', 1.6);
  line(c, -23, -15, 2, -16, 'rgb(186,192,206)', 1.6);
}

/** Stone forge with a heavy square stack and the swords board over its door. */
function weaponsmith(c, st) {
  plinth(c, st.hw);
  const stone = [0.6, 0.58, 0.6];
  const k = corners(2, 11, 24, 22);
  walls(c, k, 22, stone, 4);
  const top = [up(k.L, 22), up(k.B, 22), up(k.R, 22), up(k.T, 22)];
  shape(c, top, 'rgb(86,90,116)', 1.3);
  // square stack rising from the back left
  const s = corners(-11, -18, 8, 8);
  walls(c, s, 36, [0.56, 0.53, 0.55], 6);
  const cap = corners(-11, -52, 10, 10);
  walls(c, cap, 5, [0.44, 0.42, 0.46]);
  shape(c, [up(cap.L, 5), up(cap.B, 5), up(cap.R, 5), up(cap.T, 5)], 'rgb(38,30,32)');
  // forge mouth in the left wall
  shape(c, arch(k.L, k.B, 0.3, 0.75, 15), 'rgb(48,20,12)', 2);
  const m = on(k.L, k.B, 0.52, 4);
  ellipse(c, m[0], m[1], 4.6, 2.8, 'rgb(255,150,40)');
  ellipse(c, m[0], m[1] + 0.4, 2.4, 1.5, 'rgb(255,234,150)');
  door(c, k.B, k.R, 0.3, 0.68, 17);
  // the board stands up past the roof line
  shape(c, [[0, -19], [24, -31], [24, -48], [12, -50], [0, -36]], 'rgb(120,54,44)', 1.8);
  for (const [a, b] of [[[4, -23], [21, -46]], [[20, -31], [5, -37]]]) {
    beam(c, a, b, 2.4, 'rgb(220,226,236)');
    const g = lerpPt(a, b, 0.22), dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy);
    beam(c, [g[0] - dy / n * 4, g[1] + dx / n * 4], [g[0] + dy / n * 4, g[1] - dx / n * 4], 1.8, 'rgb(236,196,84)');
  }
}

// ---------------------------------------------------------------- workshop

function workshop(c, st) {
  plinth(c, st.hw);
  const wall = [0.95, 0.9, 0.78], roof = [0.76, 0.34, 0.22];
  const k = corners(6, 14, 34, 28);
  const h = 22, rise = 17, deep = [28, -14];
  walls(c, k, h, wall);
  // sawtooth roof: three ridges, each with a glazed upright face
  for (let i = 0; i < 3; i++) {
    const a = up(lerpPt(k.L, k.B, i / 3), h), b = up(lerpPt(k.L, k.B, (i + 1) / 3), h), peak = up(b, rise);
    shape(c, [a, b, peak], css(darken(wall, 0.2)));
    shape(c, [a, peak, move(peak, deep), move(a, deep)], css(roof), 1.3);
    const glass = [b, move(b, deep), move(peak, deep), peak];
    shape(c, glass, 'rgb(150,196,220)', 1.3);
    for (const u of [0.25, 0.5, 0.75]) {
      const p = lerpPt(b, move(b, deep), u);
      line(c, p[0], p[1], p[0], p[1] - rise, 'rgb(74,50,34)', 1.2);
    }
    line(c, a[0], a[1], peak[0], peak[1], INK, 1.8);
  }
  for (const u of [0.28, 0.66]) windowAt(c, k.L, k.B, u, u + 0.16, 8, 17);
  // big double doors
  door(c, k.B, k.R, 0.18, 0.78, 19);
  for (const [u0, u1] of [[0.2, 0.46], [0.76, 0.5]]) {
    const a = on(k.B, k.R, u0, 2), b = on(k.B, k.R, u1, 17);
    line(c, a[0], a[1], b[0], b[1], 'rgb(176,126,70)', 1.6);
  }
}

// ---------------------------------------------------------------- stables

const STALLS = [0.08, 0.39, 0.7];
const horseStall = () => corners(-12, 13, 22, 40);

function horseStable(c, st) {
  plinth(c, st.hw);
  const wall = [0.92, 0.86, 0.74], roof = [0.68, 0.32, 0.22];
  const k = horseStall();
  walls(c, k, 21, wall);
  gable(c, k, 21, 17, roof, wall);
  // hayloft doors in the gable end, under a hoist beam
  const g = up(lerpPt(k.L, k.B, 0.5), 25);
  shape(c, [[g[0] - 4, g[1] - 2], [g[0] + 4, g[1] + 2], [g[0] + 4, g[1] - 6], [g[0] - 4, g[1] - 10]], 'rgb(96,60,32)');
  beam(c, [g[0], g[1] - 9], [g[0] - 10, g[1] - 14], 2.4);
  for (const u of STALLS) {
    shape(c, quad(k.B, k.R, u, u + 0.23, 0, 18), 'rgb(34,22,18)', 1.8);
    const half = quad(k.B, k.R, u, u + 0.23, 0, 8);
    shape(c, half, 'rgb(128,82,44)', 1.4);
    line(c, half[0][0], half[0][1], half[2][0], half[2][1], 'rgb(206,170,116)', 1.2);
    line(c, half[1][0], half[1][1], half[3][0], half[3][1], 'rgb(206,170,116)', 1.2);
  }
}

const camelHall = () => corners(-10, 13, 22, 40);

function camelStable(c, st) {
  plinth(c, st.hw);
  const adobe = [0.9, 0.76, 0.54];
  const k = camelHall();
  walls(c, k, 28, adobe);
  shape(c, [up(k.L, 28), up(k.B, 28), up(k.R, 28), up(k.T, 28)], css(darken(adobe, 0.12)), 1.3);
  // a low smooth parapet, back edges first
  for (const [p0, p1] of [[k.L, k.T], [k.T, k.R], [k.L, k.B], [k.B, k.R]]) {
    shape(c, quad(p0, p1, 0, 1, 28, 32), css(lighten(adobe, 0.12)), 1.1);
  }
  for (const u of [0.15, 0.38, 0.62, 0.85]) {
    const p = on(k.B, k.R, u, 24);
    beam(c, p, [p[0] + 3.5, p[1] + 2], 1.8);
  }
  for (const u of STALLS) shape(c, arch(k.B, k.R, u, u + 0.23, 21), 'rgb(56,32,22)', 2);
  // striped shade cloth on two poles off the left end
  const a0 = up(k.L, 22), a1 = up(k.B, 22);
  const b0 = [a0[0] - 14, a0[1] + 9], b1 = [a1[0] - 12, a1[1] + 9];
  beam(c, [b0[0], b0[1] + 17], b0, 2);
  beam(c, [b1[0], b1[1] + 15], b1, 2);
  for (let i = 0; i < 4; i++) {
    shape(c, [lerpPt(a0, a1, i / 4), lerpPt(a0, a1, (i + 1) / 4), lerpPt(b0, b1, (i + 1) / 4), lerpPt(b0, b1, i / 4)],
      i % 2 ? 'rgb(246,236,212)' : 'rgb(186,72,48)', 1);
  }
}

/** Neck and head looking out of a stall; (x, y) is where the neck starts. */
function horseHead(c, x, y, nod) {
  const hx = x + 6, hy = y - 7 + nod;
  beam(c, [x, y], [hx - 1.5, hy], 5.5, 'rgb(144,86,44)');
  line(c, x - 2, y - 1.5, hx - 3, hy - 2.5, 'rgb(58,34,20)', 2.2);
  shape(c, [[hx - 3, hy - 3], [hx - 2.4, hy - 7.5], [hx, hy - 3.6]], 'rgb(144,86,44)', 0.9);
  ellipse(c, hx + 1, hy + 0.6, 5.4, 3.6, INK, 0.5);
  ellipse(c, hx + 1, hy + 0.6, 4.6, 2.8, 'rgb(172,110,60)', 0.5);
  circle(c, hx, hy - 0.6, 0.9, 'rgb(24,14,10)');
}
function camelHead(c, x, y, nod) {
  const hx = x + 6, hy = y - 11 + nod;
  c.lineCap = 'round';
  for (const [col, w] of [[INK, 6], ['rgb(206,166,102)', 4.2]]) {
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + 8, y - 1, hx - 1, hy);
    c.strokeStyle = col;
    c.lineWidth = w;
    c.stroke();
  }
  ellipse(c, hx + 1.6, hy - 0.4, 5, 3.3, INK, 0.3);
  ellipse(c, hx + 1.6, hy - 0.4, 4.2, 2.6, 'rgb(228,194,132)', 0.3);
  circle(c, hx - 1.4, hy - 3, 1.4, 'rgb(142,102,56)');
  circle(c, hx + 1, hy - 1.2, 0.8, 'rgb(24,14,10)');
}

// ---------------------------------------------------------------- yards

const BIG_WHEEL = [-21, -6, 15];

function carriageWorks(c, st) {
  plinth(c, st.hw);
  const roof = [0.32, 0.46, 0.64], wall = [0.93, 0.87, 0.75];
  const k = corners(-6, 14, 20, 36);
  // open shed: two back walls, three front posts, two bays
  shape(c, [k.L, k.T, up(k.T, 26), up(k.L, 26)], css(darken(wall, 0.3)));
  shape(c, [k.T, k.R, up(k.R, 26), up(k.T, 26)], css(darken(wall, 0.14)));
  // half-built carriage in the right bay: frame, door hole and one wheel
  shape(c, [[2, -6], [1, -17], [7, -21], [7, -24], [17, -29], [22, -22], [21, -14], [14, -11]], 'rgb(158,50,44)', 1.4);
  shape(c, [[8, -12], [8, -21], [14, -24], [14, -15]], 'rgb(46,24,20)', 1);
  beam(c, [17, -29], [20, -34], 1.4, 'rgb(212,170,112)');
  beam(c, [3, -7], [-9, -1], 2);
  ring(c, 17, -9, 6.5, INK, 3.4);
  ring(c, 17, -9, 6.5, 'rgb(202,150,80)', 1.6);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI / 3;
    line(c, 17 - Math.cos(a) * 6, -9 - Math.sin(a) * 6, 17 + Math.cos(a) * 6, -9 + Math.sin(a) * 6, 'rgb(128,86,46)', 1.2);
  }
  for (const u of [0, 0.5, 1]) beam(c, lerpPt(k.B, k.R, u), on(k.B, k.R, u, 26), 3.2);
  beam(c, k.L, up(k.L, 26), 3.2);
  gable(c, k, 26, 14, roof, wall);
  // the great wheel leaning on the shed; its spokes spin
  const [x, y, r] = BIG_WHEEL;
  ring(c, x, y, r, INK, 6);
  ring(c, x, y, r, 'rgb(190,132,66)', 3.6);
  ring(c, x, y, r + 1, 'rgb(84,82,90)', 1.2);
}

function shipyard(c, st) {
  plinth(c, st.hw);
  // small hut at the back right
  const k = corners(17, -3, 13, 13);
  const wall = [0.82, 0.74, 0.6];
  walls(c, k, 17, wall, 3);
  door(c, k.B, k.R, 0.3, 0.75, 12);
  gable(c, k, 17, 11, [0.28, 0.46, 0.66], wall);
  // slipway running down to the front
  shape(c, [[-33, -7], [-24, -12], [22, 11], [13, 17]], 'rgb(150,112,70)', 1.2);
  for (let i = 1; i < 6; i++) {
    const a = lerpPt([-33, -7], [13, 17], i / 6), b = lerpPt([-24, -12], [22, 11], i / 6);
    line(c, a[0], a[1], b[0], b[1], 'rgba(60,38,20,0.7)', 1.6);
  }
  // hull in frame: keel, stem, stern and open ribs
  const stern = [-30, -12], stem = [12, 9];
  const rib = (u, tall, side) => {
    const p = lerpPt(stern, stem, u);
    c.beginPath();
    c.moveTo(p[0], p[1]);
    c.quadraticCurveTo(p[0] + side * 13, p[1] - 2, p[0] + side * 9, p[1] - tall);
    c.lineCap = 'round';
    c.strokeStyle = INK;
    c.lineWidth = 4.2;
    c.stroke();
    c.strokeStyle = side > 0 ? 'rgb(150,100,52)' : 'rgb(196,140,76)';
    c.lineWidth = 2.4;
    c.stroke();
  };
  const tall = [20, 23, 25, 23, 19];
  tall.forEach((t, i) => rib(0.14 + i * 0.18, t, 1));
  tall.forEach((t, i) => rib(0.14 + i * 0.18, t, -1));
  beam(c, stern, stem, 4, 'rgb(128,82,42)');
  beam(c, stern, [-37, -38], 4, 'rgb(128,82,42)');
  beam(c, stem, [21, -20], 4, 'rgb(128,82,42)');
  // gunwale and the planking done so far
  beam(c, [-37, -38], [-14, -26], 2.6, 'rgb(196,140,76)');
  beam(c, [-14, -26], [13, -16], 2.6, 'rgb(196,140,76)');
  shape(c, [[-30, -12], [12, 9], [14, 1], [-33, -22]], 'rgb(162,108,58)', 1.3);
  line(c, -31.5, -17, 13, 5, 'rgba(50,28,12,0.7)', 1);
  // scaffold in front of the hull
  for (const x of [-22, -4]) beam(c, [x, x * 0.5 + 12], [x, x * 0.5 - 18], 2);
  beam(c, [-25, -13], [-1, -1], 2.6, 'rgb(212,170,112)');
}

export const BODIES = {
  coal_mine: coalMine,
  iron_mine: ironMine,
  copper_mine: copperMine,
  gold_mine: goldMine,
  smelter,
  toolsmith,
  weaponsmith,
  workshop,
  horse_stable: horseStable,
  camel_stable: camelStable,
  carriage_works: carriageWorks,
  shipyard,
};

// Raw values; art.js multiplies hw by 1.15, h by 1.6 and roof by 1.35.
export const STYLE_FIX = {
  coal_mine: { hw: 22, h: 26, roof: 9 },
  iron_mine: { hw: 22, h: 16, roof: 8 },
  copper_mine: { hw: 23, h: 24, roof: 9 },
  gold_mine: { hw: 23, h: 17, roof: 7 },
  smelter: { hw: 20, h: 31, roof: 8 },
  toolsmith: { hw: 23, h: 19, roof: 18 },
  weaponsmith: { hw: 23, h: 21, roof: 14 },
  workshop: { hw: 29, h: 14, roof: 13 },
  horse_stable: { hw: 29, h: 13, roof: 13 },
  camel_stable: { hw: 29, h: 18, roof: 5 },
  carriage_works: { hw: 29, h: 17, roof: 11 },
  shipyard: { hw: 29, h: 14, roof: 10 },
};

export const ANCHORS = {
  coal_mine: { wheel: [-9, -49] },
  iron_mine: { cartFrom: [-2, 7], cartTo: [-20, 14] },
  copper_mine: { rope: [4, -50], bucketY: [-38, -12] },
  gold_mine: { waterFrom: [-27, -26], waterTo: [1, -4], glints: [[-10, -17], [15, -29]] },
  smelter: { glow: [10, -2], smoke: [0, -66] },
  toolsmith: { sparks: [-9, -18], smoke: [11, -63] },
  weaponsmith: { glow: [-10, 0], sparks: [-10, -3], smoke: [-11, -60] },
  workshop: { gear: [-28, -12], smoke: [26, -42] },
  horse_stable: { necks: stallNecks(horseStall(), 7) },
  camel_stable: { necks: stallNecks(camelHall(), 6) },
  carriage_works: { wheel: [BIG_WHEEL[0], BIG_WHEEL[1]] },
  shipyard: { sparks: [-13, -20] },
};

function stallNecks(k, v) {
  return STALLS.map(u => on(k.B, k.R, u + 0.08, v));
}

function spokes(c, x, y, r, n, angle, color, width) {
  for (let i = 0; i < n; i++) {
    const a = angle + i * Math.PI / n;
    line(c, x - Math.cos(a) * r, y - Math.sin(a) * r, x + Math.cos(a) * r, y + Math.sin(a) * r, color, width);
  }
  circle(c, x, y, r * 0.22, 'rgb(64,60,64)');
}

function nodding(head, id) {
  return (c, st, time, working = true, seed = 0) => {
    ANCHORS[id].necks.forEach(([x, y], i) => {
      head(c, x, y, Math.sin(time * 1.6 + i * 2.1 + seed) * 1.8);
    });
  };
}

export const MOVING = {
  coal_mine(c, st, time, working = true) {
    const [x, y] = ANCHORS.coal_mine.wheel;
    spokes(c, x, y, 8.5, 4, working ? time * 1.8 : 0.2, 'rgb(96,66,38)', 1.4);
  },
  iron_mine(c, st, time, working = true) {
    const { cartFrom, cartTo } = ANCHORS.iron_mine;
    const [x, y] = lerpPt(cartFrom, cartTo, working ? 0.5 - 0.5 * Math.cos(time * 1.2) : 0.65);
    shape(c, [[x - 8, y - 14], [x + 9, y - 14], [x + 6, y - 3], [x - 5, y - 3]], 'rgb(104,96,100)', 1.6);
    line(c, x - 7, y - 11, x + 8, y - 11, 'rgb(178,172,170)', 1.4);
    for (const [dx, dy, r] of [[-4, -15, 3], [1, -17, 3.6], [6, -15, 2.8]]) circle(c, x + dx, y + dy, r, 'rgb(160,72,46)');
    for (const dx of [-4, 5]) {
      circle(c, x + dx, y - 2, 3.2, INK);
      circle(c, x + dx, y - 2, 1.2, 'rgb(160,160,168)');
    }
  },
  copper_mine(c, st, time, working = true) {
    const { rope: [x, y], bucketY: [hi, lo] } = ANCHORS.copper_mine;
    const by = working ? hi + (lo - hi) * (0.5 - 0.5 * Math.cos(time * 1.1)) : -24;
    line(c, x, y, x, by - 6, 'rgb(52,40,30)', 1.2);
    ring(c, x, by, 5.4, INK, 1.2);
    shape(c, [[x - 6, by], [x + 6, by], [x + 4.4, by + 9], [x - 4.4, by + 9]], 'rgb(150,102,54)', 1.4);
    line(c, x - 5.4, by + 3, x + 5.4, by + 3, 'rgb(64,60,64)', 1.4);
    ellipse(c, x, by, 4.6, 1.6, 'rgb(84,168,136)');
  },
  gold_mine(c, st, time) {
    const { waterFrom, waterTo, glints } = ANCHORS.gold_mine;
    for (let i = 0; i < 4; i++) {
      const p = (time * 0.7 + i / 4) % 1;
      const a = lerpPt(waterFrom, waterTo, p), b = lerpPt(waterFrom, waterTo, Math.min(1, p + 0.1));
      line(c, a[0], a[1], b[0], b[1], 'rgba(226,244,255,0.9)', 1.3);
    }
    glints.forEach(([x, y], i) => {
      const s = Math.max(0, Math.sin(time * 2.4 + i * 2.6)) ** 4 * 4;
      if (s < 0.3) return;
      line(c, x - s, y, x + s, y, 'rgb(255,250,210)', 1);
      line(c, x, y - s, x, y + s, 'rgb(255,250,210)', 1);
    });
  },
  smelter(c, st, time, working = true, seed = 0, gust = 0) {
    if (!working) return;
    const { glow: g, smoke: s } = ANCHORS.smelter;
    glow(c, g[0], g[1], 14 + Math.sin(time * 8 + seed) * 2.5, 0.8);
    smoke(c, s[0], s[1], time, seed, gust, true);
  },
  toolsmith(c, st, time, working = true, seed = 0, gust = 0) {
    if (!working) return;
    const a = ANCHORS.toolsmith;
    sparks(c, a.sparks[0], a.sparks[1], time, seed);
    smoke(c, a.smoke[0], a.smoke[1], time, seed, gust);
  },
  weaponsmith(c, st, time, working = true, seed = 0, gust = 0) {
    if (!working) return;
    const a = ANCHORS.weaponsmith;
    glow(c, a.glow[0], a.glow[1], 10 + Math.sin(time * 8 + seed) * 2, 0.8);
    sparks(c, a.sparks[0], a.sparks[1], time, seed);
    smoke(c, a.smoke[0], a.smoke[1], time, seed, gust);
  },
  workshop(c, st, time, working = true, seed = 0, gust = 0) {
    const { gear: [x, y], smoke: s } = ANCHORS.workshop;
    const turn = working ? time * 0.9 : 0;
    c.beginPath();
    for (let i = 0; i < 40; i++) {
      const a = turn + i / 40 * TAU, r = (i % 4 < 2) ? 13 : 9.8;
      c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    c.closePath();
    c.fillStyle = 'rgb(128,122,128)';
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 1.4;
    c.stroke();
    circle(c, x, y, 6.4, 'rgb(84,78,86)');
    spokes(c, x, y, 6.4, 3, turn, 'rgb(170,164,170)', 1.8);
    if (working) smoke(c, s[0], s[1], time, seed, gust);
  },
  horse_stable: nodding(horseHead, 'horse_stable'),
  camel_stable: nodding(camelHead, 'camel_stable'),
  carriage_works(c, st, time, working = true) {
    const [x, y] = ANCHORS.carriage_works.wheel;
    spokes(c, x, y, BIG_WHEEL[2] - 2, 5, working ? time * 1.4 : 0.3, 'rgb(150,100,52)', 1.8);
  },
  shipyard(c, st, time, working = true, seed = 0) {
    const [x, y] = ANCHORS.shipyard.sparks;
    const swing = working ? Math.abs(Math.sin(time * 5)) : 1;
    beam(c, [x - 9, y - 2], [x - 1 - swing * 6, y - 2 - swing * 8], 1.6);
    const hx = x - 1 - swing * 6, hy = y - 2 - swing * 8;
    beam(c, [hx - 2, hy - 2], [hx + 3, hy + 2], 3, 'rgb(140,144,156)');
    if (working && swing < 0.5) sparks(c, x, y, time * 2, seed);
  },
};
