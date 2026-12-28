// The HUD helpers that need no browser: what the guide rings next.
import { Guide, nextTap } from '../js/ui/guide.js';
import { World } from '../js/sim/world.js';
import { BUILDINGS } from '../js/data.js';
import { check, finish, section } from './report.js';

const TABS = [['woodcutter', 'sawmill'], ['farm', 'mill', 'water_mill', 'bakery', 'explorer_post', 'workshop'],
  ['coal_mine', 'iron_mine', 'smelter'], ['weaponsmith', 'barracks', 'guard_tower'], ['house', 'bench']];

const state = (over) => ({
  goal: 0, built: {}, sites: {}, decorations: 0, locked: {}, short: {}, cellFor: () => 7, tabs: TABS, openTab: 0,
  mode: '', noRoom: false, festivalReady: false, sawmillWaits: false, stuckCell: -1, cardOpened: false,
  paused: false, nothingDone: false, busy: false, ...over,
});
const is = (over, want, what) => {
  const got = nextTap(state(over));
  check(JSON.stringify(got) === JSON.stringify(want), `${what} (got ${JSON.stringify(got)})`);
};
const card = (type) => ({ el: `#build button[data-mode="${type}"]` });
const tab = (n) => ({ el: `#build .tabs .tab:nth-of-type(${n})` });
const made = (...types) => Object.fromEntries(types.map((t) => [t, 1]));

section('build steps');
is({ openTab: 4 }, tab(1), 'closed tab first');
is({}, card('woodcutter'), 'then the card');
is({ mode: 'woodcutter' }, { cell: 7 }, 'then a spot on the map');
is({ mode: 'woodcutter', cellFor: () => -1 }, null, 'no spot, no ring');
is({ mode: 'farm' }, null, 'another building chosen');
is({ mode: 'demolish' }, null, 'demolishing');
is({ short: { woodcutter: true } }, null, 'unaffordable');
is({ locked: { woodcutter: true } }, { el: '#researchbtn' }, 'locked by research');
is({ busy: true }, null, 'busy');
is({ goal: null }, null, 'all goals done');

section('goals');
is({ built: made('woodcutter') }, card('sawmill'), '0: the missing sawmill');
is({ built: made('sawmill') }, card('woodcutter'), '0: the missing woodcutter');
is({ sites: made('woodcutter', 'sawmill') }, null, '0: both being built');
is({ goal: 1, built: made('woodcutter', 'sawmill') }, null, '1: logs arriving');
is({ goal: 1, built: made('woodcutter', 'sawmill'), sawmillWaits: true }, card('woodcutter'), '1: second woodcutter');
is({ goal: 1, built: { woodcutter: 2 }, sawmillWaits: true }, null, '1: already two');
is({ goal: 1, built: made('woodcutter'), sites: made('woodcutter'), sawmillWaits: true }, null, '1: second being built');
is({ goal: 2, openTab: 4 }, card('house'), '2: house');
is({ goal: 2, openTab: 4, sites: made('house') }, null, '2: house being built');
for (const goal of [3, 12]) {
  is({ goal, openTab: 4 }, null, `${goal}: there is room`);
  is({ goal, openTab: 4, noRoom: true, built: made('house') }, card('house'), `${goal}: no room`);
}
is({ goal: 4, openTab: 1 }, card('farm'), '4: farm');
is({ goal: 4, built: made('farm') }, null, '4: farm stands');
is({ goal: 5, openTab: 1 }, card('farm'), '5: farm');
is({ goal: 5, openTab: 1, built: made('farm') }, card('mill'), '5: mill');
is({ goal: 5, openTab: 1, built: made('farm', 'water_mill') }, card('bakery'), '5: bakery after a water mill');
is({ goal: 5, built: made('farm', 'mill', 'bakery') }, null, '5: all there');
is({ goal: 6, openTab: 3 }, card('guard_tower'), '6: guard tower');
is({ goal: 7 }, null, '7: festival not yet possible');
is({ goal: 7, festivalReady: true }, { el: '#festival' }, '7: festival');
is({ goal: 8, openTab: 2 }, card('coal_mine'), '8: coal mine');
is({ goal: 9, openTab: 2 }, card('coal_mine'), '9: coal mine first');
is({ goal: 9, openTab: 2, built: made('coal_mine') }, card('iron_mine'), '9: iron mine');
is({ goal: 9, openTab: 2, built: made('coal_mine', 'iron_mine') }, card('smelter'), '9: smelter');
is({ goal: 9, openTab: 3, built: made('coal_mine', 'iron_mine', 'smelter') }, card('weaponsmith'), '9: weaponsmith');
is({ goal: 9, openTab: 3, built: made('coal_mine', 'iron_mine', 'smelter', 'weaponsmith') }, card('barracks'), '9: barracks');
is({ goal: 10 }, tab(5), '10: the tab with the bench');
is({ goal: 10, openTab: 4, built: made('bench'), decorations: 1 }, card('bench'), '10: another one');
is({ goal: 10, decorations: 3 }, null, '10: enough');
is({ goal: 11, openTab: 1 }, card('explorer_post'), '11: lodge');
is({ goal: 11, openTab: 1, built: made('explorer_post') }, card('workshop'), '11: workshop');

section('nudges');
is({ stuckCell: 33 }, { cell: 33 }, 'a stuck building, no card ever opened');
is({ stuckCell: 33, cardOpened: true }, card('woodcutter'), 'a card has been opened');
is({ paused: true, nothingDone: true }, { el: '#pause' }, 'paused with nothing done');
is({ paused: true }, card('woodcutter'), 'paused after building');

section('on a real world');
const world = new World(1, { openTech: true });
const types = Object.keys(BUILDINGS);
const hud = {
  world, me: world.viewer, mode: 'woodcutter', paused: false, selected: null,
  buttons: Object.fromEntries(types.map((t) => [t, t])),
  tabs: [{ group: { hidden: false, contains: () => true } }],
  shortOf: () => [], waitingKind: () => '',
};
const guide = new Guide(hud);
let searches = 0;
let most = 0;
const real = world.canPlace.bind(world);
world.canPlace = (...args) => {
  const err = real(...args);
  if (err === '' || err === "Settlers can't reach that spot") searches++;
  return err;
};
for (let i = 0; i < 100 && !(hud.guideCell >= 0); i++) {
  searches = 0;
  guide.update();
  most = Math.max(most, searches);
}
check(hud.guideCell >= 0, 'finds a spot near the hall');
check(most <= 6, `at most 6 route searches an update (${most})`);
check(real('woodcutter', hud.guideCell % world.map.width, Math.floor(hud.guideCell / world.map.width), hud.me) === '', 'the spot is good');
searches = 0;
guide.update();
check(searches === 0, 'the spot is remembered');

finish('hud');
