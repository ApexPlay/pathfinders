// The game view: the renderer plus the camera and tap handling.
import { Renderer } from './renderer.js';
import { Camera } from './camera.js';
import { toWorld, toCell } from './iso.js';

export class View2D {
  constructor(canvas, { onTap, onHover }) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.cam = new Camera(canvas, {
      onTap: (p) => onTap(toCell(p.x, p.y)),
      onHover: (p) => onHover(p ? toCell(p.x, p.y) : null),
    });
  }

  setWorld(world) {
    this.world = world;
    this.renderer.setWorld(world);
    this.cam.setBounds(world.map.width, world.map.height);
    const hq = world.hq(world.viewer);
    this.centerOnCell(hq.x, hq.y);
    this.cam.zoom = window.innerWidth < 700 ? 0.8 : 1.1;
  }

  frame(alpha, time, ui) {
    this.renderer.draw(this.cam, alpha, time, ui);
  }

  centerOnCell(x, y) {
    const p = toWorld(x, y);
    this.cam.centerOn(p.x, p.y);
  }

  cellToScreen(x, y) {
    const p = toWorld(x, y);
    const r = this.canvas.getBoundingClientRect();
    return [r.left + r.width / 2 + (p.x - this.cam.x) * this.cam.zoom, r.top + r.height / 2 + (p.y - this.cam.y) * this.cam.zoom];
  }
}
