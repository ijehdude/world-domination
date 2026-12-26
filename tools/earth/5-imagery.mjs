// Stage 5: NASA Blue Marble / Black Marble -> land albedo and city lights.
// usage: node 5-imagery.mjs <source image> <cache dir> <assets out dir> albedo|night
import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
const [SRC, CACHE, OUT, WHAT] = process.argv.slice(2);
const W = 8192, H = 4096, t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a), f = (n) => path.join(OUT, n);
const ids = fs.readFileSync(path.join(CACHE, 'ids.raw')), land = (i) => i > 0 && (i <= 99 || i >= 249);
const src = sharp(SRC, { limitInputPixels: false });
if (WHAT === 'albedo') {
  const img = await src.resize(W, H, { kernel: 'lanczos3', fit: 'fill' }).removeAlpha().raw().toBuffer(); log('resized');
  // Peel two pixels off every coast, then grow land colour outwards so no dark sea bleeds into the shoreline.
  const ok = new Uint8Array(W * H); for (let y = 2; y < H - 2; y++) for (let x = 0; x < W; x++) { let v = 1; for (let d = 1; d <= 2 && v; d++) for (const q of [y * W + ((x + d) % W), y * W + ((x + W - d) % W), (y - d) * W + x, (y + d) * W + x]) if (!land(ids[q])) { v = 0; break; } ok[y * W + x] = v && land(ids[y * W + x]) ? 1 : 0; }
  let edge = []; for (let k = W; k < W * (H - 1); k++) if (!ok[k] && (ok[k - 1] || ok[k + 1] || ok[k - W] || ok[k + W])) edge.push(k);
  for (let pass = 0; pass < 14; pass++) { const nx = new Set(), put = []; for (const k of edge) { let r = 0, g = 0, b = 0, n = 0; for (const q of [k - 1, k + 1, k - W, k + W, k - W - 1, k - W + 1, k + W - 1, k + W + 1]) if (q >= 0 && q < W * H && ok[q]) { r += img[q * 3]; g += img[q * 3 + 1]; b += img[q * 3 + 2]; n++; } if (n) put.push(k, r / n, g / n, b / n); }
    for (let i = 0; i < put.length; i += 4) { const k = put[i]; img[k * 3] = put[i + 1]; img[k * 3 + 1] = put[i + 2]; img[k * 3 + 2] = put[i + 3]; ok[k] = 1; } for (let i = 0; i < put.length; i += 4) for (const q of [put[i] - 1, put[i] + 1, put[i] - W, put[i] + W]) if (q >= W && q < W * (H - 1) && !ok[q]) nx.add(q); edge = [...nx]; }
  // small land masses that lost every pixel keep their own colour; open water becomes neutral so it compresses to nothing
  for (let k = 0; k < W * H; k++) if (!ok[k] && !land(ids[k])) { img[k * 3] = 70; img[k * 3 + 1] = 78; img[k * 3 + 2] = 58; }
  log('coast bleed fixed');
  const g = () => sharp(img, { raw: { width: W, height: H, channels: 3 } });
  await Promise.all([g().webp({ quality: 80, effort: 4, smartSubsample: true }).toFile(f('albedo_8k.webp')), g().resize(4096).webp({ quality: 82, effort: 4, smartSubsample: true }).toFile(f('albedo_4k.webp')), g().resize(2048).png().toFile(path.join(CACHE, 'preview_albedo.png'))]);
}
if (WHAT === 'night') {
  const w = 4096, h = 2048, img = await src.resize(w, h, { kernel: 'lanczos3', fit: 'fill' }).removeAlpha().raw().toBuffer(), out = Buffer.alloc(w * h);
  for (let k = 0; k < w * h; k++) { const r = img[k * 3], g = img[k * 3 + 1], b = img[k * 3 + 2]; const warm = Math.max(0, (r + g) / 2 - 0.6 * b - 9), id = ids[((k / w) | 0) * 2 * W + (k % w) * 2]; out[k] = land(id) && id !== 250 ? Math.min(255, Math.pow(warm / 150, 0.62) * 255) : 0; }
  const halo = await sharp(out, { raw: { width: w, height: h, channels: 1 } }).blur(3.2).toColourspace('b-w').extractChannel(0).raw().toBuffer(); if (halo.length !== w * h) throw new Error('halo must be single channel'); // soft skyglow around big cities
  for (let k = 0; k < w * h; k++) out[k] = Math.min(255, out[k] * 0.92 + halo[k] * 0.75);
  await Promise.all([sharp(out, { raw: { width: w, height: h, channels: 1 } }).webp({ quality: 80, effort: 5 }).toFile(f('night.webp')), sharp(out, { raw: { width: w, height: h, channels: 1 } }).resize(2048).png().toFile(path.join(CACHE, 'preview_night.png'))]);
}
log(WHAT, 'done');
