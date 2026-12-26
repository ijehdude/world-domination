import * as THREE from 'three';
import { D2R, dirOf, ease, frameAt, latLonOf, slerpDir, wrapLon, type LatLon } from './geo';

export interface Shot { at: LatLon; dist: number; heading?: number; tilt?: number }
const MIN = 0.17, MAX = 3.4;

/** Orbits a point on the surface. Looks straight down from orbit, and leans towards the horizon as it descends. */
export class CameraRig {
  readonly cam = new THREE.PerspectiveCamera(36, 1, 0.01, 40);
  lat = 24; lon = 10; dist = 2.6; heading = 0; tiltBias = 0; tLat = 24; tLon = 10; tDist = 2.6; tHeading = 0; offsetX = 0; offsetY = 0; private tOffsetX = 0; private tOffsetY = 0;
  private flight: { from: THREE.Vector3; to: THREE.Vector3; d0: number; d1: number; h0: number; h1: number; b0: number; b1: number; t: number; dur: number; hop: number; done: () => void } | null = null;
  private shakeAmt = 0; private time = 0; idleSpin = 0; vel = new THREE.Vector2(); reduceMotion = false;
  get flying() { return this.flight !== null; }
  tiltFor(d: number) { const k = THREE.MathUtils.clamp((1.55 - d) / 1.35, 0, 1); return (k * k * (3 - 2 * k) * 52 + this.tiltBias) * D2R; }
  /** Shift the point of interest when panels cover part of the screen (fractions of width and height). */
  setOffset(x: number, y = 0) { this.tOffsetX = x; this.tOffsetY = y; }
  /** Told when the camera has cut to somewhere else instead of flying there. */
  onCut: (() => void) | null = null;
  flyTo(s: Shot, seconds = 1.5): Promise<void> {
    this.flight?.done(); const from = dirOf(this.lat, this.lon), to = dirOf(s.at[0], s.at[1]), ang = from.angleTo(to), d1 = THREE.MathUtils.clamp(s.dist, MIN, MAX);
    if (this.reduceMotion && seconds > 0.01) { seconds = 0; if (ang > 0.2 || Math.abs(Math.log(d1 / this.dist)) > 0.4) this.onCut?.(); }
    if (seconds <= 0.01) { this.lat = this.tLat = s.at[0]; this.lon = this.tLon = s.at[1]; this.dist = this.tDist = d1; this.heading = this.tHeading = s.heading ?? 0; this.tiltBias = s.tilt ?? 0; this.flight = null; return Promise.resolve(); }
    return new Promise((res) => { this.flight = { from, to, d0: this.dist, d1, h0: this.heading, h1: s.heading ?? 0, b0: this.tiltBias, b1: s.tilt ?? 0, t: 0, dur: seconds * (0.72 + 0.28 * Math.min(1, ang)), hop: Math.min(1.1, ang * 0.55) * Math.max(0, 1 - Math.max(this.dist, d1) / 2.6), done: () => { this.flight = null; res(); } }; this.vel.set(0, 0); });
  }
  stop() { const f = this.flight; if (f) { this.tLat = this.lat; this.tLon = this.lon; this.tDist = this.dist; this.tHeading = this.heading; f.done(); } }
  shake(a: number) { if (!this.reduceMotion) this.shakeAmt = Math.min(1.6, this.shakeAmt + a); }
  drag(dx: number, dy: number, viewH: number) {
    this.stop(); const k = ((this.dist * 2 * Math.tan((this.cam.fov * D2R) / 2)) / viewH) * THREE.MathUtils.RAD2DEG, c = Math.cos(this.heading), s = Math.sin(this.heading), t = Math.cos(this.tiltFor(this.dist)), ddy = dy / Math.max(0.55, t), x = dx * c - ddy * s, y = dx * s + ddy * c;
    const la = y * k, lo = (-x * k) / Math.max(0.25, Math.cos(this.tLat * D2R)); this.tLat = THREE.MathUtils.clamp(this.tLat + la, -80, 82); this.tLon += lo; this.vel.set(la, lo);
  }
  zoom(f: number, under: LatLon | null) {
    this.stop(); const d0 = this.tDist; this.tDist = THREE.MathUtils.clamp(d0 * f, MIN, MAX); const k = 1 - this.tDist / d0;
    if (under && k > 0 && d0 < 2.9) { this.tLat = THREE.MathUtils.clamp(this.tLat + (under[0] - this.tLat) * k * 0.92, -80, 82); this.tLon += wrapLon(under[1] - this.tLon) * k * 0.92; }
  }
  rotate(r: number) { this.stop(); this.tHeading += r; }
  update(dt: number, aspect: number) {
    this.time += dt; const f = this.flight;
    if (f) { f.t += dt; const k = Math.min(1, f.t / f.dur), e = ease.inOut(k), p = slerpDir(f.from, f.to, e); [this.lat, this.lon] = latLonOf(p); this.dist = Math.exp(Math.log(f.d0) + (Math.log(f.d1) - Math.log(f.d0)) * e) * (1 + Math.sin(k * Math.PI) * f.hop); this.heading = f.h0 + (f.h1 - f.h0) * e; this.tiltBias = f.b0 + (f.b1 - f.b0) * e; this.tLat = this.lat; this.tLon = this.lon; this.tDist = this.dist; this.tHeading = this.heading; if (k >= 1) f.done(); }
    else {
      if (this.idleSpin) this.tLon += this.idleSpin * dt; if (this.vel.lengthSq() > 1e-7 && !this.dragging) { this.tLat = THREE.MathUtils.clamp(this.tLat + this.vel.x * dt * 38, -80, 82); this.tLon += this.vel.y * dt * 38; this.vel.multiplyScalar(Math.exp(-dt * 6.5)); }
      const s = 1 - Math.exp(-dt * 13), z = 1 - Math.exp(-dt * 8.5); this.lat += (this.tLat - this.lat) * s; this.lon += (this.tLon - this.lon) * s; this.dist += (this.tDist - this.dist) * z; this.heading += (this.tHeading - this.heading) * s;
      if (Math.abs(this.lon) > 720) { const w = wrapLon(this.lon) - this.lon; this.lon += w; this.tLon += w; }
    }
    const o = 1 - Math.exp(-dt * 5); this.offsetX += (this.tOffsetX - this.offsetX) * o; this.offsetY += (this.tOffsetY - this.offsetY) * o; this.apply(aspect); if (this.shakeAmt > 0.002) { const a = this.shakeAmt * this.shakeAmt * 0.012 * Math.min(1.4, this.dist + 0.25), t = this.time * 31; this.cam.position.x += Math.sin(t * 1.13) * a; this.cam.position.y += Math.sin(t * 0.97 + 2) * a; this.cam.rotateZ(Math.sin(t * 0.71) * a * 0.9); this.shakeAmt *= Math.exp(-dt * 2.6); }
  }
  dragging = false;
  private apply(aspect: number) {
    const c = this.cam, up = dirOf(this.lat, this.lon), { east, north } = frameAt(up), fwd = north.clone().multiplyScalar(Math.cos(this.heading)).addScaledVector(east, Math.sin(this.heading)), a = this.tiltFor(this.dist);
    c.aspect = aspect; c.fov = aspect < 0.8 ? 52 : aspect < 1.2 ? 43 : 36; c.near = Math.max(0.004, this.dist * 0.06); c.far = this.dist + 8; const look = up.clone(); c.position.copy(up).addScaledVector(up, this.dist * Math.cos(a)).addScaledVector(fwd, -this.dist * Math.sin(a)); c.up.copy(a < 0.02 ? fwd : up.clone().multiplyScalar(Math.sin(a)).addScaledVector(fwd, Math.cos(a))); c.lookAt(look);
    if (Math.abs(this.offsetX) + Math.abs(this.offsetY) > 0.001) c.setViewOffset(1000 * aspect, 1000, this.offsetX * 1000 * aspect, this.offsetY * 1000, 1000 * aspect, 1000); else if (c.view) c.clearViewOffset(); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  /** Surface point under a normalised device coordinate, or null when pointing at space. */
  pick(x: number, y: number): THREE.Vector3 | null { const o = this.cam.position, d = new THREE.Vector3(x, y, 0.5).unproject(this.cam).sub(o).normalize(), b = o.dot(d), q = b * b - (o.lengthSq() - 1.0); if (q < 0) return null; const t = -b - Math.sqrt(q); return t < 0 ? null : o.clone().addScaledVector(d, t).normalize(); }
}
