// The roof tap, where the card goes, and a card for every building kind.
// There is no DOM here: a few stand-in elements are enough.
import { BUILDINGS } from '../js/data.js';
import { Building } from '../js/sim/building.js';
import { toWorld } from '../js/view/iso.js';
import { styleOf } from '../js/view/art.js';
import { pick } from '../js/view/pick.js';
import { Card, placeCard, CARD_W } from '../js/ui/card.js';
import { check, section, finish } from './report.js';

function made(typeId, x, y, over = {}) {
  const b = Object.create(Building.prototype);
  Object.assign(b, {
    typeId, def: BUILDINGS[typeId], x, y, player: 0, constructed: true, demolished: false, razed: false,
    paused: false, cutOff: 0, workTimer: 0, workerId: -1, noTool: false, needs: null, empty: false,
    claimed: false, recipe: 0, stockIn: {}, stockOut: {}, delivered: {}, incoming: {}, garrison: [], level: 0,
    buildProgress: 0,
  }, over);
  return b;
}

const map = { inBounds: (x, y) => x >= 0 && y >= 0 && x < 40 && y < 40, idx: (x, y) => y * 40 + x };
const townOf = (buildings) => ({
  map, buildings, viewer: 0, fogOn: false, tick: 10, humans: [], settlers: [],
  buildingAt: (i) => buildings.find((b) => map.idx(b.x, b.y) === i) || null,
});

section('pick');
const back = made('house', 10, 10);
const front = made('house', 11, 11);
const town = townOf([back, front]);
const p = toWorld(10, 10);
const st = styleOf('house');
const behind = { x: 9, y: 9 };
const roofY = p.y - st.h - st.roof;
const got = (world, wx, wy, cell, near) => pick(world, wx, wy, cell, near);
check(got(townOf([back]), p.x, roofY, behind).x === 10, 'a tap on the roof, above its cell, finds the building');
const q = toWorld(11, 11);
// a point inside both pictures, if the two overlap
const overlapY = (q.y - st.h - st.roof + p.y) / 2;
check(overlapY <= p.y && got(town, p.x, overlapY, behind).x === 11, 'the front-most of two wins');
check(got(town, p.x, overlapY, { x: 10, y: 10 }).x === 10, 'the building on the tapped cell wins');
check(got(town, p.x, roofY, behind, true) === behind, 'a settler under the finger beats a roof');
check(got(town, p.x + 500, p.y, behind) === behind, 'empty ground is just the cell');

section('placement');
const base = { sy: 300, hw: 30, w: CARD_W, h: 160, screenW: 1200, top: 60, bottom: 700 };
const right = placeCard({ ...base, sx: 400 });
check(right.side === 'right' && right.x === 442 && right.y === 220, 'on the right with a gap');
const left = placeCard({ ...base, sx: 1100 });
check(left.side === 'left' && left.x === 1100 - 30 - 12 - CARD_W, 'on the left when it would leave the screen');
check(placeCard({ ...base, sx: 400, sy: 70 }).y === 68, 'clear of the top bar');
check(placeCard({ ...base, sx: 400, sy: 695 }).y === 700 - 8 - 160, 'clear of the bottom bar');

section('a card for every building kind');
function element() {
  const node = {
    children: [], style: {}, hidden: false, textContent: '', className: '', offsetHeight: 150,
    classList: { toggle() {} },
    append(...kids) { node.children.push(...kids); },
    setAttribute() {},
    addEventListener() {},
    getBoundingClientRect: () => ({ top: 700, bottom: 60 }),
  };
  return node;
}
const body = element();
const doc = { body, createElement: element, getElementById: () => null, addEventListener() {} };
const win = { innerWidth: 1200, innerHeight: 800, performance: { now: () => 0 } };
const world = townOf([]);
const hud = { world, selected: null, armed: null, describe: (b) => b.name, confirmText: () => 'Confirm demolish?', select(b) { this.selected = b; } };
const card = new Card({
  hud, world, doc, win, ui: {}, icon: element,
  view: { cam: { zoom: 1 }, cellToScreen: () => [500, 400] },
});
let t = 0;
let broken = '';
for (const typeId of Object.keys(BUILDINGS)) {
  for (const over of [{}, { constructed: false }, { player: 1 }, { razed: true }]) {
    try {
      hud.selected = made(typeId, 5, 5, over);
      card.update((t += 1000));
      card.expanded = true;
      card.update((t += 1000));
      if (card.root.hidden) broken += ` ${typeId}:hidden`;
    } catch (e) {
      broken += ` ${typeId}:${e.message}`;
    }
  }
}
check(!broken, `no exception${broken}`);
hud.armed = { id: undefined };
card.update((t += 1000));
check(card.stateText.textContent === 'Confirm demolish?', 'the armed text takes the state line');
card.close();
check(card.root.hidden && hud.selected === null, 'closing drops the selection');

finish('card');
