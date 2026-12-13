// Keeps the screen from locking while the game is on screen, where the browser allows it
// (Safari on iOS 16.4 and later). The lock is let go whenever the page is hidden, so it is
// asked for again each time the player comes back. A switch in the menu turns it off.

const KEY = 'settlers-awake';

let wanted = true;
try { wanted = localStorage.getItem(KEY) !== 'off'; } catch (e) { /* no storage: stay on */ }
let lock = null;

export const awakeSupported = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator;
export const awakeWanted = () => wanted;

async function hold() {
  if (!wanted || lock || !awakeSupported() || document.hidden) return;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { lock = null; });
  } catch (e) { lock = null; /* refused, for example on low battery: play on without it */ }
}

function drop() {
  if (lock) lock.release().catch(() => {});
  lock = null;
}

export function setAwake(on) {
  wanted = on;
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) { /* storage unavailable */ }
  if (on) hold(); else drop();
}

export function startAwake() {
  document.addEventListener('visibilitychange', () => { if (!document.hidden) hold(); });
  // a browser only grants it after the player has touched the page
  window.addEventListener('pointerdown', hold, { passive: true });
  hold();
}
