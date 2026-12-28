// Trodden earth: the hall's yard, and one at each busy building.
import { sprite, stamp } from './sprites.js';
import { toWorld } from './iso.js';
import { blob, hash01, ellipse } from './shapes.js';
import { LOOK, PAVED_LOOK } from './paths.js';
import { hasTech } from '../sim/research.js';

// --- The yard -------------------------------------------------------------------
/** Trodden earth and a cobbled apron under a headquarters; (0,0) is the middle of the yard. */
export function drawYard(c) {
  const blob = (k) => {
    c.beginPath();
    for (let i = 0; i <= 14; i++) {
      const a = ((i % 14) / 14) * Math.PI * 2;
      const r = k * (0.9 + hash01(i % 14, 1, 210) * 0.2);
      const [x, y] = [Math.cos(a) * 84 * r, Math.sin(a) * 48 * r];
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.fill();
  };
  // the edge fades over the outer quarter: thin layers, each a little smaller
  c.fillStyle = 'rgba(164,130,82,0.14)';
  for (let k = 0; k < 6; k++) blob(1 - k * 0.05);
  const middle = c.createRadialGradient(0, 0, 0, 0, 0, 60);
  middle.addColorStop(0, 'rgba(196,164,108,0.45)');
  middle.addColorStop(1, 'rgba(196,164,108,0)');
  c.fillStyle = middle;
  blob(0.75);
  for (let k = 0; k < 16; k++) { // scuffs
    const a = hash01(k, 2, 211) * Math.PI * 2;
    const r = 0.3 + hash01(k, 3, 212) * 0.45;
    ellipse(c, Math.cos(a) * 84 * r, Math.sin(a) * 48 * r, 3 + hash01(k, 4, 213) * 4, 1.6, 'rgba(92,70,44,0.2)');
  }
  // cobbles, reaching a little towards the door
  for (let row = -6; row <= 6; row++) {
    for (let col = -7; col <= 8; col++) {
      const x = col * 7.6 + (row & 1) * 3.8 + (hash01(col, row, 214) - 0.5) * 1.6;
      const y = row * 4.2 + (hash01(col, row, 215) - 0.5);
      const d = Math.hypot((x - 5) / (x > 5 ? 50 : 46), y / 24);
      if (d > 1.15 || (d > 0.85 && hash01(col, row, 216) < 0.7)) continue; // loose stones at the rim
      ellipse(c, x, y, 4.1, 2.5, 'rgba(92,84,72,0.5)');
      ellipse(c, x, y - 0.3, 3.4, 1.9, hash01(col, row, 217) < 0.5 ? 'rgb(176,172,162)' : 'rgb(146,142,134)');
    }
  }
}

/** Draws the yard under each standing headquarters in view. */
const REFRESH = 45; // frames between looks at the wear, the same as the paths
const HALL_SCALE = 1.35;
const WORN = [60, 300, 800]; // the wear at which a yard is scuffed, dirt, packed
const PATCH = [null, { a: 0.3, rx: 26, ry: 13, look: 0 }, { a: 0.55, rx: 32, ry: 17, look: 1 }, { a: 0.75, rx: 38, ry: 20, look: 2 }];
const NEAR = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];

/** How worn the ground is at a building: the most over its cell, its door and their neighbours. */
export function wearLevel(world, b) {
  const { map, wear } = world;
  let most = 0;
  for (const [x, y] of [[b.x, b.y], [b.x + 1, b.y + 1]]) {
    for (const [dx, dy] of NEAR) {
      if (map.inBounds(x + dx, y + dy)) most = Math.max(most, wear.value[map.idx(x + dx, y + dy)]);
    }
  }
  return WORN.filter((w) => most >= w).length;
}

/** By water or rock a yard is drawn smaller, so it does not cover them. */
function roomAt(map, b) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!map.isGrass(b.x + dx, b.y + dy)) return 0.65;
  return 1;
}

const clear = (rgba, a) => rgba.replace(/[\d.]+\)$/, `${a})`);

function patchBody(c, level, v, roads) {
  const { a, rx, ry, look } = PATCH[level];
  const cobbled = roads && level === 3;
  const colour = (cobbled ? PAVED_LOOK : LOOK)[look][0];
  // two ragged layers, which together come to the patch's strength
  const one = 1 - Math.sqrt(1 - a);
  for (const [layer, size] of [[0, 1], [1, 0.72]]) {
    c.fillStyle = clear(colour, one.toFixed(3));
    c.beginPath();
    for (let k = 0; k < 14; k++) {
      const t = (k / 14) * Math.PI * 2;
      const r = size * (0.84 + hash01(v, k, 61 + layer) * 0.3);
      c[k ? 'lineTo' : 'moveTo'](Math.cos(t) * rx * r, Math.sin(t) * ry * r);
    }
    c.closePath();
    c.fill();
  }
  if (level < 3) return;
  // packed ground: a few stones, or cobbles once there are roads
  for (let k = 0; k < (cobbled ? 26 : 7); k++) {
    const t = hash01(v, k, 71) * Math.PI * 2;
    const r = Math.sqrt(hash01(v, k, 72)) * 0.8;
    const x = Math.cos(t) * rx * r;
    const y = Math.sin(t) * ry * r;
    ellipse(c, x, y + 0.6, 2.4, 1.3, 'rgba(84,70,52,0.4)');
    ellipse(c, x, y, 2.2, 1.2, cobbled ? (k % 2 ? 'rgb(176,172,162)' : 'rgb(146,142,134)') : 'rgba(186,174,146,0.85)');
  }
}

export class Yards {
  constructor() {
    this.reset();
  }

  /** Look at every yard again at the next frame. */
  reset() {
    this.age = REFRESH;
    this.list = [];
    this.roads = false;
  }

  _build(world) {
    this.age = 0;
    this.roads = hasTech(world, world.viewer || 1, 'roads');
    this.list = [];
    for (const b of world.buildings) {
      if (!b || !b.constructed || b.razed || b.demolished || world.isHq(b)) continue;
      if (b.def.kind === 'decoration' || b.def.onMountain) continue;
      const level = wearLevel(world, b);
      if (level) this.list.push({ b, level, k: roomAt(world.map, b), v: Math.floor(hash01(b.x, b.y, 62) * 3) });
    }
  }

  draw(ctx, view, world) {
    const { map, hqIds, buildings } = world;
    const hidden = (p) => p.x < view.x0 - 80 || p.x > view.x1 + 80 || p.y < view.y0 - 60 || p.y > view.y1 + 60;
    if (++this.age >= REFRESH) this._build(world);
    for (const { b, level, k, v } of this.list) {
      if (b.razed || b.demolished) continue;
      const p = toWorld(b.x + 0.5, b.y + 0.5);
      if (hidden(p)) continue;
      const roads = this.roads ? 1 : 0;
      const yard = sprite(`yard:${level}:${v}:${roads}${k < 1 ? ':small' : ''}`, 46 * k, 26 * k, 26 * k, (c) => { c.scale(k, k); patchBody(c, level, v, roads); });
      stamp(ctx, yard, p.x, p.y + 4);
    }
    // the hall's yard is always there
    for (const id of hqIds) {
      const b = buildings[id];
      if (!b || b.razed || b.demolished) continue;
      const p = toWorld(b.x, b.y);
      if (hidden(p)) continue;
      const room = roomAt(map, b);
      const k = room * HALL_SCALE;
      const yard = sprite(room < 1 ? 'yard-small' : 'yard', 100 * k, 58 * k, 58 * k, (c) => { c.scale(k, k); drawYard(c); });
      stamp(ctx, yard, p.x, p.y + 10);
    }
  }
}
