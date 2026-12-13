// The start screen: play the computer, or invite or join a friend.
import { host, join } from '../net/link.js';
import { SAVE_VERSION } from '../sim/save.js';

const $ = (id) => document.getElementById(id);
const BAD_CODE = "That doesn't look like a whole code. Copy it again and paste all of it.";
const OLD = 'You two have different versions of the game. Both reload the page, then start again.';
const FAILED = 'Could not connect. Try again, ideally with both of you on the same Wi-Fi.';

export class Menu {
  /** `on` has: onContinue, onSolo, onConnected(link, isHost), onMessage(msg), onClose. */
  constructor(on) {
    this.on = on;
    this.el = $('start');
    this.attempt = 0;   // goes up whenever a half-made connection is given up
    this.making = null; // the connection being set up
    $('continue').addEventListener('click', () => on.onContinue());
    $('solo').addEventListener('click', () => on.onSolo());
    $('friend').addEventListener('click', () => this.page('friend'));
    $('hostgame').addEventListener('click', () => this.host());
    $('joingame').addEventListener('click', () => this.page('join'));
    $('accept').addEventListener('click', () => this.accept());
    $('join').addEventListener('click', () => this.join($('invitein').value));
    for (const btn of this.el.querySelectorAll('.back')) btn.addEventListener('click', () => this.open());
    for (const btn of this.el.querySelectorAll('[data-copy]')) {
      btn.addEventListener('click', () => this.copy($(btn.dataset.copy), btn));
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

  status(text) { $('status').textContent = text; }

  /** Gives up on a connection that was being set up. */
  cancel() {
    this.attempt++;
    if (this.making) this.making.link.close();
    this.making = null;
  }

  async copy(field, btn) {
    field.select();
    try {
      await navigator.clipboard.writeText(field.value);
      btn.textContent = 'Copied';
      setTimeout(() => { btn.textContent = 'Copy'; }, 1500);
    } catch (e) {
      // no clipboard access: the text is selected, ready to copy by hand
    }
  }

  handlers(isHost) {
    const mine = this.attempt;
    let open = false;
    return {
      onOpen: (link) => {
        if (mine !== this.attempt) return;
        open = true;
        this.making = null; // connected: it is no longer ours to cancel
        this.on.onConnected(link, isHost);
      },
      onMessage: (msg) => this.on.onMessage(msg),
      onClose: () => {
        if (open) this.on.onClose();
        else if (mine === this.attempt) this.status(FAILED);
      },
    };
  }

  async host() {
    this.cancel();
    this.page('host');
    $('invite').value = '';
    $('replyin').value = '';
    this.status('Making your invite…');
    const mine = this.attempt;
    try {
      const made = await host(SAVE_VERSION, this.handlers(true));
      if (mine !== this.attempt) { made.link.close(); return; }
      this.making = made;
      $('invite').value = `${location.origin}${location.pathname}#join=${made.invite}`;
      this.status('');
    } catch (e) {
      this.status('This browser cannot start a two player game.');
    }
  }

  async accept() {
    if (!this.making) return;
    this.status('Connecting…');
    try {
      await this.making.accept($('replyin').value);
    } catch (e) {
      this.status(BAD_CODE);
    }
  }

  async join(text) {
    this.cancel();
    this.page('join');
    $('invitein').value = text;
    $('replybox').hidden = true;
    if (!text.trim()) return;
    this.status('Reading the invite…');
    const mine = this.attempt;
    try {
      const made = await join(SAVE_VERSION, text, this.handlers(false));
      if (mine !== this.attempt) { made.link.close(); return; }
      this.making = made;
      $('reply').value = made.reply;
      $('replybox').hidden = false;
      this.status('Send that code back. The game starts when your friend enters it.');
    } catch (e) {
      this.status(e.message === 'version' ? OLD : BAD_CODE);
    }
  }
}
