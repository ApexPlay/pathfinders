// The ground: terrain per cell, plus trees and rocks. Pure data, no drawing.
// Cells are referred to by index: i = y * width + x.
import { Noise } from './noise.js';
import { Rng } from './rng.js';
import { islandOf } from './islands.js';

export const GRASS = 0;
export const WATER = 1;
export const MOUNTAIN = 2;
export const TREE_LOGS = 2;   // logs one full-grown tree gives
export const ROCK_STONE = 4;  // stone one rock pile gives
export const COAL = 1;
export const IRON = 2;
export const COPPER = 3;
export const GOLD = 4;
export const COPPER_PER_IRON = 1.2; // copper seams for every iron one
export const GOLD_SEAMS = 3; // at least this many on every island, all away from the start
export const START_GAME = 4; // herds within reach of the start
export const START_SEAMS = 2; // seams of each kind every island offers inside the starting land
export const START_TREES = 12; // trees every starting land offers, even a desert's
export const START_ROCKS = 6;  // rock piles every starting land offers
export const START_SHOALS = 5; // shoals beside the starting land, where it reaches water
export const START_FRUIT = 8; // wild food plants every starting land offers
export const FRUIT_SHARE = 0.1045; // of the open grass grows wild food
// wild food (map.plants): picked, then ripens again
export const APPLE = 1;
export const BERRY = 2;
export const PUMPKIN = 3;
export const MELON = 4;
// scenery (map.decor): no use, and gone for good once built or sown over
export const WHEAT = 1;
export const FLOWERS = 2;
export const MUSHROOMS = 3;
export const REEDS = 4;
export const LILY = 5;
// how far apart two allies start, and the distance they are best at
// How far apart two allies start, tried widest first: far enough that neither is in the way of the other's
// growth, and nearer only on an island too small for that.
export const ALLY_NEAR = 13;
export const ALLY_FAR = 19;
const ALLY_RANGES = [[50, 70, 55], [42, 56, 48], [34, 46, 38], [26, 38, 30], [20, 30, 24], [ALLY_NEAR, ALLY_FAR, 15]];
export const NEIGHBORS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// not Math.hypot, which browsers may round differently; two players must build the same map
const dist = (dx, dy) => Math.sqrt(dx * dx + dy * dy);

// Eight fixed directions (not sines and cosines, which browsers may round differently).
const DIRS8 = [[1, 0], [0.7071, 0.7071], [0, 1], [-0.7071, 0.7071], [-1, 0], [-0.7071, -0.7071], [0, -1], [0.7071, -0.7071]];

/** The big island in the middle and the five islets round it, for the island chain: [x, y, radius]. */
function chainBlobs(width, height, seed) {
  const rng = new Rng(seed ^ 0x3c4a1);
  const cx = width / 2;
  const cy = height / 2;
  const blobs = [[cx, cy, width * 0.3]];
  const order = DIRS8.map((d, k) => [rng.next(), k]).sort((a, b) => a[0] - b[0]).slice(0, 5);
  for (const [, k] of order) {
    const d = width * (0.37 + rng.next() * 0.04);
    blobs.push([cx + DIRS8[k][0] * d, cy + DIRS8[k][1] * d, width * (0.075 + rng.next() * 0.04)]);
  }
  return blobs;
}

export class GameMap {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    const n = width * height;
    this.terrain = new Uint8Array(n);
    this.trees = new Uint8Array(n);  // logs left in the tree on this cell, 0 = none
    this.rocks = new Uint8Array(n);  // stone left on this cell, 0 = none
    this.fields = new Uint8Array(n); // 0 = none, 1 = crop growing, 2 = ripe
    this.deposits = new Uint8Array(n); // 0 = none, COAL, IRON or COPPER; only on mountain cells a mine fits on
    this.rich = new Uint8Array(n);     // 1 = that deposit is a rich one
    this.fish = new Uint8Array(n);   // 1 = a shoal in this water cell, next to the shore
    this.game = new Uint8Array(n);   // 1 = wild deer graze on this grass cell
    this.plants = new Uint8Array(n); // 0 = none, APPLE, BERRY, PUMPKIN or MELON
    this.ripe = new Uint8Array(n);   // 1 = that plant has food to pick
    this.decor = new Uint8Array(n);  // scenery: 0 = none, WHEAT ... LILY
    this.river = new Uint8Array(n);  // 1 = part of a river (sim/river.js)
    this.ford = new Uint8Array(n);   // 1 = a ford: walkable, slowly, and nothing else
    this.version = 0;                // bumps whenever trees or rocks change
  }

  idx(x, y) { return y * this.width + x; }
  inBounds(x, y) { return x >= 0 && y >= 0 && x < this.width && y < this.height; }
  isGrass(x, y) { return this.inBounds(x, y) && this.terrain[y * this.width + x] === GRASS && !this.ford[y * this.width + x]; }
  isClear(i) { return this.terrain[i] === GRASS && !this.ford[i] && this.trees[i] === 0 && this.rocks[i] === 0 && this.fields[i] === 0
    && this.plants[i] !== APPLE; } // bushes, vines and scenery don't get in the way
  nextToWater(x, y) { return this._touches(x, y, WATER); }

  /** True with water or a ford within two cells: good ground for crops. */
  watered(i) {
    const x = i % this.width;
    const y = (i / this.width) | 0;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (!this.inBounds(x + dx, y + dy)) continue;
        const j = this.idx(x + dx, y + dy);
        if (this.terrain[j] === WATER || this.ford[j]) return true;
      }
    }
    return false;
  }

  nextToFish(x, y) {
    return NEIGHBORS.some(([dx, dy]) => this.inBounds(x + dx, y + dy) && this.fish[this.idx(x + dx, y + dy)] > 0);
  }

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

  takeFruit(i) {
    if (!this.ripe[i]) return false;
    this.ripe[i] = 0;
    this.version++;
    return true;
  }

  /** Something is built or sown here: whatever grew on the cell is gone. */
  clearPlants(i) {
    this.plants[i] = this.ripe[i] = this.decor[i] = 0;
    this.version++;
  }

  plantTree(i) {
    this.trees[i] = TREE_LOGS;
    this.version++;
  }

  /** Builds an island with lakes, mountains, forests and rock fields from a seed. */
  generate(seed, kind) {
    const isle = islandOf(kind);
    const rng = new Rng(seed ^ 0x51ed270b);
    const heightNoise = new Noise(seed, 0.07, 4);
    const forestNoise = new Noise(seed + 101, 0.12, 3);
    const cx = this.width / 2;
    const cy = this.height / 2;
    const blobs = isle.chain ? chainBlobs(this.width, this.height, seed) : null;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const i = this.idx(x, y);
        let h = heightNoise.get(x, y);
        // Sink the edges into the sea so the land reads as an island.
        const edge = dist(x - cx, y - cy) / (this.width / 2);
        h -= Math.max(0, edge - 0.9) * 1.5;
        if (blobs) {
          // land only inside the main island and the islets, with a plateau in each
          let m = 0;
          for (const [bx, by, r] of blobs) m = Math.max(m, Math.min(1, (1 - dist(x - bx, y - by) / r) * 2.2));
          h = m > 0 ? heightNoise.get(x, y) * 0.55 + m * 0.5 - 0.3 : -1;
        }
        if (h < isle.sea) this.terrain[i] = WATER;
        else if (h > isle.peak) this.terrain[i] = MOUNTAIN;
        else {
          this.terrain[i] = GRASS;
          if (forestNoise.get(x, y) > isle.forest && rng.next() < isle.trees) this.trees[i] = TREE_LOGS;
        }
      }
    }
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const i = this.idx(x, y);
        if (this.terrain[i] !== GRASS || this.trees[i] > 0) continue;
        if (this._touches(x, y, MOUNTAIN) && rng.next() < isle.rocks) this.rocks[i] = ROCK_STONE;
      }
    }
    this.version++;
  }

  /**
   * False if a new outcrop on (x, y) might cut walkable ground in two: the open cells beside
   * it have to stay joined to each other round it.
   */
  _canRaise(x, y) {
    const ring = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]].map(([dx, dy]) => {
      const nx = x + dx, ny = y + dy;
      if (!this.inBounds(nx, ny)) return false;
      const j = this.idx(nx, ny);
      return this.terrain[j] === GRASS && !this.occupied?.(j);
    });
    const gap = ring.indexOf(false);
    if (gap < 0) return true;
    let groups = 0, counted = false;
    for (let k = 1; k <= 8; k++) {
      const c = (gap + k) % 8;
      if (!ring[c]) counted = false;
      else if (c % 2 === 0 && !counted) { groups++; counted = true; }
    }
    return groups <= 1;
  }

  /** A mine covers a mountain cell and opens onto the flat cell diagonally in front of it. */
  mineable(x, y) {
    return this.inBounds(x, y) && this.terrain[this.idx(x, y)] === MOUNTAIN && this.isGrass(x + 1, y + 1);
  }

  /**
   * Scatters coal, iron and copper along the mountainsides, in patches. Then makes sure
   * there are START_SEAMS of each whose door is inside the starting land (`owned`),
   * raising a small outcrop where the island has no mountain there.
   */
  placeDeposits(seed, starts) {
    const rng = new Rng(seed ^ 0x0de9051);
    const kinds = new Noise(seed + 202, 0.13, 2);
    const copper = new Noise(seed + 303, 0.15, 2);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (!this.mineable(x, y) || rng.next() >= 0.5) continue;
        const i = this.idx(x, y);
        this.deposits[i] = copper.get(x, y) > 0.1 ? COPPER : (kinds.get(x, y) > 0 ? COAL : IRON);
        this.rich[i] = rng.next() < 0.3 ? 1 : 0;
      }
    }
    const near = new Set();
    for (const start of starts) {
      for (const spot of this._seamsBy(rng, start)) near.add(spot);
    }
    this._balanceMetals(copper, [...near]);
    this.version++;
  }

  /** Makes sure each kind of seam is on offer by one start; returns the spots it could use. */
  _seamsBy(rng, { center, owned, reachable }) {
    const cx = center % this.width;
    const cy = (center / this.width) | 0;
    const spots = []; // every cell near the start, in a shuffled order
    for (let y = cy - 10; y <= cy + 10; y++) {
      for (let x = cx - 10; x <= cx + 10; x++) {
        if (this.isGrass(x + 1, y + 1) && owned(x + 1, y + 1) && reachable(this.idx(x + 1, y + 1))) spots.push([x, y, rng.next()]);
      }
    }
    spots.sort((a, b) => a[2] - b[2]);
    // The door stays two cells clear of the headquarters.
    const roomy = ([x, y]) => Math.max(Math.abs(x + 1 - cx - 0.5), Math.abs(y + 1 - cy - 0.5)) > 2.5;
    for (const kind of [COAL, IRON, COPPER]) {
      let have = spots.filter(([x, y]) => this.mineable(x, y) && this.deposits[this.idx(x, y)] === kind && this.isClear(this.idx(x + 1, y + 1)) && roomy([x, y])).length;
      // Existing mountainside first, then fresh outcrops away from the middle.
      const bare = spots.filter(([x, y]) => this.mineable(x, y) && !this.deposits[this.idx(x, y)] && roomy([x, y]));
      const grass = spots.filter(([x, y]) => this.isGrass(x, y) && dist(x - cx, y - cy) >= 6);
      // and closer in only where a cramped island leaves no choice
      const near = spots.filter(([x, y]) => this.isGrass(x, y) && roomy([x, y]));
      for (const [x, y] of [...bare, ...grass, ...near]) {
        if (have >= START_SEAMS) break;
        const i = this.idx(x, y);
        const door = this.idx(x + 1, y + 1);
        // Earlier outcrops may have changed what is free here.
        if (this.deposits[i] || !this.isGrass(x + 1, y + 1) || !(this.terrain[i] === MOUNTAIN || this.isGrass(x, y))) continue;
        if (this.isGrass(x - 1, y - 1) === false && this.deposits[this.idx(x - 1, y - 1)]) continue; // would bury that seam's door
        if (this.terrain[i] !== MOUNTAIN && !this._canRaise(x, y)) continue;
        this.terrain[i] = MOUNTAIN;
        this.trees[i] = this.rocks[i] = 0;
        this.trees[door] = this.rocks[door] = 0;
        this.deposits[i] = kind;
        have++;
      }
    }
    // Guarantee at least 2 bare mountainside spots with clear grass doorways for Quarries.
    let haveQ = spots.filter(([x, y]) => this.mineable(x, y) && !this.deposits[this.idx(x, y)] && this.isClear(this.idx(x + 1, y + 1)) && roomy([x, y])).length;
    if (haveQ < 2) {
      const bareQ = spots.filter(([x, y]) => this.mineable(x, y) && !this.deposits[this.idx(x, y)] && roomy([x, y]));
      const grassQ = spots.filter(([x, y]) => this.isGrass(x, y) && dist(x - cx, y - cy) >= 6);
      const nearQ = spots.filter(([x, y]) => this.isGrass(x, y) && roomy([x, y]));
      for (const [x, y] of [...bareQ, ...grassQ, ...nearQ]) {
        if (haveQ >= 2) break;
        const i = this.idx(x, y);
        const door = this.idx(x + 1, y + 1);
        if (this.deposits[i] || !this.isGrass(x + 1, y + 1) || !(this.terrain[i] === MOUNTAIN || this.isGrass(x, y))) continue;
        if (this.isGrass(x - 1, y - 1) === false && this.deposits[this.idx(x - 1, y - 1)]) continue;
        if (this.terrain[i] !== MOUNTAIN && !this._canRaise(x, y)) continue;
        this.terrain[i] = MOUNTAIN;
        this.trees[i] = this.rocks[i] = 0;
        this.trees[door] = this.rocks[door] = 0;
        haveQ++;
      }
    }
    return spots;
  }

  /**
   * Re-divides the copper and iron seams so there are COPPER_PER_IRON times as many of
   * copper. Seams by the start (`spots`) stay as they are, so both are still on offer.
   */
  _balanceMetals(noise, spots) {
    const start = new Set(spots.map(([x, y]) => this.idx(x, y)));
    const far = [];
    let total = 0;
    let startCopper = 0;
    for (let i = 0; i < this.deposits.length; i++) {
      if (this.deposits[i] !== COPPER && this.deposits[i] !== IRON) continue;
      total++;
      if (!start.has(i)) far.push([noise.get(i % this.width, (i / this.width) | 0), i]);
      else if (this.deposits[i] === COPPER) startCopper++;
    }
    const copper = Math.round((total * COPPER_PER_IRON) / (1 + COPPER_PER_IRON));
    far.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    far.forEach(([, i], k) => { this.deposits[i] = k < copper - startCopper ? COPPER : IRON; });
  }

  /**
   * Puts shoals in patches along the shores, then tops up the water beside the
   * starting land (`owned`) so a fisher there has somewhere to go.
   */
  placeFish(seed, starts) {
    const rng = new Rng(seed ^ 0x0f15b);
    const patches = new Noise(seed + 404, 0.16, 2);
    const nearStart = starts.map(() => []);
    const shoals = starts.map(() => 0);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const i = this.idx(x, y);
        if (this.terrain[i] !== WATER) continue;
        const shore = NEIGHBORS.filter(([dx, dy]) => this.isGrass(x + dx, y + dy));
        if (shore.length === 0) continue;
        if (patches.get(x, y) > 0.04 && rng.next() < 0.7) this.fish[i] = 1;
        if (this.river[i] && rng.next() < 0.25) this.fish[i] = 1; // rivers are good fishing
        starts.forEach(({ owned }, k) => {
          if (!shore.some(([dx, dy]) => owned(x + dx, y + dy) && this.isClear(this.idx(x + dx, y + dy)))) return;
          if (this.fish[i]) shoals[k]++;
          else nearStart[k].push([rng.next(), i]);
        });
      }
    }
    nearStart.forEach((spots, k) => {
      spots.sort((a, b) => a[0] - b[0]);
      for (const [, i] of spots) {
        if (shoals[k] >= START_SHOALS) break;
        this.fish[i] = 1;
        shoals[k]++;
      }
    });
  }

  /**
   * Makes sure a fisher can work inside each starting land or one guard tower out (`reach`):
   * a shoal in the water there, or where there is no water at all, a small pond with one.
   */
  ensureFish(seed, starts) {
    const rng = new Rng(seed ^ 0x0f0d);
    for (const { center, owned, reach } of starts) {
      const cells = [...reach];
      if (cells.some((i) => this.isGrass(i % this.width, (i / this.width) | 0) && this.nextToFish(i % this.width, (i / this.width) | 0))) continue;
      let water = -1;
      for (const i of cells) {
        const x = i % this.width;
        const y = (i / this.width) | 0;
        const n = NEIGHBORS.map(([dx, dy]) => [x + dx, y + dy]).find(([a, b]) => this.inBounds(a, b) && this.terrain[this.idx(a, b)] === WATER);
        if (n) { water = this.idx(...n); break; }
      }
      if (water < 0) {
        const cx = center % this.width;
        const cy = (center / this.width) | 0;
        const spots = cells.filter((i) => {
          const x = i % this.width;
          const y = (i / this.width) | 0;
          if (!this.isClear(i) || this.nearSeam(x, y) || this.occupied?.(i) || dist(x - cx, y - cy) < 6) return false;
          // open ground all round, so the pond cuts nobody off
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) if (!this.isGrass(x + dx, y + dy) || this.occupied?.(this.idx(x + dx, y + dy))) return false;
          }
          return true;
        }).map((i) => [(owned(i % this.width, (i / this.width) | 0) ? 0 : 1) + rng.next(), i]);
        if (!spots.length) continue;
        spots.sort((a, b) => a[0] - b[0]);
        water = spots[0][1];
        this.terrain[water] = WATER;
        this.plants[water] = this.ripe[water] = this.decor[water] = this.game[water] = 0;
      }
      this.fish[water] = 1;
    }
    this.version++;
  }

  /**
   * Makes sure the enemy's starting land offers a seam of coal, iron and copper
   * too, so that it can run the same supply chains you do.
   */
  addSeams(seed, center, owned, reachable) {
    const rng = new Rng(seed ^ 0x0e4e);
    const cx = center % this.width;
    const cy = (center / this.width) | 0;
    const spots = [];
    for (let y = cy - 9; y <= cy + 9; y++) {
      for (let x = cx - 9; x <= cx + 9; x++) {
        if (!this.isGrass(x + 1, y + 1) || !owned(x + 1, y + 1) || !reachable(this.idx(x + 1, y + 1))) continue;
        if (this.mineable(x, y)) spots.push([rng.next(), x, y]);
        // closer in only where nothing further out will do
        else if (this.isGrass(x, y)) spots.push([(dist(x - cx, y - cy) >= 4 ? 1 : 2) + rng.next(), x, y]);
      }
    }
    spots.sort((a, b) => a[0] - b[0]);
    for (const kind of [COAL, IRON, COPPER]) {
      const open = ([, x, y]) => this.mineable(x, y) && this.deposits[this.idx(x, y)] === kind && this.isClear(this.idx(x + 1, y + 1));
      if (spots.some(open)) continue;
      for (const [, x, y] of spots) {
        const i = this.idx(x, y);
        if (this.deposits[i] || !this.isGrass(x + 1, y + 1) || !(this.terrain[i] === MOUNTAIN || this.isGrass(x, y))) continue;
        if (this.inBounds(x - 1, y - 1) && this.deposits[this.idx(x - 1, y - 1)]) continue; // would bury that seam's door
        if (this.occupied && this.occupied(i)) continue;
        if (this.terrain[i] !== MOUNTAIN && !this._canRaise(x, y)) continue;
        this.terrain[i] = MOUNTAIN;
        this.trees[i] = this.rocks[i] = 0;
        this.trees[this.idx(x + 1, y + 1)] = this.rocks[this.idx(x + 1, y + 1)] = 0;
        this.deposits[i] = kind;
        // a new outcrop may have closed the way to its own door or an earlier seam's
        if (!reachable(this.idx(x + 1, y + 1), true)) continue;
        break;
      }
    }
    this.version++;
  }

  /**
   * A few rich-looking yellow seams, outside the starting land: worth expanding for. Each
   * start gets one a single guard tower away (`reach`), and the rest lie well away.
   */
  placeGold(seed, starts) {
    const rng = new Rng(seed ^ 0x601d);
    const centers = starts.map((s) => s.center);
    const dists = (x, y) => centers.map((c) => dist(x - (c % this.width), y - ((c / this.width) | 0)));
    const far = (x, y) => Math.min(...dists(x, y));
    // with two players, gold lies as evenly between them as it can
    const order = (x, y) => (centers.length > 1 ? Math.round(Math.abs(dists(x, y)[0] - dists(x, y)[1]) / 4) : 0) + rng.next();
    const mountains = [];
    const meadows = [];
    for (let y = 2; y < this.height - 3; y++) {
      for (let x = 2; x < this.width - 3; x++) {
        const d = far(x, y);
        if (d < 12) continue;
        if (this.mineable(x, y)) mountains.push([order(x, y), x, y]);
        else if (d < 20 && this.isGrass(x, y) && this.isGrass(x + 1, y + 1)) meadows.push([order(x, y), x, y]);
      }
    }
    mountains.sort((a, b) => a[0] - b[0]);
    meadows.sort((a, b) => a[0] - b[0]);
    let n = 0;
    const lay = (x, y) => {
      const i = this.idx(x, y);
      // do not bury a door, or a seam that is already someone's only one
      if (!this.isGrass(x + 1, y + 1) || this.deposits[i] || this.occupied?.(i)) return false;
      if (this.terrain[i] !== MOUNTAIN) {
        if (!this.isGrass(x, y) || (this.inBounds(x - 1, y - 1) && this.deposits[this.idx(x - 1, y - 1)]) || !this._canRaise(x, y)) return false;
        this.terrain[i] = MOUNTAIN;
        this.trees[i] = this.rocks[i] = 0;
      }
      this.trees[this.idx(x + 1, y + 1)] = this.rocks[this.idx(x + 1, y + 1)] = 0;
      this.deposits[i] = GOLD;
      this.rich[i] = rng.next() < 0.5 ? 1 : 0;
      n++;
      return true;
    };
    for (const { owned, reach } of starts) {
      const has = [...reach].some((door) => {
        const i = door - this.width - 1;
        return i >= 0 && this.deposits[i] === GOLD && this.isGrass(door % this.width, (door / this.width) | 0);
      });
      if (has) continue;
      const spots = [];
      for (const door of reach) {
        const x = (door % this.width) - 1;
        const y = ((door / this.width) | 0) - 1;
        if (x < 0 || y < 0 || owned(x, y) || owned(x + 1, y + 1)) continue;
        // well out if it can be, and on a mountainside before a new outcrop
        spots.push([(far(x, y) < 12 ? 4 : 0) + (this.mineable(x, y) ? 0 : 2) + rng.next(), x, y]);
      }
      spots.sort((a, b) => a[0] - b[0]);
      spots.some(([, x, y]) => lay(x, y));
    }
    for (const [, x, y] of [...mountains, ...meadows]) {
      if (n >= GOLD_SEAMS) break;
      lay(x, y);
    }
    this.version++;
  }

  /**
   * Stonecutters stay inside the border, so tops up the rock on a starting land that has
   * little: without stone there are no towers, and so no more land.
   */
  ensureRocks(seed, center, owned) {
    const rng = new Rng(seed ^ 0x0c0c ^ center);
    const cx = center % this.width;
    const cy = (center / this.width) | 0;
    let have = 0;
    const spots = [];
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (!owned(x, y)) continue;
        const i = this.idx(x, y);
        if (this.rocks[i]) have++;
        else if (this.isGrass(x, y) && this.isClear(i) && !this.nearSeam(x, y) && !this.game[i]
          && !this.occupied?.(i) && Math.abs(x - cx) + Math.abs(y - cy) > 5) spots.push([rng.next(), i]);
      }
    }
    spots.sort((a, b) => a[0] - b[0]);
    for (let k = 0; k < spots.length && have < START_ROCKS; k++, have++) this.rocks[spots[k][1]] = ROCK_STONE;
    this.version++;
  }

  /** Woodcutters stay inside the border too: tops up the trees on a starting land that has few. */
  ensureTrees(seed, center, owned) {
    const rng = new Rng(seed ^ 0x07ee5 ^ center);
    const cx = center % this.width;
    const cy = (center / this.width) | 0;
    let have = 0;
    const spots = [];
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (!owned(x, y)) continue;
        const i = this.idx(x, y);
        if (this.trees[i]) have++;
        else if (this.isGrass(x, y) && this.isClear(i) && !this.nearSeam(x, y) && !this.game[i]
          && !this.occupied?.(i) && Math.abs(x - cx) + Math.abs(y - cy) > 5) spots.push([rng.next(), i]);
      }
    }
    spots.sort((a, b) => a[0] - b[0]);
    for (let k = 0; k < spots.length && have < START_TREES; k++, have++) this.trees[spots[k][1]] = TREE_LOGS;
    this.version++;
  }

  /** True on or right around a seam and its mine's door: kept free of anything that blocks building. */
  nearSeam(x, y) {
    for (let sy = y - 2; sy <= y + 1; sy++) {
      for (let sx = x - 2; sx <= x + 1; sx++) if (this.inBounds(sx, sy) && this.deposits[this.idx(sx, sy)]) return true;
    }
    return false;
  }

  /** Takes the trees and rocks away from around every seam. */
  clearSeams() {
    for (let i = 0; i < this.terrain.length; i++) {
      if (this.nearSeam(i % this.width, (i / this.width) | 0)) this.trees[i] = this.rocks[i] = 0;
    }
    this.version++;
  }

  _besideMountain(x, y) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (this.inBounds(x + dx, y + dy) && this.terrain[this.idx(x + dx, y + dy)] === MOUNTAIN) return true;
      }
    }
    return false;
  }

  /** Herds of deer on grass at the edges of the forests, with a few sure to be near the start. */
  placeGame(seed, starts) {
    const rng = new Rng(seed ^ 0x0dee7);
    const herds = new Noise(seed + 505, 0.15, 2);
    const nearStart = starts.map(() => []);
    const near = starts.map(() => 0);
    for (let y = 1; y < this.height - 1; y++) {
      for (let x = 1; x < this.width - 1; x++) {
        const i = this.idx(x, y);
        // not at the foot of a mountain, where they look as if they stand on it
        if (!this.isClear(i) || this._besideMountain(x, y)) continue;
        let woods = 0;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) if (this.inBounds(x + dx, y + dy) && this.trees[this.idx(x + dx, y + dy)]) woods++;
        }
        if (woods > 0 && herds.get(x, y) > 0.08 && rng.next() < 0.14) this.game[i] = 1;
        starts.forEach(({ owned }, k) => {
          if (!owned(x, y)) return;
          if (this.game[i]) near[k]++;
          else nearStart[k].push([-woods + rng.next(), i]);
        });
      }
    }
    nearStart.forEach((spots, k) => {
      spots.sort((a, b) => a[0] - b[0]);
      for (const [, i] of spots) {
        if (near[k] >= START_GAME) break;
        this.game[i] = 1;
        near[k]++;
      }
    });
  }

  /**
   * Grows wild food in patches, and scenery around it. Runs after everything else is
   * placed, so it only takes ground nothing needs: apple trees can never be cleared, so
   * they also keep away from the headquarters, seam doors and fishing spots.
   */
  placePlants(seed, starts) {
    const rng = new Rng(seed ^ 0x0b0b5);
    const centers = starts.map(({ center }) => [center % this.width, (center / this.width) | 0]);
    const free = (x, y) => {
      if (!this.isGrass(x, y)) return false;
      const i = this.idx(x, y);
      return this.isClear(i) && !this.plants[i] && !this.decor[i] && !this.game[i] && !this.occupied?.(i);
    };
    const appleFits = (x, y) => !this.nextToFish(x, y) && !this.nearSeam(x, y)
      && centers.every(([cx, cy]) => Math.max(Math.abs(x - cx), Math.abs(y - cy)) > 5);
    const patch = (cx, cy, kind, layer) => {
      let n = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const x = cx + dx;
          const y = cy + dy;
          if (dx * dx + dy * dy > 4 || !free(x, y) || rng.next() >= 0.65) continue;
          if (layer === this.plants && kind === APPLE && !appleFits(x, y)) continue;
          const i = this.idx(x, y);
          layer[i] = kind;
          if (layer === this.plants) this.ripe[i] = 1;
          n++;
        }
      }
      return n;
    };

    const open = [];
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) if (free(x, y)) open.push([x, y]);
    }
    const pick = () => open[rng.int(0, open.length - 1)];
    const kinds = [APPLE, BERRY, PUMPKIN, MELON];

    // every starting land first, taking the kinds in turn
    for (const { owned } of starts) {
      const spots = open.filter(([x, y]) => owned(x, y)).map(([x, y]) => [rng.next(), x, y]).sort((a, b) => a[0] - b[0]);
      let n = 0;
      let turn = 1;
      for (const [, x, y] of spots) {
        if (n >= START_FRUIT) break;
        if (!free(x, y)) continue;
        const grown = patch(x, y, kinds[turn % kinds.length], this.plants);
        if (grown) turn++;
        n += grown;
      }
    }

    let food = this.plants.filter((v) => v > 0).length;
    for (let tries = 0; food < open.length * FRUIT_SHARE && tries < 400; tries++) {
      const [x, y] = pick();
      food += patch(x, y, kinds[tries % kinds.length], this.plants);
    }
    for (let k = 0; k < 9; k++) {
      const [x, y] = pick();
      patch(x, y, WHEAT, this.decor);
    }

    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const i = this.idx(x, y);
        if (this.terrain[i] === WATER) {
          if (!this.fish[i] && this._touches(x, y, GRASS) && rng.next() < 0.12) this.decor[i] = LILY;
        } else if (free(x, y)) {
          const woods = NEIGHBORS.some(([dx, dy]) => this.inBounds(x + dx, y + dy) && this.trees[this.idx(x + dx, y + dy)]);
          if (this._touches(x, y, WATER) && rng.next() < 0.2) this.decor[i] = REEDS;
          else if (woods && rng.next() < 0.1) this.decor[i] = MUSHROOMS;
          else if (rng.next() < 0.05) this.decor[i] = FLOWERS;
        }
      }
    }
    this.version++;
  }

  /** Picks a roomy, central patch of grass for the headquarters. */
  findStart(rng) {
    const main = this._mainland();
    const mx = this.width >> 1;
    const my = this.height >> 1;
    const spots = [];
    let best = 0;
    for (let y = my - 12; y <= my + 12; y += 2) {
      for (let x = mx - 12; x <= mx + 12; x += 2) {
        if (!this.isGrass(x, y) || !main.has(this.idx(x + 1, y + 1))) continue;
        let score = 0;
        for (let dy = -5; dy <= 5; dy++) {
          for (let dx = -5; dx <= 5; dx++) if (this.isGrass(x + dx, y + dy)) score++;
        }
        if (score > best) best = score;
        spots.push([score, this.idx(x, y)]);
      }
    }
    // any spot with nearly as much open ground as the best one will do
    const good = spots.filter(([score]) => score >= best - 15);
    return good.length ? good[rng.int(0, good.length - 1)][1] : this.idx(mx, my);
  }

  /** Where the second player starts: as far from the first as there is good open ground. */
  findRival(home, reachable) {
    const open = (x, y) => {
      let n = 0;
      for (let dy = -5; dy <= 5; dy++) {
        for (let dx = -5; dx <= 5; dx++) if (this.isGrass(x + dx, y + dy)) n++;
      }
      return n;
    };
    const hx = home % this.width;
    const hy = (home / this.width) | 0;
    const spots = [];
    for (let y = 4; y < this.height - 4; y++) {
      for (let x = 4; x < this.width - 4; x++) {
        if (!this.isGrass(x, y) || !this.isGrass(x + 1, y + 1)) continue;
        const d = dist(x - hx, y - hy);
        if (d >= 14) spots.push([d + Math.min(0, open(x, y) - open(hx, hy)) / 2, this.idx(x, y)]);
      }
    }
    spots.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    const found = spots.find(([, i]) => reachable(i));
    return found ? found[1] : -1;
  }

  /** Where the next town of a party goes: as far as it can be from all the towns already placed, on open ground. */
  findSpread(placed, reachable) {
    const open = (x, y) => {
      let n = 0;
      for (let dy = -5; dy <= 5; dy++) {
        for (let dx = -5; dx <= 5; dx++) if (this.isGrass(x + dx, y + dy)) n++;
      }
      return n;
    };
    const at = (i) => [i % this.width, (i / this.width) | 0];
    const [hx, hy] = at(placed[0]);
    const ref = open(hx, hy);
    const spots = [];
    for (let y = 4; y < this.height - 4; y += 1) {
      for (let x = 4; x < this.width - 4; x += 1) {
        if (!this.isGrass(x, y) || !this.isGrass(x + 1, y + 1)) continue;
        const d = Math.min(...placed.map((c) => { const [px, py] = at(c); return dist(x - px, y - py); }));
        if (d >= 14) spots.push([d + Math.min(0, open(x, y) - ref) / 2, this.idx(x, y)]);
      }
    }
    spots.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    const found = spots.find(([, i]) => reachable(i));
    return found ? found[1] : -1;
  }

  /**
   * Where an ally starts: a neighbour, close enough to help but with room of their own,
   * on the best open ground at that distance. The computer then goes as far from both as it can.
   */
  findAlly(home, reachable) {
    const open = (x, y) => {
      let n = 0;
      for (let dy = -5; dy <= 5; dy++) {
        for (let dx = -5; dx <= 5; dx++) if (this.isGrass(x + dx, y + dy)) n++;
      }
      return n;
    };
    const hx = home % this.width;
    const hy = (home / this.width) | 0;
    for (const [near, far, best] of ALLY_RANGES) {
    const spots = [];
    for (let y = 4; y < this.height - 4; y++) {
      for (let x = 4; x < this.width - 4; x++) {
        if (!this.isGrass(x, y) || !this.isGrass(x + 1, y + 1)) continue;
        const d = dist(x - hx, y - hy);
        if (d >= near && d <= far) spots.push([open(x, y) - Math.abs(d - best) * 3, this.idx(x, y)]);
      }
    }
    spots.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    const found = spots.find(([, i]) => reachable(i));
    if (found) return found[1];
    }
    return -1;
  }

  /** The largest stretch of grass that can be walked from end to end. */
  _mainland() {
    const seen = new Set();
    let largest = new Set();
    for (let first = 0; first < this.width * this.height; first++) {
      if (seen.has(first) || !this.isGrass(first % this.width, (first / this.width) | 0)) continue;
      const part = new Set([first]);
      seen.add(first);
      for (const i of part) { // a Set also visits what is added to it on the way
        const x = i % this.width;
        const y = (i / this.width) | 0;
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          if (!this.isGrass(nx, ny) || seen.has(this.idx(nx, ny))) continue;
          seen.add(this.idx(nx, ny));
          part.add(this.idx(nx, ny));
        }
      }
      if (part.size > largest.size) largest = part;
    }
    return largest;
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
