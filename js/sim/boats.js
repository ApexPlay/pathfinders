// Boats. A Shipyard, built on the coast of the open sea, turns planks into boats, which wait
// at the headquarters like horses do. A boat is then put to one of two uses:
//
//  - fishing: it sails from the yard to a shoal out at sea, fishes, and brings the catch back
//    to the yard, again and again. Open-sea shoals (map.fish = 2) lie far from any shore, so
//    only a boat can reach them.
//  - raiding: each boat carries one archer, who sails to within bowshot of an enemy building
//    on the coast and shoots it from the water, as an archer on land would. When the target
//    falls or the archers have had enough they sail home, and the boat is kept. Only a boat
//    whose archer is killed is lost. Archers cannot take a building: only soldiers on foot can.
//
// Everything here is deterministic: no clock and no Math.random.
import { WATER } from './map.js';
import { add } from './building.js';
import { S } from './settler.js';
import { Pathfinder } from './pathfinding.js';

export const FISH_TICKS = 70;       // a boat spends this long at a shoal
export const CATCH = 3;             // fish a boat brings home from each trip
export const BOAT_STEP = 16;        // progress per tick: a boat sails as fast as a walker, a little faster
export const MAX_AT_SEA = 6;        // fishing boats a player can have out at once
export const BOATS_PER_RAID = 4;    // archers (and boats) one sea attack takes
export const SHOAL_MIN_DEPTH = 3;   // an open-sea shoal is at least this many cells from land
const SHOAL_CHANCE = 0.05;          // of the cells that deep, this many have a shoal
export const MIN_SEA = 150;         // water joined to the map's edge counts as open sea if there are this many cells of it
const SEA_BOW = 4;                  // the same bowshot as archers on land (military.js BOW_RANGE)

/**
 * The cells of the open sea: water joined to the edge of the map, not a lake or a river.
 * Boats sail on these only, and a Shipyard has to touch one.
 */
export function openSea(map) {
  const W = map.width;
  const sea = new Uint8Array(map.terrain.length);
  const seen = new Uint8Array(map.terrain.length);
  const flood = (first) => {
    const part = [first];
    seen[first] = 1;
    for (let q = 0; q < part.length; q++) {
      const i = part[q];
      const x = i % W;
      const y = (i / W) | 0;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < map.height - 1 ? i + W : -1]) {
        if (j < 0 || seen[j] || map.terrain[j] !== WATER || map.river[j]) continue;
        seen[j] = 1;
        part.push(j);
      }
    }
    return part;
  };
  const edge = [];
  for (let x = 0; x < W; x++) edge.push(x, (map.height - 1) * W + x);
  for (let y = 0; y < map.height; y++) edge.push(y * W, y * W + W - 1);
  for (const i of edge) {
    if (seen[i] || map.terrain[i] !== WATER || map.river[i]) continue;
    const part = flood(i);
    // a small pocket of water along the edge is no sea to sail on
    if (part.length >= MIN_SEA) for (const j of part) sea[j] = 1;
  }
  return sea;
}

/** The pathfinder boats use: open sea is open, everything else is blocked. */
export function seaPathfinder(world) {
  const p = new Pathfinder(world.map, world.wear, world.sea);
  return p;
}

/** Puts shoals in the open sea, far from any shore. They are what fishing boats go for. */
export function placeSeaFish(map, sea, chance) {
  const W = map.width;
  // how far each water cell is from land, by a sweep outwards
  const depth = new Uint8Array(map.terrain.length).fill(255);
  const queue = [];
  for (let i = 0; i < depth.length; i++) if (map.terrain[i] !== WATER) { depth[i] = 0; queue.push(i); }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const x = i % W;
    const y = (i / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!map.inBounds(x + dx, y + dy)) continue;
      const j = map.idx(x + dx, y + dy);
      if (depth[j] > depth[i] + 1) { depth[j] = depth[i] + 1; queue.push(j); }
    }
  }
  let n = 0;
  for (let i = 0; i < depth.length; i++) {
    if (!sea[i] || depth[i] < SHOAL_MIN_DEPTH || map.fish[i]) continue;
    if (chance(i) < SHOAL_CHANCE) { map.fish[i] = 2; n++; }
  }
  return n;
}

/** An open-sea water cell beside a yard at (x, y) or its doorway: where its boats put in. -1 if there is none. */
export function dockAt(world, x, y) {
  const m = world.map;
  for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 2], [2, 1], [-1, 1], [1, -1]]) {
    if (m.inBounds(x + dx, y + dy) && world.sea[m.idx(x + dx, y + dy)]) return m.idx(x + dx, y + dy);
  }
  return -1;
}

export const dockOf = (world, yard) => dockAt(world, yard.x, yard.y);

const yardsOf = (world, player) => world.buildings.filter((b) => b.typeId === 'shipyard' && b.player === player && b.constructed && !b.demolished && !b.razed);

/** Player command: send one of the boats from the headquarters out fishing from a yard of yours. */
export function sendFishingBoat(world, yardId, player) {
  const yard = world.buildings[yardId];
  if (!yard || yard.typeId !== 'shipyard' || yard.player !== player || !yard.constructed || yard.demolished) return 'Boats fish from a finished Shipyard';
  const hq = world.hq(player);
  if (hq.availableOut('boat') <= 0) return 'No boat is ready. A Shipyard builds them from planks';
  if (world.fleet.filter((f) => f.player === player).length >= MAX_AT_SEA) return `You can have ${MAX_AT_SEA} boats fishing at once`;
  const dock = dockOf(world, yard);
  if (dock < 0) return 'That Shipyard has no open sea to sail on';
  const shoal = nearestShoal(world, dock);
  if (shoal < 0) return 'There are no fish out at sea to find';
  add(hq.stockOut, 'boat', -1);
  world.fleet.push({ id: world.fleetSeq++, player, yard: yard.id, dock, cell: dock, prev: dock, path: [], pos: 0, state: 'out', timer: 0, shoal, ticks: 0, catch: 0 });
  sail(world, world.fleet[world.fleet.length - 1], shoal);
  world.say(player, 'A boat sets out to fish');
  return '';
}

function nearestShoal(world, from) {
  const m = world.map;
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < m.fish.length; i++) {
    if (m.fish[i] !== 2) continue;
    const d = world.dist2(from, i);
    if (d < bestD && world.seaPaths.find(from, i) !== null) { best = i; bestD = d; }
  }
  return best;
}

function sail(world, f, to) {
  const p = world.seaPaths.find(f.cell, to);
  f.path = p || [];
  f.pos = 0;
}

/** Called every tick: the fishing boats come and go. */
export function updateBoats(world) {
  for (const f of world.fleet) {
    if (++f.ticks % 2 !== 0 && f.path.length > f.pos) continue; // a boat takes a cell every other tick
    if (f.pos < f.path.length) { f.prev = f.cell; f.cell = f.path[f.pos++]; continue; }
    f.prev = f.cell;
    if (f.state === 'out') { f.state = 'fishing'; f.timer = FISH_TICKS; }
    else if (f.state === 'fishing') {
      if (--f.timer > 0) continue;
      f.catch = CATCH;
      f.state = 'back';
      sail(world, f, f.dock);
    } else if (f.state === 'back') {
      const yard = world.buildings[f.yard];
      if (yard && !yard.demolished && !yard.razed) {
        world._produce(yard, 'fish', f.catch);
      }
      f.catch = 0;
      f.state = 'out';
      sail(world, f, f.shoal);
    }
  }
  // a yard that has gone takes its boats with it
  if (world.fleet.some((f) => !yardOk(world, f))) {
    for (const f of world.fleet.filter((g) => !yardOk(world, g))) add(world.hq(f.player).stockOut, 'boat', 1);
    world.fleet = world.fleet.filter((f) => yardOk(world, f));
  }
}

function yardOk(world, f) {
  const y = world.buildings[f.yard];
  return !!y && !y.demolished && !y.razed && y.player === f.player;
}

/**
 * Player command: send boats with an archer each against an enemy building on the coast.
 * `wanted` is how many. Returns '' on success, else why not.
 */
export function seaAttack(world, targetId, wanted, player) {
  const t = world.buildings[targetId];
  if (!t || !world.foes(t.player, player) || !t.constructed || world.result) return 'Nothing to attack there';
  const hq = world.hq(player);
  const yard = yardsOf(world, player).find((y) => dockOf(world, y) >= 0);
  if (!yard) return 'Attacking by sea needs a finished Shipyard on the open sea';
  const n = Math.max(0, Math.min(Math.floor(wanted) || 0, BOATS_PER_RAID, hq.availableOut('boat'), hq.availableOut('archer')));
  if (n === 0) return hq.availableOut('boat') === 0 ? 'No boat is ready. A Shipyard builds them from planks' : 'No archers to send. Train them in an Archery Range';
  const dock = dockOf(world, yard);
  const shore = shootingSpots(world, t, dock);
  if (shore.length === 0) return 'Boats cannot get within bowshot of that. It is not on the coast of the open sea';
  const out = [];
  for (let k = 0; k < n; k++) {
    const spot = shore[k % shore.length];
    const s = world._spawn(dock, player);
    s.role = 'archer';
    s.hp = 2;
    s.target = t.id;
    s.state = S.ATTACKING;
    s.boat = true;
    s.dock = dock;
    s.setPath(spot.path.slice());
    add(hq.stockOut, 'archer', -1);
    add(hq.stockOut, 'boat', -1);
    out.push(s);
  }
  world.say(player, `${out.length} boat${out.length > 1 ? 's' : ''} sail${out.length > 1 ? '' : 's'} to attack the ${t.name}`);
  if (world.humans.includes(t.player)) world.say(t.player, `Enemy boats are sailing against your ${t.name}!`);
  return '';
}

/** Open-sea cells within bowshot of a building's door that a boat from `dock` can reach, nearest first. */
function shootingSpots(world, b, dock) {
  const m = world.map;
  const cx = b.door % m.width;
  const cy = (b.door / m.width) | 0;
  const spots = [];
  for (let dy = -SEA_BOW; dy <= SEA_BOW; dy++) {
    for (let dx = -SEA_BOW; dx <= SEA_BOW; dx++) {
      if (dx * dx + dy * dy > SEA_BOW * SEA_BOW || !m.inBounds(cx + dx, cy + dy)) continue;
      const i = m.idx(cx + dx, cy + dy);
      if (world.sea[i]) spots.push([dx * dx + dy * dy, i]);
    }
  }
  spots.sort((a, c) => a[0] - c[0] || a[1] - c[1]);
  const found = [];
  for (const [, i] of spots) {
    const path = world.seaPaths.find(dock, i);
    if (path !== null) found.push({ cell: i, path });
    if (found.length >= BOATS_PER_RAID) break;
  }
  return found;
}

/** A boat's archer going home by sea: the way back, or null if the sea is no longer open to it. */
export function sailHome(world, s) {
  return world.seaPaths.find(s.cell, s.dock);
}
