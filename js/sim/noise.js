// Seeded 2D Perlin noise with a few octaves, used to shape the island.
import { Rng } from './rng.js';

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;

function grad(h, x, y) {
  switch (h & 7) {
    case 0: return x + y;
    case 1: return -x + y;
    case 2: return x - y;
    case 3: return -x - y;
    case 4: return x;
    case 5: return -x;
    case 6: return y;
    default: return -y;
  }
}

export class Noise {
  constructor(seed, frequency = 0.07, octaves = 4) {
    const rng = new Rng(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = rng.int(0, i);
      const t = p[i]; p[i] = p[j]; p[j] = t;
    }
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    this.frequency = frequency;
    this.octaves = octaves;
  }

  perlin(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const X = xi & 255;
    const Y = yi & 255;
    const P = this.perm;
    const u = fade(xf);
    const v = fade(yf);
    const aa = P[P[X] + Y];
    const ab = P[P[X] + Y + 1];
    const ba = P[P[X + 1] + Y];
    const bb = P[P[X + 1] + Y + 1];
    const x1 = lerp(grad(aa, xf, yf), grad(ba, xf - 1, yf), u);
    const x2 = lerp(grad(ab, xf, yf - 1), grad(bb, xf - 1, yf - 1), u);
    return lerp(x1, x2, v);
  }

  /** Roughly in [-1, 1], usually within [-0.6, 0.6]. */
  get(x, y) {
    let amp = 1;
    let f = this.frequency;
    let sum = 0;
    let norm = 0;
    for (let o = 0; o < this.octaves; o++) {
      sum += this.perlin(x * f + o * 31.7, y * f + o * 17.3) * amp;
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return sum / norm;
  }
}
