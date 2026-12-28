// Sizes and colours of the buildings, and where their moving parts attach.

// --- Buildings --------------------------------------------------------------------
import * as wood from './bodies/wood.js';
import * as food from './bodies/food.js';
import * as work from './bodies/work.js';
import * as army from './bodies/army.js';

export const LIFT = 3; // height of the stone plinth the walls stand on
export const STYLES = {
  headquarters: { hw: 30, h: 26, roof: 22, wall: [0.94, 0.89, 0.78], roofCol: [0.76, 0.3, 0.22], tex: 'plaster' },
  storage: { hw: 28, h: 17, roof: 17, wall: [0.72, 0.54, 0.34], roofCol: [0.56, 0.38, 0.24], tex: 'plank' },
  house: { hw: 20, h: 18, roof: 15, wall: [0.93, 0.88, 0.76], roofCol: [0.74, 0.32, 0.22], tex: 'plaster' },
  woodcutter: { hw: 22, h: 16, roof: 15, wall: [0.92, 0.86, 0.74], roofCol: [0.74, 0.34, 0.22], tex: 'plaster' },
  forester: { hw: 20, h: 15, roof: 15, wall: [0.93, 0.88, 0.76], roofCol: [0.3, 0.48, 0.64], tex: 'plaster' },
  stonecutter: { hw: 22, h: 16, roof: 14, wall: [0.76, 0.75, 0.72], roofCol: [0.32, 0.46, 0.66], tex: 'stone' },
  sawmill: { hw: 26, h: 18, roof: 18, wall: [0.93, 0.87, 0.75], roofCol: [0.76, 0.34, 0.22], tex: 'plaster' },
  beekeeper: { hw: 19, h: 14, roof: 14, wall: [0.94, 0.89, 0.76], roofCol: [0.82, 0.54, 0.22], tex: 'plaster' },
  olive_grove: { hw: 21, h: 14, roof: 13, wall: [0.94, 0.89, 0.76], roofCol: [0.46, 0.58, 0.3], tex: 'plaster' },
  oil_press: { hw: 21, h: 15, roof: 14, wall: [0.82, 0.76, 0.64], roofCol: [0.64, 0.46, 0.24], tex: 'stone' },
  mage_hut: { hw: 18, h: 26, roof: 22, wall: [0.62, 0.56, 0.72], roofCol: [0.34, 0.26, 0.66], tex: 'stone' },
  library: { hw: 21, h: 20, roof: 16, wall: [0.95, 0.9, 0.79], roofCol: [0.3, 0.46, 0.68], tex: 'plaster' },
  healer: { hw: 20, h: 15, roof: 14, wall: [0.96, 0.94, 0.86], roofCol: [0.32, 0.62, 0.44], tex: 'plaster' },
  forager: { hw: 20, h: 14, roof: 15, wall: [0.93, 0.87, 0.75], roofCol: [0.74, 0.34, 0.24], tex: 'plaster' },
  fisher: { hw: 20, h: 14, roof: 14, wall: [0.92, 0.87, 0.76], roofCol: [0.32, 0.48, 0.66], tex: 'plaster' },
  farm: { hw: 28, h: 15, roof: 16, wall: [0.94, 0.88, 0.76], roofCol: [0.78, 0.34, 0.22], tex: 'plaster' },
  water_mill: { hw: 22, h: 20, roof: 16, wall: [0.84, 0.79, 0.69], roofCol: [0.32, 0.46, 0.64], tex: 'stone' },
  mill: { hw: 20, h: 32, roof: 12, wall: [0.94, 0.9, 0.81], roofCol: [0.64, 0.36, 0.24], tex: 'stone' },
  bakery: { hw: 22, h: 16, roof: 15, wall: [0.95, 0.9, 0.78], roofCol: [0.3, 0.46, 0.68], tex: 'plaster' },
  pig_farm: { hw: 24, h: 13, roof: 13, wall: [0.92, 0.86, 0.74], roofCol: [0.76, 0.38, 0.28], tex: 'plaster' },
  horse_stable: { hw: 27, h: 15, roof: 14, wall: [0.92, 0.86, 0.74], roofCol: [0.68, 0.32, 0.22], tex: 'plaster' },
  camel_stable: { hw: 27, h: 16, roof: 11, wall: [0.9, 0.8, 0.6], roofCol: [0.76, 0.54, 0.3], tex: 'stone' },
  carriage_works: { hw: 27, h: 16, roof: 13, wall: [0.93, 0.87, 0.75], roofCol: [0.32, 0.46, 0.64], tex: 'plaster' },
  shipyard: { hw: 27, h: 15, roof: 12, wall: [0.82, 0.74, 0.6], roofCol: [0.28, 0.46, 0.66], tex: 'plank' },
  cattle_farm: { hw: 26, h: 15, roof: 15, wall: [0.93, 0.88, 0.76], roofCol: [0.76, 0.32, 0.22], tex: 'plaster' },
  goat_farm: { hw: 24, h: 14, roof: 14, wall: [0.94, 0.88, 0.76], roofCol: [0.34, 0.48, 0.64], tex: 'plaster' },
  chicken_coop: { hw: 21, h: 12, roof: 13, wall: [0.94, 0.88, 0.75], roofCol: [0.78, 0.4, 0.24], tex: 'plaster' },
  dairy: { hw: 20, h: 15, roof: 14, wall: [0.96, 0.92, 0.83], roofCol: [0.32, 0.5, 0.7], tex: 'plaster' },
  cheesery: { hw: 20, h: 15, roof: 14, wall: [0.95, 0.9, 0.78], roofCol: [0.8, 0.56, 0.22], tex: 'plaster' },
  butcher: { hw: 21, h: 15, roof: 14, wall: [0.94, 0.88, 0.77], roofCol: [0.74, 0.28, 0.22], tex: 'plaster' },
  gold_mine: { hw: 19, h: 12, roof: 9, wall: [0.58, 0.52, 0.42], roofCol: [0.84, 0.68, 0.22], tex: 'stone' },
  hunter: { hw: 19, h: 13, roof: 14, wall: [0.62, 0.46, 0.3], roofCol: [0.4, 0.48, 0.26], tex: 'log' },
  quarry: { hw: 19, h: 12, roof: 9, wall: [0.74, 0.73, 0.7], roofCol: [0.46, 0.52, 0.62], tex: 'stone' },
  coal_mine: { hw: 19, h: 12, roof: 9, wall: [0.46, 0.42, 0.38], roofCol: [0.34, 0.26, 0.22], tex: 'stone' },
  iron_mine: { hw: 19, h: 12, roof: 9, wall: [0.54, 0.48, 0.42], roofCol: [0.62, 0.32, 0.22], tex: 'stone' },
  copper_mine: { hw: 19, h: 12, roof: 9, wall: [0.58, 0.5, 0.4], roofCol: [0.28, 0.52, 0.46], tex: 'stone' },
  smelter: { hw: 22, h: 20, roof: 10, wall: [0.6, 0.54, 0.5], roofCol: [0.34, 0.36, 0.44], tex: 'stone' },
  toolsmith: { hw: 20, h: 15, roof: 14, wall: [0.93, 0.87, 0.75], roofCol: [0.34, 0.46, 0.62], tex: 'plaster' },
  weaponsmith: { hw: 21, h: 15, roof: 13, wall: [0.6, 0.58, 0.6], roofCol: [0.34, 0.36, 0.48], tex: 'stone' },
  barracks: { hw: 26, h: 17, roof: 14, wall: [0.92, 0.86, 0.74], roofCol: [0.74, 0.28, 0.22], tex: 'plaster' },
  stronghold: { hw: 30, h: 28, roof: 22, wall: [0.54, 0.54, 0.6], roofCol: [0.26, 0.4, 0.74], tex: 'stone' },
  archery_range: { hw: 25, h: 13, roof: 13, wall: [0.92, 0.86, 0.74], roofCol: [0.32, 0.52, 0.3], tex: 'plaster' },
  watchtower: { hw: 13, h: 46, roof: 16, wall: [0.68, 0.5, 0.32], roofCol: [0.36, 0.52, 0.28], tex: 'log' },
  trading_post: { hw: 21, h: 14, roof: 14, wall: [0.94, 0.89, 0.77], roofCol: [0.76, 0.3, 0.22], tex: 'plaster' },
  bench: { hw: 12, h: 8, roof: 0, wall: [0.55, 0.38, 0.22], roofCol: [0.5, 0.35, 0.2], tex: 'plank', deco: 'bench' },
  lamp_post: { hw: 9, h: 28, roof: 0, wall: [0.25, 0.22, 0.22], roofCol: [0.4, 0.3, 0.2], tex: 'stone', deco: 'lamp' },
  flower_bed: { hw: 14, h: 5, roof: 0, wall: [0.4, 0.28, 0.16], roofCol: [0.5, 0.3, 0.3], tex: 'plank', deco: 'flowers' },
  fountain: { hw: 18, h: 18, roof: 0, wall: [0.72, 0.72, 0.72], roofCol: [0.5, 0.6, 0.8], tex: 'stone', deco: 'fountain' },
  monument: { hw: 26, h: 52, roof: 28, wall: [0.94, 0.91, 0.83], roofCol: [0.88, 0.72, 0.26], tex: 'stone' },
  guard_tower: { hw: 15, h: 42, roof: 0, wall: [0.82, 0.79, 0.73], roofCol: [0.56, 0.54, 0.52], tex: 'stone' },
  explorer_post: { hw: 22, h: 15, roof: 15, wall: [0.93, 0.87, 0.75], roofCol: [0.3, 0.54, 0.38], tex: 'plaster' },
  workshop: { hw: 25, h: 17, roof: 15, wall: [0.95, 0.9, 0.78], roofCol: [0.76, 0.34, 0.22], tex: 'plaster' },
  thief_den: { hw: 20, h: 14, roof: 13, wall: [0.48, 0.46, 0.52], roofCol: [0.26, 0.24, 0.36], tex: 'stone' },
};
// Buildings are drawn bigger than the sizes above, mostly taller, so that a settler
// stands about half as high as a small house without the houses crowding their neighbours.
const WIDER = 1.15;
const TALLER = 1.6;
const ROOFIER = 1.35;
const BODY_FILES = [wood, food, work, army];
/** Where each body's moving parts, flag and smoke sit. */
const ANCHORS = Object.assign({}, ...BODY_FILES.map((f) => f.ANCHORS));
for (const f of BODY_FILES) {
  for (const [typeId, fix] of Object.entries(f.STYLE_FIX)) Object.assign(STYLES[typeId], fix);
}

const TOWER_TALLER = 1.3; // towers are tall already
for (const [typeId, st] of Object.entries(STYLES)) {
  const tower = typeId === 'watchtower' || typeId === 'guard_tower';
  st.hw = Math.round(st.hw * WIDER);
  st.h = Math.round(st.h * (tower ? TOWER_TALLER : TALLER));
  st.roof = Math.round(st.roof * ROOFIER);
}
const DEFAULT_STYLE = { hw: 22, h: 16, roof: 14, wall: [0.7, 0.6, 0.5], roofCol: [0.5, 0.3, 0.3], tex: 'plank' };
export const styleOf = (typeId) => STYLES[typeId] || DEFAULT_STYLE;

/** Where the flag and the moving parts attach, relative to the building's ground point. */
export function anchorsOf(typeId) {
  const st = styleOf(typeId);
  const flag = [0, -LIFT - st.h - st.roof - st.roof * 0.05];
  const own = ANCHORS[typeId];
  return { flag, ...(typeof own === 'function' ? own(st) : own) };
}
