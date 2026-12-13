// Shared helpers for the 3D view: colors, transforms and geometry merging.
import * as THREE from '../vendor/three.min.js';

export { THREE };

/** A color given in everyday (sRGB) 0..1 values. */
export const col = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

export function hash01(x, y, salt = 0) {
  const h = Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(salt, 83492791);
  return (Math.abs(h) % 1000) / 1000;
}

export const smooth = (t) => t * t * (3 - 2 * t);

/** Transform matrix from position, rotation (radians) and scale. */
export function T(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
}

/**
 * Merges parts into one geometry with the color baked into each vertex,
 * so a whole building or tree is a single draw call.
 * parts: [{ geo, color, m }] where m is an optional Matrix4.
 */
export function merge(parts) {
  const geos = parts.map((p) => {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    if (p.m) g.applyMatrix4(p.m);
    g.computeVertexNormals();
    return g;
  });
  const count = geos.reduce((n, g) => n + g.attributes.position.count, 0);
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const rgb = new Float32Array(count * 3);
  let o = 0;
  geos.forEach((g, k) => {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    const c = parts[k].color;
    for (let i = 0; i < n; i++) {
      rgb[(o + i) * 3] = c.r;
      rgb[(o + i) * 3 + 1] = c.g;
      rgb[(o + i) * 3 + 2] = c.b;
    }
    o += n;
    g.dispose();
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  out.computeBoundingSphere();
  return out;
}

/** Triangular roof with the ridge along x. Base at y = 0, centered. */
export function gableRoof(w, d, h) {
  const a = w / 2;
  const b = d / 2;
  const v = [
    -a, 0, b, a, 0, b, a, h, 0, -a, 0, b, a, h, 0, -a, h, 0,      // front slope
    a, 0, -b, -a, 0, -b, -a, h, 0, a, 0, -b, -a, h, 0, a, h, 0,   // back slope
    a, 0, b, a, 0, -b, a, h, 0,                                   // right gable
    -a, 0, -b, -a, 0, b, -a, h, 0,                                // left gable
    -a, 0, b, -a, 0, -b, a, 0, -b, -a, 0, b, a, 0, -b, a, 0, b,   // underside
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
  g.computeVertexNormals();
  return g;
}

/** Four-sided pyramid roof, base w x d at y = 0. */
export function pyramidRoof(w, d, h) {
  const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1);
  g.rotateY(Math.PI / 4);
  g.translate(0, 0.5, 0);
  g.scale(w, h, d);
  return g;
}

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
export const cyl = (rt, rb, h, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, seg).translate(0, h / 2, 0);
