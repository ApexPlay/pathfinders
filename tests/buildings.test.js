// Building sizes, colours and badges. The BUILDINGS part fills this in.
import { STYLES, styleOf, anchorsOf } from '../js/view/styles.js';
import { Badges } from '../js/view/badges.js';
import { check, section, finish } from './report.js';

section('buildings');
check(styleOf('house') === STYLES.house, 'styleOf finds a building');
check(styleOf('no_such_building').hw > 0, 'styleOf has a default');
check(Object.keys(STYLES).every((id) => anchorsOf(id).chimney.every(Number.isFinite)), 'every style has anchors');
check(typeof new Badges().draw === 'function', 'badges can be drawn');

finish('buildings');
