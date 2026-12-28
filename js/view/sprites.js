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
  if (!s) cache.set(key, (s = makeSprite(halfW, top, bottom, draw)));
  return s;
}

/** A sprite that is not kept here: the caller has its own cache. `scale` is pixels per world unit. */
export function makeSprite(halfW, top, bottom, draw, scale = SPRITE_SCALE) {
  const w = Math.ceil(halfW * 2 * scale);
  const h = Math.ceil((top + bottom) * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  c.setTransform(scale, 0, 0, scale, halfW * scale, top * scale);
  draw(c);
  return { canvas, ox: halfW, oy: top, w: w / scale, h: h / scale };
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

/** `full` skips the half-size copy, for a sprite already drawn small. */
export function stamp(ctx, s, x, y, full = false) {
  ctx.drawImage(far && !full ? (s.small ||= half(s)) : s.canvas, x - s.ox, y - s.oy, s.w, s.h);
}
