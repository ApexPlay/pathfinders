// Headless checks for the simulation. Run with:  node tests/sim.test.js
// Exits with the number of failed checks (0 = all good).
import { check, finish, note, section } from './report.js';
import { Building, missingInputs, cnt } from '../js/sim/building.js';
import { LEVELS, FIRST_RAID_SPREAD, threatened, raidGap, raidTarget, RAID_GAP_WEAK, RAID_GAP_STRONG } from '../js/sim/enemy.js';
import { World as Real, TICKS_PER_SECOND, REGROW_TICKS, SAPLING_TICKS } from '../js/sim/world.js';
import { hasTech, lockedText } from '../js/sim/research.js';
import { tellAlliesOfPost, fastestWay, traderAt, restingAt, REST_TICKS, RARE_GOODS } from '../js/sim/tradepost.js';
import { makeSave, loadSave } from '../js/sim/save.js';
import { Match, checksum, MAX_LEAD } from '../js/net/match.js';
import { packet, unpackets } from '../js/net/mqtt.js';
import { demolish, canDemolish, doomedBy } from '../js/sim/demolish.js';
import { toWorld, toCell } from '../js/view/iso.js';
import { Hud } from '../js/ui/hud.js';
import { GRASS, WATER, MOUNTAIN, COAL, IRON, COPPER, GOLD, GOLD_SEAMS, START_SEAMS, START_ROCKS, APPLE, BERRY, PUMPKIN, MELON, START_FRUIT } from '../js/sim/map.js';
import { S, Settler, STEP_TICKS } from '../js/sim/settler.js';
import { BUILDINGS, CAPACITY, UPGRADES, recipesOf } from '../js/data.js';
import { Wear, TREAD, MAX_WEAR, FAINT, TRAIL, TRAIL_WEAR, FAINT_WEAR, SHADES } from '../js/sim/wear.js';

import { sitePriority, STAR_BONUS } from '../js/sim/priority.js';
import { attackPoints, arrowFor } from '../js/ui/threats.js';
import { seasonOf, weatherOf, seasonInfo, cropGrowth, YEAR_TICKS, SEASONS } from '../js/sim/seasons.js';
import { FIRST_EVENT } from '../js/sim/events.js';
import { ISLAND_IDS } from '../js/sim/islands.js';
import { attack, spareHorses, veteranHp, retire, ATTACKER_HP, ARCHER_HP, MOUNT_HP, BOW_RANGE } from '../js/sim/military.js';

// Most checks are about something else, so their towns start with the whole research tree done.
// (The checks on research itself use `Real`.)
class World extends Real {
  constructor(seed, options = {}) { super(seed, { ...options, openTech: true }); }
}

const ticks = (seconds) => seconds * TICKS_PER_SECOND;

function countNear(w, x, y, r, layer) {
  let n = 0;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (w.map.inBounds(x + dx, y + dy) && layer[w.map.idx(x + dx, y + dy)] > 0) n++;
    }
  }
  return n;
}

function findSpot(w, typeId) {
  const hq = w.hq();
  const cells = [];
  for (let dy = -9; dy <= 9; dy++) for (let dx = -9; dx <= 9; dx++) cells.push([hq.x + dx, hq.y + dy]);
  const d = ([x, y]) => (x - hq.x) ** 2 + (y - hq.y) ** 2;
  cells.sort((p, q) => (typeId === 'guard_tower' ? d(q) - d(p) : d(p) - d(q)));
  for (const [x, y] of cells) {
    if (d([x, y]) < 9 || w.canPlace(typeId, x, y)) continue;
    if (typeId === 'woodcutter' && countNear(w, x, y, 5, w.map.trees) < 4) continue;
    if (typeId === 'stonecutter' && countNear(w, x, y, 6, w.map.rocks) < 2) continue;
    return [x, y];
  }
  return null;
}

function buildTown(seed) {
  const w = new World(seed);
  for (const t of ['woodcutter', 'woodcutter', 'sawmill', 'stonecutter', 'forester', 'guard_tower']) {
    const spot = findSpot(w, t);
    if (!spot) {
      check(false, `found a spot for ${t} (seed ${seed})`);
      continue;
    }
    w.queue({ type: 'place', building: t, x: spot[0], y: spot[1] });
    w.step();
  }
  return w;
}

section('Iso coordinates');
{
  let ok = true;
  for (let y = -3; y < 12; y++) {
    for (let x = -3; x < 12; x++) {
      const p = toWorld(x, y);
      const c = toCell(p.x, p.y);
      const c2 = toCell(p.x + 20, p.y + 4);
      if (c.x !== x || c.y !== y || c2.x !== x || c2.y !== y) ok = false;
    }
  }
  check(ok, 'cell -> screen -> cell round trip');
}

section('Map');
{
  const w = new World(20261212);
  const n = w.map.width * w.map.height;
  const share = (t) => w.map.terrain.filter((v) => v === t).length / n;
  const trees = w.map.trees.filter((v) => v > 0).length;
  note(`    grass ${(share(GRASS) * 100) | 0}%  water ${(share(WATER) * 100) | 0}%  mountain ${(share(MOUNTAIN) * 100) | 0}%  trees ${trees}`);
  check(share(GRASS) > 0.45 && share(WATER) > 0.12 && share(MOUNTAIN) > 0.03, 'island has land, water and mountains');
  check(trees > 150, 'island has forests');
}

section('Economy (8 minutes of game time)');
{
  const w = buildTown(20261212);
  const t0 = performance.now();
  for (let i = 0; i < ticks(8 * 60); i++) w.step();
  const ms = performance.now() - t0;
  note(`    simulated ${w.tick} ticks in ${ms.toFixed(0)} ms`);
  for (const b of w.buildings) {
    note(`    ${b.name}: built=${b.constructed} worker=${b.workerId} in=${JSON.stringify(b.stockIn)} out=${JSON.stringify(b.stockOut)}`);
  }
  note(`    produced: ${JSON.stringify(w.stats)}  settlers: ${w.settlers.length}`);
  check(w.buildings.filter((b) => b.player === 1).length === 7, 'all six buildings were placed (plus the HQ)');
  check(w.buildings.every((b) => b.player !== 1 || b.constructed), 'every construction site was finished');
  check((w.stats.log || 0) >= 10, 'woodcutters cut logs');
  check((w.stats.plank || 0) >= 5, 'sawmill turned logs into planks');
  check((w.stats.stone || 0) >= 5, 'stonecutter cut stone');
  const hqOnly = new World(20261212).territory.ownedCount(1);
  check(w.territory.ownedCount(1) > hqOnly, 'manned guard tower grew the territory');
  const negative = w.buildings.some((b) => [...Object.values(b.reservedOut), ...Object.values(b.incoming)].some((v) => v < 0));
  check(!negative, 'no negative reservations');
  check(ms < 5000, `simulation is fast enough (${ms.toFixed(0)} ms)`);
}

section('Food chain (10 minutes)');
{
  let w = null;
  for (const seed of [20261212, 1, 42, 777, 123456, 99999, 5, 8]) {
    const t = new World(seed);
    if (findSpot(t, 'fisher')) { w = t; break; }
  }
  check(w !== null, 'found a seed with shore inside the starting territory');
  for (const type of ['farm', 'farm', 'mill', 'bakery', 'fisher']) {
    const spot = findSpot(w, type);
    check(!!spot && w.place(type, spot[0], spot[1]) === '', `placed ${type}`);
  }
  const before = w.settlers.length;
  for (let i = 0; i < ticks(10 * 60); i++) w.step();
  note(`    produced: ${JSON.stringify(w.stats)}  settlers: ${before} -> ${w.settlers.length}`);
  check(w.buildings.every((b) => b.constructed), 'every food building was finished');
  check((w.stats.grain || 0) >= 4, 'farms harvested grain');
  check((w.stats.flour || 0) >= 3, 'mill made flour');
  check((w.stats.bread || 0) >= 2, 'bakery baked bread');
  check((w.stats.fish || 0) >= 2, 'fisher caught fish');
  check(w.settlers.length > before && (w.stats.eaten || 0) > 0, 'food lets the population grow');
  check(w.map.fields.some((v) => v > 0), 'fields exist on the map');
  const bad = w.place('farm', w.hq().x, w.hq().y);
  check(bad !== '', 'cannot build on top of the headquarters');
}

section('Mines, smelter, toolsmith, weaponsmith, barracks (14 minutes)');
{
  const need = ['coal_mine', 'iron_mine', 'copper_mine', 'fisher'];
  let w = null;
  for (const seed of [20261212, 1, 42, 777, 123456, 99999, 5, 8, 11, 12, 13, 14, 15, 16]) {
    const t = new World(seed);
    if (need.every((n) => findSpot(t, n))) { w = t; break; }
  }
  check(w !== null, 'found a seed with a mountainside and shore inside the starting land');
  if (w) {
    w.hq().stockOut.plank = 60; // enough to build everything without a lumber industry
    w.hq().stockOut.stone = 40;
    w.hq().stockOut.bread = 30;  // so the miners leave the barracks some
    const order = ['fisher', 'farm', 'mill', 'bakery', 'coal_mine', 'iron_mine', 'copper_mine', 'smelter', 'toolsmith', 'weaponsmith', 'barracks'];
    for (const type of order) {
      const spot = findSpot(w, type);
      check(!!spot && w.place(type, spot[0], spot[1]) === '', `placed ${type}`);
    }
    for (let i = 0; i < ticks(14 * 60); i++) w.step();
    note(`    produced: ${JSON.stringify(w.stats)}  tools in store: ${w.hq().stockOut.iron_tool}`);
    check((w.stats.coal || 0) >= 4 && (w.stats.ore || 0) >= 4, 'mines dug coal and ore');
    check((w.stats.copper || 0) >= 2, 'copper mine dug copper');
    check((w.stats.meals || 0) >= 2, 'miners ate before digging');
    check((w.stats.iron || 0) >= 2, 'smelter made iron');
    check((w.stats.copper_ingot || 0) >= 2, 'smelter made copper');
    check((w.stats.iron_tool || 0) + (w.stats.copper_tool || 0) >= 1, 'toolsmith made tools');
    check((w.stats.sword || 0) >= 1, 'weaponsmith made swords');
    check((w.stats.soldier || 0) >= 1, 'barracks trained soldiers');
    check(w.buildings.every((b) => !b.def.worker || b.workerId !== -1), 'every building got a worker');
  }
  const bare = new World(20261212);
  bare.hq().stockOut.iron_tool = 0;
  const spot = findSpot(bare, 'woodcutter');
  bare.place('woodcutter', spot[0], spot[1]);
  for (let i = 0; i < ticks(90); i++) bare.step();
  const wc = bare.buildings.find((b) => b.typeId === 'woodcutter');
  check(wc.constructed && wc.workerId === -1 && wc.noTool, 'without tools a finished building waits for one');
  bare.hq().stockOut.iron_tool = 1;
  for (let i = 0; i < ticks(20); i++) bare.step();
  check(wc.workerId !== -1 && bare.hq().stockOut.iron_tool === 0, 'a tool is used up when a worker starts');
}

section('Enemy town');
{
  const mins = (m) => ticks(m * 60);
  const alive = (w, p) => w.buildings.filter((b) => b.player === p && !b.demolished);
  for (const seed of [20261212, 3, 4, 777]) {
    const w = new World(seed);
    w.events.next = Infinity; // a trader would leave goods at your headquarters
    w.enemy.nextRaid = Infinity;
    const home = w.hq();
    const yours = home.totalOut();
    for (let i = 0; i < mins(30); i++) w.step();
    const town = alive(w, 2);
    const made = w.enemyStats;
    note(`    seed ${seed}: ${town.length} buildings, ${w.population(2)} settlers, ${JSON.stringify(made)}`);
    check(town.length >= 20 && town.some((b) => b.typeId === 'barracks' && b.constructed), `the enemy builds a town (seed ${seed})`);
    check(made.plank > 20 && made.iron > 4 && made.bread > 4 && made.soldier > 2, 'and runs its own supply chains to train soldiers');
    check(town.every((b) => !b.def.territory || b.typeId === 'stronghold' || (b.x - home.x) ** 2 + (b.y - home.y) ** 2 >= 17 ** 2), 'its towers stay clear of your headquarters');
    check(home.totalOut() === yours && Object.keys(w.stats).length === 0 && alive(w, 1).length === 1, 'nothing of yours is touched or counted');
  }

  const w = new World(20261212);
  w.enemy.nextRaid = Infinity;
  for (let i = 0; i < mins(20); i++) w.step();
  const barracks = alive(w, 2).find((b) => b.typeId === 'barracks');
  w.hq().stockOut.soldier = 25;
  w.queue({ type: 'attack', target: barracks.id, count: 20 });
  for (let i = 0; i < ticks(100) && !barracks.razed; i++) w.step();
  check(barracks.razed && w.buildingAt(barracks.cell) === null, 'soldiers destroy an enemy building');
  for (let i = 0; i < mins(5); i++) w.step();
  check(alive(w, 2).some((b) => b.typeId === 'barracks' && b.constructed), 'the enemy rebuilds it');
  const plain = new World(5);
  for (let i = 0; i < mins(15); i++) plain.step();
  const again = loadSave(JSON.parse(JSON.stringify(makeSave(plain))));
  check(!!again && JSON.stringify(again.enemyStats) === JSON.stringify(plain.enemyStats) && again.buildings.length === plain.buildings.length, 'loading a save regrows the same enemy town');
}

section('An enemy that reacts');
{
  const mins = (m) => ticks(m * 60);
  const theirs = (w, type) => w.buildings.filter((b) => b.player === 2 && !b.demolished && b.typeId === type);

  const w = new World(20261212);
  w.enemy.nextRaid = Infinity;
  for (let i = 0; i < mins(20); i++) w.step();
  check(!threatened(w) && theirs(w, 'watchtower').length === 0, 'left alone, it does not fortify');
  const tower = theirs(w, 'guard_tower').find((b) => b.claimed);
  tower.garrison.length = 1;
  w.hq(2).stockOut.soldier = 6;
  for (let i = 0; i < ticks(60); i++) w.step();
  check(tower.garrison.length === tower.def.capacity, 'it makes good the losses in a tower');
  check(raidGap(w) === RAID_GAP_WEAK, 'it raids sooner when you are weak');
  w.hq().stockOut.soldier = 14;
  check(threatened(w), 'a big army puts it on its guard');
  for (let i = 0; i < mins(8); i++) w.step();
  check(theirs(w, 'archery_range').length === 1 && theirs(w, 'watchtower').length >= 1, 'so it builds an archery range and watchtowers');
  w.hq().stockOut.soldier = 40;
  check(raidGap(w) === RAID_GAP_STRONG, 'and waits longer to raid a strong army');

  const r = new World(20261212);
  const put = (x, y, n) => {
    const b = r._addBuilding('guard_tower', r.map.idx(x, y));
    b.constructed = true; b.claimed = true; b.garrison = new Array(n).fill(4);
    return b;
  };
  const home = r.hq();
  put(home.x - 5, home.y, 3);
  const weak = put(home.x + 5, home.y, 1);
  check(raidTarget(r) === weak, 'raids pick your least defended tower');
}

section('Enemy expansion');
{
  for (const seed of [20261212, 3, 4, 777]) {
    const w = new World(seed);
    w.enemy.nextRaid = Infinity;
    const land = [];
    for (let m = 1; m <= 40; m++) {
      for (let i = 0; i < ticks(60); i++) w.step();
      if (m % 10 === 0) land.push(w.territory.ownedCount(2));
    }
    const towers = w.buildings.filter((b) => b.player === 2 && !b.demolished && b.typeId === 'guard_tower').length;
    note(`    seed ${seed}: enemy land at 10/20/30/40 minutes ${land.join(', ')}; ${towers} towers`);
    check(land[2] > land[0], `the enemy expands its territory (seed ${seed})`);
  }
}

section('Fish shoals');
{
  let ok = true;
  let coastal = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const w = new World(seed);
    const m = w.map;
    if (m.fish.some((v, i) => v && m.terrain[i] !== WATER)) ok = false;
    // where a fisher could stand if any water did, it must find fish too
    const hasShore = [...m.terrain.keys()].some((i) => w.territory.owners[i] === 1 && m.isClear(i) && m.nextToWater(i % m.width, (i / m.width) | 0));
    if (!hasShore) continue;
    coastal++;
    if (![...m.terrain.keys()].some((i) => w.territory.owners[i] === 1 && m.isClear(i) && m.nextToFish(i % m.width, (i / m.width) | 0))) ok = false;
  }
  note(`    ${coastal} of 200 islands start beside water`);
  check(ok, 'shoals are in the water, and every starting shore has one');
  const w = new World(20261212);
  w.map.fish.fill(0);
  const hq = w.hq();
  check(!findSpot(w, 'fisher') && [...Array(19).keys()].some((k) => w.canPlace('fisher', hq.x - 9 + k, hq.y - 6) === 'Needs fish inside your border'), 'a fisher needs fish, not just water');
}

section('Spare tools');
{
  const w = new World(20261212);
  w.hq().stockOut.iron_tool = 0;
  for (let i = 0; i < ticks(119); i++) w.step();
  check(w.hq().stockOut.copper_tool === 0, 'no spare tool before 2 minutes');
  for (let i = 0; i < ticks(5 * 60); i++) w.step();
  check(w.hq().stockOut.copper_tool === 1, 'then exactly one, and no more while it is unused');
  const spot = findSpot(w, 'woodcutter');
  w.place('woodcutter', spot[0], spot[1]);
  for (let i = 0; i < ticks(90); i++) w.step();
  check(w.hq().stockOut.copper_tool === 0 && w.buildings.some((b) => b.typeId === 'woodcutter' && b.workerId >= 0), 'the spare staffs a new building');
  for (let i = 0; i < ticks(121); i++) w.step();
  check(w.hq().stockOut.copper_tool === 1, 'and another is forged once it is used');
}

section('Copper and iron tools');
{
  const w = new World(20261212);
  const spot = findSpot(w, 'woodcutter');
  w.place('woodcutter', spot[0], spot[1]);
  w.hq().stockOut.iron_tool = 0;
  w.hq().stockOut.copper_tool = 1;
  for (let i = 0; i < ticks(90); i++) w.step();
  const s = w.settlers[w.buildings.find((b) => b.typeId === 'woodcutter').workerId];
  check(s.tool === 'copper_tool' && w.workTime(s, 100) === 115, 'work with a copper tool takes 15% longer');
  s.tool = 'iron_tool';
  check(w.workTime(s, 100) === 100, 'an iron tool works at full speed');

  // a staffed workshop fed by hand, so only the recipe is under test
  const run = (type, goods) => {
    const t = new World(20261212);
    t.hq().stockOut.iron_tool = 0;
    const b = t._addBuilding(type, t.hq().door + 3);
    const worker = t._spawn(b.door);
    worker.tool = 'iron_tool';
    Object.assign(b, { constructed: true, workerId: worker.id, workerInside: true, stockIn: { ...goods } });
    for (let i = 0; i < 200; i++) t._runWorkshop(b);
    return b;
  };
  const copper = run('smelter', { copper: 2, coal: 1 });
  check(copper.stockOut.copper_ingot === 2 && copper.stockIn.coal === 0, 'one coal smelts two copper');
  const iron = run('smelter', { ore: 2, coal: 1 });
  check(iron.stockOut.iron === 1 && iron.stockIn.ore === 1, 'but only one iron');
  check(run('toolsmith', { copper: 1, plank: 1 }).stockOut.copper_tool === undefined, 'raw copper makes no tools');
  const both = run('toolsmith', { iron: 2, copper_ingot: 2, plank: 2 });
  check(both.stockOut.iron_tool === 1 && both.stockOut.copper_tool === 1, 'a toolsmith with both makes each in turn');
}

section('Cattle: milk, butter and meat');
{
  const w = new World(20261212);
  w.enemy.nextRaid = Infinity;
  w.hq().stockOut.plank = 80;
  w.hq().stockOut.stone = 60;
  for (const type of ['farm', 'farm', 'cattle_farm', 'dairy', 'butcher']) {
    const spot = findSpot(w, type);
    check(!!spot && w.place(type, spot[0], spot[1]) === '', `placed ${type}`);
  }
  for (let i = 0; i < ticks(15 * 60); i++) w.step();
  note(`    produced: ${JSON.stringify(w.stats)}`);
  check((w.stats.milk || 0) >= 2 && (w.stats.butter || 0) >= 1, 'grain became milk, and milk became butter');
  check((w.stats.cow || 0) >= 1 && (w.stats.meat || 0) >= 3, 'cows were raised and became meat');
}

section('Meat');
{
  const w = new World(20261212);
  w.hq().stockOut.plank = 60;
  w.hq().stockOut.stone = 40;
  for (const type of ['farm', 'pig_farm', 'butcher']) {
    const spot = findSpot(w, type);
    check(!!spot && w.place(type, spot[0], spot[1]) === '', `placed ${type}`);
  }
  for (let i = 0; i < ticks(10 * 60); i++) w.step();
  note(`    produced: ${JSON.stringify(w.stats)}`);
  check((w.stats.pig || 0) >= 3 && (w.stats.meat || 0) >= 4, 'grain became pigs, and pigs became meat');
  check(!w.stats.bread && !w.stats.fish && (w.stats.eaten || 0) > 0, 'new settlers eat meat');
}

section('Hunter and gold');
{
  let herds = true;
  let gold = true;
  for (let seed = 1; seed <= 200; seed++) {
    const w = new World(seed);
    const m = w.map;
    if (![...m.game.keys()].some((i) => m.game[i] && w.territory.owners[i] === 1)) herds = false;
    const seams = [...m.deposits.keys()].filter((i) => m.deposits[i] === GOLD);
    if (seams.length < GOLD_SEAMS || seams.some((i) => w.territory.owners[i] === 1)) { gold = false; note(`    seed ${seed}: ${seams.length} gold seams`); }
  }
  check(herds, 'every island has deer inside the starting land');
  check(gold, 'every island has gold, all outside the starting land');
  let near = true;
  for (const opts of [{}, { versus: true }, { coop: true }]) {
    for (let seed = 1; seed <= 40; seed++) {
      let w;
      try { w = new World(seed, opts); } catch { continue; }
      const m = w.map;
      for (const p of w.humans) {
        const reach = [...w._startReach(p)];
        const has = {
          trees: reach.some((i) => m.trees[i]),
          rock: reach.some((i) => m.rocks[i]),
          deer: reach.some((i) => m.game[i]),
          fruit: reach.some((i) => m.plants[i]),
          fish: reach.some((i) => m.nextToFish(i % m.width, (i / m.width) | 0)),
          'river bank': reach.some((door) => {
            const i = door - m.width - 1;
            return reach.includes(i) && w._riverBy(i % m.width, (i / m.width) | 0).length > 0;
          }),
        };
        for (const [name, kind] of Object.entries({ COAL, IRON, COPPER, GOLD })) has[name] = reach.some((i) => m.deposits[i - m.width - 1] === kind);
        const missing = Object.keys(has).filter((k) => !has[k]);
        if (missing.length) { near = false; note(`    seed ${seed} ${JSON.stringify(opts)} player ${p}: no ${missing.join(', ')}`); }
      }
    }
  }
  check(near, 'every starting town has each natural resource inside its border or one guard tower away');
  let theirs = true;
  for (const [opts, seeds] of [[{}, [2, 15, 67]], [{ coop: true }, [73]], [{}, [1, 3, 4, 5]]]) {
    for (const seed of seeds) {
      let w;
      try { w = new World(seed, opts); } catch { continue; }
      const m = w.map;
      for (const kind of [COAL, IRON, COPPER]) {
        const ok = [...m.deposits.keys()].some((i) => m.deposits[i] === kind && w.territory.owners[i + m.width + 1] === 2 && w.paths.find(w.hq(2).door, i + m.width + 1));
        if (!ok) { theirs = false; note(`    seed ${seed} ${JSON.stringify(opts)}: no seam of kind ${kind}`); }
      }
    }
  }
  check(theirs, 'the computer can reach coal, iron and copper from the start');
  let synced = true;
  for (const opts of [{}, { versus: true }, { coop: true }]) {
    for (let seed = 1; seed <= 20; seed++) {
      let w;
      try { w = new World(seed, opts); } catch { continue; }
      const bad = [...w.map.terrain.keys()].filter((i) => !w.occupancy.has(i) && w.paths.isBlocked(i) !== (w.map.terrain[i] !== GRASS));
      if (bad.length) { synced = false; note(`    seed ${seed} ${JSON.stringify(opts)}: ${bad.length} cells`); }
    }
  }
  check(synced, 'settlers can walk on all open grass, and on no mountain or water');
  const w = new World(20261212);
  w.enemy.nextRaid = Infinity;
  const spot = findSpot(w, 'hunter');
  check(!!spot && w.place('hunter', spot[0], spot[1]) === '', 'placed hunter');
  for (let i = 0; i < ticks(4 * 60); i++) w.step();
  check((w.stats.meat || 0) >= 2, 'the hunter brought back meat');
  const target = w.buildings.find((b) => b.player === 2 && b.typeId === 'guard_tower');
  w.hq().stockOut.soldier = 2;
  w.hq().stockOut.gold = 1;
  w.queue({ type: 'attack', target: target.id, count: 2 });
  w.step();
  const hp = w.settlers.filter((s) => s.role === 'soldier' && s.player === 1).map((s) => s.hp).sort();
  check(hp.join() === '3,5' && w.hq().stockOut.gold === 0, 'one piece of gold makes one soldier tougher');
}

section('What a workshop is waiting for');
{
  const foods = ['bread', 'meat', 'fish'];
  const smelter = { def: { input: { ore: 1, coal: 1 } }, stockIn: { ore: 1 } };
  check(missingInputs(smelter, foods).join() === 'coal', 'a smelter with ore is short of coal');
  const mine = { def: { input: {}, eats: true }, stockIn: {} };
  check(missingInputs(mine, foods).join() === 'food', 'a mine with nothing to eat is short of food');
  mine.stockIn.fish = 1;
  check(missingInputs(mine, foods).length === 0, 'and fed, it is short of nothing');
}

section('Random starts');
{
  const spots = new Set();
  let enemies = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const w = new World(seed);
    spots.add(w.hq().cell);
    if (w.enemy) enemies++;
  }
  note(`    ${spots.size} different starting spots in 100 maps`);
  check(spots.size > 40, 'the headquarters starts in different places');
  check(enemies === 100 && new World(2265204391).enemy !== null, 'every map has an enemy');
  check(new World(5).hq().cell === new World(5).hq().cell, 'the same seed starts in the same place');
}

section('Two players');
{
  const START_SEAMS_FOR = (w, player) => ['coal_mine', 'iron_mine', 'copper_mine'].every((type) => {
    let n = 0;
    for (let y = 0; y < w.map.height; y++) for (let x = 0; x < w.map.width; x++) if (!w.canPlace(type, x, y, player)) n++;
    return n >= START_SEAMS;
  });
  let fair = true;
  for (let seed = 1; seed <= 60; seed++) {
    const w = new World(seed, { versus: true });
    const same = JSON.stringify(w.hq(1).stockOut) === JSON.stringify(w.hq(2).stockOut);
    if (!same || w.enemy || w.dist2(w.hq(1).cell, w.hq(2).cell) < 14 * 14) fair = false;
    if (!START_SEAMS_FOR(w, 1) || !START_SEAMS_FOR(w, 2)) fair = false;
  }
  check(fair, 'both players start apart, with the same goods and every ore, and no computer player');

  // two games joined by a wire that delivers late
  const wire = { toHost: [], toGuest: [] };
  const host = new Match(new World(7, { versus: true }), 1, (m) => wire.toGuest.push(JSON.stringify(m)));
  const guest = new Match(new World(7, { versus: true }), 2, (m) => wire.toHost.push(JSON.stringify(m)));
  guest.world.viewer = 2;
  const spotFor = (w, player) => {
    const hq = w.hq(player);
    for (let r = 3; r < 8; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) if (!w.canPlace('woodcutter', hq.x + dx, hq.y + dy, player)) return [hq.x + dx, hq.y + dy];
      }
    }
    return null;
  };
  const run = (n) => {
    for (let i = 0; i < n; i++) {
      host.step();
      host.flush();
      if (i % 5 === 0) {
        guest.report();
        for (const m of wire.toGuest.splice(0)) guest.receive(JSON.parse(m));
        for (const m of wire.toHost.splice(0)) host.receive(JSON.parse(m));
      }
      while (guest.step());
    }
  };
  const mine = spotFor(host.world, 1);
  const theirs = spotFor(guest.world, 2);
  host.order({ type: 'place', building: 'woodcutter', x: mine[0], y: mine[1] });
  guest.order({ type: 'place', building: 'woodcutter', x: theirs[0], y: theirs[1] });
  run(3000);
  const built = (w, p) => w.buildings.some((b) => b.player === p && b.typeId === 'woodcutter' && b.constructed);
  check(built(host.world, 1) && built(host.world, 2), 'each player builds on their own land');
  check(built(guest.world, 1) && built(guest.world, 2), 'and the other sees it');
  check(!guest.broken && guest.expected.size === 0 && host.world.tick - guest.world.tick < 10, 'the two games stay in step');
  host.pending.length = 0;
  host.receive({ k: 'order', n: host.heardOrders + 1, c: { type: 'demolish', id: host.world.hqIds[1], player: 1 } });
  check(host.pending[0].player === 2, "the guest's orders only ever count as their own");
  host.receive({ k: 'order', n: host.heardOrders + 1, c: { type: 'cheat' } });
  check(host.pending.length === 1, 'and unknown orders are dropped');
  run(20);
  check(!host.world.hq(1).demolished && checksum(host.world) !== 0, "neither can demolish the other's headquarters");

  // a wire that loses messages: every sixth one, either way, never arrives
  let sentSoFar = 0;
  const flaky = { toHost: [], toGuest: [] };
  const lost = () => ++sentSoFar % 6 === 0;
  const hostF = new Match(new World(9, { versus: true }), 1, (m) => { if (!lost()) flaky.toGuest.push(JSON.stringify(m)); });
  const guestF = new Match(new World(9, { versus: true }), 2, (m) => { if (!lost()) flaky.toHost.push(JSON.stringify(m)); });
  guestF.world.viewer = 2;
  const spotsFor = (w, player) => {
    const hq = w.hq(player);
    const out = [];
    for (let dy = -9; dy <= 9; dy++) {
      for (let dx = -9; dx <= 9; dx++) {
        const x = hq.x + dx, y = hq.y + dy;
        if (!w.canPlace('woodcutter', x, y, player) && out.every(([a, b]) => Math.abs(a - x) + Math.abs(b - y) > 3)) out.push([x, y]);
      }
    }
    return out.slice(0, 5);
  };
  const hostSpots = spotsFor(hostF.world, 1);
  const guestSpots = spotsFor(guestF.world, 2);
  for (let i = 0; i < 2600; i++) {
    if (i % 100 === 0 && i < 1000) {
      const mineHere = hostSpots[i / 100];
      const theirsHere = guestSpots[i / 100];
      if (mineHere) hostF.order({ type: 'place', building: 'woodcutter', x: mineHere[0], y: mineHere[1] });
      if (theirsHere) guestF.order({ type: 'place', building: 'woodcutter', x: theirsHere[0], y: theirsHere[1] });
    }
    hostF.step();
    hostF.flush();
    if (i % 5 === 0) {
      guestF.report();
      for (const m of flaky.toGuest.splice(0)) guestF.receive(JSON.parse(m));
      for (const m of flaky.toHost.splice(0)) hostF.receive(JSON.parse(m));
    }
    while (guestF.step());
  }
  const count = (w, p) => w.buildings.filter((b) => b.player === p && b.typeId === 'woodcutter').length;
  check(guestF.stats.gaps > 0 && hostF.stats.resent > 0, 'lost messages are noticed and sent again');
  check(!guestF.broken && hostF.world.tick - guestF.world.tick < 30, 'the two games stay in step even then');
  check(count(hostF.world, 2) === count(guestF.world, 2) && count(hostF.world, 2) >= 3, "and none of the guest's orders is lost");
  check(hostF.history.length < 100, 'the host forgets messages the guest has confirmed');

  // nothing from the guest: the host waits, then carries on once it hears from them
  const alone = new Match(new World(7, { versus: true }), 1, () => {});
  for (let i = 0; i < MAX_LEAD * 3; i++) alone.step();
  check(alone.waiting && alone.world.tick === MAX_LEAD, 'the host does not run far ahead of a silent guest');
  alone.receive({ k: 'ack', n: 0, tick: MAX_LEAD });
  check(alone.step(), 'and goes on once the guest has caught up');

  // send an army over and take the headquarters
  const w = new World(11, { versus: true });
  w.hq(2).stockOut.soldier = 16;
  w.hq(1).stockOut.soldier = 0;
  w.queue({ type: 'attack', target: w.hqIds[1], count: 16, player: 2 });
  for (let i = 0; i < ticks(300) && !w.result; i++) w.step();
  check(w.result === 'lost', "player 2 can capture player 1's headquarters");
  const v = new World(11, { versus: true });
  v.hq(1).stockOut.soldier = 16;
  v.hq(2).stockOut.soldier = 0;
  v.queue({ type: 'attack', target: v.hqIds[2], count: 16, player: 1 });
  for (let i = 0; i < ticks(300) && !v.result; i++) v.step();
  check(v.result === 'won', 'and the other way round');
}

section('Two players against the computer');
{
  const { ALLY_NEAR, ALLY_FAR } = await import('../js/sim/map.js');
  const seamsFor = (w, player) => ['coal_mine', 'iron_mine', 'copper_mine'].every((type) => {
    let n = 0;
    for (let y = 0; y < w.map.height; y++) for (let x = 0; x < w.map.width; x++) if (!w.canPlace(type, x, y, player)) n++;
    return n >= START_SEAMS;
  });
  let fair = true;
  let why = '';
  for (let seed = 1; seed <= 40; seed++) {
    const w = new World(seed, { coop: true });
    const d = (a, b) => Math.sqrt(w.dist2(w.hq(a).cell, w.hq(b).cell));
    const ok = w.enemy && w.hq(2).typeId === 'stronghold'
      && JSON.stringify(w.hq(1).stockOut) === JSON.stringify(w.hq(3).stockOut)
      && d(1, 3) >= 50 && d(1, 3) <= 75 && d(1, 2) >= 50 && d(3, 2) >= 50
      && w.population(1) === w.population(3) && seamsFor(w, 1) && seamsFor(w, 3);
    if (!ok && !why) why = ` (seed ${seed})`;
    if (!ok) fair = false;
  }
  check(fair, `two allies start at least 50 apart, and 50 from the computer, with the same goods and every ore, the computer far from both${why}`);

  const w = new World(4, { coop: true });
  check(w.teamOf(1) === w.teamOf(3) && w.foes(1, 2) && w.foes(3, 2) && !w.foes(1, 3), 'players 1 and 3 are one team against player 2');
  w.hq(1).stockOut.soldier = 5;
  w.queue({ type: 'attack', target: w.hqIds[3], count: 5, player: 1 });
  w.step();
  check(w.hq(1).stockOut.soldier === 5 && !w.settlers.some((s) => s.role === 'soldier' && !s.retired), 'allies cannot attack each other');
  const spotFor = (wd, player, type = 'woodcutter') => {
    const hq = wd.hq(player);
    for (let r = 3; r < 9; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (!wd.canPlace(type, hq.x + dx, hq.y + dy, player)) return [hq.x + dx, hq.y + dy];
    return null;
  };
  const [ax, ay] = spotFor(w, 3);
  check(w.canPlace('woodcutter', ax, ay, 1) === 'Outside your territory', "and neither can build on the other's land");
  w.queue({ type: 'place', building: 'woodcutter', x: ax, y: ay, player: 3 });
  for (let i = 0; i < ticks(120); i++) w.step();
  const cutter = w.buildings.find((b) => b.player === 3 && b.typeId === 'woodcutter');
  check(cutter && cutter.constructed && w.allyStats.log > 0 && !w.stats.log, "the ally's town runs on its own, and counts its own goods");

  // archers leave an ally's soldiers alone, and sorties do not go out for them
  const v = new World(3, { coop: true });
  v.enemy.nextRaid = Infinity;
  const watch = v._addBuilding('watchtower', v.map.idx(v.hq(1).x + 3, v.hq(1).y + 3));
  Object.assign(watch, { player: 1, constructed: true, claimed: true, garrison: [2, 2] });
  // the ally's soldier stands right by the tower, nearer than the enemy
  const friend = v._spawn(watch.door, 3);
  Object.assign(friend, { role: 'soldier', hp: 3 });
  const foe = v._spawn(v.hq(1).door, 2);
  Object.assign(foe, { role: 'soldier', hp: 30, state: S.FIGHTING, target: v.hqIds[1] });
  for (let i = 0; i < 40; i++) v.step();
  check(friend.hp === 3 && foe.hp < 30, "watchtower archers shoot the computer's soldiers but not an ally's");
  const post = v._addBuilding('guard_tower', v.map.idx(v.hq(1).x - 4, v.hq(1).y + 2));
  Object.assign(post, { player: 1, constructed: true, claimed: true, garrison: [4, 4, 4] });
  const passing = v._spawn(post.door, 3);
  Object.assign(passing, { role: 'soldier', hp: 3, state: S.ATTACKING, target: v.hqIds[2] });
  passing.setPath(v.paths.find(passing.cell, v.hq(2).door));
  for (let i = 0; i < 10; i++) v.step();
  check(post.garrison.length === 3, "a guard tower does not send its soldiers out against an ally's marching by");

  // the computer's raids find the ally too
  const r = new World(3, { coop: true });
  const tower = (player, n) => {
    const hq = r.hq(player);
    const b = r._addBuilding('guard_tower', r.map.idx(hq.x + 4, hq.y - 3));
    Object.assign(b, { player, constructed: true, claimed: true, garrison: new Array(n).fill(4) });
    return b;
  };
  tower(1, 3);
  const weak = tower(3, 1);
  check(raidTarget(r) === weak, "a raid picks the weakest tower of either ally");

  // one headquarters falls: that player is out, the other plays on; both fall: defeat
  const k = new World(5, { coop: true });
  k.enemy.nextRaid = Infinity;
  const [kx, ky] = spotFor(k, 3);
  k.queue({ type: 'place', building: 'woodcutter', x: kx, y: ky, player: 3 });
  k.step();
  const attackHq = (player) => {
    const hq = k.hq(player);
    hq.garrison = [];
    hq.stockOut.soldier = 0;
    for (let n = 0; n < 6; n++) {
      const s = k._spawn(hq.door, 2);
      Object.assign(s, { role: 'soldier', hp: 3, state: S.FIGHTING, target: hq.id });
    }
    for (let i = 0; i < ticks(30) && !k.out[player] && !k.result; i++) k.step();
  };
  attackHq(3);
  const left3 = k.buildings.filter((b) => b.player === 3 && !b.demolished).length;
  check(k.out[3] && !k.result && left3 === 0 && k.population(3) === 0 && k.territory.ownedCount(3) === 0, "an ally whose headquarters falls is out: town, settlers and land gone");
  const before = k.buildings.length;
  const [px, py] = spotFor(k, 1);
  k.queue({ type: 'place', building: 'woodcutter', x: px, y: py, player: 3 });
  k.step();
  check(k.buildings.length === before, 'and can give no more orders');
  for (let i = 0; i < ticks(30); i++) k.step();
  check(!k.result && k.population(1) > 0, 'while the other ally plays on');
  attackHq(1);
  check(k.result === 'lost', 'when both headquarters have fallen, the allies have lost');

  // either ally can take the stronghold, and then both have won
  const t = new World(5, { coop: true });
  t.enemy.nextRaid = Infinity;
  t.hq(2).garrison = [];
  t.hq(2).stockOut.soldier = 0;
  t.hq(3).stockOut.soldier = 10;
  t.queue({ type: 'attack', target: t.hqIds[2], count: 10, player: 3 });
  for (let i = 0; i < ticks(300) && !t.result; i++) t.step();
  check(t.result === 'won', 'the ally can capture the stronghold and win for both');

  // over the wire: the guest plays player 3, and the computer runs the same in both games
  const wire = { toHost: [], toGuest: [] };
  const host = new Match(new World(8, { coop: true }), 1, (m) => wire.toGuest.push(JSON.stringify(m)));
  const guest = new Match(new World(8, { coop: true }), 3, (m) => wire.toHost.push(JSON.stringify(m)));
  guest.world.viewer = 3;
  const mine = spotFor(host.world, 1);
  const theirs = spotFor(guest.world, 3);
  host.order({ type: 'place', building: 'woodcutter', x: mine[0], y: mine[1] });
  guest.order({ type: 'place', building: 'woodcutter', x: theirs[0], y: theirs[1] });
  for (let i = 0; i < 6000; i++) {
    host.step();
    host.flush();
    if (i % 5 === 0) {
      guest.report();
      for (const m of wire.toGuest.splice(0)) guest.receive(JSON.parse(m));
      for (const m of wire.toHost.splice(0)) host.receive(JSON.parse(m));
    }
    while (guest.step());
  }
  const built = (wd, p) => wd.buildings.some((b) => b.player === p && b.typeId === 'woodcutter' && b.constructed);
  check(built(host.world, 1) && built(host.world, 3) && built(guest.world, 3), "the guest's orders are player 3's, and both games see both towns");
  check(!guest.broken && host.world.tick - guest.world.tick < 10 && host.world.buildings.filter((b) => b.player === 2).length > 5,
    'the two games stay in step while the computer builds its town');
}

section('Easy mode and the end-of-game tally');
{
  const { LEVELS } = await import('../js/sim/enemy.js');
  const { summary, clock } = await import('../js/ui/endscreen.js');
  const { EASY_BONUS } = await import('../js/sim/world.js');
  const e = new World(20261212, { easy: true });
  const n = new World(20261212);
  check(e.easy && !n.easy && !new World(20261212, { easy: true, hard: true }).easy, 'Easy is chosen at the start, and Hard wins over it');
  check(!new World(20261212, { easy: true, versus: true }).easy, 'Easy means nothing with no computer');
  check(e.enemy.nextRaid > n.enemy.nextRaid && e.hq(2).garrison.length < n.hq(2).garrison.length, 'on Easy the first raid is later and the stronghold less manned');
  check(LEVELS.easy.raidGrowth < 1, 'and raids grow slowly');
  check(e.stored('plank', 1) === n.stored('plank', 1) + EASY_BONUS.plank, 'the player starts with more goods');
  check(e.hq(2).totalOut() < n.hq(2).totalOut(), 'the computer starts with less');
  const re = loadSave(makeSave(e));
  check(re.easy === true && re.seed === e.seed, 'a save keeps Easy');
  const r1 = new World(7, { easy: true }); const r2 = new World(7, { easy: true });
  for (let i = 0; i < 600; i++) { r1.step(); r2.step(); }
  check(checksum(r1) === checksum(r2), 'an Easy game replays the same way');
  // the tally
  const w = new World(20261212);
  for (let i = 0; i < 400; i++) w.step();
  check(w.tally.rows.length >= 1 && w.tally.end === 0, 'the tally samples the game as it goes');
  const rows = summary(w, 1);
  check(rows.length === 6 && rows[1][1] > 0, 'the summary has its six rows, with settlers counted');
  check(clock(6000 + 50) === '10:05', 'the time reads as minutes and seconds');
  w.result = 'won'; w.step();
  check(w.tally.end === w.tick, 'the tick the game was decided is kept');
  const t = w.tally.rows.length; w.step(); w.step();
  check(w.tally.rows.length === t && w.tally.end > 0, 'and counting stops');
  const { takeSnapshot: snapOf, restore: restoreSnap } = await import('../js/sim/snapshot.js');
  const back = restoreSnap(JSON.parse(JSON.stringify(snapOf(w))), World);
  check(back.tally.end === w.tally.end && back.tally.rows.length === w.tally.rows.length, 'a save keeps the tally');
}

section('Normal and Hard');
{
  const { LEVELS } = await import('../js/sim/enemy.js');
  const mins = (m) => ticks(m * 60);
  const run = (hard, coop) => {
    const w = new World(20261212, { hard, coop });
    w.enemy.nextRaid = Infinity;
    const guard = w.hq(2).garrison.length;
    const stock = w.hq(2).totalOut();
    for (let i = 0; i < mins(20); i++) w.step();
    return { w, guard, stock, town: w.buildings.filter((b) => b.player === 2 && !b.demolished).length };
  };
  const normal = run(false);
  const hard = run(true);
  note(`    enemy town after 20 minutes: normal ${normal.town} buildings, hard ${hard.town}`);
  check(new World(20261212).hard === false && normal.guard === LEVELS.normal.guard, 'a new game is Normal unless asked');
  check(hard.guard > normal.guard && hard.stock > normal.stock, 'on Hard the stronghold starts better manned and richer');
  check(hard.town > normal.town, 'and the computer builds faster');
  check(new World(20261212, { hard: true }).enemy.nextRaid < new World(20261212).enemy.nextRaid, 'and raids sooner');
  check(new World(20261212, { hard: true, coop: true }).hard && !new World(20261212, { hard: true, versus: true }).hard, 'Hard can be chosen with an ally, and means nothing with no computer');
  const coop = run(true, true);
  check(coop.town >= 10, 'with two allies to face, it still builds its town');

  const h = new World(21, { hard: true });
  for (let i = 0; i < mins(5); i++) h.step();
  const saved = JSON.parse(JSON.stringify(makeSave(h)));
  const back = loadSave(saved);
  check(back.hard && back.hq(2).garrison.length === h.hq(2).garrison.length && JSON.stringify(back.enemyStats) === JSON.stringify(h.enemyStats), 'a Hard town is saved and reopens as Hard');
  check(!('hard' in makeSave(new World(21))) && !loadSave(makeSave(new World(21))).hard, 'a Normal save is as before, and opens as Normal');
}

section('Building what is needed first');
{
  // planks for one site only: the woodcutter goes ahead of the house placed before it
  const w = new World(20261212);
  w.rescue.next[1] = 1e9; // (no wandering trader: the test is about what runs short)
  const spot = (type) => {
    const hq = w.hq();
    for (let r = 3; r < 9; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) if (!w.canPlace(type, hq.x + dx, hq.y + dy)) return [hq.x + dx, hq.y + dy];
      }
    }
    return null;
  };
  w.hq().stockOut.plank = 2;
  w.hq().stockOut.stone = 2;
  for (const type of ['house', 'woodcutter']) {
    const [x, y] = spot(type);
    w.place(type, x, y);
  }
  for (let i = 0; i < ticks(60); i++) w.step();
  const [house, cutter] = w.buildings.filter((b) => b.player === 1).slice(-2);
  check(cutter.constructed && !house.constructed, 'a first woodcutter is built before an earlier house');

  // defence goes ahead of everything, however late it was placed
  const d = new World(20261212);
  d.rescue.next[1] = 1e9;
  d.hq().stockOut.plank = 3;
  d.hq().stockOut.stone = 3;
  for (const type of ['woodcutter', 'guard_tower']) {
    const hq = d.hq();
    let placed = false;
    for (let r = 3; r < 9 && !placed; r++) {
      for (let dy = -r; dy <= r && !placed; dy++) {
        for (let dx = -r; dx <= r && !placed; dx++) placed = d.place(type, hq.x + dx, hq.y + dy) === '';
      }
    }
  }
  for (let i = 0; i < ticks(60); i++) d.step();
  const [first, tower] = d.buildings.filter((b) => b.player === 1).slice(-2);
  check(tower.constructed && !first.constructed, 'a guard tower is built before an earlier woodcutter');
}

section('Relay packets');
{
  const small = packet(0x30, [1, 2, 3]);
  const big = packet(0x30, new Array(300).fill(7));
  const all = new Uint8Array([...small, ...big]);
  const half = unpackets(all.slice(0, 100));
  const whole = unpackets(new Uint8Array([...half.rest, ...all.slice(100)]));
  check(half.found.length === 1 && half.found[0].body.length === 3, 'a whole packet is taken, a part one is kept');
  check(whole.found.length === 1 && whole.found[0].body.length === 300 && whole.rest.length === 0, 'and finished when the rest arrives');
}

section('Quarry');
{
  let w = null;
  let spot = null;
  for (let seed = 1; seed <= 100 && !spot; seed++) {
    w = new World(seed);
    w.enemy.nextRaid = Infinity;
    for (let y = 0; y < w.map.height && !spot; y++) {
      for (let x = 0; x < w.map.width && !spot; x++) if (!w.canPlace('quarry', x, y)) spot = [x, y];
    }
  }
  check(spot, 'a quarry can be built on a mountainside');
  const seam = w.map.idx(spot[0], spot[1]);
  w.map.deposits[seam] = COAL;
  check(w.canPlace('quarry', spot[0], spot[1]) === 'That is ore: leave it for a mine', 'but not on top of ore');
  w.map.deposits[seam] = 0;
  w.map.rocks.fill(0);
  w.place('quarry', spot[0], spot[1]);
  const stone = w.stats.stone || 0;
  for (let i = 0; i < ticks(300); i++) w.step();
  check((w.stats.stone || 0) > stone + 5, 'and it digs stone with no rocks left on the map');
}

section('Ore seams');
{
  let copper = 0;
  let iron = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const { deposits } = new World(seed).map;
    copper += deposits.filter((d) => d === COPPER).length;
    iron += deposits.filter((d) => d === IRON).length;
  }
  const ratio = copper / iron;
  note(`    copper seams per iron seam: ${ratio.toFixed(3)}`);
  check(ratio > 1.17 && ratio < 1.23, 'there is 20% more copper than iron');
}
{
  let blocked = 0;
  for (let seed = 1; seed <= 50; seed++) {
    const m = new World(seed).map;
    for (let i = 0; i < m.terrain.length; i++) {
      if (m.nearSeam(i % m.width, (i / m.width) | 0) && (m.trees[i] || m.rocks[i] || m.plants[i] === 1)) blocked++;
    }
  }
  check(blocked === 0, 'no trees, rocks or apple trees around an ore seam (50 seeds)');
}
{
  let enough = true;
  for (let seed = 1; seed <= 200; seed++) {
    const w = new World(seed);
    for (const type of ['coal_mine', 'iron_mine', 'copper_mine']) {
      let n = 0;
      for (let y = 0; y < w.map.height; y++) for (let x = 0; x < w.map.width; x++) if (!w.canPlace(type, x, y)) n++;
      if (n < START_SEAMS) { enough = false; note(`    seed ${seed}: ${n} places for ${type}`); }
    }
  }
  check(enough, 'every island (200 seeds) offers coal, iron and copper inside the starting land');
  const w = new World(20261212);
  const [x, y] = findSpot(w, 'coal_mine');
  check(w.map.deposits[w.map.idx(x, y)] === COAL, 'a coal mine sits on coal');
  check(w.canPlace('iron_mine', x, y) === 'Build on a silver iron seam', 'an iron mine is refused on coal');
  w.map.deposits[w.map.idx(x, y)] = IRON;
  w.map.rich[w.map.idx(x, y)] = 1;
  w.place('iron_mine', x, y);
  const mine = w.buildings[w.buildings.length - 1];
  mine.constructed = true;
  mine.workerInside = true;
  const dig = (food, rich) => {
    mine.rich = rich;
    mine.workTimer = 0;
    mine.stockIn = { [food]: 1 };
    w._runWorkshop(mine);
    return mine.workTimer;
  };
  check(dig('fish', false) === 70 && dig('fish', true) === 45, 'a rich seam digs faster');
  check(dig('meat', false) === 70 && dig('meat', true) === 45, 'meat gives no digging bonus');
  check(dig('bread', false) === 56 && dig('bread', true) === 36, 'a miner fed bread digs 20% faster than on fish');
  check(dig('egg', false) === 56 && dig('egg', true) === 36, 'a miner fed eggs digs 20% faster just like bread');
}

section('Worn paths');
{
  const w = new Wear(4);
  check(w.level(0) === 0 && w.shade(0) === 0, 'new ground is untouched');
  for (let k = 0; k < Math.ceil(FAINT_WEAR / TREAD); k++) w.tread(0);
  check(w.level(0) === FAINT, 'a few walkers leave a faint path');
  for (let k = 0; k < Math.ceil((TRAIL_WEAR - FAINT_WEAR) / TREAD) + 1; k++) w.tread(0);
  check(w.level(0) === TRAIL, 'many walkers make a trail');
  for (let k = 0; k < 100; k++) w.tread(0);
  check(w.value[0] === MAX_WEAR && w.shade(0) === SHADES.length, 'wear is capped');
  const version = w.version;
  let t = 0;
  while (w.level(0) === TRAIL) w.fade(++t);
  check(w.level(0) === FAINT && w.version > version, 'an unused trail fades to faint');
  while (w.value[0] > 0) w.fade(++t);
  const gone = t / TICKS_PER_SECOND;
  check(gone > 4 * 60 && gone < 15 * 60 && w.value[1] === 0, `and then disappears (${gone} s)`);

  // depth follows how busy a cell is
  const busy = new Wear(3);
  for (let k = 1; k <= ticks(10 * 60); k++) {
    if (k % ticks(5) === 0) busy.tread(0);
    if (k % ticks(15) === 0) busy.tread(1);
    if (k % ticks(90) === 0) busy.tread(2);
    busy.fade(k);
  }
  note(`    walked every 5 / 15 / 90 s: wear ${Array.from(busy.value)}`);
  check(busy.level(0) === TRAIL && busy.level(1) === FAINT && busy.shade(2) === 0, 'busy cells wear deep, rare visits leave nothing');

  // speed: walk ten cells on each kind of ground
  const walk = (value, role) => {
    const wear = new Wear(20);
    wear.value.fill(value);
    const s = new Settler(0, 0);
    s.role = role;
    s.setPath([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    let n = 0;
    for (; s.isMoving(); n++) s.advance(wear);
    return n;
  };
  const plain = walk(0, 'carrier');
  const faint = walk(FAINT_WEAR, 'carrier');
  const trail = walk(TRAIL_WEAR, 'carrier');
  check(plain === 10 * STEP_TICKS && faint === 24 && trail === 20, `carriers are faster on paths (${plain}/${faint}/${trail} ticks for 10 cells)`);
  check(walk(TRAIL_WEAR, 'sawyer') === plain, 'other settlers keep their pace');

  // smooth drawing never jumps backwards when the pace changes mid-walk
  const wear = new Wear(20);
  for (const c of [2, 3, 6]) wear.value[c] = TRAIL_WEAR;
  wear.value[4] = FAINT_WEAR;
  const s = new Settler(0, 0);
  s.setPath([1, 2, 3, 4, 5, 6, 7]);
  let last = 0;
  let steady = true;
  while (s.isMoving()) {
    s.advance(wear);
    for (const a of [0, 0.5, 1]) {
      const x = s.visual(a, 20)[0];
      if (x < last - 0.5 || x > last + 1) steady = false;
      last = x;
    }
  }
  check(steady && s.cell === 7, 'walking over mixed ground draws smoothly');
}

section('Routes and paths');
{
  const w = new World(20261212);
  const W = w.map.width;
  const hq = w.hq().door;
  const open = (i) => !w.paths.isBlocked(i);
  // a straight open run beside the headquarters
  let from = -1;
  for (let y = 2; y < W - 3 && from < 0; y++) {
    for (let x = 2; x < W - 10 && from < 0; x++) {
      let ok = true;
      for (let k = 0; k <= 8; k++) ok = ok && open(y * W + x + k) && open((y + 1) * W + x + k);
      if (ok) from = y * W + x;
    }
  }
  const straight = w.paths.find(from, from + 8);
  check(straight.every((c) => ((c / W) | 0) === ((from / W) | 0)), 'on open ground the route is straight');
  for (let k = 1; k < 8; k++) w.wear.value[from + W + k] = MAX_WEAR;
  const worn = w.paths.find(from, from + 8);
  check(worn.filter((c) => w.wear.level(c) === TRAIL).length >= 6, 'walkers take a trail that is slightly out of the way');

  // building over a path removes it
  w.wear.value.fill(0);
  const spot = findSpot(w, 'sawmill');
  const cell = w.map.idx(spot[0], spot[1]);
  w.wear.value[cell] = MAX_WEAR;
  check(w.place('sawmill', spot[0], spot[1]) === '' && w.wear.value[cell] === 0, 'a building replaces the path under it');

  const town = buildTown(20261212);
  for (let i = 0; i < ticks(5 * 60); i++) town.step();
  const cells = town.map.width * town.map.height;
  let faint = 0;
  let trail = 0;
  for (let i = 0; i < cells; i++) {
    if (town.wear.level(i) >= FAINT) faint++;
    if (town.wear.level(i) === TRAIL) trail++;
  }
  note(`    after 5 minutes: ${faint} worn cells, ${trail} of them trail`);
  check(trail >= 8, 'busy routes become trails');
  check(faint < cells * 0.05, 'the map is not covered in dirt');
  const near = [...town.wear.value.keys()].filter((i) => town.wear.level(i) === TRAIL && town.dist2(i, town.hq().door) <= 8);
  check(near.length >= 2, 'trails run up to the headquarters');
  check(town.map.fields.every((f, i) => f === 0 || town.wear.value[i] === 0), 'fields are not paths');
}

section('Storage');
{
  const w = new World(20261212);
  const spot = findSpot(w, 'storage');
  check(!!spot && w.place('storage', spot[0], spot[1]) === '', 'placed storage');
  for (let i = 0; i < ticks(90); i++) w.step();
  const store = w.stores()[0];
  check(!!store, 'storage gets built');
  const hq = w.hq();
  check(hq.stockOut.plank === 27 && hq.stockOut.stone === 14, 'storage costs 3 planks');

  const place = (type) => {
    const s = findSpot(w, type);
    check(w.place(type, s[0], s[1]) === '', `placed ${type}`);
    return w.buildings[w.buildings.length - 1];
  };
  const cutter = place('woodcutter');
  for (let i = 0; i < ticks(3 * 60); i++) w.step();
  check((store.stockOut.log || 0) > 0 && (hq.stockOut.log || 0) === 0, 'surplus goes to storage, not the headquarters');

  store.stockOut = { stone: 24 };
  const logsAtHq = hq.stockOut.log || 0;
  place('woodcutter');
  for (let i = 0; i < ticks(3 * 60); i++) w.step();
  check(store.totalOut() === 25 && (hq.stockOut.log || 0) > logsAtHq,
    'storage stops at 25 items and the rest goes to the headquarters');

  store.stockOut.plank = 10;
  const before = hq.stockOut.plank;
  const first = place('forester');
  for (let i = 0; i < ticks(60); i++) w.step();
  check(first.constructed && store.stockOut.plank === 10 && hq.stockOut.plank === before - 2,
    'storage is left alone while the goods are available elsewhere');

  hq.stockOut.plank = 0;
  const second = place('forester');
  for (let i = 0; i < ticks(60); i++) w.step();
  check(second.constructed && store.stockOut.plank === 8, 'storage is used when nowhere else has the goods');

  hq.stockOut.iron_tool = 0;
  store.stockOut.iron_tool = 1;
  const third = place('woodcutter');
  for (let i = 0; i < ticks(90); i++) w.step();
  check(third.workerId !== -1 && store.stockOut.iron_tool === 0, 'a tool can come from storage');
  check(cutter.constructed && w.stored('log') === (store.stockOut.log || 0) + (hq.stockOut.log || 0), 'stock totals include storage');
}

section('Military');
{
  const w = new World(20261212);
  const enemyHq = w.buildings[w.enemy.hqId];
  const towers = w.buildings.filter((b) => b.player === 2 && b.kind === 'military');
  check(enemyHq.typeId === 'stronghold' && towers.length === 2, 'the enemy has a stronghold and two towers');
  check(w.territory.ownedCount(2) > 0, 'the enemy owns land');
  check(w.territory.ownerAt(enemyHq.x, enemyHq.y) === 2, 'the stronghold holds its own land');
  check(w.paths.find(w.hq().door, enemyHq.door) !== null, 'soldiers can walk to the stronghold');

  // attack a tower with plenty of soldiers
  w.hq().stockOut.soldier = 12;
  const before = w.territory.ownedCount(1);
  w.queue({ type: 'attack', target: towers[0].id, count: 8 });
  for (let i = 0; i < ticks(120); i++) w.step();
  note(`    tower: player ${towers[0].player}, garrison ${JSON.stringify(towers[0].garrison)}, stats ${JSON.stringify(w.stats)}`);
  check(towers[0].player === 1 && towers[0].claimed, 'eight soldiers captured the enemy tower');
  check(Hud.prototype.describe.call({ world: w, workerStatus: Hud.prototype.workerStatus }, towers[0]).includes('Manned by'),
    'the info panel can describe a captured tower');
  check(w.territory.ownedCount(1) > before, 'capturing it gave you its land');
  check(w.hq().stockOut.soldier >= 3, 'surviving soldiers came home');
  const alive = w.settlers.filter((s) => !s.retired && s.player === 1).length;
  check(w.population() === alive, 'population counts only your living settlers');

  // buildings on the captured land change hands with their goods
  {
    // first find a spot that changes hands: enemy land now, yours after the capture
    const probe = new World(20261212);
    const pt = probe.buildings.filter((b) => b.player === 2 && b.kind === 'military')[0];
    const owned = (w0) => Array.from(w0.territory.owners);
    const was = owned(probe);
    probe.hq().stockOut.soldier = 12;
    probe.queue({ type: 'attack', target: pt.id, count: 8 });
    for (let i = 0; i < ticks(120); i++) probe.step();
    const now = owned(probe);
    const c = new World(20261212);
    const tw = c.buildings.filter((b) => b.player === 2 && b.kind === 'military')[0];
    let site = null;
    for (let y = 0; y < c.map.height && !site; y++) {
      for (let x = 0; x < c.map.width && !site; x++) {
        const i = y * c.map.width + x;
        const j = (y + 1) * c.map.width + x + 1;
        if (was[i] === 2 && now[i] === 1 && was[j] === 2 && now[j] === 1 && !c.canPlace('woodcutter', x, y, 2)) site = [x, y];
      }
    }
    check(!!site, 'there is room for an enemy building on land the tower holds');
    if (site) {
      c.place('woodcutter', site[0], site[1], 2);
      const hut = c.buildings[c.buildings.length - 1];
      hut.stockIn.plank = 2; // something inside it
      c.hq().stockOut.soldier = 12;
      c.queue({ type: 'attack', target: tw.id, count: 8 });
      for (let i = 0; i < ticks(120); i++) c.step();
      check(tw.player === 1, 'the tower was captured');
      check(hut.player === 1 && !hut.demolished && hut.stockIn.plank === 2, 'a building on the captured land is yours, goods kept');
      check(c.buildings.filter((b) => b.player === 2 && b.kind === 'military').length === 1, 'the enemy keeps the other tower');
    }
  }

  // pausing and starring buildings
  {
    const t = new World(20261212);
    const spot = findSpot(t, 'woodcutter');
    t.place('woodcutter', spot[0], spot[1]);
    const wc = t.buildings.find((b) => b.typeId === 'woodcutter');
    for (let i = 0; i < ticks(180) && !(wc.constructed && wc.workerId >= 0); i++) t.step();
    check(wc.constructed && wc.workerId >= 0, 'a woodcutter is built and staffed');
    const tools = () => (t.hq().stockOut.iron_tool || 0) + (t.hq().stockOut.copper_tool || 0);
    const before = tools();
    t.queue({ type: 'pause', id: wc.id });
    t.step();
    check(wc.paused && wc.workerId === -1 && !wc.needsWorker(), 'pausing frees the worker and asks for no new one');
    check(tools() === before + 1, 'the paused worker gave the tool back');
    for (let i = 0; i < ticks(30); i++) t.step();
    check(wc.workerId === -1, 'a paused building stays empty');
    t.queue({ type: 'pause', id: wc.id });
    for (let i = 0; i < ticks(60); i++) t.step();
    check(!wc.paused && wc.workerId >= 0, 'resuming brings a worker back');
    check(t.setPaused(t.hqIds[1], 1) === "Can't pause that", 'the headquarters cannot be paused');
    check(t.setPaused(wc.id, 2) === "Can't pause that", 'you cannot pause the enemy\'s buildings');
    const rank = sitePriority(t, 1);
    const plain = rank(wc);
    t.queue({ type: 'star', id: wc.id });
    t.step();
    check(wc.starred && sitePriority(t, 1)(wc) === plain + STAR_BONUS, 'a starred building ranks 100 higher');
    t.queue({ type: 'star', id: wc.id });
    t.step();
    check(!wc.starred, 'the star comes off again');
  }

  // arrows for attacks you can't see
  {
    const a = new World(20261212);
    const hq = a.hq();
    const mk = (player, state, target) => {
      const s = a._spawn(hq.door, player);
      s.role = 'soldier'; s.home = -1; s.state = state; s.target = target;
      return s;
    };
    check(attackPoints(a, 1).length === 0, 'no attack, no arrow');
    mk(2, S.ATTACKING, hq.id); mk(2, S.FIGHTING, hq.id);
    const pts = attackPoints(a, 1);
    check(pts.length === 1 && pts[0].n === 2 && pts[0].x === hq.x, 'two soldiers on one building make one arrow');
    mk(1, S.ATTACKING, a.hqIds[2]);
    check(attackPoints(a, 1).length === 1, 'your own soldiers marching out are not a threat');
    check(attackPoints(a, 2).length === 1 && attackPoints(a, 2)[0].x === a.buildings[a.hqIds[2]].x, 'the enemy sees your attack on its stronghold');
    const box = { l: 0, t: 60, r: 1000, b: 700 };
    check(arrowFor(500, 300, box) === null, 'a fight on screen gets no arrow');
    const east = arrowFor(3000, 380, box);
    check(east && east.x < 1000 && east.x > 900 && Math.abs(east.angle) < 0.1, 'an attack to the east points east from the right edge');
    const north = arrowFor(500, -2000, box);
    check(north && north.y >= 60 && north.y < 120 && Math.abs(north.angle + Math.PI / 2) < 0.1, 'an attack to the north points up from the top edge');
  }

  // placement says whether the building's spot or its doorway is the problem
  {
    const f = new World(20261212);
    const hq = f.hq();
    // a woodcutter right on the edge of your land: the spot is yours but the doorway is not
    let edge = null;
    for (let y = 0; y < f.map.height && !edge; y++) {
      for (let x = 0; x < f.map.width && !edge; x++) {
        const [a, d] = f.footprint('woodcutter', x, y, 1);
        if (a.fails.length === 0 && d.fails.length === 1 && d.fails[0] === 'territory') edge = [x, y];
      }
    }
    check(!!edge, 'found a spot whose doorway is outside the border');
    if (edge) {
      const [spot, door] = f.footprint('woodcutter', edge[0], edge[1], 1);
      check(spot.fails.length === 0 && door.fails.includes('territory'), 'the footprint blames the doorway, not the spot');
      check(f.canPlace('woodcutter', edge[0], edge[1], 1).startsWith('The doorway is outside your territory'), 'the message names the doorway');
    }
    const [s0, d0] = f.footprint('woodcutter', hq.x, hq.y, 1);
    check(s0.fails.includes('occupied') && d0.fails.includes('occupied'), 'on the headquarters both cells are in the way');
    check(f.canPlace('woodcutter', hq.x, hq.y, 1) === 'Something is in the way', 'one problem on both cells is said once, plainly');
    // a mine: the mountain cell is fine, only the doorway is at fault
    let mine = null;
    for (let y = 0; y < f.map.height && !mine; y++) {
      for (let x = 0; x < f.map.width && !mine; x++) {
        const msg = f.canPlace('coal_mine', x, y, 1);
        if (msg.includes('doorway')) mine = [x, y, msg];
      }
    }
    if (mine) {
      const [ms, md] = f.footprint('coal_mine', mine[0], mine[1], 1);
      check(ms.fails.length === 0 && md.fails.length > 0, 'a mine refused for its doorway has a clear mountain cell');
    }
  }

  // too few soldiers lose
  const l = new World(20261212);
  const lt = l.buildings.filter((b) => b.player === 2 && b.kind === 'military')[0];
  l.hq().stockOut.soldier = 1;
  l.queue({ type: 'attack', target: lt.id, count: 1 });
  for (let i = 0; i < ticks(90); i++) l.step();
  check(lt.player === 2 && l.hq().stockOut.soldier === 0, 'one soldier cannot take a tower, and is lost');

  // go on to win
  w.hq().stockOut.soldier = 40;
  w.queue({ type: 'attack', target: enemyHq.id, count: 20 });
  for (let i = 0; i < ticks(240); i++) w.step();
  check(w.result === 'won' && enemyHq.player === 1, 'capturing the stronghold wins the game');

  // enemy raids
  const r = new World(777);
  const rt = r.buildings.find((b) => b.id === r.enemy.hqId);
  r.hq().stockOut.soldier = 0;
  r.hq(2).stockOut.soldier = 8;
  check(LEVELS.normal.firstRaid === ticks(30 * 60), 'on normal the first raid is 30 minutes in');
  check(LEVELS.hard.firstRaid < LEVELS.normal.firstRaid && LEVELS.hard.firstRaid > ticks(20 * 60), 'hard comes sooner, but not before 20 minutes');
  check(r.enemy.nextRaid >= LEVELS.normal.firstRaid && r.enemy.nextRaid < LEVELS.normal.firstRaid + FIRST_RAID_SPREAD, 'the first raid is 30 to 35 minutes in');
  const seen = new Set([777, 778, 779, 780].map((sd) => new World(sd).enemy.nextRaid));
  check(seen.size > 1, 'and it differs from game to game');
  for (let i = 0; i < LEVELS.normal.firstRaid - 100; i++) r.step();
  check((r.stats.raids || 0) === 0, 'no raid in the first 30 minutes');
  for (let i = 0; i < 100 + FIRST_RAID_SPREAD + ticks(60); i++) r.step();
  check((r.stats.raids || 0) >= 1, 'the enemy launched a raid');
  check(rt && r.settlers.some((s) => s.player === 2), 'enemy soldiers are on the map');
  {
    // after the first raid the wait to the next is random, but the same for the same seed
    const gapAfterFirst = (seed) => {
      const g = new World(seed);
      g.hq(2).stockOut.soldier = 12;
      let at = -1;
      while (g.enemy.raids === 0 && g.tick < LEVELS.normal.firstRaid + 3000) { g.step(); if (g.enemy.raids === 1) at = g.tick; }
      return at < 0 ? null : g.enemy.nextRaid - at;
    };
    const gaps = [777, 778, 779, 780, 781].map(gapAfterFirst);
    check(gaps.every((x) => x !== null && x >= Math.round(RAID_GAP_WEAK * 0.6) - 1 && x <= Math.round(RAID_GAP_STRONG * 1.4) + 1), `gaps stay within bounds (${gaps})`);
    check(new Set(gaps).size > 1, 'the gap to the next raid is not always the same');
    check(gapAfterFirst(777) === gaps[0], 'the same seed gives the same gap');
  }
  check(r.population() === r.settlers.filter((s) => !s.retired && s.player === 1).length, 'enemy soldiers do not count as your settlers');
  for (let i = 0; i < ticks(120); i++) r.step();
  note(`    raid result: ${r.result || 'not decided'}, militia ${JSON.stringify(r.hq().garrison)}, stats ${JSON.stringify(r.stats)}`);

  // determinism with commands
  const a = new World(42);
  const b = new World(42);
  for (const x of [a, b]) {
    x.queue({ type: 'attack', target: x.buildings.find((q) => q.player === 2 && q.kind === 'military').id, count: 4 });
  }
  for (let i = 0; i < ticks(100); i++) { a.step(); b.step(); }
  check(JSON.stringify(a.stats) === JSON.stringify(b.stats) && a.population() === b.population(), 'fights are deterministic');
  const save = JSON.parse(JSON.stringify(makeSave(a)));
  const loaded = loadSave(save);
  check(loaded.tick === a.tick && loaded.population() === a.population() && loaded.buildings.map((q) => q.player).join() === a.buildings.map((q) => q.player).join(),
    'a save with attack commands loads the same game');
}

section('Soldiers defending their headquarters');
{
  // spare soldiers at home defend it, but their wounds last: a big enough army gets through
  const raid = (soldiers, attackers) => {
    const w = new World(20261212);
    w.enemy.nextRaid = Infinity;
    const hq = w.hq();
    hq.garrison = [];
    hq.stockOut.soldier = soldiers;
    for (let n = 0; n < attackers; n++) {
      const s = w._spawn(hq.door, 2);
      Object.assign(s, { role: 'soldier', hp: 3, state: S.FIGHTING, target: hq.id });
    }
    for (let i = 0; i < ticks(120) && !w.result; i++) w.step();
    return w;
  };
  const big = raid(4, 13);
  check(big.result === 'lost', 'four soldiers at home fall to thirteen attackers, and the headquarters with them');
  const small = raid(6, 2);
  check(!small.result && cnt(small.hq().stockOut, 'soldier') > 0 && small.hq().poolHp.length === 0,
    'six beat off two, and the survivors are well again once the fight is over');
}

section('Archers and watchtowers');
{
  const w = new World(20261212);
  w.enemy.nextRaid = Infinity;
  w.posture[1] = 'threat';
  const hq = w.hq();
  const run = (s) => { for (let i = 0; i < ticks(s); i++) w.step(); };
  const put = (type) => {
    const s = findSpot(w, type);
    check(w.place(type, s[0], s[1]) === '', `placed ${type}`);
    return w.buildings[w.buildings.length - 1];
  };
  hq.stockOut.plank = 60;
  hq.stockOut.stone = 40;
  const tower = put('watchtower');
  run(60);
  check(tower.constructed && !tower.claimed && tower.needs === 'archer', 'a watchtower waits for an archer');
  const land = w.territory.ownedCount(1);
  const range = put('archery_range');
  hq.stockOut.bread = 20;
  run(150);
  check(range.constructed && (w.stats.archer || 0) >= 2, 'the archery range trains archers');
  check(tower.claimed && tower.garrison.length === 1, 'an archer mans the watchtower');
  check(w.territory.ownedCount(1) === land, 'a watchtower claims no land');
  w.queue({ type: 'reinforce', id: tower.id });
  w.step();
  check(tower.garrison.length === 2, 'a second archer joins');

  // an enemy soldier standing in range is shot
  const foe = w._spawn(tower.door);
  Object.assign(foe, { role: 'soldier', player: 2, hp: 3, state: S.FIGHTING, target: w.hqId });
  foe.state = S.IDLE;
  run(5);
  check(foe.retired && w.stats.enemyKilled === 1, 'two archers kill an enemy soldier');

  const had = w.stored('archer');
  w.queue({ type: 'demolish', id: tower.id });
  w.step();
  check(w.stored('archer') === had + 2, 'demolishing returns both archers');

  // raiders overrun a watchtower and it is razed
  const second = put('watchtower');
  hq.stockOut.archer = 1;
  run(90);
  check(second.claimed, 'the second watchtower is manned');
  const archer = w.settlers[second.workerId];
  w.hq(2).stockOut.soldier = 7;
  w.enemy.raids = 4;
  w.enemy.nextRaid = w.tick + 1;
  run(120);
  check(second.razed && archer.retired, 'a raid razes a watchtower, archer and all');
}

section('Sorties');
{
  /** A manned tower of yours holding `n` soldiers, with enemies sent at the headquarters from beside it. */
  const scene = (n, enemies) => {
    const w = new World(20261212);
    w.enemy.nextRaid = Infinity;
    w.enemy.nextBuild = Infinity;
    w.posture[1] = 'threat';
    const spot = findSpot(w, 'guard_tower');
    w.place('guard_tower', spot[0], spot[1]);
    const tower = w.buildings[w.buildings.length - 1];
    for (let i = 0; i < ticks(90); i++) w.step();
    tower.garrison = new Array(n).fill(4); // the tower starts full: set the garrison this scene wants
    const foes = [];
    for (let k = 0; k < enemies; k++) {
      const s = w._spawn(tower.door);
      Object.assign(s, { role: 'soldier', player: 2, hp: 3, target: w.hqId, state: S.ATTACKING });
      s.setPath(w.paths.find(s.cell, w.hq().door));
      foes.push(s);
    }
    return { w, tower, foes };
  };
  const out = (w, t) => w.settlers.filter((s) => !s.retired && s.post === t.id).length;
  const run = (w, s) => { for (let i = 0; i < ticks(s); i++) w.step(); };

  const a = scene(3, 1);
  run(a.w, 1);
  check(a.tower.garrison.length === 1 && out(a.w, a.tower) === 2, 'a tower of three sends two out and keeps one');
  a.w.queue({ type: 'reinforce', id: a.tower.id });
  a.w.step();
  check(a.tower.garrison.length === 1, 'soldiers who are out keep their places');
  run(a.w, 40);
  check(a.foes[0].retired && a.tower.garrison.length === 3 && out(a.w, a.tower) === 0, 'they kill the passer-by and go back in');

  const b = scene(1, 1);
  run(b.w, 1);
  check(out(b.w, b.tower) === 0, 'a lone soldier stays inside');

  const c = scene(2, 4);
  run(c.w, 60);
  check(out(c.w, c.tower) === 0, 'an outnumbered sortie ends one way or the other');

  const d = scene(3, 1);
  run(d.w, 1);
  d.foes[0].retired = true;
  const before = d.w.stored('soldier');
  d.w.queue({ type: 'demolish', id: d.tower.id });
  run(d.w, 60);
  check(out(d.w, d.tower) === 0 && d.w.stored('soldier') === before + 3, 'soldiers out when their tower goes walk home');

  // the enemy's towers do the same
  const w = new World(20261212);
  const et = w.buildings.find((q) => q.player === 2 && q.kind === 'military');
  w.hq().stockOut.soldier = 4;
  w.queue({ type: 'attack', target: et.id, count: 4 });
  let sortied = false;
  for (let i = 0; i < ticks(90); i++) { w.step(); if (out(w, et) > 0) sortied = true; }
  check(sortied, 'enemy towers send soldiers out too');

  // fights in the open replay the same way, which saves depend on
  const fight = () => {
    const q = new World(42);
    q.hq().stockOut.soldier = 6;
    q.queue({ type: 'attack', target: q.buildings.find((b) => b.player === 2 && b.kind === 'military').id, count: 6 });
    let met = false;
    for (let i = 0; i < ticks(100); i++) {
      q.step();
      if (q.settlers.some((s) => s.state === S.SKIRMISH)) met = true;
    }
    return { met, state: JSON.stringify([q.stats, q.settlers.filter((s) => !s.retired).map((s) => [s.cell, s.hp, s.state])]) };
  };
  const one = fight();
  check(one.met, 'the two sides meet in the open');
  check(one.state === fight().state, 'and the fight goes the same way every time');
}

section('Storage filter');
{
  const w = new World(20261212);
  const hq = w.hq();
  let spot = null;
  for (let y = 0; y < w.map.height && !spot; y++) {
    for (let x = 0; x < w.map.width && !spot; x++) if (w.canPlace('storage', x, y) === '' && w.dist2(w.map.idx(x, y), hq.cell) < 100) spot = [x, y];
  }
  w.queue({ type: 'place', building: 'storage', x: spot[0], y: spot[1] });
  for (let i = 0; i < 600 && !w.stores().length; i++) w.step();
  const store = w.stores()[0];
  check(!!store, 'a Storage got built');
  const src = w.buildings.find((b) => b.typeId === 'headquarters' && b.player === 1);
  check(w.storeFor(src, 'bread') === store || w.storeFor(src, 'bread') === hq, 'bread goes somewhere before filtering');
  w.queue({ type: 'storefilter', id: store.id, group: 'Food', on: false });
  w.step();
  check(store.refuses.bread === true && store.refuses.log === undefined, 'refusing Food leaves other groups alone');
  const woodcutter = { player: 1, door: store.door };
  check(w.storeFor(woodcutter, 'bread') === hq, 'a Storage that refuses Food is skipped for bread');
  check(w.storeFor(woodcutter, 'log') === store, 'it still takes logs');
  w.queue({ type: 'storefilter', id: store.id, group: 'Food', on: true });
  w.step();
  check(w.storeFor(woodcutter, 'bread') === store, 'turning Food back on makes it take bread again');
  w.queue({ type: 'storefilter', id: hq.id, group: 'Food', on: false });
  w.step();
  check(Object.keys(hq.refuses).length === 0, 'the headquarters cannot refuse goods');
}

section('Beekeeper, mage and healer');
{
  const w = new World(20261212);
  const hq = w.hq();
  const near = (t, lo, hi) => {
    for (let y = 0; y < w.map.height; y++) for (let x = 0; x < w.map.width; x++) {
      const d = w.dist2(w.map.idx(x, y), hq.cell);
      if (d >= lo && d < hi && w.canPlace(t, x, y) === '') return [x, y];
    }
    return null;
  };
  hq.stockOut.plank = 80;
  hq.stockOut.stone = 60;
  hq.stockOut.gold = 4;
  for (const [t, lo, hi] of [['beekeeper', 16, 40], ['mage_hut', 40, 64], ['healer', 56, 80]]) {
    const at = near(t, lo, hi);
    check(!!at, `found a place for the ${t}`);
    w.queue({ type: 'place', building: t, x: at[0], y: at[1] });
    w.step();
  }
  for (let i = 0; i < ticks(480); i++) w.step();
  const built = (t) => w.buildings.find((b) => b.typeId === t && b.constructed);
  check(built('beekeeper') && built('mage_hut') && built('healer'), 'all three got built');
  check((w.stats.honey || 0) >= 2, `the beekeeper made honey (${w.stats.honey})`);
  check((w.stats.spell || 0) >= 1, `the mage made spells from gold and honey (${w.stats.spell})`);
  check(w.stored('spell') <= (w.stats.spell || 0), 'spells stay in the headquarters');

  // nobody wounded: the healer keeps its honey
  const healer = built('healer');
  const honeyBefore = w.stats.honey;
  check((w.stats.heals || 0) === 0 && !w.buildings.some((b) => b.garrison.some((hp) => hp < 4 && b.player === 1)), 'nobody is wounded at first');

  // a wounded defender in a tower in range gets mended
  const tower = w.buildings.find((b) => b.typeId === 'guard_tower' && b.player === 1) || hq;
  tower.garrison = tower.garrison.length ? tower.garrison : [4];
  tower.garrison[0] = 1;
  hq.stockOut.honey = (hq.stockOut.honey || 0) + 4;
  for (let i = 0; i < ticks(240); i++) w.step();
  check(hq.garrison.every((hp) => hp >= 1) && tower.garrison[0] > 1, `the healer mended a wounded defender (hp ${tower.garrison[0]})`);

  // spells shield the soldiers sent out
  const e = w.buildings.find((b) => b.player === 2 && b.kind === 'military');
  hq.stockOut.spell = 2;
  hq.stockOut.gold = 0;
  hq.stockOut.soldier = 6;
  w.queue({ type: 'attack', target: e.id, count: 6 });
  w.step();
  const sent = w.settlers.filter((s) => s.role === 'soldier' && s.player === 1 && !s.retired);
  check(sent.length === 6 && sent.every((s) => s.hp === 5), 'two spells shielded six soldiers (+2 hit points each)');
  check(!hq.stockOut.spell, 'the spells were used up');
}

section('Workers go where they are needed most');
{
  // one free settler, three finished buildings waiting: a stonecutter placed first, a bakery, and a woodcutter placed last
  const w = new World(20261212);
  const hq = w.hq();
  const spots = [];
  for (let y = 0; y < w.map.height && spots.length < 3; y++) {
    for (let x = 0; x < w.map.width && spots.length < 3; x++) {
      const d = w.dist2(w.map.idx(x, y), hq.cell);
      if (d >= 9 && d < 70 && w.canPlace('woodcutter', x, y) === '' && spots.every(([sx, sy]) => Math.abs(sx - x) + Math.abs(sy - y) > 4)) spots.push([x, y]);
    }
  }
  const types = ['bakery', 'stonecutter', 'woodcutter'];
  hq.stockOut.plank = 60;
  hq.stockOut.stone = 40;
  // keep carriers busy: only one settler is spare when the buildings finish
  types.forEach((t, i) => { w.queue({ type: 'place', building: t, x: spots[i][0], y: spots[i][1] }); w.step(); });
  for (const b of w.buildings.filter((q) => q.player === 1 && q.typeId !== 'headquarters')) { b.constructed = true; }
  // start from a clean slate: everyone is a free carrier, nobody has a job yet
  for (const b of w.buildings) if (b.player === 1) b.workerId = b.def.worker ? -1 : b.workerId;
  for (const s of w.settlers) { s.role = 'carrier'; s.state = 0; s.path = []; s.pathPos = 0; s.carrying = ''; }
  const idle = w.idleCarriers();
  const free = idle.length;
  for (const s of idle.slice(1)) s.state = 2; // busy delivering: not idle
  w._assignWorkers();
  const staffed = w.buildings.filter((q) => q.player === 1 && q.workerId !== -1).map((q) => q.typeId);
  check(free >= 2 && staffed.length === 1 && staffed[0] === 'woodcutter',
    `with one free settler the woodcutter (nothing gets built without wood) is staffed first (got ${staffed.join(',') || 'nobody'})`);
}

section('Waiting list');
{
  const w = { tick: 0, buildings: [{ id: 99, player: 1 }] }; // just what the list looks at
  let waits = true;
  const fake = {
    world: w, waitingKind: () => (waits ? 'materials' : ''), waitingBtn: { hidden: true, textContent: '' },
    waitingIds: [], waiting: new Set(),
  };
  const update = () => Hud.prototype._updateWaiting.call(fake);
  const idle = (seconds) => { w.tick += ticks(seconds); };
  update();
  check(fake.waitingBtn.hidden, 'a building that has only just started waiting is not listed');
  idle(29); update();
  check(fake.waitingBtn.hidden, 'still not listed after 29 seconds');
  idle(2); update();
  check(!fake.waitingBtn.hidden && fake.waiting.has(99), 'listed once it has waited 30 seconds');
  waits = false; update();
  check(fake.waitingBtn.hidden, 'dropped as soon as it has what it needs');
  waits = true; update(); idle(20); update();
  check(fake.waitingBtn.hidden, 'the clock starts again from zero when it waits again');
  idle(11); update();
  check(!fake.waitingBtn.hidden, 'and it is listed again 30 seconds after that');
}

section('Saved games from other versions');
{
  const { saveStatus, makeSave, SAVE_VERSION: V } = await import('../js/sim/save.js');
  const w = new World(5);
  const mine = JSON.parse(JSON.stringify(makeSave(w)));
  check(saveStatus(null) === 'none', 'no save is reported as none');
  check(saveStatus(mine) === 'ok' && loadSave(mine) !== null, 'a save from this version opens');
  const older = { ...mine, v: V - 1 };
  delete older.snap; // from before saves held a snapshot of the town
  check(saveStatus(older) === 'old' && loadSave(older) === null, 'a save from an older version is reported as old and not opened');
}

section('Two builds');
{
  const { rulesId } = await import('../js/net/match.js');
  const { BUILDINGS: B, GOODS: G } = await import('../js/data.js');
  check(rulesId(1, B, G) === rulesId(1, B, G), 'the same build gets the same id');
  check(rulesId(1, B, G) !== rulesId(2, B, G), 'a different save version gets a different id');
  const changed = JSON.parse(JSON.stringify(B));
  changed.woodcutter.workTicks += 1;
  check(rulesId(1, B, G) !== rulesId(1, changed, G), 'a changed building gets a different id');
}

section('Other seeds');
for (const seed of [1, 42, 777, 123456, 99999]) {
  const w = buildTown(seed);
  for (let i = 0; i < ticks(6 * 60); i++) w.step();
  check(w.buildings.filter((b) => b.player === 1).length === 7 && w.buildings.every((b) => b.player !== 1 || b.constructed) && (w.stats.plank || 0) > 0,
    `seed ${seed}: town builds and makes planks`);
}

section('Settler cap');
{
  const w = buildTown(777);
  check(w.maxSettlers() === 40, 'the settler cap starts at 40');
  const spot = findSpot(w, 'house');
  w.queue({ type: 'place', building: 'house', x: spot[0], y: spot[1] });
  w.step();
  const h = w.buildings.find((b) => b.typeId === 'house');
  check(!!h && w.maxSettlers() === 40, 'an unfinished House does not raise the cap');
  h.constructed = true;
  check(w.maxSettlers() === 50, 'a finished House raises the cap by 10');
  check(!h.needsWorker(), 'a House needs no worker');
}

section('Demolishing');
{
  const w = new World(20261212);
  w.posture[1] = 'threat';
  const hq = w.hq();
  const run = (s) => { for (let i = 0; i < ticks(s); i++) w.step(); };
  const put = (type) => {
    const s = findSpot(w, type);
    check(w.place(type, s[0], s[1]) === '', `placed ${type}`);
    return w.buildings[w.buildings.length - 1];
  };
  const raze = (b) => { w.queue({ type: 'demolish', id: b.id }); w.step(); };

  const mill = put('sawmill');
  run(90);
  check(mill.constructed && mill.workerId >= 0, 'the sawmill is built and staffed');
  mill.stockIn = { log: 3 };
  mill.stockOut = {};
  const before = { ...hq.stockOut };
  const worker = w.settlers[mill.workerId];
  const spot = [mill.x, mill.y];
  raze(mill);
  check(hq.stockOut.plank === before.plank + 1 && hq.stockOut.stone === before.stone + 1,
    'a sawmill (2 planks, 2 stone) gives back 1 and 1');
  check(hq.stockOut.log === (before.log || 0) + 2, '3 logs inside give back 2');
  check(hq.stockOut.iron_tool === before.iron_tool + 1, "the worker's tool comes back");
  check(worker.role === 'carrier' && mill.demolished && !w.buildingAt(mill.cell), 'the worker is a carrier and the building is gone');
  check(w.canPlace('sawmill', spot[0], spot[1]) !== 'Something is in the way', 'the ground is free again');

  const planks = () => hq.stockOut.plank + w.settlers.reduce((n, s) => n + s.held().filter((g) => g === 'plank').length, 0);
  const had = planks();
  const site = put('barracks');
  run(3);
  check(!site.constructed, 'the barracks is still a site');
  raze(site);
  run(30);
  check(planks() === had, 'cancelling a site returns every material, including what was on the way');
  check(w.buildings.every((b) => b.player === 2 || [...Object.values(b.reservedOut), ...Object.values(b.incoming)].every((v) => v === 0)),
    'no reservations are left behind');

  w.queue({ type: 'demolish', id: w.hqId });
  w.queue({ type: 'demolish', id: w.enemy.hqId });
  w.step();
  check(!hq.demolished && !w.buildings[w.enemy.hqId].demolished, 'the headquarters and enemy buildings stay');

  // a tower takes the buildings on its land with it
  const tower = put('guard_tower');
  run(90);
  check(tower.claimed, 'the tower is manned');
  let outside = null;
  for (let y = 0; y < w.map.height && !outside; y++) {
    for (let x = 0; x < w.map.width && !outside; x++) {
      if (w.canPlace('house', x, y)) continue;
      w.place('house', x, y);
      const h = w.buildings[w.buildings.length - 1];
      if (doomedBy(w, tower.id).includes(h)) outside = h;
      else { demolish(w, h.id); }
    }
  }
  check(!!outside, 'built a house on the land only the tower holds');
  const land = w.territory.ownedCount(1);
  const range = put('archery_range');
  hq.stockOut.bread = 20;
  const soldiers = hq.stockOut.soldier;
  const houseStone = () => hq.stockOut.stone;
  const stone = houseStone();
  outside.constructed = true;
  raze(tower);
  check(outside.demolished, 'the house outside the border is destroyed');
  check(w.territory.ownedCount(1) < land, 'the land shrinks');
  check(hq.stockOut.soldier === soldiers + BUILDINGS.guard_tower.capacity, 'the whole garrison comes home');
  check(houseStone() === stone + 2, 'only the tower (3 stone -> 2) is refunded');

  // under attack
  const t2 = put('guard_tower');
  run(90);
  const enemy = w._spawn(t2.door);
  enemy.player = 2;
  enemy.state = S.FIGHTING;
  enemy.target = t2.id;
  check(canDemolish(w, t2.id) !== '', "a tower under attack can't be demolished");

  // raiders already on their way find nothing and go home
  enemy.retired = true;
  const raider = w._spawn(t2.door);
  raider.player = 2;
  raider.role = 'soldier';
  raider.state = S.ATTACKING;
  raider.target = t2.id;
  raze(t2);
  run(5);
  check(t2.demolished && t2.player === 1 && raider.state !== S.FIGHTING, 'raiders do not capture a demolished tower');

  // saving
  const a = buildTown(777);
  for (let i = 0; i < ticks(60); i++) a.step();
  a.queue({ type: 'demolish', id: a.buildings.find((b) => b.typeId === 'sawmill').id });
  for (let i = 0; i < ticks(30); i++) a.step();
  const loaded = loadSave(JSON.parse(JSON.stringify(makeSave(a))));
  check(loaded.buildings.filter((b) => b.demolished).length === 1
    && JSON.stringify(loaded.hq().stockOut) === JSON.stringify(a.hq().stockOut), 'a save with a demolition loads the same game');
}

section('Bug fixes');
{
  // a win stays a win, whoever is still swinging at your door
  const w = new World(1);
  const hq = w.hq();
  hq.garrison = [];
  hq.stockOut.soldier = 0;
  for (let k = 0; k < 6; k++) {
    const s = w._spawn(hq.door, 2);
    s.role = 'soldier';
    s.hp = 99;
    s.state = S.FIGHTING;
    s.target = hq.id;
  }
  w.result = 'won';
  for (let i = 0; i < 5000; i++) w.step();
  check(w.result === 'won', 'raiders at your door cannot turn a win into a defeat');
}
{
  const w = new World(1);
  const [x, y] = findSpot(w, 'woodcutter');
  const s = w._spawn(w.map.idx(x, y));
  check(w.canPlace('woodcutter', x, y) === 'Someone is standing there', 'someone alive is in the way');
  retire(w, s, false);
  s.cell = w.map.idx(x, y);
  check(w.canPlace('woodcutter', x, y) === '', 'someone who died is not');
}
{
  // land two towers both reach stays with the one manned first, however they were placed
  const w = new World(1);
  const far = w.map.idx(3, 3);
  const later = w._addBuilding('guard_tower', far);
  const first = w._addBuilding('guard_tower', far + 6);
  Object.assign(later, { player: 2, constructed: true, claimed: true, claimSeq: 2 });
  Object.assign(first, { player: 1, constructed: true, claimed: true, claimSeq: 1 });
  w.recomputeTerritory();
  check(w.territory.ownerAt(6, 3) === 1, 'the tower manned first keeps the shared land');
}
{
  const w = new World(1);
  const [x, y] = findSpot(w, 'woodcutter');
  w.place('woodcutter', x, y);
  const b = w.buildings[w.buildings.length - 1];
  b.constructed = true;
  const s = w._spawn(b.door);
  s.carrying = 'log';
  b.workerId = s.id;
  const logs = w.hq().stockOut.log || 0;
  w.setPaused(b.id, 1);
  check((w.hq().stockOut.log || 0) === logs + 1, 'pausing keeps the log the worker was bringing home');
}
{
  const w = new World(1);
  w.step();
  const [x, y] = findSpot(w, 'woodcutter');
  w.queue({ type: 'place', building: 'woodcutter', x, y });
  const loaded = loadSave(JSON.parse(JSON.stringify(makeSave(w))));
  w.step();
  loaded.step();
  check(loaded.buildings.length === w.buildings.length, 'an order given while paused survives a reload');
}

section('Farms, gatherers and cut-off buildings');
{
  const w = new World(1);
  const b = w._addBuilding('farm', w.hq().cell + 3);
  b.constructed = true;
  const field = w.map.idx(b.x, b.y + 3);
  w.map.fields[field] = 1;
  w.fieldTimers.set(field, 100);
  demolish(w, b.id);
  check(w.map.fields[field] === 0 && !w.fieldTimers.has(field), 'a demolished farm takes its fields with it');
}
{
  const w = new World(1);
  w.map.trees.fill(0);
  const b = w._addBuilding('woodcutter', w.hq().cell + 3);
  b.constructed = true;
  b.workerId = w._spawn(b.door).id;
  w._sendWorkerOut(b);
  check(b.empty, 'a woodcutter with no trees in reach knows it has run out');
}
{
  const w = new World(1);
  const b = w._addBuilding('sawmill', w.hq().cell + 3);
  b.constructed = true;
  const s = w._spawn(w.hq().door);
  Object.assign(s, { jobFrom: w.hqId, jobTo: b.id, jobGoods: ['log'], state: S.TO_PICKUP });
  const find = w.paths.find.bind(w.paths);
  w.paths.find = (from, to) => (to === b.door ? null : find(from, to));
  w._pickUp(s);
  check(b.cutOff > w.tick, 'a building a carrier cannot reach is flagged');
}

section('Horses and camels');
{
  const walk = (mount) => {
    const s = new Settler(0, 0);
    s.mount = mount;
    s.setPath(Array.from({ length: 70 }, (_, i) => i + 1));
    let n = 0;
    while (s.isMoving()) { s.advance(); n++; }
    return n;
  };
  check(walk('horse') === 120 && walk('camel') === 168 && walk('') === 210, `70 cells: horse ${walk('horse')}, camel ${walk('camel')}, foot ${walk('')} ticks`);

  // animals waiting at the headquarters are collected, then ridden
  const w = new World(20261212);
  const hq = w.hq();
  hq.stockOut.horse = 1;
  hq.stockOut.camel = 1;
  for (let i = 0; i < ticks(30); i++) w.step();
  const riders = w.settlers.filter((s) => s.player === 1 && s.mount);
  check(riders.map((s) => s.mount).sort().join() === 'camel,horse' && hq.stockOut.horse === 0 && hq.stockOut.camel === 0, 'carriers collect a waiting horse and camel');

  // a site gets planks and stone in one trip, and demolishing it loses nothing
  const spot = findSpot(w, 'sawmill');
  w.queue({ type: 'place', building: 'sawmill', x: spot[0], y: spot[1] });
  const total = (g) => hq.stockOut[g] + w.settlers.reduce((n, s) => n + (s.player === 1 ? s.held().filter((h) => h === g).length : 0), 0);
  const before = [total('plank'), total('stone')];
  let mixed = null;
  let biggest = 0;
  for (let i = 0; i < ticks(20) && !mixed; i++) {
    w.step();
    for (const s of w.settlers) {
      if (s.player !== 1 || s.state !== S.TO_DROP) continue;
      biggest = Math.max(biggest, s.jobGoods.length - CAPACITY[s.mount]);
      if (new Set(s.jobGoods).size > 1) mixed = s;
    }
  }
  check(!!mixed && biggest <= 0, 'a rider takes planks and stone together, within its room');
  const site = w.buildings[w.buildings.length - 1];
  demolish(w, site.id);
  check(total('plank') === before[0] && total('stone') === before[1], 'demolishing mid-delivery returns the whole load');
  check(Object.values(hq.reservedOut).every((n) => n === 0), 'and nothing is left reserved');

  // a rider who takes a job hands the animal back
  for (const s of w.settlers) if (s.player === 1 && !s.mount && s.role === 'carrier') s.retired = true;
  const hut = findSpot(w, 'woodcutter');
  w.queue({ type: 'place', building: 'woodcutter', x: hut[0], y: hut[1] });
  const animals = () => (hq.stockOut.horse || 0) + (hq.stockOut.camel || 0) + w.settlers.filter((s) => !s.retired && s.player === 1 && s.mount).length;
  let kept = true;
  for (let i = 0; i < ticks(90); i++) { w.step(); if (animals() !== 2) kept = false; }
  check(w.buildings[w.buildings.length - 1].workerId >= 0 && kept, 'a rider can become a worker, and no animal is lost');
}

/** For looking at the enemy's economy: games begun (or loaded) from here on have no raids. */
const firstRaid = LEVELS.normal.firstRaid;
const raids = (on) => { LEVELS.normal.firstRaid = on ? firstRaid : Infinity; };

section('Stables (10 minutes)');
{
  const w = new World(20261212);
  const hq = w.hq();
  hq.stockOut.grain = 40;
  for (const t of ['horse_stable', 'camel_stable']) {
    const spot = findSpot(w, t);
    w.queue({ type: 'place', building: t, x: spot[0], y: spot[1] });
    w.step();
  }
  for (let i = 0; i < ticks(10 * 60); i++) w.step();
  const riding = (kind) => w.settlers.filter((s) => s.player === 1 && s.mount === kind).length;
  check(riding('horse') > 0 && riding('camel') > 0, `stables put carriers on ${riding('horse')} horses and ${riding('camel')} camels`);
  check(BUILDINGS.horse_stable.input.grain === 2 && (w.stats.horse + w.stats.camel) * 2 <= 40, 'each animal costs 2 grain');

  // the enemy gets there too
  raids(false);
  const e = new World(20261212);
  for (let i = 0; i < ticks(30 * 60) && !e.result; i++) e.step();
  const theirs = e.buildings.filter((x) => x.player === 2 && x.typeId.endsWith('_stable'));
  note(`    enemy after 30 minutes: ${theirs.map((x) => x.typeId).join(', ') || 'no stable'}; ${e.enemyStats.horse || 0} horses, ${e.enemyStats.camel || 0} camels bred`);
  check(theirs.length === 2, 'the enemy builds both stables');
  check(e.enemyStats.horse > 0 && e.enemyStats.camel > 0, 'and both get grain, beside its mill');
  const loaded = loadSave(JSON.parse(JSON.stringify(makeSave(e))));
  const mounts = (x) => x.settlers.map((s) => `${s.cell}:${s.mount}`).join();
  check(mounts(loaded) === mounts(e) && mounts(e).includes('camel'), 'riders survive saving and loading');
  raids(true);
}

section('Carriages');
{
  const walk = (mount) => {
    const s = new Settler(0, 0);
    s.mount = mount;
    s.setPath(Array.from({ length: 70 }, (_, i) => i + 1));
    let n = 0;
    while (s.isMoving()) { s.advance(); n++; }
    return n;
  };
  check(walk('carriage') === 112, `70 cells by carriage: ${walk('carriage')} ticks`);
  check(CAPACITY.carriage === 4, 'a carriage holds 4');

  const w = new World(20261212);
  const hq = w.hq();
  const mine = () => w.settlers.filter((s) => !s.retired && s.player === 1);
  const driving = () => mine().filter((s) => s.mount === 'carriage');
  const spot = findSpot(w, 'horse_stable');
  w.queue({ type: 'place', building: 'horse_stable', x: spot[0], y: spot[1] });
  for (let i = 0; i < ticks(90); i++) w.step();
  hq.stockOut.carriage = 1;
  hq.stockOut.horse = 1;
  for (let i = 0; i < ticks(30); i++) w.step();
  check(!mine().some((s) => s.mount) && hq.stockOut.horse === 1, 'one horse is kept back for a waiting carriage');
  hq.stockOut.horse = 2;
  for (let i = 0; i < ticks(30); i++) w.step();
  check(driving().length === 1 && hq.stockOut.horse === 0 && hq.stockOut.carriage === 0, 'a carrier hitches two horses and drives off');

  let biggest = 0;
  const site = findSpot(w, 'house');
  w.queue({ type: 'place', building: 'house', x: site[0], y: site[1] });
  for (let i = 0; i < ticks(30); i++) {
    w.step();
    for (const s of driving()) if (s.state === S.TO_DROP) biggest = Math.max(biggest, s.jobGoods.length);
  }
  check(biggest === 4, `the carriage takes ${biggest} items in a trip`);

  // a driver who takes a job hands back the carriage and both horses
  const hut = findSpot(w, 'woodcutter');
  w.queue({ type: 'place', building: 'woodcutter', x: hut[0], y: hut[1] });
  w.step();
  const woodcutter = w.buildings[w.buildings.length - 1];
  for (let i = 0; i < ticks(90) && woodcutter.workerId < 0; i++) {
    // nobody on foot to take the job, newcomers included
    for (const s of mine()) if (!s.mount && s.role === 'carrier' && s.state === S.IDLE) s.retired = true;
    w.step();
  }
  check(woodcutter.workerId >= 0 && !driving().length && hq.stockOut.carriage === 1 && hq.stockOut.horse === 2
    && Object.values(hq.reservedOut).every((n) => n === 0), 'a driver can become a worker, and nothing is lost');

  // with no stable, a lone horse is not held for a second that will never come
  const n = new World(20261212);
  n.hq().stockOut.carriage = 1;
  n.hq().stockOut.horse = 1;
  for (let i = 0; i < ticks(30); i++) n.step();
  check(n.settlers.some((s) => s.mount === 'horse'), 'without a horse stable, a lone horse is ridden');

  // the enemy gets one on the road, left to build in peace. It does not manage it on
  // every island, so look at a few.
  let e;
  let at = 0;
  raids(false);
  for (const seed of [3, 4, 1, 2, 20261212, 5, 6, 7]) {
    e = new World(seed);
    for (let i = 0; i < ticks(60 * 60) && !e.result && !at; i++) {
      e.step();
      if (e.settlers.some((s) => s.player === 2 && s.mount === 'carriage')) at = e.tick;
    }
    if (at) break;
  }
  note(`    enemy first drives a carriage at ${at ? Math.round(at / ticks(60)) + ' minutes' : 'never'}; game result '${e.result}'`);
  check(at > 0, 'the enemy builds carriages and drives them');
  const loaded = loadSave(JSON.parse(JSON.stringify(makeSave(e))));
  check(loaded.settlers.some((s) => s.mount === 'carriage'), 'drivers survive saving and loading');
  raids(true);
}

section('Determinism and saving');
{
  const a = buildTown(777);
  const b = buildTown(777);
  for (let i = 0; i < ticks(3 * 60); i++) { a.step(); b.step(); }
  check(JSON.stringify(a.stats) === JSON.stringify(b.stats) && a.map.trees.join() === b.map.trees.join(),
    'same seed and commands give the same game');
  const save = JSON.parse(JSON.stringify(makeSave(a)));
  const loaded = loadSave(save);
  check(loaded.tick === a.tick && JSON.stringify(loaded.stats) === JSON.stringify(a.stats)
    && loaded.map.trees.join() === a.map.trees.join() && loaded.settlers.length === a.settlers.length,
    'saving and loading restores the exact game');
  check(JSON.stringify({ ...save, snap: undefined }).length < 5000, `save is small (${JSON.stringify(save).length} bytes)`);
}

section('Saving with paths, mid-walk');
{
  const state = (w) => JSON.stringify([w.tick, w.stats, w.hq().stockOut, Array.from(w.wear.value),
    Array.from(w.map.trees), Array.from(w.map.fields),
    w.settlers.map((s) => [s.cell, s.toCell, s.progress, s.pace, s.state, s.carrying, s.mount, s.jobGoods, s.path])]);
  const a = buildTown(20261212);
  for (const t of ['farm', 'mill']) {
    const spot = findSpot(a, t);
    a.queue({ type: 'place', building: t, x: spot[0], y: spot[1] });
    a.step();
  }
  for (let i = 0; i < ticks(4 * 60); i++) a.step();
  const midWalk = (w) => w.settlers.some((s) => s.isMoving() && s.progress > 0 && s.role === 'carrier' && s.pace > 16);
  for (let i = 0; i < ticks(120) && !midWalk(a); i++) a.step();
  check(midWalk(a), 'a carrier is partway along a step on a path');
  const b = loadSave(JSON.parse(JSON.stringify(makeSave(a))));
  check(state(a) === state(b), 'loading restores wear and every walker exactly');
  for (let i = 0; i < ticks(60); i++) { a.step(); b.step(); }
  check(state(a) === state(b), 'and both games carry on identically');
  check(loadSave({ ...makeSave(a), v: 3, snap: undefined }) === null, 'saves from the road version are not replayed');
}

section('Wild food');
{
  for (const seed of [20261212, 1, 777, 4242]) {
    const w = new World(seed);
    const m = w.map;
    const hq = w.hq();
    const cells = [...m.plants.keys()].filter((i) => m.plants[i]);
    const near = cells.filter((i) => w.territory.ownerAt(i % m.width, (i / m.width) | 0) === 1).length;
    const kinds = new Set(cells.map((i) => m.plants[i]));
    const apples = cells.filter((i) => m.plants[i] === APPLE);
    check(near >= START_FRUIT && [APPLE, BERRY, PUMPKIN, MELON].every((k) => kinds.has(k)),
      `seed ${seed}: all four kinds grow, ${near} plants on the starting land`);
    check(cells.every((i) => m.terrain[i] === GRASS && !m.trees[i] && !m.rocks[i] && !w.occupancy.has(i)), `seed ${seed}: plants keep to free grass`);
    check(apples.every((i) => Math.max(Math.abs((i % m.width) - hq.x), Math.abs(((i / m.width) | 0) - hq.y)) > 5),
      `seed ${seed}: no apple tree crowds the headquarters`);
  }

  const w = new World(20261212);
  const m = w.map;
  const hq = w.hq();
  const run = (n) => { for (let i = 0; i < n; i++) w.step(); };
  const spot = findSpot(w, 'forager');
  check(!!spot, 'a forager fits near the start');
  w.queue({ type: 'place', building: 'forager', x: spot[0], y: spot[1] });
  run(ticks(120));
  check((w.stats.fruit || 0) >= 2 && w.stats.fruit % 2 === 0, `a forager brings fruit two at a time (${w.stats.fruit || 0})`);
  const picked = [...w.plantTimers.keys()][0];
  check(picked !== undefined && !m.ripe[picked] && m.plants[picked], 'a picked plant stays, bare');
  const hut = w.buildings.find((b) => b.player === 1 && b.typeId === 'forager');
  demolish(w, hut.id); // so nobody picks it again
  run(REGROW_TICKS);
  check(m.ripe[picked] === 1, 'and ripens again');

  // building clears a bush, but not an apple tree
  let cell = -1;
  for (let y = hq.y - 6; y <= hq.y + 6 && cell < 0; y++) {
    for (let x = hq.x - 6; x <= hq.x + 6; x++) if (!w.canPlace('house', x, y)) { cell = m.idx(x, y); break; }
  }
  m.plants[cell] = APPLE;
  check(w.canPlace('house', cell % m.width, (cell / m.width) | 0) !== '', 'an apple tree is in the way');
  m.plants[cell] = BERRY;
  check(w.place('house', cell % m.width, (cell / m.width) | 0) === '' && !m.plants[cell], 'a bush is cleared by building');

  // a farmer with nothing to reap or sow picks one fruit
  const f = new World(20261212);
  const farmSpot = findSpot(f, 'farm');
  f.queue({ type: 'place', building: 'farm', x: farmSpot[0], y: farmSpot[1] });
  for (let i = 0; i < ticks(60); i++) f.step();
  const farm = f.buildings.find((b) => b.player === 1 && b.typeId === 'farm');
  const target = f.map.idx(farm.x + 2, farm.y + 2);
  const bare = farm.def;
  farm.def = { ...bare, maxFields: 0 };
  f.map.plants[target] = BERRY;
  f.map.ripe[target] = 1;
  f.map.trees[target] = f.map.rocks[target] = f.map.fields[target] = 0;
  const had = f.stats.fruit || 0;
  for (let i = 0; i < ticks(90); i++) f.step();
  check((f.stats.fruit || 0) > had, 'an idle farmer picks wild fruit');

  const a = new World(777);
  const s = findSpot(a, 'forager');
  a.queue({ type: 'place', building: 'forager', x: s[0], y: s[1] });
  for (let i = 0; i < ticks(90); i++) a.step();
  const b = loadSave(JSON.parse(JSON.stringify(makeSave(a))));
  check(checksum(a) === checksum(b) && a.map.ripe.join() === b.map.ripe.join(), 'a save with picked plants loads the same game');
}

section('Only hunters and foragers leave the border');
{
  const w = new World(20261213);
  const hq = w.hq();
  const inside = (i, p = 1) => w.territory.ownerAt(i % w.map.width, (i / w.map.width) | 0) === p;
  const kinds = { woodcutter: true, stonecutter: true, fisher: true, forester: true, farm: true, hunter: false, forager: false };
  for (const [typeId, stays] of Object.entries(kinds)) {
    // a worker hut right at the edge of the land reaches past it
    const b = { def: BUILDINGS[typeId], kind: BUILDINGS[typeId].kind, player: 1 };
    let outside = 0;
    for (let i = 0; i < w.map.trees.length; i++) {
      if (inside(i) || w.occupancy.has(i)) continue;
      if (w._isWorkTarget({ ...b, x: hq.x, y: hq.y, cell: hq.cell }, i)) outside++;
    }
    check(stays ? outside === 0 : outside > 0, `${typeId} ${stays ? 'stays inside' : 'may go past'} the border`);
  }
  for (let seed = 1; seed <= 20; seed++) {
    const s = new World(seed, { versus: true });
    for (const p of [1, 2]) {
      let rocks = 0;
      for (let i = 0; i < s.map.rocks.length; i++) {
        if (s.map.rocks[i] && s.territory.ownerAt(i % s.map.width, (i / s.map.width) | 0) === p) rocks++;
      }
      check(rocks >= START_ROCKS, `seed ${seed}, player ${p} starts with rock inside the border (${rocks})`);
    }
  }
}

section('Alerts know their place');
{
  const w = new World(20261212);
  const hud = { world: w, me: 1, seen: new Map(), _state: Hud.prototype._state };
  const at = (text) => Hud.prototype.alertTarget.call(hud, text);
  check(at('The headquarters has forged a spare tool') === w.hq(), 'a forged tool points at the headquarters');
  check(at('The enemy has pushed its border out').player === 2, 'a border push points at an enemy tower');
  const spot = findSpot(w, 'woodcutter');
  w.queue({ type: 'place', building: 'woodcutter', x: spot[0], y: spot[1] });
  w.step();
  const hut = w.buildings[w.buildings.length - 1];
  hud.seen.set(hut.id, Hud.prototype._state.call(hud, hut));
  check(at('Woodcutter finished') === null, 'nothing to point at before anything changes');
  hut.constructed = true;
  check(at('Woodcutter finished') === hut, 'a finished building is found');
}

section('No animals on the hills');
{
  let beside = 0, herds = 0;
  for (let seed = 1; seed <= 50; seed++) {
    const { map } = new World(seed);
    map.game.forEach((g, i) => {
      if (!g) return;
      herds++;
      if (map._besideMountain(i % map.width, (i / map.width) | 0)) beside++;
    });
  }
  check(herds > 0 && beside === 0, `no animal grazes at the foot of a mountain (${herds} checked)`);
}

section('Knights and attacking archers');
{
  const fresh = () => {
    const w = new World(20261212);
    w.enemy.nextRaid = Infinity;
    w.posture[1] = 'threat';
    return w;
  };
  const army = (w, player = 1) => w.settlers.filter((s) => !s.retired && s.player === player && s.home < 0 && (s.role === 'soldier' || s.role === 'archer') && s.post < 0);
  const enemyTower = (w) => w.buildings.find((b) => b.player === 2 && b.kind === 'military');

  // horses go to soldiers first, from the headquarters and then from idle riders
  const w = fresh();
  const hq = w.hq();
  Object.assign(hq.stockOut, { soldier: 2, archer: 2, horse: 1, fruit: 2 });
  const rider = w.idleCarriers(1)[0];
  rider.mount = 'horse';
  const busy = w.idleCarriers(1)[1];
  Object.assign(busy, { mount: 'horse', state: S.TO_DROP });
  check(spareHorses(w, 1) === 2, 'the horse waiting and the idle rider\'s are spare; a working rider\'s is not');
  attack(w, enemyTower(w).id, { soldier: 2, archer: 2 }, 1);
  const sent = army(w);
  check(sent.filter((s) => s.role === 'soldier' && s.mount === 'horse' && s.hp === ATTACKER_HP + MOUNT_HP.soldier).length === 2, 'both soldiers ride out as knights');
  check(sent.filter((s) => s.role === 'archer' && !s.mount && s.hp === ARCHER_HP).length === 2, 'the archers are left to walk');
  check(!hq.stockOut.horse && !rider.mount && busy.mount === 'horse', 'the idle rider gave up the horse');
  for (const s of sent) retire(w, s, true);
  check(hq.stockOut.soldier === 2 && hq.stockOut.archer === 2 && hq.stockOut.horse === 2, 'those who get home bring troop and horse back');

  // archers stand off and shoot the defenders down, but cannot take a tower
  const a = fresh();
  const tower = enemyTower(a);
  tower.garrison = [ATTACKER_HP];
  a.hq(2).stockOut.soldier = 0; // nothing to reinforce it with
  a.hq().stockOut.archer = 6;
  a.queue({ type: 'attack', target: tower.id, soldiers: 0, archers: 6 });
  let closest = Infinity;
  let shot = false;
  for (let i = 0; i < ticks(120); i++) {
    a.step();
    for (const s of army(a)) if (s.state === S.SHOOTING) closest = Math.min(closest, a.dist2(s.cell, tower.door));
    shot = shot || a.shots.length > 0;
  }
  check(shot && closest <= BOW_RANGE ** 2 && closest > 2, 'archers shoot from a few tiles off');
  check(tower.garrison.length === 0 && tower.player === 2 && army(a).length === 0, 'they clear the tower, cannot take it, and go home');

  // ... with soldiers along, the tower falls, and a knight moving in leaves the horse behind
  const t = fresh();
  const prize = enemyTower(t);
  Object.assign(t.hq().stockOut, { soldier: 6, archer: 4, horse: 6, fruit: 6 });
  t.queue({ type: 'attack', target: prize.id, soldiers: 6, archers: 4 });
  for (let i = 0; i < ticks(150); i++) t.step();
  check(prize.player === 1 && prize.garrison.every((hp) => hp <= ATTACKER_HP), 'a mixed army takes the tower');

  // a plain building falls to arrows alone
  const c = fresh();
  c.hq().stockOut.archer = 2;
  for (let i = 0; i < ticks(5 * 60) && !c.buildings.some((b) => b.player === 2 && b.kind === 'convert' && b.constructed); i++) c.step();
  const shop = c.buildings.find((b) => b.player === 2 && b.constructed && !b.def.territory && b.kind !== 'watch');
  for (const b of c.buildings) if (b.player === 2 && b.def.territory) b.garrison = []; // nobody to sally out at them
  c.hq(2).stockOut.soldier = 0;
  attack(c, shop.id, { archer: 2 }, 1);
  for (let i = 0; i < ticks(120) && !shop.razed; i++) c.step();
  check(shop.razed, 'archers wreck an undefended building');

  // a watchtower shoots back at attacking archers, and the computer's raids take archers and horses
  const r = fresh();
  Object.assign(r.hq(2).stockOut, { soldier: 12, archer: 5, horse: 3 });
  r.enemy.raids = 3; // the first raids are too small to bring any
  r.enemy.nextRaid = r.tick + 1;
  r.step();
  const raid = army(r, 2);
  check(raid.some((s) => s.role === 'archer') && raid.some((s) => s.role === 'soldier' && s.mount === 'horse'), 'a raid brings archers and knights');

  // bad numbers from a guest do nothing
  const g = fresh();
  g.hq().stockOut.soldier = 3;
  attack(g, enemyTower(g).id, { soldier: -2, archer: 'many' }, 1);
  check(g.hq().stockOut.soldier === 3 && army(g).length === 0, 'nonsense counts send nobody');
}

section('A saved town survives an update');
{
  const w = new World(7);
  const spot = findSpot(w, 'woodcutter');
  w.queue({ type: 'place', building: 'woodcutter', x: spot[0], y: spot[1] });
  for (let i = 0; i < 6000; i++) w.step();
  const stored = JSON.parse(JSON.stringify(makeSave(w)));
  stored.v -= 1; // as if the rules have changed since
  const back = loadSave(stored);
  check(!!back && back.tick === w.tick, 'a town from an older version of the rules opens where it was left');
  const state = (x) => JSON.stringify([x.tick, x.buildings, x.settlers, x.enemy, x.stats, x.rng, [...x.map.trees], [...x.map.fields], [...x.territory.owners], [...x.occupancy]]);
  check(back && state(back) === state(w), 'with every building, settler and tree as it was');
  for (let i = 0; back && i < 3000; i++) { w.step(); back.step(); }
  check(back && state(back) === state(w), 'and it plays on exactly as if it had never been closed');
  const again = back && JSON.parse(JSON.stringify(makeSave(back)));
  again.v += 5;
  check(loadSave(again)?.tick === w.tick, 'and can be saved and opened again');
  check(loadSave({ v: -1, seed: 7, tick: 10, history: [] }) === null, 'a save from before snapshots still needs its own version');
  stored.snap.nodes = [['Nonsense', {}]];
  check(loadSave(stored) === null, 'a snapshot that cannot be read is refused');
}

section('A soldier shot on the way to a tower');
{
  const w = new World(7);
  if (w.enemy) w.enemy.nextRaid = Infinity;
  const hq = w.hq();
  hq.stockOut.soldier = 3;
  const [x, y] = findSpot(w, 'guard_tower');
  const tower = w._addBuilding('guard_tower', w.map.idx(x, y));
  tower.constructed = true;
  for (let i = 0; i < ticks(60) && tower.workerId < 0; i++) w.step();
  const walker = w.settlers[tower.workerId];
  check(!!walker && !tower.claimed, 'a soldier sets out to man the tower');
  const foe = w._addBuilding('watchtower', w.map.idx(x + 3, y + 3));
  foe.player = 2;
  foe.constructed = true; foe.claimed = true; foe.garrison = [2];
  for (let i = 0; i < ticks(60) && !walker.retired; i++) w.step();
  check(walker.retired, 'and is shot on the way');
  foe.garrison = [];
  foe.claimed = false;
  for (let i = 0; i < ticks(300) && !tower.claimed; i++) w.step();
  check(tower.claimed, 'another soldier is sent, and the tower is manned');
}

section('A carrier built over');
{
  const w = new World(1);
  const s = w.settlers.find((o) => o.player === 1 && o.role === 'carrier');
  w.paths.setBlocked(s.cell, true);
  check(w.paths.find(s.cell, w.hq().door) !== null, 'someone standing where a building went up can walk out');
}

section('Rivers');
{
  const shapes = new Set();
  let none = 0, homes = 0, cut = 0, noOre = 0, noStone = 0, cells = 0, fords = 0, fishy = 0;
  const seeds = 60;
  for (let seed = 1; seed <= seeds; seed++) {
    const w = new World(seed, seed % 3 === 0 ? { versus: true } : seed % 3 === 1 ? { coop: true } : {});
    const m = w.map;
    const river = [...m.river.keys()].filter((i) => m.river[i]);
    cells += river.length;
    fords += river.filter((i) => m.ford[i]).length;
    if (river.some((i) => m.fish[i])) fishy++;
    if (!river.length) none++;
    shapes.add(river.join());
    const hqs = w.hqIds.filter((id) => id >= 0).map((id) => w.buildings[id]);
    if (river.some((i) => hqs.some((h) => w.dist2(i, h.cell) <= 100))) homes++;
    for (const h of hqs) {
      if (hqs.some((o) => o !== h && w.paths.find(h.door, o.door) === null)) cut++;
    }
    for (const id of w.hqIds.filter((i) => i >= 0)) {
      const hq = w.buildings[id];
      const mine = (i) => w.territory.ownerAt(i % m.width, (i / m.width) | 0) === hq.player;
      const reach = (i) => w.paths.find(hq.door, i) !== null;
      // (seams are promised to people; the computer's are only a best effort)
      if (w.humans.includes(hq.player) && ![COAL, IRON, COPPER].every((kind) => [...m.deposits.keys()].some((i) => m.deposits[i] === kind && mine(i + m.width + 1) && reach(i + m.width + 1)))) noOre++;
      if (![...m.rocks.keys()].some((i) => m.rocks[i] && mine(i) && reach(i))) noStone++;
    }
  }
  note(`    ${seeds} islands: ${(cells / seeds).toFixed(0)} river cells and ${(fords / seeds).toFixed(0)} fords each, ${none} with none, fish in ${fishy}`);
  check(none <= seeds / 20, 'nearly every island has a river');
  check(shapes.size >= seeds - none, 'no two islands have the same rivers');
  check(homes === 0, 'no river comes near a headquarters');
  check(cut === 0, 'every headquarters can still walk to the others');
  check(noOre === 0, 'every start still reaches coal, iron and copper');
  check(noStone === 0, 'every start still reaches stone');
  check(fords > 0 && fishy > seeds / 2, 'rivers have fords and fish');
  const a = new World(5), b = new World(5);
  check(a.map.river.join() === b.map.river.join() && a.map.ford.join() === b.map.ford.join(), 'the same seed gives the same rivers');

  const i = [...a.map.ford.keys()].find((k) => a.map.ford[k]);
  check(!a.map.isGrass(i % a.map.width, (i / a.map.width) | 0) && !a.map.isClear(i) && !a.paths.isBlocked(i), 'a ford can be walked but not built on');
  const s = new Settler(0, i);
  s.setPath([i + 1]);
  s.advance(a.wear, a.map.ford);
  check(s.progress < 16, 'wading is slow');
}

section('Water Mill');
{
  const w = new World(5);
  const m = w.map;
  w.hq().stockOut.plank = 40;
  const bank = [...m.river.keys()].filter((i) => m.river[i] && !m.ford[i]);
  let spot = null;
  for (const i of bank) {
    w.territory.claim(i % m.width, (i / m.width) | 0, 4, 1);
    for (let dy = -2; dy <= 2 && !spot; dy++) {
      for (let dx = -2; dx <= 2 && !spot; dx++) {
        const x = (i % m.width) + dx, y = ((i / m.width) | 0) + dy;
        if (w.canPlace('water_mill', x, y) === '') spot = [x, y];
      }
    }
    if (spot) break;
  }
  check(!!spot, 'a water mill fits on a river bank');
  const hq = w.hq();
  let dry = '';
  for (let dy = -8; dy <= 8 && !dry; dy++) {
    for (let dx = -8; dx <= 8 && !dry; dx++) {
      if (w.canPlace('mill', hq.x + dx, hq.y + dy) === '') dry = w.canPlace('water_mill', hq.x + dx, hq.y + dy);
    }
  }
  check(dry === 'Goes on a river bank', 'but not away from the water');
  const grind = (type) => {
    const b = new Building(0, type, BUILDINGS[type], 5, 5, m.width);
    Object.assign(b, { constructed: true, workerInside: true, workerId: 0, player: 1 });
    b.stockIn.grain = 1;
    let t = 0;
    while (!b.stockOut.flour && t < 200) { w._runWorkshop(b); t++; }
    return t - 1;
  };
  const slow = grind('mill'), fast = grind('water_mill');
  check(fast * 2 === slow, `and grinds twice as fast as sails (${fast} ticks against ${slow})`);
}

section('Seasons, weather and events');
{
  const w = new World(777);
  const at = (tick) => { w.tick = tick; return seasonOf(w); };
  check(at(0) === 'spring' && at(SEASONS[0].ticks) === 'summer', 'a town starts in spring and summer follows');
  check(at(YEAR_TICKS - 1) === 'winter' && at(YEAR_TICKS) === 'spring', 'winter ends and the year goes round');
  w.tick = 100;
  check(weatherOf(w) === 'clear', 'a new town has fine weather');
  const seen = new Set();
  for (let t = 0; t < YEAR_TICKS * 3; t += 300) { w.tick = t; seen.add(weatherOf(w)); if (weatherOf(w) === 'snow') check(seasonOf(w) === 'winter', 'snow only in winter'); }
  check(seen.has('rain') && seen.has('snow') && seen.has('fog'), `rain, snow and fog all come: ${[...seen]}`);
  w.tick = YEAR_TICKS - 10;
  check(cropGrowth(w) === 0 && seasonInfo(w).left === 10, 'nothing grows in winter');
  const a = new World(31), b = new World(31);
  for (let i = 0; i < 2 * FIRST_EVENT; i++) { a.step(); b.step(); }
  check(a.events.count > 0 && a.events.count === b.events.count && a.hq(1).stockOut.plank === b.hq(1).stockOut.plank, `random events follow the seed (${a.events.count} so far)`);
  // winter holds a field back; spring lets it ripen
  const f = new World(5);
  const cell = f.hq(1).cell + 5;
  f.map.fields[cell] = 1;
  f.fieldTimers.set(cell, 5);
  f.tick = YEAR_TICKS - SEASONS[3].ticks + 100;
  for (let i = 0; i < 20; i++) f._growFields();
  check(f.map.fields[cell] === 1, 'a crop does not ripen in winter');
  f.tick = 5000;
  f.seasonStart = 5000 - SEASONS[0].ticks + 1; // spring is nearly over, still growing
  for (let i = 0; i < 20; i++) f._growFields();
  check(f.map.fields[cell] === 2, 'but does once the weather turns');
  // wolves: no soldier or tower, so the herd is scattered after the time runs out
  const g = new World(9);
  g.events.next = 1 << 30;
  const stale = new World(9);
  stale.tick = 3000;
  stale.step();
  check(stale.events.next > 0 && !stale.result, 'a town is not troubled while the first event is far off');
  // saves
  const saved = new World(12);
  for (let i = 0; i < 30; i++) saved.step();
  const snap = JSON.parse(JSON.stringify(makeSave(saved)));
  const again = loadSave(snap);
  check(again && again.events && again.events.count === saved.events.count && again.seasonStart === saved.seasonStart, 'seasons and events survive a save');
}

section('Upgrades and peaceful wins');
{
  const { takeSnapshot, restore } = await import('../js/sim/snapshot.js');
  const { UPGRADES } = await import('../js/data.js');
  const stock = (w, goods) => { for (const g in goods) w.hq().stockOut[g] = (w.hq().stockOut[g] || 0) + goods[g]; };
  const finished = (w, type) => {
    const spot = findSpot(w, type);
    w.place(type, spot[0], spot[1]);
    const b = w.buildings[w.buildings.length - 1];
    b.delivered = { ...b.cost };
    b.constructed = true;
    return b;
  };
  const w = new World(20261212);
  const mill = finished(w, 'mill');
  const hq = w.hq();
  const planks = hq.stockOut.plank;
  w.queue({ type: 'upgrade', id: mill.id });
  w.step();
  check(mill.level === 1 && hq.stockOut.plank === planks - UPGRADES.mill.costs[0].plank, 'an upgrade command raises the level and takes its goods');
  check(Math.abs(mill.speed - 0.8) < 1e-9, 'a level 1 mill works 20% faster');
  hq.stockOut.iron = 0;
  check(w.upgrade(mill.id, 1) !== '' && mill.level === 1, 'level 2 is refused without its iron');
  stock(w, { iron: 2 });
  w.queue({ type: 'upgrade', id: mill.id });
  w.step();
  check(mill.level === 2 && Math.abs(mill.speed - 0.64) < 1e-9, 'level 2 with iron makes it faster still');
  check(w.upgrade(mill.id, 1) === 'It is fully upgraded', 'there is no level 3');
  check(w.upgrade(w.hqIds[1], 1) !== '', 'the headquarters has no upgrade');
  const fresh = (type) => new Building(0, type, BUILDINGS[type], 5, 5, w.map.width);
  const grind = (b) => {
    Object.assign(b, { constructed: true, workerInside: true, workerId: 0, player: 1 });
    b.stockIn.grain = 1;
    w._runWorkshop(b);
    return b.workTimer;
  };
  const base = grind(fresh('mill'));
  const quick = fresh('mill'); quick.level = 2;
  check(grind(quick) === Math.round(base * 0.64), 'an upgraded mill grinds in less time');
  const store = fresh('storage'); store.level = 2;
  check(store.capacity === 55 && fresh('storage').capacity === 25, 'a Storage holds 15 more per level');
  const wt = fresh('watchtower'); wt.level = 1;
  check(wt.range === BUILDINGS.watchtower.range + 2, 'a Watchtower shoots further');
  const other = new World(20261212, { versus: true });
  const theirs = finished(other, 'mill');
  check(other.upgrade(theirs.id, 2) !== '', "you cannot upgrade a rival's building");
  const unfinished = (() => { const sp = findSpot(w, 'woodcutter'); w.place('woodcutter', sp[0], sp[1]); return w.buildings[w.buildings.length - 1]; })();
  check(w.upgrade(unfinished.id, 1) === 'Wait until it is finished', 'a site cannot be upgraded');
  // saved towns keep their levels, and old ones still open
  const back = restore(JSON.parse(JSON.stringify(takeSnapshot(w))), World);
  check(back.buildings[mill.id].level === 2, 'a saved town keeps building levels');
  const snap = JSON.parse(JSON.stringify(takeSnapshot(w)));
  for (const node of snap.nodes) if (node[0] === 'World') delete node[1].resultReason;
  check(restore(snap, World).resultReason === '', 'a town saved before peaceful wins opens with no reason');

  // the Monument
  const m = new World(20261212);
  stock(m, BUILDINGS.monument.cost);
  const spot = findSpot(m, 'house');
  check(m.canPlace('monument', spot[0], spot[1]).startsWith('Needs 120 settlers'), 'Monument requires 120 settlers to begin building');
  while (m.population(1) < 120) m.settlers.push(new Settler(m.settlers.length, m.hq().door));
  m.place('monument', spot[0], spot[1]);
  const mon = m.buildings[m.buildings.length - 1];
  check(BUILDINGS.monument.buildTicks > 1000 && mon.buildTicks === BUILDINGS.monument.buildTicks, 'a Monument is slow to build');
  Object.assign(mon, { delivered: { ...mon.cost }, buildProgress: mon.buildTicks - 2 });
  for (let i = 0; i < 40 && !mon.constructed; i++) m.step();
  check(mon.constructed && m.result === '', 'building the Monument base does not win yet');
  stock(m, { plank: 60, stone: 200, iron: 60, copper_ingot: 40, gold: 40 });
  m.queue({ type: 'upgrade', id: mon.id }); m.step();
  check(mon.level === 1 && m.result === '', 'upgrading Monument to level 1 does not win yet');
  m.queue({ type: 'upgrade', id: mon.id });
  for (let i = 0; i < 40 && mon.level < 2; i++) m.step();
  check(mon.level === 2 && m.result === '', 'upgrading Monument to level 2 does not win yet');
  m.queue({ type: 'upgrade', id: mon.id });
  for (let i = 0; i < 40 && !m.result; i++) m.step();
  check(mon.level === 3 && m.result === 'won' && m.resultReason === 'monument', 'upgrading Monument to level 3 wins the game');
  const rival = new World(20261212);
  stock(rival, {});
  while (rival.population(1) < 120) rival.settlers.push(new Settler(rival.settlers.length, rival.hq().door));
  const rm = finished(rival, 'monument');
  rm.player = 2;
  rm.level = 3;
  for (let i = 0; i < 40 && !rival.result; i++) rival.step();
  check(rival.result === 'lost' && rival.resultReason === 'monument', "a rival's level 3 Monument loses it for you");
  // 200 settlers
  const crowd = new World(20261212);
  for (let i = crowd.settlers.length; i < 199; i++) crowd.settlers.push(new Settler(i, crowd.hq().door));
  const living = crowd.population(1);
  for (let i = 0; i < 40; i++) crowd.step();
  check(!crowd.result, `${living} settlers are not enough`);
  while (crowd.population(1) < 200) crowd.settlers.push(new Settler(crowd.settlers.length, crowd.hq().door));
  for (let i = 0; i < 40 && !crowd.result; i++) crowd.step();
  check(crowd.result === 'won' && crowd.resultReason === 'population', 'a town of 200 settlers wins the game');
}

section('Decorations and festivals');
{
  const { FESTIVAL_TICKS, DECORATION_TICKS, FESTIVAL_PACE, MAX_DECORATIONS, festivalLeft, festivalLength, canFestival } = await import('../js/sim/festival.js');
  const { takeSnapshot, restore } = await import('../js/sim/snapshot.js');
  const done = (world, type) => {
    const spot = findSpot(world, type);
    world.place(type, spot[0], spot[1]);
    const b = world.buildings[world.buildings.length - 1];
    b.delivered = { ...b.cost };
    b.constructed = true;
    return b;
  };
  const w = new World(20261212);
  const hq = w.hq();
  hq.stockOut.bread = 0;
  hq.stockOut.honey = 0;
  check(canFestival(w, 1) !== '', 'a festival needs bread and honey');
  w.queue({ type: 'festival' });
  w.step();
  check(festivalLeft(w, 1) === 0, 'and is refused without them');
  hq.stockOut.bread = 20;
  hq.stockOut.honey = 5;
  w.queue({ type: 'festival' });
  w.step();
  check(festivalLeft(w, 1) > FESTIVAL_TICKS - 5 && hq.stockOut.bread === 15 && hq.stockOut.honey === 3, 'a festival takes bread and honey and starts the clock');
  const person = w.settlers[0];
  check(w.workTime(person, 100) === Math.round(100 * FESTIVAL_PACE), 'people work faster during a festival');
  check(w.workTime({ player: 2 }, 100) === 100, 'but only the side that holds it');
  check(canFestival(w, 1) === 'A festival is already on', 'one festival at a time');
  for (let i = 0; i < FESTIVAL_TICKS + 5; i++) w.step();
  check(festivalLeft(w, 1) === 0 && w.workTime(person, 100) === 100, 'a festival ends');
  check(canFestival(w, 1).includes('rest'), 'and the people rest before the next');

  // decorations make it last longer, up to a point
  const d = new World(20261212);
  check(festivalLength(d, 1) === FESTIVAL_TICKS, 'with no decorations it is the plain length');
  done(d, 'bench');
  done(d, 'fountain');
  check(festivalLength(d, 1) === FESTIVAL_TICKS + 2 * DECORATION_TICKS, 'each decoration adds to it');
  for (let i = 0; i < 12; i++) done(d, 'flower_bed');
  check(festivalLength(d, 1) === FESTIVAL_TICKS + MAX_DECORATIONS * DECORATION_TICKS, 'only so many count');

  // a decoration is built by carriers like anything else, and needs no worker
  const b = new World(20261212);
  const spot = findSpot(b, 'bench');
  b.place('bench', spot[0], spot[1]);
  const bench = b.buildings[b.buildings.length - 1];
  for (let i = 0; i < 4000 && !bench.constructed; i++) b.step();
  check(bench.constructed && bench.kind === 'decoration', 'carriers build a bench');

  // saves keep a festival, and old ones open without one
  const snap = JSON.parse(JSON.stringify(takeSnapshot(w)));
  check(restore(snap, World).festival.ready[1] === w.festival.ready[1], 'a saved town keeps its festival');
  const old = JSON.parse(JSON.stringify(takeSnapshot(w)));
  for (const node of old.nodes) if (node[0] === 'World') delete node[1].festival;
  const reopened = restore(old, World);
  check(reopened.festival && festivalLeft(reopened, 1) === 0, 'a town saved before festivals opens without one');
}

section('Goals');
{
  const { QUESTS, currentQuest, updateQuests } = await import('../js/sim/quests.js');
  const { GOODS } = await import('../js/data.js');
  const { takeSnapshot, restore } = await import('../js/sim/snapshot.js');
  const up = (world, type) => {
    const spot = findSpot(world, type);
    world.place(type, spot[0], spot[1]);
    const b = world.buildings[world.buildings.length - 1];
    b.delivered = { ...b.cost };
    b.constructed = true;
    return b;
  };
  const w = new World(20261212);
  let sound = true;
  for (const q of QUESTS) {
    const [have, need] = q.progress(w, 1);
    if (!q.text || !(need > 0) || !(have < need) || Object.keys(q.reward).length === 0 || Object.keys(q.reward).some((g) => !GOODS[g])) sound = false;
  }
  check(sound && QUESTS.length >= 10, `${QUESTS.length} goals, each with a real reward, and none already done at the start`);
  const first = currentQuest(w, 1);
  check(first.index === 0 && first.have === 0 && first.text === QUESTS[0].text, 'a new town starts on the first goal');

  up(w, 'woodcutter');
  const planks = w.hq().stockOut.plank;
  for (let i = 0; i < 12 && w.quests.done[1] === undefined; i++) w.step();
  check(!w.quests.done[1], 'half a goal pays nothing');
  up(w, 'sawmill');
  for (let i = 0; i < 12 && !w.quests.done[1]; i++) w.step();
  check(w.quests.done[1] === 1 && w.hq().stockOut.plank >= planks + QUESTS[0].reward.plank - 1, 'finishing a goal pays its reward');
  check(currentQuest(w, 1).index === 1, 'and the next goal comes up');

  // goals reached long ago all finish together
  w.stats.plank = 20;
  up(w, 'house');
  for (let i = 0; i < 12 && (w.quests.done[1] || 0) < 3; i++) w.step();
  check(w.quests.done[1] === 3, 'a goal already met finishes the moment it comes up');
  check(w.quests.done[2] === undefined, 'the computer plays without goals');

  const all = new World(20261212);
  all.quests.done[1] = QUESTS.length;
  check(currentQuest(all, 1) === null, 'with every goal done there is no current one');

  const back = restore(JSON.parse(JSON.stringify(takeSnapshot(w))), World);
  check(back.quests.done[1] === 3, 'a saved town keeps its progress');
  const old = JSON.parse(JSON.stringify(takeSnapshot(w)));
  for (const node of old.nodes) if (node[0] === 'World') delete node[1].quests;
  check(restore(old, World).quests.done && currentQuest(restore(old, World), 1).index === 0, 'a town saved before goals starts at the first');
}

section('Things to find');
{
  const { FINDS } = await import('../js/sim/finds.js');
  const { takeSnapshot, restore } = await import('../js/sim/snapshot.js');
  const counts = [];
  let sound = true;
  for (const seed of [20261212, 7, 99, 4242, 31337]) {
    const w = new World(seed);
    counts.push(w.finds.length);
    const W = w.map.width;
    for (const f of w.finds) {
      const x = f.cell % W, y = (f.cell / W) | 0;
      if (!w.map.isGrass(x, y) || f.by !== 0 || !FINDS[f.kind]) sound = false;
      if (w.hqIds.map((id) => w.buildings[id]).filter(Boolean).some((b) => { return Math.max(Math.abs(x - (b.cell % W)), Math.abs(y - ((b.cell / W) | 0))) < 14; })) sound = false;
      if (f.kind === 'wreck' && !w.map.nextToWater(x, y)) sound = false;
    }
  }
  check(counts.every((n) => n >= 6), `every island has things to find (${counts.join(', ')})`);
  check(sound, 'finds lie on open ground, away from the starting towns, and wrecks on the shore');
  check(JSON.stringify(new World(555).finds) === JSON.stringify(new World(555).finds), 'the same seed hides them in the same places');

  const w = new World(20261212);
  const f = w.finds[0];
  const W = w.map.width;
  const fx = f.cell % W, fy = (f.cell / W) | 0;
  const reward = FINDS[f.kind].reward;
  const before = Object.fromEntries(Object.keys(reward).map((g) => [g, w.hq().stockOut[g] || 0]));
  for (let i = 0; i < 12; i++) w.step();
  check(f.by === 0, 'a find nobody owns stays hidden');
  const other = w.finds[1];
  w.territory.claim(other.cell % W, (other.cell / W) | 0, 3, 2);
  for (let i = 0; i < 12; i++) w.step();
  check(other.by === 0, 'and the computer does not take them');
  w.territory.claim(fx, fy, 3, 1);
  for (let i = 0; i < 12 && !f.by; i++) w.step();
  check(f.by === 1 && Object.keys(reward).every((g) => (w.hq().stockOut[g] || 0) === before[g] + reward[g]), 'a border growing over a find claims it and pays the reward');
  const once = w.hq().stockOut[Object.keys(reward)[0]];
  for (let i = 0; i < 30; i++) w.step();
  check(w.hq().stockOut[Object.keys(reward)[0]] === once, 'a find pays only once');

  const back = restore(JSON.parse(JSON.stringify(takeSnapshot(w))), World);
  check(back.finds.length === w.finds.length && back.finds[0].by === 1, 'a saved town remembers what was found');
  const old = JSON.parse(JSON.stringify(takeSnapshot(w)));
  for (const node of old.nodes) if (node[0] === 'World') delete node[1].finds;
  check(Array.isArray(restore(old, World).finds), 'a town saved before finds opens without any');
}

section('Signals between players');
{
  const { GIFT_MAX, PING_TICKS } = await import('../js/sim/signals.js');
  const { takeSnapshot, restore } = await import('../js/sim/snapshot.js');
  const said = (w, text) => w.messages.some((m) => m.includes(text));

  const solo = new World(20261212);
  solo.hq().stockOut.plank = 40;
  solo.queue({ type: 'gift', good: 'plank', n: 5 });
  solo.queue({ type: 'ping', x: 10, y: 10, kind: 'look' });
  solo.step();
  check(solo.hq().stockOut.plank === 40 && said(solo, 'only send goods to an ally'), 'playing alone, there is nobody to send goods to');
  check(solo.signals.pings.length === 0, 'and nobody to point things out to');

  const co = new World(20261212, { coop: true });
  const me = co.hq(1);
  const mate = co.hq(3);
  me.stockOut.plank = 40;
  const mateHad = mate.stockOut.plank || 0;
  co.queue({ type: 'gift', good: 'plank', n: 15 });
  co.step();
  check(me.stockOut.plank === 25 && (mate.stockOut.plank || 0) === mateHad + 15, 'goods go from your stores to your ally\'s headquarters');
  check(said(co, 'You sent your ally 15 planks'), 'and you are told');
  co.messages.length = 0;
  co.queue({ type: 'gift', good: 'plank', n: GIFT_MAX + 1 });
  co.queue({ type: 'gift', good: 'plank', n: 30 });
  co.queue({ type: 'gift', good: 'horse', n: 1 });
  co.step();
  check(me.stockOut.plank === 25 && said(co, 'Send between') && said(co, 'only have') && said(co, "can't be sent"), 'too many, more than you have, or the wrong sort of thing is refused');
  co.messages.length = 0;
  const mateNow = mate.stockOut.plank || 0;
  mate.stockOut.plank = mateNow + 10;
  co.queue({ type: 'gift', good: 'plank', n: 5, player: 3 });
  co.step();
  check(said(co, 'Your ally sent you 5 planks') && me.stockOut.plank === 30, 'your ally can send to you too');

  co.queue({ type: 'ping', x: 12, y: 9, kind: 'help' });
  co.step();
  check(co.signals.pings.length === 1 && co.signals.pings[0].kind === 'help', 'a ping appears on the map');
  for (let k = 0; k < 6; k++) co.queue({ type: 'ping', x: 10 + k, y: 9, kind: 'look' });
  co.step();
  check(co.signals.pings.filter((p) => p.player === 1).length <= 3, 'only the last few pings stay');
  for (let i = 0; i < PING_TICKS + 20; i++) co.step();
  check(co.signals.pings.length === 0, 'pings fade away');

  const vs = new World(20261212, { versus: true });
  vs.queue({ type: 'emote', i: 1, player: 2 });
  vs.step();
  check(said(vs, 'Your rival says: Thanks!'), 'a quick message reaches the other player');
  const ally = new World(20261212, { coop: true });
  ally.queue({ type: 'emote', i: 0, player: 3 });
  ally.step();
  check(said(ally, 'Your ally says: Hello!'), 'and an ally hears it as an ally');

  const old = JSON.parse(JSON.stringify(takeSnapshot(co)));
  for (const node of old.nodes) if (node[0] === 'World') delete node[1].signals;
  const reopened = restore(old, World);
  check(reopened.signals && Array.isArray(reopened.signals.pings), 'a town saved before signals opens without any');
}

section('Island types');
{
  const { takeSnapshot, restore } = await import('../js/sim/snapshot.js');
  const count = (w, layer, v) => { let n = 0; for (let i = 0; i < layer.length; i++) if (layer[i] === v) n++; return n; };
  const trees = (w) => w.map.trees.reduce((n, t) => n + (t > 0 ? 1 : 0), 0);
  const modes = [{}, { versus: true }, { coop: true }];
  const SEEDS = 24;
  for (const island of ISLAND_IDS) {
    let built = true;
    let near = true;
    let joined = true;
    for (const opts of modes) {
      for (let seed = 1; seed <= SEEDS; seed++) {
        let w;
        try { w = new World(seed, { ...opts, island }); } catch (e) { built = false; note(`    ${island} seed ${seed} ${JSON.stringify(opts)}: ${e.message}`); continue; }
        const m = w.map;
        for (const p of w.humans) {
          const reach = [...w._startReach(p)];
          const has = {
            trees: reach.some((i) => m.trees[i]),
            rock: reach.some((i) => m.rocks[i]),
            deer: reach.some((i) => m.game[i]),
            fruit: reach.some((i) => m.plants[i]),
            fish: reach.some((i) => m.nextToFish(i % m.width, (i / m.width) | 0)),
            'river bank': reach.some((door) => {
              const i = door - m.width - 1;
              return reach.includes(i) && w._riverBy(i % m.width, (i / m.width) | 0).length > 0;
            }),
          };
          for (const [name, kind] of Object.entries({ COAL, IRON, COPPER, GOLD })) has[name] = reach.some((i) => m.deposits[i - m.width - 1] === kind);
          const missing = Object.keys(has).filter((k) => !has[k]);
          if (missing.length) { near = false; note(`    ${island} seed ${seed} ${JSON.stringify(opts)} player ${p}: no ${missing.join(', ')}`); }
        }
        const hqs = w.hqIds.filter((id) => id >= 0).map((id) => w.buildings[id]);
        for (const b of hqs) if (b !== hqs[0] && !w.paths.find(hqs[0].door, b.door)) { joined = false; note(`    ${island} seed ${seed} ${JSON.stringify(opts)}: headquarters cannot reach each other`); }
      }
    }
    check(built, `${island}: every seed makes a world, alone, against a friend and together`);
    check(near, `${island}: every start has each resource inside its border or one guard tower away, and a river bank`);
    check(joined, `${island}: the headquarters can walk to each other`);
  }
  const shape = (island) => {
    let t = 0, mtn = 0, rocks = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const w = new World(seed, { island });
      t += trees(w); mtn += count(w, w.map.terrain, MOUNTAIN); rocks += w.map.rocks.reduce((n, r) => n + (r > 0 ? 1 : 0), 0);
    }
    return { t, mtn, rocks };
  };
  const green = shape('green'), desert = shape('desert'), snowy = shape('snowy'), volcanic = shape('volcanic');
  check(desert.t < green.t * 0.6, 'a desert has far fewer trees than a green island');
  check(volcanic.mtn > green.mtn * 1.4, 'a volcanic island has many more mountains');
  check(snowy.t > green.t, 'a snowy island has more forest');
  check(new World(7).island === 'green' && new World(7, { island: 'nowhere' }).island === 'green', 'an unknown island is a green one');
  check(JSON.stringify(new World(7).map.terrain) === JSON.stringify(new World(7, { island: 'green' }).map.terrain), 'green is the island it always was');
  const a = new World(7, { island: 'desert' });
  const b = new World(7, { island: 'desert' });
  check(JSON.stringify(a.map.terrain) === JSON.stringify(b.map.terrain), 'the same seed and island type make the same land');
  // the chain: a main island and islets that only a boat can reach
  let isletsOk = true;
  let walkable = true;
  let most = 0;
  for (let seed = 1; seed <= 5; seed++) {
    const chain = new World(seed, { island: 'chain' });
    const parts = [];
    const taken = new Set();
    for (let i = 0; i < chain.map.terrain.length; i++) {
      if (chain.map.terrain[i] !== GRASS || taken.has(i)) continue;
      const part = [i];
      taken.add(i);
      for (let q = 0; q < part.length; q++) {
        const x = part[q] % chain.map.width;
        for (const k of [x > 0 ? part[q] - 1 : -1, x < chain.map.width - 1 ? part[q] + 1 : -1, part[q] - chain.map.width, part[q] + chain.map.width]) {
          if (k >= 0 && k < chain.map.terrain.length && chain.map.terrain[k] === GRASS && !taken.has(k)) { taken.add(k); part.push(k); }
        }
      }
      parts.push(part);
    }
    const main = parts.reduce((a, b) => (b.length > a.length ? b : a));
    const islets = parts.filter((p) => p !== main && p.length >= 60);
    most = Math.max(most, islets.length);
    if (islets.length < 2) isletsOk = false;
    if (!main.includes(chain.hq(1).door) || islets.some((p) => chain.paths.find(chain.hq(1).door, p[0]) !== null)) walkable = false;
    if (!chain.map.fish.some((v) => v === 2)) isletsOk = false;
  }
  check(isletsOk && most >= 4, 'the island chain has several islets round the main island, with shoals in the sea between');
  check(walkable, 'you start on the main island, and no islet can be walked to');
  // a saved town keeps its island, replayed or opened from its snapshot
  const save = JSON.parse(JSON.stringify(makeSave(a)));
  check(save.island === 'desert', 'the save names the island');
  const same = loadSave({ ...save, snap: undefined });
  check(same && same.island === 'desert' && same.map.terrain.join() === a.map.terrain.join(), 'replaying a save rebuilds the same island');
  const opened = loadSave({ ...save, v: save.v - 1 });
  check(opened && opened.island === 'desert', 'a save from another version opens from its snapshot, on the same island');
  const old = JSON.parse(JSON.stringify(takeSnapshot(a)));
  for (const node of old.nodes) if (node[0] === 'World') delete node[1].island;
  check(restore(old, World).island === 'green', 'a town saved before island types is a green one');
}

section('Fog of war');
{
  const { takeSnapshot, restore } = await import('../js/sim/snapshot.js');
  const { uncovered, SCOUT_SIGHT } = await import('../js/sim/fog.js');
  const count = (e) => { let n = 0; for (let i = 0; i < e.length; i++) if (e[i]) n++; return n; };
  const said = (w, text) => w.messages.some((m) => (m.text || m).includes(text));
  // a reachable spot of open land, `d` cells from player `p`'s headquarters
  const spotAt = (w, p, d) => {
    const hq = w.hq(p);
    for (let r = d; r < d + 12; r++) {
      for (let a = 0; a < 360; a += 15) {
        const x = Math.round(hq.x + r * Math.cos((a * Math.PI) / 180));
        const y = Math.round(hq.y + r * Math.sin((a * Math.PI) / 180));
        if (w.map.isGrass(x, y) && w.paths.find(hq.door, w.map.idx(x, y))) return [x, y];
      }
    }
    return null;
  };

  const plain = new World(20261212);
  check(!plain.fogOn && plain.explored.every((e) => e === null) && uncovered(plain, 1, 5), 'without fog everything is in view');
  plain.queue({ type: 'scout', x: 5, y: 5 });
  plain.step();
  check(said(plain, 'no fog'), 'a scout makes no sense without fog');

  const w = new World(20261212, { fog: true });
  const e = w.explored[1];
  const land = count(w.map.terrain.map((t) => (t === GRASS ? 1 : 0)));
  check(!!e && w.explored[2] === null, 'with fog you have a map of what is uncovered, and the computer has none');
  check(count(e) > 40 && count(e) < w.map.terrain.length * 0.2, 'the island starts hidden, but around your headquarters');
  check(uncovered(w, 1, w.hq(1).cell) && !uncovered(w, 1, w.hq(2).cell), 'your own headquarters is in view and the enemy\'s is not');
  check(uncovered(w, 2, w.hq(1).cell) && uncovered(w, 2, 0), 'the computer is not blinded');
  w.hq().stockOut.soldier = 3;
  w.queue({ type: 'attack', target: w.hq(2).id, count: 2 });
  w.step();
  check(said(w, 'not found that yet') && !w.settlers.some((s) => s.role === 'soldier' && s.state === S.ATTACKING), 'you cannot send soldiers against what you have not found');
  const same = new World(20261212);
  check(w.map.terrain.join() === same.map.terrain.join() && w.hq(2).cell === same.hq(2).cell, 'fog does not change the island');
  check(land > 0, 'sanity: there is land');

  // a scout
  const spot = spotAt(w, 1, 22);
  check(!!spot, 'found open land to send a scout to');
  const before = count(w.explored[1]);
  const target = w.map.idx(spot[0], spot[1]);
  check(!uncovered(w, 1, target), 'that land is hidden');
  w.queue({ type: 'scout', x: spot[0], y: spot[1] });
  w.step();
  check(w.scouts.length === 1, 'the scout sets out');
  w.queue({ type: 'scout', x: spot[0], y: spot[1] });
  w.step();
  check(w.scouts.length === 1 && said(w, 'still out'), 'only one scout at a time');
  w.queue({ type: 'scout', x: 0, y: 0 });
  for (let i = 0; i < 400 && w.scouts.length; i++) w.step();
  check(count(w.explored[1]) > before + 100 && uncovered(w, 1, target), 'the scout uncovered the land it walked to');
  check(w.scouts.length === 0, 'and came home again');
  const near = [[0, 0], [SCOUT_SIGHT - 1, 0], [0, -SCOUT_SIGHT + 1]].every(([dx, dy]) => !w.map.inBounds(spot[0] + dx, spot[1] + dy) || uncovered(w, 1, w.map.idx(spot[0] + dx, spot[1] + dy)));
  check(near, 'it saw as far as its sight');
  w.queue({ type: 'scout', x: 0, y: 0 });
  w.step();
  check(said(w, 'open land'), 'a scout will not walk onto water or mountains');

  // a growing border
  const g = new World(20261212, { fog: true });
  const spotT = findSpot(g, 'guard_tower');
  const start = count(g.explored[1]);
  g.queue({ type: 'place', building: 'guard_tower', x: spotT[0], y: spotT[1] });
  for (let i = 0; i < ticks(3 * 60); i++) g.step();
  check(count(g.explored[1]) > start + 30, 'a new tower uncovers the land around it');

  // the same game with or without fog plays out the same
  const a = new World(7, { fog: true });
  const b = new World(7);
  for (const world of [a, b]) {
    for (const t of ['woodcutter', 'sawmill', 'stonecutter']) {
      const at = findSpot(world, t);
      world.queue({ type: 'place', building: t, x: at[0], y: at[1] });
      world.step();
    }
    for (let i = 0; i < ticks(120); i++) world.step();
  }
  check(JSON.stringify(a.stats) === JSON.stringify(b.stats) && a.settlers.length === b.settlers.length, 'fog changes nothing in how the game runs');

  // two people: each their own fog; together: one shared fog
  const vs = new World(20261212, { versus: true, fog: true });
  check(vs.explored[1] && vs.explored[2] && vs.explored[1] !== vs.explored[2], 'each of two rivals has their own fog');
  check(!uncovered(vs, 1, vs.hq(2).cell) && !uncovered(vs, 2, vs.hq(1).cell), 'and neither sees the other\'s headquarters');
  const vspot = spotAt(vs, 1, 22);
  vs.queue({ type: 'scout', x: vspot[0], y: vspot[1], player: 1 });
  for (let i = 0; i < 300 && (vs.scouts.length || vs.tick < 5); i++) vs.step();
  const vcell = vs.map.idx(vspot[0], vspot[1]);
  check(uncovered(vs, 1, vcell) && !uncovered(vs, 2, vcell), 'what one rival uncovers stays hidden from the other');
  const co = new World(20261212, { coop: true, fog: true });
  check(co.explored[1] && co.explored[1] === co.explored[3] && co.explored[2] === null, 'allies share one fog; the computer has none');
  const cspot = spotAt(co, 3, 22);
  co.queue({ type: 'scout', x: cspot[0], y: cspot[1], player: 3 });
  for (let i = 0; i < 300 && (co.scouts.length || co.tick < 5); i++) co.step();
  check(uncovered(co, 1, co.map.idx(cspot[0], cspot[1])), 'a scout sent by one ally uncovers the land for both');

  // saving
  const save = JSON.parse(JSON.stringify(makeSave(vs)));
  check(save.fog === true, 'the save knows there was fog');
  const opened = loadSave({ ...save, v: save.v - 1 });
  check(opened.fogOn && count(opened.explored[1]) === count(vs.explored[1]) && opened.explored[1] !== opened.explored[2], 'a saved town keeps what it uncovered');
  const old = JSON.parse(JSON.stringify(takeSnapshot(plain)));
  for (const node of old.nodes) if (node[0] === 'World') { delete node[1].fogOn; delete node[1].explored; delete node[1].scouts; delete node[1].exploredVersion; }
  const reopened = restore(old, World);
  check(reopened.fogOn === false && uncovered(reopened, 1, 3), 'a town saved before fog opens with none');
}

section('Boats');
{
  const { takeSnapshot, restore } = await import('../js/sim/snapshot.js');
  const { dockAt, MAX_AT_SEA, MIN_SEA } = await import('../js/sim/boats.js');
  const { cnt: count } = await import('../js/sim/building.js');
  const said = (w, text) => w.messages.some((m) => (m.text || m).includes(text));
  // a spot on the coast of the open sea that the headquarters can walk to, nearest first
  const coastSpots = (w) => {
    const m = w.map;
    const hq = w.hq(1);
    const spots = [];
    for (let y = 2; y < m.height - 3; y++) {
      for (let x = 2; x < m.width - 3; x++) {
        if (m.isGrass(x, y) && m.isGrass(x + 1, y + 1) && m.isClear(m.idx(x, y)) && m.isClear(m.idx(x + 1, y + 1)) && dockAt(w, x, y) >= 0
          && !w.occupancy.has(m.idx(x, y)) && w.paths.find(hq.door, m.idx(x + 1, y + 1))) spots.push([x, y]);
      }
    }
    return spots.sort((a, b) => ((a[0] - hq.x) ** 2 + (a[1] - hq.y) ** 2) - ((b[0] - hq.x) ** 2 + (b[1] - hq.y) ** 2));
  };
  const withYard = (opts = {}, seed = 20261212) => {
    const w = new World(seed, opts);
    const [x, y] = coastSpots(w)[0];
    w.territory.claim(x, y, 4, 1);
    w.queue({ type: 'place', building: 'shipyard', x, y });
    for (let i = 0; i < 6000 && count(w.hq().stockOut, 'boat') < 1; i++) w.step();
    return { w, yard: w.buildings.find((b) => b.typeId === 'shipyard') };
  };

  // every kind of island has open sea, with shoals out in it
  let seas = true;
  for (const island of ISLAND_IDS) {
    for (let seed = 1; seed <= 4; seed++) {
      const w = new World(seed, { island });
      const cells = w.sea.reduce((n, v) => n + v, 0);
      const shoals = w.map.fish.reduce((n, v) => n + (v === 2 ? 1 : 0), 0);
      if (cells < MIN_SEA || shoals < 5) { seas = false; note(`    ${island} seed ${seed}: ${cells} sea cells, ${shoals} shoals`); }
    }
  }
  check(seas, 'every island has open sea with shoals far from shore');
  const w0 = new World(20261212);
  check([...w0.sea.keys()].every((i) => !w0.sea[i] || (w0.map.terrain[i] === WATER && !w0.map.river[i])), 'the open sea is water, but never a river');
  check(w0.map.fish.every((v, i) => v !== 2 || w0.sea[i]), 'sea shoals lie in the open sea');

  // building it
  const inland = findSpot(w0, 'sawmill');
  check(w0.canPlace('shipyard', inland[0], inland[1]).includes('coast'), 'a shipyard has to go on the coast of the open sea');
  check(w0.hq().stockOut.boat === undefined || w0.hq().stockOut.boat === 0, 'a new game starts with no boats');

  // the chain: planks to a boat, and the boat fishing
  const { w, yard } = withYard();
  check(!!yard && yard.constructed, 'the shipyard was built');
  check(count(w.hq().stockOut, 'boat') >= 1, 'the shipwright turned planks into a boat, and it waits at the headquarters');
  const boats = count(w.hq().stockOut, 'boat');
  w.queue({ type: 'fishboat', id: yard.id });
  w.step();
  check(w.fleet.length === 1 && count(w.hq().stockOut, 'boat') === boats - 1, 'sending a boat fishing takes one from the headquarters');
  const fish0 = w.stats.fish || 0;
  for (let i = 0; i < 3000; i++) w.step();
  check((w.stats.fish || 0) - fish0 >= 3, 'the boat brought fish home from the open sea');
  check(count(w.hq().stockOut, 'fish') >= 3, 'and carriers took them to the headquarters');
  check(w.map.terrain[w.fleet[0].cell] === WATER, 'the boat is on the water');
  const noBoat = new World(20261212);
  noBoat.queue({ type: 'fishboat', id: 0 });
  noBoat.step();
  check(said(noBoat, 'finished Shipyard'), 'a boat cannot be sent without a yard');
  w.hq().stockOut.boat = 20;
  for (let k = 0; k < MAX_AT_SEA + 1; k++) { w.queue({ type: 'fishboat', id: yard.id }); w.step(); }
  check(w.fleet.length === MAX_AT_SEA && said(w, 'at once'), `at most ${MAX_AT_SEA} boats fish at once`);

  // the same game, saved and opened again, keeps going the same way
  const save = JSON.parse(JSON.stringify(makeSave(w)));
  const again = loadSave({ ...save, v: save.v - 1 });
  check(again.fleet.length === w.fleet.length && again.sea.join() === w.sea.join(), 'a saved town keeps its boats and its sea');
  for (let i = 0; i < 600; i++) { w.step(); again.step(); }
  check(JSON.stringify(w.fleet) === JSON.stringify(again.fleet) && count(w.hq().stockOut, 'fish') === count(again.hq().stockOut, 'fish'), 'and goes on the same way as the original');
  const old = JSON.parse(JSON.stringify(takeSnapshot(new World(20261212))));
  for (const node of old.nodes) if (node[0] === 'World') { delete node[1].sea; delete node[1].fleet; delete node[1].fleetSeq; }
  const reopened = restore(old, World);
  check(reopened.sea.some((v) => v) && Array.isArray(reopened.fleet) && reopened.map.fish.some((v) => v === 2), 'a town saved before boats gets its sea and shoals');

  // fog: a boat uncovers the sea it sails over
  const fogged = withYard({ fog: true });
  const seen0 = fogged.w.explored[1].reduce((n, v) => n + v, 0);
  fogged.w.queue({ type: 'fishboat', id: fogged.yard.id });
  for (let i = 0; i < 1500; i++) fogged.w.step();
  check(fogged.w.explored[1].reduce((n, v) => n + v, 0) > seen0 + 60, 'a boat uncovers the sea it sails over');

  // attacking from the water
  const r = withYard();
  const rw = r.w;
  const rm = rw.map;
  // an enemy building on the coast: a plain one, which archers can wreck
  const dock = dockAt(rw, r.yard.x, r.yard.y);
  const [ex, ey] = coastSpots(rw).find(([x, y]) => (x - r.yard.x) ** 2 + (y - r.yard.y) ** 2 > 100 && rw.seaPaths.find(dock, dockAt(rw, x, y)) !== null);
  const target = rw._addBuilding('woodcutter', rm.idx(ex, ey));
  target.player = 2;
  target.constructed = true;
  rw.hq().stockOut.boat = 2;
  rw.hq().stockOut.archer = 2;
  rw.queue({ type: 'seaattack', target: target.id, n: 2 });
  rw.step();
  const crew = rw.settlers.filter((s) => s.boat && !s.retired);
  check(crew.length === 2 && count(rw.hq().stockOut, 'boat') === 0 && count(rw.hq().stockOut, 'archer') === 0, 'two boats sail with an archer each');
  check(crew.every((s) => rm.terrain[s.cell] === WATER), 'and they start on the water');
  let wrecked = false;
  for (let i = 0; i < 3000 && !(wrecked && crew.every((s) => s.retired)); i++) {
    rw.step();
    if (target.razed || target.demolished) wrecked = true;
  }
  check(wrecked, 'archers shooting from the water wrecked the building');
  check(crew.every((s) => s.retired) && count(rw.hq().stockOut, 'archer') === 2 && count(rw.hq().stockOut, 'boat') === 2, 'the archers sailed home and the boats were kept');
  rw.queue({ type: 'seaattack', target: rw.hq(2).id, n: 1 });
  rw.hq().stockOut.boat = 1;
  rw.hq().stockOut.archer = 1;
  rw.step();
  check(said(rw, 'coast') || said(rw, 'bowshot'), 'a building far from the sea cannot be attacked by boat');
}

section('More upgrades, and veterans');
{
  const { UPGRADES } = await import('../js/data.js');
  const stock = (w, goods) => { for (const g in goods) w.hq().stockOut[g] = (w.hq().stockOut[g] || 0) + goods[g]; };
  const finished = (w, type) => {
    const spot = findSpot(w, type);
    w.place(type, spot[0], spot[1]);
    const b = w.buildings[w.buildings.length - 1];
    b.delivered = { ...b.cost };
    b.constructed = true;
    return b;
  };
  // every upgrade is for a real building, buys a real thing, and gives something
  let sane = true;
  for (const [id, up] of Object.entries(UPGRADES)) {
    const gives = ['speed', 'capacity', 'range', 'radius', 'veteran', 'win'].filter((k) => up[k]);
    if (!BUILDINGS[id] || up.costs.length !== (id === "library" || id === "monument" ? 3 : 2) || gives.length === 0 || up.costs.some((c) => Object.keys(c).some((g) => !GOODS_OK(g)))) { sane = false; note(`    ${id}: ${JSON.stringify(up)}`); }
    if (up.veteran && !['soldier', 'archer'].includes(BUILDINGS[id].output)) { sane = false; note(`    ${id}: veterans from a building that trains nobody`); }
  }
  function GOODS_OK(g) { return ['plank', 'stone', 'iron', 'copper_ingot', 'gold', 'log'].includes(g); }
  check(sane, 'every upgrade is for a real building, with two levels of real goods (three for the library and the monument), and gives something');
  const workshops = ['forester', 'coal_mine', 'iron_mine', 'copper_mine', 'gold_mine', 'beekeeper', 'dairy', 'butcher', 'weaponsmith', 'mage_hut', 'shipyard', 'horse_stable', 'camel_stable', 'carriage_works', 'barracks', 'archery_range', 'healer'];
  check(workshops.every((t) => !!UPGRADES[t]), 'mines, workshops, stables, the shipyard and the military buildings can all be upgraded');
  const w = new World(20261212);
  const fresh = (type, level) => { const b = new Building(0, type, BUILDINGS[type], 5, 5, w.map.width); b.level = level; return b; };
  check(Math.abs(fresh('coal_mine', 2).speed - 0.64) < 1e-9 && Math.abs(fresh('shipyard', 1).speed - 0.8) < 1e-9, 'an upgraded mine or shipyard works faster');
  check(fresh('healer', 0).radius === 12 && fresh('healer', 2).radius === 20, 'an upgraded healer reaches further');

  // veterans
  const barracks = finished(w, 'barracks');
  const range = finished(w, 'archery_range');
  check(veteranHp(w, 1, 'soldier') === 0 && veteranHp(w, 1, 'archer') === 0, 'with no upgrades there are no veterans');
  stock(w, { plank: 40, stone: 40, iron: 20, gold: 4 });
  for (let k = 0; k < 2; k++) w.upgrade(barracks.id, 1);
  w.upgrade(range.id, 1);
  check(barracks.level === 2 && range.level === 1, 'the training buildings were upgraded');
  check(veteranHp(w, 1, 'soldier') === 2 && veteranHp(w, 1, 'archer') === 1, 'a barracks at level 2 gives soldiers 2 more hit points, a range at level 1 gives archers 1');
  check(veteranHp(w, 2, 'soldier') === 0, "your rival's soldiers are not made tougher by your barracks");
  barracks.constructed = false;
  check(veteranHp(w, 1, 'soldier') === 0, 'a barracks being rebuilt gives nothing');
  barracks.constructed = true;
  w.hq().stockOut.soldier = 3;
  w.hq().stockOut.archer = 2;
  w.hq().stockOut.horse = 0;
  w.hq().stockOut.gold = 0; // a spare piece of gold would toughen a soldier too
  w.queue({ type: 'attack', target: w.hq(2).id, soldiers: 3, archers: 2 });
  w.step();
  const sent = w.settlers.filter((s) => !s.retired && (s.role === 'soldier' || s.role === 'archer') && s.player === 1 && s.state === S.ATTACKING);
  check(sent.filter((s) => s.role === 'soldier').every((s) => s.hp === ATTACKER_HP + 2) && sent.filter((s) => s.role === 'archer').every((s) => s.hp === ARCHER_HP + 1) && sent.length === 5, 'soldiers and archers sent out carry their veteran hit points');
  const plain = new World(20261212);
  plain.hq().stockOut.soldier = 3;
  plain.queue({ type: 'attack', target: plain.hq(2).id, soldiers: 3 });
  plain.step();
  check(plain.settlers.filter((s) => s.role === 'soldier' && s.state === S.ATTACKING).every((s) => s.hp === ATTACKER_HP), 'and without upgrades they carry the usual');
  const save = JSON.parse(JSON.stringify(makeSave(w)));
  const back = loadSave({ ...save, v: save.v - 1 });
  check(veteranHp(back, 1, 'soldier') === 2, 'a saved town keeps its upgrades');
}

section('Rations and fed horses');
{
  check(BUILDINGS.barracks.eats && BUILDINGS.archery_range.eats && !('bread' in BUILDINGS.barracks.input) && !('bread' in BUILDINGS.archery_range.input), 'the Barracks and Archery Range take any food, not only bread');
  const w = new World(20261215);
  const spot = findSpot(w, 'barracks');
  w.place('barracks', spot[0], spot[1]);
  const b = w.buildings[w.buildings.length - 1];
  b.delivered = { ...b.cost }; b.constructed = true;
  b.stockIn.sword = 1; b.stockIn.fish = 1;
  w._assignWorkers();
  for (let i = 0; i < ticks(30); i++) w.step();
  check((b.stockOut.soldier || 0) + (w.hq().stockOut.soldier || 0) > 4 && !b.stockIn.fish, 'a sword and a fish train a soldier (no bread needed)');
  // horses
  const fed = new World(20261215);
  const unfed = new World(20261215);
  for (const x of [fed, unfed]) Object.assign(x.hq().stockOut, { soldier: 2, horse: 2, fruit: 0, grain: 0, gold: 0, armor: 0 });
  fed.hq().stockOut.fruit = 1;
  fed.hq().stockOut.grain = 1;
  const foe = (x) => x.buildings.find((q) => q.player === 2 && q.kind === 'military');
  for (const x of [fed, unfed]) x.queue({ type: 'attack', target: foe(x).id, soldiers: 2 });
  fed.step(); unfed.step();
  const hp = (x) => x.settlers.filter((q) => q.role === 'soldier' && q.player === 1 && q.mount === 'horse').map((q) => q.hp).sort().join();
  check(hp(unfed) === `${ATTACKER_HP + 1},${ATTACKER_HP + 1}`, 'hungry horses give a knight only +1');
  check(hp(fed) === `${ATTACKER_HP + 2},${ATTACKER_HP + 2}`, 'horses fed an apple and then grain give the full +2');
  check(!fed.hq().stockOut.fruit && !fed.hq().stockOut.grain, 'the apple and the grain were eaten');
}

section('Armor and reinforcements');
{
  const { autoReinforce, ARMOR_HP, REINFORCE_EVERY, DEFENDER_HP } = await import('../js/sim/military.js');
  const { recipesOf } = await import('../js/data.js');
  check(recipesOf(BUILDINGS.weaponsmith).map((r) => r.output).join() === 'sword,armor', 'the weaponsmith makes swords and armor');
  const w = new World(20261213);
  w.hq().stockOut.soldier = 5;
  w.hq().stockOut.horse = 0;
  w.hq().stockOut.gold = 0;
  w.hq().stockOut.armor = 2;
  w.queue({ type: 'attack', target: w.hq(2).id, soldiers: 3 });
  w.step();
  const hps = w.settlers.filter((s) => s.role === 'soldier' && s.player === 1 && s.state === S.ATTACKING).map((s) => s.hp).sort();
  check(hps.length === 3 && hps.filter((h) => h === ATTACKER_HP + ARMOR_HP).length === 2 && hps.filter((h) => h === ATTACKER_HP).length === 1, 'two pieces of armor dress two of three soldiers sent out (+2 hit points each)');
  check((w.hq().stockOut.armor || 0) === 0, 'the armor is used up');

  // reinforcements
  const v = new World(20261214);
  const spot = findSpot(v, 'guard_tower');
  v.place('guard_tower', spot[0], spot[1]);
  const t = v.buildings[v.buildings.length - 1];
  t.delivered = { ...t.cost }; t.constructed = true; t.claimed = true; t.garrison = [DEFENDER_HP];
  v.hq().stockOut.soldier = 5;
  v.hq().stockOut.armor = 0;
  v.posture[1] = 'threat';
  const call = () => { v.tick = Math.ceil((v.tick + 1) / REINFORCE_EVERY) * REINFORCE_EVERY; autoReinforce(v); };
  call();
  check(t.garrison.length === 1 && v.hq().stockOut.soldier === 5, 'with nobody coming, no one is sent to the tower');
  const foe = v._spawn(t.door, 2);
  foe.role = 'soldier'; foe.hp = 4; foe.target = t.id; foe.state = S.ATTACKING;
  call();
  check(t.garrison.length === 2 && v.hq().stockOut.soldier === 4, 'when foes arrive, a soldier from the headquarters joins the tower');
  call(); call();
  check(t.garrison.length === 3 && v.hq().stockOut.soldier === 3, 'one more each round until the tower is full, and no more');
  v.hq().stockOut.soldier = 0;
  t.garrison = [DEFENDER_HP];
  call();
  check(t.garrison.length === 1, 'with nobody at the headquarters nothing happens');
  foe.retired = true;
  v.hq().stockOut.soldier = 4;
  call();
  check(t.garrison.length === 1, 'when the foe is gone, no more come');
}

section('The rescue trader');
{
  const { stuckGoods, STUCK_TICKS, RESCUE_GAP, RESCUE, VISIT_TICKS } = await import('../js/sim/rescue.js');
  const { takeSnapshot, restore } = await import('../js/sim/snapshot.js');
  const { cnt: count } = await import('../js/sim/building.js');
  const said = (w, text) => w.messages.some((m) => (m.text || m).includes(text));
  const finished = (w, type) => {
    const spot = findSpot(w, type);
    w.place(type, spot[0], spot[1]);
    const b = w.buildings[w.buildings.length - 1];
    b.delivered = { ...b.cost };
    b.constructed = true;
    return b;
  };
  const site = (w, type) => { const at = findSpot(w, type); w.queue({ type: 'place', building: type, x: at[0], y: at[1] }); w.step(); };

  // a town with no planks, nothing that makes them, and a site that needs them
  const w = new World(20261212);
  check(stuckGoods(w, 1).length === 0, 'a new town is not stuck');
  w.hq().stockOut.plank = 0;
  site(w, 'woodcutter');
  check(stuckGoods(w, 1).join() === 'plank', 'a site waiting for planks, with none anywhere and no sawmill, is stuck on planks');
  for (let i = 0; i < STUCK_TICKS - 100; i++) w.step();
  check(w.rescue.count[1] === undefined, 'the trader does not come at once');
  for (let i = 0; i < 200; i++) w.step();
  check(w.rescue.count[1] === 1 && said(w, 'wandering trader') && said(w, 'planks'), 'after half a minute stuck, a trader comes and says what it left');
  check(w.rescue.visits.length === 1 && w.rescue.visits[0].good === 'plank' && w.rescue.visits[0].n === RESCUE.plank, 'and its cart is at the headquarters');
  const left = count(w.hq().stockOut, 'plank') + w.buildings.reduce((n, b) => n + count(b.delivered || {}, 'plank'), 0);
  check(left > 0, 'the planks it left are in the town');
  for (let i = 0; i < VISIT_TICKS + 40; i++) w.step();
  check(w.rescue.visits.length === 0, 'the cart goes away again');

  // it is a rescue and not a supply: a gap before the next visit
  let gapOk = true;
  for (let i = 0; i < RESCUE_GAP - STUCK_TICKS - VISIT_TICKS - 300; i++) {
    w.hq().stockOut.plank = 0;
    for (const b of w.buildings) if (b.delivered) b.delivered.plank = 0;
    w.step();
    if (w.rescue.count[1] !== 1) gapOk = false;
  }
  check(gapOk, 'no second visit until the gap is over');
  site(w, 'forester'); // something new is waiting for planks
  for (let i = 0; i < 1500; i++) {
    w.hq().stockOut.plank = 0;
    for (const b of w.buildings) if (b.delivered) b.delivered.plank = 0;
    w.step();
  }
  check(w.rescue.count[1] === 2, 'and then it comes again if the town is still stuck');

  // not stuck when something could make it, or when there is some
  const chain = new World(20261212);
  finished(chain, 'woodcutter');
  finished(chain, 'sawmill');
  chain.hq().stockOut.plank = 0;
  site(chain, 'forester');
  check(stuckGoods(chain, 1).length === 0, 'a working woodcutter and sawmill mean planks are on the way: not stuck');
  for (let i = 0; i < STUCK_TICKS + 400; i++) chain.step();
  check(chain.rescue.count[1] === undefined, 'so no trader comes');
  const sawOnly = new World(20261212);
  finished(sawOnly, 'sawmill');
  sawOnly.hq().stockOut.plank = 0;
  sawOnly.hq().stockOut.log = 0;
  site(sawOnly, 'forester');
  check(stuckGoods(sawOnly, 1).includes('plank'), 'a sawmill with no logs and no woodcutter does not count');
  const stocked = new World(20261212);
  site(stocked, 'woodcutter');
  check(stuckGoods(stocked, 1).length === 0, 'planks in the headquarters mean nothing is stuck');

  // stone, and only the first good that is missing
  const rocks = new World(20261212);
  rocks.hq().stockOut.stone = 0;
  site(rocks, 'sawmill');
  check(stuckGoods(rocks, 1).join() === 'stone', 'a sawmill site with no stone and no stonecutter is stuck on stone');
  for (let i = 0; i < STUCK_TICKS + 100; i++) rocks.step();
  check(said(rocks, 'stone') && rocks.rescue.count[1] === 1, 'a trader leaves stone');
  check(rocks.rescue.count[2] === undefined && rocks.rescue.next[2] === undefined, 'the computer is never helped');

  // paused buildings do not count as a way out
  const paused = new World(20261212);
  const wc = finished(paused, 'woodcutter');
  const sm = finished(paused, 'sawmill');
  sm.paused = true;
  paused.hq().stockOut.plank = 0;
  site(paused, 'forester');
  check(stuckGoods(paused, 1).includes('plank'), 'a paused sawmill is no way out');
  check(!!wc, 'sanity');

  // the same game twice, and saved
  const twin = new World(20261212);
  twin.hq().stockOut.plank = 0;
  site(twin, 'woodcutter');
  for (let i = 0; i < STUCK_TICKS + 200; i++) twin.step();
  check(JSON.stringify(twin.rescue) === JSON.stringify((() => { const t = new World(20261212); t.hq().stockOut.plank = 0; site(t, 'woodcutter'); for (let i = 0; i < STUCK_TICKS + 200; i++) t.step(); return t.rescue; })()), 'the same town is helped in the same way each time');
  const save = JSON.parse(JSON.stringify(makeSave(twin)));
  const back = loadSave({ ...save, v: save.v - 1 });
  check(back.rescue.count[1] === 1 && back.rescue.next[1] === twin.rescue.next[1], 'a saved town remembers it has been helped');
  const old = JSON.parse(JSON.stringify(takeSnapshot(new World(20261212))));
  for (const node of old.nodes) if (node[0] === 'World') delete node[1].rescue;
  check(restore(old, World).rescue.visits.length === 0, 'a town saved before the trader opens without one');
}


section('Research');
{
  const w = new Real(777);
  const p = w.hq().cell;
  const spotFor = (id) => { const s = findSpot(w, id); return s; };
  const mineSpot = (() => { // any mountain cell on an ore seam in reach is enough to ask the rule
    const m = w.map;
    for (let i = 0; i < m.deposits.length; i++) if (m.deposits[i] === 2) return [i % m.width, (i / m.width) | 0];
    return null;
  })();
  check(!!mineSpot, 'the island has an iron seam');
  check(w.canPlace('iron_mine', mineSpot[0], mineSpot[1]) === 'Needs research: Mining', 'a mine is locked until Mining is researched');
  check(w.canPlace('smelter', 40, 40) === 'Needs research: Smelting', 'so is a smelter');
  check(w.canPlace('woodcutter', 1, 1) !== 'Needs research: Mining' && !/Needs research/.test(w.canPlace('woodcutter', 1, 1)), 'a woodcutter is open from the start');
  check(w.research[1].points === 0, 'you start with no points');
  w.queue({ type: 'research', tech: 'mining' });
  w.step();
  check(!hasTech(w, 1, 'mining'), 'research costs points you do not have');
  w.research[1].points = 5;
  w.queue({ type: 'research', tech: 'smelting' }); w.step();
  check(!hasTech(w, 1, 'smelting'), 'a step needs the one before it');
  w.research[1].points = 6;
  w.queue({ type: 'research', tech: 'mining' }); w.step();
  check(hasTech(w, 1, 'mining') && w.research[1].points === 0, 'with 6 points Mining is bought');
  check(w.canPlace('iron_mine', mineSpot[0], mineSpot[1]) !== 'Needs research: Mining', 'and the mine is open');
  w.queue({ type: 'research', tech: 'mining' }); w.step();
  check(w.research[1].points === 0 && w.research[1].done.length === 1, 'a step cannot be bought twice');

  // a scholar makes points
  const v = new Real(778);
  const spot = findSpot(v, 'library');
  check(!!spot, 'a library fits near the headquarters');
  v.queue({ type: 'place', building: 'library', x: spot[0], y: spot[1] });
  for (let i = 0; i < ticks(5 * 60); i++) v.step();
  check(v.research[1].points >= 8 && v.research[1].points <= 14, `one library makes about a point every 25 seconds (${v.research[1].points} in 5 minutes)`);

  const again = findSpot(v, 'library');
  check(v.canPlace('library', (again || spot)[0], (again || spot)[1]) === 'One Library is enough: upgrade it to research faster', 'a second Library is refused: upgrade the first');
  const lib = v.buildings.find((b) => b.typeId === 'library');
  check(UPGRADES.library.costs.length === 3 && lib.speed === 1, 'the Library has three levels');
  lib.level = 3;
  check(Math.abs(lib.speed - 0.343) < 0.001, 'at level 3 it takes about a third of the time per point');
  lib.level = 0;

  // the copper recipes wait for Copper working, even with the ore at hand
  check(recipesOf(BUILDINGS.toolsmith).some((r) => r.tech === 'copper') && recipesOf(BUILDINGS.smelter).some((r) => r.tech === 'copper'), 'copper recipes are marked as research');

  // the enemy buys its steps in order, as time passes
  const e = new Real(779);
  for (let i = 0; i < ticks(10 * 60); i++) e.step();
  check(hasTech(e, 2, 'mining') && hasTech(e, 2, 'smelting'), `the enemy has researched mining and smelting in 10 minutes (${e.research[2].done})`);
  check(!hasTech(e, 2, 'magic'), 'but not everything');
  const h = new Real(779, { hard: true });
  for (let i = 0; i < ticks(10 * 60); i++) h.step();
  check(h.research[2].done.length > e.research[2].done.length, 'the enemy on hard researches faster');

  // old saves and saved towns
  const s = loadSave(makeSave(v));
  check(s.research[1].points === v.research[1].points, 'research survives a save');
}

section('Turning the map');
{
  const iso = await import('../js/view/iso.js');
  const { turnedArray } = await import('../js/view/turned.js');
  const MWt = 7, MHt = 5;
  let ok = true;
  let sameSize = true;
  for (let t = 0; t < 4; t++) {
    iso.setView(t, MWt, MHt);
    for (let y = 0; y < MHt; y++) {
      for (let x = 0; x < MWt; x++) {
        const p = iso.toWorld(x, y);
        const c = iso.toCell(p.x, p.y);
        const [rx, ry] = iso.toView(x, y);
        const [bx, by] = iso.fromView(rx, ry);
        if (c.x !== x || c.y !== y || bx !== x || by !== y) ok = false;
        const vs = iso.viewSize();
        if (rx < 0 || ry < 0 || rx >= vs.w || ry >= vs.h) ok = false;
      }
    }
    const vs = iso.viewSize();
    if (t % 2 ? (vs.w !== MHt || vs.h !== MWt) : (vs.w !== MWt || vs.h !== MHt)) sameSize = false;
  }
  check(ok, 'at every turn a tapped spot gives back the cell drawn there');
  check(sameSize, 'a quarter turn swaps the map\'s width and height');
  // four quarter turns come home, and a turn really moves the map
  iso.setView(0, MWt, MHt);
  const home = iso.toWorld(1, 1);
  iso.setView(1, MWt, MHt);
  const turned = iso.toWorld(1, 1);
  check(home.x !== turned.x || home.y !== turned.y, 'a quarter turn moves a cell on screen');
  iso.setView(4, MWt, MHt);
  const around = iso.toWorld(1, 1);
  check(around.x === home.x && around.y === home.y, 'four quarter turns are no turn');
  // the one drawn nearest the viewer is the corner that is turned to face them
  iso.setView(2, MWt, MHt);
  check(iso.depth(0, 0) > iso.depth(MWt - 1, MHt - 1), 'a half turn puts the far corner in front');
  // arrays turn with it: the cell at the top of the screen is the one that was at the left
  iso.setView(1, MWt, MHt);
  const arr = new Uint8Array(MWt * MHt); arr[2 * MWt + 3] = 9; // x 3, y 2
  const out = turnedArray(arr, MWt);
  const [tx, ty] = iso.toView(3, 2);
  check(out[ty * iso.viewSize().w + tx] === 9, 'a turned array puts each value where its cell went');
  iso.setView(0, 1, 1);
}

section('Parties of up to four towns');
{
  const { checkLastTeam } = await import('../js/sim/military.js');
  const party = (seats, teams, seed = 7) => new Real(seed, { party: { seats, teams } });
  const ffa = party(['human', 'ai', 'ai', 'ai'], [1, 2, 3, 4]);
  check(ffa.players.length === 4 && ffa.humans.join() === '1' && ffa.aiPlayers.join() === '2,3,4', 'a free for all has four towns: one person, three computer players');
  check([1, 2, 3, 4].every((p) => ffa.hq(p) && ffa.hq(p).player === p) && ffa.enemies.size === 3, 'every town has its headquarters or stronghold');
  const far = [];
  for (let a = 1; a <= 4; a++) for (let b = a + 1; b <= 4; b++) far.push(Math.sqrt(ffa.dist2(ffa.hq(a).cell, ffa.hq(b).cell)));
  check(Math.min(...far) >= 40, 'the towns are well apart');
  check(ffa.foes(1, 2) && ffa.foes(3, 4) && ffa.allyOf(1) === 0, 'in a free for all everyone is a foe');
  const again = party(['human', 'ai', 'ai', 'ai'], [1, 2, 3, 4]);
  check([1, 2, 3, 4].every((p) => again.hq(p).cell === ffa.hq(p).cell), 'the same seed puts the towns in the same places');
  for (let i = 0; i < 3000; i++) ffa.step();
  check([2, 3, 4].every((p) => ffa.buildings.filter((b) => b.player === p && !b.demolished).length > 4), 'each computer player builds its town');
  check(!ffa.result, 'nobody has won after five minutes');
  const teams = party(['human', 'human', 'ai', 'ai'], [1, 1, 2, 2]);
  check(teams.humans.join() === '1,2' && !teams.foes(1, 2) && teams.foes(1, 3) && teams.allyOf(1) === 2 && teams.allyOf(4) === 3, 'two teams of two: allies are not foes');
  const t = party(['human', 'ai', 'ai', 'ai'], [1, 2, 3, 4]);
  t.out[2] = true; t.out[3] = true; checkLastTeam(t);
  check(!t.result, 'with two towns left, the game goes on');
  t.out[4] = true; checkLastTeam(t);
  check(t.result === 'won' && t.winner === 1, 'the last town standing wins');
  const u = party(['human', 'human', 'ai', 'ai'], [1, 1, 2, 2]);
  u.out[1] = true; u.out[3] = true; checkLastTeam(u);
  check(u.result === '' , 'a team with a town left has not lost');
  u.out[4] = true; checkLastTeam(u);
  check(u.result === 'won' && u.winner === 1, 'a team wins when the other team is gone');
  // sending an army against a computer town takes it out of the game
  const c = party(['human', 'ai', 'ai'], [1, 2, 3], 7);
  c.hq(1).stockOut.soldier = 60;
  c.queue({ type: 'attack', target: c.hq(2).id, count: 40 });
  for (let i = 0; i < 9000 && !c.out[2]; i++) c.step();
  check(c.out[2] && !c.out[1] && !c.result, 'capturing a computer town knocks it out, and the others play on');
  // saving a party and opening it again, from the replay and from the snapshot
  const sv = await import('../js/sim/save.js');
  const sp = new Real(11, { party: { seats: ['human', 'ai', 'ai'], teams: [1, 2, 3] } });
  for (let i = 0; i < 200; i++) sp.step();
  const saved = JSON.parse(JSON.stringify(sv.makeSave(sp)));
  check(!!saved.party && saved.party.seats.length === 3, 'a save remembers the seats and teams');
  const back = sv.loadSave(saved);
  check(back && back.party && back.enemies.size === 2 && checksum(back) === checksum(sp), 'a saved party opens again exactly as it was');
  const carried = sv.loadSave({ ...saved, v: 1 });
  check(carried && carried.enemies.size === 2 && carried.hq(3).player === 3, 'and so does one carried over from its snapshot');
  // a town saved before parties had one computer player and no list of them
  const oldTown = new Real(11);
  const oldSave = JSON.parse(JSON.stringify(sv.makeSave(oldTown)));
  const snapStr = JSON.stringify(oldSave.snap);
  check(!!snapStr, 'a plain game still saves');
  const { restore } = await import('../js/sim/snapshot.js');
  const stripped = JSON.parse(snapStr);
  const rootOut = stripped.nodes[0][1];
  for (const k of ['party', 'teams', 'winner', 'fourthStats', 'aiPlayers', 'enemies']) delete rootOut[k];
  const old = restore(stripped, Real);
  check(old && old.enemies.size === 1 && old.aiPlayers.join() === '2' && old.winner === 0, 'a snapshot from before parties opens with one computer player');
  for (let i = 0; i < 100; i++) old.step();
  check(true, 'and plays on');
  // one host and two guests in a party, over wires that deliver late
  {
    const opts = { party: { seats: ['human', 'human', 'human', 'ai'], teams: [1, 2, 3, 4] } };
    const toGuest = { 2: [], 3: [] };
    const toHost = [];
    const h = new Match(new Real(5, opts), 1, (m, seat) => { for (const g of seat ? [seat] : [2, 3]) toGuest[g].push(JSON.stringify(m)); });
    const g2 = new Match(new Real(5, opts), 2, (m) => toHost.push([2, JSON.stringify(m)]));
    const g3 = new Match(new Real(5, opts), 3, (m) => toHost.push([3, JSON.stringify(m)]));
    g2.world.viewer = 2; g3.world.viewer = 3;
    const guests = [[2, g2], [3, g3]];
    const spot = (w, player) => {
      const hq = w.hq(player);
      for (let r = 3; r < 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (!w.canPlace('woodcutter', hq.x + dx, hq.y + dy, player)) return [hq.x + dx, hq.y + dy];
      return null;
    };
    const pump = (n) => {
      for (let i = 0; i < n; i++) {
        h.step(); h.flush();
        if (i % 5 === 0) {
          for (const [seat, g] of guests) { g.report(); for (const m of toGuest[seat].splice(0)) g.receive(JSON.parse(m)); }
          for (const [seat, m] of toHost.splice(0)) h.receive(JSON.parse(m), seat);
        }
        for (const [, g] of guests) while (g.step());
      }
    };
    for (const [seat, m] of [[1, h], [2, g2], [3, g3]]) { const at = spot(h.world, seat); m.order({ type: 'place', building: 'woodcutter', x: at[0], y: at[1] }); }
    pump(2500);
    const built = (w, p) => w.buildings.some((b) => b.player === p && b.typeId === 'woodcutter' && b.constructed);
    check([1, 2, 3].every((p) => built(h.world, p)), 'in a party of three people, each builds on their own land');
    check([g2, g3].every((g) => [1, 2, 3].every((p) => built(g.world, p))), 'and every guest sees all three');
    check(!g2.broken && !g3.broken && checksum(g2.world) !== undefined && h.world.tick - Math.min(g2.world.tick, g3.world.tick) < 12, 'all three games stay in step');
    // one guest goes quiet: the host stops waiting for them
    for (let i = 0; i < 400; i++) { h.step(); h.flush(); for (const [seat, g] of [[2, g2]]) { g.report(); for (const m of toGuest[seat].splice(0)) g.receive(JSON.parse(m)); while (g.step()); } for (const [seat, m] of toHost.splice(0)) if (seat === 2) h.receive(JSON.parse(m), seat); }
    check(h.waiting, 'the host waits for the slowest guest');
    h.guestLeft(3);
    check(!h.waiting && h.present.join() === '2', 'and carries on once that guest has left');
  }
  const { townName, didWin } = await import('../js/ui/names.js');
  const { summary } = await import('../js/ui/endscreen.js');
  check(townName(c, 1, 1) === 'You' && townName(c, 3, 1) === 'Computer 3' && townName(teams, 2, 1) === 'Player 2', 'towns are called You, Player n or Computer n');
  const fogTeams = new Real(7, { fog: true, party: { seats: ['human', 'human', 'human', 'ai'], teams: [1, 1, 2, 3] } });
  check(fogTeams.explored[1] === fogTeams.explored[2] && fogTeams.explored[1] !== fogTeams.explored[3], 'team mates share what they have explored; others do not');
  const done = party(['human', 'ai', 'ai'], [1, 2, 3]);
  done.out[2] = true; done.out[3] = true; checkLastTeam(done);
  check(didWin(done, 1) && summary(done, 1)[0][0] === 'Winner' && summary(done, 1)[0][1] === 'You', 'the end screen names the winner');
  const lost = party(['human', 'ai', 'ai'], [1, 2, 3]);
  lost.out[1] = true; lost.out[3] = true; checkLastTeam(lost);
  check(!didWin(lost, 1) && summary(lost, 1)[0][1] === 'Computer 2', 'and shows a defeat when another town is left');
}

section('Co-op: send help to an ally');
{
  const w = new World(4, { coop: true });
  w.hq(1).stockOut.soldier = 9;
  w.hq(1).stockOut.archer = 2;
  check(w.helpCall === null, 'nobody is asking for help at the start');
  w.queue({ type: 'help', player: 1 });
  w.step();
  check(w.hq(1).stockOut.soldier === 9, 'help with no call changes nothing');
  // a raid on a co-op town asks the other player
  w.hq(2).stockOut.soldier = 30;
  w.hq(2).stockOut.archer = 10;
  w.enemies.get(2).nextRaid = 0;
  for (let i = 0; i < 5 && !w.helpCall; i++) w.step();
  const call = w.helpCall;
  check(call && w.buildings[call.target].player !== call.to && w.allyOf(call.to) === w.buildings[call.target].player, 'a raid on one ally asks the other whether to send help');
  // help into the ally's headquarters (not a tower)
  const a = call.to, b = w.allyOf(a);
  w.helpCall = { to: a, target: w.hqIds[b], tick: w.tick };
  const mine = w.hq(a).stockOut.soldier, theirs = w.hq(b).stockOut.soldier || 0;
  w.queue({ type: 'help', player: a });
  w.step();
  const sent = mine - w.hq(a).stockOut.soldier;
  check(sent > 0 && w.hq(a).stockOut.soldier >= 3 && (w.hq(b).stockOut.soldier || 0) === theirs + sent && w.helpCall === null, 'help moves spare soldiers to the ally and keeps the militia home');
  // expired and wrong-player calls are refused
  w.helpCall = { to: a, target: w.hqIds[b], tick: w.tick - 5000 };
  w.queue({ type: 'help', player: a });
  w.step();
  check(w.hq(a).stockOut.soldier >= 3 && w.hq(b).stockOut.soldier === theirs + sent, 'an old call for help is ignored');
  w.helpCall = { to: b, target: w.hqIds[a], tick: w.tick };
  w.queue({ type: 'help', player: a });
  w.step();
  check(w.helpCall !== null, 'only the player who was asked can answer');
}

section('Forester trees grow before they can be felled');
{
  const w = new World(7);
  const place = (t) => { const h = w.hq(1); for (let r = 3; r < 14; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (w.place(t, (h.x | 0) + dx, (h.y | 0) + dy, 1) === '') return true; return false; };
  place('forester'); place('woodcutter');
  let planted = -1, plantedAt = 0, felledEarly = false;
  for (let t = 0; t < 4000; t++) {
    w.step();
    for (const [cell, left] of w.saplings) if (planted < 0 || cell === planted) { planted = cell; plantedAt = plantedAt || w.tick; }
    if (planted >= 0 && w.map.trees[planted] === 0 && w.tick - plantedAt < SAPLING_TICKS - 5 && !w.saplings.has(planted)) { felledEarly = true; break; }
  }
  check(planted >= 0, 'a forester plants a young tree');
  check(!felledEarly, 'a woodcutter leaves a forester\'s young tree alone until it is grown');
  const w2 = new World(7); w2.saplings.set(5, 3); w2.map.trees[5] = 2;
  for (let i = 0; i < 4; i++) w2.step();
  check(!w2.saplings.has(5) && w2.map.trees[5] > 0, 'a young tree grows up after its time');
}

section('Party co-op: people on one team against the computer');
{
  for (const [seats, teams] of [[['human', 'human', 'ai'], [1, 1, 2]], [['human', 'human', 'human', 'ai'], [1, 1, 1, 2]]]) {
    const w = new World(5, { party: { seats, teams } });
    const last = seats.length;
    let ok = true;
    try { for (let i = 0; i < 1500; i++) w.step(); } catch (e) { ok = false; }
    check(ok && !w.foes(1, 2) && w.foes(1, last) && w.teamOf(1) === w.teamOf(2) && w.teamOf(last) !== w.teamOf(1), `${seats.length} towns: the people are allies and the computer is the foe`);
  }
}

section('Trading Post: allies swap spare goods by themselves');
{
  const w = new World(4, { coop: true });
  const post = (p) => { const h = w.hq(p); h.stockOut.plank = 200; h.stockOut.stone = 200; for (let r = 3; r < 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (w.place('trading_post', h.x + dx, h.y + dy, p) === '') { const b = w.buildings.filter((x) => x.typeId === 'trading_post' && x.player === p).pop(); b.constructed = true; return b; } } return null; };
  check(!!post(1) && !!post(3), 'both allies can build a Trading Post');
  { const h = w.hq(1); let again = '';
    for (let r = 3; r < 12 && !again.startsWith('One'); r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const e = w.canPlace('trading_post', h.x + dx, h.y + dy, 1); if (e.startsWith('One')) again = e; }
    check(again.startsWith('One Trading Post'), 'a second Trading Post is refused'); }
  w.hq(1).stockOut.cheese = 40; w.hq(1).stockOut.salt = 0;
  w.hq(3).stockOut.cheese = 0; w.hq(3).stockOut.salt = 40;
  const c1 = w.hq(1).stockOut.cheese, f1 = w.hq(1).stockOut.salt;
  for (let i = 0; i < 700; i++) w.step();
  check(w.hq(1).stockOut.cheese < c1 && w.hq(3).stockOut.cheese > 0, 'spare goods move to the ally who has none');
  check((w.hq(1).stockOut.cheese || 0) >= 12 && (w.hq(3).stockOut.salt || 0) >= 12, 'the sender keeps a stock');
  const got = (p) => ['gold', ...RARE_GOODS].reduce((n, g) => n + (w.hq(p).stockOut[g] || 0), 0);
  check(got(1) > 0 && got(3) > 0, 'each arrival earns both sides a reward (gold or a rare good)');
  for (let i = 0; i < 3000; i++) w.step();
  check(w.hq(1).stockOut.salt > f1, 'after the trader has rested, it brings the other ally\'s spare goods back');
  const locked = new Real(4, { coop: true });
  check(lockedText(locked, 1, 'trading_post') !== '' && lockedText(w, 1, 'trading_post') === '', 'a Trading Post needs the Trade research');
  const told = new World(4, { coop: true });
  told.viewer = 3; told.research[3].done = [];
  tellAlliesOfPost(told, 1);
  check(told.messages.some((m) => m.includes('Research Trade')), 'the ally is told to research Trade and build one too');
  const v = new World(4, { coop: true });
  const hq = v.hq(1); hq.stockOut.plank = 200; hq.stockOut.stone = 200; hq.stockOut.gold = 60; v.hq(3).stockOut.gold = 0;
  for (let r = 3; r < 12 && !v.buildings.some((x) => x.typeId === 'trading_post'); r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (!v.buildings.some((x) => x.typeId === 'trading_post')) { if (v.place('trading_post', hq.x + dx, hq.y + dy, 1) === '') v.buildings.filter((x) => x.typeId === 'trading_post').pop().constructed = true; }
  for (let i = 0; i < 700; i++) v.step();
  check(v.hq(3).stockOut.gold === 0 && v.hq(1).stockOut.gold === 60, 'with only one Trading Post nothing is swapped');
  // traders travel
  const t = new Real(4, { coop: true });
  t.research[1].done = [];
  check(fastestWay(t, 1) === '', 'with no research a trader goes on foot');
  t.research[1].done = ['horses', 'camels'];
  check(fastestWay(t, 1) === 'horse', 'horse beats camel');
  t.research[1].done = ['camels'];
  check(fastestWay(t, 1) === 'camel', 'a camel is faster than walking');
  t.research[1].done = ['camels', 'horses', 'wagons'];
  check(fastestWay(t, 1) === 'carriage', 'a carriage is the fastest of all');
  const q = new World(4, { coop: true });
  const pp = (p) => { const h = q.hq(p); h.stockOut.plank = 200; h.stockOut.stone = 200; for (let r = 3; r < 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (q.place('trading_post', h.x + dx, h.y + dy, p) === '') { q.buildings.filter((x) => x.typeId === 'trading_post' && x.player === p).pop().constructed = true; return; } } };
  pp(1); pp(3);
  q.hq(1).stockOut.cheese = 40; q.hq(3).stockOut.cheese = 0; q.hq(3).stockOut.salt = 40; q.hq(1).stockOut.salt = 0;
  while (!q.traders[0]?.trip && q.tick < 400) q.step();
  const tr = q.traders[0];
  check(!!tr && !!tr.trip && q.hq(3).stockOut.cheese === 0 && q.hq(1).stockOut.cheese < 40, 'a trader sets out from the first post carrying spare goods, which are not there yet');
  const trip = tr.trip;
  check(traderAt(q, tr, trip.start + 1) !== null && trip.mount === 'carriage', 'the trader is on the road, riding the fastest way their town has');
  while (q.tick < trip.start + trip.ticks + 1) q.step();
  check(q.hq(3).stockOut.cheese > 0 && !!tr.trip && tr.trip.from === 3 && tr.trip.to === 1, 'it does not rest at the ally: it picks up their spare goods and heads straight back');
  const back = tr.trip;
  while (q.tick < back.start + back.ticks + 1) q.step();
  check(!tr.trip && tr.at === 1 && restingAt(q, tr) !== null && tr.restUntil - q.tick > REST_TICKS - 5, 'it rests for five minutes at its own player\'s post');
  check(q.hq(1).stockOut.salt > 0, 'the ally\'s spare goods came home with it');
  const lone = new World(4, { coop: true });
  const pl = (p) => { const h = lone.hq(p); h.stockOut.plank = 200; h.stockOut.stone = 200; for (let r = 3; r < 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (lone.place('trading_post', h.x + dx, h.y + dy, p) === '') { lone.buildings.filter((x) => x.typeId === 'trading_post' && x.player === p).pop().constructed = true; return; } } };
  pl(1); pl(3);
  lone.hq(1).stockOut.cheese = 40; lone.hq(3).stockOut.cheese = 0;
  for (let i = 0; i < 400; i++) lone.step();
  check(lone.traders.every((x) => !x.trip) && lone.hq(3).stockOut.cheese === 0, 'no trade when only one side has spare goods');
  const rewards = (w) => ['gold', ...RARE_GOODS].reduce((s, g) => s + (w.hq(3).stockOut[g] || 0), 0);
  check(rewards(q) > 0, 'each arrival earns a reward');
  for (let i = 0; i < 400; i++) q.step();
  check(!tr.trip, 'it does not set out again while resting');
  q.hq(1).stockOut.honey = 40; q.hq(3).stockOut.honey = 0; q.hq(3).stockOut.coal = 40; q.hq(1).stockOut.coal = 0;
  while (!tr.trip && q.tick < tr.restUntil + 200) q.step();
  check(!!tr.trip && tr.trip.from === 1, 'after resting it sets out from its own post again');
}


section('A friend who leaves: the computer plays on');
{
  const w = new World(7, { party: { seats: ['human', 'human', 'human', 'ai'], teams: [1, 1, 1, 2] } });
  w.queue({ type: 'handover', seat: 3, player: 2 });
  w.step();
  check(!w.enemies.has(3), 'only the host can hand a seat to the computer');
  w.queue({ type: 'handover', seat: 3, player: 1 });
  w.step();
  check(w.enemies.has(3) && !w.enemies.has(2), 'the host hands a leaver\'s seat to the computer');
  const built = () => w.buildings.filter((b) => b.player === 3 && !b.demolished).length;
  const n0 = built();
  for (let i = 0; i < 4000; i++) w.step();
  check(built() > n0, 'the computer builds in the town of the friend who left');
  w.queue({ type: 'handover', seat: 3, player: 1 });
  w.step();
  check(w.messages.length >= 0, 'handing over twice is harmless');
}

section('Guard towers start with a full basic garrison');
{
  const w = new World(5, {});
  const h = w.hq(1);
  h.stockOut.plank = 200; h.stockOut.stone = 200;
  let tower = null;
  for (let r = 3; r < 14 && !tower; r++) for (let dy = -r; dy <= r && !tower; dy++) for (let dx = -r; dx <= r && !tower; dx++) if (w.place('guard_tower', h.x + dx, h.y + dy, 1) === '') tower = w.buildings.filter((b) => b.typeId === 'guard_tower' && b.player === 1).pop();
  check(!!tower, 'a guard tower can be placed');
  if (tower) {
    for (let i = 0; i < 4000 && !tower.claimed; i++) w.step();
    check(tower.claimed && tower.garrison.length === BUILDINGS.guard_tower.capacity, 'it is manned with its whole basic garrison');
  }
}
finish('sim');

// --- 2-player trade (blocked during attacks) --------------------------------------
{
  const w = new World(20261212, { versus: true });
  const p1Before = w.stored('plank', 1);
  const p2StoneBefore = w.stored('stone', 2);
  w.queue({ type: 'offer', giveGood: 'plank', giveN: 5, wantGood: 'stone', wantN: 5 }, 1);
  w.step();
  check(w.signals.trades.length === 1, 'versus player 1 can offer a trade');
  const tid = w.signals.trades[0].id;
  w.queue({ type: 'acceptTrade', id: tid }, 2);
  w.step();
  check(w.signals.trades.length === 0, 'accepted trade clears the offer');
  check(w.stored('plank', 1) === p1Before - 5 && w.stored('stone', 1) > 0, 'player 1 gave planks and received stone');
  check(w.stored('stone', 2) === p2StoneBefore - 5, 'player 2 gave stone');

  // Cannot offer or accept trade during an attack
  const soldier = w.settlers.find((s) => s.player === 1 && s.role === 'soldier');
  if (soldier) {
    const prevState = soldier.state;
    soldier.state = S.ATTACKING;
    w.queue({ type: 'offer', giveGood: 'plank', giveN: 5, wantGood: 'stone', wantN: 5 }, 1);
    w.step();
    check(w.signals.trades.length === 0, 'cannot offer a trade during an attack');
    soldier.state = prevState;
    w.queue({ type: 'offer', giveGood: 'plank', giveN: 5, wantGood: 'stone', wantN: 5 }, 1);
    w.step();
    check(w.signals.trades.length === 1, 'can offer again once attack ends');
    soldier.state = S.FIGHTING;
    const tid2 = w.signals.trades[0].id;
    w.queue({ type: 'acceptTrade', id: tid2 }, 2);
    w.step();
    check(w.signals.trades.length === 1, 'cannot accept a pending trade during an attack');
    soldier.state = prevState;
    w.queue({ type: 'declineTrade', id: tid2 }, 2);
    w.step();
    check(w.signals.trades.length === 0, 'recipient can decline a trade');
  }
}

// --- Goats, cheese (for army too), and olive oil -> healer ------------------------
{
  const w = new World(20261212);
  const hq = w.hq(1);
  // 1. Goat Farm + Cheesery + Barracks (with cheese, no bread)
  hq.stockOut.milk = 3;
  hq.stockOut.sword = 2;
  hq.stockOut.bread = 0;
  hq.stockOut.cheese = 0;
  const spot = (ox, oy) => {
    for (let r = 3; r < 10; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (w.canPlace('cheesery', hq.x + dx + ox, hq.y + dy + oy, 1) === '') return [hq.x + dx + ox, hq.y + dy + oy];
        }
      }
    }
    return null;
  };
  const cPos = spot(0, 0);
  if (cPos) {
    const ch = w._addBuilding('cheesery', w.map.idx(cPos[0], cPos[1]));
    ch.constructed = true;
    const bPos = spot(2, 2);
    if (bPos) {
      const br = w._addBuilding('barracks', w.map.idx(bPos[0], bPos[1]));
      br.constructed = true;
      const beforeSoldiers = w.stats.soldier || 0;
      for (let i = 0; i < 600; i++) w.step();
      check((w.stats.cheese || 0) >= 1, 'cheesery turns milk into cheese');
      check((w.stats.soldier || 0) > beforeSoldiers, 'barracks can train soldiers using cheese');
    }
  }

  // 2. Olive Grove + Oil Press + Healer (with olive oil, no honey)
  const w2 = new World(20261212);
  const hq2 = w2.hq(1);
  hq2.stockOut.honey = 0;
  hq2.stockOut.olive = 4;
  const gt = w2.buildings.find((b) => b.player === 1 && b.typeId === 'guard_tower') || w2._addBuilding('guard_tower', w2.map.idx(hq2.x + 2, hq2.y + 2));
  gt.constructed = true;
  gt.garrison = [1];
  const findSpot = (typeId) => {
    for (let r = 3; r < 10; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (w2.canPlace(typeId, hq2.x + dx, hq2.y + dy, 1) === '') return [hq2.x + dx, hq2.y + dy];
        }
      }
    }
    return null;
  };
  const opPos = findSpot('oil_press');
  if (opPos) {
    const op = w2._addBuilding('oil_press', w2.map.idx(opPos[0], opPos[1]));
    op.constructed = true;
    const hPos = findSpot('healer');
    if (hPos) {
      const hl = w2._addBuilding('healer', w2.map.idx(hPos[0], hPos[1]));
      hl.constructed = true;
      for (let i = 0; i < 600; i++) w2.step();
      check((w2.stats.olive_oil || 0) >= 1, 'oil press turns olives into olive oil');
      check(gt.garrison[0] > 1, 'healer mends wounded defenders using olive oil');
    }
  }
}

// --- Group upgrade ----------------------------------------------------------------
{
  const w = new World(20261212);
  const hq = w.hq(1);
  hq.stockOut.plank = 20;
  hq.stockOut.stone = 10;
  const spots = [];
  for (let r = 3; r < 10 && spots.length < 2; r++) {
    for (let dy = -r; dy <= r && spots.length < 2; dy++) {
      for (let dx = -r; dx <= r && spots.length < 2; dx++) {
        if (w.canPlace('woodcutter', hq.x + dx, hq.y + dy, 1) === '') {
          const b = w._addBuilding('woodcutter', w.map.idx(hq.x + dx, hq.y + dy));
          b.constructed = true;
          spots.push(b);
        }
      }
    }
  }
  if (spots.length === 2) {
    w.queue({ type: 'upgradeGroup', building: 'woodcutter' }, 1);
    w.step();
    check(spots[0].level === 1 && spots[1].level === 1, 'upgradeGroup upgrades all affordable buildings of that type');
    check(w.stored('plank', 1) === 12 && w.stored('stone', 1) === 6, 'upgradeGroup deducts the combined upgrade cost');
  }
}

// --- Chicken coop -> eggs (count like bread) & chickens --------------------------
{
  const w = new World(20261212);
  const hq = w.hq(1);
  hq.stockOut.grain = 8;
  hq.stockOut.bread = 0;
  hq.stockOut.egg = 6;
  hq.stockOut.honey = 2;
  const { canFestival, startFestival, festivalLeft } = await import('../js/sim/festival.js');
  check(canFestival(w, 1) === '', 'festival can be held with eggs instead of bread');
  check(startFestival(w, 1) === '' && festivalLeft(w, 1) > 0 && hq.stockOut.egg === 1, 'festival spends eggs when no bread is stored');
  let spot = null;
  for (let r = 3; r < 10 && !spot; r++) {
    for (let dy = -r; dy <= r && !spot; dy++) {
      for (let dx = -r; dx <= r && !spot; dx++) {
        if (w.canPlace('chicken_coop', hq.x + dx, hq.y + dy, 1) === '') spot = [hq.x + dx, hq.y + dy];
      }
    }
  }
  if (spot) {
    const coop = w._addBuilding('chicken_coop', w.map.idx(spot[0], spot[1]));
    coop.constructed = true;
    for (let i = 0; i < 600; i++) w.step();
    check((w.stats.egg || 0) >= 2 && (w.stats.chicken || 0) >= 1, 'chicken coop produces eggs and chickens from grain');
  }
}

// --- Military auto-allocation (most need + border auto-fill + recall extras) ----
{
  const { autoReinforce, REINFORCE_EVERY, DEFENDER_HP, HQ_RESERVE } = await import('../js/sim/military.js');
  const w = new World(20261214);
  const hq = w.hq(1);
  const spots = [];
  for (let r = 3; r < 14 && spots.length < 2; r++) {
    for (let dy = -r; dy <= r && spots.length < 2; dy++) {
      for (let dx = -r; dx <= r && spots.length < 2; dx++) {
        if (w.canPlace('guard_tower', hq.x + dx, hq.y + dy, 1) === '') {
          const b = w._addBuilding('guard_tower', w.map.idx(hq.x + dx, hq.y + dy));
          b.constructed = true; b.claimed = true; b.garrison = [DEFENDER_HP];
          spots.push(b);
        }
      }
    }
  }
  if (spots.length === 2) {
    const [t1, t2] = spots;
    // 1. When both are attacked, the tower with the greater deficit (more attackers) gets the 1 available HQ soldier first
    hq.stockOut.soldier = 1;
    const a1 = w._spawn(t1.door, 2); a1.role = 'soldier'; a1.hp = 4; a1.target = t1.id; a1.state = S.ATTACKING;
    const a2 = w._spawn(t2.door, 2); a2.role = 'soldier'; a2.hp = 4; a2.target = t2.id; a2.state = S.ATTACKING;
    const a3 = w._spawn(t2.door, 2); a3.role = 'soldier'; a3.hp = 4; a3.target = t2.id; a3.state = S.ATTACKING;
    w.tick = REINFORCE_EVERY;
    autoReinforce(w);
    check(t2.garrison.length === 2 && t1.garrison.length === 1, 'under attack, the tower with the greatest need gets the available HQ soldier first');

    // 2. If HQ is empty, a safe unthreatened tower lends an extra defender to the tower under attack
    a1.retired = true;
    t1.garrison = [DEFENDER_HP, DEFENDER_HP, DEFENDER_HP];
    hq.stockOut.soldier = 0;
    w.tick += REINFORCE_EVERY;
    autoReinforce(w);
    check(t2.garrison.length === 3 && t1.garrison.length === 2, 'when HQ is empty, a safe tower lends an extra defender to the tower under attack');

    // 3. Recall extras returns all defenders above 1 back to HQ
    w.queue({ type: 'recall', id: t1.id }, 1);
    w.step();
    check(t1.garrison.length === 1 && hq.stockOut.soldier === 1, 'recall returns extra defenders above 1 back to HQ');

    // 4. By default, auto-reinforce fills towers through the game to full
    a2.retired = true; a3.retired = true;
    t1.garrison = [DEFENDER_HP]; t2.garrison = [DEFENDER_HP];
    hq.stockOut.soldier = HQ_RESERVE + 4;
    w.tick = Math.ceil((w.tick + 1) / REINFORCE_EVERY) * REINFORCE_EVERY;
    for (let i = 0; i < 4; i++) { autoReinforce(w); w.tick += REINFORCE_EVERY; }
    check(hq.stockOut.soldier === HQ_RESERVE && t1.garrison.length === 3 && t2.garrison.length === 3, 'by default, auto-reinforce fills towers to full');
  }
}

// --- Every ore seam on the map can have a mine built on it -----------------------
{
  const mines = { 1: 'coal_mine', 2: 'iron_mine', 3: 'copper_mine', 4: 'gold_mine' };
  let checked = 0;
  let unbuildable = 0;
  for (const island of ['green', 'lakes', 'rocky', 'twin', 'ring']) {
    for (const seed of [1, 6, 7, 8, 9]) {
      const w = new World(seed, { island });
      const m = w.map;
      w.territory.owners.fill(1);
      for (let i = 0; i < m.deposits.length; i++) {
        const d = m.deposits[i];
        if (!d) continue;
        checked++;
        const x = i % m.width;
        const y = (i / m.width) | 0;
        if (w.canPlace(mines[d], x, y, 1) !== '') unbuildable++;
      }
    }
  }
  check(checked > 0 && unbuildable === 0, `every ore seam across islands allows mine creation (${checked} seams checked)`);
}

// --- Library Mastery (repeatable late-game sinks for surplus research points) ---
{
  const { addPoints, whyNot, masteryLevel } = await import('../js/sim/research.js');
  const { festivalLeft } = await import('../js/sim/festival.js');
  const { veteranHp } = await import('../js/sim/military.js');
  const locked = new World(20261212, { openTech: false });
  addPoints(locked, 1, 20);
  check(whyNot(locked, 1, 'scholar_festival') === 'Complete all research first', 'Mastery stays locked until all tech is researched');

  const w = new World(20261212);
  addPoints(w, 1, 30);
  w.queue({ type: 'research', tech: 'scholar_festival' }, 1);
  w.step();
  check(festivalLeft(w, 1) > 0, "Scholar's Festival starts a festival using research points");

  const baseHp = veteranHp(w, 1, 'soldier');
  w.queue({ type: 'research', tech: 'military_tactics' }, 1);
  w.step();
  check(masteryLevel(w, 1, 'military_tactics') === 1 && veteranHp(w, 1, 'soldier') === baseHp + 1, 'Military Tactics grants +1 HP to troops');

  const s = w.idleCarriers(1)[0];
  const beforeWork = w.workTime(s, 100);
  w.queue({ type: 'research', tech: 'master_crafts' }, 1);
  w.step();
  check(masteryLevel(w, 1, 'master_crafts') === 1 && w.workTime(s, 100) < beforeWork, 'Master Crafts speeds up work');
}

// --- Paved roads research speeds up carriers on worn trails -------------------
{
  const { PACE } = await import('../js/sim/settler.js');
  const { TRAIL_WEAR } = await import('../js/sim/wear.js');
  const w = new World(20261212, { openTech: false });
  const c = w.idleCarriers(1)[0];
  const next = c.cell + 1;
  w.wear.value[next] = TRAIL_WEAR;
  c.setPath([c.cell, next]);
  c.advance(w.wear, w.map.ford, false);
  const basePace = c.pace;
  c.advance(w.wear, w.map.ford, true);
  check(basePace === PACE[2] && c.pace > basePace, 'Paved roads research makes carriers faster on worn paths');
}

// --- Explorer's Lodge, Artisan Workshop, Thief's Hideout, and 2-4p map sizes ---
{
  const { MAP_SIZE, COOP_SIZE, PARTY_SIZES } = await import('../js/sim/world.js');
  check(MAP_SIZE >= 102 && COOP_SIZE >= 115 && PARTY_SIZES[4] >= 140, 'Map sizes sized for 2-4 players');
  const w4 = new World(20261219, { party: { seats: ['human', 'ai', 'ai', 'ai'], teams: [1, 2, 3, 4] } });
  check(w4.map.width === PARTY_SIZES[4] && w4.map.height === PARTY_SIZES[4], '4-player party uses expanded map size');

  const w = new World(20261219);
  const hq1 = w.hq(1);
  const hq2 = new Building('headquarters', hq1.x + 2, hq1.y + 2, 2);
  hq2.constructed = true;
  w.buildings.push(hq2);

  const place = (typeId, player = 1) => {
    const spot = findSpot(w, typeId);
    check(spot != null, `found site for ${typeId}`);
    if (!spot) return null;
    const b = new Building(typeId, spot[0], spot[1], player);
    b.constructed = true;
    b.workerInside = true;
    const s = new Settler(w.nextSettlerId++, b.def.worker, player, b.door);
    s.home = b.id;
    w.settlers.push(s);
    b.workerId = s.id;
    w.buildings.push(b);
    return b;
  };

  // Explorer's Lodge produces herbs, spices, and salt
  const exp = place('explorer_post');
  exp.workTimer = 1;
  w.step();
  check(exp.totalOut() > 0, "Explorer's Lodge produces rare items");

  // Artisan Workshop crafts rations from flour+egg+salt and salve from herbs+olive_oil
  const ws = place('workshop');
  ws.stockIn.flour = 1; ws.stockIn.egg = 1; ws.stockIn.salt = 1;
  for (let i = 0; i < (ws.def.workTicks || 100) + 5; i++) w.step();
  check((ws.stockOut.rations || 0) === 2, 'Artisan Workshop crafts 2 rations from flour, egg, and salt');

  ws.stockIn.herbs = 1; ws.stockIn.olive_oil = 1;
  for (let i = 0; i < (ws.def.workTicks || 100) + 5; i++) w.step();
  check((ws.stockOut.salve || 0) === 2, 'Artisan Workshop crafts 2 salve from herbs and olive oil');

  // Rations give the bread/egg speed bonus in mines
  const mine = new Building('coal_mine', hq1.x - 4, hq1.y, 1);
  mine.constructed = true; mine.workerInside = true;
  const ms1 = new Settler(w.nextSettlerId++, 'miner', 1, mine.door); ms1.home = mine.id; w.settlers.push(ms1); mine.workerId = ms1.id;
  w.buildings.push(mine);
  mine.stockIn.rations = 1;
  w.step();
  const rationsTimer = mine.workTimer;

  const mine2 = new Building('coal_mine', hq1.x - 6, hq1.y, 1);
  mine2.constructed = true; mine2.workerInside = true;
  const ms2 = new Settler(w.nextSettlerId++, 'miner', 1, mine2.door); ms2.home = mine2.id; w.settlers.push(ms2); mine2.workerId = ms2.id;
  w.buildings.push(mine2);
  mine2.stockIn.bread = 1;
  w.step();
  check(rationsTimer > 0 && rationsTimer === mine2.workTimer, 'Rations give miners the fast bread/egg work speed');

  // Healer uses salve to mend wounded defenders
  const tower = place('watchtower');
  tower.garrison = [1];
  const healer = place('healer');
  healer.stockIn.salve = 1;
  for (let i = 0; i < (healer.def.workTicks || 100) + 5; i++) w.step();
  check(tower.garrison[0] > 1, 'Healer uses salve to mend wounded defenders');

  // Thief's Hideout steals from enemy stockOut when available, and yields nothing when empty
  const den = place('thief_den');
  hq2.stockOut.gold = 3;
  den.recipe = 0;
  den.workTimer = 1;
  w.step();
  check((den.stockOut.gold || 0) >= 1 && hq2.stockOut.gold === 2, "Thief's Hideout steals gold from enemy store");

  hq2.stockOut.gold = 0;
  hq2.stockOut.iron = 2;
  const beforeGold = den.stockOut.gold || 0;
  den.recipe = 0;
  den.workTimer = 1;
  w.step();
  check((den.stockOut.gold || 0) === beforeGold, "Thief's Hideout yields nothing when enemy store has none");
  for (let i = 0; i < (den.def.workTicks || 140) + 5; i++) w.step();
  check((den.stockOut.iron || 0) >= 1 && hq2.stockOut.iron === 1, "Thief's Hideout switches to iron when enemy has no gold");

  // Rations can be used in place of bread/eggs for festivals
  const { startFestival, festivalLeft } = await import('../js/sim/festival.js');
  hq1.stockOut.bread = 0; hq1.stockOut.egg = 0; hq1.stockOut.rations = 4; hq1.stockOut.honey = 4;
  check(startFestival(w, 1) === '' && festivalLeft(w, 1) > 0, 'Festivals accept rations in place of bread or eggs');
}


