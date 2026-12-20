// The research tree (TECHS in data.js). Every side keeps a pile of research points, which a
// scholar at a Library adds to, and a list of what it has researched. Spending points on a
// step unlocks the buildings (and so the goods and tools) it names. It only reads and
// changes the world through the commands and ticks the world gives it, so replays agree.
import { TECHS, techOf } from '../data.js';
import { festivalLeft, festivalLength, FESTIVAL_COOLDOWN } from './festival.js';
import { powInt } from './powint.js';

export const MASTERY = {
  scholar_festival: { name: "Scholar's Festival", desc: 'Starts a +20% speed festival without bread or honey', base: 6, step: 0 },
  military_tactics: { name: 'Military Tactics', desc: '+1 hit point for all future soldiers and archers', base: 8, step: 2 },
  master_crafts: { name: 'Master Crafts', desc: '5% faster work for all workshops, mines, and farms', base: 8, step: 2 },
};

export const newResearch = (players) => Object.fromEntries(players.map((p) => [p, { points: 0, done: [], mastery: {} }]));

/** A town with everything researched, for an older save from before the tree, and for tests. */
export function unlockAll(world) {
  for (const p of world.players) world.research[p] = { points: 0, done: Object.keys(TECHS), mastery: {} };
}

export const researchOf = (world, player) => world.research[player] || (world.research[player] = { points: 0, done: [], mastery: {} });
export const hasTech = (world, player, id) => researchOf(world, player).done.includes(id);
export const allResearched = (world, player) => Object.keys(TECHS).every((id) => hasTech(world, player, id));
export const masteryLevel = (world, player, id) => researchOf(world, player).mastery?.[id] || 0;
export const masteryCost = (world, player, id) => {
  const m = MASTERY[id];
  return m ? m.base + masteryLevel(world, player, id) * m.step : 0;
};
export const tacticsHp = (world, player) => masteryLevel(world, player, 'military_tactics');
export const craftPace = (world, player) => powInt(0.95, masteryLevel(world, player, 'master_crafts'));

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

/** '' if the step (or late-game mastery) can be bought now, else why not. */
export function whyNot(world, player, id) {
  const r = researchOf(world, player);
  if (MASTERY[id]) {
    if (!allResearched(world, player)) return 'Complete all research first';
    if (id === 'scholar_festival') {
      if (festivalLeft(world, player) > 0) return 'A festival is already on';
      const wait = (world.festival.ready[player] || 0) - world.tick;
      if (wait > 0) return `The people need ${Math.ceil(wait / 600)} more minutes to rest`;
    }
    const cost = masteryCost(world, player, id);
    if (r.points < cost) return `Needs ${cost} research points (you have ${r.points})`;
    return '';
  }
  const t = TECHS[id];
  if (!t) return 'There is no such research';
  if (r.done.includes(id)) return 'Already researched';
  const missing = t.needs.filter((n) => !r.done.includes(n));
  if (missing.length) return `Research ${missing.map((n) => TECHS[n].name).join(' and ')} first`;
  if (r.points < t.cost) return `Needs ${t.cost} research points (you have ${r.points}). A scholar in a Library makes them`;
  return '';
}

/** Buys a step or mastery bonus. Returns '' on success, else why not. */
export function research(world, player, id) {
  const err = whyNot(world, player, id);
  if (err) return err;
  const r = researchOf(world, player);
  if (MASTERY[id]) {
    const cost = masteryCost(world, player, id);
    r.points -= cost;
    if (!r.mastery) r.mastery = {};
    r.mastery[id] = (r.mastery[id] || 0) + 1;
    if (id === 'scholar_festival') {
      const length = festivalLength(world, player);
      world.festival.until[player] = world.tick + length;
      world.festival.ready[player] = world.tick + length + FESTIVAL_COOLDOWN;
      world.say(player, "A scholar's festival begins! Everyone works faster until the music stops");
    } else {
      world.say(player, `${MASTERY[id].name} reached level ${r.mastery[id]}`);
    }
    return '';
  }
  r.points -= TECHS[id].cost;
  r.done.push(id);
  world.say(player, `Researched ${TECHS[id].name}: ${TECHS[id].gives} are open to you`);
  return '';
}
