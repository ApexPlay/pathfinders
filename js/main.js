// Wires the simulation to the view and the HUD,
// runs the simulation at a fixed tick rate independent of frame rate,
// and saves progress.
import { World, TICKS_PER_SECOND } from './sim/world.js';
import { makeSave, loadSave } from './sim/save.js';
import { Hud } from './ui/hud.js';
import { View2D } from './view/view2d.js';

const SAVE_KEY = 'settlers-save-v1';
const MAX_STEPS_PER_FRAME = 12;
const DT = 1 / TICKS_PER_SECOND;

const ui = { hoverCell: null, buildMode: '', selectedId: -1, marked: new Set() };
let world = null;
let speed = 1;
let acc = 0;

const callbacks = {
  onTap(cell) {
    ui.hoverCell = cell;
    const b = world.map.inBounds(cell.x, cell.y) ? world.buildingAt(world.map.idx(cell.x, cell.y)) : null;
    if (ui.buildMode === 'demolish') {
      hud.tapDemolish(b);
      return;
    }
    if (ui.buildMode) {
      world.queue({ type: 'place', building: ui.buildMode, x: cell.x, y: cell.y });
      return;
    }
    ui.selectedId = b ? b.id : -1;
    hud.select(b);
  },
  onHover(cell) {
    ui.hoverCell = cell;
  },
};

const hud = new Hud({
  onBuildMode(typeId) {
    ui.buildMode = typeId;
    if (typeId) ui.selectedId = -1;
  },
  onSpeed(s) { speed = s; },
  onCommand(c) { world.queue(c); },
  onShowEnemy() {
    const e = world.buildings[world.enemy.hqId];
    if (view.centerOnCell) view.centerOnCell(e.x, e.y);
    ui.selectedId = e.id;
    hud.select(e);
  },
  onNewGame() {
    if (!window.confirm('Start a new game on a new island? Your current town will be lost.')) return;
    start(randomWorld());
    save();
  },
});

let view = null;

const randomWorld = () => new World(crypto.getRandomValues(new Uint32Array(1))[0]);

function start(w) {
  world = w;
  acc = 0;
  ui.selectedId = -1;
  ui.hoverCell = null;
  hud.world = w;
  hud.select(null);
  hud.disarm();
  hud.resultShown = '';
  document.getElementById('result').hidden = true;
  hud.setMode('');
  view.setWorld(w);
}

// --- Saving: the seed plus the player's commands (see sim/save.js) ----------------
function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(makeSave(world)));
  } catch (e) {
    // Private browsing or storage full: the game still works, it just won't resume.
  }
}

function loadOrNew() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    const w = raw ? loadSave(JSON.parse(raw)) : null;
    if (w) return w;
  } catch (e) {
    // Fall through to a new game if the save can't be read.
  }
  return randomWorld();
}

// --- Keep Safari from zooming the page instead of the map --------------------------
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => e.preventDefault());
}
document.addEventListener('dblclick', (e) => e.preventDefault());
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') hud.setMode('');
});

// --- Main loop --------------------------------------------------------------------
let last = performance.now();
let time = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  time += dt;
  acc += dt * speed;
  let steps = 0;
  while (acc >= DT && steps < MAX_STEPS_PER_FRAME) {
    world.step();
    acc -= DT;
    steps++;
  }
  if (steps === MAX_STEPS_PER_FRAME) acc = 0;
  hud.update(dt);
  ui.marked = hud.marked;
  if (ui.selectedId >= 0 && world.buildings[ui.selectedId].demolished) ui.selectedId = -1;
  view.frame(Math.min(1, acc / DT), time, ui);
  requestAnimationFrame(frame);
}

async function boot() {
  view = new View2D(document.getElementById('game'), callbacks);
  start(loadOrNew());
  setInterval(() => { if (speed > 0) save(); }, 5000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  window.addEventListener('pagehide', save);
  document.body.classList.add('ready');
  requestAnimationFrame(frame);
  window.settlers = { get world() { return world; }, get view() { return view; }, ui, hud, save };
}

boot();
