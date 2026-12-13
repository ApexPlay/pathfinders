// Pictures for the build bar, drawn with the game's own art. Each building is
// shown as it looks on the map, with a badge for what it makes so that similar
// houses (the two mines, say) can be told apart at a glance.
import { BUILDINGS } from '../data.js';
import { circle, drawBuildingStill, drawGood, drawTree } from '../view/art.js';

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

/** Draws `img` as large as fits in the box, centred. */
function fit(c, img, x, y, w, h) {
  const k = Math.min(w / img.width, h / img.height);
  c.drawImage(img, x + (w - img.width * k) / 2, y + (h - img.height * k) / 2, img.width * k, img.height * k);
}

function badge(c, draw) {
  const r = 34;
  const at = ICON_SIZE - r - 2;
  circle(c, at, at, r + 2, '#1b2130');
  circle(c, at, at, r - 1, '#b4c6d8');
  fit(c, cutOut(draw), at - r * 0.75, at - r * 0.75, r * 1.5, r * 1.5);
}

/** The picture for a build mode: a building type. */
export function buildIcon(mode) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ICON_SIZE;
  canvas.setAttribute('aria-hidden', 'true');
  const c = canvas.getContext('2d');
  fit(c, cutOut((g) => drawBuildingStill(g, mode)), 0, 0, ICON_SIZE, ICON_SIZE);
  const def = BUILDINGS[mode];
  if (def.kind === 'plant') badge(c, (g) => drawTree(g, 0, 0, 1, 1, 1));
  else if (def.output) badge(c, (g) => drawGood(g, 0, 0, def.output));
  return canvas;
}
