// The heart of the economy. Matches goods waiting for pickup with buildings
// that need them, and gives each delivery to the nearest idle carrier.
//   1. Construction sites and workshops that are asking for something come first.
//   2. Anything left sitting in a workshop is taken to the nearest Storage
//      with room (or else to the headquarters).
// Goods come out of a Storage only when nowhere else has them.
import { FOODS, recipesOf } from '../data.js';
import { INPUT_CAP, cnt, add } from './building.js';
import { S } from './settler.js';

const CARRIERS_TO_TRY = 3;

export function runDispatcher(world) {
  for (const player of [1, 2]) dispatch(world, player);
}

function dispatch(world, player) {
  const idle = world.idleCarriers(player);
  if (idle.length === 0) return;
  for (const b of world.buildings) {
    if (b.player !== player || b.demolished || (b.isStorage && b.constructed)) continue;
    const wants = wantsOf(b);
    for (const want in wants) {
      let n = wants[want];
      while (n > 0 && idle.length > 0) {
        // 'food' means whichever of the foods there is
        const goods = want === 'food' ? FOODS : [want];
        if (!send(world, idle, goods, b)) break;
        n--;
      }
    }
    if (idle.length === 0) return;
  }
  for (const b of world.buildings) {
    if (b.player !== player || b.isStorage) continue;
    for (const good of Object.keys(b.stockOut)) {
      while (b.availableOut(good) > 0 && idle.length > 0) {
        // picked per item, so a Storage that just filled up is skipped
        if (!assign(world, idle, b, world.storeFor(b, good), good)) break;
      }
    }
    if (idle.length === 0) return;
  }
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

// Sends the first of `goods` that can be found to dest. Every source outside
// Storage is tried for all of them before any Storage is opened.
function send(world, idle, goods, dest) {
  for (const fromStorage of [false, true]) {
    for (const good of goods) {
      const src = nearestSource(world, good, dest, fromStorage);
      if (src && assign(world, idle, src, dest, good)) return true;
    }
  }
  return false;
}

// The headquarters counts as an ordinary source; only Storage buildings are held back.
function nearestSource(world, good, dest, fromStorage) {
  let best = null;
  let bestD = Infinity;
  for (const b of world.buildings) {
    if (b === dest || b.player !== dest.player || b.availableOut(good) <= 0) continue;
    if ((b.isStorage && !world.isHq(b)) !== fromStorage) continue;
    const d = world.dist2(b.door, dest.door);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

function assign(world, idle, src, dst, good) {
  const order = idle.slice().sort((p, q) => world.dist2(p.cell, src.door) - world.dist2(q.cell, src.door));
  for (let k = 0; k < Math.min(order.length, CARRIERS_TO_TRY); k++) {
    const s = order[k];
    const p = world.paths.find(s.cell, src.door);
    if (p === null) continue;
    add(src.reservedOut, good, 1);
    add(dst.incoming, good, 1);
    s.jobFrom = src.id;
    s.jobTo = dst.id;
    s.jobGood = good;
    s.state = S.TO_PICKUP;
    s.setPath(p);
    idle.splice(idle.indexOf(s), 1);
    return true;
  }
  return false;
}
