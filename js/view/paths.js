// Dirt trails: neighbouring worn cells are joined by soft, slightly crooked
// strokes. There is one stored outline per shade, stacked from faint and wide to
// dark and narrow, so well-used ground looks deeper. The outlines are rebuilt
// only now and then; each frame just strokes them.
import { rawToWorld as toWorld, fromView, viewSize } from './iso.js';
import { hash01 } from './art.js';
import { hasTech } from '../sim/research.js';

// [colour, width] for shade 1 (barely trodden) to 4 (bare earth)
export const LOOK = [
  ['rgba(182,152,98,0.42)', 17],
  ['rgba(196,164,108,0.58)', 12],
  ['rgba(212,182,126,0.74)', 8.5],
  ['rgba(232,208,158,0.88)', 5],
];
export const PAVED_LOOK = [
  ['rgba(124,118,108,0.5)', 17],
  ['rgba(146,142,134,0.76)', 13],
  ['rgba(176,172,162,0.88)', 9],
  ['rgba(208,202,190,0.92)', 5],
];
// wear at which each look starts: the eye sees a path well before it speeds anyone up
const SHOWS = [60, 140, 300, 600];
const REFRESH = 45; // frames between rebuilds
// right, down, then the two diagonals
const LINKS = [[1, 0], [0, 1], [1, 1], [-1, 1]];

export class Paths {
  setWorld(world) {
    this.world = world;
    this.age = REFRESH;
    this.outlines = [];
  }

  draw(ctx) {
    if (++this.age >= REFRESH) this._build();
    const paved = hasTech(this.world, this.world.viewer || 1, 'roads');
    const look = paved ? PAVED_LOOK : LOOK;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    this.outlines.forEach((path, k) => {
      ctx.strokeStyle = look[k][0];
      ctx.lineWidth = look[k][1];
      ctx.stroke(path);
    });
    if (paved && this.outlines[2]) {
      ctx.save();
      ctx.strokeStyle = 'rgba(92,84,72,0.5)';
      ctx.lineWidth = 11.5;
      ctx.stroke(this.outlines[2]);
      ctx.setLineDash([2.4, 3.8]);
      ctx.strokeStyle = 'rgba(232,224,208,0.68)';
      ctx.lineWidth = 7.5;
      ctx.stroke(this.outlines[2]);
      ctx.lineDashOffset = 3.1;
      ctx.strokeStyle = 'rgba(182,174,160,0.65)';
      ctx.lineWidth = 5;
      ctx.stroke(this.outlines[2]);
      ctx.restore();
    }
  }

  _build() {
    const { map, wear } = this.world;
    const { w: W, h: H } = viewSize(); // the map as it is turned
    const shade = new Uint8Array(W * H);
    for (let ry = 0; ry < H; ry++) {
      for (let rx = 0; rx < W; rx++) {
        const [x, y] = fromView(rx, ry);
        const v = wear.value[y * map.width + x];
        shade[ry * W + rx] = SHOWS.filter((from) => v >= from).length;
      }
    }
    // where the trail passes through a cell: a little off centre, always the same
    const point = (x, y) => {
      const p = toWorld(x, y);
      return [p.x + (hash01(x, y, 131) - 0.5) * 18, p.y + (hash01(x, y, 132) - 0.5) * 9];
    };
    const outlines = SHOWS.map(() => new Path2D());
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
    this.age = 0;
  }
}
