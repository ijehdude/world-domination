import * as THREE from 'three';
import { GEO, type EarthAssets, type Quality } from './assets';
import { ATMOSPHERE_FRAG, CLOUD_FRAG, COMMON, GLOBE_FRAG, GLOBE_VERT, SHELL_VERT, STARS_FRAG } from './glsl';
import { latLonOf } from './geo';

const FIELD_W = 2048, FIELD_H = 1024;
export type TargetKind = 'none' | 'move' | 'attack' | 'special' | 'friendly';
const KIND: Record<TargetKind, number> = { none: 0, move: 50, attack: 100, special: 150, friendly: 200 };
export const DISPLACEMENT = 0.017;

/** Runs a shader over a render target. */
export class Pass {
  private static geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  private static cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  readonly mat: THREE.ShaderMaterial; private scene = new THREE.Scene();
  constructor(frag: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) {
    this.mat = new THREE.ShaderMaterial({ uniforms, vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'precision highp float; varying vec2 vUv;\n' + frag, depthTest: false, depthWrite: false, ...extra });
    const m = new THREE.Mesh(Pass.geo, this.mat); m.frustumCulled = false; this.scene.add(m);
  }
  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null) { r.setRenderTarget(target); r.render(this.scene, Pass.cam); }
}

/** Jump-flood distance to the nearest foreign soil: this is what makes empires glow at the frontier. */
class TerritoryField {
  readonly texture: THREE.Texture; private a: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget; private out: THREE.WebGLRenderTarget; private seed: Pass; private jump: Pass; private resolve: Pass;
  constructor(ids: THREE.Texture, region: THREE.Texture) {
    const rt = (f: THREE.MagnificationTextureFilter) => new THREE.WebGLRenderTarget(FIELD_W, FIELD_H, { depthBuffer: false, minFilter: f as THREE.MinificationTextureFilter, magFilter: f, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, generateMipmaps: false });
    this.a = rt(THREE.NearestFilter); this.b = rt(THREE.NearestFilter); this.out = rt(THREE.LinearFilter); this.texture = this.out.texture;
    const pack = `vec4 pack(vec2 p) { p = floor(p + 0.5); return vec4(floor(p.x / 256.0), mod(p.x, 256.0), floor(p.y / 256.0), mod(p.y, 256.0)) / 255.0; } vec2 unpack(vec4 c) { c = floor(c * 255.0 + 0.5); return vec2(c.x * 256.0 + c.y, c.z * 256.0 + c.w); }`;
    const size = `const vec2 S = vec2(${FIELD_W}.0, ${FIELD_H}.0);`;
    this.seed = new Pass(`${pack}${size} uniform sampler2D uIds; uniform highp sampler2D uRegion; float own(vec2 p) { vec2 uv = p / S; if (uv.y <= 0.0 || uv.y >= 1.0) return 0.0; float id = floor(texture2D(uIds, vec2(uv.x, uv.y)).r * 255.0 + 0.5); if (id > 99.5 && id < 199.5) return 255.0; return floor(texelFetch(uRegion, ivec2(int(id), 3), 0).r * 255.0 + 0.5); }
      void main() { vec2 p = gl_FragCoord.xy; float o = own(p); bool e = false; for (int i = 0; i < 4; i++) { vec2 d = i == 0 ? vec2(1, 0) : i == 1 ? vec2(-1, 0) : i == 2 ? vec2(0, 1) : vec2(0, -1); if (own(p + d) != o) e = true; } gl_FragColor = e ? pack(p - 0.5) : vec4(1.0); }`, { uIds: { value: ids }, uRegion: { value: region } });
    this.jump = new Pass(`${COMMON}${pack}${size} uniform sampler2D uPrev; uniform float uStep; vec3 dirAt(vec2 p) { return uvToDir((p + 0.5) / S); }
      void main() { vec2 p = gl_FragCoord.xy; vec3 me = dirAt(p - 0.5); vec4 best = vec4(1.0); float bd = -2.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 q = p + vec2(float(x), float(y)) * uStep; if (q.y < 0.0 || q.y > S.y) continue; vec4 c = texture2D(uPrev, vec2(fract(q.x / S.x), q.y / S.y)); if (c.x > 0.99) continue; float d = dot(me, dirAt(unpack(c))); if (d > bd) { bd = d; best = c; } } gl_FragColor = best; }`, { uPrev: { value: null }, uStep: { value: 1 } });
    this.resolve = new Pass(`${COMMON}${pack}${size} uniform sampler2D uPrev; void main() { vec4 c = texture2D(uPrev, vUv); float km = 500.0; if (c.x < 0.99) { vec3 a = uvToDir(vUv), b = uvToDir((unpack(c) + 0.5) / S); km = length(a - b) * 6371.0; } gl_FragColor = vec4(vec3(min(km, 500.0) / 500.0), 1.0); }`, { uPrev: { value: null } });
  }
  update(r: THREE.WebGLRenderer) {
    this.seed.render(r, this.a); let src = this.a, dst = this.b;
    for (const s of [32, 16, 8, 4, 2, 1, 1]) { this.jump.mat.uniforms.uPrev!.value = src.texture; this.jump.mat.uniforms.uStep!.value = s; this.jump.render(r, dst); [src, dst] = [dst, src]; }
    this.resolve.mat.uniforms.uPrev!.value = src.texture; this.resolve.render(r, this.out); r.setRenderTarget(null);
  }
  dispose() { this.a.dispose(); this.b.dispose(); this.out.dispose(); }
}

interface Shock { dir: THREE.Vector3; t: number; dur: number; power: number; reach: number }

export class Globe {
  readonly group = new THREE.Group(); readonly uniforms: Record<string, THREE.IUniform>; readonly sun = new THREE.Vector3(0.4, 0.5, 0.75).normalize();
  private data = new Uint8Array(256 * 4 * 4); private dataTex: THREE.DataTexture; private field: TerritoryField; private fieldDirty = true; private dataDirty = true; private shocks: Shock[] = [];
  private scar: HTMLCanvasElement; private scarTex: THREE.CanvasTexture; private meshes: THREE.Mesh[] = []; readonly clouds: THREE.Mesh; private atmosphere: THREE.Mesh; private stars: THREE.Mesh | null = null;
  constructor(readonly assets: EarthAssets, quality: Quality) {
    this.dataTex = new THREE.DataTexture(this.data, 256, 4, THREE.RGBAFormat, THREE.UnsignedByteType); this.dataTex.minFilter = this.dataTex.magFilter = THREE.NearestFilter; this.dataTex.needsUpdate = true;
    this.field = new TerritoryField(assets.idTex, this.dataTex);
    this.scar = document.createElement('canvas'); this.scar.width = 2048; this.scar.height = 1024; this.scarTex = new THREE.CanvasTexture(this.scar); this.scarTex.flipY = false; this.scarTex.wrapS = THREE.RepeatWrapping; this.scarTex.colorSpace = THREE.NoColorSpace; const sc = this.scar.getContext('2d')!; sc.fillStyle = '#000'; sc.fillRect(0, 0, 2048, 1024);
    const v = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());
    this.uniforms = {
      uIds: { value: assets.idTex }, uCoast: { value: assets.coast }, uBorders: { value: assets.borders }, uSealanes: { value: assets.sealanes }, uHeight: { value: assets.height }, uAlbedo: { value: assets.albedo }, uSlopeX: { value: assets.slopeX }, uSlopeY: { value: assets.slopeY }, uNight: { value: assets.night }, uClouds: { value: assets.clouds }, uField: { value: this.field.texture }, uScar: { value: this.scarTex }, uRegion: { value: this.dataTex }, uNoise: { value: assets.noise3D },
      uSun: { value: this.sun }, uGold: { value: new THREE.Color(1.0, 0.74, 0.30) }, uTint: { value: new THREE.Color(0, 0, 0) }, uIdSize: { value: new THREE.Vector2(GEO.width, GEO.height) }, uCloudShift: { value: new THREE.Vector2() }, uTime: { value: 0 }, uZoom: { value: 3 }, uCloudAmt: { value: 1 }, uWinter: { value: 0 }, uNaval: { value: 0 }, uPolitical: { value: 1 }, uNightBoost: { value: 1 }, uDisp: { value: DISPLACEMENT }, uAtmSteps: { value: quality === 'low' ? 3 : quality === 'medium' ? 5 : 7 }, uShock: { value: v(6) }, uShockP: { value: v(6) },
    };
    const mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: GLOBE_VERT, fragmentShader: GLOBE_FRAG });
    const segs = quality === 'low' ? [256] : quality === 'medium' ? [256, 640] : [320, 1024];
    for (const s of segs) { const m = new THREE.Mesh(Globe.grid(s, s / 2), mat); m.frustumCulled = false; m.renderOrder = 0; this.meshes.push(m); this.group.add(m); }
    this.clouds = new THREE.Mesh(new THREE.SphereGeometry(1.0215, 160, 80), new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: SHELL_VERT, fragmentShader: CLOUD_FRAG, transparent: true, depthWrite: false })); this.clouds.renderOrder = 6; this.group.add(this.clouds);
    this.atmosphere = new THREE.Mesh(new THREE.SphereGeometry(1.09, 128, 64), new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: SHELL_VERT, fragmentShader: ATMOSPHERE_FRAG, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); this.atmosphere.renderOrder = 1; this.group.add(this.atmosphere);
  }
  private static grid(nx: number, ny: number): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), uv = new Float32Array((nx + 1) * (ny + 1) * 2), idx = new Uint32Array(nx * ny * 6); let o = 0;
    for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) { uv[o++] = x / nx; uv[o++] = y / ny; } o = 0;
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = y * (nx + 1) + x, b = a + nx + 1; idx[o++] = a; idx[o++] = b; idx[o++] = a + 1; idx[o++] = a + 1; idx[o++] = b; idx[o++] = b + 1; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((nx + 1) * (ny + 1) * 3), 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.05); return g;
  }
  /** The browser can take the graphics away and hand them back empty. Pictures and shapes return by themselves; what was drawn on the card has to be drawn again. */
  restore(r: THREE.WebGLRenderer) { this.dataDirty = this.fieldDirty = true; this.sky?.(r); }
  private sky: ((r: THREE.WebGLRenderer) => void) | null = null;
  bakeStars(r: THREE.WebGLRenderer, size: number) {
    const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false }), sc = new THREE.Scene(), cam = new THREE.CubeCamera(0.1, 10, rt);
    sc.add(new THREE.Mesh(new THREE.SphereGeometry(5, 64, 32), new THREE.ShaderMaterial({ uniforms: { uNoise: this.uniforms.uNoise! }, vertexShader: SHELL_VERT, fragmentShader: STARS_FRAG, side: THREE.BackSide })));
    this.sky = (x) => cam.update(x, sc); this.sky(r);
    this.stars = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({ uniforms: { uCube: { value: rt.texture }, uDim: { value: 1 } }, vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }', fragmentShader: 'uniform samplerCube uCube; uniform float uDim; varying vec3 vD; void main() { gl_FragColor = vec4(textureCube(uCube, vec3(-vD.x, vD.yz)).rgb * uDim, 1.0); }', side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth })); this.stars.frustumCulled = false; this.stars.renderOrder = -10; this.group.add(this.stars);
  }
  // ---- per-region state fed to the shader ----
  private put(row: number, i: number, r: number, g: number, b: number, a: number) { const k = (row * 256 + i) * 4; this.data[k] = r; this.data[k + 1] = g; this.data[k + 2] = b; this.data[k + 3] = a; this.dataDirty = true; }
  setOwner(i: number, color: THREE.Color | null, ownerKey: number) { const k = (3 * 256 + i) * 4; if (this.data[k] !== ownerKey) this.fieldDirty = true; if (color) { const c = color.clone().convertLinearToSRGB(); this.put(0, i, c.r * 255, c.g * 255, c.b * 255, 255); } else this.put(0, i, 128, 128, 128, 0); this.put(3, i, ownerKey, 0, 0, 255); }
  setFlags(i: number, hover: number, selected: number, target: TargetKind) { this.put(1, i, hover * 255, selected * 255, KIND[target], 255); }
  setCondition(i: number, radiation: number, devastation: number, unrest: number) { const c = (v: number) => Math.max(0, Math.min(255, v * 255)); this.put(2, i, c(radiation), c(devastation), c(unrest), 255); }
  shock(dir: THREE.Vector3, power: number, reach: number, dur: number) { this.shocks.push({ dir: dir.clone(), t: 0, dur, power, reach }); if (this.shocks.length > 6) this.shocks.shift(); }
  scorch(lat: number, lon: number, km: number, strength: number) {
    const c = this.scar.getContext('2d')!, x = ((lon + 180) / 360) * 2048, y = ((90 - lat) / 180) * 1024, ry = (km / 20015) * 1024, rx = ry / Math.max(0.15, Math.cos((lat * Math.PI) / 180));
    for (const ox of [x - 2048, x, x + 2048]) { c.save(); c.translate(ox, y); c.scale(rx, ry); const g = c.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(255,255,255,${strength})`); g.addColorStop(0.45, `rgba(255,255,255,${strength * 0.7})`); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, 7); c.fill(); c.restore(); } this.scarTex.needsUpdate = true;
  }
  clearScars() { const c = this.scar.getContext('2d')!; c.fillStyle = '#000'; c.fillRect(0, 0, 2048, 1024); this.scarTex.needsUpdate = true; }
  /** Region or sea-zone index under a direction (0 = nothing). */
  idAt(d: THREE.Vector3): number { const [la, lo] = latLonOf(d), x = Math.min(GEO.width - 1, Math.floor(((lo + 180) / 360) * GEO.width)), y = Math.min(GEO.height - 1, Math.floor(((90 - la) / 180) * GEO.height)); return this.assets.ids[y * GEO.width + x]!; }
  /** Terrain radius at a place, for standing things on it. */
  radiusAt(lat: number, lon: number): number { const { heightW: w, heightH: h, heightData: d } = this.assets, x = Math.min(w - 1, Math.floor(((lon + 180) / 360) * w)), y = Math.min(h - 1, Math.floor(((90 - lat) / 180) * h)), e = Math.max(d[y * w + x]! - 128.5, 0) / 126.5; return 1 + e * e * DISPLACEMENT; }
  update(r: THREE.WebGLRenderer, dt: number, dist: number) {
    const u = this.uniforms; u.uTime!.value += dt; u.uZoom!.value = dist; (u.uCloudShift!.value as THREE.Vector2).x = (u.uTime!.value * 0.00022) % 1;
    if (this.meshes.length > 1) { const near = dist < 1.15; this.meshes[0]!.visible = !near; this.meshes[1]!.visible = near; }
    if (this.dataDirty) { this.dataTex.needsUpdate = true; this.dataDirty = false; if (this.fieldDirty) { r.initTexture(this.dataTex); this.field.update(r); this.fieldDirty = false; } }
    const A = u.uShock!.value as THREE.Vector4[], P = u.uShockP!.value as THREE.Vector4[]; this.shocks = this.shocks.filter((s) => (s.t += dt) < s.dur);
    for (let i = 0; i < 6; i++) { const s = this.shocks[i]; if (!s) { P[i]!.set(0, 1, 1, 0); continue; } const k = s.t / s.dur, e = 1 - Math.pow(1 - k, 2.2); A[i]!.set(s.dir.x, s.dir.y, s.dir.z, e * s.reach); P[i]!.set(s.power * Math.pow(1 - k, 1.6), 0.004 + 0.016 * e, 0.05 + s.reach * 0.25, s.power * Math.exp(-s.t * 2.6) * 1.7); }
  }
  dispose() { this.field.dispose(); }
}
