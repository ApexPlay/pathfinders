// Carriers with nothing to do stand in a loose semicircle below their headquarters. Drawing
// only: the simulation still has them all on the door. Once still a while they sit, chat,
// sweep or stretch.
import { S } from '../sim/settler.js';
import { toWorld, toCell, toView, fromView, viewTurn } from './iso.js';
import { hash01 } from './art.js';

const RINGS = [[88, 48], [108, 58], [130, 69]]; // half ellipses below the hall's centre
const FROM = 8;    // degrees; 90 is straight down the screen
const TO = 172;
const SPACING = 15;
const LANE = [-16, 36]; // the door, its steps and the way to it stay clear
const GLIDE = 40;  // pixels a second
const LEAVE = 90;
const STROLL = 12;
const SETTLE = 6;    // seconds still before a carrier takes a pose
const BUSY = 12;     // no more chatters and sweepers than this move at once

const inLane = (x) => x >= LANE[0] && x <= LANE[1];

/** Every place a carrier may stand, relative to the hall, the best first. */
function makePlaces() {
  const places = [];
  RINGS.forEach(([rx, ry], ring) => {
    // walk the arc and put a place down every SPACING pixels
    const sides = [[], []];
    let run = ring % 2 ? SPACING / 2 : SPACING; // alternate rings sit half a step apart
    let last = null;
    for (let deg = FROM, i = 0; deg <= TO; deg++) {
      const a = (deg * Math.PI) / 180;
      const x = Math.cos(a) * rx;
      const y = Math.sin(a) * ry;
      if (last) run += Math.hypot(x - last[0], y - last[1]);
      last = [x, y];
      if (run < SPACING) continue;
      run -= SPACING;
      const jx = x + (hash01(ring, i, 201) - 0.5) * 6;
      const jy = y + (hash01(ring, i, 202) - 0.5) * 6;
      i++;
      if (!inLane(jx)) sides[jx < LANE[0] ? 0 : 1].push([jx, jy]);
    }
    sides[0].sort((a, b) => b[1] - a[1]); // front first
    sides[1].sort((a, b) => b[1] - a[1]);
    for (let k = 0; k < Math.max(sides[0].length, sides[1].length); k++) {
      for (const side of sides) if (side[k]) places.push(side[k]);
    }
  });
  return places;
}

const PLACES = makePlaces();

/** For each place, the one beside it that a chat can be held with, or -1. */
const PAIR = PLACES.map(() => -1);
PLACES.forEach(([x, y], i) => {
  if (PAIR[i] >= 0) return;
  let best = -1;
  let near = 28;
  PLACES.forEach(([ox, oy], j) => {
    const d = Math.hypot(ox - x, oy - y);
    if (j !== i && PAIR[j] < 0 && d < near && Math.abs(ox - x) > 7) { best = j; near = d; }
  });
  if (best >= 0) { PAIR[i] = best; PAIR[best] = i; }
});

/** Moves (e.x, e.y) towards (x, y) by no more than `step`. True once there. */
function toward(e, x, y, step) {
  const dx = x - e.x;
  const dy = y - e.y;
  const d = Math.hypot(dx, dy);
  if (d <= step) {
    e.x = x;
    e.y = y;
    return true;
  }
  e.x += (dx / d) * step;
  e.y += (dy / d) * step;
  return false;
}

export class IdleCrowd {
  constructor() {
    this.still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
    this.reset();
  }

  /**
   * How an idle settler sits or stands about, for drawSettler: null, or { kind, partner, phase }
   * with `way` (to face), `speaking` and `move` for the drawing.
   */
  poseOf(s) {
    const pose = this.poses.get(s.id);
    return pose && !s.isMoving() && s.state === S.IDLE && !s.held().length ? pose : null;
  }

  reset() {
    this.entries = new Map(); // settler id -> where it stands or walks
    this.poses = new Map();   // settler id -> what it is doing there
    this.halls = [];
    this.fresh = true; // whoever is idle at the first look is already in place
    this.clock = 0;    // game seconds seen, standing still while the game is paused
    this.lastTime = null;
    this.lastGame = null;
    this.checked = -1;
    this.turn = -1;
    this.frame = 0;
  }

  /** Once a frame, before any settler is placed. */
  begin(world, time, alpha) {
    const game = world.tick + alpha;
    let dt = this.lastTime === null || game === this.lastGame ? 0 : time - this.lastTime;
    dt = Math.max(0, Math.min(0.1, dt));
    this.lastTime = time;
    this.lastGame = game;
    this.dt = dt;
    this.clock += dt;
    this.frame++;
    if (this.turn !== viewTurn() || this.clock - this.checked >= 1 || this.checked < 0) this._check(world);
  }

  /** Which places are on clear grass, for each hall. */
  _check(world) {
    const map = world.map;
    this.turn = viewTurn();
    this.checked = this.clock;
    this.halls = [];
    for (const id of world.hqIds) {
      const b = world.buildings[id];
      if (!b || b.razed || b.demolished) continue;
      const c = toWorld(b.x, b.y);
      const ok = PLACES.map(([x, y]) => {
        const at = toCell(c.x + x, c.y + y);
        if (!map.isGrass(at.x, at.y)) return false;
        const i = at.y * map.width + at.x;
        return i === b.door || (map.isClear(i) && !world.occupancy.has(i));
      });
      // two cells side by side on screen, to face a walking stand-in left or right
      const [rx, ry] = toView(b.x, b.y);
      const cell = ([x, y]) => y * map.width + x;
      this.halls.push({ id, door: b.door, x: c.x, y: c.y, ok, left: cell(fromView(rx, ry)), right: cell(fromView(rx + 1, ry - 1)) });
    }
  }

  /** The lowest free place at a hall. Past the last one they are used again, a little to the side. */
  _freeSlot(hall) {
    const taken = new Set();
    for (const e of this.entries.values()) if (e.hall === hall.id && !e.leaving) taken.add(e.slot);
    const n = PLACES.length;
    if (!hall.ok.includes(true)) return -1;
    for (let s = 0; ; s++) if (hall.ok[s % n] && !taken.has(s)) return s;
  }

  /**
   * Where to draw a settler, given where it would be drawn anyway (px, py).
   * Null to leave it there; otherwise { x, y, st } with `st` the one to draw.
   */
  place(st, px, py, far) {
    if (st.state === S.WORKING) {
      this.entries.delete(st.id);
      return null;
    }
    let e = this.entries.get(st.id);
    const hall = !st.isMoving() && this.halls.find((h) => h.door === st.fromCell);
    if (!hall && !e) return null;
    let slot = -1;
    if (hall) {
      slot = e && !e.leaving && e.hall === hall.id && hall.ok[e.slot % PLACES.length] ? e.slot : this._freeSlot(hall);
    }
    if (slot < 0) return e ? this._leave(st, e, px, py) : null;
    if (!e) {
      e = { x: px, y: py, hall: hall.id, slot, leaving: false, arrived: false, proxy: null, since: null, st };
      this.entries.set(st.id, e);
      e.snap = this.fresh;
    } else if (e.leaving) {
      e.x += px;
      e.y += py;
      e.leaving = false;
      e.arrived = false;
    }
    if (e.slot !== slot || e.hall !== hall.id) e.arrived = false;
    e.slot = slot;
    e.hall = hall.id;
    e.seen = this.frame;
    e.st = st;

    const n = PLACES.length;
    const round = Math.floor(slot / n);
    const x = hall.x + PLACES[slot % n][0] + round * 5;
    const y = hall.y + PLACES[slot % n][1] + round * 5;
    if (this.still || e.snap) {
      e.x = x;
      e.y = y;
      e.snap = false;
      e.arrived = true;
      e.since ??= this.clock;
      return { x, y, st };
    }
    const was = e.x;
    const moving = e.x !== x || e.y !== y;
    const there = toward(e, x, y, (e.arrived ? STROLL : GLIDE) * this.dt);
    if (there) e.arrived = true;
    if (moving) e.since = null;
    else e.since ??= this.clock;
    return { x: e.x, y: e.y, st: moving && !there ? this._walker(st, e, hall, x - was) : st };
  }

  /** A carrier called away: what is left of its offset shrinks until it is on its own way. */
  _leave(st, e, px, py) {
    if (!e.leaving) {
      e.x -= px;
      e.y -= py;
      e.leaving = true;
      e.since = null;
    }
    e.seen = this.frame;
    if (this.still || toward(e, 0, 0, LEAVE * this.dt)) {
      this.entries.delete(st.id);
      return null;
    }
    return { x: px + e.x, y: py + e.y, st };
  }

  /** A stand-in whose legs walk, facing the way it goes. One per entry, made once. */
  _walker(st, e, hall, dx) {
    e.proxy ||= Object.assign(Object.create(st), { isMoving: () => true, progress: 0, pace: 1, fromCell: hall.left, toCell: hall.right });
    if (Math.abs(dx) > 0.5) {
      e.proxy.fromCell = dx < 0 ? hall.right : hall.left;
      e.proxy.toCell = dx < 0 ? hall.left : hall.right;
    }
    return e.proxy;
  }

  /** After every settler is placed: forgets those that are gone or indoors. */
  end() {
    for (const [id, e] of this.entries) if (e.seen !== this.frame) this.entries.delete(id);
    this.fresh = false;
    this._pose();
  }

  /** What each carrier that has stood a while is doing: the same all through its period. */
  _pose() {
    this.poses.clear();
    const ready = new Map(); // "hall:slot" -> entry
    for (const e of this.entries.values()) {
      const st = e.st;
      if (e.leaving || e.since === null || this.clock - e.since < SETTLE) continue;
      if (st.role !== 'carrier' || st.state !== S.IDLE || st.mount || st.isMoving() || st.held().length) continue;
      ready.set(`${e.hall}:${e.slot}`, e);
    }
    const n = PLACES.length;
    const busy = [];
    for (const e of ready.values()) {
      const id = e.st.id;
      const i = e.slot % n;
      const beside = PAIR[i] < 0 ? -1 : e.slot - i + PAIR[i];
      const other = beside < 0 ? null : ready.get(`${e.hall}:${beside}`);
      // the two of a pair share a period, so that a chat begins and ends for both
      const key = beside < 0 ? e.slot : Math.min(e.slot, beside);
      const len = 25 + hash01(key, e.hall, 211) * 15;
      const at = this.clock + hash01(key, e.hall, 212) * len;
      const period = Math.floor(at / len);
      const phase = this.still ? 0 : at - period * len;
      const roll = (who) => hash01(who, period, 213);
      const chats = (r) => r >= 0.4 && r < 0.7;
      const own = roll(id);
      let kind = own < 0.4 || chats(own) ? 'sit' : own < 0.85 ? 'sweep' : 'stretch';
      let partner = -1;
      let way = 0;
      let speaking = false;
      // whoever has the lower id says whether the two of them talk
      if (other && chats(roll(Math.min(id, other.st.id)))) {
        kind = 'chat';
        partner = other.st.id;
        way = other.x < e.x ? -1 : 1;
        speaking = (Math.floor(phase / 3) % 2 === 0) === id < partner;
      }
      const pose = { kind, partner, phase, way, speaking, move: false };
      this.poses.set(id, pose);
      if (!this.still && (kind === 'chat' || kind === 'sweep')) busy.push([id, pose]);
    }
    busy.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < Math.min(BUSY, busy.length); i++) busy[i][1].move = true;
  }
}
