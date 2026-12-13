// One settler. Carriers move goods; workers belong to a building.
// Movement is one grid step every STEP_TICKS ticks; the renderer smooths it.

export const S = {
  IDLE: 0,         // carrier with nothing to do
  TO_PICKUP: 1,    // carrier walking to collect a good
  TO_DROP: 2,      // carrier walking to deliver a good
  TO_WORKPLACE: 3, // new worker walking to their building
  INSIDE: 4,       // worker inside their building (not drawn)
  TO_RESOURCE: 5,  // worker walking to a tree, rock or planting spot
  WORKING: 6,      // worker chopping, cutting or planting
  RETURNING: 7,    // worker walking home
};

export const STEP_TICKS = 3;

export class Settler {
  constructor(id, cell) {
    this.id = id;
    this.role = 'carrier';
    this.state = S.IDLE;
    this.cell = cell;
    this.fromCell = cell;
    this.toCell = cell;
    this.stepT = 0;
    this.path = [];
    this.pathPos = 0;
    this.carrying = '';
    this.jobFrom = -1;
    this.jobTo = -1;
    this.jobGood = '';
    this.home = -1;
    this.timer = 0;
  }

  setPath(p) {
    this.path = p;
    this.pathPos = 0;
    this.stepT = 0;
    this.fromCell = this.cell;
    this.toCell = p.length > 0 ? p[0] : this.cell;
  }

  isMoving() { return this.pathPos < this.path.length; }

  advance() {
    if (!this.isMoving()) return;
    this.stepT++;
    if (this.stepT < STEP_TICKS) return;
    this.stepT = 0;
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
    const t = Math.min(1, Math.max(0, (this.stepT + alpha) / STEP_TICKS));
    return [fx + (tx - fx) * t, fy + (ty - fy) * t];
  }
}
