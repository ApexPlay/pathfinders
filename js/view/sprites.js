// Tiny sprite cache. A sprite is a small off-screen image drawn once with the
// normal canvas calls and then stamped onto the screen every frame, which is far
// cheaper than redrawing dozens of shapes per tree or building each frame.

export const SPRITE_SCALE = 2; // pixels per world unit inside a sprite
const cache = new Map();

/**
 * Returns the sprite for `key`, drawing it on first use.
 * `draw(ctx)` paints with (0,0) as the point on the ground the sprite stands on.
 * halfW / top / bottom say how far the picture reaches from that point.
 */
export function sprite(key, halfW, top, bottom, draw) {
  let s = cache.get(key);
  if (s) return s;
  const w = Math.ceil(halfW * 2 * SPRITE_SCALE);
  const h = Math.ceil((top + bottom) * SPRITE_SCALE);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  c.setTransform(SPRITE_SCALE, 0, 0, SPRITE_SCALE, halfW * SPRITE_SCALE, top * SPRITE_SCALE);
  draw(c);
  s = { canvas, ox: halfW, oy: top, w: w / SPRITE_SCALE, h: h / SPRITE_SCALE };
  cache.set(key, s);
  return s;
}

let far = false;
/** Zoomed well out, sprites are stamped from a half-size copy: a quarter of the pixels to sample. */
export function setFar(on) { far = on; }

function half(s) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(s.canvas.width / 2);
  c.height = Math.ceil(s.canvas.height / 2);
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(s.canvas, 0, 0, c.width, c.height);
  return c;
}

export function stamp(ctx, s, x, y) {
  ctx.drawImage(far ? (s.small ||= half(s)) : s.canvas, x - s.ox, y - s.oy, s.w, s.h);
}
