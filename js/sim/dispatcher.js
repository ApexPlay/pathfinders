// The heart of the economy. Matches goods waiting for pickup with buildings
// that need them, and gives each delivery to an idle carrier. A carrier takes
// one item on foot, or several on a horse, camel or carriage: all from one building to
// one building, though the goods may differ.
//   1. Construction sites and workshops that are asking for something come first:
//      sites (the most needed first, see priority.js), then workshops taking turns, the one longest without a delivery
//      first (so a mill cannot take all the grain from a stable built after it).
//   2. Anything left sitting in a workshop is taken to the nearest Storage
//      with room (or else to the headquarters).
// Goods come out of a Storage only when nowhere else has them.
import { FOODS, CAPACITY, recipesOf } from '../data.js';
import { INPUT_CAP, cnt, add } from './building.js';
import { S, paceOf } from './settler.js';
import { sitePriority } from './priority.js';

const CARRIERS_TO_TRY = 3;

export function runDispatcher(world) {
  for (const player of world.players) if (!world.out[player]) dispatch(world, player);
}

function dispatch(world, player) {
  const idle = world.idleCarriers(player);
  if (idle.length === 0) return;
  const turn = (b) => (b.constructed ? b.served : -1);
  const priority = sitePriority(world, player);
  const open = world.buildings.filter((b) => b.player === player && !b.demolished && b.cutOff <= world.tick && !(b.isStorage && b.constructed));
  const rank = new Map(open.filter((b) => !b.constructed).map((b) => [b, priority(b)]));
  let asking = open
    .sort((p, q) => turn(p) - turn(q) || (rank.get(q) || 0) - (rank.get(p) || 0))
    .map((b) => ({ b, wants: wantsOf(b) }));
  // a site is filled at once; workshops get one trip each, round and round
  while (asking.length > 0 && idle.length > 0) {
    asking = asking.filter(({ b, wants }) => {
      let sent = false;
      while (idle.length > 0 && send(world, idle, wants, b)) {
        sent = true;
        b.served = world.tick;
        if (b.constructed) break;
      }
      return sent && b.constructed;
    });
  }
  if (idle.length === 0) return;
  const sources = world.buildings.filter((b) => b.player === player && !b.isStorage && b.cutOff <= world.tick);
  // with animals free, the biggest piles go first, so their room gets used
  if (idle.some((s) => s.mount)) sources.sort((p, q) => waiting(q) - waiting(p));
  for (const b of sources) {
    for (const good of Object.keys(b.stockOut)) {
      while (b.availableOut(good) > 0 && idle.length > 0) {
        // picked per trip, so a Storage that just filled up is skipped
        const dst = world.storeFor(b, good);
        if (!assign(world, idle, b, dst, surplusLoad(world, idle, b, dst, good))) break;
      }
    }
    if (idle.length === 0) return;
  }
}

const waiting = (b) => Object.keys(b.stockOut).reduce((n, g) => n + b.availableOut(g), 0);
const roomiest = (idle) => idle.reduce((n, s) => Math.max(n, CAPACITY[s.mount]), 1);

/** What one trip from b to dst could take, starting with `first`. */
function surplusLoad(world, idle, b, dst, first) {
  const max = Math.min(roomiest(idle), Math.max(1, dst.room()));
  const load = [];
  for (const good of [first, ...Object.keys(b.stockOut).filter((g) => g !== first)]) {
    if (load.length >= max) break;
    if (good !== first && world.storeFor(b, good) !== dst) continue;
    for (let n = b.availableOut(good); n > 0 && load.length < max; n--) load.push(good);
  }
  return load;
}

function wantsOf(b) {
  const wants = {};
  if (!b.constructed) {
    for (const good in b.cost) {
      const m = b.missingForConstruction(good);
      if (m > 0) wants[good] = m;
    }
  } else if (b.kind === 'convert' && b.workerId !== -1) {
    for (const good of new Set(recipesOf(b.def).flatMap((r) => Object.keys(r.input)))) {
      const w = INPUT_CAP - cnt(b.stockIn, good) - cnt(b.incoming, good);
      if (w > 0) wants[good] = w;
    }
    if (b.def.eats) {
      const have = FOODS.reduce((n, g) => n + cnt(b.stockIn, g) + cnt(b.incoming, g), 0);
      if (have < 2) wants.food = 2 - have;
    }
  }
  return wants;
}

// 'food' means whichever of the foods there is
const goodsFor = (want) => (want === 'food' ? FOODS : [want]);

// Sends one carrier to dest with some of what it wants, and takes that off
// `wants`. Every source outside Storage is tried for all the wants before any
// Storage is opened.
function send(world, idle, wants, dest) {
  for (const fromStorage of [false, true]) {
    for (const want in wants) {
      if (wants[want] <= 0) continue;
      for (const good of goodsFor(want)) {
        const src = nearestSource(world, good, dest, fromStorage);
        if (!src) continue;
        const load = demandLoad(world, idle, wants, dest, src, { want, good }, fromStorage);
        const sent = assign(world, idle, src, dest, load.map((item) => item.good));
        if (!sent) continue;
        for (const item of load.slice(0, sent)) wants[item.want]--;
        return true;
      }
    }
  }
  return false;
}

/** A load for dest from src: the want that led there first, then anything else it has for dest. */
function demandLoad(world, idle, wants, dest, src, first, fromStorage) {
  const max = roomiest(idle);
  const load = [];
  const taken = {};
  const others = Object.keys(wants).filter((w) => w !== first.want).flatMap((want) => goodsFor(want).map((good) => ({ want, good })));
  const left = { ...wants };
  for (const { want, good } of [first, ...others]) {
    // a Storage is not opened for something that is lying around elsewhere
    if (fromStorage && good !== first.good && nearestSource(world, good, dest, false)) continue;
    while (load.length < max && left[want] > 0 && src.availableOut(good) > (taken[good] || 0)) {
      load.push({ want, good });
      add(taken, good, 1);
      left[want]--;
    }
  }
  return load;
}

// The headquarters counts as an ordinary source; only Storage buildings are held back.
function nearestSource(world, good, dest, fromStorage) {
  let best = null;
  let bestD = Infinity;
  for (const b of world.buildings) {
    if (b === dest || b.player !== dest.player || b.availableOut(good) <= 0 || b.cutOff > world.tick) continue;
    if ((b.isStorage && !world.isHq(b)) !== fromStorage) continue;
    const d = world.dist2(b.door, dest.door);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

// Gives the trip to whichever carrier would move it soonest per item, so a
// mounted carrier is preferred where its room or speed counts. Returns how many
// of `goods` were taken: 0 if nobody could make the trip.
function assign(world, idle, src, dst, goods) {
  const cost = (s) => (Math.sqrt(world.dist2(s.cell, src.door)) + 1)
    / (paceOf(s.mount)[0] * Math.min(CAPACITY[s.mount], goods.length));
  const order = idle.slice().sort((p, q) => cost(p) - cost(q));
  for (let k = 0; k < Math.min(order.length, CARRIERS_TO_TRY); k++) {
    const s = order[k];
    const p = world.paths.find(s.cell, src.door);
    if (p === null) continue;
    const load = goods.slice(0, CAPACITY[s.mount]);
    for (const good of load) {
      add(src.reservedOut, good, 1);
      add(dst.incoming, good, 1);
    }
    s.jobFrom = src.id;
    s.jobTo = dst.id;
    s.jobGoods = load;
    s.state = S.TO_PICKUP;
    s.setPath(p);
    idle.splice(idle.indexOf(s), 1);
    return load.length;
  }
  return 0;
}
