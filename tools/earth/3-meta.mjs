// Stage 3: strategic metadata (anchors, areas, adjacency, ports, cities, placement spots) -> src/generated/world.json
// usage: node 3-meta.mjs <naturalearth dir> <cache dir> <world.json out>
import fs from 'node:fs'; import path from 'node:path';
import { REGIONS, SEAS, STRAITS, CANALS, LAKE, CITY_NAMES, CITY_SKIP } from './partition.mjs';
import { KM, D2R, readJSON, lonOf, latOf, xOf, yOf, unit, arcKm } from './lib.mjs';
const [NE, CACHE, META] = process.argv.slice(2);
const W = 8192, H = 4096, t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a);
const ids = fs.readFileSync(path.join(CACHE, 'ids.raw')), N = REGIONS.length, idIdx = new Map(REGIONS.map((r) => [r.id, r.index]));
const at = (lon, lat) => ids[Math.max(0, Math.min(H - 1, Math.round(yOf(lat, H)))) * W + (((Math.round(xOf(lon, W)) % W) + W) % W)];
// Strategic metadata --------------------------------------------------------
const w = 2048, h = 1024, small = new Uint8Array(w * h);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) small[y * w + x] = ids[(y * 4 + 2) * W + x * 4 + 2];
const inner = new Float32Array(w * h).fill(1e6); // km to the nearest pixel of another id (chamfer)
{
  const py = (180 / h) * KM, g = (x, y) => (y < 0 || y >= h ? -1 : small[y * w + ((x + w) % w)]), v = (x, y) => (y < 0 || y >= h ? 1e6 : inner[y * w + ((x + w) % w)]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = small[y * w + x]; if (g(x + 1, y) !== a || g(x - 1, y) !== a || g(x, y + 1) !== a || g(x, y - 1) !== a) inner[y * w + x] = py / 2; }
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) { const px = py * Math.max(0.05, Math.cos(latOf(y, h) * D2R)), dg = Math.hypot(px, py); for (let x = 0; x < w; x++) { const k = y * w + x; inner[k] = Math.min(inner[k], v(x - 1, y) + px, v(x, y - 1) + py, v(x - 1, y - 1) + dg, v(x + 1, y - 1) + dg); } }
    for (let y = h - 1; y >= 0; y--) { const px = py * Math.max(0.05, Math.cos(latOf(y, h) * D2R)), dg = Math.hypot(px, py); for (let x = w - 1; x >= 0; x--) { const k = y * w + x; inner[k] = Math.min(inner[k], v(x + 1, y) + px, v(x, y + 1) + py, v(x + 1, y + 1) + dg, v(x - 1, y + 1) + dg); } }
  }
}
const land = new Map(), addLen = (m, a, b, km, lon, lat) => { const k = a * 256 + b; let e = m.get(k); if (!e) m.set(k, (e = { km: 0, v: [0, 0, 0] })); e.km += km; const u = unit(lat, lon); e.v[0] += u[0] * km; e.v[1] += u[1] * km; e.v[2] += u[2] * km; };
const coastPx = new Map();
for (let y = 0; y < H - 1; y++) { const lat = latOf(y, H), c = Math.cos(lat * D2R), kmy = (180 / H) * KM, kmx = kmy * c; for (let x = 0; x < W; x++) { const k = y * W + x, a = ids[k]; for (const [q, km] of [[y * W + ((x + 1) % W), kmy], [k + W, kmx]]) { const b = ids[q]; if (a === b) continue; addLen(land, a, b, km, lonOf(x, W), lat); addLen(land, b, a, km, lonOf(x, W), lat);
  const R = a <= N ? a : b <= N ? b : 0, S = a > 100 && a < LAKE ? a : b > 100 && b < LAKE ? b : 0; if (R && S) { const kk = R * 256 + S; (coastPx.get(kk) ?? coastPx.set(kk, []).get(kk)).push([lat, lonOf(x, W)]); } } } }
const toLL = (v) => { const L = Math.hypot(...v); return [+(Math.asin(v[2] / L) / D2R).toFixed(2), +(Math.atan2(v[1], v[0]) / D2R).toFixed(2)]; };
const places = readJSON(path.join(NE, 'places_10m.geojson')).features.map((f) => ({ n: CITY_NAMES[f.properties.name] ?? f.properties.name.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').replace(/, D\.C\.$/, ''), p: f.properties.pop_max, la: f.geometry.coordinates[1], lo: f.geometry.coordinates[0] })).sort((a, b) => b.p - a.p);
const px = Array.from({ length: 256 }, () => []); for (let k = 0; k < w * h; k++) px[small[k]].push(k);
const cityOf = Array.from({ length: N + 1 }, () => []);
for (const c of places) { if (CITY_SKIP.has(c.n)) continue; let i = at(c.lo, c.la); if (!(i >= 1 && i <= N)) { for (let r = 1; r < 5 && !(i >= 1 && i <= N); r++) for (let a = 0; a < 8; a++) { const j = at(c.lo + Math.cos(a * 0.785) * r * 0.06, c.la + Math.sin(a * 0.785) * r * 0.06); if (j >= 1 && j <= N) { i = j; break; } } } if (i >= 1 && i <= N && cityOf[i].length < 40) cityOf[i].push(c); }
const analyse = (index, minGap, count) => {
  const P = px[index]; let area = 0; const cen = [0, 0, 0];
  for (const k of P) { const la = latOf((k / w) | 0, h), c = Math.cos(la * D2R), u = unit(la, lonOf(k % w, w)); area += c; for (let i = 0; i < 3; i++) cen[i] += u[i] * c; }
  const c0 = toLL(cen); let best = -1e9, bk = P[0]; const span = Math.sqrt(area) * (180 / h) * KM;
  const LL = (k) => [latOf((k / w) | 0, h), lonOf(k % w, w)];
  for (const k of P) { const s = inner[k] - 0.16 * arcKm(LL(k), c0); if (s > best) { best = s; bk = k; } }
  const anchor = LL(bk), d = P.map((k) => arcKm(LL(k), anchor)), sorted = Float64Array.from(d).sort();
  const cand = P.map((k, i) => [k, d[i]]).filter(([k, dd]) => inner[k] > Math.min(55, inner[bk] * 0.45) && dd < sorted[Math.floor(sorted.length * 0.9)] + 1).sort((a, b) => a[1] - b[1]);
  let gap = minGap(span), spots = []; for (let tries = 0; tries < 6 && spots.length < count; tries++, gap *= 0.8) { spots = []; for (const [k] of cand) { const q = LL(k); if (spots.every((s) => arcKm(s, q) >= gap)) { spots.push(q); if (spots.length >= count) break; } } }
  return { area: Math.round(area * ((180 / h) * KM) ** 2 / 1000), anchor: anchor.map((v) => +v.toFixed(2)), radius: Math.round(sorted[Math.floor(sorted.length * 0.92)] || 60), inner: Math.round(inner[bk]), spots: spots.map((s) => s.map((v) => +v.toFixed(2))) };
};
const nbrs = (a, test, min) => [...land].filter(([k, e]) => (k >> 8) === a && test(k & 255) && e.km >= min).map(([k, e]) => ({ b: k & 255, km: Math.round(e.km), at: toLL(e.v) }));
const nameOf = (i) => (i <= N ? REGIONS[i - 1].id : SEAS[i - 101].id), isSea = (i) => i > 100 && i < LAKE;
const regions = REGIONS.map((r) => {
  const m = analyse(r.index, (s) => Math.min(230, s * 0.26), 12), cs = cityOf[r.index], chosen = [];
  for (const c of cs) { if (chosen.length >= 3) break; if (chosen.every((q) => arcKm([q.la, q.lo], [c.la, c.lo]) > Math.min(420, Math.sqrt(m.area * 1000) * 0.33))) chosen.push(c); }
  const links = Object.fromEntries(nbrs(r.index, (b) => b >= 1 && b <= N, 40).map((e) => [nameOf(e.b), e.at]));
  const ports = {}; for (const e of nbrs(r.index, isSea, 140)) { const list = coastPx.get(r.index * 256 + e.b), ref = chosen[0] ? [chosen[0].la, chosen[0].lo] : m.anchor; let b = 1e9, q = list[0]; for (const p of list) { const dd = arcKm(p, ref); if (dd < b) { b = dd; q = p; } } ports[nameOf(e.b)] = q.map((v) => +v.toFixed(2)); }
  return { id: r.id, index: r.index, ...m, cities: chosen.map((c) => [c.n, +c.la.toFixed(2), +c.lo.toFixed(2), Math.round(c.p / 1e4) / 100]), links, ports };
});
const strait = (a, b, name) => { const A = regions[idIdx.get(a) - 1], B = regions[idIdx.get(b) - 1]; let best = 1e9, at = null; const pa = px[A.index].filter((k) => inner[k] < 30), pb = px[B.index].filter((k) => inner[k] < 30); for (const i of pa) { const la = latOf((i / w) | 0, h), lo = lonOf(i % w, w); for (const j of pb) { const lb = latOf((j / w) | 0, h); if (Math.abs(la - lb) > 12) continue; const lo2 = lonOf(j % w, w), d = Math.hypot((la - lb), (((lo - lo2 + 540) % 360) - 180) * Math.cos(la * D2R)); if (d < best) { best = d; at = [[+la.toFixed(2), +lo.toFixed(2)], [+lb.toFixed(2), +lo2.toFixed(2)]]; } } } return { a, b, name, km: Math.round(best * KM), at }; };
const straits = STRAITS.map((s) => strait(...s));
const seas = SEAS.map((s) => { const m = analyse(s.index, (sp) => Math.min(520, sp * 0.2), 9); return { id: s.id, index: s.index, area: m.area, anchor: m.anchor, radius: m.radius, spots: m.spots, links: Object.fromEntries(nbrs(s.index, isSea, 60).map((e) => [nameOf(e.b), e.at])) }; });
const world = { width: W, height: H, coastKm: 40, borderKm: 120, regions, seas, straits, canals: CANALS.map(([region, a, b, name]) => ({ region, a, b, name })) };
fs.writeFileSync(META, JSON.stringify(world));
log('meta written', (fs.statSync(META).size / 1024).toFixed(0) + 'KB');
for (const r of regions) console.log(`${String(r.index).padStart(2)} ${r.id.padEnd(18)} ${String(r.area).padStart(6)}k km2  @${r.anchor}  r${r.radius} in${r.inner} spots${r.spots.length}  cities:${r.cities.map((c) => c[0]).join('/')}  land:${Object.keys(r.links).join(',')}  sea:${Object.keys(r.ports).join(',')}`);
for (const s of seas) console.log(`~ ${s.id.padEnd(20)} @${s.anchor} spots${s.spots.length} -> ${Object.keys(s.links).join(',')}`);
for (const s of straits) console.log(`= ${s.name}: ${s.a} - ${s.b} ${s.km}km`);
