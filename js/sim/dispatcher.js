// The heart of the economy. Matches goods waiting for pickup with buildings
// that need them, and gives each delivery to the nearest idle carrier.
//   1. Construction sites and workshops that are asking for something come first.
//   2. Anything left sitting in a workshop is taken to the headquarters.
import { INPUT_CAP, cnt, add } from './building.js';
import { S } from './settler.js';

const CARRIERS_TO_TRY = 3;

export function runDispatcher(world) {
  const idle = world.idleCarriers();
  if (idle.length === 0) return;
  for (const b of world.buildings) {
    if (b.isStorage) continue;
    const wants = wantsOf(b);
    for (const want in wants) {
      let n = wants[want];
      while (n > 0 && idle.length > 0) {
        // 'food' means bread if there is any, otherwise fish
        const goods = want === 'food' ? ['bread', 'fish'] : [want];
        let sent = false;
        for (const good of goods) {
          const src = nearestSource(world, good, b);
          if (src && assign(world, idle, src, b, good)) { sent = true; break; }
        }
        if (!sent) break;
        n--;
      }
    }
    if (idle.length === 0) return;
  }
  const store = world.hq();
  for (const b of world.buildings) {
    if (b.isStorage) continue;
    for (const good of Object.keys(b.stockOut)) {
      while (b.availableOut(good) > 0 && idle.length > 0) {
        if (!assign(world, idle, b, store, good)) break;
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
    for (const good in b.def.input) {
      const w = INPUT_CAP - cnt(b.stockIn, good) - cnt(b.incoming, good);
      if (w > 0) wants[good] = w;
    }
    if (b.def.eats) {
      const have = cnt(b.stockIn, 'bread') + cnt(b.stockIn, 'fish') + cnt(b.incoming, 'bread') + cnt(b.incoming, 'fish');
      if (have < 2) wants.food = 2 - have;
    }
  }
  return wants;
}

function nearestSource(world, good, dest) {
  let best = null;
  let bestD = Infinity;
  for (const b of world.buildings) {
    if (b === dest || b.availableOut(good) <= 0) continue;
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
