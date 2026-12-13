// Draws the world onto the canvas. It only reads the simulation, never changes it.
//
// The ground (grass, water, mountains, border) rarely changes, so it is drawn
// once into an off-screen image and reused, and redrawn tile by tile only when
// zoomed in far enough that the cached image would look soft.
// Everything standing on the ground is drawn every frame, back to front.
import { GRASS, WATER, MOUNTAIN, NEIGHBORS } from '../sim/map.js';
import { BUILDINGS } from '../data.js';
import { S } from '../sim/settler.js';
import { TILE_W, TILE_H, toWorld, diamond } from './iso.js';
import * as art from './art.js';

const GRASS_C = [0.44, 0.63, 0.3];
const WATER_C = [0.2, 0.42, 0.66];
const SHORE_C = [0.5, 0.68, 0.76];
const MOUNTAIN_C = [0.5, 0.47, 0.42];
const BORDER_C = [0.86, 0.18, 0.14];
export const BACKGROUND = '#1f3857';

const TREE = 0;
const ROCK = 1;
const BUILDING = 2;
const SETTLER = 3;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.world = null;
    this.cache = null;
    this.cacheScale = 1;
    this.cacheVersion = -1;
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
    const bw = this.bounds.x1 - this.bounds.x0;
    const bh = this.bounds.y1 - this.bounds.y0;
    this.cacheScale = Math.min(2, 4096 / bw, 4096 / bh);
    this.cache = document.createElement('canvas');
    this.cache.width = Math.ceil(bw * this.cacheScale);
    this.cache.height = Math.ceil(bh * this.cacheScale);
    this.cacheVersion = -1;
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(this.canvas.clientWidth * this.dpr);
    const h = Math.round(this.canvas.clientHeight * this.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  draw(cam, alpha, time, ui) {
    const ctx = this.ctx;
    const world = this.world;
    this.resize();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    const s = cam.zoom * this.dpr;
    ctx.setTransform(s, 0, 0, s, this.canvas.width / 2 - cam.x * s, this.canvas.height / 2 - cam.y * s);
    const halfW = this.canvas.width / 2 / s;
    const halfH = this.canvas.height / 2 / s;
    const view = { x0: cam.x - halfW - 90, x1: cam.x + halfW + 90, y0: cam.y - halfH - 90, y1: cam.y + halfH + 90 };

    if (this.cacheVersion !== world.territory.version) this._renderCache();
    if (s <= this.cacheScale * 1.25) {
      ctx.imageSmoothingEnabled = true;
      const b = this.bounds;
      ctx.drawImage(this.cache, b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    } else {
      this._drawGround(ctx, view);
    }

    this._drawCursor(ctx, ui);

    const map = world.map;
    const W = map.width;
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
    for (const st of world.settlers) {
      if (st.state === S.INSIDE) continue;
      const [vx, vy] = st.visual(alpha, W);
      const p = toWorld(vx, vy);
      const px = p.x + (((st.id * 7) % 9) - 4) * 2;
      const py = p.y + (((st.id * 5) % 7) - 3) * 1.2;
      if (px < view.x0 || px > view.x1 || py < view.y0 || py > view.y1) continue;
      items.push([vx + vy + 0.3, SETTLER, st, px, py]);
    }
    items.sort((a, b) => a[0] - b[0]);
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
        default:
          art.drawSettler(ctx, it[3], it[4], it[2], time);
      }
    }
  }

  _renderCache() {
    const c = this.cache.getContext('2d');
    const b = this.bounds;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.cache.width, this.cache.height);
    c.setTransform(this.cacheScale, 0, 0, this.cacheScale, -b.x0 * this.cacheScale, -b.y0 * this.cacheScale);
    this._drawGround(c, null);
    this.cacheVersion = this.world.territory.version;
  }

  _drawGround(ctx, view) {
    const map = this.world.map;
    const W = map.width;
    const H = map.height;
    const inView = (p) => !view || (p.x > view.x0 - 40 && p.x < view.x1 + 40 && p.y > view.y0 - 40 && p.y < view.y1 + 60);
    // Walk the diagonals back to front so mountain peaks overlap correctly.
    for (let d = 0; d < W + H - 1; d++) {
      for (let x = Math.max(0, d - H + 1); x < Math.min(W, d + 1); x++) {
        const y = d - x;
        const p = toWorld(x, y);
        if (inView(p)) this._drawCell(ctx, map, x, y, p.x, p.y);
      }
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const p = toWorld(x, y);
        if (inView(p)) this._drawBorder(ctx, x, y, p.x, p.y);
      }
    }
  }

  _drawCell(ctx, map, x, y, px, py) {
    const shade = art.hash01(x, y, 9) * 0.07 - 0.035;
    const t = map.terrain[map.idx(x, y)];
    if (t === WATER) {
      let col = WATER_C;
      if (NEIGHBORS.some(([dx, dy]) => map.isGrass(x + dx, y + dy))) {
        col = col.map((v, k) => v + (SHORE_C[k] - v) * 0.45);
      }
      art.poly(ctx, diamond(px, py, 1.03), art.css(art.shift(col, shade)));
    } else if (t === MOUNTAIN) {
      art.poly(ctx, diamond(px, py, 1.03), art.css(art.shift(MOUNTAIN_C, shade)));
      const peakH = 22 + art.hash01(x, y, 7) * 16;
      const apex = [px + art.hash01(x, y, 8) * 8 - 4, py - peakH];
      const left = [px - 30, py + 3];
      const right = [px + 30, py + 3];
      const front = [px, py + 12];
      art.poly(ctx, [left, apex, front], art.css(art.shift(MOUNTAIN_C, -0.1)));
      art.poly(ctx, [front, apex, right], art.css(art.shift(MOUNTAIN_C, 0.06)));
      if (peakH > 30) {
        const at = (p, k) => [apex[0] + (p[0] - apex[0]) * k, apex[1] + (p[1] - apex[1]) * k];
        art.poly(ctx, [at(left, 0.3), apex, at(right, 0.3), at(front, 0.3)], '#edeff4');
      }
    } else if (t === GRASS) {
      art.poly(ctx, diamond(px, py, 1.03), art.css(art.shift(GRASS_C, shade)));
      if (this.world.territory.ownerAt(x, y) === 1) art.poly(ctx, diamond(px, py, 1), 'rgba(255,242,204,0.05)');
    }
  }

  _drawBorder(ctx, x, y, px, py) {
    const terr = this.world.territory;
    const who = terr.ownerAt(x, y);
    if (who === 0) return;
    const top = [px, py - TILE_H / 2];
    const right = [px + TILE_W / 2, py];
    const bottom = [px, py + TILE_H / 2];
    const left = [px - TILE_W / 2, py];
    const edges = [[-1, 0, left, top], [0, -1, top, right], [1, 0, right, bottom], [0, 1, bottom, left]];
    for (const [dx, dy, a, b] of edges) {
      if (terr.ownerAt(x + dx, y + dy) === who) continue;
      art.line(ctx, a[0], a[1], b[0], b[1], art.css(BORDER_C, 0.5), 2);
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      art.circle(ctx, mx, my - 1, 3.2, art.css([0.25, 0.1, 0.08]));
      art.circle(ctx, mx, my - 2, 2.4, art.css(BORDER_C));
    }
  }

  _drawCursor(ctx, ui) {
    const c = ui.hoverCell;
    const map = this.world.map;
    if (!c || !map.inBounds(c.x, c.y)) return;
    const p = toWorld(c.x, c.y);
    let color = 'rgba(255,255,255,0.5)';
    if (ui.buildMode) {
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
