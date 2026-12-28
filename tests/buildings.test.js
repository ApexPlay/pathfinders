import { STYLES, styleOf, anchorsOf } from '../js/view/styles.js';
import { BODIES, pileLayout, pileSpots } from '../js/view/buildings.js';
import { BUILDINGS } from '../js/data.js';
import { Badges } from '../js/view/badges.js';
import { check, section, finish } from './report.js';

section('buildings');
const ids = Object.keys(BUILDINGS);
const own = ids.filter((id) => !STYLES[id]?.deco && id !== 'monument');
const missing = own.filter((id) => !BODIES[id]);
check(!missing.length, `every building has its own body (missing: ${missing})`);
check(new Set(own.map((id) => BODIES[id])).size === own.length, 'no two share a body');
const big = ids.filter((id) => id !== 'headquarters' && styleOf('headquarters').hw < 1.35 * styleOf(id).hw);
check(!big.length, `the headquarters is far bigger than the rest (too close: ${big})`);
check(ids.every((id) => Object.values(anchorsOf(id)).flat(3).every((v) => typeof v !== 'number' || Number.isFinite(v))), 'anchors are numbers');
check(typeof Badges === 'function', 'badges load');

section('piles');
const spots = (stock) => pileLayout(stock).map((p) => pileSpots(p.count, p.rows).length);
check(spots({}).length === 0 && spots({ plank: 0 }).length === 0, 'nothing to show for an empty store');
check(`${spots({ plank: 1 })}` === '1', 'one item');
check(`${spots({ plank: 8 })}` === '8', 'a full store shows all eight');
check(`${spots({ plank: 7, log: 2 })}` === '5,2', 'two goods, five at most each');
finish('buildings');
