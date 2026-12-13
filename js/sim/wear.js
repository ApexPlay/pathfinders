// Wear: paths form where settlers walk. Every step onto a cell adds wear, and
// every couple of seconds each cell loses a 64th of what it has (rounded up).
// So a cell settles at a depth that matches how busy it is, and a disused path
// grows over. Whole numbers only, so replaying a save gives the same ground.

export const TREAD = 40;        // added by each step onto a cell
export const MAX_WEAR = 1200;
export const FADE_TICKS = 20;   // how often the ground recovers
export const FADE_SHIFT = 6;    // loses ceil(wear / 2^6) each time
export const SHADES = [120, 260, 480, 800]; // wear at which each darker look starts
export const FAINT = 1;         // levels, used for walking speed and route choice
export const TRAIL = 2;
export const FAINT_WEAR = SHADES[1];
export const TRAIL_WEAR = SHADES[2];

const shadeOf = (v) => {
  let n = 0;
  while (n < SHADES.length && v >= SHADES[n]) n++;
  return n;
};

export class Wear {
  constructor(size) {
    this.value = new Uint16Array(size);
    this.version = 0; // bumps when some cell changes shade (for drawing)
  }

  /** 0 open ground, FAINT, or TRAIL. */
  level(i) {
    const v = this.value[i];
    return v >= TRAIL_WEAR ? TRAIL : v >= FAINT_WEAR ? FAINT : 0;
  }

  /** How dark a cell looks: 0 (nothing) to SHADES.length. */
  shade(i) { return shadeOf(this.value[i]); }

  tread(i) { this._set(i, Math.min(MAX_WEAR, this.value[i] + TREAD)); }

  clear(i) { this._set(i, 0); }

  fade(tick) {
    if (tick % FADE_TICKS !== 0) return;
    const v = this.value;
    for (let i = 0; i < v.length; i++) {
      if (v[i] > 0) this._set(i, v[i] - ((v[i] + (1 << FADE_SHIFT) - 1) >> FADE_SHIFT));
    }
  }

  _set(i, to) {
    if (shadeOf(to) !== shadeOf(this.value[i])) this.version++;
    this.value[i] = to;
  }
}
