// Talking to the other player: sending goods to an ally, 2-player trade, pointing at the map, and quick messages.
// They go through the same orders as everything else, so both screens agree.
import { add } from './building.js';
import { S } from './settler.js';
import { goodName } from '../data.js';

export const GIFT_GOODS = ['plank', 'stone', 'bread', 'egg', 'rations', 'cheese', 'meat', 'fish', 'honey', 'olive_oil', 'herbs', 'spices', 'salt', 'salve', 'gold', 'iron', 'coal'];
export const GIFT_MAX = 50;
export const TRADE_TICKS = 600; // 60 seconds before an unanswered trade offer expires
export const PING_KINDS = { look: 'Look here', help: 'Help here', attack: 'Attack here' };
export const PING_TICKS = 100; // 10 seconds on the map
const MAX_PINGS = 3;           // per player; a new one pushes out the oldest
export const EMOTES = ['Hello!', 'Thanks!', 'Well played', 'I need help', 'Good luck'];
const ATTACK_STATES = new Set([S.ATTACKING, S.FIGHTING, S.INTERCEPT, S.SKIRMISH, S.SHOOTING]);

export const newSignals = () => ({ pings: [], trades: [], next: 0 });
export const inCombat = (world) => world.settlers.some((s) => !s.retired && ATTACK_STATES.has(s.state));

export const availableGood = (world, good, player) => [world.hq(player), ...world.stores(player)].reduce((n, b) => n + Math.max(0, b.availableOut(good)), 0);
/** Who a trade offer goes to: your ally, your rival, or in a party the person you pick (`to`), or the only other person there is. */
const partnerOf = (world, player, to = 0) => {
  if (world.party) {
    const others = world.humans.filter((p) => p !== player && !world.out[p]);
    if (others.includes(to)) return to;
    const ally = world.allyOf(player);
    return others.length === 1 ? others[0] : others.includes(ally) ? ally : 0;
  }
  return world.coop ? world.allyOf(player) : world.versus ? (player === 1 ? 2 : 1) : 0;
};
/** What the other player is to you, for the news. */
const calling = (world, from, to) => (world.coop || (world.party && !world.foes(from, to)) ? 'Your ally' : world.party ? `Player ${from}` : 'Your rival');

/** Sends goods from `player`'s headquarters and stores to their ally's headquarters. '' or why not. */
export function gift(world, player, good, n) {
  const ally = world.allyOf(player);
  if (!ally || !world.humans.includes(ally) || !world.hq(ally) || !world.hq(player)) return 'You can only send goods to an ally';
  if (world.out[player] || world.out[ally]) return "Can't send goods now";
  if (!GIFT_GOODS.includes(good)) return "That can't be sent";
  n = Math.floor(Number(n));
  if (!(n >= 1) || n > GIFT_MAX) return `Send between 1 and ${GIFT_MAX}`;
  const have = availableGood(world, good, player);
  if (have < n) return `You only have ${have} ${goodName(good).toLowerCase()} in store`;
  for (let k = 0; k < n; k++) add(world.sourceOf(good, player).stockOut, good, -1);
  add(world.hq(ally).stockOut, good, n);
  const what = `${n} ${goodName(good).toLowerCase()}`;
  world.say(player, `You sent your ally ${what}`);
  world.say(ally, `Your ally sent you ${what}`);
  return '';
}

/** Proposes a two-way trade to the other player. Blocked during an attack. */
export function offerTrade(world, player, giveGood, giveN, wantGood, wantN, toWho = 0) {
  const to = partnerOf(world, player, Number(toWho) || 0);
  if (!to || !world.hq(to) || !world.hq(player)) return 'Trading is only for 2-player games';
  if (world.result || world.out[player] || world.out[to]) return "Can't trade now";
  if (inCombat(world)) return 'No trading during an attack';
  if (!GIFT_GOODS.includes(giveGood) || !GIFT_GOODS.includes(wantGood)) return "That can't be traded";
  if (giveGood === wantGood) return 'Choose two different goods to trade';
  giveN = Math.floor(Number(giveN));
  wantN = Math.floor(Number(wantN));
  if (!(giveN >= 1) || giveN > GIFT_MAX || !(wantN >= 1) || wantN > GIFT_MAX) return `Trade between 1 and ${GIFT_MAX}`;
  const have = availableGood(world, giveGood, player);
  if (have < giveN) return `You only have ${have} ${goodName(giveGood).toLowerCase()} in store`;
  const trades = world.signals.trades || (world.signals.trades = []);
  for (let i = trades.length - 1; i >= 0; i--) if (trades[i].from === player) trades.splice(i, 1);
  trades.push({ id: world.signals.next++, from: player, to, giveGood, giveN, wantGood, wantN, until: world.tick + TRADE_TICKS });
  const offerText = `${giveN} ${goodName(giveGood).toLowerCase()} for ${wantN} ${goodName(wantGood).toLowerCase()}`;
  world.say(player, `Trade offered: ${offerText}`);
  world.say(to, `${calling(world, player, to)} offers ${offerText}`);
  return '';
}

/** Accepts a pending trade offer from the other player. Blocked during an attack. */
export function acceptTrade(world, player, id) {
  if (world.result || world.out[player]) return "Can't trade now";
  if (inCombat(world)) return 'No trading during an attack';
  const trades = world.signals.trades || [];
  const idx = trades.findIndex((t) => t.id === id && t.to === player);
  if (idx < 0) return 'That trade offer is gone';
  const t = trades[idx];
  if (world.out[t.from] || !world.hq(t.from) || !world.hq(player)) return "Can't trade now";
  if (availableGood(world, t.giveGood, t.from) < t.giveN) return `The other player no longer has ${t.giveN} ${goodName(t.giveGood).toLowerCase()}`;
  if (availableGood(world, t.wantGood, player) < t.wantN) return `You need ${t.wantN} ${goodName(t.wantGood).toLowerCase()} in store`;
  for (let k = 0; k < t.giveN; k++) add(world.sourceOf(t.giveGood, t.from).stockOut, t.giveGood, -1);
  for (let k = 0; k < t.wantN; k++) add(world.sourceOf(t.wantGood, player).stockOut, t.wantGood, -1);
  add(world.hq(player).stockOut, t.giveGood, t.giveN);
  add(world.hq(t.from).stockOut, t.wantGood, t.wantN);
  trades.splice(idx, 1);
  const msg = `Trade complete: ${t.giveN} ${goodName(t.giveGood).toLowerCase()} for ${t.wantN} ${goodName(t.wantGood).toLowerCase()}`;
  world.say(t.from, msg);
  world.say(player, msg);
  return '';
}

/** Declines (as recipient) or cancels (as sender) a pending trade offer. */
export function declineTrade(world, player, id) {
  const trades = world.signals.trades || [];
  const idx = trades.findIndex((t) => t.id === id && (t.to === player || t.from === player));
  if (idx < 0) return '';
  const t = trades[idx];
  trades.splice(idx, 1);
  const other = t.from === player ? t.to : t.from;
  world.say(other, t.from === player ? 'Trade offer cancelled' : 'Trade offer declined');
  return '';
}

/** Points at a spot on the map for both players, for a few seconds. '' or why not. */
export function ping(world, player, x, y, kind) {
  if (!world.coop && !(world.party && world.humans.includes(world.allyOf(player)))) return 'Pings are for playing together';
  if (!PING_KINDS[kind]) return "That isn't a ping";
  if (!world.map.inBounds(x, y)) return 'Point at the map';
  const mine = world.signals.pings.filter((p) => p.player === player);
  for (const old of mine.slice(0, Math.max(0, mine.length - (MAX_PINGS - 1)))) world.signals.pings.splice(world.signals.pings.indexOf(old), 1);
  world.signals.pings.push({ id: world.signals.next++, player, cell: world.map.idx(x, y), kind, until: world.tick + PING_TICKS });
  const ally = world.allyOf(player);
  if (ally) world.say(ally, `Your ally: ${PING_KINDS[kind]}`);
  return '';
}

/** A quick message to the other player. '' or why not. */
export function emote(world, player, i) {
  const everyone = world.party ? world.humans.filter((p) => p !== player) : [];
  if (!world.coop && !world.versus && everyone.length === 0) return 'There is nobody to talk to';
  const phrase = EMOTES[i];
  if (!phrase) return '';
  const to = world.party ? everyone : [world.coop ? world.allyOf(player) : player === 1 ? 2 : 1];
  world.say(player, `You said: ${phrase}`);
  for (const t of to) world.say(t, `${calling(world, player, t)} says: ${phrase}`);
  return '';
}

/** Once a second: let old pings and expired trade offers go. */
export function updateSignals(world) {
  if (world.tick % 10 !== 0) return;
  if (world.signals.pings.length) world.signals.pings = world.signals.pings.filter((p) => p.until > world.tick);
  if (world.signals.trades?.length) world.signals.trades = world.signals.trades.filter((t) => t.until > world.tick);
}
