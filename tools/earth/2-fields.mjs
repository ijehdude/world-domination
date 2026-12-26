// Stage 2: distance fields for crisp vector-like coastlines and borders at any zoom, plus the packed id map.
// usage: node 2-fields.mjs <cache dir> <assets out dir> coast|border|sea|ids   (independent; run them in parallel)
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import sharp from 'sharp';
import { REGIONS, LAKE, WILD, ICE } from './partition.mjs';
import { distanceField } from './lib.mjs';
const [CACHE, OUT, WHAT] = process.argv.slice(2);
const W = 8192, H = 4096, N = REGIONS.length, t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a);
const ids = fs.readFileSync(path.join(CACHE, 'ids.raw')), seg = (n) => { const b = fs.readFileSync(path.join(CACHE, n + '.seg')); return new Float64Array(b.buffer, b.byteOffset, b.byteLength / 8); };
const isLand = (i) => (i >= 1 && i <= N) || i === WILD || i === ICE, gray = (buf, w, h) => sharp(buf, { raw: { width: w, height: h, channels: 1 } });
if (WHAT === 'coast') {
  const R = 40, f = distanceField(seg('coast'), W, H, R), out = Buffer.alloc(W * H);
  for (let k = 0; k < W * H; k++) out[k] = Math.round(127.5 + ((isLand(ids[k]) ? 1 : -1) * f[k] * 127.5) / R);
  await Promise.all([gray(out, W, H).webp({ lossless: true, effort: 5 }).toFile(path.join(OUT, 'coast_8k.webp')), gray(out, W, H).resize(4096, 2048, { kernel: 'cubic' }).webp({ lossless: true, effort: 5 }).toFile(path.join(OUT, 'coast_4k.webp'))]);
}
if (WHAT === 'border') {
  const w = 4096, h = 2048, R = 120, f = distanceField(seg('border'), w, h, R), out = Buffer.alloc(w * h);
  for (let k = 0; k < w * h; k++) out[k] = Math.round((f[k] / R) * 255);
  await gray(out, w, h).webp({ lossless: true, effort: 5 }).toFile(path.join(OUT, 'borders.webp'));
}
if (WHAT === 'sea') {
  const R = 120, segs = [], kx = 360 / W, ky = 180 / H, isSea = (i) => i > 100 && i < LAKE;
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W; x++) { const a = ids[y * W + x]; if (!isSea(a)) continue; const lon = -180 + x * kx, lat = 90 - y * ky, r = ids[y * W + ((x + 1) % W)], d = ids[(y + 1) * W + x];
    if (isSea(r) && r !== a) segs.push(lon + kx, lat, lon + kx, lat - ky); if (isSea(d) && d !== a) segs.push(lon, lat - ky, lon + kx, lat - ky); }
  const g = distanceField(segs, 2048, 1024, R), o = Buffer.alloc(2048 * 1024); for (let k = 0; k < o.length; k++) o[k] = Math.round((g[k] / R) * 255);
  await gray(o, 2048, 1024).blur(1.2).webp({ quality: 88, effort: 5 }).toFile(path.join(OUT, 'sealanes.webp'));
}
if (WHAT === 'ids') {
  const out = []; for (let y = 0; y < H; y++) { let x = 0; while (x < W) { const v = ids[y * W + x]; let e = x + 1; while (e < W && ids[y * W + e] === v) e++; let n = e - x; out.push(v); while (n > 127) { out.push((n & 127) | 128); n >>= 7; } out.push(n); x = e; } }
  fs.writeFileSync(path.join(OUT, 'regions.bin'), zlib.gzipSync(Buffer.from(out), { level: 9 }));
}
log(WHAT, 'done');
