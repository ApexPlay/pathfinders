// stateOf: the table of states, and that it wants what the HUD says is wanted.
import { BUILDINGS, FOODS } from '../js/data.js';
import { Building, OUTPUT_CAP } from '../js/sim/building.js';
import { S } from '../js/sim/settler.js';
import { Hud } from '../js/ui/hud.js';
import { stateOf } from '../js/view/bstate.js';
import { check, section, finish } from './report.js';

const TICK = 100;

/** A real building, finished, with its worker inside. */
function made(typeId, over = {}) {
  const b = Object.create(Building.prototype);
  Object.assign(b, {
    typeId, def: BUILDINGS[typeId], x: 1, y: 1, player: 0, constructed: true, demolished: false, razed: false,
    paused: false, cutOff: 0, workTimer: 0, workerId: 0, noTool: false, needs: null, empty: false,
    claimed: false, recipe: 0, stockIn: {}, stockOut: {}, delivered: {}, incoming: {}, garrison: [], level: 0,
  }, over);
  return b;
}

const world = { tick: TICK, viewer: 0, settlers: [{ state: S.INSIDE }] };
const hud = { me: 0, world, workerStatus: Hud.prototype.workerStatus };
const waiting = (b) => Hud.prototype.waitingKind.call(hud, b);

function agrees(b, want, what) {
  const got = stateOf(b, TICK, FOODS);
  const theirs = waiting(b) === 'materials' ? 'input' : waiting(b);
  check(got.want === want && (theirs || null) === want, `${what}: want ${want} (got ${got.want}, hud '${theirs}')`);
  return got;
}

section('stateOf agrees with waitingKind');
const full = { plank: OUTPUT_CAP };
check(agrees(made('sawmill', { workerId: -1 }), 'worker', 'no worker').mode === 'stopped', 'and is stopped');
check(agrees(made('sawmill', { workerId: -1, noTool: true, needs: 'iron_tool' }), 'tool', 'no tool').good === 'iron_tool', 'names the tool');
agrees(made('barracks', { workerId: -1, noTool: true, needs: 'soldier' }), 'worker', 'waiting for a soldier');
check(agrees(made('sawmill'), 'input', 'no logs').good === 'log', 'names the log');
agrees(made('sawmill', { stockIn: { log: 1 } }), null, 'has logs');
agrees(made('sawmill', { cutOff: TICK + 1 }), 'cutoff', 'no road');
agrees(made('woodcutter', { stockOut: { log: OUTPUT_CAP } }), 'full', 'full');
agrees(made('woodcutter', { empty: true }), 'empty', 'nothing left');
agrees(made('woodcutter'), null, 'resting');
agrees(made('guard_tower', { workerId: -1 }), 'worker', 'unmanned tower');
agrees(made('guard_tower', { workerId: -2, claimed: true }), null, 'captured tower');
agrees(made('watchtower', { workerId: -1, noTool: true, needs: 'archer', cutOff: TICK + 1 }), 'worker', 'tower with no road');
agrees(made('house', { workerId: -1 }), null, 'house');
agrees(made('sawmill', { paused: true, workerId: -1 }), null, 'paused');

section('modes');
const mode = (b) => stateOf(b, TICK).mode;
check(mode(made('sawmill', { workTimer: 5 })) === 'working', 'working');
check(mode(made('sawmill', { stockIn: { log: 1 }, stockOut: full })) === 'idle', 'a workshop with its inputs is idle');
check(mode(made('sawmill', { paused: true })) === 'paused', 'paused');
check(mode(made('house')) === 'calm', 'calm');
const site = stateOf(made('sawmill', { constructed: false }), TICK);
check(site.mode === 'site' && site.want === 'materials' && site.good in made('sawmill').cost, 'site waiting for goods');
const all = { ...made('sawmill').cost };
check(stateOf(made('sawmill', { constructed: false, delivered: all }), TICK).want === null, 'site with everything');

section('every building kind');
let ok = true;
for (const id of Object.keys(BUILDINGS)) {
  try { stateOf(made(id), TICK); stateOf(made(id, { workerId: -1 }), TICK); } catch (e) { ok = false; console.log(id, e.message); }
}
check(ok, 'no exception');

finish('bstate');
