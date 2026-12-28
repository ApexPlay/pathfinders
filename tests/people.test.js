import { ROLE_COLORS, drawSettler, swingPhase } from '../js/view/art.js';
import { HATS, TOOLS } from '../js/view/people.js';
import { IdleCrowd } from '../js/view/idle.js';
import { figureCount } from '../js/view/figure.js';
import { looksOf } from '../js/view/looks.js';
import { S } from '../js/sim/settler.js';
import { toWorld } from '../js/view/iso.js';
import { check, section, finish } from './report.js';

section('people');
check(typeof drawSettler === 'function' && typeof swingPhase === 'function', 'art.js still offers the settler drawing');
const roles = Object.keys(ROLE_COLORS);
check(roles.every((r) => HATS[r] && TOOLS[r]), 'every role has a colour, a hat and a tool');

const hue = ([r, g, b]) => {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b) || 1;
  const h = max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return (h * 60 + 360) % 360;
};
const apart = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
const civilians = roles.filter((r) => !['carrier', 'soldier', 'archer', 'trainer'].includes(r));
const near = civilians.filter((r) => apart(hue(ROLE_COLORS[r]), hue(ROLE_COLORS.carrier)) < 25);
check(near.length === 0, `no other civilian is near the carriers' blue ${near.join(' ')}`);

// every look draws: a canvas that accepts anything stands in for the real one
const any = new Proxy(function () {}, { get: (o, k) => (k === Symbol.toPrimitive ? () => 0 : any), set: () => true, apply: () => any });
globalThis.document = { createElement: () => ({ getContext: () => any }) };
const person = (id, role, over = {}) => ({ id, role, player: 1, state: S.IDLE, home: -1, mount: '', fromCell: 5, toCell: 5, load: [], held() { return this.load; }, isMoving: () => false, visual: () => [0, 0], ...over });
for (const [i, role] of roles.entries()) {
  for (const over of [{}, { state: S.WORKING }, { state: S.FIGHTING }, { isMoving: () => true }, { load: ['plank', 'stone', 'log'] }]) {
    for (const detail of [true, false]) drawSettler(any, 0, 0, person(i, role, over), 1.3, 40, detail);
  }
}
for (const kind of ['sit', 'chat', 'sweep', 'stretch']) drawSettler(any, 0, 0, person(3, 'carrier'), 1, 40, true, { kind, partner: 4, phase: 2, way: 1, speaking: true, move: true });
check(true, 'every role and pose draws');

// the figure cache holds a cast, not a town: 2,000 people share it
const crowdOf = Array.from({ length: 2000 }, (_, i) => person(i + 1, roles[i % roles.length]));
const before = figureCount();
const drawAll = () => {
  for (const s of crowdOf) {
    for (const way of [1, -1]) {
      for (const detail of [true, false]) drawSettler(any, 0, 0, s, 1.3, 40, detail, { kind: 'stretch', way, phase: 0 });
    }
  }
};
drawAll();
const made = figureCount() - before;
const cast = new Set(crowdOf.map((s) => { const l = looksOf(s.id, s.role); return `${s.role}:${l.cast}:${l.rank}`; }));
check(made <= cast.size * 2 * 3, `2,000 people share the cast's figures (${made} pictures for ${cast.size} casts)`);
drawAll();
check(figureCount() === before + made, 'drawing them again makes no new figures');

const calls = { drawImage: 0, fill: 0 };
const counting = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (...a) => { if (k in calls) calls[k]++; return any; }), set: (o, k, v) => { o[k] = v; return true; } });
drawSettler(counting, 0, 0, person(7, 'carrier'), 1, 40, false);
check(calls.drawImage <= 2 && calls.fill <= 1, `a far carrier costs ${calls.drawImage} pictures and ${calls.fill} fill`);

const carriers = Array.from({ length: 4000 }, (_, i) => looksOf(i + 1, 'carrier'));
const casts = new Map(carriers.map((l) => [l.cast, l]));
const kids = [...casts.values()].filter((l) => l.age === 0).length;
check(casts.size <= 24 && kids >= 2, `carriers come in ${casts.size} casts, ${kids} of them children`);

// a headquarters on open grass, with carriers waiting on its door
const hall = { x: 20, y: 20, door: 5 };
const world = { tick: 0, hqIds: [0], buildings: [hall], occupancy: new Set(), map: { width: 40, isGrass: () => true, isClear: () => true } };
const crowd = new IdleCrowd();
crowd.still = false;
const folk = Array.from({ length: 40 }, (_, i) => person(i + 1, 'carrier'));
const door = toWorld(hall.x, hall.y);
let time = 0;
const frame = () => {
  time += 0.1;
  world.tick++;
  crowd.begin(world, time, 0);
  for (const st of folk) crowd.place(st, door.x, door.y, false);
  crowd.end();
};
frame();
check(crowd.poseOf(folk[0]) === null, 'no pose before standing still a while');
for (let i = 0; i < 100; i++) frame();
const kinds = () => folk.map((s) => { const p = crowd.poseOf(s); return p ? `${p.kind}:${p.partner}` : '-'; }).join(' ');
check(folk.every((s) => crowd.poseOf(s)), 'every waiting carrier takes a pose');
let changes = 0;
let last = kinds();
let pairs = true;
const seen = new Set();
for (let i = 0; i < 3000; i++) {
  frame();
  const now = kinds();
  if (now !== last) changes += now.split(' ').filter((k, j) => k !== last.split(' ')[j]).length;
  last = now;
  for (const s of folk) {
    const p = crowd.poseOf(s);
    seen.add(p.kind);
    if (p.kind === 'chat') {
      const q = crowd.poseOf(folk[p.partner - 1]);
      pairs &&= q?.kind === 'chat' && q.partner === s.id && q.way === -p.way && q.speaking !== p.speaking;
    }
  }
  if (folk.filter((s) => crowd.poseOf(s).move).length > 12) pairs = false;
}
check(changes <= folk.length * 13, `a pose holds for its period (${changes} changes in 300 s)`);
check(pairs, 'chats are symmetrical, and no more than 12 move');
check(seen.size === 4, `all four poses turn up (${[...seen]})`);
folk[0].isMoving = () => true;
check(crowd.poseOf(folk[0]) === null, 'a moving person has no pose');
finish('people');
