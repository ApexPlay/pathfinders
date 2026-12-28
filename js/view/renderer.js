// Draws the world onto the canvas. It only reads the simulation, never changes it.
//
// To stay smooth on an iPad the frame is mostly stamping ready-made pictures:
//   - the ground comes from cached chunks (ground.js)
//   - trees, rocks, goods and building bodies are sprites (art.js / sprites.js)
//   - worn paths are a few stored outlines, rebuilt only when the wear changes
//   - only settlers, the saw and smoke are drawn live
// If the device still can't keep up, the canvas resolution is lowered a step.
import { BUILDINGS } from '../data.js';
import { S, Settler } from '../sim/settler.js';
import { traderAt, restingAt } from '../sim/tradepost.js';
import { TILE_W, TILE_H, toWorld, rawToWorld, depth, fromView, viewSize, diamond } from './iso.js';
import { turnedWorld } from './turned.js';
import { FogLayer } from './fog.js';
import { Paths } from './paths.js';
import { Ground, DEEP_WATER } from './ground.js';
import * as art from './art.js';
import { festivalLeft } from '../sim/festival.js';
import { SAPLING_TICKS } from '../sim/world.js';
import { sprite, stamp, setFar } from './sprites.js';
import { petOf, petAt } from './looks.js';
import { drawDaylight } from './daylight.js';
import { IdleCrowd } from './idle.js';
import { Weather } from './weather.js';

const BORDER_C = [0.86, 0.18, 0.14];
const ENEMY_BORDER_C = [0.24, 0.36, 0.9];
const ALLY_BORDER_C = [0.36, 0.92, 0.4]; // player 3, an ally in a game against the computer
export const BACKGROUND = art.css(DEEP_WATER);

const TREE = 0;
const ROCK = 1;
const BUILDING = 2;
const SETTLER = 3, PLANT = 4, DECOR = 5, DEER = 9, PET = 10, FIND = 11, PING = 12, BOAT = 13;

/** A carved boundary stone with a band of the owner's colour. */
function postBody(c, color = BORDER_C) {
  art.softShadow(c, 1.5, 0.5, 6, 2.4, 0.35);
  art.poly(c, [[-3.4, 0], [-3, -7.6], [0, -9.8], [0, 1.4]], 'rgb(132,126,116)');
  art.poly(c, [[0, 1.4], [0, -9.8], [3, -7.6], [3.4, 0]], 'rgb(188,180,166)');
  art.poly(c, [[-3.1, -6], [0, -4.8], [3.1, -6], [3, -3.4], [0, -2.2], [-3, -3.4]], art.css(color));
  art.outline(c, [[-3.4, 0], [-3, -7.6], [0, -9.8], [3, -7.6], [3.4, 0], [0, 1.4]], 'rgba(40,36,30,0.6)', 0.8);
}

const PET_FAR = 0.45; // pets are small, so they stay in view further out than the rest
const FAR = 0.7;     // zoomed out past this, what is too small to see is left out or held still
const PEOPLE = 0.85; // about 24 tall, half the height of a small building
const ANIMALS = 0.72;
const DUST_SECONDS = 0.9;
const ARROW_SECONDS = 0.35;

function markForDemolition(c, x, y) {
  art.poly(c, diamond(x, y, 1.15), 'rgba(255,60,50,0.3)');
  art.outline(c, diamond(x, y, 1.15), 'rgba(255,60,50,1)', 2.5);
}

/** A pulsing amber ring under a building that is waiting for something. */
function markWaiting(c, x, y, time) {
  const a = 0.55 + 0.35 * Math.sin(time * 5);
  art.poly(c, diamond(x, y, 1.1), `rgba(255,176,32,${0.16 * a})`);
  art.outline(c, diamond(x, y, 1.1), `rgba(255,176,32,${a})`, 3);
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dprCap = 2;
    this.dpr = 1;
    this.world = null;
    this.ground = new Ground();
    this.paths = new Paths();
    this.fog = new FogLayer();
    this.territoryVersion = -1;
    this.sides = null; // built by _buildTerritory
    this.posts = [];
    this.slow = 0;
    this.lastTime = 0;
    this.weather = new Weather();
    this.idle = new IdleCrowd();
    this.weatherTime = 0;
    this.puffs = [];
    this.arrows = [];
    this.frameMs = 16;
  }

  setWorld(world) {
    this.world = world;
    this.idle.reset();
    this._lay();
    this.puffs = [];
    this.arrows = [];
    art.setViewer(world.viewer);
  }

  /** Lays the ground, trails and borders out for the way the map is turned now. */
  _lay() {
    const { w: W, h: H } = viewSize();
    this.bounds = {
      x0: -H * TILE_W * 0.5 - TILE_W,
      x1: W * TILE_W * 0.5 + TILE_W,
      y0: -TILE_H - 50,
      y1: (W + H) * TILE_H * 0.5 + TILE_H,
    };
    this.ground.setWorld(turnedWorld(this.world), this.bounds, this.world);
    this.territoryVersion = -1;
    this.fog.reset();
    this.paths.setWorld(this.world);
  }

  /** The map has been turned: call after `setView`. */
  turned() {
    this._lay();
    this.puffs = [];
    this.arrows = [];
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, this.dprCap);
    const w = Math.round(this.canvas.clientWidth * this.dpr);
    const h = Math.round(this.canvas.clientHeight * this.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  /** Lowers the resolution a step if frames keep taking too long. */
  _watchSpeed(time) {
    const dt = time - this.lastTime;
    this.lastTime = time;
    if (dt <= 0 || dt > 0.25) return;
    this.frameMs += (dt * 1000 - this.frameMs) * 0.1;
    if (this.frameMs > 34) this.slow++;
    else this.slow = Math.max(0, this.slow - 1);
    if (this.slow > 120 && this.dprCap > 1) {
      this.dprCap = Math.max(1, this.dprCap - 0.25);
      this.slow = 0;
    }
  }

  draw(cam, alpha, time, ui) {
    const ctx = this.ctx;
    const world = this.world;
    this._watchSpeed(time);
    this.resize();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    const s = cam.zoom * this.dpr;
    ctx.setTransform(s, 0, 0, s, this.canvas.width / 2 - cam.x * s, this.canvas.height / 2 - cam.y * s);
    const halfW = this.canvas.width / 2 / s;
    const halfH = this.canvas.height / 2 / s;
    const view = { x0: cam.x - halfW - 90, x1: cam.x + halfW + 90, y0: cam.y - halfH - 90, y1: cam.y + halfH + 90 };

    const far = cam.zoom < FAR;
    setFar(s < 0.95);
    this.ground.still = far;
    this.ground.scale = s > 1.3 ? 2 : 1; // sharp chunks only when zoomed in enough to need them
    this.ground.draw(ctx, view, time);
    this._drawYards(ctx, view);
    this.paths.draw(ctx);
    this._drawTerritory(ctx, view, far);
    const map = world.map;
    const W = map.width;
    this._drawFields(ctx, view, time);
    this._drawSelectedRadius(ctx, ui);
    this._drawCursor(ctx, ui);
    this._drawOrdered(ctx);

    art.setParty(festivalLeft(world, world.viewer) > 0);
    const items = [];
    // trees and stones shudder as the blows land
    const struck = new Set();
    for (const st of world.settlers) {
      if (st.state === S.WORKING && !st.retired && art.swingPhase(st.id, time) < 0.2) struck.add(st.cell);
    }
    const chips = [];
    const leafy = [];
    for (let i = 0; i < map.trees.length; i++) {
      if (map.trees[i] === 0 && map.rocks[i] === 0) continue;
      const x = i % W;
      const y = (i / W) | 0;
      const p = toWorld(x, y);
      if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
      items.push([depth(x, y), map.trees[i] > 0 ? TREE : ROCK, i, p.x, p.y]);
    }
    for (let i = 0; i < map.plants.length; i++) {
      if (!map.plants[i] && (far || !map.decor[i])) continue;
      const x = i % W;
      const y = (i / W) | 0;
      const p = toWorld(x, y);
      if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
      items.push([depth(x, y), map.plants[i] ? PLANT : DECOR, i, p.x, p.y]);
    }
    for (let i = 0; i < map.game.length; i++) {
      if (!map.game[i] || !map.isClear(i) || world.occupancy.has(i)) continue;
      const x = i % W;
      const y = (i / W) | 0;
      const p = toWorld(x, y);
      if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
      items.push([depth(x, y), DEER, i, p.x, p.y]);
    }
    for (const b of world.buildings) {
      if (b.razed || b.demolished) continue;
      const p = toWorld(b.x, b.y);
      if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
      items.push([depth(b.x, b.y) + 0.2, BUILDING, b, p.x, p.y]);
      if (cam.zoom >= PET_FAR && b.constructed && b.def.kind === 'housing') {
        const pet = petOf(b); // a dog or cat that lives there, drawn only
        if (pet) {
          const at = petAt(pet, time);
          items.push([depth(b.x, b.y) + 0.9, PET, { pet, at }, p.x + at.x, p.y + at.y]);
        }
      }
    }
    for (const f of world.finds || []) {
      if (f.by) continue; // already found: the marker is gone
      const fx = f.cell % map.width, fy = (f.cell / map.width) | 0;
      const p = toWorld(fx, fy);
      if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
      items.push([depth(fx, fy) + 0.3, FIND, f, p.x, p.y]);
    }
    for (const f of world.fleet || []) { // fishing boats, gliding from cell to cell
      const t = f.prev === f.cell ? 1 : Math.min(1, ((f.ticks % 2) + alpha) / 2);
      const fx = (f.prev % W) + ((f.cell % W) - (f.prev % W)) * t;
      const fy = ((f.prev / W) | 0) + (((f.cell / W) | 0) - ((f.prev / W) | 0)) * t;
      const p = toWorld(fx, fy);
      if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
      items.push([depth(fx, fy) + 0.25, BOAT, f, p.x, p.y]);
    }
    for (const g of (world.signals && world.signals.pings) || []) { // a ping always shows above everything else
      const p = toWorld(g.cell % map.width, (g.cell / map.width) | 0);
      if (p.x < view.x0 - 40 || p.x > view.x1 + 40 || p.y < view.y0 - 60 || p.y > view.y1 + 40) continue;
      items.push([1e9, PING, g, p.x, p.y]);
    }
    const cellCount = new Map();
    const cellIndex = new Map();
    for (const st of world.settlers) {
      if (st.state === S.INSIDE || st.retired || st.isMoving() || st.state === S.WORKING) continue;
      const c = st.fromCell;
      cellIndex.set(st.id, cellCount.get(c) || 0);
      cellCount.set(c, (cellCount.get(c) || 0) + 1);
    }
    this.idle.begin(world, time, alpha);
    for (const st of world.settlers) {
      if (st.state === S.INSIDE || st.retired) continue;
      const [vx, vy] = st.visual(alpha, W);
      const p = toWorld(vx, vy);
      let ox = (((st.id * 7) % 9) - 4) * 1.4;
      let oy = (((st.id * 5) % 7) - 3) * 0.9;
      const working = st.state === S.WORKING;
      if (working) {
        ox = -12;
        oy = 5;
      } else if (!st.isMoving()) {
        const total = cellCount.get(st.fromCell) || 1;
        if (total > 1) {
          const idx = cellIndex.get(st.id) || 0;
          const angle = idx * 2.399963 + (st.fromCell % 7) * 0.5;
          const radius = Math.sqrt((idx + 0.5) / total) * Math.min(26, 9 + total * 2.2);
          ox = Math.cos(angle) * radius;
          oy = Math.sin(angle) * radius * 0.52;
        }
      }
      let px = p.x + ox;
      let py = p.y + oy;
      const at = this.idle.place(st, px, py, far); // carriers waiting at a headquarters
      if (at) ({ x: px, y: py } = at);
      if (px < view.x0 || px > view.x1 || py < view.y0 || py > view.y1) continue;
      // one moved off its cell is sorted by where it is drawn: y / 16 is its depth
      const back = at ? py / (TILE_H / 2) + 0.3 : depth(vx, vy) + (working ? 1.3 : 0.3 + oy * 0.01);
      items.push([back, SETTLER, at ? at.st : st, px, py, st]);
      if (working) chips.push([px + 12, py - 3, st]);
    }
    this.idle.end();
    const LEFT_WORK = new Set(['olive_grove', 'explorer_post', 'workshop', 'dairy', 'smelter', 'toolsmith', 'weaponsmith']);
    for (const b of world.buildings) {
      if (!b.constructed || b.razed || b.demolished || b.def.kind !== 'convert' || b.def.deposit || !b.workerInside || b.workTimer <= 0 || b.workerId < 0) continue;
      const st = world.settlers[b.workerId];
      if (!st || st.retired || st.state !== S.INSIDE) continue;
      const p = toWorld(b.x, b.y);
      const bs = art.styleOf(b.typeId);
      const left = LEFT_WORK.has(b.typeId);
      const px = p.x + (left ? -bs.hw - 2 : bs.hw + 2);
      const py = p.y + (left ? 11 : 13);
      if (px < view.x0 || px > view.x1 || py < view.y0 || py > view.y1) continue;
      // a stand-in for the worker, seen outside: it keeps everything a Settler has (methods too) and only moves and works
      const proxy = Object.assign(Object.create(st), { state: S.WORKING, carrying: '', fromCell: left ? b.cell + 1 : b.cell - 1, toCell: b.cell, progress: 0, isMoving: () => false });
      items.push([depth(b.x, b.y) + 1.35, SETTLER, proxy, px, py]);
    }
    for (const t of world.traders) { // Trading Post traders: on the road, on foot or riding, or resting at a post
      const at = t.trip ? traderAt(world, t, world.tick + alpha) : restingAt(world, t);
      if (!at) continue;
      const p = toWorld(at[0], at[1]);
      if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
      const tr = new Settler(900000 + t.id, 0);
      const c = t.trip;
      Object.assign(tr, { player: t.at, role: 'carrier', state: c ? S.TO_DROP : S.IDLE, mount: c ? c.mount : '', carrying: c && c.goods.length ? c.goods[0][0] : '' });
      if (c) { tr.fromCell = c.tx >= c.fx ? 0 : 1; tr.toCell = c.tx >= c.fx ? 1 : 0; tr.isMoving = () => true; }
      items.push([depth(at[0], at[1]) + 0.4, SETTLER, tr, p.x + (c ? 0 : 10), p.y + (c ? 0 : 6)]);
    }
    items.sort((a, b) => a[0] - b[0]);
    ctx.imageSmoothingEnabled = true;
    this.settlerSpots = [];
    this.petSpots = [];
    const drawnSettlers = [];
    const occluded = new Set();
    for (const it of items) {
      switch (it[1]) {
        case TREE:
          const young = world.saplings.get(it[2]); // a forester's tree grows from a small one
          if (young) { ctx.save(); ctx.translate(it[3], it[4]); const k = 0.45 + 0.55 * (1 - young / SAPLING_TICKS); ctx.scale(k, k); ctx.translate(-it[3], -it[4]); }
          art.drawTree(ctx, it[3] + (struck.has(it[2]) ? Math.sin(time * 55) * 2.4 : 0), it[4], map.trees[it[2]], it[2] % W, (it[2] / W) | 0, far ? 0 : time);
          if (young) ctx.restore();
          if (!far) leafy.push(it);
          for (const ds of drawnSettlers) {
            if (Math.abs(ds[3] - it[3]) < 16 && ds[4] > it[4] - 46 && ds[4] < it[4] + 2) occluded.add(ds);
          }
          break;
        case ROCK:
          art.drawRock(ctx, it[3] + (struck.has(it[2]) ? Math.sin(time * 55) * 1.2 : 0), it[4], map.rocks[it[2]], it[2] % W, (it[2] / W) | 0);
          break;
        case PLANT:
          art.drawPlant(ctx, it[3], it[4], map.plants[it[2]], map.ripe[it[2]], it[2] % W, (it[2] / W) | 0);
          break;
        case DECOR:
          art.drawDecor(ctx, it[3], it[4], map.decor[it[2]], it[2] % W, (it[2] / W) | 0);
          break;
        case DEER:
          // wild animals are drawn a size down, to suit the people
          ctx.save();
          ctx.translate(it[3], it[4]);
          ctx.scale(ANIMALS, ANIMALS);
          art.drawGrazingAnimal(ctx, 0, 0, it[2], time, far);
          ctx.restore();
          break;
        case PING:
          art.drawPing(ctx, it[3], it[4], it[2], time, world.tick);
          break;
        case FIND:
          art.drawFind(ctx, it[3], it[4], it[2], time);
          break;
        case BOAT:
          art.drawBoat(ctx, it[3], it[4], time, { catch: it[2].catch });
          break;
        case PET:
          art.drawPet(ctx, it[3], it[4], it[2].pet, it[2].at, time);
          this.petSpots.push([it[2].pet, it[3], it[4]]);
          break;
        case BUILDING: {
          art.drawBuilding(ctx, it[3], it[4], it[2], time, it[2].id === ui.selectedId);
          if (ui.marked.has(it[2].id)) markForDemolition(ctx, it[3], it[4]);
          else if (ui.waiting && ui.waiting.has(it[2].id)) markWaiting(ctx, it[3], it[4], time);
          const bs = art.styleOf(it[2].typeId);
          const bh = bs.h + bs.roof + 4;
          for (const ds of drawnSettlers) {
            if (Math.abs(ds[3] - it[3]) < bs.hw && ds[4] > it[4] - bh && ds[4] < it[4] + 2) occluded.add(ds);
          }
          break;
        }
        default:
          // people are drawn a size up, so they can be seen at a glance
          if (it[2].boat) art.drawBoat(ctx, it[3], it[4] + 2, time, { sail: false }); // an archer sailing: the boat is under them
          this.settlerSpots.push([it[5] || it[2], it[3], it[4]]); // the settler itself, not a stand-in
          drawnSettlers.push(it);
          ctx.save();
          ctx.translate(it[3], it[4]);
          ctx.scale(PEOPLE, PEOPLE);
          art.drawSettler(ctx, 0, 0, it[2], time, map.width, !far);
          ctx.restore();
      }
    }
    for (const it of leafy) art.drawLeaves(ctx, it[3], it[4], it[2] % W, (it[2] / W) | 0, time);
    if (!far && occluded.size > 0) {
      ctx.save();
      ctx.globalAlpha = 0.28;
      for (const it of occluded) {
        ctx.save();
        ctx.translate(it[3], it[4]);
        ctx.scale(PEOPLE, PEOPLE);
        art.drawSettler(ctx, 0, 0, it[2], time, map.width, false);
        ctx.restore();
      }
      ctx.restore();
    }
    for (const [x, y, st] of chips) art.drawChips(ctx, x, y, st, time);
    this._drawScouts(ctx);
    this._drawTraders(ctx, time);
    this.fog.draw(ctx, world);
    drawDaylight(ctx, world, alpha, view);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const sun = ctx.createLinearGradient(0, 0, this.canvas.width * 0.78, this.canvas.height * 0.78);
    sun.addColorStop(0, 'rgba(255,232,168,0.12)');
    sun.addColorStop(0.55, 'rgba(255,238,188,0.04)');
    sun.addColorStop(1, 'rgba(255,240,188,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const haze = ctx.createLinearGradient(0, 0, 0, this.canvas.height * 0.22);
    haze.addColorStop(0, 'rgba(255,246,216,0.09)');
    haze.addColorStop(1, 'rgba(255,246,216,0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height * 0.22);
    ctx.restore();
    this.weather.draw(ctx, world, time, this.canvas.width, this.canvas.height, Math.max(0, time - this.weatherTime) || 1 / 60);
    this.weatherTime = time;
    this._drawArrows(ctx, time);
    this._drawDust(ctx, time);
  }

  /** The rescue trader's cart, at the headquarters of the town it came to help. */
  _drawTraders(ctx, time) {
    const w = this.world;
    for (const v of (w.rescue && w.rescue.visits) || []) {
      if (v.player !== w.viewer && !(w.allyOf(w.viewer) === v.player && w.humans.includes(v.player))) continue;
      const hq = w.hq(v.player);
      const p = toWorld(hq.x + 3, hq.y + 2);
      art.drawTrader(ctx, p.x, p.y, time, v.good);
    }
  }

  /** A scout on the road: a small figure in a green cap, with a spyglass held up when it stops. */
  _drawScouts(ctx) {
    const W = this.world.map.width;
    for (const s of this.world.scouts || []) {
      if (s.player !== this.world.viewer && !(this.world.allyOf(this.world.viewer) === s.player && this.world.humans.includes(s.player))) continue;
      const at = toWorld(s.cell % W, (s.cell / W) | 0);
      ctx.save();
      ctx.translate(at.x, at.y);
      ctx.scale(1.5, 1.5); // drawn a size up, like the people
      const p = { x: 0, y: 0 };
      art.ellipse(ctx, p.x, p.y + 1, 7, 2.6, 'rgba(10,22,12,0.35)');
      art.poly(ctx, [[p.x - 3.4, p.y], [p.x - 2.6, p.y - 12], [p.x + 2.6, p.y - 12], [p.x + 3.4, p.y]], 'rgb(150,112,64)');
      art.circle(ctx, p.x, p.y - 15, 3.2, 'rgb(236,200,160)');
      art.poly(ctx, [[p.x - 4.4, p.y - 16], [p.x, p.y - 22], [p.x + 4.4, p.y - 16]], 'rgb(52,130,70)');
      if (s.pos >= s.path.length && !s.home) art.line(ctx, p.x + 2, p.y - 11, p.x + 8, p.y - 15, 'rgb(60,50,40)', 2);
      ctx.restore();
    }
  }

  /** Arrows in flight from the watchtowers. */
  _drawArrows(ctx, time) {
    const W = this.world.map.width;
    const at = (cell) => toWorld(cell % W, (cell / W) | 0);
    for (const s of this.world.shots.splice(0)) this.arrows.push({ a: at(s.from), b: at(s.to), height: s.height || 46, start: time });
    this.arrows = this.arrows.filter((r) => time - r.start < ARROW_SECONDS);
    for (const { a, b, height, start } of this.arrows) {
      const t = (time - start) / ARROW_SECONDS;
      // a shallow arc from the bow (up a tower, or on the ground or a horse) to chest height
      const pos = (u) => [a.x + (b.x - a.x) * u, (a.y - height) + (b.y - 12 - (a.y - height)) * u - Math.sin(u * Math.PI) * 22];
      const [x0, y0] = pos(Math.max(0, t - 0.12));
      const [x1, y1] = pos(t);
      art.line(ctx, x0, y0, x1, y1, 'rgb(64,40,20)', 1.6);
      art.circle(ctx, x1, y1, 1.4, 'rgb(225,228,236)');
    }
  }

  /** A short cloud where a building has just come down. */
  _drawDust(ctx, time) {
    for (const d of this.world.dust.splice(0)) this.puffs.push({ ...toWorld(d.x, d.y), start: time });
    this.puffs = this.puffs.filter((p) => time - p.start < DUST_SECONDS);
    for (const p of this.puffs) {
      const t = (time - p.start) / DUST_SECONDS;
      for (let i = 0; i < 9; i++) {
        const a = (Math.PI * 2 * i) / 9;
        const out = 8 + t * 26;
        art.circle(ctx, p.x + Math.cos(a) * out, p.y - 8 - t * 14 + Math.sin(a) * out * 0.5,
          7 + t * 8 - (i % 3), `rgba(190,170,140,${(1 - t) * 0.75})`);
      }
    }
  }

  /** The worn yard under each headquarters: one stamped picture, over the ground and under the trails. */
  _drawYards(ctx, view) {
    const { map, hqIds, buildings } = this.world;
    for (const id of hqIds) {
      const b = buildings[id];
      if (!b || b.razed || b.demolished) continue;
      const p = toWorld(b.x, b.y);
      if (p.x < view.x0 - 20 || p.x > view.x1 + 20 || p.y < view.y0 - 20 || p.y > view.y1 + 20) continue;
      let open = true; // by water or rock the yard is drawn smaller, so it does not cover them
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!map.isGrass(b.x + dx, b.y + dy)) open = false;
      const k = open ? 1 : 0.65;
      const yard = sprite(open ? 'yard' : 'yard-small', 100 * k, 58 * k, 58 * k, (c) => { c.scale(k, k); art.drawYard(c); });
      stamp(ctx, yard, p.x, p.y + 10);
    }
  }

  /** The glow and border posts of the land each side owns. Rebuilt only when it changes. */
  _buildTerritory() {
    const terr = this.world.territory;
    const map = this.world.map;
    const side = () => ({ tint: new Path2D(), border: new Path2D(), rough: new Path2D(), corners: new Map() });
    const sides = [side(), side(), side()]; // the player, the enemy, the ally
    const posts = [];
    // walked in the turned map's own cells, so each edge faces the way it is drawn
    const { w: VW, h: VH } = viewSize();
    const ownerAt = (rx, ry) => { const [x, y] = fromView(rx, ry); return terr.ownerAt(x, y); };
    const grassAt = (rx, ry) => map.isGrass(...fromView(rx, ry));
    for (let y = 0; y < VH; y++) {
      for (let x = 0; x < VW; x++) {
        const who = ownerAt(x, y);
        if (who === 0) continue;
        const own = sides[who === 1 ? 0 : who === 3 ? 2 : 1];
        const p = rawToWorld(x, y);
        // each corner with its number in the lattice of cell corners
        const top = [p.x, p.y - TILE_H / 2, y * (VW + 1) + x];
        const right = [p.x + TILE_W / 2, p.y, y * (VW + 1) + x + 1];
        const bottom = [p.x, p.y + TILE_H / 2, (y + 1) * (VW + 1) + x + 1];
        const left = [p.x - TILE_W / 2, p.y, (y + 1) * (VW + 1) + x];
        const grass = grassAt(x, y);
        if (grass) {
          const t = own.tint;
          t.moveTo(top[0], top[1]);
          t.lineTo(right[0], right[1]);
          t.lineTo(bottom[0], bottom[1]);
          t.lineTo(left[0], left[1]);
          t.closePath();
        }
        const edges = [[-1, 0, left, top], [0, -1, top, right], [1, 0, right, bottom], [0, 1, bottom, left]];
        for (const [dx, dy, a, b] of edges) {
          if (ownerAt(x + dx, y + dy) === who) continue;
          const edge = { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, rough: !grass || !grassAt(x + dx, y + dy) };
          for (const v of [a, b]) {
            let corner = own.corners.get(v[2]);
            if (!corner) own.corners.set(v[2], corner = { x: v[0], y: v[1], edges: [] });
            corner.edges.push(edge);
          }
          if ((x + y) % 2 === 0) posts.push([edge.x, edge.y + 1, who]); // every other edge
        }
      }
    }
    for (const own of sides) {
      for (const { x, y, edges } of own.corners.values()) {
        // where the line just passes through, round the corner off from one edge's middle to the next
        for (let i = 0; i < edges.length; i += 2) {
          const [a, b] = [edges[i], edges[i + 1]];
          const path = a.rough || b?.rough ? own.rough : own.border;
          path.moveTo(a.x, a.y);
          if (edges.length === 2) path.quadraticCurveTo(x, y, b.x, b.y);
          else {
            path.lineTo(x, y);
            if (b) path.lineTo(b.x, b.y);
          }
        }
      }
      own.corners = null;
    }
    posts.sort((a, b) => a[1] - b[1]);
    this.sides = sides;
    this.posts = posts;
    this.territoryVersion = terr.version;
  }

  _drawTerritory(ctx, view, far) {
    if (this.territoryVersion !== this.world.territory.version) this._buildTerritory();
    // each side's land: a faint wash, and a ribbon along the border
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    [
      ['rgba(255,244,200,0.07)', BORDER_C],
      ['rgba(120,150,255,0.10)', ENEMY_BORDER_C],
      ['rgba(120,230,130,0.09)', ALLY_BORDER_C],
    ].forEach(([wash, color], i) => {
      const { tint, border, rough } = this.sides[i];
      ctx.fillStyle = wash;
      ctx.fill(tint);
      ctx.strokeStyle = art.css(color, 0.12);
      ctx.lineWidth = 7;
      ctx.stroke(border);
      ctx.strokeStyle = 'rgba(18,22,18,0.28)'; // a dark edge, so a green border still shows on green grass
      ctx.lineWidth = 4;
      ctx.stroke(border);
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = art.css(color, far ? 0.8 : 0.62);
      ctx.stroke(border);
      ctx.strokeStyle = art.css(color, 0.35); // fainter over mountain and water
      ctx.stroke(rough);
    });
    const spr = sprite('post', 10, 14, 5, postBody);
    const sprE = sprite('post2', 10, 14, 5, (c) => postBody(c, ENEMY_BORDER_C));
    const sprA = sprite('post3', 10, 14, 5, (c) => postBody(c, ALLY_BORDER_C));
    for (const [x, y, who] of this.posts) {
      if (x < view.x0 || x > view.x1 || y < view.y0 || y > view.y1) continue;
      stamp(ctx, who === 1 ? spr : who === 3 ? sprA : sprE, x, y);
    }
  }

  _drawFields(ctx, view, time) {
    const map = this.world.map;
    const W = map.width;
    for (let i = 0; i < map.fields.length; i++) {
      if (map.fields[i] === 0) continue;
      const x = i % W;
      const y = (i / W) | 0;
      const p = toWorld(x, y);
      if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
      art.drawField(this.ctx, p.x, p.y, map.fields[i], x, y, time);
    }
  }

  /** Buildings ordered while the game is paused: they go up when it runs again. */
  _drawOrdered(ctx) {
    for (const o of this.world.commands) {
      if (o.type !== 'place' || (o.player || 1) !== this.world.viewer) continue;
      for (const [x, y, size] of [[o.x, o.y, 1], [o.x + 1, o.y + 1, 0.6]]) {
        const p = toWorld(x, y);
        art.poly(ctx, diamond(p.x, p.y, size), 'rgba(255,255,255,0.22)');
        art.outline(ctx, diamond(p.x, p.y, size), 'rgba(255,255,255,0.9)', 2);
      }
    }
  }

  _drawSelectedRadius(ctx, ui) {
    if (ui.selectedId < 0 || ui.buildMode) return;
    const b = this.world.buildings[ui.selectedId];
    if (!b || b.demolished || b.razed) return;
    const def = b.def || BUILDINGS[b.typeId];
    const radius = def?.radius || def?.range || 0;
    if (radius <= 0) return;
    ctx.save();
    ctx.strokeStyle = def.range ? 'rgba(255, 224, 130, 0.55)' : 'rgba(255, 255, 255, 0.5)';
    ctx.fillStyle = def.range ? 'rgba(255, 224, 130, 0.06)' : 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const a = (Math.PI * 2 * i) / 48;
      const q = toWorld(b.x + Math.cos(a) * radius, b.y + Math.sin(a) * radius);
      if (i === 0) ctx.moveTo(q.x, q.y);
      else ctx.lineTo(q.x, q.y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawCursor(ctx, ui) {
    const c = ui.hoverCell;
    const map = this.world.map;
    if (!c || !map.inBounds(c.x, c.y)) return;
    const p = toWorld(c.x, c.y);
    let color = ui.buildMode === 'demolish' ? 'rgba(255,90,77,0.9)' : 'rgba(255,255,255,0.5)';
    if (BUILDINGS[ui.buildMode]) {
      // the two cells a building takes are judged on their own: the spot you tap and its doorway
      const [spot, door] = this.world.footprint(ui.buildMode, c.x, c.y, this.world.viewer);
      const other = this.world.canPlace(ui.buildMode, c.x, c.y, this.world.viewer) !== ''; // something besides the cells
      const spotOk = spot.fails.length === 0 && !(other && door.fails.length === 0);
      const doorOk = door.fails.length === 0;
      const GOOD = 'rgba(102,255,102,0.9)';
      const BAD = 'rgba(255,90,77,0.9)';
      color = spotOk ? GOOD : BAD;
      art.poly(ctx, diamond(p.x, p.y, 0.6), spotOk ? 'rgba(102,255,102,0.18)' : 'rgba(255,90,77,0.22)');
      const dp = toWorld(c.x + 1, c.y + 1);
      art.poly(ctx, diamond(dp.x, dp.y, 0.6), doorOk ? 'rgba(102,255,102,0.3)' : 'rgba(255,90,77,0.35)');
      art.outline(ctx, diamond(dp.x, dp.y, 0.6), doorOk ? GOOD : BAD, 1.5);
      const radius = BUILDINGS[ui.buildMode].radius || BUILDINGS[ui.buildMode].range || 0;
      const res = BUILDINGS[ui.buildMode].resource;
      if (BUILDINGS[ui.buildMode].onMountain) {
        const x0 = Math.max(0, c.x - 14), x1 = Math.min(map.width - 1, c.x + 14);
        const y0 = Math.max(0, c.y - 14), y1 = Math.min(map.height - 1, c.y + 14);
        for (let ry = y0; ry <= y1; ry++) {
          for (let rx = x0; rx <= x1; rx++) {
            if (this.world.canPlace(ui.buildMode, rx, ry, this.world.viewer) !== '') continue;
            const rp = toWorld(rx, ry);
            art.poly(ctx, diamond(rp.x, rp.y, 0.55), 'rgba(120,255,140,0.22)');
            art.outline(ctx, diamond(rp.x, rp.y, 0.55), 'rgba(120,255,140,0.85)', 1.5);
          }
        }
      }
      if (radius > 0) {
        if (res) {
          const r2 = radius * radius;
          const x0 = Math.max(0, c.x - radius), x1 = Math.min(map.width - 1, c.x + radius);
          const y0 = Math.max(0, c.y - radius), y1 = Math.min(map.height - 1, c.y + radius);
          for (let ry = y0; ry <= y1; ry++) {
            for (let rx = x0; rx <= x1; rx++) {
              if ((rx - c.x) ** 2 + (ry - c.y) ** 2 > r2) continue;
              const ri = map.idx(rx, ry);
              const hit = (res === 'tree' && map.trees[ri] > 0)
                || (res === 'rock' && map.rocks[ri] > 0)
                || (res === 'fruit' && map.plants[ri] > 0)
                || (res === 'fish' && map.fish[ri] > 0)
                || (res === 'game' && map.game[ri] > 0);
              if (!hit) continue;
              const rp = toWorld(rx, ry);
              art.outline(ctx, diamond(rp.x, rp.y, 0.55), 'rgba(255,235,120,0.75)', 1.4);
            }
          }
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.42)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i <= 32; i++) {
          const a = (Math.PI * 2 * i) / 32;
          const q = toWorld(c.x + Math.cos(a) * radius, c.y + Math.sin(a) * radius);
          if (i === 0) ctx.moveTo(q.x, q.y);
          else ctx.lineTo(q.x, q.y);
        }
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.globalAlpha = spotOk && doorOk ? 0.58 : 0.32;
      art.drawBuildingStill(ctx, ui.buildMode);
      ctx.restore();
    }
    art.outline(ctx, diamond(p.x, p.y), color, 2);
  }
}
