// The land's own drawing: the yard and the borders. The LAND part fills this in.
import { Border } from '../js/view/border.js';
import { Yards } from '../js/view/yards.js';
import { check, section, finish } from './report.js';

section('land');
check(typeof new Yards().draw === 'function', 'yards can be drawn');
const border = new Border();
border.version = 5;
border.reset();
check(border.version === -1, 'reset makes the borders build again');

finish('land');
