// Checks that the definitions in js/data.js hang together and have pictures.
// Run with:  node tests/data.test.js   (exit code = number of failures)
import { BUILDINGS, GOODS, FOODS, TOOLS, TROOPS, recipesOf } from '../js/data.js';
import { STYLES, ROLE_COLORS, goodBody } from '../js/view/art.js';

const KINDS = ['storage', 'gather', 'plant', 'convert', 'farm', 'military', 'watch', 'housing'];
const RESOURCES = ['tree', 'rock', 'fish', 'game'];

let failures = 0;
const fail = (what) => { console.log(`  FAIL  ${what}`); failures++; };
const need = (ok, what) => { if (!ok) fail(what); };
const isGood = (g) => Object.hasOwn(GOODS, g);
const needGoods = (where, goods) => {
  for (const [good, n] of Object.entries(goods)) {
    need(isGood(good), `${where}: unknown good "${good}"`);
    need(Number.isInteger(n) && n > 0, `${where}: amount of "${good}" must be a whole number above 0, not ${n}`);
  }
};

console.log('Data consistency');
const plain = new Set(); // workers with no colour of their own
for (const [id, def] of Object.entries(BUILDINGS)) {
  need(!!def.name, `${id}: no name`);
  need(KINDS.includes(def.kind), `${id}: unknown kind "${def.kind}"`);
  need(!!def.cost, `${id}: no cost`);
  needGoods(`${id} cost`, def.cost || {});
  need(Object.hasOwn(STYLES, id), `${id}: no look in STYLES (js/view/art.js)`);
  if (def.worker && !ROLE_COLORS[def.worker]) plain.add(def.worker);

  if (['gather', 'plant', 'convert', 'farm'].includes(def.kind)) {
    need(!!def.worker, `${id}: no worker`);
    need(def.workTicks > 0, `${id}: no workTicks`);
  }
  if (['gather', 'plant', 'farm'].includes(def.kind)) need(def.radius > 0, `${id}: no radius`);
  if (def.kind === 'gather') {
    need(RESOURCES.includes(def.resource), `${id}: unknown resource "${def.resource}"`);
    need(isGood(def.output), `${id}: unknown output "${def.output}"`);
  }
  if (def.kind === 'farm') need(isGood(def.output), `${id}: unknown output "${def.output}"`);
  if (def.kind === 'convert') {
    for (const r of recipesOf(def)) {
      needGoods(`${id} input`, r.input || {});
      need(isGood(r.output), `${id}: unknown output "${r.output}"`);
    }
  }
}

for (const good of [...FOODS, ...TOOLS, ...TROOPS]) need(isGood(good), `FOODS/TOOLS/TROOPS: unknown good "${good}"`);

const drawing = goodBody.toString();
for (const [id, good] of Object.entries(GOODS)) {
  need(!!good.name, `good ${id}: no name`);
  need(good.start >= 0, `good ${id}: no start amount`);
  need(drawing.includes(`case '${id}':`), `good ${id}: no picture in goodBody (js/view/art.js)`);
}

for (const worker of plain) console.log(`  warn  ${worker}: no colour in ROLE_COLORS, so drawn like a carrier`);
console.log(failures ? `\n${failures} DATA CHECK(S) FAILED` : '\nDATA OK');
process.exit(failures);
