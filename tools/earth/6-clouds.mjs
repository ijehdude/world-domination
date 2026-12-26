// Stage 6: procedural cloud cover. Fractal noise advected through a swirling wind field, so fronts and cyclones emerge.
// usage: node 6-clouds.mjs <cache dir> <assets out dir>
import path from 'node:path'; import sharp from 'sharp';
import { D2R, latOf, lonOf } from './lib.mjs';
const [CACHE, OUT] = process.argv.slice(2), W = 2048, H = 1024, t0 = Date.now();
const P = new Uint8Array(512); { let s = 1337; const r = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; const a = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } for (let i = 0; i < 512; i++) P[i] = a[i & 255]; }
const G = [[1,1,0],[-1,1,0],[1,-1,0],[-1,-1,0],[1,0,1],[-1,0,1],[1,0,-1],[-1,0,-1],[0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1]], fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const noise = (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); x -= X; y -= Y; z -= Z; const u = fade(x), v = fade(y), w = fade(z), a = X & 255, b = Y & 255, c = Z & 255; const g = (i, j, k) => { const q = G[P[P[P[(a + i) & 255] + ((b + j) & 255)] + ((c + k) & 255)] % 12]; return q[0] * (x - i) + q[1] * (y - j) + q[2] * (z - k); }; const L = (t, p, q) => p + t * (q - p); return L(w, L(v, L(u, g(0,0,0), g(1,0,0)), L(u, g(0,1,0), g(1,1,0))), L(v, L(u, g(0,0,1), g(1,0,1)), L(u, g(0,1,1), g(1,1,1)))); };
const fbm = (p, f, o, seed) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * noise(p[0] * f + seed, p[1] * f + seed * 1.7, p[2] * f - seed); f *= 2.03; a *= 0.52; } return s; };
const norm = (p) => { const l = Math.hypot(...p); return [p[0] / l, p[1] / l, p[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const storms = Array.from({ length: 20 }, () => { const south = rnd() < 0.5, la = (south ? -1 : 1) * (30 + rnd() * 26) * D2R, lo = (rnd() * 360 - 180) * D2R; return { c: [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)], r: 0.08 + rnd() * 0.12, s: (south ? -1 : 1) * (1.5 + rnd() * 1.5) }; });
const w2 = W / 4, h2 = H / 4, field = new Float32Array(w2 * h2 * 3); // coarse warp, interpolated later
for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const la = latOf(y, h2) * D2R, lo = lonOf(x, w2) * D2R; let p = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]; const o = p;
  for (const s of storms) { const dot = p[0] * s.c[0] + p[1] * s.c[1] + p[2] * s.c[2], d = Math.acos(Math.max(-1, Math.min(1, dot))); if (d < s.r * 2.6) { const a = s.s * Math.exp(-Math.pow(d / s.r, 1.5) * 1.1), c = Math.cos(a), q = cross(s.c, p), k = dot * (1 - c), sn = Math.sin(a); p = [p[0] * c + q[0] * sn + s.c[0] * k, p[1] * c + q[1] * sn + s.c[1] * k, p[2] * c + q[2] * sn + s.c[2] * k]; } }
  const e = 0.3; p = [p[0] + e * fbm(p, 1.9, 3, 31), p[1] + e * fbm(p, 1.9, 3, 57), p[2] + e * 0.7 * fbm(p, 1.9, 3, 83)];
  const k = (y * w2 + x) * 3; for (let i = 0; i < 3; i++) field[k + i] = p[i] - o[i]; }
const out = Buffer.alloc(W * H), sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const lat = latOf(y, H), la = lat * D2R, lo = lonOf(x, W) * D2R, fx = ((x + 0.5) / W) * w2 - 0.5, fy = Math.max(0, Math.min(h2 - 1.001, ((y + 0.5) / H) * h2 - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0; const at = (i, j, c) => field[(j * w2 + ((i + w2) % w2)) * 3 + c]; const D = [0, 1, 2].map((c) => (at(x0, y0, c) * (1 - tx) + at(x0 + 1, y0, c) * tx) * (1 - ty) + (at(x0, y0 + 1, c) * (1 - tx) + at(x0 + 1, y0 + 1, c) * tx) * ty);
  const o = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)], p = [o[0] + D[0], o[1] + D[1], (o[2] + D[2]) * 1.35]; // squash north-south so systems streak along the wind
  const big = fbm(p, 2.6, 5, 3), det = fbm(p, 11, 5, 21), puff = 0.5 - Math.abs(fbm(o, 26, 4, 5)) * 1.6, A = Math.abs(lat);
  const band = 0.13 * Math.exp(-((lat - 5) ** 2) / 70) + 0.16 * Math.exp(-((A - 54) ** 2) / 320) - 0.13 * Math.exp(-((A - 24) ** 2) / 120);
  const cover = big * 0.95 + det * 0.42 + band, body = sm(-0.02, 0.46, cover), broken = sm(0.12, 0.55, puff + cover * 1.3);
  let storm = 0; for (const s of storms) { const d = Math.acos(Math.max(-1, Math.min(1, o[0] * s.c[0] + o[1] * s.c[1] + o[2] * s.c[2]))); if (d < s.r * 2) storm = Math.max(storm, Math.exp(-((d / s.r) ** 2) * 1.6) * 0.5 * (0.5 + det * 1.6)); }
  out[y * W + x] = Math.round(255 * Math.min(1, body * (0.35 + 0.65 * broken) + storm * body)); }
await Promise.all([sharp(out, { raw: { width: W, height: H, channels: 1 } }).webp({ quality: 84, effort: 5 }).toFile(path.join(OUT, 'clouds.webp')), sharp(out, { raw: { width: W, height: H, channels: 1 } }).png().toFile(path.join(CACHE, 'preview_clouds.png'))]);
console.log(((Date.now() - t0) / 1000).toFixed(1) + 's clouds done');
