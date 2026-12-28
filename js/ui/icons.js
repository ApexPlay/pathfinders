// Pictures for the build bar, drawn with the game's own art. Each building is
// shown as it looks on the map, with a badge for what it makes so that similar
// houses (the two mines, say) can be told apart at a glance.
import { circle, ellipse, drawBuildingStill, drawGood, drawTree, line, poly, rect } from '../view/art.js';

export const ICON_SIZE = 144; // backing pixels; the CSS decides the size on screen

/** Paints with `draw` around (0,0), then returns a canvas cut to what is solid (soft shadows don't count). */
function cutOut(draw) {
  const SIZE = 540;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.setTransform(3, 0, 0, 3, SIZE / 2, SIZE * 0.65);
  draw(c);
  const data = c.getImageData(0, 0, SIZE, SIZE).data;
  let x0 = SIZE, y0 = SIZE, x1 = 0, y1 = 0;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (data[(y * SIZE + x) * 4 + 3] < 120) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
    }
  }
  const out = document.createElement('canvas');
  out.width = x1 - x0;
  out.height = y1 - y0;
  out.getContext('2d').drawImage(canvas, -x0, -y0);
  return out;
}

const goodPictures = new Map();

/** A small picture of a good (a log, a loaf, a sword...) as an image address, drawn with the map's own art. */
export function goodIcon(good) {
  if (!goodPictures.has(good)) goodPictures.set(good, cutOut((c) => drawGood(c, 0, 0, good)).toDataURL());
  return goodPictures.get(good);
}

const PICTURES = {
  // a young tree, for the badge on the forester's card
  tree(c) {
    drawTree(c, 0, 0, 1, 1, 1);
  },
  // a settler: head, tunic, arms
  settler(c) {
    line(c, -5, -9, -8, -1, '#d9a87c', 2.4);
    line(c, 5, -9, 8, -1, '#d9a87c', 2.4);
    poly(c, [[-5.5, -10], [5.5, -10], [7, 3], [-7, 3]], '#3f7fb0');
    poly(c, [[-5.5, -10], [-1, -10], [-2.4, 3], [-7, 3]], '#5a9ccb');
    ellipse(c, 0, 3, 7, 1.2, '#8a5a2e');
    circle(c, 0, -15, 4.6, '#f0c4a0');
    ellipse(c, 0, -18, 4.8, 2.2, '#5a3a1e');
  },
  // an anvil with a glowing spark, for a tool being forged
  forge(c) {
    poly(c, [[-9, -4], [9, -4], [6, 0], [3, 0], [4.5, 6], [-4.5, 6], [-3, 0], [-6, 0]], '#7c8494');
    poly(c, [[-9, -4], [-15, -3], [-9, -1]], '#7c8494');
    poly(c, [[-9, -4], [9, -4], [9, -2.6], [-9, -2.6]], '#aeb6c4');
    rect(c, -7, 6, 14, 2.6, '#4c5260');
    circle(c, 0, -8, 2.4, '#ffb020');
    line(c, 0, -13, 0, -10.5, '#ffd060', 1.2);
    line(c, -5, -11, -3.2, -9.6, '#ffd060', 1.2);
    line(c, 5, -11, 3.2, -9.6, '#ffd060', 1.2);
  },
};

/** A small picture for things that aren't goods ('settler', 'forge', 'tree'), as an image address. */
export function pictureIcon(name) {
  if (!goodPictures.has(name)) goodPictures.set(name, cutOut(PICTURES[name]).toDataURL());
  return goodPictures.get(name);
}

/** Draws `img` as large as fits in the box, centred. */
function fit(c, img, x, y, w, h) {
  const k = Math.min(w / img.width, h / img.height);
  c.drawImage(img, x + (w - img.width * k) / 2, y + (h - img.height * k) / 2, img.width * k, img.height * k);
}

/** A sledgehammer, for the demolish tool. */
function hammer(c) {
  line(c, 34, 116, 90, 54, '#8a5a2e', 14);
  poly(c, [[62, 30], [86, 8], [134, 56], [110, 78]], '#aeb6c4');
  poly(c, [[62, 30], [74, 19], [122, 67], [110, 78]], '#7c8494');
}

/** The picture for a build mode: a building type, or 'demolish'. */
export function buildIcon(mode) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ICON_SIZE;
  canvas.setAttribute('aria-hidden', 'true');
  const c = canvas.getContext('2d');
  if (mode === 'demolish') {
    hammer(c);
    return canvas;
  }
  fit(c, cutOut((g) => drawBuildingStill(g, mode)), 0, 0, ICON_SIZE, ICON_SIZE);
  return canvas;
}

const svg = (body) => `<svg viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">${body}</svg>`;
const STROKE = 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"';
const SPEAKER = '<path d="M3 7.5h3L10 4v12l-4-3.5H3z"/>';

/** Line icons for the top bar's small buttons (Pause and Menu start out in index.html). */
export const UI_ICONS = {
  eye: svg('<path d="M10 5c-4 0-6.800 3-8 5 1.200 2 4 5 8 5s6.800-3 8-5c-1.200-2-4-5-8-5zm0 8a3 3 0 1 1 0-6 3 3 0 0 1 0 6z"/>'),
  pause: svg('<path d="M5 4h3.5v12H5zM11.5 4H15v12h-3.5z"/>'),
  play: svg('<path d="M6 4l10 6-10 6z"/>'),
  sound: svg(`${SPEAKER}<path d="M12.5 7.5a3.6 3.6 0 0 1 0 5M14.8 5.3a7 7 0 0 1 0 9.4" ${STROKE}/>`),
  muted: svg(`${SPEAKER}<path d="M12.5 7.5l5 5M17.5 7.5l-5 5" ${STROKE}/>`),
};
