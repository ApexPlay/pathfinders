// Carriers with nothing to do stand in a loose semicircle below their headquarters. Drawing
// only: the simulation still has them all on the door.
import { S } from '../sim/settler.js';
import { toWorld, toCell, toView, fromView, viewTurn } from './iso.js';
import { hash01 } from './art.js';

const RINGS = [[66, 36], [88, 48], [110, 60]]; // half ellipses below the hall's centre
const FROM = 8;    // degrees; 90 is straight down the screen
const TO = 172;
const SPACING = 15;
const LANE = [-12, 28]; // the door and the way to it stay clear
const GLIDE = 40;  // pixels a second
const LEAVE = 90;
const STROLL = 12;
const WANDER_EVERY = 11; // seconds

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

  /** How an idle settler stands or sits, for drawSettler. None yet. */
  poseOf(s) {
    return null;
  }

  reset() {
    this.entries = new Map(); // settler id -> where it stands or walks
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
      e = { x: px, y: py, hall: hall.id, slot, leaving: false, arrived: false, proxy: null };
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

    const n = PLACES.length;
    const round = Math.floor(slot / n);
    let x = PLACES[slot % n][0] + round * 5;
    let y = PLACES[slot % n][1] + round * 5;
    if (!this.still && !far) {
      const k = Math.floor((this.clock + st.id * 1.37) / WANDER_EVERY);
      let wx = (hash01(st.id, k, 203) - 0.5) * 14;
      if (inLane(x + wx)) wx = -wx;
      if (!inLane(x + wx)) x += wx;
      y += (hash01(st.id, k, 204) - 0.5) * 8;
    }
    x += hall.x;
    y += hall.y;
    if (this.still || e.snap) {
      e.x = x;
      e.y = y;
      e.snap = false;
      e.arrived = true;
      return { x, y, st };
    }
    const was = e.x;
    const moving = e.x !== x || e.y !== y;
    const there = toward(e, x, y, (e.arrived ? STROLL : GLIDE) * this.dt);
    if (there) e.arrived = true;
    return { x: e.x, y: e.y, st: moving && !there ? this._walker(st, e, hall, x - was) : st };
  }

  /** A carrier called away: what is left of its offset shrinks until it is on its own way. */
  _leave(st, e, px, py) {
    if (!e.leaving) {
      e.x -= px;
      e.y -= py;
      e.leaving = true;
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
  }
}
