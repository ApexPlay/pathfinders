// Headless checks for the simulation. Run with:  node tests/sim.test.js
// Exits with the number of failed checks (0 = all good).
import { World, TICKS_PER_SECOND } from '../js/sim/world.js';
import { makeSave, loadSave } from '../js/sim/save.js';
import { toWorld, toCell } from '../js/view/iso.js';
import { GRASS, WATER, MOUNTAIN } from '../js/sim/map.js';
import { S } from '../js/sim/settler.js';

let failures = 0;
const check = (ok, what) => {
  console.log(`${ok ? '  ok   ' : '  FAIL '} ${what}`);
  if (!ok) failures++;
};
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

// Could a road join a building here to the network? (Roads can't cross forests or buildings.)
function roadCanReach(w, x, y) {
  const cell = w.map.idx(x, y);
  const door = w.map.idx(x + 1, y + 1);
  w.occupancy.set(cell, -1); // stand-in for the building, so the road goes around it
  const ok = [...w.roads.flags.keys(), ...w.roads.inner.keys()].some((c) => w.roads.plan(door, c) !== null);
  w.occupancy.delete(cell);
  return ok;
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
    if (!roadCanReach(w, x, y)) continue;
    return [x, y];
  }
  return null;
}

// Joins a building to the road network: straight to the headquarters if possible,
// otherwise to the nearest flag or road that leads there.
function connect(w, b) {
  if (w.roads.connected(b)) return true;
  const home = w.hq().door;
  const linked = (c) => {
    if (w.roads.flags.has(c)) return w.roads.distance(c, home) < Infinity;
    const seg = w.roads.segments.get(w.roads.inner.get(c));
    return !!seg && w.roads.distance(seg.a, home) < Infinity;
  };
  const others = [...w.roads.flags.keys(), ...w.roads.inner.keys()].filter(linked)
    .sort((p, q) => w.dist2(p, b.door) - w.dist2(q, b.door));
  for (const to of [home, ...others]) {
    if (!w.roads.plan(b.door, to)) continue;
    w.roads.build(b.door, to);
    return true;
  }
  return false;
}

function placeAndConnect(w, type) {
  const spot = findSpot(w, type);
  if (!spot || w.place(type, spot[0], spot[1]) !== '') return false;
  return connect(w, w.buildings[w.buildings.length - 1]);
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
    const b = w.buildings[w.buildings.length - 1];
    const before = w.roads.version;
    // by command, so that saves replay it
    const end = [w.hq().door, ...w.roads.flags.keys(), ...w.roads.inner.keys()].find((c) => c !== b.door && w.roads.plan(b.door, c));
    w.queue({ type: 'road', from: b.door, to: end });
    w.step();
    if (w.roads.version === before || !w.roads.connected(b)) check(false, `road to ${t} (seed ${seed})`);
  }
  return w;
}

console.log('Iso coordinates');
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

console.log('Map');
{
  const w = new World(20261212);
  const n = w.map.width * w.map.height;
  const share = (t) => w.map.terrain.filter((v) => v === t).length / n;
  const trees = w.map.trees.filter((v) => v > 0).length;
  console.log(`    grass ${(share(GRASS) * 100) | 0}%  water ${(share(WATER) * 100) | 0}%  mountain ${(share(MOUNTAIN) * 100) | 0}%  trees ${trees}`);
  check(share(GRASS) > 0.45 && share(WATER) > 0.12 && share(MOUNTAIN) > 0.03, 'island has land, water and mountains');
  check(trees > 150, 'island has forests');
}

console.log('Economy (8 minutes of game time)');
{
  const w = buildTown(20261212);
  const t0 = performance.now();
  for (let i = 0; i < ticks(8 * 60); i++) w.step();
  const ms = performance.now() - t0;
  console.log(`    simulated ${w.tick} ticks in ${ms.toFixed(0)} ms`);
  for (const b of w.buildings) {
    console.log(`    ${b.name}: built=${b.constructed} worker=${b.workerId} in=${JSON.stringify(b.stockIn)} out=${JSON.stringify(b.stockOut)}`);
  }
  console.log(`    produced: ${JSON.stringify(w.stats)}  settlers: ${w.settlers.length}`);
  check(w.buildings.filter((b) => b.player === 1).length === 7, 'all six buildings were placed (plus the HQ)');
  check(w.buildings.every((b) => b.constructed), 'every construction site was finished');
  check((w.stats.log || 0) >= 10, 'woodcutters cut logs');
  check((w.stats.plank || 0) >= 5, 'sawmill turned logs into planks');
  check((w.stats.stone || 0) >= 5, 'stonecutter cut stone');
  const hqOnly = new World(20261212).territory.ownedCount(1);
  check(w.territory.ownedCount(1) > hqOnly, 'manned guard tower grew the territory');
  const negative = w.buildings.some((b) => [...Object.values(b.reservedOut), ...Object.values(b.incoming)].some((v) => v < 0));
  check(!negative, 'no negative reservations');
  check(ms < 5000, `simulation is fast enough (${ms.toFixed(0)} ms)`);
}

console.log('Food chain (10 minutes)');
{
  let w = null;
  for (const seed of [20261212, 1, 42, 777, 123456, 99999, 5, 8]) {
    const t = new World(seed);
    if (findSpot(t, 'fisher')) { w = t; break; }
  }
  check(w !== null, 'found a seed with shore inside the starting territory');
  for (const type of ['farm', 'farm', 'mill', 'bakery', 'fisher']) {
    const spot = findSpot(w, type);
    check(!!spot && placeAndConnect(w, type), `placed and connected ${type}`);
  }
  const before = w.settlers.length;
  for (let i = 0; i < ticks(10 * 60); i++) w.step();
  console.log(`    produced: ${JSON.stringify(w.stats)}  settlers: ${before} -> ${w.settlers.length}`);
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

console.log('Mines, smelter, toolsmith, weaponsmith, barracks (14 minutes)');
{
  const need = ['coal_mine', 'iron_mine', 'fisher'];
  let w = null;
  for (const seed of [20261212, 1, 42, 777, 123456, 99999, 5, 8, 11, 12, 13, 14, 15, 16]) {
    const t = new World(seed);
    if (need.every((n) => findSpot(t, n))) { w = t; break; }
  }
  check(w !== null, 'found a seed with a mountainside and shore inside the starting land');
  if (w) {
    w.hq().stockOut.plank = 60; // enough to build everything without a lumber industry
    w.hq().stockOut.stone = 40;
    const order = ['fisher', 'farm', 'mill', 'bakery', 'coal_mine', 'iron_mine', 'smelter', 'toolsmith', 'weaponsmith', 'barracks'];
    for (const type of order) {
      check(placeAndConnect(w, type), `placed and connected ${type}`);
    }
    for (let i = 0; i < ticks(14 * 60); i++) w.step();
    console.log(`    produced: ${JSON.stringify(w.stats)}  tools in store: ${w.hq().stockOut.tool}`);
    check((w.stats.coal || 0) >= 4 && (w.stats.ore || 0) >= 4, 'mines dug coal and ore');
    check((w.stats.meals || 0) >= 2, 'miners ate before digging');
    check((w.stats.iron || 0) >= 2, 'smelter made iron');
    check((w.stats.tool || 0) >= 1, 'toolsmith made tools');
    check((w.stats.sword || 0) >= 1, 'weaponsmith made swords');
    check((w.stats.soldier || 0) >= 1, 'barracks trained soldiers');
    check(w.buildings.every((b) => !b.def.worker || b.workerId !== -1), 'every building got a worker');
  }
  const bare = new World(20261212);
  bare.hq().stockOut.tool = 0;
  const spot = findSpot(bare, 'woodcutter');
  bare.place('woodcutter', spot[0], spot[1]);
  connect(bare, bare.buildings[bare.buildings.length - 1]);
  for (let i = 0; i < ticks(90); i++) bare.step();
  const wc = bare.buildings.find((b) => b.typeId === 'woodcutter');
  check(wc.constructed && wc.workerId === -1 && wc.noTool, 'without tools a finished building waits for one');
  bare.hq().stockOut.tool = 1;
  for (let i = 0; i < ticks(20); i++) bare.step();
  check(wc.workerId !== -1 && bare.hq().stockOut.tool === 0, 'a tool is used up when a worker starts');
}

console.log('Roads and flags');
{
  const w = new World(20261212);
  const spot = findSpot(w, 'sawmill');
  w.place('sawmill', spot[0], spot[1]);
  const mill = w.buildings[w.buildings.length - 1];
  for (let i = 0; i < ticks(60); i++) w.step();
  check(!w.roads.connected(mill) && !mill.constructed && Object.keys(mill.delivered).length === 0, 'with no road, nothing is delivered');
  check(w.roads.plan(mill.door, mill.door) === null, 'a road needs two different ends');

  check(w.roads.build(mill.door, w.hq().door) === '', 'built a road to the headquarters');
  check(w.roads.connected(mill), 'the building is connected');
  const seg = [...w.roads.segments.values()][0];
  check(seg.path.every((c, k) => k === 0 || k === seg.path.length - 1 || (w.map.isClear(c) && !w.occupancy.has(c))), 'the road crosses nothing');
  const sideSpot = w.map.width * w.map.height;
  check(w.roads.build(-1, sideSpot) !== '', 'a road off the map is refused');
  for (let i = 0; i < 6; i++) w.step();
  check(seg.porter >= 0 && w.settlers[seg.porter].state === S.PORTER, 'the road got a porter');

  const mid = seg.path[seg.path.length >> 1];
  const x = mid % w.map.width;
  const y = (mid / w.map.width) | 0;
  check(w.canPlace('woodcutter', x, y) === 'A road is in the way', 'cannot build on a road');
  for (let i = 0; i < 40; i++) w.step(); // goods are on the move now
  w.roads._split(mid);
  w.roads._changed();
  check(w.roads.segments.size === 2 && w.roads.flags.has(mid), 'a flag splits a road in two');
  check(w.roads.distance(mill.door, w.hq().door) === seg.path.length - 1, 'routing follows both halves');
  for (let i = 0; i < ticks(90); i++) w.step();
  check([...w.roads.segments.values()].every((q) => q.porter >= 0), 'each half has its own porter');
  check(mill.constructed, 'goods passed flag to flag and the building rose');

  // removing a road while goods are on it loses nothing
  w.hq().stockOut.plank = 30;
  const other = findSpot(w, 'mill');
  w.place('mill', other[0], other[1]);
  const second = w.buildings[w.buildings.length - 1];
  check(connect(w, second), 'connected a second building');
  for (let i = 0; i < 30; i++) w.step();
  const planks = () => w.hq().stockOut.plank + (second.delivered.plank || 0)
    + [...w.roads.flags.values()].reduce((n, f) => n + f.queue.filter((q) => q.good === 'plank').length, 0)
    + w.settlers.filter((q) => q.carrying === 'plank').length;
  const total = planks();
  for (const c of [...w.roads.inner.keys()]) if (w.roads.inner.has(c)) w.queue({ type: 'unroad', cell: c });
  w.step();
  for (const c of [...w.roads.flags.keys()]) w.queue({ type: 'unroad', cell: c });
  for (let i = 0; i < ticks(30); i++) w.step();
  check(w.roads.segments.size === 0 && planks() === total, `removing roads keeps every plank (${planks()}/${total})`);
  check(w.settlers.every((q) => q.state !== S.PORTER), 'porters are free again');

  // congestion: a flag never takes more than its injection limit from buildings
  const busy = buildTown(42);
  busy.hq().stockOut.plank = 200;
  let worst = 0;
  for (let i = 0; i < ticks(5 * 60); i++) {
    busy.step();
    for (const f of busy.roads.flags.values()) worst = Math.max(worst, f.queue.length);
  }
  check(worst <= 16, `flags stay small (worst ${worst})`);
}

console.log('Storage');
{
  const w = new World(20261212);
  const spot = findSpot(w, 'storage');
  check(!!spot && placeAndConnect(w, 'storage'), 'placed and connected storage');
  for (let i = 0; i < ticks(90); i++) w.step();
  const store = w.stores()[0];
  check(!!store, 'storage gets built');
  const hq = w.hq();
  check(hq.stockOut.plank === 27 && hq.stockOut.stone === 13, 'storage costs 3 planks and 1 stone');

  const place = (type) => {
    const s = findSpot(w, type);
    w.place(type, s[0], s[1]);
    const b = w.buildings[w.buildings.length - 1];
    check(connect(w, b), `connected ${type}`);
    return b;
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

  hq.stockOut.tool = 0;
  store.stockOut.tool = 1;
  const third = place('woodcutter');
  for (let i = 0; i < ticks(90); i++) w.step();
  check(third.workerId !== -1 && store.stockOut.tool === 0, 'a tool can come from storage');
  check(cutter.constructed && w.stored('log') === (store.stockOut.log || 0) + (hq.stockOut.log || 0), 'stock totals include storage');
}

console.log('Military');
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
  console.log(`    tower: player ${towers[0].player}, garrison ${JSON.stringify(towers[0].garrison)}, stats ${JSON.stringify(w.stats)}`);
  check(towers[0].player === 1 && towers[0].claimed, 'eight soldiers captured the enemy tower');
  check(w.territory.ownedCount(1) > before, 'capturing it gave you its land');
  check(w.hq().stockOut.soldier >= 3, 'surviving soldiers came home');
  const alive = w.settlers.filter((s) => !s.retired && s.player === 1).length;
  check(w.population() === alive, 'population counts only your living settlers');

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
  r.enemy.pool = 6;
  for (let i = 0; i < 7300 + ticks(60); i++) r.step();
  check((r.stats.raids || 0) >= 1, 'the enemy launched a raid');
  check(rt && r.settlers.some((s) => s.player === 2), 'enemy soldiers are on the map');
  check(r.population() === r.settlers.filter((s) => !s.retired && s.player === 1).length, 'enemy soldiers do not count as your settlers');
  for (let i = 0; i < ticks(120); i++) r.step();
  console.log(`    raid result: ${r.result || 'not decided'}, militia ${JSON.stringify(r.hq().garrison)}, stats ${JSON.stringify(r.stats)}`);

  // determinism with commands
  const a = new World(42);
  const b = new World(42);
  for (const x of [a, b]) {
    x.hq().stockOut.soldier = 10;
    x.queue({ type: 'attack', target: x.buildings.find((q) => q.player === 2 && q.kind === 'military').id, count: 6 });
  }
  for (let i = 0; i < ticks(100); i++) { a.step(); b.step(); }
  check(JSON.stringify(a.stats) === JSON.stringify(b.stats) && a.population() === b.population(), 'fights are deterministic');
  const save = JSON.parse(JSON.stringify(makeSave(a)));
  const loaded = loadSave(save);
  check(loaded.tick === a.tick && loaded.population() === a.population() && loaded.buildings.map((q) => q.player).join() === a.buildings.map((q) => q.player).join(),
    'a save with attack commands loads the same game');
}

console.log('Other seeds');
for (const seed of [1, 42, 777, 123456, 99999]) {
  const w = buildTown(seed);
  for (let i = 0; i < ticks(6 * 60); i++) w.step();
  check(w.buildings.filter((b) => b.player === 1).length === 7 && w.buildings.every((b) => b.constructed) && (w.stats.plank || 0) > 0,
    `seed ${seed}: town builds and makes planks`);
}

console.log('Settler cap');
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

console.log('Determinism and saving');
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
  check(JSON.stringify(save).length < 5000, `save is small (${JSON.stringify(save).length} bytes)`);
}

console.log('Stranded goods, unstaffed roads, captured towers');
{
  const w = buildTown(20261212);
  const hq = w.hq();
  let item = null;
  for (let i = 0; i < ticks(300) && !item; i++) {
    w.step();
    for (const f of w.roads.flags.values()) item = item || f.queue.find((q) => q.to !== w.hqId);
  }
  check(!!item, 'a good is waiting at a flag for a workshop');
  for (const c of [...w.roads.inner.keys(), ...w.roads.flags.keys()]) w.roads.remove(c);
  const owed = w.buildings.filter((b) => b.player === 1).flatMap((b) => Object.values(b.incoming)).filter((n) => n !== 0);
  check(owed.length === 0, 'with every road gone, no building still counts on goods');

  const spot = findSpot(w, 'mill');
  w.place('mill', spot[0], spot[1]);
  const mill = w.buildings[w.buildings.length - 1];
  for (const s of w.settlers) if (s.state === S.IDLE) s.state = S.INSIDE; // nobody free to carry
  connect(w, mill);
  const queued = w.roads.flags.get(hq.door).queue.length;
  for (let i = 0; i < ticks(30); i++) w.step();
  check(w.roads.flags.get(hq.door).queue.length === queued, 'nothing is put on a road that has no porter');

  const m = new World(20261212);
  const tower = m.buildings.find((b) => b.player === 2 && b.kind === 'military');
  m.hq().stockOut.soldier = 12;
  m.queue({ type: 'attack', target: tower.id, count: 8 });
  for (let i = 0; i < ticks(120); i++) m.step();
  check(tower.player === 1 && m.roads.flags.has(tower.door), 'a captured tower gets a flag for roads');
}

console.log('Saving with road edits');
{
  const a = buildTown(20261212);
  for (let i = 0; i < ticks(40); i++) a.step();
  const long = [...a.roads.segments.values()].sort((p, q) => q.path.length - p.path.length)[0];
  const mid = long.path[long.path.length >> 1];
  const spur = a.map.width * a.map.height;
  let end = -1;
  for (let c = 0; c < spur && end < 0; c++) if (!a.roads.has(c) && a.roads.plan(mid, c)?.length > 3) end = c;
  a.queue({ type: 'road', from: mid, to: end }); // splits the long road
  for (let i = 0; i < ticks(40); i++) a.step();
  a.queue({ type: 'unroad', cell: end });
  for (let i = 0; i < ticks(40); i++) a.step();
  const b = loadSave(JSON.parse(JSON.stringify(makeSave(a))));
  const state = (w) => JSON.stringify([w.stats, w.hq().stockOut, w.settlers.map((s) => [s.cell, s.state, s.carrying]),
    [...w.roads.flags.values()], [...w.roads.segments.values()]]);
  check(end >= 0 && state(a) === state(b), 'splitting and removing roads replays exactly');
}

console.log(failures === 0 ? '\nALL TESTS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures);
