// Soldiers, the enemy stronghold, attacks and raids.
//
// The enemy is a small settlement placed on the far side of the island: a
// stronghold and two guard towers, each with defenders. Its soldier pool grows
// over time and it sends raids against your towers. You train soldiers
// (weaponsmith -> swords, barracks -> soldiers) and send them to capture its
// buildings. Capturing the stronghold wins the game; losing your headquarters
// loses it. Fights are decided by deterministic dice, so saves still replay.
import { S } from './settler.js';
import { add, cnt } from './building.js';
import { FIRST_BUILD, stockEnemy } from './enemy.js';
import { remove } from './demolish.js';

export const DEFENDER_HP = 4;
export const ATTACKER_HP = 3;
export const GOLD_HP = 2;    // what a paid soldier has on top, attacking or defending
const ROUND_TICKS = 5;      // fights advance every 5 ticks (half a second)
const HIT_CHANCE = 0.5;
export const MILITIA = 3;   // the headquarters always has a few militia
const FIRST_RAID = 7200;    // 12 minutes in
const RAID_EVERY = 2400;    // then every 4 minutes
const RAID_RESERVE = 1;     // soldiers the enemy keeps home for its towers

export function placeEnemy(world) {
  const m = world.map;
  const W = m.width;
  const home = world.hq();
  const cands = [];
  for (let y = 4; y < m.height - 4; y++) {
    for (let x = 4; x < W - 4; x++) {
      const i = m.idx(x, y);
      if (!m.isGrass(x, y) || !m.isGrass(x + 1, y + 1)) continue;
      const d = world.dist2(i, home.cell);
      if (d >= 16 * 16) cands.push([d, i]);
    }
  }
  cands.sort((a, b) => b[0] - a[0]);
  let base = -1;
  for (let k = 0; k < Math.min(cands.length, 60); k++) {
    const i = cands[k][1];
    if (world.paths.find(home.door, i + W + 1) !== null) { base = i; break; }
  }
  if (base < 0) return;
  clearArea(m, base, 3);
  m.prepareStart(base, world.rng); // wood and stone close by, as you have
  const hq = world._addBuilding('stronghold', base);
  setup(hq, 2, new Array(8).fill(DEFENDER_HP));
  world.hqIds[2] = hq.id;
  // two towers toward the player, within sight of the stronghold
  const bx = base % W;
  const by = (base / W) | 0;
  const spots = [];
  for (let dy = -8; dy <= 8; dy++) {
    for (let dx = -8; dx <= 8; dx++) {
      const x = bx + dx;
      const y = by + dy;
      const d = dx * dx + dy * dy;
      if (d < 16 || d > 64 || !m.isGrass(x, y) || !m.isGrass(x + 1, y + 1)) continue;
      const i = m.idx(x, y);
      if (world.occupancy.has(i) || world.occupancy.has(i + W + 1)) continue;
      spots.push([world.dist2(i, home.cell), i]);
    }
  }
  spots.sort((a, b) => a[0] - b[0]);
  const towers = [];
  for (const [, i] of spots) {
    if (towers.length >= 2) break;
    if (towers.some((t) => world.dist2(t, i) < 25)) continue;
    if (world.paths.find(home.door, i + W + 1) === null) continue;
    clearArea(m, i, 1);
    const t = world._addBuilding('guard_tower', i);
    setup(t, 2, [DEFENDER_HP, DEFENDER_HP, DEFENDER_HP]);
    t.claimed = true;
    t.initial = true;
    towers.push(i);
  }
  m.version++;
  world.enemy = { hqId: hq.id, raids: 0, nextRaid: FIRST_RAID, nextBuild: FIRST_BUILD };
  world.recomputeTerritory();
  stockEnemy(world);
}

function setup(b, player, garrison) {
  b.player = player;
  b.constructed = true;
  b.workerId = -2;
  b.workerInside = true;
  b.garrison = garrison;
}

function clearArea(m, cell, r) {
  const x0 = cell % m.width;
  const y0 = (cell / m.width) | 0;
  for (let dy = -r; dy <= r + 1; dy++) {
    for (let dx = -r; dx <= r + 1; dx++) {
      if (!m.isGrass(x0 + dx, y0 + dy)) continue;
      const i = m.idx(x0 + dx, y0 + dy);
      m.trees[i] = 0;
      m.rocks[i] = 0;
      m.fields[i] = 0;
    }
  }
}

export function updateMilitary(world) {
  const e = world.enemy;
  if (!e) return;
  if (!world.result && world.tick >= e.nextRaid) launchRaid(world);
  if (world.tick % ROUND_TICKS === 0) runFights(world);
}

// --- Sending soldiers ---------------------------------------------------------------
function spawnSoldier(world, player, from, target) {
  const s = world._spawn(from.door);
  s.role = 'soldier';
  s.player = player;
  s.hp = ATTACKER_HP;
  s.target = target.id;
  const p = world.paths.find(s.cell, target.door);
  if (p === null) return null;
  s.state = S.ATTACKING;
  s.setPath(p);
  return s;
}

function launchRaid(world) {
  const e = world.enemy;
  const from = world.buildings[e.hqId];
  const size = Math.min(from.availableOut('soldier') - RAID_RESERVE, 2 + e.raids);
  if (size < 2) { e.nextRaid = world.tick + 600; return; }
  let target = world.hq();
  let bestD = Infinity;
  for (const b of world.buildings) {
    if (b.player !== 1 || b.kind !== 'military' || !b.claimed) continue;
    const d = world.dist2(b.cell, from.cell);
    if (d < bestD) { bestD = d; target = b; }
  }
  let sent = 0;
  for (let k = 0; k < size; k++) {
    const s = spawnSoldier(world, 2, from, target);
    if (s) sent++;
    else { world.settlers[world.settlers.length - 1].retired = true; }
  }
  e.nextRaid = world.tick + RAID_EVERY;
  if (sent === 0) return;
  add(from.stockOut, 'soldier', -sent);
  e.raids++;
  world.stats.raids = (world.stats.raids || 0) + 1;
  world.messages.push(`Enemy soldiers are marching on your ${target.name}!`);
}

/** Pays one of your soldiers a piece of gold if there is any; returns the extra hit points it buys. */
function pay(world) {
  const src = world.sourceOf('gold');
  if (!src) return 0;
  add(src.stockOut, 'gold', -1);
  return GOLD_HP;
}

/** Player command: send up to `count` soldiers from the headquarters to attack `targetId`. */
export function attack(world, targetId, count) {
  const t = world.buildings[targetId];
  if (!t || t.player !== 2 || !t.constructed || world.result) return 'Nothing to attack there';
  const hq = world.hq();
  const n = Math.min(count, hq.availableOut('soldier'));
  if (n <= 0) return 'No soldiers in the headquarters. Build a Barracks.';
  let sent = 0;
  for (let k = 0; k < n; k++) {
    const s = spawnSoldier(world, 1, hq, t);
    if (s) { sent++; s.hp += pay(world); }
    else { world.settlers[world.settlers.length - 1].retired = true; }
  }
  if (sent === 0) return "Your soldiers can't reach it";
  add(hq.stockOut, 'soldier', -sent);
  world.messages.push(`${sent} soldier${sent > 1 ? 's' : ''} sent to attack the ${t.name}`);
  return '';
}

/** Player command: move one soldier from the headquarters into a tower. */
export function reinforce(world, id) {
  const b = world.buildings[id];
  const hq = world.hq();
  if (!b || b.player !== 1 || b.kind !== 'military' || !b.claimed) return 'Only manned towers can be reinforced';
  if (b.garrison.length >= b.def.capacity) return 'The tower is full';
  if (hq.availableOut('soldier') <= 0) return 'No soldiers in the headquarters';
  add(hq.stockOut, 'soldier', -1);
  b.garrison.push(DEFENDER_HP + pay(world));
  return '';
}

// --- Arriving, fighting, going home -------------------------------------------------
export function arrive(world, s) {
  const b = world.buildings[s.target];
  if (!b || b.razed || b.demolished || b.player === s.player || world.result) goHome(world, s);
  else s.state = S.FIGHTING;
}

export function goHome(world, s) {
  const home = world.hq(s.player);
  const p = world.paths.find(s.cell, home.door);
  s.state = S.GOING_HOME;
  if (p === null) { retire(world, s, true); return; }
  s.setPath(p);
}

/** A soldier reaches home (or has nowhere to go): back into the pool. */
export function retire(world, s, survived) {
  s.retired = true;
  s.state = S.INSIDE;
  s.path = [];
  s.pathPos = 0;
  if (!survived) return;
  add(world.hq(s.player).stockOut, 'soldier', 1);
}

function defendersOf(world, b) {
  const defs = b.garrison.map((hp) => ({ hp, pool: false }));
  // Your spare soldiers rush to defend your headquarters. The enemy's are its raiding
  // army and do not: otherwise its stronghold would grow too strong to ever take.
  if (b.id === world.hqId) {
    const pool = cnt(b.stockOut, 'soldier');
    for (let k = 0; k < pool; k++) defs.push({ hp: DEFENDER_HP, pool: true });
  }
  return defs;
}

function writeBack(world, b, defs) {
  b.garrison = defs.filter((d) => !d.pool && d.hp > 0).map((d) => d.hp);
  if (b.id === world.hqId) b.stockOut.soldier = defs.filter((d) => d.pool && d.hp > 0).length;
}

function runFights(world) {
  const groups = new Map();
  for (const s of world.settlers) {
    if (s.state !== S.FIGHTING || s.retired) continue;
    if (!groups.has(s.target)) groups.set(s.target, []);
    groups.get(s.target).push(s);
  }
  for (const [targetId, att] of groups) {
    const b = world.buildings[targetId];
    if (b.razed || b.demolished) { for (const a of att) goHome(world, a); continue; }
    const defs = defendersOf(world, b);
    const n = Math.min(att.length, defs.length);
    for (let i = 0; i < n; i++) {
      if (world.rng.next() < HIT_CHANCE) defs[i].hp--;
      if (defs[i].hp > 0 && world.rng.next() < HIT_CHANCE) att[i].hp--;
    }
    for (const a of att) if (a.hp <= 0) { a.retired = true; a.state = S.INSIDE; a.path = []; a.pathPos = 0; }
    const lost = defs.filter((d) => d.hp <= 0).length;
    writeBack(world, b, defs);
    if (lost > 0) world.stats[att[0].player === 1 ? 'enemyKilled' : 'yourKilled'] = (world.stats[att[0].player === 1 ? 'enemyKilled' : 'yourKilled'] || 0) + lost;
    const alive = att.filter((a) => !a.retired);
    if (defs.every((d) => d.hp <= 0) && alive.length > 0) capture(world, b, alive);
  }
}

function capture(world, b, winners) {
  const player = winners[0].player;
  const name = b.name;
  if (b.id === world.hqId) {
    // the enemy took your headquarters
    world.result = 'lost';
    world.messages.push('Your headquarters has fallen. Defeat!');
    for (const w of winners) retire(world, w, false);
    return;
  }
  if (b.typeId === 'stronghold') {
    b.player = player;
    world.result = player === 1 ? 'won' : 'lost';
    world.messages.push(player === 1 ? 'You captured the enemy stronghold. Victory!' : 'The enemy took their stronghold back.');
    for (const w of winners) retire(world, w, false);
    world.recomputeTerritory();
    return;
  }
  // an ordinary building is destroyed, not taken over
  if (b.kind !== 'military') {
    remove(world, b);
    b.razed = true;
    world.recomputeTerritory();
    for (const w of winners) goHome(world, w);
    world.messages.push(`You destroyed the enemy ${name}`);
    return;
  }
  // a tower: the winners move in (up to its capacity), the rest go home
  if (b.workerId >= 0) { world.settlers[b.workerId].retired = true; }
  b.constructed = true;
  b.workerId = -2;
  b.player = player;
  b.claimed = true;
  b.garrison = [];
  winners.forEach((w, k) => {
    if (k < b.def.capacity) { b.garrison.push(Math.max(1, w.hp)); retire(world, w, false); }
    else goHome(world, w);
  });
  world.recomputeTerritory();
  world.stats.captured = (world.stats.captured || 0) + 1;
  world.messages.push(player === 1 ? `You captured the ${name}! Your land grows.` : `The enemy captured your ${name}!`);
}
