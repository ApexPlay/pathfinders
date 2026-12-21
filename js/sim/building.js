// One building. It starts as a construction site waiting for its materials,
// then works according to its kind (see data.js).

import { UPGRADES } from '../data.js';
import { powInt } from './powint.js';

export const BUILD_TICKS = 40;
export const OUTPUT_CAP = 8;
export const INPUT_CAP = 4;

export const cnt = (d, good) => d[good] || 0;
export const add = (d, good, n) => { d[good] = (d[good] || 0) + n; };
const sum = (d) => Object.values(d).reduce((a, b) => a + b, 0);

/** The inputs of one recipe a workshop is still short of, as goods ids; 'food' for a miner with nothing to eat. */
export function missingInputs(b, foods, input = b.def.input || {}) {
  const short = Object.entries(input).filter(([g, n]) => cnt(b.stockIn, g) < n).map(([g]) => g);
  if (b.def.eats && !foods.some((g) => cnt(b.stockIn, g) > 0)) short.push('food');
  return short;
}

export class Building {
  constructor(id, typeId, def, x, y, mapWidth) {
    this.id = id;
    this.typeId = typeId;
    this.def = def;
    this.x = x;
    this.y = y;
    this.cell = y * mapWidth + x;
    this.door = (y + 1) * mapWidth + (x + 1); // where settlers come and go
    this.player = 1;
    this.constructed = false;
    this.demolished = false; // torn down; stays in the list so ids don't move
    this.buildProgress = 0;
    this.delivered = {};   // construction materials that have arrived
    this.incoming = {};    // goods a carrier is bringing here right now
    this.stockIn = {};     // inputs waiting to be used
    this.stockOut = {};    // finished goods waiting for pickup (the stockpile, for storage)
    this.reservedOut = {}; // goods a carrier is already on the way to collect
    this.workerId = -1;
    this.workerInside = false;
    this.poolHp = [];      // a headquarters under attack: hit points of its spare soldiers, while the fight lasts
    this.workTimer = 0;
    this.recipe = 0;       // which of the workshop's recipes is under way
    this.cooldown = 0;
    this.served = 0;       // tick a delivery was last sent here; workshops take turns
    this.targetCell = -1;
    this.claimed = false;
    this.empty = false;    // a gatherer that found nothing in reach last time it looked
    this.cutOff = 0;       // until this tick, carriers leave it alone: one could not get there
    this.claimSeq = 0;     // when it claimed its land; 0 for what stood there from the start
    this.noTool = false;   // finished, but waiting for a tool (or a soldier) from the headquarters
    this.needs = '';       // which one: 'tool' or 'soldier'
    this.refuses = {};     // storage only: goods it won't take, set by the player
    this.garrison = [];    // defenders' hit points (military buildings and the headquarters)
    this.paused = false;   // switched off by its owner: no worker, no deliveries
    this.starred = false;  // marked as a priority: it is served before the rest
    this.level = 0;        // upgrades bought (see UPGRADES in data.js)
  }

  get kind() { return this.def.kind; }
  get name() { return this.def.name; }
  get isStorage() { return this.def.kind === 'storage'; }
  get cost() { return this.def.cost || {}; }
  get buildTicks() { return this.def.buildTicks || BUILD_TICKS; }
  get upgrade() { return UPGRADES[this.typeId]; }
  /** How much of its usual time its work takes: each level multiplies it by the upgrade's `speed`. */
  get speed() { return powInt(this.upgrade?.speed ?? 1, this.level); }
  /** People it holds or goods it stores, with its upgrades. */
  get capacity() { return this.def.capacity === undefined ? undefined : this.def.capacity + (this.upgrade?.capacity || 0) * this.level; }
  /** How far a healer reaches, with its upgrades. */
  get radius() { return this.def.radius === undefined ? undefined : this.def.radius + (this.upgrade?.radius || 0) * this.level; }
  /** The extra hit points its upgrades give everyone it trains. */
  get veteran() { return (this.upgrade?.veteran || 0) * this.level; }
  /** How far its archers shoot, with its upgrades. */
  get range() { return this.def.range === undefined ? undefined : this.def.range + (this.upgrade?.range || 0) * this.level; }

  missingForConstruction(good) {
    return cnt(this.cost, good) - cnt(this.delivered, good) - cnt(this.incoming, good);
  }

  materialsComplete() {
    for (const good in this.cost) if (cnt(this.delivered, good) < this.cost[good]) return false;
    return true;
  }

  constructionFraction() {
    const total = sum(this.cost) + 1;
    const done = sum(this.delivered) + this.buildProgress / this.buildTicks;
    return Math.min(1, Math.max(0, done / total));
  }

  availableOut(good) { return cnt(this.stockOut, good) - cnt(this.reservedOut, good); }
  totalOut() { return sum(this.stockOut); }
  /** Space left in a store, counting goods already on their way. No capacity means no limit. */
  room() { return (this.capacity ?? Infinity) - this.totalOut() - sum(this.incoming); }
  needsWorker() { return !this.demolished && this.constructed && !this.paused && !!this.def.worker && this.workerId === -1; }
}
