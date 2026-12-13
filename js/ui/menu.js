// The start screen: play the computer, or invite or join a friend.
import { host, join, readCode, CODE_LENGTH } from '../net/link.js';
import { SAVE_VERSION } from '../sim/save.js';
import { BUILDINGS, GOODS } from '../data.js';
import { rulesId } from '../net/match.js';
import { matchLog } from '../net/log.js';

const $ = (id) => document.getElementById(id);
const BAD_CODE = `A code is ${CODE_LENGTH} letters and numbers. Check it and try again.`;
const WHY = {
  none: "No game found with that code. Check it, and that your friend's game is still open.",
  version: 'You two have different versions of the game. Both reload the page, then start again.',
  network: 'Could not reach the relay that carries the game. Check your internet connection and try again.',
};

export class Menu {
  /** `on` has: onContinue, onSolo, onConnected(link, isHost), onMessage(msg), onClose. */
  constructor(on) {
    this.on = on;
    this.el = $('start');
    $('buildid').textContent = `Version ${rulesId(SAVE_VERSION, BUILDINGS, GOODS)}`; // both players should see the same
    this.attempt = 0;   // goes up whenever a half-made connection is given up
    this.making = null; // the connection being set up
    $('continue').addEventListener('click', () => on.onContinue());
    $('solo').addEventListener('click', () => on.onSolo());
    $('friend').addEventListener('click', () => this.page('friend'));
    $('showlog').addEventListener('click', () => this.showLog());
    $('clearlog').addEventListener('click', () => { matchLog.clear(); this.showLog(); });
    $('hostgame').addEventListener('click', () => this.host());
    $('joingame').addEventListener('click', () => this.page('join'));
    $('join').addEventListener('click', () => this.join($('codein').value));
    $('codein').addEventListener('keydown', (e) => { if (e.key === 'Enter') this.join(e.target.value); });
    for (const btn of this.el.querySelectorAll('.back')) btn.addEventListener('click', () => this.open());
    for (const btn of this.el.querySelectorAll('[data-copy]')) {
      btn.addEventListener('click', () => this.copy($(btn.dataset.copy).value, btn));
    }
  }

  get isOpen() { return !this.el.hidden; }

  /** The first page. `canContinue`: there is a town to go back to. */
  open({ canContinue = this.canContinue, notice = '' } = {}) {
    this.cancel();
    this.canContinue = canContinue;
    $('continue').hidden = !canContinue;
    $('solo').textContent = canContinue ? 'New town against the computer' : 'Play against the computer';
    $('notice').textContent = notice;
    this.page('home');
  }

  close() { this.el.hidden = true; }

  page(name) {
    this.el.hidden = false;
    for (const p of this.el.querySelectorAll('[data-page]')) p.hidden = p.dataset.page !== name;
    this.status('');
  }

  showLog() {
    this.page('log');
    const text = matchLog.text();
    $('logtext').value = text || 'Nothing yet. A two player game writes its log here.';
    $('logtext').scrollTop = $('logtext').scrollHeight;
  }

  status(text) { $('status').textContent = text; }

  /** Gives up on a connection that was being set up. */
  cancel() {
    this.attempt++;
    if (this.making) this.making.link.close();
    this.making = null;
  }

  async copy(text, btn) {
    const label = btn.textContent;
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = 'Copied';
      setTimeout(() => { btn.textContent = label; }, 1500);
    } catch (e) {
      this.status(text); // no clipboard access: show it, to copy by hand
    }
  }

  handlers(isHost) {
    const mine = this.attempt;
    return {
      onOpen: (link) => {
        if (mine !== this.attempt) return;
        this.making = null; // connected: it is no longer ours to cancel
        this.on.onConnected(link, isHost);
      },
      onMessage: (msg) => this.on.onMessage(msg),
      onClose: () => this.on.onClose(),
      onFail: (why) => { if (mine === this.attempt) this.status(WHY[why] || WHY.network); },
    };
  }

  async host() {
    this.cancel();
    this.page('host');
    $('code').value = '';
    $('invite').value = '';
    this.status('Making your code…');
    const mine = this.attempt;
    try {
      const made = await host(rulesId(SAVE_VERSION, BUILDINGS, GOODS), this.handlers(true));
      if (mine !== this.attempt) { made.link.close(); return; }
      this.making = made;
      $('code').value = made.code;
      $('invite').value = `${location.origin}${location.pathname}#join=${made.code}`;
      this.status('Waiting for your friend…');
    } catch (e) {
      this.status('This browser cannot start a two player game.');
    }
  }

  async join(text) {
    this.cancel();
    this.page('join');
    $('codein').value = text;
    if (!text.trim()) return;
    const code = readCode(text);
    if (!code) { this.status(BAD_CODE); return; }
    $('codein').value = code;
    this.status('Looking for your friend…');
    const mine = this.attempt;
    try {
      const made = await join(rulesId(SAVE_VERSION, BUILDINGS, GOODS), code, this.handlers(false));
      if (mine !== this.attempt) { made.link.close(); return; }
      this.making = made;
    } catch (e) {
      this.status(WHY.network);
    }
  }
}
