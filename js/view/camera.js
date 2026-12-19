// Camera plus input on the game canvas.
// Touch: drag to pan, pinch to zoom, tap to select or build.
// Mouse/trackpad: drag or right-drag to pan, wheel or pinch to zoom, click to tap.
// The HUD is separate HTML on top of the canvas, so taps on buttons never reach here.
import { TILE_W, TILE_H, rawToWorld as toWorld } from './iso.js';

const MIN_ZOOM = 0.45;
const MAX_ZOOM = 2.6;
const TAP_SLOP = 12;
const TAP_MS = 450;

export class Camera {
  constructor(canvas, { onTap, onHover }) {
    this.canvas = canvas;
    this.onTap = onTap;
    this.onHover = onHover;
    this.x = 0;
    this.y = 0;
    this.zoom = 1;
    this.pointers = new Map();
    this.tap = null;
    this.pinch = null;
    this._bind();
  }

  /** `mapW` by `mapH` is the map as it is drawn, turned. */
  setBounds(mapW, mapH) {
    this.bx0 = toWorld(0, mapH).x;
    this.bx1 = toWorld(mapW, 0).x;
    this.by0 = 0;
    this.by1 = toWorld(mapW, mapH).y;
  }

  centerOn(x, y) {
    this.x = x;
    this.y = y;
    this._clamp();
  }

  pan(dx, dy) {
    this.x += dx / this.zoom;
    this.y += dy / this.zoom;
    this._clamp();
  }

  screenToWorld(sx, sy) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: this.x + (sx - r.left - r.width / 2) / this.zoom,
      y: this.y + (sy - r.top - r.height / 2) / this.zoom,
    };
  }

  zoomAt(z, sx, sy) {
    const before = this.screenToWorld(sx, sy);
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
    const after = this.screenToWorld(sx, sy);
    this.x += before.x - after.x;
    this.y += before.y - after.y;
    this._clamp();
  }

  zoomBy(factor) {
    const r = this.canvas.getBoundingClientRect();
    this.zoomAt(this.zoom * factor, r.left + r.width / 2, r.top + r.height / 2);
  }

  _clamp() {
    if (this.bx0 === undefined) return;
    this.x = Math.min(this.bx1 + TILE_W, Math.max(this.bx0 - TILE_W, this.x));
    this.y = Math.min(this.by1 + TILE_H, Math.max(this.by0 - TILE_H, this.y));
  }

  _bind() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this._down(e));
    c.addEventListener('pointermove', (e) => this._move(e));
    c.addEventListener('pointerup', (e) => this._up(e));
    c.addEventListener('pointercancel', (e) => this._up(e, true));
    c.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.onHover(null); });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.ctrlKey) this.zoomAt(this.zoom * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY); // trackpad pinch
      else if (Math.abs(e.deltaX) > 0 || e.deltaMode === 0 && Math.abs(e.deltaY) < 40) {
        this.x += e.deltaX / this.zoom; // trackpad two-finger scroll pans
        this.y += e.deltaY / this.zoom;
        this._clamp();
      } else this.zoomAt(this.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12), e.clientX, e.clientY);
    }, { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _down(e) {
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 1) {
      this.tap = { x: e.clientX, y: e.clientY, time: performance.now(), cancelled: e.button === 2, moved: false };
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.zoom, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      if (this.tap) this.tap.cancelled = true;
    }
  }

  _move(e) {
    if (e.pointerType === 'mouse' && this.pointers.size === 0) {
      this.onHover(this.screenToWorld(e.clientX, e.clientY));
      return;
    }
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size >= 2 && this.pinch) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      this.x -= (cx - this.pinch.cx) / this.zoom;
      this.y -= (cy - this.pinch.cy) / this.zoom;
      this.pinch.cx = cx;
      this.pinch.cy = cy;
      if (this.pinch.dist > 0) this.zoomAt(this.pinch.zoom * (dist / this.pinch.dist), cx, cy);
      return;
    }
    if (!this.tap) return;
    if (!this.tap.moved && Math.hypot(e.clientX - this.tap.x, e.clientY - this.tap.y) > TAP_SLOP) {
      this.tap.moved = true;
      this.tap.cancelled = true;
    }
    if (this.tap.moved) {
      this.x -= (e.clientX - prev.x) / this.zoom;
      this.y -= (e.clientY - prev.y) / this.zoom;
      this._clamp();
    }
    if (e.pointerType === 'mouse') this.onHover(this.screenToWorld(e.clientX, e.clientY));
  }

  _up(e, cancelled = false) {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    if (this.pointers.size === 0 && this.tap) {
      const t = this.tap;
      this.tap = null;
      if (!cancelled && !t.cancelled && performance.now() - t.time < TAP_MS) {
        this.onTap(this.screenToWorld(e.clientX, e.clientY));
      }
    }
  }
}
