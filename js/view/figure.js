// The storybook figure the people are made of: a big soft head, a bell-shaped body and
// little curved limbs, all inked. Heads, bodies and legs are drawn once into sprites
// and stamped; only the arms are drawn live, by people.js.
import { TAU, css, darken, lighten } from './shapes.js';
import { makeSprite } from './sprites.js';

export const INK = '#563b48';
const OUT = 1.0;
const FINE = 0.65;
const EYE = '#4a3732';
const BLUSH = 'rgba(224,128,144,0.45)';
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const PANTS = ['#6f6274', '#666a7c', '#7a5f50'].map(rgb);
const BOOT = '#6b4636';
const CREAM = '#fbf0da';
const SCARVES = ['#d9574a', '#4f9fce', '#edbb45', '#62aa6c'];

/** Where the parts sit, in world units: feet at (0,0), facing right. */
export const RIG = {
  head: -21,
  hat: 1.36, // hat drawings are this much bigger than drawn
  shoulder: [4.6, -14],
  elbow: [7, -11],
  hand: [6.8, -8],
  holdElbow: [8.8, -18.5],
  holdHand: [6.9, -25],
  face: 0.8, // how far the face turns the way they are going
  eye: [2.4, 0.8],
};

const oval = (c, x, y, rx, ry, fill) => {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fillStyle = fill;
  c.fill();
};
const stroke = (c, colour, w) => {
  c.strokeStyle = colour;
  c.lineWidth = w;
  c.stroke();
};
const curve = (c, x0, y0, cx, cy, x1, y1, colour, w) => {
  c.beginPath();
  c.moveTo(x0, y0);
  c.quadraticCurveTo(cx, cy, x1, y1);
  stroke(c, colour, w);
};
const inked = (c, path, fill, w = OUT) => {
  path(c);
  c.fillStyle = fill;
  c.fill();
  stroke(c, INK, w);
};
const round = (c) => { c.lineJoin = 'round'; c.lineCap = 'round'; };

/** An arm or a leg: one curve, stroked in ink and then in colour. */
export function limb(c, sx, sy, ex, ey, hx, hy, colour, ink = 3.6, fill = 2.3) {
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(sx, sy);
  c.quadraticCurveTo(ex, ey, hx, hy);
  stroke(c, INK, ink);
  stroke(c, colour, fill);
}

export function hand(c, x, y, skin, cuff, way) {
  oval(c, x - 0.3 * way, y - 0.9, 1.35, 1.1, cuff);
  oval(c, x, y, 1.5, 1.5, skin);
  stroke(c, INK, FINE);
}

/** Fills a shape in three tones, shade lower right and light upper left, and inks it. */
function tones(c, path, base, cx, cy, r, w = OUT) {
  c.save();
  path(c);
  c.clip();
  path(c);
  c.fillStyle = css(base);
  c.fill();
  c.beginPath();
  c.rect(cx - 30, cy - 30, 60, 60);
  c.arc(cx - r * 0.3, cy - r * 0.35, r * 1.12, 0, TAU);
  c.fillStyle = css(darken(base, 0.13));
  c.fill('evenodd');
  oval(c, cx - r * 0.4, cy - r * 0.5, r * 0.4, r * 0.3, css(lighten(base, 0.12)));
  c.restore();
  path(c);
  stroke(c, INK, w);
}

// --- The head ---------------------------------------------------------------------
function headPath(c) {
  c.beginPath();
  c.moveTo(0, -5.5);
  c.bezierCurveTo(3.4, -5.5, 5.9, -2.5, 5.9, 1.3);
  c.bezierCurveTo(5.9, 3.8, 3.4, 5.5, 0, 5.5);
  c.bezierCurveTo(-3.4, 5.5, -5.9, 3.8, -5.9, 1.3);
  c.bezierCurveTo(-5.9, -2.5, -3.4, -5.5, 0, -5.5);
  c.closePath();
}

/** The top of a head of hair; `edge` draws the hairline from the right temple back to the left. */
function cap(c, edge) {
  c.beginPath();
  c.moveTo(-6.1, 0.2);
  c.bezierCurveTo(-6.6, -3.8, -3.8, -6.4, 0, -6.4);
  c.bezierCurveTo(3.8, -6.4, 6.6, -3.8, 6.1, 0.2);
  edge(c);
  c.closePath();
}
const scallop = (c) => {
  c.quadraticCurveTo(4.6, -0.4, 3.8, -2.4);
  c.quadraticCurveTo(2.4, -0.7, 0.9, -2.3);
  c.quadraticCurveTo(-0.7, -0.7, -2.2, -2.4);
  c.quadraticCurveTo(-3.6, -0.7, -4.6, -2);
  c.quadraticCurveTo(-5, -0.6, -6.1, 0.2);
};
const parted = (way) => (c) => {
  if (way > 0) {
    c.quadraticCurveTo(5.4, -2.4, 3, -3.6);
    c.quadraticCurveTo(0.4, -1.2, -6.1, 0.2);
  } else {
    c.quadraticCurveTo(-0.4, -1.2, -3, -3.6);
    c.quadraticCurveTo(-5.4, -2.4, -6.1, 0.2);
  }
};

function hairBack(c, look, way, hair, w) {
  if (look.style === 1) {
    inked(c, (g) => { g.beginPath(); g.ellipse(-4.8 * way, 3.8, 2.8, 2.6, 0, 0, TAU); }, hair, w); // a bun
    return;
  }
  const to = look.style === 0 ? 9 : look.style === 3 ? 4.2 : 0;
  if (!to) return;
  inked(c, (g) => {
    g.beginPath();
    g.moveTo(-6, -2);
    g.quadraticCurveTo(-7.4, to * 0.5, -6.4, to);
    g.quadraticCurveTo(0, to + 2, 6.4, to);
    g.quadraticCurveTo(7.4, to * 0.5, 6, -2);
    g.closePath();
  }, hair, w);
}

function hairFront(c, look, role, way, w) {
  const hair = css(look.hair);
  const shine = css(lighten(look.hair, 0.25));
  const bald = !look.woman && look.age !== 2 && (look.style === 2 || role === 'toolsmith');
  if (bald) {
    curve(c, 1 * way, -4.4, 2.8 * way, -4, 3.8 * way, -2.6, 'rgba(255,255,255,0.6)', 0.9);
    return;
  }
  inked(c, (g) => cap(g, look.woman ? (look.style === 3 ? scallop : parted(way)) : look.style === 3 ? parted(way) : scallop), hair, w);
  if (!look.woman && look.style === 1) {
    for (const d of [-1, 1]) {
      inked(c, (g) => {
        g.beginPath();
        g.moveTo(d * 5.9, -1.5);
        g.quadraticCurveTo(d * 7, 0.6, d * 6.4, 2);
        g.quadraticCurveTo(d * 5.2, 1.4, d * 4.8, -0.6);
      }, hair, FINE);
    }
  }
  curve(c, -3.8, -3.8, -2.2, -5.6, 0.6, -5.4, shine, 0.7);
  if (look.woman && look.style === 2) {
    const x = -5.4 * way;
    for (let k = 0; k < 4; k++) inked(c, (g) => { g.beginPath(); g.ellipse(x - (k % 2 ? 0.5 : 0) * way, 2.6 + k * 2.2, 2 - k * 0.2, 1.7, 0, 0, TAU); }, hair, FINE); // a plait
    oval(c, x - 0.4 * way, 10.6, 1.2, 0.8, '#e5b84c');
  }
}

function beard(c, look, way, w) {
  inked(c, (g) => {
    g.beginPath();
    g.moveTo(-5.7, 1.4);
    g.bezierCurveTo(-5, 7.4, 5, 7.4, 5.7, 1.4);
    g.quadraticCurveTo(3, 3.4, 0.8 * way, 2.6);
    g.quadraticCurveTo(-3, 3.4, -5.7, 1.4);
    g.closePath();
  }, css(look.hair), w);
}

function face(c, look, way) {
  const fx = RIG.face * way;
  const kid = look.age === 0;
  const [ex, ey] = RIG.eye;
  const k = kid ? 1.15 : 1;
  const tired = look.mood === 'tired';
  for (const d of [-1, 1]) {
    const x = fx + d * ex;
    oval(c, fx + d * 3.9, 2.6, 1.3, 0.8, BLUSH);
    oval(c, x, ey, 0.95 * k, 1.3 * k, EYE);
    oval(c, x - 0.3, ey - 0.5, 0.38, 0.38, '#fff');
    if (!kid) {
      const lift = look.mood === 'cheerful' ? -0.3 : 0;
      const inner = -1.6 + lift - (tired ? 0.6 : 0);
      const outer = -1.4 + lift + (tired ? 0.2 : 0);
      curve(c, fx + d * 1.4, inner, x, -2 + lift - (tired ? 0.2 : 0), fx + d * 3.4, outer, css(look.hair), FINE);
    }
    if (look.age === 2) curve(c, x - 0.8, 2.3, x, 2.8, x + 0.8, 2.3, css(darken(look.skin, 0.28)), 0.45);
  }
  curve(c, fx + 0.4, 1.9, fx + 0.9, 2.3, fx + 0.2, 2.5, css(darken(look.skin, 0.24)), 0.5);
  if (look.beard) oval(c, fx, 3.8, 1.9, 1, css(look.skin));
  const dip = look.mood === 'cheerful' ? 1.1 : tired ? 0 : 0.5;
  curve(c, fx - 1.2, 3.4, fx, 3.4 + dip * 2, fx + 1.2, 3.4, '#8a4a44', FINE);
}

/** The head about its own centre. `far` leaves only two eyes, and inks it heavier. */
function drawHead(c, look, role, way, hat, rank, far) {
  const w = far ? 1.4 : OUT;
  const hair = css(look.hair);
  round(c);
  if (look.woman) hairBack(c, look, way, hair, w);
  for (const d of [-1, 1]) inked(c, (g) => { g.beginPath(); g.ellipse(d * 5.8, 0.9, 1.4, 1.4, 0, 0, TAU); }, css(look.skin), w);
  tones(c, headPath, look.skin, 0, 0, 6, w);
  if (look.beard) beard(c, look, way, w);
  if (far) {
    for (const d of [-1, 1]) oval(c, RIG.face * way + d * RIG.eye[0], RIG.eye[1], 1.1, 1.4, EYE);
  } else face(c, look, way);
  hairFront(c, look, role, way, w);
  c.save();
  c.scale(RIG.hat * way, RIG.hat);
  hat(c, rank);
  c.restore();
}

// --- The body ---------------------------------------------------------------------
function torsoPath(c, b, ext = 0) {
  c.beginPath();
  c.moveTo(-3.7 * b, -16.2);
  c.quadraticCurveTo(-5 * b, -15.6, -5.1 * b, -13.8);
  c.quadraticCurveTo(-5.6 * b, -11.6, -5.6 * b, -9);
  c.quadraticCurveTo(-5.9 * b, -7.6, -5.9 * b, -6 + ext);
  c.quadraticCurveTo(0, -4.4 + ext, 5.9 * b, -6 + ext);
  c.quadraticCurveTo(5.9 * b, -7.6, 5.6 * b, -9);
  c.quadraticCurveTo(5.6 * b, -11.6, 5.1 * b, -13.8);
  c.quadraticCurveTo(5 * b, -15.6, 3.7 * b, -16.2);
  c.quadraticCurveTo(0, -17.2, -3.7 * b, -16.2);
  c.closePath();
}

const bulk = (look) => (look.build === 0 ? 0.9 : look.build === 2 ? 1.14 : 1); // slim or stocky

const quad = (c, pts, fill, w = FINE) => inked(c, (g) => {
  g.beginPath();
  pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}, fill, w);
const box = (c, x, y, w, h, fill) => { c.fillStyle = fill; c.fillRect(x, y, w, h); };

/** Neck, clothes and whatever hangs on them. `seated` leaves the skirt off. */
function drawBody(c, look, role, way, rank, col, trim, seated, far) {
  const w = far ? 1.4 : OUT;
  const b = bulk(look);
  round(c);
  if (role === 'soldier' || role === 'archer' || role === 'mage') {
    const cape = role === 'mage' ? css([0.24, 0.14, 0.48]) : role === 'archer' ? css([0.1, 0.3, 0.24]) : css(darken(col, 0.28));
    const sway = -way * 2.2;
    inked(c, (g) => {
      g.beginPath();
      g.moveTo(-3.8 * b, -16);
      g.lineTo(3.8 * b, -16);
      g.quadraticCurveTo(5 * b, -10, 5.8 * b + sway, -4.6);
      g.quadraticCurveTo(sway, -3, -5.8 * b + sway, -4.6);
      g.quadraticCurveTo(-5 * b, -10, -3.8 * b, -16);
      g.closePath();
    }, cape, w);
  }
  if (role === 'archer') {
    const x = -4.8 * way;
    limb(c, x - 1.4 * way, -17.2, x, -14, x + 1.6 * way, -10, 'rgb(126,82,42)', 3.4, 2);
    curve(c, x - 2.4 * way, -18.4, x - 2 * way, -18, x - 1.6 * way, -17.4, CREAM, 1.2);
    curve(c, x - 0.8 * way, -18.6, x - 1 * way, -18, x - 1.2 * way, -17.4, '#dc4632', 1.2);
  }
  box(c, -1.5, -16.8, 3, 3.4, css(darken(look.skin, 0.11)));
  if (look.woman && !seated) {
    const skirt = (g) => {
      g.beginPath();
      g.moveTo(-4.8 * b, -9.5);
      g.quadraticCurveTo(-5.6, -5, -6.8, -2.6);
      g.quadraticCurveTo(0, -0.6, 6.8, -2.6);
      g.quadraticCurveTo(5.6, -5, 4.8 * b, -9.5);
      g.closePath();
    };
    tones(c, skirt, darken(col, 0.06), 0, -5.5, 6.8, w);
    curve(c, -5.9, -3.2, 0, -1.5, 5.9, -3.2, trim, 1.1);
  }
  tones(c, (g) => torsoPath(g, b), col, 0, -11.5, 6, w);
  quad(c, [[-2, -16.3], [2, -16.3], [0.4 * way, -13.6]], CREAM);

  c.save();
  torsoPath(c, b, 1);
  c.clip();
  if (role !== 'weaponsmith') {
    if (look.outfit === 1) curve(c, -3.6 * b * way, -15.8, 0, -12, 4.6 * b * way, -9, '#7a5036', 1.4);
    else if (look.outfit === 2) box(c, -6 * b, -13, 12 * b, 1.1, css(lighten(col, 0.32)));
    else if (look.outfit === 3) box(c, 0.8 * way - 0.6, -12, 2.4, 2.1, css(darken(col, 0.2)));
  }
  if (role === 'soldier') quad(c, [[-3.2 * b, -15.6], [3.2 * b, -15.6], [2.6 * b, -9.6], [-2.6 * b, -9.6]], 'rgba(214,222,234,0.45)');
  box(c, -6.5, -9, 13, 1.5, trim);
  box(c, 0.7 * way - 1.1, -9.2, 2.2, 1.9, '#e1bc4e');
  if (role === 'weaponsmith') {
    quad(c, [[-2.9, -14.4], [2.9, -14.4], [3.6, -4.4], [-3.6, -4.4]], '#a06c3c');
    box(c, -2.9, -14.6, 5.8, 1, '#6b4636');
  } else if (role === 'baker' || role === 'dairymaid' || role === 'cheesemaker' || role === 'butcher') {
    quad(c, [[-2.6, -13.4], [2.6, -13.4], [3.3, -4.6], [-3.3, -4.6]], role === 'baker' ? '#c8463c' : CREAM);
    if (role === 'butcher') box(c, -1.8, -8.6, 3.6, 1.5, 'rgba(170,40,38,0.55)');
  } else if (role === 'healer') {
    box(c, -1, -14.6, 2, 5, '#2e8c3e');
    box(c, -2.5, -13.1, 5, 2, '#2e8c3e');
  }
  c.restore();
  torsoPath(c, b);
  stroke(c, INK, w);

  if (role === 'soldier') {
    // chevrons on the sleeve, one to three by rank
    for (let k = 0; k < rank; k++) curve(c, -4.6, -14 + k * 1.7, -2.4, -11.8 + k * 1.7, -0.4, -14 + k * 1.7, '#eec846', 1.1);
  }
  if (look.age === 0) {
    // a young helper wears a bright scarf under the chin (a cap would vanish under the hat)
    const scarf = SCARVES[look.cast % 4];
    inked(c, (g) => { g.beginPath(); g.ellipse(0, -15.6, 4, 1.5, 0, 0, TAU); }, scarf, FINE);
    limb(c, -1 * way, -15, -1.6 * way, -13, -1.8 * way, -11.4, scarf, 2.6, 1.5);
  }
}

// --- Legs -------------------------------------------------------------------------
/** Frame 0 stands; 1 to 12 are the walk. */
function drawLegs(c, pants, way, frame) {
  round(c);
  const p = frame ? ((frame - 0.5) / 12) * TAU : 0;
  const s = frame ? Math.sin(p) : 0;
  for (const d of [-way, way]) { // the far leg first, a step darker
    const side = -d; // +1 for the left leg
    const fx = d * 2.4 + side * s * 2.6;
    const fy = -0.8 - (frame ? Math.max(0, side * Math.cos(p) * way) * 1.4 : 0);
    const col = css(d === way ? pants : darken(pants, 0.18));
    limb(c, d * 2.1, -7, d * 2.1 + (fx - d * 2.4) * 0.4, -3.6, fx, fy, col, 4, 2.6);
    boot(c, fx + 0.6 * way, fy + 0.2);
  }
}

function boot(c, x, y) {
  oval(c, x, y, 2.3, 1.35, BOOT);
  stroke(c, INK, FINE);
}

/** Thighs and shins of someone sitting, drawn about the ground under them. */
export function sitLegs(c, look, x, y, way) {
  const pants = PANTS[look.cast % 3];
  for (const dx of [-1.6, 1.6]) {
    const col = css(dx < 0 ? darken(pants, 0.18) : pants);
    const kx = x + dx + 4.6 * way;
    limb(c, x + dx, y - 4.6, (x + dx + kx) / 2, y - 7, kx, y - 7.4, col, 4, 2.6);
    limb(c, kx, y - 7.4, kx + way, y - 4, kx + way, y - 0.8, col, 4, 2.6);
    boot(c, kx + 1.6 * way, y - 0.6);
  }
}

// --- Sprites ----------------------------------------------------------------------
const figures = new Map(); // heads, bodies and far-off figures
const legs = new Map(); // few enough to keep for good
const LIMIT = 700;
const KEEP = 500;
const IDLE = 10; // seconds unused before a sprite may go

export const figureCount = () => figures.size;

function trimCache(t) {
  const old = [...figures].filter(([, s]) => Math.abs(t - s.used) > IDLE).sort((a, b) => a[1].used - b[1].used);
  for (let k = 0; k < old.length && figures.size > KEEP; k++) figures.delete(old[k][0]);
}

function kept(key, t, halfW, top, bottom, draw, scale) {
  let s = figures.get(key);
  if (!s) {
    if (figures.size >= LIMIT) trimCache(t);
    figures.set(key, (s = makeSprite(halfW, top, bottom, draw, scale)));
  }
  s.used = t;
  return s;
}

/** About the centre of the head. */
export const headSprite = (key, t, look, role, way, hat, rank) => kept(key, t, 15, 23, 13, (c) => drawHead(c, look, role, way, hat, rank, false), 3);

/** About the ground under the feet. */
export const bodySprite = (key, t, look, role, way, rank, col, trim, seated) => kept(key, t, 10, 19, 1, (c) => drawBody(c, look, role, way, rank, col, trim, seated, false), 3);

export function legsSprite(look, way, frame) {
  const key = (look.cast % 3) * 26 + (way > 0 ? 13 : 0) + frame;
  let s = legs.get(key);
  if (!s) legs.set(key, (s = makeSprite(7, 9, 2, (c) => drawLegs(c, PANTS[look.cast % 3], way, frame), 3)));
  return s;
}

/** The whole figure in one, for a long way off. Frames: stand, two steps, sit, ride. */
export const FAR = { stand: 0, stepA: 1, stepB: 2, sit: 3, ride: 4 };
export const farSprite = (key, t, look, role, way, rank, col, trim, hat, frame) => kept(key, t, 15, 45, 3, (c) => {
  const sit = frame === FAR.sit;
  const seated = sit || frame === FAR.ride;
  const b = bulk(look);
  const skin = css(look.skin);
  const elder = look.age === 2;
  round(c);
  if (sit) {
    limb(c, -5.5, -2.6, 0, -2.6, 4.5, -2.6, 'rgb(128,86,48)', 6.4, 4.4);
    sitLegs(c, look, 0, 0, way);
  } else if (!seated) drawLegs(c, PANTS[look.cast % 3], way, frame === FAR.stepA ? 4 : frame === FAR.stepB ? 10 : 0);
  if (sit) c.translate(0, 4.6);
  const arm = (d) => {
    limb(c, d * RIG.shoulder[0] * b, RIG.shoulder[1], d * RIG.elbow[0] * b, RIG.elbow[1], d * RIG.hand[0] * b, RIG.hand[1], css(darken(col, d === way ? 0.04 : 0.22)), 4, 2.3);
    hand(c, d * RIG.hand[0] * b, RIG.hand[1], skin, trim, way);
  };
  arm(-way);
  drawBody(c, look, role, way, rank, col, trim, seated, true);
  arm(way);
  c.translate(elder ? way : 0, RIG.head + (elder ? 0.9 : 0));
  if (look.age === 0) c.scale(1.12, 1.12);
  drawHead(c, look, role, way, hat, rank, true);
}, 1.5);
