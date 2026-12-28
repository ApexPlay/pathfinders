// Details of the tree, rock, seam or other resource under the pointer.
import { describeSettler, describePet } from '../view/looks.js';
import { BUILDINGS } from '../data.js';
import { S } from '../sim/settler.js';
import { APPLE, BERRY, PUMPKIN, MELON, COAL, IRON, COPPER, GOLD, MOUNTAIN, TREE_LOGS, ROCK_STONE } from '../sim/map.js';

const SEAMS = { [COAL]: 'Coal seam', [IRON]: 'Iron seam', [COPPER]: 'Copper seam', [GOLD]: 'Gold seam' };
const PLANTS = { [APPLE]: 'Apple tree', [BERRY]: 'Berry bush', [PUMPKIN]: 'Pumpkin vine', [MELON]: 'Melon vine' };
const by = (test) => Object.values(BUILDINGS).find(test)?.name;
const gatherer = (resource) => by((d) => d.resource === resource);

/** [name, ...lines] for what is on cell i, or null. */
export function describeCell(world, i) {
  const m = world.map;
  if (world.occupancy.has(i)) return null;
  if (m.deposits[i]) {
    const rich = m.rich[i] ? ['A rich one'] : [];
    return [SEAMS[m.deposits[i]], ...rich, `Build a ${by((d) => d.deposit === m.deposits[i])} on it`];
  }
  if (m.trees[i]) return ['Tree', `${m.trees[i]} of ${TREE_LOGS} logs left`, `Cut by a ${gatherer('tree')}`];
  if (m.rocks[i]) return ['Rocks', `${m.rocks[i]} of ${ROCK_STONE} stone left`, `Broken up by a ${gatherer('rock')}`];
  if (m.fields[i]) return ['Field', m.fields[i] === 2 ? 'Ripe, ready to harvest' : 'Still growing'];
  if (m.plants[i]) return [PLANTS[m.plants[i]], m.ripe[i] ? 'Ripe, ready to pick' : 'Nothing to pick yet', `Picked by a ${gatherer('fruit')}`];
  if (m.fish[i]) return ['Fish', `Caught from the shore by a ${gatherer('fish')}`];
  if (m.game[i]) return ['Wild animals', `Hunted by a ${gatherer('game')}`];
  if (m.terrain[i] === MOUNTAIN) return ['Mountainside', 'No ore here', `Room for a ${BUILDINGS.quarry.name}`];
  return null;
}

/** The settler standing on, or just in front of, the cell under the pointer. */
function settlerAt(world, x, y) {
  const m = world.map;
  for (const s of world.settlers) {
    if (s.retired || s.state === S.INSIDE) continue;
    const cx = s.cell % m.width;
    const cy = (s.cell / m.width) | 0;
    if ((cx === x && cy === y) || (cx === x + 1 && cy === y + 1)) return describeSettler(s);
  }
  return null;
}

/** A small card that follows the mouse, or stays where a finger tapped. */
export class Inspect {
  constructor(canvas, view = null) {
    this.view = view;
    this.x = this.y = 0;
    this.shown = '';
    this.quiet = false;
    const at = (e) => { this.x = e.clientX; this.y = e.clientY; this.quiet = false; };
    canvas.addEventListener('pointermove', at);
    canvas.addEventListener('pointerdown', at);
    this.el = document.body.appendChild(document.createElement('div'));
    this.el.id = 'inspect';
    this.el.hidden = true;
  }

  /** A tap has opened a building's card: say nothing until the pointer moves again. */
  hush() { this.quiet = true; }

  update(world, ui, off) {
    const c = ui.hoverCell;
    const m = world.map;
    let info = null;
    if (!off && !this.quiet && c && m.inBounds(c.x, c.y) && ui.buildMode !== 'demolish') {
      if (BUILDINGS[ui.buildMode]) {
        const why = world.canPlace(ui.buildMode, c.x, c.y, world.viewer);
        if (why) info = [BUILDINGS[ui.buildMode].name, why];
      } else {
        const near = this.view?.settlerNearScreen?.(this.x, this.y);
        const pet = near ? null : this.view?.petNearScreen?.(this.x, this.y);
        info = near ? describeSettler(near) : pet ? describePet(pet) : settlerAt(world, c.x, c.y);
        if (!info) info = describeCell(world, m.idx(c.x, c.y));
        // a tree stands taller than its cell, so the pointer on its crown is a cell further back
        const base = m.inBounds(c.x + 1, c.y + 1) ? m.idx(c.x + 1, c.y + 1) : -1;
        if (!info && base >= 0 && m.trees[base]) info = describeCell(world, base);
      }
    }
    const text = info ? info.join('\n') : '';
    if (text !== this.shown) {
      this.shown = text;
      this.el.hidden = !info;
      if (info) {
        this.el.replaceChildren(...info.map((line, k) => Object.assign(document.createElement(k ? 'small' : 'b'), { textContent: line })));
        this.w = this.el.offsetWidth;
        this.h = this.el.offsetHeight;
      }
    }
    if (!info) return;
    let left = Math.max(6, Math.min(innerWidth - this.w - 6, this.x + 16));
    const top = this.y + 20 + this.h > innerHeight - 6 ? this.y - this.h - 12 : this.y + 20;
    // never over the building card and its buttons: go left of the pointer, or say nothing
    const card = document.getElementById('card');
    const r = card && !card.hidden ? card.getBoundingClientRect() : null;
    const covers = (l) => r && r.width > 0 && l < r.right && l + this.w > r.left && top < r.bottom && top + this.h > r.top;
    if (covers(left)) left = Math.max(6, this.x - this.w - 16);
    this.el.style.visibility = covers(left) ? 'hidden' : '';
    this.el.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }
}
