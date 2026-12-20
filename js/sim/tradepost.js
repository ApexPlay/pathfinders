// The Trading Post: when you and a teammate each have one, goods one of you has plenty of are swapped
// for goods the other has plenty of, by themselves. It never takes your last goods, and it waits while
// soldiers are fighting. Deterministic like the rest of js/sim/.
import { add } from './building.js';
import { GIFT_GOODS, inCombat, availableGood } from './signals.js';
import { hasTech } from './research.js';
import { goodName } from '../data.js';
import { paceOf, STEP_LENGTH } from './settler.js';

export const POST_EVERY = 300; // ticks between swaps (30 seconds)
export const POST_SURPLUS = 20; // a good counts as surplus above this many in store...
export const POST_SHORT = 6;    // ...and as short at or below this many
export const POST_KEEP = 12;    // the sender always keeps at least this many
export const POST_BATCH = 10;   // most of one good sent in a swap
export const POST_GOLD = 1;     // gold each side earns for every kind of good swapped (gold itself is never swapped)

// Traders: each swap is carried by a trader walking between the two posts (the fastest way their owner has:
// on foot, then horse, camel or carriage once researched). Goods leave the sender at once and arrive with the trader.
const WAYS = [['', null], ['horse', 'horses'], ['camel', 'camels'], ['carriage', 'wagons']];
export function fastestWay(world, p) {
  let best = '';
  for (const [mount, tech] of WAYS) if ((!tech || hasTech(world, p, tech)) && paceOf(mount)[0] > paceOf(best)[0]) best = mount;
  return best;
}
const postOf = (world, p) => world.buildings.find((b) => b.typeId === 'trading_post' && b.player === p && b.constructed && !b.demolished && !b.razed);
/** Where a trader is, in grid cells, at a moment (a fraction of a tick may be added), or null once arrived. */
export function traderAt(world, c, time) {
  const t = (time - c.start) / c.ticks;
  return t >= 1 ? null : [c.fx + (c.tx - c.fx) * Math.max(0, t), c.fy + (c.ty - c.fy) * Math.max(0, t)];
}

const hasPost = (world, p) => world.buildings.some((b) => b.typeId === 'trading_post' && b.player === p && b.constructed && !b.demolished && !b.razed);

export function updateTradePosts(world) {
  if (world.tick % POST_EVERY !== 0 || world.result || inCombat(world)) return;
  const people = world.humans.filter((p) => !world.out[p] && world.hq(p) && hasPost(world, p));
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
        dispatch(world, from, to, good, n);
      }
    }
  }
}

function dispatch(world, from, to, good, n) {
  let c = world.caravans.find((x) => x.from === from && x.to === to && x.start === world.tick);
  if (!c) {
    const a = postOf(world, from), b = postOf(world, to), W = world.map.width;
    const [fx, fy, tx, ty] = [a.door % W, (a.door / W) | 0, b.door % W, (b.door / W) | 0];
    const dx = Math.abs(tx - fx), dy = Math.abs(ty - fy);
    const mount = fastestWay(world, from);
    const ticks = Math.max(20, Math.ceil(((Math.max(dx, dy) + Math.min(dx, dy) * 0.5) * STEP_LENGTH) / paceOf(mount)[1]));
    c = { id: world.caravanSeq++, from, to, mount, fx, fy, tx, ty, start: world.tick, ticks, goods: [] };
    world.caravans.push(c);
  }
  c.goods.push([good, n]);
}

/** Traders that have reached the other post hand over their goods; both towns earn gold for each kind. */
export function arriveTraders(world) {
  const gold = new Map(), got = new Map(), sent = new Map();
  world.caravans = world.caravans.filter((c) => {
    if (world.tick < c.start + c.ticks) return true;
    const dest = world.out[c.to] || !world.hq(c.to) ? c.from : c.to; // a town that has gone: the trader walks home
    for (const [good, n] of c.goods) {
      add(world.hq(dest).stockOut, good, n);
      if (dest !== c.to) continue;
      for (const p of [c.from, c.to]) {
        if (world.hq(p)) add(world.hq(p).stockOut, 'gold', POST_GOLD);
        gold.set(p, (gold.get(p) || 0) + POST_GOLD);
      }
      const text = `${n} ${goodName(good).toLowerCase()}`;
      (sent.get(c.from) || sent.set(c.from, []).get(c.from)).push(text);
      (got.get(c.to) || got.set(c.to, []).get(c.to)).push(text);
    }
    return false;
  });
  for (const p of new Set([...sent.keys(), ...got.keys()])) {
    const parts = [];
    if (sent.has(p)) parts.push(`sent ${sent.get(p).join(', ')}`);
    if (got.has(p)) parts.push(`received ${got.get(p).join(', ')}`);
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
