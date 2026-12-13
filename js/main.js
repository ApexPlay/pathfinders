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

const ui = { hoverCell: null, buildMode: '', selectedId: -1, roadStart: -1 };
let world = null;
let speed = 1;
let acc = 0;

const callbacks = {
  onTap(cell) {
    ui.hoverCell = cell;
    if (ui.buildMode === 'road' || ui.buildMode === 'unroad') {
      if (world.map.inBounds(cell.x, cell.y)) tapRoad(world.map.idx(cell.x, cell.y));
      return;
    }
    if (ui.buildMode) {
      world.queue({ type: 'place', building: ui.buildMode, x: cell.x, y: cell.y });
      return;
    }
    const b = world.map.inBounds(cell.x, cell.y) ? world.buildingAt(world.map.idx(cell.x, cell.y)) : null;
    ui.selectedId = b ? b.id : -1;
    hud.select(b);
  },
  onHover(cell) {
    ui.hoverCell = cell;
  },
};

/** First tap picks where the road starts, the second where it ends. */
function tapRoad(cell) {
  if (ui.buildMode === 'unroad') {
    world.queue({ type: 'unroad', cell });
    return;
  }
  let end = world.roads.anchor(cell);
  if (!world.roads.canEnd(end)) {
    // a tap on a building's roof lands on the cell behind it
    const front = world.buildingAt(cell + world.map.width + 1);
    if (front && front.player === 1) end = front.door;
  }
  if (!world.roads.canEnd(end)) hud.showMessage("A road can't go there");
  else if (ui.roadStart < 0) ui.roadStart = end;
  else if (ui.roadStart === end) ui.roadStart = -1;
  else if (world.roads.plan(ui.roadStart, end)) {
    world.queue({ type: 'road', from: ui.roadStart, to: end });
    ui.roadStart = -1;
    if (speed === 0) hud.showMessage('The road will appear when you press Play');
  } else hud.showMessage("A road can't go there");
}

const hud = new Hud({
  onBuildMode(typeId) {
    ui.buildMode = typeId;
    ui.roadStart = -1;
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
    start(new World((Math.random() * 0xffffffff) >>> 0));
    save();
  },
});

let view = null;

function start(w) {
  world = w;
  acc = 0;
  ui.selectedId = -1;
  ui.hoverCell = null;
  hud.world = w;
  hud.select(null);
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
  return new World(20261212);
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
  view.frame(Math.min(1, acc / DT), time, ui);
  hud.update(dt);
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
