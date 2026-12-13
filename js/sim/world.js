// The whole simulation. It advances in fixed ticks and never touches graphics,
// so it runs headless in tests, and the same seed plus the same commands
// always gives the same game (which is how saving works: see save.js).
//
// Each tick:
//   1. apply queued commands (player actions)
//   2. buildings build, produce, or send their worker out
//   3. idle carriers become workers for buildings that need one
//   4. the dispatcher hands out deliveries (every 3rd tick)
//   5. settlers take a step and act when they arrive, wearing in the ground
//   6. the headquarters occasionally adds a new carrier
//   7. unused paths slowly grow over
import { BUILDINGS, GOODS, FOODS, BREAD_DIG_TIME, TOOLS, COPPER_TOOL_TIME, needsTool, recipesOf } from '../data.js';
import { Rng } from './rng.js';
import { GameMap, MOUNTAIN } from './map.js';
import { Pathfinder } from './pathfinding.js';
import { Territory } from './territory.js';
import { Building, BUILD_TICKS, OUTPUT_CAP, cnt, add } from './building.js';
import { Settler, S } from './settler.js';
import { runDispatcher } from './dispatcher.js';
import { Wear, FAINT } from './wear.js';
import { demolish, claimsLand } from './demolish.js';
import { placeEnemy, updateMilitary, attack, reinforce, arrive, retire, DEFENDER_HP, MILITIA } from './military.js';

export const TICKS_PER_SECOND = 10;
const START_CARRIERS = 10;
const BASE_SETTLERS = 40; // the cap before any House is built; each finished House adds its `housing`
const FREE_SETTLERS = 14; // beyond this, every new settler eats one fish or loaf
const SPAWN_EVERY = 60;
export const SPARE_TOOL_TICKS = 1200; // with no tool anywhere, the headquarters forges one in 2 minutes

export class World {
  constructor(seed = 20261212, width = 48, height = 48) {
    this.seed = seed >>> 0;
    this.rng = new Rng(this.seed ^ 0x9e3779b9);
    this.map = new GameMap(width, height);
    this.map.generate(this.seed);
    const start = this.map.findStart();
    this.map.prepareStart(start, this.rng);
    this.wear = new Wear(width * height);
    this.paths = new Pathfinder(this.map, this.wear);
    this.territory = new Territory(width, height);
    this.buildings = [];
    this.settlers = [];
    this.occupancy = new Map(); // cell -> building id (building cells and their doors)
    this.reserved = new Map();  // cell -> building id (trees, rocks, plots a worker is heading to)
    this.commands = [];
    this.history = [];          // every command applied, with its tick (used for saving)
    this.messages = [];
    this.dust = [];             // where buildings just came down, for the view to draw
    this.stats = {};            // good -> total produced
    this.enemy = null;          // set by placeEnemy: { hqId, pool, raids, nextRaid }
    this.result = '';           // '', 'won' or 'lost'
    this.fieldTimers = new Map(); // cell -> ticks until the crop is ripe
    this.spareTool = 0;           // ticks the headquarters has spent forging a spare tool
    this.tick = 0;
    this.buildingsVersion = 0;
    const hq = this._addBuilding('headquarters', start);
    hq.constructed = true;
    this.hqId = hq.id;
    for (const good in GOODS) hq.stockOut[good] = GOODS[good].start;
    hq.garrison = new Array(MILITIA).fill(DEFENDER_HP);
    this.territory.claim(hq.x, hq.y, hq.def.territory, 1);
    for (let i = 0; i < START_CARRIERS; i++) this._spawn(hq.door);
    placeEnemy(this);
    const mine = (x, y) => this.territory.ownerAt(x, y) === 1;
    this.map.placeDeposits(this.seed, start, mine);
    this.map.placeFish(this.seed, mine);
    this.map.placeGold(this.seed, start);
    this.map.placeGame(this.seed, mine);
  }

  get width() { return this.map.width; }
  hq() { return this.buildings[this.hqId]; }

  /** Finished Storage buildings (not counting the headquarters). */
  stores() {
    return this.buildings.filter((b) => b.isStorage && b.player === 1 && b.constructed && b.id !== this.hqId);
  }

  /** Where a building's surplus goes: the nearest Storage with room, or else the headquarters. */
  storeFor(b, good) {
    let best = this.hq();
    if (good === 'soldier') return best;
    let bestD = Infinity;
    for (const store of this.stores()) {
      if (store.room() <= 0) continue;
      const d = this.dist2(store.door, b.door);
      if (d < bestD) {
        bestD = d;
        best = store;
      }
    }
    return best;
  }

  /** How much of a good the headquarters and stores hold together. */
  stored(good) {
    return this.stores().reduce((n, b) => n + cnt(b.stockOut, good), cnt(this.hq().stockOut, good));
  }

  /** The store to use a good from: the headquarters first, a Storage only if it has none. */
  sourceOf(good) {
    const stores = good === 'soldier' ? [] : this.stores();
    return [this.hq(), ...stores].find((b) => b.availableOut(good) > 0) || null;
  }

  /** The tool a new worker would take, iron before copper: { good, src }, or null if there is none. */
  toolSource() {
    for (const good of TOOLS) {
      const src = this.sourceOf(good);
      if (src) return { good, src };
    }
    return null;
  }

  /** How long `ticks` of work takes this settler with the tool in hand. */
  workTime(s, ticks) {
    return Math.round(ticks * (s?.tool === 'copper_tool' ? COPPER_TOOL_TIME : 1));
  }

  dist2(a, b) {
    const W = this.map.width;
    const dx = (a % W) - (b % W);
    const dy = ((a / W) | 0) - ((b / W) | 0);
    return dx * dx + dy * dy;
  }

  step() {
    this.tick++;
    this._applyCommands();
    this._updateBuildings();
    this._growFields();
    this._forgeSpareTool();
    this._assignWorkers();
    if (this.tick % 3 === 0) runDispatcher(this);
    this._updateSettlers();
    this._spawnCarriers();
    updateMilitary(this);
    this.wear.fade(this.tick);
  }

  /** Number of defenders in an enemy building, for the HUD. */
  enemyDefenders(b) { return b.garrison.length; }

  /** Your living settlers. Enemy soldiers don't count toward your cap or food threshold. */
  population() { return this.settlers.filter((s) => !s.retired && s.player === 1).length; }

  /** The settler cap: the base plus the `housing` of every finished House of yours. */
  maxSettlers() {
    return BASE_SETTLERS + this.buildings.reduce((n, b) => n + (b.constructed && b.player === 1 ? (b.def.housing || 0) : 0), 0);
  }

  /** Rebuilds who owns what from the headquarters and manned towers (after a capture). */
  recomputeTerritory() {
    this.territory.clear();
    for (const b of this.buildings) {
      if (!claimsLand(b)) continue;
      this.territory.claim(b.x, b.y, b.def.territory, b.player);
    }
  }

  // --- Commands ---------------------------------------------------------------

  /** Every player action becomes a plain command, applied at the start of the next tick. */
  queue(cmd) { this.commands.push(cmd); }

  _applyCommands() {
    for (const c of this.commands) {
      this.history.push({ t: this.tick, c });
      if (c.type === 'place') {
        const err = this.place(c.building, c.x, c.y);
        if (err) this.messages.push(err);
      } else if (c.type === 'attack') {
        const err = attack(this, c.target, c.count);
        if (err) this.messages.push(err);
      } else if (c.type === 'demolish') {
        const err = demolish(this, c.id);
        if (err) this.messages.push(err);
      } else if (c.type === 'reinforce') {
        const err = reinforce(this, c.id);
        if (err) this.messages.push(err);
      }
    }
    this.commands.length = 0;
  }

  /** Returns '' when the building fits there, otherwise the reason it doesn't. */
  canPlace(typeId, x, y) {
    const def = BUILDINGS[typeId];
    if (!def || def.placeable === false) return "Can't build that";
    const m = this.map;
    if (def.onMountain && !(m.inBounds(x, y) && m.terrain[m.idx(x, y)] === MOUNTAIN)) return 'Mines go on the mountainside';
    if (def.deposit && m.deposits[m.idx(x, y)] !== def.deposit) return `Build on ${def.seam}`;
    for (const [cx, cy] of [[x, y], [x + 1, y + 1]]) {
      if (def.onMountain && cx === x) continue;
      if (!m.isGrass(cx, cy)) return 'Needs flat, dry land';
      const i = m.idx(cx, cy);
      if (this.occupancy.has(i) || this.reserved.has(i)) return 'Something is in the way';
      if (m.trees[i] > 0 || m.rocks[i] > 0 || m.fields[i] > 0) return 'Trees, rocks or fields are in the way';
      if (this.territory.ownerAt(cx, cy) !== 1) return 'Outside your territory';
    }
    const cell = m.idx(x, y);
    for (const s of this.settlers) {
      if (s.cell === cell || s.toCell === cell) return 'Someone is standing there';
    }
    if (this.paths.find(this.hq().door, m.idx(x + 1, y + 1)) === null) return "Settlers can't reach that spot";
    if (def.resource === 'game' && !this._hasGame(x, y, def.radius)) return 'Needs deer nearby';
    if (def.resource === 'fish' && !this._hasShore(x, y, def.radius)) return 'Needs fish nearby';
    return '';
  }

  place(typeId, x, y) {
    const err = this.canPlace(typeId, x, y);
    if (err) return err;
    this._addBuilding(typeId, this.map.idx(x, y));
    return '';
  }

  buildingAt(cell) {
    return this.occupancy.has(cell) ? this.buildings[this.occupancy.get(cell)] : null;
  }

  idleCarriers() {
    return this.settlers.filter((s) => s.role === 'carrier' && s.state === S.IDLE && !s.isMoving());
  }

  _addBuilding(typeId, cell) {
    const W = this.map.width;
    const b = new Building(this.buildings.length, typeId, BUILDINGS[typeId], cell % W, (cell / W) | 0, W);
    if (b.def.deposit) b.rich = this.map.rich[cell] === 1;
    this.buildings.push(b);
    this.occupancy.set(b.cell, b.id);
    this.occupancy.set(b.door, b.id);
    this.paths.setBlocked(b.cell, true);
    this.map.game[b.cell] = this.map.game[b.door] = 0; // the deer move off
    this.wear.clear(b.cell); // a building replaces any path under it
    this.buildingsVersion++;
    return b;
  }

  /** Removes a destroyed building. It keeps its id, but stands nowhere and belongs to nobody. */
  raze(b) {
    b.razed = true;
    b.player = 0;
    b.constructed = false;
    this.occupancy.delete(b.cell);
    this.occupancy.delete(b.door);
    this.paths.setBlocked(b.cell, false);
    this.buildingsVersion++;
  }

  /** So that running out of tools can never leave you stuck: new workers need one, and so does the Toolsmith. */
  _forgeSpareTool() {
    if (this.toolSource()) {
      this.spareTool = 0;
    } else if (++this.spareTool >= SPARE_TOOL_TICKS) {
      this.spareTool = 0;
      add(this.hq().stockOut, 'copper_tool', 1);
      this.messages.push('The headquarters has forged a spare tool');
    }
  }

  _spawn(cell) {
    const s = new Settler(this.settlers.length, cell);
    this.settlers.push(s);
    return s;
  }

  _spawnCarriers() {
    if (this.tick % SPAWN_EVERY !== 0 || this.population() >= this.maxSettlers()) return;
    if (this.population() < FREE_SETTLERS && this.idleCarriers().length < 4) {
      this._spawn(this.hq().door);
      return;
    }
    // Otherwise the population grows by eating (one settler per 12 seconds): bread, then meat, then fish.
    if (this.tick % (SPAWN_EVERY * 2) !== 0) return;
    const hq = this.hq();
    // Anything at the headquarters is eaten before anything in a Storage.
    const food = FOODS.find((g) => hq.availableOut(g) > 0) || FOODS.find((g) => this.sourceOf(g));
    if (!food) return;
    add(this.sourceOf(food).stockOut, food, -1);
    add(this.stats, 'eaten', 1);
    this._spawn(hq.door);
  }

  _hasShore(x, y, r) {
    const m = this.map;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r || !m.isGrass(x + dx, y + dy)) continue;
        if (m.nextToFish(x + dx, y + dy)) return true;
      }
    }
    return false;
  }

  _hasGame(x, y, r) {
    const m = this.map;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r || !m.inBounds(x + dx, y + dy)) continue;
        const i = m.idx(x + dx, y + dy);
        if (m.game[i] && m.isClear(i) && !this.occupancy.has(i)) return true;
      }
    }
    return false;
  }

  _growFields() {
    if (this.fieldTimers.size === 0) return;
    for (const [cell, left] of this.fieldTimers) {
      if (left > 1) this.fieldTimers.set(cell, left - 1);
      else {
        this.fieldTimers.delete(cell);
        this.map.fields[cell] = 2;
        this.map.version++;
      }
    }
  }

  // --- Buildings ----------------------------------------------------------------

  _updateBuildings() {
    for (const b of this.buildings) {
      if (b.player !== 1 || b.demolished) continue; // the enemy's base runs on its own rules (military.js)
      if (!b.constructed) {
        if (b.materialsComplete()) {
          b.buildProgress++;
          if (b.buildProgress >= BUILD_TICKS) {
            b.constructed = true;
            this.buildingsVersion++;
            this.messages.push(`${b.name} finished`);
          }
        }
        continue;
      }
      if (b.cooldown > 0) b.cooldown--;
      switch (b.kind) {
        case 'convert':
          this._runWorkshop(b);
          break;
        case 'gather':
        case 'plant':
        case 'farm':
          if (b.workerInside && b.cooldown === 0 && b.totalOut() < OUTPUT_CAP) this._sendWorkerOut(b);
          break;
        case 'military':
          if (b.workerInside && !b.claimed) {
            b.claimed = true;
            b.garrison = [DEFENDER_HP];
            this.territory.claim(b.x, b.y, b.def.territory, b.player);
            this.messages.push(`${b.name} is manned, your land grows`);
          }
          break;
        default:
          break;
      }
    }
  }

  _runWorkshop(b) {
    if (!b.workerInside) return;
    if (b.workTimer > 0) {
      b.workTimer--;
      if (b.workTimer === 0) {
        const made = recipesOf(b.def)[b.recipe];
        this._produce(b, made.output, made.yield || 1);
      }
      return;
    }
    if (b.totalOut() >= OUTPUT_CAP) return;
    // of the recipes it has the goods for, make what there is least of
    let pick = -1;
    let least = Infinity;
    recipesOf(b.def).forEach((r, k) => {
      const have = r.output ? this.stored(r.output) + cnt(b.stockOut, r.output) : 0;
      if (r.hqLimit && this.stored(r.output) >= r.hqLimit) return;
      if (Object.keys(r.input).some((g) => cnt(b.stockIn, g) < r.input[g])) return;
      if (have < least) { least = have; pick = k; }
    });
    if (pick < 0) return;
    const inputs = recipesOf(b.def)[pick].input;
    let meal = '';
    if (b.def.eats) {
      meal = FOODS.find((g) => cnt(b.stockIn, g) > 0);
      if (!meal) return; // miners won't dig on an empty stomach
    }
    for (const good in inputs) add(b.stockIn, good, -inputs[good]);
    if (meal) { add(b.stockIn, meal, -1); add(this.stats, 'meals', 1); }
    const time = (b.rich && b.def.richTicks) || b.def.workTicks || 40;
    b.recipe = pick;
    b.workTimer = this.workTime(this.settlers[b.workerId], meal === 'bread' ? time * BREAD_DIG_TIME : time);
  }

  _produce(b, good, n = 1) {
    add(b.stockOut, good, n);
    add(this.stats, good, n);
  }

  _assignWorkers() {
    for (const b of this.buildings) {
      if (!b.needsWorker()) continue;
      b.needs = b.kind === 'military' ? 'soldier' : (needsTool(b.def) ? 'tool' : '');
      let good = b.needs;
      let src = null;
      if (b.needs === 'tool') {
        const found = this.toolSource();
        if (found) ({ good, src } = found);
      } else if (b.needs) {
        src = this.sourceOf(good);
      }
      b.noTool = !!b.needs && !src;
      if (b.noTool) continue;
      let best = null;
      let bestD = Infinity;
      for (const s of this.settlers) {
        if (s.role !== 'carrier' || s.state !== S.IDLE || s.isMoving()) continue;
        const d = this.dist2(s.cell, b.door);
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      if (!best) return;
      const p = this.paths.find(best.cell, b.door);
      if (p === null) continue;
      if (src) add(src.stockOut, good, -1);
      best.tool = b.needs === 'tool' ? good : '';
      best.role = b.def.worker;
      best.home = b.id;
      best.state = S.TO_WORKPLACE;
      best.setPath(p);
      b.workerId = best.id;
    }
  }

  _sendWorkerOut(b) {
    const found = this._findWorkTarget(b);
    if (!found) {
      b.cooldown = 30;
      return;
    }
    const s = this.settlers[b.workerId];
    b.targetCell = found.cell;
    this.reserved.set(found.cell, b.id);
    b.workerInside = false;
    s.cell = b.door;
    s.state = S.TO_RESOURCE;
    s.setPath(found.path);
  }

  _findWorkTarget(b) {
    const m = this.map;
    const r = b.def.radius || 6;
    const candidates = [];
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r) continue;
        const x = b.x + dx;
        const y = b.y + dy;
        if (!m.inBounds(x, y)) continue;
        const i = m.idx(x, y);
        if (this.occupancy.has(i) || this.reserved.has(i) || this.paths.isBlocked(i)) continue;
        if (this._isWorkTarget(b, i)) candidates.push(i);
      }
    }
    if (candidates.length === 0) return null;
    if (b.kind === 'farm') {
      // Ripe fields first, then the nearest empty ground to sow.
      candidates.sort((p, q) => (this.map.fields[q] === 2) - (this.map.fields[p] === 2)
        || this.dist2(p, b.cell) - this.dist2(q, b.cell));
    } else if (b.kind === 'plant') {
      // Spread new trees around rather than always next to the door.
      for (let k = candidates.length - 1; k > 0; k--) {
        const j = this.rng.int(0, k);
        [candidates[k], candidates[j]] = [candidates[j], candidates[k]];
      }
    } else {
      candidates.sort((p, q) => this.dist2(p, b.cell) - this.dist2(q, b.cell));
    }
    for (let k = 0; k < Math.min(candidates.length, 6); k++) {
      const p = this.paths.find(b.door, candidates[k]);
      if (p !== null) return { cell: candidates[k], path: p };
    }
    return null;
  }

  _isWorkTarget(b, i) {
    if (b.def.resource === 'tree') return this.map.trees[i] > 0;
    if (b.def.resource === 'rock') return this.map.rocks[i] > 0;
    if (b.def.resource === 'game') return this.map.game[i] > 0 && this.map.isClear(i);
    if (b.def.resource === 'fish') return this.map.isClear(i) && this.map.nextToFish(i % this.map.width, (i / this.map.width) | 0);
    if (b.kind === 'farm') return this._isFarmTarget(b, i);
    if (b.kind === 'plant') return this.map.isClear(i) && this.wear.level(i) < FAINT && this.dist2(i, b.cell) >= 4 && !this._nextToBuilding(i);
    return false;
  }

  _isFarmTarget(b, i) {
    const m = this.map;
    if (m.fields[i] === 2) return true;
    if (m.fields[i] === 1 || !m.isClear(i) || this.wear.level(i) >= FAINT || this.dist2(i, b.cell) < 4 || this._nextToBuilding(i)) return false;
    // sow a new field only while this farm has room for more
    const r = b.def.radius;
    let n = 0;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = b.x + dx;
        const y = b.y + dy;
        if (m.inBounds(x, y) && m.fields[m.idx(x, y)] > 0) n++;
      }
    }
    return n < b.def.maxFields;
  }

  /** True if any of the 8 cells around i belongs to a building or its door. */
  _nextToBuilding(i) {
    const W = this.map.width;
    const x = i % W;
    const y = (i / W) | 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (this.map.inBounds(x + dx, y + dy) && this.occupancy.has(this.map.idx(x + dx, y + dy))) return true;
      }
    }
    return false;
  }

  // --- Settlers -----------------------------------------------------------------

  _updateSettlers() {
    for (const s of this.settlers) {
      if (s.retired) continue;
      if (s.isMoving()) {
        const cell = s.cell;
        s.advance(this.wear);
        if (s.cell !== cell) this._tread(s.cell);
        if (s.isMoving()) continue;
      }
      switch (s.state) {
        case S.TO_PICKUP:
          this._pickUp(s);
          break;
        case S.TO_DROP:
          this._drop(s);
          break;
        case S.ATTACKING:
          arrive(this, s);
          break;
        case S.GOING_HOME:
          retire(this, s, true);
          break;
        case S.TO_WORKPLACE:
          s.state = S.INSIDE;
          this.buildings[s.home].workerInside = true;
          break;
        case S.TO_RESOURCE:
          s.state = S.WORKING;
          s.timer = this.workTime(s, this.buildings[s.home].def.workTicks || 30);
          break;
        case S.WORKING:
          s.timer--;
          if (s.timer <= 0) this._finishWork(s);
          break;
        case S.RETURNING: {
          const b = this.buildings[s.home];
          if (s.carrying) {
            this._produce(b, s.carrying);
            s.carrying = '';
          }
          s.state = S.INSIDE;
          b.workerInside = true;
          b.cooldown = b.def.restTicks || 10;
          break;
        }
        default:
          break;
      }
    }
  }

  _pickUp(s) {
    const src = this.buildings[s.jobFrom];
    const dst = this.buildings[s.jobTo];
    const good = s.jobGood;
    const p = this.paths.find(s.cell, dst.door);
    if (p === null || cnt(src.stockOut, good) <= 0) {
      add(src.reservedOut, good, -1);
      add(dst.incoming, good, -1);
      this._clearJob(s);
      return;
    }
    add(src.stockOut, good, -1);
    add(src.reservedOut, good, -1);
    s.carrying = good;
    s.state = S.TO_DROP;
    s.setPath(p);
  }

  _drop(s) {
    const dst = this.buildings[s.jobTo];
    const good = s.jobGood;
    add(dst.incoming, good, -1);
    if (!dst.constructed) add(dst.delivered, good, 1);
    else if (dst.isStorage) add(dst.stockOut, good, 1);
    else add(dst.stockIn, good, 1);
    s.carrying = '';
    this._clearJob(s);
  }

  _clearJob(s) {
    s.jobFrom = -1;
    s.jobTo = -1;
    s.jobGood = '';
    s.state = S.IDLE;
  }

  /** Someone stepped onto a cell. Crops and building cells don't turn into path. */
  _tread(cell) {
    if (this.map.fields[cell] === 0) this.wear.tread(cell);
  }

  _tendField(s, b, cell) {
    const m = this.map;
    if (m.fields[cell] === 2) {
      m.fields[cell] = 0;
      s.carrying = b.def.output;
    } else if (m.isClear(cell) && !this.occupancy.has(cell)) {
      m.fields[cell] = 1;
      this.wear.clear(cell);
      this.fieldTimers.set(cell, b.def.growTicks);
    }
    m.version++;
  }

  _finishWork(s) {
    const b = this.buildings[s.home];
    const target = b.targetCell;
    this.reserved.delete(target);
    if (b.def.resource === 'tree' && this.map.takeTree(target)) s.carrying = b.def.output;
    if (b.def.resource === 'rock' && this.map.takeRock(target)) s.carrying = b.def.output;
    if (b.def.resource === 'fish' || b.def.resource === 'game') s.carrying = b.def.output;
    if (b.kind === 'farm') this._tendField(s, b, target);
    if (b.kind === 'plant' && this.map.isClear(target) && !this.occupancy.has(target)) {
      this.map.plantTree(target);
      this.wear.clear(target);
    }
    let p = this.paths.find(s.cell, b.door);
    if (p === null) {
      s.cell = b.door;
      p = [];
    }
    s.state = S.RETURNING;
    s.setPath(p);
  }
}
