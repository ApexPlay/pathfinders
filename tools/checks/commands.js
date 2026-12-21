// Player commands, saved games and the two-player protocol must stay in step (the rules-change checklist):
//  - every command the world handles is in ORDERS (passed on to the other player), and ORDERS has no stale entries
//  - every command the HUD sends is one the world handles
//  - a new field on the World gets a default in snapshot.js, so older saved towns open
//  - changed rules => SAVE_VERSION raised; changed ORDERS => PROTOCOL raised   (baseline: tools/check_baseline.json)
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { read, gameFiles, stripComments, lineOf, reporter, ROOT } from './lib.js';
import { ORDERS, PROTOCOL } from '../../js/net/match.js';
import { SAVE_VERSION } from '../../js/sim/save.js';

const BASELINE = 'tools/check_baseline.json';
const hash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

function worldFields() {
  const t = stripComments(read('js/sim/world.js'));
  const start = t.search(/\n  constructor\(/);
  const rest = t.slice(start + 1);
  const end = rest.slice(2).search(/\n  [A-Za-z_]\w*\s*\([^)]*\)\s*\{/);
  const body = rest.slice(0, end < 0 ? rest.length : end + 2);
  return [...new Set([...body.matchAll(/\bthis\.(\w+)\s*=(?!=)/g)].map((m) => m[1]))].sort();
}

export async function run({ accept } = {}) {
  const r = reporter('commands');
  const world = stripComments(read('js/sim/world.js'));
  const handled = [...new Set([...world.matchAll(/c\.type === '(\w+)'/g)].map((m) => m[1]))];

  for (const t of handled) if (!ORDERS.includes(t)) r.error(`world handles "${t}" but it is not in ORDERS: the other player would never get it`, 'js/net/match.js');
  for (const t of ORDERS) if (!handled.includes(t)) r.error(`ORDERS lists "${t}", which the world does not handle`, 'js/net/match.js');
  if (new Set(ORDERS).size !== ORDERS.length) r.error('ORDERS lists a command twice', 'js/net/match.js');

  // what the UI and the main loop send
  for (const f of gameFiles().filter((x) => !x.startsWith('js/sim/'))) {
    const t = stripComments(read(f));
    for (const m of t.matchAll(/(?:onCommand|command|queue|sendOrder|order)\w*\(\s*\{\s*type:\s*'(\w+)'/g)) {
      if (!handled.includes(m[1])) r.error(`sends command "${m[1]}", which the world does not handle`, f, lineOf(t, m.index));
    }
  }
  // orders never sent by anything but tests: probably dead
  const sentAnywhere = new Set();
  for (const f of gameFiles()) for (const m of read(f).matchAll(/\btype:\s*'(\w+)'/g)) sentAnywhere.add(m[1]);
  for (const t of ORDERS) if (!sentAnywhere.has(t)) r.warn(`nothing in the game ever sends "${t}"`, 'js/net/match.js');

  if (!Number.isInteger(SAVE_VERSION) || !Number.isInteger(PROTOCOL)) r.error('SAVE_VERSION and PROTOCOL must be whole numbers');

  // baseline
  const sim = gameFiles().filter((f) => f.startsWith('js/sim/') || f === 'js/data.js').map((f) => stripComments(read(f)).replace(/\s+/g, ' ')).join('\n');
  const now = { saveVersion: SAVE_VERSION, protocol: PROTOCOL, rulesHash: hash(sim), ordersHash: hash(ORDERS.join()), worldFields: worldFields() };
  if (accept || !existsSync(ROOT + BASELINE)) {
    writeFileSync(ROOT + BASELINE, JSON.stringify(now, null, 2) + '\n');
    if (!accept) r.warn(`${BASELINE} did not exist, so it was written from today's code`);
    else r.warn(`${BASELINE} updated`);
    return r.found;
  }
  const was = JSON.parse(readFileSync(ROOT + BASELINE, 'utf8'));
  const hint = 'if that is intended, bump the number; then run: npm run check -- --accept';
  if (now.rulesHash !== was.rulesHash && now.saveVersion === was.saveVersion) r.warn(`the rules (js/sim, js/data.js) changed but SAVE_VERSION is still ${now.saveVersion}; ${hint}`, 'js/sim/save.js');
  if (now.ordersHash !== was.ordersHash && now.protocol === was.protocol) r.warn(`ORDERS changed but PROTOCOL is still ${now.protocol}; ${hint}`, 'js/net/match.js');
  if (now.saveVersion < was.saveVersion || now.protocol < was.protocol) r.error('SAVE_VERSION or PROTOCOL went down', 'js/sim/save.js');

  const snapshot = read('js/sim/snapshot.js');
  for (const f of now.worldFields.filter((x) => !was.worldFields.includes(x))) {
    if (!new RegExp(`\\bw\\.${f}\\s*(\\?\\?|\\|\\|)=|\\bw\\.${f}\\s*=`).test(snapshot)) r.error(`new World field "${f}" has no default in snapshot.js (w.${f} ??= ...): towns saved before it would open without it`, 'js/sim/snapshot.js');
  }
  for (const f of was.worldFields.filter((x) => !now.worldFields.includes(x))) r.warn(`World field "${f}" was removed; old saved towns still carry it`, 'js/sim/world.js');
  return r.found;
}
