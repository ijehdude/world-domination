import * as THREE from 'three';
import worldJson from '../generated/world.json';

export interface RegionGeo { id: string; index: number; area: number; anchor: [number, number]; radius: number; inner: number; spots: [number, number][]; cities: [string, number, number, number][]; links: Record<string, [number, number]>; ports: Record<string, [number, number]> }
export interface SeaGeo { id: string; index: number; area: number; anchor: [number, number]; radius: number; spots: [number, number][]; links: Record<string, [number, number]> }
export interface WorldGeo { width: number; height: number; coastKm: number; borderKm: number; regions: RegionGeo[]; seas: SeaGeo[]; straits: { a: string; b: string; name: string; km: number; at: [[number, number], [number, number]] }[]; canals: { region: string; a: string; b: string; name: string }[] }
export const GEO = worldJson as unknown as WorldGeo;

export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export interface EarthAssets {
  ids: Uint8Array; idTex: THREE.DataTexture; coast: THREE.Texture; borders: THREE.Texture; sealanes: THREE.Texture; height: THREE.Texture; heightData: Uint8Array; heightW: number; heightH: number;
  albedo: THREE.Texture; slopeX: THREE.Texture; slopeY: THREE.Texture; night: THREE.Texture; clouds: THREE.Texture; noise3D: THREE.Data3DTexture;
}
const BASE = `${import.meta.env.BASE_URL}assets/earth/`;

const TRIES = 4;
/** One file. Connections drop, so it asks again a few times, a little later each time, before giving up on the planet. */
async function fetchBytes(url: string, onBytes: (n: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  for (let go = 1; ; go++) {
    let got = 0;
    try { return await fetchOnce(url, (n) => { got += n; onBytes(n); }); } catch (e) {
      onBytes(-got);
      if (go === TRIES) throw e;
      await new Promise((r) => setTimeout(r, 350 * 2 ** go));
    }
  }
}
async function fetchOnce(url: string, onBytes: (n: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url} (${res.status})`);
  if (!res.body) { const b = new Uint8Array(await res.arrayBuffer()); onBytes(b.length); return b; }
  const reader = res.body.getReader(), parts: Uint8Array[] = []; let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; onBytes(value.length); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

async function gunzip(b: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b; // some hosts already decode it in transit
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** Unpack the run-length region map: rows of (id, varint length). */
function unpackIds(src: Uint8Array, W: number, H: number): Uint8Array {
  const out = new Uint8Array(W * H); let o = 0, i = 0;
  while (o < out.length && i < src.length) { const v = src[i++]!; let n = 0, s = 0, c: number; do { c = src[i++]!; n |= (c & 127) << s; s += 7; } while (c & 128); if (v) out.fill(v, o, o + n); o += n; }
  return out;
}

/** 64-cubed tiling value/gradient noise with three octaves: one texture feeds water, terrain detail, clouds, smoke and fallout. */
function buildNoise3D(): THREE.Data3DTexture {
  const n = 64, out = new Uint8Array(n * n * n * 2); let s = 9871; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const layers = [8, 16, 32].map((f) => ({ f, v: Float32Array.from({ length: f * f * f }, rnd) }));
  const fade = (t: number) => t * t * (3 - 2 * t);
  const sample = (l: { f: number; v: Float32Array }, x: number, y: number, z: number) => {
    const f = l.f, X = x * f, Y = y * f, Z = z * f, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z), u = fade(X - i), v = fade(Y - j), w = fade(Z - k);
    const at = (a: number, b: number, c: number) => l.v[((c % f) * f + (b % f)) * f + (a % f)]!; const L = (t: number, a: number, b: number) => a + (b - a) * t;
    return L(w, L(v, L(u, at(i, j, k), at(i + 1, j, k)), L(u, at(i, j + 1, k), at(i + 1, j + 1, k))), L(v, L(u, at(i, j, k + 1), at(i + 1, j, k + 1)), L(u, at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1))));
  };
  let o = 0;
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const X = x / n, Y = y / n, Z = z / n, a = sample(layers[0]!, X, Y, Z), b = sample(layers[1]!, X, Y, Z), c = sample(layers[2]!, X, Y, Z);
    out[o++] = Math.round((a * 0.55 + b * 0.3 + c * 0.15) * 255); out[o++] = Math.round((1 - Math.abs(a * 2 - 1)) * 160 + (1 - Math.abs(b * 2 - 1)) * 95);
  }
  const t = new THREE.Data3DTexture(out, n, n, n); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

export async function loadEarth(renderer: THREE.WebGLRenderer, quality: Quality, onProgress: (f: number, label: string) => void): Promise<EarthAssets> {
  const big = renderer.capabilities.maxTextureSize >= 8192 && (quality === 'high' || quality === 'ultra'), hi = big ? '8k' : '4k';
  const slope = quality === 'ultra' && big ? '8k' : '4k', aniso = Math.min(quality === 'low' ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
  const plan: [string, number][] = [['regions.bin', 224], [`coast_${hi}.webp`, big ? 1245 : 470], ['borders.webp', 242], ['sealanes.webp', 29], ['height.webp', 581], [`albedo_${hi}.webp`, big ? 1369 : 445], [`slope_x_${slope}.webp`, slope === '8k' ? 3034 : 1313], [`slope_y_${slope}.webp`, slope === '8k' ? 2580 : 1099], ['night.webp', 200], ['clouds.webp', 216]];
  const total = plan.reduce((s, p) => s + p[1] * 1024, 0); let got = 0;
  const tick = (n: number) => { got += n; onProgress(Math.min(0.96, got / total), 'Acquiring satellite imagery'); };
  const image = async (name: string, opts: { srgb?: boolean; mip?: boolean; rgb?: boolean }): Promise<THREE.Texture> => {
    const bytes = await fetchBytes(BASE + name, tick);
    const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const t = new THREE.Texture(bmp as unknown as HTMLImageElement);
    t.flipY = false; t.generateMipmaps = opts.mip !== false; t.minFilter = opts.mip !== false ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = aniso;
    if (opts.rgb) { t.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; } else { t.format = THREE.RedFormat; t.colorSpace = THREE.NoColorSpace; t.unpackAlignment = 1; }
    t.needsUpdate = true; return t;
  };
  const idsP = fetchBytes(BASE + 'regions.bin', tick).then(gunzip).then((b) => unpackIds(b, GEO.width, GEO.height));
  const [ids, coast, borders, sealanes, height, albedo, slopeX, slopeY, night, clouds] = await Promise.all([
    idsP, image(plan[1]![0], {}), image('borders.webp', {}), image('sealanes.webp', {}), image('height.webp', {}), image(plan[5]![0], { rgb: true, srgb: true }), image(plan[6]![0], {}), image(plan[7]![0], {}), image('night.webp', {}), image('clouds.webp', {}),
  ]);
  onProgress(0.97, 'Calibrating the war room');
  const idTex = new THREE.DataTexture(ids, GEO.width, GEO.height, THREE.RedFormat, THREE.UnsignedByteType);
  idTex.minFilter = idTex.magFilter = THREE.NearestFilter; idTex.wrapS = THREE.RepeatWrapping; idTex.unpackAlignment = 1; idTex.needsUpdate = true;
  // CPU copy of the terrain so units, cities and labels can sit on the mountains
  const heightW = 1024, heightH = 512, cv = document.createElement('canvas'); cv.width = heightW; cv.height = heightH;
  const cx = cv.getContext('2d', { willReadFrequently: true })!; cx.drawImage(height.image as CanvasImageSource, 0, 0, heightW, heightH);
  const px = cx.getImageData(0, 0, heightW, heightH).data, heightData = new Uint8Array(heightW * heightH); for (let i = 0; i < heightData.length; i++) heightData[i] = px[i * 4]!;
  return { ids, idTex, coast, borders, sealanes, height, heightData, heightW, heightH, albedo, slopeX, slopeY, night, clouds, noise3D: buildNoise3D() };
}
