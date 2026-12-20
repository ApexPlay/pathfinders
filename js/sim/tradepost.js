// The Trading Post: when you and a teammate each have one, goods one of you has plenty of are swapped
// for goods the other has plenty of, by themselves. It never takes your last goods, and it waits while
// soldiers are fighting. Deterministic like the rest of js/sim/.
import { add } from './building.js';
import { GIFT_GOODS, inCombat, availableGood } from './signals.js';
import { goodName } from '../data.js';

export const POST_EVERY = 300; // ticks between swaps (30 seconds)
export const POST_SURPLUS = 20; // a good counts as surplus above this many in store...
export const POST_SHORT = 6;    // ...and as short at or below this many
export const POST_KEEP = 12;    // the sender always keeps at least this many
export const POST_BATCH = 10;   // most of one good sent in a swap

const hasPost = (world, p) => world.buildings.some((b) => b.typeId === 'trading_post' && b.player === p && b.constructed && !b.demolished && !b.razed);

export function updateTradePosts(world) {
  if (world.tick % POST_EVERY !== 0 || world.result || inCombat(world)) return;
  const people = world.humans.filter((p) => !world.out[p] && world.hq(p) && hasPost(world, p));
  const moved = new Map(); // player -> { sent: [], got: [] }
  const note = (p, k, text) => { if (!moved.has(p)) moved.set(p, { sent: [], got: [] }); moved.get(p)[k].push(text); };
  for (let i = 0; i < people.length; i++) {
    for (let j = i + 1; j < people.length; j++) {
      const a = people[i], b = people[j];
      if (world.teamOf(a) !== world.teamOf(b)) continue;
      for (const good of GIFT_GOODS) {
        const ha = availableGood(world, good, a), hb = availableGood(world, good, b);
        const [from, to, hi, lo] = ha >= hb ? [a, b, ha, hb] : [b, a, hb, ha];
        if (hi < POST_SURPLUS || lo > POST_SHORT) continue;
        const n = Math.min(POST_BATCH, Math.floor((hi - lo) / 3), hi - POST_KEEP);
        if (n < 1) continue;
        for (let k = 0; k < n; k++) add(world.sourceOf(good, from).stockOut, good, -1);
        add(world.hq(to).stockOut, good, n);
        note(from, 'sent', `${n} ${goodName(good).toLowerCase()}`);
        note(to, 'got', `${n} ${goodName(good).toLowerCase()}`);
      }
    }
  }
  for (const [p, m] of moved) {
    const parts = [];
    if (m.sent.length) parts.push(`sent ${m.sent.join(', ')}`);
    if (m.got.length) parts.push(`received ${m.got.join(', ')}`);
    world.say(p, `Trading Post: ${parts.join('; ')}`);
  }
}
