// The research tree (TECHS in data.js). Every side keeps a pile of research points, which a
// scholar at a Library adds to, and a list of what it has researched. Spending points on a
// step unlocks the buildings (and so the goods and tools) it names. It only reads and
// changes the world through the commands and ticks the world gives it, so replays agree.
import { TECHS, techOf } from '../data.js';

export const newResearch = (players) => Object.fromEntries(players.map((p) => [p, { points: 0, done: [] }]));

/** A town with everything researched, for an older save from before the tree, and for tests. */
export function unlockAll(world) {
  for (const p of world.players) world.research[p] = { points: 0, done: Object.keys(TECHS) };
}

export const researchOf = (world, player) => world.research[player] || (world.research[player] = { points: 0, done: [] });
export const hasTech = (world, player, id) => researchOf(world, player).done.includes(id);

/** '' if `typeId` can be built now, else what to research first. */
export function lockedText(world, player, typeId) {
  const need = techOf(typeId);
  return need && !hasTech(world, player, need) ? `Needs research: ${TECHS[need].name}` : '';
}

export function addPoints(world, player, n = 1) {
  researchOf(world, player).points += n;
  const stats = world.statsOf(player);
  stats.research = (stats.research || 0) + n;
}

/** '' if the step can be bought now, else why not. */
export function whyNot(world, player, id) {
  const t = TECHS[id];
  if (!t) return 'There is no such research';
  const r = researchOf(world, player);
  if (r.done.includes(id)) return 'Already researched';
  const missing = t.needs.filter((n) => !r.done.includes(n));
  if (missing.length) return `Research ${missing.map((n) => TECHS[n].name).join(' and ')} first`;
  if (r.points < t.cost) return `Needs ${t.cost} research points (you have ${r.points}). A scholar in a Library makes them`;
  return '';
}

/** Buys a step. Returns '' on success, else why not. */
export function research(world, player, id) {
  const err = whyNot(world, player, id);
  if (err) return err;
  const r = researchOf(world, player);
  r.points -= TECHS[id].cost;
  r.done.push(id);
  world.say(player, `Researched ${TECHS[id].name}: ${TECHS[id].gives} are open to you`);
  return '';
}
