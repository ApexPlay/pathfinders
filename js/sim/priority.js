// Which construction site gets materials first, and which finished building gets a
// free settler first (`working` mode, see below). The order is the same:
//   1. defence: towers, then what trains and arms the troops;
//   2. what the town is missing: something running short, or that another
//      building is waiting on;
//   3. everything else.
// Sites with the same score are served oldest first.
import { FOODS, TOOLS, recipesOf, troopOf } from '../data.js';

const TOWERS = 210;
const ARMY = 200;
const EXTRA = 10; // nothing is waiting for it
export const STAR_BONUS = 100; // a building its owner has starred goes ahead of the rest

const LOW_PLANKS = 6;
const LOW_STONE = 10;
const LOW_FOOD = 4;
const LOW_TOOLS = 3;
const ROOM_TO_SPARE = 3; // settlers left under the cap before a house becomes urgent
const ARMY_GOODS = ['sword', 'soldier', 'archer'];

const outputsOf = (def) => recipesOf(def).map((r) => r.output).filter(Boolean);

/**
 * Returns a score for `player`'s construction sites: the higher, the sooner it is supplied.
 * With `working` set, the same scoring ranks finished buildings that are waiting for a worker.
 * A building with nobody in it makes nothing yet, so it doesn't count as a source of its goods.
 */
export function sitePriority(world, player, { working = false } = {}) {
  const mine = world.buildings.filter((b) => b.player === player && !b.demolished);
  const done = mine.filter((b) => b.constructed);
  const staffed = working ? done.filter((b) => !b.def.worker || b.workerId !== -1) : done;
  const made = new Set(staffed.flatMap((b) => outputsOf(b.def)));
  // what any of your buildings, finished or not, will ask for
  const asked = new Set(mine.flatMap((b) => recipesOf(b.def).flatMap((r) => Object.keys(r.input || {}))));
  const stored = (good) => world.stored(good, player);
  const hungry = mine.some((b) => b.def.eats);
  const food = FOODS.reduce((n, g) => n + stored(g), 0);
  const fed = FOODS.some((g) => made.has(g));
  const tools = TOOLS.reduce((n, g) => n + stored(g), 0);
  const crowded = world.maxSettlers(player) - world.population(player) <= ROOM_TO_SPARE;

  /** How badly a new source of `good` is wanted. */
  const wanted = (good) => {
    const first = !made.has(good);
    if (good === 'log' || good === 'plank') { // nothing gets built without wood
      if (first) return 100;
      return stored('plank') < LOW_PLANKS ? 65 : EXTRA;
    }
    if (FOODS.includes(good)) {
      if (!fed && hungry) return 85;
      return food < LOW_FOOD ? 45 : EXTRA;
    }
    if (good === 'stone') {
      if (first) return stored('stone') < LOW_STONE ? 80 : 50;
      return stored('stone') < LOW_STONE ? 45 : EXTRA;
    }
    if (TOOLS.includes(good)) return first && tools < LOW_TOOLS ? 70 : EXTRA;
    // a link missing from a chain: more so if a building is already waiting on it
    if (first) return asked.has(good) ? 40 : 30;
    return EXTRA;
  };

  const base = (b) => {
    if (troopOf(b.def)) return TOWERS;
    const outputs = outputsOf(b.def);
    if (outputs.some((g) => ARMY_GOODS.includes(g))) return ARMY;
    if (b.kind === 'housing') return crowded ? 75 : EXTRA;
    if (b.kind === 'plant') return staffed.some((d) => d.kind === 'plant') ? EXTRA : 55;
    return Math.max(EXTRA, ...outputs.map(wanted));
  };
  return (b) => base(b) + (b.starred ? STAR_BONUS : 0);
}
