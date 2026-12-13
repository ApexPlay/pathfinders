// The breeze: every 30 to 60 seconds a gust crosses the island from left to
// right, so what it touches moves one after another. It is for looks only, and
// is worked out from the drawing clock, so nothing has to be remembered.

const SLOT = 45;     // one gust in each stretch of this many seconds...
const SPREAD = 15;   // ...starting up to this late, which puts them 30 to 60 apart
const SPEED = 750;   // how fast the front travels, in world units a second
const LASTS = 3.5;   // seconds a gust blows on one spot
const WEST = -2900;  // where a gust starts, left of the widest island

const late = (slot) => {
  const s = Math.sin(slot * 127.1 + 311.7) * 43758.5453;
  return (s - Math.floor(s)) * SPREAD;
};

/** How hard it is blowing at world position `x`: 0 (still) to 1. */
export function gustAt(time, x) {
  const behind = (x - WEST) / SPEED; // how long the front takes to get here
  const at = time - behind;
  const slot = Math.floor(at / SLOT);
  for (let k = slot; k >= slot - 1; k--) {
    const since = at - k * SLOT - late(k);
    if (since > 0 && since < LASTS) return Math.sin((since / LASTS) * Math.PI) ** 2;
  }
  return 0;
}
