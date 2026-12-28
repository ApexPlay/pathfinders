// Sound, made on the spot with WebAudio (no sound files). It only watches the world and the
// screen: it never changes the game. Browsers keep audio silent until a tap, so the sound
// starts on the first touch, click or key. The mute button remembers its setting.
import { S } from '../sim/settler.js';
import { nightAt } from '../view/daylight.js';
import { UI_ICONS } from './icons.js';

const KEY = 'settlers-muted';
const EARSHOT = 22;   // cells from the middle of the screen that can be heard
const MAX_AT_ONCE = 6; // sounds started in one frame, so a big fight is not a roar

export class Sound {
  constructor(button) {
    this.button = button;
    this.ctx = null;
    this.muted = false;
    try { this.muted = localStorage.getItem(KEY) === '1'; } catch (e) { /* no storage */ }
    this.built = 0;
    this.shots = 0;
    this.worldRef = null;
    this.nextBird = 0;
    this.label();
    button.addEventListener('click', (e) => { e.stopPropagation(); this.toggle(); });
    const unlock = () => this.unlock();
    for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) window.addEventListener(ev, unlock, { passive: true });
    // a click anywhere on a button is a click to hear
    document.addEventListener('click', (e) => { const hit = e.target.closest?.('button'); if (hit && hit !== button) this.tone({ f: 520, to: 700, d: 0.06, v: 0.08 }); }, true);
  }

  label() {
    const text = this.muted ? 'Sound is off, turn it on' : 'Sound is on, turn it off';
    this.button.innerHTML = this.muted ? UI_ICONS.muted : UI_ICONS.sound;
    this.button.title = text;
    this.button.setAttribute('aria-pressed', String(!this.muted));
    this.button.setAttribute('aria-label', text);
  }

  toggle() {
    this.muted = !this.muted;
    try { localStorage.setItem(KEY, this.muted ? '1' : '0'); } catch (e) { /* no storage */ }
    this.label();
    this.unlock();
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.6;
    if (!this.muted) this.tone({ f: 440, to: 660, d: 0.1, v: 0.1 });
  }

  /** Make the audio context on the first gesture (Safari wants it made, and resumed, inside a tap). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.6;
        this.master.connect(this.ctx.destination);
        this.noiseBuf = this.makeNoise();
        this.startAmbient();
      } catch (e) { this.ctx = null; return; }
    }
    if (this.ctx.state !== 'running') this.ctx.resume?.().catch?.(() => {});
  }

  makeNoise() {
    const c = this.ctx;
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  get live() { return !!this.ctx && !this.muted && this.ctx.state === 'running'; }

  /** A short pitched blip: `f` Hz sliding to `to`, `d` seconds long. */
  tone({ f, to = f, d = 0.1, v = 0.1, type = 'sine', at = 0 }) {
    if (!this.live) return;
    const c = this.ctx;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + d);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + d + 0.02);
  }

  /** A burst of filtered noise: a thud, a chop, a swish. */
  burst({ freq = 800, q = 1, d = 0.1, v = 0.2, type = 'bandpass', at = 0 }) {
    if (!this.live) return;
    const c = this.ctx;
    const t = c.currentTime + at;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + d + 0.02);
  }

  startAmbient() {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 420;
    this.wind = c.createGain();
    this.wind.gain.value = 0.04;
    const lfo = c.createOscillator();
    const lg = c.createGain();
    lfo.frequency.value = 0.15;
    lg.gain.value = 0.02;
    lfo.connect(lg).connect(this.wind.gain);
    lfo.start();
    src.connect(f).connect(this.wind).connect(this.master);
    src.start();
  }

  // the noises of the work, by what the worker does
  chop() { this.burst({ freq: 1400, q: 2, d: 0.06, v: 0.2 }); this.tone({ f: 180, to: 90, d: 0.09, v: 0.12, type: 'triangle' }); }
  hammer() { this.tone({ f: 900, to: 600, d: 0.05, v: 0.1, type: 'square' }); this.burst({ freq: 3000, d: 0.04, v: 0.1 }); }
  clash() { this.tone({ f: 1500, to: 1100, d: 0.12, v: 0.08, type: 'square' }); this.burst({ freq: 2500, q: 3, d: 0.1, v: 0.2 }); }
  twang() { this.tone({ f: 700, to: 200, d: 0.12, v: 0.1, type: 'triangle' }); this.burst({ freq: 4000, d: 0.05, v: 0.08 }); }
  fanfare(win) {
    const notes = win ? [523, 659, 784, 1047] : [392, 330, 262, 196];
    notes.forEach((f, i) => this.tone({ f, d: 0.35, v: 0.12, type: 'triangle', at: i * 0.18 }));
  }
  bird() {
    const f = 2200 + Math.random() * 1200;
    this.tone({ f, to: f * 1.3, d: 0.07, v: 0.025 });
    this.tone({ f: f * 1.2, to: f, d: 0.07, v: 0.025, at: 0.09 });
  }
  cricket() { for (let i = 0; i < 3; i++) this.tone({ f: 4300, d: 0.03, v: 0.012, at: i * 0.06 }); }

  /**
   * Called every frame. `view` gives cellToScreen; `playing` is false in a menu or on pause.
   * Sounds are picked from what changed since the last frame, near the middle of the screen.
   */
  update(world, view, me, time, playing) {
    if (this.worldRef !== world) { // a new town: don't replay its past
      this.worldRef = world;
      this.built = world.tally.built[me] || 0;
      this.shots = 0;
      this.ended = !!world.result;
    }
    if (!this.live || !playing || !view) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const near = (cell) => {
      const x = cell % world.map.width;
      const y = Math.floor(cell / world.map.width);
      const [sx, sy] = view.cellToScreen(x, y);
      return sx > -60 && sx < w + 60 && sy > -60 && sy < h + 60;
    };
    let made = 0;
    const room = () => made++ < MAX_AT_ONCE;
    // a building is finished
    const built = world.tally.built[me] || 0;
    if (built > this.built) { this.hammer(); this.tone({ f: 660, to: 880, d: 0.18, v: 0.08, at: 0.08 }); }
    this.built = built;
    // arrows loosed (the view empties the list, so look at it before it does)
    if (world.shots.length) for (const sh of world.shots) if (near(sh.from) && room()) this.twang();
    // workers and fighters changing what they do, or keeping at it
    const tick = world.tick;
    for (const s of world.settlers) {
      if (s.retired) continue;
      if (s.state === S.WORKING && tick % 12 === s.id % 12 && near(s.cell) && room()) this.chop();
      else if (s.state === S.FIGHTING && tick % 6 === s.id % 6 && near(s.cell) && room()) this.clash();
    }
    // the sky: birds by day, crickets by night
    if (time > this.nextBird) {
      const night = nightAt(world.tick) > 0.5;
      this.nextBird = time + 2 + Math.random() * 5;
      if (night) this.cricket(); else this.bird();
    }
    if (world.result && !this.ended) { this.ended = true; this.fanfare(world.result === 'won'); }
  }
}
