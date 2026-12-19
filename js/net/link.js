// The connection between two players. Everything goes through a public relay (an
// MQTT broker), which any ordinary internet connection can reach, so it does not
// matter what routers the two are behind. They meet under a name made from an 8
// character code, and everything sent is scrambled with a key made from it, so the
// relay cannot read it.
import { subscribe } from './mqtt.js';

// free public brokers; the guest and host meet on whichever answers both first
const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const ANSWER_MS = 15000; // how long the guest waits to be let in
const BEAT_MS = 2000;
const SILENT_MS = 30000; // no sign of life for this long and they have gone
// no 0 or O, 1, I or L: codes get read out and typed by hand
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 8;

export function newCode() {
  const limit = 256 - (256 % LETTERS.length); // so every letter is as likely as any other
  let code = '';
  while (code.length < CODE_LENGTH) {
    const [n] = crypto.getRandomValues(new Uint8Array(1));
    if (n < limit) code += LETTERS[n % LETTERS.length];
  }
  return code;
}

/** The code in what was typed or pasted (an invite link will do), or '' if there is none. */
export function readCode(input) {
  const code = input.replace(/^.*#join=/, '').replace(/[\s-]/g, '').toUpperCase();
  return code.length === CODE_LENGTH && [...code].every((c) => LETTERS.includes(c)) ? code : '';
}

/** Where messages for this code go, and how they are locked and unlocked. */
async function meetingPlace(code) {
  const secret = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('settlers'), iterations: 200000 }, secret, 384));
  const name = `settlers/${[...bits.slice(0, 16)].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
  const key = await crypto.subtle.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return {
    hostTopic: `${name}/host`,
    guestTopic: `${name}/guest`,
    async lock(note) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = new TextEncoder().encode(JSON.stringify(note));
      const locked = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
      const bytes = new Uint8Array(iv.length + locked.length);
      bytes.set(iv);
      bytes.set(locked, iv.length);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      return btoa(bin);
    },
    async unlock(message) {
      const bytes = Uint8Array.from(atob(message), (c) => c.charCodeAt(0));
      const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
      return JSON.parse(new TextDecoder().decode(data));
    },
  };
}

/**
 * One end of the connection. Handlers: onOpen(link), onMessage(msg), onClose() once
 * connected, and onFail(why) if it never gets that far: 'none', 'version' or 'network'.
 */
async function end(isHost, version, code, { onOpen, onMessage, onClose, onFail }) {
  const place = await meetingPlace(code);
  const inbox = isHost ? place.hostTopic : place.guestTopic;
  const outbox = isHost ? place.guestTopic : place.hostTopic;
  const me = newCode(); // so that a second try is not taken for the first
  let them = '';
  let relay = null; // the one both are on, once met
  let over = false;
  let heard = 0;
  let beat = 0;
  let wait = 0;
  let goodbye = '';
  const sockets = new Set();
  let sending = Promise.resolve(); // messages are locked one at a time, to stay in order
  let reading = Promise.resolve();

  const post = (socket, note) => {
    sending = sending.then(async () => socket.publish(outbox, await place.lock(note))).catch(() => {});
  };
  const link = {
    send(msg) { if (relay && !over) post(relay, { k: 'data', from: me, m: msg }); },
    close() {
      if (over) return;
      over = true;
      clearInterval(beat);
      clearTimeout(wait);
      // ready made, so that it leaves even while the page is closing
      if (relay && goodbye) relay.publish(outbox, goodbye);
      for (const socket of sockets) socket.close();
    },
  };
  const finish = (why) => {
    if (over) return;
    link.close();
    if (them) onClose();
    else onFail(why);
  };

  const meet = (socket, who) => {
    them = who;
    relay = socket;
    clearTimeout(wait);
    for (const other of sockets) {
      if (other !== socket) { other.close(); sockets.delete(other); }
    }
    place.lock({ k: 'bye', from: me }).then((message) => { goodbye = message; });
    heard = performance.now();
    beat = setInterval(() => {
      post(relay, { k: 'beat', from: me });
      if (performance.now() - heard > SILENT_MS) finish('network');
    }, BEAT_MS);
    onOpen(link);
  };

  const receive = (socket, note) => {
    if (over) return;
    if (!them) {
      if (isHost && note.k === 'hello') {
        if (note.v !== version) { post(socket, { k: 'no', to: note.from, why: 'version' }); return; }
        post(socket, { k: 'welcome', from: me, to: note.from });
        meet(socket, note.from);
      } else if (!isHost && note.to === me) {
        if (note.k === 'welcome') meet(socket, note.from);
        else if (note.k === 'no') finish(note.why);
      }
      return;
    }
    if (note.from !== them) return;
    heard = performance.now();
    if (note.k === 'data') onMessage(note.m);
    else if (note.k === 'bye') finish('network');
  };

  for (const url of RELAYS) {
    const socket = subscribe(url, inbox, {
      onReady() {
        if (!isHost && !them) post(socket, { k: 'hello', v: version, from: me });
      },
      onMessage(message) {
        reading = reading.then(async () => {
          let note;
          try { note = await place.unlock(message); } catch (e) { return; } // not one of ours
          receive(socket, note);
        });
      },
      onDown() {
        sockets.delete(socket);
        if (socket === relay || sockets.size === 0) finish('network');
      },
    });
    sockets.add(socket);
  }
  if (!isHost) wait = setTimeout(() => finish('none'), ANSWER_MS);
  return link;
}

/** The host's side: gives a `code` for the friend, and waits for them to use it. */
export async function host(version, handlers) {
  const code = newCode();
  return { code, link: await end(true, version, code, handlers) };
}

/** The guest's side: calls the host who gave out `code`. */
export async function join(version, code, handlers) {
  return { link: await end(false, version, code, handlers) };
}
