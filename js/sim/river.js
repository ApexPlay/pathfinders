// Rivers: from the mountains to the sea, a different course on every island.
// A river cell is water (`map.river`). Where a ford crosses it the cell is shallow
// ground (`map.ford`): anyone can wade over, slowly, but nothing is built or grown there.
import { GRASS, WATER, MOUNTAIN, NEIGHBORS } from './map.js';
import { Noise } from './noise.js';
import { Rng } from './rng.js';

export const MAX_RIVERS = 3;
export const MIN_RIVER = 12;     // cells from source to mouth, or it is not worth carving
export const HOME_CLEAR = 12;    // no water this close to a headquarters (the starting land is 9)
const OTHER_CLEAR = 3;           // nor this close to any other building
const FORD_EVERY = [8, 13];      // cells between fords, chosen at random

/** Carves this island's rivers. `keep` lists what they must stay away from: [{ x, y, r }]. */
export function carveRivers(map, seed, keep) {
  const rng = new Rng(seed ^ 0x21fe2);
  const meander = new Noise(seed + 606, 0.19, 2);
  const W = map.width;
  const H = map.height;
  const blocked = (x, y) => keep.some((k) => (x - k.x) * (x - k.x) + (y - k.y) * (y - k.y) <= k.r * k.r);
  const ocean = seaCells(map);
  const toSea = stepsFrom(map, ocean);
  const wasLand = Uint8Array.from(map.terrain, (t) => (t === GRASS ? 1 : 0));

  // sources: the foot of mountains, well inland
  const sources = [];
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      const i = map.idx(x, y);
      if (map.terrain[i] !== MOUNTAIN || toSea[i] < MIN_RIVER || blocked(x, y)) continue;
      if (NEIGHBORS.some(([dx, dy]) => map.terrain[map.idx(x + dx, y + dy)] === GRASS)) sources.push([rng.next(), x, y]);
    }
  }
  sources.sort((a, b) => a[0] - b[0]);

  const wanted = rng.int(1, MAX_RIVERS);
  const used = [];
  const courses = [];
  for (const [, x, y] of sources) {
    if (courses.length >= wanted) break;
    if (used.some(([ux, uy]) => (x - ux) * (x - ux) + (y - uy) * (y - uy) < 196)) continue;
    const course = downhill(map, map.idx(x, y), ocean, blocked, meander);
    if (!course || course.length < MIN_RIVER) continue;
    used.push([x, y]);
    courses.push(course);
    for (const i of course) flood(map, i);
  }

  // fords at intervals along each river
  for (const course of courses) {
    let next = rng.int(3, 6);
    for (let k = next; k < course.length - 1; k++) {
      if (k < next) continue;
      // bends and mountain banks give no way over: try the next cell down
      const bank = crossing(map, course[k]);
      if (!bank) continue;
      for (const i of bank) wade(map, i);
      next = k + rng.int(FORD_EVERY[0], FORD_EVERY[1]);
    }
  }
  reconnect(map, wasLand);
  map.version++;
  return courses;
}

/**
 * Runs a brook from the nearest water to a town that has no river bank. `blocked(i)` keeps it
 * off buildings and their yards; `reach()` is the ground the town can use, measured again
 * after each try; `done(cells)` says whether those cells give it a bank. Returns true if they do.
 */
export function carveBrook(map, blocked, reach, done, cross = (i) => map.terrain[i] === GRASS) {
  const near = reach();
  const from = new Int32Array(map.terrain.length).fill(-2);
  const queue = [];
  for (let i = 0; i < from.length; i++) if (map.terrain[i] === WATER) { from[i] = -1; queue.push(i); }
  const keep = ['terrain', 'river', 'ford', 'trees', 'rocks'].map((k) => [map[k], map[k].slice()]);
  const wasLand = Uint8Array.from(map.terrain, (t) => (t === GRASS ? 1 : 0));
  for (let q = 0; q < queue.length; q++) {
    const cur = queue[q];
    if (from[cur] >= 0 && near.has(cur)) {
      for (let c = cur; from[c] >= 0; c = from[c]) flood(map, c);
      reconnect(map, wasLand);
      if (done(reach())) { map.version++; return true; }
      for (const [layer, was] of keep) layer.set(was);
    }
    for (const j of around(map, cur)) {
      if (from[j] !== -2 || !cross(j) || map.ford[j] || blocked(j)) continue;
      from[j] = cur;
      queue.push(j);
    }
  }
  return false;
}

function flood(map, i) {
  map.terrain[i] = WATER;
  map.river[i] = 1;
  map.ford[i] = 0;
  map.trees[i] = map.rocks[i] = 0;
}

function wade(map, i) {
  map.terrain[i] = GRASS;
  map.ford[i] = 1;
}

/** Water you can sail to from the edge of the map. */
function seaCells(map) {
  const sea = new Set();
  const W = map.width;
  for (let i = 0; i < map.terrain.length; i++) {
    const x = i % W;
    const y = (i / W) | 0;
    if (map.terrain[i] === WATER && (x === 0 || y === 0 || x === W - 1 || y === map.height - 1)) sea.add(i);
  }
  for (const i of sea) { // a Set also visits what is added to it on the way
    for (const j of around(map, i)) if (map.terrain[j] === WATER) sea.add(j);
  }
  return sea;
}

function around(map, i) {
  const x = i % map.width;
  const y = (i / map.width) | 0;
  const out = [];
  for (const [dx, dy] of NEIGHBORS) if (map.inBounds(x + dx, y + dy)) out.push(map.idx(x + dx, y + dy));
  return out;
}

function stepsFrom(map, from) {
  const steps = new Array(map.terrain.length).fill(Infinity);
  const queue = [...from];
  for (const i of queue) steps[i] = 0;
  for (let q = 0; q < queue.length; q++) {
    for (const j of around(map, queue[q])) {
      if (steps[j] !== Infinity) continue;
      steps[j] = steps[queue[q]] + 1;
      queue.push(j);
    }
  }
  return steps;
}

/** The cheapest way from `source` to the sea, wandering with the noise and going round mountains. */
function downhill(map, source, ocean, blocked, meander) {
  const n = map.terrain.length;
  const cost = new Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  cost[source] = 0;
  const open = [source];
  while (open.length) {
    let best = 0;
    for (let k = 1; k < open.length; k++) {
      if (cost[open[k]] < cost[open[best]] || (cost[open[k]] === cost[open[best]] && open[k] < open[best])) best = k;
    }
    const cur = open[best];
    open[best] = open[open.length - 1];
    open.pop();
    if (done[cur]) continue;
    done[cur] = 1;
    // the sea, or an earlier river to join
    if (ocean.has(cur) || (cur !== source && map.river[cur])) {
      const course = [];
      for (let c = from[cur]; c >= 0; c = from[c]) course.push(c);
      return course.reverse();
    }
    for (const j of around(map, cur)) {
      const x = j % map.width;
      const y = (j / map.width) | 0;
      if (done[j] || blocked(x, y)) continue;
      const step = 1 + Math.max(0, meander.get(x, y) + 0.5) * 6 + (map.terrain[j] === MOUNTAIN ? 4 : 0);
      if (cost[cur] + step < cost[j]) {
        cost[j] = cost[cur] + step;
        from[j] = cur;
        open.push(j);
      }
    }
  }
  return null;
}

/** River cells running straight from one bank to the other through `i`, or null. */
function crossing(map, i) {
  const x = i % map.width;
  const y = (i / map.width) | 0;
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const cells = [i];
    let ends = 0;
    for (const s of [-1, 1]) {
      for (let k = 1; k <= 2; k++) {
        const nx = x + dx * s * k;
        const ny = y + dy * s * k;
        if (!map.inBounds(nx, ny)) break;
        const j = map.idx(nx, ny);
        if (map.river[j]) cells.push(j);
        else {
          if (map.terrain[j] === GRASS) ends++;
          break;
        }
      }
    }
    if (ends === 2) return cells;
  }
  return null;
}

/**
 * Adds fords until every bit of ground that could be walked to before can be walked
 * to again, so no start, seam or rock is ever cut off.
 */
function reconnect(map, wasLand) {
  const land = (i) => map.terrain[i] === GRASS;
  for (;;) {
    // label what is joined up now, and what was joined up before the rivers
    const now = parts(map, land);
    const before = parts(map, (i) => wasLand[i] === 1);
    const main = new Map(); // old part -> the biggest new part inside it
    const size = new Map();
    for (let i = 0; i < now.length; i++) if (now[i] >= 0) size.set(now[i], (size.get(now[i]) || 0) + 1);
    for (let i = 0; i < now.length; i++) {
      if (now[i] < 0 || before[i] < 0) continue;
      const m = main.get(before[i]);
      if (m === undefined || size.get(now[i]) > size.get(m)) main.set(before[i], now[i]);
    }
    let cut = -1;
    for (let i = 0; i < now.length && cut < 0; i++) {
      if (now[i] >= 0 && before[i] >= 0 && now[i] !== main.get(before[i])) cut = i;
    }
    if (cut < 0) return;
    // the shortest way through the water (and ground) from the cut-off part to the rest
    const target = main.get(before[cut]);
    const from = new Map([[cut, -1]]);
    const queue = [cut];
    let hit = -1;
    for (let q = 0; q < queue.length && hit < 0; q++) {
      for (const j of around(map, queue[q])) {
        if (from.has(j) || !(land(j) || map.river[j] || wasLand[j])) continue;
        from.set(j, queue[q]);
        if (now[j] === target) { hit = j; break; }
        queue.push(j);
      }
    }
    if (hit < 0) return;
    for (let c = hit; c >= 0; c = from.get(c)) if (!land(c)) wade(map, c);
  }
}

/** Numbers each 4-connected patch of the cells `ok` accepts; -1 elsewhere. */
function parts(map, ok) {
  const label = new Int32Array(map.terrain.length).fill(-1);
  let n = 0;
  for (let first = 0; first < label.length; first++) {
    if (label[first] >= 0 || !ok(first)) continue;
    const queue = [first];
    label[first] = n;
    for (let q = 0; q < queue.length; q++) {
      for (const j of around(map, queue[q])) {
        if (label[j] >= 0 || !ok(j)) continue;
        label[j] = n;
        queue.push(j);
      }
    }
    n++;
  }
  return label;
}
