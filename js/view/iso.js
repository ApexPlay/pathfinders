// Converts between grid cells and isometric screen positions (2:1 diamonds).
// The map can be turned a quarter turn at a time. `toWorld` and `toCell` always speak in
// the game's own cells and know about the turn; "view" cells (rx, ry) are the same cells
// after it, with the same slant the map was always drawn in, and `rawToWorld` draws those.

export const TILE_W = 64;
export const TILE_H = 32;

let turn = 0; // quarter turns, 0 to 3
let MW = 1;   // the map's own width and height
let MH = 1;

/** Sets how the map is turned, for a map `w` by `h` cells. */
export function setView(quarters, w, h) {
  turn = ((quarters % 4) + 4) % 4;
  MW = w;
  MH = h;
}

export const viewTurn = () => turn;

/** Width and height of the map as it is drawn: they swap on a quarter turn. */
export function viewSize() {
  return turn % 2 ? { w: MH, h: MW } : { w: MW, h: MH };
}

/** A cell (or any point between cells) in the game's own terms, to the turned map's. */
export function toView(x, y) {
  switch (turn) {
    case 1: return [MH - 1 - y, x];
    case 2: return [MW - 1 - x, MH - 1 - y];
    case 3: return [y, MW - 1 - x];
    default: return [x, y];
  }
}

/** The way back: a turned-map cell to the game's own. */
export function fromView(rx, ry) {
  switch (turn) {
    case 1: return [ry, MH - 1 - rx];
    case 2: return [MW - 1 - rx, MH - 1 - ry];
    case 3: return [MW - 1 - ry, rx];
    default: return [rx, ry];
  }
}

/** The slant alone, for a cell of the turned map. */
export function rawToWorld(x, y) {
  return { x: (x - y) * TILE_W * 0.5, y: (x + y) * TILE_H * 0.5 };
}

export function toWorld(x, y) {
  const [rx, ry] = toView(x, y);
  return rawToWorld(rx, ry);
}

/** How far back a thing is: bigger is nearer the viewer, so is drawn later. */
export function depth(x, y) {
  const [rx, ry] = toView(x, y);
  return rx + ry;
}

/** The game cell under a world point, not rounded. */
export function toCellF(px, py) {
  const fx = px / (TILE_W * 0.5);
  const fy = py / (TILE_H * 0.5);
  const [x, y] = fromView((fx + fy) * 0.5, (fy - fx) * 0.5);
  return { x, y };
}

export function toCell(px, py) {
  const c = toCellF(px, py);
  return { x: Math.round(c.x), y: Math.round(c.y) };
}

export function diamond(cx, cy, scale = 1) {
  const hw = TILE_W * 0.5 * scale;
  const hh = TILE_H * 0.5 * scale;
  return [[cx, cy - hh], [cx + hw, cy], [cx, cy + hh], [cx - hw, cy]];
}
