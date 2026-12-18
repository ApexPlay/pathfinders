// Things that happen to a town now and then: a trader's ship with a deal, wolves after
// the cattle, a fire in the woods. When, and which, follow from the seed; what the player
// decides arrives as an ordinary command ({ type: 'event', id, yes }).
//
// world.events = { next, count, open: [...], fires: [...] }. Each entry in `open` is a
// question for one player, which answers itself with "no" when its time runs out.
import { goodName } from '../data.js';
import { add } from './building.js';
import { WATER } from './map.js';
import { chance } from './seasons.js';

const MINUTE = 600;
export const FIRST_EVENT = 8 * MINUTE;
const GAP = 5 * MINUTE;         // between events in the quiet start ...
const LATE_GAP = 12 * MINUTE;   // ... and once the raids have begun
const LATE_FROM = 30 * MINUTE;
const SPREAD = 2 * MINUTE;

export const ANSWER_TICKS = { trade: 900, wolves: 450, fire: 300 };
export const FIREBREAK_COST = 4;   // planks
export const WOLVES_SCARED = 10;   // a manned tower this close keeps wolves off by itself
const SCATTER_TICKS = 900;         // how long a farm makes nothing after wolves have been
const FIRE_MAX = 18;               // trees one fire can take
const FIRE_REACH = 6;
const FIRE_SPREAD_EVERY = 25;
const BURN_TICKS = 90;
const FIRE_WAIT = 150;            // a fire is let run this long before spare planks are used on it

// what a trader may offer: you give the first and get the second
export const DEALS = [
  [['plank', 12], ['bread', 14]],
  [['plank', 10], ['iron_tool', 5]],
  [['stone', 8], ['fish', 12]],
  [['plank', 16], ['soldier', 2]],
  [['stone', 10], ['horse', 2]],
  [['plank', 8], ['stone', 14]],
];

const GIFTS = DEALS; // a trader leaves the second half of one of these, for nothing

export const newEvents = (from = 0) => ({ next: from + FIRST_EVENT, count: 0, open: [], fires: [] });

export function updateEvents(world) {
  const ev = world.events;
  if (world.result) return;
  if (ev.fires.length) spreadFires(world);
  for (const q of [...ev.open]) {
    // nobody has to be asked: a soldier at home sees the wolves off, and spare planks cut a firebreak
    const wait = q.kind === 'fire' ? FIRE_WAIT : 0;
    if (world.tick >= q.from + wait && !world.out[q.player] && !cantAccept(world, q)) answerEvent(world, q.id, true, q.player);
  }
  for (const q of ev.open.filter((q) => world.tick >= q.until || world.out[q.player])) {
    close(world, q);
    if (!world.out[q.player]) refuse(world, q);
  }
  if (world.tick < ev.next) return;
  const n = ev.count++;
  ev.next = world.tick + (world.tick < LATE_FROM ? GAP : LATE_GAP) + Math.floor(chance(world.seed, n, 1) * SPREAD);
  // a trader opens, then it is up to the seed; what cannot happen here gives way to the next kind
  const kinds = ['trade', 'wolves', 'fire'];
  const first = n === 0 ? 0 : Math.floor(chance(world.seed, n, 2) * kinds.length);
  for (const player of world.humans) {
    if (world.out[player] || !world.hq(player)) continue;
    for (let k = 0; k < kinds.length; k++) {
      if (start(world, kinds[(first + k) % kinds.length], player, n)) break;
    }
  }
}

function start(world, kind, player, n) {
  const ev = world.events;
  const q = { id: n * 4 + player, kind, player, until: world.tick + ANSWER_TICKS[kind], from: world.tick };
  if (kind === 'trade') {
    // one they can pay for now, if there is one
    const [, get] = GIFTS[Math.floor(chance(world.seed, n, 3) * GIFTS.length)];
    add(world.hq(player).stockOut, get[0], get[1]);
    world.say(player, `A wandering trader leaves you ${get[1]} ${goodName(get[0]).toLowerCase()} as a gift`);
    return true;
  } else if (kind === 'wolves') {
    const farms = world.buildings.filter((b) => b.player === player && b.constructed && !b.demolished && b.typeId === 'cattle_farm' && b.workerInside);
    if (!farms.length) return false;
    const farm = farms[Math.floor(chance(world.seed, n, 4) * farms.length)];
    const tower = world.buildings.find((b) => b.player === player && b.claimed && !b.demolished && (b.kind === 'military' || b.kind === 'watch') && world.dist2(b.cell, farm.cell) <= WOLVES_SCARED ** 2);
    if (tower) {
      world.say(player, `Wolves came for your cattle, but the men in the ${tower.name} drove them off`);
      return true;
    }
    q.building = farm.id;
    q.cell = farm.cell;
    world.say(player, 'Wolves are creeping up on your cattle!');
  } else {
    const cell = fireStart(world, player, n);
    if (cell < 0) return false;
    q.cell = cell;
    ev.fires.push({ id: q.id, player, origin: cell, burning: [[cell, world.tick + BURN_TICKS]], taken: 1, out: false });
    world.say(player, 'Fire in the woods!');
  }
  ev.open.push(q);
  return true;
}

/** A tree on the player's land with enough others round it to make a proper fire, or -1. */
function fireStart(world, player, n) {
  const m = world.map;
  const W = m.width;
  const spots = [];
  for (let i = 0; i < m.trees.length; i++) {
    if (!m.trees[i] || world.territory.owners[i] !== player || world.reserved.has(i)) continue;
    let near = 0;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = (i % W) + dx;
        const y = ((i / W) | 0) + dy;
        if (m.inBounds(x, y) && m.trees[m.idx(x, y)]) near++;
      }
    }
    if (near >= 7) spots.push(i);
  }
  return spots.length ? spots[Math.floor(chance(world.seed, n, 5) * spots.length)] : -1;
}

function spreadFires(world) {
  const m = world.map;
  const W = m.width;
  const ev = world.events;
  for (const f of ev.fires) {
    for (const [cell, until] of f.burning) {
      if (world.tick < until) continue;
      if (m.trees[cell]) {
        m.trees[cell] = 0;
        m.version++;
      }
    }
    f.burning = f.burning.filter(([, until]) => world.tick < until);
    if (f.out || f.taken >= FIRE_MAX || world.tick % FIRE_SPREAD_EVERY !== 0) continue;
    const next = [];
    for (const [cell] of f.burning) {
      for (let dy = -1; dy <= 1 && f.taken + next.length < FIRE_MAX; dy++) {
        for (let dx = -1; dx <= 1 && f.taken + next.length < FIRE_MAX; dx++) {
          const x = (cell % W) + dx;
          const y = ((cell / W) | 0) + dy;
          if (!m.inBounds(x, y)) continue;
          const j = m.idx(x, y);
          if (!m.trees[j] || m.terrain[j] === WATER || next.includes(j) || f.burning.some(([c]) => c === j)) continue;
          if (world.dist2(j, f.origin) > FIRE_REACH ** 2) continue;
          if (chance(world.seed, j, world.tick) < 0.3) next.push(j);
        }
      }
    }
    for (const j of next) f.burning.push([j, world.tick + BURN_TICKS]);
    f.taken += next.length;
  }
  ev.fires = ev.fires.filter((f) => f.burning.length > 0);
}

const close = (world, q) => { world.events.open = world.events.open.filter((o) => o !== q); };

/** Takes goods out of the headquarters first, then the stores, leaving what carriers are coming for. */
function take(world, player, good, n) {
  const places = [world.hq(player), ...world.stores(player)];
  if (places.reduce((t, b) => t + Math.max(0, b.availableOut(good)), 0) < n) return false;
  for (const b of places) {
    const some = Math.min(n, Math.max(0, b.availableOut(good)));
    if (some) add(b.stockOut, good, -some);
    n -= some;
  }
  return true;
}

/** Why the player can't say yes to this just now, or ''. */
export function cantAccept(world, q) {
  const hq = world.hq(q.player);
  const places = [hq, ...world.stores(q.player)];
  const have = (good) => places.reduce((t, b) => t + Math.max(0, b.availableOut(good)), 0);
  if (q.kind === 'trade' && have(q.give) < q.giveN) return `You need ${q.giveN} ${goodName(q.give).toLowerCase()} in store for that`;
  if (q.kind === 'wolves' && hq.availableOut('soldier') < 1) return 'You have no soldier at the headquarters to send';
  if (q.kind === 'fire' && have('plank') < FIREBREAK_COST) return `You need ${FIREBREAK_COST} planks in store for a firebreak`;
  return '';
}

/** The player's answer. Returns '' on success, otherwise the reason it can't be done. */
export function answerEvent(world, id, yes, player) {
  const q = world.events.open.find((o) => o.id === id && o.player === player);
  if (!q) return 'Too late for that';
  if (!yes) {
    close(world, q);
    refuse(world, q);
    return '';
  }
  const err = cantAccept(world, q);
  if (err) return err;
  close(world, q);
  const hq = world.hq(player);
  if (q.kind === 'trade') {
    take(world, player, q.give, q.giveN);
    add(hq.stockOut, q.get, q.getN);
    world.say(player, `Deal! The trader leaves you ${q.getN} ${goodName(q.get).toLowerCase()}`);
  } else if (q.kind === 'wolves') {
    add(hq.stockOut, 'meat', 3);
    world.say(player, 'Your soldier saw the wolves off, and brought back 3 meat');
  } else {
    take(world, player, 'plank', FIREBREAK_COST);
    for (const f of world.events.fires) if (f.id === q.id) f.out = true;
    world.say(player, 'A firebreak is cut: the fire will burn itself out');
  }
  return '';
}

function refuse(world, q) {
  if (q.kind === 'trade') world.say(q.player, "The trader's ship has sailed on");
  else if (q.kind === 'fire') world.say(q.player, 'The fire is left to burn');
  else {
    const b = world.buildings[q.building];
    if (!b || b.demolished || b.player !== q.player) return;
    b.stockOut.cow = Math.min(b.stockOut.cow || 0, Math.max(0, b.reservedOut.cow || 0));
    take(world, q.player, 'cow', Math.min(3, world.stored('cow', q.player)));
    b.workTimer = 0;
    b.scatteredUntil = world.tick + SCATTER_TICKS;
    world.say(q.player, 'Wolves got in among your cattle. It will be a while before the herd settles');
  }
}
