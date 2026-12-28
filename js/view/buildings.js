// Code-drawn buildings: bodies, moving parts and building sites.
import { gustAt } from './wind.js';
import { diamond } from './iso.js';
import { sprite, stamp } from './sprites.js';
import { line, poly, outline, polyGrad, circle, rect, ellipse, darken, css, lighten, INK, lerpPt, softShadow, up, blob, ILLUST, party, viewer, townFlag, FLAG_COLORS, TAU, SHADE, hash01 } from './shapes.js';
import { anchorsOf, styleOf, LIFT, STYLES } from './styles.js';
import { drawDeer } from './nature.js';
import { swingPhase } from './people.js';
import { drawGood, drawHorse, drawCamel, drawCart, drawBoat, drawCow, drawGoat, drawChicken } from './art.js';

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
