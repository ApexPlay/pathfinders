// The Trading Post: when you and a teammate each have one, goods one of you has plenty of are swapped
// for goods the other has plenty of, by themselves. It never takes your last goods, and it waits while
// soldiers are fighting. Deterministic like the rest of js/sim/.
import { add } from './building.js';
import { GIFT_GOODS, inCombat, availableGood } from './signals.js';
import { hasTech } from './research.js';
import { goodName } from '../data.js';

export const POST_EVERY = 300; // ticks between swaps (30 seconds)
export const POST_SURPLUS = 20; // a good counts as surplus above this many in store...
export const POST_SHORT = 6;    // ...and as short at or below this many
export const POST_KEEP = 12;    // the sender always keeps at least this many
export const POST_BATCH = 10;   // most of one good sent in a swap
export const POST_GOLD = 1;     // gold each side earns for every kind of good swapped (gold itself is never swapped)

const hasPost = (world, p) => world.buildings.some((b) => b.typeId === 'trading_post' && b.player === p && b.constructed && !b.demolished && !b.razed);

export function updateTradePosts(world) {
  if (world.tick % POST_EVERY !== 0 || world.result || inCombat(world)) return;
  const people = world.humans.filter((p) => !world.out[p] && world.hq(p) && hasPost(world, p));
  const gold = new Map();
  const moved = new Map(); // player -> { sent: [], got: [] }
  const note = (p, k, text) => { if (!moved.has(p)) moved.set(p, { sent: [], got: [] }); moved.get(p)[k].push(text); };
  for (let i = 0; i < people.length; i++) {
    for (let j = i + 1; j < people.length; j++) {
      const a = people[i], b = people[j];
      if (world.teamOf(a) !== world.teamOf(b)) continue;
      for (const good of GIFT_GOODS) {
        if (good === 'gold') continue;
        const ha = availableGood(world, good, a), hb = availableGood(world, good, b);
        const [from, to, hi, lo] = ha >= hb ? [a, b, ha, hb] : [b, a, hb, ha];
        if (hi < POST_SURPLUS || lo > POST_SHORT) continue;
        const n = Math.min(POST_BATCH, Math.floor((hi - lo) / 3), hi - POST_KEEP);
        if (n < 1) continue;
        for (let k = 0; k < n; k++) add(world.sourceOf(good, from).stockOut, good, -1);
        add(world.hq(to).stockOut, good, n);
        add(world.hq(from).stockOut, 'gold', POST_GOLD);
        add(world.hq(to).stockOut, 'gold', POST_GOLD);
        gold.set(from, (gold.get(from) || 0) + POST_GOLD);
        gold.set(to, (gold.get(to) || 0) + POST_GOLD);
        note(from, 'sent', `${n} ${goodName(good).toLowerCase()}`);
        note(to, 'got', `${n} ${goodName(good).toLowerCase()}`);
      }
    }
  }
  for (const [p, m] of moved) {
    const parts = [];
    if (m.sent.length) parts.push(`sent ${m.sent.join(', ')}`);
    if (m.got.length) parts.push(`received ${m.got.join(', ')}`);
    world.say(p, `Trading Post: ${parts.join('; ')} (+${gold.get(p)} gold)`);
  }
}

/** The teammates of a player who has just finished a Trading Post hear of it, and what they need to do the same. */
export function tellAlliesOfPost(world, player) {
  for (const p of world.humans) {
    if (p === player || world.out[p] || world.teamOf(p) !== world.teamOf(player)) continue;
    if (hasPost(world, p)) continue;
    world.say(p, hasTech(world, p, 'trade')
      ? 'Your ally built a Trading Post. Build one too, and spare goods will be swapped for gold'
      : 'Your ally built a Trading Post. Research Trade, then build one too');
  }
}
