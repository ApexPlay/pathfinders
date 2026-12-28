// The ground: grass, shore, water and mountains.
// It never changes during a game, so it is painted once into square "chunks"
// (off-screen images) as they come into view, then stamped each frame. Painting
// a chunk can be as detailed as we like because it only happens once.
import { GRASS, WATER, MOUNTAIN, COAL, IRON, GOLD } from '../sim/map.js';
import { TILE_W, TILE_H, rawToWorld as toWorld, toWorld as liveToWorld, diamond } from './iso.js';
import * as art from './art.js';
import { lookOf } from './islandlook.js';
import { sprite, stamp } from './sprites.js';

const CHUNK = 512;          // chunk size in world units
const MIN_KEPT = 24;        // chunks to keep even when few show, so memory stays modest on an iPad
const BUILDS_PER_FRAME = 2; // spread the painting over frames while panning

export const DEEP_WATER = [0.106, 0.208, 0.322]; // also the page background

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

  /** `world` is the turned copy (see turned.js) the ground is painted from; `live` is the real one. */
  setWorld(world, bounds, live = world) {
    this.world = world;
    this.live = live;
    this.look = lookOf(world.island);
    this.bounds = bounds;
    this.chunks.clear();
    if (!this._boundIllust) {
      this._boundIllust = true;
      art.onIllustLoad(() => this.chunks.clear());
    }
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
    this.yards = world.buildings.filter((b) => b.typeId === 'headquarters' || b.typeId === 'stronghold').map((b) => ({ x: b.x, y: b.y }));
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
      const col = art.mix(this.look.shallow, DEEP_WATER, smooth(Math.min(1, Math.max(0, (d - 0.5) / 5))));
      return art.shift(col, (vnoise(x / 3.5, y / 3.5, 31) - 0.5) * 0.045);
    });
    this.grassField = field((x, y) => {
      const L = this.look;
      let col = art.mix(L.lush, L.dry, smooth(vnoise(x / 6, y / 6, 1)));
      // meadows of deeper green and sun-bleached patches, a few tiles across
      const deep = vnoise(x / 3.2, y / 3.2, 3);
      const pale = vnoise(x / 2.6, y / 2.6, 4);
      col = art.mix(col, L.deep, Math.max(0, deep - 0.5) * 1.9);
      col = art.mix(col, L.straw, Math.max(0, pale - 0.58) * 2);
      return art.shift(col, (vnoise(x / 1.4, y / 1.4, 2) - 0.5) * 0.11 + (art.hash01(x, y, 9) - 0.5) * 0.05);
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
    // subtle shoreline shimmer dashes at the waterline
    ctx.strokeStyle = 'rgba(225,248,255,0.34)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const s of this.shore) {
      if (s.x < view.x0 || s.x > view.x1 || s.y < view.y0 || s.y > view.y1) continue;
      const sh = Math.sin(time * 2.4 + s.ph * 6.283);
      if (sh < 0.2) continue;
      const u0 = 0.28 + sh * 0.12;
      const u1 = u0 + 0.34;
      ctx.moveTo(s.a[0] + (s.b[0] - s.a[0]) * u0 + s.ox * 0.12, s.a[1] + (s.b[1] - s.a[1]) * u0 + s.oy * 0.12);
      ctx.lineTo(s.a[0] + (s.b[0] - s.a[0]) * u1 + s.ox * 0.12, s.a[1] + (s.b[1] - s.a[1]) * u1 + s.oy * 0.12);
    }
    ctx.stroke();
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
    if (builds === 0) this._prefetch(cx0 - 1, cx1 + 1, cy0 - 1, cy1 + 1, maxX, maxY, time);
    // Room for all that shows and the ring painted around it, or a zoomed-out view
    // would throw away chunks it still needs and repaint them every frame.
    const keep = Math.max(MIN_KEPT, (cx1 - cx0 + 3) * (cy1 - cy0 + 3) + 4);
    if (this.chunks.size > keep) this._evict(keep);
    if (!this.still) this._drawShore(ctx, view, time);
    this._drawShoals(ctx, view, time);
    if (!this.still) this._drawSparkles(ctx, view, time);
  }

  /**
   * Fish are drawn every frame, not into the cached ground, so they can swim. When
   * zoomed well out (still), a few cached poses are stamped instead.
   */
  _drawShoals(ctx, view, time) {
    const map = this.live.map;
    for (let i = 0; i < map.fish.length; i++) {
      if (!map.fish[i]) continue;
      const x = i % map.width;
      const y = (i / map.width) | 0;
      const p = liveToWorld(x, y);
      if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
      if (this.still) {
        const pose = i % 6;
        stamp(ctx, sprite('shoal' + pose, 16, 16, 12, (c) => art.drawShoal(c, 0, 0, pose, 2)), p.x, p.y);
      } else art.drawShoal(ctx, p.x, p.y, i, time);
    }
  }

  /** Paints at most one missing chunk around the view, and marks those already held as wanted. */
  _prefetch(cx0, cx1, cy0, cy1, maxX, maxY, time) {
    let built = false;
    for (let cy = Math.max(0, cy0); cy <= Math.min(cy1, maxY); cy++) {
      for (let cx = Math.max(0, cx0); cx <= Math.min(cx1, maxX); cx++) {
        const key = (cy * 64 + cx) * 4 + (this.scale > 1 ? 1 : 0);
        const have = this.chunks.get(key);
        if (have) { have.used = time; continue; } // still next to the view: keep it
        if (built) continue;
        const ch = this._build(cx, cy);
        ch.used = time;
        this.chunks.set(key, ch);
        built = true;
      }
    }
  }

  _evict(keep) {
    const sorted = [...this.chunks.entries()].sort((a, b) => a[1].used - b[1].used);
    while (this.chunks.size > keep - 4) this.chunks.delete(sorted.shift()[0]);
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
    // subtle animated water ripple dashes, batched into one path
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(225,246,255,0.24)';
    ctx.lineWidth = 1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const s of this.sparkles) {
      if (s.x < view.x0 || s.x > view.x1 || s.y < view.y0 || s.y > view.y1) continue;
      const w = Math.sin(time * s.sp * 0.8 + s.ph * 1.7);
      if (w < 0.3) continue;
      const len = 3.5 + w * 3;
      const rx = s.x + Math.sin(time * 0.6 + s.ph) * 2;
      const ry = s.y + 1.8;
      ctx.moveTo(rx - len, ry);
      ctx.quadraticCurveTo(rx, ry - 1.1, rx + len, ry);
    }
    ctx.stroke();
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
        if (p.x > ox - 90 && p.x < ox + CHUNK + 60 && p.y > oy - 24 && p.y < oy + CHUNK + 70) {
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
      art.poly(c, diamond(px, py, 1.06), art.css(art.shift(this.look.rock, (art.hash01(x, y, 9) - 0.5) * 0.05)));
    }
    // Pass 2: detail, back to front so peaks overlap what is behind them.
    for (const [x, y, px, py] of tiles) {
      if (map.ford[map.idx(x, y)]) this._ford(c, x, y, px, py);
      else this._detail(c, map, x, y, px, py);
    }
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
      this._mountain(c, x, y, px, py, map);
      if (map.deposits[i]) this._seam(c, x, y, px, py, map.deposits[i], map.rich[i]);
    }
  }

  /** A ford: the river running shallow over sand, with a stone-and-timber footbridge. */
  _ford(c, x, y, px, py) {
    art.poly(c, diamond(px, py, 1.08), art.css(art.mix(this.look.shallow, this.look.sand, 0.55)));
    // stepping stones in the shallows
    for (let k = 0; k < 4; k++) {
      const h = (s) => art.hash01(x, y, s + k * 7);
      const u = h(201) - 0.5;
      const v = h(202) - 0.5;
      const sx = px + (u - v) * TILE_W * 0.42;
      const sy = py + (u + v) * TILE_H * 0.42;
      const r = 2.6 + h(203) * 2;
      c.fillStyle = 'rgba(20,50,70,0.3)';
      c.beginPath();
      c.ellipse(sx, sy + 1.2, r + 0.6, r * 0.5, 0, 0, 6.283);
      c.fill();
      c.fillStyle = art.css(art.shift([0.78, 0.74, 0.66], (h(204) - 0.5) * 0.14));
      c.beginPath();
      c.ellipse(sx, sy, r, r * 0.5, 0, 0, 6.283);
      c.fill();
    }
    // arched stone-and-timber footbridge across the ford
    const deck = [[px - 18, py + 2], [px - 4, py - 9], [px + 18, py + 1], [px + 4, py + 12]];
    c.fillStyle = 'rgba(18,44,64,0.28)';
    c.beginPath();
    c.ellipse(px, py + 6, 17, 7, 0, 0, 6.283);
    c.fill();
    art.poly(c, deck, 'rgb(176,144,98)');
    c.strokeStyle = 'rgba(42,26,14,0.85)';
    c.lineWidth = 1.2;
    c.beginPath();
    for (let k = 0; k < 4; k++) (k ? c.lineTo : c.moveTo).call(c, deck[k][0], deck[k][1]);
    c.closePath();
    c.stroke();
    // plank lines & low stone parapets
    for (const t of [0.25, 0.5, 0.75]) {
      const a = [deck[0][0] + (deck[1][0] - deck[0][0]) * t, deck[0][1] + (deck[1][1] - deck[0][1]) * t];
      const b = [deck[3][0] + (deck[2][0] - deck[3][0]) * t, deck[3][1] + (deck[2][1] - deck[3][1]) * t];
      c.strokeStyle = 'rgba(72,46,24,0.45)';
      c.lineWidth = 0.9;
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
    }
    for (const [p0, p1] of [[deck[0], deck[1]], [deck[3], deck[2]]]) {
      art.poly(c, [p0, p1, [p1[0], p1[1] - 4], [p0[0], p0[1] - 4]], 'rgb(164,158,146)');
      c.strokeStyle = 'rgba(42,26,14,0.8)';
      c.lineWidth = 1;
      c.beginPath(); c.moveTo(p0[0], p0[1] - 4); c.lineTo(p1[0], p1[1] - 4); c.stroke();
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
      // black bands of strata and square lumps (skip wide bands over illustrated cliff)
      if (!art.illust('mountain')) {
        vein(0, 'rgba(12,12,16,0.92)', rich ? 4.5 : 3.2);
        if (rich) vein(-9, 'rgba(12,12,16,0.85)', 3);
      }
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
    // tufted patches, darker or drier than the grass around them
    for (let k = 0; k < 2; k++) {
      if (hash(190 + k) > 0.45) continue;
      const [qx, qy] = this._pt(px, py, hash(192 + k), hash(194 + k));
      const tone = this.look.tufts[Math.floor(hash(196 + k) * 3)];
      for (let j = 0; j < 4; j++) {
        art.ellipse(c, qx + hash(300 + j + k * 4) * 18 - 9, qy + hash(310 + j + k * 4) * 8 - 4, 3 + hash(320 + j) * 6, 2 + hash(330 + j) * 2.4, tone);
      }
    }
    // grain
    for (let k = 0; k < 18; k++) {
      const [gx, gy] = this._pt(px, py, hash(200 + k), hash(400 + k));
      c.fillStyle = this.look.grain[k % 2];
      c.fillRect(gx, gy, 1.8, 1.3);
    }
    // earth trodden bare around a headquarters
    for (const hq of this.yards) {
      const near = 1 - Math.hypot(x - hq.x - 0.5, y - hq.y - 0.5) / 3.4;
      if (near <= 0) continue;
      for (let k = 0; k < 5; k++) {
        const [ex, ey] = this._pt(px, py, hash(340 + k), hash(350 + k));
        art.ellipse(c, ex, ey, 9 + hash(360 + k) * 9, 5 + hash(370 + k) * 4, `rgba(164,130,82,${Math.min(0.5, near * 0.75).toFixed(2)})`);
      }
      for (let k = 0; k < 4; k++) {
        const [ex, ey] = this._pt(px, py, hash(380 + k), hash(385 + k));
        art.ellipse(c, ex, ey, 1.6, 0.9, `rgba(92,70,44,${Math.min(0.8, near * 1.4).toFixed(2)})`);
      }
    }
    // grass blades, in a darker and a lighter green
    const blades = 3 + Math.floor(hash(84) * 4);
    for (let k = 0; k < blades; k++) {
      const [bx, by] = this._pt(px, py, hash(40 + k), hash(60 + k));
      c.strokeStyle = this.look.blades[k % 2];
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
    const flowers = !this.look.flowers ? 0 : drift > 0.68 ? 3 + Math.floor(hash(86) * 3) : hash(80) < 0.08 ? 1 : 0;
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
        art.ellipse(c, sx + (px - sx) * 0.16, sy + (py - sy) * 0.16, r * 1.5, r * 0.8, art.css(this.look.sand, 0.38));
        art.ellipse(c, sx + (px - sx) * 0.06, sy + (py - sy) * 0.06, r, r * 0.52, art.css(this.look.sand, 0.85));
      }
    }
  }

  /**
   * An rgb() colour for the mountains, toned for this island. Rock is scenery, so it
   * is pulled toward grey-green and lifted a little: the ore showings then stand out.
   */
  _rgb(r, g, b) {
    const T = this.look.tone;
    const q = (v, mean, t) => Math.round((v + (mean - v) * 0.35) * 0.94 + 255 * 0.06) + t;
    return `rgb(${q(r, 128, T[0])},${q(g, 136, T[1])},${q(b, 112, T[2])})`;
  }

  _edges(px, py) {
    const top = [px, py - TILE_H / 2];
    const right = [px + TILE_W / 2, py];
    const bottom = [px, py + TILE_H / 2];
    const left = [px - TILE_W / 2, py];
    return [[-1, 0, left, top], [0, -1, top, right], [1, 0, right, bottom], [0, 1, bottom, left]];
  }

  _water(c, map, x, y, px, py) {
    // clear shallows showing the sand, fading out from the shore, plus inked bank edge
    for (const [dx, dy, a, b] of this._edges(px, py)) {
      if (!map.inBounds(x + dx, y + dy) || map.terrain[map.idx(x + dx, y + dy)] === WATER) continue;
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const g = c.createLinearGradient(mid[0], mid[1], mid[0] + (px - mid[0]) * 0.8, mid[1] + (py - mid[1]) * 0.8);
      g.addColorStop(0, art.css(this.look.sand, 0.55));
      g.addColorStop(1, art.css(this.look.sand, 0));
      art.poly(c, [a, b, [b[0] + (px - b[0]) * 0.8, b[1] + (py - b[1]) * 0.8], [a[0] + (px - a[0]) * 0.8, a[1] + (py - a[1]) * 0.8]], g);
      c.strokeStyle = 'rgba(72,54,32,0.55)';
      c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
      c.strokeStyle = 'rgba(240,248,255,0.42)';
      c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(a[0] + (px - a[0]) * 0.08, a[1] + (py - a[1]) * 0.08);
      c.lineTo(b[0] + (px - b[0]) * 0.08, b[1] + (py - b[1]) * 0.08);
      c.stroke();
    }
    // soft ripples
    if (this.depth[map.idx(x, y)] > 1) {
      for (let k = 0; k < 2; k++) {
        const [rx, ry] = this._pt(px, py, art.hash01(x, y, 100 + k), art.hash01(x, y, 110 + k));
        c.strokeStyle = 'rgba(255,255,255,0.18)';
        c.lineWidth = 1;
        c.beginPath();
        c.ellipse(rx, ry, 6 + k * 2, 1.7, 0, 0, Math.PI);
        c.stroke();
      }
    }
  }

  /** How big and where the peak on a mountain tile is. */
  _peak(x, y, map) {
    const w = 0.72 + art.hash01(x, y, 30) * 0.66;
    let peakH = (16 + art.hash01(x, y, 7) ** 1.4 * 46) * 0.85;
    // stay low in front of ore and rivers, so they aren't hidden
    if (map && [[-1, 0], [0, -1], [-1, -1]].some(([dx, dy]) => map.inBounds(x + dx, y + dy) && (map.deposits[map.idx(x + dx, y + dy)] || map.river[map.idx(x + dx, y + dy)]))) peakH = Math.min(peakH, 24);
    const p = toWorld(x, y);
    const ox = p.x + art.hash01(x, y, 31) * 16 - 8;
    const oy = p.y + art.hash01(x, y, 32) * 7 - 3;
    return { x: ox, y: oy, w, peakH, apex: [ox + art.hash01(x, y, 8) * 18 - 9, oy - peakH] };
  }

  _mountain(c, x, y, tx, ty, map) {
    const me = this._peak(x, y, map);
    const { x: px, y: py, w, peakH, apex } = me;
    const mImg = (this.world.island === 'green' || this.world.island === 'chain') && art.illust('mountain');
    if (mImg) {
      const dw = 68 * w;
      const dh = Math.max(36, peakH + 26);
      art.softShadow(c, px + 6, py + 6, dw * 0.52, 13, 0.24);
      c.drawImage(mImg, px - dw / 2, py + 14 - dh, dw, dh);
      return;
    }
    const h = art.hash01(x, y, 7);
    const jx = apex[0] - px;
    // a saddle joins it to the mountains behind, so they read as one range
    if (map) {
      for (const [dx, dy] of [[-1, 0], [0, -1]]) {
        if (!map.inBounds(x + dx, y + dy) || map.terrain[map.idx(x + dx, y + dy)] !== MOUNTAIN) continue;
        const o = this._peak(x + dx, y + dy, map);
        const low = (a, b) => [a.apex[0] + (b.apex[0] - a.apex[0]) * 0.18, a.y - a.peakH * 0.66];
        art.poly(c, [[o.x, o.y + 8], low(o, me), [(o.apex[0] + apex[0]) / 2, (o.y + py) / 2 - Math.min(o.peakH, peakH) * 0.4], low(me, o), [px, py + 8]],
          dx ? this._rgb(137, 121, 102) : this._rgb(117, 103, 89));
      }
    }
    const left = [px - 31 * w, py + 4];
    const right = [px + 31 * w, py + 4];
    const front = [px + art.hash01(x, y, 33) * 10 - 5, py + 14];
    const sl = [px - 15 * w + jx * 0.4, py - peakH * 0.5 - h * 6];
    const sr = [px + 16 * w + jx * 0.4, py - peakH * 0.52 + h * 4];
    // the shadow it throws to the lower right
    art.poly(c, [[px, py + 14], [right[0], right[1]], [right[0] + peakH * 0.55, py + 6 + peakH * 0.26], [px + peakH * 0.5, py + 14 + peakH * 0.3]], 'rgba(20,28,14,0.22)');
    art.softShadow(c, px + 6, py + 6, 38 * w, 13, 0.26);
    // some have a second, lower summit behind the first
    const side = art.hash01(x, y, 27);
    if (side < 0.5) {
      const sx = px + (side < 0.25 ? -15 : 15);
      const top = [sx, py - peakH * 0.72];
      art.poly(c, [[sx - 19, py], top, [sx, py + 6]], this._rgb(121, 106, 93));
      art.poly(c, [[sx, py + 6], top, [sx + 19, py]], this._rgb(155, 138, 119));
    }
    // shaded left face, lit right face, warm earthy cliff tones
    const tone = Math.round(art.hash01(x, y, 34) * 24 - 12);
    const rgb = (r, gg, b) => this._rgb(r + tone, gg + tone, b + Math.round(tone * 0.7));
    const apexL = [apex[0] - 4.5 * w, apex[1] + 2.8];
    const apexR = [apex[0] + 4.5 * w, apex[1] + 2.8];
    const gl = c.createLinearGradient(0, apex[1], 0, py + 14);
    gl.addColorStop(0, rgb(156, 138, 116));
    gl.addColorStop(1, rgb(99, 83, 71));
    art.poly(c, [left, sl, apexL, apex, front], gl);
    const gr = c.createLinearGradient(0, apex[1], 0, py + 14);
    gr.addColorStop(0, rgb(196, 176, 150));
    gr.addColorStop(1, rgb(127, 111, 93));
    art.poly(c, [front, apex, apexR, sr, right], gr);
    // bold rounded storybook INK ridge & cliff cracks
    c.strokeStyle = 'rgba(34,22,14,0.48)';
    c.lineWidth = 1.25;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(left[0], left[1]); c.lineTo(sl[0], sl[1]); c.lineTo(apexL[0], apexL[1]);
    c.quadraticCurveTo(apex[0], apex[1] - 1, apexR[0], apexR[1]);
    c.lineTo(sr[0], sr[1]); c.lineTo(right[0], right[1]);
    c.moveTo(apex[0], apex[1] + 2);
    c.lineTo(front[0] - 3, front[1] - 3);
    c.moveTo(sl[0] + 2, sl[1] + 3);
    c.lineTo(px - 9, py + 8);
    c.moveTo(sr[0] - 2, sr[1] + 3);
    c.lineTo(px + 11, py + 7);
    c.stroke();
    c.strokeStyle = 'rgba(255,248,232,0.27)';
    c.beginPath();
    c.moveTo(apex[0], apex[1]);
    c.lineTo(apexR[0], apexR[1]);
    c.lineTo(sr[0], sr[1]);
    c.lineTo(right[0] - 1, right[1]);
    c.stroke();
    if (!this.look.lava && this.look.capAt >= 25) {
      art.ellipse(c, px + 8 * w, py + 2, 7.5 * w, 2.8, 'rgba(116,154,68,0.72)');
      art.ellipse(c, px - 9 * w, py + 4, 6.2 * w, 2.4, 'rgba(92,130,54,0.68)');
    }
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
    if (peakH > this.look.capAt * 0.85 && this.look.cap) {
      const at = (p, k) => [apex[0] + (p[0] - apex[0]) * k, apex[1] + (p[1] - apex[1]) * k];
      const l = at(sl, 0.52);
      const r = at(sr, 0.52);
      const f = at(front, 0.36);
      const snow = [apex, l, [(l[0] + f[0]) / 2 - 1, (l[1] + f[1]) / 2 + 2], f,
        [(r[0] + f[0]) / 2 + 2, (r[1] + f[1]) / 2 + 3], r];
      art.poly(c, snow, this.look.cap);
      art.poly(c, [apex, f, [(r[0] + f[0]) / 2 + 2, (r[1] + f[1]) / 2 + 3], r], 'rgba(150,170,205,0.35)');
    }
    // a volcano's tall peaks glow: lava at the crater and streaking down the face
    if (this.look.lava && peakH > this.look.capAt * 0.85) {
      const at = (p, k) => [apex[0] + (p[0] - apex[0]) * k, apex[1] + (p[1] - apex[1]) * k];
      const f = at(front, 0.34);
      const l = at(sl, 0.3);
      const r = at(sr, 0.3);
      art.poly(c, [apex, l, [(l[0] + f[0]) / 2, (l[1] + f[1]) / 2 + 3], f, [(r[0] + f[0]) / 2, (r[1] + f[1]) / 2 + 3], r], 'rgb(255,120,28)');
      art.poly(c, [[apex[0], apex[1] + 1], [l[0] + 3, l[1] + 1], [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2 + 3], [r[0] - 3, r[1] + 1]], 'rgb(255,214,84)');
      c.strokeStyle = 'rgba(255,110,24,0.85)';
      c.lineWidth = 1.8;
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(f[0], f[1]);
      c.lineTo(front[0] - 2 + h * 4, front[1] - 5);
      c.moveTo(r[0] - 2, r[1]);
      c.lineTo(right[0] - 8, right[1] - 2);
      c.stroke();
    }
    art.outline(c, [left, sl, apex, sr], 'rgba(30,26,28,0.3)', 1);
    // boulders and gravel spilling round the foot
    for (let k = 0; k < 11; k++) {
      const u = art.hash01(x, y, 40 + k);
      const [from, to] = u < 0.5 ? [left, front] : [front, right];
      const v = u < 0.5 ? u * 2 : u * 2 - 1;
      const gx = from[0] + (to[0] - from[0]) * v + art.hash01(x, y, 60 + k) * 8 - 4;
      const gy = from[1] + (to[1] - from[1]) * v + art.hash01(x, y, 70 + k) * 7 - 3;
      const r = 1.4 + art.hash01(x, y, 80 + k) ** 2 * 3.6;
      art.ellipse(c, gx + 1, gy + 1, r * 1.1, r * 0.6, 'rgba(10,22,12,0.3)');
      art.ellipse(c, gx, gy, r, r * 0.7, rgb(120, 112, 100));
      art.ellipse(c, gx - r * 0.25, gy - r * 0.25, r * 0.6, r * 0.35, rgb(172, 164, 150));
    }
  }
}
