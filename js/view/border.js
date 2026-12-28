// The land each side owns: a faint wash, a ribbon along the border, and boundary posts.
import * as art from './art.js';
import { sprite, stamp } from './sprites.js';
import { rawToWorld, fromView, viewSize, TILE_W, TILE_H } from './iso.js';

const BORDER_C = [0.86, 0.18, 0.14];
const ENEMY_BORDER_C = [0.24, 0.36, 0.9];
const ALLY_BORDER_C = [0.36, 0.92, 0.4]; // player 3, an ally in a game against the computer

/** A carved boundary stone with a band of the owner's colour. */
function postBody(c, color = BORDER_C) {
  art.softShadow(c, 1.5, 0.5, 6, 2.4, 0.35);
  art.poly(c, [[-3.4, 0], [-3, -7.6], [0, -9.8], [0, 1.4]], 'rgb(132,126,116)');
  art.poly(c, [[0, 1.4], [0, -9.8], [3, -7.6], [3.4, 0]], 'rgb(188,180,166)');
  art.poly(c, [[-3.1, -6], [0, -4.8], [3.1, -6], [3, -3.4], [0, -2.2], [-3, -3.4]], art.css(color));
  art.outline(c, [[-3.4, 0], [-3, -7.6], [0, -9.8], [3, -7.6], [3.4, 0], [0, 1.4]], 'rgba(40,36,30,0.6)', 0.8);
}

export class Border {
  constructor() {
    this.sides = null; // built by _build
    this.posts = [];
    this.version = -1;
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
    this.version = terr.version;
  }

  draw(ctx, world, view, far) {
    if (this.version !== world.territory.version) this._build(world);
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
}
