// A* over the map grid, 8 directions, no cutting corners past obstacles.
// Water, mountains and buildings are blocked. Trees and rocks can be walked
// through. Worn paths (wear.js) cost a little less, so walkers tend to share them.
import { GRASS } from './map.js';

const SQRT2 = Math.SQRT2;
const COST = [1, 0.9, 0.8]; // per step onto open ground, a faint path, a trail
const FORD_COST = 2.5; // wading is slow, so a dry way round is often quicker
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export class Pathfinder {
  /** `sea`, if given, is a picture of the open sea (1 = water boats may sail): then only that is open. */
  constructor(map, wear, sea = null) {
    this.wear = wear;
    this.ford = map.ford;
    this.w = map.width;
    this.h = map.height;
    const n = this.w * this.h;
    this.solid = new Uint8Array(n);
    for (let i = 0; i < n; i++) this.solid[i] = sea ? (sea[i] ? 0 : 1) : (map.terrain[i] === GRASS ? 0 : 1);
    this.g = new Float64Array(n);
    this.parent = new Int32Array(n);
    this.seen = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    this.gen = 0;
    this.heapF = [];
    this.heapI = [];
  }

  setBlocked(i, blocked) { this.solid[i] = blocked ? 1 : 0; }
  isBlocked(i) { return this.solid[i] === 1; }

  /** Cells to walk through (not including `from`), or null when there is no way there. */
  find(from, to) {
    if (from === to) return [];
    if (this.solid[to]) return null; // `from` may be solid: someone built over a walker, who must get out
    const W = this.w;
    const H = this.h;
    const gen = ++this.gen;
    const tx = to % W;
    const ty = (to / W) | 0;
    const heur = (i) => {
      const dx = Math.abs((i % W) - tx);
      const dy = Math.abs(((i / W) | 0) - ty);
      return (dx + dy + (SQRT2 - 2) * Math.min(dx, dy)) * COST[COST.length - 1];
    };
    this.heapF.length = 0;
    this.heapI.length = 0;
    this.seen[from] = gen;
    this.g[from] = 0;
    this.parent[from] = -1;
    this._push(heur(from), from);
    while (this.heapI.length > 0) {
      const cur = this._pop();
      if (this.closed[cur] === gen) continue;
      this.closed[cur] = gen;
      if (cur === to) return this._trace(from, to);
      const cx = cur % W;
      const cy = (cur / W) | 0;
      for (const [dx, dy] of DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const ni = ny * W + nx;
        if (this.solid[ni] || this.closed[ni] === gen) continue;
        const diag = dx !== 0 && dy !== 0;
        if (diag && (this.solid[cy * W + nx] || this.solid[ny * W + cx])) continue;
        const ng = this.g[cur] + (diag ? SQRT2 : 1) * (this.ford[ni] ? FORD_COST : COST[this.wear.level(ni)]);
        if (this.seen[ni] !== gen || ng < this.g[ni]) {
          this.seen[ni] = gen;
          this.g[ni] = ng;
          this.parent[ni] = cur;
          this._push(ng + heur(ni), ni);
        }
      }
    }
    return null;
  }

  _trace(from, to) {
    const path = [];
    for (let c = to; c !== from; c = this.parent[c]) path.push(c);
    return path.reverse();
  }

  _push(f, i) {
    const F = this.heapF;
    const I = this.heapI;
    let k = F.length;
    F.push(f);
    I.push(i);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (F[p] <= F[k]) break;
      [F[p], F[k]] = [F[k], F[p]];
      [I[p], I[k]] = [I[k], I[p]];
      k = p;
    }
  }

  _pop() {
    const F = this.heapF;
    const I = this.heapI;
    const top = I[0];
    const lastF = F.pop();
    const lastI = I.pop();
    if (F.length > 0) {
      F[0] = lastF;
      I[0] = lastI;
      let k = 0;
      const n = F.length;
      for (;;) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = k;
        if (l < n && F[l] < F[m]) m = l;
        if (r < n && F[r] < F[m]) m = r;
        if (m === k) break;
        [F[m], F[k]] = [F[k], F[m]];
        [I[m], I[k]] = [I[k], I[m]];
        k = m;
      }
    }
    return top;
  }
}
