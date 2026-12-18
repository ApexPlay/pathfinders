// The ground and trails are painted by cell, looking at neighbours, and know only one way
// up. To turn the map they are given a copy of what they read, turned to match.
import { toView, viewSize, fromView } from './iso.js';

/** `arr`, one entry per cell of the game's map, as it lies on the turned map. */
export function turnedArray(arr, mw) {
  const { w, h } = viewSize();
  const out = new arr.constructor(w * h);
  for (let ry = 0; ry < h; ry++) {
    for (let rx = 0; rx < w; rx++) {
      const [x, y] = fromView(rx, ry);
      out[ry * w + rx] = arr[y * mw + x];
    }
  }
  return out;
}

/** The little the ground reads of a world, turned. */
export function turnedWorld(world) {
  const m = world.map;
  const { w, h } = viewSize();
  const map = {
    width: w,
    height: h,
    idx: (x, y) => y * w + x,
    inBounds: (x, y) => x >= 0 && y >= 0 && x < w && y < h,
  };
  for (const k of ['terrain', 'deposits', 'rich', 'river', 'ford', 'fish']) map[k] = turnedArray(m[k], m.width);
  const buildings = world.buildings
    .filter((b) => b.typeId === 'headquarters' || b.typeId === 'stronghold')
    .map((b) => { const [x, y] = toView(b.x, b.y); return { typeId: b.typeId, x, y }; });
  return { map, buildings, island: world.island };
}
