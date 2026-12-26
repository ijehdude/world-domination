// Stage 4: AWS open terrain tiles (terrarium, z5) -> height + slope textures.
// usage: node 4-relief.mjs <terrarium dir> <cache dir> <assets out dir>
import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
import { D2R, latOf } from './lib.mjs';
const [TILES, CACHE, OUT] = process.argv.slice(2);
const Z = 32, T = 256, M = Z * T, W = 8192, H = 4096, t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a);
const merc = new Int16Array(M * M), jobs = []; for (let x = 0; x < Z; x++) for (let y = 0; y < Z; y++) jobs.push([x, y]);
await Promise.all(Array.from({ length: 6 }, async () => { for (let j; (j = jobs.pop()); ) { const [tx, ty] = j; const { data, info } = await sharp(path.join(TILES, `5_${tx}_${ty}.png`)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const k = (y * T + x) * info.channels; merc[(ty * T + y) * M + tx * T + x] = Math.round(data[k] * 256 + data[k + 1] + data[k + 2] / 256 - 32768); } } }));
log('tiles decoded');
const ele = new Float32Array(W * H);
for (let y = 0; y < H; y++) { const la = Math.max(-85, Math.min(85, latOf(y, H))) * D2R, my = Math.max(0, Math.min(M - 1.001, ((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2) * M - 0.5)), y0 = Math.max(0, Math.floor(my)), fy = my - y0, a = y0 * M, b = Math.min(M - 1, y0 + 1) * M; for (let x = 0; x < W; x++) ele[y * W + x] = merc[a + x] * (1 - fy) + merc[b + x] * fy; }
log('reprojected');
const ids = fs.readFileSync(path.join(CACHE, 'ids.raw')), land = (i) => i > 0 && (i <= 99 || i >= 249);
for (let k = 0; k < W * H; k++) { if (land(ids[k])) { if (ele[k] < 2) ele[k] = 2; } else if (ids[k] === 200) ele[k] = Math.max(ele[k], 0); else if (ele[k] > -8) ele[k] = -8; }
// slopes: metres per metre, exaggerated and compressed; water slopes are damped so the seabed stays subtle
const nx = Buffer.alloc(W * H, 128), ny = Buffer.alloc(W * H, 128), step = (Math.PI * 6371000) / H, enc = (s) => Math.max(0, Math.min(255, Math.round(127.5 + 127.5 * Math.tanh(s))));
for (let y = 1; y < H - 1; y++) { const la = latOf(y, H), c = Math.max(0.12, Math.cos(la * D2R)), pole = Math.max(0, Math.min(1, (84.5 - Math.abs(la)) / 3)); for (let x = 0; x < W; x++) { const k = y * W + x, r = y * W + ((x + 1) % W), l = y * W + ((x + W - 1) % W), e = ele, dn = k + W, up = k - W;
  const ex = land(ids[k]) ? 22 : 6; const dx = (2 * (e[r] - e[l]) + e[up + ((x + 1) % W) - x] - e[up + ((x + W - 1) % W) - x] + e[dn + ((x + 1) % W) - x] - e[dn + ((x + W - 1) % W) - x]) / 8 / (step * c), dy = (2 * (e[up] - e[dn]) + (e[up + ((x + 1) % W) - x] - e[dn + ((x + 1) % W) - x]) + (e[up + ((x + W - 1) % W) - x] - e[dn + ((x + W - 1) % W) - x])) / 8 / step;
  nx[k] = enc(dx * ex * pole); ny[k] = enc(dy * ex * pole); } }
const hgt = Buffer.alloc(W * H); for (let k = 0; k < W * H; k++) { const e = ele[k]; hgt[k] = e > 0 ? 128 + Math.min(127, Math.round(127 * Math.sqrt(e / 6800))) : 127 - Math.min(127, Math.round(127 * Math.sqrt(-e / 8000))); }
log('slopes');
const g = (b) => sharp(b, { raw: { width: W, height: H, channels: 1 } }), f = (n) => path.join(OUT, n);
fs.writeFileSync(path.join(CACHE, 'height.raw'), hgt);
await Promise.all([g(nx).webp({ quality: 66, effort: 4 }).toFile(f('slope_x_8k.webp')), g(ny).webp({ quality: 66, effort: 4 }).toFile(f('slope_y_8k.webp')),
  g(nx).resize(4096).webp({ quality: 74, effort: 4 }).toFile(f('slope_x_4k.webp')), g(ny).resize(4096).webp({ quality: 74, effort: 4 }).toFile(f('slope_y_4k.webp')),
  g(hgt).resize(4096).webp({ quality: 90, effort: 4 }).toFile(f('height.webp'))]);
const light = Buffer.alloc(2048 * 1024); for (let y = 0; y < 1024; y++) for (let x = 0; x < 2048; x++) { const k = (y * 4 + 2) * W + x * 4 + 2, sx = nx[k] - 127.5, sy = ny[k] - 127.5; light[y * 2048 + x] = Math.max(0, Math.min(255, 130 + (-sx * 0.7 + sy * 0.7))); }
await sharp(light, { raw: { width: 2048, height: 1024, channels: 1 } }).png().toFile(path.join(CACHE, 'preview_relief.png'));
log('relief done');
