// The whole state of a town as plain JSON, so that a saved town can be opened by a later
// version of the game, when replaying its orders would no longer give the same town.
//
// Any new field is saved by itself. A field added to a Building, a Settler or the GameMap
// takes its usual starting value in an older town; one added to the World needs a line in
// `restore`. Raise FORMAT only if an older town can't be made to work at all.
import { BUILDINGS } from '../data.js';
import { Building } from './building.js';
import { Settler } from './settler.js';
import { GameMap } from './map.js';
import { Pathfinder } from './pathfinding.js';
import { Territory } from './territory.js';
import { Wear } from './wear.js';
import { Rng } from './rng.js';
import { newTally } from './tally.js';
import { newEvents } from './events.js';
import { openSea, placeSeaFish, seaPathfinder } from './boats.js';
import { chance } from './seasons.js';
import { newRescue } from './rescue.js';
import { unlockAll } from './research.js';

export const FORMAT = 1;

const CLASSES = { Building, Settler, GameMap, Pathfinder, Territory, Wear, Rng };
const ARRAYS = { Uint8Array, Uint16Array, Uint32Array, Int32Array, Float64Array };
const DIGITS = '0123456789abcdef';

function packArray(a) {
  // run-length: most of a map layer is zeros
  const runs = [];
  for (let i = 0; i < a.length;) {
    let j = i + 1;
    while (j < a.length && a[j] === a[i]) j++;
    runs.push(a[i], j - i);
    i = j;
  }
  return runs;
}

export function takeSnapshot(world) {
  const ids = new Map();
  const nodes = [];
  const defs = new Map(Object.entries(BUILDINGS).map(([id, d]) => [d, id]));
  const enc = (v) => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : { n: String(v) };
    if (v === null || typeof v !== 'object') return v;
    if (defs.has(v)) return { d: defs.get(v) };
    if (ids.has(v)) return { r: ids.get(v) };
    const id = nodes.length;
    ids.set(v, id);
    const node = [];
    nodes.push(node);
    const kind = v.constructor.name;
    if (Array.isArray(v)) node.push('[]', v.map(enc));
    else if (ARRAYS[kind]) node.push(kind, v.length, packArray(v));
    else if (v instanceof Map) node.push('Map', [...v].map(([k, x]) => [enc(k), enc(x)]));
    else if (v instanceof Set) node.push('Set', [...v].map(enc));
    else {
      const out = {};
      for (const k of Object.keys(v)) {
        if (typeof v[k] === 'function' || v[k] === undefined) continue;
        if (v === world && k === 'history') { out[k] = enc([]); continue; } // only replays need it
        if (v === world && k === 'seaPaths') continue; // rebuilt on opening: its tables are big and change every step
        out[k] = enc(v[k]);
      }
      node.push(v === world ? 'World' : CLASSES[kind] ? kind : '{}', out);
    }
    return { r: id };
  };
  enc(world);
  return { f: FORMAT, nodes };
}

/** Builds the world back from a snapshot. `World` is passed in, so this file needn't import it. */
export function restore(snap, World) {
  if (!snap || snap.f !== FORMAT) return null;
  const { nodes } = snap;
  const made = nodes.map(([kind, a]) => {
    if (kind === '[]') return [];
    if (ARRAYS[kind]) return new ARRAYS[kind](a);
    if (kind === 'Map') return new Map();
    if (kind === 'Set') return new Set();
    if (kind === '{}') return {};
    const cls = kind === 'World' ? World : CLASSES[kind];
    if (!cls) throw new Error(`Unknown kind in a saved town: ${kind}`);
    return Object.create(cls.prototype);
  });
  const dec = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if ('r' in v) return made[v.r];
    if ('n' in v) return Number(v.n);
    if (!Object.hasOwn(BUILDINGS, v.d)) throw new Error(`A saved town has a building that no longer exists: ${v.d}`);
    return BUILDINGS[v.d];
  };
  nodes.forEach(([kind, a, b], i) => {
    const o = made[i];
    if (kind === '[]') for (const x of a) o.push(dec(x));
    else if (ARRAYS[kind]) {
      for (let k = 0, at = 0; k < b.length; at += b[k + 1], k += 2) if (b[k]) o.fill(b[k], at, at + b[k + 1]);
    } else if (kind === 'Map') for (const [k, x] of a) o.set(dec(k), dec(x));
    else if (kind === 'Set') for (const x of a) o.add(dec(x));
    else for (const k of Object.keys(a)) o[k] = dec(a[k]);
  });
  const w = made[0];
  const fill = (o, fresh) => { for (const k of Object.keys(fresh)) if (!(k in o)) o[k] = fresh[k]; };
  fill(w.map, new GameMap(w.map.width, w.map.height));
  for (const b of w.buildings) fill(b, new Building(b.id, b.typeId, b.def, b.x, b.y, w.map.width));
  for (const s of w.settlers) fill(s, new Settler(s.id, s.cell));
  w.easy ??= false;
  // a town from before parties: one computer player (2), or none when two people played each other
  w.party ??= null;
  w.teams ??= null;
  w.winner ??= 0;
  w.fourthStats ??= {};
  w.aiPlayers ??= w.versus ? [] : [2];
  if (!w.enemies) { w.enemies = new Map(); if (w.enemy) w.enemies.set(2, w.enemy); }
  w.island ??= 'green';
  if (w.fogOn === undefined) { w.fogOn = false; w.explored = [null, null, null, null]; w.exploredVersion = 0; w.scouts = []; } // a town from before fog
  if (!w.tally) w.tally = { ...newTally(), end: w.result ? -1 : 0 };
  if (w.seasonStart === undefined) w.seasonStart = w.tick; // a town from before the seasons starts its spring now
  if (!w.events) w.events = newEvents(w.tick);
  if (!w.festival) w.festival = { until: {}, ready: {} };
  if (!w.posture) w.posture = {};
  if (!w.quests) w.quests = { done: {} };
  if (!w.finds) w.finds = [];
  if (!w.signals) w.signals = { pings: [], trades: [], next: 0 };
  if (!w.signals.trades) w.signals.trades = [];
  if (w.resultReason === undefined) w.resultReason = ''; // fields added to the World later
  if (!w.sea) { // a town from before boats: its sea and shoals are made now
    w.sea = openSea(w.map);
    placeSeaFish(w.map, w.sea, (i) => chance(w.seed, i, 91));
  }
  if (!w.research) { w.research = {}; unlockAll(w); } // a town from before the research tree has it all
  w.helpCall ??= null;
  w.saplings ??= new Map();
  w.traders ??= [];
  w.traderSeq ??= 0;
  delete w.caravans; // an earlier version of traders
  w.rescue ??= newRescue();
  w.fleet ??= [];
  w.fleetSeq ??= 0;
  w.seaPaths = seaPathfinder(w);
  w.map.occupied = (i) => w.occupancy.has(i);
  return w;
}
