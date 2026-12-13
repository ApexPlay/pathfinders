// Dirt trails: neighbouring worn cells are joined by soft, slightly crooked
// strokes. There is one stored outline per shade, stacked from faint and wide to
// dark and narrow, so well-used ground looks deeper. The outlines are rebuilt
// only when a cell changes shade; each frame just strokes them.
import { SHADES } from '../sim/wear.js';
import { toWorld } from './iso.js';
import { hash01 } from './art.js';

// [colour, width] for shade 1 (barely trodden) to 4 (bare earth)
const LOOK = [
  ['rgba(150,128,70,0.22)', 14],
  ['rgba(160,124,72,0.32)', 10],
  ['rgba(172,134,82,0.45)', 7],
  ['rgba(204,170,112,0.60)', 4],
];
// right, down, then the two diagonals
const LINKS = [[1, 0], [0, 1], [1, 1], [-1, 1]];

export class Paths {
  setWorld(world) {
    this.world = world;
    this.version = -1;
    this.outlines = [];
  }

  draw(ctx) {
    if (this.version !== this.world.wear.version) this._build();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    this.outlines.forEach((path, k) => {
      ctx.strokeStyle = LOOK[k][0];
      ctx.lineWidth = LOOK[k][1];
      ctx.stroke(path);
    });
  }

  _build() {
    const { map, wear } = this.world;
    const W = map.width;
    const H = map.height;
    const shade = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) shade[i] = wear.shade(i);
    // where the trail passes through a cell: a little off centre, always the same
    const point = (x, y) => {
      const p = toWorld(x, y);
      return [p.x + (hash01(x, y, 131) - 0.5) * 18, p.y + (hash01(x, y, 132) - 0.5) * 9];
    };
    const outlines = SHADES.map(() => new Path2D());
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (shade[i] === 0) continue;
        LINKS.forEach(([dx, dy], k) => {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= W || ny >= H) return;
          const n = Math.min(shade[i], shade[ny * W + nx]);
          if (n === 0) return;
          const a = point(x, y);
          const b = point(nx, ny);
          const bend = (hash01(x, y, 140 + k) - 0.5) * 0.4;
          const mx = (a[0] + b[0]) / 2 - (b[1] - a[1]) * bend;
          const my = (a[1] + b[1]) / 2 + (b[0] - a[0]) * bend;
          for (let s = 0; s < n; s++) {
            // skip a diagonal where the same trail already turns the corner
            if (dx !== 0 && dy !== 0 && (shade[y * W + nx] > s || shade[ny * W + x] > s)) continue;
            outlines[s].moveTo(a[0], a[1]);
            outlines[s].quadraticCurveTo(mx, my, b[0], b[1]);
          }
        });
      }
    }
    this.outlines = outlines;
    this.version = wear.version;
  }
}
