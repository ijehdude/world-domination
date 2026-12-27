import * as THREE from 'three';
import type { Shared } from './materials';

const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } as const;
const hex = (h: number, k = 1) => new THREE.Color(h).multiplyScalar(k);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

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
  constructor(s: Shared, private readonly cap = 6000) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [k, n] of [['aPos', 4], ['aVel', 4], ['aSize', 4], ['aFrom', 4], ['aTo', 4]] as const) {
      this.a[k] = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      g.setAttribute(k, this.a[k]!);
    }
    for (let i = 0; i < cap; i++) this.a.aPos!.setW(i, -1e6);
    this.uniforms = { uTime: { value: 0 }, uNoise: s.uSmoke, uNight: s.uNight };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      ...PREMUL, uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aPos, aVel, aSize, aFrom, aTo; uniform float uTime; varying vec2 vQ; varying vec4 vC; varying float vGlow, vAge, vSeed;
        void main() {
          float t = uTime - aPos.w, k = t / aVel.w; if (k < 0.0 || k > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float drag = aSize.w, s = drag > 0.01 ? (1.0 - exp(-t * drag)) / drag : t; vec3 up = vec3(0.0, 1.0, 0.0), p = aPos.xyz + aVel.xyz * s + up * aSize.z * t * t * 0.5;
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

/** A volumetric mushroom cloud, marched through real three-dimensional noise. */
class Mushroom {
  readonly mesh: THREE.Mesh;
  t = 0;
  constructor(s: Shared, at: THREE.Vector3, readonly size: number, readonly life: number, steps: number, tint: THREE.Color) {
    const g = new THREE.BoxGeometry(2.6, 2.3, 2.6).translate(0, 1.1, 0);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      ...PREMUL, side: THREE.BackSide, depthTest: false,
      uniforms: { uT: { value: 0 }, uLife: { value: life }, uNoise: s.uSmoke, uTint: { value: tint }, uSunL: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() }, uDay: { value: 1 } },
      vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        precision highp float; precision highp sampler3D; uniform sampler3D uNoise; uniform float uT, uLife, uDay; uniform vec3 uSunL, uCam, uTint; varying vec3 vP;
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
              vec3 smoke = mix(vec3(0.30, 0.255, 0.225), vec3(0.62, 0.56, 0.50), clamp(p.y / 1.8, 0.0, 1.0)); vec3 lit = smoke * uTint * (vec3(1.25, 1.10, 0.92) * (1.0 - sh * 0.80) * mix(0.25, 1.0, uDay) + vec3(0.17, 0.20, 0.27)); vec3 fire = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.72, 0.30), clamp(core * 1.5, 0.0, 1.0)) * core * 7.5;
              float al = 1.0 - exp(-d * ds * 15.0); C += T * al * (lit + fire); T *= 1.0 - al; if (T < 0.02) break; } } t += ds; }
          if (T > 0.995) discard; gl_FragColor = vec4(C, 1.0 - T);
        }`,
    }));
    this.mesh.position.copy(at);
    this.mesh.scale.setScalar(size);
    this.mesh.updateMatrixWorld();
    this.mesh.renderOrder = 10;
    this.mesh.frustumCulled = false;
  }
  update(dt: number, cam: THREE.Vector3, sun: THREE.Vector3): boolean {
    this.t += dt;
    const u = (this.mesh.material as THREE.ShaderMaterial).uniforms;
    u.uT!.value = this.t;
    const inv = this.mesh.matrixWorld.clone().invert();
    (u.uCam!.value as THREE.Vector3).copy(cam).applyMatrix4(inv);
    const s = sun.clone().transformDirection(inv);
    (u.uSunL!.value as THREE.Vector3).copy(s);
    u.uDay!.value = THREE.MathUtils.smoothstep(s.y, -0.1, 0.3);
    return this.t < this.life;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}


/** Anything that is drawn for a moment and then gone: rings, beams, columns of light. */
class Glow {
  t = 0;
  constructor(readonly mesh: THREE.Mesh, readonly life: number, private readonly step: (k: number, m: THREE.Mesh) => void) { mesh.renderOrder = 9; mesh.frustumCulled = false; }
  update(dt: number) { this.t += dt; const k = Math.min(1, this.t / this.life); this.step(k, this.mesh); (this.mesh.material as THREE.ShaderMaterial).uniforms.uK!.value = k; return this.t < this.life; }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
const glowMat = (color: THREE.Color, body: string) => new THREE.ShaderMaterial({
  ...PREMUL, side: THREE.DoubleSide, uniforms: { uK: { value: 0 }, uC: { value: color } },
  vertexShader: 'varying vec2 vUv; varying vec3 vN, vV; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `precision highp float; uniform float uK; uniform vec3 uC; varying vec2 vUv; varying vec3 vN, vV; void main() { float a = 0.0; ${body} gl_FragColor = vec4(uC * a, a * 0.15); }`,
});

export type Detail = 'low' | 'medium' | 'high';
/** The effects a director can call for. Everything is fire and forget; sizes are in world units. */
export class Effects {
  readonly group = new THREE.Group();
  readonly particles: Particles;
  private clouds: Mushroom[] = [];
  private glows: Glow[] = [];
  constructor(private readonly s: Shared, private readonly detail: Detail) {
    this.particles = new Particles(s);
    this.group.add(this.particles.mesh);
  }
  private get many() { return this.detail === 'low' ? 0.45 : this.detail === 'medium' ? 0.75 : 1; }
  private around(at: THREE.Vector3, r: number) { const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * r; return V(at.x + Math.cos(a) * d, at.y, at.z + Math.sin(a) * d); }
  private out(flat: number, up: number) { const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * flat; return V(Math.cos(a) * d, up, Math.sin(a) * d); }

  explosion(at: THREE.Vector3, size: number, delay = 0, heat = 1) {
    const P = this.particles;
    P.emit({ at, life: 0.34, size: [size * 1.3, size * 3], from: hex(0xfff0c0, 4 * heat), to: hex(0xff7a20, 2 * heat), alpha: 1, glow: 1, delay });
    for (let i = 0; i < 11 * this.many; i++) P.emit({ at, vel: this.out(size * 2.3, size * (0.6 + Math.random() * 1.8)), life: 0.55 + Math.random() * 0.45, size: [size * 0.35, size * 0.95], from: hex(0xffb347, 2.6 * heat), to: hex(0x3a1c10), alpha: 0.95, glow: 0.35, drag: 3, delay });
    for (let i = 0; i < 9 * this.many; i++) P.emit({ at, vel: this.out(size * 1.1, size * (0.7 + Math.random())), life: 1.7 + Math.random() * 1.4, size: [size * 0.5, size * 1.9], from: hex(0x4a4038), to: hex(0x1c1b1c), alpha: 0.5, glow: 0, drag: 1.4, delay: delay + 0.1 });
    for (let i = 0; i < 14 * this.many; i++) P.emit({ at, vel: this.out(size * 7, size * (3 + Math.random() * 7)), life: 0.4 + Math.random() * 0.5, size: [size * 0.13, size * 0.03], from: hex(0xffd890, 5 * heat), to: hex(0xff6010, 2), alpha: 1, glow: 1, lift: -size * 16, delay });
  }
  /** Fire and smoke over somewhere that has been hit, one puff at a time. */
  smoke(at: THREE.Vector3, size: number, dark = 0.5) { const c = hex(0xffffff, 0.24 - dark * 0.17); this.particles.emit({ at: this.around(at, size * 0.5), vel: V(size * 0.3, size * (0.7 + Math.random() * 0.5), -size * 0.12), life: 3.2 + Math.random() * 2, size: [size * 0.25, size * 1.15], from: c, to: c.clone().multiplyScalar(1.5), alpha: 0.42, glow: 0, drag: 0.25 }); }
  fire(at: THREE.Vector3, size: number) { this.particles.emit({ at: this.around(at, size * 0.5), vel: V(0, size * 1.4, 0), life: 0.6 + Math.random() * 0.4, size: [size * 0.42, size * 0.1], from: hex(0xffa040, 2.4), to: hex(0xff3000, 1.4), alpha: 0.9, glow: 0.85 }); }
  haze(at: THREE.Vector3, size: number, color: THREE.Color) { this.particles.emit({ at: this.around(at, size), vel: this.out(size * 0.22, size * 0.06), life: 4, size: [size * 0.35, size * 0.95], from: color, to: color, alpha: 0.2, glow: 0.2 }); }
  /** What a moving thing leaves behind it. */
  trail(at: THREE.Vector3, size: number, hot = true, life = 1.5) {
    if (hot) this.particles.emit({ at, life: 0.16, size: [size * 1.1, size * 0.3], from: hex(0xffc060, 4), to: hex(0xff6010, 2), alpha: 1, glow: 1 });
    this.particles.emit({ at, vel: this.out(size * 0.25, 0), life, size: [size * 0.45, size * 1.7], from: hex(0xd8d6d2), to: hex(0x9a9a9c), alpha: 0.46, glow: 0, drag: 1 });
  }
  wake(at: THREE.Vector3, size: number) { this.particles.emit({ at: V(at.x, 0.12, at.z), vel: this.out(size * 0.3, 0), life: 1.5, size: [size * 0.35, size * 1.1], from: hex(0xe8f2f5), to: hex(0xa8ccd6), alpha: 0.42, glow: 0 }); }
  splash(at: THREE.Vector3, size: number, delay = 0) { for (let i = 0; i < 14 * this.many; i++) this.particles.emit({ at, vel: this.out(size * 1.1, size * (2.4 + Math.random() * 3)), life: 0.7 + Math.random() * 0.5, size: [size * 0.28, size * 0.6], from: hex(0xffffff), to: hex(0xbfe2ee), alpha: 0.7, glow: 0, lift: -size * 9, delay }); }
  sparks(at: THREE.Vector3, size: number, color = 0xffd070, n = 16, delay = 0) { for (let i = 0; i < n * this.many; i++) this.particles.emit({ at, vel: this.out(size * 5, (Math.random() - 0.3) * size * 7), life: 0.35 + Math.random() * 0.4, size: [size * 0.16, size * 0.04], from: hex(color, 4), to: hex(color, 1.5), alpha: 1, glow: 1, drag: 1.5, delay }); }
  tracer(from: THREE.Vector3, to: THREE.Vector3, color: number, size = 0.16, dur = 0.35, delay = 0) { const vel = to.clone().sub(from).divideScalar(dur); for (let i = 0; i < 3; i++) this.particles.emit({ at: from, vel, life: dur, size: [size, size * 0.8], from: hex(color, 4), to: hex(color, 3), alpha: 1, glow: 1, delay: delay + i * 0.025 }); }
  /** Leaflets, or people: a stream of small lights that arc from one place to another. */
  stream(from: THREE.Vector3, to: THREE.Vector3, color: THREE.Color, n: number, dur: number, size = 0.22) {
    for (let i = 0; i < n * this.many; i++) {
      const a = this.around(from, 2.4), b = this.around(to, 2.4), v = b.sub(a).divideScalar(dur), up = 5 + Math.random() * 4;
      this.particles.emit({ at: a, vel: v.setY(v.y + (up * 4) / dur), lift: (-8 * up) / (dur * dur), life: dur, size: [size, size], from: color.clone().multiplyScalar(2.6), to: color.clone().multiplyScalar(2), alpha: 1, glow: 0.9, delay: (i / n) * dur * 0.7 });
    }
  }
  burst(at: THREE.Vector3, size: number, color: THREE.Color) {
    this.particles.emit({ at, life: 0.7, size: [size, size * 3], from: color.clone().multiplyScalar(2), to: color, alpha: 0.7, glow: 1 });
    for (let i = 0; i < 24 * this.many; i++) this.particles.emit({ at, vel: this.out(size * 3.2, size * (1.5 + Math.random() * 2.6)), life: 0.8 + Math.random() * 0.6, size: [size * 0.12, size * 0.04], from: color.clone().multiplyScalar(3), to: color, alpha: 1, glow: 1, lift: -size * 5 });
  }
  mushroom(at: THREE.Vector3, size: number, life = 9, tint = new THREE.Color(1, 1, 1)) {
    const m = new Mushroom(this.s, at, size, life, this.detail === 'low' ? 18 : this.detail === 'medium' ? 26 : 38, tint);
    this.clouds.push(m);
    this.group.add(m.mesh);
  }
  private glow(g: Glow) { this.glows.push(g); this.group.add(g.mesh); }
  /** A ring that runs outwards along the ground. */
  ring(at: THREE.Vector3, size: number, color: THREE.Color, life = 1.2) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.5, 1, 96, 1).rotateX(-Math.PI / 2), glowMat(color, 'float r = length(vUv - 0.5) * 2.0, f = smoothstep(0.55, 0.985, r); a = (f * f * f * f * f * 0.9 + f * 0.05) * (1.0 - smoothstep(0.985, 1.0, r)) * pow(1.0 - uK, 1.4);'));
    // Drawn over the hills, or they would bite pieces out of it.
    (m.material as THREE.Material).depthTest = false;
    m.position.set(at.x, at.y + 0.3, at.z);
    this.glow(new Glow(m, life, (k, o) => { o.scale.setScalar(Math.max(0.01, size * (1 - (1 - k) ** 2.4))); }));
  }
  beam(at: THREE.Vector3, color: THREE.Color, wide = 0.9, life = 2.2) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0), glowMat(color, 'float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.6), on = smoothstep(0.0, 0.05, uK) * (1.0 - smoothstep(0.7, 1.0, uK)); a = f * on * 2.4;'));
    m.position.copy(at);
    this.glow(new Glow(m, life, (k, o) => { const w = wide * (0.25 + 0.75 * Math.sin(Math.min(1, k * 1.3) * Math.PI)); o.scale.set(w, 130, w); }));
  }
  /** A half-sphere of light over a base: the batteries are awake. */
  dome(at: THREE.Vector3, size: number, color: THREE.Color, life = 1.8) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(color, 'float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); float grid = step(0.93, fract(vUv.x * 24.0)) + step(0.9, fract(vUv.y * 9.0)); a = (f * 0.9 + grid * 0.16) * smoothstep(0.0, 0.2, uK) * (1.0 - smoothstep(0.55, 1.0, uK));'));
    m.position.copy(at);
    this.glow(new Glow(m, life, (k, o) => { o.scale.setScalar(size * (0.4 + 0.6 * Math.min(1, k * 4))); }));
  }
  get busy() { return this.clouds.length + this.glows.length > 0; }
  clear() { for (const x of [...this.clouds, ...this.glows]) { this.group.remove(x.mesh); x.dispose(); } this.clouds = []; this.glows = []; }
  update(dt: number, cam: THREE.Vector3) {
    this.particles.update(dt);
    const gone = <T extends { mesh: THREE.Mesh; dispose(): void }>(x: T, on: boolean) => { if (!on) { this.group.remove(x.mesh); x.dispose(); } return on; };
    this.clouds = this.clouds.filter((m) => gone(m, m.update(dt, cam, this.s.uSun.value)));
    this.glows = this.glows.filter((m) => gone(m, m.update(dt)));
  }
}
