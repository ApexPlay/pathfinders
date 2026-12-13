// Turns the simulation's flat grid into a 3D landscape: rolling grass,
// sandy shores, rocky snow-capped mountains and animated water.
// Purely visual: the simulation still sees a flat grid of cells.
// Cell (x, y) covers world x..x+1 and z = y..y+1, so its center is (x+0.5, y+0.5).
import { THREE, col, hash01, smooth } from './util.js';
import { GRASS, WATER, MOUNTAIN } from '../sim/map.js';
import { Noise } from '../sim/noise.js';

export const RES = 3;            // terrain vertices per cell along each side
export const WATER_LEVEL = -0.2;

const GRASS_A = col(0.42, 0.64, 0.27);
const GRASS_B = col(0.33, 0.55, 0.21);
const GRASS_C = col(0.55, 0.72, 0.31);
const SAND = col(0.86, 0.79, 0.56);
const WET_SAND = col(0.58, 0.53, 0.38);
const ROCK_A = col(0.52, 0.48, 0.43);
const ROCK_B = col(0.4, 0.37, 0.34);
const SNOW = col(0.93, 0.94, 0.96);
const FOREST_FLOOR = col(0.27, 0.43, 0.18);

export class Terrain {
  constructor(map, seed) {
    this.map = map;
    this.W = map.width;
    this.H = map.height;
    this.N = this.W * RES + 1; // vertices per side
    this.peakNoise = new Noise(seed + 7, 0.22, 3);
    this.grassNoise = new Noise(seed + 11, 0.09, 3);
    this.detailNoise = new Noise(seed + 13, 0.9, 2);
    this._cellHeights();
    this._vertexHeights();
    this.mesh = this._buildMesh();
    this.water = this._buildWater();
  }

  _cellHeights() {
    const { W, H, map } = this;
    this.ch = new Float32Array(W * H);
    this.kind = map.terrain;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const t = map.terrain[i];
        if (t === WATER) this.ch[i] = -1.0;
        else if (t === MOUNTAIN) {
          let n = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (map.inBounds(x + dx, y + dy) && map.terrain[map.idx(x + dx, y + dy)] === MOUNTAIN) n++;
            }
          }
          this.ch[i] = 0.75 + n * 0.12 + Math.max(0, this.peakNoise.get(x, y)) * 1.7;
        } else this.ch[i] = this.grassNoise.get(x, y) * 0.18;
      }
    }
  }

  _cell(x, y) {
    if (x < 0 || y < 0 || x >= this.W || y >= this.H) return { h: -1.2, t: WATER, f: 0 };
    const i = y * this.W + x;
    return { h: this.ch[i], t: this.kind[i], f: this.map.trees[i] > 0 ? 1 : 0 };
  }

  /** Smoothly blends cell heights so each cell is level near its center (where buildings stand). */
  _sample(px, pz) {
    const fx = px - 0.5;
    const fz = pz - 0.5;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = smooth(fx - ix);
    const tz = smooth(fz - iz);
    const c00 = this._cell(ix, iz);
    const c10 = this._cell(ix + 1, iz);
    const c01 = this._cell(ix, iz + 1);
    const c11 = this._cell(ix + 1, iz + 1);
    const w = [(1 - tx) * (1 - tz), tx * (1 - tz), (1 - tx) * tz, tx * tz];
    const cs = [c00, c10, c01, c11];
    let h = 0;
    let mw = 0;
    let ww = 0;
    let fw = 0;
    for (let k = 0; k < 4; k++) {
      h += cs[k].h * w[k];
      fw += cs[k].f * w[k];
      if (cs[k].t === MOUNTAIN) mw += w[k];
      if (cs[k].t === WATER) ww += w[k];
    }
    if (mw > 0) h += this.detailNoise.get(px * 2, pz * 2) * 0.35 * mw;
    return { h, mw, ww, fw };
  }

  _vertexHeights() {
    const N = this.N;
    this.vh = new Float32Array(N * N);
    this.vmw = new Float32Array(N * N);
    this.vww = new Float32Array(N * N);
    this.vfw = new Float32Array(N * N);
    for (let v = 0; v < N; v++) {
      for (let u = 0; u < N; u++) {
        const s = this._sample(u / RES, v / RES);
        const k = v * N + u;
        this.vh[k] = s.h;
        this.vmw[k] = s.mw;
        this.vww[k] = s.ww;
        this.vfw[k] = s.fw;
      }
    }
  }

  /** Ground height at any world point (matches the mesh closely). */
  heightAt(px, pz) {
    const N = this.N;
    const fu = Math.min(N - 1.001, Math.max(0, px * RES));
    const fv = Math.min(N - 1.001, Math.max(0, pz * RES));
    const u = Math.floor(fu);
    const v = Math.floor(fv);
    const a = fu - u;
    const b = fv - v;
    const h = this.vh;
    return (h[v * N + u] * (1 - a) + h[v * N + u + 1] * a) * (1 - b)
      + (h[(v + 1) * N + u] * (1 - a) + h[(v + 1) * N + u + 1] * a) * b;
  }

  _buildMesh() {
    const N = this.N;
    const pos = new Float32Array(N * N * 3);
    const rgb = new Float32Array(N * N * 3);
    const c = new THREE.Color();
    for (let v = 0; v < N; v++) {
      for (let u = 0; u < N; u++) {
        const k = v * N + u;
        const px = u / RES;
        const pz = v / RES;
        const h = this.vh[k];
        pos[k * 3] = px;
        pos[k * 3 + 1] = h;
        pos[k * 3 + 2] = pz;
        const jitter = hash01(u, v, 3) * 0.05 - 0.025;
        const g = this.grassNoise.get(px * 2.5 + 40, pz * 2.5) * 1.6;
        if (g > 0.15) c.copy(GRASS_A).lerp(GRASS_C, Math.min(1, (g - 0.15) * 2.5));
        else c.copy(GRASS_A).lerp(GRASS_B, Math.min(1, (0.15 - g) * 2));
        c.lerp(FOREST_FLOOR, this.vfw[k] * 0.65);
        const mw = this.vmw[k];
        if (mw > 0.3) {
          const rock = ROCK_A.clone().lerp(ROCK_B, hash01(u, v, 5));
          c.lerp(rock, smooth(Math.min(1, (mw - 0.3) / 0.35)));
          if (h > 2.05) c.lerp(SNOW, smooth(Math.min(1, (h - 2.05) / 0.3)));
        }
        if (this.vww[k] > 0.02 && h < WATER_LEVEL + 0.12) {
          c.lerp(SAND, smooth(Math.min(1, (WATER_LEVEL + 0.12 - h) / 0.08)));
          if (h < WATER_LEVEL - 0.05) c.lerp(WET_SAND, smooth(Math.min(1, (WATER_LEVEL - 0.05 - h) / 0.3)));
        }
        rgb[k * 3] = Math.max(0, c.r + jitter * c.r);
        rgb[k * 3 + 1] = Math.max(0, c.g + jitter * c.g);
        rgb[k * 3 + 2] = Math.max(0, c.b + jitter * c.b);
      }
    }
    const idx = [];
    for (let v = 0; v < N - 1; v++) {
      for (let u = 0; u < N - 1; u++) {
        const a = v * N + u;
        const b = a + 1;
        const d = a + N;
        const e = d + 1;
        if ((u + v) % 2 === 0) idx.push(a, d, b, b, d, e);
        else idx.push(a, d, e, a, e, b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  _buildWater() {
    const N = this.N;
    const data = new Uint8Array(N * N * 4);
    for (let k = 0; k < N * N; k++) {
      const e = Math.round(Math.min(1, Math.max(0, (this.vh[k] + 2) / 6)) * 255);
      data[k * 4] = e;
      data[k * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    const size = 260;
    const geo = new THREE.PlaneGeometry(size, size, 1, 1).rotateX(-Math.PI / 2);
    geo.translate(this.W / 2, WATER_LEVEL, this.H / 2);
    this.waterUniforms = {
      uTime: { value: 0 },
      uHeight: { value: tex },
      uN: { value: N },
      uRes: { value: RES },
      uLevel: { value: WATER_LEVEL },
      uDeep: { value: new THREE.Vector3(0.12, 0.33, 0.55) },
      uShallow: { value: new THREE.Vector3(0.33, 0.68, 0.72) },
      uSun: { value: new THREE.Vector3(-0.45, 0.8, 0.4).normalize() },
      uFog: { value: new THREE.Vector3(0.62, 0.78, 0.9) },
      uFogNear: { value: 30 },
      uFogFar: { value: 80 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.waterUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uN, uRes, uLevel, uFogNear, uFogFar;
        uniform sampler2D uHeight;
        uniform vec3 uDeep, uShallow, uSun, uFog;
        varying vec3 vWorld;
        void main() {
          vec2 uv = (vWorld.xz * uRes + 0.5) / uN;
          float ground = texture2D(uHeight, uv).r * 6.0 - 2.0;
          float depth = clamp(uLevel - ground, 0.0, 3.0);
          vec3 color = mix(uShallow, uDeep, smoothstep(0.0, 0.8, depth));
          // Gentle moving ripples catch the sun.
          float t = uTime;
          vec2 p = vWorld.xz;
          vec3 n = normalize(vec3(
            0.06 * sin(p.x * 2.1 + t * 1.3) + 0.04 * sin(p.y * 3.3 - t * 1.7 + p.x),
            1.0,
            0.06 * sin(p.y * 2.4 - t * 1.1) + 0.04 * sin(p.x * 2.9 + t * 1.9 - p.y)));
          vec3 viewDir = normalize(cameraPosition - vWorld);
          float spec = pow(max(dot(n, normalize(uSun + viewDir)), 0.0), 120.0) * 0.9;
          float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0) * 0.25;
          color += vec3(spec) + vec3(0.8, 0.9, 1.0) * fres;
          // Foam where the water meets the shore.
          float edge = smoothstep(0.16, 0.0, depth);
          float wave = 0.5 + 0.5 * sin((ground * 18.0) - t * 2.2 + sin(p.x * 1.7 + p.y * 1.3) * 2.0);
          color = mix(color, vec3(0.95, 0.98, 1.0), edge * (0.45 + 0.45 * wave));
          float alpha = mix(0.5, 0.93, smoothstep(0.0, 0.7, depth));
          alpha = max(alpha, edge * 0.8);
          float d = length(cameraPosition - vWorld);
          float f = smoothstep(uFogNear, uFogFar, d);
          gl_FragColor = vec4(mix(color, uFog, f), mix(alpha, 1.0, f));
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 2;
    return mesh;
  }
}
