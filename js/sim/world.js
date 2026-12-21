// The whole simulation. It advances in fixed ticks and never touches graphics,
// so it runs headless in tests, and the same seed plus the same commands
// always gives the same game (which is how saving works: see save.js).
//
// Each tick:
//   1. apply queued commands (player actions)
//   2. buildings build, produce, or send their worker out
//   3. idle carriers become workers for buildings that need one, and others
//      go to collect any horse, camel or carriage waiting at the headquarters
//   4. the dispatcher hands out deliveries (every 3rd tick)
//   5. settlers take a step and act when they arrive, wearing in the ground
//   6. the headquarters occasionally adds a new carrier
//   7. unused paths slowly grow over
import { BUILDINGS, STORE_GROUPS, GOODS, FOODS, BREAD_DIG_TIME, TOOLS, COPPER_TOOL_TIME, needsTool, recipesOf, troopOf, staysAtHq, MOUNTS, MOUNT_PARTS } from '../data.js';
import { newResearch, unlockAll, research, addPoints, hasTech, lockedText, craftPace } from './research.js';
import { Rng } from './rng.js';
import { GameMap, GRASS, WATER, MOUNTAIN, APPLE, GOLD, GOLD_SEAMS } from './map.js';
import { Pathfinder } from './pathfinding.js';
import { Territory } from './territory.js';
import { carveRivers, carveBrook, HOME_CLEAR } from './river.js';
import { Building, OUTPUT_CAP, cnt, add } from './building.js';
import { Settler, S } from './settler.js';
import { runDispatcher } from './dispatcher.js';
import { sitePriority } from './priority.js';
import { Wear, FAINT } from './wear.js';
import { demolish, claimsLand, cancelDeliveries, releaseWorker, returnTool, claimOrder, returnCarried } from './demolish.js';
import { upgrade, upgradeGroup } from './upgrade.js';
import { newQuests, updateQuests } from './quests.js';
import { placeFinds, updateFinds } from './finds.js';
import { handOver } from './handover.js';
import { updateTradePosts, tellAlliesOfPost } from './tradepost.js';
import { newSignals, updateSignals, gift, offerTrade, acceptTrade, declineTrade, ping, emote } from './signals.js';
import { newFestival, startFestival, festivalLeft, FESTIVAL_PACE } from './festival.js';
import { updateEnemyTown } from './enemy.js';
import { newTally, updateTally } from './tally.js';
import { cropGrowth, announceSeasons, chance } from './seasons.js';
import { newEvents, updateEvents } from './events.js';
import { placeEnemy, updateMilitary, heal, woundedNear, attack, reinforce, sendHelp, recallExtras, setPosture, arrive, retire, returnToPost, DEFENDER_HP, ARCHER_HP, MILITIA } from './military.js';
import { islandId } from './islands.js';
import { setupFog, updateFog, uncovered, sendScout } from './fog.js';
import { newRescue, updateRescue } from './rescue.js';
import { openSea, placeSeaFish, seaPathfinder, updateBoats, dockAt, sendFishingBoat, seaAttack } from './boats.js';

export const TICKS_PER_SECOND = 10;
const CUT_OFF_TICKS = 300; // how long carriers leave a building alone after one could not get there
const START_CARRIERS = 10;
const BASE_SETTLERS = 40; // the cap before any House is built; each finished House adds its `housing`
const FREE_SETTLERS = 14; // beyond this, every new settler eats one food
const SPAWN_EVERY = 60;
export const EASY_REGROW_TICKS = 600; // on Easy, half that
export const EASY_BONUS = { plank: 12, stone: 12, bread: 6 }; // extra goods in an Easy player's headquarters
export const SAPLING_TICKS = 1200; // a tree a forester plants grows this long before a woodcutter may fell it
export const REGROW_TICKS = 1200; // a picked wild plant is ripe again after 2 minutes
export const MAP_SIZE = 102;
export const WATERED_GROWTH = 0.7; // of the usual time, for a field near water
export const COOP_SIZE = 115; // three towns need a bigger island
export const PARTY_SIZES = { 2: MAP_SIZE, 3: COOP_SIZE, 4: 140 }; // a bigger island for every town beyond two
export const MONUMENT_POPULATION = 200; // a town this big wins the game peacefully, as a finished Monument does
export const SPARE_TOOL_TICKS = 1200; // with no tool anywhere, the headquarters forges one in 2 minutes

// what is wrong with a cell, said of the building's own spot and of its doorway
const FIT_TEXT = {
  terrain: 'Needs flat, dry land',
  occupied: 'Something is in the way',
  blocked: 'Trees, rocks or fields are in the way',
  territory: 'Outside your territory',
};
const DOOR_TEXT = {
  terrain: 'The doorway needs flat, dry land',
  occupied: 'Something is in front of the doorway',
  blocked: 'Trees, rocks or fields are blocking the doorway',
  territory: 'The doorway is outside your territory',
};

export class World {
  /**
   * Three ways to play: you against the computer (player 2); `versus`, two people (1 and 2)
   * and no computer; `coop`, two allies (1 and 3) against the computer (2).
   * A fourth way, `party`: 2 to 4 towns, each a person or a computer, in teams or each for itself:
   * `party = { seats: ['human', 'ai', 'ai', 'ai'], teams: [1, 2, 3, 4] }` (seat k is player k+1; seat 1 is always a person).
   * `hard` makes the computer stronger, `easy` weaker. `island` is the kind of land. `fog` hides the island until it is explored (see fog.js).
   */
  constructor(seed = 20261212, { versus = false, coop = false, hard = false, easy = false, island = 'green', fog = false, openTech = false, party = null, width = party ? PARTY_SIZES[party.seats.length] : coop && !versus ? COOP_SIZE : MAP_SIZE, height = width } = {}) {
    this.seed = seed >>> 0;
    if (party) { versus = false; coop = false; }
    this.party = party ? { seats: [...party.seats], teams: [...party.teams] } : null;
    this.versus = versus;       // two people, and no computer player
    this.coop = coop && !versus; // two people on one side, against the computer
    this.island = islandId(island); // the kind of land: see islands.js
    this.tally = newTally();    // for the end-of-game screen
    this.humans = this.party ? this.party.seats.flatMap((k, i) => (k === 'human' ? [i + 1] : [])) : versus ? [1, 2] : this.coop ? [1, 3] : [1]; // the players people give orders for
    this.players = this.party ? this.party.seats.map((_, i) => i + 1) : this.coop ? [1, 2, 3] : [1, 2];           // every side with a town
    this.aiPlayers = this.party ? this.players.filter((p) => !this.humans.includes(p)) : versus ? [] : [2];     // the sides the computer plays
    this.teams = this.party ? [0, ...this.party.teams] : null; // which side each player is on (see teamOf); null for the older ways to play
    this.hard = !!hard && this.aiPlayers.length > 0;
    this.easy = !!easy && this.aiPlayers.length > 0 && !this.hard;
    this.research = newResearch(this.players);               // points and what each side has researched (see research.js)
    this.openTech = openTech;                                // true: the whole tree is researched from the start (tests, and saves of them)
    if (openTech) unlockAll(this);
    this.out = [false, false, false, false];                  // a player whose headquarters has fallen
    this.viewer = 1;            // whose news is collected in `messages`; the game never depends on it
    this.rng = new Rng(this.seed ^ 0x9e3779b9);
    this.map = new GameMap(width, height);
    this.map.generate(this.seed, this.island);
    let start = this.map.findStart(new Rng(this.seed ^ 0x57a27));
    this.map.prepareStart(start, this.rng);
    this.wear = new Wear(width * height);
    this.paths = new Pathfinder(this.map, this.wear);
    this.territory = new Territory(width, height);
    this.buildings = [];
    this.settlers = [];
    this.occupancy = new Map(); // cell -> building id (building cells and their doors)
    this.reserved = new Map();  // cell -> building id (trees, rocks, plots a worker is heading to)
    this.commands = [];
    this.claimSeq = 0;          // counts land claims, so they can be replayed in order
    this.history = [];          // every command applied, with its tick (used for saving)
    this.messages = [];
    this.dust = [];             // where buildings just came down, for the view to draw
    this.shots = [];            // arrows loosed since the view last looked
    this.stats = {};            // good -> total produced by player 1
    this.enemyStats = {};       // ... and by the enemy
    this.allyStats = {};        // ... and by player 3, your ally
    this.fourthStats = {};      // ... and by player 4
    this.hqIds = [-1, -1, -1, -1]; // headquarters of each player (1 = you, 2 = the enemy, 3 = your ally)
    this.enemies = new Map();   // player -> what each computer player is up to, set by placeEnemy: { hqId, raids, nextRaid, nextBuild }
    this.enemy = null;          // the first of them (the only one, unless there is a party)
    this.winner = 0;            // the team that won, once the game is over (`result` tells it from player 1's side)
    this.result = '';           // '', 'won' or 'lost'
    this.helpCall = null;          // { to, target, tick }: an ally's town is raided, and this player may send help
    this.signals = newSignals();   // pings on the map (see signals.js)
    this.finds = [];               // ruins, treasure, caves and wrecks to find (see finds.js)
    this.quests = newQuests();     // how many goals each player has finished (see quests.js)
    this.festival = newFestival(); // when each player's festival ends, and when they may hold the next
    this.posture = {};             // military posture per player ('threat' or 'border')
    this.resultReason = '';     // how it ended in peace: '', 'monument' or 'population'
    this.fieldTimers = new Map(); // cell -> ticks until the crop is ripe
    this.traders = [];            // one per pair of allies with Trading Posts: { id, a, b, at, restUntil, trip: null | { from, to, mount, fx, fy, tx, ty, start, ticks, goods } }
    this.traderSeq = 0;
    this.saplings = new Map();    // cell -> ticks until a forester's young tree is full grown
    this.plantTimers = new Map(); // cell -> ticks until a picked wild plant is ripe again
    this.spareTool = [0, 0, 0, 0]; // ticks each headquarters has spent forging a spare tool
    this.tick = 0;
    this.seasonStart = 0;       // the tick this town's first spring began
    this.events = newEvents(0); // see events.js
    this.buildingsVersion = 0;
    let rival = -1;
    if (versus) {
      const door = (cell) => cell + width + 1;
      rival = this.map.findRival(start, (cell) => this.paths.find(door(start), door(cell)) !== null);
      if (rival < 0) throw new Error('No room for two on this island');
      this.map.prepareStart(rival, this.rng);
      // neither player always gets the middle of the island
      if (this.rng.next() < 0.5) [start, rival] = [rival, start];
    } else if (this.coop) {
      // the two allies side by side, the computer as far from both as it can be
      const door = (cell) => cell + width + 1;
      rival = this.map.findAlly(start, (cell) => this.paths.find(door(start), door(cell)) !== null);
      if (rival < 0) throw new Error('No room for two on this island');
      this.map.prepareStart(rival, this.rng);
      if (this.rng.next() < 0.5) [start, rival] = [rival, start];
    }
    let spots = null; // a party: where each person's town goes, by seat
    if (this.party) {
      // everyone as far from the rest as the island allows; who gets the middle is drawn by lot
      const door = (cell) => cell + width + 1;
      const cells = [start];
      for (let k = 1; k < this.humans.length; k++) {
        const c = this.map.findSpread(cells, (cell) => this.paths.find(door(start), door(cell)) !== null);
        if (c < 0) throw new Error('No room for so many on this island');
        this.map.prepareStart(c, this.rng);
        cells.push(c);
      }
      for (let k = cells.length - 1; k > 0; k--) {
        const j = this.rng.int(0, k);
        [cells[k], cells[j]] = [cells[j], cells[k]];
      }
      spots = cells;
    }
    if (spots) this.humans.forEach((p, k) => this._addHeadquarters(p, spots[k]));
    else this._addHeadquarters(1, start);
    this.hqId = this.hqIds[1];
    if (versus) this._addHeadquarters(2, rival);
    if (this.coop) this._addHeadquarters(3, rival);
    for (const ai of this.aiPlayers) placeEnemy(this, ai);
    this._carveRivers();
    this._syncPaths();
    for (const p of this.humans) this._ensureRiverBank(p);
    const startOf = (player) => {
      const hq = this.hq(player);
      return {
        center: hq.cell,
        owned: (x, y) => this.territory.ownerAt(x, y) === player,
        reachable: (cell) => this.paths.find(hq.door, cell) !== null,
      };
    };
    const starts = this.humans.map(startOf);
    this._syncPaths(); // ground was cleared for the later headquarters
    this.map.placeDeposits(this.seed, starts);
    for (const [ai, enemy] of this.enemies) {
      const theirs = this.buildings[enemy.hqId];
      this.map.occupied = (i) => this.occupancy.has(i);
      this.map.addSeams(this.seed, theirs.cell, (x, y) => this.territory.ownerAt(x, y) === ai, (cell, changed) => {
        if (changed) this._syncPaths();
        return this.paths.find(theirs.door, cell) !== null;
      });
    }
    this.map.occupied = (i) => this.occupancy.has(i);
    this._syncPaths(); // seams may have raised outcrops
    this.map.placeFish(this.seed, starts);
    this.humans.forEach((p, k) => { starts[k].reach = this._startReach(p); });
    this.map.ensureFish(this.seed, starts);
    this.map.placeGold(this.seed, starts);
    this._syncPaths(); // ponds and gold outcrops
    this.map.clearSeams();
    this.map.placeGame(this.seed, starts);
    this.map.occupied = (i) => this.occupancy.has(i);
    for (const id of this.hqIds) {
      const hq = this.buildings[id];
      if (hq) this.map.ensureRocks(this.seed, hq.cell, (x, y) => this.territory.ownerAt(x, y) === hq.player);
      if (hq && this.island !== 'green') this.map.ensureTrees(this.seed, hq.cell, (x, y) => this.territory.ownerAt(x, y) === hq.player);
    }
    this.map.placePlants(this.seed, starts);
    this._syncPaths();
    for (const p of this.humans) this._ensureRiverBank(p); // outcrops and ponds can have cut a brook off
    this._pruneUnbuildableSeams();
    this.finds = placeFinds(this); // last, so it never changes how the rest of the island came out
    // the open sea, its shoals and the boats on it: last, so nothing before it comes out differently
    this.sea = openSea(this.map);
    placeSeaFish(this.map, this.sea, (i) => chance(this.seed, i, 91));
    this.seaPaths = seaPathfinder(this);
    this.rescue = newRescue();  // the trader who helps a town that is stuck (see rescue.js)
    this.fleet = [];     // fishing boats at sea (see boats.js)
    this.fleetSeq = 0;
    setupFog(this, fog);
  }

  /** Map generation changes terrain as it goes: makes what blocks walking match it again. */
  _syncPaths() {
    const t = this.map.terrain;
    for (let i = 0; i < t.length; i++) this.paths.setBlocked(i, t[i] !== GRASS || this.buildingAt(i)?.cell === i);
  }

  /**
   * The ground a player can walk on inside their starting land, or could after raising
   * one guard tower in it.
   */
  _startReach(player) {
    const m = this.map;
    const W = m.width;
    const walk = new Set([this.hq(player).door]);
    for (const i of walk) {
      const x = i % W;
      const y = (i / W) | 0;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (!m.inBounds(nx, ny)) continue;
        const j = m.idx(nx, ny);
        if (m.terrain[j] === GRASS && !this.isHq(this.buildingAt(j) || { id: -2 })) walk.add(j);
      }
    }
    const owners = this.territory.owners;
    const claimed = new Uint8Array(owners.length);
    const r = BUILDINGS.guard_tower.territory;
    for (const i of walk) {
      if (owners[i] !== player) continue;
      claimed[i] = 1;
      const x = i % W;
      const y = (i / W) | 0;
      if (!m.isGrass(x + 1, y + 1) || this.territory.ownerAt(x + 1, y + 1) !== player || this.occupancy.has(i)) continue;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy > r * r || !m.inBounds(x + dx, y + dy)) continue;
          const j = m.idx(x + dx, y + dy);
          if (!owners[j] || owners[j] === player) claimed[j] = 1;
        }
      }
    }
    return new Set([...walk].filter((i) => claimed[i] && !m.ford[i] && !this.occupancy.has(i)));
  }

  /** A Water Mill needs a bank in the starting land or one guard tower out: brings a brook there if not. */
  _ensureRiverBank(player) {
    const m = this.map;
    const W = m.width;
    const bank = (reach) => [...reach].some((door) => {
      const i = door - W - 1;
      return reach.has(i) && !this.occupancy.has(i) && this._riverBy(i % W, (i / W) | 0).length > 0;
    });
    if (bank(this._startReach(player))) return;
    const blocked = (i) => this.buildings.some((b) => {
      const r = this.hqIds.includes(b.id) ? 10 : 3;
      return (b.x - i % W) ** 2 + (b.y - ((i / W) | 0)) ** 2 <= r * r;
    });
    const reach = () => this._startReach(player);
    // a town walled in by mountains gets its brook through them, round any seams
    if (!carveBrook(m, blocked, reach, bank)) carveBrook(m, blocked, reach, bank, (i) => m.terrain[i] !== WATER && !m.deposits[i]);
    this._syncPaths();
  }

  /** Removes any ore seam whose doorway is blocked by a starting building or unreachable from any town, and clears plants from valid doorways. */
  _pruneUnbuildableSeams() {
    const m = this.map;
    const hqDoors = this.hqIds.filter((id) => id >= 0).map((id) => this.buildings[id].door);
    let cleared = false;
    let goldCount = 0;
    const validDoor = (x, y) => {
      if (!m.mineable(x, y)) return -1;
      const door = m.idx(x + 1, y + 1);
      if (this.occupancy.has(door) || this.reserved.has(door)) return -1;
      return hqDoors.some((hqd) => this.paths.find(hqd, door) !== null) ? door : -1;
    };
    for (let i = 0; i < m.deposits.length; i++) {
      if (!m.deposits[i]) continue;
      const x = i % m.width;
      const y = (i / m.width) | 0;
      const door = validDoor(x, y);
      if (door < 0) {
        m.deposits[i] = 0;
        m.rich[i] = 0;
        cleared = true;
      } else {
        if (m.deposits[i] === GOLD) goldCount++;
        m.trees[door] = 0;
        m.rocks[door] = 0;
        m.plants[door] = 0;
      }
    }
    if (goldCount < GOLD_SEAMS) {
      for (let i = 0; i < m.deposits.length && goldCount < GOLD_SEAMS; i++) {
        if (m.deposits[i]) continue;
        const x = i % m.width;
        const y = (i / m.width) | 0;
        if (this.territory.ownerAt(x, y) !== 0 || this.territory.ownerAt(x + 1, y + 1) !== 0) continue;
        const door = validDoor(x, y);
        if (door < 0) continue;
        m.deposits[i] = GOLD;
        m.trees[door] = 0;
        m.rocks[door] = 0;
        m.plants[door] = 0;
        goldCount++;
        cleared = true;
      }
    }
    if (cleared) m.version++;
  }

  /** Rivers come once the towns are settled, so they keep well clear of all of them. */
  _carveRivers() {
    const keep = this.buildings.map((b) => ({ x: b.x, y: b.y, r: this.hqIds.includes(b.id) ? HOME_CLEAR : 3 }));
    carveRivers(this.map, this.seed, keep);
    const m = this.map;
    for (let i = 0; i < m.river.length; i++) {
      if (m.river[i] || m.ford[i]) this.paths.setBlocked(i, m.terrain[i] !== GRASS);
    }
  }

  _addHeadquarters(player, cell) {
    const hq = this._addBuilding('headquarters', cell);
    hq.player = player;
    hq.constructed = true;
    this.hqIds[player] = hq.id;
    for (const good in GOODS) hq.stockOut[good] = GOODS[good].start;
    if (this.easy && !this.aiPlayers.includes(player)) for (const [good, n] of Object.entries(EASY_BONUS)) hq.stockOut[good] = (hq.stockOut[good] || 0) + n;
    hq.garrison = new Array(MILITIA).fill(DEFENDER_HP);
    this.territory.claim(hq.x, hq.y, hq.def.territory, player);
    for (let i = 0; i < START_CARRIERS; i++) this._spawn(hq.door, player);
    return hq;
  }

  get width() { return this.map.width; }
  hq(player = 1) { return this.buildings[this.hqIds[player]]; }
  isHq(b) { return this.hqIds.includes(b.id); }
  statsOf(player) { return player === 1 ? this.stats : player === 3 ? this.allyStats : player === 4 ? this.fourthStats : this.enemyStats; }
  /** Allies share a team: players 1 and 3 when two play together against the computer; in a party, the teams it was made with. */
  teamOf(player) { return this.teams ? this.teams[player] : this.coop && player === 3 ? 1 : player; }
  foes(a, b) { return this.teamOf(a) !== this.teamOf(b); }
  /** Your ally, if you have one, or 0. */
  allyOf(player) {
    if (this.teams) return this.players.find((p) => p !== player && this.teams[p] === this.teams[player]) || 0;
    return !this.coop ? 0 : player === 1 ? 3 : player === 3 ? 1 : 0;
  }
  /** The people's headquarters still standing. */
  humansLeft() { return this.humans.filter((p) => !this.out[p]); }
  /** News is only for the player concerned: what happens in the other town is not announced. */
  say(player, text) { if (player === this.viewer) this.messages.push(text); }

  /** Finished Storage buildings (not counting the headquarters). */
  stores(player = 1) {
    return this.buildings.filter((b) => b.isStorage && b.player === player && b.constructed && !this.isHq(b));
  }

  /** Where a building's surplus goes: the nearest Storage with room, or else the headquarters. */
  storeFor(b, good) {
    let best = this.hq(b.player);
    if (staysAtHq(good)) return best;
    let bestD = Infinity;
    for (const store of this.stores(b.player)) {
      if (store.room() <= 0 || store.refuses[good]) continue;
      const d = this.dist2(store.door, b.door);
      if (d < bestD) {
        bestD = d;
        best = store;
      }
    }
    return best;
  }

  /** How much of a good the headquarters and stores hold together. */
  stored(good, player = 1) {
    return this.stores(player).reduce((n, b) => n + cnt(b.stockOut, good), cnt(this.hq(player).stockOut, good));
  }

  /** The store to use a good from: the headquarters first, a Storage only if it has none. */
  sourceOf(good, player = 1) {
    const stores = staysAtHq(good) ? [] : this.stores(player);
    return [this.hq(player), ...stores].find((b) => b.availableOut(good) > 0) || null;
  }

  /** The tool a new worker would take, iron before copper: { good, src }, or null if there is none. */
  toolSource(player = 1) {
    for (const good of TOOLS) {
      const src = this.sourceOf(good, player);
      if (src) return { good, src };
    }
    return null;
  }

  /** How long `ticks` of work takes this settler with the tool in hand. */
  workTime(s, ticks) {
    const party = s && festivalLeft(this, s.player) > 0 ? FESTIVAL_PACE : 1; // a festival makes everyone brisk
    const craft = s ? craftPace(this, s.player) : 1;
    return Math.round(ticks * (s?.tool === 'copper_tool' ? COPPER_TOOL_TIME : 1) * party * craft);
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
    announceSeasons(this);
    updateEvents(this);
    updateQuests(this);
    updateFinds(this);
    updateSignals(this);
    updateTradePosts(this);
    this._growPlants();
    for (const player of this.players) if (!this.out[player]) this._forgeSpareTool(player);
    if (!this.result) for (const ai of this.enemies.keys()) if (!this.out[ai]) updateEnemyTown(this, ai);
    this._assignWorkers();
    for (const player of this.players) if (!this.out[player]) this._assignMounts(player);
    if (this.tick % 3 === 0) runDispatcher(this);
    this._updateSettlers();
    updateFog(this);
    updateBoats(this);
    updateRescue(this);
    this._spawnCarriers();
    updateMilitary(this);
    if (this.tick % 20 === 0 && !this.result) this._checkPeacefulWin();
    this.wear.fade(this.tick);
    updateTally(this);
  }

  /** Number of defenders in an enemy building, for the HUD. */
  enemyDefenders(b) { return b.garrison.length; }

  /** Your living settlers. Enemy soldiers don't count toward your cap or food threshold. */
  population(player = 1) { return this.settlers.filter((s) => !s.retired && s.player === player).length; }

  /** The settler cap: the base plus the `housing` of every finished House of yours. */
  maxSettlers(player = 1) {
    return BASE_SETTLERS + this.buildings.reduce((n, b) => n + (b.constructed && b.player === player ? (b.def.housing || 0) : 0), 0);
  }

  /** A Monument upgraded to level 3, or a population of MONUMENT_POPULATION, wins the game for that player's side. */
  _checkPeacefulWin() {
    for (const player of this.players) {
      if (this.out[player]) continue;
      const monument = this.buildings.some((b) => b.kind === 'monument' && b.constructed && !b.demolished && b.level >= 3 && b.player === player);
      if (!monument && this.population(player) < MONUMENT_POPULATION) continue;
      this.winner = this.teamOf(player);
      this.result = this.teamOf(player) === this.teamOf(1) ? 'won' : 'lost';
      this.resultReason = monument ? 'monument' : 'population';
      return;
    }
  }

  /** Rebuilds who owns what from the headquarters and manned towers (after a capture). */
  recomputeTerritory() {
    this.territory.clear();
    for (const b of claimOrder(this.buildings)) {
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
      const player = c.player || 1;
      let err = '';
      if (this.out[player]) err = 'Your headquarters has fallen. You can only watch now.';
      else if (c.type === 'place') err = this.place(c.building, c.x, c.y, player);
      else if ((c.type === 'attack' || c.type === 'seaattack') && this.buildings[c.target] && !uncovered(this, player, this.buildings[c.target].cell)) err = 'You have not found that yet';
      else if (c.type === 'scout') err = sendScout(this, player, c.x, c.y);
      else if (c.type === 'fishboat') err = sendFishingBoat(this, c.id, player);
      else if (c.type === 'seaattack') err = seaAttack(this, c.target, c.n, player);
      else if (c.type === 'attack') err = attack(this, c.target, { soldier: c.soldiers ?? c.count, archer: c.archers }, player);
      else if (c.type === 'demolish') err = demolish(this, c.id, player);
      else if (c.type === 'reinforce') err = reinforce(this, c.id, player);
      else if (c.type === 'help') err = sendHelp(this, player);
      else if (c.type === 'handover') err = handOver(this, c.seat, player);
      else if (c.type === 'recall') err = recallExtras(this, c.id, player);
      else if (c.type === 'posture') err = setPosture(this, player, c.mode);
      else if (c.type === 'pause') err = this.setPaused(c.id, player);
      else if (c.type === 'upgrade') err = upgrade(this, c.id, player);
      else if (c.type === 'upgradeGroup') err = upgradeGroup(this, c.building, player);
      else if (c.type === 'festival') err = startFestival(this, player);
      else if (c.type === 'gift') err = gift(this, player, c.good, c.n);
      else if (c.type === 'offer') err = offerTrade(this, player, c.giveGood, c.giveN, c.wantGood, c.wantN, c.to);
      else if (c.type === 'acceptTrade') err = acceptTrade(this, player, c.id);
      else if (c.type === 'declineTrade') err = declineTrade(this, player, c.id);
      else if (c.type === 'ping') err = ping(this, player, c.x, c.y, c.kind);
      else if (c.type === 'emote') err = emote(this, player, c.i);
      else if (c.type === 'star') err = this.toggleStar(c.id, player);
      else if (c.type === 'research') err = research(this, player, c.tech);
      else if (c.type === 'storefilter') err = this.setStoreFilter(c.id, c.group, !!c.on, player);
      if (err) this.say(player, err);
    }
    this.commands.length = 0;
  }

  /** Buys the next level of one of your finished buildings. Returns '' on success, else why not. */
  upgrade(id, player = 1) {
    return upgrade(this, id, player);
  }

  /** Switches one of your workplaces off or on again. A paused one gives its worker and tool back. */
  setPaused(id, player) {
    const b = this.buildings[id];
    if (!b || b.player !== player || b.demolished || b.razed || !b.constructed || !b.def.worker || troopOf(b.def) || b.kind === 'watch') return "Can't pause that";
    if (!b.paused) {
      cancelDeliveries(this, b);
      returnTool(this, b);
      returnCarried(this, b);
      releaseWorker(this, b);
      b.noTool = false;
    }
    b.paused = !b.paused;
    this.buildingsVersion++;
    return '';
  }

  /** Marks one of your buildings as a priority, or takes the mark off. */
  toggleStar(id, player) {
    const b = this.buildings[id];
    if (!b || b.player !== player || b.demolished || b.razed || this.isHq(b)) return "Can't mark that";
    b.starred = !b.starred;
    return '';
  }

  /** Tells a Storage to take, or stop taking, every good in one group (see STORE_GROUPS). */
  setStoreFilter(id, group, on, player) {
    const b = this.buildings[id];
    const goods = (STORE_GROUPS.find(([name]) => name === group) || [, null])[1];
    if (!b || !goods || b.player !== player || !b.isStorage || this.isHq(b) || !b.constructed) return "Can't change that";
    for (const g of goods) {
      if (on) delete b.refuses[g];
      else b.refuses[g] = true;
    }
    return '';
  }

  /**
   * How each of the two cells a building takes holds up: the one you tap and its doorway, diagonally
   * down and right. A cell lists what is wrong with it: 'terrain', 'occupied', 'blocked' (trees,
   * rocks or fields) and 'territory', or for a mine's mountain cell 'mountain' and 'seam'.
   */
  footprint(typeId, x, y, player = 1) {
    const def = BUILDINGS[typeId];
    const m = this.map;
    const cells = [{ x, y, door: false, fails: [] }, { x: x + 1, y: y + 1, door: true, fails: [] }];
    if (!def) return cells;
    for (const c of cells) {
      if (def.onMountain && !c.door) {
        // a mine sits on the mountain itself, so this cell is judged by what it stands on
        if (!(m.inBounds(c.x, c.y) && m.terrain[m.idx(c.x, c.y)] === MOUNTAIN)) c.fails.push('mountain');
        else if (def.deposit ? m.deposits[m.idx(c.x, c.y)] !== def.deposit : m.deposits[m.idx(c.x, c.y)]) c.fails.push('seam');
        continue;
      }
      if (!m.inBounds(c.x, c.y) || !m.isGrass(c.x, c.y)) { c.fails.push('terrain'); continue; }
      const i = m.idx(c.x, c.y);
      if (this.occupancy.has(i) || this.reserved.has(i)) c.fails.push('occupied');
      if (m.trees[i] > 0 || m.rocks[i] > 0 || m.fields[i] > 0 || m.plants[i] === APPLE) c.fails.push('blocked');
      if (this.territory.ownerAt(c.x, c.y) !== player) c.fails.push('territory');
    }
    return cells;
  }

  /** Returns '' when the building fits there, otherwise the reason it doesn't. */
  canPlace(typeId, x, y, player = 1) {
    const def = BUILDINGS[typeId];
    if (!def || def.placeable === false) return "Can't build that";
    const locked = lockedText(this, player, typeId);
    if (locked) return locked;
    if (typeId === 'library' && this.buildings.some((b) => b.typeId === 'library' && b.player === player && !b.demolished && !b.razed)) return 'One Library is enough: upgrade it to research faster';
    if (typeId === 'trading_post' && this.buildings.some((b) => b.typeId === 'trading_post' && b.player === player && !b.demolished && !b.razed)) return 'One Trading Post is enough: your trader only uses one';
    if (def.minSettlers && this.population(player) < def.minSettlers) return `Needs ${def.minSettlers} settlers (${this.population(player)}/${def.minSettlers})`;
    const m = this.map;
    if (def.onMountain && !(m.inBounds(x, y) && m.terrain[m.idx(x, y)] === MOUNTAIN)) return def.deposit ? 'Mines go on the mountainside' : 'A quarry goes on the mountainside';
    if (def.deposit && m.deposits[m.idx(x, y)] !== def.deposit) return `Build on ${def.seam}`;
    if (def.onMountain && !def.deposit && m.deposits[m.idx(x, y)]) return 'That is ore: leave it for a mine';
    const [spot, door] = this.footprint(typeId, x, y, player);
    const said = [];
    for (const code of ['terrain', 'occupied', 'blocked', 'territory']) {
      // a problem with the doorway alone says so, so it isn't taken for one with the building
      if (spot.fails.includes(code)) said.push(FIT_TEXT[code]);
      else if (door.fails.includes(code)) said.push(DOOR_TEXT[code]);
    }
    if (said.length) return said.join('. ');
    if (def.onRiver && !this._riverBy(x, y).length) return 'Goes on a river bank';
    if (def.onShore && dockAt(this, x, y) < 0) return 'Goes on the coast, beside the open sea';
    const cell = m.idx(x, y);
    for (const s of this.settlers) {
      if (s.retired) continue;
      if (s.cell === cell || s.toCell === cell) return 'Someone is standing there';
    }
    if (this.paths.find(this.hq(player).door, m.idx(x + 1, y + 1)) === null) return "Settlers can't reach that spot";
    if (def.resource === 'game' && !this._hasGame(x, y, def.radius)) return 'Needs wild animals nearby';
    if (def.resource === 'fruit' && !this._hasFruit(x, y, def.radius)) return 'Needs wild fruit nearby';
    if (def.resource === 'fish' && !this._hasShore(x, y, def.radius, player)) return 'Needs fish inside your border';
    if (def.resource === 'rock' && !this._hasRock(x, y, def.radius, player)) return 'Needs rocks inside your border';
    return '';
  }

  place(typeId, x, y, player = 1) {
    const err = this.canPlace(typeId, x, y, player);
    if (err) return err;
    this._addBuilding(typeId, this.map.idx(x, y)).player = player;
    return '';
  }

  buildingAt(cell) {
    return this.occupancy.has(cell) ? this.buildings[this.occupancy.get(cell)] : null;
  }

  idleCarriers(player = 1) {
    return this.settlers.filter((s) => s.role === 'carrier' && s.player === player && !s.retired && s.state === S.IDLE && !s.isMoving());
  }

  _addBuilding(typeId, cell) {
    const W = this.map.width;
    const b = new Building(this.buildings.length, typeId, BUILDINGS[typeId], cell % W, (cell / W) | 0, W);
    if (b.def.deposit) b.rich = this.map.rich[cell] === 1;
    // which way the river is on screen, so a water wheel is drawn on that side
    if (b.def.onRiver) b.wheelSide = this._riverBy(b.x, b.y).reduce((n, [dx, dy]) => n + dx - dy, 0) < 0 ? -1 : 1;
    this.buildings.push(b);
    this.occupancy.set(b.cell, b.id);
    this.occupancy.set(b.door, b.id);
    this.paths.setBlocked(b.cell, true);
    this.map.game[b.cell] = this.map.game[b.door] = 0; // the deer move off
    this.wear.clear(b.cell); // a building replaces any path under it
    this._clearPlants(b.cell);
    this._clearPlants(b.door);
    this.buildingsVersion++;
    return b;
  }

  /** Open river water next to a building at (x, y), as offsets from it. */
  _riverBy(x, y) {
    const m = this.map;
    const out = [];
    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -1; dx <= 2; dx++) {
        if (!m.inBounds(x + dx, y + dy)) continue;
        const i = m.idx(x + dx, y + dy);
        if (m.river[i] && !m.ford[i]) out.push([dx, dy]);
      }
    }
    return out;
  }

  /** So that running out of tools can never leave you stuck: new workers need one, and so does the Toolsmith. */
  _forgeSpareTool(player) {
    if (!this.hq(player)) return;
    if (this.toolSource(player)) {
      this.spareTool[player] = 0;
    } else if (++this.spareTool[player] >= SPARE_TOOL_TICKS) {
      this.spareTool[player] = 0;
      add(this.hq(player).stockOut, 'copper_tool', 1);
      this.say(player, 'The headquarters has forged a spare tool');
    }
  }

  _spawn(cell, player = 1) {
    const s = new Settler(this.settlers.length, cell);
    s.player = player;
    this.settlers.push(s);
    return s;
  }

  _spawnCarriers() {
    if (this.tick % SPAWN_EVERY !== 0) return;
    for (const player of this.players) if (!this.out[player]) this._spawnCarrier(player);
  }

  _spawnCarrier(player) {
    const hq = this.hq(player);
    if (!hq || this.population(player) >= this.maxSettlers(player)) return;
    if (this.population(player) < FREE_SETTLERS && this.idleCarriers(player).length < 4) {
      this._spawn(hq.door, player);
      return;
    }
    // Otherwise the population grows by eating (one settler per 12 seconds): bread, meat, fish, then fruit.
    if (this.tick % (SPAWN_EVERY * 2) !== 0) return;
    // Anything at the headquarters is eaten before anything in a Storage.
    const food = FOODS.find((g) => hq.availableOut(g) > 0) || FOODS.find((g) => this.sourceOf(g, player));
    if (!food) return;
    add(this.sourceOf(food, player).stockOut, food, -1);
    add(this.statsOf(player), 'eaten', 1);
    this._spawn(hq.door, player);
  }

  _hasFruit(x, y, r) {
    const m = this.map;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r * r && m.inBounds(x + dx, y + dy) && m.plants[m.idx(x + dx, y + dy)]) return true;
      }
    }
    return false;
  }

  _clearPlants(cell) {
    this.plantTimers.delete(cell);
    this.map.clearPlants(cell);
  }

  _growPlants() {
    for (const [cell, left] of this.saplings) {
      if (left > 1 && this.map.trees[cell] > 0) this.saplings.set(cell, left - 1);
      else this.saplings.delete(cell);
    }
    for (const [cell, left] of this.plantTimers) {
      if (left > 1) this.plantTimers.set(cell, left - 1);
      else {
        this.plantTimers.delete(cell);
        this.map.ripe[cell] = 1;
        this.map.version++;
      }
    }
  }

  _pickFruit(cell) {
    if (!this.map.takeFruit(cell)) return false;
    this.plantTimers.set(cell, this.easy ? EASY_REGROW_TICKS : REGROW_TICKS);
    return true;
  }

  _hasShore(x, y, r, player) {
    const m = this.map;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r || !m.isGrass(x + dx, y + dy)) continue;
        if (this.territory.ownerAt(x + dx, y + dy) === player && m.nextToFish(x + dx, y + dy)) return true;
      }
    }
    return false;
  }

  _hasRock(x, y, r, player) {
    const m = this.map;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r || this.territory.ownerAt(x + dx, y + dy) !== player) continue;
        if (m.rocks[m.idx(x + dx, y + dy)]) return true;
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
    const grow = cropGrowth(this);
    if (grow === 0) return;
    for (const [cell, left] of this.fieldTimers) {
      if (left > grow) this.fieldTimers.set(cell, left - grow);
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
      if (b.demolished) continue;
      if (!b.constructed) {
        if (b.materialsComplete()) {
          b.buildProgress++;
          if (b.buildProgress >= b.buildTicks) {
            b.constructed = true;
            this.tally.built[b.player]++;
            this.buildingsVersion++;
            this.say(b.player, `${b.name} finished`);
            if (b.typeId === 'trading_post') tellAlliesOfPost(this, b.player);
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
            b.claimSeq = ++this.claimSeq;
            b.garrison = new Array(b.typeId === 'guard_tower' ? b.def.capacity : 1).fill(DEFENDER_HP); // a guard tower starts with its basic garrison
            this.territory.claim(b.x, b.y, b.def.territory, b.player);
            this.say(b.player, `${b.name} is manned, your land grows`);
          }
          break;
        case 'watch':
          if (b.workerInside && !b.claimed) {
            b.claimed = true;
            b.garrison = [ARCHER_HP];
            this.say(b.player, `${b.name} is manned`);
          }
          break;
        default:
          break;
      }
    }
  }

  _runWorkshop(b) {
    if (!b.workerInside || b.scatteredUntil > this.tick) return;
    if (b.workTimer > 0) {
      b.workTimer--;
      if (b.workTimer === 0) {
        const made = recipesOf(b.def)[b.recipe];
        if (made.effect === 'heal') heal(this, b);
        else if (made.effect === 'research') addPoints(this, b.player, 1);
        else this._produce(b, made.output, made.yield || 1);
      }
      return;
    }
    if (b.totalOut() >= OUTPUT_CAP) return;
    // of the recipes it has the goods for, make what there is least of
    let pick = -1;
    let least = Infinity;
    recipesOf(b.def).forEach((r, k) => {
      const have = r.output ? this.stored(r.output, b.player) + cnt(b.stockOut, r.output) : 0;
      if (r.tech && !hasTech(this, b.player, r.tech)) return; // not yet researched
      if (r.hqLimit && this.stored(r.output, b.player) + (r.output === 'boat' ? this.fleet.filter((f) => f.player === b.player).length : 0) >= r.hqLimit) return; // boats out fishing count too
      if (r.effect === 'heal' && woundedNear(this, b, b.radius || 12).length === 0) return; // nobody to mend
      if (b.typeId === 'thief_den' && !this.buildings.some((o) => o.constructed && !o.razed && !o.demolished && o.player !== b.player && this.foes(b.player, o.player) && cnt(o.stockOut, r.output) > 0)) return;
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
    if (meal) { add(b.stockIn, meal, -1); add(this.statsOf(b.player), 'meals', 1); }
    const time = (b.rich && b.def.richTicks) || b.def.workTicks || 40;
    b.recipe = pick;
    b.workTimer = this.workTime(this.settlers[b.workerId], (meal === 'bread' || meal === 'egg' || meal === 'rations' ? time * BREAD_DIG_TIME : time) * b.speed);
  }

  _produce(b, good, n = 1) {
    if (b.typeId === 'thief_den') {
      const nearWatch = this.buildings.some((o) => o.constructed && !o.razed && !o.demolished && o.player !== b.player && this.foes(b.player, o.player)
        && (o.typeId === 'guard_tower' || o.typeId === 'stronghold')
        && (o.x - b.x) ** 2 + (o.y - b.y) ** 2 <= 18 ** 2);
      if (nearWatch && (this.tick + b.id) % 4 === 0) {
        b.scatteredUntil = this.tick + 120;
        this.say(b.player, 'Your thief was spotted by a guard tower!');
        return;
      }
      const foe = this.buildings.find((o) => o.constructed && !o.razed && !o.demolished && o.player !== b.player && this.foes(b.player, o.player) && cnt(o.stockOut, good) > 0);
      if (!foe) return; // nothing to steal from enemy stores
      add(foe.stockOut, good, -1);
      this.say(b.player, `Your thief brought back ${n} ${GOODS[good].name.toLowerCase()} stolen from the enemy`);
    }
    add(b.stockOut, good, n);
    add(this.statsOf(b.player), good, n);
  }

  /** Gives free settlers (and tools or soldiers) to the buildings that need them most first. */
  _assignWorkers() {
    const waiting = this.buildings.filter((b) => b.needsWorker());
    if (waiting.length === 0) return;
    const rank = new Map();
    for (const player of new Set(waiting.map((b) => b.player))) {
      const priority = sitePriority(this, player, { working: true });
      for (const b of waiting) if (b.player === player) rank.set(b, priority(b));
    }
    // the most urgent first; equal scores go to the one placed earliest
    waiting.sort((p, q) => rank.get(q) - rank.get(p) || p.id - q.id);
    for (const b of waiting) {
      b.needs = troopOf(b.def) || (needsTool(b.def) ? 'tool' : '');
      let good = b.needs;
      let src = null;
      if (b.needs === 'tool') {
        const found = this.toolSource(b.player);
        if (found) ({ good, src } = found);
      } else if (b.needs) {
        src = this.sourceOf(good, b.player);
      }
      b.noTool = !!b.needs && !src;
      if (b.noTool) continue;
      let best = null;
      let bestD = Infinity;
      for (const s of this.settlers) {
        if (s.role !== 'carrier' || s.player !== b.player || s.retired || s.state !== S.IDLE || s.isMoving()) continue;
        // riders stay carriers unless there is nobody on foot
        const d = this.dist2(s.cell, b.door) + (s.mount ? 1e9 : 0);
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      if (!best) continue;
      const p = this.paths.find(best.cell, b.door);
      if (p === null) continue;
      if (src) add(src.stockOut, good, -1);
      this._dismount(best);
      best.tool = b.needs === 'tool' ? good : '';
      best.role = b.def.worker;
      best.home = b.id;
      best.state = S.TO_WORKPLACE;
      best.setPath(p);
      b.workerId = best.id;
    }
  }

  /** Sends the nearest carrier on foot to the headquarters for each mount waiting there. */
  _assignMounts(player) {
    const hq = this.hq(player);
    if (!hq) return;
    for (;;) {
      const kind = this._nextMount(hq);
      if (!kind) return;
      const walkers = this.idleCarriers(player).filter((s) => !s.mount)
        .sort((p, q) => this.dist2(p.cell, hq.door) - this.dist2(q.cell, hq.door));
      const s = walkers[0];
      const p = s ? this.paths.find(s.cell, hq.door) : null;
      if (p === null) return;
      for (const [good, n] of Object.entries(MOUNT_PARTS[kind])) add(hq.reservedOut, good, n);
      s.jobGoods = [kind];
      s.state = S.TO_MOUNT;
      s.setPath(p);
    }
  }

  /** The mount to hand out next, or '' if none is ready. */
  _nextMount(hq) {
    const ready = (kind) => Object.entries(MOUNT_PARTS[kind]).every(([good, n]) => hq.availableOut(good) >= n);
    if (ready('carriage')) return 'carriage';
    // a carriage short of horses keeps them back, as long as a stable can still supply them
    const saving = hq.availableOut('carriage') > 0
      && this.buildings.some((b) => b.typeId === 'horse_stable' && b.player === hq.player && b.constructed && !b.demolished);
    const singles = MOUNTS.filter((kind) => kind !== 'carriage' && ready(kind) && !(saving && kind === 'horse'));
    // whichever kind there are most of goes first
    return singles.reduce((a, b) => (!a || hq.availableOut(b) > hq.availableOut(a) ? b : a), '');
  }

  _mount(s) {
    const hq = this.hq(s.player);
    const [kind] = s.jobGoods;
    for (const [good, n] of Object.entries(MOUNT_PARTS[kind])) {
      add(hq.reservedOut, good, -n);
      add(hq.stockOut, good, -n);
    }
    s.mount = kind;
    this._clearJob(s);
  }

  /** A rider taking up other work hands the mount back to the headquarters. */
  _dismount(s) {
    if (!s.mount) return;
    for (const [good, n] of Object.entries(MOUNT_PARTS[s.mount])) add(this.hq(s.player).stockOut, good, n);
    s.mount = '';
  }

  _sendWorkerOut(b) {
    const found = this._findWorkTarget(b);
    b.empty = !found && ['tree', 'rock', 'game', 'fish'].includes(b.def.resource);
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
      // Ripe fields first, then empty ground to sow, then wild fruit; bushes are dug up last.
      const rank = (i) => (m.fields[i] === 2 ? 0 : m.ripe[i] ? 2 : m.plants[i] ? 3 : 1);
      candidates.sort((p, q) => rank(p) - rank(q) || this.dist2(p, b.cell) - this.dist2(q, b.cell));
    } else if (b.kind === 'plant') {
      // Spread new trees around rather than always next to the door.
      for (let k = candidates.length - 1; k > 0; k--) {
        const j = this.rng.int(0, k);
        [candidates[k], candidates[j]] = [candidates[j], candidates[k]];
      }
      // and leave wild food standing while there is other ground
      candidates.sort((p, q) => !!m.plants[p] - !!m.plants[q]);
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
    // only hunters and foragers go out past the border
    const roams = b.def.resource === 'game' || b.def.resource === 'fruit';
    if (!roams && this.territory.ownerAt(i % this.map.width, (i / this.map.width) | 0) !== b.player) return false;
    if (b.def.resource === 'tree') return this.map.trees[i] > 0 && !this.saplings.has(i);
    if (b.def.resource === 'rock') return this.map.rocks[i] > 0;
    if (b.def.resource === 'fruit') return this.map.ripe[i] > 0;
    if (b.def.resource === 'game') return this.map.game[i] > 0 && this.map.isClear(i);
    if (b.def.resource === 'fish') return this.map.isClear(i) && this.map.nextToFish(i % this.map.width, (i / this.map.width) | 0);
    if (b.kind === 'farm') return this._isFarmTarget(b, i);
    if (b.kind === 'plant') return this.map.isClear(i) && !this.map.nearSeam(i % this.map.width, (i / this.map.width) | 0) && this.wear.level(i) < FAINT && this.dist2(i, b.cell) >= 4 && !this._nextToBuilding(i);
    return false;
  }

  _isFarmTarget(b, i) {
    const m = this.map;
    if (m.fields[i] === 2 || m.ripe[i]) return true;
    if (m.fields[i] === 1 || !m.isClear(i) || m.deposits[i - m.width - 1] || this.wear.level(i) >= FAINT || this.dist2(i, b.cell) < 4 || this._nextToBuilding(i)) return false;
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
        s.advance(this.wear, this.map.ford, hasTech(this, s.player, 'roads'));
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
        case S.TO_MOUNT:
          this._mount(s);
          break;
        case S.ATTACKING:
          arrive(this, s);
          break;
        case S.GOING_HOME:
          retire(this, s, true);
          break;
        case S.TO_POST:
          returnToPost(this, s);
          break;
        case S.TO_WORKPLACE:
          s.state = S.INSIDE;
          this.buildings[s.home].workerInside = true;
          break;
        case S.TO_RESOURCE: {
          s.state = S.WORKING;
          const home = this.buildings[s.home];
          const { def, targetCell } = home;
          const picking = def.pickTicks && this.map.ripe[targetCell];
          s.timer = this.workTime(s, ((picking ? def.pickTicks : def.workTicks) || 30) * home.speed);
          break;
        }
        case S.WORKING:
          s.timer--;
          if (s.timer <= 0) this._finishWork(s);
          break;
        case S.RETURNING: {
          const b = this.buildings[s.home];
          if (s.carrying) {
            // a yield is for the building's own good: a farmer's fruit comes one at a time
            this._produce(b, s.carrying, (s.carrying === b.def.output && b.def.yield) || 1);
            s.carrying = '';
          }
          s.state = S.INSIDE;
          b.workerInside = true;
          b.cooldown = Math.round((b.def.restTicks || 10) * b.speed);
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
    const p = this.paths.find(s.cell, dst.door);
    if (p === null) {
      const hq = this.hq(s.player);
      const stuck = dst !== hq && this.paths.find(hq.door, dst.door) === null ? dst : src;
      if (stuck !== hq) stuck.cutOff = this.tick + CUT_OFF_TICKS;
    }
    const load = [];
    for (const good of s.jobGoods) {
      add(src.reservedOut, good, -1);
      if (p !== null && cnt(src.stockOut, good) > 0) {
        add(src.stockOut, good, -1);
        load.push(good);
      } else add(dst.incoming, good, -1);
    }
    if (load.length === 0) {
      this._clearJob(s);
      return;
    }
    s.jobGoods = load;
    s.state = S.TO_DROP;
    s.setPath(p);
  }

  _drop(s) {
    const dst = this.buildings[s.jobTo];
    for (const good of s.jobGoods) {
      add(dst.incoming, good, -1);
      if (!dst.constructed) add(dst.delivered, good, 1);
      else if (dst.isStorage) add(dst.stockOut, good, 1);
      else add(dst.stockIn, good, 1);
    }
    this._clearJob(s);
  }

  _clearJob(s) {
    s.jobFrom = -1;
    s.jobTo = -1;
    s.jobGoods = [];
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
    } else if (this._pickFruit(cell)) {
      s.carrying = 'fruit';
    } else if (m.isClear(cell) && !this.occupancy.has(cell)) {
      this._clearPlants(cell);
      m.fields[cell] = 1;
      this.wear.clear(cell);
      // crops near water ripen sooner
      this.fieldTimers.set(cell, m.watered(cell) ? Math.round(b.def.growTicks * WATERED_GROWTH) : b.def.growTicks);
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
    if (b.def.resource === 'fruit' && this._pickFruit(target)) s.carrying = b.def.output;
    if (b.kind === 'farm') this._tendField(s, b, target);
    if (b.kind === 'plant' && this.map.isClear(target) && !this.occupancy.has(target)) {
      this._clearPlants(target);
      this.map.plantTree(target);
      this.saplings.set(target, SAPLING_TICKS);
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
