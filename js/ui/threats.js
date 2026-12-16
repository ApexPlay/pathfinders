// Arrows at the edge of the screen for attacks on your side that are out of sight. An arrow
// points the way to the fight; tap it to go there. Nothing is shown for a fight you can see.
import { S } from '../sim/settler.js';

const INCOMING = [S.ATTACKING, S.FIGHTING, S.SHOOTING, S.SKIRMISH];
const MAX_ARROWS = 4;
const MARGIN = 30;  // pixels the arrow keeps from the edge
const BUCKET = 8;   // fights closer than this many cells share one arrow

/** Where foes are attacking you or your ally: [{ x, y }] in cells, merged when close together. */
export function attackPoints(world, me) {
  const points = new Map();
  const { width } = world.map;
  for (const s of world.settlers) {
    if (s.retired || (s.role !== 'soldier' && s.role !== 'archer') || s.home >= 0) continue;
    if (!INCOMING.includes(s.state) || !world.foes(s.player, me)) continue;
    const target = s.target >= 0 ? world.buildings[s.target] : null;
    let x;
    let y;
    if (target && !target.demolished && !world.foes(target.player, me)) { x = target.x; y = target.y; }
    else if (s.state === S.SKIRMISH) { x = s.cell % width; y = Math.floor(s.cell / width); }
    else continue; // marching on one of their own towers, or on something already gone
    const key = `${Math.floor(x / BUCKET)},${Math.floor(y / BUCKET)}`;
    if (!points.has(key)) points.set(key, { x, y, n: 0 });
    points.get(key).n++;
  }
  return [...points.values()].sort((p, q) => q.n - p.n).slice(0, MAX_ARROWS);
}

/**
 * Where the arrow for a point at screen position (px, py) goes, inside `box` ({ l, t, r, b }),
 * and the angle it points, or null when the point is on screen.
 */
export function arrowFor(px, py, box) {
  if (px >= box.l && px <= box.r && py >= box.t && py <= box.b) return null;
  const cx = (box.l + box.r) / 2;
  const cy = (box.t + box.b) / 2;
  const dx = px - cx;
  const dy = py - cy;
  const hw = (box.r - box.l) / 2 - MARGIN;
  const hh = (box.b - box.t) / 2 - MARGIN;
  const k = Math.min(hw / Math.max(Math.abs(dx), 1e-6), hh / Math.max(Math.abs(dy), 1e-6));
  return { x: cx + dx * k, y: cy + dy * k, angle: Math.atan2(dy, dx) };
}

export class Threats {
  /** `view` gives cellToScreen; `go(x, y)` brings a cell to the middle of the screen. */
  constructor(el, view, go) {
    this.el = el;
    this.view = view;
    this.go = go;
    this.buttons = [];
  }

  update(world, me) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const top = document.getElementById('top')?.offsetHeight || 0;
    const bottom = document.getElementById('bottom')?.offsetHeight || 0;
    const box = { l: 0, t: top, r: w, b: h - bottom };
    const shown = [];
    if (!world.result) {
      for (const p of attackPoints(world, me)) {
        const [px, py] = this.view.cellToScreen(p.x, p.y);
        const a = arrowFor(px, py, box);
        if (a) shown.push({ ...a, p });
      }
    }
    while (this.buttons.length < shown.length) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'threat';
      btn.innerHTML = '<i></i><b></b>';
      btn.addEventListener('click', () => { const p = btn._point; if (p) this.go(p.x, p.y); });
      this.el.appendChild(btn);
      this.buttons.push(btn);
    }
    this.buttons.forEach((btn, i) => {
      const s = shown[i];
      btn.hidden = !s;
      if (!s) return;
      btn._point = s.p;
      btn.style.left = `${s.x}px`;
      btn.style.top = `${s.y}px`;
      btn.firstChild.style.transform = `rotate(${s.angle}rad)`;
      btn.lastChild.textContent = s.p.n > 1 ? s.p.n : '';
      btn.setAttribute('aria-label', `Attack off screen, ${s.p.n} soldier${s.p.n > 1 ? 's' : ''}. Tap to go there.`);
    });
  }
}
