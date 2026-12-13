// The enemy's town growing. It doesn't run a real economy: buildings appear in a
// set order, rise on their own, and a few villagers walk between them. Some of
// them matter: a farm speeds up soldier training, and once the enemy has had a
// barracks it can only train while one stands. Anything destroyed is rebuilt later.
import { BUILD_TICKS, add, cnt } from './building.js';
import { S } from './settler.js';

export const FIRST_BUILD = 1800; // 3 minutes in
export const BUILD_EVERY = 1500; // then every 2.5 minutes
export const PLAN = [
  'woodcutter', 'sawmill', 'farm', 'stonecutter', 'barracks', 'guard_tower', 'mill',
  'woodcutter', 'bakery', 'house', 'guard_tower', 'weaponsmith', 'farm', 'guard_tower',
];
const RAISE_EVERY = 25;      // ticks between one step of construction and the next
const MAX_VILLAGERS = 8;
const TOWER_KEEP_AWAY = 17;  // how close to your headquarters a new enemy tower may come
const TOWER_KEEP_AWAY_FROM_TOWERS = 13; // ... and to your manned towers
const TOWER_GARRISON = 2;

const standing = (world, typeId) => world.buildings.filter((b) => b.player === 2 && b.planned && b.typeId === typeId);
export const enemyHas = (world, typeId) => standing(world, typeId).some((b) => b.constructed);

/** Ticks between two soldiers trained, or 0 while the enemy cannot train. */
export function trainingTime(world) {
  if (world.enemy.hadBarracks && !enemyHas(world, 'barracks')) return 0;
  return enemyHas(world, 'farm') ? 600 : 900;
}

export function updateEnemyTown(world) {
  const e = world.enemy;
  if (world.tick >= e.nextBuild) {
    e.nextBuild = world.tick + BUILD_EVERY;
    buildNext(world);
  }
  if (world.tick % RAISE_EVERY === 0) raiseSites(world);
  if (world.tick % 10 === 0) moveVillagers(world);
}

/** The first thing in the plan so far that isn't standing: a rebuild, or the next new building. */
function buildNext(world) {
  const e = world.enemy;
  const missing = () => {
    const seen = {};
    return PLAN.slice(0, e.stage).find((type) => {
      add(seen, type, 1);
      return cnt(seen, type) > standing(world, type).length;
    });
  };
  if (!missing() && e.stage < PLAN.length) e.stage++;
  const type = missing();
  if (!type) return;
  const cell = type === 'guard_tower' ? towerSpot(world) : townSpot(world);
  if (cell === null) return;
  const m = world.map;
  for (const i of [cell, cell + m.width + 1]) m.trees[i] = m.rocks[i] = m.fields[i] = 0;
  m.version++;
  const b = world._addBuilding(type, cell);
  b.player = 2;
  b.planned = true;
  b.workerId = -2;
}

function raiseSites(world) {
  for (const b of world.buildings) {
    if (b.player !== 2 || b.constructed) continue;
    const good = Object.keys(b.cost).find((g) => cnt(b.delivered, g) < b.cost[g]);
    if (good) { add(b.delivered, good, 1); continue; }
    b.buildProgress += BUILD_TICKS / 4;
    if (b.buildProgress >= BUILD_TICKS) finish(world, b);
  }
}

function finish(world, b) {
  b.constructed = true;
  world.buildingsVersion++;
  if (b.typeId === 'guard_tower') {
    b.workerInside = true;
    b.claimed = true;
    b.garrison = new Array(TOWER_GARRISON).fill(world.enemy.defenderHp);
    world.recomputeTerritory();
    world.messages.push('The enemy has built a new guard tower');
  } else if (b.typeId === 'barracks') {
    world.enemy.hadBarracks = true;
    b.garrison = [world.enemy.defenderHp];
    world.messages.push('The enemy has built a barracks');
  } else if (b.typeId === 'farm') {
    sowAround(world, b);
  }
}

function sowAround(world, b) {
  const m = world.map;
  for (const [dx, dy] of [[-2, 0], [-2, 1], [0, -2], [1, -2], [-2, -1], [-1, -2]]) {
    const x = b.x + dx;
    const y = b.y + dy;
    if (!m.inBounds(x, y)) continue;
    const i = m.idx(x, y);
    if (m.isClear(i) && !world.occupancy.has(i)) m.fields[i] = 2;
  }
  m.version++;
}

/** Could a building stand at (x, y) without touching anything that is there now? */
function fits(world, x, y) {
  const m = world.map;
  if (!m.isGrass(x, y) || !m.isGrass(x + 1, y + 1)) return false;
  for (const i of [m.idx(x, y), m.idx(x + 1, y + 1)]) {
    if (world.reserved.has(i) || m.fields[i] > 0 || world._nextToBuilding(i)) return false;
  }
  const cell = m.idx(x, y);
  return !world.settlers.some((s) => !s.retired && (s.cell === cell || s.toCell === cell));
}

/** The first cell, in order of `score`, that fits and that settlers can walk to. */
function bestSpot(world, allowed, score) {
  const m = world.map;
  const spots = [];
  for (let y = 1; y < m.height - 2; y++) {
    for (let x = 1; x < m.width - 2; x++) {
      if (allowed(x, y) && fits(world, x, y)) spots.push([score(x, y), m.idx(x, y)]);
    }
  }
  spots.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const home = world.buildings[world.enemy.hqId].door;
  for (let k = 0; k < Math.min(spots.length, 8); k++) {
    const cell = spots[k][1];
    if (world.paths.find(home, cell + m.width + 1) !== null) return cell;
  }
  return null;
}

/** Ordinary buildings go on enemy land, as close to the stronghold as they fit. */
function townSpot(world) {
  const hq = world.buildings[world.enemy.hqId];
  const land = (x, y) => world.territory.ownerAt(x, y) === 2 && world.territory.ownerAt(x + 1, y + 1) === 2;
  return bestSpot(world, land, (x, y) => (x - hq.x) ** 2 + (y - hq.y) ** 2);
}

/** Towers push the border towards you, but never right up to your town. */
function towerSpot(world) {
  const home = world.hq();
  const mine = world.buildings.filter((b) => b.player === 1 && b.kind === 'military' && !b.demolished);
  const theirs = world.buildings.filter((b) => b.player === 2 && b.def.territory);
  const d2 = (b, x, y) => (x - b.x) ** 2 + (y - b.y) ** 2;
  const allowed = (x, y) => world.territory.ownerAt(x, y) !== 1
    && d2(home, x, y) >= TOWER_KEEP_AWAY ** 2
    && mine.every((b) => d2(b, x, y) >= TOWER_KEEP_AWAY_FROM_TOWERS ** 2)
    && theirs.every((b) => d2(b, x, y) >= 36)
    && theirs.some((b) => d2(b, x, y) <= 81); // grows out from what they already hold
  return bestSpot(world, allowed, (x, y) => d2(home, x, y));
}

function moveVillagers(world) {
  const town = world.buildings.filter((b) => b.player === 2 && b.constructed);
  const villagers = world.settlers.filter((s) => s.role === 'villager' && !s.retired);
  const want = Math.min(MAX_VILLAGERS, town.filter((b) => b.planned).length);
  if (villagers.length > want) villagers[villagers.length - 1].retired = true;
  else if (villagers.length < want) {
    const s = world._spawn(world.buildings[world.enemy.hqId].door);
    s.role = 'villager';
    s.player = 2;
    s.state = S.IDLE;
  }
  for (const s of villagers) {
    if (s.retired || s.isMoving() || world.rng.next() >= 0.15) continue;
    const to = town[world.rng.int(0, town.length - 1)];
    const p = to && world.paths.find(s.cell, to.door);
    if (p) s.setPath(p);
  }
}
