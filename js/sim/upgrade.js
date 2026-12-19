// Upgrading a finished building: goods from the headquarters and stores buy a level that makes
// it work faster, hold more or shoot further (see UPGRADES in data.js).
import { UPGRADES, goodName } from '../data.js';
import { add } from './building.js';

const available = (world, good, player) => [world.hq(player), ...world.stores(player)].reduce((n, b) => n + b.availableOut(good), 0);

/** The goods the next level costs, or null if it is fully upgraded or can't be upgraded. */
export function nextUpgrade(b) {
  const up = UPGRADES[b.typeId];
  return up && b.level < up.costs.length ? up.costs[b.level] : null;
}

/** Returns '' when you may upgrade building `id` now, otherwise the reason you can't. */
export function canUpgrade(world, id, player = 1) {
  const b = world.buildings[id];
  if (!b || b.demolished || b.razed || b.player !== player) return "Can't upgrade that";
  if (world.result) return 'The game is over';
  if (!b.constructed) return 'Wait until it is finished';
  if (!UPGRADES[b.typeId]) return "That can't be upgraded";
  const cost = nextUpgrade(b);
  if (!cost) return 'It is fully upgraded';
  for (const good in cost) if (available(world, good, player) < cost[good]) return `Needs ${cost[good]} ${goodName(good).toLowerCase()} in store`;
  return '';
}

/** Buys the next level of a building, taking the goods from the headquarters first, then stores. */
export function upgrade(world, id, player = 1) {
  const err = canUpgrade(world, id, player);
  if (err) return err;
  const b = world.buildings[id];
  const cost = nextUpgrade(b);
  for (const good in cost) {
    for (let n = 0; n < cost[good]; n++) {
      add(world.sourceOf(good, player).stockOut, good, -1); // canUpgrade saw enough, so there is a source
    }
  }
  b.level++;
  world.buildingsVersion++;
  world.say(player, `${b.name} upgraded to level ${b.level}`);
  return '';
}

/** Upgrades as many finished buildings of `typeId` as the player can afford, lowest level first. */
export function upgradeGroup(world, typeId, player = 1) {
  if (world.result) return 'The game is over';
  if (!UPGRADES[typeId]) return "That can't be upgraded";
  const targets = world.buildings
    .filter((b) => b.player === player && b.typeId === typeId && b.constructed && !b.demolished && !b.razed && nextUpgrade(b) !== null)
    .sort((a, b) => a.level - b.level || a.id - b.id);
  if (!targets.length) return 'None ready to upgrade';
  let count = 0;
  let firstErr = '';
  let last = null;
  for (const b of targets) {
    const err = canUpgrade(world, b.id, player);
    if (err) {
      if (!firstErr) firstErr = err;
      continue;
    }
    const cost = nextUpgrade(b);
    for (const good in cost) {
      for (let n = 0; n < cost[good]; n++) add(world.sourceOf(good, player).stockOut, good, -1);
    }
    b.level++;
    count++;
    last = b;
  }
  if (count === 0) return firstErr;
  world.buildingsVersion++;
  world.say(player, count === 1 ? `${last.name} upgraded to level ${last.level}` : `Upgraded ${count} ${last.name}s`);
  return '';
}
