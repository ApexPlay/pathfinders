// One settler. Carriers move goods; workers belong to a building.
// Movement is one grid step every STEP_TICKS ticks; carriers go faster on worn
// paths, and faster again on a horse, camel or carriage. The renderer smooths it.

export const S = {
  IDLE: 0,         // carrier with nothing to do
  TO_PICKUP: 1,    // carrier walking to collect a good
  TO_DROP: 2,      // carrier walking to deliver a good
  TO_WORKPLACE: 3, // new worker walking to their building
  INSIDE: 4,       // worker inside their building (not drawn)
  TO_RESOURCE: 5,  // worker walking to a tree, rock or planting spot
  WORKING: 6,      // worker chopping, cutting or planting
  RETURNING: 7,    // worker walking home
  ATTACKING: 8,    // soldier marching on an enemy building
  FIGHTING: 9,     // soldier fighting at the enemy's door
  GOING_HOME: 10,  // surviving soldier walking back to the headquarters
  INTERCEPT: 11,   // tower soldier marching out to meet an enemy
  SKIRMISH: 12,    // soldier (either side) fighting in the open
  TO_POST: 13,     // tower soldier walking back to their tower
  TO_MOUNT: 14,    // carrier walking to the headquarters to collect a horse, camel or carriage
  SHOOTING: 15,    // archer shooting at an enemy building from a few tiles off
};

export const STEP_TICKS = 3;
export const STEP_LENGTH = 48;   // one grid step, in units of progress
export const PACE = [16, 20, 24];   // on foot, units per tick: open ground, faint path, trail
export const MOUNT_PACE = {
  horse: [28, 35, 42],              // 1.75 times as fast as on foot
  camel: [20, 25, 30],              // 1.25 times
  carriage: [30, 37, 45],           // 1.875 times: a little quicker than a lone horse
};
export const paceOf = (mount) => MOUNT_PACE[mount] || PACE;

export class Settler {
  constructor(id, cell) {
    this.id = id;
    this.role = 'carrier';
    this.state = S.IDLE;
    this.cell = cell;
    this.fromCell = cell;
    this.toCell = cell;
    this.progress = 0;     // how far along the current step, out of STEP_LENGTH
    this.pace = PACE[0];
    this.path = [];
    this.pathPos = 0;
    this.carrying = '';    // what a worker has in hand
    this.mount = '';       // carriers, and troops sent to attack (a horse only): '', 'horse', 'camel' or 'carriage'
    this.tool = '';        // the tool a worker took with the job: 'iron_tool' or 'copper_tool'
    this.jobFrom = -1;
    this.jobTo = -1;
    this.jobGoods = [];    // a carrier's load: still to collect, or (TO_DROP) in hand
    this.home = -1;
    this.timer = 0;
    this.player = 1;       // 1 = you, 2 = the enemy
    this.hp = 0;           // soldiers and archers only
    this.target = -1;      // building a soldier is attacking
    this.post = -1;        // guard tower a soldier has marched out of
    this.foe = -1;         // enemy settler that soldier is after
    this.retired = false;  // gone from the game (dead, or moved into a building)
    this.boat = false;     // an archer sailing in a boat (see boats.js)
    this.dock = -1;        // ... and the water cell it sails home to
  }

  setPath(p) {
    this.path = p;
    this.pathPos = 0;
    this.progress = 0;
    this.fromCell = this.cell;
    this.toCell = p.length > 0 ? p[0] : this.cell;
  }

  /** The goods this settler has in hand, for drawing and counting. */
  held() {
    if (this.state === S.TO_DROP) return this.jobGoods;
    return this.carrying ? [this.carrying] : [];
  }

  isMoving() { return this.pathPos < this.path.length; }

  /** Stops walking: finishes the step under way, if any, and goes no further. */
  halt() {
    this.path = this.path.slice(0, this.pathPos + (this.progress > 0 ? 1 : 0));
    if (!this.isMoving()) this.toCell = this.fromCell = this.cell;
  }

  /** One tick of walking. Without `wear` it is plain ground all the way. */
  advance(wear, ford, paved = false) {
    if (!this.isMoving()) return;
    // only carriers are quicker on a path; the ground ahead sets the pace
    // (tower soldiers hurry out, so they can catch whoever is passing)
    const level = wear && this.role === 'carrier' ? wear.level(this.toCell) : 0;
    this.pace = this.state === S.INTERCEPT ? PACE[1] : paceOf(this.mount)[level];
    if (paved && level > 0) this.pace += Math.round(this.pace * 0.25);
    if (ford && (ford[this.toCell] || ford[this.fromCell])) this.pace >>= 1; // wading
    this.progress += this.pace;
    if (this.progress < STEP_LENGTH) return;
    this.progress -= STEP_LENGTH; // the remainder carries into the next step
    this.cell = this.path[this.pathPos++];
    this.fromCell = this.cell;
    this.toCell = this.isMoving() ? this.path[this.pathPos] : this.cell;
  }

  /** Fractional grid position between ticks, for smooth drawing. */
  visual(alpha, mapWidth) {
    const fx = this.fromCell % mapWidth;
    const fy = (this.fromCell / mapWidth) | 0;
    if (this.fromCell === this.toCell) return [fx, fy];
    const tx = this.toCell % mapWidth;
    const ty = (this.toCell / mapWidth) | 0;
    const t = Math.min(1, Math.max(0, (this.progress + alpha * this.pace) / STEP_LENGTH));
    return [fx + (tx - fx) * t, fy + (ty - fy) * t];
  }
}
