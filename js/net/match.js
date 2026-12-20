// Two people playing over a connection. Both browsers run the same simulation from
// the same seed, and only orders cross the wire. The host keeps the clock: it gives
// every order its tick, and the guest never runs past the last tick it has heard of.
import { matchLog } from './log.js';

export const ORDERS = ['place', 'attack', 'demolish', 'reinforce', 'help', 'handover', 'recall', 'posture', 'storefilter', 'pause', 'star', 'upgrade', 'upgradeGroup', 'festival', 'gift', 'offer', 'acceptTrade', 'declineTrade', 'ping', 'emote', 'scout', 'fishboat', 'seaattack', 'research']; // every order the game takes: tests/rules.test.js checks the list
export const CHECK_EVERY = 100; // ticks between comparing the two games
export const PROTOCOL = 16;      // bump when the messages change: two games on different protocols refuse to start
export const SEND_EVERY = 4;    // ticks between the host's messages: public relays drop them if sent faster
export const MAX_LEAD = 40;     // ticks the host may run ahead of where the guest says it is, then it waits
const ASK_AGAIN = 3;            // messages heard while one is still missing, before asking for it again
const ORDER_QUIET = 8;          // messages heard without the host confirming an order, before the guest sends it again
const RESEND_AT_MOST = 100;     // old messages sent back, all in one, in answer to one request

/**
 * What two games must share to play together: the save version, and a fingerprint of every
 * building and good, so that a phone and an iPad on different builds refuse to start.
 */
export function rulesId(saveVersion, ...definitions) {
  let h = 2166136261;
  for (const ch of JSON.stringify([PROTOCOL, definitions])) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return `${saveVersion}.${h.toString(36)}`;
}

export const CHECK_PARTS = ['clock', 'random', 'map', 'settlers', 'buildings'];

/** The game's fingerprint in five pieces, so that a mismatch can say which part of the game differs. */
export function checkParts(world) {
  const hash = () => {
    let h = 2166136261;
    return { mix(n) { h = Math.imul(h ^ (n | 0), 16777619) >>> 0; }, get h() { return h; } };
  };
  const clock = hash(), random = hash(), map = hash(), settlers = hash(), buildings = hash();
  clock.mix(world.tick);
  random.mix(world.rng.s);
  map.mix(world.map.version); // fields, trees and wild plants
  for (const s of world.settlers) if (!s.retired) { settlers.mix(s.id); settlers.mix(s.cell); settlers.mix(s.player); }
  for (const b of world.buildings) {
    buildings.mix(b.player);
    buildings.mix(b.constructed ? 1 : 0);
    buildings.mix(b.garrison.length);
    for (const good in b.stockOut) buildings.mix(b.stockOut[good]);
  }
  return [clock.h, random.h, map.h, settlers.h, buildings.h];
}

/** One number for the whole game, to notice if the two have drifted apart. */
export function checksum(world) {
  let h = 2166136261;
  for (const part of checkParts(world)) h = Math.imul(h ^ part, 16777619) >>> 0;
  return h;
}

export class Match {
  /**
   * `me` is 1 for the host, and for a guest the seat it was given: 2 (playing each other), 3 (together
   * against the computer) or any other seat of a party; `send(msg, seat)` delivers a message to the
   * other side (the host can send to one guest, or leave out `seat` to tell all of them).
   */
  constructor(world, me, send) {
    this.world = world;
    this.me = me;
    this.guest = world.coop ? 3 : 2; // the first guest's player number
    this.guests = world.humans.filter((p) => p !== 1); // the seats of every guest
    this.gone = new Set();           // guests who have left
    this.ordersHeard = {};           // host: how many of each guest's orders have arrived, in order
    this.guestTicks = {};            // ... how far each guest last said it had got
    this.acked = {};                 // ... and which message each has heard up to
    for (const g of this.guests) { this.ordersHeard[g] = 0; this.guestTicks[g] = 0; this.acked[g] = 0; }
    this.send = send;
    this.broken = false;
    this.why = '';
    this.stats = { gaps: 0, resent: 0, ordersResent: 0 };
    // host: orders waiting for a tick, and everything the guest might still ask to hear again
    this.pending = [];
    this.outbox = [];
    this.checks = [];
    this.sentTo = 0;
    this.seq = 0;          // messages sent so far, each numbered
    this.history = [];     // ... kept until the guest says it has them
    // guest: what the host has said
    this.until = 0;
    this.orders = new Map();   // tick -> orders
    this.expected = new Map(); // tick -> [checksum, parts]
    this.next = 1;             // the number of the message it is waiting for
    this.early = new Map();    // messages that came before one that is missing
    this.askedFor = 0;
    this.skipped = 0;
    this.ordersMade = 0;       // the guest's own orders, numbered
    this.unconfirmed = [];     // ... until the host says it has them
    this.quiet = 0;
    this.reported = 0;         // the message the guest was waiting for at its last report
    matchLog.add(`match started as ${this.host ? 'host' : 'guest'}, seed ${world.seed}`);
  }

  get host() { return this.me === 1; }

  /** How many of the (first) guest's orders have arrived. */
  get heardOrders() { return this.ordersHeard[this.guest] ?? 0; }

  /** The guests still here. */
  get present() { return this.guests.filter((g) => !this.gone.has(g)); }

  /** How far the slowest guest has got. */
  get guestTick() { return this.present.length ? Math.min(...this.present.map((g) => this.guestTicks[g])) : this.world.tick; }

  /** A guest has gone: stop waiting for them. Their town is left as it is. */
  guestLeft(seat) {
    this.gone.add(seat);
    this.history = this.history.filter((m) => m.n > this.lowestAck());
    matchLog.add(`guest ${seat} left`);
    if (this.host) this.pending.push({ type: 'handover', seat, player: 1 }); // the computer plays on for them, in every game at the same tick
  }

  lowestAck() { return this.present.length ? Math.min(...this.present.map((g) => this.acked[g])) : this.seq; }

  /** How many ticks the guest still has to run to catch up. */
  get behind() { return this.host ? 0 : this.until - this.world.tick; }

  /** The host has run as far ahead of the guest as it may. */
  get waiting() { return this.host && this.world.tick - this.guestTick >= MAX_LEAD; }

  /** You gave an order. */
  order(cmd) {
    if (this.host) { this.pending.push({ ...cmd, player: 1 }); return; }
    const n = ++this.ordersMade;
    if (!this.unconfirmed.length) this.quiet = 0;
    this.unconfirmed.push({ n, c: cmd });
    this.send({ k: 'order', n, c: cmd });
  }

  /** A message from the other side. */
  receive(msg, from = this.guest) {
    if (this.host) this.hostHears(msg, from);
    else if (msg.k === 'ticks') this.guestHears(msg);
    else if (msg.k === 'batch') for (const m of msg.msgs) this.guestHears(m, false);
  }

  /**
   * The guest says how far it has got: call a couple of times a second. It lets the host
   * forget old messages and wait if need be, and asks again if nothing new has come.
   */
  report() {
    if (this.host) return;
    this.send({ k: 'ack', n: this.next - 1, tick: this.world.tick });
    // the last message may be the lost one, with nothing after it to show the gap
    if (this.world.tick >= this.until && this.reported === this.next) this.send({ k: 'resend', from: this.next });
    this.reported = this.next;
  }

  hostHears(msg, from = this.guest) {
    if (!this.guests.includes(from) || this.gone.has(from)) return;
    if (msg.k === 'order' && msg.c && ORDERS.includes(msg.c.type)) {
      // orders count off in turn: a repeat is ignored, and so is one that arrives ahead of a lost one
      const heard = this.ordersHeard[from];
      if (msg.n === heard + 1) {
        this.ordersHeard[from]++;
        this.pending.push({ ...msg.c, player: from }); // whatever the guest says, their orders are the guest's
      } else if (msg.n > heard + 1) {
        matchLog.add(`order ${heard + 1} from guest ${from} is missing (got ${msg.n}); waiting for it to be sent again`);
      }
    } else if (msg.k === 'resend') {
      const again = this.history.filter((m) => m.n >= msg.from).slice(0, RESEND_AT_MOST);
      if (!again.length) return;
      this.stats.resent += again.length;
      matchLog.add(`guest ${from} asked for messages from ${msg.from}: sending ${again.length} again`);
      this.send({ k: 'batch', msgs: again }, from);
    } else if (msg.k === 'ack') {
      this.guestTicks[from] = Math.max(this.guestTicks[from], msg.tick | 0);
      this.acked[from] = Math.max(this.acked[from], msg.n | 0);
      this.history = this.history.filter((m) => m.n > this.lowestAck());
    }
  }

  guestHears(msg, ask = true) {
    if (msg.n < this.next) return; // heard it already
    if (msg.n > this.next) {
      this.early.set(msg.n, msg);
      if (ask) this.askAgain(); // not from inside an answer to the last asking
      return;
    }
    this.apply(msg);
    while (this.early.has(this.next)) {
      const m = this.early.get(this.next);
      this.early.delete(this.next);
      this.apply(m);
    }
  }

  /** One message from the host, in its turn. */
  apply(msg) {
    this.next = msg.n + 1;
    this.until = msg.to;
    for (const [t, c] of msg.orders) {
      if (!this.orders.has(t)) this.orders.set(t, []);
      this.orders.get(t).push(c);
    }
    for (const [t, sum, parts] of msg.checks) this.expected.set(t, [sum, parts]);
    // the host says how many of this side's orders it has: send the rest again if it is slow to
    const got = typeof msg.got === 'object' ? msg.got[this.me] ?? 0 : msg.got;
    this.unconfirmed = this.unconfirmed.filter((o) => o.n > got);
    if (!this.unconfirmed.length) this.quiet = 0;
    else if (++this.quiet >= ORDER_QUIET) {
      this.quiet = 0;
      this.stats.ordersResent += this.unconfirmed.length;
      matchLog.add(`host has not confirmed order ${this.unconfirmed[0].n}: sending ${this.unconfirmed.length} again`);
      for (const o of this.unconfirmed) this.send({ k: 'order', n: o.n, c: o.c });
    }
  }

  /** A message is missing: ask the host for it, and again if it still has not come. */
  askAgain() {
    if (this.askedFor !== this.next) {
      this.stats.gaps++;
      matchLog.add(`message ${this.next} from the host is missing (got ${[...this.early.keys()][0]}): asking for it again`);
      this.askedFor = this.next;
      this.skipped = 0;
    } else if (++this.skipped < ASK_AGAIN) return;
    this.skipped = 0;
    this.send({ k: 'resend', from: this.next });
  }

  canStep() { return this.host ? !this.waiting : this.world.tick < this.until; }

  /** Runs one tick, if this side is allowed to. */
  step() {
    if (!this.canStep()) return false;
    const world = this.world;
    const t = world.tick + 1;
    const orders = this.host ? this.pending.splice(0) : this.orders.get(t) || [];
    this.orders.delete(t);
    for (const c of orders) {
      world.queue(c);
      if (this.host) this.outbox.push([t, c]);
    }
    world.step();
    if (t % CHECK_EVERY === 0) {
      if (this.host) this.checks.push([t, checksum(world), checkParts(world)]);
      else if (this.expected.has(t)) {
        const [sum, parts] = this.expected.get(t);
        this.expected.delete(t);
        if (sum !== checksum(world)) this.disagree(t, parts);
      }
      if (t % 1000 === 0) {
        const s = this.stats;
        matchLog.add(`tick ${t} in step (lost messages ${s.gaps}, sent again ${s.resent}, orders sent again ${s.ordersResent})`);
      }
    }
    return true;
  }

  /** The two games differ at tick `t`: say where, in the log and on screen. */
  disagree(t, theirs) {
    const mine = checkParts(this.world);
    const differ = CHECK_PARTS.filter((_, i) => mine[i] !== theirs[i]);
    this.broken = true;
    this.why = `They differ at tick ${t} in: ${differ.join(', ')}.`;
    matchLog.add(`DRIFT at tick ${t}: differs in ${differ.join(', ')}; host ${JSON.stringify(theirs)} mine ${JSON.stringify(mine)}; lost messages ${this.stats.gaps}, sent again ${this.stats.resent}`);
  }

  /** Tells the guest how far the game has got. Call after stepping. */
  flush() {
    if (!this.host || this.world.tick - this.sentTo < SEND_EVERY) return;
    this.sentTo = this.world.tick;
    const msg = { k: 'ticks', n: ++this.seq, to: this.sentTo, got: { ...this.ordersHeard }, orders: this.outbox.splice(0), checks: this.checks.splice(0) };
    this.history.push(msg);
    this.send(msg);
  }
}
