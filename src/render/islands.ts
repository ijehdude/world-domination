import * as THREE from 'three';
import type { Land } from '../content/leaders';
import { dice, fbm, noise, ridge, step } from './noise';
import type { TreeKind } from './shapes';

/** Where the five nations sit: the first is the player's, in the middle. */
export const SEATS: readonly (readonly [number, number])[] = [[0, 0], [-50, -45], [50, -45], [50, 45], [-50, 45]];
export const PLAIN = 2.0;
export const REACH = 118;

interface Look { grass: number; grass2: number; dry: number; rock: number; rock2: number; sand: number; top: number; topAt: number; hills: number; peaks: number; tree: TreeKind; leaf: number[]; trees: number; wall: number[]; roof: number[]; terraces?: boolean; mesas?: boolean; beach: number }
export const LANDS: Record<Land, Look> = {
  meadow: { grass: 0x5f8f3a, grass2: 0x7fa64a, dry: 0xa8a75a, rock: 0x8a7f6c, rock2: 0x5e574b, sand: 0xd9c493, top: 0x9aa36a, topAt: 9, hills: 3.4, peaks: 2, tree: 'round', leaf: [0x3f7a2c, 0x5a8f35, 0x77a040], trees: 420, wall: [0xe9e2d2, 0xd8cdb8, 0xb9826a, 0xcfd6dc], roof: [0x9c4a35, 0x5c6670, 0x7a5a48], beach: 0.55 },
  alpine: { grass: 0x4f8a48, grass2: 0x76a85a, dry: 0x8f9a62, rock: 0x8d9096, rock2: 0x5d6168, sand: 0xbfb8a6, top: 0xf4f7fa, topAt: 6.4, hills: 3.6, peaks: 9.5, tree: 'pine', leaf: [0x24533a, 0x2f6642, 0x3f7748], trees: 520, wall: [0xf1ebdd, 0xe6d5b4, 0xd6c0a8, 0xe9e9e6], roof: [0x8c3b2e, 0x6d4336, 0x4d5a63], beach: 0.2 },
  snow: { grass: 0xe6edf2, grass2: 0xd3dee7, dry: 0xb7c2ba, rock: 0x7a7f88, rock2: 0x4d525c, sand: 0x9aa2a6, top: 0xffffff, topAt: 5, hills: 3, peaks: 5.5, tree: 'pine', leaf: [0x2b4d45, 0x3b5d54, 0xc9d8de], trees: 480, wall: [0xc9b9a0, 0xa9b0b8, 0xd6c79f, 0x9f6b58], roof: [0xe8eef3, 0xc9d3dc, 0x5e6a72], beach: 0.15 },
  maple: { grass: 0x7f9440, grass2: 0xa39a45, dry: 0xc08a3e, rock: 0x7d7668, rock2: 0x504b42, sand: 0xcbb98d, top: 0x8f9a5a, topAt: 10, hills: 2.4, peaks: 10, tree: 'round', leaf: [0xb5371f, 0xd3631f, 0xdc9a2b, 0x6f8f3a], trees: 470, wall: [0xe9dfca, 0xd9c7a6, 0xc4503a, 0xd8d3c6], roof: [0x3f4a4f, 0x2e5b4e, 0x6b3a2c], beach: 0.35 },
  monsoon: { grass: 0x3f8f3f, grass2: 0x6fb14a, dry: 0xb7b04f, rock: 0x9a6b4c, rock2: 0x66442f, sand: 0xe3cb96, top: 0x5d9a4a, topAt: 9, hills: 5.4, peaks: 2.5, tree: 'palm', leaf: [0x2f7a34, 0x4d9a3a, 0x7fae3f], trees: 430, wall: [0xf3e4c8, 0xe8b9a0, 0xf1d08f, 0xe7eef0], roof: [0xc25a3a, 0xe0a23c, 0x9c3f6a], terraces: true, beach: 0.6 },
  savanna: { grass: 0xc2a14d, grass2: 0xb58b3f, dry: 0xd4b765, rock: 0xb5673c, rock2: 0x7c4327, sand: 0xe7cf98, top: 0xc98a52, topAt: 7, hills: 1.8, peaks: 7, tree: 'flat', leaf: [0x6f7f32, 0x8a8f3a, 0x55702f], trees: 260, wall: [0xe6c79a, 0xd9a877, 0xf0e2c6, 0xc98a5e], roof: [0xa85a32, 0x7a4a2d, 0xd98a3a], mesas: true, beach: 0.6 },
  jungle: { grass: 0x2f6f2f, grass2: 0x4a8a34, dry: 0x7b9a3c, rock: 0x6a6a5a, rock2: 0x3f4038, sand: 0xe0cf9c, top: 0x3f7a3a, topAt: 12, hills: 4.4, peaks: 6, tree: 'jungle', leaf: [0x1f5a2a, 0x2f7431, 0x4c8a34, 0x6a9a2f], trees: 760, wall: [0xf0c15a, 0xe67f5c, 0x7fc4b0, 0xf2e8d5], roof: [0xb5482f, 0x8a3a2c, 0x476a5c], beach: 0.5 },
  coral: { grass: 0x6fae6a, grass2: 0x9cc77a, dry: 0xd9cf95, rock: 0xcbbf9f, rock2: 0x8f866d, sand: 0xf3e6c2, top: 0x8fc07a, topAt: 9, hills: 1.8, peaks: 1.5, tree: 'palm', leaf: [0x3a9a5a, 0x5cb06a, 0x8ac06a], trees: 380, wall: [0xf6f8f7, 0xd9eef0, 0xbfe0e6, 0xe9dfd2], roof: [0x2f8f97, 0x4a5f73, 0xf2f2ee], beach: 0.95 },
};

export interface Isle {
  seat: number; land: Land; seed: number; x: number; z: number; r: number;
  /** Five city centres, the middle of the base, the pier and the direction it points, all in world units. */
  sites: [number, number][]; pad: [number, number]; fame: [number, number]; turn: number; pier: { x: number; z: number; a: number };
}
export function layout(seat: number, land: Land, seed: number): Isle {
  const [x, z] = SEATS[seat]!;
  const r = seat ? 24 : 26;
  const roll = dice(seed * 7 + seat);
  // The base faces the middle of the world, so that everyone's rockets are on show.
  const turn = seat ? Math.atan2(-x, -z) : 0;
  const off = seat ? turn + Math.PI / 5 : Math.PI;
  const sites = Array.from({ length: 5 }, (_, i): [number, number] => { const a = off + (i * Math.PI * 2) / 5 + (roll() - 0.5) * 0.16; const d = r * (0.62 + roll() * 0.05); return [x + Math.sin(a) * d, z + Math.cos(a) * d]; });
  const isle: Isle = { seat, land, seed, x, z, r, sites, pad: [x, z], fame: [x + Math.sin(turn) * 9.2, z + Math.cos(turn) * 9.2], turn, pier: { x, z, a: off + Math.PI / 5 + (seat ? -Math.PI * 0.4 : 0) } };
  const { a } = isle.pier, d = coast(isle, a);
  isle.pier.x = x + Math.sin(a) * (d + 1.6);
  isle.pier.z = z + Math.cos(a) * (d + 1.6);
  return isle;
}

/** How far the land goes in one direction: out from the middle until the ground runs out. */
export function coast(isle: Isle, a: number): number {
  let d = isle.r * 0.6;
  while (d < isle.r * 1.4 && groundAt(isle, isle.x + Math.sin(a) * d, isle.z + Math.cos(a) * d) > 0.1) d += 0.5;
  return d;
}
const near = (isle: Isle, x: number, z: number) => {
  let flat = 1 - step(6.4, 9.2, Math.hypot(x - isle.pad[0], z - isle.pad[1]));
  flat = Math.max(flat, 1 - step(2.2, 4.4, Math.hypot(x - isle.fame[0], z - isle.fame[1])));
  for (const [sx, sz] of isle.sites) flat = Math.max(flat, 1 - step(3.9, 6.6, Math.hypot(x - sx, z - sz)));
  return flat;
};
/** Height of the ground, below zero under the sea. */
export function groundAt(isle: Isle, x: number, z: number): number {
  const L = LANDS[isle.land];
  const dx = x - isle.x, dz = z - isle.z, d = Math.hypot(dx, dz), s = isle.seed;
  if (d > isle.r * 2.1) return -7;
  const ux = d > 0.01 ? dx / d : 0, uz = d > 0.01 ? dz / d : 0;
  const edge = isle.r * (0.86 + 0.27 * fbm(ux * 1.5 + 9, uz * 1.5 + 9, s, 3) + 0.05 * (noise(ux * 9 + 20, uz * 9 + 20, s + 5) - 0.5)) + (fbm(x * 0.16, z * 0.16, s + 8, 3) - 0.5) * 2.4;
  const k = edge - d;
  if (k < 0) return -7 * (1 - Math.exp(k / (4 + L.beach * 5))) - 0.05;
  const beach = step(0.62 - L.beach * 0.55, 0.78 - L.beach * 0.5, noise(ux * 2.2 + 5, uz * 2.2 + 5, s + 3));
  const shelf = (1 - beach) * step(0, 1.5, k) * PLAIN + beach * (step(0, 6.5, k) * PLAIN * 0.9 + step(0, 1.2, k) * PLAIN * 0.1);
  const flat = near(isle, x, z);
  const inland = step(1.4, 7.5, k) * (1 - flat);
  let up = 0;
  if (inland > 0) {
    up = Math.max(0, fbm(x * 0.085, z * 0.085, s + 21, 4) - 0.3) * L.hills * 1.9;
    const m = ridge(x * 0.052, z * 0.052, s + 40, 4) * step(0.42, 0.72, noise(x * 0.06, z * 0.06, s + 61));
    up += L.mesas ? step(0.32, 0.4, m) * L.peaks * (0.42 + 0.4 * noise(x * 0.05, z * 0.05, s + 77)) + step(0.55, 0.62, m) * 1.4 : m * m * L.peaks * 1.55;
    up *= inland;
    if (L.terraces) { const t = up / 0.62; up = (Math.floor(t) + step(0.72, 1, t - Math.floor(t))) * 0.62; }
  }
  return shelf + up;
}

const col = (h: number) => new THREE.Color(h);
/** One island as a mesh, coloured by height, slope and what grows there. */
export function islandMesh(isle: Isle, segs: number, mat: THREE.Material): THREE.Mesh {
  const L = LANDS[isle.land];
  const size = isle.r * 3.1;
  const g = new THREE.PlaneGeometry(size, size, segs, segs).rotateX(-Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, groundAt(isle, isle.x + p.getX(i), isle.z + p.getZ(i)));
  g.computeVertexNormals();
  const n = g.getAttribute('normal');
  const c = new Float32Array(p.count * 3);
  const [grass, grass2, dry, rock, rock2, sand, top] = [L.grass, L.grass2, L.dry, L.rock, L.rock2, L.sand, L.top].map(col) as [THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color];
  const paved = col(0x8e897c).lerp(grass, 0.18);
  const t = new THREE.Color();
  const r = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = isle.x + p.getX(i), z = isle.z + p.getZ(i), y = p.getY(i), up = n.getY(i);
    const a = fbm(x * 0.12, z * 0.12, isle.seed + 90, 3);
    t.copy(grass).lerp(grass2, step(0.35, 0.65, a)).lerp(dry, step(0.6, 0.85, fbm(x * 0.07, z * 0.07, isle.seed + 95, 3)) * 0.8);
    const f = near(isle, x, z);
    if (f > 0) t.lerp(dry, f * 0.22);
    // Streets and yards.
    for (const [sx, sz] of isle.sites) { const d = Math.hypot(x - sx, z - sz) + (a - 0.5) * 1.6; if (d < 5) t.lerp(paved, (1 - step(3.4, 5, d)) * 0.82); }
    r.copy(rock).lerp(rock2, noise(x * 0.3, z * 0.3, 7));
    t.lerp(r, 1 - step(0.62, 0.86, up));
    t.lerp(top, step(L.topAt - 0.8, L.topAt + 0.9, y + (a - 0.5) * 2) * step(0.45, 0.72, up));
    t.lerp(sand, (1 - step(0.5, 1.15 + L.beach * 0.35, y)) * step(0.5, 0.86, up + (y < 0.4 ? 0.3 : 0)));
    if (y < 0) t.lerp(col(0x2a5a5a), Math.min(1, -y / 4));
    c.set([t.r, t.g, t.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  // Drop everything well under water: the sea hides it.
  const idx = g.getIndex()!;
  const keep: number[] = [];
  for (let i = 0; i < idx.count; i += 3) { const [q, w, e] = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)]; if (Math.max(p.getY(q), p.getY(w), p.getY(e)) > -3) keep.push(q, w, e); }
  g.setIndex(keep);
  const m = new THREE.Mesh(g, mat);
  m.position.set(isle.x, 0, isle.z);
  m.receiveShadow = m.castShadow = true;
  return m;
}

/** A strip of road that follows the ground from the base to a city. */
export function roads(isle: Isle): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], paint: number[] = [];
  const strip = (from: [number, number], to: [number, number], wide: number, bend: number) => {
    const n = 26;
    const dx = to[0] - from[0], dz = to[1] - from[1], len = Math.hypot(dx, dz), px = -dz / len, pz = dx / len;
    const at = (i: number) => { const t = i / n; const w = Math.sin(t * Math.PI) * bend; return [from[0] + dx * t + px * w, from[1] + dz * t + pz * w] as const; };
    let last: number[] | null = null;
    for (let i = 0; i <= n; i++) {
      const [x, z] = at(i), y = groundAt(isle, x, z) + 0.05;
      const row = [x + px * wide, Math.max(y, groundAt(isle, x + px * wide, z + pz * wide) + 0.05), z + pz * wide, x - px * wide, Math.max(y, groundAt(isle, x - px * wide, z - pz * wide) + 0.05), z - pz * wide];
      if (last) { pos.push(...last.slice(0, 3), ...row.slice(0, 3), ...last.slice(3), ...last.slice(3), ...row.slice(0, 3), ...row.slice(3)); for (let k = 0; k < 6; k++) { nor.push(0, 1, 0); paint.push(0.09, 0.09, 0.095, 0); } }
      last = row;
    }
  };
  isle.sites.forEach((s, i) => {
    strip(isle.pad, s, 0.3, i % 2 ? 1.1 : -1.1);
    const nxt = isle.sites[(i + 1) % 5]!;
    if (i % 2 === 0) strip(s, nxt, 0.2, -2.2);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint, 4));
  return g;
}

/** Places where a tree or a rock could stand. */
export function scatter(isle: Isle, count: number, seed: number, rocks = false): { x: number; y: number; z: number; s: number; a: number; k: number }[] {
  const L = LANDS[isle.land];
  const roll = dice(isle.seed * 13 + seed);
  const out: { x: number; y: number; z: number; s: number; a: number; k: number }[] = [];
  for (let i = 0; i < count * 7 && out.length < count; i++) {
    const a = roll() * Math.PI * 2, d = Math.sqrt(roll()) * isle.r * 1.02, x = isle.x + Math.sin(a) * d, z = isle.z + Math.cos(a) * d;
    const y = groundAt(isle, x, z);
    if (y < (rocks ? 0.15 : 0.8) || near(isle, x, z) > 0.12) continue;
    const slope = Math.abs(groundAt(isle, x + 0.5, z) - y) + Math.abs(groundAt(isle, x, z + 0.5) - y);
    if (rocks ? slope < 0.35 && roll() < 0.8 : slope > 0.55 || y > L.topAt + 1) continue;
    // Woods, not wallpaper.
    if (!rocks && fbm(x * 0.13, z * 0.13, isle.seed + 200, 3) < 0.44 && roll() < 0.86) continue;
    if (isle.sites.some((s) => { const dx = s[0] - isle.pad[0], dz = s[1] - isle.pad[1], t = Math.max(0, Math.min(1, ((x - isle.pad[0]) * dx + (z - isle.pad[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - isle.pad[0] - dx * t, z - isle.pad[1] - dz * t) < 1.9 && t > 0.2 && t < 0.8 && roll() < 0.9; })) continue;
    out.push({ x, y: y - 0.04, z, s: 0.75 + roll() * 0.75, a: roll() * 6.28, k: roll() });
  }
  return out;
}

/** Depth of the sea, for colour and surf. */
export function depthTexture(isles: Isle[], islets: Isle[], n: number): THREE.DataTexture {
  const d = new Uint8Array(n * n * 4);
  const all = [...isles, ...islets];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n * 2 - 1) * REACH, z = ((j + 0.5) / n * 2 - 1) * REACH;
    let y = -7;
    for (const s of all) if (Math.abs(x - s.x) < s.r * 2.1 && Math.abs(z - s.z) < s.r * 2.1) y = Math.max(y, groundAt(s, x, z));
    const v = Math.max(0, Math.min(1, (y + 7) / 8)) * 255;
    d.set([v, v, v, 255], (j * n + i) * 4);
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
/** Bare rocks between the nations, so the sea is not empty. */
export function islets(seed: number, used: number): Isle[] {
  const spots: [number, number, number][] = [[0, -47, 5], [-52, 2, 4.4], [53, -3, 5], [4, 49, 4.6], [-27, -78, 4], [80, 22, 4.2], [-82, -18, 4.4], [30, 80, 3.8]];
  for (let s = used; s < 5; s++) spots.push([SEATS[s]![0], SEATS[s]![1], 9]);
  const kinds: Land[] = ['coral', 'jungle', 'alpine', 'savanna', 'meadow'];
  return spots.map(([x, z, r], i) => ({ seat: -1, land: kinds[(seed + i) % kinds.length]!, seed: seed + 400 + i * 7, x, z, r, sites: [], pad: [1e5, 1e5], fame: [1e5, 1e5], turn: 0, pier: { x, z, a: 0 } }));
}
