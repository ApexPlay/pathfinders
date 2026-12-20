// Goals: a chain of things to do, one at a time, each with a reward from the headquarters' own
// pocket. Always one goal in view, so there is always something to aim at. They only read the
// town (and what it has made so far, from the stats the game already keeps), so replays agree.
import { add } from './building.js';
import { goodName } from '../data.js';

const built = (w, p, type) => w.buildings.filter((b) => b.typeId === type && b.constructed && !b.demolished && !b.razed && b.player === p).length;
const decorations = (w, p) => w.buildings.filter((b) => b.kind === 'decoration' && b.constructed && !b.demolished && !b.razed && b.player === p).length;
const made = (w, p, good) => w.statsOf(p)[good] || 0;
const both = (w, p, a, b) => Math.min(1, built(w, p, a)) + Math.min(1, built(w, p, b));

/** `progress(world, player)` gives [done so far, needed]. */
export const QUESTS = [
  { text: 'Build a woodcutter and a sawmill', reward: { plank: 6 }, progress: (w, p) => [both(w, p, 'woodcutter', 'sawmill'), 2] },
  { text: 'Saw 20 planks', reward: { stone: 4 }, progress: (w, p) => [made(w, p, 'plank'), 20] },
  { text: 'Build a house', reward: { plank: 6 }, progress: (w, p) => [built(w, p, 'house'), 1] },
  { text: 'Grow your town to 20 settlers', reward: { plank: 6, stone: 4 }, progress: (w, p) => [w.population(p), 20] },
  { text: 'Harvest 20 grain', reward: { plank: 4 }, progress: (w, p) => [made(w, p, 'grain'), 20] },
  { text: 'Bake 25 loaves of bread', reward: { honey: 3 }, progress: (w, p) => [made(w, p, 'bread'), 25] },
  { text: 'Raise a guard tower', reward: { plank: 8 }, progress: (w, p) => [built(w, p, 'guard_tower'), 1] },
  { text: 'Hold a festival', reward: { plank: 5, stone: 3 }, progress: (w, p) => [w.festival.ready[p] > 0 ? 1 : 0, 1] },
  { text: 'Dig 20 coal', reward: { gold: 2 }, progress: (w, p) => [made(w, p, 'coal'), 20] },
  { text: 'Train 5 soldiers', reward: { gold: 3 }, progress: (w, p) => [made(w, p, 'soldier'), 5] },
  { text: 'Put up 3 decorations', reward: { stone: 10 }, progress: (w, p) => [decorations(w, p), 3] },
  { text: "Build an Explorer's Lodge and Artisan Workshop", reward: { salt: 4, spices: 4 }, progress: (w, p) => [both(w, p, 'explorer_post', 'workshop'), 2] },
  { text: 'Grow your town to 40 settlers', reward: { gold: 4 }, progress: (w, p) => [w.population(p), 40] },
];

export const newQuests = () => ({ done: {} });

/** The goal this player is on, with how far along it is, or null once all are done. */
export function currentQuest(world, player) {
  const i = world.quests.done[player] || 0;
  const q = QUESTS[i];
  if (!q) return null;
  const [have, need] = q.progress(world, player);
  return { index: i, count: QUESTS.length, text: q.text, reward: q.reward, have: Math.min(have, need), need };
}

export const rewardText = (reward) => Object.entries(reward).map(([g, n]) => `${n} ${goodName(g).toLowerCase()}`).join(' and ');

/** Once a second: finish any goal that has been reached, pay the reward and announce the next. */
export function updateQuests(world) {
  if (world.tick % 10 !== 0 || world.result) return;
  for (const player of world.humans) {
    if (world.out[player] || !world.hq(player)) continue;
    for (let guard = 0; guard < QUESTS.length; guard++) { // a goal reached long ago lets the next one finish too
      const q = currentQuest(world, player);
      if (!q || q.have < q.need) break;
      for (const good in q.reward) add(world.hq(player).stockOut, good, q.reward[good]);
      world.quests.done[player] = q.index + 1;
      world.say(player, `Goal reached: ${q.text}. You receive ${rewardText(q.reward)}`);
      const next = currentQuest(world, player);
      world.say(player, next ? `New goal: ${next.text}` : 'You have reached every goal. Well done!');
    }
  }
}
