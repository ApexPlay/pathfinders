// A friend who leaves a game they were playing: the computer carries on with their town. Only the host
// can order this (it is how every player's game learns of it at the same tick). Deterministic like the rest of js/sim/.
import { FIRST_BUILD, levelOf } from './enemy.js';
import { DEFENDER_HP, ARCHER_HP } from './military.js';

export function handOver(world, seat, by) {
  if (by !== 1) return 'Only the host can do that';
  if (!world.humans.includes(seat) || seat === 1 || world.out[seat] || world.enemies.has(seat) || !world.hq(seat)) return '';
  const level = levelOf(world);
  world.enemies.set(seat, {
    hqId: world.hq(seat).id, raids: 0, nextRaid: world.tick + level.firstRaid, nextBuild: world.tick + FIRST_BUILD,
    wary: false, towers: 0, nextExpand: world.tick + level.firstExpand, defenderHp: DEFENDER_HP, archerHp: ARCHER_HP,
  });
  for (const p of world.humans) if (p !== seat && !world.out[p]) world.say(p, `Player ${seat} left. The computer is playing their town now`);
  return '';
}
