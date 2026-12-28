// Settlers and how they stand about. The PEOPLE part fills this in.
import { ROLE_COLORS, drawSettler, swingPhase } from '../js/view/art.js';
import { IdleCrowd } from '../js/view/idle.js';
import { check, section, finish } from './report.js';

section('people');
check(typeof drawSettler === 'function' && typeof swingPhase === 'function', 'art.js still offers the settler drawing');
check(Object.keys(ROLE_COLORS).length > 0, 'trades have colours');
check(new IdleCrowd().poseOf({ id: 1 }) === null, 'no poses yet');

finish('people');
