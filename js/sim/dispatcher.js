// The heart of the economy. Matches goods waiting in buildings with the
// buildings that need them, and puts each one on its flag to be carried by road.
//   1. Construction sites and workshops that are asking for something come first.
//   2. Anything left sitting in a workshop is sent to the nearest Storage
//      with room (or else to the headquarters).
// Goods come out of a Storage only when nowhere else has them.
import { INPUT_CAP, cnt } from './building.js';

export function runDispatcher(world) {
  const roads = world.roads;
  for (const b of world.buildings) {
    if ((b.isStorage && b.constructed) || b.player !== 1) continue;
    const wants = wantsOf(b);
    for (const want in wants) {
      // 'food' means bread if there is any, otherwise fish
      const goods = want === 'food' ? ['bread', 'fish'] : [want];
      for (let n = wants[want]; n > 0; n--) {
        if (!send(world, goods, b)) break;
      }
    }
  }
  for (const b of world.buildings) {
    if (b.isStorage || b.player !== 1) continue;
    for (const good of Object.keys(b.stockOut)) {
      while (b.availableOut(good) > 0 && roads.room(b.door)) {
        // picked per item, so a Storage that just filled up is skipped
        const store = world.storeFor(b, good);
        if (!roads.staffed(b.door, store.door)) break;
        roads.send(b, store, good);
      }
    }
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

// Sends the first of `goods` that can be found to dest. Every source outside
// Storage is tried for all of them before any Storage is opened.
function send(world, goods, dest) {
  for (const fromStorage of [false, true]) {
    for (const good of goods) {
      const src = nearestSource(world, good, dest, fromStorage);
      if (src) {
        world.roads.send(src, dest, good);
        return true;
      }
    }
  }
  return false;
}

// The closest building by road that has this good and room on its flag.
// The headquarters counts as an ordinary source; only Storage buildings are held back.
function nearestSource(world, good, dest, fromStorage) {
  let best = null;
  let bestD = Infinity;
  for (const b of world.buildings) {
    if (b === dest || b.player !== 1 || b.availableOut(good) <= 0 || !world.roads.room(b.door)) continue;
    if ((b.isStorage && b.id !== world.hqId) !== fromStorage) continue;
    const d = world.roads.distance(b.door, dest.door);
    if (d < bestD && world.roads.staffed(b.door, dest.door)) {
      bestD = d;
      best = b;
    }
  }
  return best;
}
