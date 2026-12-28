// Which building a tap means. A building stands taller than its cell, so a tap
// on its roof lands on a cell behind it.
import { toWorld, depth } from './iso.js';
import { styleOf } from './art.js';

/** The building whose picture holds this world point, front-most first, or null. */
export function roofAt(world, wx, wy) {
  const seen = world.fogOn && world.explored[world.viewer];
  let best = null;
  let bestDepth = -Infinity;
  for (const b of world.buildings) {
    if (!b || b.demolished || b.razed) continue;
    if (seen && !seen[world.map.idx(b.x, b.y)]) continue;
    const st = styleOf(b.typeId);
    const p = toWorld(b.x, b.y);
    if (Math.abs(wx - p.x) > st.hw * 0.9) continue;
    if (wy > p.y + 8 || wy < p.y - (st.h + st.roof + 4)) continue;
    const d = depth(b.x, b.y);
    if (d > bestDepth) { best = b; bestDepth = d; }
  }
  return best;
}

/**
 * The cell to act on for a plain selection tap at world point (wx, wy) that
 * landed on `cell`. A building or door on the cell itself wins; then a settler
 * under the finger (`nearSettler`); then a roof; then the cell.
 */
export function pick(world, wx, wy, cell, nearSettler = false) {
  if (world.map.inBounds(cell.x, cell.y) && world.buildingAt(world.map.idx(cell.x, cell.y))) return cell;
  if (nearSettler) return cell;
  const b = roofAt(world, wx, wy);
  return b ? { x: b.x, y: b.y } : cell;
}
