// A direct browser-to-browser connection (WebRTC). There is no game server: the two
// players introduce their browsers by passing an invite and a reply to each other.
// A public STUN server is asked only for the address each browser can be reached at.
const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];
const GATHER_MS = 3000; // long enough to learn the addresses; do not wait for every last one

async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

/** An object as a short code that survives being pasted into a chat. */
export async function pack(obj) {
  const bytes = await pipe(new TextEncoder().encode(JSON.stringify(obj)), new CompressionStream('deflate-raw'));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The reverse of `pack`. Takes a whole invite link too. */
export async function unpack(text) {
  const code = text.trim().replace(/^.*#join=/, '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(code), (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw'))));
}

function gathered(pc) {
  return new Promise((resolve) => {
    const done = () => { if (pc.iceGatheringState === 'complete') resolve(); };
    pc.addEventListener('icegatheringstatechange', done);
    setTimeout(resolve, GATHER_MS);
    done();
  });
}

function connection({ onOpen, onMessage, onClose }) {
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  let channel = null;
  let closed = false;
  const link = {
    send(msg) { if (channel && channel.readyState === 'open') channel.send(JSON.stringify(msg)); },
    close() {
      closed = true; // leaving on purpose is not news to us
      pc.close();
    },
  };
  const lost = () => {
    if (closed) return;
    link.close();
    onClose();
  };
  const use = (c) => {
    channel = c;
    channel.onopen = () => onOpen(link);
    channel.onmessage = (e) => onMessage(JSON.parse(e.data));
    channel.onclose = lost;
  };
  pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') lost(); });
  return { pc, link, use };
}

/** The host's side: gives an `invite` to send, then `accept(reply)` finishes the job. */
export async function host(version, handlers) {
  const { pc, link, use } = connection(handlers);
  use(pc.createDataChannel('settlers', { ordered: true }));
  await pc.setLocalDescription(await pc.createOffer());
  await gathered(pc);
  const invite = await pack({ v: version, sdp: pc.localDescription.sdp });
  return {
    invite,
    link,
    async accept(text) {
      const reply = await unpack(text);
      await pc.setRemoteDescription({ type: 'answer', sdp: reply.sdp });
    },
  };
}

/** The guest's side: takes the invite and gives a `reply` to send back. */
export async function join(version, text, handlers) {
  const invite = await unpack(text);
  if (invite.v !== version) throw new Error('version');
  const { pc, link, use } = connection(handlers);
  pc.addEventListener('datachannel', (e) => use(e.channel));
  await pc.setRemoteDescription({ type: 'offer', sdp: invite.sdp });
  await pc.setLocalDescription(await pc.createAnswer());
  await gathered(pc);
  return { reply: await pack({ v: version, sdp: pc.localDescription.sdp }), link };
}
