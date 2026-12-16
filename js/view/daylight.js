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
  [0.62, 255, 140, 60, 0.22],
  [0.70, 90, 60, 140, 0.34],
  [0.77, 18, 28, 84, 0.48],
  [0.90, 18, 28, 84, 0.48],
  [0.96, 150, 90, 150, 0.28],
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
  const dark = Math.min(1, (a - 0.24) / 0.2);
  if (dark <= 0) return;
  const spr = sprite('lamplight', 60, 60, 60, lamp);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = dark;
  for (const h of world.buildings) {
    if (h.razed || h.demolished || !h.constructed) continue;
    const p = toWorld(h.x, h.y);
    if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
    stamp(ctx, spr, p.x, p.y - 14);
  }
  ctx.restore();
}
