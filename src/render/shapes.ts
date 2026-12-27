import * as THREE from 'three';

/**
 * Everything that stands on the map, built from primitives. y is up, z is forward.
 * Paint is rgb plus a fourth number: 0 to 1 blends towards the owner's colour, -1 glows, -2 is a wall with windows, -3 a lamp that only burns at night.
 */
export interface Paint { c: number; team?: number; glow?: boolean; windows?: boolean; night?: boolean }
interface At { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number }

export class Builder {
  private pos: number[] = [];
  private nor: number[] = [];
  private paint: number[] = [];
  add(g: THREE.BufferGeometry, p: Paint, at: At = {}, smooth = false): this {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(at.x ?? 0, at.y ?? 0, at.z ?? 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0, 'YXZ')), new THREE.Vector3(at.sx ?? 1, at.sy ?? 1, at.sz ?? 1));
    const q = g.index ? g.toNonIndexed() : g;
    if (!smooth) q.computeVertexNormals();
    q.applyMatrix4(m);
    const c = new THREE.Color(p.c);
    const P = q.getAttribute('position');
    const N = q.getAttribute('normal');
    for (let i = 0; i < P.count; i++) {
      this.pos.push(P.getX(i), P.getY(i), P.getZ(i));
      this.nor.push(N.getX(i), N.getY(i), N.getZ(i));
      this.paint.push(c.r, c.g, c.b, p.glow ? -1 : p.windows ? -2 : p.night ? -3 : (p.team ?? 0));
    }
    return this;
  }
  box(w: number, h: number, d: number, p: Paint, at: At = {}, taper = 1) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (taper !== 1) { const a = g.getAttribute('position'); for (let i = 0; i < a.count; i++) if (a.getY(i) > 0) a.setXYZ(i, a.getX(i) * taper, a.getY(i), a.getZ(i) * taper); }
    return this.add(g, p, { ...at, y: (at.y ?? 0) + (h / 2) * (at.sy ?? 1) });
  }
  cyl(r0: number, r1: number, h: number, p: Paint, at: At = {}, seg = 12, smooth = seg > 8) { return this.add(new THREE.CylinderGeometry(r1, r0, h, seg), p, { ...at, y: (at.y ?? 0) + (at.rx || at.rz ? 0 : h / 2) }, smooth); }
  ball(r: number, p: Paint, at: At = {}, half = false) { return this.add(new THREE.SphereGeometry(r, 14, half ? 7 : 10, 0, Math.PI * 2, 0, half ? Math.PI / 2 : Math.PI), p, at, true); }
  /** Extrude a flat outline (x across, z along) upward by h. */
  slab(points: [number, number][], h: number, p: Paint, at: At = {}, keel = 1) {
    const s = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)));
    const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false });
    g.rotateX(Math.PI / 2);
    g.translate(0, h, 0);
    const a = g.getAttribute('position');
    if (keel !== 1) for (let i = 0; i < a.count; i++) if (a.getY(i) < h * 0.5) a.setXYZ(i, a.getX(i) * keel, a.getY(i), a.getZ(i) * (0.5 + keel * 0.5));
    return this.add(g, p, at);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aPaint', new THREE.Float32BufferAttribute(this.paint, 4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
    return g;
  }
}

const DARK: Paint = { c: 0x22262d };
const STEEL: Paint = { c: 0x7f8894 };
const PALE: Paint = { c: 0xcfcabd };
const CONCRETE: Paint = { c: 0xa9a498 };
const TEAM: Paint = { c: 0xffffff, team: 1 };
const TEAMISH: Paint = { c: 0x6b7078, team: 0.62 };
const GLASS: Paint = { c: 0x3a86b8 };
const LAMP: Paint = { c: 0xffb347, glow: true };
const RED: Paint = { c: 0xff3b2f, glow: true };
const stand = (b: Builder, r = 0.62) => b.cyl(r, r * 0.94, 0.1, TEAM, {}, 24).cyl(r * 0.8, r * 0.8, 0.03, { c: 0x3b4048 }, { y: 0.1 }, 24);

const ship = (len: number, wide: number): [number, number][] => [[0, len * 0.5], [wide * 0.3, len * 0.3], [wide * 0.5, len * 0.08], [wide * 0.5, -len * 0.36], [wide * 0.38, -len * 0.5], [-wide * 0.38, -len * 0.5], [-wide * 0.5, -len * 0.36], [-wide * 0.5, len * 0.08], [-wide * 0.3, len * 0.3]];

function jet(b: Builder, y: number, s: number, x = 0, z = 0) {
  b.add(new THREE.ConeGeometry(0.17 * s, 1.0 * s, 8), PALE, { x, y, z: z + 0.95 * s, rx: Math.PI / 2 }, true);
  b.add(new THREE.CylinderGeometry(0.17 * s, 0.2 * s, 1.2 * s, 8), TEAMISH, { x, y, z: z - 0.15 * s, rx: Math.PI / 2 }, true);
  b.slab([[0.12 * s, 0.5 * s], [1.15 * s, -0.42 * s], [1.15 * s, -0.66 * s], [0.12 * s, -0.5 * s]], 0.06 * s, TEAM, { x, y: y - 0.05 * s, z });
  b.slab([[-0.12 * s, 0.5 * s], [-0.12 * s, -0.5 * s], [-1.15 * s, -0.66 * s], [-1.15 * s, -0.42 * s]], 0.06 * s, TEAM, { x, y: y - 0.05 * s, z });
  b.box(0.05 * s, 0.42 * s, 0.4 * s, TEAM, { x: x + 0.13 * s, y: y + 0.08 * s, z: z - 0.62 * s, rz: -0.3 }, 0.6).box(0.05 * s, 0.42 * s, 0.4 * s, TEAM, { x: x - 0.13 * s, y: y + 0.08 * s, z: z - 0.62 * s, rz: 0.3 }, 0.6);
  b.ball(0.13 * s, GLASS, { x, y: y + 0.13 * s, z: z + 0.45 * s, sz: 2.1 });
  b.add(new THREE.CylinderGeometry(0.1 * s, 0.13 * s, 0.1 * s, 8), LAMP, { x, y, z: z - 0.8 * s, rx: Math.PI / 2 });
}

export const infantryModel = () => {
  const b = new Builder();
  stand(b, 0.55);
  b.box(0.2, 0.62, 0.24, DARK, { x: -0.16, y: 0.13, z: 0.1, rx: -0.15 }).box(0.2, 0.62, 0.24, DARK, { x: 0.16, y: 0.13, z: -0.08, rx: 0.15 });
  b.box(0.58, 0.66, 0.36, TEAMISH, { y: 0.72 }, 0.9).box(0.4, 0.44, 0.2, DARK, { y: 0.86, z: -0.27 });
  b.box(0.17, 0.52, 0.19, TEAMISH, { x: -0.36, y: 0.8, z: 0.12, rx: -0.75 }).box(0.17, 0.52, 0.19, TEAMISH, { x: 0.36, y: 0.8, z: 0.12, rx: -0.75 });
  b.ball(0.19, { c: 0xb98a66 }, { y: 1.55 }).ball(0.26, TEAM, { y: 1.57 }, true).cyl(0.31, 0.3, 0.05, TEAM, { y: 1.55 }, 16);
  b.box(0.09, 0.12, 1.15, DARK, { x: 0.08, y: 1.02, z: 0.42, rx: -0.08 });
  return b.build();
};
export const tankModel = () => {
  const b = new Builder();
  for (const x of [-0.56, 0.56]) {
    b.box(0.36, 0.42, 2.1, DARK, { x, y: 0.02 }, 0.96);
    for (let i = 0; i < 5; i++) b.add(new THREE.CylinderGeometry(0.17, 0.17, 0.4, 10), STEEL, { x, y: 0.2, z: -0.8 + i * 0.4, rz: Math.PI / 2 });
  }
  b.box(1.24, 0.34, 1.9, TEAMISH, { y: 0.3 }, 0.86).box(1.3, 0.05, 2.0, TEAM, { y: 0.44 });
  b.cyl(0.58, 0.42, 0.36, TEAM, { y: 0.62, z: -0.12, sz: 1.15 }, 8, false).cyl(0.17, 0.17, 0.1, DARK, { x: 0.16, y: 0.97, z: -0.2 }, 10);
  b.add(new THREE.CylinderGeometry(0.075, 0.09, 1.35, 8), STEEL, { y: 0.8, z: 0.98, rx: Math.PI / 2 }, true).add(new THREE.CylinderGeometry(0.12, 0.12, 0.2, 8), DARK, { y: 0.8, z: 1.62, rx: Math.PI / 2 }, true);
  return b.build();
};
export const subModel = () => {
  const b = new Builder();
  b.add(new THREE.CapsuleGeometry(0.3, 2.2, 6, 14), DARK, { y: 0.02, rx: Math.PI / 2 }, true);
  b.box(0.2, 0.44, 0.62, TEAM, { y: 0.24, z: 0.32 }, 0.86).box(0.66, 0.05, 0.22, TEAMISH, { y: 0.44, z: 0.36 }).cyl(0.025, 0.025, 0.36, STEEL, { y: 0.66, z: 0.26 }, 5);
  b.box(0.05, 0.4, 0.3, TEAMISH, { y: 0.08, z: -1.3 }).box(0.74, 0.05, 0.26, TEAMISH, { y: 0.06, z: -1.3 });
  return b.build();
};
export const carrierModel = () => {
  const b = new Builder();
  b.slab(ship(4.6, 1.0), 0.46, TEAMISH, { y: -0.1 }, 0.6);
  b.slab([[-0.3, 2.5], [0.42, 2.5], [0.62, 1.6], [0.72, -2.2], [-0.62, -2.3], [-0.82, -0.6], [-0.62, 1.5]], 0.1, { c: 0x4a4f57 }, { y: 0.38 });
  b.box(0.05, 0.012, 4.3, PALE, { x: -0.1, y: 0.48, z: 0.05, ry: 0.06 }).slab([[-0.64, -2.32], [0.74, -2.22], [0.74, -2.08], [-0.64, -2.18]], 0.02, TEAM, { y: 0.48 });
  b.box(0.24, 0.42, 0.72, PALE, { x: 0.52, y: 0.48, z: 0.1 }, 0.92).box(0.18, 0.24, 0.36, PALE, { x: 0.52, y: 0.9, z: 0.14 }).cyl(0.03, 0.02, 0.5, STEEL, { x: 0.52, y: 1.12, z: 0.1 }, 6).box(0.26, 0.06, 0.5, GLASS, { x: 0.52, y: 0.98, z: 0.16 });
  jet(b, 0.6, 0.3, -0.25, 1.5);
  jet(b, 0.6, 0.3, 0.2, -1.1);
  jet(b, 0.6, 0.3, -0.35, -1.6);
  return b.build();
};
/** Flies free of its stand during strikes. */
export const jetModel = () => { const b = new Builder(); jet(b, 0, 1); return b.build(); };
export const missileModel = () => new Builder().cyl(0.16, 0.16, 1.5, PALE, { y: -0.75 }, 12).add(new THREE.ConeGeometry(0.16, 0.5, 12), RED, { y: 1.0 }, true).box(0.05, 0.4, 0.62, DARK, { y: -0.75 }).box(0.62, 0.4, 0.05, DARK, { y: -0.75 }).cyl(0.12, 0.08, 0.14, LAMP, { y: -0.88 }, 8).build();
export const satelliteModel = () => new Builder().box(0.4, 0.4, 0.7, { c: 0xd9b45a }, { y: -0.2 }).box(1.5, 0.03, 0.5, { c: 0x2a4f9e }, { x: 1.05 }).box(1.5, 0.03, 0.5, { c: 0x2a4f9e }, { x: -1.05 }).cyl(0.03, 0.26, 0.2, PALE, { z: 0.45, rx: Math.PI / 2 }, 12).box(0.42, 0.06, 0.72, TEAM, { y: 0.2 }).ball(0.06, RED, { y: 0.32 }).build();

export const bomberModel = () => {
  const b = new Builder();
  b.add(new THREE.CapsuleGeometry(0.2, 1.9, 6, 12), TEAMISH, { rx: Math.PI / 2 }, true);
  b.slab([[0.1, 0.62], [2.1, -0.35], [2.1, -0.62], [0.1, -0.08]], 0.07, TEAM, {}).slab([[-0.1, 0.62], [-0.1, -0.08], [-2.1, -0.62], [-2.1, -0.35]], 0.07, TEAM, {});
  b.slab([[0, -0.72], [0.75, -1.08], [0.75, -1.25], [0, -1.15]], 0.05, TEAM, { y: 0.08 }).slab([[0, -0.72], [0, -1.15], [-0.75, -1.25], [-0.75, -1.08]], 0.05, TEAM, { y: 0.08 }).box(0.06, 0.55, 0.45, TEAM, { y: 0.1, z: -1.02 }, 0.6);
  for (const x of [-1.25, -0.65, 0.65, 1.25]) b.add(new THREE.CylinderGeometry(0.1, 0.09, 0.5, 8), DARK, { x, y: -0.1, z: 0.12 - Math.abs(x) * 0.3, rx: Math.PI / 2 }, true);
  return b.ball(0.15, GLASS, { y: 0.1, z: 0.95, sz: 1.4 }).build();
};
export const heliModel = () => {
  const b = new Builder();
  b.ball(0.36, TEAMISH, { sz: 1.7 }).ball(0.26, GLASS, { z: 0.38, y: 0.04, sz: 1.2 }).box(0.1, 0.12, 1.3, TEAM, { y: 0.05, z: -0.95 }, 0.8).box(0.05, 0.5, 0.24, TEAM, { y: 0.05, z: -1.55 });
  for (const s of [-1, 1]) b.box(0.05, 0.05, 1.1, DARK, { x: s * 0.26, y: -0.48, z: 0.05 }).box(0.04, 0.2, 0.04, DARK, { x: s * 0.24, y: -0.44, z: 0.2 });
  return b.cyl(0.04, 0.04, 0.24, DARK, { y: 0.3 }, 6).build();
};
export const rotorModel = () => new Builder().box(3.2, 0.03, 0.14, DARK, {}).box(0.14, 0.03, 3.2, DARK, {}).build();
export const chuteModel = () => {
  const b = new Builder();
  b.ball(0.62, TEAM, { y: 1.1, sy: 0.62 }, true).box(0.2, 0.36, 0.16, DARK, {});
  for (const [x, z] of [[-0.5, 0], [0.5, 0], [0, 0.5], [0, -0.5]] as const) b.box(0.015, 1.0, 0.015, PALE, { x: x * 0.55, y: 0.28, z: z * 0.55, rz: -x * 0.95, rx: z * 0.95 });
  return b.build();
};
export const landerModel = () => new Builder().slab(ship(1.9, 0.9), 0.32, TEAMISH, { y: -0.08 }, 0.7).box(0.62, 0.3, 0.9, DARK, { y: 0.14, z: 0 }).box(0.5, 0.36, 0.3, TEAM, { y: 0.22, z: -0.62 }).build();
/** The cradle a rocket is raised from. */
export const rampModel = () => {
  const b = new Builder();
  b.cyl(1.25, 1.15, 0.22, CONCRETE, {}, 24).cyl(0.62, 0.62, 0.02, DARK, { y: 0.22 }, 24).cyl(1.2, 1.2, 0.03, { c: 0xd9a514 }, { y: 0.2 }, 24).cyl(1.05, 1.05, 0.05, CONCRETE, { y: 0.2 }, 24);
  b.box(0.34, 2.6, 0.34, STEEL, { x: -0.85, y: 0.2 }, 0.8);
  for (const y of [0.7, 1.3, 1.9, 2.5]) b.box(0.62, 0.06, 0.16, STEEL, { x: -0.5, y });
  return b.box(0.1, 0.12, 0.1, RED, { x: -0.85, y: 2.8 }).build();
};
/** Hangar, tower, radar mast and apron furniture. */
export const baseModel = () => {
  const b = new Builder();
  for (const z of [-3.1, -1.1]) b.add(new THREE.CylinderGeometry(0.9, 0.9, 2.3, 18, 1, false, -Math.PI / 2, Math.PI), TEAMISH, { x: -4.1, y: 0.02, z, rz: Math.PI / 2, rx: 0 }, true).box(0.05, 0.62, 1.2, DARK, { x: -2.93, y: 0, z });
  b.box(0.8, 1.7, 0.8, PALE, { x: 4.2, z: -3.4 }, 0.86).cyl(0.62, 0.78, 0.5, GLASS, { x: 4.2, y: 1.7, z: -3.4 }, 8, false).cyl(0.8, 0.7, 0.12, TEAM, { x: 4.2, y: 2.2, z: -3.4 }, 8, false).cyl(0.03, 0.02, 0.8, STEEL, { x: 4.2, y: 2.3, z: -3.4 }, 5).box(0.08, 0.08, 0.08, RED, { x: 4.2, y: 3.08, z: -3.4 });
  b.box(1.5, 0.6, 1.0, { c: 0xb9b2a2, windows: true }, { x: 4.0, z: -1.6 }).box(1.56, 0.07, 1.06, TEAM, { x: 4.0, y: 0.6, z: -1.6 });
  for (let i = 0; i < 3; i++) b.cyl(0.42, 0.42, 0.62, PALE, { x: 4.4, z: 0.4 + i * 1.0 }, 14).cyl(0.43, 0.43, 0.09, TEAM, { x: 4.4, y: 0.42, z: 0.4 + i * 1.0 }, 14);
  for (const [x, z] of [[-5, 4.4], [5, 4.4], [-5, -4.6], [5, -4.6]] as const) b.cyl(0.05, 0.04, 1.5, STEEL, { x, z }, 6).box(0.34, 0.12, 0.2, { c: 0xfff0c8, night: true }, { x, y: 1.5, z });
  return b.build();
};
export const dishModel = () => new Builder().cyl(0.12, 0.08, 0.6, STEEL, { y: -0.6 }, 8).add(new THREE.SphereGeometry(0.85, 18, 8, 0, Math.PI * 2, 0, 0.95), PALE, { y: 0.1, z: -0.5, rx: Math.PI / 2 + 0.35 }, true).box(0.05, 0.05, 0.8, RED, { y: 0.12, z: 0.1, rx: -0.35 }).build();
export const poleModel = () => new Builder().cyl(0.07, 0.045, 5.2, STEEL, {}, 8).ball(0.12, { c: 0xe8b44a }, { y: 5.25 }).cyl(0.34, 0.28, 0.2, CONCRETE, {}, 12).build();
export const pierModel = () => {
  const b = new Builder();
  b.box(1.3, 0.16, 7.5, CONCRETE, { y: 0.1 }).box(1.36, 0.06, 7.5, { c: 0x7d7768 }, { y: 0.02 });
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.cyl(0.09, 0.09, 2.2, { c: 0x6a5a45 }, { x: s * 0.6, y: -2.0, z: -3.2 + i * 1.28 }, 6);
  return b.box(0.16, 1.7, 0.16, TEAM, { x: 0.35, y: 0.2, z: 1.6 }).box(0.14, 0.14, 1.9, TEAM, { x: 0.35, y: 1.86, z: 2.1 }).box(0.08, 0.1, 0.08, RED, { x: 0, y: 0.26, z: 3.6 }).build();
};

// ---- cities -----------------------------------------------------------------------------------------
const WALL = (c: number): Paint => ({ c, windows: true });
const WHITE = WALL(0xffffff);
const ROOF: Paint = { c: 0xffffff, team: 0.999 };
/** Unit-sized buildings. White walls take the instance's wall colour, roofs its roof colour. */
export const HOUSES: (() => THREE.BufferGeometry)[] = [
  // A cottage, and its bigger sister.
  () => new Builder().box(0.62, 0.34, 0.5, WHITE, {}).add(new THREE.CylinderGeometry(0.42, 0.42, 0.68, 3), ROOF, { y: 0.44, rz: Math.PI / 2, rx: Math.PI / 6 * 3, sy: 1, sx: 0.55 }).box(0.09, 0.24, 0.09, { c: 0x8a6a58 }, { x: 0.18, y: 0.5, z: 0.08 }).build(),
  () => new Builder().box(0.78, 0.62, 0.62, WHITE, {}).box(0.86, 0.09, 0.7, ROOF, { y: 0.62 }).box(0.6, 0.16, 0.44, ROOF, { y: 0.7 }, 0.7).box(0.3, 0.3, 0.2, WHITE, { x: 0.2, z: 0.38 }).box(0.34, 0.05, 0.24, ROOF, { x: 0.2, y: 0.3, z: 0.38 }).build(),
  // Flats.
  () => new Builder().box(0.86, 1.35, 0.6, WHITE, {}).box(0.92, 0.07, 0.66, ROOF, { y: 1.35 }).box(0.24, 0.16, 0.24, { c: 0x8d9299 }, { x: 0.2, y: 1.42 }).box(0.9, 0.04, 0.68, ROOF, { y: 0.42 }).box(0.9, 0.04, 0.68, ROOF, { y: 0.86 }).build(),
  // Offices.
  () => new Builder().box(0.8, 2.3, 0.8, WHITE, {}).box(0.84, 0.1, 0.84, ROOF, { y: 2.3 }).box(0.44, 0.3, 0.44, { c: 0x8d9299 }, { y: 2.4 }).box(1.0, 0.36, 0.96, WHITE, {}).box(0.05, 0.6, 0.05, STEEL, { x: 0.12, y: 2.7 }).build(),
  // A tower with a crown.
  () => new Builder().box(1.02, 0.5, 1.02, WHITE, {}).box(0.84, 2.6, 0.84, WHITE, { y: 0.4 }).box(0.62, 1.1, 0.62, WHITE, { y: 3.0 }).box(0.9, 0.08, 0.9, ROOF, { y: 3.0 }).box(0.68, 0.08, 0.68, ROOF, { y: 4.1 }).box(0.36, 0.5, 0.36, WHITE, { y: 4.15 }, 0.5).cyl(0.03, 0.015, 0.9, STEEL, { y: 4.6 }, 5).box(0.06, 0.06, 0.06, RED, { y: 5.45 }).build(),
];
export const rubbleModel = () => {
  const b = new Builder();
  const r = (i: number) => { const x = Math.sin(i * 91.7) * 43758.5; return x - Math.floor(x); };
  for (let i = 0; i < 9; i++) b.box(0.14 + r(i) * 0.26, 0.08 + r(i + 20) * 0.2, 0.14 + r(i + 40) * 0.26, { c: [0x54504a, 0x3b3835, 0x6d655b][i % 3]! }, { x: (r(i + 60) - 0.5) * 0.8, z: (r(i + 80) - 0.5) * 0.8, ry: r(i) * 3, rz: (r(i + 9) - 0.5) * 0.7 });
  return b.box(0.07, 0.62, 0.5, { c: 0x47423d }, { x: -0.3, y: 0, rz: 0.12 }, 0.6).box(0.4, 0.4, 0.07, { c: 0x47423d }, { x: 0.05, z: -0.32, rx: -0.1 }, 0.7).build();
};

const GOLD: Paint = { c: 0xe0ad3e };
/** One famous building for every nation. It stands where the largest city meets the road. */
export const MONUMENTS: Record<string, () => THREE.BufferGeometry> = {
  atlantic() { const b = new Builder(); b.box(2.6, 0.3, 1.6, PALE, {}).box(2.2, 0.8, 1.2, { c: 0xe9e4d6, windows: true }, { y: 0.3 }); for (let i = 0; i < 6; i++) b.cyl(0.07, 0.07, 0.8, PALE, { x: -0.9 + i * 0.36, y: 0.3, z: 0.7 }, 8); return b.box(2.3, 0.12, 1.5, PALE, { y: 1.1 }).cyl(0.55, 0.52, 0.4, PALE, { y: 1.2 }, 18).ball(0.52, { c: 0xf4f0e4 }, { y: 1.6, sy: 1.1 }, true).cyl(0.1, 0.06, 0.3, GOLD, { y: 2.12 }, 8).build(); },
  concord() { const b = new Builder(); b.box(2.4, 1.0, 1.0, { c: 0xd9d2c4, windows: true }, {}).box(2.5, 0.14, 1.1, { c: 0x55606c }, { y: 1.0 }, 0.85); b.box(0.6, 2.5, 0.6, { c: 0xd9d2c4, windows: true }, { x: 0 }).add(new THREE.ConeGeometry(0.46, 1.1, 4), { c: 0x3f7f74 }, { y: 3.05, ry: Math.PI / 4 }).cyl(0.2, 0.2, 0.04, { c: 0xfff2cc, night: true }, { y: 2.1, z: 0.32, rx: Math.PI / 2 }, 16); return b.build(); },
  directorate() { const b = new Builder(); b.box(2.4, 0.7, 1.4, { c: 0xa8563f, windows: true }, {}); for (const [x, z, h, c] of [[0, 0, 1.7, 0xe0ad3e], [-0.85, 0.35, 1.1, 0x2f9d78], [0.85, 0.35, 1.1, 0x3d6fc4], [-0.5, -0.45, 1.3, 0xd8d0c0], [0.55, -0.45, 1.3, 0xc4452f]] as const) b.cyl(0.24, 0.22, h, { c: 0xe7ddc9 }, { x, z }, 10).ball(0.31, { c }, { x, y: h + 0.2, z, sy: 1.15 }).add(new THREE.ConeGeometry(0.1, 0.36, 8), { c }, { x, y: h + 0.62, z }, true); return b.build(); },
  mandate() { const b = new Builder(); for (let i = 0; i < 4; i++) { const w = 1.7 - i * 0.34; b.box(w, 0.5, w, { c: 0xb8402c, windows: true }, { y: i * 0.72 }).box(w + 0.6, 0.16, w + 0.6, { c: 0x2e5b4e }, { y: 0.5 + i * 0.72 }, 0.72).box(w + 0.62, 0.03, w + 0.62, GOLD, { y: 0.49 + i * 0.72 }); } return b.cyl(0.05, 0.02, 0.7, GOLD, { y: 3.0 }, 6).build(); },
  accord() { const b = new Builder(); b.box(2.6, 0.24, 2.0, { c: 0xe9dfcb }, {}).box(1.5, 0.9, 1.2, { c: 0xf4ecdc, windows: true }, { y: 0.24 }).ball(0.6, { c: 0xf7f1e4 }, { y: 1.35, sy: 1.2 }).cyl(0.05, 0.02, 0.4, GOLD, { y: 2.05 }, 6); for (const [x, z] of [[-1.15, -0.8], [1.15, -0.8], [-1.15, 0.8], [1.15, 0.8]] as const) b.cyl(0.12, 0.09, 1.9, { c: 0xf4ecdc }, { x, y: 0.24, z }, 10).ball(0.15, { c: 0xe58fb5 }, { x, y: 2.2, z }); return b.build(); },
  league() { const b = new Builder(); b.cyl(1.3, 1.2, 0.3, { c: 0xb98254 }, {}, 20).cyl(0.95, 0.8, 1.0, { c: 0xc89060, windows: true }, { y: 0.3 }, 8, false); b.add(new THREE.ConeGeometry(1.2, 0.8, 18), { c: 0x8a5a2f }, { y: 1.65 }).box(0.3, 3.1, 0.3, { c: 0xa86f42 }, { x: 0, y: 0.2, z: -0.7 }, 0.4).ball(0.2, GOLD, { y: 3.35, z: -0.7 }); return b.build(); },
  front() { const b = new Builder(); b.box(1.5, 0.5, 1.5, { c: 0xd9cdb5 }, {}, 0.9).box(0.7, 0.5, 0.7, { c: 0xc7b998 }, { y: 0.5 }, 0.9).box(0.34, 1.0, 0.24, { c: 0x6f8f7e }, { y: 1.0 }, 0.8).ball(0.17, { c: 0x6f8f7e }, { y: 2.13 }); b.box(0.11, 0.8, 0.11, { c: 0x6f8f7e }, { x: 0.27, y: 1.85, rz: -0.55 }).box(0.11, 0.7, 0.11, { c: 0x6f8f7e }, { x: -0.25, y: 1.3, rz: 0.5 }).slab([[-0.2, 0], [0.2, 0], [0.42, -0.5], [-0.42, -0.5]], 0.07, { c: 0xd8392f }, { y: 1.35, z: -0.1, rx: 0.5 }); return b.build(); },
  syndicate() { const b = new Builder(); for (const x of [-0.75, 0, 0.75]) b.box(0.5, 2.5, 0.5, { c: 0xbfe6e2, windows: true }, { x }); return b.slab([[-1.25, 0.28], [1.4, 0.28], [1.4, -0.28], [-1.25, -0.28]], 0.18, { c: 0xe9f3f2 }, { y: 2.5 }).box(2.0, 0.05, 0.4, { c: 0x2ab7a9, night: true }, { x: 0.05, y: 2.68 }).box(2.4, 0.2, 1.2, PALE, {}).build(); },
};

// ---- trees and rocks --------------------------------------------------------------------------------------
const LEAF: Paint = { c: 0xffffff, team: 1 };
const BARK: Paint = { c: 0x5b4330 };
export type TreeKind = 'pine' | 'round' | 'palm' | 'flat' | 'jungle';
export const TREES: Record<TreeKind, () => THREE.BufferGeometry> = {
  pine: () => new Builder().cyl(0.06, 0.05, 0.3, BARK, {}, 5).add(new THREE.ConeGeometry(0.36, 0.7, 7), LEAF, { y: 0.55 }).add(new THREE.ConeGeometry(0.27, 0.62, 7), LEAF, { y: 0.92 }).add(new THREE.ConeGeometry(0.17, 0.5, 7), LEAF, { y: 1.25 }).build(),
  round: () => new Builder().cyl(0.07, 0.05, 0.42, BARK, {}, 5).add(new THREE.IcosahedronGeometry(0.38, 1), LEAF, { y: 0.74, sy: 0.9 }).add(new THREE.IcosahedronGeometry(0.25, 1), LEAF, { x: 0.22, y: 0.6, z: 0.1 }).build(),
  palm: () => { const b = new Builder().cyl(0.06, 0.04, 1.2, BARK, { rz: 0.0 }, 5); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; b.slab([[0, 0], [0.13, 0.3], [0, 0.78], [-0.13, 0.3]], 0.03, LEAF, { y: 1.18, ry: a, rx: 0.42 }); } return b.build(); },
  flat: () => new Builder().cyl(0.07, 0.04, 0.8, BARK, {}, 5).add(new THREE.CylinderGeometry(0.62, 0.42, 0.18, 9), LEAF, { y: 0.88 }).add(new THREE.CylinderGeometry(0.36, 0.5, 0.12, 8), LEAF, { y: 1.02 }).build(),
  jungle: () => new Builder().cyl(0.09, 0.05, 0.8, BARK, {}, 5).add(new THREE.IcosahedronGeometry(0.46, 1), LEAF, { y: 0.98, sy: 0.7 }).add(new THREE.IcosahedronGeometry(0.3, 1), LEAF, { x: -0.26, y: 0.74, z: 0.16, sy: 0.7 }).build(),
};
export const rockModel = () => new Builder().add(new THREE.IcosahedronGeometry(0.4, 0), { c: 0xffffff, team: 1 }, { y: 0.1, sx: 1.2, sy: 0.75, ry: 0.4 }).add(new THREE.IcosahedronGeometry(0.24, 0), { c: 0xffffff, team: 1 }, { x: 0.36, y: 0.04, z: 0.2 }).build();
