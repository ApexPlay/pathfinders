// Building pictures for the wood and stone trades: woodcutter, forester, stonecutter,
// quarry, sawmill, house and storage (design pf2, section 4a).
//
// BODIES[typeId](c, st, cast = true)  the still picture, for the cached sprite. The origin is the
//                                     building's ground point, st = styleOf(typeId) (scaled sizes).
// MOVING[typeId](c, st, time)         the live part, same origin. time === 0 means at rest: solid
//                                     parts (saplings, blade, hanging block) are drawn still, loose
//                                     particles (chips, dust, sawdust, smoke) are not drawn at all.
//                                     Call it with time 0 for idle buildings and still pictures,
//                                     because these parts are NOT part of the body sprite.
// ANCHORS[typeId](st)                 [x, y] where the moving part sits.
// STYLE_FIX[typeId]                   raw (unscaled) STYLES values to merge over art.js's.
//
// Nothing is imported from art.js, so art.js can import this file without a cycle;
// the small drawing helpers below are copies of its.

import { lit } from './lights.js';

export const STYLE_FIX = {
  storage: { hw: 29, h: 15, roof: 13 },
  house: { hw: 19, h: 13, roof: 21 },
  woodcutter: { hw: 24, h: 16, roof: 8 },
  forester: { hw: 23, h: 14, roof: 14 },
  stonecutter: { hw: 23, h: 17, roof: 9 },
  quarry: { hw: 22, h: 24, roof: 6 },
  sawmill: { hw: 27, h: 18, roof: 13 },
};

// --- Helpers ---------------------------------------------------------------------
const TAU = Math.PI * 2;
const LIFT = 3;
const INK = 'rgba(34,22,14,0.9)';
const css = (c, a = 1) => {
  const f = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  return `rgba(${f(c[0])},${f(c[1])},${f(c[2])},${a})`;
};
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
function poly(c, pts, color) { c.fillStyle = color; path(c, pts); c.fill(); }
function outline(c, pts, color = INK, width = 1.2) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineJoin = 'round';
  path(c, pts);
  c.stroke();
}
function shape(c, pts, color, width = 1.1) { poly(c, pts, color); outline(c, pts, INK, width); }
function line(c, a, b, color, width) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(a[0], a[1]);
  c.lineTo(b[0], b[1]);
  c.stroke();
}
/** A round timber with a dark edge and a lit side. */
function beam(c, a, b, width, color = 'rgb(128,86,46)') {
  line(c, a, b, INK, width + 1.8);
  line(c, a, b, color, width);
  line(c, [a[0] - width * 0.22, a[1]], [b[0] - width * 0.22, b[1]], 'rgba(255,224,170,0.35)', width * 0.3);
}
function ellipse(c, x, y, rx, ry, color) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fill();
}
const circle = (c, x, y, r, color) => ellipse(c, x, y, r, r, color);
function ring(c, x, y, rx, ry, color, width) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.stroke();
}

function softShadow(c, x, y, rx, ry, a) {
  c.save();
  c.translate(x, y);
  c.scale(1, ry / rx);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(10,20,10,${a})`);
  g.addColorStop(0.55, `rgba(10,20,10,${a * 0.65})`);
  g.addColorStop(1, 'rgba(10,20,10,0)');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, rx, 0, TAU);
  c.fill();
  c.restore();
}
function shadows(c, hw, cast) {
  const hh = hw / 2;
  if (cast) softShadow(c, hw * 0.45, hh * 0.35, hw * 1.35, hh * 1.15, 0.24);
  softShadow(c, 1, 2, hw * 1.25, hh * 1.2, 0.26);
}

/**
 * The four corners of an iso rectangle centred on (x, y): half length a along the
 * down-right axis, b along the up-right axis. With a = b = hw/2 it is the building's diamond.
 */
function plot(x, y, a, b) {
  return {
    L: [x - a - b, y - (a - b) / 2 + (a - b) / 2],
    B: [x + a - b, y + (a + b) / 2],
    R: [x + a + b, y + (a - b) / 2],
    T: [x - a + b, y - (a + b) / 2],
  };
}
/** A flat patch of ground (soil, floor, chips). */
function patch(c, x, y, a, b, color) {
  const p = plot(x, y, a, b);
  poly(c, [p.L, p.B, p.R, p.T], color);
}

/** Courses or boards drawn along one wall face p0 -> p1. */
function texture(c, kind, p0, p1, h) {
  const at = (u, v) => [p0[0] + (p1[0] - p0[0]) * u, p0[1] + (p1[1] - p0[1]) * u - v];
  if (kind === 'stone') {
    for (let v = 5, row = 0; v < h; v += 5, row++) {
      line(c, at(0, v), at(1, v), 'rgba(30,30,40,0.3)', 0.9);
      for (let u = row % 2 ? 0.15 : 0.3; u < 1; u += 0.3) line(c, at(u, v), at(u, v - 5), 'rgba(30,30,40,0.26)', 0.9);
    }
  } else if (kind === 'plank') {
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    for (let u = 4.6 / len; u < 1; u += 4.6 / len) line(c, at(u, 0), at(u, h), 'rgba(40,20,5,0.3)', 0.9);
  } else {
    const col = 'rgba(78,50,28,0.92)';
    for (const u of [0.04, 0.96]) line(c, at(u, 0), at(u, h), col, 2.2);
    line(c, at(0, h - 1.2), at(1, h - 1.2), col, 2.2);
  }
}

/** The two visible walls of a box, with plinth. */
function walls(c, p, h, wall, tex) {
  const { L, B, R } = p;
  shape(c, [L, B, up(B, LIFT), up(L, LIFT)], 'rgb(108,104,98)', 1);
  shape(c, [B, R, up(R, LIFT), up(B, LIFT)], 'rgb(146,142,134)', 1);
  const l = up(L, LIFT), b = up(B, LIFT), r = up(R, LIFT);
  poly(c, [l, b, up(b, h), up(l, h)], css(darken(wall, 0.26)));
  poly(c, [b, r, up(r, h), up(b, h)], css(wall));
  texture(c, tex, l, b, h);
  texture(c, tex, b, r, h);
  outline(c, [l, b, up(b, h), up(l, h)]);
  outline(c, [b, r, up(r, h), up(b, h)]);
}

/** A door on the face p0 -> p1, centred at u, `wide` pixels wide. */
function door(c, p0, p1, u, wide, h) {
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const d = wide / len / 2;
  const a = lerp(p0, p1, u - d), b = lerp(p0, p1, u + d);
  shape(c, [a, b, up(b, h), up(a, h)], 'rgb(92,56,28)', 1.4);
  for (const f of [0.33, 0.66]) line(c, lerp(a, b, f), up(lerp(a, b, f), h - 1), 'rgba(20,10,4,0.5)', 0.8);
  const k = lerp(a, b, 0.8);
  circle(c, k[0], k[1] - h * 0.45, 1, 'rgb(235,205,115)');
}

/** A lit window on the face p0 -> p1, centred at u, its sill v above the bottom edge. */
function windowAt(c, p0, p1, u, v, wide = 8, tall = 9) {
  const d = wide / Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 2;
  const a = up(lerp(p0, p1, u - d), v), b = up(lerp(p0, p1, u + d), v);
  shape(c, [a, b, up(b, tall), up(a, tall)], 'rgb(250,206,108)', 1.3);
  const m = lerp(a, b, 0.5);
  lit(m[0], m[1] - tall / 2);
  line(c, m, up(m, tall), 'rgba(60,35,15,0.75)', 0.9);
  line(c, up(a, tall / 2), up(b, tall / 2), 'rgba(60,35,15,0.75)', 0.9);
  return [a, b];
}

/** Shingle courses between an eave (e0 -> e1) and a ridge (r0 -> r1). */
function courses(c, e0, e1, r0, r1, color, n) {
  for (let k = 1; k < n; k++) {
    line(c, lerp(e0, r0, k / n), lerp(e1, r1, k / n), css(darken(color, 0.45), 0.6), 1);
  }
}

/**
 * A gable roof on the box p, walls h tall, ridge `rise` above the eaves.
 * axis 'b': ridge runs up-right, the gable end faces lower left.
 * axis 'a': ridge runs down-right, the gable end faces lower right.
 * Returns the front gable peak and the back one.
 */
function gableRoof(c, p, h, rise, color, wall, axis, over = 2.5) {
  const y = LIFT + h;
  const L = up(p.L, y), B = up(p.B, y), R = up(p.R, y), T = up(p.T, y);
  const out = (q, dx, dy) => [q[0] + dx * over, q[1] + dy * over];
  if (axis === 'b') {
    const gable = up(lerp(L, B, 0.5), rise);
    const back = up(lerp(T, R, 0.5), rise);
    shape(c, [out(L, -1.4, 0.3), gable, back, out(T, -1.4, 0.3)], css(lighten(color, 0.04)));
    shape(c, [L, B, gable], css(darken(wall, 0.2)));
    const front = [out(B, 0.4, 0.9), out(R, 1.4, 0.3), back, gable];
    shape(c, front, css(darken(color, 0.1)));
    courses(c, front[0], front[1], gable, back, color, 5);
    line(c, out(L, -1.4, 0.3), gable, 'rgb(98,64,34)', 3);
    line(c, gable, front[0], 'rgb(98,64,34)', 3);
    line(c, gable, back, css(lighten(color, 0.32)), 2.6);
    return { gable, back, L, B, R };
  }
  const gable = up(lerp(B, R, 0.5), rise);
  const back = up(lerp(L, T, 0.5), rise);
  shape(c, [out(T, 0.4, -0.9), out(R, 1.4, 0.3), gable, back], css(darken(color, 0.24)));
  shape(c, [B, R, gable], css(darken(wall, 0.02)));
  const front = [out(L, -1.4, 0.3), out(B, 0.4, 0.9), gable, back];
  shape(c, front, css(lighten(color, 0.06)));
  courses(c, front[0], front[1], back, gable, color, 5);
  line(c, front[1], gable, 'rgb(98,64,34)', 3);
  line(c, gable, out(R, 1.4, 0.3), 'rgb(98,64,34)', 3);
  line(c, back, gable, css(lighten(color, 0.32)), 2.6);
  return { gable, back, L, B, R };
}

/** A closed wooden crate, s wide each way, h tall, standing at (x, y). */
function crate(c, x, y, s, h) {
  const p = plot(x, y, s / 2, s / 2);
  shape(c, [p.L, p.B, up(p.B, h), up(p.L, h)], 'rgb(150,104,58)');
  shape(c, [p.B, p.R, up(p.R, h), up(p.B, h)], 'rgb(188,138,80)');
  shape(c, [up(p.L, h), up(p.B, h), up(p.R, h), up(p.T, h)], 'rgb(214,170,108)');
  line(c, p.L, up(p.B, h), 'rgba(70,40,16,0.7)', 1.4);
  line(c, p.B, up(p.R, h), 'rgba(70,40,16,0.7)', 1.4);
}

/** Puffs rising from (x, y). */
function puffs(c, x, y, t, rgb, { n = 3, rise = 18, size = 2, spread = 5, alpha = 0.5 } = {}) {
  for (let k = 0; k < n; k++) {
    const q = (t * 0.5 + k / n) % 1;
    circle(c, x + Math.sin(q * 5 + k * 2) * 2 + q * spread, y - q * rise, size + q * size * 1.4,
      `rgba(${rgb},${((1 - q) * alpha).toFixed(2)})`);
  }
}

/** Specks thrown out of a point where something is being struck or sawn. */
function chips(c, x, y, t, color, n = 6) {
  const q = (t * 1.5) % 1 / 0.6;
  if (q >= 1) return;
  for (let k = 0; k < n; k++) {
    const way = ((k * 0.618) % 1) * 2 - 0.8;
    const px = x + way * 15 * q;
    const py = y - (6 + ((k * 0.377) % 1) * 9) * Math.sin(q * Math.PI) + q * q * 7;
    c.fillStyle = 'rgba(30,20,10,0.55)';
    c.fillRect(px - 1.7, py - 1.7, 3.4, 3.4);
    c.fillStyle = color;
    c.fillRect(px - 1.1, py - 1.1, 2.2, 2.2);
  }
}

// --- Layout shared by bodies and moving parts --------------------------------------
const chimneyTop = (st) => [-st.hw * 0.04, -(LIFT + st.h + st.roof + 5)];
const stumpAt = (st) => {
  const r = st.hw * 0.3;
  return { x: -st.hw * 0.04, y: st.hw * 0.3, r, h: st.h * 0.5 };
};
const bedAt = (st) => [-st.hw * 0.42, st.hw * 0.33];
const blockAt = (st) => ({ x: -st.hw * 0.06, y: st.hw * 0.08 });
const craneAt = (st) => ({ apex: [st.hw * 0.02, -(st.h + st.roof)], hang: st.hw * 0.02 });
const sawAt = (st) => ({ x: -st.hw * 0.34, y: st.hw * 0.17 - st.h * 0.36, r: st.hw * 0.33 });

export const ANCHORS = {
  house: chimneyTop,
  woodcutter: (st) => { const s = stumpAt(st); return [s.x, s.y - s.h]; },
  forester: bedAt,
  stonecutter: (st) => { const b = blockAt(st); return [b.x + st.hw * 0.2, b.y - st.h * 0.3]; },
  quarry: (st) => craneAt(st).apex,
  sawmill: (st) => { const s = sawAt(st); return [s.x, s.y]; },
};

// --- Bodies ------------------------------------------------------------------------
function storage(c, st, cast = true) {
  const { hw, h, roof, wall, roofCol } = st;
  shadows(c, hw, cast);
  // a long low barn lying down-right, its gable and doors facing the lower right
  const p = plot(-hw * 0.18, -hw * 0.04, hw * 0.68, hw * 0.4);
  walls(c, p, h, wall, 'plank');
  for (const u of [0.22, 0.52, 0.82]) windowAt(c, up(p.L, LIFT), up(p.B, LIFT), u, h * 0.45, 6, 7);
  const r = gableRoof(c, p, h, roof, roofCol, wall, 'a', 3);
  // wide open double doors
  const b = up(p.B, LIFT), rr = up(p.R, LIFT);
  const a0 = lerp(b, rr, 0.2), a1 = lerp(b, rr, 0.8);
  const dh = h * 0.86;
  shape(c, [a0, a1, up(a1, dh), up(a0, dh)], 'rgb(38,24,16)', 1.8);
  const leaf = (hinge, dx, dy, col) => {
    const end = [hinge[0] + dx, hinge[1] + dy];
    shape(c, [hinge, end, up(end, dh), up(hinge, dh)], col, 1.3);
    line(c, hinge, up(end, dh), 'rgb(92,58,30)', 1.6);
    line(c, up(hinge, dh * 0.08), up(end, dh * 0.08), 'rgb(92,58,30)', 1.6);
  };
  leaf(a0, -hw * 0.19, hw * 0.095, 'rgb(150,100,56)');
  leaf(a1, hw * 0.19, -hw * 0.095, 'rgb(182,128,72)');
  // hoist beam jutting from the gable, with rope and hook
  const root = [r.gable[0] - 2, r.gable[1] + roof * 0.32];
  const tip = [root[0] + hw * 0.42, root[1] + hw * 0.16];
  beam(c, root, tip, 3.6, 'rgb(108,70,36)');
  line(c, [tip[0] - 2, tip[1]], [tip[0] - 2, tip[1] + h * 0.45], 'rgb(196,166,116)', 1.2);
  ring(c, tip[0] - 2, tip[1] + h * 0.45 + 2.6, 2.4, 2.6, 'rgb(52,54,62)', 1.6);
  // closed crates at the left end
  crate(c, -hw * 0.82, hw * 0.2, hw * 0.24, h * 0.36);
  crate(c, -hw * 0.56, hw * 0.34, hw * 0.24, h * 0.36);
  crate(c, -hw * 0.75, hw * 0.21 - h * 0.36, hw * 0.21, h * 0.3);
}

function house(c, st, cast = true) {
  const { hw, h, roof, wall, roofCol } = st;
  shadows(c, hw * 0.9, cast);
  const p = plot(hw * 0.04, 0, hw * 0.4, hw * 0.4);
  walls(c, p, h, wall, 'plaster');
  const l = up(p.L, LIFT), b = up(p.B, LIFT), r = up(p.R, LIFT);
  door(c, b, r, 0.52, 10, h * 0.74);
  const [w0, w1] = windowAt(c, l, b, 0.5, h * 0.34, 10, 10);
  // window box
  const d0 = [w0[0] - 2, w0[1]], d1 = [w1[0] + 2, w1[1] + 1];
  shape(c, [d0, d1, [d1[0], d1[1] + 4], [d0[0], d0[1] + 4]], 'rgb(116,74,38)', 1);
  ['rgb(232,74,92)', 'rgb(248,208,72)', 'rgb(232,74,92)', 'rgb(220,96,158)'].forEach((col, k) => {
    const q = lerp(d0, d1, 0.14 + k * 0.24);
    circle(c, q[0], q[1] - 1, 2.2, 'rgb(64,132,52)');
    circle(c, q[0], q[1] - 2.2, 1.4, col);
  });
  const g = gableRoof(c, p, h, roof, roofCol, wall, 'b', 3);
  const wx = (g.L[0] + g.B[0]) / 2, wy = (g.L[1] + g.B[1]) / 2 - roof * 0.34;
  circle(c, wx, wy, 3.6, INK);
  circle(c, wx, wy, 2.4, 'rgb(252,224,132)');
  // one stout chimney standing clear of the ridge
  const [cx, cy] = chimneyTop(st);
  const foot = cy + roof * 0.66;
  shape(c, [[cx - 4.5, foot - 3], [cx, foot], [cx, cy + 2], [cx - 4.5, cy]], 'rgb(120,96,86)');
  shape(c, [[cx, foot], [cx + 4.5, foot - 3], [cx + 4.5, cy], [cx, cy + 2]], 'rgb(160,132,118)');
  shape(c, [[cx - 6, cy], [cx, cy + 3], [cx + 6, cy], [cx, cy - 3]], 'rgb(176,166,152)');
  ellipse(c, cx, cy - 0.2, 2.6, 1.3, 'rgb(46,32,28)');
}

function woodcutter(c, st, cast = true) {
  const { hw, h, roof, wall, roofCol } = st;
  shadows(c, hw, cast);
  patch(c, hw * 0.02, hw * 0.06, hw * 0.44, hw * 0.44, 'rgba(188,148,96,0.55)');
  // lean-to hut on the left third: tall at the back, one slope falling toward the yard
  const p = plot(-hw * 0.5, -hw * 0.08, hw * 0.25, hw * 0.27);
  const low = h * 0.78, high = h + roof;
  const l = up(p.L, LIFT), b = up(p.B, LIFT), r = up(p.R, LIFT), t = up(p.T, LIFT);
  shape(c, [p.L, p.B, b, l], 'rgb(108,104,98)', 1);
  shape(c, [p.B, p.R, r, b], 'rgb(146,142,134)', 1);
  shape(c, [l, b, up(b, low), up(l, high)], css(darken(wall, 0.26)));
  shape(c, [b, r, up(r, low), up(b, low)], css(wall));
  texture(c, 'plank', b, r, low);
  texture(c, 'plank', l, b, low);
  door(c, b, r, 0.5, 9, low * 0.8);
  const roofPts = [
    [l[0] - 4, l[1] - high - 1], [b[0] + 1, b[1] - low + 2.5],
    [r[0] + 4, r[1] - low + 0.5], [t[0] - 1, t[1] - high - 3],
  ];
  shape(c, roofPts, css(roofCol), 1.4);
  for (const k of [0.25, 0.5, 0.75]) {
    line(c, lerp(roofPts[0], roofPts[1], k), lerp(roofPts[3], roofPts[2], k), css(darken(roofCol, 0.4), 0.65), 1.1);
  }
  line(c, roofPts[0], roofPts[1], 'rgb(98,64,34)', 3);
  // the great stump
  const s = stumpAt(st);
  const ry = s.r * 0.45, top = s.y - s.h;
  for (const [dx, dy] of [[-1.25, 0.25], [1.15, 0.45], [-0.3, 0.85]]) {
    poly(c, [[s.x + dx * s.r * 0.6, s.y - 4], [s.x + dx * s.r, s.y + dy * ry + 2], [s.x + dx * s.r * 0.45, s.y + ry * 0.7]], 'rgb(96,62,34)');
  }
  c.fillStyle = 'rgb(118,78,44)';
  c.beginPath();
  c.moveTo(s.x - s.r, top);
  c.lineTo(s.x - s.r * 1.08, s.y);
  c.ellipse(s.x, s.y, s.r * 1.08, ry * 1.08, 0, Math.PI, 0, true);
  c.lineTo(s.x + s.r, top);
  c.closePath();
  c.fill();
  c.strokeStyle = INK;
  c.lineWidth = 1.3;
  c.stroke();
  for (const k of [-0.6, -0.15, 0.35, 0.7]) {
    line(c, [s.x + k * s.r, top + ry + 1], [s.x + k * s.r * 1.06, s.y + ry * 0.6], 'rgba(40,22,8,0.5)', 1.2);
  }
  ellipse(c, s.x, top, s.r, ry, 'rgb(222,184,128)');
  ring(c, s.x, top, s.r, ry, INK, 1.3);
  ring(c, s.x, top, s.r * 0.66, ry * 0.66, 'rgba(130,88,48,0.75)', 0.9);
  ring(c, s.x, top, s.r * 0.3, ry * 0.3, 'rgba(130,88,48,0.75)', 0.9);
  // the axe, bit sunk in the top and haft standing up to the right
  const bite = [s.x + 1, top];
  const end = [s.x + s.r * 1.35, top - h * 0.72];
  beam(c, [bite[0] + 3, bite[1] - 5], end, 3.4, 'rgb(172,120,66)');
  shape(c, [[bite[0] - 4, bite[1] + 1], [bite[0] + 4, bite[1] + 2], [bite[0] + 8, bite[1] - 7], [bite[0] + 1, bite[1] - 10]], 'rgb(186,192,206)', 1.3);
  line(c, [bite[0] - 2.6, bite[1] - 0.5], [bite[0] + 1, bite[1] - 8.6], 'rgb(238,242,250)', 1.2);
}

function crown(c, x, y, r) {
  const blobs = [[-0.6, 0.2, 0.66], [0.62, 0.18, 0.6], [0, -0.35, 0.82], [0.1, 0.3, 0.66]];
  for (const [dx, dy, k] of blobs) circle(c, x + dx * r, y + dy * r, k * r + 1.2, INK);
  for (const [dx, dy, k] of blobs) circle(c, x + dx * r, y + dy * r, k * r, 'rgb(54,116,48)');
  for (const [dx, dy, k] of blobs) circle(c, x + (dx - 0.14) * r, y + (dy - 0.17) * r, k * r * 0.62, 'rgb(90,156,60)');
  circle(c, x - 0.3 * r, y - 0.66 * r, r * 0.22, 'rgb(132,190,80)');
}

function forester(c, st, cast = true) {
  const { hw, h, roof, wall, roofCol } = st;
  shadows(c, hw, cast);
  const p = plot(hw * 0.14, -hw * 0.08, hw * 0.34, hw * 0.34);
  // the trunk rises out of the hut's left side; its foot is planted outside the wall
  const foot = [-hw * 0.6, hw * 0.06];
  walls(c, p, h, wall, 'plaster');
  const l = up(p.L, LIFT), b = up(p.B, LIFT), r = up(p.R, LIFT);
  door(c, b, r, 0.55, 10, h * 0.76);
  windowAt(c, l, b, 0.66, h * 0.36, 7, 9);
  gableRoof(c, p, h, roof, roofCol, wall, 'b');
  const fork = [-hw * 0.56, -h * 0.85];
  const head = [-hw * 0.42, -(h + roof * 0.95)];
  poly(c, [[foot[0] - 8, foot[1] + 2], [foot[0] - 3, foot[1] - 8], [foot[0] + 4, foot[1] - 8], [foot[0] + 9, foot[1] + 3], [foot[0] + 1, foot[1]]], 'rgb(100,66,38)');
  beam(c, foot, fork, 7, 'rgb(110,74,42)');
  beam(c, fork, head, 5, 'rgb(110,74,42)');
  beam(c, fork, [-hw * 0.88, -h * 1.25], 3, 'rgb(110,74,42)');
  crown(c, -hw * 0.86, -h * 1.28, hw * 0.22);
  crown(c, head[0], head[1] - 2, hw * 0.45);
  // the sapling bed (the saplings themselves are the moving part)
  const [bx, by] = bedAt(st);
  const bed = plot(bx, by, hw * 0.12, hw * 0.3);
  shape(c, [bed.L, bed.B, bed.R, bed.T], 'rgb(112,74,46)');
  outline(c, [bed.L, bed.B, bed.R, bed.T], 'rgb(170,126,76)', 2);
}

function stonecutter(c, st, cast = true) {
  const { hw, h, roof } = st;
  shadows(c, hw, cast);
  patch(c, 0, 0, hw * 0.48, hw * 0.48, 'rgba(196,192,180,0.6)');
  const p = plot(0, -hw * 0.02, hw * 0.43, hw * 0.43);
  const pole = (q) => beam(c, q, up(q, h), 3.2);
  pole(p.T);
  // the half-cut block: a low dressed step on the right, the rough mass still on the left
  const { x, y } = blockAt(st);
  const stone = (cx, cy, a, b, z, rough) => {
    const q = plot(cx, cy, a, b);
    shape(c, [q.L, q.B, up(q.B, z), up(q.L, z)], rough ? 'rgb(132,130,128)' : 'rgb(152,152,154)');
    shape(c, [q.B, q.R, up(q.R, z), up(q.B, z)], rough ? 'rgb(172,170,164)' : 'rgb(204,203,198)');
    shape(c, [up(q.L, z), up(q.B, z), up(q.R, z), up(q.T, z)], rough ? 'rgb(200,197,188)' : 'rgb(236,234,226)');
    return q;
  };
  const big = stone(x - hw * 0.14, y - hw * 0.07, hw * 0.24, hw * 0.18, h * 0.62, true);
  line(c, up(big.L, h * 0.3), up(lerp(big.L, big.B, 0.55), h * 0.42), 'rgba(50,46,46,0.6)', 1.1);
  line(c, up(lerp(big.L, big.B, 0.55), h * 0.42), up(big.B, h * 0.2), 'rgba(50,46,46,0.6)', 1.1);
  const cut = stone(x + hw * 0.14, y + hw * 0.07, hw * 0.24, hw * 0.13, h * 0.3, false);
  // wedges along the line of the next cut
  for (const k of [0.2, 0.5, 0.8]) {
    const q = up(lerp(cut.L, cut.T, k), h * 0.3);
    poly(c, [[q[0] - 2, q[1] - 3], [q[0] + 2, q[1] - 3], [q[0], q[1] + 2]], 'rgb(70,72,82)');
  }
  pole(p.L);
  pole(p.R);
  pole(p.B);
  // canvas awning: peaked over a ridge pole, its edge sagging in scallops
  const L = up(p.L, h), B = up(p.B, h), R = up(p.R, h), T = up(p.T, h);
  const front = up(lerp(L, B, 0.5), roof), back = up(lerp(T, R, 0.5), roof);
  shape(c, [L, front, back, T], 'rgb(214,196,154)');
  const flap = [B, R, back, front];
  shape(c, flap, 'rgb(240,226,188)', 1.3);
  for (const k of [0.33, 0.66]) line(c, lerp(B, R, k), lerp(front, back, k), 'rgb(176,108,62)', 3);
  const scallop = (a, z, col) => {
    for (let k = 0; k < 3; k++) {
      const s = lerp(a, z, k / 3), e = lerp(a, z, (k + 1) / 3), m = lerp(s, e, 0.5);
      shape(c, [s, e, [m[0], m[1] + 4.5]], col, 0.9);
    }
  };
  scallop(B, R, 'rgb(226,208,166)');
  scallop(L, B, 'rgb(196,176,134)');
  line(c, front, back, 'rgb(98,64,34)', 2.6);
}

function quarry(c, st, cast = true) {
  const { hw } = st;
  shadows(c, hw, cast);
  // the stepped pit, cut down in two benches
  const step = (s, drop, wallL, wallR, floor) => {
    const q = plot(0, hw * 0.04, s, s);
    poly(c, [q.L, q.B, q.R, q.T], wallL);
    poly(c, [q.T, q.R, [q.R[0], q.R[1] + drop], [q.T[0], q.T[1] + drop]], wallR);
    poly(c, [q.L, [q.L[0], q.L[1] + drop], [q.B[0], q.B[1] - drop * 0.2], [q.R[0], q.R[1] + drop], q.R,
      [q.T[0], q.T[1] + drop]], floor);
    outline(c, [q.L, q.B, q.R, q.T], INK, 1.2);
  };
  step(hw * 0.53, 6, 'rgb(172,168,158)', 'rgb(214,209,196)', 'rgb(154,150,142)');
  step(hw * 0.33, 6, 'rgb(112,108,102)', 'rgb(158,153,143)', 'rgb(94,92,88)');
  // cut blocks left on the rim
  for (const [x, y, s] of [[-hw * 0.66, hw * 0.2, hw * 0.13], [-hw * 0.42, hw * 0.34, hw * 0.11]]) {
    const q = plot(x, y, s, s);
    shape(c, [q.L, q.B, up(q.B, 8), up(q.L, 8)], 'rgb(150,148,146)');
    shape(c, [q.B, q.R, up(q.R, 8), up(q.B, 8)], 'rgb(198,196,190)');
    shape(c, [up(q.L, 8), up(q.B, 8), up(q.R, 8), up(q.T, 8)], 'rgb(232,229,220)');
  }
  // the A-frame: two splayed legs, a tie beam, a back stay, a pulley at the top
  const { apex } = craneAt(st);
  const fl = [-hw * 0.82, hw * 0.02], fr = [hw * 0.74, hw * 0.12];
  beam(c, apex, [-hw * 0.22, -hw * 0.44], 2.6, 'rgb(104,70,38)');
  beam(c, fl, [apex[0] + 3, apex[1] - 5], 5, 'rgb(150,102,54)');
  beam(c, fr, [apex[0] - 3, apex[1] - 5], 5, 'rgb(164,114,62)');
  beam(c, lerp(fl, apex, 0.66), lerp(fr, apex, 0.66), 3.4, 'rgb(140,94,50)');
  circle(c, apex[0], apex[1] + 2, 4.6, INK);
  circle(c, apex[0], apex[1] + 2, 3.4, 'rgb(116,120,132)');
  circle(c, apex[0], apex[1] + 2, 1.2, 'rgb(48,48,56)');
  // winch drum on the right leg
  const w = lerp(fr, apex, 0.2);
  ellipse(c, w[0] - 1, w[1], 4.4, 4.4, 'rgb(84,54,30)');
  line(c, [w[0] - 1, w[1]], [w[0] + 6, w[1] - 4], 'rgb(52,54,62)', 1.8);
}

function sawmill(c, st, cast = true) {
  const { hw, h, roof, roofCol, wall } = st;
  shadows(c, hw, cast);
  const p = plot(0, -hw * 0.02, hw * 0.47, hw * 0.47);
  shape(c, [p.L, p.B, up(p.B, LIFT), up(p.L, LIFT)], 'rgb(140,108,68)', 1);
  shape(c, [p.B, p.R, up(p.R, LIFT), up(p.B, LIFT)], 'rgb(176,140,90)', 1);
  const l = up(p.L, LIFT), b = up(p.B, LIFT), r = up(p.R, LIFT), t = up(p.T, LIFT);
  poly(c, [l, b, r, t], 'rgb(208,176,124)');
  const post = (q) => beam(c, q, up(q, h), 4);
  post(t);
  // long bench running under the left eave, with the trunk that never leaves it
  const q = plot(-hw * 0.06, hw * 0.04, hw * 0.38, hw * 0.12);
  const bh = h * 0.28;
  for (const f of [q.L, q.B, q.R]) beam(c, f, up(f, bh), 2.6, 'rgb(96,62,34)');
  shape(c, [up(q.L, bh), up(q.B, bh), up(q.R, bh), up(q.T, bh)], 'rgb(164,116,66)');
  const s = up(lerp(q.L, q.T, 0.5), bh + 5), e = up(lerp(q.B, q.R, 0.5), bh + 5);
  beam(c, s, e, 8.5, 'rgb(122,80,44)');
  ellipse(c, e[0], e[1], 3.6, 4.6, 'rgb(230,194,134)');
  ring(c, e[0], e[1], 3.6, 4.6, INK, 1);
  ring(c, e[0], e[1], 1.7, 2.3, 'rgba(130,88,48,0.8)', 0.8);
  post(l);
  post(r);
  post(b);
  for (const [a, z] of [[l, b], [b, r]]) {
    beam(c, up(a, h - 7), up(lerp(a, z, 0.2), h), 2);
    beam(c, up(z, h - 7), up(lerp(z, a, 0.2), h), 2);
  }
  gableRoof(c, p, h, roof, roofCol, wall, 'b', 3);
}

export const BODIES = { storage, house, woodcutter, forester, stonecutter, quarry, sawmill };

// --- Moving parts ------------------------------------------------------------------
export const MOVING = {
  // smoke from the chimney (design: evenings only, which is the caller's choice)
  house(c, st, time) {
    if (!time) return;
    const [x, y] = chimneyTop(st);
    puffs(c, x, y - 3, time, '232,228,220');
  },
  // chips flying from the stump
  woodcutter(c, st, time) {
    if (!time) return;
    const s = stumpAt(st);
    chips(c, s.x, s.y - s.h - 2, time, 'rgb(232,190,128)');
  },
  // three saplings swaying in the bed
  forester(c, st, time) {
    const [bx, by] = bedAt(st);
    const size = st.hw * 0.16;
    for (let k = 0; k < 3; k++) {
      // spaced along the bed's long (up-right) side
      const f = (k - 1) * st.hw * 0.2;
      const x = bx + f, y = by - f / 2;
      const sway = time ? Math.sin(time * 2.2 + k * 1.7) * 2 : 0;
      line(c, [x, y], [x + sway * 0.6, y - size * 1.4], 'rgb(104,70,38)', 1.6);
      for (const [w, z] of [[1, 0.5], [0.7, 1.35]]) {
        const tip = x + sway * (0.4 + z * 0.5);
        shape(c, [[x + sway * z * 0.4 - size * w, y - size * z], [x + sway * z * 0.4 + size * w, y - size * z],
          [tip, y - size * (z + 1.5)]], 'rgb(84,160,62)', 0.9);
      }
    }
  },
  // dust off the cut block
  stonecutter(c, st, time) {
    if (!time) return;
    const [x, y] = ANCHORS.stonecutter(st);
    puffs(c, x - 6, y + 2, time * 1.6, '226,220,204', { rise: 11, size: 2.4, spread: 12, alpha: 0.75 });
    chips(c, x - 4, y, time, 'rgb(238,232,212)', 4);
  },
  // the block going up and down on its rope
  quarry(c, st, time) {
    const { apex, hang } = craneAt(st);
    const top = apex[1] + 4;
    const lift = time ? 0.5 - 0.5 * Math.cos(time * 1.4) : 0.5;
    const s = st.hw * 0.17;
    const bh = st.hw * 0.3;
    const low = st.hw * 0.16, high = apex[1] + st.hw * 0.75;
    const y = low + (high - low) * lift; // the block's ground centre
    const q = plot(hang, y, s, s);
    line(c, [hang, top], [hang, y - bh - s - 7], 'rgb(74,52,30)', 1.6);
    for (const corner of [q.L, q.R, q.B]) line(c, [hang, y - bh - s - 7], up(corner, bh), 'rgb(74,52,30)', 1.2);
    shape(c, [q.L, q.B, up(q.B, bh), up(q.L, bh)], 'rgb(152,150,150)', 1.3);
    shape(c, [q.B, q.R, up(q.R, bh), up(q.B, bh)], 'rgb(206,204,198)', 1.3);
    shape(c, [up(q.L, bh), up(q.B, bh), up(q.R, bh), up(q.T, bh)], 'rgb(238,235,226)', 1.3);
  },
  // the big blade, and sawdust
  sawmill(c, st, time) {
    const { x, y, r } = sawAt(st);
    circle(c, x, y, r * 0.82 + 1, INK);
    const a0 = time ? time * 9 : 0;
    const teeth = [];
    for (let k = 0; k < 12; k++) {
      const a = a0 + (TAU * k) / 12;
      teeth.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
      teeth.push([x + Math.cos(a + 0.34) * r * 0.78, y + Math.sin(a + 0.34) * r * 0.78]);
    }
    shape(c, teeth, 'rgb(176,182,196)', 1.1);
    circle(c, x, y, r * 0.64, 'rgb(206,212,224)');
    for (const a of [a0, a0 + Math.PI]) {
      line(c, [x + Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25],
        [x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6], 'rgba(255,255,255,0.8)', 1.4);
    }
    circle(c, x, y, r * 0.2, 'rgb(70,72,82)');
    if (!time) return;
    chips(c, x + r * 0.6, y + r * 0.3, time, 'rgb(240,208,146)', 7);
    puffs(c, x + r * 0.5, y + r * 0.7, time * 1.4, '232,204,150', { rise: 7, size: 1.6, spread: 10, alpha: 0.6 });
  },
};
