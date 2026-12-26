import * as THREE from 'three';
import { frameAt } from './geo';
import type { Globe } from './globe';

const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } as const;
const hex = (h: number) => new THREE.Color(h);

export interface Puff {
  at: THREE.Vector3; vel?: THREE.Vector3; life: number; size: [number, number]; from: THREE.Color; to: THREE.Color; alpha: number;
  /** 0 is opaque smoke, 1 is pure light. */
  glow: number; lift?: number; drag?: number; delay?: number;
}

/** Fire, smoke and sparks. Each particle is written once and animated entirely on the graphics card. */
export class Particles {
  readonly mesh: THREE.Mesh;
  private a: Record<string, THREE.InstancedBufferAttribute> = {};
  private head = 0;
  time = 0;
  readonly uniforms: Record<string, THREE.IUniform>;
  constructor(globe: Globe, private readonly cap = 7000) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [k, n] of [['aPos', 4], ['aVel', 4], ['aSize', 4], ['aFrom', 4], ['aTo', 4]] as const) {
      this.a[k] = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      g.setAttribute(k, this.a[k]!);
    }
    for (let i = 0; i < cap; i++) this.a.aPos!.setW(i, -1e6);
    this.uniforms = { uTime: { value: 0 }, uNoise: globe.uniforms.uNoise!, uSun: globe.uniforms.uSun! };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      ...PREMUL, uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aPos, aVel, aSize, aFrom, aTo; uniform float uTime; varying vec2 vQ; varying vec4 vC; varying float vGlow, vAge, vSeed;
        void main() {
          float t = uTime - aPos.w, k = t / aVel.w; if (k < 0.0 || k > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float drag = aSize.w, s = drag > 0.01 ? (1.0 - exp(-t * drag)) / drag : t; vec3 up = normalize(aPos.xyz), p = aPos.xyz + aVel.xyz * s + up * aSize.z * t * t * 0.5;
          float size = mix(aSize.x, aSize.y, 1.0 - pow(1.0 - k, 2.2)); vQ = position.xy; vAge = k; vGlow = aTo.w; vSeed = fract(aPos.w * 7.13 + aPos.x * 91.7);
          float a = aFrom.w * smoothstep(0.0, 0.06, k) * (1.0 - smoothstep(0.45, 1.0, k)); vC = vec4(mix(aFrom.rgb, aTo.rgb, smoothstep(0.0, 0.55, k)), a);
          float r = vSeed * 6.28 + k * (vSeed - 0.5) * 2.0; vec2 q = mat2(cos(r), sin(r), -sin(r), cos(r)) * position.xy; vec4 v = viewMatrix * vec4(p, 1.0); v.xy += q * size; gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        precision highp float; precision highp sampler3D; uniform sampler3D uNoise; varying vec2 vQ; varying vec4 vC; varying float vGlow, vAge, vSeed;
        void main() { float d = length(vQ); if (d > 1.0) discard; float n = texture(uNoise, vec3(vQ * 0.42 + vSeed, vSeed * 3.0 + vAge * 0.35)).r; float soft = smoothstep(1.0, 0.0, d + (n - 0.5) * 1.1 * (1.0 - vGlow)); float glow = exp(-d * d * 5.5) - 0.004; float a = mix(soft, glow, vGlow) * vC.a; if (a < 0.004) discard;
          float shade = mix(0.72 + 0.5 * n + 0.25 * vQ.y * (1.0 - vGlow), 1.0, vGlow); gl_FragColor = vec4(vC.rgb * shade * a, a * (1.0 - vGlow)); }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
  }
  emit(p: Puff) {
    const i = this.head;
    this.head = (this.head + 1) % this.cap;
    const a = this.a;
    a.aPos!.setXYZW(i, p.at.x, p.at.y, p.at.z, this.time + (p.delay ?? 0));
    a.aVel!.setXYZW(i, p.vel?.x ?? 0, p.vel?.y ?? 0, p.vel?.z ?? 0, p.life);
    a.aSize!.setXYZW(i, p.size[0], p.size[1], p.lift ?? 0, p.drag ?? 0);
    a.aFrom!.setXYZW(i, p.from.r, p.from.g, p.from.b, p.alpha);
    a.aTo!.setXYZW(i, p.to.r, p.to.g, p.to.b, p.glow);
    for (const k in a) a[k]!.needsUpdate = true;
  }
  update(dt: number) { this.time += dt; this.uniforms.uTime!.value = this.time; }
}

export interface Arrow { from: THREE.Vector3; to: THREE.Vector3; color: THREE.Color; width?: number; hop?: number }

/** Ribbons along great circles: tracers and missile trails that fly, and planning arrows that stay. */
export class Arcs {
  readonly mesh: THREE.Mesh;
  readonly arrows: THREE.Mesh;
  private a: Record<string, THREE.InstancedBufferAttribute>;
  private b: Record<string, THREE.InstancedBufferAttribute>;
  private head = 0;
  private time = 0;
  private readonly uniforms = { uTime: { value: 0 } };
  constructor(private readonly cap = 320, private readonly arrowCap = 24) {
    const strip = (n: number, count: number) => {
      const g = new THREE.InstancedBufferGeometry();
      const pos: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= n; i++) pos.push(i / n, -1, 0, i / n, 1, 0);
      for (let i = 0; i < n; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      const a: Record<string, THREE.InstancedBufferAttribute> = {};
      for (const [k, s] of [['aFrom', 3], ['aTo', 3], ['aShape', 4], ['aColor', 4], ['aTail', 2]] as const) { a[k] = new THREE.InstancedBufferAttribute(new Float32Array(count * s), s).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute; g.setAttribute(k, a[k]!); }
      return { g, a };
    };
    const vs = (arrow: boolean) => /* glsl */ `
      attribute vec3 aFrom, aTo; attribute vec4 aShape, aColor; attribute vec2 aTail; uniform float uTime; varying float vT, vK, vSide, vFace, vLen; varying vec4 vC; varying vec2 vTail;
      vec3 arc(float t) { float w = acos(clamp(dot(aFrom, aTo), -1.0, 1.0)), s = sin(w); vec3 d = w < 1e-4 ? aFrom : (aFrom * sin((1.0 - t) * w) + aTo * sin(t * w)) / s; return normalize(d) * (${arrow ? '1.0075' : '1.0012'} + 4.0 * t * (1.0 - t) * aShape.x); }
      void main() {
        float t = position.x; vec3 p = arc(t), q = arc(min(1.0, t + 0.01)) - arc(max(0.0, t - 0.01)); ${arrow
          ? 'float wid = t > 0.84 ? 1.0 * (1.0 - t) / 0.16 : 0.42 * smoothstep(0.0, 0.16, t); vec3 side = normalize(cross(normalize(p), q));'
          : 'float wid = 1.0; vec3 side = normalize(cross(cameraPosition - p, q));'}
        p += side * position.y * aShape.y * wid; vT = t; vSide = position.y; vC = aColor; vTail = aTail; vK = (uTime - aShape.z) / max(0.001, aShape.w); vLen = acos(clamp(dot(aFrom, aTo), -1.0, 1.0)); vFace = smoothstep(-0.05, 0.2, dot(normalize(p), normalize(cameraPosition - p))); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`;
    const s = strip(48, cap);
    this.a = s.a;
    for (let i = 0; i < cap; i++) this.a.aShape!.setXYZW(i, 0, 0, -1e6, 0.01);
    this.mesh = new THREE.Mesh(s.g, new THREE.ShaderMaterial({ ...PREMUL, uniforms: this.uniforms, side: THREE.DoubleSide, vertexShader: vs(false), fragmentShader: /* glsl */ `
      precision highp float; varying float vT, vK, vSide, vFace, vLen; varying vec4 vC; varying vec2 vTail;
      void main() { float h = vK * (1.0 + vTail.x), b = h - vT; if (b < 0.0 || vK > 1.0 + vTail.y || vK < 0.0) discard; float a = exp(-b / max(0.01, vTail.x) * 2.4) * (1.0 - vSide * vSide) * (1.0 - smoothstep(1.0, 1.0 + vTail.y + 0.001, vK)); float hot = exp(-b * 60.0); vec3 c = vC.rgb * a + vec3(1.0, 0.9, 0.7) * hot * a * 2.0; gl_FragColor = vec4(c * vC.a, a * vC.a * 0.25); }` }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    const r = strip(40, arrowCap);
    this.b = r.a;
    r.g.instanceCount = 0;
    this.arrows = new THREE.Mesh(r.g, new THREE.ShaderMaterial({ ...PREMUL, uniforms: this.uniforms, side: THREE.DoubleSide, depthTest: false, vertexShader: vs(true), fragmentShader: /* glsl */ `
      precision highp float; uniform float uTime; varying float vT, vK, vSide, vFace, vLen; varying vec4 vC; varying vec2 vTail;
      void main() { float edge = smoothstep(1.0, 0.72, abs(vSide)); float run = fract(vT * max(2.0, vLen * 26.0) + abs(vSide) * 0.35 - uTime * 1.3), chev = smoothstep(0.0, 0.12, run) * (1.0 - smoothstep(0.42, 0.55, run)); float body = 0.42 + 0.5 * chev * step(vT, 0.84) + 0.5 * step(0.84, vT); float rim = smoothstep(0.66, 0.9, abs(vSide)); float a = edge * vFace * vC.a * smoothstep(0.0, 0.12, vT); gl_FragColor = vec4(mix(vC.rgb * body, vec3(1.0, 0.96, 0.88), rim * 0.55) * a, a * 0.9); }` }));
    this.arrows.frustumCulled = false;
    this.arrows.renderOrder = 7;
  }
  fire(o: { from: THREE.Vector3; to: THREE.Vector3; hop: number; width: number; color: THREE.Color; dur: number; tail?: number; linger?: number; alpha?: number; delay?: number }) {
    const i = this.head;
    this.head = (this.head + 1) % this.cap;
    const a = this.a;
    const f = o.from.clone().normalize();
    const t = o.to.clone().normalize();
    a.aFrom!.setXYZ(i, f.x, f.y, f.z);
    a.aTo!.setXYZ(i, t.x, t.y, t.z);
    a.aShape!.setXYZW(i, o.hop, o.width, this.time + (o.delay ?? 0), o.dur);
    a.aColor!.setXYZW(i, o.color.r, o.color.g, o.color.b, o.alpha ?? 1);
    a.aTail!.setXY(i, o.tail ?? 0.25, o.linger ?? 0.15);
    for (const k in a) a[k]!.needsUpdate = true;
  }
  setArrows(list: Arrow[]) {
    const n = Math.min(list.length, this.arrowCap);
    list.slice(0, n).forEach((x, i) => {
      const f = x.from.clone().normalize();
      const t = x.to.clone().normalize();
      const len = f.angleTo(t);
      this.b.aFrom!.setXYZ(i, f.x, f.y, f.z);
      this.b.aTo!.setXYZ(i, t.x, t.y, t.z);
      this.b.aShape!.setXYZW(i, x.hop ?? Math.min(0.2, len * 0.16), x.width ?? Math.min(0.034, 0.01 + len * 0.055), 0, 1);
      this.b.aColor!.setXYZW(i, x.color.r, x.color.g, x.color.b, 0.95);
    });
    (this.arrows.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
    for (const k in this.b) this.b[k]!.needsUpdate = true;
  }
  update(dt: number) { this.time += dt; this.uniforms.uTime.value = this.time; }
}

/** A volumetric mushroom cloud, marched through real three-dimensional noise. */
class Mushroom {
  readonly mesh: THREE.Mesh;
  t = 0;
  constructor(globe: Globe, at: THREE.Vector3, readonly size: number, readonly life: number, steps: number) {
    const up = at.clone().normalize();
    const { east, north } = frameAt(up);
    const g = new THREE.BoxGeometry(2.6, 2.3, 2.6).translate(0, 1.1, 0);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      ...PREMUL, side: THREE.BackSide, depthTest: false,
      uniforms: { uT: { value: 0 }, uLife: { value: life }, uNoise: globe.uniforms.uNoise!, uSunL: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() }, uDay: { value: 1 } },
      vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        precision highp float; precision highp sampler3D; uniform sampler3D uNoise; uniform float uT, uLife, uDay; uniform vec3 uSunL, uCam; varying vec3 vP;
        float fbm(vec3 p) { return texture(uNoise, p).r * 0.62 + texture(uNoise, p * 2.7 + 0.3).r * 0.27 + texture(uNoise, p * 6.1 + 0.7).r * 0.11; }
        float grow, hc, R;
        float dens(vec3 p) {
          float r = length(p.xz); vec2 q = vec2(r - R * 0.55, (p.y - hc) * 1.12); float tor = length(q) - R * 0.47; float dome = (length(vec3(p.x, (p.y - hc - R * 0.10) * 1.45, p.z)) - R * 0.86) * 0.8; float cap = min(tor, dome);
          float w = 0.10 + 0.05 * sin(p.y * 7.0 - uT * 1.4) + 0.26 * exp(-p.y * 7.5) + 0.13 * smoothstep(hc - R * 0.9, hc, p.y); float stem = max(r - w, max(p.y - hc, -p.y)); float skirt = length(vec2(r - 0.26 - grow * 0.62, (p.y - 0.06) * 1.7)) - 0.13 * (1.0 - grow * 0.35);
          float d = min(cap, min(stem, skirt)); float a = atan(p.z, p.x); float roll = uT * 0.32; vec3 np = vec3(p.x, p.y - uT * 0.05, p.z) * 0.85 + vec3(0.0, sin(length(q) * 9.0 - roll * 5.0) * 0.03, 0.0) + 0.01 * a; float n = fbm(np);
          return smoothstep(0.02, 0.24, -d + (n - 0.47) * 0.62);
        }
        void main() {
          grow = 1.0 - exp(-uT * 0.62); hc = 0.16 + 1.18 * (1.0 - exp(-uT * 0.50)); R = 0.16 + 0.60 * (1.0 - exp(-uT * 0.42));
          vec3 ro = uCam, rd = normalize(vP - uCam); vec3 lo = vec3(-1.3, -0.05, -1.3), hi = vec3(1.3, 2.25, 1.3), a = (lo - ro) / rd, b = (hi - ro) / rd, mn = min(a, b), mx = max(a, b); float t0 = max(max(mn.x, mn.y), max(mn.z, 0.0)), t1 = min(mx.x, min(mx.y, mx.z)); if (t1 <= t0) discard;
          float ds = (t1 - t0) / float(${steps}), jit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); float t = t0 + ds * jit, T = 1.0; vec3 C = vec3(0.0); float fade = 1.0 - smoothstep(uLife - 3.2, uLife, uT), heat = exp(-uT * 0.50);
          for (int i = 0; i < ${steps}; i++) { vec3 p = ro + rd * t; if (p.y > -0.02) { float d = dens(p) * fade; if (d > 0.01) { float sh = dens(p + uSunL * 0.16); float r = length(p - vec3(0.0, hc - R * 0.2, 0.0)); float core = heat * (1.0 - smoothstep(0.0, R * 1.25, r)) + heat * 0.55 * (1.0 - smoothstep(0.05, 0.22, length(p.xz))) * step(p.y, hc);
              vec3 smoke = mix(vec3(0.30, 0.255, 0.225), vec3(0.62, 0.56, 0.50), clamp(p.y / 1.8, 0.0, 1.0)); vec3 lit = smoke * (vec3(1.25, 1.10, 0.92) * (1.0 - sh * 0.80) * mix(0.25, 1.0, uDay) + vec3(0.17, 0.20, 0.27)); vec3 fire = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.72, 0.30), clamp(core * 1.5, 0.0, 1.0)) * core * 7.5;
              float al = 1.0 - exp(-d * ds * 15.0); C += T * al * (lit + fire); T *= 1.0 - al; if (T < 0.02) break; } } t += ds; }
          if (T > 0.995) discard; gl_FragColor = vec4(C, 1.0 - T);
        }`,
    }));
    this.mesh.matrixAutoUpdate = false;
    this.mesh.matrix.makeBasis(east, up, north.clone().negate()).scale(new THREE.Vector3(size, size, size)).setPosition(up.x * 1.0006, up.y * 1.0006, up.z * 1.0006);
    this.mesh.renderOrder = 10;
    this.mesh.frustumCulled = false;
  }
  update(dt: number, cam: THREE.Vector3, sun: THREE.Vector3): boolean {
    this.t += dt;
    const u = (this.mesh.material as THREE.ShaderMaterial).uniforms;
    u.uT!.value = this.t;
    const inv = this.mesh.matrix.clone().invert();
    (u.uCam!.value as THREE.Vector3).copy(cam).applyMatrix4(inv);
    const s = sun.clone().transformDirection(inv);
    (u.uSunL!.value as THREE.Vector3).copy(s);
    u.uDay!.value = THREE.MathUtils.smoothstep(s.y, -0.1, 0.3);
    return this.t < this.life;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}

class Beam {
  readonly mesh: THREE.Mesh;
  t = 0;
  constructor(at: THREE.Vector3, readonly life: number, color: THREE.Color) {
    const up = at.clone().normalize();
    this.mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).translate(0, 0.5, 0), new THREE.ShaderMaterial({
      ...PREMUL, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uC: { value: color } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN, vV; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'precision highp float; uniform float uT; uniform vec3 uC; varying vec2 vUv; varying vec3 vN, vV; void main() { float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.0), on = smoothstep(0.0, 0.06, uT) * (1.0 - smoothstep(0.62, 1.0, uT)), n = 0.8 + 0.2 * sin(vUv.y * 90.0 - uT * 120.0); vec3 c = mix(uC, vec3(1.0), f * f) * f * on * n * 5.0 * (1.0 - vUv.y * 0.7); gl_FragColor = vec4(c, 0.0); }',
    }));
    this.mesh.matrixAutoUpdate = false;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    this.mesh.matrix.compose(up, q, new THREE.Vector3(0.0065, 2.4, 0.0065));
    this.mesh.renderOrder = 10;
    this.mesh.frustumCulled = false;
  }
  update(dt: number) { this.t += dt; (this.mesh.material as THREE.ShaderMaterial).uniforms.uT!.value = this.t / this.life; return this.t < this.life; }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}

/** The effects a director can call for. Everything is fire-and-forget; timing lives with the caller. */
export class Effects {
  readonly group = new THREE.Group();
  readonly particles: Particles;
  readonly arcs = new Arcs();
  private clouds: Mushroom[] = [];
  private beams: Beam[] = [];
  constructor(private readonly globe: Globe, private readonly quality: 'low' | 'medium' | 'high' | 'ultra') {
    this.particles = new Particles(globe);
    this.group.add(this.particles.mesh, this.arcs.mesh, this.arcs.arrows);
  }
  private scatter(at: THREE.Vector3, r: number): THREE.Vector3 {
    const up = at.clone().normalize();
    const { east, north } = frameAt(up);
    const a = Math.random() * 6.283;
    const d = Math.sqrt(Math.random()) * r;
    return up.addScaledVector(east, Math.cos(a) * d).addScaledVector(north, Math.sin(a) * d).normalize();
  }
  private get density() { return this.quality === 'low' ? 0.45 : this.quality === 'medium' ? 0.75 : 1; }
  /** `size` is the fireball radius in planet radii. */
  explosion(at: THREE.Vector3, size: number, delay = 0) {
    const up = at.clone().normalize();
    const base = up.clone().multiplyScalar(1.002);
    const P = this.particles;
    P.emit({ at: base, life: 0.32, size: [size * 1.4, size * 3.2], from: hex(0xfff0c0).multiplyScalar(4), to: hex(0xff7a20).multiplyScalar(2), alpha: 1, glow: 1, delay });
    for (let i = 0; i < 9 * this.density; i++) {
      const v = this.scatter(up, 1).sub(up).multiplyScalar(size * 2.2).addScaledVector(up, size * (0.7 + Math.random() * 1.6));
      P.emit({ at: base, vel: v, life: 0.5 + Math.random() * 0.4, size: [size * 0.35, size * 0.95], from: hex(0xffb347).multiplyScalar(2.6), to: hex(0x3a1c10), alpha: 0.95, glow: 0.35, drag: 3.2, delay });
    }
    for (let i = 0; i < 7 * this.density; i++) {
      const v = this.scatter(up, 1).sub(up).multiplyScalar(size * 0.9).addScaledVector(up, size * (0.8 + Math.random() * 0.8));
      P.emit({ at: base, vel: v, life: 1.5 + Math.random() * 1.2, size: [size * 0.5, size * 1.9], from: hex(0x4a4038), to: hex(0x1c1b1c), alpha: 0.5, glow: 0, drag: 1.5, delay: delay + 0.1 });
    }
    for (let i = 0; i < 10 * this.density; i++) {
      const v = this.scatter(up, 1).sub(up).multiplyScalar(size * 7).addScaledVector(up, size * (3 + Math.random() * 6));
      P.emit({ at: base, vel: v, life: 0.35 + Math.random() * 0.4, size: [size * 0.13, size * 0.03], from: hex(0xffd890).multiplyScalar(5), to: hex(0xff6010).multiplyScalar(2), alpha: 1, glow: 1, lift: -size * 16, delay });
    }
  }
  smoke(at: THREE.Vector3, size: number, dark = 0.5) {
    const up = at.clone().normalize();
    const c = new THREE.Color(0.24 - dark * 0.14, 0.22 - dark * 0.13, 0.21 - dark * 0.12);
    this.particles.emit({ at: this.scatter(up, size * 0.4).multiplyScalar(1.001), vel: up.clone().multiplyScalar(size * (0.7 + Math.random() * 0.5)).add(new THREE.Vector3(size * 0.25, 0, size * 0.1)), life: 3 + Math.random() * 2, size: [size * 0.25, size * 1.15], from: c, to: c.clone().multiplyScalar(0.8), alpha: 0.42, glow: 0 });
  }
  fire(at: THREE.Vector3, size: number) {
    const up = at.clone().normalize();
    this.particles.emit({ at: this.scatter(up, size * 0.5).multiplyScalar(1.001), vel: up.clone().multiplyScalar(size * 1.4), life: 0.6 + Math.random() * 0.4, size: [size * 0.42, size * 0.1], from: hex(0xffa040).multiplyScalar(2.4), to: hex(0xff3000).multiplyScalar(1.4), alpha: 0.9, glow: 0.8 });
  }
  haze(at: THREE.Vector3, size: number, color: THREE.Color) {
    const up = at.clone().normalize();
    this.particles.emit({ at: this.scatter(up, size).multiplyScalar(1.003), vel: this.scatter(up, 1).sub(up).multiplyScalar(size * 0.25), life: 3.5, size: [size * 0.4, size * 0.95], from: color, to: color, alpha: 0.16, glow: 0.25 });
  }
  burst(at: THREE.Vector3, size: number, color: THREE.Color) {
    const up = at.clone().normalize();
    const base = up.clone().multiplyScalar(1.004);
    this.particles.emit({ at: base, life: 0.7, size: [size, size * 3.4], from: color.clone().multiplyScalar(2), to: color, alpha: 0.7, glow: 1 });
    for (let i = 0; i < 22 * this.density; i++) this.particles.emit({ at: base, vel: this.scatter(up, 1).sub(up).multiplyScalar(size * 3.4).addScaledVector(up, size * (1.5 + Math.random() * 2.6)), life: 0.8 + Math.random() * 0.6, size: [size * 0.11, size * 0.03], from: color.clone().multiplyScalar(3), to: color.clone().multiplyScalar(1.5), alpha: 1, glow: 1, lift: -size * 5, drag: 1 });
  }
  splash(at: THREE.Vector3, size: number, delay = 0) {
    const up = at.clone().normalize();
    for (let i = 0; i < 7 * this.density; i++) this.particles.emit({ at: up.clone().multiplyScalar(1.0006), vel: this.scatter(up, 1).sub(up).multiplyScalar(size * 0.9).addScaledVector(up, size * (2.5 + Math.random() * 2.5)), life: 0.6 + Math.random() * 0.4, size: [size * 0.24, size * 0.66], from: hex(0xdcebf5), to: hex(0x9fb8c8), alpha: 0.6, glow: 0.1, lift: -size * 9, delay });
  }
  tracer(from: THREE.Vector3, to: THREE.Vector3, color: THREE.Color, dur: number, delay = 0, hop = 0.006) { this.arcs.fire({ from, to, hop, width: 0.0011, color: color.clone().multiplyScalar(3.4), dur, tail: 0.3, linger: 0.05, delay }); }
  mushroom(at: THREE.Vector3, size: number, life = 10) {
    const m = new Mushroom(this.globe, at, size, life, this.quality === 'low' ? 18 : this.quality === 'medium' ? 28 : 40);
    this.clouds.push(m);
    this.group.add(m.mesh);
  }
  beam(at: THREE.Vector3, color: THREE.Color, life = 1.9) {
    const b = new Beam(at, life, color);
    this.beams.push(b);
    this.group.add(b.mesh);
  }
  clear() {
    for (const x of [...this.clouds, ...this.beams]) { this.group.remove(x.mesh); x.dispose(); }
    this.clouds = [];
    this.beams = [];
  }
  update(dt: number, cam: THREE.Vector3) {
    this.particles.update(dt);
    this.arcs.update(dt);
    this.clouds = this.clouds.filter((m) => { const on = m.update(dt, cam, this.globe.sun); if (!on) { this.group.remove(m.mesh); m.dispose(); } return on; });
    this.beams = this.beams.filter((m) => { const on = m.update(dt); if (!on) { this.group.remove(m.mesh); m.dispose(); } return on; });
  }
}
