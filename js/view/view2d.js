// The game view: the renderer plus the camera and tap handling.
import { Renderer } from './renderer.js';
import { Camera } from './camera.js';
import { toWorld, toCell, toCellF, setView, viewSize, viewTurn } from './iso.js';
import { Minimap } from './minimap.js';

export class View2D {
  constructor(canvas, { onTap, onHover }, mapCanvas) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.cam = new Camera(canvas, {
      onTap: (p) => onTap(toCell(p.x, p.y), p),
      onHover: (p) => onHover(p ? toCell(p.x, p.y) : null),
    });
    this.minimap = new Minimap(mapCanvas, this.cam);
  }

  setWorld(world) {
    this.world = world;
    setView(viewTurn(), world.map.width, world.map.height);
    this.renderer.setWorld(world);
    this.minimap.setWorld(world);
    const { w, h } = viewSize();
    this.cam.setBounds(w, h);
    const hq = world.hq(world.viewer);
    this.centerOnCell(hq.x, hq.y);
    this.cam.zoom = window.innerWidth < 700 ? 0.8 : 1.1;
  }

  frame(alpha, time, ui) {
    this.renderer.draw(this.cam, alpha, time, ui);
    this.minimap.draw(this.canvas, ui, time);
  }

  /** Turns the map by `by` quarter turns, keeping what is in the middle of the screen there. */
  turn(by) {
    if (!this.world) return;
    const at = toCellF(this.cam.x, this.cam.y);
    setView(viewTurn() + by, this.world.map.width, this.world.map.height);
    const { w, h } = viewSize();
    this.cam.setBounds(w, h);
    this.renderer.turned();
    this.minimap.turned();
    this.centerOnCell(at.x, at.y);
    return viewTurn();
  }

  centerOnCell(x, y) {
    const p = toWorld(x, y);
    this.cam.centerOn(p.x, p.y);
  }

  cellToScreen(x, y) {
    const p = toWorld(x, y);
    return this.worldToScreen(p.x, p.y);
  }

  /** A world point in client pixels. */
  worldToScreen(wx, wy) {
    const r = this.canvas.getBoundingClientRect();
    return [r.left + r.width / 2 + (wx - this.cam.x) * this.cam.zoom, r.top + r.height / 2 + (wy - this.cam.y) * this.cam.zoom];
  }

  /** The pet under a screen point, if any. */
  petNearScreen(sx, sy) {
    const spots = this.renderer.petSpots;
    if (!spots || !spots.length) return null;
    const r = this.canvas.getBoundingClientRect();
    const wx = this.cam.x + (sx - r.left - r.width / 2) / this.cam.zoom;
    const wy = this.cam.y + (sy - r.top - r.height / 2) / this.cam.zoom;
    for (const [pet, px, py] of spots) {
      if (Math.abs(wx - px) <= 9 && Math.abs(wy - (py - 4)) <= 8) return pet;
    }
    return null;
  }

  settlerNearScreen(sx, sy) {
    const spots = this.renderer.settlerSpots;
    if (!spots || !spots.length) return null;
    const r = this.canvas.getBoundingClientRect();
    const wx = this.cam.x + (sx - r.left - r.width / 2) / this.cam.zoom;
    const wy = this.cam.y + (sy - r.top - r.height / 2) / this.cam.zoom;
    let best = null;
    let bestD = Infinity;
    for (const [st, px, py] of spots) {
      const dx = wx - px;
      const dy = wy - (py - 11);
      if (Math.abs(dx) > 9 || Math.abs(dy) > 14) continue;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = st; }
    }
    return best;
  }
}
