// Day and night: a colour laid over the picture, and lamplight at the buildings after dark.
// Drawing only, timed off the game clock, so it pauses and speeds up with the game.
import { sprite, stamp } from './sprites.js';
import { toWorld } from './iso.js';
import { TICKS_PER_SECOND } from '../sim/world.js';

const DAY_SECONDS = 480; // one full day and night

// [time of day 0..1, red, green, blue, how strong]; a game starts in the morning, at 0
const SKY = [
  [0.00, 255, 190, 140, 0.10],
  [0.08, 255, 230, 190, 0.00],
  [0.52, 255, 230, 190, 0.00],
  [0.62, 255, 140, 60, 0.16],
  [0.70, 100, 75, 160, 0.21],
  [0.77, 38, 56, 140, 0.27],
  [0.90, 38, 56, 140, 0.27],
  [0.96, 150, 90, 150, 0.18],
  [1.00, 255, 190, 140, 0.10],
];

function skyAt(t) {
  let k = 1;
  while (SKY[k][0] < t) k++;
  const a = SKY[k - 1];
  const b = SKY[k];
  const u = (t - a[0]) / (b[0] - a[0]);
  return [1, 2, 3, 4].map((n) => a[n] + (b[n] - a[n]) * u);
}

/** How dark it is at a tick: 0 by day, 1 in the middle of the night. */
export function nightAt(tick) {
  const a = skyAt((tick / (DAY_SECONDS * TICKS_PER_SECOND)) % 1)[3];
  return Math.max(0, Math.min(1, (a - 0.13) / 0.13));
}

function lamp(c) {
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 60);
  g.addColorStop(0, 'rgba(255,205,110,0.55)');
  g.addColorStop(0.35, 'rgba(255,170,70,0.22)');
  g.addColorStop(1, 'rgba(255,150,50,0)');
  c.fillStyle = g;
  c.fillRect(-60, -60, 120, 120);
}

export function drawDaylight(ctx, world, alpha, view) {
  const t = ((world.tick + alpha) / (DAY_SECONDS * TICKS_PER_SECOND)) % 1;
  const [r, g, b, a] = skyAt(t);
  if (a < 0.005) return;
  ctx.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},${a.toFixed(3)})`;
  ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  const dark = Math.min(1, (a - 0.13) / 0.13);
  if (dark <= 0) return;
  const spr = sprite('lamplight', 60, 60, 60, lamp);
  ctx.save();
  ctx.globalAlpha = dark;
  for (const h of world.buildings) {
    if (h.razed || h.demolished || !h.constructed) continue;
    const p = toWorld(h.x, h.y);
    if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
    stamp(ctx, spr, p.x, p.y - 14);
  }
  ctx.restore();
}
