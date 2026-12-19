// The Research panel: your points, and each step of the tree with what it opens up and a button to buy it.
import { TECHS, TECH_GROUPS, BUILDINGS } from '../data.js';
import { MASTERY, researchOf, whyNot, allResearched, masteryLevel, masteryCost } from '../sim/research.js';

const names = (ids) => ids.map((id) => BUILDINGS[id].name).join(', ');

export class ResearchPanel {
  /** `send(command)` gives an order; `onOpen` lets the HUD close the panels that would overlap this one. */
  constructor(root, send, onOpen) {
    this.root = root;
    this.send = send;
    this.onOpen = onOpen;
    this.body = root.querySelector('#researchbody');
    this.points = root.querySelector('#researchpoints');
    this.button = document.getElementById('researchbtn');
    this.html = '';
    this.button.addEventListener('click', () => this.show(this.root.hidden));
    root.querySelector('#researchclose').addEventListener('click', () => this.show(false));
    this.body.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-tech]');
      if (b && !b.disabled) this.send({ type: 'research', tech: b.dataset.tech });
    });
  }

  get isOpen() { return !this.root.hidden; }

  show(open) {
    if (open) this.onOpen?.();
    this.root.hidden = !open;
    this.button.classList.toggle('on', open);
    this.html = '';
  }

  content(world, me) {
    const r = researchOf(world, me);
    const libraries = world.buildings.filter((b) => b.typeId === 'library' && b.player === me && b.constructed && !b.demolished && !b.razed);
    const working = libraries.filter((b) => b.workerInside).length;
    const row = (id, depth) => {
      const t = TECHS[id];
      const done = r.done.includes(id);
      const why = done ? '' : whyNot(world, me, id);
      const ready = !done && why === '';
      const blocked = !done && t.needs.some((n) => !r.done.includes(n));
      const need = t.needs.length ? `Needs ${t.needs.map((n) => TECHS[n].name).join(' and ')}. ` : '';
      const state = done ? '<span>Done</span>' : `<button type="button" data-tech="${id}"${ready ? ' class="buy"' : ' disabled'}>${t.cost} points</button>`;
      return `<div class="tech d${depth} ${done ? 'done' : blocked ? 'locked' : ''}"><div class="what"><b>${t.name}</b>`
        + `<small>Opens ${t.gives}.</small><small>${t.unlocks.length ? `${names(t.unlocks)}. ` : ''}${done ? '' : need}</small></div>${state}</div>`;
    };
    // a tree for each group: a step sits under the step it needs in its own group, and is indented one more
    const tree = (id, depth) => row(id, depth)
      + Object.keys(TECHS).filter((c) => TECHS[c].group === TECHS[id].group && TECHS[c].needs.find((n) => TECHS[n].group === TECHS[id].group) === id).map((c) => tree(c, depth + 1)).join('');
    const rows = TECH_GROUPS.map((g) => {
      const ids = Object.keys(TECHS).filter((id) => TECHS[id].group === g);
      const roots = ids.filter((id) => !TECHS[id].needs.some((n) => TECHS[n].group === g));
      const left = ids.filter((id) => r.done.includes(id)).length;
      return `<h4>${g} <span>${left}/${ids.length}</span></h4>` + roots.map((id) => tree(id, 0)).join('');
    }).join('');
    const unlocked = allResearched(world, me);
    const masteryRows = Object.entries(MASTERY).map(([id, m]) => {
      const lv = masteryLevel(world, me, id);
      const cost = masteryCost(world, me, id);
      const ready = unlocked && whyNot(world, me, id) === '';
      const lvText = id !== 'scholar_festival' && lv > 0 ? ` (Lv ${lv})` : '';
      return `<div class="tech ${unlocked ? '' : 'locked'}"><div class="what"><b>${m.name}${lvText}</b>`
        + `<small>${m.desc}.</small></div><button type="button" data-tech="${id}"${ready ? ' class="buy"' : ' disabled'}>${cost} points</button></div>`;
    }).join('');
    const intro = libraries.length === 0
      ? '<p>Build a Library (under Town). Its scholar makes a research point about every 25 seconds; spend the points here. Upgrade the Library, up to three times, to research faster.</p>'
      : `<p>${working ? 'Your scholar is working' : 'Your Library has no scholar yet'}: ${Math.round(25 * (0.7 ** libraries[0].level))} seconds a point (level ${libraries[0].level} of 3). Upgrade the Library to go faster.</p>`;
    return intro + rows + `<p style="margin-top:10px"><b>Mastery</b>${unlocked ? ' — spend surplus points:' : ' — unlocks once all research is done:'}</p>` + masteryRows;
  }

  update(world, me) {
    const r = researchOf(world, me);
    // the button glows when a step (or unlocked mastery) can be bought
    const buyable = [...Object.keys(TECHS), ...Object.keys(MASTERY)].some((id) => whyNot(world, me, id) === '');
    this.button.classList.toggle('glow', buyable);
    this.button.textContent = r.points > 0 ? `Research ${r.points}` : 'Research';
    if (this.root.hidden) return;
    this.points.textContent = `${r.points} point${r.points === 1 ? '' : 's'}`;
    const html = this.content(world, me);
    if (html !== this.html) { this.html = html; this.body.innerHTML = html; }
  }
}
