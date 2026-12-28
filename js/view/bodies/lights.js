// The window helpers of the body files report where they drew, so the glow of a lit
// building sits on its windows.
let spots = null;
export const lit = (x, y) => { if (spots) spots.push([x, y]); };
export function collectLit(draw) {
  spots = [];
  draw();
  const out = spots;
  spots = null;
  return out;
}
