import * as THREE from 'three';
import { LEADERS, type LeaderId } from '../content/leaders';
import { ITEMS, type ItemId } from '../content/items';
import { MARKS } from '../content/marks';
import type { Effects } from './fx';
import { coast, islandMesh, LANDS, PLAIN, roads, scatter, type Isle } from './islands';
import { paint, type Shared } from './materials';
import { dice } from './noise';
import { baseModel, bomberModel, carrierModel, dishModel, HOUSES, jetModel, missileModel, MONUMENTS, pierModel, poleModel, rampModel, rockModel, rubbleModel, satelliteModel, subModel, TREES } from './shapes';

export const SLOTS = 27;
/** People needed to fill a city to its last plot, in millions. */
const FULL = 30;
const Y = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Matrix4();
const q = new THREE.Quaternion();
const p3 = new THREE.Vector3();
const s3 = new THREE.Vector3();

const cache = new Map<string, THREE.BufferGeometry>();
export const shape = (name: string, make: () => THREE.BufferGeometry) => { let g = cache.get(name); if (!g) { g = make(); g.computeBoundingSphere(); cache.set(name, g); } return g; };

function tints(m: THREE.InstancedMesh, n: number) {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3), b = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
  // Instanced colours belong to this mesh, so it needs a geometry of its own that shares the corners.
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'aPaint']) g.setAttribute(k, m.geometry.getAttribute(k));
  g.setAttribute('aTint', a);
  g.setAttribute('aWall', b);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 400);
  m.geometry = g;
  return { roof: a, wall: b };
}
interface Slot { x: number; z: number; a: number; w: number; type: number; index: number; h: number; from: number; now: number; want: number; ruin: number; ruined: boolean }

/** A flag with the nation's colour and mark. */
function flagTexture(id: LeaderId): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 192; c.height = 120;
  const x = c.getContext('2d')!;
  x.fillStyle = LEADERS[id].color;
  x.fillRect(0, 0, 192, 120);
  x.fillStyle = 'rgba(0,0,0,.22)';
  x.fillRect(0, 88, 192, 32);
  x.translate(96 - 44, 12);
  x.scale(1.85, 1.85);
  x.fillStyle = '#fff';
  x.fill(new Path2D(MARKS[id]), 'evenodd');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** The apron: concrete slabs, a runway, hazard paint. */
let apron: THREE.CanvasTexture | null = null;
function apronTexture(): THREE.CanvasTexture {
  if (apron) return apron;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d')!;
  x.fillStyle = '#9c988c';
  x.fillRect(0, 0, 512, 512);
  const roll = dice(5);
  for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { const v = 142 + roll() * 26; x.fillStyle = `rgb(${v},${v - 3},${v - 12})`; x.fillRect(i * 42.7 + 1.5, j * 42.7 + 1.5, 39.7, 39.7); }
  for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(40,38,34,${0.03 + roll() * 0.07})`; x.beginPath(); x.ellipse(roll() * 512, roll() * 512, 6 + roll() * 34, 4 + roll() * 20, roll() * 3, 0, 7); x.fill(); }
  x.fillStyle = '#3d3f43';
  x.fillRect(150, 14, 74, 484);
  x.fillStyle = '#e9e4d4';
  for (let y = 40; y < 480; y += 44) x.fillRect(184, y, 6, 24);
  for (let k = 0; k < 6; k++) { x.fillRect(156 + k * 11, 20, 6, 16); x.fillRect(156 + k * 11, 476, 6, 16); }
  x.strokeStyle = '#d8a81c';
  x.lineWidth = 5;
  x.strokeRect(8, 8, 496, 496);
  apron = new THREE.CanvasTexture(c);
  apron.colorSpace = THREE.SRGBColorSpace;
  apron.anisotropy = 8;
  return apron;
}

/** Everything one nation has on the map. */
export class Realm {
  readonly group = new THREE.Group();
  readonly color: THREE.Color;
  readonly mat: THREE.MeshStandardMaterial;
  readonly sites: THREE.Vector3[];
  readonly base: THREE.Vector3;
  readonly ramp: THREE.Vector3;
  readonly runway: { from: THREE.Vector3; to: THREE.Vector3 };
  readonly pier: THREE.Vector3;
  /** From the middle to the beach on the camera's side. */
  readonly shore: number;
  private slots: Slot[][] = [];
  private houses: { mesh: THREE.InstancedMesh; roof: THREE.InstancedBufferAttribute }[] = [];
  private rubble: THREE.InstancedMesh;
  private dish: THREE.Mesh;
  private flag: THREE.Mesh;
  private mount = new THREE.Group();
  private armed: ItemId | null = null;
  private moving = true;
  private steam = 0;
  pops: number[] = [0, 0, 0, 0, 0];
  first: number[] = [1, 1, 1, 1, 1];
  sick: boolean[] = [false, false, false, false, false];
  /** Seconds each city still burns. */
  burning = [0, 0, 0, 0, 0];

  constructor(readonly id: LeaderId, readonly isle: Isle, s: Shared, ground: THREE.Material, private readonly fx: Effects, detail: 'low' | 'medium' | 'high') {
    const L = LANDS[isle.land];
    this.color = new THREE.Color(LEADERS[id].color);
    this.mat = paint(s, { tint: this.color, rough: 0.55, metal: 0.18 });
    const own = (g: THREE.BufferGeometry, m: THREE.Material = this.mat) => { const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; return x; };
    const land = islandMesh(isle, detail === 'low' ? 96 : detail === 'medium' ? 140 : 190, ground);
    const road = own(roads(isle));
    road.castShadow = false;
    (road.material as THREE.Material) = this.mat;
    this.group.add(land, road);
    this.sites = isle.sites.map(([x, z]) => new THREE.Vector3(x, PLAIN, z));
    this.base = new THREE.Vector3(isle.x, PLAIN, isle.z);
    this.shore = coast(isle, 0);

    // ---- the base
    const base = new THREE.Group();
    base.position.copy(this.base);
    base.rotation.y = isle.turn;
    const side = new THREE.MeshStandardMaterial({ color: 0x77736a, roughness: 0.9 });
    const pad = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.5, 10.4), [side, side, new THREE.MeshStandardMaterial({ map: apronTexture(), roughness: 0.86 }), side, side, side]);
    pad.position.y = -0.1;
    pad.receiveShadow = true;
    const top = 0.15;
    const stuff = own(shape('base', baseModel));
    stuff.position.y = top;
    const ramp = own(shape('ramp', rampModel));
    ramp.position.set(1.5, top, -1.9);
    this.dish = own(shape('dish', dishModel));
    this.dish.position.set(4, 1.4, -1.6);
    const pole = own(shape('pole', poleModel));
    pole.position.set(1.4, top, 3.6);
    const cloth = new THREE.MeshStandardMaterial({ map: flagTexture(id), side: THREE.DoubleSide, roughness: 0.8, emissive: 0xffffff, emissiveMap: flagTexture(id), emissiveIntensity: 0.16 });
    cloth.onBeforeCompile = (sh) => { sh.uniforms.uTime = s.uTime; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position; float wv = uv.x * uv.x; transformed.z += sin(uv.x * 7.0 - uTime * 5.0) * 0.34 * wv; transformed.y -= wv * 0.22 + cos(uv.x * 6.0 - uTime * 4.4) * 0.06 * wv;'); };
    this.flag = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 2.3, 18, 4).translate(1.9, 0, 0), cloth);
    this.flag.castShadow = true;
    this.flag.position.set(1.4, 4.2, 3.6);
    this.mount.position.set(1.5, top, -1.9);
    base.add(pad, stuff, ramp, this.dish, pole, this.flag, this.mount);
    this.group.add(base);
    base.updateMatrixWorld(true);
    // The flag flies towards the right of the picture whichever way the base faces.
    this.flag.rotation.y = -isle.turn;
    this.ramp = this.mount.getWorldPosition(new THREE.Vector3());
    const w = (x: number, z: number) => base.localToWorld(new THREE.Vector3(x, top + 0.45, z));
    this.runway = { from: w(-1.55, 4.4), to: w(-1.55, -4.6) };
    const { x, z, a } = isle.pier;
    const pier = own(shape('pier', pierModel));
    pier.position.set(x, 0.1, z);
    pier.rotation.y = a;
    this.group.add(pier);
    this.pier = new THREE.Vector3(x + Math.sin(a) * 2.6 + Math.cos(a) * 1.9, 0, z + Math.cos(a) * 2.6 - Math.sin(a) * 1.9);
    const fame = own(shape(`fame-${id}`, MONUMENTS[id]!));
    fame.position.set(isle.fame[0], PLAIN - 0.04, isle.fame[1]);
    fame.rotation.y = isle.z > 0 ? 0 : isle.turn * 0.4;
    fame.scale.setScalar(1.25);
    this.group.add(fame);

    // ---- nature
    const trees = scatter(isle, Math.round(L.trees * (detail === 'low' ? 0.45 : detail === 'medium' ? 0.75 : 1)), 1).filter((t) => Math.hypot(t.x - fame.position.x, t.z - fame.position.z) > 2);
    const wood = new THREE.InstancedMesh(shape(`tree-${L.tree}`, TREES[L.tree]), paint(s, { each: true, sway: true, rough: 0.9 }), trees.length);
    const leaf = tints(wood, trees.length);
    const c = new THREE.Color();
    trees.forEach((t, i) => { wood.setMatrixAt(i, tmp.compose(p3.set(t.x, t.y, t.z), q.setFromAxisAngle(Y, t.a), s3.setScalar(t.s * 1.15))); c.set(L.leaf[Math.floor(t.k * L.leaf.length)]!).offsetHSL(0, 0, (t.a / 6.28 - 0.5) * 0.06).toArray(leaf.roof.array, i * 3); });
    const stones = scatter(isle, 46, 2, true);
    const rocks = new THREE.InstancedMesh(shape('rock', rockModel), paint(s, { each: true, rough: 0.95 }), stones.length);
    const grey = tints(rocks, stones.length);
    stones.forEach((t, i) => { rocks.setMatrixAt(i, tmp.compose(p3.set(t.x, t.y, t.z), q.setFromAxisAngle(Y, t.a), s3.setScalar(t.s))); c.set(t.k > 0.5 ? L.rock : L.rock2).toArray(grey.roof.array, i * 3); });
    for (const m of [wood, rocks]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); }

    // ---- cities
    const roll = dice(isle.seed * 3 + 11);
    const count = [0, 0, 0, 0, 0];
    this.sites.forEach((site) => {
      const spots: { x: number; z: number; d: number }[] = [];
      for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const x = i * 1.32 + (roll() - 0.5) * 0.28, z = j * 1.32 + (roll() - 0.5) * 0.28, d = Math.hypot(i, j); if (d < 3.05) spots.push({ x, z, d: d + roll() * 0.7 }); }
      spots.sort((a, b) => a.d - b.d);
      // Which plot fills up at which size: the middle first, but not strictly.
      const list = spots.slice(0, SLOTS).map((o, i): Slot => {
        const type = i < 2 ? 4 : i < 6 ? 3 : i < 13 ? 2 : i < 20 ? 1 : 0;
        const rank = [0.30, 0.16, 0.08, 0.05, 0.02][type]! + (i / SLOTS) * 0.62 + roll() * 0.12;
        return { x: site.x + o.x, z: site.z + o.z, a: Math.floor(roll() * 4) * (Math.PI / 2) + (roll() - 0.5) * 0.08, w: 0.92 + roll() * 0.2, type, index: count[type]!++, h: 0.8 + roll() * 0.42, from: rank * FULL, now: 0, want: 0, ruin: 0, ruined: false };
      });
      this.slots.push(list);
    });
    HOUSES.forEach((make, type) => {
      const n = count[type]!;
      const mesh = new THREE.InstancedMesh(shape(`house${type}`, make), paint(s, { each: true, rough: 0.7 }), n);
      const t = tints(mesh, n);
      for (const l of this.slots) for (const o of l) if (o.type === type) {
        const wall = c.set(type >= 3 && isle.land !== 'savanna' ? [0xc9d4dc, 0xb9c2c9, 0xdcd6c8, 0x9fb2c2][Math.floor(roll() * 4)]! : L.wall[Math.floor(roll() * L.wall.length)]!);
        wall.offsetHSL(0, 0, (roll() - 0.5) * 0.08).toArray(t.wall.array, o.index * 3);
        // One roof in four is in the national colour, so you can tell whose city it is.
        c.set(roll() < 0.26 || type === 4 ? LEADERS[id].color : L.roof[Math.floor(roll() * L.roof.length)]!).toArray(t.roof.array, o.index * 3);
      }
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.houses.push({ mesh, roof: t.roof });
      this.group.add(mesh);
    });
    this.rubble = new THREE.InstancedMesh(shape('rubble', rubbleModel), this.mat, SLOTS * 5);
    this.rubble.castShadow = this.rubble.receiveShadow = true;
    this.rubble.frustumCulled = false;
    this.group.add(this.rubble);
    this.write();
  }
  private write() {
    this.slots.forEach((l, ci) => l.forEach((o, i) => {
      const k = Math.max(0.0001, o.now), wide = o.w * (0.55 + 0.45 * Math.min(1, o.now * 3)) * (o.now < 0.001 ? 0.0001 : 1);
      this.houses[o.type]!.mesh.setMatrixAt(o.index, tmp.compose(p3.set(o.x, PLAIN - 0.05, o.z), q.setFromAxisAngle(Y, o.a), s3.set(wide, o.h * k, wide)));
      const r = Math.max(0.0001, o.ruin);
      this.rubble.setMatrixAt(ci * SLOTS + i, tmp.compose(p3.set(o.x, PLAIN - 0.03, o.z), q.setFromAxisAngle(Y, o.a + i), s3.set(r * 1.3, r * (0.8 + o.type * 0.16), r * 1.3)));
    }));
    for (const h of this.houses) h.mesh.instanceMatrix.needsUpdate = true;
    this.rubble.instanceMatrix.needsUpdate = true;
  }
  /** How many people live in each city now. Buildings rise and fall to match. */
  setPeople(pops: number[], first: number[], sick: boolean[], at_once = false) {
    this.first = first;
    this.sick = sick;
    this.slots.forEach((l, ci) => {
      const pop = pops[ci]!;
      for (const o of l) {
        o.want = pop > 0 && (pop > o.from || o === l[0] || o === l[7] || o === l[14]) ? 0.72 + 0.28 * Math.min(1, pop / 22) : 0;
        if (o.want === 0 && o.now > 0.05) o.ruined = true;
        if (o.want > 0) o.ruined = false;
        if (pop < first[ci]! && o.want === 0 && o.from < first[ci]!) o.ruined = true;
        if (at_once) { o.now = o.want; o.ruin = o.ruined ? 1 : 0; }
      }
    });
    this.pops = [...pops];
    this.moving = true;
    if (at_once) this.write();
  }
  /** Put the weapon everyone can see on the ramp, the runway or the pier. */
  arm(item: ItemId | null) {
    if (item === this.armed) return;
    this.armed = item;
    this.mount.clear();
    if (!item) return;
    const add = (o: THREE.Object3D, world?: THREE.Vector3, yaw = 0) => { if (world) { this.mount.parent!.updateMatrixWorld(true); o.position.copy(this.mount.worldToLocal(world.clone())); o.rotation.y = yaw; } this.mount.add(o); };
    const line = ITEMS[item].line;
    if (line === 'rocket' || item === 'shuttle') { const r = vehicle(this.mat, item); r.position.y = 0.3 + (item === 'shuttle' ? 1.35 : 0.95) * r.scale.y; add(r); }
    else if (line === 'air') { for (const [k, side] of [[0.18, 0], [0.4, 0.8], [0.4, -0.8]] as const) { const j = vehicle(this.mat, item); add(j, this.runway.from.clone().lerp(this.runway.to, k).add(new THREE.Vector3(Math.cos(this.isle.turn) * side, 0, -Math.sin(this.isle.turn) * side)), Math.PI); if (item === 'bomber') break; } }
    else { const v = vehicle(this.mat, item); add(v, this.pier, this.isle.pier.a - this.isle.turn); }
  }
  /** The parked weapon has left. */
  disarm() { this.arm(null); }
  setFlag(on: boolean) { this.flag.visible = on; }
  update(dt: number) {
    this.dish.rotation.y += dt * 0.7;
    if (this.armed) {
      this.steam += dt;
      if (this.steam > 0.24 && ITEMS[this.armed].line !== 'air') { this.steam = 0; if (ITEMS[this.armed].stoppedBy === 'am' || this.armed === 'shuttle') this.fx.particles.emit({ at: this.ramp.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.3, (Math.random() - 0.5) * 0.9)), vel: new THREE.Vector3((Math.random() - 0.3) * 0.9, 0.5, (Math.random() - 0.5) * 0.9), life: 1.6, size: [0.25, 1.1], from: new THREE.Color(0.8, 0.82, 0.84), to: new THREE.Color(0.9, 0.9, 0.9), alpha: 0.32, glow: 0 }); }
    }
    this.sites.forEach((at, i) => {
      if (this.burning[i]! > 0) { this.burning[i]! -= dt; if (Math.random() < dt * 9) this.fx.fire(at, 2.4); if (Math.random() < dt * 5) this.fx.smoke(at, 3, 0.8); }
      else if (this.pops[i]! < this.first[i]! * 0.55 && Math.random() < dt * 0.9) this.fx.smoke(at, 1.9, 0.55);
      if (this.sick[i] && Math.random() < dt * 5) this.fx.haze(at.clone().setY(PLAIN + 0.9), 3.4, new THREE.Color(0.42, 0.72, 0.12));
    });
    if (!this.moving) return false;
    let busy = false;
    for (const l of this.slots) for (const o of l) {
      const d = o.want - o.now, r = (o.ruined ? 1 : 0) - o.ruin;
      if (Math.abs(d) > 0.004) { o.now = d < 0 ? Math.max(o.want, o.now - dt * (0.7 + o.h)) : o.now + d * Math.min(1, dt * 2.6); busy = true; if (d < 0 && Math.random() < dt * 5) this.fx.smoke(p3.set(o.x, PLAIN + 0.2, o.z).clone(), 0.9, 0.3); } else o.now = o.want;
      if (Math.abs(r) > 0.004) { o.ruin += r * Math.min(1, dt * 3); busy = true; } else o.ruin = o.ruined ? 1 : 0;
    }
    this.write();
    this.moving = busy;
    return true;
  }
  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (![...cache.values()].includes(m.geometry)) m.geometry.dispose();
      for (const x of [m.material].flat()) { if (x !== this.mat && (x as THREE.MeshStandardMaterial).map && (x as THREE.MeshStandardMaterial).map !== apron) (x as THREE.MeshStandardMaterial).map!.dispose(); if (!x.userData.keep) x.dispose(); }
      (m as THREE.InstancedMesh).isInstancedMesh && (m as THREE.InstancedMesh).dispose();
    });
  }
}

/** Something that moves, nose along +z (rockets: along +y). */
export function vehicle(mat: THREE.Material, item: ItemId | 'interceptor'): THREE.Mesh {
  const [name, make, size]: [string, () => THREE.BufferGeometry, number] = item === 'interceptor' ? ['missile', missileModel, 0.45]
    : item === 'jet' ? ['jet', jetModel, 0.62] : item === 'bomber' ? ['bomber', bomberModel, 0.95] : item === 'sub' ? ['sub', subModel, 1.5] : item === 'carrier' ? ['carrier', carrierModel, 1.5]
      : item === 'satellite' ? ['satellite', satelliteModel, 1.4] : ['missile', missileModel, item === 'shuttle' ? 2.1 : 0.95 + ITEMS[item].level * 0.17];
  const m = new THREE.Mesh(shape(name, make), mat);
  m.scale.setScalar(size);
  m.castShadow = true;
  return m;
}
