// Two people playing over a connection. Both browsers run the same simulation from
// the same seed, and only orders cross the wire. The host keeps the clock: it gives
// every order its tick, and the guest never runs past the last tick it has heard of.
export const ORDERS = ['place', 'attack', 'demolish', 'reinforce', 'storefilter']; // every order the game takes: tests/rules.test.js checks the list
export const CHECK_EVERY = 100; // ticks between comparing the two games

/**
 * What two games must share to play together: the save version, and a fingerprint of every
 * building and good, so that a phone and an iPad on different builds refuse to start.
 */
export function rulesId(saveVersion, ...definitions) {
  let h = 2166136261;
  for (const ch of JSON.stringify(definitions)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return `${saveVersion}.${h.toString(36)}`;
}

/** A short fingerprint of the game, to notice if the two have drifted apart. */
export function checksum(world) {
  let h = 2166136261;
  const mix = (n) => { h = Math.imul(h ^ (n | 0), 16777619) >>> 0; };
  mix(world.tick);
  mix(world.rng.s);
  mix(world.map.version); // fields, trees and wild plants
  for (const s of world.settlers) if (!s.retired) { mix(s.id); mix(s.cell); mix(s.player); }
  for (const b of world.buildings) {
    mix(b.player);
    mix(b.constructed ? 1 : 0);
    mix(b.garrison.length);
    for (const good in b.stockOut) mix(b.stockOut[good]);
  }
  return h;
}

export class Match {
  /** `me` is 1 for the host and 2 for the guest; `send` delivers a message to the other side. */
  constructor(world, me, send) {
    this.world = world;
    this.me = me;
    this.send = send;
    this.broken = false;
    // host: orders waiting for a tick, and what the guest has not been told yet
    this.pending = [];
    this.outbox = [];
    this.checks = [];
    this.sentTo = 0;
    // guest: what the host has said
    this.until = 0;
    this.orders = new Map();   // tick -> orders
    this.expected = new Map(); // tick -> checksum
  }

  get host() { return this.me === 1; }

  /** How many ticks the guest still has to run to catch up. */
  get behind() { return this.host ? 0 : this.until - this.world.tick; }

  /** You gave an order. */
  order(cmd) {
    if (this.host) this.pending.push({ ...cmd, player: 1 });
    else this.send({ k: 'order', c: cmd });
  }

  /** A message from the other side. */
  receive(msg) {
    if (this.host) {
      // whatever the guest says, their orders are player 2's
      if (msg.k === 'order' && msg.c && ORDERS.includes(msg.c.type)) this.pending.push({ ...msg.c, player: 2 });
    } else if (msg.k === 'ticks') {
      this.until = msg.to;
      for (const [t, c] of msg.orders) {
        if (!this.orders.has(t)) this.orders.set(t, []);
        this.orders.get(t).push(c);
      }
      for (const [t, sum] of msg.checks) this.expected.set(t, sum);
    }
  }

  canStep() { return this.host || this.world.tick < this.until; }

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
      if (this.host) this.checks.push([t, checksum(world)]);
      else if (this.expected.has(t)) {
        if (this.expected.get(t) !== checksum(world)) this.broken = true;
        this.expected.delete(t);
      }
    }
    return true;
  }

  /** Tells the guest how far the game has got. Call after stepping. */
  flush() {
    if (!this.host || this.world.tick === this.sentTo) return;
    this.sentTo = this.world.tick;
    this.send({ k: 'ticks', to: this.sentTo, orders: this.outbox.splice(0), checks: this.checks.splice(0) });
  }
}
