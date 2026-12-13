// The enemy's ruler. It has no economy of its own to fake: it places the same
// buildings you do, under the same rules, and its carriers, workers, miners and
// barracks run exactly as yours do. All this file decides is what to build next
// and where.
import { BUILDINGS } from '../data.js';
import { add, cnt } from './building.js';

export const FIRST_BUILD = 100;  // 10 seconds in
export const BUILD_EVERY = 500;  // then one new site every 50 seconds at most
const MAX_SITES = 2;             // unfinished buildings at once
const TOWER_KEEP_AWAY = 17;      // how close to your headquarters a new enemy tower may come
const TOWER_KEEP_AWAY_FROM_TOWERS = 13; // ... and to your manned towers

// The order the town grows in. A destroyed building is rebuilt in its turn.
export const PLAN = [
  'woodcutter', 'woodcutter', 'sawmill', 'forester', 'stonecutter', 'hunter',
  'guard_tower', 'farm', 'house', 'coal_mine', 'copper_mine', 'toolsmith', 'fisher',
  'iron_mine', 'smelter', 'weaponsmith', 'mill', 'bakery', 'barracks',
  'guard_tower', 'farm', 'horse_stable', 'camel_stable', 'woodcutter', 'forester', 'guard_tower', 'house',
];

// What the stronghold starts with: a little more than you, since it cannot plan ahead.
const START_STOCK = { plank: 45, stone: 30, iron_tool: 24, bread: 6, soldier: 5 };

export function stockEnemy(world) {
  const hq = world.hq(2);
  for (const good in START_STOCK) add(hq.stockOut, good, START_STOCK[good]);
  for (let i = 0; i < 10; i++) world._spawn(hq.door, 2);
}

export const enemyBuildings = (world, typeId) => world.buildings.filter((b) => b.player === 2 && !b.demolished && b.typeId === typeId);

export function updateEnemyTown(world) {
  const e = world.enemy;
  if (world.tick < e.nextBuild) return;
  e.nextBuild = world.tick + 50; // try again soon if nothing can be built now
  if (world.buildings.filter((b) => b.player === 2 && !b.demolished && !b.constructed).length >= MAX_SITES) return;
  const seen = {};
  // the two towers it started with are extra to the plan
  const built = (type) => enemyBuildings(world, type).filter((b) => !b.initial).length;
  for (const type of PLAN) {
    add(seen, type, 1);
    if (cnt(seen, type) <= built(type)) continue;
    // a type with no room (no seam, no fish) is passed over, not waited for
    if (build(world, type)) {
      e.nextBuild = world.tick + BUILD_EVERY;
      return;
    }
  }
}

function build(world, type) {
  const spots = type === 'guard_tower' ? towerSpots(world) : townSpots(world, type);
  const W = world.map.width;
  for (const [, cell] of spots) {
    if (world.place(type, cell % W, (cell / W) | 0, 2) === '') return true;
  }
  return false;
}

/** Cells on enemy land, nearest the stronghold first, with a little room around each building. */
function townSpots(world, type) {
  const m = world.map;
  const def = BUILDINGS[type];
  const hq = world.hq(2);
  const spots = [];
  for (let y = 1; y < m.height - 2; y++) {
    for (let x = 1; x < m.width - 2; x++) {
      if (world.territory.ownerAt(x + 1, y + 1) !== 2) continue;
      const i = m.idx(x, y);
      if (def.deposit ? m.deposits[i] !== def.deposit : world.territory.ownerAt(x, y) !== 2) continue;
      const door = i + m.width + 1;
      if (!def.onMountain && (world._nextToBuilding(i) || world._nextToBuilding(door))) continue;
      if (def.resource && !hasResource(world, def, x, y)) continue;
      spots.push([(x - hq.x) ** 2 + (y - hq.y) ** 2, i]);
    }
  }
  spots.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return spots;
}

/** A gatherer is no use out of reach of what it gathers. */
function hasResource(world, def, cx, cy) {
  const m = world.map;
  const r = def.radius;
  let n = 0;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (dx * dx + dy * dy > r * r || !m.inBounds(x, y)) continue;
      const i = m.idx(x, y);
      if (def.resource === 'tree' && m.trees[i]) n++;
      if (def.resource === 'rock' && m.rocks[i]) n++;
      if (def.resource === 'game' && m.game[i]) n++;
      if (def.resource === 'fish' && m.isClear(i) && m.nextToFish(x, y)) n++;
    }
  }
  return n >= 2;
}

/** Towers push the border out, towards you but never right up to your town. */
function towerSpots(world) {
  const m = world.map;
  const home = world.hq();
  const mine = world.buildings.filter((b) => b.player === 1 && b.kind === 'military' && !b.demolished);
  const theirs = world.buildings.filter((b) => b.player === 2 && !b.demolished && b.def.territory);
  const d2 = (b, x, y) => (x - b.x) ** 2 + (y - b.y) ** 2;
  const spots = [];
  for (let y = 1; y < m.height - 2; y++) {
    for (let x = 1; x < m.width - 2; x++) {
      if (world.territory.ownerAt(x, y) !== 2 || world.territory.ownerAt(x + 1, y + 1) !== 2) continue;
      if (d2(home, x, y) < TOWER_KEEP_AWAY ** 2) continue;
      if (mine.some((b) => d2(b, x, y) < TOWER_KEEP_AWAY_FROM_TOWERS ** 2)) continue;
      if (theirs.some((b) => d2(b, x, y) < 25)) continue;
      // prefer the border: close to you, far from what they already cover
      spots.push([d2(home, x, y) - Math.min(...theirs.map((b) => d2(b, x, y))) * 4, m.idx(x, y)]);
    }
  }
  spots.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return spots;
}
