// The guide: rings the one thing to tap next for the current goal. It only reads the world.
import { BUILDINGS, recipesOf } from '../data.js';
import { currentQuest } from '../sim/quests.js';
import { lockedText } from '../sim/research.js';
import { canFestival } from '../sim/festival.js';

const IDLE_MS = 8000; // after dragging or scrolling, the ring returns after this long without input
const RADIUS = 12; // how far from the hall a spot is looked for
const ROUTE_TRIES = 6; // canPlace route searches per update
const CARD_KEY = 'pathfinders.cardOpened';

// offsets from the hall, nearest ring first
const SPIRAL = [];
for (let r = 1; r <= RADIUS; r++) {
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r) SPIRAL.push([dx, dy]);
  }
}

/** What has to stand to make this building's goods, furthest upstream first, itself last. */
function chainTo(typeId, seen = new Set()) {
  if (seen.has(typeId)) return [];
  seen.add(typeId);
  const chain = [];
  for (const good in recipesOf(BUILDINGS[typeId])[0].input || {}) {
    const maker = Object.keys(BUILDINGS).find((k) => recipesOf(BUILDINGS[k])[0].output === good);
    if (maker) chain.push(...chainTo(maker, seen));
  }
  return [...chain, typeId];
}

const have = (s, type) => (s.built[type] || 0) + (s.sites[type] || 0);
const firstMissing = (s, types) => types.find((t) => have(s, t) === 0);

/** The building the current goal wants next, or '' for none. */
function wanted(s) {
  switch (s.goal) {
    case 0: return firstMissing(s, ['woodcutter', 'sawmill']) || '';
    case 1: return s.sawmillWaits && have(s, 'woodcutter') < 2 ? 'woodcutter' : '';
    case 2: return firstMissing(s, ['house']) || '';
    case 3:
    case 12: return s.noRoom ? 'house' : '';
    case 4: return firstMissing(s, ['farm']) || '';
    case 5:
      if (!have(s, 'farm')) return 'farm';
      if (!have(s, 'mill') && !have(s, 'water_mill')) return 'mill';
      return firstMissing(s, ['bakery']) || '';
    case 6: return firstMissing(s, ['guard_tower']) || '';
    case 8: return firstMissing(s, ['coal_mine']) || '';
    case 9: return firstMissing(s, ['coal_mine', ...chainTo('barracks')]) || '';
    case 10: return s.decorations < 3 ? 'bench' : '';
    case 11: return firstMissing(s, ['explorer_post', 'workshop']) || '';
    default: return '';
  }
}

/** The next tap towards building `type`: its tab, its card, then a spot on the map. */
function buildTap(s, type) {
  if (s.sites[type]) return null; // being built
  if (s.locked[type]) return s.mode ? null : { el: '#researchbtn' };
  if (s.short[type]) return null;
  if (s.mode === type) {
    const cell = s.cellFor(type);
    return cell >= 0 ? { cell } : null;
  }
  if (s.mode) return null; // busy with something else
  const tab = s.tabs.findIndex((types) => types.includes(type));
  if (tab < 0) return null;
  if (s.openTab !== tab) return { el: `#build .tabs .tab:nth-of-type(${tab + 1})` };
  return { el: `#build button[data-mode="${type}"]` };
}

/**
 * Pure: what to ring, as { el: selector }, { cell } or null. `state` is what Guide.read() gives:
 * goal (quest index or null), built and sites (counts by type), decorations, locked and short
 * (flags by type), cellFor(type), tabs (building types per tab), openTab (index or -1), mode,
 * noRoom, festivalReady, sawmillWaits, stuckCell, cardOpened, paused, nothingDone, busy.
 */
export function nextTap(state) {
  if (state.busy) return null;
  if (!state.mode && !state.cardOpened && state.stuckCell >= 0) return { cell: state.stuckCell };
  if (!state.mode && state.paused && state.nothingDone) return { el: '#pause' };
  if (state.goal === 7) return !state.mode && state.festivalReady ? { el: '#festival' } : null;
  const type = wanted(state);
  return type ? buildTap(state, type) : null;
}

export class Guide {
  constructor(hud) {
    this.hud = hud;
    this.ringed = null;
    this.quietUntil = 0;
    this.spots = new Map(); // type -> { key, cell, next } in SPIRAL
    this.world = null;
    try { this.opened = localStorage.getItem(CARD_KEY) === '1'; } catch { this.opened = false; }
    this._watchInput();
  }

  // dragging the map, scrolling and arrow keys mean the player is busy looking around
  _watchInput() {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const busy = () => { this.quietUntil = Date.now() + IDLE_MS; this._ring(null); this.hud.guideCell = -1; };
    let from = null;
    const opts = { capture: true, passive: true };
    window.addEventListener('pointerdown', (e) => { from = { x: e.clientX, y: e.clientY }; }, opts);
    window.addEventListener('pointerup', () => { from = null; }, opts);
    window.addEventListener('pointercancel', () => { from = null; }, opts);
    window.addEventListener('pointermove', (e) => {
      if (from && e.buttons && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 8) busy();
    }, opts);
    window.addEventListener('wheel', busy, opts);
    window.addEventListener('keydown', (e) => { if (e.key.startsWith('Arrow')) busy(); }, opts);
  }

  /** Call when the player opens a building's card. */
  cardOpened() {
    if (this.opened) return;
    this.opened = true;
    try { localStorage.setItem(CARD_KEY, '1'); } catch { /* private mode: forgotten next time */ }
  }

  /** The goal chip was tapped: show the ring again at once. */
  restart() {
    this.quietUntil = 0;
    this.update();
  }

  /** Call about 4 times a second. */
  update() {
    const state = this.read();
    const tap = state ? nextTap(state) : null;
    this.hud.guideCell = tap?.cell ?? -1;
    this._ring(tap?.el && typeof document !== 'undefined' ? document.querySelector(tap.el) : null);
  }

  _ring(el) {
    if (el !== this.ringed) this.ringed?.classList.remove('hint');
    el?.classList.add('hint');
    this.ringed = el;
  }

  read() {
    const hud = this.hud;
    const w = hud.world;
    const me = hud.me;
    if (!w || !w.hq(me) || w.result || w.out?.[me]) return null;
    const mine = w.buildings.filter((b) => b.player === me && !b.demolished && !b.razed);
    if (this.world !== w) {
      this.world = w;
      this.startCount = mine.length;
      this.sawWaited = false;
      this.spots.clear();
    }
    if (hud.selected) this.cardOpened();

    const built = {};
    const sites = {};
    let decorations = 0;
    for (const b of mine) {
      const counts = b.constructed ? built : sites;
      counts[b.typeId] = (counts[b.typeId] || 0) + 1;
      if (b.kind === 'decoration') decorations++;
    }
    const locked = {};
    const short = {};
    for (const type in hud.buttons) {
      if (!BUILDINGS[type]) continue; // the Demolish tab
      locked[type] = !!lockedText(w, me, type);
      short[type] = hud.shortOf(type).length > 0;
    }
    const goal = currentQuest(w, me)?.index ?? null;
    // latched, so the ring does not flicker as single logs arrive
    if (goal === 1 && mine.some((b) => b.typeId === 'sawmill' && hud.waitingKind(b) === 'materials')) this.sawWaited = true;
    const stuckId = hud.waitingIds?.[0];
    const stuck = stuckId === undefined ? null : mine.find((b) => b.id === stuckId);
    const menu = typeof document === 'undefined' ? null : document.querySelector('#start');

    return {
      goal, built, sites, decorations, locked, short,
      cellFor: (type) => this.spotFor(type),
      tabs: hud.tabs.map((t) => Object.keys(hud.buttons).filter((type) => t.group.contains(hud.buttons[type]))),
      openTab: hud.tabs.findIndex((t) => !t.group.hidden),
      mode: hud.mode,
      noRoom: w.population(me) >= w.maxSettlers(me),
      festivalReady: canFestival(w, me) === '',
      sawmillWaits: this.sawWaited,
      stuckCell: stuck ? w.map.idx(stuck.x, stuck.y) : -1,
      cardOpened: this.opened,
      paused: hud.paused,
      nothingDone: goal === 0 && mine.length <= this.startCount,
      busy: Date.now() < this.quietUntil || !!hud.selected || !!(menu && !menu.hidden)
        || !!hud.help?.isOpen || !!hud.research?.isOpen || (!!hud.overview && !hud.overview.hidden) || (!!hud.goods && !hud.goods.hidden),
    };
  }

  /** A good spot for `type` near the hall, or -1. The search goes on across updates. */
  spotFor(type) {
    const w = this.hud.world;
    const me = this.hud.me;
    const hq = w.hq(me);
    const key = `${w.buildings.length}:${w.buildingsVersion}`;
    let s = this.spots.get(type);
    if (!s || s.key !== key) this.spots.set(type, s = { key, cell: -1, next: 0 });
    let tries = 0;
    while (s.cell < 0 && s.next < SPIRAL.length && tries < ROUTE_TRIES) {
      const [dx, dy] = SPIRAL[s.next++];
      const x = hq.x + dx;
      const y = hq.y + dy;
      if (!w.map.inBounds(x, y)) continue;
      const err = w.canPlace(type, x, y, me);
      if (err === '') s.cell = w.map.idx(x, y);
      else if (err === "Settlers can't reach that spot") tries++; // only these cost a route search
    }
    return s.cell;
  }
}
