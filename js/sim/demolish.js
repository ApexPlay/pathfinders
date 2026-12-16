// Demolishing your own buildings.
//
// A finished building gives back 70% of its materials and of the goods inside
// it (each good rounded down); a construction site gives back everything that
// was delivered. Tools, soldiers and archers always come back in full. Losing a guard
// tower shrinks your land, and buildings that lose it go too, with no refund.
import { needsTool, goodName, troopOf, staysAtHq } from '../data.js';
import { add } from './building.js';
import { S } from './settler.js';
import { GRASS } from './map.js';
import { Territory } from './territory.js';

export const REFUND_PERCENT = 70;
const refund = (n) => Math.floor((n * REFUND_PERCENT) / 100);

/** Returns '' when you may demolish building `id`, otherwise the reason you can't. */
export function canDemolish(world, id, player = 1) {
  const b = world.buildings[id];
  if (!b || b.demolished || b.razed) return 'Nothing to demolish there';
  if (world.result) return 'The game is over';
  if (b.player !== player) return world.foes(b.player, player) ? "You can't demolish an enemy building" : "You can't demolish your ally's building";
  if (b.id === world.hqIds[player]) return "You can't demolish your headquarters";
  const underAttack = world.settlers.some((s) => !s.retired && s.player !== b.player && (s.state === S.FIGHTING || s.state === S.SHOOTING || s.state === S.SKIRMISH) && s.target === b.id);
  if (underAttack) return "You can't demolish a building under attack";
  return '';
}

/** Who would own each cell if the buildings in `gone` were not there. */
function territoryWithout(world, gone) {
  const t = new Territory(world.territory.width, world.territory.height);
  for (const b of claimOrder(world.buildings)) {
    if (gone.has(b.id) || !claimsLand(b)) continue;
    t.claim(b.x, b.y, b.def.territory, b.player);
  }
  return t;
}

export const claimsLand = (b) => !b.demolished && b.constructed && !!b.def.territory && (b.kind !== 'military' || b.claimed);

/** Buildings in the order they claimed their land: where two reach the same cell, the first keeps it. */
export const claimOrder = (buildings) => [...buildings].sort((a, b) => a.claimSeq - b.claimSeq || a.id - b.id);

/** Your other buildings that would be left outside your land if `id` were demolished. */
export function doomedBy(world, id) {
  const first = world.buildings[id];
  if (!first || !claimsLand(first)) return [];
  const owner = first.player;
  const before = territoryWithout(world, new Set());
  const gone = new Set([id]);
  const doomed = [];
  // a lost building may itself have held land, so look again until nothing new falls
  for (let again = true; again;) {
    again = false;
    const after = territoryWithout(world, gone);
    for (const b of world.buildings) {
      if (b.demolished || b.player !== owner || b.id === world.hqIds[owner] || gone.has(b.id)) continue;
      // the cells that had to be yours to build it (a mine only needs its door)
      const cells = b.def.onMountain ? [[b.x + 1, b.y + 1]] : [[b.x, b.y], [b.x + 1, b.y + 1]];
      const lost = cells.some(([x, y]) => world.territory.ownerAt(x, y) === owner
        && before.ownerAt(x, y) === owner && after.ownerAt(x, y) !== owner);
      if (!lost) continue;
      gone.add(b.id);
      doomed.push(b);
      again = true;
    }
  }
  return doomed;
}

/** What demolishing `b` itself gives back, as { good: amount }. */
export function refundFor(world, b) {
  const back = {};
  const give = (good, n) => { if (n > 0) add(back, good, n); };
  if (!b.constructed) {
    for (const good in b.delivered) give(good, b.delivered[good]);
    return back;
  }
  for (const good in b.cost) give(good, refund(b.cost[good]));
  const inside = { ...b.stockIn };
  for (const good in b.stockOut) add(inside, good, b.stockOut[good]);
  for (const good in inside) give(good, staysAtHq(good) ? inside[good] : refund(inside[good]));
  const s = b.workerId >= 0 ? world.settlers[b.workerId] : null;
  if (s && s.carrying) give(s.carrying, 1);
  if (troopOf(b.def)) {
    // manned: the garrison walks out. Not yet: the soldier or archer on the way there.
    // (Soldiers out on a sortie walk back to the headquarters by themselves.)
    give(troopOf(b.def), b.claimed ? b.garrison.length : (s ? 1 : 0));
  } else if (s && needsTool(b.def)) {
    give(s.tool, 1);
  }
  return back;
}

/** Player command. Returns '' on success, otherwise the reason it can't be done. */
export function demolish(world, id, player = 1) {
  const err = canDemolish(world, id, player);
  if (err) return err;
  const b = world.buildings[id];
  const doomed = doomedBy(world, id);
  const back = refundFor(world, b);
  const hq = world.hq(player);
  for (const good in back) add(hq.stockOut, good, back[good]);
  for (const gone of [b, ...doomed]) remove(world, gone);
  world.recomputeTerritory();

  const list = Object.entries(back).map(([g, n]) => `+${n} ${goodName(g).toLowerCase()}`).join(', ');
  let text = `${b.name} demolished${list ? `: ${list}` : ''}`;
  if (doomed.length) text += `. ${doomed.length} building${doomed.length > 1 ? 's' : ''} lost with it`;
  world.say(player, text);
  return '';
}

/** Removes the fields round a farm that is going, except those another farm still works. */
function clearFields(world, farm) {
  const m = world.map;
  const within = (f, x, y) => (x - f.x) ** 2 + (y - f.y) ** 2 <= f.def.radius ** 2;
  const others = world.buildings.filter((f) => f !== farm && f.kind === 'farm' && !f.demolished && !f.razed);
  for (let i = 0; i < m.fields.length; i++) {
    const x = i % m.width;
    const y = (i / m.width) | 0;
    if (!m.fields[i] || !within(farm, x, y) || others.some((f) => within(f, x, y))) continue;
    m.fields[i] = 0;
    world.fieldTimers.delete(i);
  }
  m.version++;
}

/** Takes a building out of the game. It keeps its slot, since ids are array positions. */
export function remove(world, b) {
  cancelDeliveries(world, b);
  releaseWorker(world, b);
  if (b.kind === 'farm') clearFields(world, b);
  b.demolished = true;
  b.constructed = false;
  b.claimed = false;
  b.noTool = false;
  b.garrison = [];
  b.delivered = {};
  b.incoming = {};
  b.stockIn = {};
  b.stockOut = {};
  b.reservedOut = {};
  for (const cell of [b.cell, b.door]) if (world.occupancy.get(cell) === b.id) world.occupancy.delete(cell);
  world.paths.setBlocked(b.cell, world.map.terrain[b.cell] !== GRASS);
  world.dust.push({ x: b.x, y: b.y });
  world.buildingsVersion++;
}

export function cancelDeliveries(world, b) {
  for (const s of world.settlers) {
    if (s.retired || (s.state !== S.TO_PICKUP && s.state !== S.TO_DROP)) continue;
    const fromHere = s.jobFrom === b.id && s.state === S.TO_PICKUP; // once picked up, it carries on
    const toHere = s.jobTo === b.id;
    if (!fromHere && !toHere) continue;
    if (s.state === S.TO_PICKUP) {
      for (const good of s.jobGoods) {
        add(world.buildings[s.jobFrom].reservedOut, good, -1);
        add(world.buildings[s.jobTo].incoming, good, -1);
      }
    } else {
      for (const good of s.jobGoods) {
        add(world.hq(s.player).stockOut, good, 1);
        add(b.incoming, good, -1);
      }
    }
    s.setPath([]);
    world._clearJob(s);
  }
}

/** The building's worker hands their tool back to the headquarters. */
export function returnTool(world, b) {
  const s = b.workerId >= 0 ? world.settlers[b.workerId] : null;
  if (s && s.tool) { add(world.hq(b.player).stockOut, s.tool, 1); s.tool = ''; }
}

/** What the building's worker is bringing home goes to the headquarters instead. */
export function returnCarried(world, b) {
  const s = b.workerId >= 0 ? world.settlers[b.workerId] : null;
  if (s && s.carrying) add(world.hq(b.player).stockOut, s.carrying, s.carrying === b.def.output ? b.def.yield || 1 : 1);
}

/** The building's worker goes back to being a carrier, where they stand. */
export function releaseWorker(world, b) {
  if (b.workerId >= 0) {
    const s = world.settlers[b.workerId];
    if (world.reserved.get(b.targetCell) === b.id) world.reserved.delete(b.targetCell);
    s.role = 'carrier';
    s.home = -1;
    s.carrying = '';
    s.timer = 0;
    s.state = S.IDLE;
    s.setPath([]);
  }
  b.workerId = -1;
  b.workerInside = false;
}
