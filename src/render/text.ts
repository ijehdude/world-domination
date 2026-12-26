import * as THREE from 'three';
import type { Atlas, Face, Sign } from './atlas';
import { dirOf, frameAt, type LatLon } from './geo';

/** Shared quad for every instanced layer here. */
function quad(): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
  return g;
}

/** A growable set of per-instance attributes, refilled whenever the map changes. */
class Batch {
  readonly geo = quad();
  private data: Record<string, Float32Array> = {};
  n = 0;
  private cap = 0;
  constructor(private readonly spec: Record<string, number>) { this.grow(256); }
  private grow(cap: number) {
    // Three remembers how many instances the first buffers held and never draws more, until the geometry is disposed.
    this.geo.dispose();
    for (const [k, size] of Object.entries(this.spec)) {
      const a = new Float32Array(cap * size);
      if (this.data[k]) a.set(this.data[k]!);
      this.data[k] = a;
      const at = new THREE.InstancedBufferAttribute(a, size);
      at.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(k, at);
    }
    this.cap = cap;
  }
  clear() { this.n = 0; }
  push(v: Record<string, ArrayLike<number>>) {
    if (this.n >= this.cap) this.grow(this.cap * 2);
    for (const k in this.spec) this.data[k]!.set(v[k]!, this.n * this.spec[k]!);
    this.n++;
  }
  commit() {
    this.geo.instanceCount = this.n;
    for (const k in this.spec) this.geo.getAttribute(k)!.needsUpdate = true;
  }
}

const SDF = /* glsl */ `
uniform sampler2D uAtlas;
float sdf(vec2 uv) { return texture2D(uAtlas, uv).r; }
// Width of one screen pixel in distance units, so edges are antialiased at every size.
float edge(vec2 uv) { vec2 t = fwidth(uv) * vec2(2048.0, 1024.0); return clamp(0.5 * max(t.x, t.y) / 10.0, 0.012, 0.4); }
`;

/** Lettering painted onto the ground: region names, and empire names that bend along their territory. */
export class SurfaceText {
  readonly mesh: THREE.Mesh;
  private batch = new Batch({ aDir: 3, aRight: 3, aSize: 2, aUv: 4, aColor: 4, aFade: 4 });
  readonly uniforms: Record<string, THREE.IUniform>;
  constructor(private readonly atlas: Atlas) {
    this.uniforms = { uAtlas: { value: atlas.texture }, uZoom: { value: 3 }, uAlpha: { value: 1 }, uLift: { value: 1.006 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec3 aDir, aRight; attribute vec2 aSize; attribute vec4 aUv, aColor, aFade; uniform float uZoom, uAlpha, uLift; varying vec2 vUv; varying vec4 vColor;
        void main() {
          vec3 up = cross(aDir, aRight); vec3 p = aDir * uLift + aRight * position.x * aSize.x + up * position.y * aSize.y;
          vUv = vec2(mix(aUv.x, aUv.z, position.x + 0.5), mix(aUv.w, aUv.y, position.y + 0.5));
          float facing = dot(aDir, normalize(cameraPosition - p)), a = smoothstep(0.10, 0.34, facing) * smoothstep(aFade.x, aFade.y, uZoom) * (1.0 - smoothstep(aFade.z, aFade.w, uZoom)) * uAlpha;
          vColor = vec4(aColor.rgb, aColor.a * a); gl_Position = a < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        precision highp float; varying vec2 vUv; varying vec4 vColor; ${SDF}
        void main() { float d = sdf(vUv), w = edge(vUv); float fill = smoothstep(0.5 - w, 0.5 + w, d), halo = smoothstep(0.12, 0.52, d) * 0.62; float a = max(fill, halo); if (a < 0.01) discard; gl_FragColor = vec4(vColor.rgb * fill / max(a, 0.001), a * vColor.a); }`,
    });
    this.mesh = new THREE.Mesh(this.batch.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }
  clear() { this.batch.clear(); }
  commit() { this.batch.commit(); }
  /** Lay text along a curve. `at(t)` gives the direction for t in ems from the centre, `size` is one em in planet radii. */
  along(face: Face, text: string, size: number, tracking: number, color: THREE.Color, alpha: number, fade: [number, number, number, number], at: (d: number) => THREE.Vector3) {
    const total = this.atlas.measure(face, text, tracking);
    let pen = -total / 2;
    for (const ch of text) {
      const g = this.atlas.glyph(face, ch);
      if (g.w) {
        const cx = pen + g.x + g.w / 2;
        const p = at(cx * size);
        const q = at(cx * size + 0.002);
        const right = q.sub(p).addScaledVector(p, -q.dot(p)).normalize();
        const up = new THREE.Vector3().crossVectors(p, right);
        const dy = (g.y - g.h / 2 - 0.35) * size;
        const dir = p.clone().addScaledVector(up, dy).normalize();
        this.batch.push({ aDir: dir.toArray(), aRight: right.toArray(), aSize: [g.w * size, g.h * size], aUv: g.uv, aColor: [color.r, color.g, color.b, alpha], aFade: fade });
      }
      pen += g.advance + tracking;
    }
  }
  /** A level label at a point. */
  flat(face: Face, text: string, at: LatLon, size: number, tracking: number, color: THREE.Color, alpha: number, fade: [number, number, number, number]) {
    const up = dirOf(at[0], at[1]);
    const { east } = frameAt(up);
    this.along(face, text, size, tracking, color, alpha, fade, (d) => up.clone().addScaledVector(east, d).normalize());
  }
}

export interface QuadStyle {
  /** Camera distances between which the quad is visible: fades in from a to b, out from c to d. */
  fade: [number, number, number, number];
  /** How far above the ground the anchor floats, in planet radii. */
  lift?: number;
}
export const ALWAYS: [number, number, number, number] = [-1, 0, 90, 91];

/** Screen-facing badges: pills, icons and numbers pinned to places on Earth but sized in pixels. */
export class Badges {
  readonly mesh: THREE.Mesh;
  private batch = new Batch({ aDir: 4, aBox: 4, aUv: 4, aColor: 4, aFade: 4, aKind: 4 });
  readonly uniforms: Record<string, THREE.IUniform>;
  constructor(private readonly atlas: Atlas) {
    this.uniforms = { uAtlas: { value: atlas.texture }, uZoom: { value: 3 }, uRes: { value: new THREE.Vector2(1, 1) }, uScale: { value: 1 }, uAlpha: { value: 1 }, uTime: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 aDir, aBox, aUv, aColor, aFade, aKind; uniform float uZoom, uScale, uAlpha, uTime; uniform vec2 uRes; varying vec2 vUv, vPx, vHalf; varying vec4 vColor, vKind;
        void main() {
          vec3 p = aDir.xyz * aDir.w; float facing = dot(aDir.xyz, normalize(cameraPosition - p)), a = smoothstep(0.06, 0.22, facing) * smoothstep(aFade.x, aFade.y, uZoom) * (1.0 - smoothstep(aFade.z, aFade.w, uZoom)) * uAlpha;
          if (aKind.w > 0.5) a *= 0.55 + 0.45 * sin(uTime * 6.0);
          vec4 c = projectionMatrix * viewMatrix * vec4(p, 1.0); vec2 grow = aKind.x > 0.5 ? vec2(2.0) : vec2(0.0); vec2 size = aBox.zw + grow; vec2 px = floor(aBox.xy * uScale + 0.5) + position.xy * size * uScale;
          c.xy += px * 2.0 / uRes * c.w; vPx = position.xy * size; vHalf = aBox.zw * 0.5; vKind = aKind; vColor = vec4(aColor.rgb, aColor.a * a);
          vUv = vec2(mix(aUv.x, aUv.z, position.x + 0.5), mix(aUv.w, aUv.y, position.y + 0.5)); gl_Position = a < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : c;
        }`,
      fragmentShader: /* glsl */ `
        precision highp float; varying vec2 vUv, vPx, vHalf; varying vec4 vColor, vKind; uniform float uScale; ${SDF}
        void main() {
          if (vKind.x < 0.5) { float d = sdf(vUv), w = edge(vUv); float a = smoothstep(0.5 - w, 0.5 + w, d); float halo = vKind.z * smoothstep(0.14, 0.5, d); float o = max(a, halo * 0.7); if (o < 0.01) discard; gl_FragColor = vec4(vColor.rgb * a / max(o, 0.001), o * vColor.a); return; }
          vec2 q = abs(vPx) - vHalf + vKind.y; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - vKind.y; float aa = 0.6 / uScale;
          float a = 1.0 - smoothstep(-aa, aa, d); if (vKind.x > 1.5) a *= smoothstep(-vKind.z - aa, -vKind.z + aa, d); if (a < 0.01) discard; gl_FragColor = vec4(vColor.rgb, a * vColor.a);
        }`,
    });
    this.mesh = new THREE.Mesh(this.batch.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
  }
  clear() { this.batch.clear(); }
  commit() { this.batch.commit(); }
  private put(dir: THREE.Vector3, box: number[], uv: number[], c: THREE.Color, alpha: number, s: QuadStyle, kind: number[]) {
    this.batch.push({ aDir: [dir.x, dir.y, dir.z, s.lift ?? 1.012], aBox: box, aUv: uv, aColor: [c.r, c.g, c.b, alpha], aFade: s.fade, aKind: kind });
  }
  /** A filled rounded box; x and y are pixels from the anchor to its centre. */
  box(dir: THREE.Vector3, x: number, y: number, w: number, h: number, radius: number, c: THREE.Color, alpha: number, s: QuadStyle, pulse = false) { this.put(dir, [x, y, w, h], [0, 0, 1, 1], c, alpha, s, [1, Math.min(radius, h / 2, w / 2), 0, pulse ? 1 : 0]); }
  outline(dir: THREE.Vector3, x: number, y: number, w: number, h: number, radius: number, line: number, c: THREE.Color, alpha: number, s: QuadStyle, pulse = false) { this.put(dir, [x, y, w, h], [0, 0, 1, 1], c, alpha, s, [2, Math.min(radius, h / 2, w / 2), line, pulse ? 1 : 0]); }
  icon(dir: THREE.Vector3, x: number, y: number, size: number, name: Sign, c: THREE.Color, alpha: number, s: QuadStyle, pulse = false, halo = 0) {
    const g = this.atlas.icon(name);
    this.put(dir, [x, y, size * g.w, size * g.h], g.uv, c, alpha, s, [0, 0, halo, pulse ? 1 : 0]);
  }
  /** Text centred on x, y. Returns its width in pixels. */
  text(dir: THREE.Vector3, x: number, y: number, size: number, text: string, c: THREE.Color, alpha: number, s: QuadStyle, halo = 0, face: Face = 'map', tracking = 0.01): number {
    const w = this.atlas.measure(face, text, tracking) * size;
    let pen = x - w / 2;
    for (const ch of text) {
      const g = this.atlas.glyph(face, ch);
      if (g.w) this.put(dir, [pen + (g.x + g.w / 2) * size, y + (g.y - g.h / 2 - 0.35) * size, g.w * size, g.h * size], g.uv, c, alpha, s, [0, 0, halo, 0]);
      pen += (g.advance + tracking) * size;
    }
    return w;
  }
  measure(text: string, size: number) { return this.atlas.measure('map', text, 0.01) * size; }
}
