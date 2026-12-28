// The land's own drawing: the yards, the borders and the quiet scenery.
import { Border } from '../js/view/border.js';
import { Yards, wearLevel } from '../js/view/yards.js';
import { quiet } from '../js/view/nature.js';
import { check, section, finish } from './report.js';

section('land');
check(typeof new Yards().draw === 'function', 'yards can be drawn');
const border = new Border();
border.version = 5;
border.reset();
check(border.version === -1, 'reset makes the borders build again');

border.ease(true, 0);
for (let i = 1; i <= 6; i++) border.ease(true, i * 0.05);
check(border.k === 1, 'the borders are fully forward a quarter second into placing');
for (let i = 7; i <= 12; i++) border.ease(false, i * 0.05);
check(border.k === 0, 'and fully back a quarter second after');

// wear.value indexed by cell, as the sim keeps it
const W = 10;
const value = new Uint16Array(W * W);
const world = { map: { inBounds: (x, y) => x >= 0 && y >= 0 && x < W && y < W, idx: (x, y) => y * W + x }, wear: { value } };
const b = { x: 4, y: 4 };
check(wearLevel(world, b) === 0, 'a new building has no yard');
for (const [wear, level] of [[59, 0], [60, 1], [300, 2], [800, 3]]) {
  value[5 * W + 6] = wear; // beside the door cell
  check(wearLevel(world, b) === level, `wear ${wear} beside the door gives yard ${level}`);
}

const grass = [0.52, 0.64, 0.38];
check(quiet([0, 0, 0], 1).every((v, i) => Math.abs(v - grass[i]) < 1e-9), 'quiet() mixes toward grass');

finish('land');
