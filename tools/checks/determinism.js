// Two players run the same rules on different machines (Chrome, Safari, ...) and must see the same game.
// tests/rules.test.js bans Math.random, the clock and the browser; this adds what else makes two machines drift:
// maths whose last digit differs between engines, locale-dependent text, and default sorting of numbers.
// It also plays the same short town twice, and a save-and-load of it, and compares the results.
import { read, gameFiles, stripComments, lineOf, reporter } from './lib.js';
import { World } from '../../js/sim/world.js';
import { makeSave, loadSave } from '../../js/sim/save.js';

// Results of these may differ in the last digit between engines; + - * / and sqrt are exact everywhere
const ENGINE_MATHS = /\bMath\s*\.\s*(sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|exp|expm1|log|log2|log10|log1p|pow|cbrt|hypot)\s*\(/g;

export async function run() {
  const r = reporter('determinism');
  for (const f of gameFiles().filter((x) => x.startsWith('js/sim/'))) {
    const t = stripComments(read(f));
    for (const m of t.matchAll(ENGINE_MATHS)) r.warn(`Math.${m[1]} can differ in the last digit between browsers; two players could drift apart`, f, lineOf(t, m.index));
    for (const m of t.matchAll(/[\w)\]]\s*\*\*\s*(?!2\b)[\w(]/g)) r.warn('** can differ between engines for non-whole exponents', f, lineOf(t, m.index));
    for (const m of t.matchAll(/\.(toLocale\w*|localeCompare)\s*\(|\bIntl\s*\./g)) r.error('locale-dependent text in the simulation: two players could get different results', f, lineOf(t, m.index));
    for (const m of t.matchAll(/\.sort\(\s*\)/g)) r.warn('.sort() with no comparator sorts numbers as text (10 before 9)', f, lineOf(t, m.index));
    for (const m of t.matchAll(/\.sort\(\s*\(\s*\)\s*=>/g)) r.error('a sort comparator that ignores its arguments', f, lineOf(t, m.index));
    for (const m of t.matchAll(/\bparseFloat\(|\bNumber\(\s*['"`]/g)) r.warn('parsing text in the simulation: is the text the same on every machine?', f, lineOf(t, m.index));
  }

  // play it
  const play = (seed, minutes) => {
    const w = new World(seed);
    const hq = w.hq();
    for (const type of ['woodcutter', 'stonecutter', 'sawmill', 'farm', 'mill', 'fisher']) {
      let spot = null;
      for (let d = 3; d < 10 && !spot; d++) for (let dy = -d; dy <= d && !spot; dy++) for (let dx = -d; dx <= d && !spot; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === d && !w.canPlace(type, hq.x + dx, hq.y + dy)) spot = [hq.x + dx, hq.y + dy];
      }
      if (spot) { w.queue({ type: 'place', building: type, x: spot[0], y: spot[1] }); w.step(); }
    }
    for (let i = 0; i < minutes * 60 * 10; i++) w.step();
    return w;
  };
  // what matters for play (the path-finder's scratch counters differ after a load and are not part of the game)
  const state = (w) => JSON.stringify([w.tick, w.stats, w.hq().stockOut, Array.from(w.wear.value), Array.from(w.map.trees), Array.from(w.map.fields),
    w.buildings.map((b) => [b.typeId, b.x, b.y, b.constructed, b.level, b.stockIn, b.stockOut, b.state]),
    w.settlers.map((s) => [s.cell, s.toCell, s.progress, s.pace, s.state, s.carrying, s.mount, s.jobGoods, s.path])]);
  try {
    for (const seed of [1, 20261212, 777]) {
      const a = play(seed, 2), b = play(seed, 2);
      if (state(a) !== state(b)) r.error(`seed ${seed}: the same game played twice ended differently (the simulation is not deterministic)`, 'js/sim');
      const c = loadSave(JSON.parse(JSON.stringify(makeSave(a))));
      for (let i = 0; i < 200; i++) { a.step(); c.step(); }
      if (state(a) !== state(c)) r.error(`seed ${seed}: a saved and re-opened game drifted from the original within 20 s`, 'js/sim/save.js');
    }
  } catch (e) {
    r.error(`could not play a test game: ${e.message}`, 'js/sim');
  }
  return r.found;
}
