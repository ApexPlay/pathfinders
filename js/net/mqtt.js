// Just enough of MQTT 3.1.1 over a WebSocket to publish and subscribe: what a
// public relay speaks. Messages are sent at most once ("QoS 0"), in order.
const PING_MS = 15000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const text = (s) => {
  const bytes = encoder.encode(s);
  return [bytes.length >> 8, bytes.length & 255, ...bytes];
};

export function packet(type, body) {
  const length = [];
  let n = body.length;
  do {
    const digit = n % 128;
    n = Math.floor(n / 128);
    length.push(n ? digit | 128 : digit);
  } while (n);
  return new Uint8Array([type, ...length, ...body]);
}

/** Takes whole packets off the front of `bytes`; returns them and what is left over. */
export function unpackets(bytes) {
  const found = [];
  let at = 0;
  for (;;) {
    let length = 0;
    let i = at + 1;
    let scale = 1;
    let more = true;
    while (more && i < bytes.length) {
      length += (bytes[i] & 127) * scale;
      scale *= 128;
      more = (bytes[i++] & 128) !== 0;
    }
    if (more || i + length > bytes.length) break;
    found.push({ type: bytes[at] >> 4, flags: bytes[at] & 15, body: bytes.subarray(i, i + length) });
    at = i + length;
  }
  return { found, rest: bytes.slice(at) };
}

/**
 * Connects and subscribes to `topic`. `onReady` comes once messages can arrive,
 * `onMessage(string)` for each one, and `onDown` once if the connection goes.
 */
export function subscribe(url, topic, { onReady, onMessage, onDown }) {
  const ws = new WebSocket(url, 'mqtt');
  ws.binaryType = 'arraybuffer';
  let held = new Uint8Array(0);
  let ping = 0;
  let down = false;
  const fail = () => {
    clearInterval(ping);
    if (down) return;
    down = true;
    onDown();
  };
  const send = (bytes) => { if (ws.readyState === WebSocket.OPEN) ws.send(bytes); };
  ws.onopen = () => {
    const id = `st${Math.random().toString(36).slice(2, 14)}`;
    send(packet(0x10, [...text('MQTT'), 4, 2, 0, 30, ...text(id)]));
    ping = setInterval(() => send(packet(0xc0, [])), PING_MS);
  };
  ws.onmessage = (e) => {
    const joined = new Uint8Array(held.length + e.data.byteLength);
    joined.set(held);
    joined.set(new Uint8Array(e.data), held.length);
    const { found, rest } = unpackets(joined);
    held = rest;
    for (const { type, body } of found) {
      if (type === 2) send(packet(0x82, [0, 1, ...text(topic), 0])); // connected: subscribe
      else if (type === 9) onReady();
      else if (type === 3) onMessage(decoder.decode(body.subarray(2 + ((body[0] << 8) | body[1]))));
    }
  };
  ws.onclose = fail;
  ws.onerror = fail;
  return {
    publish(to, message) { send(packet(0x30, [...text(to), ...encoder.encode(message)])); },
    close() {
      down = true; // leaving on purpose is not news to us
      clearInterval(ping);
      send(packet(0xe0, []));
      ws.close();
    },
  };
}
