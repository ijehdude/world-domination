import * as THREE from 'three';

export interface Shot { x: number; z: number; dist: number; yaw?: number; pitch?: number; y?: number }
const HOME_PITCH = 0.94;
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Looks down on the islands from the south. The player can slide, turn and zoom it; the director can fly it. */
export class Rig {
  readonly cam = new THREE.PerspectiveCamera(25, 1, 1, 900);
  at: Required<Shot> = { x: 0, z: 0, y: 2, dist: 230, yaw: 0, pitch: HOME_PITCH };
  private to: Required<Shot> = { ...this.at };
  private flight: { from: Required<Shot>; to: Required<Shot>; t: number; sec: number; hop: number; done: () => void } | null = null;
  private shaking = 0;
  private time = 0;
  /** Degrees a second of idle turning, for the title. */
  spin = 0;
  still = false;
  /** How much of the world has to fit, set by the number of nations. */
  extent = { x: 78, z: 74 };
  onCut: (() => void) | null = null;
  /** Fractions of the picture hidden behind panels, eased so that nothing jumps. */
  private cover = { l: 0, r: 0, t: 0, b: 0 };
  private toCover = { l: 0, r: 0, t: 0, b: 0 };
  /** Make room for something over the map, and stay at the overview if that is where the camera was. */
  setCover(c: Partial<{ l: number; r: number; t: number; b: number }>) {
    const n = { l: 0, r: 0, t: 0, b: 0, ...c };
    if (Object.keys(n).every((k) => Math.abs(n[k as 'l'] - this.toCover[k as 'l']) < 0.004)) return;
    const over = this.atHome;
    this.toCover = n;
    this.known = null;
    if (over) void this.goHome(0.6);
  }
  get atHome() { const h = this.home(), f = this.flight?.to ?? this.to; return Math.abs(f.dist - h.dist) < 2 && Math.hypot(f.x - h.x, f.z - h.z) < 2; }
  constructor() { this.cam.updateProjectionMatrix(); }
  get flying() { return this.flight !== null; }
  /** Points that have to be in the picture when everything is shown. */
  fit: [number, number, number][] = [[-70, 0, -70], [70, 0, 70]];
  private known: { key: string; shot: Required<Shot> } | null = null;
  /** As close as the camera can be while every nation is in view. */
  home(): Required<Shot> {
    const key = `${this.cam.aspect.toFixed(3)}:${this.fit.length}:${this.fit[0]?.join()}`;
    if (this.known?.key === key) return { ...this.known.shot };
    const C = this.toCover, high = 1 - C.t - C.b, t = Math.tan((this.cam.fov * Math.PI) / 360) * high, aspect = (this.cam.aspect * (1 - C.l - C.r)) / high, s = Math.sin(HOME_PITCH), c = Math.cos(HOME_PITCH);
    const shot: Required<Shot> = { x: 0, y: 2, z: 0, dist: 200, yaw: 0, pitch: HOME_PITCH };
    let lo = 60, hi = 900;
    for (let i = 0; i < 26; i++) {
      const d = (lo + hi) / 2;
      // Slide the view up or down until the near and far edges are equally close to the frame, then see whether the width fits.
      let z = 0, wide = 0, tall = 0;
      for (let k = 0; k < 6; k++) {
        let top = -9, low = 9;
        wide = 0;
        for (const [px, py, pz] of this.fit) { const y = py - 2, dz = pz - z, depth = d - y * s - dz * c, v = (y * c - dz * s) / (depth * t); top = Math.max(top, v); low = Math.min(low, v); wide = Math.max(wide, Math.abs(px) / (depth * t * aspect)); }
        tall = (top - low) / 2;
        z -= ((top + low) / 2) * d * t / s * 0.9;
      }
      if (wide > 0.965 || tall > 0.955) lo = d; else { hi = d; shot.dist = d; shot.z = z; }
    }
    this.known = { key, shot };
    return { ...shot };
  }
  fly(s: Shot, sec = 1.4): Promise<void> {
    this.flight?.done();
    const to: Required<Shot> = { ...this.at, yaw: 0, pitch: HOME_PITCH, y: 2, ...s };
    const far = Math.hypot(to.x - this.at.x, to.z - this.at.z);
    if (this.still) { if (far > 12 || Math.abs(Math.log(to.dist / this.at.dist)) > 0.3) this.onCut?.(); sec = 0; }
    if (sec <= 0.01) { this.at = { ...to }; this.to = { ...to }; this.flight = null; return Promise.resolve(); }
    return new Promise((res) => { this.flight = { from: { ...this.at }, to, t: 0, sec, hop: Math.min(0.35, far / 260), done: res }; });
  }
  goHome(sec = 1.4) { return this.fly(this.home(), sec); }
  shake(a: number) { if (!this.still) this.shaking = Math.min(2.6, this.shaking + a); }
  private take() { const f = this.flight; if (f) { this.flight = null; this.to = { ...this.at }; f.done(); } }
  drag(dx: number, dy: number, h: number) {
    this.take();
    const k = (this.at.dist * 2 * Math.tan((this.cam.fov * Math.PI) / 360)) / h;
    const c = Math.cos(this.at.yaw), s = Math.sin(this.at.yaw), x = -dx * k, z = (-dy * k) / Math.sin(this.at.pitch);
    this.to.x = THREE.MathUtils.clamp(this.to.x + x * c + z * s, -this.extent.x, this.extent.x);
    this.to.z = THREE.MathUtils.clamp(this.to.z - x * s + z * c, -this.extent.z, this.extent.z);
  }
  zoom(f: number, under: THREE.Vector3 | null) {
    this.take();
    const d0 = this.to.dist, max = this.home().dist * 1.06;
    this.to.dist = THREE.MathUtils.clamp(d0 * f, 34, max);
    const k = 1 - this.to.dist / d0;
    if (under && k > 0) { this.to.x += (under.x - this.to.x) * k; this.to.z += (under.z - this.to.z) * k; }
    if (k < 0) { const back = THREE.MathUtils.clamp((this.to.dist - 60) / Math.max(1, max - 60), 0, 1) * 0.35; this.to.x *= 1 - back; this.to.z += (this.home().z - this.to.z) * back; }
  }
  turn(r: number) { this.take(); this.to.yaw = THREE.MathUtils.clamp(this.to.yaw + r, -0.9, 0.9); }
  update(dt: number, aspect: number) {
    this.time += dt;
    if (Math.abs(aspect - this.cam.aspect) > 0.001) { const over = this.atHome; this.cam.aspect = aspect; this.cam.updateProjectionMatrix(); if (over) { if (this.flight) this.flight.to = this.home(); else { this.to = this.home(); this.at = { ...this.to }; } } }
    const f = this.flight;
    if (f) {
      f.t += dt;
      const k = Math.min(1, f.t / f.sec), e = ease(k);
      this.at = { x: lerp(f.from.x, f.to.x, e), y: lerp(f.from.y, f.to.y, e), z: lerp(f.from.z, f.to.z, e), dist: Math.exp(lerp(Math.log(f.from.dist), Math.log(f.to.dist), e)) * (1 + Math.sin(e * Math.PI) * f.hop), yaw: lerp(f.from.yaw, f.to.yaw, e), pitch: lerp(f.from.pitch, f.to.pitch, e) };
      if (k >= 1) { this.flight = null; this.to = { ...f.to }; f.done(); }
    } else {
      if (this.spin) this.to.yaw = this.at.yaw += (this.spin * Math.PI * dt) / 180;
      const s = 1 - Math.exp(-dt * 11);
      for (const k of ['x', 'y', 'z', 'dist', 'yaw', 'pitch'] as const) this.at[k] += (this.to[k] - this.at[k]) * s;
    }
    const { x, y, z, dist, yaw, pitch } = this.at, flat = Math.cos(pitch) * dist;
    this.cam.position.set(x + Math.sin(yaw) * flat, y + Math.sin(pitch) * dist, z + Math.cos(yaw) * flat);
    this.cam.near = Math.max(1, dist * 0.08);
    this.cam.far = dist * 3 + 700;
    this.cam.lookAt(x, y, z);
    if (this.shaking > 0.004) {
      const a = this.shaking * dist * 0.0032, t = this.time * 34;
      this.cam.position.x += Math.sin(t * 1.1) * a;
      this.cam.position.y += Math.sin(t * 1.7 + 1) * a;
      this.cam.rotation.z += Math.sin(t * 0.9) * a * 0.004;
      this.shaking *= Math.exp(-dt * 3.4);
    }
    const e = this.still ? 1 : 1 - Math.exp(-dt * 7);
    for (const k of ['l', 'r', 't', 'b'] as const) this.cover[k] += (this.toCover[k] - this.cover[k]) * e;
    const ox = (this.cover.r - this.cover.l) / 2, oy = (this.cover.b - this.cover.t) / 2, W = 1000 * this.cam.aspect;
    if (Math.abs(ox) + Math.abs(oy) > 0.0005) this.cam.setViewOffset(W, 1000, ox * W, oy * 1000, W, 1000); else if (this.cam.view?.enabled) this.cam.clearViewOffset(); else this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();
  }
}
