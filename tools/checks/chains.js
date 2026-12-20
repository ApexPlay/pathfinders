// The production chains and the research tree must hang together: everything can be made, built and researched,
// nothing refers to something that does not exist, and the lists in data.js agree with each other.
import { BUILDINGS, GOODS, UPGRADES, TECHS, TECH_GROUPS, STORE_GROUPS, FOODS, TOOLS, TROOPS, MOUNTS, MOUNT_PARTS, recipesOf, needsTool } from '../../js/data.js';
import { reporter } from './lib.js';

const FILE = 'js/data.js';
// goods the code (not the data) consumes
const USED_BY_CODE = new Set(['soldier', 'archer', 'spell', 'armor', 'boat', 'horse', 'camel', 'carriage', 'gold', 'salve', 'rations']);

export const goodsIn = (o) => Object.keys(o || {});

/** What a building makes: [{ output, input }] over its recipes (healing makes no good). */
export const makes = (def) => recipesOf(def).filter((r) => r.output).map((r) => ({ output: r.output, input: r.input || {}, tech: r.tech, yield: r.yield || def.yield || 1 }));

export async function run() {
  const r = reporter('chains');
  const known = (g) => Object.hasOwn(GOODS, g);
  const placeable = Object.entries(BUILDINGS).filter(([, d]) => d.placeable !== false);

  // 1. everything named exists
  for (const [id, d] of Object.entries(BUILDINGS)) {
    for (const rec of recipesOf(d)) {
      for (const g of goodsIn(rec.input)) if (!known(g)) r.error(`${id}: input "${g}" is not a good`, FILE);
      if (rec.output && !known(rec.output)) r.error(`${id}: output "${rec.output}" is not a good`, FILE);
      if (rec.tech && !TECHS[rec.tech]) r.error(`${id}: recipe needs unknown research "${rec.tech}"`, FILE);
      if (rec.hqLimit !== undefined && !(Number.isInteger(rec.hqLimit) && rec.hqLimit > 0)) r.error(`${id}: hqLimit must be a whole number above 0`, FILE);
    }
    if (d.deposit !== undefined) {
      const twin = Object.entries(BUILDINGS).find(([o, od]) => o !== id && od.deposit === d.deposit);
      if (twin) r.error(`${id} and ${twin[0]} both use ore deposit ${d.deposit}`, FILE);
    }
  }
  for (const [id, u] of Object.entries(UPGRADES)) {
    if (!BUILDINGS[id]) { r.error(`UPGRADES has "${id}", which is not a building`, FILE); continue; }
    if (u.speed !== undefined && !(u.speed > 0 && u.speed < 1)) r.error(`upgrade of ${id}: speed ${u.speed} must be between 0 and 1`, FILE);
    u.costs.forEach((c, i) => { for (const g of goodsIn(c)) if (!known(g)) r.error(`upgrade of ${id}, level ${i + 1}: unknown good "${g}"`, FILE); });
  }
  for (const [id, t] of Object.entries(TECHS)) {
    if (!TECH_GROUPS.includes(t.group)) r.error(`research ${id}: unknown group "${t.group}"`, FILE);
    for (const n of t.needs) if (!TECHS[n]) r.error(`research ${id} needs "${n}", which does not exist`, FILE);
    for (const u of t.unlocks) if (!BUILDINGS[u]) r.error(`research ${id} unlocks "${u}", which is not a building`, FILE);
    if (!(t.cost > 0)) r.error(`research ${id}: cost must be above 0`, FILE);
  }
  for (const t of TECH_GROUPS) if (!Object.values(TECHS).some((x) => x.group === t)) r.warn(`research group "${t}" has no steps`, FILE);
  const seen = new Map();
  for (const [t, def] of Object.entries(TECHS)) for (const u of def.unlocks) { if (seen.has(u)) r.error(`${u} is unlocked by both ${seen.get(u)} and ${t}`, FILE); seen.set(u, t); }
  for (const list of ['FOODS', 'TOOLS', 'TROOPS', 'MOUNTS']) for (const g of { FOODS, TOOLS, TROOPS, MOUNTS }[list]) if (!known(g)) r.error(`${list} names "${g}", which is not a good`, FILE);
  for (const [m, parts] of Object.entries(MOUNT_PARTS)) for (const g of [m, ...goodsIn(parts)]) if (!known(g)) r.error(`MOUNT_PARTS: "${g}" is not a good`, FILE);

  // research cycle
  const state = {};
  const visit = (t, trail) => {
    if (state[t] === 2) return;
    if (state[t] === 1) { r.error(`research cycle: ${[...trail, t].join(' -> ')}`, FILE); return; }
    state[t] = 1;
    for (const n of TECHS[t].needs) if (TECHS[n]) visit(n, [...trail, t]);
    state[t] = 2;
  };
  for (const t of Object.keys(TECHS)) visit(t, []);

  // 2. STORE_GROUPS: every good in exactly one group
  const grouped = new Map();
  for (const [name, list] of STORE_GROUPS) for (const g of list) {
    if (!known(g)) r.error(`STORE_GROUPS "${name}" lists "${g}", which is not a good`, FILE);
    if (grouped.has(g)) r.error(`"${g}" is in two storage groups (${grouped.get(g)} and ${name})`, FILE);
    grouped.set(g, name);
  }
  for (const g of Object.keys(GOODS)) if (!grouped.has(g)) r.warn(`good "${g}" is in no storage group, so a Storage can never be told to take it`, FILE);

  // 3. what can be made, ignoring research and where a building can stand
  const have = new Set(Object.entries(GOODS).filter(([, g]) => g.start > 0).map(([g]) => g));
  const producer = new Map(); // good -> a building that makes it
  for (let again = true; again;) {
    again = false;
    for (const [id, d] of placeable) {
      if (!goodsIn(d.cost).every((g) => have.has(g))) continue; // cannot be built yet
      if (needsTool(d) && !TOOLS.some((t) => have.has(t))) continue;
      for (const m of makes(d)) {
        if (have.has(m.output) || !goodsIn(m.input).every((g) => have.has(g))) continue;
        have.add(m.output); producer.set(m.output, id); again = true;
      }
    }
  }
  for (const g of Object.keys(GOODS)) if (!have.has(g)) r.error(`good "${g}" can never be made or found: nothing produces it from what a town can get`, FILE);

  for (const [id, d] of placeable) {
    const missing = goodsIn(d.cost).filter((g) => !have.has(g));
    if (missing.length) r.error(`${id} can never be built: its cost needs ${missing.join(', ')}`, FILE);
    for (const rec of recipesOf(d)) {
      const lacking = goodsIn(rec.input).filter((g) => !have.has(g));
      if (lacking.length) r.error(`${id}: recipe for ${rec.output || rec.effect} needs ${lacking.join(', ')}, which can never be had`, FILE);
    }
    if (d.worker && !d.kind.match(/^(military|watch)$/) && !TOOLS.some((t) => have.has(t))) r.error(`${id}: no tool can be made for its worker`, FILE);
  }
  // a tech that can never be afforded: needs a library, and the library has to be buildable
  if (!placeable.some(([, d]) => d.effect === 'research' || recipesOf(d).some((x) => x.effect === 'research'))) r.error('no building produces research points', FILE);
  for (const [id] of placeable) { const t = seen.get(id); if (t && !TECHS[t]) r.error(`${id}: unknown research ${t}`, FILE); }

  // 4. goods that are made but never used for anything
  const used = new Set([...FOODS, ...TOOLS, ...TROOPS, ...MOUNTS, ...USED_BY_CODE, ...Object.values(MOUNT_PARTS).flatMap(goodsIn)]);
  for (const [, d] of Object.entries(BUILDINGS)) { goodsIn(d.cost).forEach((g) => used.add(g)); for (const rec of recipesOf(d)) goodsIn(rec.input).forEach((g) => used.add(g)); }
  for (const u of Object.values(UPGRADES)) for (const c of u.costs) goodsIn(c).forEach((g) => used.add(g));
  for (const g of Object.keys(GOODS)) if (!used.has(g)) r.warn(`good "${g}" is never used: no recipe, building, upgrade or code needs it`, FILE);
  // buildings nothing can ever use the output of
  for (const [id, d] of placeable) for (const m of makes(d)) if (!used.has(m.output)) r.warn(`${id} makes "${m.output}", which nothing uses`, FILE);

  return r.found;
}
