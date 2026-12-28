// Code-drawn settlers: clothes, hats, tools and what they carry.
import { S } from '../sim/settler.js';
import { looksOf, DIRTY_TRADES } from './looks.js';
import { toWorld } from './iso.js';
import { party, viewer, SIDE_COLORS, TAU, css, ellipse, line, poly, SHADE, INK, darken, lighten, outline, circle, rect, mix, hash01 } from './shapes.js';
import { ANIMALS, drawCarriage, drawGood, goodBody, SADDLE } from './art.js';
import { sprite, stamp } from './sprites.js';

// one hue to a family of trades, hat and tool tell them apart; blue is the carriers' alone
export const ROLE_COLORS = {
  carrier: [0.27, 0.5, 0.74],
  woodcutter: [0.3, 0.5, 0.26],
  forester: [0.42, 0.62, 0.3],
  sawyer: [0.55, 0.62, 0.3],
  stonecutter: [0.6, 0.6, 0.62],
  miner: [0.36, 0.36, 0.42],
  smelter: [0.5, 0.22, 0.16],
  toolsmith: [0.66, 0.3, 0.18],
  weaponsmith: [0.3, 0.2, 0.24],
  farmer: [0.86, 0.72, 0.3],
  miller: [0.92, 0.9, 0.84],
  baker: [0.96, 0.94, 0.92],
  forager: [0.62, 0.36, 0.52],
  fisher: [0.2, 0.58, 0.56],
  hunter: [0.44, 0.34, 0.2],
  beekeeper: [0.95, 0.84, 0.36],
  oilmaker: [0.52, 0.54, 0.2],
  pigfarmer: [0.86, 0.54, 0.54],
  cowherd: [0.56, 0.3, 0.18],
  goatherd: [0.78, 0.7, 0.58],
  poulterer: [0.9, 0.56, 0.24],
  dairymaid: [0.74, 0.92, 0.88],
  cheesemaker: [0.94, 0.78, 0.44],
  butcher: [0.8, 0.26, 0.28],
  stablehand: [0.48, 0.38, 0.52],
  wainwright: [0.34, 0.44, 0.4],
  shipwright: [0.22, 0.2, 0.44],
  soldier: [0.72, 0.16, 0.14], // on the map soldiers, archers and trainers wear their side's colour
  archer: [0.72, 0.18, 0.14],
  trainer: [0.74, 0.2, 0.14],
  mage: [0.42, 0.28, 0.7],
  scholar: [0.3, 0.26, 0.52],
  healer: [0.9, 0.94, 0.9],
  explorer: [0.74, 0.54, 0.28],
  artisan: [0.82, 0.44, 0.58],
  thief: [0.2, 0.2, 0.26],
};
/** The belt of those who wear their side's colour. */
const MILITARY_TRIM = { soldier: [0.14, 0.12, 0.14], archer: [0.2, 0.6, 0.26], trainer: [0.94, 0.74, 0.2] };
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
  if (size === 1) return drawPerson(ctx, x, y, s, t, mapWidth, detail, pose);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  drawPerson(ctx, 0, 0, s, t, mapWidth, detail, pose);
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

function drawPerson(ctx, x, y, s, t, mapWidth, detail, pose) {
  const moving = s.isMoving();
  const phase = t * 11 + s.id * 1.7;
  const swing = moving ? Math.sin(phase) * 3.1 : 0;
  const breath = moving ? 0 : Math.sin(t * 2.4 + s.id * 1.3) * 0.35;
  const bob = moving ? Math.abs(Math.sin(phase)) * 1.35 : party && s.player === viewer ? Math.abs(Math.sin(t * 6 + s.id)) * 2.2 : breath;
  // a soldier's coat is red by trade: blue's and green's stay their colour on their own screen
  const marching = s.home < 0 && (s.role === 'soldier' || s.role === 'archer'); // one of an army
  const bySide = s.player !== viewer || (marching && viewer !== 1);
  const trim = MILITARY_TRIM[s.role];
  const col = trim || bySide ? SIDE_COLORS[s.player] : roleColor(s.role);
  const kind = moving ? '' : pose?.kind || '';
  const sit = kind === 'sit';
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
    s.held().forEach((good, k) => {
      ctx.save();
      ctx.translate(x + (k % 2 ? 1 : -9) * way, y - 16 - (k > 1 ? 8 : 0));
      ctx.scale(1.4, 1.4);
      drawGood(ctx, 0, 0, good);
      ctx.restore();
    });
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
    way = (kind && pose.way) || settlerFacing(s, mapWidth);
    ellipse(ctx, x + 5.5 * way, y + 2, 9.5, 2.8, `rgba(${SHADE},0.28)`);
    ellipse(ctx, x + 0.5, y + 0.5, 5.8, 2.4, `rgba(${SHADE},0.38)`);
    const liftL = moving ? Math.max(0, Math.sin(phase)) * 1.6 : 0;
    const liftR = moving ? Math.max(0, -Math.sin(phase)) * 1.6 : 0;
    const lx = x - 1.9 + swing;
    const ly = y - liftL;
    const rx = x + 1.9 - swing;
    const ry = y - liftR;
    if (sit) {
      stamp(ctx, logSprite(), x - 1.5 * way, y);
      for (const [dx, pCol] of [[-1.6, pantsDark], [1.6, pants]]) {
        const knee = x + dx + 4.6 * way;
        line(ctx, x + dx, y - 4.6, knee, y - 7.6, INK, 4.4);
        line(ctx, knee, y - 7.6, knee + way, y - 0.4, INK, 4.4);
        line(ctx, x + dx, y - 4.6, knee, y - 7.6, pCol, 2.7);
        line(ctx, knee, y - 7.6, knee + way, y - 0.6, pCol, 2.7);
        ellipse(ctx, knee + 1.6 * way, y - 0.1, 2.3, 1.4, INK);
        ellipse(ctx, knee + 1.6 * way, y - 0.4, 1.7, 1.0, bootCol);
      }
    }
    // back leg slightly darker for depth, then front leg
    const backFirst = way > 0;
    const legs = backFirst
      ? [[x - 1.9, y - 7.2 - bob, lx, ly, pantsDark], [x + 1.9, y - 7.2 - bob, rx, ry, pants]]
      : [[x + 1.9, y - 7.2 - bob, rx, ry, pantsDark], [x - 1.9, y - 7.2 - bob, lx, ly, pants]];
    for (const [hx0, hy0, fx, fy, pCol] of sit ? [] : legs) {
      line(ctx, hx0, hy0, fx, fy + 0.4, INK, 4.4);
      line(ctx, hx0, hy0, fx, fy - 0.4, pCol, 2.7);
      ellipse(ctx, fx + 0.6 * way, fy + 0.1, 2.3, 1.4, INK);
      ellipse(ctx, fx + 0.6 * way, fy - 0.2, 1.7, 1.0, bootCol);
    }
  }
  const drop = sit ? 4.6 : 0;
  const bodyY = y - 12.5 - bob + drop;
  const look = looksOf(s.id, s.role);
  const standing = !driving && !ride;
  const bw = look.build === 0 ? 0.88 : look.build === 2 ? 1.15 : 1; // slim or stocky
  const elder = look.age === 2;
  const skin = css(look.skin);
  const skinShade = css(darken(look.skin, 0.1));
  const tunic = look.shade ? [col[0] + look.shade, col[1] + look.shade, col[2] + look.shade] : col;
  const tunicDark = css(darken(tunic, 0.22));
  const tunicLit = css(lighten(tunic, 0.16));
  const trimCol = css(trim || look.trim);
  const holding = !driving && s.held().length > 0;
  const dirty = detail ? grimeOf(s, t, DIRTY_TRADES.has(s.role)) : 0;
  const lean = (elder ? 1.0 * way : 0) + (kind === 'sweep' ? 1.2 * way : 0);
  const headY = y - 21.5 - bob + (elder ? 0.9 : 0) + drop;
  // tools show on anyone with their hands free; a laden person shows only the load
  const tool = detail && !holding && !driving && !kind ? TOOLS[s.role] || TOOLS.carrier : null;
  const working = s.state === S.WORKING;
  const fighting = s.state === S.FIGHTING || s.state === S.SKIRMISH;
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
  if (s.role === 'archer' && !holding) {
    const qx = x - 4.2 * way;
    line(ctx, qx, bodyY - 6.5, qx + 2.2 * way, bodyY + 1, INK, 3.2);
    line(ctx, qx, bodyY - 6.5, qx + 2.2 * way, bodyY + 1, 'rgb(126,82,42)', 1.9);
    line(ctx, qx - 0.8 * way, bodyY - 8.2, qx, bodyY - 6.2, 'rgb(235,235,220)', 1);
    line(ctx, qx + 0.8 * way, bodyY - 8.0, qx + 0.5 * way, bodyY - 6.0, 'rgb(220,70,50)', 1);
  }

  // what rides on the back, or over the shoulder, goes behind the body
  if (tool && tool.kind === 'back') stamp(ctx, toolSprite(s.role, way), x - 5.6 * bw * way, bodyY - 0.5);
  if (tool && tool.kind === 'long' && !working && !(s.role === 'soldier' && (fighting || !moving))) {
    turned(ctx, toolSprite(s.role, way), x + 2.5 * way, bodyY - 1, way > 0 ? -2.3 : Math.PI + 2.3);
  }

  // back arm (behind torso)
  const backShoulderX = x - 4.1 * bw * way;
  const yawn = kind === 'stretch' && Math.sin(pose.phase * 0.9) > 0.35;
  const speaking = kind === 'chat' && pose.speaking;
  const backHandX = holding ? x - 4.4 * bw * way : yawn ? x - 7.6 * way : backShoulderX - (swing * 0.55 + 0.8) * way;
  const backHandY = holding ? headY - 4 : yawn ? headY - 3 : bodyY + 3.0;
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
    const aCol = s.role === 'butcher' ? 'rgba(240,234,228,0.95)' : s.role === 'baker' ? 'rgba(196,50,40,0.95)' : 'rgba(250,248,242,0.92)';
    const apron = [[x - 3.0, bodyY - 2.4], [x + 3.0, bodyY - 2.4], [x + 3.8, bodyY + 5.0], [x - 3.8, bodyY + 5.0]];
    poly(ctx, apron, aCol);
    outline(ctx, apron, 'rgba(60,45,35,0.45)', 0.8);
    if (s.role === 'butcher') rect(ctx, x - 2.2, bodyY + 1.4, 4.4, 1.5, 'rgba(170,40,38,0.45)');
  }

  if (s.role === 'healer') {
    rect(ctx, x - 1, bodyY - 3.4, 2, 5, 'rgb(46,140,62)');
    rect(ctx, x - 2.5, bodyY - 1.9, 5, 2, 'rgb(46,140,62)');
  }

  if (look.woman && standing && !sit) {
    // a skirt in the tunic's colour, swaying as she walks, with outline and fold highlight
    const sk = [[x - 4.6 * bw, bodyY + 2.6], [x + 4.6 * bw, bodyY + 2.6], [x + 6.2 + swing * 0.32, y - 2.4], [x - 6.2 + swing * 0.32, y - 2.4]];
    poly(ctx, sk, css(darken(tunic, 0.08)));
    poly(ctx, [[x + 0.5 * way, bodyY + 2.6], [x + 4.4 * bw * way, bodyY + 2.6], [x + 5.6 * way + swing * 0.32, y - 2.4], [x + 1.0 * way + swing * 0.32, y - 2.4]], 'rgba(255,255,255,0.08)');
    outline(ctx, sk, INK, 1.2);
    line(ctx, x - 6.0 + swing * 0.32, y - 2.6, x + 6.0 + swing * 0.32, y - 2.6, trimCol, 1.1);
  }

  // front arm
  const frontShoulderX = x + 4.1 * bw * way;
  let frontHandX = holding ? x + 4.4 * bw * way : frontShoulderX + (swing * 0.55 + 0.6) * way;
  let frontHandY = holding ? headY - 4 : bodyY + 3.0;
  if (yawn) { frontHandX = x + 7.6 * way; frontHandY = headY - 3; }
  if (speaking) { frontHandX = x + 8.4 * way; frontHandY = bodyY - 2.5 + (pose.move ? Math.sin(pose.phase * 7) * 1.8 : 0); }
  if (kind === 'sweep') { frontHandX = x + 6 * way; frontHandY = bodyY + 0.5; }
  line(ctx, frontShoulderX, bodyY - 2.6, frontHandX, frontHandY, INK, 3.5);
  line(ctx, frontShoulderX, bodyY - 2.6, frontHandX, frontHandY, css(darken(tunic, 0.04)), 2.1);
  if (detail) {
    // cuff in trim color + hand
    circle(ctx, frontHandX - 0.3 * way, frontHandY - 0.5, 1.15, trimCol);
    circle(ctx, frontHandX, frontHandY, 1.3, INK);
    circle(ctx, frontHandX, frontHandY, 1.0, skin);
  }

  if (elder && standing && !holding && !kind && !working && (TOOLS[s.role] || TOOLS.carrier).kind === 'back') {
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
    if ((look.style !== 2 && s.role !== 'toolsmith') || elder) {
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
    if (yawn) {
      circle(ctx, hx + faceShift, my + 0.2, 1.1, '#5a2a22');
    } else if (look.mood === 'cheerful' && s.state !== S.WORKING) {
      ctx.strokeStyle = '#5a2a22'; ctx.lineWidth = 0.65; ctx.beginPath(); ctx.arc(hx + faceShift, my - 0.6, 1.1, 0.2, Math.PI - 0.2); ctx.stroke();
    } else if (look.mood === 'tired' || dirty > 0.6) {
      line(ctx, hx + faceShift - 0.8, my + 0.4, hx + faceShift + 0.8, my + 0.4, '#5a2a22', 0.6);
    } else {
      line(ctx, hx + faceShift - 0.7, my, hx + faceShift + 0.7, my, '#5a2a22', 0.55);
    }
    if (dirty > 0.25) circle(ctx, hx - 1.5 * way, headY + 1.6, 0.85 + dirty * 0.45, `rgba(40,30,24,${(dirty * 0.48).toFixed(2)})`); // a sooty cheek
  }

  const hat = HATS[s.role] || HATS.carrier;
  if (detail) stamp(ctx, hatSprite(s.role, way, look.rank), hx, headY);
  else ellipse(ctx, hx, headY - 3.6, 6, 3, hat.color);
  // a mounted soldier is a knight, with a plume on the helmet
  if (ride && s.role === 'soldier') {
    const plume = [[hx - 1 * way, headY - 7], [hx - 8 * way, headY - 14], [hx + 2 * way, headY - 9]];
    poly(ctx, plume, 'rgb(232,188,62)');
    outline(ctx, plume, INK, 0.9);
  }
  if (tool && !(s.role === 'soldier' && fighting)) {
    const img = tool.kind === 'back' ? null : toolSprite(s.role, way);
    if (!img) {
      // already drawn behind
    } else if (working) {
      // a slow lift, then a quick strike
      const p = swingPhase(s.id, t);
      const a = p < 0.72 ? 0.35 - (p / 0.72) * 2.6 : -2.25 + ((p - 0.72) / 0.28) * 2.6;
      if (tool.kind === 'long') turned(ctx, img, x + 4 * way, bodyY - 1, way > 0 ? a : Math.PI - a);
      else turned(ctx, img, frontHandX, frontHandY, a * 0.3 * way);
    } else if (tool.kind === 'hand') {
      stamp(ctx, img, frontHandX + 0.6 * way, frontHandY);
    } else if (tool.kind === 'upright') {
      stamp(ctx, img, x + 6.2 * way, bodyY + 2);
    } else if (s.role === 'soldier' && !moving) {
      turned(ctx, img, x + 6.4 * way, bodyY + 4.5, -Math.PI / 2); // at ease, the spear grounded
    }
    if (s.role === 'mage') circle(ctx, x + 6.2 * way, bodyY - 13.5, 3, `rgba(120,200,255,${(0.24 + 0.1 * Math.sin((t + s.id) * 4)).toFixed(2)})`);
  }
  if (kind === 'sweep') {
    const k = pose.move ? Math.sin(pose.phase * 3.2) : 0;
    turned(ctx, toolSprite('broom', way), frontHandX, frontHandY, way > 0 ? 1.05 + k * 0.3 : Math.PI - 1.05 - k * 0.3);
    if (detail && pose.move && Math.abs(k) > 0.4) {
      circle(ctx, x + (13 + k * 3) * way, y - 1, 2, 'rgba(206,186,150,0.55)');
      circle(ctx, x + (16 + k * 4) * way, y - 3, 1.4, 'rgba(206,186,150,0.4)');
    }
  }
  // three small dots above whoever is speaking
  if (detail && speaking) stamp(ctx, dotsSprite(), hx + 2 * way, headY - 13);
  if (detail && s.role === 'soldier' && look.rank > 0) {
    // chevrons on the sleeve, one to three by rank
    for (let k = 0; k < look.rank; k++) poly(ctx, [[x - 4.4, bodyY - 3.2 + k * 1.7], [x - 2.2, bodyY - 2.2 + k * 1.7], [x, bodyY - 3.2 + k * 1.7], [x, bodyY - 2.4 + k * 1.7], [x - 2.2, bodyY - 1.4 + k * 1.7], [x - 4.4, bodyY - 2.4 + k * 1.7]], 'rgb(238,200,70)');
  }
  if (s.role === 'soldier') {
    drawShield(ctx, x - 4.4 * bw * way, bodyY + 0.5, col, way);
    if (fighting) drawSword(ctx, x, bodyY, true, t + s.id, way);
  }
  // a load is stacked side by side, then on top
  if (holding) {
    const big = detail ? 1 : 1.3; // zoomed out, a load is still worth seeing
    s.held().forEach((good, k, all) => {
      const gx = x + (all.length > 1 && k < 2 ? k * 15 - 7.5 : 0) * big;
      const gy = headY - 3 - (10.5 + (k === 2 ? 14 : 0)) * big;
      if (big === 1) return stamp(ctx, loadSprite(good), gx, gy);
      ctx.save();
      ctx.translate(gx, gy);
      ctx.scale(big, big);
      stamp(ctx, loadSprite(good), 0, 0);
      ctx.restore();
    });
  }
}

/** A good on a pale disc, so it reads against any ground. */
const loadSprite = (good) => sprite(`load:${good}`, 14, 12, 12, (c) => {
  c.scale(1.75, 1.75);
  ellipse(c, 0, 0, 7.2, 6, 'rgba(255,250,235,0.85)');
  c.strokeStyle = 'rgb(122,86,52)';
  c.lineWidth = 1 / 1.75;
  c.stroke();
  goodBody(c, good);
});

const logSprite = () => sprite('idle:log', 9, 8, 3, (c) => {
  ellipse(c, 0.5, 0, 8.5, 2.4, `rgba(${SHADE},0.3)`);
  line(c, -5.5, -2.6, 4, -2.6, INK, 6);
  line(c, -5.5, -2.6, 4, -2.6, 'rgb(128,86,48)', 4.4);
  ellipse(c, 5, -2.6, 2.2, 2.9, INK);
  ellipse(c, 5, -2.6, 1.6, 2.3, 'rgb(214,172,112)');
});

const dotsSprite = () => sprite('idle:dots', 8, 4, 4, (c) => {
  for (let k = -1; k <= 1; k++) {
    circle(c, k * 4, 0, 1.7, INK);
    circle(c, k * 4, 0, 1.1, 'rgb(255,252,240)');
  }
});

/** Stamps a sprite turned by `a` about its own (0,0). */
function turned(ctx, img, x, y, a) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  stamp(ctx, img, 0, 0);
  ctx.restore();
}

/** Hats are drawn facing right about the middle of the head, a fifth larger than the head would suggest. */
const hatSprite = (role, way, rank) => {
  const r = role === 'soldier' ? rank : 0;
  return sprite(`hat:${role}:${way}:${r}`, 13, 21, 9, (c) => {
    c.scale(1.2 * way, 1.2);
    (HATS[role] || HATS.carrier).draw(c, r);
  });
};

/** Long tools lie along +x from the grip; the rest stand upright about the hand. */
const toolSprite = (role, way) => {
  const tool = role === 'broom' ? BROOM : TOOLS[role] || TOOLS.carrier;
  const long = tool.kind === 'long';
  return sprite(`tool:${role}:${way}`, long ? 24 : 9, long ? 10 : 18, long ? 10 : 12, (c) => {
    if (long) c.scale(1, way);
    else c.scale(way, 1);
    tool.draw(c);
  });
};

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

// --- Hats and tools ---------------------------------------------------------------
const shape = (c, pts, color, w = 1) => { poly(c, pts, color); outline(c, pts, INK, w); };
const oval = (c, x, y, rx, ry, color) => { ellipse(c, x, y, rx + 0.6, ry + 0.5, INK); ellipse(c, x, y, rx, ry, color); };
const box = (c, x, y, w, h, color) => shape(c, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], color, 0.9);
/** The top half of a round cap, sitting on the head at height `y`. */
function dome(c, color, rx = 4.8, ry = 4.4, y = -1.6) {
  c.beginPath();
  c.ellipse(0, y, rx, ry, 0, Math.PI, TAU);
  c.closePath();
  c.fillStyle = color;
  c.fill();
  c.strokeStyle = INK;
  c.lineWidth = 1;
  c.stroke();
}
/** A hood round the top and sides of the head, the face left open. */
function hood(c, color, peak = 0) {
  c.beginPath();
  c.arc(0, -0.4, 5.7, Math.PI * 0.8, Math.PI * 2.2);
  c.arc(0.8, 0.5, 3.6, Math.PI * 2.15, Math.PI * 0.85, true);
  c.closePath();
  c.fillStyle = color;
  c.fill();
  c.strokeStyle = INK;
  c.lineWidth = 1;
  c.stroke();
  if (peak) shape(c, [[-3, -4.8], [-6.2, -4.6 - peak], [0, -6]], color);
}
/** A hat with a brim all round and a crown. */
function brimmed(c, brim, crown, wide = 7, tall = 2.3, band = '') {
  oval(c, 0, -2.6, wide, 1.7, brim);
  oval(c, 0, -3.2 - tall, 3.5, tall, crown);
  rect(c, -3.5, -3.8, 7, 1.2, band || crown);
}
const feather = (c, color) => shape(c, [[-0.5, -5.4], [-6.4, -10.4], [-2.6, -4.4]], color, 0.7);
const STEEL = 'rgb(170,178,194)';
const WOOD = 'rgb(146,100,50)';
const STRAW = 'rgb(236,208,108)';
const hatOf = (color, draw) => ({ color, draw });

export const HATS = {
  carrier: hatOf('rgb(168,70,46)', (c) => { line(c, -4, -2.4, 4, -2.4, INK, 2.4); line(c, -4, -2.4, 4, -2.4, 'rgb(188,78,50)', 1.4); line(c, -4, -2.2, -6, 0.2, 'rgb(188,78,50)', 1.2); }),
  woodcutter: hatOf('rgb(202,44,36)', (c) => { dome(c, 'rgb(202,44,36)', 4.9, 5.2); box(c, -5, -2.6, 10, 1.8, 'rgb(150,28,26)'); oval(c, -0.4, -7.4, 1.4, 1.4, 'rgb(236,96,80)'); }),
  forester: hatOf('rgb(52,128,52)', (c) => { shape(c, [[-5.2, -1.6], [-1, -9.6], [5.6, -1.6]], 'rgb(52,128,52)'); line(c, -4.6, -2, 4.8, -2, 'rgb(28,78,32)', 1.2); feather(c, 'rgb(232,84,48)'); }),
  sawyer: hatOf('rgb(222,204,150)', (c) => { dome(c, 'rgb(222,204,150)', 4.8, 3.4, -2.2); box(c, 1, -3, 6.4, 1.3, 'rgb(168,146,94)'); }),
  stonecutter: hatOf('rgb(164,166,174)', (c) => { shape(c, [[-4.2, -2.6], [-8, 2], [-5.2, 2.4], [-3, -0.6]], 'rgb(140,142,152)'); dome(c, 'rgb(176,178,186)', 5, 4.6, -1.4); oval(c, -4.6, -1.8, 1.2, 1.2, 'rgb(150,152,160)'); }),
  miner: hatOf('rgb(232,200,56)', (c) => { dome(c, 'rgb(232,200,56)', 4.9, 4.8); box(c, -5.6, -2.2, 11.2, 1.5, 'rgb(180,152,36)'); circle(c, 3.2, -4.4, 3.2, 'rgba(255,244,150,0.45)'); oval(c, 3.2, -4.4, 1.5, 1.5, 'rgb(255,250,200)'); }),
  smelter: hatOf('rgb(120,80,48)', (c) => hood(c, 'rgb(124,82,50)')),
  toolsmith: hatOf('rgb(120,78,42)', (c) => { line(c, -4, -2.3, 4, -2.3, INK, 2.8); line(c, -4, -2.3, 4, -2.3, 'rgb(132,86,46)', 1.8); circle(c, 1, -2.3, 0.7, 'rgb(225,188,78)'); }),
  weaponsmith: hatOf('rgb(34,30,36)', (c) => { dome(c, 'rgb(62,56,62)', 4.4, 3.4, -2); box(c, -3.6, -1.4, 8, 2.6, 'rgb(24,20,26)'); circle(c, -0.3, -0.1, 0.6, '#fff'); circle(c, 2.5, -0.1, 0.6, '#fff'); }),
  farmer: hatOf('rgb(236,208,108)', (c) => brimmed(c, STRAW, 'rgb(246,222,128)', 8, 2.2, 'rgb(150,80,40)')),
  miller: hatOf('rgb(248,246,238)', (c) => { oval(c, -1.6, -5.2, 5.4, 2.8, 'rgb(250,248,240)'); box(c, -4.2, -3.6, 8.4, 1.6, 'rgb(222,218,204)'); }),
  baker: hatOf('rgb(252,252,248)', (c) => { box(c, -3.4, -8.4, 6.8, 6.4, 'rgb(244,244,238)'); oval(c, -2.2, -9, 2.6, 2.4, 'rgb(252,252,248)'); oval(c, 2.2, -9, 2.6, 2.4, 'rgb(252,252,248)'); oval(c, 0, -10, 2.8, 2.4, 'rgb(252,252,248)'); }),
  forager: hatOf('rgb(72,150,52)', (c) => { for (let k = 0; k < 6; k++) oval(c, -4.6 + k * 1.84, -2.6 - Math.sin((k / 5) * Math.PI) * 2, 1.5, 1.1, k % 2 ? 'rgb(100,172,58)' : 'rgb(58,128,48)'); circle(c, 1, -4.8, 1, 'rgb(214,44,60)'); }),
  fisher: hatOf('rgb(246,204,32)', (c) => { shape(c, [[-8, 0.4], [-4.4, -3], [4.4, -3], [6.8, -1.6]], 'rgb(224,180,24)'); dome(c, 'rgb(250,212,40)', 4.6, 4.4, -2.4); }),
  hunter: hatOf('rgb(108,84,48)', (c) => hood(c, 'rgb(112,88,50)', 0.6)),
  beekeeper: hatOf('rgb(244,224,150)', (c) => { rect(c, -5.6, -2.4, 11.2, 7, 'rgba(255,255,255,0.34)'); line(c, -5.6, -2.4, -5.6, 4.6, 'rgba(60,50,40,0.5)', 0.5); line(c, 5.6, -2.4, 5.6, 4.6, 'rgba(60,50,40,0.5)', 0.5); line(c, -5.6, 4.6, 5.6, 4.6, 'rgba(60,50,40,0.5)', 0.5); brimmed(c, 'rgb(232,212,136)', 'rgb(246,228,156)', 7.4, 2); }),
  oilmaker: hatOf('rgb(120,128,44)', (c) => { dome(c, 'rgb(124,132,46)', 4.8, 3.8, -2); shape(c, [[-4, -3], [-7.6, -1], [-6.4, 1.2], [-4, -1.8]], 'rgb(104,112,36)'); }),
  pigfarmer: hatOf('rgb(130,86,48)', (c) => brimmed(c, 'rgb(124,82,46)', 'rgb(150,102,58)', 6.6, 1.8)),
  cowherd: hatOf('rgb(104,62,34)', (c) => brimmed(c, 'rgb(96,56,30)', 'rgb(124,76,42)', 8.6, 2.7, 'rgb(214,170,70)')),
  goatherd: hatOf('rgb(214,200,170)', (c) => { for (const [x, y] of [[-3.8, -2.8], [-2.2, -5], [0.6, -5.8], [3, -4.6], [4, -2.6], [0, -3.4]]) oval(c, x, y, 2, 1.8, 'rgb(220,208,180)'); circle(c, -1, -4, 1, 'rgb(150,128,100)'); }),
  poulterer: hatOf('rgb(222,58,44)', (c) => { dome(c, 'rgb(222,58,44)', 4.8, 3.8, -1.8); circle(c, -1.6, -3.8, 0.7, '#fff'); circle(c, 1.4, -4.6, 0.7, '#fff'); circle(c, 2.8, -2.8, 0.7, '#fff'); shape(c, [[-4.4, -2.4], [-7.4, 0], [-4.2, -0.4]], 'rgb(222,58,44)'); }),
  dairymaid: hatOf('rgb(248,248,246)', (c) => { hood(c, 'rgb(248,248,246)'); oval(c, -0.4, -5.2, 3.8, 2, 'rgb(252,252,250)'); }),
  cheesemaker: hatOf('rgb(246,204,64)', (c) => { box(c, -3.6, -9.4, 7.2, 7, 'rgb(248,208,66)'); oval(c, 0, -9.4, 3.6, 1.3, 'rgb(255,226,110)'); box(c, -4.2, -3.4, 8.4, 1.6, 'rgb(200,150,40)'); circle(c, -1.2, -6.4, 0.9, 'rgb(208,160,40)'); circle(c, 1.6, -5, 0.6, 'rgb(208,160,40)'); }),
  butcher: hatOf('rgb(236,208,108)', (c) => { oval(c, 0, -2.6, 6.8, 1.5, STRAW); box(c, -3.8, -6.4, 7.6, 3.8, 'rgb(244,218,122)'); rect(c, -3.8, -4.4, 7.6, 1.5, 'rgb(34,46,100)'); }),
  stablehand: hatOf('rgb(128,88,52)', (c) => { dome(c, 'rgb(132,92,54)', 4.8, 3.4, -2.2); box(c, 1, -3, 6.4, 1.3, 'rgb(94,62,36)'); }),
  wainwright: hatOf('rgb(150,150,130)', (c) => { dome(c, 'rgb(156,154,132)', 5.2, 4, -1.8); box(c, -5, -2.8, 10, 1.6, 'rgb(112,108,90)'); circle(c, 0, -5.8, 0.9, 'rgb(96,92,78)'); }),
  shipwright: hatOf('rgb(240,240,234)', (c) => { dome(c, 'rgb(244,244,238)', 4.6, 4.4, -2.4); box(c, -5, -3, 10, 2, 'rgb(34,58,120)'); }),
  soldier: hatOf('rgb(170,178,194)', (c, rank) => {
    const crest = rank >= 3 ? 'rgb(242,198,64)' : rank > 0 ? 'rgb(214,48,44)' : 'rgb(236,232,220)';
    shape(c, [[-0.6, -6], [-5.4, -10.4 - rank * 0.5], [-1, -10.8 - rank * 0.7], [2.2, -6.4]], crest, 0.9);
    dome(c, STEEL, 4.9, 4.9);
    box(c, -5.4, -2.2, 10.8, 1.6, 'rgb(110,116,134)');
    ellipse(c, 1.6, -4.6, 1.8, 0.9, 'rgba(255,255,255,0.55)');
  }),
  archer: hatOf('rgb(46,122,56)', (c) => hood(c, 'rgb(48,126,58)', 1.6)),
  trainer: hatOf('rgb(224,186,70)', (c) => { shape(c, [[-5, -3], [-4, -9.6], [0.5, -11], [4.6, -8], [1.6, -7.4], [-2, -5]], 'rgb(214,48,44)', 0.9); dome(c, 'rgb(224,186,70)', 4.9, 4.9); box(c, -5.4, -2.2, 10.8, 1.6, 'rgb(160,124,40)'); }),
  mage: hatOf('rgb(96,58,166)', (c) => { shape(c, [[-5.4, -2.4], [-2.4, -14.5], [5.4, -2.4]], 'rgb(98,60,168)'); oval(c, 0, -2.4, 6.6, 1.5, 'rgb(70,42,130)'); line(c, -3.8, -3.6, 3.8, -3.6, 'rgb(235,195,70)', 1.1); circle(c, 0.2, -7.4, 1.1, 'rgb(255,230,110)'); }),
  scholar: hatOf('rgb(48,42,96)', (c) => { dome(c, 'rgb(62,54,116)', 4.4, 3.4, -1.8); shape(c, [[-7, -4.8], [0, -7.4], [7, -4.8], [0, -2.4]], 'rgb(44,38,90)'); line(c, 0, -4.8, 5.6, -4.2, 'rgb(235,195,70)', 1); line(c, 5.6, -4.2, 5.8, -0.8, 'rgb(235,195,70)', 1.4); }),
  healer: hatOf('rgb(250,250,248)', (c) => { shape(c, [[-3.6, -2], [-7.6, 4], [-4, 3.4]], 'rgb(232,232,228)'); hood(c, 'rgb(250,250,248)'); }),
  explorer: hatOf('rgb(150,104,56)', (c) => { shape(c, [[-7.8, -2], [-2, -3.6], [5.4, -3.4], [8, -7.4], [6.4, -1.4], [-2, -1]], 'rgb(134,92,48)'); dome(c, 'rgb(162,114,62)', 4, 4.6, -3); rect(c, -4, -4.4, 8, 1.2, 'rgb(212,174,78)'); }),
  artisan: hatOf('rgb(190,46,70)', (c) => { oval(c, -1.4, -4.4, 6, 2.4, 'rgb(192,48,72)'); line(c, -1.4, -6.8, -1, -8.4, INK, 1.6); }),
  thief: hatOf('rgb(34,32,44)', (c) => { hood(c, 'rgb(36,34,46)', 1.2); box(c, -2.2, 0.8, 6.2, 2.6, 'rgb(28,24,36)'); }),
};

/** A shaft along +x from behind the grip to `len`. */
function haft(c, len = 14, color = WOOD, from = -4) {
  line(c, from, 0, len, 0, INK, 3.6);
  line(c, from, 0, len, 0, color, 2);
}
const long = (draw) => ({ kind: 'long', draw });
const held = (draw) => ({ kind: 'hand', draw });
const worn = (draw) => ({ kind: 'back', draw });
const upright = (draw) => ({ kind: 'upright', draw });
const BROOM = long((c) => { haft(c, 11); shape(c, [[10, -1.6], [15.5, -4.2], [16.5, 4.2], [10, 1.6]], STRAW); });
function basket(c, x, y, body) {
  shape(c, [[x - 4, y - 3], [x + 4, y - 3], [x + 2.8, y + 4], [x - 2.8, y + 4]], body);
  line(c, x - 3.4, y, x + 3.4, y, 'rgba(90,56,24,0.7)', 0.8);
  oval(c, x, y - 3, 4, 1.1, 'rgb(112,76,38)');
}

export const TOOLS = {
  carrier: worn((c) => { basket(c, 0, 0, 'rgb(186,140,78)'); }),
  woodcutter: long((c) => { haft(c, 15); shape(c, [[11, 0], [9.5, 6.4], [17, 6.4], [15.5, 0]], STEEL, 1.1); }),
  forester: long((c) => { haft(c, 12); shape(c, [[11, -3], [16, -3], [18, 0], [16, 3], [11, 3]], STEEL); line(c, 2, -1, 4, -6, 'rgb(96,66,34)', 1.2); oval(c, 4, -6.6, 2.2, 1.8, 'rgb(78,160,56)'); }),
  sawyer: long((c) => { haft(c, 4); line(c, 3, -4.6, 17, -4.6, WOOD, 1.8); line(c, 3, -4.6, 3, 3.4, WOOD, 1.8); line(c, 17, -4.6, 17, 3.4, WOOD, 1.8); box(c, 3, 2.2, 14, 1.8, STEEL); for (let x = 4; x < 17; x += 2.4) line(c, x, 4, x + 1.2, 5.4, INK, 0.7); }),
  stonecutter: long((c) => { haft(c, 14); box(c, 11.5, -5, 6, 10, 'rgb(112,116,130)'); }),
  miner: long((c) => { haft(c, 14); shape(c, [[11, -8], [15, -3], [15.6, 0], [15, 3], [11, 8], [13.4, 2], [13, 0], [13.4, -2]], STEEL); }),
  smelter: long((c) => { for (const s of [-1, 1]) { line(c, -4, s * 1.8, 11, -s * 0.6, INK, 2.4); line(c, 11, -s * 0.6, 17, s * 2.4, INK, 2.4); line(c, -4, s * 1.8, 11, -s * 0.6, 'rgb(96,100,112)', 1.2); line(c, 11, -s * 0.6, 17, s * 2.4, 'rgb(96,100,112)', 1.2); } circle(c, 17, 0, 2, 'rgb(255,150,40)'); }),
  toolsmith: long((c) => { haft(c, 11); box(c, 9, -4, 4.6, 8, 'rgb(120,126,140)'); }),
  weaponsmith: long((c) => { haft(c, 2); box(c, 2, -3, 1.8, 6, 'rgb(198,158,64)'); shape(c, [[3.8, -1.7], [16, -1.7], [19, 0], [16, 1.7], [3.8, 1.7]], 'rgb(208,214,226)'); }),
  farmer: long((c) => { haft(c, 15); shape(c, [[14.4, -1], [16, 0], [14, 5], [9, 9], [12.4, 4.4]], STEEL); }),
  miller: long((c) => { haft(c, 10); shape(c, [[9, -2], [16, -4.6], [18, 0], [16, 4.6], [9, 2]], 'rgb(178,134,80)'); oval(c, 14.6, 0, 2.6, 2.8, 'rgb(250,248,240)'); }),
  baker: long((c) => { haft(c, 13); oval(c, 16.4, 0, 4.2, 3.4, 'rgb(206,166,104)'); oval(c, 16.6, 0, 2, 1.6, 'rgb(176,112,52)'); }),
  forager: held((c) => { line(c, -3, 2, 0, -1, INK, 1.4); line(c, 3, 2, 0, -1, INK, 1.4); basket(c, 0, 5, 'rgb(202,158,88)'); circle(c, -1.2, 1.6, 1.2, 'rgb(200,36,60)'); circle(c, 1.4, 1.4, 1.2, 'rgb(120,40,130)'); }),
  fisher: long((c) => { line(c, -4, 0, 20, 0, INK, 2.4); line(c, -4, 0, 20, 0, 'rgb(170,124,62)', 1.2); line(c, 20, 0, 19, 7, 'rgba(240,240,236,0.85)', 0.6); oval(c, 19, 8, 1.2, 1.2, 'rgb(214,52,40)'); circle(c, 1, 2, 1.6, INK); }),
  hunter: held((c) => { bowShape(c); }),
  beekeeper: held((c) => { box(c, -2.6, 0, 5.2, 6, 'rgb(150,156,168)'); shape(c, [[-2.6, 0], [0, -3], [2.6, 0]], 'rgb(120,126,140)'); shape(c, [[2.6, 2], [6.4, 0.6], [6.4, 5.4], [2.6, 5]], 'rgb(150,100,56)'); circle(c, 1, -5, 1.6, 'rgba(230,230,230,0.7)'); circle(c, 2.6, -8, 2.2, 'rgba(230,230,230,0.5)'); }),
  oilmaker: held((c) => { oval(c, 0, 4, 3.6, 4.2, 'rgb(186,104,58)'); box(c, -1.6, -2, 3.2, 2.4, 'rgb(160,86,46)'); rect(c, -3, 3, 6, 1.2, 'rgb(236,206,140)'); }),
  pigfarmer: held((c) => { line(c, -3.4, 2, 0, -1, INK, 1); line(c, 3.4, 2, 0, -1, INK, 1); shape(c, [[-3.8, 2], [3.8, 2], [3, 8.4], [-3, 8.4]], 'rgb(150,108,66)'); oval(c, 0, 2, 3.8, 1, 'rgb(206,160,96)'); }),
  cowherd: long((c) => { haft(c, 16, 'rgb(124,82,44)'); line(c, 13, 0, 13, 3, INK, 1); shape(c, [[11.4, 3], [14.6, 3], [16, 7.4], [10, 7.4]], 'rgb(226,182,62)'); }),
  goatherd: long((c) => { haft(c, 15); c.beginPath(); c.arc(15, 3.4, 3.4, -Math.PI / 2, Math.PI * 0.75); c.strokeStyle = INK; c.lineWidth = 3.4; c.stroke(); c.strokeStyle = WOOD; c.lineWidth = 1.8; c.stroke(); }),
  poulterer: held((c) => { shape(c, [[-4.4, 0], [4.4, 0], [2.6, 3.8], [-2.6, 3.8]], 'rgb(166,112,62)'); oval(c, 0, 0, 4.4, 1.3, 'rgb(246,214,110)'); circle(c, -1, -0.4, 0.6, 'rgb(150,100,30)'); circle(c, 1.6, 0.2, 0.6, 'rgb(150,100,30)'); }),
  dairymaid: long((c) => { haft(c, 14, WOOD, -10); for (const x of [-9, 12]) { line(c, x, 0, x, 4, INK, 0.8); box(c, x - 2.6, 3.4, 5.2, 5, 'rgb(214,220,230)'); } }),
  cheesemaker: long((c) => { haft(c, 11); oval(c, 14.4, 0, 4.6, 2.6, 'rgb(206,162,100)'); circle(c, 13.6, 0, 0.8, 'rgb(90,60,32)'); circle(c, 16.4, 0, 0.8, 'rgb(90,60,32)'); }),
  butcher: held((c) => { line(c, 0, -1, 0, 3, INK, 3.2); line(c, 0, -1, 0, 3, WOOD, 1.8); box(c, -1, -8, 5.6, 7, 'rgb(212,218,228)'); circle(c, 3.2, -6.6, 0.7, INK); }),
  stablehand: long((c) => { haft(c, 13); line(c, 12.5, -3.6, 12.5, 3.6, INK, 2.4); for (const y of [-3.4, 0, 3.4]) { line(c, 12.5, y, 19, y, INK, 2); line(c, 12.5, y, 18.6, y, STEEL, 1); } }),
  wainwright: worn((c) => { c.beginPath(); c.arc(-1, 0, 6.4, 0, TAU); c.strokeStyle = INK; c.lineWidth = 3.4; c.stroke(); c.strokeStyle = 'rgb(166,116,62)'; c.lineWidth = 2; c.stroke(); for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; line(c, -1, 0, -1 + Math.cos(a) * 6, Math.sin(a) * 6, 'rgb(166,116,62)', 1); } circle(c, -1, 0, 1.6, INK); }),
  shipwright: long((c) => { haft(c, 11); oval(c, 13, 0, 3, 5, 'rgb(190,140,82)'); rect(c, 11.2, -1.2, 3.6, 2.4, 'rgb(130,90,50)'); }),
  soldier: long((c) => { haft(c, 17, WOOD, -5); shape(c, [[16, -2.4], [23, 0], [16, 2.4]], 'rgb(214,220,232)'); line(c, 15, -2, 15, 2, 'rgb(198,158,64)', 1.6); }),
  archer: held((c) => { bowShape(c); }),
  trainer: held((c) => { line(c, -1, 3, 4, -8, INK, 3); line(c, -1, 3, 4, -8, 'rgb(130,80,40)', 1.6); oval(c, 4.2, -8.4, 1.5, 1.5, 'rgb(232,190,70)'); }),
  mage: upright((c) => { line(c, 0, 9, 0.6, -14, INK, 2.8); line(c, 0, 9, 0.6, -14, 'rgb(118,74,40)', 1.6); circle(c, 0.7, -15.4, 1.8, 'rgb(165,232,255)'); }),
  scholar: held((c) => { box(c, -3.4, -3.4, 6.8, 8, 'rgb(148,44,40)'); rect(c, 2, -2.8, 1, 6.8, 'rgb(246,240,220)'); rect(c, -2.2, -1.6, 3, 1.2, 'rgb(232,190,70)'); }),
  healer: worn((c) => { line(c, 0, -2, 5, -8, 'rgb(100,66,38)', 1.3); box(c, -3.6, -2, 7.6, 7, 'rgb(150,104,62)'); rect(c, -0.6, -0.4, 1.6, 4, 'rgb(90,200,100)'); rect(c, -1.8, 0.8, 4, 1.6, 'rgb(90,200,100)'); }),
  explorer: held((c) => { line(c, -2, 2, 5, -3, INK, 4); line(c, -2, 2, 1.5, -0.5, 'rgb(150,100,52)', 2.8); line(c, 1.5, -0.5, 5, -3, 'rgb(232,190,70)', 2); }),
  artisan: held((c) => { line(c, 0, 3, 0.6, -2, INK, 3.4); line(c, 0, 3, 0.6, -2, WOOD, 2); line(c, 0.6, -2, 1.2, -7, INK, 2.4); line(c, 0.6, -2, 1.2, -7, 'rgb(214,220,232)', 1.2); }),
  thief: worn((c) => { oval(c, -1, 1, 5, 5.4, 'rgb(142,116,76)'); shape(c, [[-2.4, -4], [-3.6, -7.2], [1.4, -7.2], [0.4, -4]], 'rgb(142,116,76)'); line(c, -2.6, -4.2, 0.8, -4.2, INK, 1); }),
};

function bowShape(c) {
  c.beginPath();
  c.moveTo(0, -9);
  c.quadraticCurveTo(6, 0, 0, 8);
  c.strokeStyle = INK;
  c.lineWidth = 2.8;
  c.lineCap = 'round';
  c.stroke();
  c.strokeStyle = 'rgb(138,90,46)';
  c.lineWidth = 1.6;
  c.stroke();
  line(c, 0, -9, 0, 8, 'rgba(240,236,220,0.85)', 0.75);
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
