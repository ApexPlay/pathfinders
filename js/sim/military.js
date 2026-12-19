// Soldiers, the enemy stronghold, attacks and raids.
//
// The enemy is a small settlement placed on the far side of the island: a
// stronghold and two guard towers, each with defenders. Its soldier pool grows
// over time and it sends raids against your towers. You train soldiers
// (weaponsmith -> swords, barracks -> soldiers) and send them to capture its
// buildings. Capturing the stronghold wins the game; losing your headquarters
// loses it. Fights are decided by deterministic dice, so saves still replay.
//
// Attacks are made by soldiers and archers together. Each takes a horse if there is one
// to spare: from the headquarters, or from a carrier standing idle on one. Archers stop a
// few tiles short and shoot; only soldiers can take a tower or a headquarters.
//
// Defense: Watchtower archers shoot enemy soldiers in range, and a guard tower
// (yours or theirs) holding more than one soldier sends the rest out to meet
// enemies who come near.
import { S } from './settler.js';
import { add, cnt } from './building.js';
import { troopOf } from '../data.js';
import { FIRST_BUILD, FIRST_RAID_SPREAD, RAID_JITTER, stockEnemy, raidTarget, raidGap, levelOf } from './enemy.js';
import { sailHome } from './boats.js';
import { remove, cancelDeliveries, releaseWorker, returnTool, returnCarried } from './demolish.js';
import { tacticsHp } from './research.js';

export const DEFENDER_HP = 4;
export const ATTACKER_HP = 3;
export const ARMOR_HP = 2;   // what a piece of armor adds to a soldier sent out or put in a tower
export const GOLD_HP = 2;    // what a paid soldier has on top, attacking or defending
const ROUND_TICKS = 5;      // fights advance every 5 ticks (half a second)
const HIT_CHANCE = 0.5;
export const ARCHER_HP = 2;  // archers are weak up close
export const SHOOT_TICKS = 20;   // every archer looses an arrow this often, for 1 damage
export const BOW_RANGE = 4;      // how far an attacking archer shoots: less than a watchtower
export const MOUNT_HP = { soldier: 2, archer: 1 }; // what a horse adds (a mounted soldier is a knight)
const ATTACK_HP = { soldier: ATTACKER_HP, archer: ARCHER_HP };
export const SORTIE_RANGE = 5;   // an enemy this close to a guard tower brings its soldiers out
export const LEASH = 8;          // how far from their tower they will chase
export const MILITIA = 3;   // the headquarters always has a few militia
const RAID_RESERVE = 1;     // soldiers the enemy keeps home for its towers
const RAID_ARCHER_RESERVE = 1; // ... and archers

export function placeEnemy(world, ai = 2) {
  const m = world.map;
  const W = m.width;
  // as far as it can be from the nearest of the towns already placed
  const homes = world.players.filter((p) => p !== ai && world.hq(p)).map((p) => world.hq(p));
  const near = (i) => Math.min(...homes.map((h) => world.dist2(i, h.cell)));
  const cands = [];
  for (let y = 4; y < m.height - 4; y++) {
    for (let x = 4; x < W - 4; x++) {
      const i = m.idx(x, y);
      if (!m.isGrass(x, y) || !m.isGrass(x + 1, y + 1)) continue;
      const d = near(i);
      if (d >= 16 * 16) cands.push([d, i]);
    }
  }
  cands.sort((a, b) => b[0] - a[0]);
  let base = -1;
  for (let k = 0; k < cands.length; k++) {
    const i = cands[k][1];
    if (homes.every((h) => world.paths.find(h.door, i + W + 1) !== null)) { base = i; break; }
  }
  if (base < 0) {
    if (world.party) throw new Error('No room for so many on this island');
    return;
  }
  clearArea(m, base, 3);
  m.prepareStart(base, world.rng); // wood and stone close by, as you have
  const hq = world._addBuilding('stronghold', base);
  const level = levelOf(world);
  setup(hq, ai, new Array(level.guard).fill(DEFENDER_HP));
  world.hqIds[ai] = hq.id;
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
      spots.push([near(i), i]);
    }
  }
  spots.sort((a, b) => a[0] - b[0]);
  const towers = [];
  for (const [, i] of spots) {
    if (towers.length >= 2) break;
    if (towers.some((t) => world.dist2(t, i) < 25)) continue;
    if (homes.some((h) => world.paths.find(h.door, i + W + 1) === null)) continue;
    clearArea(m, i, 1);
    const t = world._addBuilding('guard_tower', i);
    setup(t, ai, [DEFENDER_HP, DEFENDER_HP, DEFENDER_HP]);
    t.claimed = true;
    t.initial = true;
    towers.push(i);
  }
  m.version++;
  const state = {
    hqId: hq.id, raids: 0, nextRaid: level.firstRaid + Math.floor(world.rng.next() * FIRST_RAID_SPREAD), nextBuild: FIRST_BUILD,
    wary: false, towers: 2, nextExpand: level.firstExpand, defenderHp: DEFENDER_HP, archerHp: ARCHER_HP,
  };
  world.enemies.set(ai, state);
  if (!world.enemy) world.enemy = state;
  world.recomputeTerritory();
  stockEnemy(world, ai);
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
  if (world.enemies.size === 0 && world.humans.length < 2) return;
  if (!world.result) for (const [ai, e] of world.enemies) if (!world.out[ai] && world.tick >= e.nextRaid) launchRaid(world, ai);
  if (world.tick % SHOOT_TICKS === 0) shoot(world);
  if (world.tick % ROUND_TICKS === 0 && !world.result) sendSorties(world);
  chase(world);
  if (world.tick % ROUND_TICKS === 0) {
    runSkirmishes(world);
    runFights(world);
  }
  archery(world);
  autoReinforce(world);
}

// --- Sending troops ---------------------------------------------------------------
/** Carriers standing idle on a horse, who will give it up to the army. */
const idleRiders = (world, player) => world.idleCarriers(player).filter((s) => s.mount === 'horse');

/** How many horses an army sent now could ride. */
export const spareHorses = (world, player) => world.hq(player).availableOut('horse') + idleRiders(world, player).length;

/** Takes one spare horse, those waiting at the headquarters first. False when there is none. */
function takeHorse(world, player) {
  const hq = world.hq(player);
  if (hq.availableOut('horse') > 0) { add(hq.stockOut, 'horse', -1); return true; }
  const rider = idleRiders(world, player)[0];
  if (!rider) return false;
  rider.mount = '';
  return true;
}

/** A horse sent out eats an apple (or else a bit of grain) from your stores. The computer's horses are always fed. */
function feedHorse(world, player) {
  if (!world.humans.includes(player)) return true;
  const src = world.sourceOf('fruit', player) || world.sourceOf('grain', player);
  if (!src) return false;
  add(src.stockOut, src.availableOut('fruit') > 0 ? 'fruit' : 'grain', -1);
  return true;
}

/**
 * Sends soldiers and archers from the headquarters against `target`, mounting as many as
 * there are horses for, soldiers first. Returns those who set out: none if there is no way.
 */
/** The extra hit points an upgraded Barracks (soldiers) or Archery Range (archers) gives each of that kind you send out. */
export function veteranHp(world, player, role) {
  let best = 0;
  for (const b of world.buildings) {
    if (b.player === player && b.constructed && !b.demolished && !b.razed && b.def.output === role) best = Math.max(best, b.veteran);
  }
  return best + tacticsHp(world, player);
}

function march(world, player, target, counts) {
  const hq = world.hq(player);
  const path = world.paths.find(hq.door, target.door);
  if (path === null) return [];
  const out = [];
  for (const role of ['soldier', 'archer']) {
    for (let k = 0; k < counts[role]; k++) {
      const s = world._spawn(hq.door, player);
      s.role = role;
      s.hp = ATTACK_HP[role] + veteranHp(world, player, role);
      s.target = target.id;
      s.state = S.ATTACKING;
      if (takeHorse(world, player)) {
        s.mount = 'horse';
        s.hp += feedHorse(world, player) ? MOUNT_HP[role] : Math.floor(MOUNT_HP[role] / 2); // a hungry horse tires early
      }
      s.setPath(path.slice());
      add(hq.stockOut, role, -1);
      out.push(s);
    }
  }
  return out;
}

function launchRaid(world, ai) {
  const e = world.enemies.get(ai);
  const from = world.buildings[e.hqId];
  const size = levelOf(world).raidSize + Math.floor(e.raids * (levelOf(world).raidGrowth ?? 1));
  // up to a third of a raid are archers, keeping one at home for its watchtowers
  const archers = Math.max(0, Math.min(from.availableOut('archer') - RAID_ARCHER_RESERVE, Math.floor(size / 3)));
  const soldiers = Math.min(from.availableOut('soldier') - RAID_RESERVE, size - archers);
  if (soldiers < 2) { e.nextRaid = world.tick + 600; return; }
  const target = raidTarget(world, ai);
  if (!target) { e.nextRaid = world.tick + 600; return; } // nobody left to raid
  if (march(world, ai, target, { soldier: soldiers, archer: archers }).length === 0) { e.nextRaid = world.tick + 600; return; }
  // the seeded generator, so a saved or shared game still replays the same raids
  e.nextRaid = world.tick + Math.round(raidGap(world, ai) * (1 - RAID_JITTER + 2 * RAID_JITTER * world.rng.next()));
  e.raids++;
  e.lastOn = target.player;
  world.stats.raids = (world.stats.raids || 0) + 1;
  world.say(target.player, `Enemy soldiers are marching on your ${target.name}!`);
  const ally = world.allyOf(target.player);
  if (ally && !world.out[ally]) {
    world.say(ally, `Enemy soldiers are marching on your ally's ${target.name}!`);
    world.helpCall = { to: ally, target: target.id, tick: world.tick }; // asks the ally whether to send help (see sendHelp)
  }
}

export const HELP_TICKS = 900; // how long the "send help?" question stays open

/** Is there an open call for help to this player? Returns it, or null. */
export function openHelpCall(world, player) {
  const c = world.helpCall;
  return c && c.to === player && world.tick - c.tick < HELP_TICKS ? c : null;
}

/**
 * Co-op: your spare soldiers and archers walk from your headquarters into your ally's threatened
 * tower (up to its room), or into your ally's headquarters when the target is not a tower.
 */
export function sendHelp(world, player) {
  const call = openHelpCall(world, player);
  if (!call) return 'Nobody is asking for help';
  const ally = world.allyOf(player);
  const hq = world.hq(player);
  const b = world.buildings[call.target];
  if (!ally || world.out[ally] || !b || b.player !== ally || b.demolished || b.razed) { world.helpCall = null; return 'Your ally no longer needs help there'; }
  let sent = 0;
  for (const troop of ['soldier', 'archer']) {
    const kind = troopOf(b.def);
    if (kind) {
      if (kind !== troop) continue;
      while (b.garrison.length + awayFrom(world, b) < b.capacity && hq.availableOut(troop) > 0) {
        add(hq.stockOut, troop, -1);
        b.garrison.push((troop === 'archer' ? ARCHER_HP : DEFENDER_HP) + pay(world, player) + dress(world, player, troop) + veteranHp(world, player, troop));
        sent++;
      }
    } else {
      const home = world.hq(ally);
      const n = Math.max(0, hq.availableOut(troop) - (troop === 'soldier' ? MILITIA : 0));
      if (n > 0) { add(hq.stockOut, troop, -n); add(home.stockOut, troop, n); sent += n; }
    }
  }
  if (!sent) return 'You have no spare soldiers to send';
  world.helpCall = null;
  world.say(player, `You sent ${sent} to help your ally`);
  world.say(ally, `Your ally sent ${sent} to help`);
  return '';
}

export const SPELL_HP = 2;      // extra hit points a spell gives
export const SPELL_SOLDIERS = 3; // soldiers one spell covers

/** The most hit points a defender in this building normally has. */
const fullHp = (b) => (troopOf(b.def) === 'archer' ? ARCHER_HP : DEFENDER_HP);

/** Your buildings with wounded defenders in them, within `radius` of `from`. */
export function woundedNear(world, from, radius) {
  return world.buildings.filter((b) => b.player === from.player && !b.demolished && b.constructed
    && b.garrison.some((hp) => hp < fullHp(b)) && world.dist2(b.door, from.door) <= radius * radius);
}

/** One healer's work: every wounded defender nearby gets a hit point back. Returns how many were mended. */
export function heal(world, healer) {
  let n = 0;
  for (const b of woundedNear(world, healer, healer.radius || 12)) {
    b.garrison = b.garrison.map((hp) => {
      if (hp >= fullHp(b)) return hp;
      n++;
      return hp + 1;
    });
  }
  return n;
}

/** Spells in your stores are spent on the soldiers just sent out: one spell shields three of them. */
function shield(world, player, soldiers) {
  for (let i = 0; i < soldiers.length; i += SPELL_SOLDIERS) {
    const src = world.sourceOf('spell', player);
    if (!src) return;
    add(src.stockOut, 'spell', -1);
    for (const s of soldiers.slice(i, i + SPELL_SOLDIERS)) s.hp += SPELL_HP;
  }
}

/** Pays one of your soldiers a piece of gold if there is any; returns the extra hit points it buys. */
function pay(world, player) {
  const src = world.sourceOf('gold', player);
  if (!src) return 0;
  add(src.stockOut, 'gold', -1);
  return GOLD_HP;
}

/** Puts one piece of armor on a soldier, if there is any in your stores; returns the extra hit points. */
function dress(world, player, troop) {
  if (troop !== 'soldier') return 0;
  const src = world.sourceOf('armor', player);
  if (!src) return 0;
  add(src.stockOut, 'armor', -1);
  return ARMOR_HP;
}

/** Player command: send up to this many soldiers and archers from the headquarters against `targetId`. */
export function attack(world, targetId, wanted, player = 1) {
  const t = world.buildings[targetId];
  if (!t || !world.foes(t.player, player) || !t.constructed || world.result) return 'Nothing to attack there';
  const hq = world.hq(player);
  // (a guest's order arrives over the wire, so take nothing on trust)
  const count = (role) => Math.max(0, Math.min(Math.floor(wanted[role]) || 0, hq.availableOut(role)));
  const counts = { soldier: count('soldier'), archer: count('archer') };
  if (counts.soldier + counts.archer === 0) return 'Nobody to send. Train soldiers in a Barracks or archers in an Archery Range.';
  const out = march(world, player, t, counts);
  if (out.length === 0) return "Your army can't reach it";
  for (const s of out) s.hp += pay(world, player) + dress(world, player, s.role);
  shield(world, player, out);
  const named = ['soldier', 'archer']
    .map((role) => [role, out.filter((s) => s.role === role).length])
    .filter(([, n]) => n > 0)
    .map(([role, n]) => `${n} ${role}${n > 1 ? 's' : ''}`).join(' and ');
  world.say(player, `${named} sent to attack the ${t.name}`);
  if (world.humans.includes(t.player)) world.say(t.player, `Enemy soldiers are marching on your ${t.name}!`);
  return '';
}

/** Soldiers of this tower who are out fighting; they keep their places in it. */
export const awayFrom = (world, b) => world.settlers.filter((s) => !s.retired && s.post === b.id).length;

/** Player command: move one soldier or archer from the headquarters into a tower. */
export function reinforce(world, id, player = 1) {
  const b = world.buildings[id];
  const hq = world.hq(player);
  const troop = b ? troopOf(b.def) : '';
  if (!b || b.player !== player || !troop || !b.claimed) return 'Only manned towers can be reinforced';
  if (b.garrison.length + awayFrom(world, b) >= b.capacity) return 'The tower is full';
  if (hq.availableOut(troop) <= 0) return `No ${troop}s in the headquarters`;
  add(hq.stockOut, troop, -1);
  b.garrison.push((troop === 'archer' ? ARCHER_HP : DEFENDER_HP) + pay(world, player) + dress(world, player, troop) + veteranHp(world, player, troop));
  return '';
}

// --- Defending ----------------------------------------------------------------------
export const REINFORCE_EVERY = 30; // ticks between one soldier or archer arriving at a tower under attack
const THREAT_RANGE = 10;           // cells: foes this close to a tower count as an attack on it

export const HQ_RESERVE = 0; // auto-reinforce towers through the game to full by default

/** Nearest squared distance from a building to any enemy building (or Infinity if none). */
function enemyDist2(world, b) {
  let best = Infinity;
  for (const o of world.buildings) {
    if (o.demolished || o.razed || !o.player || !world.foes(b.player, o.player)) continue;
    const d2 = world.dist2(b.cell, o.cell);
    if (d2 < best) best = d2;
  }
  return best;
}

/**
 * Pulls one spare defender (keeping at least 1 to hold the land) from the safest unthreatened
 * tower of the same troop type, and moves them into `target`. Returns true if moved.
 */
function pullFromSafeTower(world, target, threatenedIds) {
  const troop = troopOf(target.def);
  const donors = world.buildings
    .filter((b) => b.id !== target.id && b.player === target.player && !b.demolished && !b.razed
      && b.claimed && troopOf(b.def) === troop && b.garrison.length > 1 && !threatenedIds.has(b.id))
    .sort((a, b) => enemyDist2(world, b) - enemyDist2(world, a) || b.garrison.length - a.garrison.length || a.id - b.id);
  const donor = donors[0];
  if (!donor) return false;
  // keep the healthiest defender at the donor tower, send the next one
  donor.garrison.sort((x, y) => x - y);
  const hp = donor.garrison.shift();
  target.garrison.push(hp);
  return true;
}

/** Player command: return all extra defenders (above 1) from a tower back to the headquarters. */
export function recallExtras(world, id, player = 1) {
  const b = world.buildings[id];
  const hq = world.hq(player);
  const troop = b ? troopOf(b.def) : '';
  if (!b || b.player !== player || !troop || !b.claimed) return 'Only manned towers can recall troops';
  if (b.garrison.length <= 1) return 'Needs at least 1 defender to hold the land';
  const extra = b.garrison.length - 1;
  b.garrison.sort((x, y) => y - x); // keep the strongest defender
  b.garrison.length = 1;
  add(hq.stockOut, troop, extra);
  return '';
}

/** Player command: switch between 'threat' (reinforce only when attacked) and 'border' (auto-fill frontier towers). */
export function setPosture(world, player = 1, mode = 'border') {
  if (!world.posture) world.posture = {};
  world.posture[player] = mode === 'border' ? 'border' : 'threat';
  return '';
}

/**
 * Allocates military troops where they are needed most:
 * 1. Towers under attack are reinforced in order of greatest need (attacker count vs defenders,
 *    then closest attacker). If the headquarters is empty, spare defenders are pulled from safe
 *    interior towers (keeping 1 to hold their land).
 * 2. When a player turns on Border auto-fill, spare troops above HQ_RESERVE fill frontier towers
 *    closest to enemy territory first.
 */
export function autoReinforce(world) {
  if (world.tick % REINFORCE_EVERY !== 0 || world.result) return;
  const threats = new Map(); // building id -> { foes, minDist2 }
  for (const s of world.settlers) {
    if (!isTroopOut(s) || s.target < 0 || (s.state !== S.ATTACKING && s.state !== S.FIGHTING && s.state !== S.SHOOTING)) continue;
    const b = world.buildings[s.target];
    if (!b || !troopOf(b.def) || !b.claimed || !world.foes(s.player, b.player)) continue;
    const d2 = world.dist2(s.cell, b.door);
    if (d2 > THREAT_RANGE ** 2) continue;
    const cur = threats.get(b.id) || { foes: 0, minDist2: Infinity };
    cur.foes += 1;
    if (d2 < cur.minDist2) cur.minDist2 = d2;
    threats.set(b.id, cur);
  }

  // 1. Emergency reinforcement: highest deficit (foes - defenders) and closest attacker first
  const threatenedIds = new Set(threats.keys());
  const urgent = [...threats.entries()]
    .map(([id, info]) => {
      const b = world.buildings[id];
      const defenders = b.garrison.length + awayFrom(world, b);
      return { b, need: info.foes - defenders, minDist2: info.minDist2, defenders };
    })
    .sort((x, y) => y.need - x.need || x.minDist2 - y.minDist2 || x.defenders - y.defenders || x.b.id - y.b.id);

  for (const { b } of urgent) {
    if (!world.humans.includes(b.player) || world.out[b.player]) continue;
    if (b.garrison.length + awayFrom(world, b) >= b.capacity) continue;
    const sent = reinforce(world, b.id, b.player) === '' || pullFromSafeTower(world, b, threatenedIds);
    if (sent) {
      world.stats.reinforced = (world.stats.reinforced || 0) + 1;
      if (world.tick - (world.stats.helpSaid ?? -1e9) > 600) world.say(b.player, `Reinforcements are on their way to your ${b.name}!`);
      world.stats.helpSaid = world.tick;
    }
  }

  // 2. Proactive tower auto-fill to full (default on unless player sets posture to 'threat')
  for (const player of world.humans) {
    if (world.out[player] || world.posture?.[player] === 'threat') continue;
    const hq = world.hq(player);
    if (!hq) continue;
    const needers = world.buildings
      .filter((b) => b.player === player && !b.demolished && !b.razed && b.claimed && troopOf(b.def)
        && b.garrison.length + awayFrom(world, b) < b.capacity && !threatenedIds.has(b.id))
      .sort((a, b) => (b.starred ? 1 : 0) - (a.starred ? 1 : 0)
        || enemyDist2(world, a) - enemyDist2(world, b)
        || a.garrison.length - b.garrison.length
        || a.id - b.id);
    for (const b of needers) {
      const troop = troopOf(b.def);
      const reserve = troop === 'soldier' ? HQ_RESERVE : 0;
      if (hq.availableOut(troop) <= reserve) continue;
      if (reinforce(world, b.id, player) === '') break; // one per tick cadence per player
    }
  }
}

// --- Arriving, fighting, going home -------------------------------------------------
export function arrive(world, s) {
  const b = world.buildings[s.target];
  if (!b || b.razed || b.demolished || !world.foes(b.player, s.player) || world.result) goHome(world, s);
  else s.state = s.role === 'archer' ? S.SHOOTING : S.FIGHTING;
}

export function goHome(world, s) {
  if (world.out[s.player]) { retire(world, s, false); return; }
  const home = world.hq(s.player);
  const p = s.boat ? sailHome(world, s) : world.paths.find(s.cell, home.door); // a boat sails back to its dock
  s.state = S.GOING_HOME;
  if (p === null) { retire(world, s, true); return; }
  s.setPath(p);
}

/** A soldier or archer reaches home (or has nowhere to go): back into the pool, horse and all. */
export function retire(world, s, survived) {
  s.retired = true;
  s.state = S.INSIDE;
  s.path = [];
  s.pathPos = 0;
  if (!survived || world.out[s.player]) return;
  add(world.hq(s.player).stockOut, s.role, 1);
  if (s.boat) { add(world.hq(s.player).stockOut, 'boat', 1); s.boat = false; } // the boat comes home too
  returnHorse(world, s);
}

function returnHorse(world, s) {
  if (s.mount && !world.out[s.player]) add(world.hq(s.player).stockOut, 'horse', 1);
  s.mount = '';
}

// --- Attacking archers ------------------------------------------------------------
/** Archers halt once their target is in bowshot, then shoot until it falls or nobody can take it. */
function archery(world) {
  const loose = world.tick % SHOOT_TICKS === 0;
  for (const s of world.settlers) {
    if (s.retired || s.role !== 'archer' || s.home >= 0) continue;
    if (s.state !== S.ATTACKING && s.state !== S.SHOOTING) continue;
    const b = world.buildings[s.target];
    const gone = b.razed || b.demolished || !world.foes(b.player, s.player) || world.result;
    if (s.state === S.ATTACKING) {
      if (!gone && world.dist2(s.cell, b.door) <= BOW_RANGE ** 2) s.halt(); // arrive() takes it from here
      continue;
    }
    if (gone) goHome(world, s);
    else if (loose) volley(world, s, b);
  }
}

/** One arrow: at the nearest enemy in the open, or else at whoever holds the target. */
function volley(world, s, b) {
  let foe = null;
  let best = BOW_RANGE ** 2 + 1;
  for (const e of world.settlers) {
    if (!isTroopOut(e) || !world.foes(e.player, s.player)) continue;
    const d = world.dist2(e.cell, s.cell);
    if (d < best) { best = d; foe = e; }
  }
  const height = s.mount ? 30 : 18;
  if (foe) {
    world.shots.push({ from: s.cell, to: foe.cell, height });
    if (--foe.hp <= 0) fall(world, foe);
    return;
  }
  const defs = defendersOf(world, b);
  const hit = defs.filter((d) => d.hp > 0).pop();
  if (hit) {
    world.shots.push({ from: s.cell, to: b.door, height });
    if (--hit.hp <= 0) {
      const stat = world.teamOf(s.player) === world.teamOf(1) ? 'enemyKilled' : 'yourKilled';
      world.stats[stat] = (world.stats[stat] || 0) + 1;
    }
    writeBack(world, b, defs);
    if (defs.some((d) => d.hp > 0)) return;
  }
  overrun(world, s, b);
}

/** Nobody is left defending `b`: archers can wreck a plain building, but cannot take a tower or a headquarters. */
function overrun(world, s, b) {
  const with_ = (role) => world.settlers.filter((o) => !o.retired && o.role === role && o.player === s.player
    && o.post < 0 && o.home < 0 && o.target === b.id && INCOMING.includes(o.state));
  if (b.kind !== 'military' && b.typeId !== 'stronghold' && !holdsPool(world, b)) {
    capture(world, b, with_('archer'));
    return;
  }
  // a soldier on the way will take it: wait for them
  if (world.settlers.some((o) => !o.retired && o.role === 'soldier' && !world.foes(o.player, s.player)
    && o.post < 0 && o.target === b.id && INCOMING.includes(o.state))) return;
  for (const a of with_('archer')) goHome(world, a);
  world.say(s.player, `Your archers cannot take the ${b.name} without soldiers`);
}

// --- Watchtowers ------------------------------------------------------------------
// (an archer with a home is a watchtower's own, not one of an army)
export const isTroopOut = (s) => (s.role === 'soldier' || (s.role === 'archer' && s.home < 0)) && !s.retired && s.state !== S.INSIDE;

function fall(world, s) {
  retire(world, s, false);
  // shot on the way to man a tower: the tower asks for someone else
  const post = s.home >= 0 ? world.buildings[s.home] : null;
  if (post && post.workerId === s.id) { post.workerId = -1; post.workerInside = false; }
  const stat = world.teamOf(s.player) === world.teamOf(1) ? 'yourKilled' : 'enemyKilled';
  world.stats[stat] = (world.stats[stat] || 0) + 1;
}

function shoot(world) {
  for (const b of world.buildings) {
    if (b.kind !== 'watch' || !b.claimed || b.razed || b.demolished) continue;
    for (let k = 0; k < b.garrison.length; k++) {
      let best = null;
      let bestD = b.range ** 2 + 1;
      for (const s of world.settlers) {
        if (!isTroopOut(s) || !world.foes(s.player, b.player)) continue;
        const d = world.dist2(s.cell, b.cell);
        if (d < bestD) { bestD = d; best = s; }
      }
      if (!best) break;
      world.shots.push({ from: b.cell, to: best.cell });
      if (--best.hp <= 0) fall(world, best);
    }
  }
}

// --- Sorties ----------------------------------------------------------------------
const INCOMING = [S.ATTACKING, S.FIGHTING, S.SHOOTING, S.SKIRMISH];
/** An enemy soldier on the attack (not one of another tower's defenders, nor one going home). */
const isIntruder = (world, s, player) => isTroopOut(s) && !s.boat && world.foes(s.player, player) && s.post < 0 && INCOMING.includes(s.state);

function sendSorties(world) {
  for (const b of world.buildings) {
    if (b.kind !== 'military' || !b.claimed || b.razed || b.demolished || b.garrison.length < 2) continue;
    if (!world.settlers.some((s) => isIntruder(world, s, b.player) && world.dist2(s.cell, b.cell) <= SORTIE_RANGE ** 2)) continue;
    b.garrison.sort((p, q) => q - p); // the fittest go out, one stays to hold the tower
    for (const hp of b.garrison.splice(0, b.garrison.length - 1)) {
      const s = world._spawn(b.door);
      s.role = 'soldier';
      s.player = b.player;
      s.hp = hp;
      s.post = b.id;
      s.state = S.INTERCEPT;
    }
  }
}

/** Is this soldier's tower still standing and still theirs? */
function holds(world, s) {
  const b = world.buildings[s.post];
  return !b.razed && !b.demolished && b.player === s.player;
}

function abandon(world, s) {
  s.post = -1;
  s.foe = -1;
  goHome(world, s);
}

/** Tower soldiers pick an enemy, walk up to them and engage; with nobody left in reach they go back. */
function chase(world) {
  for (const s of world.settlers) {
    if (s.retired || s.post < 0 || (s.state !== S.INTERCEPT && s.state !== S.TO_POST)) continue;
    if (!holds(world, s)) { abandon(world, s); continue; }
    if (s.progress > 0 && s.isMoving()) continue; // change course only between steps
    if (world.tick % ROUND_TICKS !== 0 && s.isMoving()) continue;
    const tower = world.buildings[s.post];
    // enemies nobody is fighting yet come first, then the nearest
    let foe = null;
    let best = Infinity;
    for (const e of world.settlers) {
      if (!isIntruder(world, e, s.player) || world.dist2(e.cell, tower.cell) > LEASH ** 2) continue;
      const score = world.dist2(s.cell, e.cell) + (e.state === S.SKIRMISH ? 10000 : 0);
      if (score < best) { best = score; foe = e; }
    }
    if (foe && world.dist2(s.cell, foe.cell) <= 2) {
      s.state = S.SKIRMISH;
      s.foe = foe.id;
      s.halt();
      if (foe.state !== S.SKIRMISH) { foe.state = S.SKIRMISH; foe.halt(); }
      continue;
    }
    const p = foe && world.paths.find(s.cell, foe.cell);
    if (p) {
      s.state = S.INTERCEPT;
      s.foe = foe.id;
      s.setPath(p);
    } else if (s.state !== S.TO_POST) {
      const back = world.paths.find(s.cell, tower.door);
      if (back === null) { abandon(world, s); continue; }
      s.state = S.TO_POST;
      s.foe = -1;
      s.setPath(back);
    }
  }
}

/** A tower soldier arrives back and steps inside. */
export function returnToPost(world, s) {
  const b = world.buildings[s.post];
  if (!holds(world, s) || b.garrison.length >= b.capacity) { abandon(world, s); return; }
  b.garrison.push(s.hp);
  s.post = -1;
  retire(world, s, false);
}

/** Fights in the open. Each attacker trades blows with one defender; any others strike for free. */
function runSkirmishes(world) {
  const fighting = world.settlers.filter((s) => !s.retired && s.state === S.SKIRMISH);
  if (fighting.length === 0) return;
  const attackers = fighting.filter((s) => s.post < 0);
  const defenders = fighting.filter((s) => s.post >= 0);
  for (const a of attackers) {
    defenders.filter((d) => d.foe === a.id && !d.retired).forEach((d, k) => {
      if (a.retired) return;
      if (k === 0) {
        // the tower's soldiers charge, so they get the first blow
        if (world.rng.next() < HIT_CHANCE) a.hp--;
        if (a.hp > 0 && world.rng.next() < HIT_CHANCE) d.hp--;
      } else if (world.rng.next() < HIT_CHANCE) a.hp--;
      if (d.hp <= 0) fall(world, d);
      if (a.hp <= 0) fall(world, a);
    });
  }
  // whoever has nobody left to fight moves on
  for (const d of defenders) {
    const foe = world.settlers[d.foe];
    if (!d.retired && (!foe || foe.retired || foe.state !== S.SKIRMISH)) d.state = S.INTERCEPT;
  }
  for (const a of attackers) {
    if (a.retired || defenders.some((d) => !d.retired && d.state === S.SKIRMISH && d.foe === a.id)) continue;
    const p = world.paths.find(a.cell, world.buildings[a.target].door);
    if (p === null) { goHome(world, a); continue; }
    a.state = S.ATTACKING;
    a.setPath(p);
  }
}

/** Do the spare soldiers inside this building defend it? A person's headquarters, yes. */
const holdsPool = (world, b) => world.humans.some((p) => b.id === world.hqIds[p]);

function defendersOf(world, b) {
  const defs = b.garrison.map((hp) => ({ hp, pool: false }));
  // Your spare soldiers rush to defend your headquarters. The computer's are its raiding
  // army and do not: otherwise its stronghold would grow too strong to ever take.
  // Their wounds last until the fight is over (b.poolHp), so they can fall like anyone else.
  if (holdsPool(world, b)) {
    const pool = cnt(b.stockOut, 'soldier');
    for (let k = 0; k < pool; k++) defs.push({ hp: k < b.poolHp.length ? b.poolHp[k] : DEFENDER_HP, pool: true });
  }
  return defs;
}

function writeBack(world, b, defs) {
  b.garrison = defs.filter((d) => !d.pool && d.hp > 0).map((d) => d.hp);
  if (!holdsPool(world, b)) return;
  const pool = defs.filter((d) => d.pool && d.hp > 0);
  b.stockOut.soldier = pool.length;
  b.poolHp = pool.map((d) => d.hp);
}

function runFights(world) {
  const groups = new Map();
  for (const s of world.settlers) {
    if (s.state !== S.FIGHTING || s.retired) continue;
    if (!groups.has(s.target)) groups.set(s.target, []);
    groups.get(s.target).push(s);
  }
  // with nobody fighting at its door, a headquarters' soldiers rest and are well again
  for (const p of world.humans) {
    const hq = world.hq(p);
    const shotAt = world.settlers.some((s) => !s.retired && s.state === S.SHOOTING && s.target === hq.id);
    if (hq.poolHp.length && !groups.has(hq.id) && !shotAt) hq.poolHp = [];
  }
  for (const [targetId, att] of groups) {
    const b = world.buildings[targetId];
    if (world.result || b.razed || b.demolished) { for (const a of att) goHome(world, a); continue; }
    const defs = defendersOf(world, b);
    const n = Math.min(att.length, defs.length);
    for (let i = 0; i < n; i++) {
      if (world.rng.next() < HIT_CHANCE) defs[i].hp--;
      if (defs[i].hp > 0 && world.rng.next() < HIT_CHANCE) att[i].hp--;
    }
    for (const a of att) if (a.hp <= 0) retire(world, a, false);
    const lost = defs.filter((d) => d.hp <= 0).length;
    writeBack(world, b, defs);
    const stat = world.teamOf(att[0].player) === world.teamOf(1) ? 'enemyKilled' : 'yourKilled';
    if (lost > 0) world.stats[stat] = (world.stats[stat] || 0) + lost;
    const alive = att.filter((a) => !a.retired);
    if (defs.every((d) => d.hp <= 0) && alive.length > 0) capture(world, b, alive);
    else if (alive.length === 0 && defs.some((d) => d.hp > 0)) world.tally.battles[b.player]++; // held off
  }
}

function capture(world, b, winners) {
  const player = winners[0].player;
  const name = b.name;
  world.tally.battles[player]++;
  if (world.party && world.hqIds.includes(b.id)) {
    // in a party a fallen town is out of the game; the last team standing wins
    const fallen = b.player;
    for (const w of winners) retire(world, w, false);
    townFell(world, fallen, player);
    return;
  }
  if (holdsPool(world, b)) {
    const fallen = b.player;
    for (const w of winners) retire(world, w, false);
    const ally = world.allyOf(fallen);
    if (ally && !world.out[ally]) {
      // with an ally still standing, the fallen player's town is gone and they watch
      knockOut(world, fallen);
      world.say(fallen, 'Your headquarters has fallen. Your town is gone, but your ally fights on.');
      world.say(ally, "Your ally's headquarters has fallen! You fight on alone.");
      return;
    }
    // the last headquarters of a side is gone: `result` is told from player 1's side
    world.winner = world.teamOf(player);
    world.result = world.teamOf(fallen) === world.teamOf(1) ? 'lost' : 'won';
    world.say(fallen, 'Your headquarters has fallen. Defeat!');
    world.say(player, 'You captured the enemy headquarters. Victory!');
    return;
  }
  if (b.typeId === 'stronghold') {
    b.player = player;
    b.claimSeq = ++world.claimSeq;
    world.winner = world.teamOf(player);
    world.result = world.teamOf(player) === world.teamOf(1) ? 'won' : 'lost';
    if (world.teamOf(player) === world.teamOf(1)) {
      world.say(player, 'You captured the enemy stronghold. Victory!');
      if (world.allyOf(player)) world.say(world.allyOf(player), 'Your ally captured the enemy stronghold. Victory!');
    } else world.messages.push('The enemy took their stronghold back.');
    for (const w of winners) retire(world, w, false);
    world.recomputeTerritory();
    return;
  }
  // an ordinary building (or a watchtower) is destroyed, not taken over
  if (b.kind !== 'military') {
    // your archer is lost with their watchtower; other workers get away
    if (b.kind === 'watch' && b.workerId >= 0) {
      world.settlers[b.workerId].retired = true;
      b.workerId = -1;
    }
    const owner = b.player;
    remove(world, b);
    b.razed = true;
    world.recomputeTerritory();
    for (const w of winners) goHome(world, w);
    world.say(owner, `The enemy destroyed your ${name}!`);
    world.say(player, `You destroyed the enemy ${name}`);
    return;
  }
  // a tower: the winners move in (up to its capacity), the rest go home
  if (b.workerId >= 0) { world.settlers[b.workerId].retired = true; }
  b.constructed = true;
  b.workerId = -2;
  const owner = b.player;
  b.player = player;
  b.claimed = true;
  b.claimSeq = ++world.claimSeq;
  b.garrison = [];
  winners.forEach((w, k) => {
    if (k < b.capacity) {
      // the horse goes home; the soldier stays, as tough as they are on foot
      b.garrison.push(Math.max(1, w.hp - (w.mount ? MOUNT_HP.soldier : 0)));
      returnHorse(world, w);
      retire(world, w, false);
    }
    else goHome(world, w);
  });
  world.recomputeTerritory();
  const taken = takeOverLand(world, owner, player, b);
  world.stats.captured = (world.stats.captured || 0) + 1;
  world.say(player, `You captured the ${name}! Your land grows.${taken ? ` ${taken} building${taken > 1 ? 's' : ''} came with it.` : ''}`);
  world.say(owner, `The enemy captured your ${name}!${taken ? ` ${taken} of your buildings went with the land.` : ''}`);
}

/** A town of a party has fallen: it is out of the game, and if only one team is left standing, that team has won. */
function townFell(world, fallen, by) {
  knockOut(world, fallen);
  world.say(fallen, 'Your town has fallen.');
  world.say(by, `You captured the ${world.humans.includes(fallen) ? 'headquarters' : 'stronghold'} of a rival town!`);
  const ally = world.allyOf(fallen);
  if (ally && !world.out[ally]) world.say(ally, "Your ally's town has fallen! You fight on.");
  checkLastTeam(world);
}

/** Ends a party's game once every town still standing is on one team. */
export function checkLastTeam(world) {
  const standing = new Set(world.players.filter((p) => !world.out[p]).map((p) => world.teamOf(p)));
  if (standing.size !== 1) return;
  world.winner = [...standing][0];
  world.result = world.winner === world.teamOf(1) ? 'won' : 'lost';
}

/**
 * A player whose headquarters fell while their ally still stands: everything of theirs is
 * gone, their settlers too, and they watch the rest of the game.
 */
function knockOut(world, player) {
  world.out[player] = true;
  for (const b of world.buildings) {
    if (b.player !== player || b.demolished) continue;
    remove(world, b);
    b.razed = true;
  }
  for (const s of world.settlers) {
    if (s.retired || s.player !== player) continue;
    s.retired = true;
    s.state = S.INSIDE;
    s.path = [];
    s.pathPos = 0;
  }
  world.recomputeTerritory();
}

/**
 * Buildings standing on land that just changed hands go to the new owner, with what is inside
 * them. Their workers go back to being carriers for the old owner, and goods on the way are
 * sent back, so the new owner assigns a fresh worker. Towers and headquarters are not moved:
 * they hold their own land and have to be fought for. Returns how many moved.
 */
function takeOverLand(world, from, to, tower) {
  let n = 0;
  for (const b of world.buildings) {
    if (b === tower || b.player !== from || b.demolished || b.razed) continue;
    if (b.kind === 'military' || b.kind === 'watch' || b.id === world.hqIds[from]) continue;
    // the cells that had to be yours to build it (a mine only needs its door)
    const cells = b.def.onMountain ? [b.door] : [b.cell, b.door];
    if (!cells.some((c) => world.territory.ownerAt(c % world.map.width, Math.floor(c / world.map.width)) === to)) continue;
    cancelDeliveries(world, b);
    returnTool(world, b);
    returnCarried(world, b);
    releaseWorker(world, b);
    b.starred = false;
    b.paused = false;
    b.player = to;
    b.noTool = false;
    b.needs = '';
    n++;
  }
  if (n) world.buildingsVersion++;
  return n;
}
