// One settler. Carriers move goods; workers belong to a building.
// Movement is one grid step every STEP_TICKS ticks; the renderer smooths it.

export const S = {
  IDLE: 0,         // carrier with nothing to do
  PORTER: 1,       // carrier working one road segment
  TO_WORKPLACE: 3, // new worker walking to their building
  INSIDE: 4,       // worker inside their building (not drawn)
  TO_RESOURCE: 5,  // worker walking to a tree, rock or planting spot
  WORKING: 6,      // worker chopping, cutting or planting
  RETURNING: 7,    // worker walking home
  ATTACKING: 8,    // soldier marching on an enemy building
  FIGHTING: 9,     // soldier fighting at the enemy's door
  GOING_HOME: 10,  // surviving soldier walking back to the headquarters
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
    this.seg = -1;        // road segment this porter works
    this.dest = -1;       // flag the porter is carrying a good to
    this.jobTo = -1;      // building that good is for
    this.home = -1;
    this.timer = 0;
    this.player = 1;       // 1 = you, 2 = the enemy
    this.hp = 0;           // soldiers only
    this.target = -1;      // building a soldier is attacking
    this.retired = false;  // gone from the game (dead, or moved into a building)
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
