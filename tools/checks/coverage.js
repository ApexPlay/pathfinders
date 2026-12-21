// Every building, good and research step needs its name, its look and its text; and the art tables must not
// keep entries for things that no longer exist.
import { BUILDINGS, GOODS, TECHS, UPGRADES, recipesOf } from '../../js/data.js';
import { STYLES, ROLE_COLORS, goodBody } from '../../js/view/art.js';
import { roleSummary, placeNote } from '../../js/ui/tips.js';
import { reporter } from './lib.js';

export async function run() {
  const r = reporter('coverage');
  const ids = Object.keys(BUILDINGS);
  const drawing = goodBody.toString();

  for (const id of ids) {
    if (!Object.hasOwn(STYLES, id)) r.error(`building ${id} has no look in STYLES`, 'js/view/art.js');
    const text = roleSummary(id);
    if (!text) r.error(`building ${id} has no hover-card line (roleSummary)`, 'js/ui/tips.js');
    else if (/undefined|NaN|\[object/.test(text + placeNote(id))) r.error(`building ${id}: hover card reads "${text}"`, 'js/ui/tips.js');
  }
  for (const id of Object.keys(STYLES)) if (!BUILDINGS[id]) r.warn(`STYLES has "${id}", which is not a building`, 'js/view/art.js');

  const workers = new Set(ids.map((id) => BUILDINGS[id].worker).filter(Boolean));
  for (const w of Object.keys(ROLE_COLORS)) if (!workers.has(w) && !['carrier', 'builder', 'scholar'].includes(w)) r.warn(`ROLE_COLORS has "${w}", which is not any building's worker`, 'js/view/art.js');

  for (const m of drawing.matchAll(/case '(\w+)':/g)) if (!Object.hasOwn(GOODS, m[1])) r.warn(`goodBody draws "${m[1]}", which is not a good`, 'js/view/art.js');

  // names: shown to the player, so they must exist, differ, and be short enough for a button
  const names = new Map();
  const note = (what, id, name) => {
    if (!name || typeof name !== 'string') return r.error(`${what} ${id} has no name`, 'js/data.js');
    if (name.length > 24) r.warn(`${what} ${id}: name "${name}" is long (${name.length} letters) and may not fit a button`, 'js/data.js');
    const key = name.toLowerCase();
    if (names.has(key) && names.get(key).split(' ')[0] === what) r.error(`two ${what}s are both called "${name}" (${names.get(key).split(' ')[1]} and ${id})`, 'js/data.js');
    else names.set(key, `${what} ${id}`);
  };
  for (const [id, d] of Object.entries(BUILDINGS)) note('building', id, d.name);
  for (const [id, g] of Object.entries(GOODS)) note('good', id, g.name);
  for (const [id, t] of Object.entries(TECHS)) { note('research', id, t.name); if (!t.gives) r.warn(`research ${id} has no "gives" text for the Research panel`, 'js/data.js'); }

  // named recipes of one building must be named differently
  for (const [id, d] of Object.entries(BUILDINGS)) {
    const seen = new Set();
    for (const rec of recipesOf(d)) if (rec.name) { if (seen.has(rec.name)) r.error(`${id}: two recipes are called "${rec.name}"`, 'js/data.js'); seen.add(rec.name); }
    if (recipesOf(d).length > 1 && recipesOf(d).some((x) => x.name) && !recipesOf(d).every((x) => x.name)) r.warn(`${id}: some recipes have a name and some do not`, 'js/data.js');
  }
  for (const id of Object.keys(UPGRADES)) if (!roleSummary(id)) r.warn(`${id} can be upgraded but has no hover-card text`, 'js/ui/tips.js');
  return r.found;
}
