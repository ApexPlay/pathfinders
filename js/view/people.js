// Code-drawn settlers: clothes, hats, tools and what they carry.
import { S } from '../sim/settler.js';
import { looksOf, DIRTY_TRADES } from './looks.js';
import { toWorld } from './iso.js';
import { party, viewer, SIDE_COLORS, css, ellipse, line, poly, SHADE, INK, darken, lighten, outline, circle, rect, mix, hash01 } from './shapes.js';
import { ANIMALS, drawCarriage, drawGood, SADDLE } from './art.js';

export const ROLE_COLORS = {
  weaponsmith: [0.28, 0.3, 0.34],
  forager: [0.6, 0.3, 0.55],
  beekeeper: [0.95, 0.62, 0.12],
  mage: [0.4, 0.26, 0.7],
  scholar: [0.28, 0.42, 0.74],
  healer: [0.62, 0.88, 0.74],
  hunter: [0.46, 0.44, 0.22],
  pigfarmer: [0.9, 0.6, 0.66],
  cowherd: [0.55, 0.36, 0.22],
  goatherd: [0.62, 0.54, 0.36],
  poulterer: [0.84, 0.64, 0.32],
  dairymaid: [0.66, 0.82, 0.94],
  cheesemaker: [0.88, 0.78, 0.42],
  oilmaker: [0.46, 0.56, 0.28],
  butcher: [0.62, 0.14, 0.2],
  trainer: [0.8, 0.36, 0.22],
  woodcutter: [0.2, 0.4, 0.2],
  forester: [0.45, 0.66, 0.3],
  stonecutter: [0.48, 0.5, 0.56],
  sawyer: [0.8, 0.52, 0.36],
  soldier: [0.72, 0.16, 0.14],
  archer: [0.16, 0.5, 0.44],
  carrier: [0.86, 0.76, 0.5],
  fisher: [0.3, 0.5, 0.7],
  farmer: [0.78, 0.66, 0.3],
  miller: [0.7, 0.76, 0.86],
  baker: [0.95, 0.93, 0.9],
  miner: [0.38, 0.36, 0.42],
  stablehand: [0.42, 0.36, 0.3],
  wainwright: [0.45, 0.28, 0.2],
  shipwright: [0.2, 0.36, 0.5],
  smelter: [0.8, 0.28, 0.14],
  toolsmith: [0.2, 0.42, 0.55],
  explorer: [0.24, 0.48, 0.38],
  artisan: [0.68, 0.44, 0.24],
  thief: [0.18, 0.16, 0.22],
};
const roleColor = (role) => ROLE_COLORS[role] || ROLE_COLORS.carrier;

/** How grimy each settler has got: they pick up soot while working and slowly wash it off. */
const grime = new Map();
function grimeOf(s, t, dirtyTrade) {
  let g = grime.get(s.id);
  if (!g) grime.set(s.id, (g = { v: 0, t }));
  const dt = Math.min(1, Math.max(0, t - g.t));
  g.t = t;
  g.v = Math.min(1, Math.max(0, g.v + (s.state === S.WORKING ? dt * (dirtyTrade ? 0.04 : 0.012) : -dt * 0.004)));
  return g.v;
}

export function drawSettler(ctx, x, y, s, t, mapWidth, detail = true, pose = null) { // pose: see IdleCrowd.poseOf
  const size = looksOf(s.id, s.role).size;
  if (size === 1) return drawPerson(ctx, x, y, s, t, mapWidth, detail);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  drawPerson(ctx, 0, 0, s, t, mapWidth, detail);
  ctx.restore();
}

const lastFacing = new Map();
function settlerFacing(s, mapWidth) {
  if (s.fromCell !== s.toCell) {
    const w = facing(s, mapWidth);
    lastFacing.set(s.id, w);
    return w;
  }
  return lastFacing.get(s.id) ?? (s.id % 2 ? 1 : -1);
}

function drawPerson(ctx, x, y, s, t, mapWidth, detail) {
  const moving = s.isMoving();
  const phase = t * 11 + s.id * 1.7;
  const swing = moving ? Math.sin(phase) * 3.1 : 0;
  const breath = moving ? 0 : Math.sin(t * 2.4 + s.id * 1.3) * 0.35;
  const bob = moving ? Math.abs(Math.sin(phase)) * 1.35 : party && s.player === viewer ? Math.abs(Math.sin(t * 6 + s.id)) * 2.2 : breath;
  // a soldier's coat is red by trade: blue's and green's stay their colour on their own screen
  const marching = s.home < 0 && (s.role === 'soldier' || s.role === 'archer'); // one of an army
  const bySide = s.player !== viewer || (marching && viewer !== 1);
  const col = bySide ? SIDE_COLORS[s.player] : roleColor(s.role);
  const pants = css([0.28, 0.25, 0.34]);
  const pantsDark = css([0.2, 0.18, 0.26]);
  const bootCol = css([0.26, 0.17, 0.1]);
  const ride = ANIMALS[s.mount];
  const driving = s.mount === 'carriage';
  let way = 1;
  if (driving) {
    way = facing(s, mapWidth);
    ellipse(ctx, x + 10 * way, y + 0.5, 26, 4.6, 'rgba(0,0,0,0.28)');
    drawCarriage(ctx, x, y, way, swing);
    // the load rides in the back, the driver sits at the front
    s.held().forEach((good, k) => drawGood(ctx, x + (k % 2 ? 0 : -7) * way, y - 15 - (k > 1 ? 6 : 0), good));
    x += 7 * way;
    y -= 6;
    line(ctx, x, y - 8, x + 4 * way, y - 5, pants, 2.8);
  } else if (ride) {
    ellipse(ctx, x + 1, y + 0.5, 12, 3.6, 'rgba(0,0,0,0.28)');
    way = facing(s, mapWidth);
    ride(ctx, x, y, way, swing);
    // a war horse wears a cloth in its side's colour
    if (marching) poly(ctx, [[x - 8, y - 14], [x + 6, y - 14], [x + 8, y - 6], [x - 10, y - 6]], css(SIDE_COLORS[s.player]));
    y -= SADDLE[s.mount] - 7 + (s.mount === 'camel' ? 2 : 0); // sit up on its back
    line(ctx, x, y - 8 - bob, x + 2 * way, y - 1, pants, 2.8);
    ellipse(ctx, x + 2.4 * way, y - 0.8, 2.1, 1.2, bootCol);
  } else {
    way = settlerFacing(s, mapWidth);
    ellipse(ctx, x + 5.5 * way, y + 2, 9.5, 2.8, `rgba(${SHADE},0.28)`);
    ellipse(ctx, x + 0.5, y + 0.5, 5.8, 2.4, `rgba(${SHADE},0.38)`);
    const liftL = moving ? Math.max(0, Math.sin(phase)) * 1.6 : 0;
    const liftR = moving ? Math.max(0, -Math.sin(phase)) * 1.6 : 0;
    const lx = x - 1.9 + swing;
    const ly = y - liftL;
    const rx = x + 1.9 - swing;
    const ry = y - liftR;
    // back leg slightly darker for depth, then front leg
    const backFirst = way > 0;
    const legs = backFirst
      ? [[x - 1.9, y - 7.2 - bob, lx, ly, pantsDark], [x + 1.9, y - 7.2 - bob, rx, ry, pants]]
      : [[x + 1.9, y - 7.2 - bob, rx, ry, pantsDark], [x - 1.9, y - 7.2 - bob, lx, ly, pants]];
    for (const [hx0, hy0, fx, fy, pCol] of legs) {
      line(ctx, hx0, hy0, fx, fy + 0.4, INK, 4.4);
      line(ctx, hx0, hy0, fx, fy - 0.4, pCol, 2.7);
      ellipse(ctx, fx + 0.6 * way, fy + 0.1, 2.3, 1.4, INK);
      ellipse(ctx, fx + 0.6 * way, fy - 0.2, 1.7, 1.0, bootCol);
    }
  }
  const bodyY = y - 12.5 - bob;
  const look = looksOf(s.id, s.role);
  const standing = !driving && !ride;
  const bw = look.build === 0 ? 0.88 : look.build === 2 ? 1.15 : 1; // slim or stocky
  const elder = look.age === 2;
  const skin = css(look.skin);
  const skinShade = css(darken(look.skin, 0.1));
  const tunic = look.shade ? [col[0] + look.shade, col[1] + look.shade, col[2] + look.shade] : col;
  const tunicDark = css(darken(tunic, 0.22));
  const tunicLit = css(lighten(tunic, 0.16));
  const trimCol = css(look.trim);
  const holding = !driving && s.held().length > 0;
  const dirty = detail ? grimeOf(s, t, DIRTY_TRADES.has(s.role)) : 0;
  const lean = elder ? 1.0 * way : 0;
  const headY = y - 21.5 - bob + (elder ? 0.9 : 0);
  const hx = x + lean;

  // flowing cloak behind torso for soldiers, archers and mages
  if (s.role === 'soldier' || s.role === 'archer' || s.role === 'mage') {
    const capeCol = s.role === 'mage' ? css([0.24, 0.14, 0.48]) : s.role === 'archer' ? css([0.1, 0.3, 0.24]) : css(darken(col, 0.28));
    const sway = -way * (1.8 + (moving ? Math.abs(Math.sin(phase)) * 1.6 : 0));
    const cape = [[x - 3.6 * bw, bodyY - 5], [x + 3.6 * bw, bodyY - 5], [x + 5.2 * bw + sway, bodyY + 6.5], [x - 5.2 * bw + sway, bodyY + 6.5]];
    poly(ctx, cape, capeCol);
    outline(ctx, cape, INK, 1.1);
  }

  // archer quiver peeking behind the back shoulder
  if (s.role === 'archer') {
    const qx = x - 4.2 * way;
    line(ctx, qx, bodyY - 6.5, qx + 2.2 * way, bodyY + 1, INK, 3.2);
    line(ctx, qx, bodyY - 6.5, qx + 2.2 * way, bodyY + 1, 'rgb(126,82,42)', 1.9);
    line(ctx, qx - 0.8 * way, bodyY - 8.2, qx, bodyY - 6.2, 'rgb(235,235,220)', 1);
    line(ctx, qx + 0.8 * way, bodyY - 8.0, qx + 0.5 * way, bodyY - 6.0, 'rgb(220,70,50)', 1);
  }

  // back arm (behind torso)
  const backShoulderX = x - 4.1 * bw * way;
  const backHandX = holding ? x - 4.4 * bw * way : backShoulderX - (swing * 0.55 + 0.8) * way;
  const backHandY = holding ? headY - 4 : bodyY + 3.0;
  line(ctx, backShoulderX, bodyY - 2.6, backHandX, backHandY, INK, 3.4);
  line(ctx, backShoulderX, bodyY - 2.6, backHandX, backHandY, tunicDark, 2.0);
  if (detail) {
    circle(ctx, backHandX, backHandY, 1.25, INK);
    circle(ctx, backHandX, backHandY, 0.95, skinShade);
  }

  // sculpted tunic torso with dark outline and directional shading
  const tunicPts = [
    [x - 4.2 * bw, bodyY - 5.2],
    [x + 4.2 * bw, bodyY - 5.2],
    [x + 5.1 * bw, bodyY + 4.2],
    [x - 5.1 * bw, bodyY + 4.2],
  ];
  poly(ctx, tunicPts, tunicDark);
  poly(ctx, [
    [x - 3.8 * bw, bodyY - 4.8],
    [x + 3.8 * bw, bodyY - 4.8],
    [x + 4.3 * bw, bodyY + 3.8],
    [x - 4.3 * bw, bodyY + 3.8],
  ], css(tunic));
  // lit shoulder/chest highlight on facing side
  poly(ctx, [
    [x - 0.5 * way, bodyY - 4.7],
    [x + 3.4 * bw * way, bodyY - 4.7],
    [x + 3.6 * bw * way, bodyY + 1.5],
    [x - 0.3 * way, bodyY + 1.5],
  ], tunicLit);
  outline(ctx, tunicPts, INK, 1.3);

  // V-neck collar showing undershirt/skin
  poly(ctx, [[x - 1.8, bodyY - 5.2], [x + 1.8, bodyY - 5.2], [x + 0.3 * way, bodyY - 2.4]], skinShade);

  // outfit details (vest/satchel, stripe, pocket)
  if (detail && s.role !== 'weaponsmith') {
    if (look.outfit === 1) {
      // leather satchel strap across the chest
      line(ctx, x - 3.4 * bw * way, bodyY - 4.6, x + 3.6 * bw * way, bodyY + 2.2, 'rgb(96,62,34)', 1.3);
    } else if (look.outfit === 2) {
      rect(ctx, x - 4.2 * bw, bodyY - 2.2, 8.4 * bw, 1.1, css(lighten(tunic, 0.32)));
    } else if (look.outfit === 3) {
      rect(ctx, x + 0.6 * way, bodyY - 0.8, 2.3, 2.1, css(mix(tunic, [0.7, 0.6, 0.4], 0.5)));
    }
  }

  // soldier breastplate sheen
  if (s.role === 'soldier') {
    poly(ctx, [[x - 3.1 * bw, bodyY - 4.4], [x + 3.1 * bw, bodyY - 4.4], [x + 2.6 * bw, bodyY + 1.2], [x - 2.6 * bw, bodyY + 1.2]], 'rgba(210,218,230,0.28)');
  }

  // belt and brass buckle
  rect(ctx, x - 4.6 * bw, bodyY + 1.4, 9.2 * bw, 1.4, trimCol);
  if (detail) rect(ctx, x + 0.7 * way - 1.1, bodyY + 1.2, 2.2, 1.8, 'rgb(225,188,78)');

  if (detail && dirty > 0.05) {
    // soot and dust on the front of the tunic, thicker the longer they have worked
    ellipse(ctx, x + 0.4 * way, bodyY + 2.8, 3.4 * bw, 2.2, `rgba(30,24,20,${(dirty * 0.48).toFixed(2)})`);
    circle(ctx, x - 1.6 * way, bodyY - 1.2, 1.0 + dirty * 0.8, `rgba(30,24,20,${(dirty * 0.38).toFixed(2)})`);
  }

  // trade aprons (weaponsmith leather apron, baker/dairymaid/butcher apron)
  if (s.role === 'weaponsmith') {
    const apron = [[x - 3.5, bodyY - 3.2], [x + 3.5, bodyY - 3.2], [x + 4.3, bodyY + 5.2], [x - 4.3, bodyY + 5.2]];
    poly(ctx, apron, css([0.56, 0.36, 0.18]));
    outline(ctx, apron, INK, 1.0);
    rect(ctx, x - 3.6, bodyY - 3.5, 7.2, 1, css([0.38, 0.24, 0.11]));
  } else if (s.role === 'baker' || s.role === 'dairymaid' || s.role === 'cheesemaker' || s.role === 'butcher') {
    const aCol = s.role === 'butcher' ? 'rgba(240,234,228,0.92)' : 'rgba(250,248,242,0.92)';
    const apron = [[x - 3.0, bodyY - 2.4], [x + 3.0, bodyY - 2.4], [x + 3.8, bodyY + 5.0], [x - 3.8, bodyY + 5.0]];
    poly(ctx, apron, aCol);
    outline(ctx, apron, 'rgba(60,45,35,0.45)', 0.8);
    if (s.role === 'butcher') rect(ctx, x - 2.2, bodyY + 1.4, 4.4, 1.5, 'rgba(170,40,38,0.45)');
  }

  if (look.woman && standing) {
    // a skirt in the tunic's colour, swaying as she walks, with outline and fold highlight
    const sk = [[x - 4.6 * bw, bodyY + 2.6], [x + 4.6 * bw, bodyY + 2.6], [x + 6.2 + swing * 0.32, y - 2.4], [x - 6.2 + swing * 0.32, y - 2.4]];
    poly(ctx, sk, css(darken(tunic, 0.08)));
    poly(ctx, [[x + 0.5 * way, bodyY + 2.6], [x + 4.4 * bw * way, bodyY + 2.6], [x + 5.6 * way + swing * 0.32, y - 2.4], [x + 1.0 * way + swing * 0.32, y - 2.4]], 'rgba(255,255,255,0.08)');
    outline(ctx, sk, INK, 1.2);
    line(ctx, x - 6.0 + swing * 0.32, y - 2.6, x + 6.0 + swing * 0.32, y - 2.6, trimCol, 1.1);
  }

  // front arm
  const frontShoulderX = x + 4.1 * bw * way;
  const frontHandX = holding ? x + 4.4 * bw * way : frontShoulderX + (swing * 0.55 + 0.6) * way;
  const frontHandY = holding ? headY - 4 : bodyY + 3.0;
  line(ctx, frontShoulderX, bodyY - 2.6, frontHandX, frontHandY, INK, 3.5);
  line(ctx, frontShoulderX, bodyY - 2.6, frontHandX, frontHandY, css(darken(tunic, 0.04)), 2.1);
  if (detail) {
    // cuff in trim color + hand
    circle(ctx, frontHandX - 0.3 * way, frontHandY - 0.5, 1.15, trimCol);
    circle(ctx, frontHandX, frontHandY, 1.3, INK);
    circle(ctx, frontHandX, frontHandY, 1.0, skin);
  }

  if (elder && standing && !holding && s.state !== S.WORKING && s.role !== 'soldier') {
    // a walking stick with a curved crook
    const sx = frontHandX + 0.8 * way;
    line(ctx, sx, frontHandY - 1, sx + 1.2 * way, y, 'rgb(112,76,42)', 1.4);
    circle(ctx, sx, frontHandY - 1.2, 1.1, 'rgb(90,60,32)');
  }

  // head with dark outline at the actual stooped hx/headY position
  const hair = css(look.hair);
  const hairHi = css(lighten(look.hair, 0.2));
  if (look.woman && look.style === 0) {
    ellipse(ctx, hx - 0.5 * way, headY + 2.8, 4.9, 6.4, INK);
    ellipse(ctx, hx - 0.5 * way, headY + 2.8, 4.3, 5.8, hair); // long hair behind the head
  }
  if (look.woman && look.style === 2) {
    const px = hx - 3.2 * way;
    line(ctx, px, headY + 1, px - 1.5 * way, headY + 8, INK, 3.0);
    line(ctx, px, headY + 1, px - 1.5 * way, headY + 8, hair, 1.9); // a plait
  }
  // head outline + ear + sculpted face
  ellipse(ctx, hx, headY, 4.9, 5.1, INK);
  if (detail) circle(ctx, hx - 3.5 * way, headY + 0.4, 1.1, skinShade); // back ear
  ellipse(ctx, hx, headY, 4.0, 4.2, skin);
  ellipse(ctx, hx - 0.9 * way, headY + 0.6, 3.1, 3.2, skinShade);
  ellipse(ctx, hx + 0.4 * way, headY - 0.3, 3.4, 3.6, skin);

  // hair & beard
  if (look.woman) {
    ellipse(ctx, hx - 0.2 * way, headY - 2.5, 4.1, 2.0, hair); // fringe
    ellipse(ctx, hx + 0.5 * way, headY - 3.1, 2.4, 0.8, hairHi);
    if (look.style === 0) {
      line(ctx, hx - 3.8, headY - 1.4, hx - 4.1, headY + 4.4, hair, 1.8);
      line(ctx, hx + 3.8, headY - 1.4, hx + 4.1, headY + 4.4, hair, 1.8);
    } else if (look.style === 1) {
      circle(ctx, hx - 2.8 * way, headY - 4.4, 2.1, INK);
      circle(ctx, hx - 2.8 * way, headY - 4.4, 1.7, hair); // a bun
    } else if (look.style === 3) {
      ellipse(ctx, hx - 0.2 * way, headY + 0.4, 4.3, 3.3, hair);
      ellipse(ctx, hx + 0.4 * way, headY - 0.2, 3.2, 2.9, skin);
    } else {
      line(ctx, hx + 3.6 * way, headY - 1.4, hx + 3.9 * way, headY + 2.8, hair, 1.5);
    }
  } else {
    if (look.style !== 2 || elder) {
      ellipse(ctx, hx - 0.2 * way, headY - 2.7, 3.9, look.style === 1 ? 2.3 : 1.7, hair); // short/shaggy hair
      ellipse(ctx, hx + 0.4 * way, headY - 3.2, 2.2, 0.7, hairHi);
    } else if (detail) {
      // subtle scalp shine for bald heads
      ellipse(ctx, hx + 0.7 * way, headY - 2.4, 1.4, 0.6, 'rgba(255,255,255,0.28)');
    }
    if (look.style === 1) line(ctx, hx - 3.5 * way, headY - 1.4, hx - 3.7 * way, headY + 1.4, hair, 1.4);
    if (look.beard) {
      poly(ctx, [[hx - 2.8, headY + 1.2], [hx + 2.8, headY + 1.2], [hx + 1.6 * way, headY + 4.4], [hx - 1.2 * way, headY + 4.4]], hair);
      line(ctx, hx - 1.2 * way, headY + 1.4, hx + 2.0 * way, headY + 1.4, hairHi, 0.9);
    }
  }

  // a young helper wears a bright scarf under the chin (a cap would vanish under the hat)
  if (look.age === 0) {
    const scarf = css([[0.9, 0.3, 0.25], [0.25, 0.6, 0.85], [0.95, 0.75, 0.2], [0.35, 0.7, 0.4]][s.id % 4]);
    ellipse(ctx, hx - 0.1 * way, headY + 4.3, 3.6, 1.5, scarf);
    line(ctx, hx - 0.8 * way, headY + 5, hx - 1.4 * way, headY + 8, scarf, 1.4);
  }

  // expressive face: cheek blush, blinking eyes with glint, eyebrows, nose & mouth
  if (detail) {
    const ex = look.age === 0 ? 1.45 : 1.25;
    const faceShift = 0.95 * way;
    const blink = ((t * 0.7 + s.id * 1.9) % 4.6) < 0.12;
    ellipse(ctx, hx - 1.4 + faceShift, headY + 1.5, 0.85, 0.55, 'rgba(220,95,85,0.25)');
    ellipse(ctx, hx + 1.4 + faceShift, headY + 1.5, 0.85, 0.55, 'rgba(220,95,85,0.25)');
    if (blink) {
      line(ctx, hx - ex + faceShift - 0.5, headY + 0.2, hx - ex + faceShift + 0.5, headY + 0.2, '#24160e', 0.7);
      line(ctx, hx + ex + faceShift - 0.5, headY + 0.2, hx + ex + faceShift + 0.5, headY + 0.2, '#24160e', 0.7);
    } else {
      circle(ctx, hx - ex + faceShift, headY + 0.2, 0.65, '#1c120c');
      circle(ctx, hx + ex + faceShift, headY + 0.2, 0.65, '#1c120c');
      circle(ctx, hx - ex + faceShift + 0.2 * way, headY - 0.05, 0.22, '#ffffff');
      circle(ctx, hx + ex + faceShift + 0.2 * way, headY - 0.05, 0.22, '#ffffff');
    }
    // eyebrows
    const browCol = look.style === 2 && !elder ? 'rgba(60,40,30,0.65)' : hair;
    if (look.mood === 'tired' || dirty > 0.6) {
      line(ctx, hx - ex + faceShift - 0.6, headY - 0.8, hx - ex + faceShift + 0.7, headY - 0.5, browCol, 0.6);
      line(ctx, hx + ex + faceShift - 0.7, headY - 0.5, hx + ex + faceShift + 0.6, headY - 0.8, browCol, 0.6);
    } else {
      const lift = look.mood === 'cheerful' ? -0.25 : 0;
      line(ctx, hx - ex + faceShift - 0.6, headY - 0.8 + lift, hx - ex + faceShift + 0.6, headY - 0.9 + lift, browCol, 0.6);
      line(ctx, hx + ex + faceShift - 0.6, headY - 0.9 + lift, hx + ex + faceShift + 0.6, headY - 0.8 + lift, browCol, 0.6);
    }
    // tiny nose shadow & mouth
    circle(ctx, hx + faceShift + 0.25 * way, headY + 1.0, 0.35, skinShade);
    const my = headY + 2.2;
    if (look.mood === 'cheerful' && s.state !== S.WORKING) {
      ctx.strokeStyle = '#5a2a22'; ctx.lineWidth = 0.65; ctx.beginPath(); ctx.arc(hx + faceShift, my - 0.6, 1.1, 0.2, Math.PI - 0.2); ctx.stroke();
    } else if (look.mood === 'tired' || dirty > 0.6) {
      line(ctx, hx + faceShift - 0.8, my + 0.4, hx + faceShift + 0.8, my + 0.4, '#5a2a22', 0.6);
    } else {
      line(ctx, hx + faceShift - 0.7, my, hx + faceShift + 0.7, my, '#5a2a22', 0.55);
    }
    if (dirty > 0.25) circle(ctx, hx - 1.5 * way, headY + 1.6, 0.85 + dirty * 0.45, `rgba(40,30,24,${(dirty * 0.48).toFixed(2)})`); // a sooty cheek
  }

  drawHat(ctx, hx, headY, s.role, way, look.rank);
  // a mounted soldier is a knight, with a plume on the helmet
  if (ride && s.role === 'soldier') {
    const plume = [[hx - 1 * way, headY - 6], [hx - 7 * way, headY - 13], [hx + 2 * way, headY - 8]];
    poly(ctx, plume, 'rgb(232,188,62)');
    outline(ctx, plume, INK, 0.9);
  }
  if (s.state === S.WORKING) drawTool(ctx, x, bodyY, s.role, t, s.id, way);
  if (s.role === 'archer') drawBow(ctx, x, bodyY, way);
  if (s.role === 'mage') drawMageStaff(ctx, x, bodyY, way, t + s.id);
  if (detail && s.role === 'soldier' && look.rank > 0) {
    // chevrons on the sleeve, one to three by rank
    for (let k = 0; k < look.rank; k++) poly(ctx, [[x - 4.4, bodyY - 3.2 + k * 1.7], [x - 2.2, bodyY - 2.2 + k * 1.7], [x, bodyY - 3.2 + k * 1.7], [x, bodyY - 2.4 + k * 1.7], [x - 2.2, bodyY - 1.4 + k * 1.7], [x - 4.4, bodyY - 2.4 + k * 1.7]], 'rgb(238,200,70)');
  }
  if (s.role === 'soldier') {
    drawShield(ctx, x - 4.4 * bw * way, bodyY + 0.5, col, way);
    drawSword(ctx, x, bodyY, s.state === S.FIGHTING || s.state === S.SKIRMISH, t + s.id, way);
  }
  // a load is stacked side by side, then on top
  if (holding) s.held().forEach((good, k, all) => {
    const gx = x + (all.length > 1 && k < 2 ? k * 11 - 5.5 : 0);
    const gy = headY - 10 - (k === 2 ? 11 : 0);
    ctx.save();
    ctx.translate(gx, gy);
    ctx.scale(1.35, 1.35); // loads stay easy to see on a small person
    ellipse(ctx, 0, 0, 7.4, 5.4, 'rgba(24,16,8,0.45)');
    drawGood(ctx, 0, 0, good);
    ctx.restore();
  });
}

/** 1 if the way the settler is heading goes right on screen, else -1. */
function facing(s, mapWidth) {
  const [ax, ay] = s.visual(0, mapWidth);
  const [bx, by] = s.visual(1, mapWidth);
  return toWorld(bx, by).x - toWorld(ax, ay).x < 0 ? -1 : 1; // on screen, so the turn of the map counts
}

function drawShield(ctx, sx, sy, col, way) {
  const shield = [
    [sx - 2.4, sy - 3.6],
    [sx + 2.4, sy - 3.6],
    [sx + 2.2, sy + 1.2],
    [sx, sy + 4.0],
    [sx - 2.2, sy + 1.2],
  ];
  poly(ctx, shield, css(col));
  outline(ctx, shield, 'rgb(198,204,214)', 1.2);
  outline(ctx, shield, INK, 0.7);
  circle(ctx, sx + 0.3 * way, sy - 0.5, 1.0, 'rgb(225,192,82)');
}

function drawSword(ctx, x, bodyY, fighting, t, way = 1) {
  const baseA = fighting ? -1.9 + Math.sin(t * 14) * 1.1 : -0.65;
  const a = way > 0 ? baseA : Math.PI - baseA;
  const hx = x + 5 * way;
  const hy = bodyY;
  const tipX = hx + Math.cos(a) * 12.5;
  const tipY = hy + Math.sin(a) * 12.5;
  line(ctx, hx, hy, tipX, tipY, INK, 3.3);
  line(ctx, hx, hy, tipX, tipY, 'rgb(218,224,236)', 1.9);
  line(ctx, hx, hy, hx + Math.cos(a) * 9, hy + Math.sin(a) * 9, 'rgba(255,255,255,0.65)', 0.7);
  line(ctx, hx - Math.sin(a) * 2.8, hy + Math.cos(a) * 2.8, hx + Math.sin(a) * 2.8, hy - Math.cos(a) * 2.8, 'rgb(198,158,64)', 1.7);
  if (fighting && Math.sin(t * 14) > 0.7) circle(ctx, hx + 8 * way, hy - 8, 3, 'rgba(255,240,150,0.85)');
}

function drawBow(ctx, x, bodyY, way = 1) {
  const bx = x + 5.2 * way;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(bx, bodyY - 9);
  ctx.quadraticCurveTo(bx + 5.5 * way, bodyY - 1, bx, bodyY + 7);
  ctx.stroke();
  ctx.strokeStyle = 'rgb(138,90,46)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  line(ctx, bx, bodyY - 9, bx, bodyY + 7, 'rgba(240,236,220,0.85)', 0.75);
}

function drawMageStaff(ctx, x, bodyY, way, t) {
  const sx = x + 5.5 * way;
  line(ctx, sx, bodyY + 9, sx + 0.8 * way, bodyY - 11, INK, 2.8);
  line(ctx, sx, bodyY + 9, sx + 0.8 * way, bodyY - 11, 'rgb(118,74,40)', 1.6);
  const pulse = 0.75 + 0.25 * Math.sin(t * 4);
  circle(ctx, sx + 0.9 * way, bodyY - 12.2, 2.8, `rgba(120,200,255,${(0.32 * pulse).toFixed(2)})`);
  circle(ctx, sx + 0.9 * way, bodyY - 12.2, 1.5, 'rgb(165,232,255)');
}

function drawHat(ctx, x, y, role, way = 1, rank = 0) {
  switch (role) {
    case 'archer': {
      // a pointed hood with a white feather
      const hood = [[x - 4.8, y - 1], [x - 1.5 * way, y - 6.6], [x + 4.8, y - 1]];
      poly(ctx, hood, css([0.12, 0.42, 0.36]));
      outline(ctx, hood, INK, 1.1);
      const feather = [[x - 0.5 * way, y - 5.2], [x - 5.8 * way, y - 9.8], [x - 2.6 * way, y - 4.2]];
      poly(ctx, feather, 'rgb(246,246,238)');
      outline(ctx, feather, INK, 0.7);
      break;
    }
    case 'carrier':
      ellipse(ctx, x + 0.8 * way, y - 2.4, 5.2, 1.9, INK);
      ellipse(ctx, x + 0.8 * way, y - 2.5, 4.7, 1.5, css([0.46, 0.32, 0.18]));
      ellipse(ctx, x, y - 3.6, 3.6, 2.0, INK);
      ellipse(ctx, x, y - 3.6, 3.1, 1.6, css([0.64, 0.48, 0.28]));
      break;
    case 'woodcutter':
    case 'forester': {
      const cap = [[x - 5.2, y - 1.8], [x - 0.5 * way, y - 8.6], [x + 5.2, y - 1.8]];
      poly(ctx, cap, css(darken(roleColor(role), 0.28)));
      outline(ctx, cap, INK, 1.1);
      line(ctx, x - 4.6, y - 1.8, x + 4.6, y - 1.8, css(darken(roleColor(role), 0.45)), 1.2);
      break;
    }
    case 'stonecutter':
    case 'soldier':
      circle(ctx, x, y - 2.1, 4.6, INK);
      circle(ctx, x, y - 2.1, 4.0, css([0.62, 0.65, 0.72]));
      ellipse(ctx, x + 1.0 * way, y - 3.4, 2.0, 1.0, 'rgba(255,255,255,0.45)');
      rect(ctx, x - 5.2, y - 1.2, 10.4, 1.5, css([0.42, 0.44, 0.52]));
      if (role === 'soldier' && rank > 0) {
        const crestCol = rank >= 3 ? 'rgb(242,198,64)' : 'rgb(214,48,44)';
        poly(ctx, [[x - 1.2 * way, y - 5.6], [x - 3.4 * way, y - 9.2], [x + 1.6 * way, y - 6.2]], crestCol);
      }
      break;
    case 'sawyer':
      // a light flat cap with visor
      rect(ctx, x - 4.6, y - 5.2, 9.2, 2.8, css([0.9, 0.82, 0.62]));
      ctx.strokeStyle = INK; ctx.lineWidth = 1.0; ctx.strokeRect(x - 4.6, y - 5.2, 9.2, 2.8);
      rect(ctx, x - 4.6 + 1.2 * way, y - 2.8, 9.2, 0.9, css([0.66, 0.56, 0.36]));
      break;
    case 'wainwright':
      // a wide dark hat
      ellipse(ctx, x, y - 2.4, 6.8, 2.1, INK);
      ellipse(ctx, x, y - 2.5, 6.2, 1.7, css([0.28, 0.19, 0.13]));
      rect(ctx, x - 3.5, y - 6.5, 7.0, 4.1, css([0.36, 0.24, 0.16]));
      ctx.strokeStyle = INK; ctx.lineWidth = 1.0; ctx.strokeRect(x - 3.5, y - 6.5, 7.0, 4.1);
      break;
    case 'shipwright':
      // a sailor's cap: white crown, blue band
      circle(ctx, x, y - 2.6, 4.4, INK);
      circle(ctx, x, y - 2.8, 3.9, css([0.94, 0.94, 0.9]));
      rect(ctx, x - 4.2, y - 1.6, 8.4, 1.5, css([0.16, 0.3, 0.56]));
      break;
    case 'stablehand':
      circle(ctx, x, y - 2, 4.4, INK);
      circle(ctx, x, y - 2, 3.9, css([0.52, 0.38, 0.24]));
      rect(ctx, x - 4.8 + 0.8 * way, y - 1.2, 9.4, 1.3, css([0.34, 0.24, 0.15]));
      break;
    case 'trainer':
      // a cap with a tall red plume
      circle(ctx, x, y - 2, 4.5, INK);
      circle(ctx, x, y - 2, 4.0, css([0.24, 0.22, 0.32]));
      line(ctx, x, y - 5, x - 3.8 * way, y - 11.5, INK, 3.0);
      line(ctx, x, y - 5, x - 3.8 * way, y - 11.5, 'rgb(218,42,38)', 2.0);
      break;
    case 'toolsmith':
      // a red kerchief with a knot
      rect(ctx, x - 4.2, y - 4.6, 8.4, 2.6, 'rgb(190,44,40)');
      ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.strokeRect(x - 4.2, y - 4.6, 8.4, 2.6);
      circle(ctx, x - 4.2 * way, y - 3, 1.5, 'rgb(190,44,40)');
      break;
    case 'fisher':
    case 'farmer':
    case 'pigfarmer':
    case 'cowherd': {
      const brimCol = role === 'cowherd' ? css([0.42, 0.27, 0.16]) : role === 'pigfarmer' ? css([0.7, 0.5, 0.3]) : css([0.88, 0.78, 0.44]);
      const crownCol = role === 'cowherd' ? css([0.52, 0.34, 0.2]) : role === 'pigfarmer' ? css([0.8, 0.6, 0.38]) : css([0.94, 0.86, 0.5]);
      ellipse(ctx, x, y - 2.3, 7.0, 2.2, INK);
      ellipse(ctx, x, y - 2.4, 6.4, 1.8, brimCol);
      ellipse(ctx, x, y - 4.0, 3.7, 2.3, INK);
      ellipse(ctx, x, y - 4.0, 3.2, 1.9, crownCol);
      rect(ctx, x - 3.0, y - 3.2, 6.0, 0.8, 'rgba(90,50,25,0.55)');
      break;
    }
    case 'forager': {
      const cap = [[x - 5, y - 1.5], [x, y - 7.2], [x + 5, y - 1.5]];
      poly(ctx, cap, css([0.62, 0.3, 0.5]));
      outline(ctx, cap, INK, 1.0);
      circle(ctx, x + 2.6 * way, y - 4.8, 1.5, 'rgb(196,34,30)');
      break;
    }
    case 'beekeeper':
      // wide straw hat with a veil
      ellipse(ctx, x, y - 2.5, 7.2, 2.3, INK);
      ellipse(ctx, x, y - 2.6, 6.6, 1.9, css([0.9, 0.82, 0.5]));
      ellipse(ctx, x, y - 4.2, 3.6, 2.2, INK);
      ellipse(ctx, x, y - 4.2, 3.1, 1.8, css([0.94, 0.86, 0.54]));
      rect(ctx, x - 4.4, y - 2.2, 8.8, 5.2, 'rgba(255,255,255,0.28)');
      break;
    case 'mage': {
      // tall pointed hat with curved tip, gold band and star
      const hat = [[x - 5.6, y - 2], [x - 1.8 * way, y - 13.5], [x + 5.6, y - 2]];
      poly(ctx, hat, css([0.34, 0.2, 0.62]));
      outline(ctx, hat, INK, 1.1);
      ellipse(ctx, x, y - 2, 6.8, 1.9, INK);
      ellipse(ctx, x, y - 2, 6.2, 1.5, css([0.26, 0.15, 0.5]));
      line(ctx, x - 3.6, y - 2.6, x + 3.6, y - 2.6, 'rgb(235,195,70)', 1.1);
      circle(ctx, x + 0.4 * way, y - 7.2, 1.1, 'rgb(255,230,110)');
      break;
    }
    case 'scholar': {
      // a flat blue cap with a tassel
      ellipse(ctx, x, y - 2.4, 6.4, 2.0, INK);
      ellipse(ctx, x, y - 2.6, 5.8, 1.6, css([0.2, 0.32, 0.66]));
      line(ctx, x, y - 2.6, x + 5 * way, y - 0.4, 'rgb(235,195,70)', 1.1);
      break;
    }
    case 'healer':
      rect(ctx, x - 4.1, y - 5.7, 8.2, 3.5, css([0.97, 0.97, 0.95]));
      ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.strokeRect(x - 4.1, y - 5.7, 8.2, 3.5);
      rect(ctx, x - 0.7, y - 5.2, 1.4, 2.6, 'rgb(200,40,40)');
      rect(ctx, x - 1.6, y - 4.5, 3.2, 1.2, 'rgb(200,40,40)');
      break;
    case 'hunter': {
      // green cap with a feather
      const hcap = [[x - 4.8, y - 1.6], [x - 1 * way, y - 6.8], [x + 4.8, y - 1.6]];
      poly(ctx, hcap, css([0.2, 0.42, 0.24]));
      outline(ctx, hcap, INK, 1.0);
      line(ctx, x - 0.5 * way, y - 5.6, x - 4.6 * way, y - 9.2, 'rgb(220,70,50)', 1.3);
      break;
    }
    case 'goatherd':
      ellipse(ctx, x, y - 2.3, 6.6, 2.0, INK);
      ellipse(ctx, x, y - 2.4, 6.0, 1.6, css([0.52, 0.44, 0.3]));
      ellipse(ctx, x, y - 3.9, 3.5, 2.2, INK);
      ellipse(ctx, x, y - 3.9, 3.0, 1.8, css([0.62, 0.54, 0.36]));
      break;
    case 'poulterer':
      ellipse(ctx, x, y - 2.3, 6.8, 2.0, INK);
      ellipse(ctx, x, y - 2.4, 6.2, 1.6, css([0.84, 0.68, 0.34]));
      ellipse(ctx, x, y - 3.8, 3.4, 2.0, INK);
      ellipse(ctx, x, y - 3.8, 2.9, 1.6, css([0.92, 0.78, 0.42]));
      break;
    case 'dairymaid':
    case 'cheesemaker':
      // a white bonnet / cap
      circle(ctx, x, y - 2.6, 4.9, INK);
      circle(ctx, x, y - 2.6, 4.4, css([0.96, 0.96, 0.94]));
      rect(ctx, x - 5, y - 1.4, 10, 1.4, css(role === 'cheesemaker' ? [0.88, 0.76, 0.38] : [0.82, 0.84, 0.88]));
      break;
    case 'oilmaker':
      circle(ctx, x, y - 2.2, 4.6, INK);
      circle(ctx, x, y - 2.2, 4.1, css([0.42, 0.52, 0.26]));
      rect(ctx, x - 4.8 + 0.8 * way, y - 1.2, 9.4, 1.3, css([0.3, 0.38, 0.18]));
      break;
    case 'butcher':
      rect(ctx, x - 4.1, y - 7.4, 8.2, 5, css([0.97, 0.97, 0.95]));
      ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.strokeRect(x - 4.1, y - 7.4, 8.2, 5);
      rect(ctx, x - 4.6, y - 3, 9.2, 1.2, css([0.85, 0.85, 0.85]));
      break;
    case 'miner':
      circle(ctx, x, y - 2.1, 4.6, INK);
      circle(ctx, x, y - 2.1, 4.1, css([0.9, 0.78, 0.2]));
      rect(ctx, x - 5, y - 1, 10, 1.5, css([0.7, 0.6, 0.15]));
      circle(ctx, x + 2.0 * way, y - 3.9, 1.4, '#fff6b0');
      break;
    case 'smelter':
      rect(ctx, x - 4.2, y - 5.2, 8.4, 3.1, css([0.22, 0.2, 0.22]));
      ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.strokeRect(x - 4.2, y - 5.2, 8.4, 3.1);
      break;
    case 'miller':
      // a soft grey-blue cap
      circle(ctx, x, y - 2.2, 4.6, INK);
      circle(ctx, x, y - 2.2, 4.1, css([0.55, 0.63, 0.78]));
      break;
    case 'baker':
      // puffy chef's toque
      ellipse(ctx, x, y - 6.2, 4.4, 2.5, INK);
      ellipse(ctx, x, y - 6.2, 3.9, 2.1, css([0.98, 0.98, 0.96]));
      rect(ctx, x - 3.6, y - 5.2, 7.2, 2.8, css([0.95, 0.95, 0.92]));
      ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.strokeRect(x - 3.6, y - 5.2, 7.2, 2.8);
      break;
    case 'explorer':
      // wide-brimmed adventure hat with a compass/buckle band
      ellipse(ctx, x, y - 2.3, 7.2, 2.1, INK);
      ellipse(ctx, x, y - 2.4, 6.6, 1.7, css([0.32, 0.52, 0.36]));
      ellipse(ctx, x, y - 4.0, 3.8, 2.2, INK);
      ellipse(ctx, x, y - 4.0, 3.3, 1.8, css([0.4, 0.62, 0.44]));
      rect(ctx, x - 3.0, y - 3.1, 6.0, 0.9, 'rgb(212,174,78)');
      break;
    case 'artisan':
      // warm leather-banded craftsman cap
      circle(ctx, x, y - 2.2, 4.7, INK);
      circle(ctx, x, y - 2.2, 4.2, css([0.74, 0.48, 0.26]));
      rect(ctx, x - 4.4, y - 1.3, 8.8, 1.3, css([0.46, 0.28, 0.14]));
      break;
    case 'thief':
      // dark pointed hood and face mask
      poly(ctx, [[x - 5.4, y - 0.5], [x - 1.5 * way, y - 7.8], [x + 5.4, y - 0.5]], css([0.16, 0.14, 0.22]));
      outline(ctx, [[x - 5.4, y - 0.5], [x - 1.5 * way, y - 7.8], [x + 5.4, y - 0.5]], INK, 1.0);
      rect(ctx, x - 3.6, y + 0.2, 7.2, 2.4, css([0.12, 0.1, 0.16]));
      break;
    default:
      break;
  }
}

/** Where a worker is in a swing: 0 to 1, with the blow landing as it wraps round. */
export const swingPhase = (id, t) => (t * 1.5 + id * 0.37) % 1;

/** What flies off when a blow lands. */
const CHIPS = { woodcutter: 'rgb(232,190,128)', stonecutter: 'rgb(238,232,212)', forester: 'rgb(150,108,68)',
  farmer: 'rgb(244,214,96)', fisher: 'rgb(226,244,255)' };

/** Chips, earth or spray thrown up just after a worker's blow lands. */
export function drawChips(ctx, x, y, s, t) {
  const color = CHIPS[s.role];
  const p = swingPhase(s.id, t) / 0.45;
  if (!color || p >= 1) return;
  for (let k = 0; k < 6; k++) {
    const way = hash01(s.id, k, 301) * 2 - 0.7;
    const cx = x + way * 17 * p;
    const cy = y - 6 - hash01(s.id, k, 302) * 14 * Math.sin(p * Math.PI) + p * p * 8;
    rect(ctx, cx - 1.7, cy - 1.7, 3.4, 3.4, 'rgba(30,20,10,0.55)');
    rect(ctx, cx - 1.1, cy - 1.1, 2.2, 2.2, color);
  }
}

function drawTool(ctx, x, bodyY, role, t, id, way = 1) {
  // a slow lift, then a quick strike
  const p = swingPhase(id, t);
  const rawAngle = p < 0.72 ? 0.35 - (p / 0.72) * 2.6 : -2.25 + ((p - 0.72) / 0.28) * 2.6;
  const angle = way > 0 ? rawAngle : Math.PI - rawAngle;
  const hx = x + 4 * way;
  const hy = bodyY - 1;
  const tx = hx + Math.cos(angle) * 14;
  const ty = hy + Math.sin(angle) * 14;
  line(ctx, hx, hy, tx, ty, INK, 4);
  line(ctx, hx, hy, tx, ty, css([0.56, 0.38, 0.18]), 2.2);
  if (role === 'woodcutter' || role === 'stonecutter') {
    // the head sits across the end of the haft: a blade for wood, a pick for stone
    const nx = -Math.sin(angle) * way;
    const ny = Math.cos(angle) * way;
    const at = (along, across) => [tx + Math.cos(angle) * along + nx * across, ty + Math.sin(angle) * along + ny * across];
    const head = role === 'woodcutter'
      ? [at(-3, 0), at(-5, 6), at(2, 6), at(1, 0)]
      : [at(-1.5, -7), at(1.5, 0), at(-1.5, 7), at(-2.5, 0)];
    poly(ctx, head, css([0.86, 0.88, 0.92]));
    outline(ctx, head, INK, 1.2);
  }
  if (role === 'forester') rect(ctx, tx - 2, ty - 1, 4, 4, css([0.55, 0.55, 0.6]));
  if (role === 'farmer') {
    line(ctx, tx - 3, ty + 1, tx + 3, ty - 1, css([0.72, 0.72, 0.76]), 1.6);
  }
  if (role === 'fisher') {
    line(ctx, tx, ty, tx + 6 * way, ty + 9, 'rgba(255,255,255,0.7)', 0.7);
  }
}
