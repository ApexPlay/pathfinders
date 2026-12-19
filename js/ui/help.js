// Context-aware Help dialog: diagnoses stuck buildings, bottlenecks, and the current quest.
import { currentQuest, rewardText } from '../sim/quests.js';
import { festivalLeft } from '../sim/festival.js';

const QUEST_CLUES = [
  'Open the Wood & stone tab below. Place a Woodcutter near trees, and a Sawmill on flat grass.',
  'Make sure your Woodcutter can reach trees and your Sawmill has a worker and free carriers.',
  'Build a House (Town tab) to raise your settler cap by 10.',
  'Houses add settlers over time as long as you have room below your cap.',
  'Build a Farm (Food tab) on open flat grass with room around it for wheat fields.',
  'Build a Mill (or Water Mill by a river) to grind grain into flour, then a Bakery to bake bread.',
  'Build a Guard Tower (Army tab) near your border to expand territory and defend it.',
  'A Festival needs 5 bread and 2 honey (from a Beekeeper). Click Festival in the top bar.',
  'Look for dark coal seams on mountainsides and place a Coal Mine on one. Miners also need food!',
  'Build a Weaponsmith (iron + coal → weapons) and a Barracks (Army tab) to train soldiers.',
  'Build benches, lamp posts, flower beds, or fountains (Town tab) — they also extend festivals.',
  'Build more Houses so your population can grow to 40 settlers.',
];

export class Help {
  constructor(el, { onShowBuilding, onOpen, onClose }) {
    this.el = el;
    this.body = document.getElementById('helpbody');
    this.onShowBuilding = onShowBuilding;
    this.onOpen = onOpen;
    this.onClose = onClose;
    document.getElementById('helpbtn').addEventListener('click', () => this.toggle());
    document.getElementById('helpclose').addEventListener('click', () => this.close());
    this.body.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-bid]');
      if (!btn || !this.world) return;
      const b = this.world.buildings[Number(btn.dataset.bid)];
      if (b && !b.demolished) {
        this.close();
        this.onShowBuilding(b);
      }
    });
  }

  get isOpen() { return !this.el.hidden; }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  open() {
    this.el.hidden = false;
    this.onOpen?.();
  }

  close() {
    this.el.hidden = true;
    this.onClose?.();
  }

  update(world, me, hud) {
    this.world = world;
    if (this.el.hidden || !world) return;
    const clues = [];

    // 1. Current quest clue
    const q = currentQuest(world, me);
    if (q) {
      const tip = QUEST_CLUES[q.index] || '';
      clues.push(`<div class="clue goal"><b>Current goal (${q.index + 1}/${q.count}): ${q.text}</b>`
        + `<small>Progress: ${Math.floor(q.have)}/${q.need} · Reward: ${rewardText(q.reward)}</small>`
        + (tip ? `<p>${tip}</p>` : '') + `</div>`);
    }

    // 2. Bottleneck & stuck-town diagnosis
    const notes = [];
    const free = world.idleCarriers(me).length;
    const pop = world.population(me);
    const cap = world.maxSettlers(me);
    if (free === 0 && pop >= cap) {
      notes.push(['No free carriers', 'All carriers are busy and housing is full. Build a House to grow your workforce.']);
    } else if (free === 0) {
      notes.push(['All carriers busy', 'Carriers are hauling goods. Waiting a moment or building a House helps.']);
    }

    const tools = world.stored('iron_tool', me) + world.stored('copper_tool', me);
    const needTools = hud.waitingIds.some((id) => hud.waitingKind(world.buildings[id]) === 'tool');
    if (tools === 0 && needTools) {
      notes.push(['Out of tools', 'Your HQ forges spare tools slowly. Build a Smelter + Toolsmith (Metal tab) for steady tools.']);
    }

    const needFood = world.buildings.some((b) => b.player === me && b.constructed && !b.demolished && b.def.eats && hud.waitingKind(b) === 'materials');
    if (needFood) {
      notes.push(['Miners need food', 'Mines require bread, meat, fish, cheese, or butter before miners can dig.']);
    }

    const cutOff = hud.waitingIds.filter((id) => hud.waitingKind(world.buildings[id]) === 'cutoff');
    if (cutOff.length > 0) {
      notes.push(['Blocked doorway', 'Some buildings cannot be reached by carriers. Demolish whatever blocks their front tile.']);
    }

    const noWood = !world.buildings.some((b) => b.player === me && !b.demolished && b.typeId === 'woodcutter');
    const noSaw = !world.buildings.some((b) => b.player === me && !b.demolished && b.typeId === 'sawmill');
    if (noWood || noSaw) {
      notes.push(['Start your timber chain', 'Build a Woodcutter near trees and a Sawmill to turn logs into planks.']);
    }

    if (festivalLeft(world, me) > 0) {
      notes.push(['Festival active (+20% speed)', 'Everyone is working 20% faster until the celebration ends.']);
    }

    let html = clues.join('');
    html += '<section><h3>Stuck clues</h3>';
    if (notes.length === 0 && hud.waitingIds.length === 0) {
      html += '<p class="ok">Everything looks healthy! No buildings are stuck right now.</p>';
    } else {
      for (const [title, body] of notes) {
        html += `<div class="clue"><b>${title}</b><p>${body}</p></div>`;
      }
      if (hud.waitingIds.length > 0) {
        html += '<div class="waitlist"><b>Waiting buildings (click to jump):</b>';
        for (const id of hud.waitingIds.slice(0, 6)) {
          const b = world.buildings[id];
          const reason = hud.waitingKind(b);
          html += `<button type="button" data-bid="${b.id}"><span>${b.name}</span><small>${reason}</small></button>`;
        }
        if (hud.waitingIds.length > 6) html += `<small class="more">+${hud.waitingIds.length - 6} more (press N to cycle)</small>`;
        html += '</div>';
      }
    }
    html += '</section>';

    html += '<section><h3>Basics &amp; shortcuts</h3><ul>'
      + '<li><b>Roads &amp; carriers</b> are automatic — place buildings with an open front doorway tile.</li>'
      + '<li><b>Gatherers</b> (Woodcutter, Stonecutter, Hunter, Fisher) need resources inside their radius ring.</li>'
      + '<li><b>Borders</b> expand when a <b>Guard Tower</b> is built and manned by a soldier (Barracks train soldiers; Watchtowers shoot intruders without claiming land).</li>'
      + '<li><b>Keys</b>: <code>WASD</code>/Arrows pan · <code>Q</code>/<code>E</code> rotate · <code>+</code>/<code>-</code> zoom · <code>Space</code> pause · <code>1</code>–<code>3</code> speed · <code>H</code> HQ · <code>N</code> next waiting · <code>X</code> demolish · <code>?</code> help</li>'
      + '</ul></section>';

    if (this.lastHtml !== html) {
      this.lastHtml = html;
      this.body.innerHTML = html;
    }
  }
}
