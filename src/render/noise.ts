import * as THREE from 'three';

const hash = (x: number, y: number, s: number) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 974634777); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
/** Smooth value noise, 0 to 1. `wrap` makes it repeat. */
export function noise(x: number, y: number, seed = 0, wrap = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), u = fade(x - xi), v = fade(y - yi);
  const w = (n: number) => (wrap ? ((n % wrap) + wrap) % wrap : n);
  const a = hash(w(xi), w(yi), seed), b = hash(w(xi + 1), w(yi), seed), c = hash(w(xi), w(yi + 1), seed), d = hash(w(xi + 1), w(yi + 1), seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x: number, y: number, seed = 0, oct = 4, wrap = 0): number {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise(x * f, y * f, seed + i * 17, wrap * f); n += a; a *= 0.5; f *= 2; }
  return s / n;
}
export const ridge = (x: number, y: number, seed = 0, oct = 4) => { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { const v = 1 - Math.abs(noise(x * f, y * f, seed + i * 31) * 2 - 1); s += a * v * v; n += a; a *= 0.5; f *= 2.1; } return s / n; };
export const step = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Repeatable dice for things that only have to look random. */
export function dice(seed: number): () => number { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Four different grains in one repeating picture: broad patches, fine speckle, water ripples and cloud. */
export function grainTexture(size = 256): THREE.DataTexture {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = (y * size + x) * 4;
    d[i] = fbm(u * 8, v * 8, 1, 4, 8) * 255;
    d[i + 1] = fbm(u * 32, v * 32, 2, 3, 32) * 255;
    d[i + 2] = fbm(u * 10, v * 10, 3, 4, 10) * 255;
    d[i + 3] = step(0.42, 0.72, fbm(u * 4, v * 4, 4, 5, 4)) * 255;
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
/** Smoke needs depth. */
export function smokeTexture(n = 40): THREE.Data3DTexture {
  const d = new Uint8Array(n * n * n);
  const h3 = (x: number, y: number, z: number, w: number, s: number) => hash((((x % w) + w) % w) + 57 * (((z % w) + w) % w), ((y % w) + w) % w, s);
  const n3 = (x: number, y: number, z: number, w: number, s: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), a = fade(x - xi), b = fade(y - yi), c = fade(z - zi);
    let r = 0;
    for (let i = 0; i < 8; i++) { const q = i & 1, p = (i >> 1) & 1, o = i >> 2; r += h3(xi + q, yi + p, zi + o, w, s) * (q ? a : 1 - a) * (p ? b : 1 - b) * (o ? c : 1 - c); }
    return r;
  };
  for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    const u = x / n, v = y / n, w = z / n;
    d[i] = (n3(u * 5, v * 5, w * 5, 5, 1) * 0.6 + n3(u * 10, v * 10, w * 10, 10, 2) * 0.4) * 255;
  }
  const t = new THREE.Data3DTexture(d, n, n, n);
  t.format = THREE.RedFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
