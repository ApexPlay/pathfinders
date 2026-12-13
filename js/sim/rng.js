// Small seeded random number generator (mulberry32).
// Every random choice in the simulation goes through one of these,
// so the same seed always gives the same game.

export class Rng {
  constructor(seed) {
    this.s = seed >>> 0;
  }

  /** Float in [0, 1). */
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Integer in [lo, hi], both inclusive. */
  int(lo, hi) {
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }
}
