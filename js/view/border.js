// The land each side owns: a faint wash, a ribbon along the border, and boundary posts.
import * as art from './art.js';
import { FLAG_COLORS, viewer } from './shapes.js';
import { sprite, stamp } from './sprites.js';
import { rawToWorld, fromView, viewSize, TILE_W, TILE_H } from './iso.js';

const FADE = 0.25; // seconds for the borders to come forward, or go back
const mix = (a, b, k) => a + (b - a) * k;

/** How the land of player `who` is drawn: in their flag's colour, quieter for your own side. */
export function borderStyle(world, who, me = viewer) {
  const color = FLAG_COLORS[who];
  if (who === me) return { color, wash: 'rgba(255,244,200,0.07)', calm: 0.22 };
  const ally = world.teamOf(who) === world.teamOf(me);
  const pale = color.map((v) => mix(v, 1, 0.4));
  return { color, wash: art.css(pale, ally ? 0.09 : 0.1), calm: ally ? 0.22 : 0.32 };
}

/** A carved boundary stone with a band of the owner's colour. */
function postBody(c, color) {
  art.softShadow(c, 1.5, 0.5, 6, 2.4, 0.35);
  art.poly(c, [[-3.4, 0], [-3, -7.6], [0, -9.8], [0, 1.4]], 'rgb(132,126,116)');
  art.poly(c, [[0, 1.4], [0, -9.8], [3, -7.6], [3.4, 0]], 'rgb(188,180,166)');
  art.poly(c, [[-3.1, -6], [0, -4.8], [3.1, -6], [3, -3.4], [0, -2.2], [-3, -3.4]], art.css(color));
  art.outline(c, [[-3.4, 0], [-3, -7.6], [0, -9.8], [3, -7.6], [3.4, 0], [0, 1.4]], 'rgba(40,36,30,0.6)', 0.8);
}

export class Border {
  constructor() {
    this.sides = []; // built by _build, indexed by owner
    this.posts = [];
    this.version = -1;
    this.k = 0; // how far the borders are brought forward
  }

  /** Forget what was built, so the next draw builds it again (a new or turned map). */
  reset() {
    this.version = -1;
  }

  /** The glow and border posts of the land each side owns. Rebuilt only when it changes. */
  _build(world) {
    const terr = world.territory;
    const map = world.map;
    const side = () => ({ tint: new Path2D(), border: new Path2D(), rough: new Path2D(), corners: new Map() });
    const sides = []; // one for each owner that has land
    const posts = [];
    // walked in the turned map's own cells, so each edge faces the way it is drawn
    const { w: VW, h: VH } = viewSize();
    const ownerAt = (rx, ry) => { const [x, y] = fromView(rx, ry); return terr.ownerAt(x, y); };
    const grassAt = (rx, ry) => map.isGrass(...fromView(rx, ry));
    for (let y = 0; y < VH; y++) {
      for (let x = 0; x < VW; x++) {
        const who = ownerAt(x, y);
        if (who === 0) continue;
        const own = sides[who] ||= side();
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
    for (const own of Object.values(sides)) {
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
    this.version = terr.version;
  }

  /** Move `k` toward 1 while a building is being placed, and back to 0 after. */
  ease(placing, time) {
    const step = Math.min(0.1, Math.max(0, time - (this.time ?? time))) / FADE;
    this.time = time;
    this.k = placing ? Math.min(1, this.k + step) : Math.max(0, this.k - step);
    return this.k;
  }

  /** Quiet in play; bright while `placing`, when the edge of the land matters. */
  draw(ctx, world, view, far, placing = false, time = 0) {
    const k = this.ease(placing, time);
    if (this.version !== world.territory.version) this._build(world);
    // each side's land: a faint wash, and a ribbon along the border
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    this.sides.forEach(({ tint, border, rough }, who) => {
      const { wash, color, calm } = borderStyle(world, who);
      ctx.fillStyle = wash;
      ctx.fill(tint);
      if (k > 0) {
        ctx.strokeStyle = art.css(color, 0.12 * k);
        ctx.lineWidth = 7;
        ctx.stroke(border);
        ctx.strokeStyle = `rgba(18,22,18,${0.28 * k})`; // a dark edge, so a green border still shows on green grass
        ctx.lineWidth = 4;
        ctx.stroke(border);
      }
      ctx.lineWidth = mix(1.4, 2.2, k);
      ctx.strokeStyle = art.css(color, mix(calm, far ? 0.8 : 0.62, k));
      ctx.stroke(border);
      ctx.strokeStyle = art.css(color, mix(calm * 0.55, 0.35, k)); // fainter over mountain and water
      ctx.stroke(rough);
    });
    const spr = [];
    this.sides.forEach((_, who) => { spr[who] = sprite(`post-${who}`, 10, 14, 5, (c) => postBody(c, FLAG_COLORS[who])); });
    // in play every second post stands faintly; while placing, all of them in full
    for (let i = 0; i < this.posts.length; i++) {
      const [x, y, who] = this.posts[i];
      if (x < view.x0 || x > view.x1 || y < view.y0 || y > view.y1) continue;
      const a = mix(i % 2 ? 0 : 0.35, 1, k);
      if (a <= 0) continue;
      ctx.globalAlpha = a;
      stamp(ctx, spr[who], x, y);
    }
    ctx.globalAlpha = 1;
  }
}
