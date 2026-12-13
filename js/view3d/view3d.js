// The 3D view: builds a Three.js scene from the simulation and keeps it in sync.
// Like the 2D renderer, it only reads the simulation and never changes it.
//
// Controls: drag to pan, pinch to zoom, twist two fingers to turn (or use the
// turn buttons), tap to select/build. Mouse: drag to pan, right-drag to turn,
// wheel to zoom.
import { THREE, col, hash01 } from './util.js';
import { Terrain, WATER_LEVEL } from './terrain.js';
import * as M from './models.js';
import { S } from '../sim/settler.js';
import { BUILDINGS } from '../data.js';

const SKY = col(0.62, 0.78, 0.9);
const SUN_DIR = new THREE.Vector3(-0.45, 0.8, 0.4).normalize();
const FOV = 32;
const MIN_DIST = 5;
const MAX_DIST = 42;
const TAP_SLOP = 12;
const TAP_MS = 450;

export class View3D {
  constructor(canvas, { onTap, onHover }) {
    this.kind = '3d';
    this.canvas = canvas;
    this.onTap = onTap;
    this.onHover = onHover;
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer = r;

    this.scene = new THREE.Scene();
    this.scene.background = SKY;
    this.scene.fog = new THREE.Fog(SKY, 30, 80);
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400);

    this.scene.add(new THREE.HemisphereLight(col(0.78, 0.88, 1.0), col(0.42, 0.45, 0.3), 1.35));
    const sun = new THREE.DirectionalLight(col(1.0, 0.95, 0.84), 2.7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun, sun.target);
    this.sun = sun;
    this.shadowExtent = 0;

    this.target = new THREE.Vector3();
    this.az = Math.PI / 4;
    this.azGoal = this.az;
    this.el = 0.92;
    this.dist = 15;
    this.raycaster = new THREE.Raycaster();
    this.pointers = new Map();
    this.tap = null;
    this.pinch = null;
    this.mouse = null;
    this.worldGroup = null;
    this._bind();
  }

  // --- World setup --------------------------------------------------------------------
  setWorld(world) {
    if (this.worldGroup) {
      this.scene.remove(this.worldGroup);
      this.worldGroup.traverse((o) => { if (o.geometry && o.isMesh && !o.isInstancedMesh) o.geometry.dispose?.(); });
    }
    this.world = world;
    const W = world.map.width;
    const H = world.map.height;
    const g = new THREE.Group();
    this.worldGroup = g;
    this.scene.add(g);
    this.terrain = new Terrain(world.map, world.seed);
    g.add(this.terrain.mesh, this.terrain.water);

    const inst = (geo, cap) => {
      const m = new THREE.InstancedMesh(geo, M.MAT, cap);
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      g.add(m);
      return m;
    };
    this.pines = inst(M.pineGeometry(), W * H * 3);
    this.leafy = inst(M.leafyGeometry(), W * H * 3);
    this.rocks = inst(M.rockGeometry(), W * H * 4);
    this.posts = inst(M.postGeometry(), W * H * 2);
    this.posts.receiveShadow = false;
    this.tufts = inst(M.tuftGeometry(), W * H * 4);
    this.flowers = inst(M.flowerGeometry(), W * H);
    this.tufts.castShadow = false;
    this.flowers.castShadow = false;
    this.decorVersion = -1;
    this.natureVersion = -1;
    this.territoryVersion = -1;

    this.buildings = new Map();
    this.settlers = new Map();
    this.ghosts = {};

    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.58, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.9, depthTest: false }));
    this.ring.renderOrder = 5;
    this.cursor = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.72, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false }));
    this.cursor.renderOrder = 5;
    this.door = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x66ff66, transparent: true, opacity: 0.3, depthTest: false }));
    this.door.renderOrder = 5;
    this.radius = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 72).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthTest: false }));
    this.radius.renderOrder = 4;
    g.add(this.ring, this.cursor, this.door, this.radius);

    const hq = world.hq();
    this.target.set(hq.x + 0.5, 0, hq.y + 0.5);
    this.target.y = this._groundY(this.target.x, this.target.z);
  }

  // --- Per-frame update ---------------------------------------------------------------
  frame(alpha, time, ui) {
    const w = this.world;
    this._resize();
    if (w.map.version !== this.natureVersion) this._syncNature();
    if (w.territory.version !== this.territoryVersion) this._syncBorder();
    if (w.buildingsVersion !== this.decorVersion) this._syncDecor();
    this._syncBuildings(time, ui);
    this._syncSettlers(alpha, time);
    this._syncCursor(ui);
    this.terrain.waterUniforms.uTime.value = time;
    if (this.mouse) {
      this.onHover(this.pick(this.mouse.x, this.mouse.y));
      this.mouse = null;
    }
    this._updateCamera();
    this.renderer.render(this.scene, this.camera);
  }

  _syncNature() {
    const { map } = this.world;
    const W = map.width;
    const t = this.terrain;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const c = new THREE.Color();
    let np = 0;
    let nl = 0;
    let nr = 0;
    for (let i = 0; i < map.trees.length; i++) {
      const x = i % W;
      const y = (i / W) | 0;
      if (map.trees[i] > 0) {
        // A forest cell holds a small cluster of trees; it thins out as logs are cut.
        const spots = [[-0.22, -0.2], [0.2, -0.12], [-0.05, 0.2], [0.24, 0.24]];
        const n = map.trees[i] >= 2 ? 2 + (hash01(x, y, 9) < 0.5 ? 1 : 0) : 1;
        for (let k = 0; k < n; k++) {
          const sp = spots[(k + Math.floor(hash01(x, y, 1) * 4)) % 4];
          p.set(x + 0.5 + sp[0] + (hash01(x, y, k + 2) - 0.5) * 0.14, 0, y + 0.5 + sp[1] + (hash01(x, y, k + 12) - 0.5) * 0.14);
          p.y = t.heightAt(p.x, p.z) - 0.02;
          const sc = 0.95 + hash01(x, y, k + 3) * 0.45;
          q.setFromEuler(e.set(0, hash01(x, y, k + 6) * Math.PI * 2, 0));
          m.compose(p, q, s.set(sc, sc * (0.9 + hash01(x, y, k + 7) * 0.3), sc));
          c.setScalar(0.82 + hash01(x, y, k + 8) * 0.36);
          if (hash01(x, y, k + 40) < 0.55) {
            this.pines.setMatrixAt(np, m);
            this.pines.setColorAt(np++, c);
          } else {
            this.leafy.setMatrixAt(nl, m);
            this.leafy.setColorAt(nl++, c);
          }
        }
      } else if (map.rocks[i] > 0) {
        const offsets = [[-0.16, -0.05], [0.14, 0.06], [-0.02, 0.18], [0.05, -0.17]];
        for (let k = 0; k < Math.min(map.rocks[i], 4); k++) {
          p.set(x + 0.5 + offsets[k][0], 0, y + 0.5 + offsets[k][1]);
          p.y = t.heightAt(p.x, p.z);
          const sc = 0.9 + hash01(x, y, k + 10) * 0.8;
          q.setFromEuler(e.set(hash01(x, y, k) * 0.5, hash01(x, y, k + 20) * 6.3, 0));
          m.compose(p, q, s.set(sc, sc * 0.9, sc));
          this.rocks.setMatrixAt(nr, m);
          this.rocks.setColorAt(nr++, c.setScalar(0.85 + hash01(x, y, k + 30) * 0.3));
        }
      }
    }
    for (const [mesh, n] of [[this.pines, np], [this.leafy, nl], [this.rocks, nr]]) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.natureVersion = map.version;
  }

  /** Grass tufts and wildflowers on open meadow (cleared where buildings stand). */
  _syncDecor() {
    const { map, occupancy } = this.world;
    const W = map.width;
    const t = this.terrain;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const c = new THREE.Color();
    const petals = [col(1, 0.95, 0.4), col(1, 1, 1), col(0.78, 0.55, 0.95), col(1, 0.55, 0.5)];
    let nt = 0;
    let nf = 0;
    for (let i = 0; i < map.terrain.length; i++) {
      const x = i % W;
      const y = (i / W) | 0;
      if (!map.isClear(i) || occupancy.has(i)) continue;
      const tufts = Math.floor(hash01(x, y, 50) * 4);
      for (let k = 0; k < tufts; k++) {
        p.set(x + 0.1 + hash01(x, y, 51 + k) * 0.8, 0, y + 0.1 + hash01(x, y, 61 + k) * 0.8);
        p.y = t.heightAt(p.x, p.z);
        if (p.y < WATER_LEVEL + 0.08 || t.vmw[Math.round(p.z * 3) * t.N + Math.round(p.x * 3)] > 0.3) continue;
        const sc = 0.8 + hash01(x, y, 71 + k) * 0.9;
        q.setFromEuler(e.set(0, hash01(x, y, 81 + k) * 6.3, 0));
        m.compose(p, q, s.set(sc, sc, sc));
        this.tufts.setMatrixAt(nt, m);
        this.tufts.setColorAt(nt++, c.setScalar(0.85 + hash01(x, y, 91 + k) * 0.3));
      }
      if (hash01(x, y, 99) < 0.22) {
        p.set(x + 0.2 + hash01(x, y, 101) * 0.6, 0, y + 0.2 + hash01(x, y, 102) * 0.6);
        p.y = t.heightAt(p.x, p.z);
        if (p.y < WATER_LEVEL + 0.08) continue;
        m.compose(p, q.identity(), s.setScalar(1 + hash01(x, y, 103)));
        this.flowers.setMatrixAt(nf, m);
        this.flowers.setColorAt(nf++, petals[Math.floor(hash01(x, y, 104) * petals.length)]);
      }
    }
    for (const [mesh, n] of [[this.tufts, nt], [this.flowers, nf]]) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.decorVersion = this.world.buildingsVersion;
  }

  _syncBorder() {
    const terr = this.world.territory;
    const W = terr.width;
    const H = terr.height;
    const m = new THREE.Matrix4();
    let n = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const who = terr.ownerAt(x, y);
        if (!who) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (terr.ownerAt(x + dx, y + dy) === who) continue;
          for (const off of [-0.25, 0.25]) {
            const px = x + 0.5 + dx * 0.47 + (dy !== 0 ? off : 0);
            const pz = y + 0.5 + dy * 0.47 + (dx !== 0 ? off : 0);
            const py = this.terrain.heightAt(px, pz);
            if (py < WATER_LEVEL - 0.05) continue;
            m.makeTranslation(px, py, pz);
            this.posts.setMatrixAt(n++, m);
          }
        }
      }
    }
    this.posts.count = n;
    this.posts.instanceMatrix.needsUpdate = true;
    this.territoryVersion = terr.version;
  }

  _syncBuildings(time, ui) {
    for (const b of this.world.buildings) {
      const state = b.constructed ? 'built' : 'site';
      let e = this.buildings.get(b.id);
      if (!e || e.state !== state) {
        if (e) this.worldGroup.remove(e.model.group);
        const model = b.constructed ? M.buildingModel(b.typeId) : M.siteModel(b.typeId);
        model.group.position.set(b.x + 0.5, this._groundY(b.x + 0.5, b.y + 0.5), b.y + 0.5);
        this.worldGroup.add(model.group);
        e = { state, model, pileKey: null, pile: null };
        this.buildings.set(b.id, e);
      }
      const md = e.model;
      if (!b.constructed) {
        const f = b.constructionFraction();
        md.walls.visible = f > 0.03;
        md.walls.scale.y = Math.max(0.02, f);
      } else {
        if (md.saw && b.workTimer > 0) md.saw.rotation.z = time * 14;
        if (md.flag) {
          md.flag.group.visible = b.typeId !== 'guard_tower' || b.claimed;
          md.flag.wave(time + b.id);
        }
        if (md.smoke) {
          const on = b.isStorage || (b.workerInside && (b.kind !== 'convert' || b.workTimer > 0));
          md.smoke.update(time + b.id * 0.37, on);
        }
      }
      const goods = b.constructed ? (b.isStorage ? {} : b.stockOut) : b.delivered;
      const key = JSON.stringify(goods);
      if (key !== e.pileKey) {
        if (e.pile) md.group.remove(e.pile);
        e.pile = M.pile(Object.entries(goods).filter(([, n]) => n > 0));
        e.pile.position.set(b.constructed ? -0.12 : -0.42, 0.02, b.constructed ? 0.5 : 0.3);
        md.group.add(e.pile);
        e.pileKey = key;
      }
    }
    const sel = ui.selectedId >= 0 ? this.world.buildings[ui.selectedId] : null;
    this.ring.visible = !!sel;
    if (sel) this.ring.position.set(sel.x + 0.5, this._groundY(sel.x + 0.5, sel.y + 0.5) + 0.03, sel.y + 0.5);
  }

  _syncSettlers(alpha, time) {
    const W = this.world.map.width;
    for (const s of this.world.settlers) {
      let e = this.settlers.get(s.id);
      if (!e) {
        e = M.settlerModel();
        e.heading = 0;
        this.worldGroup.add(e.group);
        this.settlers.set(s.id, e);
      }
      e.group.visible = s.state !== S.INSIDE;
      if (!e.group.visible) continue;
      const [vx, vy] = s.visual(alpha, W);
      const ox = (((s.id * 7) % 9) - 4) * 0.035;
      const oz = (((s.id * 5) % 7) - 3) * 0.035;
      const px = vx + 0.5 + ox;
      const pz = vy + 0.5 + oz;
      e.group.position.set(px, this.terrain.heightAt(px, pz), pz);
      if (s.fromCell !== s.toCell) {
        const dx = (s.toCell % W) - (s.fromCell % W);
        const dz = ((s.toCell / W) | 0) - ((s.fromCell / W) | 0);
        e.heading = Math.atan2(dx, dz);
      }
      let d = e.heading - e.group.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      e.group.rotation.y += d * 0.25;
      e.setRole(s.role);
      e.setCarry(s.carrying);
      e.animate(time, s.isMoving(), s.state === S.WORKING, s.id * 1.7);
    }
  }

  _syncCursor(ui) {
    const c = ui.hoverCell;
    const map = this.world.map;
    const show = !!c && map.inBounds(c.x, c.y);
    this.cursor.visible = show;
    this.door.visible = show && !!ui.buildMode;
    this.radius.visible = false;
    for (const k in this.ghosts) this.ghosts[k].visible = false;
    if (!show) return;
    const cx = c.x + 0.5;
    const cz = c.y + 0.5;
    const y = this._groundY(cx, cz);
    this.cursor.position.set(cx, y + 0.03, cz);
    if (!ui.buildMode) {
      this.cursor.material.color.set(0xffffff);
      return;
    }
    const ok = this.world.canPlace(ui.buildMode, c.x, c.y) === '';
    const color = ok ? 0x66ff66 : 0xff5a4d;
    this.cursor.material.color.set(color);
    this.door.material.color.set(color);
    this.door.position.set(cx + 1, this._groundY(cx + 1, cz + 1) + 0.03, cz + 1);
    let ghost = this.ghosts[ui.buildMode];
    if (!ghost) {
      ghost = M.ghostModel(ui.buildMode);
      ghost.renderOrder = 3;
      this.ghosts[ui.buildMode] = ghost;
      this.worldGroup.add(ghost);
    }
    ghost.visible = true;
    ghost.material.color.set(color);
    ghost.position.set(cx, y, cz);
    const r = BUILDINGS[ui.buildMode].radius || 0;
    if (r > 0) {
      this.radius.visible = true;
      this.radius.scale.setScalar(r);
      this.radius.position.set(cx, y + 0.05, cz);
    }
  }

  _groundY(x, z) {
    return Math.max(this.terrain.heightAt(x, z), WATER_LEVEL);
  }

  // --- Camera -----------------------------------------------------------------------------
  _resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const size = this.renderer.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== h) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
  }

  _updateCamera() {
    let d = this.azGoal - this.az;
    if (Math.abs(d) > 1e-4) this.az += d * 0.2;
    const gy = this._groundY(this.target.x, this.target.z);
    this.target.y += (gy - this.target.y) * 0.15;
    const ce = Math.cos(this.el);
    this.camera.position.set(
      this.target.x + Math.sin(this.az) * ce * this.dist,
      this.target.y + Math.sin(this.el) * this.dist,
      this.target.z + Math.cos(this.az) * ce * this.dist,
    );
    this.camera.lookAt(this.target);
    // Keep the sun's shadow area centered on what we're looking at.
    const ext = this.dist * 0.8 + 3;
    if (Math.abs(ext - this.shadowExtent) > this.shadowExtent * 0.1) {
      const sc = this.sun.shadow.camera;
      sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext;
      sc.near = 0.5; sc.far = 80;
      sc.updateProjectionMatrix();
      this.shadowExtent = ext;
    }
    this.sun.target.position.copy(this.target);
    this.sun.position.copy(this.target).addScaledVector(SUN_DIR, 30);
    const near = this.dist * 1.4;
    const far = this.dist * 3.4;
    this.scene.fog.near = near;
    this.scene.fog.far = far;
    this.terrain.waterUniforms.uFogNear.value = near;
    this.terrain.waterUniforms.uFogFar.value = far;
  }

  rotate(dir) {
    this.azGoal += (dir * Math.PI) / 2;
  }

  _pan(dx, dy) {
    const wpp = (2 * this.dist * Math.tan((FOV * Math.PI) / 360)) / this.canvas.clientHeight;
    const ca = Math.cos(this.az);
    const sa = Math.sin(this.az);
    const fy = dy * wpp / Math.sin(this.el);
    this.target.x += -ca * dx * wpp - sa * fy;
    this.target.z += sa * dx * wpp - ca * fy;
    this.target.x = Math.min(this.world.map.width, Math.max(0, this.target.x));
    this.target.z = Math.min(this.world.map.height, Math.max(0, this.target.z));
  }

  _zoom(dist) {
    this.dist = Math.min(MAX_DIST, Math.max(MIN_DIST, dist));
  }

  /** Grid cell under a screen point, or null. */
  pick(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObject(this.terrain.mesh, false)[0];
    if (!hit) return null;
    return { x: Math.floor(hit.point.x), y: Math.floor(hit.point.z) };
  }

  /** Screen position of a cell's center (used by tests). */
  cellToScreen(x, y) {
    this._updateCamera();
    const v = new THREE.Vector3(x + 0.5, this._groundY(x + 0.5, y + 0.5), y + 0.5).project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  }

  centerOnCell(x, y) {
    this.target.set(x + 0.5, this._groundY(x + 0.5, y + 0.5), y + 0.5);
  }

  // --- Input --------------------------------------------------------------------------------
  _bind() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this._down(e));
    c.addEventListener('pointermove', (e) => this._move(e));
    c.addEventListener('pointerup', (e) => this._up(e));
    c.addEventListener('pointercancel', (e) => this._up(e, true));
    c.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.onHover(null); });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.ctrlKey) this._zoom(this.dist * Math.exp(e.deltaY * 0.01));
      else if (e.deltaMode === 0 && (Math.abs(e.deltaX) > 0 || Math.abs(e.deltaY) < 40)) this._pan(-e.deltaX, -e.deltaY);
      else this._zoom(this.dist * (e.deltaY > 0 ? 1.12 : 1 / 1.12));
    }, { passive: false });
  }

  _twoFinger() {
    const [a, b] = [...this.pointers.values()];
    return {
      span: Math.hypot(a.x - b.x, a.y - b.y),
      angle: Math.atan2(b.y - a.y, b.x - a.x),
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
    };
  }

  _down(e) {
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });
    if (this.pointers.size === 1) {
      this.tap = { x: e.clientX, y: e.clientY, time: performance.now(), cancelled: e.button === 2, moved: false, rotate: e.button === 2 };
    } else if (this.pointers.size === 2) {
      const f = this._twoFinger();
      this.pinch = { ...f, dist: this.dist, az: this.azGoal };
      if (this.tap) this.tap.cancelled = true;
    }
  }

  _move(e) {
    if (e.pointerType === 'mouse' && this.pointers.size === 0) {
      this.mouse = { x: e.clientX, y: e.clientY };
      return;
    }
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;
    this.pointers.set(e.pointerId, { ...prev, x: e.clientX, y: e.clientY });
    if (this.pointers.size >= 2 && this.pinch) {
      const f = this._twoFinger();
      if (this.pinch.span > 0) this._zoom(this.pinch.dist * (this.pinch.span / f.span));
      let da = f.angle - this.pinch.angle;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      this.azGoal = this.pinch.az - da;
      this.az = this.azGoal;
      this._pan(f.cx - this.pinch.cx, f.cy - this.pinch.cy);
      this.pinch.cx = f.cx;
      this.pinch.cy = f.cy;
      return;
    }
    if (!this.tap) return;
    if (!this.tap.moved && Math.hypot(e.clientX - this.tap.x, e.clientY - this.tap.y) > TAP_SLOP) {
      this.tap.moved = true;
      this.tap.cancelled = true;
    }
    if (this.tap.moved) {
      if (this.tap.rotate) {
        this.azGoal -= (e.clientX - prev.x) * 0.01;
        this.az = this.azGoal;
      } else this._pan(e.clientX - prev.x, e.clientY - prev.y);
    }
    if (e.pointerType === 'mouse') this.mouse = { x: e.clientX, y: e.clientY };
  }

  _up(e, cancelled = false) {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    if (this.pointers.size === 0 && this.tap) {
      const t = this.tap;
      this.tap = null;
      if (!cancelled && !t.cancelled && performance.now() - t.time < TAP_MS) {
        const cell = this.pick(e.clientX, e.clientY);
        if (cell) this.onTap(cell);
      }
    }
  }
}
