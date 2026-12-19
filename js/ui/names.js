// Who is who on screen: names for the towns of a game, and whether a player's side won.

/** "You", "Player 2" for another person, "Computer 3" for a computer player. */
export function townName(world, player, me) {
  if (player === me) return 'You';
  return world.humans.includes(player) ? `Player ${player}` : `Computer ${player}`;
}

/** Did `me`'s side win? `result` is told from player 1's side; `winner` (a team) is not. */
export function didWin(world, me) {
  if (world.winner) return world.teamOf(me) === world.winner;
  return (world.result === 'won') === (world.teamOf(me) === world.teamOf(1));
}

/** In a party: the towns still standing, by name. */
export function standing(world, me) {
  return world.players.filter((p) => !world.out[p]).map((p) => townName(world, p, me));
}
