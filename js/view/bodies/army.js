// Silhouettes of the headquarters, military, magic and trade buildings.
//
// BODIES[typeId](c, st)   the still picture, drawn once into the sprite. (0,0) is the ground
//                         centre; `st` is the scaled style (styleOf). Each body draws its own
//                         plinth or ground; the soft ground shadows stay with the caller.
// MOVING[typeId](c, st, time)  live parts, drawn every frame with the same origin. No gradients.
//                         Flags and smoke are not here: draw them at ANCHORS with drawFlag / drawSmoke.
// ANCHORS[typeId](st)     { flag: foot of the flag pole, smoke: mouth of the chimney }.
// STYLE_FIX[typeId]       raw STYLES values (before WIDER / TALLER / ROOFIER) that these pictures need.

import { lit } from './lights.js';

export const STYLE_FIX = {
  headquarters: { hw: 40, h: 34, roof: 27 },
  stronghold: { hw: 28 },
  archery_range: { h: 11, roof: 10 },
  mage_hut: { hw: 15, h: 28, roof: 30 },
  thief_den: { h: 12, roof: 6, tex: 'stone' },
  library: { roof: 13 },
  trading_post: { h: 14, roof: 10 },
};

const TAU = Math.PI * 2;
const LIFT = 3;
const BASE = -LIFT;
const INK = 'rgba(34,22,14,0.9)';
const TIMBER = 'rgb(112,76,40)';
const TIMBER_LIT = 'rgb(160,116,66)';
const RED = [0.82, 0.2, 0.16];

// --- small helpers (copies of the ones in art.js) ---------------------------------
const css = (c, a = 1) => {
  const f = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  return `rgba(${f(c[0])},${f(c[1])},${f(c[2])},${a})`;
};
const darken = (c, a) => [c[0] * (1 - a), c[1] * (1 - a), c[2] * (1 - a)];
const lighten = (c, a) => [c[0] + (1 - c[0]) * a, c[1] + (1 - c[1]) * a, c[2] + (1 - c[2]) * a];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const up = (p, h) => [p[0], p[1] - h];

function trace(c, pts) {
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  c.closePath();
}
function poly(c, pts, color) { c.fillStyle = color; trace(c, pts); c.fill(); }
function outline(c, pts, color = INK, width = 1.2) {
  c.strokeStyle = color; c.lineWidth = width; c.lineJoin = 'round'; trace(c, pts); c.stroke();
}
function shape(c, pts, color, width = 1.1) { poly(c, pts, color); outline(c, pts, INK, width); }
function line(c, x1, y1, x2, y2, color, width) {
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
}
function ellipse(c, x, y, rx, ry, color) {
  c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill();
}
const circle = (c, x, y, r, color) => ellipse(c, x, y, r, r, color);
function ring(c, x, y, rx, ry, color = INK, width = 1.1) {
  c.strokeStyle = color; c.lineWidth = width; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.stroke();
}

/** A point on a wall whose bottom edge runs p0 -> p1: u along it, v up it. */
const onWall = (p0, p1, u, v) => [p0[0] + (p1[0] - p0[0]) * u, p0[1] + (p1[1] - p0[1]) * u - v];
const quad = (p0, p1, u0, u1, v0, v1) => [onWall(p0, p1, u0, v0), onWall(p0, p1, u1, v0), onWall(p0, p1, u1, v1), onWall(p0, p1, u0, v1)];

/** Corners of an iso footprint: half length p toward the lower right, q toward the upper right. */
function corners(p, q, cx = 0, cy = 0) {
  return {
    L: [cx - p - q, cy + (q - p) / 2],
    B: [cx + p - q, cy + (p + q) / 2],
    R: [cx + p + q, cy + (p - q) / 2],
    T: [cx - p + q, cy - (p + q) / 2],
  };
}
const diamond = (hw, cx = 0, cy = 0) => corners(hw / 2, hw / 2, cx, cy);

function wallTex(c, kind, p0, p1, h) {
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  c.lineCap = 'butt';
  if (kind === 'log') {
    for (let v = 3.5; v < h; v += 4) {
      line(c, p0[0], p0[1] - v, p1[0], p1[1] - v, 'rgba(30,15,5,0.4)', 1.3);
    }
  } else if (kind === 'stone') {
    let row = 0;
    for (let v = 5; v < h; v += 5, row++) {
      line(c, p0[0], p0[1] - v, p1[0], p1[1] - v, 'rgba(30,30,40,0.3)', 0.9);
      const step = 8 / len;
      for (let u = (row % 2) * step * 0.5 + step * 0.4; u < 1; u += step) {
        const q = onWall(p0, p1, u, v);
        line(c, q[0], q[1], q[0], q[1] + 5, 'rgba(30,30,40,0.26)', 0.9);
      }
    }
  } else if (kind === 'plaster') {
    const beam = 'rgba(78,50,28,0.92)';
    for (const u of [0.025, 0.5, 0.975]) {
      const a = onWall(p0, p1, u, 0);
      line(c, a[0], a[1], a[0], a[1] - h, beam, 1.9);
    }
    for (const v of [h * 0.5, h - 1.2]) line(c, p0[0], p0[1] - v, p1[0], p1[1] - v, beam, 1.9);
  }
}

/** The two walls we see of a block standing on the footprint `k` at height `base`. */
function walls(c, k, h, wall, tex, base = BASE) {
  const L = up(k.L, -base), B = up(k.B, -base), R = up(k.R, -base);
  poly(c, [L, B, up(B, h), up(L, h)], css(darken(wall, 0.27)));
  poly(c, [B, R, up(R, h), up(B, h)], css(wall));
  wallTex(c, tex, L, B, h);
  wallTex(c, tex, B, R, h);
  line(c, B[0], B[1], B[0], B[1] - h, css(lighten(wall, 0.35), 0.6), 1);
  outline(c, [L, B, R, up(R, h), up(B, h), up(L, h)]);
  return { L, B, R };
}

function plinth(c, k) {
  poly(c, [k.L, k.B, up(k.B, LIFT), up(k.L, LIFT)], 'rgb(108,104,98)');
  poly(c, [k.B, k.R, up(k.R, LIFT), up(k.B, LIFT)], 'rgb(146,142,134)');
  outline(c, [k.L, k.B, k.R, up(k.R, LIFT), up(k.T, LIFT), up(k.L, LIFT)], INK, 0.9);
  poly(c, [up(k.L, LIFT), up(k.B, LIFT), up(k.R, LIFT), up(k.T, LIFT)], 'rgb(170,164,152)');
}

function ground(c, hw, color) {
  const k = diamond(hw);
  poly(c, [k.L, k.B, k.R, k.T], color);
  outline(c, [k.L, k.B, k.R, k.T], 'rgba(60,44,24,0.5)', 0.9);
}

/** A gable roof whose ridge runs up to the right, on the footprint `k` with eaves at height y. */
function gable(c, k, y, roofH, color, wall) {
  const cx = (k.L[0] + k.R[0]) / 2, cy = (k.L[1] + k.R[1]) / 2;
  const out = (p) => [cx + (p[0] - cx) * 1.13, cy + (p[1] - cy) * 1.13 + y + 1];
  const L = out(k.L), B = out(k.B), R = out(k.R), T = out(k.T);
  const Pf = up(lerp(L, B, 0.5), roofH), Pb = up(lerp(T, R, 0.5), roofH);
  poly(c, [L, Pf, Pb, T], css(darken(color, 0.12)));
  const gL = up(k.L, -y), gB = up(k.B, -y);
  shape(c, [gL, gB, up(lerp(gL, gB, 0.5), roofH * 0.88)], css(darken(wall, 0.22)));
  poly(c, [B, R, Pb, Pf], css(color));
  poly(c, [B, R, up(R, -2.6), up(B, -2.6)], css(darken(color, 0.55)));
  for (let r = 1; r < 5; r++) {
    const a = lerp(B, Pf, r / 5), b = lerp(R, Pb, r / 5);
    line(c, a[0], a[1], b[0], b[1], css(darken(color, 0.45), 0.6), 1);
  }
  line(c, L[0], L[1], Pf[0], Pf[1], 'rgb(98,64,34)', 2.6);
  line(c, Pf[0], Pf[1], B[0], B[1], 'rgb(98,64,34)', 2.6);
  line(c, Pf[0], Pf[1], Pb[0], Pb[1], css(lighten(color, 0.32)), 2.6);
  outline(c, [L, Pf, B, R, Pb, Pf], INK, 1.3);
}

/** A four sided pointed roof with its eaves round the diamond (hw) at height y. */
function pyramid(c, cx, y, hw, roofH, color) {
  const k = diamond(hw * 1.14, cx, y);
  const A = [cx, y - roofH];
  poly(c, [k.L, k.T, k.R, A], css(darken(color, 0.3)));
  poly(c, [k.L, k.B, A], css(lighten(color, 0.08)));
  poly(c, [k.B, k.R, A], css(darken(color, 0.18)));
  line(c, k.B[0], k.B[1], A[0], A[1], css(lighten(color, 0.3)), 1.4);
  outline(c, [k.L, k.B, k.R, A]);
}

function steps(c, p0, p1, u0, u1, n = 3) {
  for (let i = n - 1; i >= 0; i--) {
    const d = i * 2.6, v = (n - 1 - i) * (LIFT / n);
    const a = onWall(p0, p1, u0 - i * 0.04, v), b = onWall(p0, p1, u1 + i * 0.04, v);
    shape(c, [a, b, [b[0] + d * 0.6, b[1] + d], [a[0] + d * 0.6, a[1] + d]], i % 2 ? 'rgb(178,172,160)' : 'rgb(208,202,188)', 0.8);
  }
}

function door(c, p0, p1, u0, u1, h) {
  const w = (u1 - u0) * 0.14;
  shape(c, quad(p0, p1, u0 - w, u1 + w, 0, h + 1.6), 'rgb(74,46,24)', 1);
  shape(c, quad(p0, p1, u0, u1, 0, h), 'rgb(96,58,30)', 1.2);
  const m0 = onWall(p0, p1, (u0 + u1) / 2, 0);
  line(c, m0[0], m0[1], m0[0], m0[1] - h, 'rgba(20,10,4,0.6)', 0.8);
  const k = onWall(p0, p1, u1 - (u1 - u0) * 0.22, h * 0.45);
  circle(c, k[0], k[1], 1, 'rgb(235,205,115)');
}

function windowQ(c, p0, p1, u0, u1, v0, v1) {
  shape(c, quad(p0, p1, u0, u1, v0, v1), 'rgb(250,210,110)', 1.3);
  const mid = onWall(p0, p1, (u0 + u1) / 2, (v0 + v1) / 2);
  lit(mid[0], mid[1]);
  const a = onWall(p0, p1, (u0 + u1) / 2, v0), b = onWall(p0, p1, (u0 + u1) / 2, v1);
  line(c, a[0], a[1], b[0], b[1], 'rgba(60,35,15,0.75)', 0.9);
}

/** An upright round post or tower body, lit on the left. */
function column(c, x, y, r, h, color) {
  ellipse(c, x, y, r, r * 0.45, css(darken(color, 0.3)));
  poly(c, [[x - r, y], [x - r, y - h], [x, y - h], [x, y + r * 0.45]], css(lighten(color, 0.08)));
  poly(c, [[x, y + r * 0.45], [x, y - h], [x + r, y - h], [x + r, y]], css(darken(color, 0.2)));
  line(c, x - r, y, x - r, y - h, INK, 1);
  line(c, x + r, y, x + r, y - h, INK, 1);
}

function cone(c, x, y, r, h, color) {
  poly(c, [[x - r, y], [x, y - h], [x, y + r * 0.45]], css(lighten(color, 0.08)));
  poly(c, [[x, y + r * 0.45], [x, y - h], [x + r, y]], css(darken(color, 0.22)));
  outline(c, [[x - r, y], [x, y - h], [x + r, y], [x, y + r * 0.45]], INK, 1);
}

function merlons(c, k, y, color, n = 3) {
  const one = (p, lit) => {
    const x = p[0], py = p[1] + y;
    shape(c, [[x - 2.2, py + 1], [x + 2.2, py + 1], [x + 2.2, py - 5.5], [x - 2.2, py - 5.5]],
      css(lit ? lighten(color, 0.1) : darken(color, 0.18)), 0.8);
  };
  for (let i = 0; i <= n; i++) { one(lerp(k.L, k.T, i / n), false); one(lerp(k.T, k.R, i / n), true); }
  for (let i = 0; i <= n; i++) { one(lerp(k.L, k.B, i / n), false); one(lerp(k.B, k.R, i / n), true); }
}

/** A cloth hung from a crossbar, with a swallow tail. */
function banner(c, x, y, w, h, color, sway = 0) {
  shape(c, [[x - w / 2, y], [x + w / 2, y], [x + w / 2 + sway, y + h], [x + sway, y + h - 5], [x - w / 2 + sway, y + h]], css(color), 1);
  line(c, x - w / 2 - 1.5, y, x + w / 2 + 1.5, y, 'rgb(230,196,90)', 2);
}

// --- the headquarters ------------------------------------------------------------
const hallSize = (st) => {
  const hw = st.hw * 0.52; // half width of the central hall
  const top = BASE - st.h - st.roof;
  return { hw, top, wing: st.hw - hw, spire: top - 36 };
};

function headquarters(c, st) {
  const { hw, top, wing, spire } = hallSize(st);
  const wr = 16, wh = st.h * 0.56;
  plinth(c, diamond(st.hw * 1.03));
  // the two wings, lower than the hall
  for (const x of [-(st.hw - wing * 0.72), st.hw - wing * 0.72]) {
    const k = diamond(wing * 0.72, x, 0);
    const f = walls(c, k, wh, st.wall, st.tex);
    // only the outward face: the hall covers the inner one, whose night glow would sit on bare timber
    const [p0, p1] = x < 0 ? [f.L, f.B] : [f.B, f.R];
    windowQ(c, p0, p1, 0.3, 0.7, wh * 0.3, wh * 0.68);
    gable(c, k, BASE - wh, wr, st.roofCol, st.wall);
  }
  // the hall
  const k = diamond(hw);
  const f = walls(c, k, st.h, st.wall, st.tex);
  for (const u of [0.14, 0.62]) windowQ(c, f.L, f.B, u, u + 0.22, st.h * 0.56, st.h * 0.84);
  windowQ(c, f.B, f.R, 0.68, 0.88, st.h * 0.56, st.h * 0.84);
  windowQ(c, f.B, f.R, 0.68, 0.88, st.h * 0.14, st.h * 0.4);
  door(c, f.B, f.R, 0.22, 0.56, 25);
  steps(c, f.B, f.R, 0.12, 0.66, 4);
  gable(c, k, BASE - st.h, st.roof, st.roofCol, st.wall);
  // clock tower on the ridge
  const tw = 10, foot = top + 12, eave = spire + 18;
  const t = diamond(tw, 0, foot);
  const tf = walls(c, t, foot - eave, st.wall, 'none', 0);
  const face = onWall(tf.B, tf.R, 0.5, (foot - eave) * 0.62);
  ellipse(c, face[0], face[1], 4.6, 5.4, 'rgb(252,248,232)');
  ring(c, face[0], face[1], 4.6, 5.4, INK, 1.2);
  line(c, face[0], face[1], face[0], face[1] - 3.8, INK, 1);
  line(c, face[0], face[1], face[0] + 2.8, face[1] + 0.4, INK, 1);
  shape(c, quad(tf.L, tf.B, 0.25, 0.75, (foot - eave) * 0.45, (foot - eave) * 0.82), 'rgb(48,32,24)', 0.8);
  pyramid(c, 0, eave, tw * 1.05, eave - spire, st.roofCol);
  circle(c, 0, spire, 2.2, 'rgb(240,206,90)');
}

// --- the others ------------------------------------------------------------------
function barracks(c, st) {
  const hw = st.hw, hh = hw / 2;
  ground(c, hw * 1.05, 'rgb(186,158,112)');
  const k = corners(hw * 0.3, hw * 0.66, -2, -4);
  plinth(c, k);
  const f = walls(c, k, st.h, st.wall, st.tex);
  for (const u of [0.55, 0.78]) windowQ(c, f.B, f.R, u, u + 0.12, st.h * 0.45, st.h * 0.75);
  door(c, f.B, f.R, 0.14, 0.4, Math.min(20, st.h * 0.75));
  gable(c, k, BASE - st.h, st.roof, st.roofCol, st.wall);
  // two tall banners at the ends
  for (const [x, y] of [[-hw * 0.93, 1], [hw * 0.93, -1]]) {
    const top = y - st.h - st.roof - 2;
    line(c, x, y, x, top, TIMBER, 2.4);
    banner(c, x, top + 2, 10, st.h * 0.9, RED);
    circle(c, x, top, 2, 'rgb(230,196,90)');
  }
  // palisade along the front, open before the door
  const d = diamond(hw * 1.03);
  const stake = (p) => shape(c, [[p[0] - 2.3, p[1]], [p[0] + 2.3, p[1]], [p[0] + 2.3, p[1] - 10], [p[0], p[1] - 14.5], [p[0] - 2.3, p[1] - 10]], 'rgb(150,104,58)', 0.9);
  for (let i = 0; i <= 7; i++) stake(lerp(d.L, d.B, i / 7));
  for (let i = 5; i <= 7; i++) stake(lerp(d.B, d.R, i / 7));
  ellipse(c, -hw * 0.45, hh * 0.98, 6, 2.4, 'rgba(10,20,10,0.3)');
}

function archery_range(c, st) {
  const hw = st.hw, hh = hw / 2;
  ground(c, hw * 1.08, 'rgb(128,164,82)');
  line(c, -hw * 0.45, hh * 0.3, hw * 0.55, -hh * 0.2, 'rgba(196,166,112,0.9)', 7);
  // low shelter on the left
  const k = corners(hw * 0.26, hw * 0.26, -hw * 0.52, -2);
  const post = (p) => line(c, p[0], p[1], p[0], p[1] - st.h, TIMBER, 3);
  post(k.T); post(k.L);
  poly(c, [k.L, k.T, up(k.T, st.h * 0.7), up(k.L, st.h * 0.7)], 'rgb(132,92,52)');
  post(k.B); post(k.R);
  pyramid(c, -hw * 0.52, -2 - st.h, hw * 0.54, st.roof, st.roofCol);
  // two large round targets
  for (const [x, y] of targets(st)) {
    const r = TARGET_R;
    line(c, x - 7, y + r + 6, x, y - 2, TIMBER, 2.4);
    line(c, x + 7, y + r + 6, x, y - 2, TIMBER, 2.4);
    circle(c, x, y, r, 'rgb(226,190,96)');
    ring(c, x, y, r, r, INK, 1.4);
    circle(c, x, y, r * 0.74, 'rgb(248,244,230)');
    circle(c, x, y, r * 0.5, 'rgb(60,110,190)');
    circle(c, x, y, r * 0.26, 'rgb(206,48,40)');
    circle(c, x, y, 1.6, 'rgb(250,216,70)');
  }
}
const TARGET_R = 11;
const targets = (st) => [[2, -st.hw * 0.5], [st.hw * 0.68, -st.hw * 0.17]];

function guard_tower(c, st) {
  plinth(c, diamond(st.hw * 1.12));
  const hw = st.hw * 0.86;
  const f = walls(c, diamond(hw), st.h - 8, st.wall, st.tex);
  for (const [p0, p1] of [[f.L, f.B], [f.B, f.R]]) {
    for (const v of [0.45, 0.72]) poly(c, quad(p0, p1, 0.44, 0.58, st.h * v, st.h * v + 9), 'rgb(28,20,18)');
  }
  door(c, f.B, f.R, 0.2, 0.62, 17);
  // the overhanging fighting top
  const y = BASE - st.h + 8;
  const k = diamond(st.hw * 1.1, 0, y);
  walls(c, k, 8, st.wall, 'none', 0);
  poly(c, [up(k.L, 8), up(k.B, 8), up(k.R, 8), up(k.T, 8)], css(darken(st.wall, 0.22)));
  merlons(c, diamond(st.hw * 1.04), y - 8, st.wall, 2);
}

function watchtower(c, st) {
  const hw = st.hw, deck = BASE - st.h * 0.7, eave = BASE - st.h;
  const foot = diamond(hw * 1.05), top = diamond(hw * 0.68, 0, deck);
  ground(c, hw * 1.15, 'rgb(150,130,90)');
  const strut = (a, b, w, col = TIMBER) => { line(c, a[0], a[1], b[0], b[1], INK, w + 1.2); line(c, a[0], a[1], b[0], b[1], col, w); };
  // back leg and braces first
  strut(foot.T, top.T, 1.8);
  for (const [a, b] of [['L', 'T'], ['T', 'R']]) strut(foot[a], lerp(foot[b], top[b], 0.5), 1.2);
  for (const [a, b] of [['L', 'B'], ['B', 'R']]) {
    for (const [u, v] of [[0, 0.5], [0.5, 1]]) {
      strut(lerp(foot[a], top[a], u), lerp(foot[b], top[b], v), 1.2);
      strut(lerp(foot[b], top[b], u), lerp(foot[a], top[a], v), 1.2);
    }
  }
  for (const key of ['L', 'R', 'B']) strut(foot[key], top[key], 2.6, key === 'L' ? TIMBER_LIT : TIMBER);
  // ladder up the lit side
  const a = lerp(foot.B, foot.R, 0.35), b = lerp(top.B, top.R, 0.35);
  for (const dx of [-3, 3]) strut([a[0] + dx, a[1] + 1], [b[0] + dx, b[1]], 1.2, TIMBER_LIT);
  for (let i = 1; i < 10; i++) {
    const p = lerp(a, b, i / 10);
    line(c, p[0] - 3, p[1], p[0] + 3, p[1], TIMBER_LIT, 1.2);
  }
  // platform, posts and roof
  const d = diamond(hw * 1.02, 0, deck);
  walls(c, d, 4, [0.68, 0.5, 0.32], 'none', 0);
  poly(c, [up(d.L, 4), up(d.B, 4), up(d.R, 4), up(d.T, 4)], 'rgb(150,108,62)');
  for (const p of [d.T, d.L, d.R, d.B]) strut(up(p, 4), [p[0] * 0.95, p[1] - (deck - eave)], 1.8);
  for (const [p, q] of [[d.L, d.B], [d.B, d.R]]) strut(up(p, 11), up(q, 11), 1.6, TIMBER_LIT);
  pyramid(c, 0, eave, hw * 1.1, st.roof, st.roofCol);
}

function stronghold(c, st) {
  const hw = st.hw * 0.84, hh = hw / 2, curtain = st.h * 0.55, turret = st.h * 0.82;
  plinth(c, diamond(st.hw * 1.05));
  const k = diamond(hw);
  const corner = (p) => {
    const x = p[0], y = p[1] + BASE;
    column(c, x, y, 6, turret, st.wall);
    poly(c, [[x - 2.4, y - turret + 7], [x - 0.6, y - turret + 7.6], [x - 0.6, y - turret + 15], [x - 2.4, y - turret + 14.4]], 'rgb(24,18,20)');
    cone(c, x, y - turret, 8, st.roof * 0.62, st.roofCol);
  };
  corner(k.T);
  // the keep, behind the front wall and above it
  const inner = diamond(hw * 0.54, 0, -hh * 0.14);
  const kf = walls(c, inner, st.h, st.wall, st.tex);
  for (const [p0, p1] of [[kf.L, kf.B], [kf.B, kf.R]]) windowQ(c, p0, p1, 0.38, 0.62, st.h * 0.72, st.h * 0.9);
  pyramid(c, 0, BASE - st.h - hh * 0.14, hw * 0.54, st.roof, st.roofCol);
  corner(k.L); corner(k.R);
  const f = walls(c, k, curtain, st.wall, st.tex);
  merlons(c, { L: k.L, B: k.B, R: k.R, T: k.B }, BASE - curtain, st.wall, 3);
  // arched gate with a portcullis
  const arch = [onWall(f.B, f.R, 0.3, 0), onWall(f.B, f.R, 0.72, 0), onWall(f.B, f.R, 0.72, curtain * 0.6), onWall(f.B, f.R, 0.51, curtain * 0.92), onWall(f.B, f.R, 0.3, curtain * 0.6)];
  shape(c, arch, 'rgb(34,24,22)', 2.2);
  for (const u of [0.39, 0.51, 0.63]) {
    const a = onWall(f.B, f.R, u, 1), b = onWall(f.B, f.R, u, curtain * 0.7);
    line(c, a[0], a[1], b[0], b[1], 'rgb(150,150,160)', 1);
  }
  const a = onWall(f.B, f.R, 0.3, curtain * 0.34), b = onWall(f.B, f.R, 0.72, curtain * 0.34);
  line(c, a[0], a[1], b[0], b[1], 'rgb(150,150,160)', 1);
  corner(k.B);
}

function mage_hut(c, st) {
  const hw = st.hw, h = st.h;
  ground(c, hw * 1.2, 'rgb(130,128,120)');
  // three leaning storeys
  const parts = [[0, BASE, hw * 0.74, 0.44], [3.5, BASE - h * 0.4, hw * 0.56, 0.34], [-2.5, BASE - h * 0.7, hw * 0.62, 0.3]];
  parts.forEach(([x, y, r, len], i) => {
    const k = diamond(r, x, y - BASE);
    const f = walls(c, k, h * len, st.wall, st.tex);
    if (i === 0) door(c, f.B, f.R, 0.2, 0.8, 15);
    else {
      const w = onWall(f.B, f.R, 0.5, h * len * 0.5);
      ellipse(c, w[0], w[1], 2.8, 4, 'rgb(250,214,120)');
      ring(c, w[0], w[1], 2.8, 4, INK, 1.2);
    }
  });
  // tall pointed hat with a bent tip
  const y = BASE - h, apex = y - st.roof;
  const brim = hw * 0.94;
  ellipse(c, -2.5, y, brim, brim * 0.42, css(darken(st.roofCol, 0.3)));
  ring(c, -2.5, y, brim, brim * 0.42);
  shape(c, [[-2.5 - brim * 0.74, y], [-6, y - st.roof * 0.55], [-2, apex + 4], [9, apex + 7], [2, apex + 11], [3, y - st.roof * 0.5], [-2.5 + brim * 0.74, y], [-2.5, y + brim * 0.3]], css(st.roofCol), 1.4);
  poly(c, [[-2.5, y + brim * 0.28], [-1, apex + 6], [3, y - st.roof * 0.5], [-2.5 + brim * 0.72, y]], 'rgba(20,8,50,0.3)');
  for (const [x, v] of [[-7, 0.22], [-2, 0.55]]) {
    const yy = y - st.roof * v;
    poly(c, [[x, yy - 3], [x + 1, yy - 1], [x + 3, yy], [x + 1, yy + 1], [x, yy + 3], [x - 1, yy + 1], [x - 3, yy], [x - 1, yy - 1]], 'rgb(255,230,120)');
  }
}

function healer(c, st) {
  const hw = st.hw, hh = hw / 2, r = hw * 0.74, h = st.h;
  ground(c, hw * 1.08, 'rgb(150,166,100)');
  column(c, -2, BASE, r, h, st.wall);
  // door on the lower right
  shape(c, [[4, 6], [13, 3], [13, -9], [8.5, -12], [4, -8]], 'rgb(104,68,38)', 1.3);
  shape(c, [[-13, -2], [-6, 0], [-6, -10], [-13, -12]], 'rgb(250,214,120)', 1.1);
  // tent roof with a scalloped hem
  const eave = BASE - h, rr = r * 1.22, apex = eave - st.roof - 4;
  const hem = [[-2 - rr, eave]];
  for (let i = 1; i <= 7; i++) {
    const a = Math.PI - (i / 7) * Math.PI;
    hem.push([-2 + Math.cos(a) * rr, eave + Math.sin(a) * rr * 0.38]);
  }
  c.fillStyle = 'rgb(248,244,232)';
  c.beginPath();
  c.moveTo(-2, apex);
  c.lineTo(hem[0][0], hem[0][1]);
  for (let i = 1; i < hem.length; i++) c.quadraticCurveTo((hem[i - 1][0] + hem[i][0]) / 2, (hem[i - 1][1] + hem[i][1]) / 2 + 5, hem[i][0], hem[i][1]);
  c.closePath();
  c.fill();
  c.strokeStyle = INK; c.lineWidth = 1.3; c.stroke();
  for (const i of [1, 3, 5]) poly(c, [[-2, apex], hem[i], hem[i + 1]], css(st.roofCol, 0.85));
  circle(c, -2, apex - 1, 2.4, css(st.roofCol));
  // herb beds
  for (const [x, y] of [[-hw * 0.5, hh * 0.82], [hw * 0.04, hh * 1.05]]) {
    const k = corners(3, 6, x, y);
    shape(c, [k.L, k.B, k.R, k.T], 'rgb(112,78,48)', 0.9);
    for (let i = 0; i < 3; i++) {
      const p = lerp(k.L, k.R, 0.2 + i * 0.3);
      circle(c, p[0], p[1] - 2, 2.4, i % 2 ? 'rgb(98,168,72)' : 'rgb(64,140,62)');
    }
  }
  // large green cross sign
  const sx = hw * 0.8, sy = -h * 0.75 - 4;
  line(c, sx, 6, sx, sy, TIMBER, 2.6);
  circle(c, sx, sy - 2, 10.5, 'rgb(252,250,242)');
  ring(c, sx, sy - 2, 10.5, 10.5, INK, 1.4);
  poly(c, [[sx - 2.8, sy - 10], [sx + 2.8, sy - 10], [sx + 2.8, sy - 4.8], [sx + 8, sy - 4.8], [sx + 8, sy + 0.8], [sx + 2.8, sy + 0.8], [sx + 2.8, sy + 6], [sx - 2.8, sy + 6], [sx - 2.8, sy + 0.8], [sx - 8, sy + 0.8], [sx - 8, sy - 4.8], [sx - 2.8, sy - 4.8]], 'rgb(38,150,76)');
  // pot on the fire
  const [px, py] = potAt(st);
  line(c, px - 6, py + 5, px + 6, py + 2, TIMBER, 2);
  ellipse(c, px, py, 5.5, 4.6, 'rgb(56,54,60)');
  ellipse(c, px, py - 3.4, 4.6, 1.8, 'rgb(150,190,130)');
  ring(c, px, py - 3.4, 4.6, 1.8, INK, 1);
}
const potAt = (st) => [-st.hw * 0.86, st.hw * 0.12];

const mastAt = (st) => [-st.hw * 0.62, BASE - st.h - st.roof - 22];

function explorer_post(c, st) {
  const hw = st.hw, hh = hw / 2;
  ground(c, hw * 1.08, 'rgb(164,148,104)');
  // lookout mast behind the cabin
  const [mx, my] = mastAt(st);
  line(c, mx, -2, mx, my, INK, 4.6);
  line(c, mx, -2, mx, my, TIMBER_LIT, 3);
  line(c, mx - 9, -2, mx, my + 20, TIMBER, 1.2);
  const nest = my + 14;
  shape(c, [[mx - 7, nest], [mx, nest + 3], [mx + 7, nest], [mx + 6, nest - 7], [mx, nest - 4], [mx - 6, nest - 7]], 'rgb(160,112,62)');
  const k = diamond(hw * 0.68, -2, -2);
  plinth(c, k);
  const f = walls(c, k, st.h, [0.72, 0.54, 0.34], 'log');
  windowQ(c, f.L, f.B, 0.34, 0.66, st.h * 0.38, st.h * 0.76);
  door(c, f.B, f.R, 0.26, 0.66, Math.min(18, st.h * 0.72));
  gable(c, k, BASE - st.h, st.roof, st.roofCol, st.wall);
  // large hanging map board
  const x = hw * 0.4, y = -15;
  for (const px of [x, x + 23]) line(c, px, px === x ? 13 : 8, px, y - 4, TIMBER, 2.4);
  line(c, x - 2, y - 3, x + 25, y - 3, TIMBER, 2.6);
  shape(c, [[x + 2, y], [x + 21, y], [x + 21, y + 17], [x + 2, y + 17]], 'rgb(238,222,180)', 1.4);
  poly(c, [[x + 4, y + 5], [x + 9, y + 2], [x + 13, y + 6], [x + 10, y + 11], [x + 5, y + 10]], 'rgb(120,160,90)');
  line(c, x + 8, y + 13, x + 17, y + 6, 'rgb(150,70,50)', 1.1);
  line(c, x + 15, y + 4, x + 19, y + 8, 'rgb(196,44,36)', 1.6);
  line(c, x + 19, y + 4, x + 15, y + 8, 'rgb(196,44,36)', 1.6);
  ellipse(c, -hw * 0.3, hh * 0.9, 5, 2, 'rgb(130,112,80)');
}

const lanternAt = (st) => [-st.hw * 0.6, -st.h * 0.5];

function thief_den(c, st) {
  const hw = st.hw, hh = hw / 2, h = st.h, w = st.wall;
  ground(c, hw * 1.08, 'rgb(112,100,84)');
  ellipse(c, 0, 1, hw * 0.82, hh * 0.72, 'rgb(46,38,40)');
  // broken back walls, jagged along the top
  const d = diamond(hw * 0.92);
  const jag = (p0, p1, hs, color) => {
    const pts = [p0, p1];
    for (let i = hs.length - 1; i >= 0; i--) pts.push(onWall(p0, p1, i / (hs.length - 1), hs[i]));
    shape(c, pts, color, 1.3);
    wallTex(c, 'stone', p0, p1, Math.min(...hs) + 1);
  };
  jag(d.L, d.T, [h * 0.45, h * 0.9, h * 0.7, h * 1.15, h * 1.05], css(darken(w, 0.2)));
  jag(d.T, d.R, [h * 1.05, h * 1.6, h * 0.8, h * 0.95, h * 0.3], css(w));
  // the hooded doorway, lower right
  shape(c, [[1, 9], [18, 1], [19, -h * 0.8], [11, -h - 7], [2, -h * 0.7]], css(darken(w, 0.1)), 1.3);
  shape(c, [[5, 7], [15, 2], [15, -h * 0.55], [10, -h * 0.85], [5, -h * 0.4]], 'rgb(14,10,14)', 1);
  shape(c, [[-1, -h * 0.55], [11, -h - 9], [22, -h * 0.75], [18, -h * 0.5], [11, -h * 0.9], [3, -h * 0.35]], css(st.roofCol), 1.3);
  // low front wall stub and rubble
  const e = diamond(hw * 0.96);
  jag(e.L, lerp(e.L, e.B, 0.72), [h * 0.6, h * 0.25, h * 0.45, h * 0.12], css(darken(w, 0.12)));
  for (const [x, y, r] of [[hw * 0.7, 4, 4], [hw * 0.55, 9, 2.8], [2, hh * 0.86, 3.4]]) {
    shape(c, [[x - r, y], [x - r * 0.4, y - r], [x + r * 0.7, y - r * 0.7], [x + r, y + 1], [x, y + r * 0.6]], css(lighten(w, 0.1)), 0.9);
  }
  const [lx, ly] = lanternAt(st);
  line(c, lx - 5, 6, lx - 5, ly - 8, TIMBER, 2.2);
  line(c, lx - 5, ly - 8, lx + 1, ly - 6, TIMBER, 1.6);
  shape(c, [[lx - 2.5, ly - 4], [lx + 4.5, ly - 4], [lx + 3.5, ly + 4], [lx - 1.5, ly + 4]], 'rgb(240,170,70)', 1.3);
}

const libraryFront = (st) => diamond(st.hw * 0.84, 0, -2);

function library(c, st) {
  const hw = st.hw;
  plinth(c, diamond(hw * 1.04));
  const k = libraryFront(st);
  const f = walls(c, k, st.h, darken(st.wall, 0.14), 'none');
  for (const u of [0.28, 0.66]) windowQ(c, f.L, f.B, u - 0.08, u + 0.08, st.h * 0.3, st.h * 0.74);
  door(c, f.B, f.R, 0.36, 0.62, 19);
  steps(c, f.L, f.B, 0.02, 0.98, 3);
  steps(c, f.B, f.R, 0.02, 0.98, 3);
  // columns before both faces
  const post = (p0, p1, u) => {
    const p = onWall(p0, p1, u, 0);
    column(c, p[0], p[1] + 2, 2.6, st.h - 1, [0.98, 0.95, 0.86]);
  };
  for (const u of [0.06, 0.48, 0.92]) post(f.L, f.B, u);
  for (const u of [0.06, 0.24, 0.92]) post(f.B, f.R, u);
  // entablature, then the low dome
  const y = BASE - st.h - 2;
  const top = diamond(hw * 0.92, 0, y);
  walls(c, top, 5, st.wall, 'none', 0);
  poly(c, [up(top.L, 5), up(top.B, 5), up(top.R, 5), up(top.T, 5)], css(lighten(st.wall, 0.2)));
  const dy = y - 5, rx = hw * 0.64;
  const dome = (r, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(-r, dy);
    c.ellipse(0, dy, r, st.roof, 0, Math.PI, TAU);
    c.ellipse(0, dy, r, r * 0.3, 0, 0, Math.PI);
    c.fill();
  };
  dome(rx, css(st.roofCol));
  c.strokeStyle = INK; c.lineWidth = 1.3; c.stroke();
  c.strokeStyle = css(lighten(st.roofCol, 0.35)); c.lineWidth = 1.2;
  for (const s of [0.66, 0.24]) { c.beginPath(); c.ellipse(0, dy, rx * s, st.roof, 0, Math.PI, Math.PI * 1.5); c.stroke(); }
  c.beginPath(); c.ellipse(0, dy, rx * 0.4, st.roof, 0, Math.PI * 1.5, TAU); c.stroke();
  line(c, 0, dy - st.roof, 0, dy - st.roof - 7, 'rgb(214,176,76)', 2);
  circle(c, 0, dy - st.roof - 8, 2.4, 'rgb(240,206,90)');
}

const canopy = (st) => diamond(st.hw * 1.06, 0, BASE - st.h - 6);

function trading_post(c, st) {
  const hw = st.hw, hh = hw / 2;
  ground(c, hw * 1.06, 'rgb(184,160,116)');
  const k = canopy(st);
  const post = (p) => {
    const x = p[0] * 0.86, y = p[1] - (BASE - st.h - 6);
    line(c, x, y * 0.86, x, y * 0.86 + BASE - st.h - 6, INK, 4);
    line(c, x, y * 0.86, x, y * 0.86 + BASE - st.h - 6, TIMBER_LIT, 2.6);
  };
  post(k.T);
  // counter
  const n = corners(hw * 0.18, hw * 0.42, 2, 3);
  const f = walls(c, n, 11, [0.7, 0.5, 0.3], 'none', 0);
  for (const u of [0.25, 0.5, 0.75]) { const a = onWall(f.B, f.R, u, 0); line(c, a[0], a[1], a[0], a[1] - 11, 'rgba(40,20,5,0.4)', 1); }
  poly(c, [up(n.L, 11), up(n.B, 11), up(n.R, 11), up(n.T, 11)], 'rgb(214,172,112)');
  outline(c, [up(n.L, 11), up(n.B, 11), up(n.R, 11), up(n.T, 11)], INK, 1);
  post(k.L); post(k.R);
  // striped canopy: a low peak with a hem
  const peak = [0, BASE - st.h - 6 - st.roof - 4];
  const rim = [k.L, lerp(k.L, k.B, 0.34), lerp(k.L, k.B, 0.67), k.B, lerp(k.B, k.R, 0.34), lerp(k.B, k.R, 0.67), k.R];
  poly(c, [k.L, k.T, k.R, peak], 'rgb(140,40,36)');
  for (let i = 0; i < 6; i++) {
    const col = i % 2 ? 'rgb(250,244,228)' : 'rgb(198,50,42)';
    poly(c, [peak, rim[i], rim[i + 1]], col);
    poly(c, [rim[i], rim[i + 1], up(rim[i + 1], -5), up(lerp(rim[i], rim[i + 1], 0.5), -8), up(rim[i], -5)], col);
  }
  outline(c, [peak, k.L, k.B, k.R], INK, 1.3);
  // large balance scales standing before the counter
  const x = -hw * 0.36, y = hh * 0.88;
  ellipse(c, x, y, 6, 2.4, 'rgb(90,74,40)');
  line(c, x, y, x, y - 23, INK, 3.8);
  line(c, x, y, x, y - 23, 'rgb(228,190,80)', 2.4);
  line(c, x - 12, y - 19, x + 12, y - 25, INK, 3.4);
  line(c, x - 12, y - 19, x + 12, y - 25, 'rgb(228,190,80)', 2);
  for (const [px, py] of [[x - 12, y - 19], [x + 12, y - 25]]) {
    line(c, px, py, px - 6, py + 11, 'rgb(90,74,40)', 0.9);
    line(c, px, py, px + 6, py + 11, 'rgb(90,74,40)', 0.9);
    shape(c, [[px - 7, py + 11], [px + 7, py + 11], [px + 3.5, py + 14.5], [px - 3.5, py + 14.5]], 'rgb(228,190,80)', 1);
  }
  circle(c, x, y - 24, 2.4, 'rgb(255,224,120)');
}

export const BODIES = {
  headquarters, barracks, archery_range, guard_tower, watchtower, stronghold,
  mage_hut, healer, explorer_post, thief_den, library, trading_post,
};

export const ANCHORS = {
  headquarters: (st) => ({ flag: [0, hallSize(st).spire], smoke: [st.hw * 0.3, BASE - st.h - st.roof * 0.5] }),
  barracks: (st) => ({ flag: [0, BASE - st.h - st.roof - 4] }),
  guard_tower: (st) => ({ flag: [0, BASE - st.h - 2] }),
  watchtower: (st) => ({ flag: [0, BASE - st.h - st.roof] }),
  stronghold: (st) => ({ flag: [0, BASE - st.h - st.roof - st.hw * 0.06], smoke: [-st.hw * 0.42, BASE - st.h * 0.82 - st.roof * 0.62 - 3] }),
};

export const MOVING = {
  // banner on the hall's left front; pass the owner's [r,g,b] as `color`
  headquarters(c, st, time, color = RED) {
    const { hw } = hallSize(st);
    banner(c, -hw * 0.46, BASE + hw * 0.27 - st.h * 0.52, 11, st.h * 0.4, color, Math.sin(time * 1.6) * 1.2);
  },
  // training dummy rocking; foot at (-hw*0.45, hw*0.49)
  barracks(c, st, time) {
    c.save();
    c.translate(-st.hw * 0.45, st.hw * 0.49);
    c.rotate(Math.sin(time * 3.2) * 0.16);
    line(c, 0, 0, 0, -13, TIMBER, 2.4);
    line(c, -7, -11, 7, -11, TIMBER, 2);
    ellipse(c, 0, -9, 3.8, 5, 'rgb(214,180,110)');
    circle(c, 0, -17, 3.4, 'rgb(226,196,128)');
    ring(c, 0, -17, 3.4, 3.4, INK, 0.9);
    c.restore();
  },
  // an arrow flies from the shelter and sticks in one target, then the other
  archery_range(c, st, time) {
    const T = targets(st), n = Math.floor(time / 1.4), p = (time / 1.4) - n;
    const [tx, ty] = T[n & 1];
    const sx = -st.hw * 0.4, sy = -st.h * 0.5;
    const at = (u) => [sx + (tx - sx) * u, sy + (ty - sy) * u - Math.sin(u * Math.PI) * 9];
    const u = Math.min(1, p * 3);
    const head = at(u), tail = at(u - 0.2);
    line(c, tail[0], tail[1], head[0], head[1], 'rgb(70,44,22)', 1.6);
    circle(c, tail[0], tail[1], 1.7, 'rgb(236,80,70)');
  },
  // hanging lamp under the roof, at (0, -3 - h + 9)
  watchtower(c, st, time) {
    const y = BASE - st.h + 9, a = 0.22 + Math.sin(time * 7) * 0.05 + Math.sin(time * 13) * 0.03;
    circle(c, 0, y, 8, `rgba(255,180,60,${a.toFixed(2)})`);
    line(c, 0, y - 7, 0, y - 3, INK, 1);
    ellipse(c, 0, y, 2.6, 3.2, 'rgb(255,220,110)');
  },
  // crystal floating beside the hat, at (hw*0.95, -3 - h - 8)
  mage_hut(c, st, time) {
    const x = st.hw * 0.95, y = BASE - st.h - 8 + Math.sin(time * 2) * 3;
    const a = 0.2 + Math.sin(time * 3) * 0.08;
    circle(c, x, y, 11, `rgba(150,220,255,${a.toFixed(2)})`);
    shape(c, [[x, y - 9], [x + 5, y - 2], [x, y + 9], [x - 5, y - 2]], 'rgb(120,206,240)', 1.1);
    poly(c, [[x, y - 9], [x, y + 9], [x - 5, y - 2]], 'rgb(196,240,255)');
  },
  // steam from the pot at potAt
  healer(c, st, time) {
    const [x, y] = potAt(st);
    for (let i = 0; i < 3; i++) {
      const p = (time * 0.45 + i / 3) % 1;
      circle(c, x + Math.sin(p * 6 + i) * 2.5, y - 5 - p * 17, 1.6 + p * 3, `rgba(240,246,240,${((1 - p) * 0.55).toFixed(2)})`);
    }
  },
  // pennant at the head of the lookout mast, mastAt
  explorer_post(c, st, time) {
    const [x, y] = mastAt(st);
    const w = Math.sin(time * 5) * 2;
    shape(c, [[x, y], [x + 9, y + 1.5 + w * 0.6], [x + 18, y + 4 + w], [x + 8, y + 6 + w * 0.6], [x, y + 8]], css(RED), 0.9);
  },
  // lantern flicker, at lanternAt
  thief_den(c, st, time) {
    const [x, y] = lanternAt(st);
    const a = 0.24 + Math.sin(time * 11) * 0.07 + Math.sin(time * 17.3) * 0.06;
    circle(c, x + 1, y, 10, `rgba(255,170,60,${a.toFixed(2)})`);
    ellipse(c, x + 1, y + 0.5, 1.6, 2.6 + Math.sin(time * 9) * 0.6, 'rgb(255,240,170)');
  },
  // the two windows on the shaded face breathe light
  library(c, st, time) {
    const k = libraryFront(st), L = up(k.L, LIFT), B = up(k.B, LIFT);
    const a = 0.22 + Math.sin(time * 1.8) * 0.16;
    for (const u of [0.28, 0.66]) poly(c, quad(L, B, u - 0.08, u + 0.08, st.h * 0.3, st.h * 0.74), `rgba(255,250,190,${a.toFixed(2)})`);
  },
  // loose ends of cloth flapping at the two front corners of the canopy
  trading_post(c, st, time) {
    const k = canopy(st);
    for (const [p, dir] of [[k.L, -1], [k.R, 1]]) {
      const w = Math.sin(time * 5 + dir) * 2.4;
      shape(c, [[p[0], p[1]], [p[0] + dir * 5, p[1] + 5 + w * 0.4], [p[0] + dir * (7 + w * 0.5), p[1] + 13 + w], [p[0], p[1] + 6]], 'rgb(198,50,42)', 0.9);
    }
  },
};
