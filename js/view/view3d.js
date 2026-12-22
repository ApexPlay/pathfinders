// Three.js 3D Sky-Island renderer matching the View2D interface.
// Renders the storybook half-timbered village on a floating sky island with
// drifting clouds, distant sky islets, and 3 lighting moods (daylight, sunset, starlight).
import * as THREE from 'three';
import { WATER, MOUNTAIN } from '../sim/map.js';
import { SAPLING_TICKS } from '../sim/world.js';
import { hasTech } from '../sim/research.js';
import { setView, viewTurn, rawToWorld, toWorld, toCellF } from './iso.js';
import { styleOf, hash01, ROLE_COLORS } from './art.js';
import { LOOKS } from './islandlook.js';
import { Minimap } from './minimap.js';

const PLAYER_COLORS = {
  1: 0xd93829,
  2: 0x3b5ee6,
  3: 0x45c452,
  4: 0xe6a817,
};

export const MOODS = [
  {
    id: 'daylight',
    label: 'Daylight',
    icon: '☀',
    sky: 0x9bd2f5,
    fog: 0xaad9f7,
    fogNear: 75,
    fogFar: 210,
    sunColor: 0xfff4dc,
    sunInt: 1.55,
    sunPos: [48, 68, 36],
    hemiSky: 0xc2e6ff,
    hemiGround: 0x7c6a52,
    hemiInt: 0.95,
    windowGlow: 0.08,
  },
  {
    id: 'sunset',
    label: 'Golden Sunset',
    icon: '🌅',
    sky: 0xf2a167,
    fog: 0xeca978,
    fogNear: 68,
    fogFar: 195,
    sunColor: 0xffb35c,
    sunInt: 1.85,
    sunPos: [72, 26, 42],
    hemiSky: 0xffcfa3,
    hemiGround: 0x6b475a,
    hemiInt: 0.9,
    windowGlow: 0.72,
  },
  {
    id: 'starlight',
    label: 'Starlight',
    icon: '🌙',
    sky: 0x16213e,
    fog: 0x1d2b4d,
    fogNear: 64,
    fogFar: 185,
    sunColor: 0xb7d4ff,
    sunInt: 0.9,
    sunPos: [-45, 58, 32],
    hemiSky: 0x5c7cba,
    hemiGround: 0x26293d,
    hemiInt: 0.75,
    windowGlow: 1.0,
  },
];

const colorArr = (c) => new THREE.Color(c[0], c[1], c[2]);

/** Builds a pitched gable roof prism centered at X=0, Z=0, base at Y=0. */
function makeGableRoofGeo(w, d, h) {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const pos = new Float32Array([
    // Left slope
    -hw, 0, -hd,   -hw, 0, hd,   0, h, hd,
    -hw, 0, -hd,    0, h, hd,    0, h, -hd,
    // Right slope
     hw, 0,  hd,    hw, 0, -hd,  0, h, -hd,
     hw, 0,  hd,    0, h, -hd,   0, h, hd,
    // Front gable
    -hw, 0,  hd,    hw, 0,  hd,  0, h, hd,
    // Back gable
     hw, 0, -hd,   -hw, 0, -hd,  0, h, -hd,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

class CamBridge {
  constructor(view) {
    this.view = view;
    this.x = 0;
    this.y = 0;
    this.zoom = 1;
    this.bx0 = -1000;
    this.bx1 = 1000;
    this.by0 = 0;
    this.by1 = 1000;
  }

  setBounds(mapW, mapH) {
    this.bx0 = rawToWorld(0, mapH).x;
    this.bx1 = rawToWorld(mapW, 0).x;
    this.by0 = 0;
    this.by1 = rawToWorld(mapW, mapH).y;
  }

  centerOn(wx, wy) {
    this.x = wx;
    this.y = wy;
    this._clamp();
  }

  pan(dx, dy) {
    this.x += dx / this.zoom;
    this.y += dy / this.zoom;
    this._clamp();
  }

  zoomBy(factor) {
    this.zoom = Math.max(0.45, Math.min(2.6, this.zoom * factor));
  }

  _clamp() {
    this.x = Math.max(this.bx0, Math.min(this.bx1, this.x));
    this.y = Math.max(this.by0, Math.min(this.by1, this.y));
  }
}

export class View3D {
  constructor(canvas2d, { onTap, onHover }, mapCanvas) {
    this.canvas2d = canvas2d;
    this.onTap = onTap;
    this.onHover = onHover;
    this.active = false;
    this.world = null;
    this.moodIndex = 0;

    // Create dedicated WebGL canvas so 2D and 3D contexts never collide
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'game3d';
    this.canvas.setAttribute('aria-label', '3D Game map');
    Object.assign(this.canvas.style, {
      position: 'fixed',
      inset: '0',
      width: '100%',
      height: '100%',
      display: 'none',
      touchAction: 'none',
      cursor: 'pointer',
    });
    canvas2d.parentNode.insertBefore(this.canvas, canvas2d.nextSibling);

    this.cam = new CamBridge(this);
    this.minimap = mapCanvas ? new Minimap(mapCanvas, this.cam) : null;

    // Three.js core
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.threeCam = new THREE.PerspectiveCamera(38, 1, 0.5, 420);

    // Lighting
    this.hemiLight = new THREE.HemisphereLight(0xc2e6ff, 0x7c6a52, 0.95);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE.DirectionalLight(0xfff4dc, 1.55);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 220;
    const sc = 65;
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.0008;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Scene groups
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);
    this.skyGroup = new THREE.Group();
    this.scene.add(this.skyGroup);

    this.terrainGroup = new THREE.Group();
    this.natureGroup = new THREE.Group();
    this.buildingsGroup = new THREE.Group();
    this.unitsGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.worldGroup.add(this.terrainGroup, this.natureGroup, this.buildingsGroup, this.unitsGroup, this.fxGroup);

    // Caches & dynamic pools
    this.buildingMeshes = new Map();
    this.windowMats = [];
    this.windmills = [];
    this.waterwheels = [];
    this.clouds = [];
    this.islets = [];
    this.smokeParticles = [];
    this.settlerMeshes = [];
    this.boatMeshes = [];
    this.treeMesh = null;
    this.pineMesh = null;
    this.rockMesh = null;
    this.plantMesh = null;
    this.roadCanvas = null;
    this.roadTex = null;
    this.roadAge = 999;
    this.natureAge = 999;
    this.selectionRing = null;
    this.hoverRing = null;
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.raycaster = new THREE.Raycaster();
    this.azimuth = Math.PI * 0.25;
    this.targetAzimuth = Math.PI * 0.25;

    this._buildSkyProps();
    this._buildRings();
    this._applyMood(0);
    this._bindInput();
  }

  setActive(on) {
    this.active = !!on;
    this.canvas.style.display = this.active ? 'block' : 'none';
    this.canvas2d.style.display = this.active ? 'none' : 'block';
    if (this.active) this._syncSize();
  }

  cycleMood() {
    this.moodIndex = (this.moodIndex + 1) % MOODS.length;
    this._applyMood(this.moodIndex);
    return MOODS[this.moodIndex];
  }

  getMood() {
    return MOODS[this.moodIndex];
  }

  _applyMood(idx) {
    const m = MOODS[idx];
    this.scene.background = new THREE.Color(m.sky);
    this.scene.fog = new THREE.Fog(m.fog, m.fogNear, m.fogFar);
    this.sunLight.color.setHex(m.sunColor);
    this.sunLight.intensity = m.sunInt;
    this.sunLight.position.set(m.sunPos[0], m.sunPos[1], m.sunPos[2]);
    this.hemiLight.color.setHex(m.hemiSky);
    this.hemiLight.groundColor.setHex(m.hemiGround);
    this.hemiLight.intensity = m.hemiInt;
    for (const mat of this.windowMats) {
      mat.emissiveIntensity = m.windowGlow;
    }
    for (const c of this.clouds) {
      c.material.color.setHex(idx === 1 ? 0xffe0c4 : idx === 2 ? 0x62739e : 0xffffff);
    }
    if (this.stars) this.stars.visible = idx === 2;
  }

  _buildSkyProps() {
    // Soft low-poly clouds drifting around and below the floating island
    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.95,
        metalness: 0.0,
        flatShading: true,
        transparent: true,
        opacity: 0.88,
      });
      const cluster = new THREE.Group();
      const puffs = 3 + (i % 3);
      for (let p = 0; p < puffs; p++) {
        const m = new THREE.Mesh(puffGeo, mat);
        const s = 2.6 + ((i * 7 + p * 3) % 5) * 0.7;
        m.scale.set(s * 1.4, s * 0.68, s * 1.05);
        m.position.set((p - (puffs - 1) * 0.5) * 3.1, ((p % 2) - 0.5) * 0.6, ((p * 3) % 3 - 1) * 1.1);
        cluster.add(m);
      }
      const angle = (i / 24) * Math.PI * 2;
      const dist = 46 + (i % 5) * 16;
      const y = (i % 3 === 0 ? -7 : 5) + ((i * 11) % 14) - 4;
      cluster.position.set(Math.cos(angle) * dist, y, Math.sin(angle) * dist);
      cluster.userData = { speed: 0.4 + (i % 4) * 0.22, dist, angle, y, material: mat };
      this.clouds.push({ group: cluster, material: mat, speed: 0.4 + (i % 4) * 0.22, dist, angle, y });
      this.skyGroup.add(cluster);
    }

    // Distant floating sky islets for depth
    const topGeo = new THREE.CylinderGeometry(3.2, 2.4, 1.0, 7);
    const baseGeo = new THREE.ConeGeometry(2.6, 4.8, 6);
    const treeGeo = new THREE.ConeGeometry(0.9, 2.1, 6);
    const topMat = new THREE.MeshStandardMaterial({ color: 0x7aa352, flatShading: true, roughness: 0.9 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x7e6d5b, flatShading: true, roughness: 0.95 });
    const treeMat = new THREE.MeshStandardMaterial({ color: 0x527a3d, flatShading: true, roughness: 0.9 });
    for (let i = 0; i < 6; i++) {
      const islet = new THREE.Group();
      const top = new THREE.Mesh(topGeo, topMat);
      const base = new THREE.Mesh(baseGeo, rockMat);
      base.rotation.x = Math.PI;
      base.position.y = -2.8;
      islet.add(top, base);
      for (let t = 0; t < 2; t++) {
        const tree = new THREE.Mesh(treeGeo, treeMat);
        tree.position.set((t - 0.5) * 1.4, 1.4, (t % 2) * 0.7 - 0.3);
        islet.add(tree);
      }
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const r = 82 + (i % 3) * 16;
      const s = 1.1 + (i % 3) * 0.5;
      islet.scale.setScalar(s);
      islet.position.set(Math.cos(a) * r, -4 + (i % 3) * 5, Math.sin(a) * r);
      this.islets.push({ group: islet, baseY: islet.position.y, phase: i * 1.3 });
      this.skyGroup.add(islet);
    }

    // Starfield for Starlight mood
    const starCount = 260;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = hash01(i, 1, 7) * Math.PI * 2;
      const phi = hash01(i, 2, 13) * Math.PI * 0.45;
      const r = 155 + hash01(i, 3, 19) * 30;
      starPos[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
      starPos[i * 3 + 1] = Math.sin(phi) * r + 15;
      starPos[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xfff8dc, size: 1.1, transparent: true, opacity: 0.85 }));
    this.stars.visible = false;
    this.skyGroup.add(this.stars);
  }

  _buildRings() {
    const ringGeo = new THREE.RingGeometry(0.62, 0.78, 24);
    ringGeo.rotateX(-Math.PI / 2);
    this.selectionRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffe066, side: THREE.DoubleSide }));
    this.selectionRing.visible = false;
    this.fxGroup.add(this.selectionRing);

    const hGeo = new THREE.RingGeometry(0.45, 0.56, 20);
    hGeo.rotateX(-Math.PI / 2);
    this.hoverRing = new THREE.Mesh(hGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65, side: THREE.DoubleSide }));
    this.hoverRing.visible = false;
    this.fxGroup.add(this.hoverRing);
  }

  setWorld(world) {
    this.world = world;
    const map = world.map;
    setView(viewTurn(), map.width, map.height);
    this.cam.setBounds(map.width, map.height);
    this.azimuth = Math.PI * 0.25 + viewTurn() * Math.PI * 0.5;
    this.targetAzimuth = this.azimuth;

    if (this.minimap) this.minimap.setWorld(world);

    // Clear old world meshes
    for (const g of [this.terrainGroup, this.natureGroup, this.buildingsGroup, this.unitsGroup]) {
      while (g.children.length) g.remove(g.children[0]);
    }
    this.buildingMeshes.clear();
    this.windowMats.length = 0;
    this.windmills.length = 0;
    this.waterwheels.length = 0;
    this.settlerMeshes.length = 0;
    this.boatMeshes.length = 0;

    this._buildTerrain(world);
    this._buildSkyIslandUnderside(map.width, map.height);
    this._buildRoadOverlay(world);
    this._buildNaturePools(map);
    this._syncNature();

    const hq = world.hq(world.viewer || 1) || world.buildings[0];
    if (hq) this.centerOnCell(hq.x, hq.y);
  }

  _cellTo3D(cx, cy, y = 0) {
    const map = this.world.map;
    return new THREE.Vector3(cx - map.width * 0.5 + 0.5, y, cy - map.height * 0.5 + 0.5);
  }

  _terrainHeight(x, y) {
    const map = this.world.map;
    const xi = Math.max(0, Math.min(map.width - 1, Math.round(x)));
    const yi = Math.max(0, Math.min(map.height - 1, Math.round(y)));
    const t = map.terrain[map.idx(xi, yi)];
    if (t === WATER) return -0.32;
    if (t === MOUNTAIN) return 1.15 + hash01(xi, yi, 41) * 1.45;
    return (hash01(xi, yi, 11) - 0.5) * 0.14;
  }

  _buildTerrain(world) {
    const map = world.map;
    const W = map.width;
    const H = map.height;
    const look = LOOKS[world.island] || LOOKS.green;

    const geo = new THREE.PlaneGeometry(W, H, W - 1, H - 1);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const cLush = colorArr(look.lush);
    const cDry = colorArr(look.dry);
    const cSand = colorArr(look.sand);
    const cRock = colorArr(look.rock);
    const cCap = look.cap ? new THREE.Color(look.cap) : cRock.clone().lerp(new THREE.Color(1, 1, 1), 0.35);
    const cShallow = colorArr(look.shallow);
    const tmp = new THREE.Color();

    for (let idx = 0; idx < pos.count; idx++) {
      const vx = pos.getX(idx) + W * 0.5;
      const vz = pos.getZ(idx) + H * 0.5;
      const cx = Math.max(0, Math.min(W - 1, Math.round(vx)));
      const cy = Math.max(0, Math.min(H - 1, Math.round(vz)));
      const i = map.idx(cx, cy);
      const t = map.terrain[i];
      let h = 0;
      if (t === WATER) {
        h = -0.45;
        tmp.copy(cShallow).multiplyScalar(0.85);
      } else if (t === MOUNTAIN) {
        const n = hash01(cx, cy, 41);
        h = 0.9 + n * 2.1;
        tmp.copy(cRock).lerp(cCap, n > 0.65 ? (n - 0.65) * 2.4 : 0);
      } else {
        const nearWater =
          (cx > 0 && map.terrain[map.idx(cx - 1, cy)] === WATER) ||
          (cx < W - 1 && map.terrain[map.idx(cx + 1, cy)] === WATER) ||
          (cy > 0 && map.terrain[map.idx(cx, cy - 1)] === WATER) ||
          (cy < H - 1 && map.terrain[map.idx(cx, cy + 1)] === WATER);
        const n = hash01(cx, cy, 11);
        h = (n - 0.5) * 0.14;
        if (nearWater) tmp.copy(cSand);
        else tmp.copy(cLush).lerp(cDry, n);
      }
      pos.setY(idx, h);
      colors[idx * 3] = tmp.r;
      colors[idx * 3 + 1] = tmp.g;
      colors[idx * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
      flatShading: true,
    });
    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.terrainGroup.add(terrainMesh);

    // Translucent water sheet
    const waterGeo = new THREE.PlaneGeometry(W - 0.4, H - 0.4);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: cShallow,
      roughness: 0.25,
      metalness: 0.12,
      transparent: true,
      opacity: 0.78,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.y = -0.16;
    waterMesh.receiveShadow = true;
    this.terrainGroup.add(waterMesh);
  }

  _buildSkyIslandUnderside(W, H) {
    // Tapered floating sky-island underside (inverted multi-faceted crag)
    const radius = Math.max(W, H) * 0.72;
    const skirtGeo = new THREE.CylinderGeometry(radius, radius * 0.18, 20, 12, 3, false);
    const pos = skirtGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < 8) {
        const j = (hash01(i, 5, 31) - 0.5) * 3.5;
        pos.setX(i, pos.getX(i) + j);
        pos.setZ(i, pos.getZ(i) - j);
      }
    }
    skirtGeo.computeVertexNormals();
    const skirtMat = new THREE.MeshStandardMaterial({
      color: 0x746250,
      roughness: 0.96,
      metalness: 0.0,
      flatShading: true,
    });
    const skirt = new THREE.Mesh(skirtGeo, skirtMat);
    skirt.position.y = -10.5;
    this.terrainGroup.add(skirt);
  }

  _buildRoadOverlay(world) {
    const map = world.map;
    this.roadCanvas = document.createElement('canvas');
    this.roadCanvas.width = map.width * 4;
    this.roadCanvas.height = map.height * 4;
    this.roadTex = new THREE.CanvasTexture(this.roadCanvas);
    this.roadTex.magFilter = THREE.LinearFilter;
    const roadGeo = new THREE.PlaneGeometry(map.width, map.height);
    roadGeo.rotateX(-Math.PI / 2);
    const roadMat = new THREE.MeshBasicMaterial({
      map: this.roadTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.position.y = 0.09;
    this.terrainGroup.add(roadMesh);
    this.roadAge = 999;
  }

  _syncRoads() {
    if (!this.world || !this.roadCanvas) return;
    const map = this.world.map;
    const wear = this.world.wear;
    if (!wear) return;
    const ctx = this.roadCanvas.getContext('2d');
    const S = 4;
    ctx.clearRect(0, 0, this.roadCanvas.width, this.roadCanvas.height);
    const paved = hasTech(this.world, this.world.viewer || 1, 'roads');
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const w = wear.at ? wear.at(x, y) : 0;
        if (w < 60) continue;
        const t = Math.min(1, (w - 60) / 540);
        ctx.fillStyle = paved
          ? `rgba(176,170,158,${0.35 + t * 0.55})`
          : `rgba(212,182,126,${0.32 + t * 0.55})`;
        ctx.beginPath();
        ctx.arc((x + 0.5) * S, (y + 0.5) * S, S * (0.42 + t * 0.2), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.roadTex.needsUpdate = true;
  }

  _buildNaturePools(map) {
    const cap = Math.max(256, Math.floor(map.width * map.height * 0.35));
    // Broadleaf trees (rounded crown)
    const crownGeo = new THREE.DodecahedronGeometry(0.45, 1);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x5c8542, roughness: 0.9, flatShading: true });
    this.treeMesh = new THREE.InstancedMesh(crownGeo, crownMat, cap);
    this.treeMesh.castShadow = true;
    this.treeMesh.receiveShadow = true;

    // Trunks for broadleaf + pines
    const trunkGeo = new THREE.CylinderGeometry(0.08, 0.11, 0.48, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.95 });
    this.trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, cap);
    this.trunkMesh.castShadow = true;

    // Pines (soft cone)
    const pineGeo = new THREE.ConeGeometry(0.4, 1.05, 7);
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x3e6b3a, roughness: 0.9, flatShading: true });
    this.pineMesh = new THREE.InstancedMesh(pineGeo, pineMat, cap);
    this.pineMesh.castShadow = true;

    // Rocks
    const rockGeo = new THREE.DodecahedronGeometry(0.38, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x8d867a, roughness: 0.95, flatShading: true });
    this.rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, Math.floor(cap * 0.5));
    this.rockMesh.castShadow = true;

    // Crops / plants
    const plantGeo = new THREE.DodecahedronGeometry(0.22, 0);
    const plantMat = new THREE.MeshStandardMaterial({ color: 0xd9a83c, roughness: 0.85, flatShading: true });
    this.plantMesh = new THREE.InstancedMesh(plantGeo, plantMat, Math.floor(cap * 0.5));

    this.natureGroup.add(this.trunkMesh, this.treeMesh, this.pineMesh, this.rockMesh, this.plantMesh);
  }

  _syncNature() {
    if (!this.world || !this.treeMesh) return;
    const map = this.world.map;
    const dummy = new THREE.Object3D();
    let tIdx = 0, pIdx = 0, trIdx = 0, rIdx = 0, plIdx = 0;

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const i = map.idx(x, y);
        const tree = map.trees[i];
        if (tree > 0 && trIdx < this.trunkMesh.instanceMatrix.count) {
          const baseH = this._terrainHeight(x, y);
          const scale = tree >= SAPLING_TICKS ? 1 : 0.45 + 0.55 * (tree / SAPLING_TICKS);
          const isPine = hash01(x, y, 77) > 0.55;
          dummy.position.set(x - map.width * 0.5 + 0.5, baseH + 0.22 * scale, y - map.height * 0.5 + 0.5);
          dummy.scale.setScalar(scale);
          dummy.rotation.set(0, hash01(x, y, 3) * Math.PI * 2, 0);
          dummy.updateMatrix();
          this.trunkMesh.setMatrixAt(trIdx++, dummy.matrix);

          if (isPine && pIdx < this.pineMesh.instanceMatrix.count) {
            dummy.position.y = baseH + 0.72 * scale;
            dummy.updateMatrix();
            this.pineMesh.setMatrixAt(pIdx++, dummy.matrix);
          } else if (tIdx < this.treeMesh.instanceMatrix.count) {
            dummy.position.y = baseH + 0.62 * scale;
            dummy.scale.set(scale * 1.05, scale * 0.92, scale * 1.05);
            dummy.updateMatrix();
            this.treeMesh.setMatrixAt(tIdx++, dummy.matrix);
          }
        }
        if (map.rocks[i] > 0 && rIdx < this.rockMesh.instanceMatrix.count) {
          const baseH = this._terrainHeight(x, y);
          dummy.position.set(x - map.width * 0.5 + 0.5, baseH + 0.16, y - map.height * 0.5 + 0.5);
          dummy.scale.set(1.0, 0.72, 0.95);
          dummy.rotation.set(0.2, hash01(x, y, 9) * Math.PI, 0);
          dummy.updateMatrix();
          this.rockMesh.setMatrixAt(rIdx++, dummy.matrix);
        }
        if ((map.plants[i] > 0 || map.fields[i] > 0) && plIdx < this.plantMesh.instanceMatrix.count) {
          const baseH = this._terrainHeight(x, y);
          dummy.position.set(x - map.width * 0.5 + 0.5, baseH + 0.12, y - map.height * 0.5 + 0.5);
          dummy.scale.set(1.1, 0.65, 1.1);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          this.plantMesh.setMatrixAt(plIdx++, dummy.matrix);
        }
      }
    }
    this.trunkMesh.count = trIdx;
    this.treeMesh.count = tIdx;
    this.pineMesh.count = pIdx;
    this.rockMesh.count = rIdx;
    this.plantMesh.count = plIdx;
    this.trunkMesh.instanceMatrix.needsUpdate = true;
    this.treeMesh.instanceMatrix.needsUpdate = true;
    this.pineMesh.instanceMatrix.needsUpdate = true;
    this.rockMesh.instanceMatrix.needsUpdate = true;
    this.plantMesh.instanceMatrix.needsUpdate = true;
  }

  _buildBuildingMesh(b) {
    const st = styleOf(b.typeId);
    const group = new THREE.Group();
    const w = Math.max(0.75, (st.hw / 30) * 1.35);
    const h = Math.max(0.55, (st.h / 26) * 0.95);
    const roofH = Math.max(0.35, (st.roof / 22) * 0.78);

    // Stone plinth
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x877e71, roughness: 0.95, flatShading: true });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w * 1.08, 0.14, w * 1.08), plinthMat);
    plinth.position.y = 0.07;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    if (!b.constructed) {
      // Timber scaffolding frame under construction
      const beamMat = new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.9 });
      const prog = Math.max(0.15, b.buildProgress || 0.2);
      const frameH = h * prog;
      for (const sx of [-0.45, 0.45]) {
        for (const sz of [-0.45, 0.45]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, frameH, 0.08), beamMat);
          post.position.set(sx * w, 0.14 + frameH * 0.5, sz * w);
          group.add(post);
        }
      }
      group.userData = { buildingId: b.id, built: false };
      return group;
    }

    // Main wall body
    const wallColor = colorArr(st.wall);
    const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.88, flatShading: true });
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.92), wallMat);
    body.position.y = 0.14 + h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Half-timbered brown beams for plaster cottages
    if (st.tex === 'plaster') {
      const beamMat = new THREE.MeshStandardMaterial({ color: 0x4f3524, roughness: 0.92 });
      const bw = 0.065;
      for (const sx of [-0.5, 0.5]) {
        for (const sz of [-0.46, 0.46]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(bw, h + 0.02, bw), beamMat);
          post.position.set(sx * w, 0.14 + h * 0.5, sz * w);
          group.add(post);
        }
      }
      const midBeam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, bw, w * 0.92 + 0.04), beamMat);
      midBeam.position.y = 0.14 + h * 0.55;
      group.add(midBeam);
    }

    // Warm glowing windows + wooden door
    const winMat = new THREE.MeshStandardMaterial({
      color: 0xffd27d,
      emissive: 0xffb347,
      emissiveIntensity: MOODS[this.moodIndex].windowGlow,
      roughness: 0.4,
    });
    this.windowMats.push(winMat);
    for (const sx of [-0.24, 0.24]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.16, h * 0.22, 0.04), winMat);
      win.position.set(sx * w, 0.14 + h * 0.68, w * 0.46 + 0.01);
      group.add(win);
    }
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x5c3c26, roughness: 0.9 });
    const door = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, h * 0.38, 0.04), doorMat);
    door.position.set(0, 0.14 + h * 0.19, w * 0.46 + 0.01);
    group.add(door);

    // Roof
    const roofColor = colorArr(st.roofCol);
    const roofMat = new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.82, flatShading: true });
    if (b.typeId === 'mage_hut' || b.typeId === 'mill' || b.typeId === 'monument') {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(w * 0.68, roofH * 1.2, 8), roofMat);
      cone.position.y = 0.14 + h + roofH * 0.6;
      cone.castShadow = true;
      group.add(cone);
    } else if (roofH > 0.1 && st.roof > 0) {
      const roof = new THREE.Mesh(makeGableRoofGeo(w * 1.14, w * 1.04, roofH), roofMat);
      roof.position.y = 0.14 + h;
      roof.castShadow = true;
      group.add(roof);
    }

    // Chimney
    if (st.roof > 0 && b.typeId !== 'monument') {
      const chim = new THREE.Mesh(new THREE.BoxGeometry(0.14, roofH * 0.75, 0.14), plinthMat);
      chim.position.set(w * 0.28, 0.14 + h + roofH * 0.65, -w * 0.18);
      group.add(chim);
    }

    // Windmill sails
    if (b.typeId === 'mill') {
      const hub = new THREE.Group();
      hub.position.set(0, 0.14 + h * 0.75, w * 0.5);
      const sailMat = new THREE.MeshStandardMaterial({ color: 0xf5ebd6, roughness: 0.85, side: THREE.DoubleSide });
      for (let k = 0; k < 4; k++) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 0.03), sailMat);
        arm.position.y = 0.45;
        const pivot = new THREE.Group();
        pivot.rotation.z = (k * Math.PI) / 2;
        pivot.add(arm);
        hub.add(pivot);
      }
      group.add(hub);
      this.windmills.push(hub);
    }

    // Team flag banner
    const flagColor = PLAYER_COLORS[b.player] || 0xd93829;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.65, 5), plinthMat);
    pole.position.set(-w * 0.42, 0.14 + h + 0.3, w * 0.42);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.02), new THREE.MeshStandardMaterial({ color: flagColor, roughness: 0.7 }));
    flag.position.set(-w * 0.42 + 0.14, 0.14 + h + 0.52, w * 0.42);
    group.add(pole, flag);

    group.userData = { buildingId: b.id, built: true };
    return group;
  }

  _syncBuildings() {
    if (!this.world) return;
    const activeIds = new Set();
    for (const b of this.world.buildings) {
      if (!b || b.demolished) continue;
      activeIds.add(b.id);
      const existing = this.buildingMeshes.get(b.id);
      if (!existing || existing.userData.built !== !!b.constructed) {
        if (existing) this.buildingsGroup.remove(existing);
        const mesh = this._buildBuildingMesh(b);
        const baseH = this._terrainHeight(b.x, b.y);
        mesh.position.copy(this._cellTo3D(b.x, b.y, baseH));
        this.buildingsGroup.add(mesh);
        this.buildingMeshes.set(b.id, mesh);
      }
    }
    for (const [id, mesh] of this.buildingMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.buildingsGroup.remove(mesh);
        this.buildingMeshes.delete(id);
      }
    }
  }

  _syncSettlers(alpha) {
    if (!this.world) return;
    const settlers = this.world.settlers;
    const bodyGeo = this._settlerBodyGeo || (this._settlerBodyGeo = new THREE.CapsuleGeometry(0.11, 0.18, 4, 6));
    const headGeo = this._settlerHeadGeo || (this._settlerHeadGeo = new THREE.SphereGeometry(0.09, 6, 6));
    const headMat = this._settlerHeadMat || (this._settlerHeadMat = new THREE.MeshStandardMaterial({ color: 0xf4cfb0, roughness: 0.8 }));

    let idx = 0;
    for (const st of settlers) {
      if (!st || st.dead) continue;
      let g = this.settlerMeshes[idx];
      if (!g) {
        const col = ROLE_COLORS[st.role] ? colorArr(ROLE_COLORS[st.role]) : new THREE.Color(PLAYER_COLORS[st.player] || 0xd93829);
        const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.85 });
        g = new THREE.Group();
        const body = new THREE.Mesh(bodyGeo, mat);
        body.position.y = 0.2;
        body.castShadow = true;
        const head = new THREE.Mesh(headGeo, headMat);
        head.position.y = 0.42;
        g.add(body, head);
        this.unitsGroup.add(g);
        this.settlerMeshes[idx] = g;
      }
      const x = st.px !== undefined ? st.px + (st.x - st.px) * alpha : st.x;
      const y = st.py !== undefined ? st.py + (st.y - st.py) * alpha : st.y;
      const h = this._terrainHeight(x, y);
      g.visible = true;
      g.position.copy(this._cellTo3D(x, y, h));
      idx++;
    }
    for (let i = idx; i < this.settlerMeshes.length; i++) {
      this.settlerMeshes[i].visible = false;
    }
  }

  frame(alpha, time, ui) {
    if (!this.active || !this.world) return;
    this._syncSize();

    // Sync buildings, roads, nature, settlers
    this._syncBuildings();
    this._syncSettlers(alpha);
    if (++this.roadAge >= 45) { this.roadAge = 0; this._syncRoads(); }
    if (++this.natureAge >= 60) { this.natureAge = 0; this._syncNature(); }

    // Animate windmills, clouds, floating islets
    for (const hub of this.windmills) hub.rotation.z = time * 1.4;
    for (const c of this.clouds) {
      const a = c.angle + time * 0.008 * c.speed;
      c.group.position.set(Math.cos(a) * c.dist, c.y + Math.sin(time * 0.4 + c.angle) * 0.45, Math.sin(a) * c.dist);
    }
    for (const isl of this.islets) {
      isl.group.position.y = isl.baseY + Math.sin(time * 0.45 + isl.phase) * 0.7;
    }

    // Selection & hover rings
    const sel = ui && ui.selectedId >= 0 ? this.world.buildings[ui.selectedId] : null;
    if (sel && !sel.demolished) {
      this.selectionRing.visible = true;
      this.selectionRing.position.copy(this._cellTo3D(sel.x, sel.y, this._terrainHeight(sel.x, sel.y) + 0.14));
      this.selectionRing.scale.setScalar(1 + Math.sin(time * 4) * 0.06);
    } else {
      this.selectionRing.visible = false;
    }
    if (ui && ui.hoverCell) {
      const hx = ui.hoverCell.x;
      const hy = ui.hoverCell.y;
      this.hoverRing.visible = true;
      this.hoverRing.position.copy(this._cellTo3D(hx, hy, this._terrainHeight(hx, hy) + 0.12));
    } else {
      this.hoverRing.visible = false;
    }

    // Smooth azimuth & camera orbit around cam target
    this.azimuth += (this.targetAzimuth - this.azimuth) * 0.18;
    const cell = toCellF(this.cam.x, this.cam.y);
    const target = this._cellTo3D(cell.x, cell.y, 0);
    const dist = 28 / Math.max(0.45, Math.min(2.6, this.cam.zoom));
    const elev = dist * 0.72;
    this.threeCam.position.set(
      target.x + Math.cos(this.azimuth) * dist,
      elev,
      target.z + Math.sin(this.azimuth) * dist
    );
    this.threeCam.lookAt(target);

    this.sunLight.target.position.copy(target);
    this.sunLight.position.set(
      target.x + MOODS[this.moodIndex].sunPos[0],
      MOODS[this.moodIndex].sunPos[1],
      target.z + MOODS[this.moodIndex].sunPos[2]
    );

    this.renderer.render(this.scene, this.threeCam);
    if (this.minimap) this.minimap.draw(this.canvas, ui, time);
  }

  turn(by) {
    if (!this.world) return viewTurn();
    const next = setView(viewTurn() + by, this.world.map.width, this.world.map.height);
    this.targetAzimuth = Math.PI * 0.25 + viewTurn() * Math.PI * 0.5;
    return next;
  }

  centerOnCell(x, y) {
    const p = toWorld(x, y);
    this.cam.centerOn(p.x, p.y);
  }

  cellToScreen(x, y) {
    if (!this.world) return [0, 0];
    const v = this._cellTo3D(x, y, this._terrainHeight(x, y));
    v.project(this.threeCam);
    const r = this.canvas.getBoundingClientRect();
    return [(v.x * 0.5 + 0.5) * r.width + r.left, (-v.y * 0.5 + 0.5) * r.height + r.top];
  }

  petNearScreen() { return null; }
  settlerNearScreen() { return null; }

  _syncSize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    if (this._w !== w || this._h !== h) {
      this._w = w;
      this._h = h;
      this.renderer.setSize(w, h, false);
      this.threeCam.aspect = w / h;
      this.threeCam.updateProjectionMatrix();
    }
  }

  _pickCell(sx, sy) {
    if (!this.world) return null;
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((sx - r.left) / r.width) * 2 - 1, -((sy - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.threeCam);

    // Check building meshes first so tall roofs select the building underneath
    const hits = this.raycaster.intersectObjects(this.buildingsGroup.children, true);
    if (hits.length) {
      let obj = hits[0].object;
      while (obj && obj.userData.buildingId === undefined) obj = obj.parent;
      if (obj && obj.userData.buildingId !== undefined) {
        const b = this.world.buildings[obj.userData.buildingId];
        if (b) return { x: b.x, y: b.y };
      }
    }

    const pt = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, pt)) {
      const map = this.world.map;
      const cx = Math.round(pt.x + map.width * 0.5 - 0.5);
      const cy = Math.round(pt.z + map.height * 0.5 - 0.5);
      if (map.inBounds(cx, cy)) return { x: cx, y: cy };
    }
    return null;
  }

  _bindInput() {
    let drag = null;
    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, y: e.clientY, moved: false };
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (drag) {
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) > 8) drag.moved = true;
        if (drag.moved) {
          this.cam.pan(-dx, -dy);
          drag.x = e.clientX;
          drag.y = e.clientY;
        }
      } else if (this.onHover) {
        const c = this._pickCell(e.clientX, e.clientY);
        this.onHover(c ? c.x : -1, c ? c.y : -1);
      }
    });
    this.canvas.addEventListener('pointerup', (e) => {
      if (drag && !drag.moved && this.onTap) {
        const c = this._pickCell(e.clientX, e.clientY);
        if (c) this.onTap(c.x, c.y);
      }
      drag = null;
    });
    this.canvas.addEventListener('pointercancel', () => { drag = null; });
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.cam.zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12);
    }, { passive: false });
  }
}
