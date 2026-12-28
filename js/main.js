// Wires the simulation to the view and the HUD,
// runs the simulation at a fixed tick rate independent of frame rate,
// saves progress against the computer, and runs matches against a friend.
import { World, TICKS_PER_SECOND } from './sim/world.js';
import { makeSave, openSave, SAVE_VERSION } from './sim/save.js';
import { BUILDINGS, GOODS } from './data.js';
import { Hud } from './ui/hud.js';
import { Menu } from './ui/menu.js';
import { startAwake } from './ui/awake.js';
import { Inspect } from './ui/inspect.js';
import { Card } from './ui/card.js';
import { pick } from './view/pick.js';
import { Threats } from './ui/threats.js';
import { Match, SEND_EVERY, PROTOCOL, rulesId } from './net/match.js';
import { matchLog } from './net/log.js';
import { View2D } from './view/view2d.js';
import { View3D } from './view/view3d.js';
import { Sound } from './ui/sound.js';
import { Signals } from './ui/signals.js';
import { loadTown, flagOf, enterPhoto, exitPhoto, inPhoto, savePhoto } from './ui/town.js';
import { setTownFlag, setIslandLook } from './view/art.js';
import { EndScreen } from './ui/endscreen.js';

const sound = new Sound(document.getElementById('mute'));
const endScreen = new EndScreen(document.getElementById('end'), {
  onAgain() {
    endScreen.reset();
    if (match) { endMatch(''); return; }
    start(randomWorld(world.hard ? 'hard' : world.easy ? 'easy' : 'normal', world.island, world.fogOn));
    saved = true;
    save();
  },
  onMenu() {
    endScreen.reset();
    if (match) { endMatch(''); return; }
    save();
    menu.open({ canContinue: true, hard: world.hard, easy: world.easy });
  },
});
import { setView } from './view/iso.js';

const SAVE_KEY = 'settlers-save-v1';
const MAX_STEPS_PER_FRAME = 12;
const DT = 1 / TICKS_PER_SECOND;

const ui = { hoverCell: null, pingKind: '', buildMode: '', selectedId: -1, marked: new Set(), waiting: new Set(), guideCell: -1 };
let world = null;
let speed = 1;
let acc = 0;
let match = null; // set while playing a friend
let link = null;  // ... and the connection to them
let heard = 0;    // when the host was last heard from
let stuck = 0;    // seconds the host has spent waiting for the guest

/** Gives an order: straight to your own game, or through the match. */
const order = (c) => (match ? match.order(c) : world.queue(c));

const callbacks = {
  onTap(cell, p) { // p: the world point tapped, from the 2D view only
    ui.hoverCell = cell;
    if (ui.scouting) { // the next tap on the map sends the scout there
      order({ type: 'scout', x: cell.x, y: cell.y });
      ui.scouting = false;
      return;
    }
    if (ui.pingKind) { // the next tap on the map points it out to your ally
      order({ type: 'ping', x: cell.x, y: cell.y, kind: ui.pingKind });
      ui.pingKind = '';
      return;
    }
    const b = world.map.inBounds(cell.x, cell.y) ? world.buildingAt(world.map.idx(cell.x, cell.y)) : null;
    if (ui.buildMode === 'demolish') {
      hud.tapDemolish(b);
      return;
    }
    if (ui.buildMode) {
      order({ type: 'place', building: ui.buildMode, x: cell.x, y: cell.y });
      return;
    }
    // a plain tap may mean the building whose roof it landed on
    let sel = b;
    if (!use3d && p) {
      const nearSettler = !!view.settlerNearScreen(...view.worldToScreen(p.x, p.y));
      const at = pick(world, p.x, p.y, cell, nearSettler);
      if (at !== cell) {
        ui.hoverCell = at;
        sel = world.buildingAt(world.map.idx(at.x, at.y));
      }
    }
    ui.selectedId = sel ? sel.id : -1;
    hud.select(sel);
    if (sel) inspect?.hush(); // the card says it all, and the tooltip would cover it
  },
  onHover(cell) {
    ui.hoverCell = cell;
  },
};

const signals = new Signals({
  send: (c) => order(c),
  arm(kind) { ui.pingKind = kind; hud.showMessage('Tap the map to point it out to your ally'); },
});
document.getElementById('scoutbtn').addEventListener('click', () => {
  ui.scouting = !ui.scouting;
  if (ui.scouting) hud.showMessage('Tap open land on the map to send your scout there');
});
const hud = new Hud({
  onBuildMode(typeId) {
    ui.buildMode = typeId;
    if (typeId) ui.selectedId = -1;
  },
  onSpeed(s) { speed = s; },
  onShowBuilding(b) {
    if (view.centerOnCell) view.centerOnCell(b.x, b.y);
    ui.selectedId = b.id;
    hud.select(b);
  },
  onCommand(c) { order(c); },
  onShowEnemy() {
    // the computer, or in a game against a friend, the friend; with several foes, each tap goes to the next
    const foes = world.players.filter((p) => world.foes(world.viewer, p) && !world.out[p] && world.hq(p));
    const e = world.hq(foes.length ? foes[(world.enemyTap = (world.enemyTap || 0) + 1) % foes.length] : world.viewer);
    if (view.centerOnCell) view.centerOnCell(e.x, e.y);
    ui.selectedId = e.id;
    hud.select(e);
  },
  onNewGame() {
    if (!match) { save(); menu.open({ canContinue: true, hard: world.hard, easy: world.easy }); return; }
    if (!window.confirm('Leave this match?')) return;
    endMatch('You left the match.');
  },
});

// --- The start screen ---------------------------------------------------------------
let saved = false; // is there a town against the computer to go back to?

document.getElementById('photosave').addEventListener('click', () => savePhoto(document.getElementById('game'), flagOf(loadTown()).name));
document.getElementById('photoexit').addEventListener('click', exitPhoto);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && inPhoto()) exitPhoto(); });
setTownFlag(flagOf(loadTown()));
const menu = new Menu({
  onContinue() { menu.close(); },
  onTown(town) { setTownFlag(flagOf(town)); },
  onPhoto() { menu.close(); enterPhoto(); },
  onSolo(level) {
    if (saved && !window.confirm('Start a new town on a new island? Your current one will be lost.')) return;
    // the island already behind the menu will do, if nobody has played it and it is Normal
    if (saved || level !== 'normal' || world.hard || world.easy || world.island !== menu.island || world.fogOn !== menu.fog) start(randomWorld(level, menu.island, menu.fog));
    saved = true;
    menu.close();
    if (world.hard) hud.showMessage('Hard: the computer is stronger and raids sooner. Good luck!');
    if (world.easy) hud.showMessage('Easy: the computer is weaker and leaves you longer to build up.');
    save();
  },
  onParty({ seats, teams, level }) {
    if (saved && !window.confirm('Start a new game on a new island? Your current one will be lost.')) return;
    let w;
    try {
      w = new World(randomSeed(), { hard: level === 'hard', easy: level === 'easy', island: menu.island, fog: menu.fog, party: { seats, teams } });
    } catch (e) {
      menu.status('This island has no room for so many towns. Pick a bigger island, or fewer towns.');
      return;
    }
    start(w);
    saved = true;
    menu.close();
    const rivals = w.aiPlayers.map((p) => COLOR[p]).join(', ');
    hud.showMessage(w.allyOf(1)
      ? `You are red, with the ${COLOR[w.allyOf(1)]} town. Capture the others (${w.players.filter((p) => w.foes(1, p)).map((p) => COLOR[p]).join(' and ')}) to win.`
      : `You are red. Capture the ${rivals} towns to win.`);
    save();
  },
  onConnected(made, isHost, setup) {
    link = made;
    matchLog.add(`connected as ${isHost ? 'host' : 'guest'}, version ${rulesId(SAVE_VERSION, BUILDINGS, GOODS)} (protocol ${PROTOCOL})`);
    if (!isHost) { menu.status('Connected. Waiting for the island…'); return; }
    const seed = randomSeed();
    link.send({ k: 'start', seed, coop: setup.coop, hard: setup.hard, easy: setup.easy, island: setup.island, fog: setup.fog });
    startMatch(seed, 1, setup);
  },
  onPartyStart(l, config, joined) {
    link = l;
    matchLog.add(`party started with ${joined.length} friend${joined.length > 1 ? 's' : ''}`);
    // a friend who has not come is played by the computer
    const seats = config.seats.map((k, i) => (i > 0 && k === 'human' && !joined.includes(i + 1) ? 'ai' : k));
    const seed = randomSeed();
    const rest = { hard: config.level === 'hard', easy: config.level === 'easy', island: menu.island, fog: menu.fog, party: { seats, teams: config.teams } };
    for (const seat of joined) link.send({ k: 'start', seed, seat, ...rest }, seat);
    startMatch(seed, 1, rest);
  },
  onGuestLeft(seat) {
    if (!match) return;
    match.guestLeft(seat);
    hud.showMessage(`${world.humans.includes(seat) ? 'Player ' + seat : 'A player'} left the game. The computer will play their town from now on.`);
  },
  onMessage(msg, seat) {
    heard = performance.now();
    if (msg.k === 'start' && !match) startMatch(msg.seed, msg.party ? msg.seat : msg.coop ? 3 : 2, { coop: !!msg.coop, hard: !!msg.hard, easy: !!msg.easy, island: msg.island, fog: !!msg.fog, party: msg.party || null });
    else if (match) match.receive(msg, world?.party ? seat : undefined); // two-player games have one guest, whatever seat the link calls it
  },
  onClose() { matchLog.add('the connection closed'); endMatch('The connection to your friend was lost.'); },
});

const COLOR = { 1: 'red', 2: 'blue', 3: 'green', 4: 'gold' };

function startMatch(seed, me, { coop = false, hard = false, easy = false, island = 'green', fog = false, party = null } = {}) {
  save(); // keep the town you were playing against the computer
  const w = new World(seed, party ? { hard, easy, island, fog, party } : { versus: !coop, coop, hard, easy, island, fog });
  w.viewer = me;
  matchLog.add(party ? `party of ${party.seats.length}, seat ${me}` : coop ? `together against the computer (${hard ? 'hard' : easy ? 'easy' : 'normal'})` : 'against each other');
  match = new Match(w, me, (msg, seat) => link.send(msg, w.party ? seat : 0));
  heard = performance.now();
  hud.setMatch(true);
  start(w);
  menu.close();
  hud.showMessage(party
    ? `You are ${COLOR[me]}${w.allyOf(me) ? `, with the ${COLOR[w.allyOf(me)]} town` : ''}. Capture the ${w.players.filter((p) => w.foes(me, p)).map((p) => COLOR[p]).join(' and ')} to win.`
    : coop
    ? `You are ${COLOR[me]}, your friend is ${COLOR[w.allyOf(me)]}. Together, capture the blue stronghold to win.`
    : `You are ${COLOR[me]}. Capture your friend's headquarters to win.`);
}

/** Drops the connection and goes back to the start screen. */
function endMatch(notice) {
  if (!match && !link) return;
  if (link) link.close();
  link = null;
  match = null;
  hud.setMatch(false);
  const solo = loadOrNew();
  saved = solo.saved;
  start(solo.world);
  menu.open({ canContinue: saved, hard: solo.world.hard, easy: solo.world.easy, notice: notice || (solo.old ? OLD_SAVE : '') });
}

let view = null;
let view2d = null;
let view3d = null;
let use3d = true;
let threats = null;
let inspect = null;
let card = null;

function toggleView() {
  if (!view2d || !view3d) return;
  const prev = view;
  use3d = !use3d;
  view = use3d ? view3d : view2d;
  view3d.setActive(use3d);
  if (prev && prev.cam) {
    view.cam.x = prev.cam.x;
    view.cam.y = prev.cam.y;
    view.cam.zoom = prev.cam.zoom;
  }
  if (threats) threats.view = view;
  if (inspect) inspect.view = view;
  if (card) { card.view = view; card.use3d = use3d; }
  const btn = document.getElementById('viewbtn');
  if (btn) btn.textContent = use3d ? '3D' : '2D';
  const moodBtn = document.getElementById('moodbtn');
  if (moodBtn) moodBtn.style.display = use3d ? '' : 'none';
}

function cycleMood() {
  if (!view3d) return;
  const m = view3d.cycleMood();
  const moodBtn = document.getElementById('moodbtn');
  if (moodBtn) {
    moodBtn.textContent = m.icon;
    moodBtn.title = `Sky: ${m.label} (T)`;
  }
}

const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const randomWorld = (level = 'normal', island = 'green', fog = false) => new World(randomSeed(), { hard: level === 'hard', easy: level === 'easy', island, fog });

function start(w) {
  world = w;
  ui.scouting = false;
  setIslandLook(w.island);
  acc = 0;
  ui.selectedId = -1;
  ui.hoverCell = null;
  hud.world = w;
  hud.select(null);
  hud.disarm();
  hud.resetWaiting();
  hud.resultShown = '';
  endScreen.reset();
  document.getElementById('result').hidden = true;
  hud.setMode('');
  if (view2d) view2d.setWorld(w);
  if (view3d) view3d.setWorld(w);
}

// --- Saving: the seed plus the player's commands (see sim/save.js) ----------------
function save() {
  // matches are not saved, and nor is a town nobody has chosen to play yet
  if (match || !saved) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(makeSave(world)));
  } catch (e) {
    // Private browsing or storage full: the game still works, it just won't resume.
  }
}

const OLD_SAVE = 'Your saved town can no longer be opened in this version of the game. Starting a new town replaces it.';

function loadOrNew() {
  let raw = null;
  try {
    raw = localStorage.getItem(SAVE_KEY);
    const w = raw ? openSave(JSON.parse(raw)) : null;
    if (w) return { world: w, saved: true };
  } catch (e) {
    // Fall through to a new game if the save can't be read.
  }
  if (!raw) return { world: randomWorld(), saved: false };
  // say so, and keep a copy: a new town will overwrite it
  try { localStorage.setItem(`${SAVE_KEY}-unopened`, raw); } catch (e) { /* storage full */ }
  return { world: randomWorld(), saved: false, old: true };
}

// --- Keep Safari from zooming the page instead of the map --------------------------
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => e.preventDefault());
}
document.addEventListener('dblclick', (e) => e.preventDefault());
// If Safari zooms the page anyway (it can, whatever the viewport says), put it back so the bottom strip is not lost
if (window.visualViewport) {
  let fixing = false;
  window.visualViewport.addEventListener('resize', () => {
    if (fixing || window.visualViewport.scale <= 1.01) return;
    fixing = true;
    const meta = document.querySelector('meta[name=viewport]');
    const content = meta.getAttribute('content');
    meta.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1.0001, user-scalable=no, viewport-fit=cover'); // a changed tag makes Safari re-fit the page
    setTimeout(() => { meta.setAttribute('content', content); fixing = false; }, 150);
  });
}
const PAN_KEYS = new Set(['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const panKeys = new Set();
const panKeyName = (e) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
window.addEventListener('blur', () => panKeys.clear());
window.addEventListener('keyup', (e) => panKeys.delete(panKeyName(e)));
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    hud.setMode('');
    hud.help.close();
    hud.showOverview(false);
  }
  if (e.target.matches?.('input, textarea') || menu.isOpen || inPhoto()) return;
  const k = panKeyName(e);
  if (PAN_KEYS.has(k) && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (k.startsWith('Arrow')) e.preventDefault();
    panKeys.add(k);
    return;
  }
  if (e.key === 'q' || e.key === 'Q') turnMap(-1);
  else if (e.key === 'e' || e.key === 'E') turnMap(1);
  else if (e.code === 'Space') { e.preventDefault(); if (!match) hud.togglePause(); }
  else if (e.key === '1' && !match) hud.setSpeed(0);
  else if (e.key === '2' && !match) hud.setSpeed(1);
  else if (e.key === '3' && !match) hud.setSpeed(2);
  else if (e.key === 'h' || e.key === 'H') {
    const hq = world?.hq(hud.me);
    if (hq && view?.centerOnCell) {
      view.centerOnCell(hq.x, hq.y);
      ui.selectedId = hq.id;
      hud.select(hq);
    }
  } else if (e.key === 'n' || e.key === 'N') hud.cycleWaiting();
  else if (e.key === 'x' || e.key === 'X') hud.setMode(hud.mode === 'demolish' ? '' : 'demolish');
  else if (e.key === '?' || e.key === '/') hud.toggleHelp();
  else if (e.key === '+' || e.key === '=') view?.cam?.zoomBy(1.25);
  else if (e.key === '-' || e.key === '_') view?.cam?.zoomBy(1 / 1.25);
});

/** Turns the map a quarter turn (-1 left, 1 right) and remembers which way up it is. */
function turnMap(by) {
  if (!view || !view.turn) return;
  const now = view.turn(by);
  try { localStorage.setItem('settlers-turn', String(now)); } catch (e) { /* private mode */ }
}
document.getElementById('turnl').addEventListener('click', () => turnMap(-1));
document.getElementById('turnr').addEventListener('click', () => turnMap(1));
document.getElementById('zoomin').addEventListener('click', () => view?.cam?.zoomBy(1.25));
document.getElementById('zoomout').addEventListener('click', () => view?.cam?.zoomBy(1 / 1.25));
document.getElementById('viewbtn')?.addEventListener('click', toggleView);
document.getElementById('moodbtn')?.addEventListener('click', cycleMood);

// --- Main loop --------------------------------------------------------------------
let last = performance.now();
let time = 0;
/** Moves the game on by `dt` seconds, running no more than `most` ticks. */
function advance(dt, most) {
  if (!match && menu.isOpen) return; // a town against the computer waits for you
  acc += match ? dt : dt * speed;
  let steps = 0;
  const step = () => {
    if (match && !match.step()) return false;
    if (!match) world.step();
    steps++;
    return true;
  };
  while (acc >= DT && steps < most && step()) acc -= DT;
  if (!match) {
    if (steps === most) acc = 0;
    return;
  }
  // the guest runs as fast as it must to stay close behind the host
  while (match.behind > SEND_EVERY + 2 && steps < most) step();
  acc = Math.min(acc, DT);
  match.flush();
  if (match.broken) endMatch(`The two games drifted apart, so the match had to stop. ${match.why} The Match log on this screen has the details.`);
}

function frame(now) {
  // asked for first, so that a fault further down costs one frame and not the whole game
  requestAnimationFrame(frame);
  // the first frame's time can be a little before `last`: never let the clock run backwards
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
  last = now;
  time += dt;
  advance(dt, MAX_STEPS_PER_FRAME);
  stuck = match && match.waiting ? stuck + dt : 0;
  if (stuck > 1) hud.showMessage('Waiting for your friend to catch up…');
  if (match && !match.host) {
    if (now - heard > 3000) hud.showMessage('Waiting for your friend…');
    else if (match.behind > 2 * TICKS_PER_SECOND) hud.showMessage('Catching up…');
  }
  hud.update(dt);
  if (card) card.update();
  signals.update(world);
  const scoutBtn = document.getElementById('scoutbtn'); // only in a game with fog
  scoutBtn.hidden = !(world.fogOn && world.explored[world.viewer]);
  scoutBtn.classList.toggle('on', !!ui.scouting);
  if (threats) threats.update(world, hud.me);
  endScreen.update(world, hud.me);
  sound.update(world, view, hud.me, time, !menu.isOpen && (!!match || speed > 0));
  if (inspect) inspect.update(world, ui, menu.isOpen || !hud.overview.hidden || hud.help.isOpen || hud.research.isOpen);
  ui.marked = hud.marked;
  ui.waiting = hud.waiting;
  ui.guideCell = hud.guideCell ?? -1;
  if (ui.selectedId >= 0 && world.buildings[ui.selectedId].demolished) ui.selectedId = -1;
  if (!menu.isOpen && !inPhoto() && !document.activeElement?.matches?.('input, textarea')) {
    let px = 0;
    let py = 0;
    if (panKeys.has('a') || panKeys.has('ArrowLeft')) px -= 1;
    if (panKeys.has('d') || panKeys.has('ArrowRight')) px += 1;
    if (panKeys.has('w') || panKeys.has('ArrowUp')) py -= 1;
    if (panKeys.has('s') || panKeys.has('ArrowDown')) py += 1;
    if (px || py) {
      const len = Math.hypot(px, py);
      const panSpeed = 560 * dt;
      view.cam.pan((px / len) * panSpeed, (py / len) * panSpeed);
    }
  }
  view.frame(Math.min(1, acc / DT), time, ui);
}

async function boot() {
  const gameCanvas = document.getElementById('game');
  const mapCanvas = document.getElementById('minimap');
  view2d = new View2D(gameCanvas, callbacks, mapCanvas);
  view3d = new View3D(gameCanvas, callbacks, mapCanvas);
  use3d = false;
  view = view2d;
  view3d.setActive(false);
  try { setView(Number(localStorage.getItem('settlers-turn')) || 0, 1, 1); } catch (e) { /* private mode */ }
  threats = new Threats(document.getElementById('threats'), view, (x, y) => view.centerOnCell(x, y));
  inspect = new Inspect(gameCanvas, view);
  const solo = loadOrNew();
  saved = solo.saved;
  start(solo.world);
  card = new Card({ hud, view, ui, world, menu });
  const invited = () => {
    if (!location.hash.startsWith('#join=') || match) return false;
    const code = location.hash.slice(6);
    history.replaceState(null, '', location.pathname);
    menu.join(code);
    return true;
  };
  if (!invited()) menu.open({ canContinue: saved, hard: solo.world.hard, easy: solo.world.easy, notice: solo.old ? OLD_SAVE : '' });
  window.addEventListener('hashchange', invited);
  startAwake();
  // a hidden page gets no frames, but a match has to keep going for the other player
  let ticked = performance.now();
  setInterval(() => {
    const now = performance.now();
    if (document.hidden && match) advance(Math.min(2, (now - ticked) / 1000), 25);
    ticked = now;
  }, 200);
  setInterval(() => { if (match) match.report(); }, 500);
  setInterval(() => { if (speed > 0) save(); }, 5000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  window.addEventListener('pagehide', () => {
    save();
    if (link) link.close();
  });
  document.body.classList.add('ready');
  requestAnimationFrame(frame);
  window.settlers = { get world() { return world; }, get view() { return view; }, get match() { return match; }, ui, hud, menu, save,
    play(options, seed = 20261212) { start(new World(seed, options)); } }; // for screenshots: a game with these World options
}

boot();
