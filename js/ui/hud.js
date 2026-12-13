// The HUD is plain HTML on top of the canvas: stock and controls along the top,
// build buttons along the bottom, and what the tapped building is doing.
import { BUILDINGS, GOODS, goodName } from '../data.js';
import { OUTPUT_CAP, cnt } from '../sim/building.js';
import { S } from '../sim/settler.js';
import { TICKS_PER_SECOND } from '../sim/world.js';
import { buildIcon } from './icons.js';

const SPEEDS = [1, 2, 4];
const HOLD_MS = 450; // press this long on a touch screen to read a button instead of choosing it
const $ = (id) => document.getElementById(id);
const costText = (def) => Object.entries(def.cost).map(([g, n]) => `${n} ${goodName(g).toLowerCase()}`).join(', ');

export class Hud {
  constructor({ onBuildMode, onSpeed, onNewGame, onCommand, onShowEnemy }) {
    this.world = null;
    this.selected = null;
    this.mode = '';
    this.speedIndex = 0;
    this.paused = false;
    this.messageLeft = 0;
    this.refreshLeft = 0;
    this.onBuildMode = onBuildMode;
    this.onSpeed = onSpeed;
    this.onCommand = onCommand;
    this.actions = $('actions');
    this.shownActions = '';
    $('enemy').addEventListener('click', () => onShowEnemy());
    $('send3').addEventListener('click', () => this.sendSelected(3));
    $('sendall').addEventListener('click', () => this.sendSelected(99));
    $('addsoldier').addEventListener('click', () => {
      if (this.selected) this.onCommand({ type: 'reinforce', id: this.selected.id });
    });
    this.stock = $('stock');
    this.info = $('info');
    this.message = $('message');
    this.buttons = {};

    const build = $('build');
    this.tip = $('tooltip');
    this.tipOwner = null;
    build.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('resize', () => this.hideTip());
    window.addEventListener('blur', () => this.hideTip());
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.hideTip(); });
    for (const [mode, label, note] of [['road', 'Road', 'flag to flag'], ['unroad', 'Remove road', 'tap a road']]) {
      this.buttons[mode] = this._modeButton(build, mode, label, note);
    }
    for (const typeId in BUILDINGS) {
      const def = BUILDINGS[typeId];
      if (def.placeable === false) continue;
      this.buttons[typeId] = this._modeButton(build, typeId, def.name, costText(def));
    }
    $('pause').addEventListener('click', () => {
      this.paused = !this.paused;
      $('pause').textContent = this.paused ? 'Play' : 'Pause';
      $('pause').classList.toggle('on', this.paused);
      this.onSpeed(this.paused ? 0 : SPEEDS[this.speedIndex]);
    });
    $('speed').addEventListener('click', () => {
      this.speedIndex = (this.speedIndex + 1) % SPEEDS.length;
      $('speed').textContent = `${SPEEDS[this.speedIndex]}x`;
      if (!this.paused) this.onSpeed(SPEEDS[this.speedIndex]);
    });
    $('newgame').addEventListener('click', () => onNewGame());
  }

  /** An icon button. Its name and note show on hover, keyboard focus, or a long press. */
  _modeButton(bar, mode, name, note) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.mode = mode;
    btn.setAttribute('aria-label', `${name}, ${note}`);
    btn.setAttribute('aria-pressed', 'false');
    btn.appendChild(buildIcon(mode));

    let timer = 0;
    let held = false;
    const show = () => this.showTip(btn, name, note);
    const release = () => {
      clearTimeout(timer);
      if (held) this.hideTip(btn);
    };
    btn.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') show(); });
    btn.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') this.hideTip(btn); });
    btn.addEventListener('pointerdown', (e) => {
      held = false;
      clearTimeout(timer);
      if (e.pointerType === 'mouse') return;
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
      if (!wasHold) this.setMode(this.mode === mode ? '' : mode);
    });
    bar.appendChild(btn);
    return btn;
  }

  /** Puts the tooltip above its button, pushed inwards where it would leave the screen. */
  showTip(btn, name, note) {
    const tip = this.tip;
    this.tipOwner = btn;
    tip.firstElementChild.textContent = name;
    tip.lastElementChild.textContent = note;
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
    this.mode = typeId;
    for (const id in this.buttons) {
      this.buttons[id].classList.toggle('on', id === typeId);
      this.buttons[id].setAttribute('aria-pressed', String(id === typeId));
    }
    if (typeId) this.selected = null;
    this.refreshLeft = 0;
    this.onBuildMode(typeId);
  }

  select(b) {
    this.selected = b;
    this.refreshLeft = 0;
  }

  sendSelected(count) {
    if (this.selected) this.onCommand({ type: 'attack', target: this.selected.id, count });
  }

  /** Shows the right action buttons for the selected building. The buttons stay in the page, so taps are never lost to a rebuild. */
  _updateActions() {
    const b = this.selected;
    const w = this.world;
    let kind = '';
    if (b && !w.result && b.constructed && b.player === 2 && b.typeId !== 'headquarters') kind = 'attack';
    else if (b && b.player === 1 && b.kind === 'military' && b.claimed) kind = 'reinforce';
    if (kind !== this.shownActions) {
      this.shownActions = kind;
      this.actions.hidden = kind === '';
      $('send3').hidden = kind !== 'attack';
      $('sendall').hidden = kind !== 'attack';
      $('addsoldier').hidden = kind !== 'reinforce';
    }
    const have = cnt(w.hq().stockOut, 'soldier');
    if (kind === 'attack') {
      $('send3').textContent = `Send 3 (${have} ready)`;
      $('sendall').textContent = `Send all (${have})`;
    }
    if (kind === 'reinforce') $('addsoldier').textContent = `Add soldier (${b.garrison.length}/${b.def.capacity})`;
  }

  showMessage(text) {
    this.message.textContent = text;
    this.message.style.opacity = '1';
    this.messageLeft = 3;
  }

  update(dt) {
    const w = this.world;
    while (w.messages.length > 0) this.showMessage(w.messages.shift());
    if (this.messageLeft > 0) {
      this.messageLeft -= dt;
      if (this.messageLeft <= 0) this.message.style.opacity = '0';
    }
    if (w.result && this.resultShown !== w.result) {
      this.resultShown = w.result;
      const el = $('result');
      el.textContent = w.result === 'won' ? 'Victory! You captured the enemy stronghold.' : 'Defeat. Your headquarters has fallen.';
      el.hidden = false;
    }
    this.refreshLeft -= dt;
    if (this.refreshLeft > 0) return;
    this.refreshLeft = 0.25;
    this._updateActions();
    const hq = w.hq();
    const shown = Object.keys(GOODS).filter((g) => cnt(hq.stockOut, g) > 0 || (w.stats[g] || 0) > 0 || ['log', 'plank', 'stone', 'tool', 'soldier'].includes(g));
    const goods = shown.map((g) => `<b>${goodName(g)}</b> ${cnt(hq.stockOut, g)}`).join('&nbsp; ');
    const secs = Math.floor(w.tick / TICKS_PER_SECOND);
    const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    this.stock.innerHTML = `${goods}<span class="sep"></span><b>Settlers</b> ${w.population()} (${w.idleCarriers().length} free)<span class="sep"></span>${clock}`;
    this.info.textContent = this.selected ? this.describe(this.selected) : this.hint();
  }

  hint() {
    if (this.mode === 'road') return 'Tap where the road starts (a building or flag), then where it ends. Tap Road again to stop.';
    if (this.mode === 'unroad') return 'Tap the middle of a road, or a flag you placed, to remove it.';
    if (this.mode) {
      const def = BUILDINGS[this.mode];
      return `Tap the map to place a ${def.name} (costs ${costText(def)}). Tap its button again to stop.`;
    }
    return "Tap a building to see what it's doing. Drag to move, pinch to zoom.";
  }

  describe(b) {
    const lines = [b.name];
    if (b.player === 1 && !this.world.roads.connected(b)) lines.push('Not connected to a road. Tap Road, then this building, then the headquarters or a road.');
    if (b.player === 2) {
      lines[0] = b.name;
      lines.push(`Defenders: ${this.world.enemyDefenders(b)}. Capture it to take its land.`);
      return lines.join('\n');
    }
    if (!b.constructed) {
      const need = Object.entries(b.cost).map(([g, n]) => `${goodName(g)} ${cnt(b.delivered, g)}/${n}`);
      lines.push(`Under construction: ${need.join(', ')}`);
    } else if (b.isStorage) {
      lines.push('Storehouse. New carriers come from here.');
      if (b.id === this.world.hqId) lines.push(`Defenders: ${b.garrison.length} militia + ${cnt(b.stockOut, 'soldier')} soldiers`);
    } else {
      lines.push(this.workerStatus(b));
      const list = (d) => Object.entries(d).filter(([, n]) => n > 0).map(([g, n]) => `${goodName(g)} ${n}`).join(', ');
      if (list(b.stockIn)) lines.push(`Waiting to use: ${list(b.stockIn)}`);
      if (list(b.stockOut)) lines.push(`Ready for pickup: ${list(b.stockOut)}`);
    }
    return lines.join('\n');
  }

  workerStatus(b) {
    if (b.workerId === -1 && b.noTool && b.needs === 'soldier') return 'Needs a trained soldier. Soldiers come from a Barracks (sword + bread).';
    if (b.workerId === -1 && b.noTool) return `Needs a tool for the ${b.def.worker}. Tools are made by a Toolsmith from iron and planks.`;
    if (b.workerId === -1) return `Waiting for a free carrier to become the ${b.def.worker}`;
    const s = this.world.settlers[b.workerId];
    if (s.state === S.TO_WORKPLACE) return 'Worker is on the way';
    if (s.state === S.WORKING) return 'Working outside';
    if (s.state === S.INSIDE) {
      if (b.kind === 'military') return `Manned by ${b.garrison.length} of ${b.def.capacity} soldiers. The land around it is yours.`;
      if (b.kind === 'convert') return b.workTimer > 0 ? 'Working' : (b.def.eats ? 'Waiting for food (bread or fish)' : 'Waiting for materials');
      if (b.totalOut() >= OUTPUT_CAP) return 'Stock is full, waiting for carriers';
      return 'Resting';
    }
    return 'Worker is out';
  }
}
