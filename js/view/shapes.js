// Drawing helpers shared by the art files: colours, simple shapes, shadows,
// and the few settings (viewer, town flag, festival) more than one of them reads.

export const TAU = Math.PI * 2;

export const ILLUST = {};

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
export const lerpPt = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const up = (p, h) => [p[0], p[1] - h];

/** Fills a polygon with a top-to-bottom gradient. */
export function polyGrad(ctx, pts, topColor, bottomColor) {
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

export const SHADE = '10,22,12';
export const INK = 'rgba(34,22,14,0.9)';

/** The long shadow something round and `size` tall throws to the lower right. */
export function castOval(c, size, a = 0.3) {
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
export function blob(ctx, x, y, r, light, dark) {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, css(light));
  g.addColorStop(1, css(dark));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

// --- Settlers ---------------------------------------------------------------------
export const SIDE_COLORS = { 1: [0.72, 0.16, 0.14], 2: [0.22, 0.32, 0.76], 3: [0.2, 0.56, 0.24], 4: [0.8, 0.58, 0.08] };
export let townFlag = null; // { rgb, emblem, name }: how the viewer's own town is dressed (see ui/town.js)
export const setTownFlag = (f) => { townFlag = f; };
export const FLAG_COLORS = { 1: [0.86, 0.2, 0.15], 2: [0.2, 0.32, 0.86], 3: [0.22, 0.66, 0.26], 4: [0.94, 0.7, 0.1] };
export let viewer = 1; // whose screen this is: their settlers are coloured by trade, the others by side
export const setViewer = (player) => { viewer = player; };

export let party = false; // a festival is on for the viewer: bunting on the headquarters, people hopping
export const setParty = (on) => { party = on; };
