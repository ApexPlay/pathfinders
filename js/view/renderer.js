// Draws the world onto the canvas. It only reads the simulation, never changes it.
//
// To stay smooth on an iPad the frame is mostly stamping ready-made pictures:
//   - the ground comes from cached chunks (ground.js)
//   - trees, rocks, goods and building bodies are sprites (art.js / sprites.js)
//   - only settlers, flags, the saw and smoke are drawn live
// If the device still can't keep up, the canvas resolution is lowered a step.
import { BUILDINGS } from '../data.js';
import { S } from '../sim/settler.js';
import { TILE_W, TILE_H, toWorld, diamond } from './iso.js';
import { Ground, DEEP_WATER } from './ground.js';
import * as art from './art.js';
import { sprite, stamp } from './sprites.js';

const BORDER_C = [0.86, 0.18, 0.14];
const ENEMY_BORDER_C = [0.24, 0.36, 0.9];
export const BACKGROUND = art.css(DEEP_WATER);

const TREE = 0;
const ROCK = 1;
const BUILDING = 2;
const SETTLER = 3;
const FLAG = 4;

function postBody(c, color = BORDER_C) {
  art.softShadow(c, 1, 1, 5, 2, 0.3);
  art.line(c, 0, 0, 0, -9, art.css([0.3, 0.2, 0.12]), 1.8);
  art.poly(c, [[0.6, -9], [6.5, -7], [0.6, -4.6]], art.css(color));
  art.circle(c, 0, -9.4, 1.4, art.css([0.95, 0.8, 0.3]));
}

function flagBody(c) {
  art.softShadow(c, 1, 1, 6, 2.5, 0.35);
  art.line(c, 0, 0, 0, -22, art.css([0.3, 0.2, 0.12]), 2.4);
  const cloth = [[1, -22], [13, -18], [1, -13]];
  art.poly(c, cloth, '#ffe24a');
  art.outline(c, cloth, '#3a2a10', 1.2);
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dprCap = 2;
    this.dpr = 1;
    this.world = null;
    this.ground = new Ground();
    this.territoryVersion = -1;
    this.tintPath = null;
    this.borderPath = null;
    this.posts = [];
    this.slow = 0;
    this.lastTime = 0;
    this.frameMs = 16;
  }

  setWorld(world) {
    this.world = world;
    const W = world.map.width;
    const H = world.map.height;
    this.bounds = {
      x0: -H * TILE_W * 0.5 - TILE_W,
      x1: W * TILE_W * 0.5 + TILE_W,
      y0: -TILE_H - 50,
      y1: (W + H) * TILE_H * 0.5 + TILE_H,
    };
    this.ground.setWorld(world, this.bounds);
    this.territoryVersion = -1;
    this.roadsVersion = -1;
    this.preview = { key: '', path: null };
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

    this.ground.scale = s > 1.3 ? 2 : 1; // sharp chunks only when zoomed in enough to need them
    this.ground.draw(ctx, view, time);
    this._drawTerritory(ctx, view);
    const map = world.map;
    const W = map.width;
    this._drawFields(ctx, view);
    this._drawRoads(ctx, ui);
    this._drawCursor(ctx, ui);

    const items = [];
    for (let i = 0; i < map.trees.length; i++) {
      if (map.trees[i] === 0 && map.rocks[i] === 0) continue;
      const x = i % W;
      const y = (i / W) | 0;
      const p = toWorld(x, y);
      if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
      items.push([x + y, map.trees[i] > 0 ? TREE : ROCK, i, p.x, p.y]);
    }
    for (const b of world.buildings) {
      const p = toWorld(b.x, b.y);
      if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
      items.push([b.x + b.y + 0.2, BUILDING, b, p.x, p.y]);
    }
    for (const flag of world.roads.flags.values()) {
      const x = flag.cell % W;
      const y = (flag.cell / W) | 0;
      const p = toWorld(x, y);
      if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
      items.push([x + y + 0.1, FLAG, flag, p.x, p.y]);
    }
    for (const st of world.settlers) {
      if (st.state === S.INSIDE || st.retired) continue;
      const [vx, vy] = st.visual(alpha, W);
      const p = toWorld(vx, vy);
      const px = p.x + (((st.id * 7) % 9) - 4) * 2;
      const py = p.y + (((st.id * 5) % 7) - 3) * 1.2;
      if (px < view.x0 || px > view.x1 || py < view.y0 || py > view.y1) continue;
      items.push([vx + vy + 0.3, SETTLER, st, px, py]);
    }
    items.sort((a, b) => a[0] - b[0]);
    ctx.imageSmoothingEnabled = true;
    for (const it of items) {
      switch (it[1]) {
        case TREE:
          art.drawTree(ctx, it[3], it[4], map.trees[it[2]], it[2] % W, (it[2] / W) | 0);
          break;
        case ROCK:
          art.drawRock(ctx, it[3], it[4], map.rocks[it[2]], it[2] % W, (it[2] / W) | 0);
          break;
        case BUILDING:
          art.drawBuilding(ctx, it[3], it[4], it[2], time, it[2].id === ui.selectedId);
          break;
        case FLAG:
          this._drawFlag(ctx, it[3], it[4], it[2]);
          break;
        default:
          art.drawSettler(ctx, it[3], it[4], it[2], time);
      }
    }
  }

  /** The glow and red border posts of the land the player owns. Rebuilt only when it changes. */
  _buildTerritory() {
    const terr = this.world.territory;
    const map = this.world.map;
    const tint = new Path2D();
    const border = new Path2D();
    const enemyBorder = new Path2D();
    const enemyTint = new Path2D();
    const posts = [];
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const who = terr.ownerAt(x, y);
        if (who === 0) continue;
        const p = toWorld(x, y);
        const top = [p.x, p.y - TILE_H / 2];
        const right = [p.x + TILE_W / 2, p.y];
        const bottom = [p.x, p.y + TILE_H / 2];
        const left = [p.x - TILE_W / 2, p.y];
        if (map.isGrass(x, y)) {
          const t = who === 1 ? tint : enemyTint;
          t.moveTo(top[0], top[1]);
          t.lineTo(right[0], right[1]);
          t.lineTo(bottom[0], bottom[1]);
          t.lineTo(left[0], left[1]);
          t.closePath();
        }
        const edges = [[-1, 0, left, top], [0, -1, top, right], [1, 0, right, bottom], [0, 1, bottom, left]];
        for (const [dx, dy, a, b] of edges) {
          if (terr.ownerAt(x + dx, y + dy) === who) continue;
          const path = who === 1 ? border : enemyBorder;
          path.moveTo(a[0], a[1]);
          path.lineTo(b[0], b[1]);
          posts.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 1, who]);
        }
      }
    }
    posts.sort((a, b) => a[1] - b[1]);
    this.tintPath = tint;
    this.enemyTintPath = enemyTint;
    this.enemyBorderPath = enemyBorder;
    this.borderPath = border;
    this.posts = posts;
    this.territoryVersion = terr.version;
  }

  _drawTerritory(ctx, view) {
    if (this.territoryVersion !== this.world.territory.version) this._buildTerritory();
    ctx.fillStyle = 'rgba(255,244,200,0.07)';
    ctx.fill(this.tintPath);
    ctx.strokeStyle = art.css(BORDER_C, 0.5);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.stroke(this.borderPath);
    ctx.fillStyle = 'rgba(120,150,255,0.10)';
    ctx.fill(this.enemyTintPath);
    ctx.strokeStyle = art.css(ENEMY_BORDER_C, 0.55);
    ctx.stroke(this.enemyBorderPath);
    const spr = sprite('post', 10, 14, 5, postBody);
    const sprE = sprite('post2', 10, 14, 5, (c) => postBody(c, ENEMY_BORDER_C));
    for (const [x, y, who] of this.posts) {
      if (x < view.x0 || x > view.x1 || y < view.y0 || y > view.y1) continue;
      stamp(ctx, who === 1 ? spr : sprE, x, y);
    }
  }

  /** Dirt tracks, plus a preview of the road being drawn. */
  _drawRoads(ctx, ui) {
    const roads = this.world.roads;
    if (this.roadsVersion !== roads.version) {
      this.roadPath = new Path2D();
      for (const seg of roads.segments.values()) this._trace(this.roadPath, seg.path);
      this.roadsVersion = roads.version;
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(92,66,36,0.8)';
    ctx.lineWidth = 9;
    ctx.stroke(this.roadPath);
    ctx.strokeStyle = '#c3a271';
    ctx.lineWidth = 6;
    ctx.stroke(this.roadPath);
    if (ui.buildMode !== 'road' || ui.roadStart < 0) return;
    const W = this.world.map.width;
    const start = toWorld(ui.roadStart % W, (ui.roadStart / W) | 0);
    art.outline(ctx, diamond(start.x, start.y), 'rgba(255,224,90,1)', 3);
    const c = ui.hoverCell;
    if (!c || !this.world.map.inBounds(c.x, c.y)) return;
    const to = this.world.map.idx(c.x, c.y);
    const key = `${ui.roadStart}:${to}:${this.world.tick >> 3}`;
    if (this.preview.key !== key) this.preview = { key, path: roads.plan(ui.roadStart, to) };
    if (!this.preview.path) return;
    const path = new Path2D();
    this._trace(path, this.preview.path);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 4;
    ctx.stroke(path);
  }

  _trace(path, cells) {
    const W = this.world.map.width;
    cells.forEach((cell, k) => {
      const p = toWorld(cell % W, (cell / W) | 0);
      if (k === 0) path.moveTo(p.x, p.y);
      else path.lineTo(p.x, p.y);
    });
  }

  /** A flag on its pole, with the goods waiting beside it. */
  _drawFlag(ctx, x, y, flag) {
    stamp(ctx, sprite('roadflag', 18, 28, 6, flagBody), x, y);
    flag.queue.slice(0, 8).forEach((item, k) => {
      art.drawGood(ctx, x - 12 + (k % 4) * 8, y + 3 + Math.floor(k / 4) * 6, item.good);
    });
  }

  _drawFields(ctx, view) {
    const map = this.world.map;
    const W = map.width;
    for (let i = 0; i < map.fields.length; i++) {
      if (map.fields[i] === 0) continue;
      const x = i % W;
      const y = (i / W) | 0;
      const p = toWorld(x, y);
      if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
      art.drawField(this.ctx, p.x, p.y, map.fields[i], x, y);
    }
  }

  _drawCursor(ctx, ui) {
    const c = ui.hoverCell;
    const map = this.world.map;
    if (!c || !map.inBounds(c.x, c.y)) return;
    const p = toWorld(c.x, c.y);
    let color = 'rgba(255,255,255,0.5)';
    if (BUILDINGS[ui.buildMode]) {
      const ok = this.world.canPlace(ui.buildMode, c.x, c.y) === '';
      color = ok ? 'rgba(102,255,102,0.9)' : 'rgba(255,90,77,0.9)';
      const door = toWorld(c.x + 1, c.y + 1);
      art.poly(ctx, diamond(door.x, door.y, 0.6), ok ? 'rgba(102,255,102,0.25)' : 'rgba(255,90,77,0.25)');
      const radius = BUILDINGS[ui.buildMode].radius || 0;
      if (radius > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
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
    }
    art.outline(ctx, diamond(p.x, p.y), color, 2);
  }
}
