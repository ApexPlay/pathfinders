// The ground: terrain per cell, plus trees and rocks. Pure data, no drawing.
// Cells are referred to by index: i = y * width + x.
import { Noise } from './noise.js';
import { Rng } from './rng.js';

export const GRASS = 0;
export const WATER = 1;
export const MOUNTAIN = 2;
export const TREE_LOGS = 2;   // logs one full-grown tree gives
export const ROCK_STONE = 4;  // stone one rock pile gives
export const NEIGHBORS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class GameMap {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    const n = width * height;
    this.terrain = new Uint8Array(n);
    this.trees = new Uint8Array(n);  // logs left in the tree on this cell, 0 = none
    this.rocks = new Uint8Array(n);  // stone left on this cell, 0 = none
    this.fields = new Uint8Array(n); // 0 = none, 1 = crop growing, 2 = ripe
    this.version = 0;                // bumps whenever trees or rocks change
  }

  idx(x, y) { return y * this.width + x; }
  inBounds(x, y) { return x >= 0 && y >= 0 && x < this.width && y < this.height; }
  isGrass(x, y) { return this.inBounds(x, y) && this.terrain[y * this.width + x] === GRASS; }
  isClear(i) { return this.terrain[i] === GRASS && this.trees[i] === 0 && this.rocks[i] === 0 && this.fields[i] === 0; }
  nextToWater(x, y) { return this._touches(x, y, WATER); }

  takeTree(i) {
    if (this.trees[i] === 0) return false;
    this.trees[i]--;
    this.version++;
    return true;
  }

  takeRock(i) {
    if (this.rocks[i] === 0) return false;
    this.rocks[i]--;
    this.version++;
    return true;
  }

  plantTree(i) {
    this.trees[i] = TREE_LOGS;
    this.version++;
  }

  /** Builds an island with lakes, mountains, forests and rock fields from a seed. */
  generate(seed) {
    const rng = new Rng(seed ^ 0x51ed270b);
    const heightNoise = new Noise(seed, 0.07, 4);
    const forestNoise = new Noise(seed + 101, 0.12, 3);
    const cx = this.width / 2;
    const cy = this.height / 2;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const i = this.idx(x, y);
        let h = heightNoise.get(x, y);
        // Sink the edges into the sea so the land reads as an island.
        const edge = Math.hypot(x - cx, y - cy) / (this.width / 2);
        h -= Math.max(0, edge - 0.9) * 1.5;
        if (h < -0.2) this.terrain[i] = WATER;
        else if (h > 0.2) this.terrain[i] = MOUNTAIN;
        else {
          this.terrain[i] = GRASS;
          if (forestNoise.get(x, y) > 0.08 && rng.next() < 0.75) this.trees[i] = TREE_LOGS;
        }
      }
    }
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const i = this.idx(x, y);
        if (this.terrain[i] !== GRASS || this.trees[i] > 0) continue;
        if (this._touches(x, y, MOUNTAIN) && rng.next() < 0.45) this.rocks[i] = ROCK_STONE;
      }
    }
    this.version++;
  }

  /** Picks a roomy, central patch of grass for the headquarters. */
  findStart() {
    const mx = this.width >> 1;
    const my = this.height >> 1;
    let best = this.idx(mx, my);
    let bestScore = -1000;
    for (let y = my - 10; y <= my + 10; y += 2) {
      for (let x = mx - 10; x <= mx + 10; x += 2) {
        if (!this.inBounds(x, y)) continue;
        let score = 0;
        for (let dy = -5; dy <= 5; dy++) {
          for (let dx = -5; dx <= 5; dx++) if (this.isGrass(x + dx, y + dy)) score++;
        }
        score -= Math.abs(x - mx) + Math.abs(y - my);
        if (score > bestScore) {
          bestScore = score;
          best = this.idx(x, y);
        }
      }
    }
    return best;
  }

  /** Clears a spot for the headquarters and makes sure wood and stone are close by. */
  prepareStart(center, rng) {
    const cx = center % this.width;
    const cy = (center / this.width) | 0;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (this.inBounds(x, y) && Math.abs(dx) + Math.abs(dy) <= 4) {
          const i = this.idx(x, y);
          this.terrain[i] = GRASS;
          this.trees[i] = 0;
          this.rocks[i] = 0;
        }
      }
    }
    if (this._countNear(cx, cy, 9, this.trees) < 14) this._scatter(cx, cy, cx + 6, cy - 3, 3, this.trees, TREE_LOGS, rng);
    if (this._countNear(cx, cy, 9, this.rocks) < 4) this._scatter(cx, cy, cx - 5, cy + 5, 2, this.rocks, ROCK_STONE, rng);
    this.version++;
  }

  _touches(x, y, t) {
    for (const [dx, dy] of NEIGHBORS) {
      const nx = x + dx;
      const ny = y + dy;
      if (this.inBounds(nx, ny) && this.terrain[this.idx(nx, ny)] === t) return true;
    }
    return false;
  }

  _countNear(cx, cy, r, layer) {
    let n = 0;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (this.inBounds(x, y) && layer[this.idx(x, y)] > 0) n++;
      }
    }
    return n;
  }

  _scatter(hx, hy, ax, ay, r, layer, amount, rng) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = ax + dx;
        const y = ay + dy;
        if (!this.isGrass(x, y)) continue;
        const i = this.idx(x, y);
        if (!this.isClear(i) || Math.abs(x - hx) + Math.abs(y - hy) <= 4) continue;
        if (rng.next() < 0.7) layer[i] = amount;
      }
    }
  }
}
