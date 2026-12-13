// Converts between grid cells and isometric screen positions (2:1 diamonds).

export const TILE_W = 64;
export const TILE_H = 32;

export function toWorld(x, y) {
  return { x: (x - y) * TILE_W * 0.5, y: (x + y) * TILE_H * 0.5 };
}

export function toCell(px, py) {
  const fx = px / (TILE_W * 0.5);
  const fy = py / (TILE_H * 0.5);
  return { x: Math.round((fx + fy) * 0.5), y: Math.round((fy - fx) * 0.5) };
}

export function diamond(cx, cy, scale = 1) {
  const hw = TILE_W * 0.5 * scale;
  const hh = TILE_H * 0.5 * scale;
  return [[cx, cy - hh], [cx + hw, cy], [cx, cy + hh], [cx - hw, cy]];
}
