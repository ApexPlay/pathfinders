// Food buildings: body drawings, style corrections and moving parts.
//
// Wiring (by art.js, later):
//  - STYLE_FIX is in the RAW units of STYLES: merge before the hw/h/roof scaling.
//  - BODIES[type](c, st): st is the scaled style. (0,0) is the ground point of
//    the building. The caller draws the soft shadows (the two softShadow calls at
//    the top of buildingBody); the body draws plinth, walls, roof, door. Cached.
//  - MOVING[type](c, st, time, working): drawn live over the sprite, same origin,
//    time in seconds. working defaults to true; pass false to hold the parts
//    still (the sails still turn slowly, as today). time = 0 is the rest pose,
//    so the still picture calls it with time 0 too.
//  - ANCHORS[type](st): where each moving part (and chimney) sits, for anchorsOf.
//  - water_mill: the wheel is on the right (+x). For b.wheelSide = -1 mirror the
//    MOVING call only: c.translate(x, y); c.scale(-1, 1); draw at (0, 0). The
//    door is then still at lower right and the wheel sits on the left.
//  No painted goods: piles seen outside are real stock, drawn by the caller.

import { lit } from './lights.js';

const TAU = Math.PI * 2;
const LIFT = 3;
const INK = 'rgba(34,22,14,0.9)';
const SHADE = '10,22,12';

// ---------------------------------------------------------------- helpers

const css = (c, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
const darken = (c, a) => [c[0] * (1 - a), c[1] * (1 - a), c[2] * (1 - a)];
const lighten = (c, a) => [c[0] + (1 - c[0]) * a, c[1] + (1 - c[1]) * a, c[2] + (1 - c[2]) * a];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const up = (p, h) => [p[0], p[1] - h];

function path(c, pts) {
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  c.closePath();
}
function poly(c, pts, color) { path(c, pts); c.fillStyle = color; c.fill(); }
function outline(c, pts, color = INK, width = 1.1) {
  path(c, pts); c.strokeStyle = color; c.lineWidth = width; c.lineJoin = 'round'; c.stroke();
}
function shape(c, pts, color, width = 1.1) { poly(c, pts, color); outline(c, pts, INK, width); }
function circle(c, x, y, r, color) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = color; c.fill(); }
function ellipse(c, x, y, rx, ry, color) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fillStyle = color; c.fill(); }
function ring(c, x, y, rx, ry, color = INK, width = 1.1) {
  c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.strokeStyle = color; c.lineWidth = width; c.stroke();
}
function line(c, x1, y1, x2, y2, color, width = 1) {
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2);
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.stroke();
}
// Left-lit vertical gradient: for cached bodies only, never in MOVING.
function grad(c, x0, x1, color) {
  const g = c.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, css(lighten(color, 0.14)));
  g.addColorStop(0.45, css(color));
  g.addColorStop(1, css(darken(color, 0.36)));
  return g;
}
function glow(c, x, y, r, a) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,170,60,${a})`);
  g.addColorStop(1, 'rgba(255,170,60,0)');
  circle(c, x, y, r, g);
}

const WOOD = [0.56, 0.39, 0.23];
const WOOD_DARK = [0.34, 0.23, 0.13];
const STONE = [0.7, 0.68, 0.63];
const STRAW = [0.85, 0.69, 0.33];

// An iso box centred on (cx, cy), half width w, wall height h. Returns corners.
function box(c, cx, cy, w, h, wall, base = 0) {
  const d = w / 2;
  const L = [cx - w, cy - base], B = [cx, cy + d - base], R = [cx + w, cy - base], T = [cx, cy - d - base];
  poly(c, [L, B, up(B, h), up(L, h)], css(darken(wall, 0.02)));
  poly(c, [B, R, up(R, h), up(B, h)], css(darken(wall, 0.24)));
  outline(c, [L, B, R, up(R, h), up(T, h), up(L, h)]);
  line(c, B[0], B[1], B[0], B[1] - h, css(darken(wall, 0.45)), 1);
  return { L, B, R, T, h, w, d, cx, cy, base };
}

// Hip roof on a box. Lit left face, darker right.
function hip(c, b, roofH, color, rows = 3, over = 1.14) {
  const { cx, cy, w, d, h, base } = b;
  const y = cy - base - h;
  const L = [cx - w * over, y], B = [cx, y + d * over], R = [cx + w * over, y], T = [cx, y - d * over];
  const A = [cx, y - roofH];
  poly(c, [L, T, A], css(darken(color, 0.12)));
  poly(c, [T, R, A], css(darken(color, 0.3)));
  poly(c, [L, B, A], css(lighten(color, 0.08)));
  poly(c, [B, R, A], css(darken(color, 0.2)));
  for (let i = 1; i <= rows; i++) {
    const t = i / (rows + 1);
    const l = lerp(L, A, t), m = lerp(B, A, t), r = lerp(R, A, t);
    line(c, l[0], l[1], m[0], m[1], css(darken(color, 0.3), 0.7), 0.8);
    line(c, m[0], m[1], r[0], r[1], css(darken(color, 0.42), 0.7), 0.8);
  }
  outline(c, [L, B, R, A]);
  line(c, B[0], B[1], A[0], A[1], css(darken(color, 0.45)), 1);
  return A;
}

// Gable roof with the ridge running along x-iso (gable end on the right face).
function gable(c, b, roofH, color, wall) {
  const { cx, cy, w, d, h, base } = b;
  const y = cy - base - h;
  const L = [cx - w - 2, y], B = [cx, y + d + 1.5], R = [cx + w + 2, y], T = [cx, y - d - 1.5];
  const P = [cx - w / 2, y + d / 2 - roofH], Q = [cx + w / 2, y - d / 2 - roofH];
  poly(c, [L, T, Q, P], css(darken(color, 0.28)));
  poly(c, [B, R, Q], css(darken(wall, 0.2)));
  poly(c, [L, B, P], css(darken(wall, 0.02)));
  poly(c, [P, Q, R, B], css(color));
  for (let t = 0.25; t < 1; t += 0.25) {
    const a = lerp(B, P, t), e = lerp(R, Q, t);
    line(c, a[0], a[1], e[0], e[1], css(darken(color, 0.3), 0.7), 0.8);
  }
  outline(c, [P, Q, R, B]);
  line(c, L[0], L[1], P[0], P[1], INK, 1.3);
  line(c, L[0], L[1], B[0], B[1], INK, 0.8);
}

function plinth(c, st, k = 1.07) {
  const w = st.hw * k, d = w / 2;
  const L = [-w, -LIFT], B = [0, -LIFT + d], R = [w, -LIFT], T = [0, -LIFT - d];
  poly(c, [L, B, [0, d], [-w, 0]], 'rgb(108,104,98)');
  poly(c, [B, R, [w, 0], [0, d]], 'rgb(146,142,134)');
  poly(c, [L, B, R, T], 'rgb(170,164,150)');
  outline(c, [L, [-w, 0], [0, d], [w, 0], R, T], INK, 0.9);
}

// Flat iso patch of ground (pens, mud, yards). Not raised.
function patch(c, cx, cy, w, color) {
  const d = w / 2;
  const pts = [[cx - w, cy], [cx, cy + d], [cx + w, cy], [cx, cy - d]];
  poly(c, pts, color);
  outline(c, pts, 'rgba(60,40,20,0.45)', 0.9);
}

function door(c, x, y, w = 8, h = 14, slope = -0.5) {
  const pts = [[x - w / 2, y - slope * w / 2], [x + w / 2, y + slope * w / 2],
    [x + w / 2, y + slope * w / 2 - h], [x - w / 2, y - slope * w / 2 - h]];
  shape(c, pts, 'rgb(92,56,30)', 1.2);
  circle(c, x + w * 0.24, y - h * 0.45, 0.9, 'rgb(230,190,90)');
}
// The usual door: on the right face of a box, about (+14,+8) on a full plinth.
function doorOn(c, b, u = 0.34, h = 15, w = 0.3) {
  const a = lerp(b.B, b.R, u - w / 2), e = lerp(b.B, b.R, u + w / 2);
  const hh = Math.min(h, b.h * 0.8);
  shape(c, [a, e, up(e, hh), up(a, hh)], 'rgb(92,56,30)', 1.2);
  const k = lerp(a, e, 0.75);
  circle(c, k[0], k[1] - hh * 0.45, 0.9, 'rgb(230,190,90)');
}
function windowOn(c, p0, p1, u0, u1, v0, v1) {
  const a = lerp(p0, p1, u0), b = lerp(p0, p1, u1);
  shape(c, [up(a, v0), up(b, v0), up(b, v1), up(a, v1)], 'rgb(250,206,110)', 1.2);
  const m = lerp(a, b, 0.5);
  lit(m[0], m[1] - (v0 + v1) / 2);
  line(c, m[0], m[1] - v0, m[0], m[1] - v1, INK, 0.7);
}

// Upright round tower / drum, lit from the left.
function drum(c, x, y, rb, rt, h, color) {
  c.beginPath();
  c.ellipse(x, y, rb, rb / 2, 0, 0, Math.PI);
  c.lineTo(x - rt, y - h);
  c.lineTo(x + rt, y - h);
  c.closePath();
  c.fillStyle = grad(c, x - rb, x + rb, color); c.fill();
  c.strokeStyle = INK; c.lineWidth = 1.1; c.stroke();
}
// Pointed cone or thatch cap, eaves at y with radius r.
function cone(c, x, y, r, h, color, ry = r / 2) {
  c.beginPath();
  c.ellipse(x, y, r, ry, 0, 0, Math.PI);
  c.lineTo(x, y - h);
  c.closePath();
  c.fillStyle = grad(c, x - r, x + r, color); c.fill();
  c.strokeStyle = INK; c.lineWidth = 1.1; c.lineJoin = 'round'; c.stroke();
}
function dome(c, x, y, r, h, color) {
  c.beginPath();
  c.ellipse(x, y, r, r / 2, 0, 0, Math.PI);
  c.bezierCurveTo(x - r, y - h * 1.33, x + r, y - h * 1.33, x + r, y);
  c.fillStyle = grad(c, x - r, x + r, color); c.fill();
  c.strokeStyle = INK; c.lineWidth = 1.2; c.stroke();
}

function chimney(c, x, y, h = 13) {
  c.fillStyle = 'rgb(168,82,58)'; c.fillRect(x - 3.5, y, 3.5, h);
  c.fillStyle = 'rgb(126,58,42)'; c.fillRect(x, y, 3.5, h);
  c.fillStyle = 'rgb(90,84,78)'; c.fillRect(x - 4.5, y - 2.5, 9, 3);
  c.strokeStyle = INK; c.lineWidth = 0.9; c.strokeRect(x - 3.5, y, 7, h);
}

// Post and rail fence along a list of ground points.
function fence(c, pts, posts = 2, h = 8, rail = 'rgb(160,116,72)', post = 'rgb(96,64,36)') {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    line(c, a[0], a[1] - h * 0.8, b[0], b[1] - h * 0.8, rail, 1.7);
    line(c, a[0], a[1] - h * 0.4, b[0], b[1] - h * 0.4, rail, 1.7);
    for (let k = 0; k <= posts; k++) {
      const p = lerp(a, b, k / posts);
      line(c, p[0], p[1], p[0], p[1] - h, post, 2);
    }
  }
}

function smoke(c, x, y, t, seed = 0) {
  for (let k = 0; k < 3; k++) {
    const p = (t * 0.32 + k / 3 + seed) % 1;
    circle(c, x + p * 8, y - p * 22, 2.4 + p * 3.4, `rgba(236,236,240,${(1 - p) * 0.45})`);
  }
}

// ---------------------------------------------------------------- animals

function legs(c, x, y, way, xs, top, color, width) {
  for (const dx of xs) line(c, x + dx * way, y - top, x + dx * way, y, color, width);
}
function cow(c, x, y, way, dip) {
  legs(c, x, y, way, [-7, -4, 3, 6], 6, 'rgb(70,56,48)', 2);
  ellipse(c, x, y - 9, 10.6, 6.5, INK);
  ellipse(c, x, y - 9, 10, 6, 'rgb(244,240,232)');
  ellipse(c, x - 3 * way, y - 11, 4, 2.8, 'rgb(46,38,36)');
  ellipse(c, x + 4 * way, y - 7.5, 2.6, 2.2, 'rgb(46,38,36)');
  const hx = x + 10 * way, hy = y - 12 + dip;
  circle(c, hx, hy, 4.5, INK); circle(c, hx, hy, 3.9, 'rgb(244,240,232)');
  ellipse(c, hx + 2 * way, hy + 1.6, 2.4, 1.8, 'rgb(236,170,160)');
  line(c, hx - 2, hy - 3, hx - 3.5, hy - 6, 'rgb(230,214,170)', 1.4);
  line(c, hx + 2, hy - 3, hx + 3.5, hy - 6, 'rgb(230,214,170)', 1.4);
}
function goat(c, x, y, way, dip) {
  legs(c, x, y, way, [-5, -2.5, 2, 4.5], 5, 'rgb(96,74,54)', 1.5);
  ellipse(c, x, y - 7.4, 8.1, 4.9, INK);
  ellipse(c, x, y - 7.4, 7.5, 4.3, 'rgb(244,238,224)');
  ellipse(c, x - 2 * way, y - 8, 3, 2.2, 'rgb(198,176,144)');
  const hx = x + 7.6 * way, hy = y - 10.4 + dip;
  circle(c, hx, hy, 3.3, INK); circle(c, hx, hy, 2.8, 'rgb(244,238,224)');
  line(c, hx, hy - 2, hx - 3 * way, hy - 6, 'rgb(138,108,74)', 1.6);
}
function pig(c, x, y, way, dip) {
  legs(c, x, y, way, [-5, -2.5, 2.5, 5], 4, 'rgb(160,92,92)', 2);
  ellipse(c, x, y - 6.6, 8.6, 5.6, INK);
  ellipse(c, x, y - 6.6, 8, 5, 'rgb(240,168,164)');
  const hx = x + 7.4 * way, hy = y - 7.2 + dip;
  circle(c, hx, hy, 4, INK); circle(c, hx, hy, 3.4, 'rgb(240,168,164)');
  ellipse(c, hx + 2.8 * way, hy + 0.8, 1.7, 2, 'rgb(214,116,118)');
  poly(c, [[hx - 2, hy - 2.4], [hx - 0.5, hy - 6], [hx + 1.4, hy - 3]], 'rgb(196,106,108)');
  line(c, x - 8 * way, y - 8, x - 10.5 * way, y - 10, 'rgb(196,106,108)', 1.2);
}
function hen(c, x, y, way, peck) {
  legs(c, x, y, way, [-1.4, 1.4], 3, 'rgb(210,148,46)', 1.1);
  ellipse(c, x, y - 5.2, 5.3, 3.8, INK);
  ellipse(c, x, y - 5.2, 4.8, 3.3, 'rgb(236,210,164)');
  const hx = x + (4.2 + peck * 1.4) * way, hy = y - 8.2 + peck * 5.6;
  circle(c, hx, hy, 2.4, 'rgb(236,210,164)');
  circle(c, hx, hy - 2.4, 1.2, 'rgb(208,48,38)');
  poly(c, [[hx + 1.8 * way, hy - 0.8], [hx + 4.4 * way, hy + 0.4], [hx + 1.8 * way, hy + 1.2]], 'rgb(232,164,42)');
}

// ---------------------------------------------------------------- bodies

export const BODIES = {
  // Hut on stilts, net rack, boat turned keel up.
  fisher(c, st) {
    const { hw, h, roof, wall, roofCol } = st;
    // boards of the landing
    patch(c, 0, 1, hw * 1.08, css([0.68, 0.53, 0.34]));
    for (let k = -2; k <= 2; k++) line(c, k * 8 - 10, k * 4 + 6, k * 8 + 10, k * 4 - 4, css(WOOD_DARK, 0.45), 0.8);
    const w = hw * 0.62, legH = 12;
    for (const [x, y] of [[2 - w, -6], [2, -6 + w / 2], [2 + w, -6], [2, -6 - w / 2]]) {
      line(c, x, y + 1, x, y - legH, css(WOOD_DARK), 3);
    }
    line(c, 2 - w, -9, 2, -6 + w / 2 - 11, css(WOOD_DARK), 1.4);
    const b = box(c, 2, -6, w, h, wall, legH);
    windowOn(c, b.L, b.B, 0.32, 0.66, h * 0.35, h * 0.75);
    doorOn(c, b, 0.45, h, 0.42);
    gable(c, b, roof, roofCol, wall);
    // ladder down from the door
    line(c, 8, -6 - legH + w / 2 - 4, 13, 8, css(WOOD), 1.6);
    line(c, 14, -6 - legH + w / 2 - 7, 19, 5, css(WOOD), 1.6);
    for (let k = 1; k <= 3; k++) line(c, 8 + k * 1.3, -13 + k * 5, 14 + k * 1.3, -16 + k * 5, css(WOOD), 1.2);
    // drying rack poles (the net itself moves)
    const r = netAt(st);
    line(c, r[0] - 11, r[1] - 3, r[0] - 11, r[1] + 19, css(WOOD_DARK), 2.4);
    line(c, r[0] + 11, r[1] + 3, r[0] + 11, r[1] + 24, css(WOOD_DARK), 2.4);
    // upturned rowing boat, front
    const bx = -2, by = hw * 0.5 + 1;
    c.beginPath();
    c.moveTo(bx - 17, by - 3);
    c.bezierCurveTo(bx - 9, by - 14, bx + 9, by - 9, bx + 17, by + 2);
    c.bezierCurveTo(bx + 6, by + 8, bx - 8, by + 4, bx - 17, by - 3);
    c.closePath();
    c.fillStyle = css(darken(roofCol, 0.1)); c.fill();
    c.strokeStyle = INK; c.lineWidth = 1.2; c.stroke();
    c.beginPath(); c.moveTo(bx - 17, by - 3); c.quadraticCurveTo(bx + 1, by - 6, bx + 17, by + 2);
    c.strokeStyle = css([0.94, 0.9, 0.8]); c.lineWidth = 1.8; c.stroke();
  },

  // Round thatched hut with two empty wicker baskets.
  forager(c, st) {
    const { hw, h, roof, wall } = st;
    patch(c, 0, 1, hw * 1.08, 'rgb(150,152,92)');
    const x = -3, y = -4, r = hw * 0.68;
    drum(c, x, y, r, r, h, wall);
    door(c, x + 9, y + r / 2 - 1.5, 8, h * 0.82, -0.4);
    cone(c, x, y - h + 1, r * 1.35, roof + 6, STRAW, r * 0.55);
    for (let k = -3; k <= 3; k++) {
      line(c, x + k * 2, y - h - roof * 0.6, x + k * r * 0.36, y - h + r * 0.5 - Math.abs(k), css(darken(STRAW, 0.3), 0.7), 0.9);
    }
    circle(c, x, y - h - roof - 5, 2.6, css(darken(STRAW, 0.2)));
    for (const [bx, by, br] of [[-15, 9, 8.5], [3, 14, 7.5]]) {
      drum(c, bx, by, br * 0.72, br, br * 1.25, [0.68, 0.46, 0.22]);
      const ty = by - br * 1.25;
      for (let k = 1; k <= 2; k++) line(c, bx - br * 0.85, by - k * br * 0.4, bx + br * 0.85, by - k * br * 0.4, css(WOOD_DARK, 0.7), 0.8);
      ellipse(c, bx, ty, br, br * 0.45, 'rgb(66,44,22)');
      ring(c, bx, ty, br, br * 0.45, 'rgb(202,154,86)', 1.6);
      c.beginPath(); c.ellipse(bx, ty, br * 0.86, br * 0.9, 0, Math.PI, TAU);
      c.strokeStyle = css(WOOD_DARK); c.lineWidth = 1.5; c.stroke();
    }
  },

  // Log A-frame tent cabin, antlers on the gable, stretched hide beside it.
  hunter(c, st) {
    const { hw, h, roof, wall, roofCol } = st;
    patch(c, 0, 1, hw * 1.1, 'rgb(128,128,82)');
    const H = h + roof;
    const A = [-hw * 0.62, 0], B = [hw * 0.4, hw * 0.5], P = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2 - H];
    const dx = hw * 0.5, dy = -hw * 0.25;
    const Q = [P[0] + dx, P[1] + dy], C = [B[0] + dx, B[1] + dy];
    shape(c, [P, Q, C, B], css(darken(roofCol, 0.12)));
    for (let t = 0.2; t < 1; t += 0.2) {
      const a = lerp(B, P, t), e = lerp(C, Q, t);
      line(c, a[0], a[1], e[0], e[1], css(darken(roofCol, 0.42), 0.8), 1.2);
    }
    shape(c, [A, B, P], css(wall), 1.4);
    for (let t = 0.14; t < 0.8; t += 0.14) {
      const a = lerp(A, P, t), e = lerp(B, P, t);
      line(c, a[0], a[1], e[0], e[1], css(darken(wall, 0.4), 0.8), 1);
    }
    // crossed ridge poles
    line(c, A[0], A[1], P[0] + 6, P[1] - 8, css(WOOD_DARK), 3);
    line(c, B[0], B[1], P[0] - 6, P[1] - 8, css(WOOD_DARK), 3);
    door(c, P[0] + 9, (A[1] + B[1]) / 2 + 3, 8, 15, 0.45);
    // antlers
    const ax = P[0], ay = P[1] + 12, bone = 'rgb(242,230,200)';
    for (const s of [-1, 1]) {
      const tip = [ax + s * 14, ay - 13];
      for (const [col, wd] of [[INK, 4], [bone, 2.2]]) {
        line(c, ax, ay, ax + s * 8, ay - 3, col, wd);
        line(c, ax + s * 8, ay - 3, tip[0], tip[1], col, wd);
        line(c, ax + s * 8, ay - 3, ax + s * 7, ay - 11, col, wd);
        line(c, ax + s * 11, ay - 8, ax + s * 16, ay - 7, col, wd);
      }
    }
    circle(c, ax, ay, 2.6, bone);
    // hide frame poles (the hide moves)
    const r = hideAt(st);
    line(c, r[0] - 9, r[1] - 13, r[0] - 9, r[1] + 15, css(WOOD_DARK), 2.4);
    line(c, r[0] + 9, r[1] - 8, r[0] + 9, r[1] + 19, css(WOOD_DARK), 2.4);
    line(c, r[0] - 11, r[1] - 11, r[0] + 11, r[1] - 6, css(WOOD_DARK), 2);
  },

  // L-shaped farmhouse and a tall round silo.
  farm(c, st) {
    const { hw, h, roof, wall, roofCol } = st;
    plinth(c, st);
    const sx = -hw * 0.5, sy = -8, sh = h + roof + 18, sr = 9.5;
    drum(c, sx, sy, sr, sr, sh, [0.78, 0.76, 0.7]);
    for (const t of [0.25, 0.5, 0.75]) {
      c.beginPath(); c.ellipse(sx, sy - sh * t, sr, sr / 2, 0, 0, Math.PI);
      c.strokeStyle = 'rgba(60,56,50,0.7)'; c.lineWidth = 1; c.stroke();
    }
    dome(c, sx, sy - sh, sr * 1.06, 11, roofCol);
    const back = box(c, 8, -8, hw * 0.52, h, wall, LIFT);
    gable(c, back, roof * 0.85, roofCol, wall);
    const wing = box(c, -5, 3, hw * 0.46, h * 0.8, wall, LIFT);
    windowOn(c, wing.L, wing.B, 0.3, 0.68, h * 0.24, h * 0.56);
    hip(c, wing, roof * 0.7, roofCol, 2);
    // front of the right arm, with the door
    const arm = box(c, 13, 1, hw * 0.34, h * 0.82, wall, LIFT);
    doorOn(c, arm, 0.45, 16, 0.46);
    hip(c, arm, roof * 0.55, roofCol, 2);
    // vane post (the vane moves)
    const v = vaneAt(st);
    line(c, v[0], v[1], v[0], v[1] + 9, INK, 1.4);
  },

  // Tall round tapered tower; sails are moving.
  mill(c, st) {
    const { hw, h, roof, wall, roofCol } = st;
    plinth(c, st, 0.95);
    const rb = hw * 0.72, rt = hw * 0.46, y = -LIFT, H = h + 6;
    drum(c, 0, y, rb, rt, H, wall);
    for (const [u, v] of [[-5, 0.55], [-2, 0.8], [6, 0.35]]) {
      shape(c, [[u - 2.5, y - H * v], [u + 2.5, y - H * v + 1], [u + 2.5, y - H * v - 6], [u - 2.5, y - H * v - 7]], 'rgb(72,52,36)', 1);
    }
    door(c, rb * 0.62, y + rb * 0.36, 9, 15, -0.45);
    cone(c, 0, y - H + 1, rt * 1.3, roof + 6, roofCol);
    line(c, 0, sailsAt(st)[1], sailsAt(st)[0], sailsAt(st)[1], css(WOOD_DARK), 4);
  },

  // Two-storey stone house; the wheel is moving.
  water_mill(c, st) {
    const { hw, h, roof, wall, roofCol } = st;
    plinth(c, st, 1.04);
    const b = box(c, -3, 0, hw * 0.86, h, wall, LIFT);
    for (let k = 1; k <= 5; k++) {
      const y = h * k / 6;
      line(c, b.L[0], b.L[1] - y, b.B[0], b.B[1] - y, css(darken(wall, 0.28), 0.8), 0.8);
      line(c, b.B[0], b.B[1] - y, b.R[0], b.R[1] - y, css(darken(wall, 0.42), 0.8), 0.8);
    }
    line(c, b.L[0], b.L[1] - h * 0.5, b.B[0], b.B[1] - h * 0.5, css(WOOD_DARK), 2.4);
    line(c, b.B[0], b.B[1] - h * 0.5, b.R[0], b.R[1] - h * 0.5, css(WOOD_DARK), 2.4);
    for (const v of [0.14, 0.62]) {
      windowOn(c, b.L, b.B, 0.18, 0.38, h * v, h * (v + 0.24));
      windowOn(c, b.L, b.B, 0.6, 0.8, h * v, h * (v + 0.24));
    }
    windowOn(c, b.B, b.R, 0.3, 0.55, h * 0.62, h * 0.86);
    doorOn(c, b, 0.3, h * 0.44, 0.28);
    gable(c, b, roof + 3, roofCol, wall);
  },

  // Low house joined to a big domed oven.
  bakery(c, st) {
    const { hw, h, roof, wall, roofCol } = st;
    plinth(c, st);
    const b = box(c, 7, -3, hw * 0.62, h, wall, LIFT);
    windowOn(c, b.L, b.B, 0.55, 0.85, h * 0.3, h * 0.72);
    doorOn(c, b, 0.52, 16, 0.36);
    hip(c, b, roof, roofCol);
    const ox = -hw * 0.4, oy = 3, r = hw * 0.58;
    drum(c, ox, oy, r, r, 6, [0.66, 0.62, 0.56]);
    dome(c, ox, oy - 6, r, h + 8, [0.82, 0.5, 0.34]);
    for (const k of [0.34, 0.64]) {
      c.beginPath(); c.ellipse(ox, oy - 6 - (h + 8) * k, r * (1 - k * k * 0.55), r * 0.36 * (1 - k * 0.5), 0, 0, Math.PI);
      c.strokeStyle = 'rgba(100,44,26,0.55)'; c.lineWidth = 0.9; c.stroke();
    }
    const ch = bakeryChimney(st);
    chimney(c, ch[0], ch[1], 14);
    // oven mouth
    const m = mouthAt(st);
    c.beginPath(); c.moveTo(m[0] - 8, m[1] + 5); c.lineTo(m[0] - 8, m[1]);
    c.arc(m[0], m[1], 8, Math.PI, TAU); c.lineTo(m[0] + 8, m[1] + 5); c.closePath();
    c.fillStyle = 'rgb(58,30,18)'; c.fill();
    c.strokeStyle = 'rgb(214,204,186)'; c.lineWidth = 2.4; c.stroke();
    c.strokeStyle = INK; c.lineWidth = 0.8; c.stroke();
    ellipse(c, m[0], m[1] + 2, 5.5, 3, 'rgb(246,140,40)');
    ellipse(c, m[0], m[1] + 3, 3, 1.8, 'rgb(255,224,120)');
  },

  // Tiny hut and three tall straw skeps on stands.
  beekeeper(c, st) {
    const { hw, h, roof, wall, roofCol } = st;
    patch(c, 0, 1, hw * 1.12, 'rgb(142,160,88)');
    const b = box(c, 9, -5, hw * 0.42, h, wall);
    doorOn(c, b, 0.5, h, 0.5);
    hip(c, b, roof, roofCol, 2);
    for (const [x, y] of skepsAt(st)) {
      line(c, x - 6, y + 3, x - 6, y + 9, css(WOOD_DARK), 2);
      line(c, x + 6, y + 3, x + 6, y + 9, css(WOOD_DARK), 2);
      shape(c, [[x - 10, y + 1], [x, y + 6], [x + 10, y + 1], [x, y - 4]], css(WOOD));
      c.beginPath();
      c.moveTo(x - 8, y + 1);
      c.bezierCurveTo(x - 10, y - 14, x - 5, y - 21, x, y - 21);
      c.bezierCurveTo(x + 5, y - 21, x + 10, y - 14, x + 8, y + 1);
      c.quadraticCurveTo(x, y + 5, x - 8, y + 1);
      c.fillStyle = grad(c, x - 9, x + 9, STRAW); c.fill();
      c.strokeStyle = INK; c.lineWidth = 1.2; c.stroke();
      for (const [dy, wd] of [[-3, 8.5], [-8, 8.2], [-13, 7], [-17, 4.8]]) {
        c.beginPath(); c.moveTo(x - wd, y + dy); c.quadraticCurveTo(x, y + dy + 3.4, x + wd, y + dy);
        c.strokeStyle = css(darken(STRAW, 0.4), 0.85); c.lineWidth = 1; c.stroke();
      }
      ellipse(c, x, y, 2.4, 1.9, 'rgb(46,30,14)');
    }
  },

  // Low wall around two silver-green olive trees; small gate hut.
  olive_grove(c, st) {
    const { hw, h, roof, roofCol, wall } = st;
    const W = hw * 1.15, d = W / 2;
    patch(c, 0, 0, W, 'rgb(188,166,112)');
    const stone = [0.76, 0.72, 0.62];
    const wallRun = (a, b, lit) => {
      shape(c, [a, b, up(b, 7), up(a, 7)], css(darken(stone, lit)));
      line(c, a[0], a[1] - 7, b[0], b[1] - 7, css(lighten(stone, 0.3)), 2);
      for (let t = 0.2; t < 1; t += 0.2) {
        const p = lerp(a, b, t);
        line(c, p[0], p[1] - 1, p[0], p[1] - 5, css(darken(stone, 0.4), 0.8), 0.8);
      }
    };
    const L = [-W, 0], B = [0, d], R = [W, 0], T = [0, -d];
    wallRun(L, T, 0.22); wallRun(T, R, 0.3);
    for (const [x, y] of olivesAt(st)) {
      line(c, x, y + 20, x - 2, y + 12, css(WOOD_DARK), 4.5);
      line(c, x - 2, y + 12, x + 1, y + 6, css(WOOD_DARK), 3.5);
      line(c, x - 1, y + 13, x - 7, y + 5, css(WOOD_DARK), 2.4);
      const crown = [[-8, 1, 8], [7, 2, 8], [0, -6, 9.5], [0, 3, 8]];
      for (const [dx, dy, r] of crown) circle(c, x + dx, y + dy, r + 1, INK);
      for (const [dx, dy, r] of crown) circle(c, x + dx, y + dy, r, 'rgb(112,136,104)');
      for (const [dx, dy, r] of crown) circle(c, x + dx - 2, y + dy - 2, r * 0.6, 'rgb(158,178,146)');
      for (let k = 0; k < 8; k++) ellipse(c, x - 9 + (k * 7) % 19, y - 9 + (k * 5) % 13, 1.8, 0.9, 'rgb(206,218,190)');
    }
    wallRun(L, B, 0.04);
    wallRun(B, lerp(B, R, 0.12), 0.18); wallRun(lerp(B, R, 0.75), R, 0.18);
    // gate hut standing in the right wall
    const b = box(c, W * 0.5, d * 0.45, hw * 0.34, h, wall);
    doorOn(c, b, 0.5, h * 0.82, 0.55);
    hip(c, b, roof * 0.8, roofCol, 2);
  },

  // Open round pavilion over a millstone; the push bar turns.
  oil_press(c, st) {
    const { hw, h, roof, roofCol } = st;
    const r = hw * 0.95;
    drum(c, 0, -1, r, r, 3, STONE);
    ellipse(c, 0, -4, r, r / 2, css(lighten(STONE, 0.18)));
    ring(c, 0, -4, r, r / 2);
    const column = (x, y) => {
      drum(c, x, y, 3, 2.6, h + 2, [0.88, 0.84, 0.72]);
      line(c, x - 4, y - h - 2, x + 4, y - h - 2, INK, 3);
    };
    column(0, -4 - r * 0.45);
    // millstone bed and stone
    const p = pressAt(st);
    drum(c, p[0], p[1] + 8, 11, 11, 6, [0.6, 0.57, 0.52]);
    ellipse(c, p[0], p[1] + 2, 11, 5.5, 'rgb(186,180,166)');
    ring(c, p[0], p[1] + 2, 11, 5.5);
    column(-r * 0.86, -4); column(r * 0.86, -4);
    const y = -4 - h - 3;
    cone(c, 0, y, r * 1.08, roof + 5, roofCol);
    for (let k = -2; k <= 2; k++) line(c, 0, y - roof - 5, k * r * 0.4, y + r * 0.5 - Math.abs(k) * 2.4, css(darken(roofCol, 0.35), 0.7), 0.9);
    circle(c, 0, y - roof - 7, 2.8, css(WOOD_DARK));
  },

  // Low sty with a half-round roof, mud pen in front.
  pig_farm(c, st) {
    const { hw, h, wall, roofCol, roof } = st;
    patch(c, 0, 1, hw * 1.12, 'rgb(148,130,86)');
    // half barrel: front arch, extruded back and right
    const x = -5, y = -7, rx = hw * 0.55, rh = h + roof;
    const dx = 13, dy = -6.5;
    const arch = (ox, oy) => {
      c.moveTo(ox - rx, oy - rx * 0.3);
      c.bezierCurveTo(ox - rx, oy - rh * 1.25, ox + rx, oy - rh * 1.25 + rx * 0.4, ox + rx, oy + rx * 0.3);
    };
    for (let k = 1; k >= 0; k -= 0.125) {
      c.beginPath(); arch(x + dx * k, y + dy * k); c.closePath();
      c.fillStyle = css(k % 0.25 ? darken(roofCol, 0.14) : roofCol); c.fill();
      if (k === 1) { c.strokeStyle = INK; c.lineWidth = 1.2; c.stroke(); }
    }
    c.beginPath(); arch(x, y); c.closePath();
    c.fillStyle = css(wall); c.fill();
    c.strokeStyle = css(darken(roofCol, 0.35)); c.lineWidth = 3; c.stroke();
    c.strokeStyle = INK; c.lineWidth = 1; c.stroke();
    door(c, x + 7, y + 3, 9, 13, 0.3);
    ellipse(c, x - 6, y - 14, 2.6, 2.8, 'rgb(70,44,28)');
    // mud pen
    const W = hw * 0.82;
    const L = [-W - 2, 8], B = [-2, 8 + W / 2], R = [W - 2, 8], T = [-2, 8 - W / 2];
    fence(c, [L, T, R], 2, 7);
    patch(c, -2, 8, W, 'rgb(118,84,52)');
    ellipse(c, -8, 10, 8, 3.4, 'rgb(88,60,36)');
    ellipse(c, 6, 14, 6, 2.6, 'rgb(88,60,36)');
  },

  // Tall gambrel barn and a rail pen.
  cattle_farm(c, st) {
    const { hw, h, roof, roofCol, wall } = st;
    patch(c, 0, 1, hw * 1.12, 'rgb(146,142,88)');
    const barn = [0.72, 0.3, 0.22];
    const x = -7, y = -5, w = hw * 0.5, top = h + roof;
    // gambrel front profile, extruded back and to the right
    const front = [[x - w, y], [x + w, y + 5], [x + w, y + 5 - h], [x + w * 0.66, y + 3 - top * 0.86],
      [x, y - top - 2], [x - w * 0.66, y - 2 - top * 0.86], [x - w, y - h]];
    const dx = 15, dy = -7.5;
    const back = front.map((p) => [p[0] + dx, p[1] + dy]);
    shape(c, [front[1], back[1], back[2], front[2]], css(darken(barn, 0.28)));
    shape(c, [front[2], back[2], back[3], front[3]], css(darken(roofCol, 0.22)));
    shape(c, [front[3], back[3], back[4], front[4]], css(lighten(roofCol, 0.12)));
    shape(c, [front[5], back[5], back[4], front[4]], css(darken(roofCol, 0.05)));
    shape(c, front, css(barn), 1.3);
    const cream = css(wall);
    for (let i = 2; i < 6; i++) line(c, front[i][0], front[i][1], front[i + 1][0], front[i + 1][1], cream, 2.4);
    outline(c, front, INK, 0.8);
    // hay loft hatch and the big crossed door
    shape(c, [[x - 4, y - h - 1], [x + 4, y - h + 1], [x + 4, y - h - 7], [x - 4, y - h - 9]], cream);
    const d0 = [x + w * 0.1, y + 3], d1 = [x + w * 0.82, y + 4.6], dh = h * 0.72;
    shape(c, [d0, d1, up(d1, dh), up(d0, dh)], 'rgb(92,56,30)');
    line(c, d0[0], d0[1], d1[0], d1[1] - dh, cream, 1.4);
    line(c, d1[0], d1[1], d0[0], d0[1] - dh, cream, 1.4);
    outline(c, [d0, d1, up(d1, dh), up(d0, dh)], cream, 1.4);
    // rail pen, front right
    const P = [[-10, 13], [8, 22], [hw * 1.08, 6], [13, -2]];
    fence(c, [P[0], P[3], P[2]], 2, 8);
  },

  // Stacked climbing rocks with a little shelter on top; low pen.
  goat_farm(c, st) {
    const { hw, h, roof, roofCol, wall } = st;
    patch(c, 0, 1, hw * 1.12, 'rgb(160,148,104)');
    fence(c, [[-hw * 1.08, 1], [0, -hw * 0.54], [hw * 1.08, 1]], 3, 8);
    const rock = (x, y, w, ht, k) => {
      const col = darken([0.72, 0.7, 0.66], k);
      shape(c, [[x - w, y - 2], [x - w * 0.3, y + w * 0.34], [x + w * 0.7, y + w * 0.2], [x + w, y - 3],
        [x + w * 0.78, y - ht], [x - w * 0.1, y - ht - w * 0.3], [x - w * 0.82, y - ht + 1]], css(col), 1.2);
      poly(c, [[x - w * 0.82, y - ht + 1], [x - w * 0.1, y - ht - w * 0.3], [x + w * 0.78, y - ht], [x, y - ht + w * 0.3]], css(lighten(col, 0.3)));
      line(c, x, y - ht + w * 0.3, x - w * 0.2, y + w * 0.3, css(darken(col, 0.35)), 1);
      poly(c, [[x + w * 0.05, y + w * 0.26], [x + w * 0.7, y + w * 0.2], [x + w, y - 3], [x + w * 0.78, y - ht], [x + w * 0.05, y - ht + w * 0.3]], 'rgba(30,26,22,0.18)');
    };
    rock(-9, -3, 17, 13, 0.08);
    rock(9, -3, 14, 9, 0.16);
    rock(-7, -17, 13, 10, 0.02);
    const b = box(c, -7, -30, 9, h * 0.55, wall);
    doorOn(c, b, 0.5, h * 0.5, 0.6);
    hip(c, b, roof * 0.75, roofCol, 1, 1.35);
    rock(-hw * 0.72, 8, 7, 5, 0.04);
  },

  // Little house on tall legs with a ramp.
  chicken_coop(c, st) {
    const { hw, h, roof, roofCol, wall } = st;
    patch(c, 0, 1, hw * 1.1, 'rgb(178,156,104)');
    const w = hw * 0.62, legH = 16, cx = -5, cy = -6;
    for (const [x, y] of [[cx - w + 2, cy], [cx, cy + w / 2 - 1], [cx + w - 2, cy], [cx, cy - w / 2]]) {
      line(c, x, y + 1, x, y - legH, INK, 4);
      line(c, x, y + 1, x, y - legH, css(WOOD), 2.4);
    }
    const b = box(c, cx, cy, w, h, wall, legH);
    windowOn(c, b.L, b.B, 0.34, 0.66, h * 0.34, h * 0.7);
    doorOn(c, b, 0.5, h * 0.75, 0.42);
    gable(c, b, roof + 3, roofCol, wall);
    // ramp from the door to the ground
    const a = lerp(b.B, b.R, 0.3), e = lerp(b.B, b.R, 0.7);
    const g0 = [a[0] + 8, 14], g1 = [e[0] + 8, 11];
    shape(c, [a, e, g1, g0], css(lighten(WOOD, 0.14)));
    for (let t = 0.22; t < 1; t += 0.2) {
      const p = lerp(a, g0, t), q = lerp(e, g1, t);
      line(c, p[0], p[1], q[0], q[1], css(WOOD_DARK), 1.4);
    }
  },

  // White half-buried cool house with a round roof; big butter churn.
  dairy(c, st) {
    const { hw, h, roof, wall, roofCol } = st;
    plinth(c, st);
    // turf bank over the back half
    dome(c, -8, -6, hw * 0.82, h + roof - 1, [0.46, 0.6, 0.3]);
    // white vaulted front
    const x = -1, y = 1, rx = hw * 0.64, rh = h + roof - 3;
    const arch = () => {
      c.beginPath();
      c.moveTo(x - rx, y - 4);
      c.bezierCurveTo(x - rx, y - rh * 1.3, x + rx, y - rh * 1.3 + 6, x + rx, y + 2);
      c.quadraticCurveTo(x, y + 9, x - rx, y - 4);
    };
    arch(); c.fillStyle = grad(c, x - rx, x + rx, wall); c.fill();
    c.strokeStyle = css(roofCol); c.lineWidth = 4; c.stroke();
    c.strokeStyle = INK; c.lineWidth = 1.1; c.stroke();
    ring(c, x - 3, y - rh * 0.62, 3.2, 3.4, INK, 1);
    ellipse(c, x - 3, y - rh * 0.62, 3, 3.2, 'rgb(250,206,110)');
    door(c, x + 8, y + 4, 9, 14, -0.1);
    // churn barrel (the plunger moves)
    const p = churnAt(st);
    drum(c, p[0], p[1] + 18, 9, 6.4, 18, [0.66, 0.46, 0.26]);
    ellipse(c, p[0], p[1], 6.4, 3.2, 'rgb(118,80,44)');
    ring(c, p[0], p[1], 6.4, 3.2);
    for (const [dy, r] of [[5, 7], [13, 8.4]]) {
      c.beginPath(); c.ellipse(p[0], p[1] + dy, r, r / 2, 0, 0, Math.PI);
      c.strokeStyle = 'rgb(84,80,76)'; c.lineWidth = 2; c.stroke();
    }
  },

  // Wide low house, big cheese-wheel sign, slatted vent roof.
  cheesery(c, st) {
    const { hw, h, roof, wall, roofCol } = st;
    plinth(c, st);
    const b = box(c, 0, 0, hw * 0.98, h, wall, LIFT);
    doorOn(c, b, 0.34, h * 0.85, 0.28);
    windowOn(c, b.B, b.R, 0.64, 0.86, h * 0.3, h * 0.7);
    hip(c, b, roof, roofCol, 2);
    // slatted vent on the ridge
    const v = steamAt(st);
    const vent = box(c, v[0], v[1] + 11, 10, 7, [0.6, 0.44, 0.26]);
    for (let k = 2; k < 7; k += 2.2) {
      line(c, vent.L[0] + 1, vent.L[1] - k, vent.B[0] - 1, vent.B[1] - k, INK, 0.9);
      line(c, vent.B[0] + 1, vent.B[1] - k, vent.R[0] - 1, vent.R[1] - k, INK, 0.9);
    }
    hip(c, vent, 6, roofCol, 0, 1.35);
    // the sign: a cheese wheel with a wedge cut out
    const sx = -hw * 0.5, sy = -LIFT - h * 0.62, r = Math.max(13, hw * 0.52);
    line(c, sx - 6, sy - r - 3, sx + 6, sy - r + 3, INK, 2);
    circle(c, sx, sy, r + 1.4, INK);
    circle(c, sx, sy, r, 'rgb(214,140,40)');
    circle(c, sx, sy, r - 3, 'rgb(255,214,88)');
    c.beginPath(); c.moveTo(sx, sy); c.arc(sx, sy, r - 0.5, -1.05, -0.2); c.closePath();
    c.fillStyle = 'rgb(108,66,28)'; c.fill();
    for (const [dx, dy, hr] of [[-6, -3, 2.6], [-1, 6, 2], [5, 4, 1.6], [-7, 5, 1.3], [-1, -7, 1.5]]) {
      circle(c, sx + dx, sy + dy, hr, 'rgb(208,146,40)');
    }
  },

  // Shopfront with a deep striped awning and a hanging hook rail.
  butcher(c, st) {
    const { hw, h, roof, wall, roofCol } = st;
    plinth(c, st);
    const b = box(c, 1, -4, hw * 0.82, h + 8, wall, LIFT);
    doorOn(c, b, 0.55, h * 0.78, 0.32);
    // open counter window on the left face
    windowOn(c, b.L, b.B, 0.14, 0.86, h * 0.16, h * 0.62);
    hip(c, b, roof, roofCol, 2, 1.06);
    // deep awning across the front left
    const a0 = [b.L[0], b.L[1] - h * 0.9], a1 = [b.B[0], b.B[1] - h * 0.9];
    const o0 = [a0[0] - 9, a0[1] + 10], o1 = [a1[0] - 9, a1[1] + 10];
    line(c, o0[0] + 1, o0[1], o0[0] + 1, o0[1] + h * 0.9 - 5, css(WOOD_DARK), 2.2);
    line(c, o1[0] + 1, o1[1], o1[0] + 1, o1[1] + h * 0.9 - 5, css(WOOD_DARK), 2.2);
    for (let k = 0; k < 6; k++) {
      const col = k % 2 ? 'rgb(246,238,220)' : 'rgb(196,44,40)';
      const p = lerp(a0, a1, k / 6), q = lerp(a0, a1, (k + 1) / 6);
      const r = lerp(o0, o1, (k + 1) / 6), s = lerp(o0, o1, k / 6);
      poly(c, [p, q, r, s], col);
      poly(c, [s, r, [r[0], r[1] + 3], [(r[0] + s[0]) / 2, (r[1] + s[1]) / 2 + 6], [s[0], s[1] + 3]], col);
    }
    outline(c, [a0, a1, o1, o0]);
    // hook rail on posts, right front (the hooks swing)
    const r = railAt(st);
    for (const s of [-1, 1]) line(c, r[0] + s * 11, r[1] - s * 5.5, r[0] + s * 11, r[1] - s * 5.5 + 17, css(WOOD_DARK), 2.4);
    line(c, r[0] - 12, r[1] + 6, r[0] + 12, r[1] - 6, INK, 3);
  },
};

// ---------------------------------------------------------------- anchors
// All in building coordinates: (0,0) is the ground point, y up is negative.

const netAt = (st) => [-st.hw * 0.78, -16];          // middle of the net's top pole
const hideAt = (st) => [st.hw * 0.82, -12];          // middle of the hide
const vaneAt = (st) => [8, -LIFT - 8 - st.h - st.roof * 0.85 - 9];
const sailsAt = (st) => [st.hw * 0.34, -LIFT - st.h - 2]; // hub
const wheelAt = (st) => [st.hw * 1.02, -st.h * 0.42];     // hub (mirror x for wheelSide -1)
const mouthAt = (st) => [-st.hw * 0.3, -3];
const bakeryChimney = (st) => [-st.hw * 0.6, -st.h - 26];
const skepsAt = (st) => [[-st.hw * 0.66, -3], [-st.hw * 0.2, 7], [st.hw * 0.42, 9]];
const olivesAt = (st) => [[-st.hw * 0.5, -24], [st.hw * 0.2, -31]];
const pressAt = () => [0, -12];                      // axle above the millstone
const churnAt = (st) => [st.hw * 0.86, -12];         // churn mouth
const steamAt = (st) => [st.hw * 0.08, -LIFT - st.h - st.roof - 4];
const railAt = (st) => [st.hw * 0.78, -6];

export const ANCHORS = {
  fisher: (st) => ({ net: netAt(st) }),
  forager: (st) => ({ leaves: [-3, -4 - st.h - st.roof * 0.5] }),
  hunter: (st) => ({ hide: hideAt(st) }),
  farm: (st) => ({ vane: vaneAt(st) }),
  mill: (st) => ({ sails: sailsAt(st) }),
  water_mill: (st) => ({ wheel: wheelAt(st) }),
  bakery: (st) => ({ glow: mouthAt(st), chimney: bakeryChimney(st) }),
  beekeeper: (st) => ({ bees: skepsAt(st) }),
  olive_grove: (st) => ({ leaves: olivesAt(st) }),
  oil_press: () => ({ bar: pressAt() }),
  pig_farm: () => ({ pigs: [[-10, 10], [9, 15]] }),
  cattle_farm: () => ({ cows: [[6, 12], [22, 4]] }),
  goat_farm: (st) => ({ goats: [[13, -13], [-6, 9], [st.hw * 0.66, 7]] }),
  chicken_coop: () => ({ hens: [[-17, 6], [-4, 13], [-22, -1]] }),
  dairy: (st) => ({ churn: churnAt(st) }),
  cheesery: (st) => ({ steam: steamAt(st) }),
  butcher: (st) => ({ hooks: railAt(st) }),
};

// ---------------------------------------------------------------- moving
// No gradients here: these run every frame.

const sway = (time, k = 1.9) => Math.sin(time * k);
// 0 most of the time, a quick dip to 1 now and then.
const dipAt = (time, phase) => Math.max(0, Math.sin(time * 2.2 + phase) - 0.55) / 0.45;

export const MOVING = {
  fisher(c, st, time, working = true) {
    const [x, y] = netAt(st);
    const s = working ? sway(time) * 2.6 : 0;
    const a = [x - 11, y - 3], b = [x + 11, y + 3], e = [x + 9 + s, y + 18], d = [x - 9 + s, y + 12];
    poly(c, [a, b, e, d], 'rgba(214,204,170,0.35)');
    for (let k = 0; k <= 5; k++) {
      const p = lerp(a, b, k / 5), q = lerp(d, e, k / 5);
      line(c, p[0], p[1], q[0], q[1], 'rgba(78,66,46,0.9)', 0.8);
    }
    for (let k = 1; k <= 3; k++) {
      const p = lerp(a, d, k / 3), q = lerp(b, e, k / 3);
      line(c, p[0], p[1], q[0], q[1], 'rgba(78,66,46,0.9)', 0.8);
    }
    line(c, a[0], a[1], b[0], b[1], css(WOOD_DARK), 2);
    for (let k = 1; k < 5; k++) { const q = lerp(d, e, k / 5); circle(c, q[0], q[1], 1.3, 'rgb(208,78,50)'); }
  },

  forager(c, st, time, working = true) {
    if (!working) return;
    for (let k = 0; k < 3; k++) {
      const p = (time * 0.45 + k / 3) % 1;
      const x = 12 + p * 10 + Math.sin(time * 3 + k) * 2, y = 4 - Math.sin(p * Math.PI) * 14 + k * 3;
      ellipse(c, x, y, 2.6, 1.6, `rgba(112,152,62,${1 - p * 0.7})`);
    }
  },

  hunter(c, st, time, working = true) {
    const [x, y] = hideAt(st);
    const s = working ? sway(time, 1.6) * 1.8 : 0;
    const pts = [[x - 7, y - 9], [x - 2, y - 6], [x + 7, y - 5], [x + 4 + s, y + 1], [x + 8 + s, y + 10],
      [x + 1 + s, y + 7], [x - 6 + s, y + 8], [x - 4 + s, y], [x - 7, y - 9]];
    line(c, x - 9, y - 11, x - 6, y - 8, css(WOOD_DARK), 0.9);
    line(c, x + 9, y - 6, x + 6, y - 4, css(WOOD_DARK), 0.9);
    line(c, x + 8 + s, y + 10, x + 9, y + 14, css(WOOD_DARK), 0.9);
    line(c, x - 6 + s, y + 8, x - 9, y + 11, css(WOOD_DARK), 0.9);
    shape(c, pts, 'rgb(198,152,100)', 1.1);
    ellipse(c, x + s * 0.5, y + 1, 2.8, 4.4, 'rgb(166,118,74)');
  },

  farm(c, st, time, working = true) {
    const [x, y] = vaneAt(st);
    const a = working ? time * 0.9 : 0;
    const dx = Math.cos(a) * 9, dy = Math.sin(a) * 4.5;
    line(c, x - dx, y - dy, x + dx, y + dy, INK, 1.6);
    poly(c, [[x + dx + dx * 0.4, y + dy * 1.4], [x + dx * 0.6, y + dy * 0.6 - 3], [x + dx * 0.6, y + dy * 0.6 + 3]], INK);
    poly(c, [[x - dx, y - dy], [x - dx * 1.5, y - dy * 1.5 - 4], [x - dx * 0.5, y - dy * 0.5]], INK);
    circle(c, x, y, 1.6, 'rgb(230,190,90)');
  },

  // Same speeds as drawSails today; rest pose is an X.
  mill(c, st, time, working = true) {
    const [x, y] = sailsAt(st);
    const a0 = Math.PI / 4 + time * (working ? 1.6 : 0.35);
    const R = st.hw * 1.45;
    for (let k = 0; k < 4; k++) {
      const a = a0 + k * Math.PI / 2;
      const ux = Math.cos(a), uy = Math.sin(a) * 0.92;
      const nx = -Math.sin(a) * 9, ny = Math.cos(a) * 8;
      const p0 = [x + ux * R * 0.24, y + uy * R * 0.24], p1 = [x + ux * R, y + uy * R];
      shape(c, [p0, p1, [p1[0] + nx, p1[1] + ny], [p0[0] + nx, p0[1] + ny]], 'rgb(244,240,226)', 1);
      for (let t = 0.34; t < 1; t += 0.33) {
        const m = lerp(p0, p1, t);
        line(c, m[0], m[1], m[0] + nx, m[1] + ny, css(WOOD), 0.8);
      }
      line(c, x, y, p1[0], p1[1], css([0.4, 0.27, 0.14]), 2.4);
    }
    circle(c, x, y, 3.4, INK); circle(c, x, y, 2.2, css(WOOD));
  },

  water_mill(c, st, time, working = true) {
    const [x, y] = wheelAt(st);
    const ry = Math.max(16, st.h * 0.5), rx = ry * 0.68;
    const a0 = working ? time * 1.4 : 0;
    ellipse(c, x, y + ry + 1, rx + 7, 6, 'rgb(72,138,166)');
    for (let k = 0; k < 8; k++) {
      const a = a0 + k * TAU / 8;
      const px = x + Math.cos(a) * rx, py = y + Math.sin(a) * ry;
      line(c, x, y, px, py, css(WOOD_DARK), 1.8);
      line(c, px - 3, py - 1.5, px + 3, py + 1.5, css(WOOD), 3.6);
    }
    ring(c, x, y, rx, ry, INK, 4);
    ring(c, x, y, rx, ry, css(WOOD), 2.4);
    ring(c, x, y, rx * 0.62, ry * 0.62, css(WOOD_DARK), 1.6);
    circle(c, x, y, 3, INK); circle(c, x, y, 1.8, 'rgb(170,165,155)');
    ellipse(c, x, y + ry + 3, rx + 4, 3.4, 'rgba(92,162,190,0.85)');
    if (working) {
      for (let k = 0; k < 4; k++) {
        const p = (time * 1.3 + k / 4) % 1;
        circle(c, x + (k - 1.5) * 5 + p * 3, y + ry + 2 - Math.sin(p * Math.PI) * 8, 1.4 * (1 - p * 0.5), 'rgba(220,240,250,0.9)');
      }
    }
  },

  bakery(c, st, time, working = true) {
    if (!working) return;
    const [x, y] = mouthAt(st);
    const f = 0.5 + 0.5 * Math.sin(time * 7) * Math.sin(time * 2.3);
    ellipse(c, x, y + 2, 12, 8, `rgba(255,150,50,${0.14 + 0.14 * f})`);
    ellipse(c, x, y + 2, 4 + f * 1.5, 3 + f, 'rgba(255,214,100,0.9)');
    const ch = bakeryChimney(st);
    smoke(c, ch[0], ch[1] - 4, time, 0.2);
  },

  beekeeper(c, st, time, working = true) {
    const skeps = skepsAt(st);
    for (let k = 0; k < 4; k++) {
      const [x, y] = skeps[k % 3];
      const a = (working ? time * (2.1 + k * 0.3) : 0) + k * 1.7;
      const bx = x + Math.cos(a) * 11, by = y - 15 + Math.sin(a * 1.3) * 7;
      ellipse(c, bx - 0.6, by - 1.8, 1.8, 1.2, 'rgba(250,250,255,0.85)');
      ellipse(c, bx, by, 2.1, 1.6, 'rgb(40,28,10)');
      circle(c, bx + 0.4, by, 0.9, 'rgb(250,196,40)');
    }
  },

  olive_grove(c, st, time, working = true) {
    olivesAt(st).forEach(([x, y], i) => {
      for (let k = 0; k < 4; k++) {
        const t = working ? time * 2.4 : 0;
        const tw = Math.sin(t + k * 1.9 + i * 2.6);
        ellipse(c, x - 8 + ((k * 11 + i * 5) % 17) + tw * 1.2, y - 7 + ((k * 7) % 11), 2, 1,
          `rgba(228,238,214,${0.45 + 0.4 * tw})`);
      }
    });
  },

  oil_press(c, st, time, working = true) {
    const [x, y] = pressAt(st);
    const a = 0.6 + (working ? time * 1.1 : 0);
    const ex = x + Math.cos(a) * st.hw * 0.86, ey = y + Math.sin(a) * st.hw * 0.34;
    // edge-running millstone and the long bar
    const sx = x + Math.cos(a) * 6, sy = y + Math.sin(a) * 3;
    ellipse(c, sx, sy, 4.6, 6.4, INK);
    ellipse(c, sx, sy, 3.9, 5.7, 'rgb(150,144,132)');
    line(c, x, y - 9, x, y + 4, css(WOOD_DARK), 2.6);
    line(c, x, y, ex, ey, INK, 4.4);
    line(c, x, y, ex, ey, css(lighten(WOOD, 0.1)), 2.8);
    line(c, ex, ey - 4, ex, ey + 2, css(WOOD_DARK), 2);
  },

  pig_farm(c, st, time, working = true) {
    const t = working ? time : 0;
    pig(c, -10 + Math.sin(t * 0.7) * 4, 10, Math.cos(t * 0.7) >= 0 ? 1 : -1, dipAt(t, 0) * 2.4);
    pig(c, 9 + Math.sin(t * 0.55 + 2) * 3, 15, Math.cos(t * 0.55 + 2) >= 0 ? 1 : -1, dipAt(t, 2.5) * 2.4);
    const W = st.hw * 0.82;
    fence(c, [[-W - 2, 8], [-2, 8 + W / 2], [W - 2, 8]], 2, 7);
  },

  cattle_farm(c, st, time, working = true) {
    const t = working ? time : 0;
    cow(c, 22 + Math.sin(t * 0.4 + 2) * 2.5, 5, Math.cos(t * 0.4 + 2) >= 0 ? 1 : -1, dipAt(t, 3) * 5);
    cow(c, 5 + Math.sin(t * 0.5) * 3, 13, Math.cos(t * 0.5) >= 0 ? 1 : -1, dipAt(t, 0.4) * 5);
    fence(c, [[-10, 13], [8, 22], [st.hw * 1.08, 6]], 2, 8);
  },

  goat_farm(c, st, time, working = true) {
    const t = working ? time : 0;
    const hop = (p) => -Math.max(0, Math.sin(t * 1.7 + p) - 0.8) * 16;
    goat(c, 12, -13 + hop(0), -1, dipAt(t, 1.3) * 2);
    goat(c, -5 + Math.sin(t * 0.6) * 4, 10, Math.cos(t * 0.6) >= 0 ? 1 : -1, dipAt(t, 0) * 4);
    goat(c, st.hw * 0.66, 7 + hop(2.4), 1, dipAt(t, 3.6) * 4);
    fence(c, [[-st.hw * 1.08, 1], [0, st.hw * 0.54 + 1], [st.hw * 1.08, 1]], 3, 6);
  },

  chicken_coop(c, st, time, working = true) {
    const t = working ? time : 0;
    hen(c, -22, -1, 1, dipAt(t * 2, 4));
    hen(c, -17, 7, 1, dipAt(t * 2, 0));
    hen(c, -4, 14, -1, dipAt(t * 2, 2.1));
  },

  dairy(c, st, time, working = true) {
    const [x, y] = churnAt(st);
    const d = working ? (1 - Math.cos(time * 4)) * 3.2 : 0;
    line(c, x, y, x, y - 14 + d, INK, 3.6);
    line(c, x, y, x, y - 14 + d, css(lighten(WOOD, 0.15)), 2);
    line(c, x - 6, y - 14 + d, x + 6, y - 14 + d, INK, 3.6);
    line(c, x - 6, y - 14 + d, x + 6, y - 14 + d, css(lighten(WOOD, 0.15)), 2);
  },

  cheesery(c, st, time, working = true) {
    if (!working) return;
    const [x, y] = steamAt(st);
    smoke(c, x, y - 2, time * 0.8, 0.45);
  },

  butcher(c, st, time, working = true) {
    const [x, y] = railAt(st);
    for (let k = -1; k <= 1; k++) {
      const hx = x + k * 7, hy = y - k * 3.5;
      const s = working ? Math.sin(time * 2.6 + k * 1.4) * 3 : 0;
      line(c, hx, hy, hx + s, hy + 8, 'rgb(70,70,76)', 1.2);
      c.beginPath(); c.arc(hx + s, hy + 10.5, 2.6, -Math.PI / 2, Math.PI * 0.95);
      c.strokeStyle = 'rgb(70,70,76)'; c.lineWidth = 1.6; c.stroke();
    }
  },
};

// ---------------------------------------------------------------- style fixes
// RAW STYLES units (before hw*1.15, h*1.6, roof*1.35). Only changed keys.

export const STYLE_FIX = {
  fisher: { h: 11, roof: 10 },
  forager: { h: 9, roof: 16, roofCol: [0.85, 0.69, 0.33] },
  hunter: { hw: 22, h: 11, roof: 15 },
  farm: { h: 13, roof: 13 },
  mill: { hw: 21, h: 32, roof: 11 },
  water_mill: { h: 25, roof: 12 },
  bakery: { hw: 23, h: 13, roof: 12 },
  beekeeper: { hw: 22, h: 10, roof: 8 },
  olive_grove: { hw: 24, h: 11, roof: 8 },
  oil_press: { h: 14, roof: 10 },
  pig_farm: { hw: 25, h: 9, roof: 7 },
  cattle_farm: { hw: 27, h: 16, roof: 14 },
  goat_farm: { h: 10, roof: 9 },
  chicken_coop: { h: 10, roof: 9 },
  dairy: { h: 11, roof: 11 },
  cheesery: { hw: 23, h: 11, roof: 10 },
  butcher: { h: 14, roof: 9 },
};
