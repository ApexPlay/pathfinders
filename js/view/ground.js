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
    this._paintFields(map);
    // Where water meets land, for the little waves that run up the shore.
    this.shore = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (map.terrain[map.idx(x, y)] !== WATER) continue;
        const p = toWorld(x, y);
        for (const [dx, dy, a, b] of this._edges(p.x, p.y)) {
          if (!map.inBounds(x + dx, y + dy) || map.terrain[map.idx(x + dx, y + dy)] === WATER) continue;
          const mx = (a[0] + b[0]) / 2;
          const my = (a[1] + b[1]) / 2;
          // pointing from the shore out into the water
          this.shore.push({ a, b, x: mx, y: my, ox: (p.x - mx) * 0.55, oy: (p.y - my) * 0.55, ph: art.hash01(x + dx, y + dy, 26) });
        }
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

  /**
   * Water and grass colours as pictures with one pixel per tile. Stretched over the
   * map they blend from tile to tile, so there is no checkerboard of diamonds.
   */
  _paintFields(map) {
    const W = map.width;
    const H = map.height;
    let depth = Float32Array.from(this.depth);
    for (let pass = 0; pass < 3; pass++) {
      const next = new Float32Array(W * H);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          let sum = 0;
          let n = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (!map.inBounds(x + dx, y + dy)) continue;
              sum += depth[map.idx(x + dx, y + dy)];
              n++;
            }
          }
          next[map.idx(x, y)] = sum / n;
        }
      }
      depth = next;
    }
    const field = (colorAt) => {
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const c = canvas.getContext('2d');
      const img = c.createImageData(W, H);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const col = colorAt(x, y);
          const o = (y * W + x) * 4;
          for (let k = 0; k < 3; k++) img.data[o + k] = Math.max(0, Math.min(255, Math.round(col[k] * 255)));
          img.data[o + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
      return canvas;
    };
    this.waterField = field((x, y) => {
      const d = depth[map.idx(x, y)];
      const col = art.mix(SHALLOW_WATER, DEEP_WATER, smooth(Math.min(1, Math.max(0, (d - 0.5) / 5))));
      return art.shift(col, (vnoise(x / 3.5, y / 3.5, 31) - 0.5) * 0.045);
    });
    this.grassField = field((x, y) => {
      const col = art.mix(GRASS_LUSH, GRASS_DRY, vnoise(x / 5, y / 5, 1) * 0.8);
      return art.shift(col, (vnoise(x / 1.6, y / 1.6, 2) - 0.5) * 0.07 + (art.hash01(x, y, 9) - 0.5) * 0.025);
    });
  }

  /** Lays a one-pixel-per-tile picture over the map, pixel centres on tile centres. */
  _stretch(c, field) {
    c.save();
    c.transform(TILE_W / 2, TILE_H / 2, -TILE_W / 2, TILE_H / 2, 0, 0);
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(field, -0.5, -0.5);
    c.restore();
  }

  /** Thin waves that run up the shore and fade. */
  _drawShore(ctx, view, time) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    for (let band = 0; band < 3; band++) {
      const t = (time * 0.28 + band / 3) % 1; // 0 out on the water, 1 at the sand
      ctx.globalAlpha = Math.sin(t * Math.PI) * 0.4;
      ctx.beginPath();
      for (const s of this.shore) {
        if (Math.floor(s.ph * 3) !== band || s.x < view.x0 || s.x > view.x1 || s.y < view.y0 || s.y > view.y1) continue;
        const k = 0.15 + (1 - t) * 0.85;
        const x0 = s.a[0] + (s.b[0] - s.a[0]) * 0.2 + s.ox * k;
        const y0 = s.a[1] + (s.b[1] - s.a[1]) * 0.2 + s.oy * k;
        const x1 = s.a[0] + (s.b[0] - s.a[0]) * 0.8 + s.ox * k;
        const y1 = s.a[1] + (s.b[1] - s.a[1]) * 0.8 + s.oy * k;
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo((x0 + x1) / 2 + s.ox * 0.18, (y0 + y1) / 2 + s.oy * 0.18, x1, y1);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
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
    this._drawShore(ctx, view, time);
    this._drawShoals(ctx, view, time);
    this._drawSparkles(ctx, view, time);
  }

  /** Fish are drawn every frame, not into the cached ground, so they can swim. */
  _drawShoals(ctx, view, time) {
    const map = this.world.map;
    for (let i = 0; i < map.fish.length; i++) {
      if (!map.fish[i]) continue;
      const x = i % map.width;
      const y = (i / map.width) | 0;
      const p = toWorld(x, y);
      if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
      art.drawShoal(ctx, p.x, p.y, i, time);
    }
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
    // Pass 1: ground colours. Water goes everywhere, then land is cut out on top of it.
    this._stretch(c, this.waterField);
    c.save();
    c.beginPath();
    for (const [x, y, px, py] of tiles) {
      if (map.terrain[map.idx(x, y)] !== GRASS) continue;
      diamond(px, py, 1.06).forEach(([a, b], k) => (k ? c.lineTo(a, b) : c.moveTo(a, b)));
      c.closePath();
    }
    c.clip();
    this._stretch(c, this.grassField);
    c.restore();
    for (const [x, y, px, py] of tiles) {
      if (map.terrain[map.idx(x, y)] !== MOUNTAIN) continue;
      art.poly(c, diamond(px, py, 1.06), art.css(art.shift(ROCK_C, (art.hash01(x, y, 9) - 0.5) * 0.05)));
    }
    // Pass 2: detail, back to front so peaks overlap what is behind them.
    for (const [x, y, px, py] of tiles) this._detail(c, map, x, y, px, py);
    c.restore();
    return { canvas, used: 0 };
  }

  _detail(c, map, x, y, px, py) {
    const i = map.idx(x, y);
    const t = map.terrain[i];
    if (t === GRASS) this._grass(c, map, x, y, px, py);
    else if (t === WATER) {
      this._water(c, map, x, y, px, py);
    }
    else {
      this._mountain(c, x, y, px, py);
      if (map.deposits[i]) this._seam(c, x, y, px, py, map.deposits[i], map.rich[i]);
    }
  }

  /** Ore showing on the face of a mountain, each kind with a shape of its own; a rich seam has far more. */
  _seam(c, x, y, px, py, kind, rich) {
    const h = (s) => art.hash01(x, y, s);
    // spread over the lower front of the mountain, where neighbours don't hide them
    const spots = [[0, 5], [-12, 3], [12, 2], [-5, -6], [8, -8], [-18, 7], [18, 7], [2, -16], [-10, -11]];
    const at = (k) => [px + spots[k][0] + h(120 + k) * 4 - 2, py + spots[k][1] + h(130 + k) * 4 - 2];
    const count = rich ? 8 : 4;
    const vein = (y0, color, width) => {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(px - 19, py + y0 + 4);
      for (let k = 1; k <= 5; k++) c.lineTo(px - 19 + k * 7.6, py + y0 + 4 - k * 1.6 + (k % 2 ? -3 : 2) * h(150 + k));
      c.stroke();
    };
    if (kind === COAL) {
      // black bands of strata and square lumps
      vein(0, 'rgba(12,12,16,0.92)', rich ? 4.5 : 3.2);
      if (rich) vein(-9, 'rgba(12,12,16,0.85)', 3);
      for (let k = 0; k < count; k++) {
        const [sx, sy] = at(k);
        art.poly(c, [[sx - 3, sy - 2], [sx + 1.5, sy - 3.4], [sx + 3.6, sy + 0.4], [sx + 1, sy + 3], [sx - 3, sy + 1.6]], '#101014');
        art.poly(c, [[sx - 3, sy - 2], [sx + 1.5, sy - 3.4], [sx, sy - 0.8]], '#6c7288');
      }
    } else if (kind === IRON) {
      // silver crystals standing upright
      vein(1, 'rgba(206,216,232,0.75)', 1.6);
      for (let k = 0; k < count; k++) {
        const [sx, sy] = at(k);
        const tall = 7 + h(160 + k) * 4;
        for (const [dx, t, w] of [[-2.6, tall * 0.65, 1.8], [2.6, tall * 0.55, 1.6], [0, tall, 2.2]]) {
          art.poly(c, [[sx + dx - w, sy + 2], [sx + dx - w, sy + 2 - t * 0.7], [sx + dx, sy + 2 - t], [sx + dx, sy + 2]], '#eef3fb');
          art.poly(c, [[sx + dx, sy + 2], [sx + dx, sy + 2 - t], [sx + dx + w, sy + 2 - t * 0.7], [sx + dx + w, sy + 2]], '#8b9ab4');
        }
      }
    } else if (kind === GOLD) {
      // bright jagged veins that glint
      vein(0, '#8a5a00', 4);
      vein(0, '#ffd21e', 2.2);
      if (rich) vein(-9, '#ffd21e', 1.8);
      for (let k = 0; k < count; k++) {
        const [sx, sy] = at(k);
        art.circle(c, sx, sy, 2.6, '#ffc400');
        const r = 4.6;
        art.poly(c, [[sx, sy - r], [sx + 1, sy - 1], [sx + r, sy], [sx + 1, sy + 1], [sx, sy + r], [sx - 1, sy + 1], [sx - r, sy], [sx - 1, sy - 1]], '#fff3a8');
      }
    } else {
      // round rusty nodules, some turned green by the weather
      for (let k = 0; k < count; k++) {
        const [sx, sy] = at(k);
        art.ellipse(c, sx + 1, sy + 3, 6, 3, 'rgba(176,84,32,0.55)'); // the stain running down
        art.circle(c, sx, sy, 3.6, '#8a3208');
        art.circle(c, sx - 0.5, sy - 0.6, 2.8, '#e8752a');
        art.circle(c, sx - 1.2, sy - 1.4, 1, '#ffd0a0');
        if (k % 2 === 0) art.circle(c, sx + 3.4, sy + 1.4, 1.8, '#3fb89a');
      }
    }
  }

  /** A point inside the tile's diamond, a and b in 0..1. */
  _pt(px, py, a, b) {
    return [px + (a - b) * TILE_W * 0.5, py - TILE_H * 0.5 + (a + b) * TILE_H * 0.5];
  }

  _grass(c, map, x, y, px, py) {
    const hash = (s) => art.hash01(x, y, s);
    // grain
    for (let k = 0; k < 12; k++) {
      const [gx, gy] = this._pt(px, py, hash(200 + k), hash(220 + k));
      c.fillStyle = k % 2 ? 'rgba(30,70,28,0.22)' : 'rgba(214,232,130,0.24)';
      c.fillRect(gx, gy, 1.6, 1);
    }
    // grass blades, in a darker and a lighter green
    const blades = 3 + Math.floor(hash(84) * 4);
    for (let k = 0; k < blades; k++) {
      const [bx, by] = this._pt(px, py, hash(40 + k), hash(60 + k));
      c.strokeStyle = k % 2 === 0 ? 'rgba(40,86,36,0.45)' : 'rgba(150,200,90,0.5)';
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
    // wildflowers grow in drifts, with the odd one elsewhere
    const drift = vnoise(x / 2.5, y / 2.5, 85);
    const flowers = drift > 0.68 ? 3 + Math.floor(hash(86) * 3) : hash(80) < 0.08 ? 1 : 0;
    const colour = ['#fff6d0', '#f4d44a', '#f2a6c4', '#c9b4ff'][Math.floor(vnoise(x / 6, y / 6, 87) * 3.99)];
    for (let k = 0; k < flowers; k++) {
      const [fx, fy] = this._pt(px, py, hash(81 + k * 7), hash(82 + k * 7));
      art.circle(c, fx, fy - 2, 1.4, colour);
      art.circle(c, fx, fy - 2, 0.6, '#d49a20');
    }
    if (hash(90) < 0.09) {
      for (let k = 0; k < 3; k++) {
        const [qx, qy] = this._pt(px, py, hash(91) * 0.7 + hash(93 + k) * 0.3, hash(92) * 0.7 + hash(96 + k) * 0.3);
        art.ellipse(c, qx, qy + 0.6, 2.2 - k * 0.4, 1.2, 'rgba(60,60,40,0.3)');
        art.ellipse(c, qx, qy, 2 - k * 0.4, 1.1, 'rgba(176,170,150,0.9)');
      }
    }
    // scree and tufts where the grass runs into a mountain
    for (const [dx, dy, a, b] of this._edges(px, py)) {
      if (!map.inBounds(x + dx, y + dy) || map.terrain[map.idx(x + dx, y + dy)] !== MOUNTAIN) continue;
      for (let k = 0; k < 6; k++) {
        const u = hash(230 + k + dx * 3 + dy);
        const inward = hash(240 + k) * 0.5 - 0.12;
        const sx = a[0] + (b[0] - a[0]) * u + (px - a[0] - (b[0] - a[0]) * u) * inward;
        const sy = a[1] + (b[1] - a[1]) * u + (py - a[1] - (b[1] - a[1]) * u) * inward;
        if (k % 2) art.ellipse(c, sx, sy, 2.6, 1.6, 'rgba(112,104,94,0.85)');
        else art.ellipse(c, sx, sy, 3.6, 2, 'rgba(78,118,52,0.8)');
      }
    }
    // a ragged sandy shore where the grass meets water
    for (const [dx, dy, a, b] of this._edges(px, py)) {
      if (!map.inBounds(x + dx, y + dy) || map.terrain[map.idx(x + dx, y + dy)] !== WATER) continue;
      for (let k = 0; k < 5; k++) {
        const u = (k + hash(250 + k) * 0.6 + 0.2) / 5;
        const sx = a[0] + (b[0] - a[0]) * u;
        const sy = a[1] + (b[1] - a[1]) * u;
        const r = 4.5 + hash(260 + k + dx + dy * 3) * 3.5;
        art.ellipse(c, sx + (px - sx) * 0.16, sy + (py - sy) * 0.16, r * 1.5, r * 0.8, art.css(SAND, 0.38));
        art.ellipse(c, sx + (px - sx) * 0.06, sy + (py - sy) * 0.06, r, r * 0.52, art.css(SAND, 0.85));
      }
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
    // clear shallows showing the sand, fading out from the shore
    for (const [dx, dy, a, b] of this._edges(px, py)) {
      if (!map.inBounds(x + dx, y + dy) || map.terrain[map.idx(x + dx, y + dy)] === WATER) continue;
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const g = c.createLinearGradient(mid[0], mid[1], mid[0] + (px - mid[0]) * 0.8, mid[1] + (py - mid[1]) * 0.8);
      g.addColorStop(0, art.css(SAND, 0.55));
      g.addColorStop(1, art.css(SAND, 0));
      art.poly(c, [a, b, [b[0] + (px - b[0]) * 0.8, b[1] + (py - b[1]) * 0.8], [a[0] + (px - a[0]) * 0.8, a[1] + (py - a[1]) * 0.8]], g);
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
    // about half have a second, lower summit behind the first
    const side = art.hash01(x, y, 27);
    if (side < 0.5) {
      const sx = px + (side < 0.25 ? -15 : 15);
      const top = [sx, py - peakH * 0.72];
      art.poly(c, [[sx - 19, py], top, [sx, py + 6]], 'rgb(92,86,84)');
      art.poly(c, [[sx, py + 6], top, [sx + 19, py]], 'rgb(146,138,128)');
    }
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
    // ledges of layered rock across the faces
    for (let k = 0; k < 2; k++) {
      const u = 0.28 + k * 0.24 + art.hash01(x, y, 28 + k) * 0.08;
      const on = (p) => [p[0] + (apex[0] - p[0]) * u, p[1] + (apex[1] - p[1]) * u];
      const l = on(left);
      const f = on(front);
      const r = on(right);
      art.line(c, l[0] + 2, l[1], f[0], f[1], 'rgba(30,24,24,0.3)', 1.6);
      art.line(c, f[0], f[1], r[0] - 2, r[1], 'rgba(255,244,226,0.32)', 1.6);
    }
    // snow cap with a ragged lower edge
    if (peakH > 38) {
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
