// Things to find: ruins, buried treasure, caves and shipwrecks scattered over the island. A find
// is yours when your border grows over it: the reward goes to the headquarters and the marker
// goes away. Where they lie follows from the seed alone, so a replay or a saved town agrees.
import { add } from './building.js';
import { goodName } from '../data.js';
import { MOUNTAIN } from './map.js';
import { chance } from './seasons.js';

export const FINDS = {
  ruins: { name: 'Ancient ruins', reward: { plank: 8, stone: 8 }, text: 'You found ancient ruins and carted off the good timber and stone' },
  treasure: { name: 'Buried treasure', reward: { gold: 4 }, text: 'You dug up buried treasure: a chest of gold' },
  cave: { name: 'A cave', reward: { iron: 3, coal: 4 }, text: 'You found a cave with iron and coal inside' },
  wreck: { name: 'A shipwreck', reward: { plank: 8, iron: 2 }, text: 'A shipwreck lies on the shore. You salvaged what you could' },
};
const ORDER = ['ruins', 'treasure', 'cave', 'wreck'];
export const FIND_COUNT = 12;
const NEAR = 14;   // no closer than this to any headquarters, so none is in a starting town
const FAR = 48;    // and not so far that nobody could ever grow to it
const APART = 11;  // between one find and the next

const rewardText = (r) => Object.entries(r).map(([g, n]) => `${n} ${goodName(g).toLowerCase()}`).join(' and ');

/** The finds for a new world: [{ cell, kind, by }], `by` being who found it (0 = nobody yet). */
export function placeFinds(world) {
  const m = world.map;
  const W = m.width;
  const starts = world.hqIds.map((id) => world.buildings[id]).filter(Boolean).map((b) => [b.cell % W, (b.cell / W) | 0]);
  if (!starts.length) return [];
  const finds = [];
  const free = (x, y) => {
    if (!m.isGrass(x, y)) return false;
    const i = m.idx(x, y);
    return m.isClear(i) && !m.plants[i] && !m.decor[i] && !m.game[i] && !world.occupancy.has(i);
  };
  const touchesMountain = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => m.inBounds(x + dx, y + dy) && m.terrain[m.idx(x + dx, y + dy)] === MOUNTAIN);
  const fits = (x, y, kind) => {
    if (!free(x, y)) return false;
    if (kind === 'wreck' && !m.nextToWater(x, y)) return false;
    if (kind === 'cave' && !touchesMountain(x, y)) return false;
    if (kind !== 'wreck' && m.nextToWater(x, y)) return false;
    const d = (px, py) => Math.max(Math.abs(x - px), Math.abs(y - py));
    if (starts.some(([sx, sy]) => d(sx, sy) < NEAR) || !starts.some(([sx, sy]) => d(sx, sy) <= FAR)) return false;
    return finds.every((f) => d(f.cell % W, (f.cell / W) | 0) >= APART);
  };
  for (let k = 0; k < FIND_COUNT; k++) {
    const kind = ORDER[k % ORDER.length];
    for (let attempt = 0; attempt < 600; attempt++) {
      const x = Math.floor(chance(world.seed, 400 + k, attempt * 2) * W);
      const y = Math.floor(chance(world.seed, 400 + k, attempt * 2 + 1) * m.height);
      if (fits(x, y, kind)) { finds.push({ cell: m.idx(x, y), kind, by: 0 }); break; }
    }
  }
  return finds;
}

/** Twice a second: any find a human player's border now covers is theirs. */
export function updateFinds(world) {
  if (world.tick % 5 !== 0) return;
  const W = world.map.width;
  for (const f of world.finds) {
    if (f.by) continue;
    const owner = world.territory.ownerAt(f.cell % W, (f.cell / W) | 0);
    if (!owner || !world.humans.includes(owner) || !world.hq(owner)) continue;
    f.by = owner;
    const def = FINDS[f.kind];
    for (const good in def.reward) add(world.hq(owner).stockOut, good, def.reward[good]);
    world.say(owner, `${def.text}: ${rewardText(def.reward)}`);
  }
}
