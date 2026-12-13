// A direct browser-to-browser connection (WebRTC). There is no game server. To find
// each other, the two browsers pass a few notes through a public relay (ntfy.sh),
// under a name made from an 8 character code and scrambled with a key made from it,
// so the relay cannot read them. A public STUN server is asked only for the address
// each browser can be reached at.
const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];
const RELAY = 'https://ntfy.sh';
const GATHER_MS = 3000;  // long enough to learn the addresses; do not wait for every last one
const ANSWER_MS = 20000; // how long to wait for the other side to reply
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
export function readCode(text) {
  const code = text.replace(/^.*#join=/, '').replace(/[\s-]/g, '').toUpperCase();
  return code.length === CODE_LENGTH && [...code].every((c) => LETTERS.includes(c)) ? code : '';
}

async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

/** Where notes for this code go, and the key that locks them. */
async function meetingPlace(code) {
  const secret = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('settlers'), iterations: 200000 }, secret, 384));
  const topic = `settlers-${[...bits.slice(0, 16)].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
  const key = await crypto.subtle.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']);
  let events = null;
  return {
    async post(note) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const packed = await pipe(new TextEncoder().encode(JSON.stringify(note)), new CompressionStream('deflate-raw'));
      const locked = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, packed));
      const body = btoa(String.fromCharCode(...iv, ...locked));
      const res = await fetch(`${RELAY}/${topic}`, { method: 'POST', body });
      if (!res.ok) throw new Error('relay');
    },
    /** Calls `onNote` for every note, including recent ones: a phone may have been asleep. */
    listen(onNote) {
      const seen = new Set();
      events = new EventSource(`${RELAY}/${topic}/sse?since=10m`);
      events.onmessage = async (e) => {
        try {
          const { id, message } = JSON.parse(e.data);
          if (seen.has(id)) return;
          seen.add(id);
          const bytes = Uint8Array.from(atob(message), (c) => c.charCodeAt(0));
          const packed = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12)));
          onNote(JSON.parse(new TextDecoder().decode(await pipe(packed, new DecompressionStream('deflate-raw')))));
        } catch (err) {
          // not one of ours
        }
      };
    },
    leave() { if (events) events.close(); },
  };
}

function gathered(pc) {
  return new Promise((resolve) => {
    const done = () => { if (pc.iceGatheringState === 'complete') resolve(); };
    pc.addEventListener('icegatheringstatechange', done);
    setTimeout(resolve, GATHER_MS);
    done();
  });
}

/**
 * The link the game holds. Handlers: onOpen(link), onMessage(msg), onClose() once
 * connected, and onFail(why) if it never gets that far: 'none', 'version' or 'network'.
 */
function connection(place, { onOpen, onMessage, onClose, onFail }) {
  let pc = null;
  let channel = null;
  let open = false;
  let over = false;
  let timer = 0;
  const link = {
    send(msg) { if (channel && channel.readyState === 'open') channel.send(JSON.stringify(msg)); },
    close() {
      over = true; // leaving on purpose is not news to us
      clearTimeout(timer);
      place.leave();
      if (pc) pc.close();
    },
  };
  const end = (why) => {
    if (over) return;
    link.close();
    if (open) onClose();
    else onFail(why);
  };
  const use = (c) => {
    channel = c;
    c.onopen = () => {
      open = true;
      clearTimeout(timer);
      place.leave();
      onOpen(link);
    };
    c.onmessage = (e) => onMessage(JSON.parse(e.data));
    c.onclose = () => { if (c === channel) end('network'); };
  };
  return {
    link,
    end,
    use,
    get open() { return open; },
    get over() { return over; },
    /** A fresh peer connection, dropping any half-made one. */
    peer() {
      channel = null;
      if (pc) pc.close();
      const next = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      next.addEventListener('connectionstatechange', () => { if (next === pc && next.connectionState === 'failed') end('network'); });
      pc = next;
      return next;
    },
    wait() {
      clearTimeout(timer);
      timer = setTimeout(() => end('none'), ANSWER_MS);
    },
  };
}

/** The host's side: gives a `code` for the friend, and waits for them to use it. */
export async function host(version, handlers) {
  const code = newCode();
  const place = await meetingPlace(code);
  const conn = connection(place, handlers);
  place.listen(async (note) => {
    if (note.type !== 'offer' || conn.open || conn.over) return;
    try {
      if (note.v !== version) {
        await place.post({ type: 'answer', to: note.from, error: 'version' });
        return;
      }
      const pc = conn.peer();
      pc.addEventListener('datachannel', (e) => conn.use(e.channel));
      await pc.setRemoteDescription({ type: 'offer', sdp: note.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      await place.post({ type: 'answer', to: note.from, sdp: pc.localDescription.sdp });
    } catch (e) {
      conn.end('network');
    }
  });
  return { code, link: conn.link };
}

/** The guest's side: calls the host who gave out `code`. */
export async function join(version, code, handlers) {
  const place = await meetingPlace(code);
  const conn = connection(place, handlers);
  const from = newCode(); // so that a second try is not answered with the first one's reply
  const pc = conn.peer();
  conn.use(pc.createDataChannel('settlers', { ordered: true }));
  place.listen(async (note) => {
    if (note.type !== 'answer' || note.to !== from || conn.open || conn.over) return;
    if (note.error) conn.end(note.error);
    else await pc.setRemoteDescription({ type: 'answer', sdp: note.sdp }).catch(() => conn.end('network'));
  });
  await pc.setLocalDescription(await pc.createOffer());
  await gathered(pc);
  if (!conn.over) {
    conn.wait();
    place.post({ type: 'offer', v: version, from, sdp: pc.localDescription.sdp }).catch(() => conn.end('network'));
  }
  return { link: conn.link };
}
