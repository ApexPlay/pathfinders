// The ground: grass, shore, water and mountains.
// It never changes during a game, so it is painted once into square "chunks"
// (off-screen images) as they come into view, then stamped each frame. Painting
// a chunk can be as detailed as we like because it only happens once.
import { GRASS, WATER, MOUNTAIN, COAL, IRON, GOLD, NEIGHBORS } from '../sim/map.js';
import { TILE_W, TILE_H, toWorld, diamond } from './iso.js';
import * as art from './art.js';

const CHUNK = 512;          // chunk size in world units
const MAX_CHUNKS = 24;      // keeps memory modest on an iPad
const BUILDS_PER_FRAME = 2; // spread the painting over frames while panning

export const DEEP_WATER = [0.106, 0.208, 0.322]; // also the page background
const SHALLOW_WATER = [0.33, 0.66, 0.74];
const GRASS_LUSH = [0.34, 0.58, 0.28];
const GRASS_DRY = [0.52, 0.65, 0.3];
const SAND = [0.88, 0.82, 0.62];
const ROCK_C = [0.46, 0.44, 0.41];

const smooth = (t) => t * t * (3 - 2 * t);
function vnoise(x, y, salt) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = smooth(x - xi);
  const fy = smooth(y - yi);
  const h = (a, b) => art.hash01(a, b, salt);
  const top = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * fx;
  const bot = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * fx;
  return top + (bot - top) * fy;
}

export class Ground {
  constructor() {
    this.chunks = new Map();
    this.scale = 2;
    this.sparkles = [];
  }

  setWorld(world, bounds) {
    this.world = world;
    this.bounds = bounds;
    this.chunks.clear();
    const map = world.map;
    const W = map.width;
    const H = map.height;
    // Distance from land for every water tile: shallow near shore, deep far out.
    this.depth = new Uint8Array(W * H).fill(9);
    const queue = [];
    for (let i = 0; i < W * H; i++) {
      if (map.terrain[i] !== WATER) { this.depth[i] = 0; queue.push(i); }
    }
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q];
      const x = i % W;
      const y = (i / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!map.inBounds(x + dx, y + dy)) continue;
        const j = map.idx(x + dx, y + dy);
        if (this.depth[j] > this.depth[i] + 1) { this.depth[j] = this.depth[i] + 1; queue.push(j); }
      }
    }
    // A sparse set of water tiles that glitter.
    this.sparkles = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (map.terrain[map.idx(x, y)] !== WATER || art.hash01(x, y, 21) > 0.24) continue;
        const p = toWorld(x, y);
        this.sparkles.push({ x: p.x + (art.hash01(x, y, 22) - 0.5) * 36, y: p.y + (art.hash01(x, y, 23) - 0.5) * 16,
          ph: art.hash01(x, y, 24) * 6.28, sp: 0.8 + art.hash01(x, y, 25) });
      }
    }
  }

  /** Stamps the ground onto ctx (already in world coordinates). */
  draw(ctx, view, time) {
    const b = this.bounds;
    const cx0 = Math.max(0, Math.floor((view.x0 - b.x0) / CHUNK));
    const cx1 = Math.floor((view.x1 - b.x0) / CHUNK);
    const cy0 = Math.max(0, Math.floor((view.y0 - b.y0) / CHUNK));
    const cy1 = Math.floor((view.y1 - b.y0) / CHUNK);
    const maxX = Math.ceil((b.x1 - b.x0) / CHUNK) - 1;
    const maxY = Math.ceil((b.y1 - b.y0) / CHUNK) - 1;
    let builds = 0;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    for (let cy = cy0; cy <= Math.min(cy1, maxY); cy++) {
      for (let cx = cx0; cx <= Math.min(cx1, maxX); cx++) {
        const key = (cy * 64 + cx) * 4 + (this.scale > 1 ? 1 : 0);
        let ch = this.chunks.get(key);
        if (!ch) {
          if (builds >= BUILDS_PER_FRAME && this.chunks.size > 0) continue;
          ch = this._build(cx, cy);
          this.chunks.set(key, ch);
          builds++;
        }
        ch.used = time;
        ctx.drawImage(ch.canvas, b.x0 + cx * CHUNK, b.y0 + cy * CHUNK, CHUNK, CHUNK);
      }
    }
    // Quietly paint the neighbours so panning never shows holes.
    if (builds === 0) this._prefetch(cx0 - 1, cx1 + 1, cy0 - 1, cy1 + 1, maxX, maxY);
    if (this.chunks.size > MAX_CHUNKS) this._evict();
    this._drawSparkles(ctx, view, time);
  }

  _prefetch(cx0, cx1, cy0, cy1, maxX, maxY) {
    for (let cy = Math.max(0, cy0); cy <= Math.min(cy1, maxY); cy++) {
      for (let cx = Math.max(0, cx0); cx <= Math.min(cx1, maxX); cx++) {
        const key = (cy * 64 + cx) * 4 + (this.scale > 1 ? 1 : 0);
        if (this.chunks.has(key)) continue;
        this.chunks.set(key, this._build(cx, cy));
        return;
      }
    }
  }

  _evict() {
    const sorted = [...this.chunks.entries()].sort((a, b) => a[1].used - b[1].used);
    while (this.chunks.size > MAX_CHUNKS - 4) this.chunks.delete(sorted.shift()[0]);
  }

  _drawSparkles(ctx, view, time) {
    ctx.fillStyle = '#ffffff';
    for (const s of this.sparkles) {
      if (s.x < view.x0 || s.x > view.x1 || s.y < view.y0 || s.y > view.y1) continue;
      const a = Math.sin(time * s.sp + s.ph);
      if (a < 0.45) continue;
      ctx.globalAlpha = (a - 0.45) * 0.9;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, 3.2 + a * 2, 0.9, 0, 0, 6.283);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // --- Painting one chunk -----------------------------------------------------------
  _build(cx, cy) {
    const GS = this.scale > 1 ? 2 : 1;
    const b = this.bounds;
    const ox = b.x0 + cx * CHUNK;
    const oy = b.y0 + cy * CHUNK;
    const canvas = document.createElement('canvas');
    canvas.width = CHUNK * GS;
    canvas.height = CHUNK * GS;
    const c = canvas.getContext('2d');
    c.setTransform(GS, 0, 0, GS, -ox * GS, -oy * GS);
    c.fillStyle = art.css(DEEP_WATER);
    c.fillRect(ox - 1, oy - 1, CHUNK + 2, CHUNK + 2);
    c.save();
    c.beginPath();
    c.rect(ox, oy, CHUNK, CHUNK);
    c.clip();

    const map = this.world.map;
    const W = map.width;
    const H = map.height;
    // Tiles whose picture can reach into this chunk (mountain peaks reach up ~60).
    const tiles = [];
    for (let d = 0; d < W + H - 1; d++) {
      for (let x = Math.max(0, d - H + 1); x < Math.min(W, d + 1); x++) {
        const y = d - x;
        const p = toWorld(x, y);
        if (p.x > ox - 50 && p.x < ox + CHUNK + 50 && p.y > oy - 24 && p.y < oy + CHUNK + 70) {
          tiles.push([x, y, p.x, p.y]);
        }
      }
    }
    // Pass 1: flat colors for every tile, so edges blend without seams.
    for (const [x, y, px, py] of tiles) this._base(c, map, x, y, px, py);
    // Pass 2: detail, back to front so peaks overlap what is behind them.
    for (const [x, y, px, py] of tiles) this._detail(c, map, x, y, px, py);
    c.restore();
    return { canvas, used: 0 };
  }

  _base(c, map, x, y, px, py) {
    const i = map.idx(x, y);
    const t = map.terrain[i];
    let col;
    if (t === WATER) {
      const d = this.depth[i];
      col = art.mix(SHALLOW_WATER, DEEP_WATER, Math.min(1, Math.max(0, (d - 1) / 4.5)));
      col = art.shift(col, (vnoise(x * 0.7, y * 0.7, 31) - 0.5) * 0.045);
    } else if (t === MOUNTAIN) {
      col = art.shift(ROCK_C, (art.hash01(x, y, 9) - 0.5) * 0.05);
    } else {
      const patch = vnoise(x / 5, y / 5, 1);
      col = art.mix(GRASS_LUSH, GRASS_DRY, patch * 0.8);
      col = art.shift(col, (vnoise(x / 1.6, y / 1.6, 2) - 0.5) * 0.07 + (art.hash01(x, y, 9) - 0.5) * 0.035);
    }
    art.poly(c, diamond(px, py, 1.06), art.css(col));
  }

  _detail(c, map, x, y, px, py) {
    const i = map.idx(x, y);
    const t = map.terrain[i];
    if (t === GRASS) this._grass(c, map, x, y, px, py);
    else if (t === WATER) {
      this._water(c, map, x, y, px, py);
      if (map.fish[i]) this._shoal(c, x, y, px, py);
    }
    else {
      this._mountain(c, x, y, px, py);
      if (map.deposits[i]) this._seam(c, x, y, px, py, map.deposits[i], map.rich[i]);
    }
  }

  /** Lumps of coal, iron or copper ore on the face of a mountain; a rich seam has far more. */
  _seam(c, x, y, px, py, kind, rich) {
    const [edge, body, shine] = kind === COAL ? ['#000000', '#17171c', '#8d93a8']
      : kind === IRON ? ['#3d4654', '#cfd8e6', '#ffffff'] // silver
      : kind === GOLD ? ['#7a5200', '#ffd21e', '#fffbd0']
        : ['#5a1e08', '#d2611e', '#ffc078'];              // rust
    // spread over the lower front of the mountain, where neighbours don't hide them
    const spots = [[0, 6], [-11, 3], [11, 2], [-4, -5], [7, -7], [-17, 7], [17, 7], [2, -15], [-9, -10]];
    for (let k = 0; k < (rich ? 9 : 4); k++) {
      const sx = px + spots[k][0] + art.hash01(x, y, 120 + k) * 4 - 2;
      const sy = py + spots[k][1] + art.hash01(x, y, 130 + k) * 4 - 2;
      const r = 2.6 + art.hash01(x, y, 140 + k) * 1.6;
      art.poly(c, [[sx - r - 1, sy + 0.5], [sx - 1, sy - r - 0.5], [sx + r + 1, sy - 1], [sx + 1, sy + r]], edge);
      art.poly(c, [[sx - r, sy], [sx - 1, sy - r], [sx + r, sy - 1], [sx + 0.5, sy + r - 1]], body);
      art.circle(c, sx - 0.8, sy - 1.2, 0.9, shine);
    }
  }

  /** A point inside the tile's diamond, a and b in 0..1. */
  _pt(px, py, a, b) {
    return [px + (a - b) * TILE_W * 0.5, py - TILE_H * 0.5 + (a + b) * TILE_H * 0.5];
  }

  _grass(c, map, x, y, px, py) {
    const hash = (s) => art.hash01(x, y, s);
    // grass blades, in a darker and a lighter green
    for (let k = 0; k < 6; k++) {
      const [bx, by] = this._pt(px, py, hash(40 + k), hash(60 + k));
      const dark = k % 2 === 0;
      c.strokeStyle = dark ? 'rgba(40,86,36,0.45)' : 'rgba(150,200,90,0.5)';
      c.lineWidth = 0.9;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(bx - 1.2, by + 0.5);
      c.lineTo(bx - 1.6, by - 3.2);
      c.moveTo(bx + 0.2, by + 0.5);
      c.lineTo(bx + 0.4, by - 4);
      c.moveTo(bx + 1.4, by + 0.5);
      c.lineTo(bx + 2, by - 2.8);
      c.stroke();
    }
    // a few small flowers
    if (hash(80) < 0.16) {
      const [fx, fy] = this._pt(px, py, hash(81), hash(82));
      const cols = ['#fff6d0', '#f4d44a', '#f2a6c4', '#ffffff'];
      art.circle(c, fx, fy - 2, 1.5, cols[Math.floor(hash(83) * 4)]);
      art.circle(c, fx, fy - 2, 0.6, '#d49a20');
    }
    if (hash(90) < 0.05) {
      const [qx, qy] = this._pt(px, py, hash(91), hash(92));
      art.ellipse(c, qx, qy, 2.2, 1.2, 'rgba(120,118,110,0.7)');
    }
    // sandy shore where the grass meets water
    for (const [dx, dy, a, b] of this._edges(px, py)) {
      if (!map.inBounds(x + dx, y + dy) || map.terrain[map.idx(x + dx, y + dy)] !== WATER) continue;
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const inner = [mid[0] + (px - mid[0]) * 0.5, mid[1] + (py - mid[1]) * 0.5];
      const g = c.createLinearGradient(mid[0], mid[1], inner[0], inner[1]);
      g.addColorStop(0, art.css(SAND, 0.95));
      g.addColorStop(0.55, art.css(SAND, 0.5));
      g.addColorStop(1, art.css(SAND, 0));
      const a2 = [a[0] + (px - a[0]) * 0.5, a[1] + (py - a[1]) * 0.5];
      const b2 = [b[0] + (px - b[0]) * 0.5, b[1] + (py - b[1]) * 0.5];
      art.poly(c, [a, b, b2, a2], g);
    }
  }

  _edges(px, py) {
    const top = [px, py - TILE_H / 2];
    const right = [px + TILE_W / 2, py];
    const bottom = [px, py + TILE_H / 2];
    const left = [px - TILE_W / 2, py];
    return [[-1, 0, left, top], [0, -1, top, right], [1, 0, right, bottom], [0, 1, bottom, left]];
  }

  _water(c, map, x, y, px, py) {
    // pale foam along the shore
    for (const [dx, dy, a, b] of this._edges(px, py)) {
      if (!map.inBounds(x + dx, y + dy) || map.terrain[map.idx(x + dx, y + dy)] === WATER) continue;
      const a2 = [a[0] + (px - a[0]) * 0.1, a[1] + (py - a[1]) * 0.1];
      const b2 = [b[0] + (px - b[0]) * 0.1, b[1] + (py - b[1]) * 0.1];
      art.line(c, a2[0], a2[1], b2[0], b2[1], 'rgba(255,255,255,0.22)', 6);
      art.line(c, a2[0], a2[1], b2[0], b2[1], 'rgba(255,255,255,0.7)', 2);
    }
    // soft ripples
    if (this.depth[map.idx(x, y)] > 1) {
      for (let k = 0; k < 2; k++) {
        const [rx, ry] = this._pt(px, py, art.hash01(x, y, 100 + k), art.hash01(x, y, 110 + k));
        c.strokeStyle = 'rgba(255,255,255,0.13)';
        c.lineWidth = 1;
        c.beginPath();
        c.ellipse(rx, ry, 6 + k * 2, 1.7, 0, 0, Math.PI);
        c.stroke();
      }
    }
  }

  /** Three fish under a ring of ripples. */
  _shoal(c, x, y, px, py) {
    c.strokeStyle = 'rgba(255,255,255,0.45)';
    c.lineWidth = 1;
    c.beginPath();
    c.ellipse(px, py, 19, 9, 0, 0, Math.PI * 2);
    c.stroke();
    const spots = [[-8, -3], [7, -1], [-2, 5]];
    for (let k = 0; k < 3; k++) {
      const fx = px + spots[k][0] + art.hash01(x, y, 150 + k) * 4 - 2;
      const fy = py + spots[k][1];
      const way = art.hash01(x, y, 160 + k) < 0.5 ? -1 : 1;
      art.ellipse(c, fx, fy, 5.6, 2.8, '#173a52');
      art.ellipse(c, fx, fy - 0.3, 4.6, 2, '#dfeaf2');
      art.poly(c, [[fx - way * 4, fy], [fx - way * 8.5, fy - 3], [fx - way * 8.5, fy + 3]], '#dfeaf2');
      art.circle(c, fx + way * 2.6, fy - 0.6, 0.8, '#173a52');
    }
  }

  _mountain(c, x, y, px, py) {
    const h = art.hash01(x, y, 7);
    const peakH = 26 + h * 22;
    const jx = art.hash01(x, y, 8) * 10 - 5;
    const apex = [px + jx, py - peakH];
    const left = [px - 31, py + 4];
    const right = [px + 31, py + 4];
    const front = [px, py + 14];
    const sl = [px - 15 + jx * 0.4, py - peakH * 0.5 - h * 6];
    const sr = [px + 16 + jx * 0.4, py - peakH * 0.52 + h * 4];
    art.softShadow(c, px + 6, py + 6, 38, 13, 0.3);
    // shaded left face, lit right face
    const gl = c.createLinearGradient(0, apex[1], 0, py + 14);
    gl.addColorStop(0, 'rgb(122,116,112)');
    gl.addColorStop(1, 'rgb(70,66,66)');
    art.poly(c, [left, sl, apex, front], gl);
    const gr = c.createLinearGradient(0, apex[1], 0, py + 14);
    gr.addColorStop(0, 'rgb(190,182,172)');
    gr.addColorStop(1, 'rgb(112,104,98)');
    art.poly(c, [front, apex, sr, right], gr);
    // rocky creases
    c.strokeStyle = 'rgba(30,28,30,0.28)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(apex[0], apex[1] + 2);
    c.lineTo(front[0] - 3, front[1] - 3);
    c.moveTo(sl[0] + 2, sl[1] + 3);
    c.lineTo(px - 9, py + 8);
    c.moveTo(sr[0] - 2, sr[1] + 3);
    c.lineTo(px + 11, py + 7);
    c.stroke();
    c.strokeStyle = 'rgba(255,250,240,0.35)';
    c.beginPath();
    c.moveTo(apex[0], apex[1]);
    c.lineTo(sr[0], sr[1]);
    c.lineTo(right[0] - 1, right[1]);
    c.stroke();
    // snow cap with a ragged lower edge
    if (peakH > 34) {
      const at = (p, k) => [apex[0] + (p[0] - apex[0]) * k, apex[1] + (p[1] - apex[1]) * k];
      const l = at(sl, 0.52);
      const r = at(sr, 0.52);
      const f = at(front, 0.36);
      const snow = [apex, l, [(l[0] + f[0]) / 2 - 1, (l[1] + f[1]) / 2 + 2], f,
        [(r[0] + f[0]) / 2 + 2, (r[1] + f[1]) / 2 + 3], r];
      art.poly(c, snow, 'rgb(244,246,252)');
      art.poly(c, [apex, f, [(r[0] + f[0]) / 2 + 2, (r[1] + f[1]) / 2 + 3], r], 'rgba(150,170,205,0.35)');
    }
    art.outline(c, [left, sl, apex, sr, right, front], 'rgba(30,26,28,0.35)', 1);
  }
}
