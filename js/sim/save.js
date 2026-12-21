// Saving and loading. A save holds a snapshot of the whole town (snapshot.js), which is
// what lets it open after the rules or the maps have changed. It also holds the seed and
// the player's commands: as the simulation is deterministic, the same version of the game
// can rebuild the town from those alone, if the snapshot won't open.
import { World } from './world.js';
import { takeSnapshot, restore, FORMAT } from './snapshot.js';

export const SAVE_VERSION = 62 // bump when game rules change; saved towns still open, from their snapshot

export function makeSave(world) {
  const save = { v: SAVE_VERSION, seed: world.seed, tick: world.tick, history: [...world.history, ...world.commands.map((c) => ({ t: world.tick + 1, c }))] };
  if (world.hard) save.hard = true; // a save from before there were levels is Normal
  if (world.easy) save.easy = true;
  if (world.fogOn) save.fog = true;
  if (world.openTech) save.openTech = true;
  if (world.party) save.party = world.party; // seats and teams of a game with more than two towns
  if (world.island !== 'green') save.island = world.island; // an older save is a green island
  if (world.resumed) save.resumed = true; // opened from a snapshot, so its history is not the whole story
  save.snap = takeSnapshot(world);
  return save;
}

/** Is this stored save one this build can open? 'none' (nothing there), 'old' (from another version of the rules) or 'ok'. */
export function saveStatus(save) {
  if (!save) return 'none';
  if (typeof save.seed !== 'number') return 'old';
  return save.snap?.f === FORMAT || (save.v === SAVE_VERSION && !save.resumed) ? 'ok' : 'old';
}

export function loadSave(save) {
  if (saveStatus(save) !== 'ok') return null;
  // the same version replays; a later one, or a town already carried over once, opens its snapshot
  if (save.snap && (save.v !== SAVE_VERSION || save.resumed)) {
    try {
      const w = restore(save.snap, World);
      if (w) {
        w.resumed = true;
        w.messages.length = 0;
        w.dust.length = 0;
        w.shots.length = 0;
        return w;
      }
    } catch (e) {
      // nothing else can open it
    }
    return null;
  }
  const w = new World(save.seed, { hard: save.hard === true, easy: save.easy === true, island: save.island, fog: save.fog === true, openTech: save.openTech === true, party: save.party || null });
  const h = save.history || [];
  let k = 0;
  while (w.tick < save.tick) {
    while (k < h.length && h[k].t === w.tick + 1) w.queue(h[k++].c);
    w.step();
  }
  while (k < h.length && h[k].t === w.tick + 1) w.queue(h[k++].c); // given while paused
  w.messages.length = 0;
  w.dust.length = 0;
  w.shots.length = 0;
  return w;
}

/** What the game opens at startup: the snapshot first, as replaying a long town takes many seconds. */
export function openSave(save) {
  if (save?.snap?.f === FORMAT) {
    const w = loadSave({ ...save, resumed: true });
    if (w) return w;
  }
  return loadSave(save);
}
