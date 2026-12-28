// The card beside the selected building: what it is doing, what it needs and
// makes, and its buttons. The buttons are the HUD's own, moved in here once, so
// their listeners and the HUD's updates carry on as before.
import { FOODS, goodName, recipesOf, troopOf } from '../data.js';
import { INPUT_CAP, OUTPUT_CAP, cnt } from '../sim/building.js';
import { stateOf, recipeOf } from '../view/bstate.js';
import { styleOf } from '../view/art.js';
import { buildIcon } from './icons.js';
import { townName } from './names.js';

export const CARD_W = 264;
export const SHEET_BELOW = 760;
const GAP = 12;
const EDGE = 8;
const REFRESH_MS = 200;
const MOVED = ['pausebtn', 'upgradebtn', 'upgradeallbtn', 'demolish', 'nextsamebtn'];

/**
 * Where the card goes beside a building whose ground point is at (sx, sy) and
 * whose half-width is hw, all in screen pixels. `top` and `bottom` are the lower
 * edge of the top bar and the upper edge of the bottom bar.
 */
export function placeCard({ sx, sy, hw, w, h, screenW, top, bottom }) {
  let side = 'right';
  let x = sx + hw + GAP;
  if (x + w > screenW - EDGE) {
    side = 'left';
    x = sx - hw - GAP - w;
  }
  x = Math.max(EDGE, Math.min(x, screenW - EDGE - w));
  // the top wins if the card is taller than the room between the bars
  const y = Math.max(top + EDGE, Math.min(sy - h / 2, bottom - EDGE - h));
  return { x: Math.round(x), y: Math.round(y), side };
}

const name = (g) => (g === 'food' ? 'food' : goodName(g).toLowerCase());
const article = (word) => (/^[aeiou]/i.test(word) ? 'an' : 'a');

function stateLine(b, tick) {
  const s = stateOf(b, tick);
  const needs = (who) => `Needs ${article(who)} ${who}`;
  if (s.mode === 'calm') return { tone: 'calm', text: '' };
  if (s.mode === 'paused') return { tone: 'paused', text: 'Paused' };
  if (s.mode === 'working') return { tone: 'working', text: 'Working' };
  if (s.mode === 'idle') return { tone: 'idle', text: 'Idle' };
  if (s.mode === 'site') return { tone: 'idle', text: s.want ? `Waiting for ${name(s.good)}` : 'Being built' };
  const text = {
    cutoff: () => 'No road',
    tool: () => needs(name(s.good)),
    worker: () => needs(s.good || troopOf(b.def) || b.def.worker),
    full: () => 'Output full',
    input: () => `Waiting for ${name(s.good)}`,
    empty: () => 'Nothing left nearby',
  }[s.want]();
  return { tone: 'stopped', text };
}

/** Needs: what it takes in, against what one run uses. */
function inputParts(b, input) {
  const parts = Object.entries(input || {}).map(([g, n]) => ({
    good: g, text: `${name(g)} ${cnt(b.stockIn, g)}/${INPUT_CAP}`, short: cnt(b.stockIn, g) < n,
  }));
  if (b.def.eats) {
    const food = FOODS.reduce((sum, g) => sum + cnt(b.stockIn, g), 0);
    parts.push({ good: 'food', text: `food ${food}/${INPUT_CAP}`, short: !food });
  }
  return parts;
}

const outputParts = (b, output) => (output
  ? [{ good: output, text: `${name(output)} ${cnt(b.stockOut, output)}/${OUTPUT_CAP}`, short: false }]
  : []);

const held = (stock) => Object.entries(stock).filter(([, n]) => n > 0)
  .map(([g, n]) => ({ good: g, text: `${name(g)} ${n}`, short: false }));

const row = (label, parts) => ({ label, parts: typeof parts === 'string' ? [{ text: parts }] : parts });

/** Everything the card says about a building, as plain data. */
export function cardModel(world, b) {
  const me = world.viewer;
  const title = `${b.name}${b.level ? ` ${'+'.repeat(b.level)}` : ''}`;
  if (b.player !== me) {
    return { title, own: false, owner: townName(world, b.player, me), tone: 'calm', state: '', rows: [], others: [] };
  }
  if (b.razed) return { title, own: true, tone: 'stopped', state: 'Burned down', rows: [], others: [] };

  const { tone, text } = stateLine(b, world.tick);
  const rows = [];
  const others = [];
  const add = (label, parts) => { if (parts.length) rows.push(row(label, parts)); };

  if (b.kind === 'decoration') {
    return { title, own: true, tone: 'calm', state: '', rows, others, bare: true };
  }
  if (!b.constructed) {
    add('Delivered', Object.entries(b.cost).map(([g, n]) => ({
      good: g, text: `${name(g)} ${cnt(b.delivered, g)}/${n}`, short: cnt(b.delivered, g) < n,
    })));
    add('Built', [{ text: `${Math.min(100, Math.floor((b.buildProgress * 100) / b.buildTicks))}%` }]);
  } else if (b.kind === 'housing') {
    add('Room', [{ text: `${b.def.housing} settlers` }]);
  } else if (b.isStorage) {
    add('Space', [{ text: `${b.totalOut()}/${b.capacity}` }]);
    add('Holding', held(b.stockOut));
  } else if (b.kind === 'military' || b.kind === 'watch') {
    add('Garrison', [{ text: `${b.garrison.length}/${b.capacity} ${troopOf(b.def)}s` }]);
    add('Holding', held(b.stockIn));
  } else {
    const recipe = recipeOf(b);
    add('Needs', inputParts(b, recipe.input));
    add('Makes', outputParts(b, recipe.output));
    for (const r of recipesOf(b.def)) {
      if (r === recipe) continue;
      const from = Object.keys(r.input || {}).map(name).join(', ');
      others.push(`${from || 'nothing'} -> ${r.output ? name(r.output) : r.effect || r.name}`);
    }
  }
  return { title, own: true, tone, state: text, rows, others };
}

export class Card {
  /**
   * `menu` is the start menu, if there is one. `doc`, `win` and `icon` are for
   * the tests.
   */
  constructor({ hud, view, ui, world, menu = null, doc = globalThis.document, win = globalThis, icon = buildIcon }) {
    Object.assign(this, { hud, view, ui, world, menu, doc, win, icon });
    this.use3d = false;
    this.building = null;
    this.expanded = false;
    this.next = 0;
    this.shown = false;
    this.seen = new Map(); // element -> what it was last given
    this.build();
  }

  el(tag, className, parent) {
    const node = this.doc.createElement(tag);
    if (className) node.className = className;
    parent?.append(node);
    return node;
  }

  build() {
    const doc = this.doc;
    const root = this.el('div', 'panel', doc.getElementById('hud') || doc.body);
    root.id = 'card';
    root.hidden = true;
    this.root = root;

    const head = this.el('div', 'card-head', root);
    this.picture = this.el('span', 'card-picture', head);
    this.title = this.el('b', 'card-title', head);
    this.head = head;
    const star = doc.getElementById('star');
    if (star) head.append(star);
    const close = this.el('button', 'card-x', head);
    close.type = 'button';
    close.textContent = 'x';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => this.close());

    this.owner = this.el('div', 'card-owner', root);
    this.stateLine = this.el('div', 'card-state', root);
    this.dot = this.el('i', 'card-dot', this.stateLine);
    this.stateText = this.el('span', '', this.stateLine);
    this.rows = this.el('div', 'card-rows', root);
    const filter = doc.getElementById('storefilter');
    if (filter) root.append(filter);

    const buttons = this.el('div', 'card-buttons', root);
    for (const id of MOVED) {
      const btn = doc.getElementById(id);
      if (btn) buttons.append(btn);
    }
    this.more = this.el('button', 'card-more', buttons);
    this.more.type = 'button';
    this.more.addEventListener('click', () => {
      this.expanded = !this.expanded;
      this.next = 0;
      this.update();
    });
    this.details = this.el('div', 'card-details', root);

    doc.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.shown) this.close();
    });
  }

  close() {
    this.hud.select(null);
    this.ui.selectedId = -1;
    this.show(false);
  }

  show(on) {
    if (on === this.shown) return;
    this.shown = on;
    this.root.hidden = !on;
    this.doc.body.classList.toggle('card-open', on);
    if (on) this.hud.guide?.cardOpened();
  }

  /** Something that covers the map is up. The selection is kept. */
  covered() {
    const h = this.hud;
    return !!(h.research?.isOpen || h.help?.isOpen || (h.overview && !h.overview.hidden)
      || this.menu?.isOpen || this.ui.buildMode);
  }

  /** Call once a frame. */
  update(now = this.win.performance.now()) {
    const b = this.hud.selected;
    if (!b || b.demolished || this.covered()) return this.show(false);
    if (b !== this.building) {
      this.building = b;
      this.expanded = false;
      this.next = 0;
      this.seen.clear();
      this.picture.textContent = '';
      this.picture.append(this.icon(b.typeId));
    }
    const sheet = this.use3d || this.win.innerWidth < SHEET_BELOW;
    let at = null;
    if (!sheet) {
      const [sx, sy] = this.view.cellToScreen(b.x, b.y);
      const hw = styleOf(b.typeId).hw * this.view.cam.zoom;
      const off = sx + hw < 0 || sx - hw > this.win.innerWidth || sy < 0 || sy - hw * 2 > this.win.innerHeight;
      if (off) return this.show(false);
      at = { sx, sy, hw };
    }
    const fresh = now >= this.next || !this.shown;
    this.show(true);
    if (fresh) {
      this.next = now + REFRESH_MS;
      this.render(b);
      this.measure(sheet);
    }
    this.place(at);
  }

  measure(sheet) {
    const doc = this.doc;
    this.top = doc.getElementById('top')?.getBoundingClientRect().bottom || 0;
    this.bottom = doc.getElementById('bottom')?.getBoundingClientRect().top || this.win.innerHeight;
    this.root.classList.toggle('sheet', sheet);
    this.height = this.root.offsetHeight || 0;
  }

  place(at) {
    if (!at) {
      this.style(this.root, 'transform', '');
      this.style(this.root, 'bottom', `${Math.round(this.win.innerHeight - this.bottom + 6)}px`);
      return;
    }
    const { x, y } = placeCard({
      ...at, w: CARD_W, h: this.height, screenW: this.win.innerWidth, top: this.top, bottom: this.bottom,
    });
    this.style(this.root, 'bottom', '');
    this.style(this.root, 'transform', `translate(${x}px, ${y}px)`);
  }

  style(node, prop, value) {
    if (node.style[prop] !== value) node.style[prop] = value;
  }

  /** Set the text only when it changes. */
  text(node, value) {
    if (this.seen.get(node) === value) return;
    this.seen.set(node, value);
    node.textContent = value;
  }

  render(b) {
    const world = this.hud.world;
    const m = cardModel(world, b);
    const armed = this.hud.armed?.id === b.id;
    this.text(this.title, m.title);
    this.owner.hidden = m.own;
    this.text(this.owner, m.own ? '' : m.owner);
    const state = armed ? this.hud.confirmText() : m.state;
    this.stateLine.hidden = !state;
    this.stateLine.className = `card-state ${armed ? 'armed' : m.tone}`;
    this.text(this.stateText, state);

    const key = JSON.stringify(m.rows);
    if (this.seen.get(this.rows) !== key) {
      this.seen.set(this.rows, key);
      this.rows.textContent = '';
      for (const r of m.rows) {
        const line = this.el('div', 'card-row', this.rows);
        this.el('span', 'card-label', line).textContent = r.label;
        for (const p of r.parts) this.el('span', p.short ? 'card-part short' : 'card-part', line).textContent = p.text;
      }
    }

    // nothing of another player's is shown, and a decoration has nothing to add
    this.more.hidden = !m.own || !!m.bare;
    this.text(this.more, this.expanded ? 'less' : 'more');
    this.details.hidden = !this.expanded || this.more.hidden;
    if (!this.details.hidden) {
      const others = m.others.length ? `Also makes: ${m.others.join('; ')}\n` : '';
      this.text(this.details, others + this.hud.describe(b));
    }
  }
}
