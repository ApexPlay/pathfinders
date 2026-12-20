// Checks that the definitions in js/data.js hang together and have pictures.
// Run with:  node tests/data.test.js   (exit code = number of failures)
import { BUILDINGS, GOODS, FOODS, TOOLS, TROOPS, recipesOf, TECHS, TECH_GROUPS } from '../js/data.js';
import { check as need, finish, section } from './report.js';
import { STYLES, ROLE_COLORS, goodBody } from '../js/view/art.js';

const KINDS = ['storage', 'gather', 'plant', 'convert', 'farm', 'military', 'watch', 'housing', 'monument', 'decoration', 'post'];
const RESOURCES = ['tree', 'rock', 'fish', 'game', 'fruit'];

const isGood = (g) => Object.hasOwn(GOODS, g);
const needGoods = (where, goods) => {
  for (const [good, n] of Object.entries(goods)) {
    need(isGood(good), `${where}: unknown good "${good}"`);
    need(Number.isInteger(n) && n > 0, `${where}: amount of "${good}" must be a whole number above 0, not ${n}`);
  }
};

section('Data consistency');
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
      if (r.effect) need(['heal', 'research'].includes(r.effect), `${id}: unknown effect "${r.effect}"`);
      else need(isGood(r.output), `${id}: unknown output "${r.output}"`);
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

if (plain.size) console.log(`  warn  no colour in ROLE_COLORS, so drawn like a carrier: ${[...plain].join(', ')}`);

section('Hover cards for buildings');
{
  const { roleSummary, placeNote } = await import('../js/ui/tips.js');
  const ids = Object.keys(BUILDINGS);
  const blank = ids.filter((id) => !roleSummary(id));
  need(blank.length === 0, 'every building has a line saying what it does');
  if (blank.length) console.log('    none for: ' + blank.join(', '));
  need(/sword.*armor/.test(roleSummary('weaponsmith')), 'a workshop with two recipes shows both');
  need(/food/.test(roleSummary('barracks')) && /food/.test(roleSummary('coal_mine')), 'buildings that eat show food going in');
  need(/coast/.test(placeNote('shipyard')) && /river/.test(placeNote('water_mill')) && /mountain/.test(placeNote('coal_mine')), 'the awkward spots are explained');
  need(!/undefined|NaN/.test(ids.map((id) => roleSummary(id) + placeNote(id)).join('|')), 'no card reads undefined');
}

section('Kids and pets');
{
  const { petOf, describePet, looksOf } = await import('../js/view/looks.js');
  const pets = Array.from({ length: 200 }, (_, id) => petOf({ id })).filter(Boolean);
  need(pets.length > 70 && pets.length < 130, 'about half of the houses have a pet');
  need(pets.every((p) => p.name && ['dog', 'cat'].includes(p.kind) && describePet(p)[1].includes(p.kind)), 'every pet has a name and a hover card');
  const kids = Array.from({ length: 300 }, (_, id) => looksOf(id, 'carrier')).filter((l) => l.age === 0);
  need(kids.length > 20 && kids.every((l) => l.size < 0.75), 'kids are clearly smaller than adults');
  need(Array.from({ length: 200 }, (_, id) => looksOf(id, 'soldier')).every((l) => l.age !== 0), 'soldiers are never kids');
}

section('Research groups');
for (const [id, t] of Object.entries(TECHS)) {
  need(TECH_GROUPS.includes(t.group), `${id} belongs to a known group`);
  need(t.needs.every((n) => TECHS[n]), `${id} only needs steps that exist`);
}

finish('data');
