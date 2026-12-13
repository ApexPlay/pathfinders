// Roads and flags. Goods only travel by road, flag to flag.
//
// Every building of yours has a flag at its door, and the player can put more
// flags along the way. A road segment joins two flags and has one porter who
// shuttles goods between them. Goods wait in a small queue at each flag and are
// routed along the road graph to the building that needs them.
import { GRASS } from './map.js';
import { Pathfinder } from './pathfinding.js';
import { S } from './settler.js';
import { add } from './building.js';

export const FLAG_CAP = 8;    // goods a flag holds comfortably
export const INJECT_CAP = 6;  // buildings stop adding here, leaving room for goods passing through
const PATIENCE = 50;          // ticks a porter waits at a full flag before putting the good down anyway

export class Roads {
  constructor(world) {
    this.world = world;
    this.flags = new Map();    // cell -> { cell, queue: [{ good, to }] }
    this.segments = new Map(); // id -> { id, a, b, path (cells from a to b), porter }
    this.inner = new Map();    // cell between two flags -> segment id
    this.nextId = 0;
    this.version = 0;
    this.finder = new Pathfinder(world.map);
    this.routes = new Map();   // destination flag -> { dist, via }
  }

  has(cell) { return this.flags.has(cell) || this.inner.has(cell); }

  addFlag(cell) {
    if (!this.flags.has(cell)) this.flags.set(cell, { cell, queue: [] });
    return this.flags.get(cell);
  }

  room(cell) { return this.flags.get(cell).queue.length < INJECT_CAP; }

  // --- Building roads -----------------------------------------------------------

  /** A tap on one of your buildings means the flag at its door. */
  anchor(cell) {
    const b = this.world.buildingAt(cell);
    return b && b.player === 1 ? b.door : cell;
  }

  /** Can a road start or end here? */
  canEnd(cell) { return this.has(cell) || this._open(cell); }

  _open(cell) {
    const w = this.world;
    const m = w.map;
    const x = cell % m.width;
    const y = (cell / m.width) | 0;
    return m.terrain[cell] === GRASS && m.trees[cell] === 0 && m.rocks[cell] === 0 && m.fields[cell] === 0
      && !w.occupancy.has(cell) && !w.reserved.has(cell) && !this.has(cell) && w.territory.ownerAt(x, y) === 1;
  }

  /** Cells from one end of a new road to the other (both included), or null when it can't be built. */
  plan(from, to) {
    const m = this.world.map;
    const n = m.width * m.height;
    if (!(from >= 0 && from < n && to >= 0 && to < n)) return null;
    from = this.anchor(from);
    to = this.anchor(to);
    if (from === to) return null;
    if (!this.canEnd(from) || !this.canEnd(to)) return null;
    const solid = this.finder.solid;
    for (let i = 0; i < n; i++) solid[i] = this._open(i) ? 0 : 1;
    solid[from] = 0;
    solid[to] = 0;
    const path = this.finder.find(from, to);
    if (path === null) return null;
    // a second one-step road between the same two flags would only waste a porter
    const doubled = path.length === 1 && [...this.segments.values()]
      .some((s) => s.path.length === 2 && (s.a === from || s.b === from) && (s.a === to || s.b === to));
    return doubled ? null : [from, ...path];
  }

  /** Returns '' when the road was built, otherwise why not. */
  build(from, to) {
    const path = this.plan(from, to);
    if (!path) return "A road can't go there";
    const a = path[0];
    const b = path[path.length - 1];
    for (const end of [a, b]) {
      if (this.inner.has(end)) this._split(end);
      this.addFlag(end);
    }
    this._addSegment(path, -1);
    this._changed();
    return '';
  }

  _addSegment(path, porter) {
    const seg = { id: this.nextId++, a: path[0], b: path[path.length - 1], path, porter };
    this.segments.set(seg.id, seg);
    for (let k = 1; k < path.length - 1; k++) this.inner.set(path[k], seg.id);
    return seg;
  }

  /** Puts a flag in the middle of a road, making two segments. */
  _split(cell) {
    const seg = this.segments.get(this.inner.get(cell));
    const k = seg.path.indexOf(cell);
    const first = seg.path.slice(0, k + 1);
    const second = seg.path.slice(k);
    this.inner.delete(cell);
    this.addFlag(cell);
    this.segments.delete(seg.id);
    const porter = seg.porter >= 0 ? this.world.settlers[seg.porter] : null;
    const stays = porter && second.indexOf(porter.cell) > 0 ? second : first;
    for (const path of [first, second]) {
      const part = this._addSegment(path, porter && path === stays ? porter.id : -1);
      if (porter && path === stays) {
        porter.seg = part.id;
        porter.setPath([]);
        if (porter.carrying && porter.dest !== part.a && porter.dest !== part.b) porter.dest = cell;
      }
    }
  }

  /**
   * Removes the road running through a cell. On a flag you placed, removes every
   * road at that flag; on a building, only its one-step roads (they have no middle).
   * Returns '' or why not.
   */
  remove(cell) {
    const doomed = this._roadsAt(this.anchor(cell));
    if (doomed.length === 0) return 'Tap the middle of a road to remove it';
    for (const seg of doomed) this._removeSegment(seg);
    this._changed();
    return '';
  }

  _roadsAt(cell) {
    if (this.inner.has(cell)) return [this.segments.get(this.inner.get(cell))];
    const b = this.world.buildingAt(cell);
    const door = !!b && b.door === cell;
    return [...this.segments.values()].filter((s) => (s.a === cell || s.b === cell) && (!door || s.path.length === 2));
  }

  _removeSegment(seg) {
    this.segments.delete(seg.id);
    for (let k = 1; k < seg.path.length - 1; k++) this.inner.delete(seg.path[k]);
    if (seg.porter >= 0) this._release(this.world.settlers[seg.porter], seg);
    for (const end of [seg.a, seg.b]) this._dropLoneFlag(end);
  }

  _release(s, seg) {
    if (s.carrying) {
      const end = this.world.dist2(s.cell, seg.a) <= this.world.dist2(s.cell, seg.b) ? seg.a : seg.b;
      this.flags.get(end).queue.push({ good: s.carrying, to: s.jobTo });
      s.carrying = '';
    }
    s.seg = -1;
    s.state = S.IDLE;
    s.setPath([]);
  }

  /** A flag with no building and no road left goes away; its goods go back to the storehouse. */
  _dropLoneFlag(cell) {
    const b = this.world.buildingAt(cell);
    if (b && b.door === cell) return;
    for (const seg of this.segments.values()) if (seg.a === cell || seg.b === cell) return;
    const hq = this.world.hq();
    for (const item of this.flags.get(cell).queue) {
      add(this.world.buildings[item.to].incoming, item.good, -1);
      add(hq.stockOut, item.good, 1);
    }
    this.flags.delete(cell);
  }

  // --- Routing --------------------------------------------------------------------

  /** Shortest way to `dest` from every flag that can reach it: distance, and which segment to take. */
  _routesTo(dest) {
    let r = this.routes.get(dest);
    if (r) return r;
    const links = new Map();
    for (const seg of this.segments.values()) {
      const len = seg.path.length - 1;
      for (const [u, v] of [[seg.a, seg.b], [seg.b, seg.a]]) {
        if (!links.has(u)) links.set(u, []);
        links.get(u).push([v, len, seg.id]);
      }
    }
    const dist = new Map([[dest, 0]]);
    const via = new Map();
    const open = new Set([dest]);
    while (open.size > 0) {
      let cur = -1;
      for (const c of open) if (cur < 0 || dist.get(c) < dist.get(cur)) cur = c;
      open.delete(cur);
      for (const [next, len, id] of links.get(cur) || []) {
        const d = dist.get(cur) + len;
        if (dist.has(next) && dist.get(next) <= d) continue;
        dist.set(next, d);
        via.set(next, id);
        open.add(next);
      }
    }
    r = { dist, via };
    this.routes.set(dest, r);
    return r;
  }

  /** Road length between two flags, or Infinity when no road joins them. */
  distance(from, to) {
    const d = this._routesTo(to).dist.get(from);
    return d === undefined ? Infinity : d;
  }

  /** Id of the segment a good at `flag` should travel next to reach `dest`, or -1. */
  nextSegment(flag, dest) {
    const id = this._routesTo(dest).via.get(flag);
    return id === undefined ? -1 : id;
  }

  /** True when every stretch on the way from one flag to another has a porter. */
  staffed(from, to) {
    let cur = from;
    while (cur !== to) {
      const seg = this.segments.get(this.nextSegment(cur, to));
      if (!seg || seg.porter < 0) return false;
      cur = seg.a === cur ? seg.b : seg.a;
    }
    return true;
  }

  connected(building) {
    return building.id === this.world.hqId || this.distance(building.door, this.world.hq().door) < Infinity;
  }

  _changed() {
    this.version++;
    this.routes.clear();
    this.reroute();
  }

  /**
   * Goods that can no longer reach their building are sent to the storehouse
   * instead, or put straight back into stock if they can't reach that either.
   */
  reroute() {
    const w = this.world;
    const hq = w.hq();
    // false when the good was stranded and has gone back into stock
    const fix = (cell, item) => {
      if (this.distance(cell, w.buildings[item.to].door) < Infinity) return true;
      add(w.buildings[item.to].incoming, item.good, -1);
      if (this.distance(cell, hq.door) === Infinity) {
        add(hq.stockOut, item.good, 1);
        return false;
      }
      add(hq.incoming, item.good, 1);
      item.to = hq.id;
      return true;
    };
    for (const flag of this.flags.values()) {
      for (let k = flag.queue.length - 1; k >= 0; k--) {
        const item = flag.queue[k];
        if (!fix(flag.cell, item)) {
          flag.queue.splice(k, 1);
        } else if (w.buildings[item.to].door === flag.cell) {
          flag.queue.splice(k, 1);
          this._deliver(item);
        }
      }
    }
    for (const seg of this.segments.values()) {
      if (seg.porter < 0) continue;
      const s = w.settlers[seg.porter];
      if (!s.carrying) continue;
      const item = { good: s.carrying, to: s.jobTo };
      if (fix(seg.a, item)) s.jobTo = item.to;
      else s.carrying = '';
    }
  }

  // --- Moving goods -----------------------------------------------------------------

  /** Takes a good out of a building and puts it on its flag, bound for another building. */
  send(src, dst, good) {
    add(src.stockOut, good, -1);
    add(dst.incoming, good, 1);
    this.flags.get(src.door).queue.push({ good, to: dst.id });
  }

  _deliver(item) {
    const dst = this.world.buildings[item.to];
    add(dst.incoming, item.good, -1);
    if (!dst.constructed) add(dst.delivered, item.good, 1);
    else if (dst.isStorage) add(dst.stockOut, item.good, 1);
    else add(dst.stockIn, item.good, 1);
  }

  /** Gives every road without a porter the nearest free settler. */
  assignPorters() {
    const w = this.world;
    for (const seg of this.segments.values()) {
      if (seg.porter >= 0) continue;
      const mid = seg.path[seg.path.length >> 1];
      const free = w.idleCarriers().sort((p, q) => w.dist2(p.cell, mid) - w.dist2(q.cell, mid));
      for (let k = 0; k < Math.min(free.length, 3); k++) {
        const p = w.paths.find(free[k].cell, mid);
        if (p === null) continue;
        const s = free[k];
        s.state = S.PORTER;
        s.seg = seg.id;
        s.setPath(p);
        seg.porter = s.id;
        break;
      }
    }
  }

  /** Called each tick for a porter who is not mid-walk. */
  updatePorter(s) {
    const seg = this.segments.get(s.seg);
    if (!s.carrying) {
      this._fetch(s, seg);
      return;
    }
    if (s.cell !== s.dest) {
      this._walk(s, seg, s.dest);
      return;
    }
    const flag = this.flags.get(s.cell);
    const item = { good: s.carrying, to: s.jobTo };
    if (this.world.buildings[item.to].door === s.cell) {
      this._deliver(item);
    } else if (flag.queue.length < FLAG_CAP || s.timer >= PATIENCE) {
      flag.queue.push(item);
    } else {
      // A full flag: swap with something going the other way, otherwise wait.
      const k = this._waiting(seg, flag);
      if (k < 0) { s.timer++; return; }
      const [other] = flag.queue.splice(k, 1);
      flag.queue.push(item);
      this._load(s, seg, other);
      return;
    }
    s.carrying = '';
    s.timer = 0;
    this._fetch(s, seg);
  }

  /** Index of the first good at this flag that should travel over this segment, or -1. */
  _waiting(seg, flag) {
    return flag.queue.findIndex((i) => this.nextSegment(flag.cell, this.world.buildings[i.to].door) === seg.id);
  }

  _load(s, seg, item) {
    s.carrying = item.good;
    s.jobTo = item.to;
    s.dest = s.cell === seg.a ? seg.b : seg.a;
    s.timer = 0;
    this._walk(s, seg, s.dest);
  }

  _fetch(s, seg) {
    const at = seg.path.indexOf(s.cell);
    const ends = at >= 0 && at * 2 > seg.path.length - 1 ? [seg.b, seg.a] : [seg.a, seg.b];
    for (const end of ends) {
      const flag = this.flags.get(end);
      const k = this._waiting(seg, flag);
      if (k < 0) continue;
      if (s.cell === end) this._load(s, seg, flag.queue.splice(k, 1)[0]);
      else this._walk(s, seg, end);
      return;
    }
    if (at < 0) this._walk(s, seg, seg.path[seg.path.length >> 1]);
  }

  /** Along the road when already on it, otherwise across open ground to get there. */
  _walk(s, seg, to) {
    const i = seg.path.indexOf(s.cell);
    const j = seg.path.indexOf(to);
    if (i >= 0) s.setPath(j > i ? seg.path.slice(i + 1, j + 1) : seg.path.slice(j, i).reverse());
    else {
      const p = this.world.paths.find(s.cell, to);
      if (p === null) s.cell = to;
      s.setPath(p || []);
    }
  }
}
