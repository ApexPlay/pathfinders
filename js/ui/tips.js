// What a building's hover card says: one line on what it does, and one on where it can be built.
// Plain text from data.js alone, so it can be checked without a browser.
import { BUILDINGS, recipesOf, goodName } from '../data.js';

const goods = (d) => Object.entries(d || {}).map(([g, n]) => `${n > 1 ? `${n} ` : ''}${goodName(g).toLowerCase()}`);

/** One recipe as 'iron + coal → sword'; a building that eats adds 'food' to what goes in. */
function recipeText(def, r) {
  const ins = goods(r.input);
  if (def.eats) ins.push('food');
  const out = r.output ? `${r.yield > 1 ? `${r.yield} ` : ''}${goodName(r.output).toLowerCase()}` : (r.effect === 'heal' ? 'mends defenders' : r.effect === 'research' ? 'research points' : '');
  if (!out) return '';
  const body = ins.length ? `${ins.join(' + ')} → ${out}` : `makes ${out}`;
  return r.name ? `${r.name} (${body})` : body;
}

/** What the building does, in a line: its recipes (every one), or its job. */
export function roleSummary(typeId) {
  const def = BUILDINGS[typeId];
  if (!def) return '';
  if (def.resource === 'tree') return `Chops trees within ${def.radius} tiles → logs`;
  if (def.resource === 'rock') return `Breaks rocks within ${def.radius} tiles → stone`;
  if (def.resource === 'fruit') return `Picks ${def.yield > 1 ? `${def.yield} fruit at a time` : 'fruit'} within ${def.radius} tiles`;
  if (def.resource === 'fish') return `Catches fish within ${def.radius} tiles`;
  if (def.resource === 'game') return `Hunts game within ${def.radius} tiles → meat`;
  if (def.kind === 'farm') return `Sows and reaps up to ${def.maxFields} fields → grain (nothing grows in winter)`;
  if (def.kind === 'plant') return `Plants new trees within ${def.radius} tiles`;
  if (def.onMountain && !def.deposit) return 'Cuts stone from the mountain; it never runs out';
  const texts = recipesOf(def).map((r) => recipeText(def, r)).filter(Boolean);
  if (texts.length > 0) return texts.join(' or ');
  if (def.kind === 'housing') return `Houses ${def.housing} settlers`;
  if (def.kind === 'storage') return def.capacity ? `Stores ${def.capacity} goods near where they are made` : 'Stores your goods, troops and horses';
  if (def.kind === 'military') return `Claims land ${def.territory} tiles around; holds ${def.capacity} soldiers`;
  if (def.kind === 'watch') return `Holds ${def.capacity} archers; shoots ${def.range} tiles`;
  if (def.kind === 'post') return 'Swaps spare goods with a teammate who has one too';
  if (def.kind === 'decoration') return 'Prettier town; makes a festival last longer';
  if (def.kind === 'monument') return `Needs ${def.minSettlers} settlers; build and upgrade to Lv 3 to win`;
  return '';
}

/** Where it can go, when that is not obvious. */
export function placeNote(typeId) {
  const def = BUILDINGS[typeId];
  if (!def) return '';
  if (def.onShore) return 'Build on the coast of the open sea';
  if (def.onRiver) return 'Build on a river bank';
  if (def.deposit) return 'Build at the foot of a mountain, next to a seam';
  if (def.onMountain) return 'Build on a mountain edge';
  if (def.resource === 'fish') return 'Build on the shore, near fish';
  if (def.resource === 'tree') return 'Build near trees';
  if (def.resource === 'rock') return 'Build near rocks';
  if (def.resource === 'fruit') return 'Build near fruit bushes or trees';
  if (def.resource === 'game') return 'Build near wild game';
  if (def.kind === 'farm') return 'Needs open ground for its fields';
  if (def.kind === 'military' || def.kind === 'watch') return 'Needs a trained ' + (def.kind === 'watch' ? 'archer' : 'soldier') + ' from the headquarters';
  return '';
}
