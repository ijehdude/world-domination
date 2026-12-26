import * as THREE from 'three';
import type { BuildingType, UnitType } from '../content/units';

/**
 * Tabletop miniatures built from primitives. One unit is roughly the height of a soldier's shoulders; y is up, z is forward.
 * Paint is rgb plus a fourth number: 0 to 1 blends towards the owner's colour, -1 glows.
 */
interface Paint { c: number; team?: number; glow?: boolean }
interface At { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number }

class Builder {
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
      this.paint.push(c.r, c.g, c.b, p.glow ? -1 : (p.team ?? 0));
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

export const UNIT_MODELS: Record<UnitType, () => THREE.BufferGeometry> = {
  infantry() {
    const b = new Builder();
    stand(b, 0.55);
    b.box(0.2, 0.62, 0.24, DARK, { x: -0.16, y: 0.13, z: 0.1, rx: -0.15 }).box(0.2, 0.62, 0.24, DARK, { x: 0.16, y: 0.13, z: -0.08, rx: 0.15 });
    b.box(0.58, 0.66, 0.36, TEAMISH, { y: 0.72 }, 0.9).box(0.4, 0.44, 0.2, DARK, { y: 0.86, z: -0.27 });
    b.box(0.17, 0.52, 0.19, TEAMISH, { x: -0.36, y: 0.8, z: 0.12, rx: -0.75 }).box(0.17, 0.52, 0.19, TEAMISH, { x: 0.36, y: 0.8, z: 0.12, rx: -0.75 });
    b.ball(0.19, { c: 0xb98a66 }, { y: 1.55 }).ball(0.26, TEAM, { y: 1.57 }, true).cyl(0.31, 0.3, 0.05, TEAM, { y: 1.55 }, 16);
    b.box(0.09, 0.12, 1.15, DARK, { x: 0.08, y: 1.02, z: 0.42, rx: -0.08 });
    return b.build();
  },
  armor() {
    const b = new Builder();
    for (const x of [-0.56, 0.56]) {
      b.box(0.36, 0.42, 2.1, DARK, { x, y: 0.02 }, 0.96);
      for (let i = 0; i < 5; i++) b.add(new THREE.CylinderGeometry(0.17, 0.17, 0.4, 10), STEEL, { x, y: 0.2, z: -0.8 + i * 0.4, rz: Math.PI / 2 });
    }
    b.box(1.24, 0.34, 1.9, TEAMISH, { y: 0.3 }, 0.86).box(1.3, 0.05, 2.0, TEAM, { y: 0.44 });
    b.cyl(0.58, 0.42, 0.36, TEAM, { y: 0.62, z: -0.12, sz: 1.15 }, 8, false).cyl(0.17, 0.17, 0.1, DARK, { x: 0.16, y: 0.97, z: -0.2 }, 10);
    b.add(new THREE.CylinderGeometry(0.075, 0.09, 1.35, 8), STEEL, { y: 0.8, z: 0.98, rx: Math.PI / 2 }, true).add(new THREE.CylinderGeometry(0.12, 0.12, 0.2, 8), DARK, { y: 0.8, z: 1.62, rx: Math.PI / 2 }, true);
    return b.build();
  },
  air() {
    const b = new Builder();
    stand(b, 0.55);
    b.cyl(0.035, 0.035, 1.15, STEEL, { y: 0.1 }, 6);
    jet(b, 1.35, 1);
    return b.build();
  },
  titan() {
    const b = new Builder();
    stand(b, 0.95);
    for (const s of [-1, 1]) {
      b.box(0.52, 0.2, 0.85, DARK, { x: s * 0.46, y: 0.12, z: 0.08 }, 0.85).box(0.34, 0.9, 0.4, STEEL, { x: s * 0.46, y: 0.28, rx: 0.14 }).box(0.46, 0.8, 0.52, TEAMISH, { x: s * 0.42, y: 1.1, rx: -0.14 }, 0.85);
      b.box(0.66, 0.62, 0.74, TEAM, { x: s * 0.98, y: 2.36 }, 0.78).box(0.3, 0.9, 0.34, STEEL, { x: s * 1.06, y: 1.55 });
    }
    b.box(0.95, 0.4, 0.6, DARK, { y: 1.72 }).box(1.35, 0.95, 0.86, TEAMISH, { y: 2.02 }, 1.12).box(0.7, 0.5, 0.2, TEAM, { y: 2.24, z: 0.45 }, 0.8);
    b.box(0.46, 0.38, 0.5, STEEL, { y: 2.98, z: 0.06 }, 0.8).box(0.36, 0.09, 0.06, RED, { y: 3.14, z: 0.3 });
    b.add(new THREE.CylinderGeometry(0.15, 0.15, 1.2, 8), DARK, { x: 1.06, y: 1.55, z: 0.5, rx: Math.PI / 2 }, true).box(0.36, 0.3, 0.6, DARK, { x: -1.06, y: 1.4, z: 0.2 }, 0.7);
    b.box(0.4, 0.34, 0.7, DARK, { x: -0.62, y: 3.0, z: -0.12 }).box(0.4, 0.34, 0.7, DARK, { x: 0.62, y: 3.0, z: -0.12 });
    for (const x of [-0.72, -0.52, 0.52, 0.72]) b.box(0.1, 0.1, 0.04, LAMP, { x, y: 3.12, z: 0.24 });
    return b.build();
  },
  warship() {
    const b = new Builder();
    b.slab(ship(3.6, 0.86), 0.38, TEAMISH, { y: -0.1 }, 0.62).slab(ship(3.5, 0.8), 0.05, PALE, { y: 0.28 }).slab(ship(3.62, 0.88), 0.07, TEAM, { y: 0.17 });
    b.box(0.56, 0.36, 1.05, PALE, { y: 0.33, z: -0.1 }, 0.92).box(0.44, 0.34, 0.5, PALE, { y: 0.69, z: 0.08 }, 0.85).box(0.46, 0.08, 0.04, GLASS, { y: 0.82, z: 0.32 });
    b.cyl(0.05, 0.02, 0.8, STEEL, { y: 1.0, z: 0 }, 6).box(0.4, 0.04, 0.05, STEEL, { y: 1.4 }).cyl(0.15, 0.12, 0.34, DARK, { y: 0.66, z: -0.42 }, 8);
    for (const [z, r] of [[1.0, 0], [-1.05, Math.PI]] as const) { b.cyl(0.2, 0.17, 0.16, STEEL, { y: 0.33, z }, 8).add(new THREE.CylinderGeometry(0.035, 0.04, 0.6, 6), DARK, { y: 0.43, z: z + (r ? -0.36 : 0.36), rx: Math.PI / 2 }); }
    return b.build();
  },
  submarine() {
    const b = new Builder();
    b.add(new THREE.CapsuleGeometry(0.3, 2.2, 6, 14), DARK, { y: 0.02, rx: Math.PI / 2 }, true);
    b.box(0.2, 0.44, 0.62, TEAM, { y: 0.24, z: 0.32 }, 0.86).box(0.66, 0.05, 0.22, TEAMISH, { y: 0.44, z: 0.36 }).cyl(0.025, 0.025, 0.36, STEEL, { y: 0.66, z: 0.26 }, 5);
    b.box(0.05, 0.4, 0.3, TEAMISH, { y: 0.08, z: -1.3 }).box(0.74, 0.05, 0.26, TEAMISH, { y: 0.06, z: -1.3 });
    return b.build();
  },
  carrier() {
    const b = new Builder();
    b.slab(ship(4.6, 1.0), 0.46, TEAMISH, { y: -0.1 }, 0.6);
    b.slab([[-0.3, 2.5], [0.42, 2.5], [0.62, 1.6], [0.72, -2.2], [-0.62, -2.3], [-0.82, -0.6], [-0.62, 1.5]], 0.1, { c: 0x4a4f57 }, { y: 0.38 });
    b.box(0.05, 0.012, 4.3, PALE, { x: -0.1, y: 0.48, z: 0.05, ry: 0.06 }).slab([[-0.64, -2.32], [0.74, -2.22], [0.74, -2.08], [-0.64, -2.18]], 0.02, TEAM, { y: 0.48 });
    b.box(0.24, 0.42, 0.72, PALE, { x: 0.52, y: 0.48, z: 0.1 }, 0.92).box(0.18, 0.24, 0.36, PALE, { x: 0.52, y: 0.9, z: 0.14 }).cyl(0.03, 0.02, 0.5, STEEL, { x: 0.52, y: 1.12, z: 0.1 }, 6).box(0.26, 0.06, 0.5, GLASS, { x: 0.52, y: 0.98, z: 0.16 });
    jet(b, 0.6, 0.3, -0.25, 1.5);
    jet(b, 0.6, 0.3, 0.2, -1.1);
    jet(b, 0.6, 0.3, -0.35, -1.6);
    return b.build();
  },
};

export const BUILDING_MODELS: Record<BuildingType, () => THREE.BufferGeometry> = {
  factory() {
    const b = new Builder();
    b.box(2.2, 0.7, 1.5, CONCRETE, {});
    for (let i = 0; i < 3; i++) b.add(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 3), TEAMISH, { x: -0.72 + i * 0.72, y: 0.86, rx: Math.PI / 2, rz: 0, sx: 0.88 });
    for (const x of [-0.85, -0.35]) b.cyl(0.15, 0.11, 1.5, PALE, { x, y: 0.6, z: -0.55 }, 10).cyl(0.15, 0.15, 0.14, TEAM, { x, y: 1.75, z: -0.55 }, 10);
    for (let i = 0; i < 4; i++) b.box(0.26, 0.22, 0.03, LAMP, { x: -0.75 + i * 0.5, y: 0.26, z: 0.76 });
    return b.build();
  },
  lab() {
    const b = new Builder();
    b.cyl(0.85, 0.85, 0.36, PALE, {}, 20).ball(0.78, { c: 0x68b7dc }, { y: 0.34 }, true).cyl(0.88, 0.88, 0.09, TEAM, { y: 0.32 }, 20);
    b.box(0.8, 0.5, 0.6, PALE, { x: 1.0, z: -0.2 }).box(0.06, 0.2, 0.44, LAMP, { x: 1.41, y: 0.16, z: -0.2 }).cyl(0.03, 0.03, 0.4, STEEL, { x: 1.0, y: 0.5, z: -0.2 }, 6).cyl(0.03, 0.3, 0.16, PALE, { x: 1.0, y: 0.98, z: -0.1, rx: 0.8 }, 12);
    return b.build();
  },
  rig() {
    const b = new Builder();
    b.box(1.5, 0.14, 1.5, DARK, {}).box(1.2, 0.1, 1.2, TEAM, { y: 0.14 });
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(0.09, 2.3, 0.09, STEEL, { x: x * 0.27, y: 0.2, z: z * 0.27, rz: x * 0.2, rx: -z * 0.2 });
    for (const y of [0.7, 1.3, 1.85]) b.box(0.9 - y * 0.32, 0.06, 0.9 - y * 0.32, TEAMISH, { y });
    b.box(0.26, 0.2, 0.26, TEAM, { y: 2.32 }).box(0.08, 0.1, 0.08, RED, { y: 2.52 }).cyl(0.06, 0.06, 1.9, DARK, { y: 0.2 }, 6);
    return b.build();
  },
  mine() {
    const b = new Builder();
    b.add(new THREE.ConeGeometry(0.7, 0.6, 9), { c: 0x6d5a48 }, { x: 0.85, y: 0.3, z: 0.4 }).box(0.9, 0.55, 0.8, CONCRETE, { x: -0.5, z: -0.2 }).box(0.96, 0.08, 0.86, TEAM, { x: -0.5, y: 0.55, z: -0.2 });
    b.box(0.09, 1.7, 0.09, STEEL, { x: -0.72, y: 0.55, z: -0.2, rz: 0.12 }).box(0.09, 1.7, 0.09, STEEL, { x: -0.28, y: 0.55, z: -0.2, rz: -0.12 }).add(new THREE.TorusGeometry(0.26, 0.05, 6, 16), TEAM, { x: -0.5, y: 2.2, z: -0.2 }, true);
    b.box(0.2, 0.08, 1.8, DARK, { x: 0.25, y: 0.45, z: 0.1, ry: 1.0, rx: 0.32 });
    return b.build();
  },
  fort() {
    const b = new Builder();
    b.cyl(1.3, 1.16, 0.42, CONCRETE, {}, 5, false).cyl(0.98, 0.98, 0.03, { c: 0x4d5148 }, { y: 0.41 }, 5, false);
    for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5; b.cyl(0.3, 0.27, 0.66, PALE, { x: Math.sin(a) * 1.16, z: Math.cos(a) * 1.16 }, 8, false).cyl(0.32, 0.32, 0.1, TEAM, { x: Math.sin(a) * 1.16, y: 0.62, z: Math.cos(a) * 1.16 }, 8, false); }
    b.box(0.72, 0.62, 0.72, PALE, { y: 0.42 }, 0.82).cyl(0.025, 0.025, 0.8, STEEL, { y: 1.0 }, 6).box(0.44, 0.26, 0.03, TEAM, { x: 0.23, y: 1.5 });
    return b.build();
  },
  flak() {
    const b = new Builder();
    b.cyl(0.85, 0.8, 0.16, CONCRETE, {}, 16).box(0.5, 0.36, 0.6, DARK, { x: 0.32, y: 0.16 });
    for (const x of [0.16, 0.48]) for (const y of [0.62, 0.9]) b.add(new THREE.CylinderGeometry(0.1, 0.1, 1.0, 8), PALE, { x, y, z: 0.1, rx: 0.75 }, true).add(new THREE.ConeGeometry(0.1, 0.22, 8), RED, { x, y: y + 0.44, z: 0.51, rx: 0.75 }, true);
    b.cyl(0.06, 0.06, 0.7, STEEL, { x: -0.42, y: 0.16 }, 6).add(new THREE.CylinderGeometry(0.44, 0.06, 0.2, 16), TEAM, { x: -0.42, y: 0.95, z: 0.1, rx: 0.9 }, true);
    return b.build();
  },
  shipyard() {
    const b = new Builder();
    b.box(2.1, 0.16, 1.1, CONCRETE, {});
    for (const x of [-0.75, 0.75]) for (const z of [-0.4, 0.4]) b.box(0.1, 1.5, 0.1, TEAM, { x, y: 0.16, z });
    b.box(1.75, 0.16, 0.24, TEAM, { y: 1.62, z: 0 }).box(0.14, 0.14, 0.95, TEAMISH, { x: -0.75, y: 1.5 }).box(0.14, 0.14, 0.95, TEAMISH, { x: 0.75, y: 1.5 }).box(0.3, 0.16, 0.3, DARK, { x: 0.2, y: 1.48 }).box(0.03, 0.7, 0.03, DARK, { x: 0.2, y: 0.8 });
    b.slab(ship(1.3, 0.4), 0.3, STEEL, { y: 0.16, x: 0.05, ry: Math.PI / 2 }, 0.7);
    return b.build();
  },
  silo() {
    const b = new Builder();
    b.cyl(1.0, 0.94, 0.2, CONCRETE, {}, 20).cyl(0.52, 0.52, 0.03, { c: 0x0b0d10 }, { y: 0.2 }, 20).cyl(0.6, 0.6, 0.06, TEAM, { y: 0.18 }, 20);
    b.box(0.72, 0.1, 1.1, STEEL, { x: 0.9, y: 0.22, rz: 0.5 }).box(0.72, 0.1, 1.1, STEEL, { x: -0.9, y: 0.22, rz: -0.5 });
    b.cyl(0.24, 0.24, 0.62, PALE, { y: 0.2 }, 12).add(new THREE.ConeGeometry(0.24, 0.6, 12), RED, { y: 1.1 }, true).box(0.1, 0.12, 0.1, LAMP, { x: 0.68, y: 0.2, z: 0.68 }).box(0.1, 0.12, 0.1, LAMP, { x: -0.68, y: 0.2, z: -0.68 });
    return b.build();
  },
  media() {
    const b = new Builder();
    b.box(1.1, 0.4, 0.9, PALE, {}).box(1.14, 0.07, 0.94, TEAM, { y: 0.4 }).box(0.7, 0.2, 0.03, LAMP, { y: 0.1, z: 0.46 });
    b.cyl(0.2, 0.05, 2.3, PALE, { y: 0.45 }, 4, false).cyl(0.17, 0.14, 0.34, TEAM, { y: 0.95 }, 4, false).cyl(0.13, 0.1, 0.34, TEAM, { y: 1.65 }, 4, false).ball(0.24, TEAMISH, { y: 2.1 }).cyl(0.02, 0.02, 0.6, STEEL, { y: 2.7 }, 5).ball(0.06, RED, { y: 3.32 });
    return b.build();
  },
  spaceport() {
    const b = new Builder();
    b.cyl(1.25, 1.2, 0.14, CONCRETE, {}, 24).cyl(0.8, 0.8, 0.03, DARK, { y: 0.14 }, 24).box(0.4, 2.7, 0.4, TEAMISH, { x: -0.72, y: 0.14 }, 0.9);
    for (const y of [0.9, 1.6, 2.3]) b.box(0.6, 0.07, 0.16, STEEL, { x: -0.36, y });
    b.cyl(0.26, 0.26, 1.9, PALE, { x: 0.12, y: 0.32 }, 14).add(new THREE.ConeGeometry(0.26, 0.7, 14), TEAM, { x: 0.12, y: 2.57 }, true).cyl(0.27, 0.27, 0.12, TEAM, { x: 0.12, y: 1.5 }, 14).cyl(0.22, 0.14, 0.2, DARK, { x: 0.12, y: 0.16 }, 12);
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + 0.4; b.box(0.05, 0.6, 0.3, TEAM, { x: 0.12 + Math.sin(a) * 0.36, y: 0.3, z: Math.cos(a) * 0.36, ry: a }, 0.5); }
    b.box(0.08, 0.1, 0.08, RED, { x: -0.72, y: 2.84 });
    return b.build();
  },
};
/** Flies free of its stand during strikes. */
export const jetModel = () => { const b = new Builder(); jet(b, 0, 1); return b.build(); };
export const missileModel = () => new Builder().cyl(0.16, 0.16, 1.5, PALE, { y: -0.75 }, 12).add(new THREE.ConeGeometry(0.16, 0.5, 12), RED, { y: 1.0 }, true).box(0.05, 0.4, 0.62, DARK, { y: -0.75 }).box(0.62, 0.4, 0.05, DARK, { y: -0.75 }).cyl(0.12, 0.08, 0.14, LAMP, { y: -0.88 }, 8).build();
export const satelliteModel = () => new Builder().box(0.4, 0.4, 0.7, { c: 0xd9b45a }, { y: -0.2 }).box(1.5, 0.03, 0.5, { c: 0x2a4f9e }, { x: 1.05 }).box(1.5, 0.03, 0.5, { c: 0x2a4f9e }, { x: -1.05 }).cyl(0.03, 0.26, 0.2, PALE, { z: 0.45, rx: Math.PI / 2 }, 12).box(0.42, 0.06, 0.72, TEAM, { y: 0.2 }).ball(0.06, RED, { y: 0.32 }).build();

/** Shared look: hard sun, soft sky, a little rim so figures lift off the map. */
export function miniMaterial(uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aPaint; uniform float uGrow; varying vec3 vN, vC, vW; varying float vGlow;
      void main() {
        vec3 o = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float rise = smoothstep(0.02, 0.24, dot(normalize(o), normalize(cameraPosition - o))); vec4 w = modelMatrix * instanceMatrix * vec4(position * uGrow * rise, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        vec3 team = instanceColor; vGlow = aPaint.a < -0.5 ? 1.0 : 0.0; vC = vGlow > 0.5 ? aPaint.rgb : mix(aPaint.rgb, team * (0.35 + 0.65 * max(aPaint.r, max(aPaint.g, aPaint.b))), aPaint.a);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float; uniform vec3 uSun; uniform float uWinter; varying vec3 vN, vC, vW; varying float vGlow;
      void main() {
        if (vGlow > 0.5) { gl_FragColor = vec4(vC * 2.4, 1.0); return; }
        vec3 n = normalize(vN), up = normalize(vW), v = normalize(cameraPosition - vW); float day = smoothstep(-0.12, 0.25, dot(up, uSun)), nl = max(dot(n, uSun), 0.0), sky = dot(n, up) * 0.5 + 0.5;
        vec3 light = vec3(1.0, 0.93, 0.80) * nl * 1.55 * mix(0.12, 1.0, day) * (1.0 - uWinter * 0.55) + mix(vec3(0.16, 0.13, 0.11), vec3(0.36, 0.44, 0.58), sky) * mix(0.42, 1.0, day);
        vec3 h = normalize(uSun + v); float sp = pow(max(dot(n, h), 0.0), 34.0) * 0.34 * day, rim = pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.26;
        gl_FragColor = vec4(vC * light + sp + rim * (vC + 0.25) * mix(0.4, 1.0, day), 1.0);
      }`,
  });
}
