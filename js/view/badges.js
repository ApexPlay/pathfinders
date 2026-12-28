// Badges over buildings and settlers, drawn above the scene and under the fog.
// One shows what a building of yours has been waiting for.
import { sprite, stamp } from './sprites.js';
import { line, circle, ellipse, poly, outline, viewer, INK } from './shapes.js';
import { toWorld } from './iso.js';
import { styleOf } from './styles.js';
import { stateOf } from './bstate.js';
import { drawGood } from './art.js';

/** The world's tick as last drawn, for drawBuilding, which is not handed the world. */
export const clock = { tick: 0 };

const SHOW_AFTER = 8; // seconds of waiting before a badge appears
const URGENT_AFTER = 30; // then it pulses, and shows even zoomed far out
const SCAN = 0.5;

function content(c, want, good) {
  const red = 'rgb(208,44,36)';
  if (want === 'worker') {
    circle(c, 0, -4.5, 3.4, 'rgb(96,82,72)');
    poly(c, [[-6, 8], [-4.5, 1], [0, -0.5], [4.5, 1], [6, 8]], 'rgb(96,82,72)');
  } else if (want === 'full') {
    poly(c, [[-7, -1], [3, -1], [3, 7], [-7, 7]], 'rgb(178,126,70)');
    outline(c, [[-7, -1], [3, -1], [3, 7], [-7, 7]], INK, 1);
    line(c, -7, -1, 3, 7, INK, 0.9);
    line(c, 6, 6, 6, -5, red, 2);
    poly(c, [[2.5, -3], [6, -8.5], [9.5, -3]], red);
  } else if (want === 'cutoff') {
    poly(c, [[-9, 5], [-7, -1], [-2, -1], [-3.5, 5]], 'rgb(150,112,72)');
    poly(c, [[2, 5], [3.5, -1], [9, -1], [8, 5]], 'rgb(150,112,72)');
    line(c, -2, -6, 2, 8, red, 2);
  } else if (want === 'empty') {
    ellipse(c, 0, -1, 7.5, 2.4, 'rgb(96,62,34)');
    poly(c, [[-7.5, -1], [7.5, -1], [5, 7], [-5, 7]], 'rgb(196,146,82)');
    outline(c, [[-7.5, -1], [7.5, -1], [5, 7], [-5, 7]], INK, 1);
    line(c, -5, -2, 0, -8, INK, 1.2);
    line(c, 0, -8, 5, -2, INK, 1.2);
  } else if (want === 'paused') {
    line(c, -3.5, -5.5, -3.5, 5.5, 'rgb(72,66,62)', 3.6);
    line(c, 3.5, -5.5, 3.5, 5.5, 'rgb(72,66,62)', 3.6);
  } else {
    // a good that is short: materials, input or tool
    c.save();
    c.scale(1.35, 1.35);
    drawGood(c, 0, 0, good);
    c.restore();
    line(c, 2, 8, 9, 1, 'rgb(255,250,236)', 4);
    line(c, 2, 8, 9, 1, red, 2.2);
  }
}

const badgeSprite = (want, good) => sprite(`badge:${want}:${good || ''}`, 15, 15, 19, (c) => {
  poly(c, [[-5, 10], [0, 17], [5, 10]], 'rgb(255,247,225)');
  outline(c, [[-5, 10], [0, 17], [5, 10]], INK, 1.2);
  circle(c, 0, 0, 12, INK);
  circle(c, 0, 0, 10.8, 'rgb(255,247,225)');
  content(c, want, good);
});

export class Badges {
  constructor() {
    this.waiting = new Map(); // building -> { want, good, at }
    this.scanned = -Infinity;
  }

  draw(ctx, world, ui, time, far) {
    clock.tick = world.tick;
    if (time - this.scanned >= SCAN || time < this.scanned) this.scan(world, time);
    if (!this.waiting.size) return;
    const zoom = ctx.getTransform().a / (globalThis.devicePixelRatio || 1);
    const size = Math.max(18, Math.min(30, 24 * zoom)) / zoom; // about constant on screen
    for (const [b, w] of this.waiting) {
      const age = time - w.at;
      if (age < (far ? URGENT_AFTER : SHOW_AFTER)) continue;
      const st = styleOf(b.typeId);
      const p = toWorld(b.x, b.y);
      const k = (size / 24) * (age >= URGENT_AFTER ? 1 + Math.sin(time * 4) * 0.08 : 1);
      ctx.save();
      ctx.translate(p.x, p.y - st.h - st.roof - 14 - 17 * k);
      ctx.scale(k, k);
      stamp(ctx, badgeSprite(w.want, w.good), 0, 0);
      ctx.restore();
    }
  }

  /** Note what each of your buildings waits for, and since when. */
  scan(world, time) {
    this.scanned = time;
    const next = new Map();
    for (const b of world.buildings) {
      if (b.player !== viewer || b.razed || b.demolished) continue;
      const s = stateOf(b, world.tick);
      const want = s.mode === 'paused' ? 'paused' : s.want;
      if (!want) continue;
      const good = s.good === 'food' ? 'bread' : s.good;
      const old = this.waiting.get(b);
      next.set(b, old && old.want === want && old.good === good ? old : { want, good, at: time });
    }
    this.waiting = next;
  }
}
