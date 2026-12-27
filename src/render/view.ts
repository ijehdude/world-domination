import * as THREE from 'three';
import { LEADERS, type LeaderId } from '../content/leaders';
import type { Game } from '../core/types';
import { Rig } from './camera';
import { Effects, type Detail } from './fx';
import { depthTexture, islandMesh, islets, layout, SEATS, type Isle } from './islands';
import { groundMaterial, shared, type Shared } from './materials';
import { grainTexture, smokeTexture } from './noise';
import { PostFX } from './post';
import { Realm } from './realm';
import { Sea } from './sea';
import { Sharpness } from './sharpness';

interface Hour { sun: [number, number, number]; light: number; power: number; sky: number; air: number; ground: number; fill: number; deep: number; shallow: number; night: number; exposure: number }
/** Four times of day; a turn moves on to the next. */
const HOURS: Hour[] = [
  { sun: [-0.55, 0.62, 0.42], light: 0xffe6c4, power: 3.1, sky: 0x8fc4ee, air: 0x8fbfe6, ground: 0x8a7a5c, fill: 1.15, deep: 0x07415c, shallow: 0x2fb0ae, night: 0.0, exposure: 1.06 },
  { sun: [0.28, 0.92, 0.36], light: 0xfff5e2, power: 3.4, sky: 0x86c2f0, air: 0x86bfee, ground: 0x8f8468, fill: 1.2, deep: 0x064a6c, shallow: 0x35bdb8, night: 0.0, exposure: 1.0 },
  { sun: [0.78, 0.36, 0.36], light: 0xffb98a, power: 3.3, sky: 0xb8a2bd, air: 0x7f86a6, ground: 0x74606a, fill: 1.15, deep: 0x123a5a, shallow: 0x3f9a9c, night: 0.34, exposure: 1.06 },
  { sun: [-0.42, 0.66, -0.12], light: 0xa6c0f6, power: 1.75, sky: 0x40639a, air: 0x35558a, ground: 0x343d58, fill: 1.3, deep: 0x0d3f63, shallow: 0x38929a, night: 1.0, exposure: 1.4 },
];
export type Mark = 'open' | 'aim' | 'danger' | 'mine';
export interface Spot { who: LeaderId; city: number }

export class WorldView {
  readonly rig = new Rig();
  readonly s: Shared = shared();
  readonly fx: Effects;
  readonly realms = new Map<LeaderId, Realm>();
  /** Runs before each frame, for whatever has to follow the map. */
  hook: ((dt: number) => void) | null = null;
  interactive = false;
  on: { spot?: (s: Spot | null) => void; press?: (s: Spot | null) => void; dark?: (d: boolean) => void } = {};
  /** Story time runs faster when the player is in a hurry. */
  speed = 1;
  private readonly scene = new THREE.Scene();
  private readonly r: THREE.WebGLRenderer;
  private readonly post: PostFX;
  private readonly sea: Sea;
  private readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  private readonly fill = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  private readonly ground: THREE.MeshStandardMaterial;
  private readonly sharp: Sharpness;
  private readonly scenery = new THREE.Group();
  private readonly rings: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial }[] = [];
  private hour = 0;
  private toHour = 0;
  private ratio = 1;
  private box = { w: 1, h: 1 };
  private last = 0;
  private flashing = 0;
  private readonly flashAt = new THREE.Vector3();
  private tweens = new Set<{ t: number; sec: number; f: (k: number) => void; done: () => void }>();
  private shadowsDue = 2;
  private built = '';

  constructor(readonly canvas: HTMLCanvasElement, readonly detail: Detail) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.r = r;
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.shadowMap.enabled = detail !== 'low';
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    this.post = new PostFX(detail === 'low' ? 0 : 4, detail === 'low' ? 5 : 6);
    this.post.look.uVignette!.value = 0.3;
    this.s.uGrain.value = grainTexture(detail === 'low' ? 128 : 256);
    this.s.uSmoke.value = smokeTexture(detail === 'low' ? 24 : 36);
    this.fx = new Effects(this.s, detail);
    this.ground = groundMaterial(this.s);
    this.ground.userData.keep = true;
    this.sea = new Sea(this.s);
    this.sun.castShadow = detail !== 'low';
    const m = this.sun.shadow;
    m.mapSize.setScalar(detail === 'high' ? 4096 : 2048);
    Object.assign(m.camera, { left: -96, right: 96, top: 96, bottom: -96, near: 10, far: 420 });
    m.bias = -0.0004;
    m.normalBias = 0.09;
    this.scene.add(this.sea.mesh, this.sun, this.sun.target, this.fill, this.scenery, this.fx.group);
    this.sharp = new Sharpness(() => Math.min(devicePixelRatio, detail === 'low' ? 1 : detail === 'medium' ? 1.5 : 2));
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); canvas.style.visibility = 'hidden'; this.on.dark?.(true); });
    canvas.addEventListener('webglcontextrestored', () => { canvas.style.visibility = ''; this.shadowsDue = 3; this.on.dark?.(false); });
    this.listen();
    this.light(0);
  }

  // ---- building the world -------------------------------------------------------------------------------
  /** Raise the islands for these nations. Does nothing if they are already standing. */
  populate(order: LeaderId[], seed: number) {
    const key = `${seed}:${order.join()}`;
    if (key === this.built) return;
    this.built = key;
    for (const r of this.realms.values()) { this.scene.remove(r.group); r.dispose(); }
    this.realms.clear();
    this.fx.clear();
    this.scenery.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
    this.scenery.clear();
    const isles: Isle[] = order.map((id, seat) => layout(seat, LEADERS[id].land, (seed % 997) + seat * 53 + 3));
    const rocks = islets(seed % 97, order.length);
    this.sea.setDepth(depthTexture(isles, rocks, this.detail === 'low' ? 192 : this.detail === 'medium' ? 288 : 400));
    for (const i of rocks) this.scenery.add(islandMesh(i, this.detail === 'low' ? 26 : 44, this.ground));
    isles.forEach((isle, i) => { const r = new Realm(order[i]!, isle, this.s, this.ground, this.fx, this.detail); this.realms.set(order[i]!, r); this.scene.add(r.group); });
    const used = SEATS.slice(0, order.length);
    this.rig.fit = isles.flatMap((i) => Array.from({ length: 10 }, (_, k): [number, number, number] => [i.x + Math.sin(k * 0.6283) * (i.r * 1.04), k % 2 ? 0 : 5, i.z + Math.cos(k * 0.6283) * (i.r * 1.04)]));
    this.rig.extent = { x: Math.max(...used.map((s) => Math.abs(s[0]))) + 27, z: Math.max(...used.map((s) => Math.abs(s[1]))) + 26 };
    this.shadowsDue = 3;
  }
  /** Bring every city, ramp and flag into line with the game. */
  sync(g: Game, at_once = false) {
    for (const id of g.order) {
      const n = g.nations[id]!, r = this.realms.get(id);
      if (!r) continue;
      r.setPeople(n.cities.map((c) => c.pop), n.cities.map((c) => c.first), n.cities.map((c) => !!c.plague), at_once);
      r.arm(n.ready);
      r.setFlag(n.alive);
    }
    this.toHour = (g.turn - 1) % HOURS.length;
    if (at_once) this.light(this.hour = this.toHour);
    this.shadowsDue = 3;
  }
  setHour(h: number) { this.toHour = h; }
  /** Compile everything now, so the first bang does not stutter. */
  async warm() { this.render(0.016); await this.r.compileAsync?.(this.scene, this.rig.cam); }

  private light(h: number) {
    const a = HOURS[Math.floor(h) % HOURS.length]!, b = HOURS[(Math.floor(h) + 1) % HOURS.length]!, k = h - Math.floor(h);
    const mix = (x: number, y: number) => x + (y - x) * k;
    const c = (x: number, y: number) => new THREE.Color(x).lerp(new THREE.Color(y), k);
    const dir = new THREE.Vector3(...a.sun).lerp(new THREE.Vector3(...b.sun), k).normalize();
    this.s.uSun.value.copy(dir);
    this.sun.position.copy(dir).multiplyScalar(210);
    this.sun.color.copy(c(a.light, b.light));
    this.sun.intensity = mix(a.power, b.power);
    this.fill.color.copy(c(a.sky, b.sky));
    this.fill.groundColor.copy(c(a.ground, b.ground));
    this.fill.intensity = mix(a.fill, b.fill);
    this.s.uSunColor.value.copy(this.sun.color).multiplyScalar(this.sun.intensity / 3.2);
    this.s.uNight.value = mix(a.night, b.night);
    this.s.uSky.value.copy(c(a.sky, b.sky));
    this.s.uAir.value.copy(c(a.air, b.air));
    this.s.uDeep.value.copy(c(a.deep, b.deep));
    this.s.uShallow.value.copy(c(a.shallow, b.shallow));
    this.scene.background = this.s.uAir.value.clone().multiplyScalar(0.8);
    this.post.look.uExposure!.value = mix(a.exposure, b.exposure);
  }

  // ---- story time --------------------------------------------------------------------------------------------
  /** Run `f` from 0 to 1 over some seconds. Waits while the page is hidden, because it is driven by frames. */
  tween(sec: number, f: (k: number) => void = () => {}): Promise<void> { return new Promise((done) => { this.tweens.add({ t: 0, sec: Math.max(0.001, sec), f, done }); }); }
  wait(sec: number) { return this.tween(sec); }
  /** Light from a blast: brightest where it went off, and all over the land for a moment. */
  flash(a: number, at?: THREE.Vector3) { this.flashing = Math.min(1.6, this.flashing + (this.rig.still ? a * 0.15 : a)); if (at) this.flashAt.copy(at); }
  add(o: THREE.Object3D) { this.scene.add(o); }
  remove(o: THREE.Object3D) { this.scene.remove(o); }
  /** Something with a shadow has moved. */
  stir() { this.shadowsDue = Math.max(this.shadowsDue, 1); }

  // ---- marks on the map ---------------------------------------------------------------------------------------
  setMarks(list: (Spot & { mark: Mark })[]) {
    while (this.rings.length < list.length) {
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: false, uniforms: { uTime: this.s.uTime, uC: { value: new THREE.Color() }, uAim: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `precision highp float; varying vec2 vUv; uniform float uTime, uAim; uniform vec3 uC; void main() { float r = length(vUv), a = atan(vUv.y, vUv.x), w = fwidth(r) * 1.2; float dash = smoothstep(0.42, 0.46, abs(fract(a * 1.9099 + uTime * 0.25) - 0.5) * 2.0);
          float ring = smoothstep(0.035 + w, 0.035, abs(r - 0.84)) * mix(dash, 1.0, uAim); float inner = smoothstep(0.02 + w, 0.02, abs(r - 0.62 - 0.05 * sin(uTime * 5.0))) * uAim; vec2 q = abs(vUv); float cross_ = uAim * step(min(q.x, q.y), 0.018) * step(0.5, r) * step(r, 1.0); float glow = 0.16 * smoothstep(0.9, 0.2, r) * mix(0.6, 1.5, uAim);
          float o = clamp(max(max(ring, inner), cross_) + glow, 0.0, 1.0) * step(r, 1.0); if (o < 0.01) discard; gl_FragColor = vec4(uC * 1.6, o); }`,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), mat);
      mesh.renderOrder = 6;
      this.scene.add(mesh);
      this.rings.push({ mesh, mat });
    }
    const colors: Record<Mark, number> = { open: 0xffd24a, aim: 0xff4a30, danger: 0xff4a30, mine: 0x7ad486 };
    this.rings.forEach((r, i) => {
      const m = list[i];
      const at = m && this.realms.get(m.who)?.sites[m.city];
      r.mesh.visible = !!at;
      if (!m || !at) return;
      r.mesh.position.set(at.x, at.y + 0.25, at.z);
      r.mesh.scale.setScalar(m.mark === 'aim' ? 6 : 5.2);
      (r.mat.uniforms.uC!.value as THREE.Color).set(colors[m.mark]);
      r.mat.uniforms.uAim!.value = m.mark === 'aim' ? 1 : 0;
    });
  }
  cityAt(s: Spot) { return this.realms.get(s.who)?.sites[s.city] ?? null; }
  /** The beach on the camera's side of a nation's island, where its name goes. */
  shoreOf(who: LeaderId) {
    const r = this.realms.get(who), a = this.rig.at.yaw;
    return r ? v1.set(r.isle.x + Math.sin(a) * r.shore, 0, r.isle.z + Math.cos(a) * r.shore) : null;
  }
  /** Where a place in the world is on the page, in CSS pixels from the canvas corner. */
  project(p: THREE.Vector3, out = { x: 0, y: 0, on: false }) {
    const v = v1.copy(p).project(this.rig.cam);
    out.x = (v.x * 0.5 + 0.5) * this.box.w;
    out.y = (0.5 - v.y * 0.5) * this.box.h;
    out.on = v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15;
    return out;
  }
  private ray(x: number, y: number, h = 2.4): THREE.Vector3 | null {
    const b = this.canvas.getBoundingClientRect();
    const d = v1.set(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2, 0.5).unproject(this.rig.cam).sub(this.rig.cam.position).normalize();
    if (d.y > -0.02) return null;
    return this.rig.cam.position.clone().addScaledVector(d, (h - this.rig.cam.position.y) / d.y);
  }
  /** The nearest city to a place on the page. On a small map, a finger may miss by 20 pixels. */
  pick(x: number, y: number): Spot | null {
    const p = this.ray(x, y);
    if (!p) return null;
    const unit = this.box.h / (2 * this.rig.at.dist * Math.tan((this.rig.cam.fov * Math.PI) / 360));
    let best: Spot | null = null, bd = Math.max(6.4, 20 / unit);
    for (const [who, r] of this.realms) r.sites.forEach((c, city) => { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; best = { who, city }; } });
    return best;
  }

  // ---- hands -------------------------------------------------------------------------------------------------
  private listen() {
    const c = this.canvas;
    const down = new Map<number, { x: number; y: number }>();
    let moved = 0, gap = 0;
    c.addEventListener('pointerdown', (e) => { if (e.button && e.button !== 2) return; down.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (down.size === 1) moved = 0; gap = 0; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', (e) => {
      const p = down.get(e.pointerId);
      if (!this.interactive) return;
      if (!p) { if (e.pointerType === 'mouse') this.on.spot?.(this.pick(e.clientX, e.clientY)); return; }
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (down.size === 1) { moved += Math.abs(dx) + Math.abs(dy); if (moved > 7) { if (e.buttons === 2) this.rig.turn(dx * 0.005); else this.rig.drag(dx, dy, this.box.h); } }
      p.x = e.clientX; p.y = e.clientY;
      if (down.size === 2) {
        moved = 99;
        const [a, b] = [...down.values()] as [{ x: number; y: number }, { x: number; y: number }];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (gap) this.rig.zoom(gap / d, this.ray((a.x + b.x) / 2, (a.y + b.y) / 2));
        gap = d;
      }
    });
    const up = (e: PointerEvent, press: boolean) => { if (!down.delete(e.pointerId)) return; if (press && this.interactive && moved <= 7 && e.button === 0) this.on.press?.(this.pick(e.clientX, e.clientY)); };
    c.addEventListener('pointerup', (e) => up(e, true));
    c.addEventListener('pointercancel', (e) => up(e, false));
    c.addEventListener('pointerleave', () => this.on.spot?.(null));
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => { e.preventDefault(); if (this.interactive) this.rig.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.012 : 0.0035)), this.ray(e.clientX, e.clientY)); }, { passive: false });
  }

  // ---- frames --------------------------------------------------------------------------------------------------
  start() {
    const tick = (now: number) => {
      requestAnimationFrame(tick);
      const ms = this.last ? now - this.last : 16;
      this.last = now;
      this.ratio = this.sharp.frame(ms, now);
      this.render(Math.min(0.1, ms / 1000));
    };
    requestAnimationFrame(tick);
  }
  private render(dt: number) {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1;
    this.box = { w, h };
    const pw = Math.max(2, Math.round(w * this.ratio)), ph = Math.max(2, Math.round(h * this.ratio));
    if (this.canvas.width !== pw || this.canvas.height !== ph) { this.r.setPixelRatio(1); this.r.setSize(pw, ph, false); }
    this.post.resize(pw, ph);
    const go = dt * this.speed;
    this.s.uTime.value += dt;
    this.post.look.uTime!.value = this.s.uTime.value;
    for (const t of [...this.tweens]) { t.t += go; const k = Math.min(1, t.t / t.sec); t.f(k); if (k >= 1) { this.tweens.delete(t); t.done(); } }
    if (this.tweens.size) this.stir();
    // The clock only ever runs forwards.
    const gap = (this.toHour - this.hour + HOURS.length) % HOURS.length;
    if (gap > 0.002 && gap < HOURS.length - 0.002) { this.hour = (this.hour + Math.min(gap, go * 0.55)) % HOURS.length; this.light(this.hour); this.shadowsDue = Math.max(1, this.shadowsDue); }
    for (const r of this.realms.values()) if (r.update(go)) this.stir();
    this.rig.update(this.rig.flying ? go : dt, w / h); this.sea.focus = this.rig.at.dist;
    this.fx.update(go, this.rig.cam.position);
    this.hook?.(dt);
    this.flashing *= Math.exp(-dt * 3.6);
    this.post.look.uFlash!.value = this.flashing;
    if (this.flashing > 0.001) { v1.copy(this.flashAt).project(this.rig.cam); (this.post.look.uFlashAt!.value as THREE.Vector2).set(v1.x * 0.5 + 0.5, v1.y * 0.5 + 0.5); }
    this.post.look.uAberration!.value = this.rig.still ? 0 : this.flashing * 0.012;
    if (this.shadowsDue > 0) { this.r.shadowMap.needsUpdate = true; this.shadowsDue--; }
    this.r.setRenderTarget(this.post.scene);
    this.r.render(this.scene, this.rig.cam);
    this.post.render(this.r);
  }
  /** For the tests and the title: how the picture is doing. */
  get stats() { return { calls: this.r.info.render.calls, triangles: this.r.info.render.triangles, ratio: this.ratio, tweens: this.tweens.size }; }
}
const v1 = new THREE.Vector3();
