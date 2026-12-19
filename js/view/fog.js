// The fog laid over the map in a game with fog of war: one pixel a cell, stretched over the
// map the same way as the ground colours, so its edges are soft. It is drawn over everything,
// so whatever stands in the fog is hidden too.
import { TILE_W, TILE_H, viewSize, fromView } from './iso.js';

const COLOR = [12, 18, 30];

export class FogLayer {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.key = '';
  }

  /** Forget the picture: the map has been turned, or a new world is on show. */
  reset() { this.key = ''; }

  draw(ctx, world) {
    const e = world.fogOn && world.explored[world.viewer];
    if (!e) return;
    const { w, h } = viewSize();
    const key = `${world.exploredVersion}/${w}/${h}/${world.seed}`;
    if (key !== this.key) {
      this.key = key;
      const c = this.canvas;
      c.width = w + 4; // two cells of fog all round, so the sea beyond the map is covered too
      c.height = h + 4;
      const g = c.getContext('2d');
      const img = g.createImageData(w + 4, h + 4);
      const W = world.map.width;
      for (let ry = -2; ry < h + 2; ry++) {
        for (let rx = -2; rx < w + 2; rx++) {
          let a = 252;
          if (rx >= 0 && ry >= 0 && rx < w && ry < h) {
            const [x, y] = fromView(rx, ry);
            if (e[y * W + x]) a = 0;
          }
          const o = ((ry + 2) * (w + 4) + rx + 2) * 4;
          img.data[o] = COLOR[0];
          img.data[o + 1] = COLOR[1];
          img.data[o + 2] = COLOR[2];
          img.data[o + 3] = a;
        }
      }
      g.putImageData(img, 0, 0);
    }
    ctx.save();
    ctx.transform(TILE_W / 2, TILE_H / 2, -TILE_W / 2, TILE_H / 2, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(this.canvas, -2.5, -2.5);
    ctx.restore();
  }
}
