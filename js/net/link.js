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
const REPLACE_MS = 6000;  // a seat whose guest has been quiet this long (a try that never finished) goes to a newcomer, while the lobby is open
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
 * One end of the connection. Handlers: onOpen(link), onMessage(msg), onClose() once connected,
 * and onFail(why) if it never gets that far: 'none', 'version', 'full' or 'network'.
 *
 * The host can take several guests (`maxGuests`). It asks `onJoin(id)` for each one, which says which
 * seat they get (0 for none); then `onGuest(link, seat)` tells it they are in, `onMessage(msg, seat)` brings
 * what they say and `onGuestLeft(seat)` says one has gone. `link.send(msg)` goes to every guest, and
 * `link.send(msg, seat)` to one. Without `onGuestLeft`, the connection ends when the one guest goes.
 */
async function end(isHost, version, code, handlers) {
  const { onOpen, onMessage, onClose, onFail, maxGuests = 1, onJoin = () => 2, onGuest, onGuestLeft, canReplace = () => false } = handlers;
  const place = await meetingPlace(code);
  const inbox = isHost ? place.hostTopic : place.guestTopic;
  const outbox = isHost ? place.guestTopic : place.hostTopic;
  const me = newCode(); // so that a second try is not taken for the first
  let them = '';    // the guest's side: the host
  let relay = null; // ... and the relay both are on, once met
  const guests = new Map(); // the host's side: guest id -> { seat, socket, heard }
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
    seat: 0, // a guest's seat, once welcomed
    send(msg, seat = 0) {
      if (over) return;
      if (!isHost) { if (relay) post(relay, { k: 'data', from: me, m: msg }); return; }
      if (seat) {
        for (const [id, g] of guests) if (g.seat === seat) post(g.socket, { k: 'data', from: me, to: id, m: msg });
        return;
      }
      for (const socket of new Set([...guests.values()].map((g) => g.socket))) post(socket, { k: 'data', from: me, m: msg });
    },
    close() {
      if (over) return;
      over = true;
      clearInterval(beat);
      clearTimeout(wait);
      // ready made, so that it leaves even while the page is closing
      if (goodbye) for (const socket of isHost ? new Set([...guests.values()].map((g) => g.socket)) : relay ? [relay] : []) socket.publish(outbox, goodbye);
      for (const socket of sockets) socket.close();
    },
  };
  const finish = (why) => {
    if (over) return;
    link.close();
    if (them || guests.size || (isHost && handlers.opened)) onClose();
    else onFail(why);
  };

  const heartbeat = () => {
    place.lock({ k: 'bye', from: me }).then((message) => { goodbye = message; });
    heard = performance.now();
    beat = setInterval(() => {
      if (isHost) {
        for (const socket of new Set([...guests.values()].map((g) => g.socket))) post(socket, { k: 'beat', from: me });
        for (const [id, g] of guests) if (performance.now() - g.heard > SILENT_MS) drop(id);
      } else {
        post(relay, { k: 'beat', from: me });
        if (performance.now() - heard > SILENT_MS) finish('network');
      }
    }, BEAT_MS);
  };

  /** The host loses a guest. */
  const drop = (id) => {
    const g = guests.get(id);
    if (!g) return;
    guests.delete(id);
    if (onGuestLeft) onGuestLeft(g.seat);
    else finish('network');
  };

  const meet = (socket, who, seat) => {
    them = who;
    relay = socket;
    link.seat = seat || 0;
    clearTimeout(wait);
    for (const other of sockets) {
      if (other !== socket) { other.close(); sockets.delete(other); }
    }
    heartbeat();
    onOpen(link);
  };

  const receive = (socket, note) => {
    if (over) return;
    if (isHost) {
      if (note.k === 'hello') {
        let g = guests.get(note.from);
        if (!g) {
          if (note.v !== version) { post(socket, { k: 'no', to: note.from, why: 'version' }); return; }
          if (guests.size >= maxGuests && onGuestLeft && canReplace()) { // a try that never finished must not hold the seat for 30 seconds
            for (const [id, o] of guests) if (performance.now() - o.heard > REPLACE_MS) { drop(id); break; }
          }
          const seat = guests.size >= maxGuests ? 0 : onJoin(note.from);
          if (!seat) { post(socket, { k: 'no', to: note.from, why: 'full' }); return; }
          g = { seat, socket, heard: performance.now() };
          guests.set(note.from, g);
          if (guests.size === 1 && !beat) heartbeat();
          post(socket, { k: 'welcome', from: me, to: note.from, seat });
          if (!handlers.opened) { handlers.opened = true; onOpen(link); }
          if (onGuest) onGuest(link, seat);
        }
        // a repeat hello (the guest calls on every relay) is answered where it came from, but the game keeps to the first relay
        else post(socket, { k: 'welcome', from: me, to: note.from, seat: g.seat });
        return;
      }
      const g = guests.get(note.from);
      if (!g) return;
      g.heard = performance.now();
      if (note.k === 'data') onMessage(note.m, g.seat);
      else if (note.k === 'bye') drop(note.from);
      return;
    }
    if (!them) {
      if (note.to === me) {
        if (note.k === 'welcome') meet(socket, note.from, note.seat);
        else if (note.k === 'no') finish(note.why);
      }
      return;
    }
    if (note.from !== them) return;
    heard = performance.now();
    if (note.k === 'data') { if (!note.to || note.to === me) onMessage(note.m); }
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
        if (isHost) {
          for (const [id, g] of guests) if (g.socket === socket) drop(id);
          if (sockets.size === 0) finish('network');
        } else if (socket === relay || sockets.size === 0) finish('network');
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
