// The screen after the game is decided: how it went, with Play again and Menu buttons.
// It only reads the world (see sim/tally.js and world.stats); nothing in the game reads it.
import { GOODS } from '../data.js';
import { TICKS_PER_SECOND } from '../sim/world.js';
import { townName, didWin } from './names.js';

export const clock = (ticks) => {
  const s = Math.floor(ticks / TICKS_PER_SECOND);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
};

/** The rows of the summary, from player `me`'s side. */
export function summary(world, me) {
  const mine = world.statsOf(me);
  const produced = Object.keys(GOODS).reduce((n, g) => n + (mine[g] || 0), 0);
  const settlers = world.settlers.filter((s) => !s.retired && s.player === me).length;
  const left = world.teamOf(me) === world.teamOf(1) ? 'yourKilled' : 'enemyKilled';
  const took = world.teamOf(me) === world.teamOf(1) ? 'enemyKilled' : 'yourKilled';
  const t = world.tally;
  const standing = world.party && world.winner
    ? [['Winner', world.players.filter((p) => world.teamOf(p) === world.winner).map((p) => townName(world, p, me)).join(' and ')]]
    : [];
  return [
    ...standing,
    ['Time played', clock(t.end > 0 ? t.end : world.tick)],
    ['Settlers', settlers],
    ['Buildings built', t.built[me] || 0],
    ['Goods produced', produced],
    ['Soldiers lost', world.stats[left] || 0],
    ['Enemy soldiers killed', world.stats[took] || 0],
  ];
}

export class EndScreen {
  constructor(el, { onAgain = () => {}, onMenu = () => {} } = {}) {
    this.el = el;
    this.shown = false;
    this.on = { onAgain, onMenu };
  }

  reset() { this.shown = false; this.el.hidden = true; }

  update(world, me) {
    if (!world.result || this.shown) return;
    this.shown = true;
    const won = didWin(world, me);
    const rows = summary(world, me).map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
    this.el.className = `panel ${won ? 'won' : 'lost'}`;
    this.el.innerHTML = `<h2>${won ? 'Victory!' : 'Defeat'}</h2><table>${rows}</table>`
      + '<div class="row"><button type="button" data-do="again">Play again</button>'
      + '<button type="button" data-do="menu" class="quiet">Menu</button></div>';
    this.el.querySelector('[data-do=again]').addEventListener('click', () => this.on.onAgain());
    this.el.querySelector('[data-do=menu]').addEventListener('click', () => this.on.onMenu());
    this.el.hidden = false;
    const banner = document.getElementById('result'); // the summary says it already
    if (banner) banner.hidden = true;
  }
}
