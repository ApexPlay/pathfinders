// The start screen: play the computer, or invite or join a friend, to play each other
// or together against the computer. Against the computer, pick Easy, Normal or Hard.
import { host, join, readCode, CODE_LENGTH } from '../net/link.js';
import { SAVE_VERSION } from '../sim/save.js';
import { BUILDINGS, GOODS } from '../data.js';
import { rulesId } from '../net/match.js';
import { matchLog } from '../net/log.js';
import { awakeSupported, awakeWanted, setAwake } from './awake.js';
import { buildTownPage } from './town.js';
import { ISLANDS, ISLAND_IDS, islandId } from '../sim/islands.js';
import { lookOf } from '../view/islandlook.js';

// The release number players see. The ApexPlay home page reads it from this line.
const RELEASE = '1.0';

const ISLAND_KEY = 'settlers-island';
const FOG_KEY = 'settlers-fog';

const $ = (id) => document.getElementById(id);
const BAD_CODE = `A code is ${CODE_LENGTH} letters and numbers. Check it and try again.`;
const WHY = {
  none: "No game found with that code. Check it, and that your friend's game is still open.",
  version: 'You two have different versions of the game. Both reload the page, then start again.',
  full: "That game already has all its players, or it has started. Ask the host to check the lobby, then try again.",
  network: 'Could not reach the relay that carries the game. Check your internet connection and try again.',
};

export class Menu {
  /**
   * `on` has: onContinue, onSolo(level), onConnected(link, isHost, setup), onMessage(msg), onClose.
   * `setup` is what the host chose: { coop, hard, easy, island, fog }.
   */
  constructor(on) {
    this.on = on;
    this.el = $('start');
    $('buildid').textContent = `Version ${RELEASE} (build ${rulesId(SAVE_VERSION, BUILDINGS, GOODS)})`; // both players should see the same
    this.attempt = 0;   // goes up whenever a half-made connection is given up
    this.making = null; // the connection being set up
    $('continue').addEventListener('click', () => on.onContinue());
    buildTownPage($('townform'), (town) => on.onTown?.(town));
    $('townbtn').addEventListener('click', () => this.page('town'));
    $('photobtn').addEventListener('click', () => on.onPhoto?.());
    $('controlsbtn').addEventListener('click', () => this.page('controls'));
    // the kind of island the next game is played on, kept between visits
    this.island = 'green';
    try { this.island = islandId(localStorage.getItem(ISLAND_KEY)); } catch (e) { /* no storage */ }
    for (const id of ISLAND_IDS) { // one chip for each kind of island, with a dot of its colour
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.dataset.island = id;
      chip.setAttribute('role', 'radio');
      const dot = document.createElement('i');
      dot.style.background = `rgb(${lookOf(id).lush.map((v) => Math.round(v * 255)).join(',')})`;
      chip.append(dot, ISLANDS[id].name.replace('Island chain', 'Chain'));
      chip.addEventListener('click', () => this.chooseIsland(id));
      $('islands').append(chip);
    }
    this.chooseIsland(this.island);
    // fog of war, kept between visits too
    this.fog = false;
    try { this.fog = localStorage.getItem(FOG_KEY) === 'on'; } catch (e) { /* no storage */ }
    $('fogbtn').addEventListener('click', () => this.chooseFog(!this.fog));
    this.chooseFog(this.fog);
    this.levelFor = 'solo'; // what the Normal / Hard page is choosing for: 'solo' or 'coop'
    this.setup = { coop: false, hard: false };
    $('solo').addEventListener('click', () => this.chooseLevel('solo'));
    $('hostcoop').addEventListener('click', () => this.chooseLevel('coop'));
    for (const level of ['easy', 'normal', 'hard']) {
      $(level).addEventListener('click', () => {
        if (this.levelFor === 'solo') on.onSolo(level);
        else this.host({ coop: true, hard: level === 'hard', easy: level === 'easy', island: this.island, fog: this.fog });
      });
    }
    $('friend').addEventListener('click', () => this.page('friend'));
    this.party = { seats: ['computer', 'computer', 'empty'], mode: 'ffa', level: 'normal' };
    $('party').addEventListener('click', () => { this.page('party'); this.drawParty(); });
    for (const b of this.el.querySelectorAll('[data-seat]')) {
      b.addEventListener('click', () => { const s = this.party.seats; const k = Number(b.dataset.seat); s[k] = { computer: 'friend', friend: 'empty', empty: 'computer' }[s[k]]; this.drawParty(); });
    }
    $('partymode').addEventListener('click', () => { const m = this.partyModes(); this.party.mode = m[(m.indexOf(this.party.mode) + 1) % m.length]; this.drawParty(); });
    for (const b of $('partylevel').children) b.addEventListener('click', () => { this.party.level = b.dataset.level; this.drawParty(); });
    $('startparty').addEventListener('click', () => {
      const config = this.partyConfig();
      if (config.friends > 0) this.host(null, config);
      else on.onParty?.(config);
    });
    $('joinparty').addEventListener('click', () => this.page('join')); // a friend of someone else's party joins with their code
    $('lobbystart').addEventListener('click', () => this.startParty());
    const awake = $('awake'); // only where the browser can keep the screen on
    const awakeLabel = () => { awake.textContent = `Keep screen on: ${awakeWanted() ? 'on' : 'off'}`; };
    if (awakeSupported()) { awake.hidden = false; awakeLabel(); }
    awake.addEventListener('click', () => { setAwake(!awakeWanted()); awakeLabel(); });
    $('showlog').addEventListener('click', () => this.showLog());
    $('clearlog').addEventListener('click', () => { matchLog.clear(); this.showLog(); });
    $('hostgame').addEventListener('click', () => this.host({ coop: false, hard: false, island: this.island, fog: this.fog }));
    $('joingame').addEventListener('click', () => this.page('join'));
    $('join').addEventListener('click', () => this.join($('codein').value));
    $('codein').addEventListener('keydown', (e) => { if (e.key === 'Enter') this.join(e.target.value); });
    for (const btn of this.el.querySelectorAll('.back')) btn.addEventListener('click', () => this.open());
    for (const btn of this.el.querySelectorAll('[data-copy]')) {
      btn.addEventListener('click', () => this.copy($(btn.dataset.copy).value, btn));
    }
  }

  get isOpen() { return !this.el.hidden; }

  /** What the party page has chosen, as World options: seat 1 is you, then every seat that is not empty. */
  partyConfig() {
    const taken = this.party.seats.filter((s) => s !== 'empty');
    const seats = ['human', ...taken.map((s) => (s === 'friend' ? 'human' : 'ai'))];
    const teams = this.party.mode === 'teams' && seats.length === 4 ? [1, 1, 2, 2]
      : this.party.mode === 'coop' ? seats.map((s) => (s === 'human' ? 1 : 2)) // every person on one team, the computer towns on the other
        : seats.map((_, i) => i + 1);
    return { seats, teams, level: this.party.level, friends: taken.filter((s) => s === 'friend').length };
  }

  /** The ways this party can play: every town for itself, two teams of two (4 towns), or people together against the computer. */
  partyModes() {
    const t = this.party.seats.filter((s) => s !== 'empty');
    const modes = ['ffa'];
    if (t.length === 3) modes.push('teams');
    if (t.includes('friend') && t.includes('computer')) modes.push('coop');
    return modes;
  }

  drawParty() {
    const p = this.party;
    const taken = p.seats.filter((s) => s !== 'empty').length;
    p.seats.forEach((s, k) => { $(`seat${k}`).textContent = `Town ${k + 2}: ${s === 'empty' ? 'none' : s === 'friend' ? 'Friend' : 'Computer'}`; });
    const modes = this.partyModes();
    if (!modes.includes(p.mode)) p.mode = 'ffa';
    $('partymode').textContent = { ffa: 'Every town for itself', teams: 'Two teams of two', coop: 'Co-op: friends together against the computer' }[p.mode];
    $('partymode').disabled = modes.length < 2;
    $('partynote').textContent = p.mode === 'teams'
      ? 'You and the first computer town against the other two. The last team standing wins.'
      : p.mode === 'coop' ? 'You and your friends are one team against the computer towns. Win by capturing every computer headquarters or stronghold.'
      : taken === 0 ? 'Add at least one town to play against.' : 'The last town standing wins. Capture a headquarters or stronghold to knock a town out.';
    for (const b of $('partylevel').children) b.classList.toggle('on', b.dataset.level === p.level);
    $('startparty').disabled = taken === 0;
  }

  /** Turns fog of war on or off for the next game. */
  chooseFog(on) {
    this.fog = !!on;
    try { localStorage.setItem(FOG_KEY, this.fog ? 'on' : 'off'); } catch (e) { /* storage unavailable */ }
    $('fogbtn').setAttribute('aria-checked', String(this.fog));
    $('fognote').textContent = this.fog ? 'The island starts hidden: grow your border, send a scout or sail a boat to uncover it' : 'Off: you see the whole island from the start';
  }

  /** Picks the island kind for the next game and says what it is like. */
  chooseIsland(id) {
    this.island = islandId(id);
    try { localStorage.setItem(ISLAND_KEY, this.island); } catch (e) { /* storage unavailable */ }
    for (const chip of $('islands').children) chip.setAttribute('aria-checked', String(chip.dataset.island === this.island));
    $('islandnote').textContent = ISLANDS[this.island].blurb;
  }

  /** The first page. `canContinue`: there is a town to go back to; `hard`: it is a Hard one. */
  open({ canContinue = this.canContinue, hard = this.hard, easy = this.easy, notice = '' } = {}) {
    $('photobtn').hidden = !canContinue; // a picture needs a town to take it of
    this.easy = easy;
    this.cancel();
    this.canContinue = canContinue;
    this.hard = hard;
    $('continue').hidden = !canContinue;
    $('continue').textContent = `Continue${hard ? ' (Hard)' : easy ? ' (Easy)' : ''}`;
    $('solo').textContent = canContinue ? 'New solo game' : 'Play solo';
    $('notice').textContent = notice;
    this.page('home');
  }

  close() { this.el.hidden = true; }

  page(name) {
    this.el.hidden = false;
    for (const p of this.el.querySelectorAll('[data-page]')) p.hidden = p.dataset.page !== name;
    this.status('');
  }

  /** Easy, Normal or Hard, for a game against the computer alone ('solo') or with a friend ('coop'). */
  chooseLevel(what) {
    this.levelFor = what;
    this.page('level');
    $('levelfor').textContent = what === 'solo'
      ? 'How strong should the computer be?'
      : 'You and your friend each build a town, side by side, against the computer. How strong should it be?';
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
        this.on.onConnected(link, isHost, this.setup);
      },
      onMessage: (msg, seat) => this.on.onMessage(msg, seat),
      onClose: () => this.on.onClose(),
      onFail: (why) => { if (mine === this.attempt) this.status(WHY[why] || WHY.network); },
    };
  }

  /** The handlers for a party's host: it takes several friends, and plays once it says so (or the last one has come). */
  partyHandlers(config) {
    const mine = this.attempt;
    const lobby = this.lobby;
    const free = () => config.seats.map((k, i) => [k, i + 1]).filter(([k, seat]) => seat > 1 && k === 'human').map(([, seat]) => seat).filter((seat) => !lobby.joined.has(seat));
    return {
      maxGuests: config.friends,
      canReplace: () => mine === this.attempt && !lobby.started,
      onJoin: () => {
        if (mine !== this.attempt || lobby.started) return 0;
        const seat = free()[0] || 0;
        if (seat) lobby.joined.add(seat);
        return seat;
      },
      onGuest: () => { this.drawLobby(); if (!free().length) this.startParty(); },
      onGuestLeft: (seat) => {
        if (lobby.started) this.on.onGuestLeft?.(seat);
        else { lobby.joined.delete(seat); this.drawLobby(); }
      },
      onOpen: () => {}, // the connection exists from the first friend, but the game starts later
      onMessage: (msg, seat) => this.on.onMessage(msg, seat),
      onClose: () => this.on.onClose(),
      onFail: (why) => { if (mine === this.attempt) this.status(WHY[why] || WHY.network); },
    };
  }

  drawLobby() {
    const l = this.lobby;
    if (!l) return;
    this.status(`Friends joined: ${l.joined.size} of ${l.config.friends}`);
    $('lobby').textContent = l.joined.size ? 'Anyone who is not here yet will be played by the computer if you start now.' : '';
    $('lobbystart').hidden = l.joined.size === 0 || l.started;
  }

  startParty() {
    const l = this.lobby;
    if (!l || l.started || !this.making || l.joined.size === 0) return;
    l.started = true;
    this.on.onPartyStart?.(this.making.link, l.config, [...l.joined]);
  }

  async host(setup, party = null) {
    this.cancel();
    this.setup = setup || { party };
    this.lobby = party ? { config: party, joined: new Set(), started: false } : null;
    this.page('host');
    $('code').value = '';
    $('invite').value = '';
    $('lobby').textContent = '';
    $('lobbystart').hidden = true;
    this.status('Making your code…');
    const mine = this.attempt;
    try {
      const made = await host(rulesId(SAVE_VERSION, BUILDINGS, GOODS), party ? this.partyHandlers(party) : this.handlers(true));
      if (mine !== this.attempt) { made.link.close(); return; }
      this.making = made;
      $('code').value = made.code;
      $('invite').value = `${location.origin}${location.pathname}#join=${made.code}`;
      this.status(party ? `Friends joined: 0 of ${party.friends}` : 'Waiting for your friend…');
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
