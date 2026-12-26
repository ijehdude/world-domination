import * as THREE from 'three';
export const D2R = Math.PI / 180, R2D = 180 / Math.PI, EARTH_KM = 6371;
export type LatLon = readonly [number, number];

export function dirOf(lat: number, lon: number, out = new THREE.Vector3()): THREE.Vector3 {
  const a = lat * D2R, o = lon * D2R, c = Math.cos(a);
  return out.set(c * Math.sin(o), Math.sin(a), c * Math.cos(o));
}
export function latLonOf(d: THREE.Vector3): [number, number] {
  const l = d.length() || 1;
  return [Math.asin(THREE.MathUtils.clamp(d.y / l, -1, 1)) * R2D, Math.atan2(d.x, d.z) * R2D];
}
export const wrapLon = (l: number) => ((((l + 180) % 360) + 360) % 360) - 180;
/** Local frame on the sphere: east, north, up. */
export function frameAt(up: THREE.Vector3): { east: THREE.Vector3; north: THREE.Vector3 } {
  const east = new THREE.Vector3(up.z, 0, -up.x);
  if (east.lengthSq() < 1e-8) east.set(1, 0, 0);
  east.normalize();
  return { east, north: new THREE.Vector3().crossVectors(up, east) };
}
export const slerpDir = (a: THREE.Vector3, b: THREE.Vector3, t: number, out = new THREE.Vector3()): THREE.Vector3 => {
  const d = THREE.MathUtils.clamp(a.dot(b), -1, 1), w = Math.acos(d);
  if (w < 1e-4) return out.copy(a).lerp(b, t).normalize();
  const s = Math.sin(w);
  return out.copy(a).multiplyScalar(Math.sin((1 - t) * w) / s).addScaledVector(b, Math.sin(t * w) / s).normalize();
};
export const arc = (a: LatLon, b: LatLon) => dirOf(a[0], a[1]).angleTo(dirOf(b[0], b[1]));
export const ease = { inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2), out: (t: number) => 1 - Math.pow(1 - t, 3), in: (t: number) => t * t * t, back: (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2) };
