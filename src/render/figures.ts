import * as THREE from 'three';
import { BUILDING_LIST, LAND_UNITS, SEA_UNITS, type BuildingType, type UnitType } from '../content/units';
import { GEO, type RegionGeo } from './assets';
import type { Globe } from './globe';
import { dirOf, ease, frameAt, slerpDir, type LatLon } from './geo';
import { BUILDING_MODELS, jetModel, miniMaterial, missileModel, satelliteModel, UNIT_MODELS } from './models';

export type FigureKind = UnitType | BuildingType | 'jet' | 'missile' | 'satellite';
export interface Placed { kind: FigureKind; at: LatLon; heading: number; size: number; color: THREE.Color; sea?: boolean }
interface Mover { kind: FigureKind; color: THREE.Color; from: THREE.Vector3; to: THREE.Vector3; size: number; t: number; dur: number; hop: number; delay: number; tumble: boolean; done: () => void; onStep?: (p: THREE.Vector3, k: number) => void }

const SCALE: Partial<Record<FigureKind, number>> = { armor: 0.92, titan: 0.72, warship: 0.86, submarine: 0.8, carrier: 0.8, factory: 0.7, lab: 0.68, rig: 0.7, mine: 0.72, fort: 0.72, flak: 0.8, shipyard: 0.75, silo: 0.74, media: 0.66, spaceport: 0.8, jet: 1, missile: 0.9, satellite: 1 };

/** Every miniature on the map, one draw call per kind. */
export class Figures {
  readonly group = new THREE.Group();
  readonly uniforms: Record<string, THREE.IUniform>;
  private meshes = new Map<FigureKind, THREE.InstancedMesh>();
  private fixed = new Map<FigureKind, number>();
  private movers: Mover[] = [];
  /** Hardware in orbit, one entry per satellite. */
  satellites: { color: THREE.Color; phase: number; tilt: number; speed: number }[] = [];
  private clock = 0;
  private shadows: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  constructor(private readonly globe: Globe) {
    this.uniforms = { uSun: globe.uniforms.uSun!, uWinter: globe.uniforms.uWinter!, uGrow: { value: 1 } };
    const mat = miniMaterial(this.uniforms);
    const make = (k: FigureKind, g: THREE.BufferGeometry, cap: number) => {
      const x = new THREE.InstancedMesh(g, mat, cap);
      x.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      x.count = 0;
      x.frustumCulled = false;
      x.renderOrder = 5;
      this.meshes.set(k, x);
      this.group.add(x);
    };
    for (const u of LAND_UNITS) make(u, UNIT_MODELS[u](), 420);
    for (const u of SEA_UNITS) make(u, UNIT_MODELS[u](), 160);
    for (const b of BUILDING_LIST) make(b, BUILDING_MODELS[b](), 200);
    make('jet', jetModel(), 60);
    make('missile', missileModel(), 40);
    make('satellite', satelliteModel(), 30);
    // Soft contact shadows, drawn just before the figures.
    const disc = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.shadows = new THREE.InstancedMesh(disc, new THREE.ShaderMaterial({ uniforms: this.uniforms, transparent: true, depthWrite: false, depthTest: false, vertexShader: 'uniform float uGrow; varying vec2 vP; varying float vF; void main() { vP = position.xz * 2.0; vec4 w = instanceMatrix * vec4(position * uGrow, 1.0); vF = smoothstep(0.1, 0.3, dot(normalize(w.xyz), normalize(cameraPosition - w.xyz))); gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'varying vec2 vP; varying float vF; void main() { float a = smoothstep(1.0, 0.15, length(vP)) * 0.42 * vF; if (a < 0.01) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, a); }' }), 1400);
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 4;
    this.group.add(this.shadows);
  }
  private pose(up: THREE.Vector3, radius: number, heading: number, size: number, pitch = 0): THREE.Matrix4 {
    const { east, north } = frameAt(up);
    const f = north.multiplyScalar(Math.cos(heading)).addScaledVector(east, Math.sin(heading));
    const r = new THREE.Vector3().crossVectors(up, f);
    const u = up.clone();
    if (pitch) { const c = Math.cos(pitch); const s = Math.sin(pitch); const f2 = f.clone().multiplyScalar(c).addScaledVector(u, s); u.multiplyScalar(c).addScaledVector(f, -s); f.copy(f2); }
    return this.m.makeBasis(r, u, f).scale(new THREE.Vector3(size, size, size)).setPosition(up.x * radius, up.y * radius, up.z * radius);
  }
  sync(list: Placed[]) {
    const n = new Map<FigureKind, number>();
    let sh = 0;
    for (const p of list) {
      const mesh = this.meshes.get(p.kind)!;
      const i = n.get(p.kind) ?? 0;
      if (i >= mesh.instanceMatrix.count - 20) continue;
      const up = dirOf(p.at[0], p.at[1]);
      const rad = p.sea ? 1.0004 : this.globe.radiusAt(p.at[0], p.at[1]) + 0.0002;
      const size = p.size * (SCALE[p.kind] ?? 1);
      mesh.setMatrixAt(i, this.pose(up, rad, p.heading, size));
      mesh.instanceColor!.setXYZ(i, p.color.r, p.color.g, p.color.b);
      n.set(p.kind, i + 1);
      if (sh < 1390) this.shadows.setMatrixAt(sh++, this.pose(up, rad + 0.0002, p.heading, size * (p.kind === 'carrier' ? 4.4 : SEA_UNITS.includes(p.kind as never) ? 3.4 : BUILDING_LIST.includes(p.kind as never) ? 3.3 : p.kind === 'armor' || p.kind === 'titan' ? 2.9 : 1.9)));
    }
    for (const [k, mesh] of this.meshes) {
      this.fixed.set(k, n.get(k) ?? 0);
      mesh.count = n.get(k) ?? 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
    this.shadows.count = sh;
    this.shadows.instanceMatrix.needsUpdate = true;
  }
  /** Send a figure across the map. Resolves when it arrives. */
  travel(o: { kind: FigureKind; color: THREE.Color; from: THREE.Vector3; to: THREE.Vector3; size: number; dur: number; hop?: number; delay?: number; tumble?: boolean; onStep?: (p: THREE.Vector3, k: number) => void }): Promise<void> {
    return new Promise((done) => this.movers.push({ kind: o.kind, color: o.color, from: o.from.clone().normalize(), to: o.to.clone().normalize(), size: o.size * (SCALE[o.kind] ?? 1), t: 0, dur: Math.max(0.05, o.dur), hop: o.hop ?? 0, delay: o.delay ?? 0, tumble: o.tumble ?? false, done, ...(o.onStep ? { onStep: o.onStep } : {}) }));
  }
  clearMovers() { for (const m of this.movers.splice(0)) m.done(); }
  update(dt: number) {
    const used = new Map<FigureKind, number>();
    const finished: Mover[] = [];
    this.clock += dt;
    const sat = this.meshes.get('satellite')!;
    this.satellites.slice(0, 24).forEach((s, i) => {
      const a = s.phase + this.clock * s.speed;
      const up = new THREE.Vector3(Math.cos(a) * Math.cos(s.tilt), Math.sin(a) * Math.sin(s.tilt), Math.sin(a) * Math.cos(s.tilt)).normalize();
      sat.setMatrixAt(i, this.pose(up, 1.17, a, 0.012));
      sat.instanceColor!.setXYZ(i, s.color.r, s.color.g, s.color.b);
      used.set('satellite', i + 1);
    });
    for (const m of this.movers) {
      if ((m.delay -= dt) > 0) continue;
      m.t += dt;
      const k = Math.min(1, m.t / m.dur);
      const e = m.hop > 0.05 ? k : ease.inOut(k);
      const up = slerpDir(m.from, m.to, e);
      const next = slerpDir(m.from, m.to, Math.min(1, e + 0.01));
      const prev = slerpDir(m.from, m.to, Math.max(0, e - 0.01));
      const h = (x: number) => 4 * x * (1 - x) * m.hop;
      const lift = h(e);
      const ground = 1.0006 + lift;
      const dir = next.clone().sub(prev);
      const { east, north } = frameAt(up);
      const heading = Math.atan2(dir.dot(east), dir.dot(north));
      const pitch = Math.atan2(h(Math.min(1, e + 0.01)) - h(Math.max(0, e - 0.01)), Math.max(1e-5, dir.length()));
      const mesh = this.meshes.get(m.kind)!;
      const i = (this.fixed.get(m.kind) ?? 0) + (used.get(m.kind) ?? 0);
      if (i < mesh.instanceMatrix.count) {
        const mat = this.pose(up, ground, heading, m.size, m.tumble ? pitch - Math.PI / 2 + Math.PI : pitch);
        if (m.tumble) mat.copy(this.missilePose(up, ground, heading, pitch, m.size));
        mesh.setMatrixAt(i, mat);
        mesh.instanceColor!.setXYZ(i, m.color.r, m.color.g, m.color.b);
        used.set(m.kind, (used.get(m.kind) ?? 0) + 1);
      }
      m.onStep?.(up.clone().multiplyScalar(ground), e);
      if (k >= 1) finished.push(m);
    }
    for (const [k, mesh] of this.meshes) {
      const c = (this.fixed.get(k) ?? 0) + (used.get(k) ?? 0);
      if (mesh.count !== c || used.has(k)) { mesh.count = c; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true; }
    }
    if (finished.length) { this.movers = this.movers.filter((m) => !finished.includes(m)); for (const m of finished) m.done(); }
  }
  /** Missiles are modelled nose up, so their y axis follows the flight path. */
  private missilePose(up: THREE.Vector3, radius: number, heading: number, pitch: number, size: number): THREE.Matrix4 {
    const { east, north } = frameAt(up);
    const f = north.multiplyScalar(Math.cos(heading)).addScaledVector(east, Math.sin(heading));
    const y = f.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(up, Math.sin(pitch)).normalize();
    const x = new THREE.Vector3().crossVectors(up, f).normalize();
    const z = new THREE.Vector3().crossVectors(x, y);
    return new THREE.Matrix4().makeBasis(x, y, z).scale(new THREE.Vector3(size, size, size)).setPosition(up.x * radius, up.y * radius, up.z * radius);
  }
}

/** Skylines. Heights fall with devastation, read straight from the region texture, so no updates are needed when cities burn. */
export class Cities {
  readonly mesh: THREE.InstancedMesh;
  readonly uniforms: Record<string, THREE.IUniform>;
  constructor(globe: Globe) {
    let s = 7;
    const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
    const gauss = () => (rnd() + rnd() + rnd()) / 1.5 - 1;
    const items: { m: THREE.Matrix4; region: number; seed: number }[] = [];
    for (const g of GEO.regions) for (const [, lat, lon, pop] of g.cities) {
      const big = Math.sqrt(pop);
      const n = Math.round(Math.min(64, 12 + big * 9));
      const spread = 0.0026 + big * 0.0009;
      const up = dirOf(lat, lon);
      const { east, north } = frameAt(up);
      const turn = rnd() * 1.5;
      for (let i = 0; i < n; i++) {
        const x = gauss() * spread;
        const y = gauss() * spread;
        const d = up.clone().addScaledVector(east, x * Math.cos(turn) - y * Math.sin(turn)).addScaledVector(north, x * Math.sin(turn) + y * Math.cos(turn)).normalize();
        if (globe.idAt(d) !== g.index) continue;
        const core = Math.exp(-(x * x + y * y) / (spread * spread * 0.28));
        const h = 0.0004 + (0.0009 + big * 0.00072) * core * core * (0.3 + rnd() * 0.9);
        const w = 0.00034 + rnd() * 0.00042;
        const lat2 = (Math.asin(d.y) * 180) / Math.PI;
        const lon2 = (Math.atan2(d.x, d.z) * 180) / Math.PI;
        const rad = globe.radiusAt(lat2, lon2) - 0.0002;
        const m = new THREE.Matrix4().makeBasis(east.clone().multiplyScalar(Math.cos(turn)).addScaledVector(north, Math.sin(turn)).multiplyScalar(w), d.clone().multiplyScalar(h), north.clone().multiplyScalar(Math.cos(turn)).addScaledVector(east, -Math.sin(turn)).multiplyScalar(-w * (0.7 + rnd() * 0.7))).setPosition(d.x * rad, d.y * rad, d.z * rad);
        items.push({ m, region: g.index, seed: rnd() });
      }
    }
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    box.setAttribute('aInfo', new THREE.InstancedBufferAttribute(Float32Array.from(items.flatMap((i) => [i.region, i.seed])), 2));
    this.uniforms = { uSun: globe.uniforms.uSun!, uRegion: globe.uniforms.uRegion!, uWinter: globe.uniforms.uWinter!, uGrow: { value: 0 } };
    this.mesh = new THREE.InstancedMesh(box, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `attribute vec2 aInfo; uniform highp sampler2D uRegion; uniform float uGrow; varying vec3 vN, vW, vL; varying vec2 vI; varying float vDead;
        void main() { float dev = texelFetch(uRegion, ivec2(int(aInfo.x), 2), 0).g; vDead = dev; vec3 p = position; p.y *= uGrow * (1.0 - dev * (0.55 + 0.4 * aInfo.y)); vL = p; vI = aInfo; vec4 w = instanceMatrix * vec4(p, 1.0); vW = w.xyz; vN = normalize(mat3(instanceMatrix) * normal); gl_Position = uGrow < 0.01 ? vec4(2.0) : projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `precision highp float; uniform vec3 uSun; uniform float uWinter; varying vec3 vN, vW, vL; varying vec2 vI; varying float vDead;
        void main() { vec3 n = normalize(vN), up = normalize(vW); float day = smoothstep(-0.1, 0.25, dot(up, uSun)), nl = max(dot(n, uSun), 0.0); vec3 base = mix(vec3(0.20, 0.195, 0.19), vec3(0.34, 0.30, 0.26), vI.y); base = mix(base, vec3(0.16, 0.21, 0.27), step(0.66, fract(vI.y * 7.3))); base *= 1.0 - 0.82 * vDead;
          float win = step(0.45, fract(vL.y * 9.0)) * step(0.35, fract((vL.x + vL.z) * 4.0 + 0.2)) * step(0.35, fract(sin(floor(vL.y * 9.0) * 17.0 + floor((vL.x + vL.z) * 4.0 + 0.2) * 7.0 + vI.y * 90.0) * 437.0)); float side = 1.0 - smoothstep(0.5, 0.9, dot(n, up));
          vec3 c = base * (vec3(1.0, 0.93, 0.80) * nl * 1.35 * day * (1.0 - uWinter * 0.5) + vec3(0.26, 0.31, 0.40) * mix(0.35, 1.0, day)); c = mix(c, vec3(0.10, 0.13, 0.17), win * side * 0.55 * day); c += vec3(1.0, 0.70, 0.36) * win * side * (1.0 - day) * 1.3 * (1.0 - vDead); gl_FragColor = vec4(c, 1.0); }`,
    }), items.length);
    items.forEach((i, k) => this.mesh.setMatrixAt(k, i.m));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }
}

/** Where things stand inside a region: units from the first spot, buildings from the last. */
export const spotOf = (g: RegionGeo, i: number): LatLon => g.spots[((i % g.spots.length) + g.spots.length) % g.spots.length]!;
