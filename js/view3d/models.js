// Low-poly 3D models built from simple shapes: trees, rocks, goods,
// buildings, construction sites, border posts and settlers.
// Sizes are in cells (one cell = 1 unit).
import { THREE, col, T, merge, gableRoof, pyramidRoof, box, cyl } from './util.js';

export const flatMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, flatShading: true });
export const MAT = flatMat();

const C = {
  trunk: col(0.42, 0.28, 0.16),
  pineDark: col(0.16, 0.38, 0.2),
  pine: col(0.2, 0.47, 0.24),
  leaf: col(0.3, 0.56, 0.22),
  leafLight: col(0.42, 0.66, 0.28),
  stone: col(0.6, 0.6, 0.62),
  stoneDark: col(0.46, 0.46, 0.5),
  plinth: col(0.62, 0.6, 0.56),
  timber: col(0.3, 0.2, 0.12),
  door: col(0.32, 0.2, 0.11),
  window: col(0.98, 0.88, 0.55),
  plaster: col(0.93, 0.88, 0.76),
  wood: col(0.62, 0.44, 0.26),
  woodLight: col(0.72, 0.55, 0.34),
  plank: col(0.86, 0.7, 0.45),
  log: col(0.46, 0.3, 0.15),
  logEnd: col(0.85, 0.7, 0.45),
  roofRed: col(0.72, 0.24, 0.18),
  roofGreen: col(0.33, 0.48, 0.24),
  roofMoss: col(0.24, 0.52, 0.3),
  roofSlate: col(0.32, 0.35, 0.44),
  roofBrown: col(0.56, 0.3, 0.2),
  red: col(0.84, 0.16, 0.12),
  metal: col(0.75, 0.77, 0.8),
  scaffold: col(0.55, 0.38, 0.2),
  fence: col(0.55, 0.4, 0.25),
};

// --- Nature ---------------------------------------------------------------------------
export function pineGeometry() {
  return merge([
    { geo: cyl(0.03, 0.045, 0.2, 5), color: C.trunk },
    { geo: new THREE.ConeGeometry(0.2, 0.32, 7).translate(0, 0.3, 0), color: C.pineDark },
    { geo: new THREE.ConeGeometry(0.16, 0.28, 7).translate(0, 0.46, 0), color: C.pine },
    { geo: new THREE.ConeGeometry(0.11, 0.24, 7).translate(0, 0.6, 0), color: C.pine },
  ]);
}

export function leafyGeometry() {
  return merge([
    { geo: cyl(0.035, 0.05, 0.28, 5), color: C.trunk },
    { geo: new THREE.IcosahedronGeometry(0.19, 0).translate(0, 0.42, 0), color: C.leaf },
    { geo: new THREE.IcosahedronGeometry(0.13, 0).translate(0.1, 0.34, 0.06), color: C.leaf },
    { geo: new THREE.IcosahedronGeometry(0.12, 0).translate(-0.08, 0.52, -0.04), color: C.leafLight },
  ]);
}

export function tuftGeometry() {
  const parts = [];
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    parts.push({ geo: new THREE.ConeGeometry(0.014, 0.09, 3).translate(0, 0.045, 0), m: T(Math.cos(a) * 0.025, 0, Math.sin(a) * 0.025, Math.sin(a) * 0.35, 0, Math.cos(a) * 0.35), color: k % 2 ? col(0.36, 0.6, 0.24) : col(0.46, 0.7, 0.3) });
  }
  return merge(parts);
}

export function flowerGeometry() {
  return merge([
    { geo: cyl(0.004, 0.004, 0.06, 3), color: col(0.3, 0.55, 0.22) },
    { geo: new THREE.IcosahedronGeometry(0.018, 0).translate(0, 0.065, 0), color: col(1, 1, 1) },
  ]);
}

export function rockGeometry() {
  return merge([
    { geo: new THREE.DodecahedronGeometry(0.1, 0), m: T(0, 0.04, 0, 0, 0, 0, 1, 0.7, 1), color: C.stone },
  ]);
}

export function postGeometry() {
  return merge([
    { geo: cyl(0.022, 0.028, 0.26, 5), color: C.stoneDark },
    { geo: new THREE.ConeGeometry(0.045, 0.09, 6).translate(0, 0.3, 0), color: C.red },
  ]);
}

// --- Goods ----------------------------------------------------------------------------
const GOOD_GEO = {
  log: merge([{ geo: new THREE.CylinderGeometry(0.035, 0.035, 0.22, 6), m: T(0, 0.035, 0, 0, 0, Math.PI / 2), color: C.log }]),
  plank: merge([{ geo: box(0.24, 0.025, 0.07), color: C.plank }]),
  stone: merge([{ geo: new THREE.DodecahedronGeometry(0.05, 0).translate(0, 0.04, 0), color: C.stone }]),
};

export function goodMesh(good) {
  const m = new THREE.Mesh(GOOD_GEO[good] || GOOD_GEO.stone, MAT);
  m.castShadow = true;
  return m;
}

/** A small neat stack of goods, e.g. outside a workshop or at a construction site. */
export function pile(goods) {
  const g = new THREE.Group();
  let i = 0;
  for (const [good, n] of goods) {
    for (let k = 0; k < Math.min(n, 6); k++, i++) {
      const m = goodMesh(good);
      const layer = Math.floor(i / 3);
      m.position.set((i % 3) * 0.09 - 0.09, layer * (good === 'plank' ? 0.03 : 0.07), 0);
      if (good === 'plank') m.rotation.y = Math.PI / 2;
      g.add(m);
    }
  }
  return g;
}

// --- Buildings ------------------------------------------------------------------------
function timberHouse(parts, w, d, h, wall, roof, roofH, { x = 0, z = 0, frame = true, chimney = false } = {}) {
  parts.push({ geo: box(w, h, d), m: T(x, 0.05, z), color: wall });
  if (frame) {
    for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      parts.push({ geo: box(0.035, h, 0.035), m: T(x + (cx * w) / 2, 0.05, z + (cz * d) / 2), color: C.timber });
    }
    parts.push({ geo: box(w + 0.02, 0.03, d + 0.02), m: T(x, 0.05 + h * 0.55, z), color: C.timber });
  }
  parts.push({ geo: gableRoof(w + 0.12, d + 0.14, roofH), m: T(x, 0.05 + h, z), color: roof });
  // Door on the front (+z) face, windows on the right (+x) face.
  parts.push({ geo: box(0.12, Math.min(0.2, h * 0.7), 0.02), m: T(x + w * 0.18, 0.05, z + d / 2 + 0.005), color: C.door });
  parts.push({ geo: box(0.02, 0.09, 0.11), m: T(x + w / 2 + 0.005, 0.05 + h * 0.32, z - d * 0.15), color: C.window });
  parts.push({ geo: box(0.1, 0.09, 0.02), m: T(x - w * 0.2, 0.05 + h * 0.32, z + d / 2 + 0.005), color: C.window });
  if (chimney) parts.push({ geo: box(0.08, roofH + 0.12, 0.08), m: T(x - w * 0.28, 0.05 + h, z - d * 0.12), color: C.stoneDark });
}

const plinth = (parts, w, d) => parts.push({ geo: box(w, 0.06, d), color: C.plinth });

/** Returns { group, saw?, flag?, smoke? } for a finished building. */
export function buildingModel(typeId) {
  const parts = [];
  const extras = {};
  switch (typeId) {
    case 'headquarters':
      plinth(parts, 0.98, 0.9);
      timberHouse(parts, 0.84, 0.62, 0.42, C.plaster, C.roofRed, 0.34, { z: 0.08, chimney: true });
      parts.push({ geo: box(0.3, 0.75, 0.3), m: T(-0.3, 0.05, -0.28), color: C.plaster });
      parts.push({ geo: pyramidRoof(0.38, 0.38, 0.3), m: T(-0.3, 0.8, -0.28), color: C.roofRed });
      parts.push({ geo: box(0.02, 0.09, 0.08), m: T(-0.144, 0.5, -0.28), color: C.window });
      extras.flagAt = new THREE.Vector3(-0.3, 1.1, -0.28);
      extras.smokeAt = new THREE.Vector3(-0.235, 0.95, 0.0);
      break;
    case 'storage':
      plinth(parts, 0.92, 0.74);
      timberHouse(parts, 0.72, 0.56, 0.32, C.wood, C.roofBrown, 0.26);
      for (let k = 0; k < 4; k++) {
        parts.push({ geo: box(0.13, 0.11, 0.13), m: T(0.47, 0.05 + Math.floor(k / 2) * 0.11, -0.1 + (k % 2) * 0.16), color: C.woodLight });
      }
      break;
    case 'house':
      plinth(parts, 0.64, 0.58);
      timberHouse(parts, 0.56, 0.48, 0.34, C.plaster, C.roofRed, 0.28);
      break;
    case 'woodcutter':
      plinth(parts, 0.76, 0.66);
      timberHouse(parts, 0.6, 0.5, 0.32, C.wood, C.roofGreen, 0.28, { chimney: true });
      for (let k = 0; k < 4; k++) {
        parts.push({ geo: new THREE.CylinderGeometry(0.04, 0.04, 0.3, 6), m: T(-0.42, 0.05 + 0.04 + (k > 2 ? 0.07 : 0), -0.12 + (k % 3) * 0.09, Math.PI / 2, 0, 0), color: C.log });
      }
      parts.push({ geo: cyl(0.07, 0.08, 0.08, 8), m: T(0.42, 0.0, 0.25), color: C.logEnd });
      extras.smokeAt = new THREE.Vector3(-0.17, 0.78, -0.06);
      break;
    case 'forester':
      plinth(parts, 0.7, 0.62);
      timberHouse(parts, 0.54, 0.46, 0.3, C.woodLight, C.roofMoss, 0.26);
      for (let k = 0; k < 3; k++) {
        parts.push({ geo: new THREE.ConeGeometry(0.06, 0.16, 6).translate(0, 0.08, 0), m: T(-0.4, 0.04, -0.2 + k * 0.16), color: C.pine });
      }
      for (let k = 0; k < 5; k++) parts.push({ geo: box(0.02, 0.1, 0.02), m: T(-0.5, 0, -0.3 + k * 0.15), color: C.fence });
      parts.push({ geo: box(0.015, 0.02, 0.62), m: T(-0.5, 0.07, 0), color: C.fence });
      break;
    case 'stonecutter':
      plinth(parts, 0.76, 0.66);
      timberHouse(parts, 0.6, 0.5, 0.3, C.stone, C.roofSlate, 0.26, { frame: false });
      for (let k = 0; k < 5; k++) {
        parts.push({ geo: box(0.1, 0.07, 0.08), m: T(-0.42 + (k % 2) * 0.03, 0.05 + Math.floor(k / 2) * 0.07, -0.18 + (k % 3) * 0.12), color: k % 2 ? C.stone : C.stoneDark });
      }
      break;
    case 'sawmill':
      plinth(parts, 0.92, 0.7);
      timberHouse(parts, 0.72, 0.52, 0.34, C.wood, C.roofBrown, 0.3, { chimney: true });
      parts.push({ geo: box(0.3, 0.1, 0.14), m: T(0.5, 0.05, 0.12), color: C.woodLight });
      parts.push({ geo: new THREE.CylinderGeometry(0.05, 0.05, 0.36, 6), m: T(0.5, 0.2, -0.12, Math.PI / 2, 0, 0), color: C.log });
      extras.sawAt = new THREE.Vector3(0.5, 0.25, 0.12);
      extras.smokeAt = new THREE.Vector3(-0.2, 0.85, -0.06);
      break;
    case 'guard_tower':
      plinth(parts, 0.66, 0.66);
      parts.push({ geo: cyl(0.24, 0.29, 1.05, 10), color: C.stone });
      parts.push({ geo: cyl(0.31, 0.31, 0.06, 10), m: T(0, 1.05, 0), color: C.stoneDark });
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        parts.push({ geo: box(0.08, 0.1, 0.06), m: T(Math.cos(a) * 0.27, 1.11, Math.sin(a) * 0.27, 0, -a, 0), color: C.stone });
      }
      parts.push({ geo: box(0.12, 0.2, 0.02), m: T(0, 0.05, 0.285), color: C.door });
      parts.push({ geo: box(0.05, 0.09, 0.02), m: T(0, 0.55, 0.255), color: C.timber });
      extras.flagAt = new THREE.Vector3(0, 1.12, 0);
      break;
    default:
      plinth(parts, 0.7, 0.6);
      timberHouse(parts, 0.55, 0.45, 0.3, C.wood, C.roofRed, 0.25);
  }
  const mesh = new THREE.Mesh(merge(parts), MAT);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(mesh);
  const out = { group, mesh };
  if (extras.flagAt) {
    out.flag = makeFlag();
    out.flag.group.position.copy(extras.flagAt);
    group.add(out.flag.group);
  }
  if (extras.sawAt) {
    const blade = new THREE.Mesh(merge([
      { geo: new THREE.CylinderGeometry(0.09, 0.09, 0.012, 12), m: T(0, 0, 0, Math.PI / 2, 0, 0), color: C.metal },
      { geo: new THREE.CylinderGeometry(0.02, 0.02, 0.03, 6), m: T(0, 0, 0, Math.PI / 2, 0, 0), color: C.timber },
    ]), MAT);
    blade.position.copy(extras.sawAt);
    blade.castShadow = true;
    group.add(blade);
    out.saw = blade;
  }
  if (extras.smokeAt) {
    out.smoke = makeSmoke();
    out.smoke.group.position.copy(extras.smokeAt);
    group.add(out.smoke.group);
  }
  return out;
}

/** A see-through copy of the building, shown where it would be placed. */
export function ghostModel(typeId) {
  const { mesh } = buildingModel(typeId);
  const g = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }));
  return g;
}

/** Construction site: foundation, scaffolding and walls that rise as materials arrive. */
export function siteModel(typeId) {
  const group = new THREE.Group();
  const base = new THREE.Mesh(merge([
    { geo: box(0.84, 0.05, 0.72), color: col(0.7, 0.58, 0.4) },
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => ({ geo: box(0.03, 0.62, 0.03), m: T(x * 0.38, 0, z * 0.32), color: C.scaffold })),
    { geo: box(0.8, 0.025, 0.03), m: T(0, 0.45, 0.32), color: C.scaffold },
    { geo: box(0.03, 0.025, 0.66), m: T(0.38, 0.3, 0), color: C.scaffold },
  ]), MAT);
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);
  const wallColor = typeId === 'stonecutter' || typeId === 'guard_tower' ? C.stone : typeId === 'headquarters' ? C.plaster : C.wood;
  const walls = new THREE.Mesh(merge([{ geo: box(0.62, 0.4, 0.5), color: wallColor }]), MAT);
  walls.position.y = 0.05;
  walls.castShadow = true;
  group.add(walls);
  return { group, walls };
}

function makeFlag() {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(merge([{ geo: cyl(0.01, 0.012, 0.32, 5), color: C.timber }]), MAT);
  group.add(pole);
  const geo = new THREE.PlaneGeometry(0.2, 0.12, 6, 1).translate(0.1, 0.25, 0);
  const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: C.red, side: THREE.DoubleSide, roughness: 0.8 }));
  cloth.castShadow = true;
  group.add(cloth);
  const base = Float32Array.from(geo.attributes.position.array);
  return {
    group,
    wave(t) {
      const p = geo.attributes.position.array;
      for (let i = 0; i < p.length; i += 3) {
        const x = base[i];
        p[i + 2] = Math.sin(t * 5 + x * 28) * 0.025 * (x / 0.2);
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

function makeSmoke() {
  const group = new THREE.Group();
  const puffs = [];
  const geo = new THREE.IcosahedronGeometry(0.05, 1);
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xe8e8e8, transparent: true, opacity: 0.6, roughness: 1, depthWrite: false }));
    group.add(m);
    puffs.push(m);
  }
  return {
    group,
    update(t, on) {
      puffs.forEach((m, i) => {
        const k = (t * 0.35 + i / puffs.length) % 1;
        m.visible = on;
        m.position.set(Math.sin(k * 5 + i) * 0.04 + k * 0.12, k * 0.6, Math.cos(k * 4 + i) * 0.03);
        const s = 0.6 + k * 1.6;
        m.scale.setScalar(s);
        m.material.opacity = 0.55 * (1 - k);
      });
    },
  };
}

// --- Settlers -------------------------------------------------------------------------
const ROLE = {
  carrier: col(0.86, 0.74, 0.46),
  woodcutter: col(0.25, 0.5, 0.25),
  forester: col(0.47, 0.68, 0.3),
  stonecutter: col(0.5, 0.52, 0.58),
  sawyer: col(0.7, 0.46, 0.2),
  soldier: col(0.74, 0.16, 0.14),
};
const SKIN = col(0.95, 0.78, 0.62);
const PANTS = col(0.3, 0.27, 0.38);
const settlerMats = {};
const solid = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, flatShading: true });
const SM = { skin: solid(SKIN), pants: solid(PANTS), hat: solid(col(0.5, 0.36, 0.2)), metal: solid(C.metal), wood: solid(C.timber) };
const G = {
  leg: new THREE.BoxGeometry(0.036, 0.11, 0.04).translate(0, -0.055, 0),
  body: new THREE.CylinderGeometry(0.045, 0.058, 0.13, 8).translate(0, 0.175, 0),
  head: new THREE.SphereGeometry(0.044, 10, 8).translate(0, 0.28, 0),
  cap: new THREE.CylinderGeometry(0.05, 0.05, 0.02, 10).translate(0, 0.315, 0),
  cone: new THREE.ConeGeometry(0.05, 0.08, 8).translate(0, 0.345, 0),
  helmet: new THREE.SphereGeometry(0.05, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.295, 0),
  handle: new THREE.BoxGeometry(0.014, 0.16, 0.014).translate(0, 0.08, 0),
  axe: new THREE.BoxGeometry(0.05, 0.035, 0.012).translate(0.02, 0.15, 0),
};

export function settlerModel() {
  const group = new THREE.Group();
  const legL = new THREE.Mesh(G.leg, SM.pants);
  const legR = new THREE.Mesh(G.leg, SM.pants);
  legL.position.set(-0.024, 0.11, 0);
  legR.position.set(0.024, 0.11, 0);
  const body = new THREE.Mesh(G.body, SM.skin);
  const head = new THREE.Mesh(G.head, SM.skin);
  const hat = new THREE.Mesh(G.cap, SM.hat);
  const tool = new THREE.Group();
  tool.add(new THREE.Mesh(G.handle, SM.wood), new THREE.Mesh(G.axe, SM.metal));
  tool.position.set(0.065, 0.19, 0.02);
  tool.visible = false;
  const carry = new THREE.Group();
  carry.position.set(0, 0.33, 0);
  for (const m of [legL, legR, body, head, hat]) m.castShadow = true;
  group.add(legL, legR, body, head, hat, tool, carry);
  let role = '';
  let carried = '';
  return {
    group,
    setRole(r) {
      if (r === role) return;
      role = r;
      settlerMats[r] = settlerMats[r] || solid(ROLE[r] || ROLE.carrier);
      body.material = settlerMats[r];
      if (r === 'woodcutter' || r === 'forester') {
        hat.geometry = G.cone;
        hat.material = settlerMats[`${r}-hat`] = settlerMats[`${r}-hat`] || solid((ROLE[r] || ROLE.carrier).clone().multiplyScalar(0.6));
      } else if (r === 'stonecutter' || r === 'soldier') {
        hat.geometry = G.helmet;
        hat.material = SM.metal;
      } else {
        hat.geometry = G.cap;
        hat.material = SM.hat;
      }
    },
    setCarry(good) {
      if (good === carried) return;
      carried = good;
      carry.clear();
      if (good) carry.add(goodMesh(good));
    },
    animate(t, moving, working, phase) {
      const s = moving ? Math.sin(t * 11 + phase) * 0.6 : 0;
      legL.rotation.x = s;
      legR.rotation.x = -s;
      body.position.y = moving ? Math.abs(Math.sin(t * 11 + phase)) * 0.01 : 0;
      tool.visible = working;
      if (working) tool.rotation.x = -0.4 + Math.sin(t * 9 + phase) * 0.9;
    },
  };
}
