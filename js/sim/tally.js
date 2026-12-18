// What the end-of-game screen shows: how long the game took, what each player built and won,
// and how the two sides compared along the way. It only counts; nothing in the game reads it.
import { cnt } from './building.js';
import { troopOf } from '../data.js';

const SAMPLE_EVERY = 300; // every 30 seconds to begin with
const MAX_ROWS = 240;     // past this every other row is dropped, so a long game stays small

export function newTally() {
  return {
    end: 0,                  // the tick the game was decided on; -1 if that was before anyone counted
    built: [0, 0, 0, 0],     // buildings finished, by player
    battles: [0, 0, 0, 0],   // buildings taken or wrecked, and assaults held off, by player
    every: SAMPLE_EVERY,
    rows: [],                // [tick, buildings of side 1, of side 2, army of side 1, army of side 2]
  };
}

/** [tick, side 1's buildings, side 2's, side 1's army, side 2's army]. An ally is on side 1. */
export function measure(world) {
  const row = [world.tick, 0, 0, 0, 0];
  const side = (player) => (world.teamOf(player) === 2 ? 2 : 1);
  for (const b of world.buildings) {
    if (!b.player || b.demolished || b.razed || !b.constructed) continue;
    const k = side(b.player);
    row[k]++;
    if (world.isHq(b)) row[k + 2] += cnt(b.stockOut, 'soldier') + cnt(b.stockOut, 'archer');
    if (world.isHq(b) || troopOf(b.def)) row[k + 2] += b.garrison.length;
  }
  for (const s of world.settlers) {
    if (s.retired || s.home >= 0 || (s.role !== 'soldier' && s.role !== 'archer')) continue;
    row[side(s.player) + 2]++;
  }
  return row;
}

/** Called once a tick, after everything has moved. */
export function updateTally(world) {
  const t = world.tally;
  if (t.end) return;
  if (world.result) t.end = world.tick;
  else if (world.tick % t.every !== 0) return;
  t.rows.push(measure(world));
  if (t.rows.length > MAX_ROWS) {
    t.every *= 2;
    t.rows = t.rows.filter((r) => r[0] % t.every === 0 || r[0] === t.end);
  }
}
