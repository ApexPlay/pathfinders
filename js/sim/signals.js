// Talking to the other player: sending goods to an ally, pointing at the map, and quick messages.
// They go through the same orders as everything else, so both screens agree.
import { add } from './building.js';
import { goodName } from '../data.js';

export const GIFT_GOODS = ['plank', 'stone', 'bread', 'meat', 'fish', 'honey', 'gold', 'iron', 'coal'];
export const GIFT_MAX = 50;
export const PING_KINDS = { look: 'Look here', help: 'Help here', attack: 'Attack here' };
export const PING_TICKS = 100; // 10 seconds on the map
const MAX_PINGS = 3;           // per player; a new one pushes out the oldest
export const EMOTES = ['Hello!', 'Thanks!', 'Well played', 'I need help', 'Good luck'];

export const newSignals = () => ({ pings: [], next: 0 });

const available = (world, good, player) => [world.hq(player), ...world.stores(player)].reduce((n, b) => n + Math.max(0, b.availableOut(good)), 0);

/** Sends goods from `player`'s headquarters and stores to their ally's headquarters. '' or why not. */
export function gift(world, player, good, n) {
  const ally = world.allyOf(player);
  if (!ally || !world.hq(ally) || !world.hq(player)) return 'You can only send goods to an ally';
  if (world.out[player] || world.out[ally]) return "Can't send goods now";
  if (!GIFT_GOODS.includes(good)) return "That can't be sent";
  n = Math.floor(Number(n));
  if (!(n >= 1) || n > GIFT_MAX) return `Send between 1 and ${GIFT_MAX}`;
  const have = available(world, good, player);
  if (have < n) return `You only have ${have} ${goodName(good).toLowerCase()} in store`;
  for (let k = 0; k < n; k++) add(world.sourceOf(good, player).stockOut, good, -1);
  add(world.hq(ally).stockOut, good, n);
  const what = `${n} ${goodName(good).toLowerCase()}`;
  world.say(player, `You sent your ally ${what}`);
  world.say(ally, `Your ally sent you ${what}`);
  return '';
}

/** Points at a spot on the map for both players, for a few seconds. '' or why not. */
export function ping(world, player, x, y, kind) {
  if (!world.coop) return 'Pings are for playing together';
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
  if (!world.coop && !world.versus) return 'There is nobody to talk to';
  const phrase = EMOTES[i];
  if (!phrase) return '';
  const to = world.coop ? world.allyOf(player) : player === 1 ? 2 : 1;
  world.say(player, `You said: ${phrase}`);
  world.say(to, `${world.coop ? 'Your ally' : 'Your rival'} says: ${phrase}`);
  return '';
}

/** Once a second: let old pings go. */
export function updateSignals(world) {
  if (world.tick % 10 !== 0 || !world.signals.pings.length) return;
  world.signals.pings = world.signals.pings.filter((p) => p.until > world.tick);
}
