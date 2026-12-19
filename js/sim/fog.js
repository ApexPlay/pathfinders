// Fog of war, an option chosen at the start. The island begins hidden. Each human player
// uncovers it by growing their border, by where their people walk, and by sending a scout.
// Ground once uncovered stays uncovered.
//
// Who sees what:
//  - against the computer, you alone have fog. The computer plays on the whole map, as it
//    always has: it has no screen to cover, and its plans are made from the full state.
//  - two people against each other each have their own fog: nothing you uncover shows on
//    the other's map, and an attack can only be ordered on a building you have uncovered.
//  - together against the computer, the two allies share one map: either's discoveries are both's.
// Nothing outside this file changes how the rules run; only orders (attack, scout) and what
// is drawn ask whether a cell is uncovered.

export const SIGHT = 3;         // how far past its border, or from a person, a town sees
export const SCOUT_SIGHT = 6;   // a scout sees further
export const BOAT_SIGHT = 5;    // a fishing boat sees this far, so boats uncover the sea
export const SCOUT_STEP = 2;    // ticks for a scout to walk one cell: faster than anyone else
export const SCOUT_WAIT = 40;   // ticks a scout looks about at the far end, before coming home
export const REVEAL_EVERY = 6;  // the town's own sight is refreshed this often

/** Sets up the fog for a new world: `on` false leaves everything in view. */
export function setupFog(w, on) {
  const n = w.map.width * w.map.height;
  w.fogOn = !!on;
  w.explored = [null, null, null, null]; // per player: 1 = uncovered. Allies share one array; the computer has none
  w.exploredVersion = 0;
  w.scouts = [];
  if (!on) return;
  const seen = new Map(); // allies share one array
  for (const p of w.humans) {
    const key = w.party ? w.teamOf(p) : w.coop ? 'coop' : p;
    if (!seen.has(key)) seen.set(key, new Uint8Array(n));
    w.explored[p] = seen.get(key);
  }
  updateFog(w, true);
}

/** Can `player` see this cell? Always, without fog, and for the computer. */
export function uncovered(w, player, cell) {
  if (!w.fogOn) return true;
  const e = w.explored[player];
  return !e || e[cell] === 1;
}

function reveal(w, player, cell, r) {
  const e = w.explored[player];
  if (!e) return;
  const W = w.map.width;
  const cx = cell % W;
  const cy = (cell / W) | 0;
  let changed = false;
  for (let dy = -r; dy <= r; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= w.map.height) continue;
    for (let dx = -r; dx <= r; dx++) {
      const x = cx + dx;
      if (x < 0 || x >= W || dx * dx + dy * dy > r * r) continue;
      const i = y * W + x;
      if (!e[i]) { e[i] = 1; changed = true; }
    }
  }
  if (changed) w.exploredVersion++;
}

/** Called every tick: moves scouts, and now and then uncovers what the towns and their people see. */
export function updateFog(w, force = false) {
  if (!w.fogOn) return;
  for (const s of w.scouts) moveScout(w, s);
  if (w.scouts.some((s) => s.done)) w.scouts = w.scouts.filter((s) => !s.done);
  if (!force && w.tick % REVEAL_EVERY !== 0) return;
  for (const b of w.buildings) {
    if (b.demolished || b.razed || !w.explored[b.player]) continue;
    reveal(w, b.player, b.cell, (b.constructed && b.def.territory ? b.def.territory : 0) + SIGHT);
  }
  for (const f of w.fleet || []) reveal(w, f.player, f.cell, BOAT_SIGHT); // boats see far over the water
  for (const s of w.settlers) {
    if (s.retired || !w.explored[s.player]) continue;
    reveal(w, s.player, s.cell, SIGHT);
  }
}

function moveScout(w, s) {
  s.ticks++;
  if (s.ticks % SCOUT_STEP !== 0) return;
  if (!s.home) {
    if (s.pos < s.path.length) {
      s.cell = s.path[s.pos++];
      reveal(w, s.player, s.cell, SCOUT_SIGHT);
    } else if (++s.wait >= SCOUT_WAIT / SCOUT_STEP) s.home = true;
  } else if (s.pos > 1) s.cell = s.path[--s.pos - 1];
  else s.done = true;
}

/** An order to send a scout to a cell of open land. Returns '' on success, else why not. */
export function sendScout(w, player, x, y) {
  if (!w.fogOn) return 'There is no fog to clear';
  if (!w.explored[player]) return '';
  if (w.scouts.some((s) => s.player === player)) return 'Your scout is still out';
  if (!w.map.isGrass(x, y)) return 'A scout can only walk on open land';
  const hq = w.hq(player);
  const path = w.paths.find(hq.door, w.map.idx(x, y));
  if (!path || path.length === 0) return 'The scout can find no way there';
  w.scouts.push({ player, cell: hq.door, path, pos: 0, wait: 0, home: false, ticks: 0, done: false });
  return '';
}
