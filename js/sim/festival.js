// A festival: the town spends bread and honey on a party and everyone works faster for a while.
// Every finished decoration (bench, lamp post, flower bed, fountain) makes the party last longer.
// Nothing here uses the clock or randomness: it is all counted in ticks, so replays agree.
import { add } from './building.js';
import { goodName } from '../data.js';

export const FESTIVAL_COST = { bread: 5, honey: 2 };
export const FESTIVAL_TICKS = 1800;      // 3 minutes
export const DECORATION_TICKS = 300;     // 30 seconds more for each decoration
export const MAX_DECORATIONS = 6;
export const FESTIVAL_PACE = 0.8;        // work takes this much of its usual time
export const FESTIVAL_COOLDOWN = 3000;   // 5 minutes after one ends before the next

export const newFestival = () => ({ until: {}, ready: {} });

const available = (world, good, player) => [world.hq(player), ...world.stores(player)].reduce((n, b) => n + Math.max(0, b.availableOut(good)), 0);

/** How many finished decorations the player has, up to the number that count. */
export function decorationsOf(world, player) {
  let n = 0;
  for (const b of world.buildings) if (b.kind === 'decoration' && b.constructed && !b.demolished && !b.razed && b.player === player) n++;
  return Math.min(n, MAX_DECORATIONS);
}

/** Ticks of festival left for this player, 0 if none. */
export const festivalLeft = (world, player) => Math.max(0, (world.festival.until[player] || 0) - world.tick);

/** How long a festival would last for this player right now. */
export const festivalLength = (world, player) => FESTIVAL_TICKS + decorationsOf(world, player) * DECORATION_TICKS;

/** '' when the player can hold a festival now, otherwise why not. */
export function canFestival(world, player = 1) {
  if (!world.hq(player) || world.out[player]) return "Can't hold a festival now";
  if (world.result) return 'The game is over';
  if (festivalLeft(world, player) > 0) return 'A festival is already on';
  const wait = (world.festival.ready[player] || 0) - world.tick;
  if (wait > 0) return `The people need ${Math.ceil(wait / 600)} more minutes to rest before the next one`;
  for (const good in FESTIVAL_COST) {
    const have = good === 'bread'
      ? available(world, 'bread', player) + available(world, 'egg', player) + available(world, 'rations', player)
      : available(world, good, player);
    if (have < FESTIVAL_COST[good]) return good === 'bread' ? `Needs ${FESTIVAL_COST[good]} bread, eggs, or rations in store` : `Needs ${FESTIVAL_COST[good]} ${goodName(good).toLowerCase()} in store`;
  }
  return '';
}

/** Holds a festival: takes the food and honey, and starts the clock. Returns '' or why not. */
export function startFestival(world, player = 1) {
  const err = canFestival(world, player);
  if (err) return err;
  for (const good in FESTIVAL_COST) {
    for (let n = 0; n < FESTIVAL_COST[good]; n++) {
      const take = good !== 'bread' ? good
        : world.sourceOf('bread', player) ? 'bread'
        : world.sourceOf('egg', player) ? 'egg' : 'rations';
      add(world.sourceOf(take, player).stockOut, take, -1);
    }
  }
  const length = festivalLength(world, player);
  world.festival.until[player] = world.tick + length;
  world.festival.ready[player] = world.tick + length + FESTIVAL_COOLDOWN;
  world.say(player, 'A festival begins! Everyone works faster until the music stops');
  return '';
}
