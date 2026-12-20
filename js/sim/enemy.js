// The enemy's ruler. It has no economy of its own to fake: it places the same
// buildings you do, under the same rules, and its carriers, workers, miners and
// barracks run exactly as yours do. All this file decides is what to build next
// and where, and how to answer what you do:
//   - towers you attack are reinforced, and losses made good
//   - a big army, or a tower pushed its way, makes it train archers and fortify
//   - it raids your weakest tower, sooner when you are weak, larger when strong
//   - a shortage of wood, food or room is dealt with before the plan goes on
// It also keeps pushing its border out with new towers while it can man them.
import { BUILDINGS, FOODS, troopOf } from '../data.js';
import { add, cnt } from './building.js';
import { addPoints, research } from './research.js';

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
  'guard_tower', 'farm', 'horse_stable', 'camel_stable', 'carriage_works', 'woodcutter', 'forester', 'guard_tower', 'house',
  'chicken_coop', 'goat_farm', 'cheesery', 'explorer_post', 'workshop',
];

export const FIRST_EXPAND = 4800;   // 8 minutes in, over and above the towers in the plan
export const EXPAND_EVERY = 1800;   // then another tower every 3 minutes
export const MAX_EXPANSIONS = 9;    // towers it will add in all
export const FIRST_RAID = 18000;    // 30 minutes in: a long, quiet start to build up in
export const FIRST_RAID_SPREAD = 3000; // the first raid comes up to 5 minutes after the quiet start ends, at random
export const RAID_JITTER = 0.4;     // after the first raid each gap is its usual length times 0.6 to 1.4, so you cannot set a clock by it
const STRONGHOLD_GUARD = 8;          // the stronghold starts with this many, and is refilled to it, no further

// How strong the computer is. Easy starts poorer, builds and spreads slowly, and raids from
// 45 minutes in with armies that grow half as fast. Normal is what it always was; Hard starts richer, builds and
// expands faster, raids sooner (22 minutes in, against 30) and bigger, and keeps its stronghold better manned.
export const LEVELS = {
  normal: {
    // what the stronghold starts with: a little more than you, since it cannot plan ahead
    stock: { plank: 45, stone: 70, iron_tool: 24, bread: 6, soldier: 5 },
    carriers: 10, buildEvery: BUILD_EVERY, maxSites: MAX_SITES, guard: STRONGHOLD_GUARD,
    firstRaid: FIRST_RAID, raidSize: 2, raidGap: 1,
    firstExpand: FIRST_EXPAND, expandEvery: EXPAND_EVERY, maxExpansions: MAX_EXPANSIONS,
    researchEvery: 300, // a point every 30 seconds
  },
  easy: {
    stock: { plank: 38, stone: 60, iron_tool: 24, bread: 4, soldier: 3 },
    carriers: 8, buildEvery: 750, maxSites: 2, guard: 5,
    // (never fewer than 2 to a raid: it doesn't march with less)
    firstRaid: 27000, raidSize: 2, raidGrowth: 0.5, raidGap: 1.4,
    firstExpand: 7800, expandEvery: 2700, maxExpansions: 5,
    researchEvery: 450,
  },
  hard: {
    stock: { plank: 65, stone: 95, iron_tool: 32, bread: 14, soldier: 10 },
    carriers: 14, buildEvery: 330, maxSites: 3, guard: 11,
    firstRaid: 13500, raidSize: 3, raidGap: 0.8,
    firstExpand: 3300, expandEvery: 1200, maxExpansions: 12,
    researchEvery: 220,
  },
};

// The enemy has no scholars: it earns a research point every `researchEvery` ticks (set by the level),
// and buys the next step of this list as soon as it can pay. Mining and smelting come first for its swords.
export const ENEMY_TECHS = ['mining', 'smelting', 'arms', 'animals', 'copper', 'horses', 'camels', 'wagons', 'gold', 'groves', 'magic', 'sailing'];

export const levelOf = (world) => LEVELS[world.hard ? 'hard' : world.easy ? 'easy' : 'normal'];

// Every function here is about one computer player, `ai` (player 2, unless a party has more of them).
export function stockEnemy(world, ai = 2) {
  const hq = world.hq(ai);
  const level = levelOf(world);
  for (const good in level.stock) add(hq.stockOut, good, level.stock[good]);
  for (let i = 0; i < level.carriers; i++) world._spawn(hq.door, ai);
}

export const enemyBuildings = (world, typeId, ai = 2) => world.buildings.filter((b) => b.player === ai && !b.demolished && b.typeId === typeId);

const ARCHERS_BY = 0.75;           // this far towards its first raid it starts on archers
const RAID_KEEP = 3;                // soldiers held back from the towers, so raids still go out
const THREAT_RANGE = 22;   // your tower this close to one of theirs counts as pressure
const BIG_ARMY = 8;        // soldiers at home that count as a threat
const REINFORCE_EVERY = 100;         // ticks between soldiers moved up to a tower
const STRONGHOLD_REFILL_EVERY = 300; // ... and only slowly, so that repeated attacks tell
const LAST_RAIDED = 6000;            // how much less it likes the ally it raided last
export const RAID_GAP_WEAK = 1500;   // ticks to the next raid when you are weak
export const RAID_GAP = 2400;
export const RAID_GAP_STRONG = 3300; // it waits longer to gather more against a strong army

const standing = (world, player) => world.buildings.filter((b) => b.player === player && !b.demolished && b.constructed);
const spare = (world, player, good = 'soldier') => world.hq(player).availableOut(good);

// "You" is everyone this computer player fights: one person, or two allies; in a party, every town not on its team.
const people = (world, ai = 2) => world.players.filter((p) => world.foes(p, ai) && !world.out[p]);
const peoplesBuildings = (world, ai = 2) => { const who = people(world, ai); return world.buildings.filter((b) => who.includes(b.player) && !b.demolished && b.constructed); };
const homes = (world, ai = 2) => people(world, ai).map((p) => world.hq(p));
/** How far a cell is from the nearest of your headquarters, squared. */
const toNearestHome = (world, cell, ai = 2) => Math.min(...homes(world, ai).map((h) => world.dist2(cell, h.cell)));

const army = (hq) => cnt(hq.stockOut, 'soldier') + cnt(hq.stockOut, 'archer');

/** Your fighting strength as the enemy sees it: soldiers and archers at home, soldiers in towers, allies together. */
export function yourStrength(world, ai = 2) {
  const pools = homes(world, ai).reduce((n, h) => n + army(h), 0);
  return peoplesBuildings(world, ai).filter((b) => b.kind === 'military').reduce((n, b) => n + b.garrison.length, pools);
}

const attackedTargets = (world, ai = 2) => new Set(world.settlers
  .filter((s) => !s.retired && world.foes(s.player, ai) && (s.role === 'soldier' || s.role === 'archer') && s.post < 0 && s.target >= 0)
  .map((s) => s.target));

/** Is the enemy on its guard: under attack, facing a big army, or with your towers close by? */
export function threatened(world, ai = 2) {
  if (homes(world, ai).some((h) => army(h) >= BIG_ARMY)) return true;
  const theirs = standing(world, ai).filter((b) => b.def.territory);
  if ([...attackedTargets(world, ai)].some((id) => world.buildings[id].player === ai)) return true;
  return peoplesBuildings(world, ai).some((b) => b.kind === 'military' && theirs.some((t) => world.dist2(b.cell, t.cell) <= THREAT_RANGE ** 2));
}

/**
 * Where its next raid goes: your least defended tower, the nearer of equals; else your least
 * defended headquarters, the nearer of equals. Against two allies, it would rather not hit the
 * one it raided last, so both feel it.
 */
export function raidTarget(world, ai = 2) {
  const from = world.hq(ai);
  const again = (b) => ((world.coop || world.party) && b.player === world.enemies.get(ai)?.lastOn ? LAST_RAIDED : 0);
  let target = null;
  let best = Infinity;
  for (const h of homes(world, ai)) {
    const score = (h.garrison.length + cnt(h.stockOut, 'soldier')) * 10000 + again(h) + world.dist2(h.cell, from.cell);
    if (score < best) { best = score; target = h; }
  }
  best = Infinity;
  for (const b of peoplesBuildings(world, ai)) {
    if (!troopOf(b.def) || !b.claimed) continue;
    const score = b.garrison.length * 10000 + again(b) + world.dist2(b.cell, from.cell);
    if (score < best) { best = score; target = b; }
  }
  return target;
}

export function raidGap(world, ai = 2) {
  const strength = yourStrength(world, ai);
  const theirs = spare(world, ai) + spare(world, ai, 'archer');
  const gap = strength < theirs ? RAID_GAP_WEAK : strength >= theirs + BIG_ARMY ? RAID_GAP_STRONG : RAID_GAP;
  return Math.round(gap * levelOf(world).raidGap);
}

/** Moves a spare soldier or archer up to whichever of its towers needs one most. */
function reinforceTowers(world, ai) {
  const hq = world.hq(ai);
  const attacked = attackedTargets(world, ai);
  const short = (b) => b.def.capacity - b.garrison.length - world.settlers.filter((s) => !s.retired && s.post === b.id).length;
  // soldiers kept for raiding only go up to a tower that is under attack
  const free = (b) => {
    const troop = troopOf(b.def);
    return spare(world, ai, troop) > (troop === 'soldier' && !attacked.has(b.id) ? RAID_KEEP : 0);
  };
  const towers = standing(world, ai)
    .filter((b) => troopOf(b.def) && b.claimed && short(b) > 0 && free(b))
    // one under attack first, then the emptiest, then the one nearest to you
    .sort((a, b) => attacked.has(b.id) - attacked.has(a.id) || a.garrison.length - b.garrison.length
      || toNearestHome(world, a.cell, ai) - toNearestHome(world, b.cell, ai));
  if (towers.length > 0) {
    const b = towers[0];
    const troop = troopOf(b.def);
    add(hq.stockOut, troop, -1);
    b.garrison.push(troop === 'archer' ? world.enemies.get(ai).archerHp : world.enemies.get(ai).defenderHp);
  }
  if (world.tick % STRONGHOLD_REFILL_EVERY === 0 && hq.garrison.length < levelOf(world).guard && spare(world, ai) > RAID_KEEP) {
    add(hq.stockOut, 'soldier', -1);
    hq.garrison.push(world.enemies.get(ai).defenderHp);
  }
}

/** What it would build right now because of how things stand, most urgent first. */
export function needs(world, ai = 2) {
  const wanted = [];
  const have = (type) => enemyBuildings(world, type, ai).length;
  const want = (type, max) => { if (have(type) < max) wanted.push(type); };
  const hq = world.hq(ai);
  const stock = (good) => world.stored(good, ai);
  const built = (type) => enemyBuildings(world, type, ai).some((b) => b.constructed);
  // shortages, once the town has the basics to be short of
  if (built('sawmill') && stock('plank') < 6) { want('woodcutter', 5); want('forester', 3); }
  if (built('hunter') && FOODS.reduce((n, g) => n + stock(g), 0) === 0 && world.tick > 3000) { want('fisher', 2); want('hunter', 2); want('forager', 2); }
  // (a house only from stone it can spare: rocks run out, and the army needs stone too)
  if (hq && stock('stone') >= 12 && world.population(ai) >= world.maxSettlers(ai) - 3) want('house', 2);
  // defence, once it can bake the bread archers need
  if (built('bakery') && threatened(world, ai)) {
    want('archery_range', 1);
    if (built('archery_range')) want('watchtower', 2);
  }
  // archers to raid with, ready before the first raid
  if (built('bakery') && built('barracks') && world.tick >= levelOf(world).firstRaid * ARCHERS_BY) want('archery_range', 1);
  // expansion, while there are soldiers to man the tower and still raid with
  if (world.tick >= world.enemies.get(ai).nextExpand && spare(world, ai) >= RAID_KEEP + 3 && addedTowers(world, ai) < levelOf(world).maxExpansions) wanted.push('guard_tower');
  return wanted;
}

const addedTowers = (world, ai) => enemyBuildings(world, 'guard_tower', ai).filter((b) => !b.initial).length;

/** A point now and then, spent on the next step it hasn't got. */
function enemyResearch(world, ai) {
  addPoints(world, ai, 1);
  const next = ENEMY_TECHS.find((id) => !world.research[ai].done.includes(id));
  if (next) research(world, ai, next); // too soon (or too few points yet) just waits
}

export function updateEnemyTown(world, ai = 2) {
  const e = world.enemies.get(ai);
  if (world.tick > 0 && world.tick % levelOf(world).researchEvery === 0) enemyResearch(world, ai);
  if (world.tick % REINFORCE_EVERY === 0) reinforceTowers(world, ai);
  if (world.tick % 100 === 0) {
    const wary = threatened(world, ai) && enemyBuildings(world, 'bakery', ai).some((b) => b.constructed);
    if (wary && !e.wary) world.messages.push('Scouts report that the enemy is fortifying');
    e.wary = wary;
    const towers = enemyBuildings(world, 'guard_tower', ai).filter((b) => b.claimed).length;
    if (towers > e.towers) world.messages.push('The enemy has pushed its border out');
    e.towers = towers;
  }
  if (world.tick < e.nextBuild) return;
  e.nextBuild = world.tick + 50; // try again soon if nothing can be built now
  const level = levelOf(world);
  if (world.buildings.filter((b) => b.player === ai && !b.demolished && !b.constructed).length >= level.maxSites) return;
  for (const type of needs(world, ai)) {
    if (build(world, type, ai)) {
      e.nextBuild = world.tick + level.buildEvery;
      if (type === 'guard_tower') e.nextExpand = world.tick + level.expandEvery;
      return;
    }
  }
  const seen = {};
  // the two towers it started with are extra to the plan
  const built = (type) => enemyBuildings(world, type, ai).filter((b) => !b.initial).length;
  for (const type of PLAN) {
    add(seen, type, 1);
    if (cnt(seen, type) <= built(type)) continue;
    // a type with no room (no seam, no fish) is passed over, not waited for
    if (build(world, type, ai)) {
      e.nextBuild = world.tick + level.buildEvery;
      return;
    }
  }
}

function build(world, type, ai) {
  const W = world.map.width;
  const tryAll = (spots) => spots.some(([, cell]) => world.place(type, cell % W, (cell / W) | 0, ai) === '');
  if (type === 'guard_tower') return tryAll(towerSpots(world, ai));
  // leave room to walk round, unless the town is so full that there is none
  return tryAll(townSpots(world, type, false, ai)) || tryAll(townSpots(world, type, true, ai));
}

/** Cells on enemy land, nearest the stronghold first, with a little room around each building. */
function townSpots(world, type, tight, ai) {
  const m = world.map;
  const def = BUILDINGS[type];
  // watchtowers guard the side facing you; everything else huddles round the stronghold
  const hq = world.hq(ai);
  const far = def.kind === 'watch' ? (x, y) => toNearestHome(world, m.idx(x, y), ai) : (x, y) => (x - hq.x) ** 2 + (y - hq.y) ** 2;
  const spots = [];
  for (let y = 1; y < m.height - 2; y++) {
    for (let x = 1; x < m.width - 2; x++) {
      if (world.territory.ownerAt(x + 1, y + 1) !== ai) continue;
      const i = m.idx(x, y);
      if (def.deposit ? m.deposits[i] !== def.deposit : world.territory.ownerAt(x, y) !== ai) continue;
      const door = i + m.width + 1;
      if (!tight && !def.onMountain && (world._nextToBuilding(i) || world._nextToBuilding(door))) continue;
      if (def.resource && !hasResource(world, def, x, y, ai)) continue;
      if (!tight && def.kind === 'farm' && !roomToSow(world, def, x, y, ai)) continue;
      spots.push([far(x, y), i]);
    }
  }
  spots.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return spots;
}

/** A farm wants open ground round it, or it never grows anything. */
function roomToSow(world, def, cx, cy, ai) {
  const m = world.map;
  const r = def.radius;
  let n = 0;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (dx * dx + dy * dy < 4 || dx * dx + dy * dy > r * r || !m.inBounds(x, y) || world.territory.ownerAt(x, y) !== ai) continue;
      const i = m.idx(x, y);
      if (m.isClear(i) && !world.occupancy.has(i) && !world._nextToBuilding(i)) n++;
    }
  }
  return n >= 14;
}

/** A gatherer is no use out of reach of what it gathers. */
function hasResource(world, def, cx, cy, ai) {
  const m = world.map;
  const r = def.radius;
  let n = 0;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (dx * dx + dy * dy > r * r || !m.inBounds(x, y)) continue;
      if (def.resource !== 'game' && def.resource !== 'fruit' && world.territory.ownerAt(x, y) !== ai) continue;
      const i = m.idx(x, y);
      if (def.resource === 'tree' && m.trees[i]) n++;
      if (def.resource === 'rock' && m.rocks[i]) n++;
      if (def.resource === 'game' && m.game[i]) n++;
      if (def.resource === 'fruit' && m.plants[i]) n++;
      if (def.resource === 'fish' && m.isClear(i) && m.nextToFish(x, y)) n++;
    }
  }
  return n >= 2;
}

/** Towers push the border out, towards you but never right up to your town. */
function towerSpots(world, ai) {
  const m = world.map;
  const yours = homes(world, ai);
  const fromYou = (x, y) => Math.min(...yours.map((h) => d2(h, x, y)));
  const who = people(world, ai);
  const mine = world.buildings.filter((b) => who.includes(b.player) && b.kind === 'military' && !b.demolished);
  const theirs = world.buildings.filter((b) => b.player === ai && !b.demolished && b.def.territory);
  const d2 = (b, x, y) => (x - b.x) ** 2 + (y - b.y) ** 2;
  const spots = [];
  for (let y = 1; y < m.height - 2; y++) {
    for (let x = 1; x < m.width - 2; x++) {
      if (world.territory.ownerAt(x, y) !== ai || world.territory.ownerAt(x + 1, y + 1) !== ai) continue;
      if (fromYou(x, y) < TOWER_KEEP_AWAY ** 2) continue;
      if (mine.some((b) => d2(b, x, y) < TOWER_KEEP_AWAY_FROM_TOWERS ** 2)) continue;
      if (theirs.some((b) => d2(b, x, y) < 25)) continue;
      // prefer the border: close to you, far from what they already cover
      spots.push([fromYou(x, y) - Math.min(...theirs.map((b) => d2(b, x, y))) * 4, m.idx(x, y)]);
    }
  }
  spots.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return spots;
}
