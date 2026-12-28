// Code-drawn art: goods, farm animals, pings, finds, fields and water.
// Everything that holds still (trees, rocks, goods, building bodies) is painted
// once into a sprite (see sprites.js) and stamped each frame. Only moving parts
// (settlers, the saw, smoke) are drawn live. Trees and rocks are in nature.js,
// settlers in people.js, buildings in buildings.js and styles.js, shared helpers
// in shapes.js; this file re-exports their names, so importers need only art.js.
import { gustAt } from './wind.js';
import { looksOf } from './looks.js';
import { sprite, stamp } from './sprites.js';
import { PING_KINDS } from '../sim/signals.js';
import { line, circle, ellipse, INK, poly, softShadow, css, TAU, polyGrad, rect, outline, darken, hash01, up } from './shapes.js';
import { stone } from './nature.js';
export { circle, css, darken, ellipse, hash01, lighten, line, mix, outline, poly, rect, setParty, setTownFlag, setViewer, shift, softShadow } from './shapes.js';
export { STYLES, styleOf } from './styles.js';
export { drawDecor, drawDeer, drawGrazingAnimal, drawLeaves, drawPlant, drawRock, drawTree, setIslandLook } from './nature.js';
export { ROLE_COLORS, drawChips, drawSettler, swingPhase } from './people.js';
export { buildingSprite, drawBuilding, drawBuildingStill } from './buildings.js';
export { drawYard } from './yards.js';

export const illust = () => null;
export const onIllustLoad = () => {};

// --- Goods ------------------------------------------------------------------------
// Riding animals, facing right when `way` is 1. (x, y) is the ground under the
// belly; `step` swings the legs.
export function drawHorse(c, x, y, way, step = 0) {
  const coat = 'rgb(144,86,44)';
  const light = 'rgb(172,110,60)';
  const dark = 'rgb(58,34,20)';
  [-7, -4, 4, 7].forEach((dx, k) => {
    const swing = k % 2 ? step : -step;
    line(c, x + dx * way, y - 9, x + (dx + swing) * way, y, k < 2 ? dark : coat, 2.1);
    circle(c, x + (dx + swing) * way, y, 1.1, 'rgb(34,22,16)'); // hoof
  });
  line(c, x - 9 * way, y - 13, x - 13.5 * way, y - 4.5, dark, 2.8);
  ellipse(c, x, y - 11.5, 10.6, 5.9, INK);
  ellipse(c, x, y - 11.5, 10, 5.4, coat);
  ellipse(c, x - 1 * way, y - 13.4, 6.2, 2.2, light); // back highlight
  // saddle blanket
  poly(c, [[x - 4.5 * way, y - 16.2], [x + 3.5 * way, y - 16.2], [x + 2.5 * way, y - 11], [x - 3.5 * way, y - 11]], 'rgb(168,48,42)');
  line(c, x - 3.5 * way, y - 11, x + 2.5 * way, y - 11, 'rgb(232,196,82)', 1.0);
  line(c, x + 7 * way, y - 13, x + 11.5 * way, y - 20, coat, 4.8);
  line(c, x + 5.8 * way, y - 15, x + 10.2 * way, y - 22.6, dark, 2.2); // mane
  ellipse(c, x + 13.5 * way, y - 20, 4.7, 3.3, INK);
  ellipse(c, x + 13.5 * way, y - 20, 4.2, 2.8, coat);
  line(c, x + 11.2 * way, y - 21.4, x + 15.8 * way, y - 19.2, 'rgb(76,46,24)', 1.0); // bridle
  poly(c, [[x + 10.5 * way, y - 22], [x + 11 * way, y - 25.8], [x + 13 * way, y - 22.4]], dark);
  circle(c, x + 13.5 * way, y - 20.8, 0.75, '#180c08');
}

export function drawCamel(c, x, y, way, step = 0) {
  const coat = 'rgb(206,166,102)';
  const light = 'rgb(228,194,132)';
  const dark = 'rgb(142,102,56)';
  [-7, -4, 4, 7].forEach((dx, k) => {
    const swing = k % 2 ? step : -step;
    line(c, x + dx * way, y - 11, x + (dx + swing) * way, y, k < 2 ? dark : coat, 1.9);
    ellipse(c, x + (dx + swing) * way, y, 1.5, 0.8, 'rgb(96,72,44)'); // padded foot
  });
  line(c, x - 9 * way, y - 14, x - 11.5 * way, y - 7.5, dark, 1.5);
  circle(c, x - 11.5 * way, y - 7.2, 1.2, dark); // tail tuft
  ellipse(c, x, y - 13.5, 10.6, 5.5, INK);
  ellipse(c, x, y - 13.5, 10, 5, coat);
  // two humps with patterned saddle cloth between them
  ellipse(c, x - 5 * way, y - 18, 4.0, 4.2, INK);
  ellipse(c, x - 5 * way, y - 18, 3.6, 3.8, coat);
  ellipse(c, x + 4.5 * way, y - 18, 3.8, 4.0, INK);
  ellipse(c, x + 4.5 * way, y - 18, 3.4, 3.6, coat);
  ellipse(c, x - 5 * way, y - 19.2, 2.0, 1.6, light);
  ellipse(c, x + 4.5 * way, y - 19.2, 1.8, 1.5, light);
  poly(c, [[x - 3 * way, y - 16.5], [x + 2.5 * way, y - 16.5], [x + 2 * way, y - 12], [x - 2.5 * way, y - 12]], 'rgb(156,48,46)');
  line(c, x + 8 * way, y - 13, x + 13 * way, y - 13.5, coat, 4.2);
  line(c, x + 13 * way, y - 13.5, x + 14 * way, y - 23, coat, 3.4);
  ellipse(c, x + 15.6 * way, y - 23.4, 4.3, 2.9, INK);
  ellipse(c, x + 15.6 * way, y - 23.4, 3.8, 2.4, coat);
  line(c, x + 13.6 * way, y - 25, x + 13.2 * way, y - 27.2, dark, 1.5);
  circle(c, x + 15.4 * way, y - 24, 0.75, '#180c08');
}

/** The cart alone, centred on (x, y) on the ground. */
export function drawCart(c, x, y, way) {
  const wood = 'rgb(150,96,50)';
  const dark = 'rgb(70,44,24)';
  poly(c, [[x - 11, y - 12], [x + 11, y - 12], [x + 9, y - 5], [x - 9, y - 5]], wood);
  line(c, x - 11, y - 12, x + 11, y - 12, dark, 1.6);
  line(c, x + 9 * way, y - 7, x + 19 * way, y - 9, dark, 1.6);
  for (const dx of [-6, 6]) {
    circle(c, x + dx, y - 4, 4.4, dark);
    circle(c, x + dx, y - 4, 2.8, wood);
    line(c, x + dx - 3, y - 4, x + dx + 3, y - 4, dark, 0.9);
    line(c, x + dx, y - 7, x + dx, y - 1, dark, 0.9);
  }
}

/** A cart behind a pair of horses; (x, y) is the ground under the cart. */
export function drawCarriage(c, x, y, way, step = 0) {
  drawHorse(c, x + 24 * way, y - 4, way, -step); // the far horse of the pair
  drawCart(c, x, y, way);
  drawHorse(c, x + 21 * way, y + 1, way, step);
}

export const ANIMALS = { horse: drawHorse, camel: drawCamel };
export const SADDLE = { horse: 15, camel: 18 }; // how high a rider sits

export function goodBody(c, good) {
  switch (good) {
    case 'log': {
      softShadow(c, 1, 2.5, 9, 3, 0.3);
      const g = c.createLinearGradient(0, -3, 0, 3);
      g.addColorStop(0, css([0.62, 0.42, 0.22]));
      g.addColorStop(1, css([0.34, 0.21, 0.1]));
      c.fillStyle = g;
      c.beginPath();
      if (c.roundRect) c.roundRect(-8, -3, 15, 6, 2.5);
      else c.rect(-8, -3, 15, 6);
      c.fill();
      c.strokeStyle = 'rgba(30,15,5,0.35)';
      c.lineWidth = 0.7;
      for (const x of [-4, 0, 3.5]) { c.beginPath(); c.moveTo(x, -2.5); c.lineTo(x + 0.8, 2.5); c.stroke(); }
      ellipse(c, 7, 0, 2.4, 3, css([0.86, 0.7, 0.46]));
      c.strokeStyle = css([0.6, 0.42, 0.22]);
      c.lineWidth = 0.6;
      c.beginPath(); c.ellipse(7, 0, 1.3, 1.7, 0, 0, TAU); c.stroke();
      break;
    }
    case 'plank': {
      softShadow(c, 1, 3, 10, 3, 0.28);
      for (let k = 0; k < 3; k++) {
        const y = 1.5 - k * 2.4;
        polyGrad(c, [[-8.5 + k * 0.6, y - 1.2], [8.5, y - 1.2], [8.5, y + 1.2], [-8.5 + k * 0.6, y + 1.2]],
          css([0.95, 0.8, 0.54]), css([0.78, 0.6, 0.36]));
        line(c, -8 + k * 0.6, y + 1.2, 8.5, y + 1.2, 'rgba(70,40,15,0.45)', 0.6);
      }
      break;
    }
    case 'stone':
      softShadow(c, 1, 2, 7, 2.6, 0.28);
      stone(c, 0, 1.5, 4.8, 3);
      break;
    case 'fish': {
      softShadow(c, 1, 2, 8, 2.8, 0.26);
      polyGrad(c, [[-7, 0], [-3, -3], [3, -3], [6, 0], [3, 3], [-3, 3]], 'rgb(190,205,220)', 'rgb(96,120,150)');
      poly(c, [[6, 0], [10, -3.2], [10, 3.2]], 'rgb(110,136,164)');
      circle(c, -4.4, -0.8, 0.9, '#10202c');
      line(c, -1, -2.4, -1, 2.4, 'rgba(255,255,255,0.35)', 0.7);
      break;
    }
    case 'grain': {
      softShadow(c, 0, 2, 7, 2.4, 0.26);
      for (const dx of [-4, 0, 4]) {
        line(c, dx, 2, dx + (dx > 0 ? 1.5 : dx < 0 ? -1.5 : 0), -8, 'rgb(150,120,50)', 1);
        for (let k = 0; k < 4; k++) {
          ellipse(c, dx + (dx > 0 ? 1.5 : dx < 0 ? -1.5 : 0) * (1 - k * 0.1), -8 + k * 1.8, 1.5, 2.2, 'rgb(224,184,70)');
        }
      }
      line(c, -5, -1, 5, -1, 'rgb(120,80,40)', 1.2);
      break;
    }
    case 'flour': {
      softShadow(c, 0, 3, 7, 2.6, 0.28);
      polyGrad(c, [[-5, 3], [-5.5, -3], [-2, -5.5], [2, -5.5], [5.5, -3], [5, 3]], 'rgb(246,240,226)', 'rgb(200,190,168)');
      line(c, -3.5, -4.6, 3.5, -4.6, 'rgb(150,110,70)', 1.3);
      line(c, -4.2, 0.5, 4.2, 0.5, 'rgba(120,90,60,0.35)', 0.8);
      break;
    }
    case 'olive': {
      softShadow(c, 0, 3, 7, 2.4, 0.25);
      line(c, -4, -3, 4, -5, 'rgb(94,124,64)', 1.3);
      ellipse(c, -2.2, 0.5, 2.8, 2.2, 'rgb(104,138,52)');
      ellipse(c, 2.0, 1.2, 2.7, 2.1, 'rgb(74,98,38)');
      ellipse(c, 0.4, -1.6, 2.6, 2.0, 'rgb(126,160,64)');
      circle(c, -2.8, -0.2, 0.7, 'rgba(255,255,255,0.45)');
      break;
    }
    case 'olive_oil': {
      softShadow(c, 0, 3, 6.5, 2.3, 0.26);
      ellipse(c, 0, -0.6, 4.4, 4.8, 'rgb(186,154,48)');
      ellipse(c, -1.2, -1.4, 2.6, 3.0, 'rgb(228,196,74)');
      rect(c, -1.6, -7.2, 3.2, 2.6, 'rgb(176,142,42)');
      rect(c, -1.2, -8.4, 2.4, 1.4, 'rgb(132,92,52)'); // cork
      outline(c, [[-3.8, -2], [-1.6, -7.2], [1.6, -7.2], [3.8, -2], [3.2, 3.2], [-3.2, 3.2]], INK, 0.9);
      break;
    }
    case 'honey': {
      softShadow(c, 0, 2.6, 6, 2.2, 0.26);
      poly(c, [[-4.6, 2.4], [-5.2, -2.6], [-3, -4.6], [3, -4.6], [5.2, -2.6], [4.6, 2.4]], 'rgb(232,160,28)');
      poly(c, [[-4.6, 2.4], [-5.2, -2.6], [-1, -2.6], [-1.4, 2.4]], 'rgb(255,200,70)');
      rect(c, -3.4, -6.4, 6.8, 2.2, 'rgb(150,96,48)');
      line(c, -2.4, -0.4, 2.8, -0.4, 'rgb(150,90,10)', 1);
      break;
    }
    case 'spell': {
      softShadow(c, 0, 3, 7, 2.2, 0.24);
      circle(c, 0, -2.4, 5.4, 'rgb(120,70,200)');
      circle(c, -1.4, -3.8, 3.2, 'rgb(176,130,250)');
      poly(c, [[0, -7], [1.1, -3.6], [4.4, -3.2], [1.8, -1.4], [2.6, 1.8], [0, 0.2], [-2.6, 1.8], [-1.8, -1.4], [-4.4, -3.2], [-1.1, -3.6]], 'rgb(255,236,120)');
      break;
    }
    case 'bread': {
      softShadow(c, 0, 2.4, 7, 2.4, 0.26);
      polyGrad(c, [[-6, 2], [-6.4, -1], [-3, -4], [3, -4], [6.4, -1], [6, 2]], 'rgb(226,160,82)', 'rgb(160,96,44)');
      for (const x of [-2.8, 0, 2.8]) line(c, x - 0.8, -3, x + 0.8, 0.4, 'rgba(110,60,20,0.6)', 1);
      break;
    }
    case 'horse':
      c.save();
      c.scale(0.55, 0.55);
      drawHorse(c, -1, 9, 1);
      c.restore();
      break;
    case 'camel':
      c.save();
      c.scale(0.52, 0.52);
      drawCamel(c, -2, 11, 1);
      c.restore();
      break;
    case 'carriage':
      c.save();
      c.scale(0.6, 0.6);
      drawCart(c, -2, 8, 1);
      c.restore();
      break;
    case 'boat':
      c.save();
      c.scale(0.5, 0.5);
      drawBoat(c, 0, 8, 0, { still: true });
      c.restore();
      break;
    case 'pig': {
      softShadow(c, 0, 3, 9, 3, 0.26);
      for (const x of [-4, -1, 2, 4]) line(c, x, 0, x, 3, 'rgb(180,108,108)', 1.6);
      ellipse(c, -0.5, -1.5, 7, 4.6, 'rgb(236,160,158)');
      circle(c, 6, -3, 3.4, 'rgb(244,176,172)');
      poly(c, [[4.6, -5.4], [5.4, -8.4], [7, -5.8]], 'rgb(210,126,126)');
      ellipse(c, 9, -2.4, 1.4, 1.8, 'rgb(196,104,110)');
      circle(c, 6.8, -4, 0.7, '#2a1414');
      break;
    }
    case 'cow':
      c.save();
      c.scale(0.62, 0.62);
      drawCow(c, -1, 8, 1);
      c.restore();
      break;
    case 'goat': {
      c.save();
      c.scale(0.74, 0.74);
      drawGoat(c, -1, 7, 1);
      c.restore();
      break;
    }
    case 'chicken': {
      c.save();
      c.scale(0.92, 0.92);
      drawChicken(c, -1, 5, 1);
      c.restore();
      break;
    }
    case 'egg': {
      // straw nest with speckled cream-white eggs
      softShadow(c, 0, 3, 7, 2.4, 0.25);
      ellipse(c, 0, 1.5, 6.2, 2.6, 'rgb(168,128,62)');
      ellipse(c, 0, 0.6, 5.2, 1.9, 'rgb(132,96,42)');
      for (const [ex, ey, col] of [[-2.2, -0.4, 'rgb(252,244,224)'], [2.0, -0.2, 'rgb(246,232,202)'], [0, -1.6, 'rgb(255,248,232)']]) {
        ellipse(c, ex, ey, 2.1, 2.6, col);
        outline(c, [[ex - 2, ey], [ex, ey - 2.5], [ex + 2, ey], [ex, ey + 2.5]], 'rgba(90,70,40,0.28)', 0.6);
      }
      break;
    }
    case 'milk': {
      // a metal churn
      softShadow(c, 0, 3, 6, 2.2, 0.26);
      polyGrad(c, [[-4.4, 3], [-4.4, -3], [-2.4, -5], [-2.4, -7], [2.4, -7], [2.4, -5], [4.4, -3], [4.4, 3]], 'rgb(236,240,244)', 'rgb(150,160,172)');
      line(c, -3.2, -7, 3.2, -7, 'rgb(110,118,130)', 1.4);
      line(c, -4.4, 0, 4.4, 0, 'rgb(110,118,130)', 0.9);
      break;
    }
    case 'butter': {
      softShadow(c, 0, 3, 8, 2.6, 0.26);
      poly(c, [[-6, 2.6], [-6, -1.6], [3, -1.6], [3, 2.6]], 'rgb(240,200,70)');
      poly(c, [[-6, -1.6], [-3, -4.6], [6, -4.6], [3, -1.6]], 'rgb(255,232,130)');
      poly(c, [[3, -1.6], [6, -4.6], [6, -0.4], [3, 2.6]], 'rgb(204,160,40)');
      break;
    }
    case 'cheese': {
      // golden cheese wedge with holes
      softShadow(c, 0, 3, 8, 2.6, 0.26);
      const wedge = [[-6, 2.6], [5.5, 2.6], [5.5, -2.2], [-2.5, -5.2], [-6, -1.6]];
      poly(c, [[-6, 2.6], [5.5, 2.6], [5.5, -2.2], [-6, -1.6]], 'rgb(242,190,48)');
      poly(c, [[-6, -1.6], [5.5, -2.2], [-2.5, -5.2]], 'rgb(255,222,92)');
      outline(c, wedge, INK, 1.0);
      circle(c, -1.5, 0.5, 1.1, 'rgb(198,136,24)');
      circle(c, 2.4, 0.9, 0.85, 'rgb(198,136,24)');
      circle(c, -1.8, -2.8, 0.75, 'rgb(218,162,36)');
      break;
    }
    case 'meat': {
      softShadow(c, 0, 3, 8, 2.8, 0.28);
      line(c, 1, -1, 8, 4, 'rgb(244,236,220)', 2.4);
      circle(c, 8, 4.6, 1.6, 'rgb(244,236,220)');
      ellipse(c, -2, -2.5, 6.4, 5, 'rgb(150,44,40)');
      ellipse(c, -2.6, -3.1, 4.6, 3.4, 'rgb(204,82,66)');
      ellipse(c, -3.6, -4, 1.8, 1.2, 'rgba(255,220,200,0.7)');
      break;
    }
    case 'gold': {
      softShadow(c, 0, 2, 7, 2.6, 0.28);
      for (const [x, y] of [[-3.6, 1], [3.4, 1.2], [0, -2.4]]) {
        polyGrad(c, [[x - 4, y + 1.6], [x - 2.4, y - 1.8], [x + 2.4, y - 1.8], [x + 4, y + 1.6]], 'rgb(255,226,80)', 'rgb(176,124,10)');
        line(c, x - 2, y - 1.4, x + 1.6, y - 1.4, 'rgba(255,255,230,0.85)', 0.9);
      }
      break;
    }
    case 'coal':
    case 'ore':
    case 'copper': {
      softShadow(c, 0, 2, 7, 2.6, 0.28);
      const coal = good === 'coal';
      const rust = good === 'copper';
      for (const [x, y, r] of [[-3.4, 1, 3.4], [3, 1.2, 3.2], [0, -2, 3.6]]) {
        const pts = [[x - r, y + 0.8], [x - r * 0.7, y - r * 0.8], [x + r * 0.3, y - r], [x + r, y - r * 0.2], [x + r * 0.8, y + r * 0.7], [x - r * 0.4, y + r * 0.8]];
        polyGrad(c, pts, coal ? 'rgb(86,86,96)' : rust ? 'rgb(224,120,54)' : 'rgb(214,222,236)', coal ? 'rgb(14,14,18)' : rust ? 'rgb(112,48,20)' : 'rgb(108,118,136)');
        poly(c, [pts[1], pts[2], [x + r * 0.1, y - r * 0.3]], coal ? 'rgba(200,200,220,0.35)' : rust ? 'rgba(255,200,150,0.45)' : 'rgba(255,255,255,0.6)');
        if (!coal) circle(c, x + 0.6, y - 0.4, 0.7, rust ? 'rgb(255,190,110)' : 'rgb(255,255,255)');
      }
      break;
    }
    case 'iron': {
      softShadow(c, 0, 3, 8, 2.8, 0.28);
      for (const [x, y] of [[-3.4, 1.4], [3.4, 1.4], [0, -2.2]]) {
        polyGrad(c, [[x - 5, y + 2], [x - 3.6, y - 1.6], [x + 3.6, y - 1.6], [x + 5, y + 2]], 'rgb(226,230,238)', 'rgb(120,128,144)');
        poly(c, [[x - 3.6, y - 1.6], [x + 3.6, y - 1.6], [x + 3.2, y - 0.6], [x - 3.2, y - 0.6]], 'rgba(255,255,255,0.6)');
      }
      break;
    }
    case 'armor': {
      softShadow(c, 0, 4, 8, 2.8, 0.26);
      poly(c, [[-6, -4], [-3, -6], [3, -6], [6, -4], [5, 4], [0, 6], [-5, 4]], 'rgb(150,158,176)');
      line(c, 0, -5, 0, 5, 'rgb(205,210,222)', 1.2);
      line(c, -4, -1, 4, -1, 'rgb(110,116,132)', 1);
      break;
    }
    case 'sword': {
      softShadow(c, 0, 3, 8, 2.6, 0.26);
      line(c, -5, 4, 5, -6, 'rgb(205,210,222)', 2.2);
      line(c, -5, 4, 5, -6, 'rgb(150,156,170)', 0.8);
      line(c, -2.6, 0.6, 0.6, 3.4, 'rgb(190,150,60)', 2);
      line(c, -6.4, 5.4, -4.2, 3.2, 'rgb(110,70,40)', 2.4);
      break;
    }
    case 'soldier': {
      softShadow(c, 0, 3, 8, 2.6, 0.26);
      circle(c, 0, -1, 5.4, 'rgb(170,174,186)');
      circle(c, -1, -2, 4.4, 'rgb(205,208,218)');
      rect(c, -6, 1, 12, 2, 'rgb(110,114,128)');
      line(c, 0, -6, 0, -9, 'rgb(190,40,34)', 2);
      break;
    }
    case 'archer': {
      softShadow(c, 0, 3, 8, 2.6, 0.26);
      line(c, -4, -7, 3, 0, 'rgb(130,86,46)', 2);
      line(c, 3, 0, -4, 6, 'rgb(130,86,46)', 2);
      line(c, -4, -7, -4, 6, 'rgb(240,236,220)', 0.8);
      line(c, -6, 0, 6, 0, 'rgb(96,64,36)', 1.2);
      poly(c, [[6, -2.2], [9, 0], [6, 2.2]], 'rgb(160,166,178)');
      break;
    }
    case 'copper_ingot': {
      softShadow(c, 0, 3, 8, 2.8, 0.28);
      for (const [x, y] of [[-3.4, 1.4], [3.4, 1.4], [0, -2.2]]) {
        polyGrad(c, [[x - 5, y + 2], [x - 3.6, y - 1.6], [x + 3.6, y - 1.6], [x + 5, y + 2]], 'rgb(240,150,90)', 'rgb(140,66,30)');
        poly(c, [[x - 3.6, y - 1.6], [x + 3.6, y - 1.6], [x + 3.2, y - 0.6], [x - 3.2, y - 0.6]], 'rgba(255,215,180,0.6)');
      }
      break;
    }
    case 'fruit': {
      softShadow(c, 0, 3.6, 7.6, 2.6, 0.28);
      circle(c, -2.4, 0.6, 4, 'rgb(196,34,30)');
      circle(c, 3.2, 1.4, 3.4, 'rgb(240,134,28)');
      circle(c, -3.6, -0.8, 1.2, 'rgb(255,170,150)');
      line(c, -2.4, -3, -1.6, -5.6, 'rgb(96,64,36)', 1.2);
      ellipse(c, 0.8, -5, 2.4, 1.3, 'rgb(90,160,60)');
      break;
    }
    case 'iron_tool':
    case 'copper_tool': {
      const metal = good === 'copper_tool' ? 'rgb(212,112,56)' : 'rgb(150,156,168)';
      softShadow(c, 0, 3, 8, 2.6, 0.26);
      line(c, -5, 3, 4, -5, 'rgb(130,86,46)', 2);
      poly(c, [[1.5, -7.6], [7, -4], [5.4, -1.6], [0, -5.4]], metal);
      line(c, -4, -5, 5, 3, metal, 1.4);
      line(c, 2.4, 2, 5.6, 5.4, 'rgb(130,86,46)', 1.6);
      break;
    }
    case 'herbs': {
      softShadow(c, 0, 3.2, 7, 2.4, 0.26);
      for (const [dx, dy, ang] of [[-2, 0, -0.5], [2, 0, 0.5], [0, -1, 0]]) {
        line(c, dx, 3, dx + Math.sin(ang) * 4, -5, 'rgb(64,132,54)', 1.4);
        ellipse(c, dx + Math.sin(ang) * 3.2, -3.6 + dy, 2.4, 1.3, 'rgb(88,168,70)');
      }
      line(c, -2.5, 1.6, 2.5, 1.6, 'rgb(156,112,62)', 1.4);
      break;
    }
    case 'spices': {
      softShadow(c, 0, 3.2, 7, 2.4, 0.26);
      polyGrad(c, [[-5.2, 2.6], [-4, -2.2], [4, -2.2], [5.2, 2.6]], 'rgb(176,120,66)', 'rgb(112,72,36)');
      ellipse(c, 0, -2.2, 4.2, 1.6, 'rgb(214,82,36)');
      circle(c, -1.2, -2.4, 1.1, 'rgb(236,158,42)');
      circle(c, 1.4, -2, 1.0, 'rgb(186,46,28)');
      break;
    }
    case 'salt': {
      softShadow(c, 0, 3.2, 7, 2.4, 0.26);
      poly(c, [[-5.5, 2.6], [-2.5, -2.4], [0.5, -4.4], [3.5, -2], [5.5, 2.6]], 'rgb(244,246,250)');
      outline(c, [[-5.5, 2.6], [-2.5, -2.4], [0.5, -4.4], [3.5, -2], [5.5, 2.6]], 'rgba(130,140,160,0.45)', 0.8);
      circle(c, -1.5, -0.5, 0.9, '#ffffff');
      circle(c, 1.6, 0.4, 0.8, '#ffffff');
      break;
    }
    case 'rations': {
      softShadow(c, 0, 3.4, 7.6, 2.4, 0.28);
      polyGrad(c, [[-5.4, 2.8], [-5, -3.4], [5, -3.4], [5.4, 2.8]], 'rgb(196,152,96)', 'rgb(138,98,52)');
      outline(c, [[-5.4, 2.8], [-5, -3.4], [5, -3.4], [5.4, 2.8]], 'rgb(96,64,32)', 0.9);
      line(c, -5, -0.2, 5, -0.2, 'rgb(148,54,42)', 1.5);
      line(c, 0, -3.4, 0, 2.8, 'rgb(148,54,42)', 1.5);
      break;
    }
    case 'salve': {
      softShadow(c, 0, 3.2, 6.8, 2.4, 0.26);
      polyGrad(c, [[-4.4, 2.8], [-4.6, -2.2], [4.6, -2.2], [4.4, 2.8]], 'rgb(112,164,132)', 'rgb(64,108,82)');
      ellipse(c, 0, -2.2, 4.6, 1.6, 'rgb(154,220,168)');
      rect(c, -0.8, -0.6, 1.6, 2.2, 'rgb(245,248,244)');
      rect(c, -1.4, -0.1, 2.8, 1.1, 'rgb(245,248,244)');
      break;
    }
    default:
      circle(c, 0, 0, 3, '#fff');
  }
}

export function drawGood(ctx, x, y, good) {
  stamp(ctx, sprite(`good:${good}`, 12, 12, 8, (c) => goodBody(c, good)), x, y);
}

/** A black and white dairy cow, facing `way`. */
export function drawCow(c, x, y, way) {
  softShadow(c, x, y + 1, 11.5, 3.6, 0.25);
  for (const dx of [-7, -4, 3, 6]) {
    line(c, x + dx * way, y - 6, x + dx * way, y, 'rgb(70,56,50)', 2.1);
    circle(c, x + dx * way, y, 1.0, 'rgb(34,26,22)'); // hoof
  }
  line(c, x - 9.5 * way, y - 10, x - 11.8 * way, y - 4.5, 'rgb(70,56,50)', 1.3); // tail
  circle(c, x - 11.8 * way, y - 4.2, 1.2, 'rgb(46,38,36)');
  ellipse(c, x, y - 9, 10.6, 6.5, INK);
  ellipse(c, x, y - 9, 10, 6, 'rgb(244,240,232)');
  ellipse(c, x - 3 * way, y - 10, 4, 3, 'rgb(46,38,36)');
  ellipse(c, x + 4 * way, y - 7, 2.6, 2.2, 'rgb(46,38,36)');
  ellipse(c, x - 4 * way, y - 4, 3, 2, 'rgb(236,160,158)'); // udder
  poly(c, [[x + 7.2 * way, y - 12], [x + 5.0 * way, y - 14], [x + 7.4 * way, y - 10.5]], 'rgb(214,204,192)'); // ear
  ellipse(c, x + 10 * way, y - 12, 4.5, 4.1, INK);
  ellipse(c, x + 10 * way, y - 12, 4, 3.6, 'rgb(244,240,232)');
  ellipse(c, x + 12.6 * way, y - 10.8, 2.4, 2, 'rgb(236,170,160)');
  circle(c, x + 8.6 * way, y - 8.2, 1.2, 'rgb(228,184,64)'); // brass bell
  for (const lean of [-2, 2]) line(c, x + 10 * way + lean * 0.6, y - 15, x + 10 * way + lean * 1.6, y - 18, 'rgb(222,206,170)', 1.4);
  circle(c, x + 11 * way, y - 13, 0.8, '#201008');
}

/** A cream-and-tan dairy goat with curved horns, a goatee, and a collar bell, facing `way`. */
export function drawGoat(c, x, y, way) {
  softShadow(c, x, y + 1, 9, 2.8, 0.24);
  for (const dx of [-5, -2.5, 2, 4.5]) {
    line(c, x + dx * way, y - 5, x + dx * way, y, 'rgb(88,68,52)', 1.7);
    circle(c, x + dx * way, y, 0.85, 'rgb(42,30,22)');
  }
  ellipse(c, x, y - 7.4, 8.1, 4.9, INK);
  ellipse(c, x, y - 7.4, 7.6, 4.4, 'rgb(244,238,224)');
  ellipse(c, x - 2.4 * way, y - 8, 3.2, 2.4, 'rgb(198,176,144)');
  line(c, x - 6.8 * way, y - 8.5, x - 8.2 * way, y - 11.2, 'rgb(224,214,196)', 1.6); // short tail up
  poly(c, [[x + 5.6 * way, y - 10.6], [x + 3.4 * way, y - 11.8], [x + 5.8 * way, y - 9.2]], 'rgb(198,176,144)'); // ear
  ellipse(c, x + 7.6 * way, y - 10.4, 3.7, 3.2, INK);
  ellipse(c, x + 7.6 * way, y - 10.4, 3.2, 2.7, 'rgb(244,238,224)');
  ellipse(c, x + 9.4 * way, y - 9.4, 1.8, 1.4, 'rgb(218,196,174)'); // muzzle
  poly(c, [[x + 7.8 * way, y - 8.2], [x + 9.2 * way, y - 5.2], [x + 6.8 * way, y - 6.8]], 'rgb(216,204,182)'); // goatee
  circle(c, x + 6.2 * way, y - 7.6, 1.0, 'rgb(228,184,64)'); // brass bell
  for (const off of [-1.2, 1.2]) line(c, x + 7.2 * way + off, y - 12.6, x + 5.2 * way + off, y - 16.4, 'rgb(138,108,74)', 1.3); // horns
  circle(c, x + 8.4 * way, y - 11.0, 0.75, '#201008');
}

/** A plump speckled hen with a red comb, wattle, and beak, facing `way`. */
export function drawChicken(c, x, y, way) {
  softShadow(c, x, y + 0.8, 5.5, 2.0, 0.22);
  for (const dx of [-1.4, 1.4]) line(c, x + dx * way, y - 2.6, x + dx * way, y, 'rgb(210,148,46)', 1.3);
  poly(c, [[x - 4 * way, y - 5], [x - 7.6 * way, y - 8.8], [x - 2.8 * way, y - 7.4]], 'rgb(148,88,42)'); // tail
  ellipse(c, x, y - 5.2, 5.3, 3.8, INK);
  ellipse(c, x, y - 5.2, 4.8, 3.3, 'rgb(236,210,164)'); // body
  ellipse(c, x - 0.8 * way, y - 5.2, 2.6, 1.9, 'rgb(198,158,102)'); // wing
  circle(c, x + 4.2 * way, y - 8.2, 2.6, INK);
  circle(c, x + 4.2 * way, y - 8.2, 2.1, 'rgb(244,222,180)'); // head
  circle(c, x + 4.0 * way, y - 10.6, 1.3, 'rgb(208,48,38)'); // comb
  circle(c, x + 5.2 * way, y - 7.0, 0.85, 'rgb(208,48,38)'); // wattle
  poly(c, [[x + 6.0 * way, y - 8.5], [x + 8.2 * way, y - 7.8], [x + 6.0 * way, y - 7.2]], 'rgb(232,164,42)'); // beak
  circle(c, x + 4.8 * way, y - 8.4, 0.65, '#201008');
}

/** A small dog or cat near its house, for show only. `p` is where it is (see petAt). */
const PET_COATS = [[0.95, 0.62, 0.28], [0.55, 0.57, 0.62], [0.97, 0.95, 0.9], [0.82, 0.62, 0.38]]; // ginger, grey, white, tan
export function drawPet(ctx, x0, y0, pet, p, t) {
  ctx.save(); // a third larger than the first drawing, so it can be seen
  ctx.translate(x0, y0);
  ctx.scale(1.35, 1.35);
  drawPetAt(ctx, 0, 0, pet, p, t);
  ctx.restore();
}
function drawPetAt(ctx, x, y, pet, p, t) {
  const coat = css(PET_COATS[pet.tone]);
  const dark = css(darken(PET_COATS[pet.tone], 0.3));
  const w = p.way;
  const step = p.rest ? 0 : Math.sin(t * 12 + pet.seed) * 1.2;
  ellipse(ctx, x, y + 0.6, 4.6, 1.5, 'rgba(0,0,0,0.25)');
  if (p.rest) { // sitting
    ellipse(ctx, x, y - 2.2, 2.6, 2.6, coat);
    circle(ctx, x + 1.6 * w, y - 5.2, 1.7, coat);
    if (pet.kind === 'dog') ellipse(ctx, x + 2.6 * w, y - 5.6, 0.9, 1.6, dark); else poly(ctx, [[x + 0.8 * w, y - 6.4], [x + 1.2 * w, y - 8], [x + 2 * w, y - 6.6]], coat);
    line(ctx, x - 2.4 * w, y - 0.6, x - 5 * w, y - 1.4, dark, 0.9);
    return;
  }
  line(ctx, x - 2 * w, y - 2, x - 2 * w + step, y, dark, 0.9);
  line(ctx, x + 2 * w, y - 2, x + 2 * w - step, y, dark, 0.9);
  ellipse(ctx, x, y - 2.8, 3.6, 1.8, coat);
  circle(ctx, x + 3.4 * w, y - 4, 1.6, coat);
  if (pet.kind === 'dog') {
    ellipse(ctx, x + 3.6 * w, y - 5.2, 0.8, 1.5, dark);
    ellipse(ctx, x + 5 * w, y - 3.6, 1, 0.7, dark);
    line(ctx, x - 3.4 * w, y - 3.4, x - 5.4 * w, y - 5.2 + Math.sin(t * 14) * 0.8, coat, 0.9);
  } else {
    poly(ctx, [[x + 2.4 * w, y - 5], [x + 2.8 * w, y - 6.6], [x + 3.6 * w, y - 5.2]], coat);
    line(ctx, x - 3.4 * w, y - 3.2, x - 5.6 * w, y - 6.6, coat, 0.9); // tail up
  }
}
export { looksOf } from './looks.js';

/** A ping on the map: rings spreading out from the spot, a pin above it and what it says. */
export function drawPing(ctx, x, y, ping, t, tick) {
  const color = ping.kind === 'attack' ? [255, 90, 80] : ping.kind === 'help' ? [255, 205, 70] : [90, 200, 255];
  const rgb = color.join(',');
  const left = Math.max(0, Math.min(1, (ping.until - tick) / 20)); // fades over the last two seconds
  ctx.save();
  ctx.globalAlpha = left;
  for (let k = 0; k < 3; k++) {
    const ph = (t * 0.9 + k / 3) % 1;
    ctx.strokeStyle = `rgba(${rgb},${(1 - ph) * 0.9})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(x, y, 8 + ph * 36, (8 + ph * 36) / 2, 0, 0, TAU);
    ctx.stroke();
  }
  const bob = Math.sin(t * 5) * 2.5;
  poly(ctx, [[x - 6, y - 22 + bob], [x + 6, y - 22 + bob], [x, y - 8 + bob]], `rgb(${rgb})`);
  circle(ctx, x, y - 24 + bob, 6, `rgb(${rgb})`);
  circle(ctx, x, y - 24 + bob, 2.4, 'rgba(255,255,255,0.95)');
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(20,14,8,0.85)';
  ctx.fillStyle = '#fff';
  const text = PING_KINDS[ping.kind];
  ctx.strokeText(text, x, y - 36 + bob);
  ctx.fillText(text, x, y - 36 + bob);
  ctx.restore();
}

/** Something to find: ruins, buried treasure, a cave mouth or a wreck, with a twinkle so it catches the eye. */
export function drawFind(ctx, x, y, find, t) {
  ctx.save();
  ctx.translate(x, y);
  ellipse(ctx, 0, 2, 15, 6, 'rgba(10,22,12,0.3)');
  const stone = css([0.72, 0.7, 0.64]), stoneDark = css([0.5, 0.48, 0.44]), wood = css([0.5, 0.34, 0.2]), woodDark = css([0.34, 0.22, 0.13]);
  if (find.kind === 'ruins') {
    for (const [px, h, w] of [[-9, 16, 4.5], [0, 22, 5], [9, 11, 4.5]]) {
      rect(ctx, px - w / 2, -h, w, h, stone);
      rect(ctx, px + w / 2 - 1.4, -h, 1.4, h, stoneDark);
      poly(ctx, [[px - w / 2, -h], [px + w / 2, -h], [px + w / 2 - 1.5, -h - 3]], stone);
    }
    rect(ctx, -12, -4, 11, 4, stoneDark);
    rect(ctx, 3, -2.5, 9, 2.5, stone);
  } else if (find.kind === 'treasure') {
    ellipse(ctx, 0, 0, 13, 5.5, css([0.42, 0.3, 0.18]));
    ellipse(ctx, 0, -1.4, 10.5, 4, css([0.5, 0.36, 0.22]));
    rect(ctx, -6, -10, 12, 7, wood);
    poly(ctx, [[-6, -10], [-4, -14], [4, -14], [6, -10]], css([0.58, 0.4, 0.24]));
    rect(ctx, -1.2, -10, 2.4, 7, css([0.9, 0.74, 0.25]));
    rect(ctx, -6, -7.5, 12, 1.5, css([0.9, 0.74, 0.25]));
  } else if (find.kind === 'cave') {
    ellipse(ctx, 0, -1, 15, 7, stoneDark);
    poly(ctx, [[-14, 0], [-10, -14], [-3, -20], [6, -19], [12, -12], [15, 0]], css([0.46, 0.44, 0.42]));
    poly(ctx, [[-6, 0], [-6, -9], [-2, -13], [4, -13], [7, -9], [7, 0]], 'rgb(18,14,12)');
    ellipse(ctx, 0.5, -3, 6, 2.2, 'rgb(8,6,5)');
  } else {
    // a wreck: the ribs and a few planks of a hull, half in the sand
    ellipse(ctx, 0, 0, 14, 5.5, css([0.86, 0.8, 0.6]));
    for (let i = -2; i <= 2; i++) line(ctx, i * 5, -1, i * 5 + (i < 0 ? -2 : 2), -13 + Math.abs(i) * 2.5, wood, 2.2);
    line(ctx, -12, -4, 12, -2, woodDark, 2);
    poly(ctx, [[-14, -1], [-9, -6], [-9, -2]], woodDark);
    rect(ctx, 6, -16, 2, 12, woodDark);
  }
  // a twinkle: a small star that pulses, so a find can be spotted from afar
  const k = 0.5 + 0.5 * Math.sin(t * 3 + find.cell);
  const sy = -26 - (find.kind === 'ruins' ? 4 : 0);
  ctx.globalAlpha = 0.45 + 0.55 * k;
  line(ctx, -4 * k - 1, sy, 4 * k + 1, sy, 'rgb(255,236,150)', 1.4);
  line(ctx, 0, sy - 4 * k - 1, 0, sy + 4 * k + 1, 'rgb(255,236,150)', 1.4);
  circle(ctx, 0, sy, 1.6, 'rgb(255,250,215)');
  ctx.restore();
}

// --- Fields -----------------------------------------------------------------------
function fieldBody(c, state, variant, part) {
  const hw = 29;
  const hh = 14.5;
  const dia = [[0, -hh], [hw, 0], [0, hh], [-hw, 0]];
  if (part === 'soil') polyGrad(c, dia, 'rgb(134,98,60)', 'rgb(102,70,42)');
  // rows run parallel to the lower-left edge
  for (let k = 0; k < 7; k++) {
    const f = (k + 0.5) / 7;
    const p0 = [-hw * (1 - f), -hh * f];
    const p1 = [hw * f, hh * (1 - f)];
    if (part === 'soil') line(c, p0[0], p0[1], p1[0], p1[1], 'rgba(58,36,18,0.45)', 1.2);
    for (let n = 0; n < 6 && part === k % 2; n++) {
      const g = (n + 0.5) / 6 + (hash01(variant, k * 7 + n, 3) - 0.5) * 0.08;
      const px = p0[0] + (p1[0] - p0[0]) * g;
      const py = p0[1] + (p1[1] - p0[1]) * g;
      if (state === 1) {
        line(c, px, py, px - 1, py - 3.4, 'rgb(96,170,64)', 1.1);
        line(c, px, py, px + 1.2, py - 3, 'rgb(128,196,80)', 1.1);
      } else {
        line(c, px, py, px - 0.8, py - 7, 'rgb(190,150,56)', 1);
        ellipse(c, px - 0.8, py - 8, 1.3, 2.6, 'rgb(236,196,78)');
        line(c, px + 1.4, py, px + 2, py - 6, 'rgb(200,160,60)', 1);
        ellipse(c, px + 2, py - 7, 1.2, 2.3, 'rgb(244,206,92)');
      }
    }
  }
  if (part === 'soil') outline(c, dia, 'rgba(50,30,14,0.45)', 1);
}

export function drawField(ctx, x, y, state, cx, cy, time = 0) {
  const v = Math.floor(hash01(cx, cy, 12) * 3);
  const layer = (part) => sprite(`field${state}${v}${part}`, 31, 26, 17, (c) => fieldBody(c, state, v, part));
  stamp(ctx, layer('soil'), x, y);
  const gust = time ? gustAt(time, x) : 0;
  for (const rows of [0, 1]) {
    const push = gust * (state === 1 ? 1 : 2.6) * (0.7 + Math.sin(time * 7 + x * 0.05 + y * 0.08 + rows * 2.2));
    stamp(ctx, layer(rows), x + push, y);
  }
}

/** Three fish circling under spreading ripples; now and then one leaps. */
export function drawShoal(c, x, y, seed, time) {
  c.save();
  c.translate(x, y);
  c.scale(0.58, 0.58); // small against the coastline
  c.translate(-x, -y);
  const off = hash01(seed, 3, 150) * 100; // so no two shoals move together
  const t = time + off;
  // ripples that spread and fade
  c.lineWidth = 1;
  for (let k = 0; k < 2; k++) {
    const grow = (t * 0.35 + k * 0.5) % 1;
    c.strokeStyle = `rgba(255,255,255,${(0.35 * (1 - grow)).toFixed(3)})`;
    c.beginPath();
    c.ellipse(x, y, 8 + grow * 15, 4 + grow * 7, 0, 0, Math.PI * 2);
    c.stroke();
    // lightweight sine-animated shimmer dash on the ripple arc
    const a0 = Math.sin(t * 1.8 + k * 2.1) * 0.6 + k * Math.PI;
    c.strokeStyle = `rgba(225,248,255,${(0.45 * (1 - grow)).toFixed(3)})`;
    c.beginPath();
    c.ellipse(x, y, 8 + grow * 15, 4 + grow * 7, 0, a0, a0 + 0.55);
    c.stroke();
  }
  const way = hash01(seed, 4, 160) < 0.5 ? -1 : 1; // which way round they swim
  const cycle = 7; // seconds between leaps
  const leaper = Math.floor(t / cycle) % 3;
  const jump = (t % cycle) / 0.8; // under 1 while a fish is in the air
  for (let k = 0; k < 3; k++) {
    const a = way * t * (0.9 + k * 0.12) + k * 2.1;
    const fx = x + Math.cos(a) * (10 - k);
    let fy = y + Math.sin(a) * (5 - k * 0.6);
    const face = -Math.sin(a) * way >= 0 ? 1 : -1; // nose first
    const wag = Math.sin(t * 9 + k * 2) * 1.4;
    const up = k === leaper && jump < 1 ? Math.sin(jump * Math.PI) * 11 : 0;
    if (up > 0) ellipse(c, fx, fy, 4, 1.5, 'rgba(10,30,45,0.35)');
    fy -= up;
    ellipse(c, fx, fy, 5.6, 2.8, '#173a52');
    ellipse(c, fx, fy - 0.3, 4.6, 2, '#dfeaf2');
    poly(c, [[fx - face * 4, fy], [fx - face * 8.5, fy - 3 + wag], [fx - face * 8.5, fy + 3 + wag]], '#dfeaf2');
    circle(c, fx + face * 2.6, fy - 0.6, 0.8, '#173a52');
  }
  c.restore();
}

/**
 * A small boat on the water at (x, y): a dark hull, a bench and a sail. It rocks a little as
 * time goes by. `still` draws it without the rocking or the water around it (for icons and
 * the shipyard); `catch` heaps fish in it.
 */
export function drawBoat(c, x, y, time = 0, { still = false, catch: haul = 0, sail = true } = {}) {
  const rock = still ? 0 : Math.sin(time * 2.2 + x * 0.05) * 1.2;
  c.save();
  c.translate(x, y + rock * 0.4);
  if (!still) {
    // a little wake and shadow on the water
    ellipse(c, 0, 3.4, 17, 4.4, 'rgba(10,40,60,0.28)');
    c.strokeStyle = 'rgba(255,255,255,0.5)';
    c.lineWidth = 1;
    c.beginPath();
    c.ellipse(0, 3.2, 16 + Math.sin(time * 3) * 1.2, 4.2, 0, 0, Math.PI * 2);
    c.stroke();
  }
  c.rotate(rock * 0.02);
  // hull: a curved dark outside, a lighter inside rim
  poly(c, [[-15, -3], [-11, 4], [11, 4], [16, -4], [12, -2.4], [-11, -1.8]], 'rgb(96,58,30)');
  poly(c, [[-15, -3], [-11, -1.8], [12, -2.4], [16, -4], [0, -5.2]], 'rgb(176,126,74)');
  line(c, -11, 4, 11, 4, 'rgba(30,16,8,0.5)', 1);
  for (let k = 0; k < haul; k++) ellipse(c, -4 + k * 4.5, -3.4, 2.6, 1.2, k % 2 ? 'rgb(170,200,226)' : 'rgb(204,222,240)');
  if (sail) {
    line(c, 0, -3, 0, -21, 'rgb(84,54,30)', 1.6);
    poly(c, [[1, -20], [11, -6], [1, -6]], 'rgb(246,240,226)');
    poly(c, [[-1, -18], [-9, -7], [-1, -7]], 'rgb(226,218,200)');
  }
  c.restore();
}

/** The wandering trader's cart, with a bundle of what it brought, and the trader beside it with a lantern. */
export function drawTrader(c, x, y, time = 0, good = 'plank') {
  c.save();
  c.translate(x, y);
  c.scale(1.25, 1.25);
  softShadow(c, 0, 4, 22, 6, 0.3);
  drawCart(c, 0, 4, 1);
  // a striped cloth over the load, and the good itself on top
  poly(c, [[-12, -8], [10, -9], [12, -3], [-13, -2]], 'rgb(196,72,52)');
  for (let k = 0; k < 4; k++) line(c, -10 + k * 6, -8.4 + k * 0.2, -11 + k * 6, -2.4, 'rgba(255,240,210,0.8)', 1.6);
  c.save();
  c.translate(-1, -9);
  goodBody(c, good);
  c.restore();
  // the trader: a long coat, a wide hat, and a swinging lantern
  const bob = Math.sin(time * 3) * 0.8;
  poly(c, [[16, 5], [17, -9 + bob], [23, -9 + bob], [24, 5]], 'rgb(74,60,110)');
  circle(c, 20, -12 + bob, 3.4, 'rgb(232,194,156)');
  ellipse(c, 20, -14.2 + bob, 6.4, 1.8, 'rgb(40,28,22)');
  poly(c, [[16.6, -14.4 + bob], [20, -20 + bob], [23.4, -14.4 + bob]], 'rgb(52,38,30)');
  line(c, 24, -6 + bob, 28, -3 + Math.sin(time * 4) * 1.2, 'rgb(60,50,40)', 1.2);
  circle(c, 28.4, -1.4 + Math.sin(time * 4) * 1.2, 2.4, 'rgb(255,214,96)');
  c.restore();
}
