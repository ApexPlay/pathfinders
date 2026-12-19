// The Signal button and its panel, for games with another person in them: point at the map,
// say something quick, send goods to an ally, and trade in 2-player games (paused during attacks).
import { GIFT_GOODS, PING_KINDS, EMOTES, inCombat } from '../sim/signals.js';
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
    this.lastTrades = '';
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

    const qty = (id, label) => el('select', { id, className: 'qty', 'aria-label': label }, ...[5, 10, 25].map((n) => el('option', { value: n, textContent: String(n) })));
    const goodSel = (id, label, defIdx) => {
      const s = el('select', { id, 'aria-label': label }, ...GIFT_GOODS.map((g) => el('option', { value: g, textContent: goodName(g) })));
      s.selectedIndex = defIdx;
      return s;
    };
    const giveN = qty('tradegiven', 'Amount to give');
    const giveG = goodSel('tradegiveg', 'Good to give', 0);
    const wantN = qty('tradewantn', 'Amount to ask for');
    const wantG = goodSel('tradewantg', 'Good to ask for', 1);
    const toSel = el('select', { id: 'tradeto', 'aria-label': 'Trade with', hidden: true });
    const offerBtn = button('Offer', () => this.send({
      type: 'offer',
      to: Number(toSel.value) || 0,
      giveGood: giveG.value,
      giveN: Number(giveN.value),
      wantGood: wantG.value,
      wantN: Number(wantN.value),
    }));
    const tradeWarn = el('small', { className: 'trade-warn', textContent: 'No trading during an attack', hidden: true });
    const tradeList = el('div', { className: 'trade-list' });
    const tradeRow = el('div', { className: 'sigrow' },
      el('b', { textContent: 'Trade' }),
      tradeWarn,
      el('div', { className: 'trade-form' }, toSel, giveN, giveG, el('span', { textContent: 'for' }), wantN, wantG, offerBtn),
      tradeList);

    this.sections = { pings, gifts, tradeRow, tradeWarn, tradeList, offerBtn, toSel };
    this.panel.textContent = '';
    this.panel.append(pings, emotes, gifts, tradeRow);
  }

  /** Shows the button only where there is someone to talk to; pings and gifts only when playing together. */
  update(world) {
    const others = world.party ? world.humans.filter((p) => p !== world.viewer) : [];
    const on = !!(world.coop || world.versus || others.length);
    this.btn.hidden = !on;
    if (!on) { this.panel.hidden = true; return; }
    const ally = world.party && world.humans.includes(world.allyOf(world.viewer));
    this.sections.pings.hidden = !(world.coop || ally);
    this.sections.gifts.hidden = !(world.coop || ally);
    // with several people to deal with, pick who the offer is for
    const sel = this.sections.toSel;
    sel.hidden = others.length < 2;
    const names = others.map((p) => `${p}:${world.foes(world.viewer, p) ? 'Player' : 'Ally'} ${p}`).join(',');
    if (sel.dataset.names !== names) {
      sel.dataset.names = names;
      sel.replaceChildren(...others.map((p) => el('option', { value: p, textContent: `${world.foes(world.viewer, p) ? 'Player' : 'Ally'} ${p}` })));
    }

    const fighting = inCombat(world);
    this.sections.tradeWarn.hidden = !fighting;
    this.sections.offerBtn.disabled = fighting;

    const me = world.viewer;
    const trades = (world.signals?.trades || []).filter((t) => t.from === me || t.to === me);
    const incoming = trades.filter((t) => t.to === me).length;
    const label = incoming > 0 ? `Signal (${incoming})` : 'Signal';
    if (this.btn.textContent !== label) this.btn.textContent = label;
    this.btn.classList.toggle('on', incoming > 0);

    const key = `${fighting ? 1 : 0}|${trades.map((t) => `${t.id}:${t.from}`).join(',')}`;
    if (key === this.lastTrades) return;
    this.lastTrades = key;
    this.sections.tradeList.replaceChildren(...trades.map((t) => {
      const desc = `${t.giveN} ${goodName(t.giveGood).toLowerCase()} for ${t.wantN} ${goodName(t.wantGood).toLowerCase()}`;
      if (t.to === me) {
        const acc = el('button', { type: 'button', textContent: 'Accept', disabled: fighting, onclick: () => this.send({ type: 'acceptTrade', id: t.id }) });
        const dec = el('button', { type: 'button', textContent: 'Decline', onclick: () => this.send({ type: 'declineTrade', id: t.id }) });
        return el('div', { className: 'trade-item' }, el('span', { textContent: `Offered: ${desc}` }), el('div', { className: 'sigbtns' }, acc, dec));
      }
      const can = el('button', { type: 'button', textContent: 'Cancel', onclick: () => this.send({ type: 'declineTrade', id: t.id }) });
      return el('div', { className: 'trade-item' }, el('span', { textContent: `Your offer: ${desc}` }), can);
    }));
  }
}
