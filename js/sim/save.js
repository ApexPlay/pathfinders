// Saving and loading. Because the simulation is deterministic, a save is just
// the seed, how far the game got, and the list of commands the player gave.
// Loading replays those commands on a fresh world. This keeps saves tiny.
import { World } from './world.js';

export const SAVE_VERSION = 31 // bump when game rules change, since saves are replayed;

export function makeSave(world) {
  const save = { v: SAVE_VERSION, seed: world.seed, tick: world.tick, history: [...world.history, ...world.commands.map((c) => ({ t: world.tick + 1, c }))] };
  if (world.hard) save.hard = true; // a save from before there were levels is Normal
  return save;
}

/** Is this stored save one this build can open? 'none' (nothing there), 'old' (from another version of the rules) or 'ok'. */
export function saveStatus(save) {
  if (!save) return 'none';
  return save.v === SAVE_VERSION && typeof save.seed === 'number' ? 'ok' : 'old';
}

export function loadSave(save) {
  if (!save || save.v !== SAVE_VERSION || typeof save.seed !== 'number') return null;
  const w = new World(save.seed, { hard: save.hard === true });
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
