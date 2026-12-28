// The HUD is plain HTML on top of the canvas: stock and controls along the top,
// build buttons along the bottom, and what the tapped building is doing.
import { STORE_GROUPS, BUILDINGS, UPGRADES, GOODS, FOODS, goodName, recipesOf, troopOf } from '../data.js';
import { ResearchPanel } from './research.js';
import { lockedText } from '../sim/research.js';
import { OUTPUT_CAP, cnt, missingInputs } from '../sim/building.js';
import { S } from '../sim/settler.js';
import { canDemolish, doomedBy } from '../sim/demolish.js';
import { nextUpgrade, canUpgrade } from '../sim/upgrade.js';
import { openHelpCall, awayFrom, spareHorses, veteranHp, ATTACKER_HP, ARCHER_HP, MOUNT_HP } from '../sim/military.js';
import { TICKS_PER_SECOND, SPARE_TOOL_TICKS } from '../sim/world.js';
import { seasonInfo, weatherOf } from '../sim/seasons.js';
import { currentQuest, rewardText } from '../sim/quests.js';
import { BOATS_PER_RAID } from '../sim/boats.js';
import { FESTIVAL_COST, canFestival, festivalLeft, festivalLength } from '../sim/festival.js';
import { buildIcon, goodIcon, pictureIcon, UI_ICONS } from './icons.js';
import { roleSummary, placeNote } from './tips.js';
import { Guide } from './guide.js';
import { Help } from './help.js';
import { didWin } from './names.js';

const SPEEDS = [1, 2, 4];
const ALL_OF_THEM = 999;
// The build bar, in the order a town usually grows. Within a group, buildings
// follow their supply chain. Anything not listed here lands in "Other".
const GROUPS = [
  ['Wood & stone', ['woodcutter', 'forester', 'sawmill', 'stonecutter', 'quarry']],
  ['Food', ['forager', 'fisher', 'hunter', 'farm', 'mill', 'water_mill', 'bakery', 'pig_farm', 'cattle_farm', 'goat_farm', 'chicken_coop', 'dairy', 'cheesery', 'butcher', 'beekeeper', 'olive_grove', 'oil_press', 'explorer_post', 'workshop']],
  ['Metal', ['coal_mine', 'iron_mine', 'copper_mine', 'gold_mine', 'smelter', 'toolsmith']],
  ['Army', ['weaponsmith', 'barracks', 'guard_tower', 'archery_range', 'watchtower', 'thief_den']],
  ['Magic', ['mage_hut', 'healer']],
  ['Transport', ['horse_stable', 'camel_stable', 'carriage_works', 'shipyard']],
  ['Town', ['house', 'storage', 'trading_post', 'library', 'monument', 'bench', 'lamp_post', 'flower_bed', 'fountain']],
];
const STOCK_GROUPS = STORE_GROUPS;
// Why a building is waiting, in the order the list shows them.
const WAIT_KINDS = [
  ['materials', 'missing goods'],
  ['tool', 'no tool'],
  ['worker', 'no worker'],
  ['full', 'stock full'],
  ['empty', 'nothing left nearby'],
  ['cutoff', "can't be reached"],
];
const RATE_EVERY = 6;       // seconds between notes of what is in store
const RATE_SAMPLES = 11;    // so a rate looks back about a minute
const RATE_MIN_SECONDS = 30; // and says nothing until it has this much to go on
const STUCK_SECONDS = 30; // a building is listed as waiting only after this long, game time
const TAB_KEY = 'settlers-build-tab';
const TAP_TIP_MS = 2500; // how long a tapped button keeps its cost on show
// --- the top bar: short goods, watched goods -----------------------------------

export const SHORT_MAX = 5;
export const SHORT_HOLD = 10; // seconds a short chip stays at least, so the bar does not flicker

/**
 * Which goods to show as short, most-wanted first. `shown` is kept between calls
 * (good -> { count, shownAt }); `wanted` is { good: how many want it } right now.
 */
export function shortList(shown, wanted, now) {
  for (const [g, count] of Object.entries(wanted)) {
    const e = shown.get(g);
    if (e) e.count = count; else shown.set(g, { count });
  }
  const held = (e) => e.shownAt !== undefined && now - e.shownAt < SHORT_HOLD;
  for (const [g, e] of shown) {
    if (g in wanted) continue;
    if (held(e)) e.count = 0; else shown.delete(g);
  }
  const all = [...shown].sort((a, b) => b[1].count - a[1].count);
  const pick = [...all.filter(([, e]) => held(e)), ...all.filter(([, e]) => !held(e))].slice(0, SHORT_MAX);
  const picked = new Set(pick.map(([g]) => g));
  for (const [g, e] of shown) e.shownAt = picked.has(g) ? e.shownAt ?? now : undefined;
  return all.filter(([g]) => picked.has(g)).map(([g]) => g);
}

export const WATCH_KEY = 'pf-watch';
const WATCH_MAX = 5;
const WATCH_DEFAULT = ['plank', 'stone', 'bread'];

/** The goods the player watches; the usual three when nothing sensible is stored. */
export function loadWatch(storage) {
  try {
    const list = JSON.parse(storage.getItem(WATCH_KEY));
    if (Array.isArray(list)) return [...new Set(list.filter((g) => Object.hasOwn(GOODS, g)))].slice(0, WATCH_MAX);
  } catch { /* blocked or garbled: fall back */ }
  return [...WATCH_DEFAULT];
}

export function saveWatch(storage, list) {
  try { storage.setItem(WATCH_KEY, JSON.stringify(list)); } catch { /* blocked: lasts until reload */ }
}

const browserStorage = () => { try { return globalThis.localStorage; } catch { return null; } };

// --- alerts ----------------------------------------------------------------------

export const ALERT_MAX = 3;
const ALERT_SECONDS = 30;
const NEWS_SECONDS = 4; // news with nowhere to go
const SAME_KIND_SECONDS = 20;
const alertKind = (text) => Object.values(BUILDINGS).reduce((t, d) => t.replaceAll(d.name, ''), text).replace(/\d+/g, '');

/** The pills under the top bar, newest first. */
export class AlertList {
  constructor() {
    this.items = [];
    this.now = 0;
    this.seen = new Map(); // stuck groups already told: key -> how many there were
  }

  add(text, { target = null, attack = false } = {}) {
    const key = alertKind(text);
    const old = this.items.find((a) => a.key === key && (a.attack || this.now - a.at < SAME_KIND_SECONDS));
    const a = old || { key };
    Object.assign(a, { text, target, attack, at: this.now, left: target || attack ? ALERT_SECONDS : NEWS_SECONDS });
    if (!old) this._push(a);
    return a;
  }

  /** `groups` are the stuck buildings by reason: { key, text, ids }. A solved group goes. */
  stuck(groups) {
    const keys = new Set(groups.map((g) => g.key));
    this.items = this.items.filter((a) => !a.stuck || keys.has(a.key));
    for (const key of this.seen.keys()) if (!keys.has(key)) this.seen.delete(key);
    for (const { key, text, ids } of groups) {
      const more = ids.length > (this.seen.get(key) || 0);
      this.seen.set(key, ids.length);
      const a = this.items.find((x) => x.key === key);
      if (a) Object.assign(a, { text, ids }, more ? { left: ALERT_SECONDS } : null);
      else if (more) this._push({ key, text, ids, stuck: true, next: 0, left: ALERT_SECONDS, at: this.now });
    }
  }

  _push(a) {
    this.items.unshift(a);
    while (this.items.length > ALERT_MAX) {
      let i = this.items.length - 1;
      while (i > 0 && this.items[i].attack) i--;
      this.items.splice(i, 1);
    }
  }

  /** An attack stays until it is over; the rest run out. */
  tick(dt, attackOn) {
    this.now += dt;
    this.items = this.items.filter((a) => {
      if (a.attack) return attackOn || this.now - a.at < NEWS_SECONDS;
      a.left -= dt;
      return a.left > 0;
    });
  }

  dismiss(a) { this.items = this.items.filter((x) => x !== a); }

  clearStuck() {
    this.items = this.items.filter((a) => !a.stuck);
    this.seen.clear();
  }
}

/** The goal's picture: a building or good its sentence names, else a settler. */
function goalPicture(text) {
  const has = (name) => new RegExp(`\\b${name.toLowerCase().replace(/s$/, '')}`).test(text.toLowerCase());
  const type = Object.keys(BUILDINGS).find((t) => has(BUILDINGS[t].name));
  if (type) return buildIcon(type);
  const good = Object.keys(GOODS).find((g) => has(goodName(g)));
  const img = document.createElement('img');
  img.src = good ? goodIcon(good) : pictureIcon(text.includes('decoration') ? 'tree' : 'settler');
  img.alt = '';
  return img;
}

const mouse = () => !!globalThis.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
const CONFIRM_SECONDS = 3; // how long a first demolish tap waits for the second
const HOLD_MS = 450; // press this long on a touch screen to read a button instead of choosing it
const $ = (id) => document.getElementById(id);
const foodNames = FOODS.map((g) => goodName(g).toLowerCase());
const foodText = `food (${foodNames.slice(0, -1).join(', ')} or ${foodNames.at(-1)})`;
const unitName = (g, n) => { const s = goodName(g).toLowerCase(); return n === 1 && s.endsWith('s') && !s.endsWith('ss') ? s.slice(0, -1) : s; };
const costText = (def) => Object.entries(def.cost).map(([g, n]) => `${n} ${unitName(g, n)}`).join(', ');
/** The same, tighter, for a button: '3 planks \u00b7 2 stone'. */
const costShort = (cost) => Object.entries(cost).map(([g, n]) => `${n} ${unitName(g, n)}`).join(' \u00b7 ');
// `have` (goods in store) marks what is missing in red
const costPics = (cost, have = null) => Object.entries(cost).map(([g, n]) => `<span class="cost${have && (have[g] || 0) < n ? ' short' : ''}"><img src="${goodIcon(g)}" alt="${goodName(g)}">${n}</span>`).join('');
const goodsInStore = (w, me) => {
  const stock = {};
  for (const s of [w.hq(me), ...w.stores(me)]) for (const [g, n] of Object.entries(s.stockOut)) if (n > 0) stock[g] = (stock[g] || 0) + n;
  return stock;
};

/** 'Autumn, rain' for the top bar. */
function seasonLabel(w) {
  const { name } = seasonInfo(w);
  const weather = weatherOf(w);
  return weather === 'clear' ? name : `${name}, ${weather}`;
}

export class Hud {
  constructor({ onBuildMode, onSpeed, onNewGame, onCommand, onShowEnemy, onShowBuilding = () => {} }) {
    this.onShowBuilding = onShowBuilding;
    this.waiting = new Set();
    this.world = null;
    this.selected = null;
    this.mode = '';
    this.speedIndex = 0;
    this.paused = false;
        this.refreshLeft = 0;
    this.onBuildMode = onBuildMode;
    this.onSpeed = onSpeed;
    this.onCommand = onCommand;
    this.actions = $('actions');
    this.shownActions = '';
    this.armed = null;       // { id, left }: a demolition waiting for its second tap
    this.marked = new Set(); // buildings that second tap would remove
    $('demolish').addEventListener('click', () => {
      if (this.selected) this.tapDemolish(this.selected);
    });
    $('star').addEventListener('click', () => { if (this.selected) this.onCommand({ type: 'star', id: this.selected.id }); });
    $('quest').addEventListener('click', () => {
      this.guide.restart();
      this.questLeft = this.questLeft > 0 ? 0 : 8; // the full sentence, for a few seconds
      if (this.world) this._questChip(this.world);
    });
    $('festival').addEventListener('click', () => this.onCommand({ type: 'festival' }));
    $('seasend').addEventListener('click', () => { if (this.selected) this.onCommand({ type: 'seaattack', target: this.selected.id, n: this.seaCrew() }); });
    $('fishboat').addEventListener('click', () => { if (this.selected) this.onCommand({ type: 'fishboat', id: this.selected.id }); });
    $('upgradebtn').addEventListener('click', () => { if (this.selected) this.onCommand({ type: 'upgrade', id: this.selected.id }); });
    $('upgradeallbtn').addEventListener('click', () => { if (this.selected) this.onCommand({ type: 'upgradeGroup', building: this.selected.typeId }); });
    $('pausebtn').addEventListener('click', () => { if (this.selected) this.onCommand({ type: 'pause', id: this.selected.id }); });
    $('enemy').addEventListener('click', () => onShowEnemy());
    this.wanted = { soldier: 3, archer: 0 }; // who to send; ALL_OF_THEM means however many there are
    $('send').addEventListener('click', () => this.sendSelected());
    $('army').addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (btn) this.stepArmy(btn.closest('.troop').dataset.troop, btn.dataset.step);
    });
    $('addsoldier').addEventListener('click', () => {
      if (this.selected) this.onCommand({ type: 'reinforce', id: this.selected.id });
    });
    $('recallbtn').addEventListener('click', () => {
      if (this.selected) this.onCommand({ type: 'recall', id: this.selected.id });
    });
    $('posturebtn').addEventListener('click', () => {
      const cur = this.world?.posture?.[this.me] === 'threat' ? 'threat' : 'border';
      this.onCommand({ type: 'posture', mode: cur === 'border' ? 'threat' : 'border' });
    });
    $('nextsamebtn').addEventListener('click', () => {
      const b = this.selected;
      if (!b || !this.world) return;
      const same = this.world.buildings.filter((x) => x.player === this.me && x.typeId === b.typeId && !x.demolished && !x.razed);
      if (same.length < 2) return;
      const idx = same.indexOf(b);
      this.onShowBuilding(same[(idx + 1) % same.length]);
    });
    this.stock = $('stock');
    this.stockPeople = $('stockpeople');
    this.shortChips = $('shortchips');
    this.watchChips = $('watchchips');
    this.shortShown = new Map();
    this.shortAt = {};       // good -> ids of the buildings waiting for it
    this.missingSince = new Map();
    this.watch = loadWatch(browserStorage());
    [this.clockTime, this.clockSeason] = $('clock').children;
    // refit the chips when the room for them changes: a window resize, or a button coming or going
    let stockWidth = 0;
    if (window.ResizeObserver) {
      new ResizeObserver(([entry]) => {
        if (entry.contentRect.width !== stockWidth) { stockWidth = entry.contentRect.width; this._fitChips(); }
      }).observe(this.stock);
    } else window.addEventListener('resize', () => this._fitChips());
    this.waitingBtn = $('waiting');
    // a name tip for the pictures in the stock bar: on hover with a mouse, on tap with a finger
    this.stockTip = document.createElement('div');
    this.stockTip.id = 'tip';
    this.stockTip.hidden = true;
    document.body.appendChild(this.stockTip);
    const showTip = (e, autoHide) => {
      const el = e.target.closest && e.target.closest('[data-tip]');
      if (!el || !this.stock.contains(el)) return;
      const r = el.getBoundingClientRect();
      this.stockTip.textContent = el.dataset.tip;
      this.stockTip.hidden = false;
      this.stockTip.style.left = `${Math.max(4, Math.min(innerWidth - this.stockTip.offsetWidth - 4, r.left + r.width / 2 - this.stockTip.offsetWidth / 2))}px`;
      this.stockTip.style.top = `${r.bottom + 6}px`;
      clearTimeout(this.tipTimer);
      if (autoHide) this.tipTimer = setTimeout(() => { this.stockTip.hidden = true; }, 2200);
    };
    this.stock.addEventListener('mouseover', (e) => showTip(e, false));
    this.stock.addEventListener('mouseout', () => { this.stockTip.hidden = true; });
    this.stock.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-good]');
      if (!chip) { showTip(e, true); return; }
      this.stockTip.hidden = true;
      if (chip.parentNode === this.shortChips) this.showShort(chip.dataset.good);
      else this.showGoods(true, chip.dataset.good);
    });
    this._bindGoods();
    // one toggle per group of goods, for the Storage building that is selected
    const filter = $('storefilter');
    for (const [name] of STORE_GROUPS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.group = name;
      btn.addEventListener('click', () => {
        const sel = this.selected;
        if (sel) this.onCommand({ type: 'storefilter', id: sel.id, group: name, on: btn.classList.contains('off') });
      });
      filter.appendChild(btn);
    }
    this.waitingIds = [];
    this.waitingNext = 0;
    this.waitingBtn.addEventListener('click', () => this.cycleWaiting());
    this.info = $('info');
    this.helpBox = $('helpcall'); // co-op: "send help to your ally?"
    this.helpTick = -1;
    $('helpsend').addEventListener('click', () => { this.onCommand({ type: 'help' }); this.helpBox.hidden = true; });
    $('helpno').addEventListener('click', () => { this.helpTick = this.world?.helpCall?.tick ?? -1; this.helpBox.hidden = true; });
    this.buttons = {};

    const build = $('build');
    this.tip = $('tooltip');
    this.tipOwner = null;
    build.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('resize', () => this.hideTip());
    window.addEventListener('blur', () => this.hideTip());
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.hideTip(); });
    const grouped = GROUPS.flatMap(([, ids]) => ids);
    const other = Object.keys(BUILDINGS).filter((id) => BUILDINGS[id].placeable !== false && !grouped.includes(id));
    // one tab per group, and only the open group's buildings on show
    const tabs = build.appendChild(document.createElement('div'));
    tabs.className = 'tabs';
    this.tabs = [];
    for (const [title, ids] of [...GROUPS, ['Other', other]]) {
      if (ids.length === 0) continue;
      const tab = tabs.appendChild(document.createElement('button'));
      tab.type = 'button';
      tab.className = 'tab';
      tab.textContent = title;
      const group = document.createElement('div');
      group.className = 'group';
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', title);
      for (const typeId of ids) {
        const def = BUILDINGS[typeId];
        this.buttons[typeId] = this._modeButton(group, typeId, def.name, costText(def));
      }
      tab.addEventListener('click', () => this.openTab(group.hidden ? title : ''));
      this.tabs.push({ title, tab, group });
      build.appendChild(group);
    }
    this.buttons.demolish = this._modeButton(tabs, 'demolish', 'Demolish', `${mouse() ? 'click' : 'tap'} a building twice`);
    this.buttons.demolish.appendChild(document.createElement('span')).textContent = 'Demolish';
    let open = null;
    try { open = localStorage.getItem(TAB_KEY); } catch (e) { /* storage unavailable */ }
    this.openTab(open === null ? this.tabs[0].title : open);
    this.guide = new Guide(this);
    this.guideCell = -1;
    this._bindAlerts();
    this._bindOverview();
    this.research = new ResearchPanel($('research'), (c) => this.onCommand(c), () => { this.showGoods(false); this.showOverview(false); this.help.close(); });
    this.help = new Help($('help'), {
      onShowBuilding,
      onOpen: () => { this.showGoods(false); this.showOverview(false); this.research.show(false); this.help.update(this.world, this.me, this); },
      onClose: () => {},
    });
    $('pause').addEventListener('click', () => this.togglePause());
    $('speed').addEventListener('click', () => this.setSpeed((this.speedIndex + 1) % SPEEDS.length));
    $('newgame').addEventListener('click', () => onNewGame());
  }

  toggleHelp() {
    this.help.toggle();
    if (this.help.isOpen) this.help.update(this.world, this.me, this);
  }

  _showPause() {
    const text = this.paused ? 'Resume (Space)' : 'Pause (Space)';
    $('pause').innerHTML = this.paused ? UI_ICONS.play : UI_ICONS.pause;
    $('pause').title = text;
    $('pause').setAttribute('aria-label', text);
  }

  togglePause() {
    this.paused = !this.paused;
    this._showPause();
    $('pause').classList.toggle('on', this.paused);
    this.onSpeed(this.paused ? 0 : SPEEDS[this.speedIndex]);
  }

  setSpeed(index) {
    this.speedIndex = Math.max(0, Math.min(SPEEDS.length - 1, index));
    $('speed').textContent = `${SPEEDS[this.speedIndex]}x`;
    if (this.paused) this.togglePause();
    else this.onSpeed(SPEEDS[this.speedIndex]);
  }

  /** Shows one group of buildings, or none for '', and remembers which. */
  openTab(title) {
    this.hideTip();
    for (const t of this.tabs) {
      const open = t.title === title;
      t.group.hidden = !open;
      t.tab.classList.toggle('open', open);
      t.tab.setAttribute('aria-expanded', String(open));
      // a building you can no longer see should not stay picked
      if (!open && this.mode && this.buttons[this.mode] && t.group.contains(this.buttons[this.mode])) this.setMode('');
    }
    try { localStorage.setItem(TAB_KEY, title); } catch (e) { /* storage unavailable */ }
  }

  /** How many of each building you have, sites included, in the corner of its button. */
  _updateCounts() {
    const counts = {};
    for (const b of this.world.buildings) {
      if (b.player === this.me && !b.demolished && !b.razed) counts[b.typeId] = (counts[b.typeId] || 0) + 1;
    }
    for (const typeId in this.buttons) {
      if (typeId === 'demolish') continue;
      const btn = this.buttons[typeId];
      const n = counts[typeId] || 0;
      // greyed, but still placeable: a site waits for its materials
      const short = this.shortOf(typeId).length > 0;
      const locked = lockedText(this.world, this.me, typeId);
      if (btn.dataset.count === String(n) && btn.classList.contains('short') === short && btn.dataset.locked === locked) continue; // nothing to redraw
      btn.dataset.count = n;
      btn.dataset.locked = locked;
      btn.classList.toggle('short', short);
      btn.classList.toggle('locked', !!locked);
      btn.setAttribute('aria-label', `${btn.dataset.label}${n ? `, you have ${n}` : ''}${locked ? `, ${locked.toLowerCase()}` : short ? ', not enough materials yet' : ''}`);
    }
  }

  /** The goods you don't yet have enough of in store to build this. */
  shortOf(typeId) {
    return Object.entries(BUILDINGS[typeId].cost).filter(([g, n]) => this.world.stored(g, this.me) < n).map(([g]) => g);
  }

  /** A building's cost as pictures and counts, against what you have. */
  costHtml(typeId) {
    const short = this.shortOf(typeId);
    const locked = lockedText(this.world, this.me, typeId);
    return (locked ? `<span class="cost short">${locked}</span>` : '') + Object.entries(BUILDINGS[typeId].cost).map(([g, n]) => `<span class="cost${short.includes(g) ? ' short' : ''}">`
      + `<img src="${goodIcon(g)}" alt="">${n} ${goodName(g).toLowerCase()} <em>(have ${this.world.stored(g, this.me)})</em></span>`).join('');
  }

  /** An icon button. Its name and note show on hover, keyboard focus, or a long press. */
  _modeButton(bar, mode, name, note) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.mode = mode;
    btn.dataset.label = `${name}, ${note}`;
    btn.setAttribute('aria-label', btn.dataset.label);
    btn.setAttribute('aria-pressed', 'false');
    btn.appendChild(buildIcon(mode));
    // what it makes, in the corner of the card
    const def = BUILDINGS[mode];
    if (def && (def.output || def.kind === 'plant')) {
      const makes = btn.appendChild(document.createElement('img'));
      makes.className = 'makes';
      makes.alt = '';
      makes.src = def.kind === 'plant' ? pictureIcon('tree') : goodIcon(def.output);
    }
    if (mode !== 'demolish') {
      const lbl = document.createElement('span');
      lbl.className = 'lbl';
      lbl.textContent = name;
      btn.appendChild(lbl);
    }

    let timer = 0;
    let held = false;
    let touch = false;
    const show = () => this.showTip(btn, name, +btn.dataset.count ? `${note} · you have ${btn.dataset.count}` : note);
    const release = () => {
      clearTimeout(timer);
      if (held) this.hideTip(btn);
    };
    btn.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') show(); });
    btn.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') this.hideTip(btn); });
    btn.addEventListener('pointerdown', (e) => {
      held = false;
      touch = e.pointerType !== 'mouse';
      clearTimeout(timer);
      clearTimeout(this.tapTipTimer);
      if (!touch) return;
      this.hideTip();
      timer = setTimeout(() => { held = true; show(); }, HOLD_MS);
    });
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('focus', () => { if (btn.matches(':focus-visible')) show(); });
    btn.addEventListener('blur', () => this.hideTip(btn));
    btn.addEventListener('click', (e) => {
      // The click that ends a long press only closes the tooltip. (detail is 0 for keyboard clicks.)
      const wasHold = held && e.detail !== 0;
      held = false;
      if (wasHold) return;
      this.setMode(this.mode === mode ? '' : mode);
      // a finger can't hover, so a tap shows the cost for a moment
      if (!touch || e.detail === 0) return;
      if (this.mode !== mode) { this.hideTip(btn); return; }
      show();
      this.tapTipTimer = setTimeout(() => this.hideTip(btn), TAP_TIP_MS);
    });
    bar.appendChild(btn);
    return btn;
  }

  /** Puts the tooltip above its button, pushed inwards where it would leave the screen. */
  showTip(btn, name, note) {
    const tip = this.tip;
    this.tipOwner = btn;
    tip.firstElementChild.textContent = name;
    if (this.world && BUILDINGS[btn.dataset.mode]) {
      const role = roleSummary(btn.dataset.mode);
      const place = placeNote(btn.dataset.mode);
      const count = +btn.dataset.count ? ` · have ${btn.dataset.count}` : '';
      const summary = role || count ? `<span class="summary">${role}${count}</span>` : '';
      const where = place ? `<span class="summary place">${place}</span>` : '';
      tip.lastElementChild.innerHTML = `${summary}${where}${this.costHtml(btn.dataset.mode)}`;
    } else tip.lastElementChild.textContent = note;
    tip.hidden = false;
    tip.style.left = '0px'; // measure at full width, not squeezed against the edge it was last at
    tip.style.top = '0px';
    const b = btn.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    const wide = document.documentElement.clientWidth;
    const left = Math.max(6, Math.min(wide - t.width - 6, b.left + b.width / 2 - t.width / 2));
    tip.style.left = `${left}px`;
    tip.style.top = `${Math.max(6, b.top - t.height - 8)}px`;
  }

  /** Hides the tooltip; with a button given, only if the tooltip is that button's. */
  hideTip(btn) {
    if (btn && btn !== this.tipOwner) return;
    this.tipOwner = null;
    this.tip.hidden = true;
  }

  setMode(typeId) {
    // a building still waiting on research says so, and shows the tree
    const locked = typeId && BUILDINGS[typeId] ? lockedText(this.world, this.me, typeId) : '';
    if (locked) {
      this.showMessage(locked);
      this.hideTip();
      this.showOverview(false);
      this.research.show(true);
      typeId = '';
    }
    this.mode = typeId;
    this.disarm();
    for (const id in this.buttons) {
      this.buttons[id].classList.toggle('on', id === typeId);
      this.buttons[id].setAttribute('aria-pressed', String(id === typeId));
    }
    if (typeId) this.selected = null;
    this.refreshLeft = 0;
    this.onBuildMode(typeId);
  }

  /** The player at this screen. */
  get me() { return this.world.viewer; }

  /** Playing a friend, the clock is shared: no pausing or speeding up. */
  setMatch(on) {
    $('pause').hidden = on;
    $('speed').hidden = on;
    this.paused = false;
    this.speedIndex = 0;
    this._showPause();
    $('pause').classList.remove('on');
    $('speed').textContent = '1x';
    this.onSpeed(1);
  }

  select(b) {
    if (b !== this.selected) this.disarm();
    this.selected = b;
    this.refreshLeft = 0;
  }

  /** The first tap on a building arms it; a second within a few seconds demolishes it. */
  tapDemolish(b) {
    const err = b ? canDemolish(this.world, b.id, this.me) : '';
    if (!b || err) {
      this.disarm();
      if (err) this.showMessage(err);
      return;
    }
    if (this.armed && this.armed.id === b.id) {
      this.onCommand({ type: 'demolish', id: b.id });
      this.disarm();
      return;
    }
    this.armed = { id: b.id, left: CONFIRM_SECONDS };
    this.marked = new Set([b.id, ...doomedBy(this.world, b.id).map((d) => d.id)]);
    this.refreshLeft = 0;
  }

  disarm() {
    this.armed = null;
    this.marked = new Set();
    this.refreshLeft = 0;
  }

  /** The warning shown while a demolition waits for its second tap. */
  confirmText() {
    const others = this.marked.size - 1;
    return others > 0 ? `Confirm: also destroys ${others} building${others > 1 ? 's' : ''}` : 'Confirm demolish?';
  }

  /** How many of this troop would go if Send were pressed now. */
  chosen(troop) {
    return Math.min(this.wanted[troop], cnt(this.world.hq(this.me).stockOut, troop));
  }

  stepArmy(troop, step) {
    this.wanted[troop] = step === 'all' ? ALL_OF_THEM : Math.max(0, this.chosen(troop) + Number(step));
    this.refreshLeft = 0;
    this._updateActions();
  }

  /** How many boats a sea attack would send: as many as there are boats and archers, up to what one raid takes. */
  seaCrew() {
    const hq = this.world.hq(this.me).stockOut;
    return Math.min(cnt(hq, 'boat'), cnt(hq, 'archer'), BOATS_PER_RAID);
  }

  sendSelected() {
    if (this.selected) this.onCommand({ type: 'attack', target: this.selected.id, soldiers: this.chosen('soldier'), archers: this.chosen('archer') });
  }

  /** Shows the right action buttons for the selected building. The buttons stay in the page, so taps are never lost to a rebuild. */
  _updateActions() {
    if (this.selected && this.selected.razed) this.selected = null;
    const b = this.selected;
    const w = this.world;
    const me = this.me;
    let kind = '';
    if (b && !w.result && !w.out[me] && b.constructed && w.foes(b.player, me)) kind = 'attack';
    else if (b && b.player === me && troopOf(b.def) && b.claimed) kind = 'reinforce';
    const removable = !!b && !w.result && b.player === me && b.id !== w.hqIds[me];
    const stocking = !!b && b.player === me && b.isStorage && b.constructed && b.id !== w.hqIds[me];
    $('storefilter').hidden = !stocking;
    if (stocking) {
      for (const btn of $('storefilter').children) {
        const goods = STORE_GROUPS.find(([name]) => name === btn.dataset.group)[1];
        const on = !goods.some((g) => b.refuses[g]);
        btn.classList.toggle('off', !on);
        btn.textContent = `${btn.dataset.group}: ${on ? 'stores' : 'refused'}`;
      }
    }
    const mineNow = !!b && !w.result && b.player === me && !b.demolished && b.id !== w.hqIds[me];
    const pausable = mineNow && b.constructed && !!b.def.worker && !troopOf(b.def) && b.kind !== 'watch';
    const same = mineNow ? w.buildings.filter((x) => x.player === me && x.typeId === b.typeId && !x.demolished && !x.razed) : [];
    $('nextsamebtn').hidden = same.length < 2;
    if (same.length >= 2) $('nextsamebtn').textContent = `Next (${same.indexOf(b) + 1}/${same.length}) \u25b8`;
    $('star').hidden = !mineNow;
    $('star').textContent = mineNow && b.starred ? '\u2605 Priority' : '\u2606 Priority';
    $('star').classList.toggle('on', mineNow && !!b.starred);
    $('pausebtn').hidden = !pausable;
    $('pausebtn').textContent = pausable && b.paused ? 'Resume' : 'Pause';
    const next = mineNow && b.constructed ? nextUpgrade(b) : null;
    $('upgradebtn').hidden = !next;
    if (next) {
      $('upgradebtn').innerHTML = `\u2191 Lv ${b.level + 1} ${costPics(next, goodsInStore(w, me))}`;
      $('upgradebtn').title = `Upgrade to level ${b.level + 1} (${costText({ cost: next })})`;
      $('upgradebtn').disabled = !!canUpgrade(w, b.id, me);
    }
    const groupUps = mineNow && UPGRADES[b.typeId] && b.typeId !== 'library'
      ? w.buildings.filter((x) => x.player === me && x.typeId === b.typeId && x.constructed && !x.demolished && !x.razed && nextUpgrade(x) !== null)
        .sort((x, y) => x.level - y.level || x.id - y.id)
      : [];
    $('upgradeallbtn').hidden = groupUps.length < 2;
    if (groupUps.length >= 2) {
      const stock = {};
      for (const s of [w.hq(me), ...w.stores(me)]) {
        for (const [g, n] of Object.entries(s.stockOut)) if (n > 0) stock[g] = (stock[g] || 0) + n;
      }
      const have0 = { ...stock };
      const totalCost = {};
      const affordCost = {};
      let canAfford = 0;
      for (const x of groupUps) {
        const c = nextUpgrade(x);
        for (const [g, n] of Object.entries(c)) totalCost[g] = (totalCost[g] || 0) + n;
        if (Object.entries(c).every(([g, n]) => (stock[g] || 0) >= n)) {
          for (const [g, n] of Object.entries(c)) {
            stock[g] -= n;
            affordCost[g] = (affordCost[g] || 0) + n;
          }
          canAfford++;
        }
      }
      const partial = canAfford > 0 && canAfford < groupUps.length;
      $('upgradeallbtn').innerHTML = partial
        ? `\u2191 All ${canAfford}/${groupUps.length} ${costPics(affordCost)}`
        : `\u2191 All ${groupUps.length} ${costPics(totalCost, have0)}`;
      $('upgradeallbtn').title = partial
        ? `Upgrade ${canAfford} of ${groupUps.length} ${b.name}s (${costText({ cost: affordCost })})`
        : `Upgrade all ${groupUps.length} ${b.name}s (${costText({ cost: totalCost })})`;
      $('upgradeallbtn').disabled = canAfford === 0;
    }
    // boats: fish from your finished shipyard, or sail archers against an enemy building
    const boats = cnt(w.hq(me).stockOut, 'boat');
    const yards = w.buildings.some((y) => y.typeId === 'shipyard' && y.player === me && y.constructed && !y.demolished);
    const fishing = mineNow && b.typeId === 'shipyard' && b.constructed;
    $('fishboat').hidden = !fishing;
    if (fishing) {
      $('fishboat').textContent = `Go fishing \u00b7 ${boats} ready${w.fleet.some((f) => f.player === me) ? `, ${w.fleet.filter((f) => f.player === me).length} out` : ''}`;
      $('fishboat').disabled = boats === 0;
    }
    const bySea = kind === 'attack' && yards;
    $('seasend').hidden = !bySea;
    if (bySea) {
      const crew = this.seaCrew();
      $('seasend').textContent = crew ? `Sail \u00b7 ${crew} boat${crew > 1 ? 's' : ''}` : 'Sail (needs a boat + archer)';
      $('seasend').disabled = crew === 0;
    }
    const isHq = !!b && !w.result && b.player === me && b.id === w.hqIds[me];
    this.actions.hidden = kind === '' && !removable && !stocking && !mineNow && !isHq;
    $('posturebtn').hidden = !isHq;
    if (isHq) {
      const border = w.posture?.[me] !== 'threat';
      $('posturebtn').textContent = border ? 'Auto-fill towers: On' : 'Auto-fill towers: Off';
      $('posturebtn').classList.toggle('on', border);
    }
    const button = $('demolish');
    button.hidden = !removable;
    const armed = removable && !!this.armed && this.armed.id === b.id;
    button.textContent = armed ? this.confirmText() : 'Demolish';
    button.classList.toggle('armed', armed);
    {
      this.shownActions = kind;
      $('send').hidden = kind !== 'attack';
      $('army').hidden = kind !== 'attack';
      $('addsoldier').hidden = kind !== 'reinforce';
      $('recallbtn').hidden = kind !== 'reinforce';
    }
    if (kind === 'attack') {
      let total = 0;
      const stock = w.hq(me).stockOut;
      const chosen = {};
      for (const row of $('army').querySelectorAll('.troop')) {
        const { troop } = row.dataset;
        const have = cnt(stock, troop);
        const n = this.chosen(troop);
        chosen[troop] = n;
        total += n;
        row.hidden = troop === 'archer' && have === 0; // no archers to choose from: no row
        row.querySelector('.count').textContent = `${n} / ${have}`;
      }
      const horses = spareHorses(w, me);
      $('horses').textContent = horses
        ? `${horses} spare horse${horses > 1 ? 's' : ''}: ${Math.min(horses, total)} of ${total} will ride`
        : 'No spare horses: everyone walks';
      $('armytitle').textContent = `Attack the ${b.name}`;
      const defenders = w.enemyDefenders(b);
      $('armydef').textContent = defenders ? `${defenders} defender${defenders > 1 ? 's' : ''}` : 'undefended';
      // a rough forecast: the hit points you send (a horse adds some to a soldier first, then an archer) against theirs
      let ride = horses;
      let power = 0;
      for (const role of ['soldier', 'archer']) {
        const each = (role === 'soldier' ? ATTACKER_HP : ARCHER_HP) + veteranHp(w, me, role);
        const mounted = Math.min(ride, chosen[role] || 0);
        ride -= mounted;
        power += (chosen[role] || 0) * each + mounted * MOUNT_HP[role];
      }
      const theirs = b.garrison.reduce((n, hp) => n + hp, 0);
      const odds = $('odds');
      let level = '';
      if (total === 0) odds.textContent = 'Choose who to send.';
      else if (b.kind !== 'military' && !w.hqIds.includes(b.id) && theirs === 0) { odds.textContent = 'Nobody defends it.'; level = 'good'; }
      else if (power >= theirs * 1.6) { odds.textContent = 'Good odds: you should win.'; level = 'good'; }
      else if (power >= theirs) { odds.textContent = 'An even fight. Send more to be safe.'; level = 'even'; }
      else { odds.textContent = 'Risky: you will probably lose. Send more.'; level = 'bad'; }
      odds.className = level;
      $('send').textContent = total ? `Send ${total} to attack` : 'Send';
      $('send').disabled = total === 0;
    }
    if (kind === 'reinforce') {
      $('addsoldier').textContent = `Add ${troopOf(b.def)} (${b.garrison.length + awayFrom(w, b)}/${b.capacity})`;
      $('recallbtn').disabled = b.garrison.length <= 1;
      $('recallbtn').textContent = b.garrison.length > 1 ? `Recall extras (${b.garrison.length - 1})` : 'Recall extras';
    }
  }

  showMessage(text) {
    const attack = /marching on|under attack|is attacking/i.test(text);
    const target = this.world ? this.alertTarget(text) || this.fallbackTarget(text) : null;
    this.alerts.add(text, { target, attack });
    this._renderAlerts();
  }

  /** Where to go when nothing has just changed: your newest building of the kind named, or one waiting for the good named. */
  fallbackTarget(text) {
    if (/festival|research|friend|catching up/i.test(text)) return null;
    const words = text.toLowerCase();
    const has = (name) => new RegExp(`\\b${name.toLowerCase().replace(/s$/, '')}s?\\b`).test(words);
    const mine = this.world.buildings.filter((b) => b.player === this.me && !b.demolished && !b.razed);
    const named = mine.filter((b) => has(b.name));
    if (named.length) return named.sort((a, b) => b.name.length - a.name.length || b.id - a.id)[0];
    const good = Object.keys(GOODS).find((g) => has(goodName(g)));
    return (good && mine.find((b) => this.missingGoods(b).includes(good))) || null;
  }

  _bindAlerts() {
    this.alertBox = $('alerts');
    this.alerts = new AlertList();
    this.alertBox.addEventListener('click', (e) => {
      const pill = e.target.closest('.alert');
      const a = pill && this.alerts.items[[...this.alertBox.children].indexOf(pill)];
      if (!a) return;
      if (e.target.closest('.x')) this.alerts.dismiss(a);
      else if (a.stuck) {
        const b = this.world.buildings[a.ids[a.next++ % a.ids.length]];
        if (b && !b.demolished) this.onShowBuilding(b);
      } else {
        if (a.target) this.onShowBuilding(a.target);
        if (!a.attack) this.alerts.dismiss(a);
      }
      this._renderAlerts();
    });
  }

  _renderAlerts() {
    const html = this.alerts.items.map((a) => `<div class="alert${a.attack ? ' attack' : ''}${a.stuck ? ' stuck' : ''}">`
      + `<button type="button" class="go"><b aria-hidden="true">${a.attack ? '\u2694' : a.stuck ? '\u23f3' : '\u2139'}</b><span>${a.text}</span>${a.target || a.stuck || a.attack ? '<i aria-hidden="true">\u203a</i>' : ''}</button>`
      + '<button type="button" class="x" aria-label="Dismiss">\u00d7</button></div>').join('');
    if (html !== this.alertsHtml) { this.alertsHtml = html; this.alertBox.innerHTML = html; }
  }

  /**
   * The building an alert is about, or null. The messages are plain text, so this
   * reads the name in them and looks for what has just happened to such a building.
   */
  alertTarget(text) {
    const w = this.world;
    const me = this.me;
    const foes = w.buildings.filter((b) => !b.demolished && b.player && w.foes(b.player, me));
    if (text.includes('pushed its border')) return foes.filter((b) => b.kind === 'military').pop() || null;
    if (text.includes('fortifying')) return w.hq(w.aiPlayers.find((p) => w.foes(p, me)) || 2);
    if (text.includes('spare tool')) return w.hq(me);
    if (text.includes('marching on')) {
      const army = w.settlers.filter((s) => !s.retired && (s.state === S.ATTACKING || s.state === S.SHOOTING) && w.foes(s.player, me));
      const at = army.map((s) => w.buildings[s.target]).filter((b) => b && !b.demolished && text.includes(b.name));
      return at.pop() || null;
    }
    const named = w.buildings.filter((b) => text.includes(b.name));
    const changed = named.filter((b) => this.seen.has(b.id) && this.seen.get(b.id) !== this._state(b));
    return changed.pop() || null;
  }

  /** What an alert can be about: whose it is, and whether it is built, manned or gone. */
  _state(b) { return `${b.player} ${!!b.constructed} ${!!b.claimed} ${!!b.workerInside && b.workerId >= 0} ${!!b.demolished}`; }

  _remember() {
    if (this.seenWorld !== this.world) { this.seenWorld = this.world; this.seen = new Map(); }
    for (const b of this.world.buildings) this.seen.set(b.id, this._state(b));
  }

  // --- Goods & workers ----------------------------------------------------------

  _bindOverview() {
    this.overview = $('overview');
    this.overviewNext = {};
    $('overviewbtn').addEventListener('click', () => this.showOverview(this.overview.hidden));
    $('overviewclose').addEventListener('click', () => this.showOverview(false));
    // each tap on a row goes to the next building of that kind
    $('overviewbody').addEventListener('click', (e) => {
      const upBtn = e.target.closest('[data-upgrade-type]');
      if (upBtn && !upBtn.disabled) {
        this.onCommand({ type: 'upgradeGroup', building: upBtn.dataset.upgradeType });
        this.refreshLeft = 0;
        return;
      }
      const row = e.target.closest('[data-type]');
      if (!row) return;
      const type = row.dataset.type;
      const list = this.world.buildings.filter((b) => b.player === this.me && b.typeId === type && !b.demolished && !b.razed);
      if (!list.length) return;
      this.overviewNext[type] = (this.overviewNext[type] || 0) % list.length;
      const b = list[this.overviewNext[type]++];
      this.showOverview(false);
      this.onShowBuilding(b);
    });
  }

  showOverview(open) {
    if (open) { this.help.close(); this.research.show(false); this.showGoods(false); }
    this.overview.hidden = !open;
    $('overviewbtn').classList.toggle('on', open);
    this.overviewHtml = '';
    this.refreshLeft = 0;
  }

  /** What is in store against what building sites still need, and how the workers are doing. */
  overviewContent() {
    const w = this.world;
    const me = this.me;
    const mine = w.buildings.filter((b) => b.player === me && !b.demolished && !b.razed);
    const needed = {};
    for (const b of mine) {
      if (b.constructed) continue;
      for (const [g, n] of Object.entries(b.cost)) needed[g] = (needed[g] || 0) + Math.max(0, n - cnt(b.delivered, g));
    }
    const goods = Object.keys(GOODS)
      .filter((g) => needed[g] || w.stored(g, me) > 0 || (w.statsOf(me)[g] || 0) > 0)
      .map((g) => `<tr${needed[g] > w.stored(g, me) ? ' class="short"' : ''}><th><img src="${goodIcon(g)}" alt="">${goodName(g)}</th>`
        + `<td>${w.stored(g, me)}</td><td>${needed[g] || ''}</td><td>${w.statsOf(me)[g] || ''}</td></tr>`).join('');
    const stock = {};
    for (const s of [w.hq(me), ...w.stores(me)]) {
      for (const g of Object.keys(s.stockOut)) {
        const avail = s.availableOut(g);
        if (avail > 0) stock[g] = (stock[g] || 0) + avail;
      }
    }
    const kinds = new Map();
    for (const b of mine) {
      if (w.isHq(b)) continue;
      const k = kinds.get(b.typeId) || { name: b.name, total: 0, built: 0, sites: 0, waiting: 0, upList: [], minLv: Infinity, maxLv: 0 };
      k.total++;
      if (!b.constructed) k.sites++;
      else {
        k.built++;
        k.minLv = Math.min(k.minLv, b.level);
        k.maxLv = Math.max(k.maxLv, b.level);
        if (this.waitingKind(b)) k.waiting++;
        if (nextUpgrade(b)) k.upList.push(b);
      }
      kinds.set(b.typeId, k);
    }
    const prod = {};
    const cons = {};
    for (const b of mine) {
      if (!b.constructed || b.paused) continue;
      const bProd = new Set();
      const bCons = new Set();
      for (const r of recipesOf(b.def)) {
        if (r.output) bProd.add(r.output);
        for (const g in r.input) bCons.add(g);
      }
      for (const g of bProd) prod[g] = (prod[g] || 0) + 1;
      for (const g of bCons) cons[g] = (cons[g] || 0) + 1;
    }
    const chains = ['log', 'grain', 'flour', 'milk', 'ore', 'copper', 'coal', 'olive', 'olive_oil', 'iron', 'copper_ingot', 'gold', 'pig', 'cow', 'goat', 'chicken', 'egg', 'cheese', 'butter', 'meat', 'honey', 'herbs', 'spices', 'salt']
      .filter((g) => prod[g] || cons[g])
      .filter((g) => cons[g] > 0)
      .map((g) => {
        const p = prod[g] || 0;
        const c = cons[g] || 0;
        return `<span class="chain${p < c ? ' short' : ''}" title="${goodName(g)}: ${p} producer${p === 1 ? '' : 's'} vs ${c} consumer${c === 1 ? '' : 's'}">`
          + `<img src="${goodIcon(g)}" alt="${goodName(g)}">${p}\u2192${c}</span>`;
      }).join('');
    const rows = [...kinds].map(([type, k]) => {
      const notes = [k.sites ? `${k.sites} being built` : '', k.waiting ? `<em>${k.waiting} waiting</em>` : ''].filter(Boolean).join(', ');
      const lvBadge = UPGRADES[type] && k.built > 0
        ? (k.upList.length === 0 ? 'Max' : k.minLv === k.maxLv ? `Lv ${k.minLv}` : `Lv ${k.minLv}\u2013${k.maxLv}`)
        : '';
      let upBtn = '';
      if (k.upList.length > 0 && !(type === 'library' && k.upList.length > 1)) {
        const sorted = [...k.upList].sort((x, y) => x.level - y.level || x.id - y.id);
        const left = { ...stock };
        const totalCost = {};
        const affordCost = {};
        let canAfford = 0;
        for (const x of sorted) {
          const c = nextUpgrade(x);
          for (const [g, n] of Object.entries(c)) totalCost[g] = (totalCost[g] || 0) + n;
          if (Object.entries(c).every(([g, n]) => (left[g] || 0) >= n)) {
            for (const [g, n] of Object.entries(c)) {
              left[g] -= n;
              affordCost[g] = (affordCost[g] || 0) + n;
            }
            canAfford++;
          }
        }
        const partial = canAfford > 0 && canAfford < sorted.length;
        const label = sorted.length === 1
          ? `\u2191 Lv ${sorted[0].level + 1} ${costPics(totalCost, stock)}`
          : partial
            ? `\u2191 ${canAfford}/${sorted.length} ${costPics(affordCost)}`
            : `\u2191 ${sorted.length}\u00d7 ${costPics(totalCost, stock)}`;
        const tip = sorted.length === 1
          ? `Upgrade to level ${sorted[0].level + 1} (${costText({ cost: totalCost })})`
          : partial
            ? `Upgrade ${canAfford} of ${sorted.length} (${costText({ cost: affordCost })})`
            : `Upgrade all ${sorted.length} (${costText({ cost: totalCost })})`;
        upBtn = `<button type="button" class="kind-up" data-upgrade-type="${type}" title="${tip}"${canAfford ? '' : ' disabled'}>${label}</button>`;
      }
      return `<div class="kind-row"><button type="button" class="kind-jump" data-type="${type}"><b>${k.name} \u00d7${k.total}${lvBadge ? ` <small class="lv">${lvBadge}</small>` : ''}</b><span>${notes || 'all well'}</span></button>${upBtn}</div>`;
    }).join('');
    const inTowers = w.buildings.reduce((n, b) => n + (b.player === me && !b.demolished && !b.razed && b.claimed && troopOf(b.def) === 'soldier' ? b.garrison.length : 0), 0);
    const onGround = cnt(w.hq(me).stockOut, 'soldier') + w.settlers.filter((s) => !s.retired && s.player === me && s.role === 'soldier').length;
    return `<p>Settlers ${w.population(me)}/${w.maxSettlers(me)} \u00b7 ${w.idleCarriers(me).length} free carriers \u00b7 ${onGround} soldiers on ground, ${inTowers} in towers</p>`
      + `<table><thead><tr><th>Goods</th><td>Stored</td><td>Sites need</td><td>Made</td></tr></thead><tbody>${goods}</tbody></table>`
      + (chains ? `<div class="chains">${chains}</div>` : '')
      + `<div class="kinds">${rows || 'No buildings yet.'}</div>`;
  }

  /** The Festival button: its cost when you could hold one, the time left while it is on, or why not. */
  _festivalButton(w) {
    const btn = $('festival');
    const left = festivalLeft(w, this.me);
    const err = canFestival(w, this.me);
    const sec = Math.ceil(left / TICKS_PER_SECOND);
    const text = left > 0 ? `Festival +20% \u00b7 ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : 'Festival';
    if (btn.textContent !== text) btn.textContent = text;
    btn.classList.toggle('on', left > 0);
    btn.classList.toggle('dim', left === 0 && !!err);
    const cost = Object.entries(FESTIVAL_COST).map(([g, n]) => `${n} ${goodName(g).toLowerCase()}`).join(' and ');
    const minutes = Math.round(festivalLength(w, this.me) / TICKS_PER_SECOND / 6) / 10;
    const tip = `Hold a festival for ${cost}: everyone works 20% faster for ${minutes} minutes (30 seconds more for each decoration).`;
    const title = left > 0 ? 'Festival active: everyone works 20% faster' : err ? `${tip} ${err}.` : tip;
    if (btn.title !== title) btn.title = title;
  }

  /** The goal chip under the top bar: its picture and how far along; tap it for the sentence. */
  _questChip(w) {
    const el = $('quest');
    const q = currentQuest(w, this.me);
    el.hidden = !q;
    if (!q) return;
    const progress = q.need > 1 ? `${Math.floor(q.have)}/${q.need}` : '';
    const sentence = `Goal ${q.index + 1}/${q.count}: ${q.text}${progress ? ` (${progress})` : ''}`;
    if (this.questIndex !== q.index) {
      this.questIndex = q.index;
      this.questLeft = 0;
      el.replaceChildren(goalPicture(q.text), document.createElement('span'));
    }
    const text = this.questLeft > 0 ? sentence : progress || `${q.index + 1}/${q.count}`;
    const span = el.lastElementChild;
    if (span.textContent !== text) span.textContent = text;
    const title = `${sentence}. Reward: ${rewardText(q.reward)}.`;
    if (el.title !== title) { el.title = title; el.setAttribute('aria-label', sentence); }
  }

  update(dt) {
    const w = this.world;
    this._festivalButton(w);
    this._questChip(w);
    const call = openHelpCall(w, this.me);
    this.helpBox.hidden = !call || call.tick === this.helpTick;
    while (w.messages.length > 0) this.showMessage(w.messages.shift());
    if (this.questLeft > 0) this.questLeft -= dt;
    const attackOn = this.alerts.items.some((a) => a.attack)
      && w.settlers.some((t) => !t.retired && (t.state === S.ATTACKING || t.state === S.SHOOTING) && w.foes(t.player, this.me));
    this.alerts.tick(dt, attackOn);
    this._renderAlerts();
    // the game is over; or, playing with an ally, your town has fallen and you watch them
    const ending = w.result || (w.out[this.me] ? 'out' : '');
    if (ending && this.resultShown !== ending) {
      this.resultShown = ending;
      const el = $('result');
      // `result` is told from player 1's side, and an ally is on player 1's
      const won = didWin(w, this.me);
      if (!w.result && w.party) el.textContent = 'Your town has fallen. Watch the others fight on.';
      else if (!w.result) el.textContent = 'Your headquarters has fallen. Watch your ally fight on.';
      else if (w.resultReason === 'monument') el.textContent = won ? 'Victory! A Monument stands finished: your people will be remembered.' : 'Defeat. Your rivals finished their Monument first.';
      else if (w.resultReason === 'population') el.textContent = won ? 'Victory! Your town has grown to 200 settlers.' : 'Defeat. Your rivals grew a town of 200 settlers.';
      else if (w.party) el.textContent = won ? (w.allyOf(this.me) ? 'Victory! Your team is the last one standing.' : 'Victory! Your town is the last one standing.') : 'Defeat. Another side is the last one standing.';
      else if (w.coop) el.textContent = won ? 'Victory! You and your ally captured the enemy stronghold.' : 'Defeat. Both your headquarters have fallen.';
      else el.textContent = won ? `Victory! You captured the enemy ${w.versus ? 'headquarters' : 'stronghold'}.` : 'Defeat. Your headquarters has fallen.';
      el.hidden = false;
    }
    if (this.armed) {
      this.armed.left -= dt;
      if (this.armed.left <= 0 || canDemolish(w, this.armed.id, this.me)) this.disarm();
    }
    if (this.selected && this.selected.demolished) this.select(null);
    this.refreshLeft -= dt;
    if (this.refreshLeft > 0) return;
    this.refreshLeft = 0.25;
    this._updateActions();
    this._updateCounts();
    this._remember(); // after the messages above, so they can see what changed
    this.research.update(w, this.me);
    if (!this.overview.hidden) {
      const content = this.overviewContent();
      if (content !== this.overviewHtml) { this.overviewHtml = content; $('overviewbody').innerHTML = content; }
    }
    const me = this.me;
    this._sampleStock();
    const groundSoldiers = this.onGround('soldier');
    if (groundSoldiers < 6 && !this.lowSoldiersWarned && w.tick > 0) {
      this.lowSoldiersWarned = true;
      this.showMessage(`Low army reserve: only ${groundSoldiers} soldier${groundSoldiers === 1 ? '' : 's'} on the ground`);
    } else if (groundSoldiers >= 6) {
      this.lowSoldiersWarned = false;
    }
    this._updateWaiting();
    this.guide.update();
    if (this.help.isOpen) this.help.update(w, this.me, this);
    this._updateBar();
    if (!this.goods.hidden) this._renderGoods();
    this._updateClock();
    // the top bar's height can change, so what hangs under it has to be told how tall it is
    document.documentElement.style.setProperty('--top-h', `${$('top').offsetHeight}px`);
    this.info.classList.toggle('card', !!this.selected);
    this.info.textContent = this.selected ? this.describe(this.selected) : this.hint();
  }

  /** Soldiers or archers standing in your towers. */
  inTower(g) {
    return this.world.buildings.reduce((n, b) => n + (b.player === this.me && !b.demolished && !b.razed && b.claimed && troopOf(b.def) === g ? b.garrison.length : 0), 0);
  }

  onGround(g) {
    return this.world.stored(g, this.me) + this.world.settlers.filter((s) => !s.retired && s.player === this.me && s.role === g).length;
  }

  /** The goods a site or a waiting workshop still has to get. */
  missingGoods(b) {
    let goods = [];
    if (!b.constructed) goods = Object.entries(b.cost).filter(([g, n]) => n > cnt(b.delivered, g)).map(([g]) => g);
    else if (b.kind === 'convert') goods = recipesOf(b.def).flatMap((r) => missingInputs(b, FOODS, r.input)).map((g) => (g === 'food' ? 'bread' : g));
    return [...new Set(goods)].filter((g) => Object.hasOwn(GOODS, g));
  }

  /** What is short now: { good: how many want it }. A building's want counts after 8 s. */
  _wantedGoods() {
    const w = this.world;
    if (this.shortWorld !== w) { this.shortWorld = w; this.shortShown.clear(); this.missingSince.clear(); }
    const at = {};
    for (const b of w.buildings) {
      if (b.player !== this.me || b.demolished || b.razed || b.paused) continue;
      if (b.constructed && this.waitingKind(b) !== 'materials') continue;
      for (const g of this.missingGoods(b)) if (w.stored(g, this.me) === 0) (at[g] ||= []).push(b.id);
    }
    this.shortAt = at;
    for (const g of this.missingSince.keys()) if (!at[g]) this.missingSince.delete(g);
    const wanted = {};
    for (const [g, ids] of Object.entries(at)) {
      if (!this.missingSince.has(g)) this.missingSince.set(g, w.tick);
      if (w.tick - this.missingSince.get(g) >= 8 * TICKS_PER_SECOND) wanted[g] = ids.length;
    }
    if (BUILDINGS[this.mode]) for (const g of this.shortOf(this.mode)) wanted[g] = (wanted[g] || 0) + 1;
    return wanted;
  }

  _amount(g) {
    if (g !== 'soldier' && g !== 'archer') return `${this.world.stored(g, this.me)}`;
    const towers = this.inTower(g);
    return `${this.onGround(g)}${towers > 0 ? `<small>+${towers}</small>` : ''}`;
  }

  _chip(g, short) {
    const rate = this.rateText(g);
    const arrow = rate ? `<small>${rate.includes('+') ? '\u25b2' : '\u25bc'}</small>` : '';
    const tip = `${goodName(g)}${g === 'soldier' || g === 'archer' ? ' (on ground + in towers)' : ''}${rate}`;
    const low = g === 'soldier' && this.onGround(g) < 6;
    return `<button type="button" class="chip${short || low ? ' short' : ''}" data-good="${g}" data-tip="${short ? `Short: ${tip}` : tip}">`
      + `<img src="${goodIcon(g)}" alt="${goodName(g)}">${this._amount(g)}${arrow}</button>`;
  }

  _updateBar() {
    const w = this.world;
    const me = this.me;
    const short = shortList(this.shortShown, this._wantedGoods(), w.tick / TICKS_PER_SECOND);
    const shortHtml = short.map((g) => this._chip(g, true)).join('');
    const watchHtml = this.watch.filter((g) => !short.includes(g)).map((g) => this._chip(g, false)).join('');
    const pop = `${w.population(me)}/${w.maxSettlers(me)}`;
    const free = w.idleCarriers(me).length;
    const people = `<span class="chip" data-tip="Settlers: ${w.population(me)} of ${w.maxSettlers(me)}, ${free} carriers free to take a job"><img src="${pictureIcon('settler')}" alt="Settlers">${pop} <small>${free}<span class="word"> free</span></small></span>`;
    // each part is left alone when nothing in it changed, so a tip stays put
    let changed = false;
    for (const [key, el, html] of [['peopleHtml', this.stockPeople, people], ['shortHtml', this.shortChips, shortHtml], ['watchHtml', this.watchChips, watchHtml]]) {
      if (html !== this[key]) { this[key] = html; el.innerHTML = html; changed = true; }
    }
    if (changed) this._fitChips();
  }

  /** One line, never two: what does not fit goes from the right, watched chips first. */
  _fitChips() {
    const chips = [...this.shortChips.children, ...this.watchChips.children];
    for (const el of chips) el.hidden = false;
    while (chips.length && this.stock.scrollWidth > this.stock.clientWidth) chips.pop().hidden = true;
  }

  /** A tapped short chip: the next building waiting for that good, else the list. */
  showShort(g) {
    const ids = this.shortAt[g] || [];
    if (!ids.length) { this.showGoods(true, g); return; }
    this.shortNext = (this.shortNext || 0) % ids.length;
    const b = this.world.buildings[ids[this.shortNext++]];
    if (b && !b.demolished) this.onShowBuilding(b);
  }

  // --- All goods ----------------------------------------------------------------

  _bindGoods() {
    this.goods = $('goods');
    $('goodsbtn').addEventListener('click', () => this.showGoods(this.goods.hidden));
    this.goods.addEventListener('click', (e) => {
      const eye = e.target.closest('[data-watch]');
      if (!eye) return;
      const g = eye.dataset.watch;
      this.watch = this.watch.includes(g) ? this.watch.filter((x) => x !== g) : [...this.watch, g].slice(-WATCH_MAX);
      saveWatch(browserStorage(), this.watch);
      this._renderGoods();
      this._updateBar();
    });
    document.addEventListener('pointerdown', (e) => {
      if (this.goods.hidden || this.goods.contains(e.target) || this.stock.contains(e.target) || e.target.closest?.('#goodsbtn')) return;
      this.showGoods(false);
    }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.showGoods(false); });
  }

  showGoods(open, good) {
    if (!this.world) return;
    if (open) {
      this.showOverview(false);
      this._renderGoods();
    }
    this.goods.hidden = !open;
    $('goodsbtn').classList.toggle('on', open);
    if (open && good) this.goods.querySelector(`[data-row="${good}"]`)?.scrollIntoView({ block: 'center' });
  }

  _renderGoods() {
    const known = new Set(STOCK_GROUPS.flatMap(([, ids]) => ids));
    const groups = [...STOCK_GROUPS, ['Other', Object.keys(GOODS).filter((g) => !known.has(g))]];
    const percent = this.forging();
    let html = percent === null ? '' : `<p><img src="${pictureIcon('forge')}" alt=""> Forging a tool: ${percent}%</p>`;
    for (const [title, ids] of groups) {
      const rows = ids.filter((g) => Object.hasOwn(GOODS, g)).map((g) => {
        const on = this.watch.includes(g);
        const low = g === 'soldier' && this.onGround(g) < 6;
        return `<div class="good${low || this.shortShown.has(g) ? ' short' : ''}" data-row="${g}"><img src="${goodIcon(g)}" alt=""><span>${goodName(g)}</span>`
          + `<b>${this._amount(g)}</b><em>${this.rateText(g).replace(/^, /, '')}</em>`
          + `<button type="button" class="eye${on ? ' on' : ''}" data-watch="${g}" aria-pressed="${on}" aria-label="Watch ${goodName(g)}">${UI_ICONS.eye}</button></div>`;
      }).join('');
      if (rows) html += `<section><h3>${title}</h3>${rows}</section>`;
    }
    if (html !== this.goodsHtml) { this.goodsHtml = html; this.goods.innerHTML = html; }
  }

  /** The time and season, on the minimap. */
  _updateClock() {
    const secs = Math.floor(this.world.tick / TICKS_PER_SECOND);
    const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const season = seasonLabel(this.world);
    if (this.clockTime.textContent !== time) this.clockTime.textContent = time;
    if (this.clockSeason.textContent !== season) this.clockSeason.textContent = season;
  }

  /** Notes what is in store every few seconds, to tell how fast each good is rising or falling. */
  _sampleStock() {
    const w = this.world;
    if (this.rateWorld !== w) { this.rateWorld = w; this.samples = []; }
    const last = this.samples[this.samples.length - 1];
    if (last && w.tick - last.tick < RATE_EVERY * TICKS_PER_SECOND) return;
    const stored = {};
    for (const g of Object.keys(GOODS)) stored[g] = w.stored(g, this.me);
    this.samples.push({ tick: w.tick, stored });
    if (this.samples.length > RATE_SAMPLES) this.samples.shift();
  }

  /** ', +3/min' or ', -2/min': the change in store over the last minute or so, once there is enough to go on. */
  rateText(g) {
    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    if (!first || !last || last.tick - first.tick < RATE_MIN_SECONDS * TICKS_PER_SECOND) return '';
    const perMinute = Math.round(((last.stored[g] - first.stored[g]) * 60 * TICKS_PER_SECOND) / (last.tick - first.tick));
    return `, ${perMinute > 0 ? '+' : ''}${perMinute}/min`;
  }

  /** Why a finished building of yours isn't producing, or '' when it is fine. */
  waitingKind(b) {
    if (b.player !== this.me || !b.constructed || b.demolished || b.razed || b.isStorage) return '';
    if (b.kind === 'military' || b.kind === 'watch') return b.workerId === -1 ? 'worker' : '';
    if (b.workerId < -1 || b.kind === 'post' || b.kind === 'housing' || b.kind === 'decoration') return ''; // a House has no worker to wait for
    const text = this.workerStatus(b);
    if (text.startsWith('Needs a tool')) return 'tool';
    if (text.startsWith('Needs a') || text.startsWith('Waiting for a free')) return 'worker';
    if (text.startsWith('Waiting for')) return 'materials';
    if (text.startsWith('Stock is full')) return 'full';
    if (text.endsWith('left nearby')) return 'empty';
    if (text.startsWith("Carriers can't")) return 'cutoff';
    return '';
  }

  /** Lists the waiting buildings, grouped by reason, on the amber button and as rings on the map. */
  _updateWaiting() {
    const byKind = { materials: [], tool: [], worker: [], full: [], empty: [], cutoff: [] };
    const w = this.world;
    // when each building started waiting; it starts again from zero once the wait ends
    if (this.waitWorld !== w) { this.waitWorld = w; this.waitSince = new Map(); }
    for (const b of w.buildings) {
      const k = this.waitingKind(b);
      if (!k) { this.waitSince.delete(b.id); continue; }
      if (!this.waitSince.has(b.id)) this.waitSince.set(b.id, w.tick);
      if (w.tick - this.waitSince.get(b.id) >= STUCK_SECONDS * TICKS_PER_SECOND) byKind[k].push(b);
    }
    this.waitingIds = WAIT_KINDS.flatMap(([k]) => byKind[k].map((b) => b.id));
    this.waiting = new Set(this.waitingIds);
    const parts = WAIT_KINDS.filter(([k]) => byKind[k].length > 0).map(([k, label]) => `${byKind[k].length} ${label}`);
    this.waitingBtn.hidden = parts.length === 0;
    const summary = `Waiting: ${parts.join(', ')}`;
    this.waitingBtn.textContent = `Waiting ${this.waitingIds.length}`;
    this.waitingBtn.title = `${summary} — click or press N to jump to each`;
    this.alerts?.stuck(this._stuckGroups(byKind));
  }

  /** The stuck buildings by what they lack: "3 need logs". */
  _stuckGroups(byKind) {
    const groups = new Map();
    for (const [kind] of WAIT_KINDS) {
      for (const b of byKind[kind]) {
        const good = kind === 'materials' ? this.missingGoods(b)[0] : null;
        const what = { materials: ['need', good ? goodName(good).toLowerCase() : 'goods'], tool: ['need', 'a tool'], worker: ['need', 'a worker'],
          full: ['are', 'full'], empty: ['have', 'nothing left nearby'], cutoff: ['are', 'cut off'] }[kind];
        const key = `stuck:${what.join(' ')}`;
        if (!groups.has(key)) groups.set(key, { key, what, ids: [] });
        groups.get(key).ids.push(b.id);
      }
    }
    const one = { need: 'needs', are: 'is', have: 'has' };
    return [...groups.values()].map(({ key, what: [verb, rest], ids }) => ({ key, ids, text: `${ids.length} ${ids.length === 1 ? one[verb] : verb} ${rest}` }));
  }

  /** Clears waiting-building state when switching worlds. */
  resetWaiting() {
    this.waitingIds = [];
    this.waiting = new Set();
    this.waitingNext = 0;
    this.waitWorld = null;
    this.waitSince = new Map();
    this.alerts?.clearStuck();
    if (this.waitingBtn) this.waitingBtn.hidden = true;
  }

  /** Each tap on the amber button selects the next waiting building and brings it into view. */
  cycleWaiting() {
    if (this.waitWorld !== this.world) this._updateWaiting();
    if (this.waitingIds.length === 0) return;
    this.waitingNext %= this.waitingIds.length;
    const b = this.world.buildings[this.waitingIds[this.waitingNext++]];
    if (!b || b.demolished) return;
    this.onShowBuilding(b);
  }

  /** How far your headquarters is with a spare tool, in percent, or null when it isn't making one. */
  forging() {
    const ticks = this.world.spareTool[this.world.viewer];
    return ticks > 0 ? Math.floor((ticks * 100) / SPARE_TOOL_TICKS) : null;
  }

  hint() {
    const text = this._hint();
    return mouse() ? text.replace(/\bTap\b/g, 'Click') : text;
  }

  _hint() {
    if (this.mode === 'demolish' && this.armed) return `${this.confirmText()} Tap the ${this.world.buildings[this.armed.id].name} again.`;
    return '';
  }

  describe(b) {
    const lines = [b.name];
    if (b.player === this.world.allyOf(this.world.viewer)) {
      lines[0] = `Your ally's ${b.name}`;
      if (!b.constructed) lines.push('Under construction');
      else if (troopOf(b.def) && b.claimed) lines.push(`Manned by ${b.garrison.length} of ${b.capacity}.`);
      else if (this.world.isHq(b)) lines.push(`Defenders: ${b.garrison.length} militia + ${cnt(b.stockOut, 'soldier')} soldiers`);
      return lines.join('\n');
    }
    if (b.player !== this.world.viewer) {
      lines[0] = b.typeId === 'stronghold' ? b.name : `Enemy ${b.name}`;
      if (!b.constructed) lines.push('Under construction');
      else if (this.world.isHq(b)) lines.push('Capture it to win.');
      else if (b.kind === 'military' || b.typeId === 'stronghold') {
        lines.push(`Defenders: ${this.world.enemyDefenders(b)}. Capture it to take its land.`);
      } else {
        lines.push(`Defenders: ${this.world.enemyDefenders(b)}. Send soldiers or archers to destroy it.`);
        if (b.typeId === 'barracks') lines.push('Without it the enemy cannot train soldiers.');
      }
      return lines.join('\n');
    }
    if (!b.constructed) {
      const need = Object.entries(b.cost).map(([g, n]) => `${goodName(g)} ${cnt(b.delivered, g)}/${n}`);
      lines.push(`Under construction: ${need.join(', ')}`);
    } else if (b.id === this.world.hqIds[this.world.viewer]) {
      lines.push('Storehouse. New carriers come from here.');
      const ticks = this.world.spareTool[this.world.viewer];
      if (ticks > 0) lines.push(`No tools left: forging a spare one (${Math.floor((ticks * 100) / SPARE_TOOL_TICKS)}%)`);
      lines.push('With gold in store, each soldier or archer you send out is paid 1 and fights tougher.');
      lines.push(`Defenders: ${b.garrison.length} militia + ${cnt(b.stockOut, 'soldier')} soldiers`);
      const riding = (kind) => this.world.settlers.filter((s) => !s.retired && s.player === this.world.viewer && s.mount === kind).length;
      if (riding('horse') || riding('camel') || riding('carriage')) {
        lines.push(`Carriers riding: ${riding('horse')} on horses, ${riding('camel')} on camels, ${riding('carriage')} driving carriages`);
      }
    } else if (b.isStorage) {
      const held = Object.entries(b.stockOut).filter(([, n]) => n > 0).map(([g, n]) => `${goodName(g)} ${n}`);
      lines.push('Keeps surplus goods until they are needed.');
      lines.push(`Space used: ${b.totalOut()}/${b.capacity}`);
      if (held.length) lines.push(`Holding: ${held.join(', ')}`);
    } else {
      lines.push(this.workerStatus(b));
      if (b.typeId === 'cattle_farm') lines.push('Milk goes to the Dairy or Cheesery and cows to the Butcher.');
      if (b.typeId === 'goat_farm') lines.push('Milk goes to the Dairy or Cheesery and goats to the Butcher.');
      if (b.typeId === 'chicken_coop') lines.push('Turns grain into eggs (which count like bread) and chickens for the Butcher.');
      if (b.typeId === 'dairy') lines.push('Churns milk into butter, which miners eat.');
      if (b.typeId === 'cheesery') lines.push('Ages milk into cheese, which miners eat and troops train with.');
      if (b.typeId === 'beekeeper') lines.push('Honey goes to the Mage Hut and the Healer.');
      if (b.typeId === 'olive_grove') lines.push('Grows olives for the Oil Press.');
      if (b.typeId === 'oil_press') lines.push('Presses olives into olive oil for the Healer and Artisan Workshop.');
      if (b.typeId === 'explorer_post') lines.push('Sends an explorer out for rare herbs, spices, and salt used in Workshop recipes.');
      if (b.typeId === 'workshop') lines.push('Crafts rations (for mines), healing salve (for the Healer), and spells from multi-item recipes.');
      if (b.typeId === 'thief_den') lines.push('Pilfers gold, iron, and spices—stealing from enemy stockpiles when available.');
      if (b.typeId === 'shipyard') lines.push('Builds boats from planks; they wait at the headquarters. Send one fishing in the open sea, or with an archer to shoot an enemy building on the coast.');
      if (b.typeId === 'library') lines.push('Its scholar makes research points: about one every 25 seconds, and each upgrade makes it faster. Spend them under Research to unlock buildings, goods and tools.');
      if (b.typeId === 'mage_hut') lines.push('Brews gold and honey into spells. Each spell shields 3 soldiers or archers you send to attack.');
      if (b.typeId === 'healer') lines.push('Spends honey, olive oil, or healing salve to mend wounded defenders in towers within 12 tiles.');
      const tool = b.workerId >= 0 ? this.world.settlers[b.workerId].tool : '';
      if (tool) lines.push(tool === 'copper_tool' ? 'Using a copper tool: works slower' : 'Using an iron tool');
      if (b.def.deposit) lines.push(b.rich ? 'On a rich seam: digs faster' : 'On a poor seam');
      if (b.def.eats) lines.push('Eats any food, and works faster on bread, eggs, or rations than on other food');
      const list = (d) => Object.entries(d).filter(([, n]) => n > 0).map(([g, n]) => `${goodName(g)} ${n}`).join(', ');
      const activeRecipe = b.workTimer > 0 && recipesOf(b.def)[b.recipe];
      if (activeRecipe?.name) lines.push(`Crafting: ${activeRecipe.name}`);
      if (list(b.stockIn)) lines.push(`Waiting to use: ${list(b.stockIn)}`);
      if (list(b.stockOut)) lines.push(`Ready for pickup: ${list(b.stockOut)}`);
    }
    if (b.player === this.me && b.constructed && UPGRADES[b.typeId]) {
      const up = UPGRADES[b.typeId];
      const gains = [];
      if (up.speed) gains.push(`works ${Math.round((1 - up.speed) * 100)}% faster`);
      if (up.veteran) gains.push(`every ${troopOf(BUILDINGS[b.typeId]) || b.def.output} it trains has ${up.veteran} more hit point`);
      if (up.radius) gains.push(`reaches ${up.radius} tiles further`);
      if (up.range) gains.push(`shoots ${up.range} tiles further`);
      if (up.capacity) gains.push(`holds ${up.capacity} more`);
      if (up.win) gains.push('raises it closer to victory');
      const gain = gains.join(' and ');
      lines.push(b.level ? `Upgraded to level ${b.level} of ${up.costs.length}` : `Can be upgraded ${up.costs.length} times: each level ${gain}.`);
    }
    if (b.player === this.me && b.constructed && b.def.worker && festivalLeft(this.world, this.me) > 0) {
      lines.push('Festival boost: +20% work speed');
    }
    if (b.kind === 'monument' && b.constructed && b.level >= 3) lines.push('Your Monument is finished.');
    else if (b.kind === 'monument' && b.constructed && b.player === this.me) lines.push('Upgrade it to level 3 to win the game peacefully. So does a town of 200 settlers.');
    else if (b.kind === 'monument' && !b.constructed && b.player === this.me) lines.push('Build it and upgrade it to level 3 to win the game peacefully. So does a town of 200 settlers.');
    if (b.starred && b.player === this.me) lines.push('Marked as a priority: it gets materials, workers and tools first.');
    return lines.join('\n');
  }

  workerStatus(b) {
    if (b.paused) return 'Paused. It takes nothing in and makes nothing. Tap Resume to start it again.';
    if (b.cutOff > this.world.tick) return "Carriers can't reach this. Clear a way to its door.";
    if (b.kind === 'housing') return `Room for ${b.def.housing} more settlers.`;
    if (b.kind === 'post') return 'Swaps your surplus goods for your teammate\'s, by itself, every 30 seconds, and earns you both gold for each kind of good swapped. It works once you both have a Trading Post.';
    if (b.kind === 'decoration') return 'It makes the town prettier, and every festival you hold lasts 30 seconds longer.';
    if (b.workerId === -1 && b.noTool && b.needs === 'archer') return 'Needs a trained archer. Archers come from an Archery Range (2 planks + bread).';
    if (b.workerId === -1 && b.noTool && b.needs === 'soldier') return 'Needs a trained soldier. Soldiers come from a Barracks (a sword and any food; bread is quickest).';
    if (b.workerId === -1 && b.noTool) return `Needs a tool for the ${b.def.worker}. The headquarters is forging a spare; a Toolsmith (iron or copper, and planks) makes them faster.`;
    if (b.workerId === -1) return `Waiting for a free carrier to become the ${b.def.worker}`;
    // a captured tower is manned by the soldiers who took it, with no worker to look up
    if (b.kind === 'military' && b.claimed) {
      const away = awayFrom(this.world, b);
      return `Manned by ${b.garrison.length} of ${b.capacity} soldiers${away ? `, ${away} out fighting` : ''}. The land around it is yours.\nWith more than one inside, the rest march out to meet enemies who come near.`;
    }
    if (b.kind === 'watch' && b.claimed) return `Manned by ${b.garrison.length} of ${b.capacity} archers, who shoot enemy soldiers nearby.`;
    const s = this.world.settlers[b.workerId];
    if (s.state === S.TO_WORKPLACE) return 'Worker is on the way';
    if (s.state === S.WORKING) return 'Working outside';
    if (s.state === S.INSIDE) {
      if (b.kind === 'convert') {
        if (b.workTimer > 0) return 'Working';
        const wanted = recipesOf(b.def).map((r) => missingInputs(b, FOODS, r.input)
          .map((g) => (g === 'food' ? foodText : goodName(g).toLowerCase())).join(' and '));
        // an empty entry is a recipe with everything in, so it is the limit holding it back
        if (b.def.effect === 'heal' && wanted.every((x) => !x)) return 'Nobody nearby is wounded';
        return wanted.every(Boolean) ? `Waiting for ${wanted.join(', or ')}` : 'Enough made for now, waiting until it is used';
      }
      if (b.totalOut() >= OUTPUT_CAP) return 'Stock is full, waiting for carriers';
      if (b.empty) return `No ${{ tree: 'trees', rock: 'rocks', game: 'animals', fish: 'fish' }[b.def.resource]} left nearby`;
      return 'Resting';
    }
    return 'Worker is out';
  }
}
