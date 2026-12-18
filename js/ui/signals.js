// The Signal button and its panel, for games with another person in them: point at the map,
// say something quick, and (playing together) send goods to your ally.
import { GIFT_GOODS, PING_KINDS, EMOTES } from '../sim/signals.js';
import { goodName } from '../data.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};

export class Signals {
  /** `send(order)` gives an order; `arm(kind)` makes the next map tap a ping of that kind. */
  constructor({ send, arm }) {
    this.send = send;
    this.arm = arm;
    this.btn = $('signalbtn');
    this.panel = $('signals');
    this.sections = {};
    this.build();
    this.btn.addEventListener('click', () => { this.panel.hidden = !this.panel.hidden; });
  }

  build() {
    const row = (label, ...buttons) => el('div', { className: 'sigrow' }, el('b', { textContent: label }), el('div', { className: 'sigbtns' }, ...buttons));
    const button = (text, onClick) => el('button', { type: 'button', textContent: text, onclick: onClick });

    const pings = row('Point at the map', ...Object.entries(PING_KINDS).map(([kind, label]) => button(label, () => { this.panel.hidden = true; this.arm(kind); })));
    const emotes = row('Say something', ...EMOTES.map((text, i) => button(text, () => this.send({ type: 'emote', i }))));
    const select = el('select', { id: 'giftgood', 'aria-label': 'What to send' }, ...GIFT_GOODS.map((g) => el('option', { value: g, textContent: goodName(g) })));
    const gifts = row('Send goods to your ally', select, ...[5, 10, 25].map((n) => button(String(n), () => this.send({ type: 'gift', good: select.value, n }))));
    this.sections = { pings, gifts };
    this.panel.textContent = '';
    this.panel.append(pings, emotes, gifts);
  }

  /** Shows the button only where there is someone to talk to; pings and gifts only when playing together. */
  update(world) {
    const on = !!(world.coop || world.versus);
    this.btn.hidden = !on;
    if (!on) this.panel.hidden = true;
    this.sections.pings.hidden = !world.coop;
    this.sections.gifts.hidden = !world.coop;
  }
}
