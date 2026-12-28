// What a building is doing right now, for the card, the map badges and the
// animations. Pure: it reads the building and never writes to it.
//
// The wants agree with Hud.waitingKind, which says the same things from the
// workers' side ('materials' there is 'input' here).
import { FOODS, recipesOf } from '../data.js';
import { OUTPUT_CAP, missingInputs } from '../sim/building.js';

const CALM = new Set(['housing', 'decoration', 'monument', 'storage']);

const out = (mode, want = null, good = null) => ({ mode, want, good });

const mostHeld = (stock) => {
  let best = null;
  for (const [g, n] of Object.entries(stock)) if (n > 0 && (!best || n > stock[best])) best = g;
  return best;
};

/** The recipe under way, or the first one. */
export function recipeOf(b) {
  const recipes = recipesOf(b.def);
  return recipes[b.recipe] || recipes[0];
}

export function stateOf(b, tick, foods = FOODS) {
  if (!b.constructed) {
    const good = Object.keys(b.cost).find((g) => b.missingForConstruction(g) > 0);
    return good ? out('site', 'materials', good) : out('site');
  }
  if (b.paused) return out('paused');
  if (CALM.has(b.kind)) return out('calm');
  const troops = b.kind === 'military' || b.kind === 'watch';
  // a tower only ever wants somebody to man it, and a trading post wants nothing
  if (!troops && b.kind !== 'post' && b.cutOff > tick) return out('stopped', 'cutoff');
  if (b.working || b.workTimer > 0) return out('working');
  // below -1 is a tower that was captured: manned, with no worker of its own
  if (b.kind === 'post' || b.workerId < -1) return out('idle');
  if (troops && b.workerId !== -1) return out('idle');
  if (b.noTool && b.workerId === -1) {
    // a trained soldier or archer is a person, not a tool
    const person = b.needs === 'soldier' || b.needs === 'archer';
    return out('stopped', person ? 'worker' : 'tool', b.needs);
  }
  if (troops || b.needsWorker()) return out('stopped', 'worker');
  // a workshop with nothing to take in says so, however much it has made
  const convert = b.kind === 'convert';
  if (!convert && b.totalOut() >= OUTPUT_CAP) return out('stopped', 'full', mostHeld(b.stockOut));
  const recipes = recipesOf(b.def);
  if (recipes.every((r) => missingInputs(b, foods, r.input || {}).length)) {
    return out('stopped', 'input', missingInputs(b, foods, recipeOf(b).input || {})[0]);
  }
  if (!convert && b.empty) return out('stopped', 'empty');
  return out('idle');
}
