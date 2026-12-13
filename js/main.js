// Wires the simulation to the renderer, camera and HUD, runs the simulation
// at a fixed tick rate independent of frame rate, and saves progress.
import { World, TICKS_PER_SECOND } from './sim/world.js';
import { makeSave, loadSave } from './sim/save.js';
import { Renderer } from './view/renderer.js';
import { Camera } from './view/camera.js';
import { toWorld, toCell } from './view/iso.js';
import { Hud } from './ui/hud.js';

const SAVE_KEY = 'settlers-save-v1';
const MAX_STEPS_PER_FRAME = 12;
const DT = 1 / TICKS_PER_SECOND;

const canvas = document.getElementById('game');
const renderer = new Renderer(canvas);
const ui = { hoverCell: null, buildMode: '', selectedId: -1 };
let world = null;
let speed = 1;
let acc = 0;

const camera = new Camera(canvas, {
  onTap(p) {
    const cell = toCell(p.x, p.y);
    ui.hoverCell = cell;
    if (ui.buildMode) {
      world.queue({ type: 'place', building: ui.buildMode, x: cell.x, y: cell.y });
      return;
    }
    const b = world.map.inBounds(cell.x, cell.y) ? world.buildingAt(world.map.idx(cell.x, cell.y)) : null;
    ui.selectedId = b ? b.id : -1;
    hud.select(b);
  },
  onHover(p) {
    ui.hoverCell = p ? toCell(p.x, p.y) : null;
  },
});

const hud = new Hud({
  onBuildMode(typeId) {
    ui.buildMode = typeId;
    if (typeId) ui.selectedId = -1;
  },
  onSpeed(s) { speed = s; },
  onNewGame() {
    if (!window.confirm('Start a new game on a new island? Your current town will be lost.')) return;
    start(new World((Math.random() * 0xffffffff) >>> 0));
    save();
  },
});

function start(w) {
  world = w;
  acc = 0;
  ui.selectedId = -1;
  ui.hoverCell = null;
  hud.world = w;
  hud.select(null);
  hud.setMode('');
  renderer.setWorld(w);
  camera.setBounds(w.map.width, w.map.height);
  const hq = w.hq();
  const p = toWorld(hq.x, hq.y);
  camera.centerOn(p.x, p.y);
  camera.zoom = window.innerWidth < 700 ? 0.8 : 1.1;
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

setInterval(() => { if (speed > 0) save(); }, 5000);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
window.addEventListener('pagehide', save);

// --- Keep Safari from zooming the page instead of the map --------------------------
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => e.preventDefault());
}
document.addEventListener('dblclick', (e) => e.preventDefault());
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') hud.setMode(''); });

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
  renderer.draw(camera, Math.min(1, acc / DT), time, ui);
  hud.update(dt);
  requestAnimationFrame(frame);
}

start(loadOrNew());
requestAnimationFrame(frame);
window.settlers = { get world() { return world; }, camera, ui, hud, save };
