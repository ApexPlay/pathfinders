// The Trading Post: when you and a teammate each have one, a trader walks (or rides) back and forth between
// the posts carrying spare goods to whoever is short, and brings a reward home each time. The trader rests
// after every arrival. It never takes your last goods and it waits while soldiers are fighting.
// Deterministic like the rest of js/sim/.
import { add } from './building.js';
import { GIFT_GOODS, inCombat, availableGood } from './signals.js';
import { hasTech } from './research.js';
import { goodName } from '../data.js';
import { paceOf, STEP_LENGTH } from './settler.js';

export const POST_SURPLUS = 20; // a good counts as surplus above this many in store...
export const POST_SHORT = 6;    // ...and as short at or below this many
export const POST_KEEP = 12;    // the sender always keeps at least this many
export const POST_BATCH = 10;   // most of one good carried in a trip
export const REST_TICKS = 3000; // a trader rests five minutes after each arrival
export const REWARD_GOLD = 3;   // gold for a gold reward
export const REWARD_RARE = 2;   // of a rare good for the other kind of reward
export const RARE_GOODS = ['spices', 'iron', 'salve', 'olive_oil'];

// Each trader goes the fastest way their town has: on foot, then horse, camel or carriage once researched.
const WAYS = [['', null], ['horse', 'horses'], ['camel', 'camels'], ['carriage', 'wagons']];
export function fastestWay(world, p) {
  let best = '';
  for (const [mount, tech] of WAYS) if ((!tech || hasTech(world, p, tech)) && paceOf(mount)[0] > paceOf(best)[0]) best = mount;
  return best;
}
const postOf = (world, p) => world.buildings.find((b) => b.typeId === 'trading_post' && b.player === p && b.constructed && !b.demolished && !b.razed);
const hasPost = (world, p) => !!postOf(world, p);
const W = (world) => world.map.width;

/** Where a trader on the road is, in grid cells, at a moment (a fraction of a tick may be added); null if not travelling. */
export function traderAt(world, tr, time) {
  const c = tr.trip;
  if (!c) return null;
  const t = Math.min(1, Math.max(0, (time - c.start) / c.ticks));
  return [c.fx + (c.tx - c.fx) * t, c.fy + (c.ty - c.fy) * t];
}
/** Where a resting trader waits: the door of the post it is at, in grid cells. */
export function restingAt(world, tr) {
  const post = postOf(world, tr.at);
  return post ? [post.door % W(world), (post.door / W(world)) | 0] : null;
}

/** What a trader leaving `from` for `to` would carry: [good, n] pairs of what the sender has plenty of and the other is short of. */
function load(world, from, to) {
  const goods = [];
  for (const good of GIFT_GOODS) {
    if (good === 'gold') continue;
    const hi = availableGood(world, good, from), lo = availableGood(world, good, to);
    if (hi < POST_SURPLUS || lo > POST_SHORT) continue;
    const n = Math.min(POST_BATCH, Math.floor((hi - lo) / 3), hi - POST_KEEP);
    if (n >= 1) goods.push([good, n]);
  }
  return goods;
}

function depart(world, tr, goods) {
  const from = tr.at, to = from === tr.a ? tr.b : tr.a;
  for (const [good, n] of goods) for (let k = 0; k < n; k++) add(world.sourceOf(good, from).stockOut, good, -1);
  const a = postOf(world, from), b = postOf(world, to), w = W(world);
  const [fx, fy, tx, ty] = [a.door % w, (a.door / w) | 0, b.door % w, (b.door / w) | 0];
  const dx = Math.abs(tx - fx), dy = Math.abs(ty - fy);
  const mount = fastestWay(world, tr.a);
  const ticks = Math.max(20, Math.ceil(((Math.max(dx, dy) + Math.min(dx, dy) * 0.5) * STEP_LENGTH) / paceOf(mount)[1]));
  tr.trip = { from, to, mount, fx, fy, tx, ty, start: world.tick, ticks, goods };
}

function reward(world) {
  if (world.rng.next() < 0.55) return ['gold', REWARD_GOLD];
  return [RARE_GOODS[Math.floor(world.rng.next() * RARE_GOODS.length)], REWARD_RARE];
}

function arrive(world, tr) {
  const c = tr.trip;
  tr.trip = null;
  tr.at = c.to;
  const home = c.to === tr.a;
  if (home) tr.restUntil = world.tick + REST_TICKS; // a trader rests only at its own town's post
  const dest = !world.out[c.to] && world.hq(c.to) ? c.to : c.from; // a town that has gone: the trader walks home
  if (c.goods.length) {
    const text = c.goods.map(([g, n]) => `${n} ${goodName(g).toLowerCase()}`).join(', ');
    for (const [good, n] of c.goods) if (world.hq(dest)) add(world.hq(dest).stockOut, good, n);
    if (dest === c.to) {
      const notes = [];
      for (const p of [c.from, c.to]) {
        const [good, n] = reward(world);
        if (world.hq(p)) add(world.hq(p).stockOut, good, n);
        notes.push(`+${n} ${goodName(good).toLowerCase()}`);
      }
      const owner = tr.a;
      world.say(c.from, `Your trader ${c.from === owner ? 'reached your ally' : 'is back'} with ${text} (${notes[0]})`);
      world.say(c.to, `A trader brought you ${text} (${notes[1]})`);
    }
  }
  if (home) world.say(tr.a, 'Your trader is resting at your Trading Post for 5 minutes');
  else if (!world.out[tr.b] && hasPost(world, tr.b) && hasPost(world, tr.a)) depart(world, tr, load(world, tr.b, tr.a)); // straight back, with their spare goods
  else { tr.at = tr.a; tr.restUntil = world.tick + REST_TICKS; }
}

export function updateTradePosts(world) {
  if (world.result) return;
  if (world.tick % 100 === 0) { // each player with a post gets a trader to every ally who has one
    const people = world.humans.filter((p) => !world.out[p] && world.hq(p) && hasPost(world, p));
    for (const a of people) for (const b of people) {
      if (a === b || world.teamOf(a) !== world.teamOf(b) || world.traders.some((t) => t.a === a && t.b === b)) continue;
      world.traders.push({ id: world.traderSeq++, a, b, at: a, restUntil: world.tick, trip: null });
    }
  }
  for (const tr of world.traders) {
    if (tr.trip) {
      if (world.tick >= tr.trip.start + tr.trip.ticks) arrive(world, tr);
      continue;
    }
    if (tr.at !== tr.a) { tr.at = tr.a; tr.restUntil = world.tick + REST_TICKS; } // never left stranded at an ally's post
    if (world.tick < tr.restUntil || world.tick % 30 !== 0 || inCombat(world)) continue;
    if (world.out[tr.a] || world.out[tr.b] || !hasPost(world, tr.a) || !hasPost(world, tr.b)) continue;
    const out = load(world, tr.a, tr.b);
    if (out.length && load(world, tr.b, tr.a).length) depart(world, tr, out); // only when each side has spare goods to share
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
