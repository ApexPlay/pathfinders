// Balance sanity. Gives every good a "labour cost": worker ticks needed to make one, counting everything that
// goes into it, then looks for things that cannot be intended: an upgrade that costs less than the one before,
// a research step cheaper than the step it needs, one recipe strictly better than its sibling.
// Run  npm run check -- --checks balance --table  to print the numbers.
import { BUILDINGS, GOODS, UPGRADES, TECHS, recipesOf } from '../../js/data.js';
import { reporter } from './lib.js';
import { makes, goodsIn } from './chains.js';

const FILE = 'js/data.js';

/** Worker ticks one pass of a building takes (farms: sowing and picking; the field's growing time is free). */
const passTicks = (d) => (d.kind === 'farm' ? d.workTicks + (d.pickTicks || 0) : d.workTicks + (d.restTicks || 0));

export function labourCosts() {
  const cost = {};
  const via = {};
  for (let changed = true, n = 0; changed && n < 100; n++) {
    changed = false;
    for (const [id, d] of Object.entries(BUILDINGS)) {
      if (d.placeable === false || !d.workTicks) continue;
      for (const m of makes(d)) {
        const inputs = goodsIn(m.input);
        if (!inputs.every((g) => cost[g] !== undefined)) continue;
        const c = (passTicks(d) + inputs.reduce((s, g) => s + cost[g] * m.input[g], 0)) / m.yield;
        if (cost[m.output] === undefined || c < cost[m.output] - 1e-9) { cost[m.output] = c; via[m.output] = id; changed = true; }
      }
    }
  }
  return { cost, via };
}

const worth = (goods, cost) => Object.entries(goods).reduce((s, [g, n]) => s + (cost[g] ?? 0) * n, 0);

export async function run({ table } = {}) {
  const r = reporter('balance');
  const { cost, via } = labourCosts();

  // upgrades must cost more each level
  for (const [id, u] of Object.entries(UPGRADES)) {
    const totals = u.costs.map((c) => worth(c, cost));
    totals.slice(1).forEach((t, i) => { if (t <= totals[i]) r.warn(`upgrade of ${id}: level ${i + 2} (${Math.round(t)} ticks of work in goods) costs no more than level ${i + 1} (${Math.round(totals[i])})`, FILE); });
    const base = BUILDINGS[id] && worth(BUILDINGS[id].cost, cost);
    if (base && totals[0] > base * 4) r.warn(`upgrade of ${id}: level 1 costs ${(totals[0] / base).toFixed(1)}x the building itself`, FILE);
  }
  // research: a step should not cost less than a step it needs
  for (const [id, t] of Object.entries(TECHS)) for (const n of t.needs) if (TECHS[n] && TECHS[n].cost > t.cost) r.warn(`research ${id} (${t.cost} points) is cheaper than ${n} (${TECHS[n].cost}), which it needs`, FILE);

  // within one building: a recipe that is better in every way than another for the same output
  for (const [id, d] of Object.entries(BUILDINGS)) {
    const recs = recipesOf(d).filter((x) => x.output);
    for (const a of recs) for (const b of recs) {
      if (a === b || a.output !== b.output) continue;
      const ay = a.yield || 1, by = b.yield || 1;
      const subset = goodsIn(a.input).every((g) => (b.input?.[g] || 0) >= a.input[g]);
      const strictly = goodsIn(b.input).some((g) => (a.input?.[g] || 0) < b.input[g]) || ay > by;
      if (subset && ay >= by && strictly) r.warn(`${id}: the recipe using ${JSON.stringify(a.input)} is better than the one using ${JSON.stringify(b.input)} in every way, so nobody would pick the second`, FILE);
    }
  }

  // two buildings of the same worker kind that make the same good: the dearer should not be slower AND costlier
  const byGood = {};
  for (const [id, d] of Object.entries(BUILDINGS)) if (d.placeable !== false) for (const m of makes(d)) (byGood[m.output] ||= []).push({ id, d, m });
  for (const [g, list] of Object.entries(byGood)) for (const a of list) for (const b of list) {
    if (a.id >= b.id || recipesOf(a.d).length > 1 || recipesOf(b.d).length > 1) continue;
    const ta = passTicks(a.d) / a.m.yield, tb = passTicks(b.d) / b.m.yield;
    const ca = worth(a.d.cost, cost), cb = worth(b.d.cost, cost);
    const [slow, fast] = ta > tb ? [a, b] : [b, a];
    if (Math.min(ta, tb) !== Math.max(ta, tb) && worth(slow.d.cost, cost) >= worth(fast.d.cost, cost) && JSON.stringify(slow.m.input) === JSON.stringify(fast.m.input) && !slow.d.onMountain && !fast.d.onMountain && !slow.d.onRiver && !fast.d.onRiver && !slow.d.onShore && !fast.d.onShore && slow.d.worker === fast.d.worker && ca !== cb) {
      r.warn(`${slow.id} makes ${g} more slowly than ${fast.id} and costs no less to build`, FILE);
    }
  }

  if (table) {
    const rows = Object.keys(GOODS).filter((g) => cost[g] !== undefined).sort((a, b) => cost[a] - cost[b]);
    console.log('\nLabour cost of one good (worker ticks, inputs included):');
    for (const g of rows) console.log(`  ${g.padEnd(13)} ${String(Math.round(cost[g])).padStart(6)}   from ${via[g]}`);
    console.log('\nBuilding cost, in the same ticks:');
    for (const [id, d] of Object.entries(BUILDINGS).filter(([, d]) => d.placeable !== false).sort((a, b) => worth(a[1].cost, cost) - worth(b[1].cost, cost))) {
      const up = UPGRADES[id] ? `   upgrades: ${UPGRADES[id].costs.map((c) => Math.round(worth(c, cost))).join(' / ')}` : '';
      console.log(`  ${id.padEnd(15)} ${String(Math.round(worth(d.cost, cost))).padStart(6)}${up}`);
    }
    console.log('');
  }
  return r.found;
}
