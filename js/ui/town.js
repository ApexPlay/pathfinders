// Your town's name and flag, and photo mode. The name and flag are kept on this device
// only: nothing in the game's rules reads them, and a friend on another screen sees theirs.
const KEY = 'pathfinders.town';

export const FLAGS = [
  ['Crimson', [0.86, 0.2, 0.15]], ['Ocean', [0.2, 0.4, 0.8]], ['Forest', [0.22, 0.6, 0.28]], ['Gold', [0.92, 0.74, 0.2]],
  ['Violet', [0.5, 0.3, 0.7]], ['Teal', [0.15, 0.6, 0.6]], ['Orange', [0.92, 0.5, 0.15]], ['Slate', [0.4, 0.45, 0.5]],
];
export const EMBLEMS = ['none', 'star', 'circle', 'cross', 'tree', 'diamond'];
const NAME_MAX = 24;

const pick = (v, n, none) => (Number.isInteger(v) && v >= 0 && v < n ? v : none);

export function loadTown() {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (t && typeof t === 'object') return { name: String(t.name || '').slice(0, NAME_MAX), color: pick(t.color, FLAGS.length, -1), emblem: pick(t.emblem, EMBLEMS.length, 0) };
  } catch (e) { /* private browsing, or a bad value: start fresh */ }
  return { name: '', color: -1, emblem: 0 };
}

function saveTown(t) {
  try { localStorage.setItem(KEY, JSON.stringify(t)); } catch (e) { /* nowhere to keep it: it lasts until the page closes */ }
}

/** What the drawing code needs: the cloth colour (or null for your side's own), the emblem and the name. */
export function flagOf(t) {
  return { rgb: FLAGS[t.color]?.[1] || null, emblem: t.emblem > 0 ? EMBLEMS[t.emblem] : '', name: t.name.trim() };
}

/** Fills `el` with the name box, colour swatches and emblem buttons. `onChange(town)` runs after each edit. */
export function buildTownPage(el, onChange) {
  const town = loadTown();
  const change = (patch) => { Object.assign(town, patch); saveTown(town); mark(); onChange(town); };
  el.textContent = '';
  const label = document.createElement('label');
  label.htmlFor = 'townname';
  label.textContent = 'Name your town';
  const input = document.createElement('input');
  input.id = 'townname';
  input.type = 'text';
  input.maxLength = NAME_MAX;
  input.placeholder = 'Unnamed town';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.value = town.name;
  input.addEventListener('input', () => change({ name: input.value }));
  const colors = document.createElement('div');
  colors.className = 'swatches';
  const emblems = document.createElement('div');
  emblems.className = 'row wrap';
  const swatch = (i, name, rgb) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.setAttribute('aria-label', `${name} flag`);
    b.title = name;
    b.style.background = rgb ? `rgb(${rgb.map((v) => Math.round(v * 255)).join(',')})` : 'linear-gradient(135deg,#b8291f 50%,#3a52c4 50%)';
    b.addEventListener('click', () => change({ color: i }));
    b.dataset.color = i;
    colors.append(b);
  };
  swatch(-1, 'Your side\u2019s own colour', null);
  FLAGS.forEach(([name, rgb], i) => swatch(i, name, rgb));
  EMBLEMS.forEach((name, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = name === 'none' ? 'No emblem' : name[0].toUpperCase() + name.slice(1);
    b.dataset.emblem = i;
    b.addEventListener('click', () => change({ emblem: i }));
    emblems.append(b);
  });
  const small = document.createElement('p');
  small.className = 'small';
  small.textContent = 'Your flag flies from your headquarters and your town\u2019s name is written above it. They are kept on this device.';
  el.append(label, input, colors, emblems, small);
  function mark() {
    for (const b of colors.children) b.classList.toggle('picked', Number(b.dataset.color) === town.color);
    for (const b of emblems.children) b.classList.toggle('picked', Number(b.dataset.emblem) === town.emblem);
  }
  mark();
}

/** Photo mode: the interface goes away, leaving the map, and the picture can be saved. */
export function enterPhoto() { document.body.classList.add('photo'); }
export function exitPhoto() { document.body.classList.remove('photo'); }
export const inPhoto = () => document.body.classList.contains('photo');

export function savePhoto(canvas, name) {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    const when = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    a.href = URL.createObjectURL(blob);
    a.download = `${(name || 'pathfinders').trim().replace(/[^\w-]+/g, '-')}-${when}.png`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }, 'image/png');
}
