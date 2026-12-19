// The rescue trader. Now and then a town gets stuck: a site is waiting for planks, say, and
// there are none in any store and nothing built that could ever make them, so nothing moves
// again. When that has lasted half a minute a wandering trader's cart turns up at the
// headquarters and leaves a small amount of the one good that is missing: enough to get going
// again, and no more. It waits a few minutes before it will come again, so it is a rescue and
// not a crutch.
//
// A good is stuck when it is wanted (a building site still needs it, or a workshop is short of
// it), none is stored anywhere, and no finished building of yours could make it, counting what
// that building would itself need to be made first.
//
// Only people are helped: the computer has its own rules. Nothing here is random.
import { recipesOf, goodName } from '../data.js';
import { add, cnt } from './building.js';

export const CHECK_EVERY = 20;     // ticks between looks at each town
export const STUCK_TICKS = 300;    // stuck this long (30 seconds) before a trader comes
export const RESCUE_GAP = 1800;    // ticks between visits to one player (3 minutes)
export const VISIT_TICKS = 150;    // how long the cart stays at the headquarters
// what a trader leaves, for the goods it will help with, first the one that matters most
export const RESCUE = { plank: 8, stone: 6, log: 6, bread: 4 };
const GOODS = Object.keys(RESCUE);

export const newRescue = () => ({ stuck: {}, next: {}, count: {}, visits: [] });

/** The goods one player's buildings are waiting for. */
function wanted(world, player) {
  const out = new Set();
  for (const b of world.buildings) {
    if (b.player !== player || b.demolished || b.razed) continue;
    if (!b.constructed) {
      for (const g of Object.keys(b.cost)) if (b.missingForConstruction(g) > 0) out.add(g);
    } else if (!b.paused && b.def.input) {
      for (const [g, n] of Object.entries(b.def.input)) if (cnt(b.stockIn, g) < n) out.add(g);
    }
  }
  return out;
}

/** Could a finished building of yours make this good, with what is stored or what other buildings make? */
function producible(world, player, good, seen = new Set(), depth = 0) {
  if (depth > 4 || seen.has(good)) return false;
  const path = new Set(seen).add(good);
  for (const b of world.buildings) {
    if (b.player !== player || !b.constructed || b.demolished || b.razed || b.paused) continue;
    for (const r of recipesOf(b.def)) {
      if (r.output !== good) continue;
      if (Object.keys(r.input || {}).every((g) => world.stored(g, player) > 0 || producible(world, player, g, path, depth + 1))) return true;
    }
  }
  return false;
}

/** The goods this player is stuck on right now, most important first. */
export function stuckGoods(world, player) {
  const want = wanted(world, player);
  return GOODS.filter((g) => want.has(g) && world.stored(g, player) === 0 && !producible(world, player, g));
}

export function updateRescue(world) {
  if (world.result || world.tick % CHECK_EVERY !== 0) return;
  const r = world.rescue;
  r.visits = r.visits.filter((v) => world.tick < v.until);
  for (const player of world.humans) {
    if (world.out[player] || !world.hq(player)) continue;
    const now = new Set(stuckGoods(world, player));
    const since = (r.stuck[player] ||= {});
    for (const g of GOODS) {
      if (!now.has(g)) delete since[g];
      else if (since[g] === undefined) since[g] = world.tick;
    }
    if (world.tick < (r.next[player] || 0)) continue;
    const good = GOODS.find((g) => since[g] !== undefined && world.tick - since[g] >= STUCK_TICKS);
    if (!good) continue;
    const n = RESCUE[good];
    add(world.hq(player).stockOut, good, n);
    r.next[player] = world.tick + RESCUE_GAP;
    r.count[player] = (r.count[player] || 0) + 1;
    delete since[good];
    r.visits.push({ player, good, n, until: world.tick + VISIT_TICKS });
    world.say(player, `A wandering trader saw your town was out of ${goodName(good).toLowerCase()} and left you ${n}`);
  }
}
