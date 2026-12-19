// A small picture of the whole island beside the game, drawn the same way up as the
// map itself: both sides' land, their buildings, and a box round what is on screen.
// Tap or drag on it to go there.
import { GRASS, WATER } from '../sim/map.js';
import { lookOf } from './islandlook.js';
import { TILE_W, TILE_H, toWorld, viewSize } from './iso.js';
import { S } from '../sim/settler.js';

const REDRAW_MS = 500; // how often the island itself is repainted
const SIDES = { 1: ['#c4372f', '#ff6a5c'], 2: ['#3a56c8', '#7f9bff'], 3: ['#338f3c', '#6fd47a'], 4: ['#b9820c', '#ffd24a'] }; // land, buildings

export class Minimap {
  constructor(canvas, camera) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = camera;
    this.cells = document.createElement('canvas'); // one pixel a cell
    this.world = null;
    this.painted = 0;
    this._bind();
  }

  setWorld(world) {
    this.world = world;
    this.cells.width = world.map.width;
    this.cells.height = world.map.height;
    this.painted = -Infinity;
  }


  /** `gameCanvas` is the main view, for how much of the island is on screen. */
  draw(gameCanvas, ui, time) {
    const c = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(c.clientWidth * dpr);
    const h = Math.round(c.clientHeight * dpr);
    if (!w || !h) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const now = performance.now();
    if (now - this.painted > REDRAW_MS) { this.painted = now; this._paint(); }

    const { w: W, h: H } = viewSize();
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    // the same slant and turn as the main map, whichever way it is turned
    const sx = w / (W + H);
    const sy = h / (W + H);
    const o = toWorld(0, 0);
    const ex = toWorld(1, 0);
    const ey = toWorld(0, 1);
    const kx = w / ((W + H) * TILE_W * 0.5);
    const ky = h / ((W + H) * TILE_H * 0.5);
    ctx.setTransform((ex.x - o.x) * kx, (ex.y - o.y) * ky, (ey.x - o.x) * kx, (ey.y - o.y) * ky, (o.x + H * TILE_W * 0.5) * kx, o.y * ky);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.cells, -0.5, -0.5);
    const t = time ?? now / 1000;
    this._alerts(ctx, ui, t);
    this._armies(ctx, t);

    const k = this._scale();
    const vw = (gameCanvas.clientWidth / this.cam.zoom) * k.x;
    const vh = (gameCanvas.clientHeight / this.cam.zoom) * k.y;
    const x = H * sx + this.cam.x * k.x; // world x 0 is the top corner
    const y = this.cam.y * k.y;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x / dpr - vw / dpr / 2, y / dpr - vh / dpr / 2, vw / dpr, vh / dpr);
  }

  /** Pulsing amber dots for waiting buildings. */
  _alerts(ctx, ui, time) {
    if (!ui?.waiting || ui.waiting.size === 0) return;
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    for (const id of ui.waiting) {
      const b = this.world.buildings[id];
      if (!b || b.demolished || b.razed) continue;
      ctx.fillStyle = `rgba(255,176,32,${0.4 + 0.55 * pulse})`;
      ctx.fillRect(b.x - 1.5, b.y - 1.5, 5, 5);
      ctx.fillStyle = '#ffb020';
      ctx.fillRect(b.x - 0.5, b.y - 0.5, 3, 3);
    }
  }

  /** Soldiers and archers on the move, as dots; fighting settlers get a pulsing red mark. */
  _armies(ctx, time) {
    const { settlers, map } = this.world;
    const pulse = 0.55 + 0.45 * Math.sin(time * 6);
    for (const s of settlers) {
      if (s.retired) continue;
      const fighting = s.state === S.FIGHTING || s.state === S.SKIRMISH;
      if (!fighting && ((s.role !== 'soldier' && s.role !== 'archer') || s.home >= 0)) continue;
      const x = s.cell % map.width;
      const y = Math.floor(s.cell / map.width);
      if (fighting) {
        ctx.fillStyle = `rgba(255,64,56,${pulse})`;
        ctx.fillRect(x - 2, y - 2, 6, 6);
        ctx.fillStyle = '#ff4038';
        ctx.fillRect(x - 0.5, y - 0.5, 3, 3);
        continue;
      }
      if (s.state === S.SHOOTING) {
        ctx.fillStyle = `rgba(255,255,255,${pulse})`;
        ctx.fillRect(x - 2, y - 2, 6, 6);
      }
      ctx.fillStyle = SIDES[s.player][1];
      ctx.fillRect(x - 0.5, y - 0.5, 3, 3);
    }
  }

  /** The map has been turned. */
  turned() { this.painted = -Infinity; }

  /** Canvas pixels per world unit. */
  _scale() {
    const { w: W, h: H } = viewSize();
    return {
      x: this.canvas.width / ((W + H) * TILE_W * 0.5),
      y: this.canvas.height / ((W + H) * TILE_H * 0.5),
    };
  }

  _paint() {
    const { map, territory, buildings } = this.world;
    const g = this.cells.getContext('2d');
    const mini = lookOf(this.world.island).mini;
    const dark = this.world.fogOn && this.world.explored[this.world.viewer];
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const i = map.idx(x, y);
        const t = map.terrain[i];
        g.fillStyle = map.ford[i] ? '#d9c48c' : t === WATER ? mini[0] : t !== GRASS ? mini[1] : map.trees[i] ? mini[2] : mini[3];
        g.fillRect(x, y, 1, 1);
        if (dark && !dark[i]) { g.fillStyle = '#0c121e'; g.fillRect(x, y, 1, 1); continue; }
        const who = territory.ownerAt(x, y);
        if (!who || t === WATER) continue;
        const edge = territory.ownerAt(x - 1, y) !== who || territory.ownerAt(x + 1, y) !== who
          || territory.ownerAt(x, y - 1) !== who || territory.ownerAt(x, y + 1) !== who;
        g.globalAlpha = edge ? 1 : 0.35;
        g.fillStyle = SIDES[who][0];
        g.fillRect(x, y, 1, 1);
        g.globalAlpha = 1;
      }
    }
    for (const b of buildings) {
      if (b.demolished || !b.player) continue;
      const big = b.def.kind === 'storage' || b.typeId === 'headquarters';
      g.fillStyle = SIDES[b.player][1];
      g.fillRect(b.x - (big ? 1 : 0), b.y - (big ? 1 : 0), big ? 4 : 2, big ? 4 : 2);
    }
  }

  _bind() {
    const go = (e) => {
      if (!this.world) return;
      const r = this.canvas.getBoundingClientRect();
      const { w: W, h: H } = viewSize();
      const worldW = (W + H) * TILE_W * 0.5;
      const worldH = (W + H) * TILE_H * 0.5;
      this.cam.centerOn(((e.clientX - r.left) / r.width) * worldW - H * TILE_W * 0.5, ((e.clientY - r.top) / r.height) * worldH);
    };
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); go(e); });
    c.addEventListener('pointermove', (e) => { if (c.hasPointerCapture(e.pointerId)) go(e); });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}
