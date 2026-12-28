// Code-drawn trees, rocks, wild plants and wild animals.
import { gustAt } from './wind.js';
import { sprite, stamp } from './sprites.js';
import { APPLE, BERRY, MELON, WHEAT, FLOWERS, MUSHROOMS, REEDS, LILY } from '../sim/map.js';
import { hash01, castOval, ellipse, SHADE, css, line, circle, outline, INK, poly, lighten, ILLUST, softShadow, rect, polyGrad } from './shapes.js';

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

export function stone(c, x, y, r, seed) {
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
