// Code-drawn buildings: bodies, moving parts and building sites.
import * as wood from './bodies/wood.js';
import * as food from './bodies/food.js';
import * as work from './bodies/work.js';
import * as army from './bodies/army.js';
import { collectLit } from './bodies/lights.js';
import { stateOf } from './bstate.js';
import { clock } from './badges.js';
import { nightAt } from './daylight.js';
import { gustAt } from './wind.js';
import { diamond, toView } from './iso.js';
import { sprite, stamp } from './sprites.js';
import { line, poly, outline, polyGrad, circle, rect, ellipse, darken, css, lighten, INK, lerpPt, softShadow, up, ILLUST, party, viewer, townFlag, FLAG_COLORS, SHADE, hash01 } from './shapes.js';
import { anchorsOf, styleOf, LIFT } from './styles.js';

import { swingPhase } from './people.js';
import { drawGood } from './art.js';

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

function softGlow(c, x, y, r, a) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,170,60,${a})`);
  g.addColorStop(1, 'rgba(255,120,30,0)');
  circle(c, x, y, r, g);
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

function monumentBody(c, st) {
  const hw = st.hw;
  const hh = hw / 2;
  const wall = st.wall;
  const base = -LIFT;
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
  doorOn(c, B, R, 0.16, 0.44, Math.min(20, st.h * 0.72));
  windowOn(c, L, B, 0.38, 0.62, st.h * 0.42, st.h * 0.42 + 9);
  hipRoof(c, hw, hh, base - st.h, st.roof, st.roofCol, 5);
  rect(c, -hw - 2, 2.5, hw * 2 + 4, 3, 'rgb(234,230,218)');
  circle(c, 0, -LIFT - st.h - st.roof - 3, 2.8, 'rgb(255,224,96)');
}

/** Where each type has its windows, noted while its sprite is painted. */
const LIGHTS = {};

function buildingBody(c, typeId, cast) {
  const st = styleOf(typeId);
  if (st.deco) { decoBody(c, st.deco); return; }
  const hw = st.hw;
  const hh = hw / 2;
  if (cast) softShadow(c, hw * 0.45, hh * 0.35, hw * 1.35, hh * 1.15, 0.24);
  softShadow(c, 1, 2, hw * 1.25, hh * 1.2, 0.26);
  const body = BODIES[typeId];
  if (body) LIGHTS[typeId] = collectLit(() => body(c, st, cast));
  else monumentBody(c, st);
}

/** dark: the same picture with the windows out, for a building at a standstill. */
export function buildingSprite(typeId, cast = true, dark = false) {
  const st = styleOf(typeId);
  const reach = st.h + st.roof; // how far the shadow can stretch past the walls
  const top = typeId === 'headquarters' ? 60 : 40; // the hall's clock tower
  return sprite(`b:${typeId}:${cast}${dark ? ':dark' : ''}`, st.hw + 30 + (cast ? reach : 0), st.h + st.roof + top, st.hw * 0.5 + 22 + (cast ? reach * 0.4 : 0),
    (c) => {
      buildingBody(c, typeId, cast);
      if (!dark) return;
      c.globalCompositeOperation = 'source-atop';
      c.fillStyle = 'rgba(26,30,52,0.26)';
      c.fillRect(-500, -500, 1000, 1000);
      c.globalCompositeOperation = 'source-over';
    });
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

export const BODIES = { ...wood.BODIES, ...food.BODIES, ...work.BODIES, ...army.BODIES };
const MOVING = { ...wood.MOVING, ...food.MOVING, ...work.MOVING, ...army.MOVING };
/** Moving parts that are only light or steam, so a standstill shows none. */
const LIGHT_ONLY = new Set(['watchtower', 'library', 'thief_den', 'healer']);

/** The live parts. still: at rest, as for a standstill or a picture off the map. */
function drawMoving(ctx, x, y, typeId, st, time, still, seed = 0, gust = 0, mirror = false, banner) {
  const move = MOVING[typeId];
  if (!move || (still && LIGHT_ONLY.has(typeId))) return;
  ctx.save();
  ctx.translate(x, y);
  if (mirror) ctx.scale(-1, 1);
  if (typeId === 'headquarters') move(ctx, st, time, banner);
  else move(ctx, st, still ? 0 : time, !still, seed, gust);
  ctx.restore();
}

/** A finished building at rest, for pictures outside the map. */
export function drawBuildingStill(ctx, typeId) {
  const st = styleOf(typeId);
  if (stampIllustBuilding(ctx, typeId, 0, 0, st, false)) return;
  stamp(ctx, buildingSprite(typeId, false), 0, 0);
  drawMoving(ctx, 0, 0, typeId, st, 0, true);
}

const GRACE = 3; // seconds the working look outlasts the work, so it does not flicker
const lastWork = new WeakMap();
const TROOPS = new Set(['military', 'watch', 'post']);

/** working, calm, idle, stopped or paused. */
function lookOf(b, t) {
  const { mode } = stateOf(b, clock.tick);
  if (mode === 'working') lastWork.set(b, t);
  else if (mode === 'idle' || mode === 'stopped') {
    if (t - lastWork.get(b) < GRACE) return 'working';
    // a manned tower with nothing to do is as it should be
    if (mode === 'idle' && TROOPS.has(b.kind)) return 'calm';
  }
  return mode;
}

function lights(c, typeId) {
  for (const [x, y] of LIGHTS[typeId]) softGlow(c, x, y, 9, 0.8);
}

function drawLights(ctx, x, y, typeId, st, alpha) {
  if (alpha <= 0 || !LIGHTS[typeId] || !LIGHTS[typeId].length) return;
  const spr = sprite(`b:${typeId}:lit`, st.hw + 30, st.h + st.roof + 60, st.hw * 0.5 + 22, (c) => lights(c, typeId));
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * Math.min(1, alpha);
  stamp(ctx, spr, x, y);
  ctx.globalAlpha = was;
}

/** Up to two goods lying outside: which, how many, and where each pile starts. */
export function pileLayout(stock) {
  const goods = Object.keys(stock).filter((g) => stock[g] > 0).slice(0, 2);
  const rows = goods.length > 1 ? [3, 2] : [4, 3, 1];
  const room = rows.reduce((n, r) => n + r, 0);
  return goods.map((good, i) => ({ good, count: Math.min(stock[good], room), x: i * 30, rows }));
}

/** Where each item of a pile lies, filling the bottom row first. */
export function pileSpots(count, rows) {
  const spots = [];
  for (let r = 0; r < rows.length; r++) {
    for (let k = 0; k < rows[r] && spots.length < count; k++) spots.push([k * 9 + r * 4.5, -r * 7]);
  }
  return spots;
}

function drawPiles(ctx, x, y, b) {
  for (const p of pileLayout(b.stockOut)) {
    const spr = sprite(`pile:${p.good}:${p.count}:${p.rows.length}`, 42, 28, 12,
      (c) => { for (const [dx, dy] of pileSpots(p.count, p.rows)) drawGood(c, dx, dy, p.good); });
    stamp(ctx, spr, x + p.x, y);
  }
}

/** Whether the water mill's wheel hangs on the left: the side of the screen its river is on in this view. */
function wheelLeft(b, map) {
  if (!map) return b.wheelSide === -1;
  const [ox, oy] = toView(b.x, b.y);
  let side = 0;
  for (let dy = -1; dy <= 2; dy++) {
    for (let dx = -1; dx <= 2; dx++) {
      if (!map.inBounds(b.x + dx, b.y + dy)) continue;
      const i = map.idx(b.x + dx, b.y + dy);
      if (!map.river[i] || map.ford[i]) continue;
      const [rx, ry] = toView(b.x + dx, b.y + dy);
      side += (rx - ox) - (ry - oy);
    }
  }
  return side < 0;
}

export function drawBuilding(ctx, x, y, b, t, selected, map) {
  const st = styleOf(b.typeId);
  const hw = st.hw;
  const hh = hw / 2;
  if (selected) outline(ctx, diamond(x, y, (hw / 28) * 1.1), 'rgba(255,230,80,1)', 2.5);
  if (!b.constructed) {
    drawSite(ctx, x, y, b, st, t);
    return;
  }
  const look = lookOf(b, t);
  const dark = look === 'idle' || look === 'stopped' || look === 'paused';
  const night = look === 'calm' ? nightAt(clock.tick) : 0;
  const hasIllust = stampIllustBuilding(ctx, b.typeId, x, y, st, true);
  if (!hasIllust) stamp(ctx, buildingSprite(b.typeId, true, dark), x, y);
  const a = anchorsOf(b.typeId);
  const gust = gustAt(t, x);
  const banner = (b.player === viewer && townFlag?.rgb) || FLAG_COLORS[b.player];
  if (b.level > 0) drawUpgrade(ctx, x, y, b.typeId, st, b.level, t, banner);
  if (!hasIllust) {
    drawLights(ctx, x, y, b.typeId, st, look === 'working' ? 0.85 + Math.sin(t * 2.4 + b.id) * 0.15 : night);
    const mirror = b.typeId === 'water_mill' && wheelLeft(b, map);
    // a house smokes of an evening only
    const still = dark || (b.typeId === 'house' && night <= 0);
    drawMoving(ctx, x, y, b.typeId, st, t, still, b.id, gust, mirror, banner);
  }
  let flies = false; // whether it already shows its owner's flag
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
      if (!dark) drawSmoke(ctx, x + a.smoke[0], y + a.smoke[1], t, 0, gust);
      flies = true;
      break;
    case 'headquarters':
      if (party && b.player === viewer) drawBunting(ctx, x, y, t, st);
      drawFlag(ctx, x + a.flag[0], y + a.flag[1], t, b.player, gust);
      if (b.player === viewer && townFlag && townFlag.name) drawTownName(ctx, x + a.flag[0] + 9, y + a.flag[1] - 26, townFlag.name);
      if (!dark) drawSmoke(ctx, x + a.smoke[0], y + a.smoke[1], t, 0, gust);
      flies = true;
      break;
    case 'barracks':
    case 'watchtower':
    case 'guard_tower':
      if (b.claimed || b.typeId === 'barracks') {
        drawFlag(ctx, x + a.flag[0], y + a.flag[1], t, b.player, gust);
        flies = true;
      }
      break;
    default:
      break;
  }
  // the enemy's (and an ally's) ordinary buildings fly their colour, so you can tell them from yours
  if (b.player !== viewer && !flies) drawFlag(ctx, x - hw * 0.7, y - st.h - 4, t, b.player, gust);
  // the stock waiting to be fetched, right of the door
  if (!b.isStorage) drawPiles(ctx, x + Math.max(hw * 0.55 + 4, 24), y + hh + 2, b);
}

/** The front corners [left, front, right] of walls on an iso rectangle (as `corners` in bodies/army.js). */
const front = (cx, cy, p, q) => [[cx - p - q, cy + (q - p) / 2 - LIFT], [cx + p - q, cy + (p + q) / 2 - LIFT], [cx + p + q, cy + (p - q) / 2 - LIFT]];
/** The same for the open-fronted sheds of bodies/work.js: the front corner, then each wall's width. */
const shed = (bx, by, a, b) => [[bx - a, by - a / 2], [bx, by], [bx + b, by - b / 2]];

/**
 * Where each plain-walled body's two front walls stand, as [corners, wall height], matching
 * the shapes in bodies/. The rest (open yards, mines, porches in front) get no gold band.
 */
const BANDS = {
  water_mill: ({ hw, h }) => [front(-3, 0, hw * 0.43, hw * 0.43), h],
  cheesery: ({ hw, h }) => [front(0, 0, hw * 0.49, hw * 0.49), h],
  // wood.js draws this one's left corner level with its centre
  storage: ({ hw, h }) => {
    const [, b, r] = front(-hw * 0.18, -hw * 0.04, hw * 0.68, hw * 0.4);
    return [[[-hw * 1.26, -hw * 0.04 - LIFT], b, r], h];
  },
  forester: ({ hw, h }) => [front(hw * 0.14, -hw * 0.08, hw * 0.34, hw * 0.34), h],
  explorer_post: ({ hw, h }) => [front(-2, -2, hw * 0.34, hw * 0.34), h],
  guard_tower: ({ hw, h }) => [front(0, 0, hw * 0.43, hw * 0.43), h - 8],
  barracks: ({ hw, h }) => [front(-2, -4, hw * 0.3, hw * 0.66), h],
  workshop: () => [shed(6, 14, 34, 28), 22],
  horse_stable: () => [shed(-12, 13, 22, 40), 21],
  camel_stable: () => [shed(-10, 13, 22, 40), 28],
};

/** What an upgrade adds: a gold band round the walls, then a gold-capped banner pole for level 2. */
function drawUpgrade(ctx, x, y, typeId, st, level, t, color) {
  const hw = st.hw;
  const hh = hw / 2;
  const gold = css([0.94, 0.78, 0.28]);
  const dark = css([0.58, 0.4, 0.1]);
  // the front corner the level marks sit on: the walls' own, or the ground's
  let cx = x;
  let cy = y + hh - 2;
  let tall = 14;
  if (BANDS[typeId]) {
    const [pts, h] = BANDS[typeId](st);
    const [l, b, r] = pts.map(([px, py]) => [x + px, y + py]);
    const top = h * 0.82;
    for (const [p0, p1] of [[l, b], [b, r]]) {
      line(ctx, p0[0], p0[1] - top, p1[0], p1[1] - top, gold, level > 1 ? 3 : 2.2);
      line(ctx, p0[0], p0[1] - top + 2, p1[0], p1[1] - top + 2, dark, 1);
    }
    [cx, cy] = b;
    tall = h;
  }
  // gilded corner quoins at the front edge
  for (let q = 0; q < level; q++) {
    const qy = cy - 4 - q * 5;
    rect(ctx, cx - 2, qy - 2, 4, 3, gold);
  }
  // a pip of gold for each level, on the front corner
  for (let k = 0; k < level; k++) {
    const qx = cx - 5 + k * 10;
    const qy = cy - tall * 0.45;
    poly(ctx, [[qx - 3, qy + 1.5], [qx, qy - 3], [qx + 3, qy + 1.5], [qx, qy + 6]], gold);
  }
  if (level > 1) {
    const px = x + hw * 0.62;
    const py = y + hh * 0.55;
    line(ctx, px, py, px, py - st.h - st.roof * 0.9, css([0.4, 0.28, 0.14]), 2);
    circle(ctx, px, py - st.h - st.roof * 0.9, 2.8, gold);
    const fy = py - st.h - st.roof * 0.9 + 3;
    const wave = Math.sin(t * 4) * 1.3;
    poly(ctx, [[px + 1, fy], [px + 14, fy + 3 + wave], [px + 1, fy + 7.5]], css(color));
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

function drawSmoke(ctx, x, y, t, seed, gust = 0) {
  for (let k = 0; k < 3; k++) {
    const p = (t * 0.32 + k / 3 + seed * 0.13) % 1;
    const px = x + Math.sin(p * 5 + k + seed) * 2.5 + p * 7 + p * p * gust * 26;
    const py = y - p * 26 + p * p * gust * 10;
    circle(ctx, px, py, 2 + p * 4.5, `rgba(236,236,240,${(1 - p) * 0.4})`);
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
