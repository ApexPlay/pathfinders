// The trodden earth around the hall.
import { sprite, stamp } from './sprites.js';
import { toWorld } from './iso.js';
import { blob, hash01, ellipse } from './shapes.js';

// --- The yard -------------------------------------------------------------------
/** Trodden earth and a cobbled apron under a headquarters; (0,0) is the middle of the yard. */
export function drawYard(c) {
  const blob = (k) => {
    c.beginPath();
    for (let i = 0; i <= 14; i++) {
      const a = ((i % 14) / 14) * Math.PI * 2;
      const r = k * (0.9 + hash01(i % 14, 1, 210) * 0.2);
      const [x, y] = [Math.cos(a) * 84 * r, Math.sin(a) * 48 * r];
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.fill();
  };
  // the edge fades over the outer quarter: thin layers, each a little smaller
  c.fillStyle = 'rgba(164,130,82,0.14)';
  for (let k = 0; k < 6; k++) blob(1 - k * 0.05);
  const middle = c.createRadialGradient(0, 0, 0, 0, 0, 60);
  middle.addColorStop(0, 'rgba(196,164,108,0.45)');
  middle.addColorStop(1, 'rgba(196,164,108,0)');
  c.fillStyle = middle;
  blob(0.75);
  for (let k = 0; k < 16; k++) { // scuffs
    const a = hash01(k, 2, 211) * Math.PI * 2;
    const r = 0.3 + hash01(k, 3, 212) * 0.45;
    ellipse(c, Math.cos(a) * 84 * r, Math.sin(a) * 48 * r, 3 + hash01(k, 4, 213) * 4, 1.6, 'rgba(92,70,44,0.2)');
  }
  // cobbles, reaching a little towards the door
  for (let row = -6; row <= 6; row++) {
    for (let col = -7; col <= 8; col++) {
      const x = col * 7.6 + (row & 1) * 3.8 + (hash01(col, row, 214) - 0.5) * 1.6;
      const y = row * 4.2 + (hash01(col, row, 215) - 0.5);
      const d = Math.hypot((x - 5) / (x > 5 ? 50 : 46), y / 24);
      if (d > 1.15 || (d > 0.85 && hash01(col, row, 216) < 0.7)) continue; // loose stones at the rim
      ellipse(c, x, y, 4.1, 2.5, 'rgba(92,84,72,0.5)');
      ellipse(c, x, y - 0.3, 3.4, 1.9, hash01(col, row, 217) < 0.5 ? 'rgb(176,172,162)' : 'rgb(146,142,134)');
    }
  }
}

/** Draws the yard under each standing headquarters in view. */
export class Yards {
  draw(ctx, view, world) {
    const { map, hqIds, buildings } = world;
    for (const id of hqIds) {
      const b = buildings[id];
      if (!b || b.razed || b.demolished) continue;
      const p = toWorld(b.x, b.y);
      if (p.x < view.x0 - 20 || p.x > view.x1 + 20 || p.y < view.y0 - 20 || p.y > view.y1 + 20) continue;
      let open = true; // by water or rock the yard is drawn smaller, so it does not cover them
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!map.isGrass(b.x + dx, b.y + dy)) open = false;
      const k = open ? 1 : 0.65;
      const yard = sprite(open ? 'yard' : 'yard-small', 100 * k, 58 * k, 58 * k, (c) => { c.scale(k, k); drawYard(c); });
      stamp(ctx, yard, p.x, p.y + 10);
    }
  }
}
