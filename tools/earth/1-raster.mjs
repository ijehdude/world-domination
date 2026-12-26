// Stage 1: vector geodata -> region id raster + exact coast/border segments (cached for the later stages).
// usage: node 1-raster.mjs <naturalearth dir> <cache dir>
import fs from 'node:fs'; import path from 'node:path';
import { REGIONS, SEAS, LAKE, WILD, ICE } from './partition.mjs';
import { KM, D2R, readJSON, lonOf, latOf, xOf, yOf, unit, polygonsOf, fillPolygon } from './lib.mjs';
const [NE, CACHE] = process.argv.slice(2);
const W = 8192, H = 4096, t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a);
const bySel = new Map(); for (const r of REGIONS) for (const s of r.select) bySel.set(s, r.index);
const N = REGIONS.length;

// Rasterise provinces -------------------------------------------------------
const admin1 = readJSON(path.join(NE, 'admin1_10m.geojson')).features;
const ids = new Uint8Array(W * H), feats = [], unassigned = new Set();
for (const f of admin1) {
  const p = f.properties, id = bySel.get(p.iso_3166_2) ?? bySel.get(p.adm0_a3) ?? (p.adm0_a3 === 'ATA' ? ICE : WILD);
  if (id === WILD) unassigned.add(p.adm0_a3 + '/' + p.admin);
  const polys = polygonsOf(f.geometry); feats.push([id, polys]);
  for (const rings of polys) fillPolygon(rings, W, H, (k) => { ids[k] = id; });
}
log('raster done; unclaimed islets:', [...unassigned].join(', '));

// 2. Lakes ---------------------------------------------------------------------
const lakes = readJSON(path.join(NE, 'lakes_10m.geojson')).features.filter((f) => f.properties.scalerank <= 2);
const lakeSegs = [];
for (const f of lakes) for (const rings of polygonsOf(f.geometry)) {
  let area = 0; const r = rings[0]; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; area += p[0] * q[1] - q[0] * p[1]; }
  if (Math.abs(area / 2) * KM * KM * Math.cos(r[0][1] * D2R) < 1800) continue;
  fillPolygon(rings, W, H, (k) => { if (ids[k] && ids[k] !== ICE) ids[k] = LAKE; });
  for (const ring of rings) for (let i = 0; i + 1 < ring.length; i++) lakeSegs.push(ring[i][0], ring[i][1], ring[i + 1][0], ring[i + 1][1]);
}
log('lakes done');

// 3. Water components: the ocean is the big one; enclosed scraps become lake (Caspian) or get absorbed.
{
  const comp = new Int32Array(W * H), stack = new Int32Array(W * H); let c = 0; const sizes = [0];
  for (let s = 0; s < W * H; s++) {
    if (ids[s] || comp[s]) continue; c++; let n = 0, sp = 0; stack[sp++] = s; comp[s] = c;
    while (sp) { const k = stack[--sp]; n++; const x = k % W, y = (k / W) | 0;
      for (const q of [y * W + ((x + 1) % W), y * W + ((x + W - 1) % W), y > 0 ? k - W : -1, y < H - 1 ? k + W : -1]) if (q >= 0 && !ids[q] && !comp[q]) { comp[q] = c; stack[sp++] = q; } }
    sizes.push(n);
  }
  const ocean = new Set([sizes.indexOf(Math.max(...sizes))]); let big = 0, small = 0;
  for (const s of SEAS) for (const [la, lo] of s.seeds) { const q = comp[Math.round(yOf(la, H)) * W + Math.round(xOf(lo, W))]; if (q) ocean.add(q); } // e.g. the Black Sea, whose outlet is thinner than a pixel
  for (let pass = 0; pass < 12; pass++) for (let k = 0; k < W * H; k++) if (!ids[k] && !ocean.has(comp[k])) {
    if (sizes[comp[k]] > 300) { ids[k] = LAKE; big++; continue; }
    const x = k % W, y = (k / W) | 0; for (const q of [y * W + ((x + 1) % W), y * W + ((x + W - 1) % W), y > 0 ? k - W : k, y < H - 1 ? k + W : k]) if (ids[q] && ids[q] !== LAKE) { ids[k] = ids[q]; small++; break; }
  }
  log('water components', c, 'inland px', big, 'absorbed px', small);
}

// 4. Sea zones: great-circle Voronoi, then repair fragments cut off by land.
{
  const seeds = []; for (const s of SEAS) for (const [la, lo] of s.seeds) seeds.push([...unit(la, lo), s.index]);
  const zone = new Uint8Array(W * H), S = seeds.length;
  const cosL = new Float64Array(W), sinL = new Float64Array(W); for (let x = 0; x < W; x++) { const o = lonOf(x, W) * D2R; cosL[x] = Math.cos(o); sinL[x] = Math.sin(o); }
  for (let y = 0; y < H; y++) { const la = latOf(y, H) * D2R, c = Math.cos(la), z = Math.sin(la);
    for (let x = 0; x < W; x++) { const k = y * W + x; if (ids[k]) continue; const ux = c * cosL[x], uy = c * sinL[x]; let b = -2, bi = 0;
      for (let i = 0; i < S; i++) { const s = seeds[i], d = s[0] * ux + s[1] * uy + s[2] * z; if (d > b) { b = d; bi = s[3]; } } zone[k] = bi; } }
  // flood from each seed through its own zone; whatever is unreached is re-assigned by BFS from settled water
  const ok = new Uint8Array(W * H); let frontier = [];
  for (const s of SEAS) for (const [la, lo] of s.seeds) { const k = Math.round(yOf(la, H)) * W + ((Math.round(xOf(lo, W)) + W) % W); if (ids[k]) { log('! seed on land', s.id, la, lo, REGIONS[ids[k] - 1]?.id); continue; } if (zone[k] === s.index && !ok[k]) { ok[k] = 1; frontier.push(k); } }
  const nb = (k) => { const x = k % W, y = (k / W) | 0; return [y * W + ((x + 1) % W), y * W + ((x + W - 1) % W), y > 0 ? k - W : -1, y < H - 1 ? k + W : -1]; };
  const settled = []; while (frontier.length) { const nx = []; for (const k of frontier) { settled.push(k); for (const q of nb(k)) if (q >= 0 && !ids[q] && !ok[q] && zone[q] === zone[k]) { ok[q] = 1; nx.push(q); } } frontier = nx; }
  frontier = settled.filter((k) => nb(k).some((q) => q >= 0 && !ids[q] && !ok[q])); let fixed = 0;
  while (frontier.length) { const nx = []; for (const k of frontier) for (const q of nb(k)) if (q >= 0 && !ids[q] && !ok[q]) { ok[q] = 1; zone[q] = zone[k]; nx.push(q); fixed++; } frontier = nx; }
  for (let k = 0; k < W * H; k++) if (!ids[k]) ids[k] = zone[k];
  log('sea zones done, reassigned px', fixed);
}

// 5. Exact coast / border segments from shared topology ------------------------
const vid = new Map(), edge = new Map(), VX = [], VY = [];
const vertex = (p) => { const k = Math.round((p[0] + 180) * 1e5) * 33554432 + Math.round((p[1] + 90) * 1e5); let v = vid.get(k); if (v === undefined) { v = VX.length; vid.set(k, v); VX.push(p[0]); VY.push(p[1]); } return v; };
for (const [id, polys] of feats) for (const rings of polys) for (const r of rings) for (let i = 0; i + 1 < r.length; i++) {
  const a = vertex(r[i]), b = vertex(r[i + 1]); if (a === b) continue; const k = a < b ? a * 4194304 + b : b * 4194304 + a, e = edge.get(k); edge.set(k, e === undefined ? id : e * 256 + id);
}
const at = (lon, lat) => ids[Math.max(0, Math.min(H - 1, Math.round(yOf(lat, H)))) * W + (((Math.round(xOf(lon, W)) % W) + W) % W)];
const isLand = (i) => (i >= 1 && i <= N) || i === WILD || i === ICE;
const coast = [], border = [];
for (const [k, e] of edge) {
  const a = Math.floor(k / 4194304), b = k % 4194304, ax = VX[a], ay = VY[a], bx = VX[b], by = VY[b];
  if (e >= 256) { const r1 = Math.floor(e / 256) % 256, r2 = e % 256; if (r1 !== r2) border.push(ax, ay, bx, by); continue; }
  if (Math.abs(ax) > 179.99 && Math.abs(bx) > 179.99) continue; // antimeridian seams
  const mx = (ax + bx) / 2, my = (ay + by) / 2, c = Math.max(0.05, Math.cos(my * D2R)), dx = (bx - ax) * c, dy = by - ay, L = Math.hypot(dx, dy) || 1, o = 0.055;
  const p = at(mx - (dy / L / c) * o, my + (dx / L) * o), q = at(mx + (dy / L / c) * o, my - (dx / L) * o);
  if (!isLand(p) || !isLand(q) || (p === e) !== (q === e) && (p === WILD || q === WILD)) coast.push(ax, ay, bx, by);
  else if (p !== q) border.push(ax, ay, bx, by);
}
for (const v of lakeSegs) coast.push(v);
log('segments: coast', coast.length / 4, 'border', border.length / 4);

fs.writeFileSync(path.join(CACHE, 'ids.raw'), ids);
fs.writeFileSync(path.join(CACHE, 'coast.seg'), Buffer.from(Float64Array.from(coast).buffer));
fs.writeFileSync(path.join(CACHE, 'border.seg'), Buffer.from(Float64Array.from(border).buffer));
log('cached');
