import * as THREE from 'three';
import { ITEMS, type ItemId } from '../content/items';
import type { LeaderId } from '../content/leaders';
import type { Event } from '../core/types';
import type { Sfx } from '../audio/api';
import { type Realm, shape, vehicle } from './realm';
import { chuteModel, heliModel, infantryModel, landerModel, rotorModel, tankModel } from './shapes';
import type { WorldView } from './view';

type Strike = Extract<Event, { type: 'strike' }>;
type Raid = Extract<Event, { type: 'troops' }>;
export interface Stage { v: WorldView; sound: (n: Sfx, gain?: number, delay?: number) => void; /** The moment of truth: numbers may change now. */ hit: () => void }

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const inOut = (k: number) => k * k * (3 - 2 * k);
const GREEN = new THREE.Color(0.55, 1.0, 0.22);
/** Point the nose of a rocket (its +y) or a plane (its +z) along `d`. */
const point = (o: THREE.Object3D, d: THREE.Vector3, rocket: boolean) => { if (d.lengthSq() > 1e-8) o.quaternion.setFromUnitVectors(rocket ? UP : V(0, 0, 1), d.clone().normalize()); };

/** A camera position that looks at `b` from the side of `a`, without ever turning round completely. */
const aside = (a: THREE.Vector3, b: THREE.Vector3, k = 0.4) => THREE.MathUtils.clamp(Math.atan2(a.x - b.x, a.z - b.z) * k, -0.6, 0.6);

/** The blast itself. */
function bang({ v, sound, hit }: Stage, to: Realm, at: THREE.Vector3, city: number, payload: ItemId) {
  const x = ITEMS[payload], n = Math.min(4, x.level);
  const ground = at.clone().setY(2.2);
  hit();
  if (x.line === 'bio') {
    v.fx.explosion(ground.clone().setY(4), 1.2 + n * 0.25, 0, 0.5);
    v.fx.burst(ground.clone().setY(4), 2.4 + n * 0.5, GREEN);
    for (let i = 0; i < 34; i++) v.fx.haze(ground.clone().setY(3), 4.5 + n * 0.7, new THREE.Color(0.42, 0.72, 0.12));
    v.fx.ring(ground, 9 + n * 1.5, GREEN, 1.8);
    if (n >= 3) v.fx.mushroom(ground, 2.6 + n, 8, new THREE.Color(0.62, 1.05, 0.42));
    v.rig.shake(0.5 + n * 0.2);
    sound('boom', 0.8);
    sound('covert', 0.8, 0.2);
    return;
  }
  const size = [2.2, 3, 3.8, 4.8][n - 1]!;
  v.fx.explosion(ground.clone().setY(3), size);
  v.fx.ring(ground, 10 + n * 4.5, new THREE.Color(1.0, 0.78, 0.5).multiplyScalar(1.5), 1.1 + n * 0.25);
  if (n >= 2) v.fx.mushroom(ground, [0, 5, 8.5, 13][n - 1]!, 7 + n);
  v.flash([0.25, 0.6, 1, 1.4][n - 1]!, ground);
  v.rig.shake([0.7, 1.2, 1.8, 2.5][n - 1]!);
  to.burning[city] = Math.max(to.burning[city]!, 3 + n * 2);
  sound(n >= 2 ? 'nuke' : 'boom', 1);
}
/** Fly along a path, leaving smoke, nose first. */
async function fly(v: WorldView, o: THREE.Object3D, path: (k: number) => THREE.Vector3, sec: number, opt: { rocket?: boolean; trail?: number; hot?: boolean; until?: number; ease?: (k: number) => number; each?: (p: THREE.Vector3, k: number) => void } = {}) {
  let last = path(0);
  let owed = 0;
  await v.tween(sec * (opt.until ?? 1), (k0) => {
    const k = (opt.ease ?? ((x) => x))(k0 * (opt.until ?? 1));
    const p = path(k), d = path(Math.min(1, k + 0.01)).sub(path(Math.max(0, k - 0.01)));
    o.position.copy(p);
    point(o, d, !!opt.rocket);
    if (opt.trail) { owed += p.distanceTo(last); const gap = opt.trail * 0.7; let n = 0; while (owed > gap && n++ < 6) { owed -= gap; v.fx.trail(p.clone().lerp(last, Math.random()), opt.trail, opt.hot !== false && n === 1); } if (n >= 6) owed = 0; }
    opt.each?.(p, k);
    last = p;
  });
}
const arc = (a: THREE.Vector3, b: THREE.Vector3, up: number) => (k: number) => { const p = a.clone().lerp(b, inOut(k) * 0.35 + k * 0.65); p.y = lerp(a.y, b.y, k) + Math.sin(Math.PI * k ** 0.9) * up; return p; };

/** The battery goes up to meet something. */
async function intercept({ v, sound }: Stage, to: Realm, meet: THREE.Vector3, sec: number) {
  const from = to.base.clone().add(V(0, 1, 0));
  const m = vehicle(to.mat, 'interceptor');
  v.add(m);
  sound('launch', 0.5);
  await fly(v, m, (k) => { const p = from.clone().lerp(meet, k); p.y += Math.sin(k * Math.PI) * 2; return p; }, sec, { rocket: true, trail: 0.3 });
  v.remove(m);
  v.fx.explosion(meet, 1.7);
  v.fx.sparks(meet, 1.4, 0xffe0a0, 30);
  v.flash(0.2, meet);
  v.rig.shake(0.5);
  sound('intercept', 1);
}

async function rocket(st: Stage, e: Strike, from: Realm, to: Realm, at: THREE.Vector3) {
  const { v, sound } = st;
  const start = from.ramp.clone().add(V(0, 1.6, 0));
  const span = Math.hypot(at.x - start.x, at.z - start.z);
  await v.rig.fly({ x: from.base.x, z: from.base.z, dist: 75, yaw: aside(at, from.base, 0.25), pitch: 0.72 }, 0.9);
  from.disarm();
  const r = vehicle(from.mat, e.carrier);
  v.add(r);
  sound('launch', 1);
  v.rig.shake(0.5);
  for (let i = 0; i < 26; i++) v.fx.trail(start.clone().add(V((Math.random() - 0.5) * 2.4, -1.2, (Math.random() - 0.5) * 2.4)), 1.1, i < 6, 2.6);
  await fly(v, r, (k) => start.clone().add(V(0, k * k * 7, 0)), 0.8, { rocket: true, trail: 0.7 });
  const a = start.clone().add(V(0, 7, 0)), b = at.clone().setY(3);
  const path = arc(a, b, 11 + span * 0.16);
  const sec = 1.5 + span * 0.011;
  void v.rig.fly({ x: at.x, z: at.z, dist: 89, yaw: aside(a, at), pitch: 0.7 }, sec * 0.86);
  if (e.stopped) {
    const until = 0.76;
    const up = v.wait(sec * (until - 0.34)).then(() => intercept(st, to, path(until), sec * 0.34));
    await Promise.all([fly(v, r, path, sec, { rocket: true, trail: 0.6, until }), up]);
    v.remove(r);
    st.hit();
    return;
  }
  sound('siren', 0.35, sec * 0.3);
  await fly(v, r, path, sec, { rocket: true, trail: 0.6 });
  v.remove(r);
  bang(st, to, at, e.city, e.payload);
}

async function planes(st: Stage, e: Strike, from: Realm, to: Realm, at: THREE.Vector3) {
  const { v, sound } = st;
  const { from: a, to: b } = from.runway;
  const wing = e.carrier === 'bomber' ? 1 : 3;
  await v.rig.fly({ x: from.base.x, z: from.base.z, dist: 73, yaw: aside(at, from.base, 0.25), pitch: 0.72 }, 0.9);
  from.disarm();
  const list = Array.from({ length: wing }, () => vehicle(from.mat, e.carrier));
  list.forEach((p) => v.add(p));
  sound('jet', 1);
  const height = 9;
  const c1 = b.clone().addScaledVector(b.clone().sub(a).normalize(), 14).setY(height * 0.8);
  const far = at.clone().sub(c1).setY(0).normalize();
  const curve = new THREE.CatmullRomCurve3([a, b.clone().setY(b.y + 0.3), c1, c1.clone().lerp(at, 0.5).setY(height + 1), at.clone().setY(height), at.clone().addScaledVector(far, 30).setY(height + 8)], false, 'centripetal');
  const len = curve.getLength(), sec = 1.6 + len * 0.019;
  const over = (() => { let best = 0, bd = 1e9; for (let k = 0.3; k <= 1; k += 0.01) { const p = curve.getPointAt(k), d = Math.hypot(p.x - at.x, p.z - at.z); if (d < bd) { bd = d; best = k; } } return best; })();
  void v.wait(sec * 0.24).then(() => v.rig.fly({ x: at.x, z: at.z, dist: 80, yaw: aside(a, at), pitch: 0.72 }, sec * 0.46));
  const formation = (i: number) => V(i === 0 ? 0 : i === 1 ? 2.2 : -2.2, i ? 0.3 : 0, 0);
  const downAt = over - 0.05;
  let dropped = false;
  const flights = list.map((p, i) => {
    const off = formation(i);
    const lag = i ? 0.025 : 0;
    const path = (k: number) => { const t = Math.max(0, Math.min(1, k - lag)), q = curve.getPointAt(t), d = curve.getTangentAt(t); return q.add(V(d.z, 0, -d.x).normalize().multiplyScalar(off.x * Math.min(1, t * 6))).add(V(0, off.y, 0)); };
    const until = e.stopped ? downAt : 1;
    return fly(v, p, path, sec, {
      until, ease: (k) => k ** 1.18,
      each: (q, k) => {
        if (e.stopped && k > downAt - 0.16 && Math.random() < 0.25) { const f = to.base.clone().add(V(0, 1, 0)); v.fx.tracer(f, q.clone().add(V((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3)), 0xffd070); if (Math.random() < 0.4) v.fx.explosion(q.clone().add(V((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 6)), 0.4); }
        if (!e.stopped && i === 0 && !dropped && k >= over - 0.05) {
          dropped = true;
          const bomb = vehicle(from.mat, 'interceptor');
          bomb.scale.setScalar(0.7);
          v.add(bomb);
          const s = q.clone();
          void v.tween(0.55, (t) => { bomb.position.copy(s).lerp(at.clone().setY(2.6), t); bomb.position.y = lerp(s.y, 2.6, t * t); point(bomb, V(at.x - s.x, -4 - t * 10, at.z - s.z), true); }).then(() => { v.remove(bomb); bang(st, to, at, e.city, e.payload); });
        }
      },
    }).then(async () => {
      if (!e.stopped) { v.remove(p); return; }
      // Hit: it falls out of the sky, turning over.
      const s = p.position.clone(), end = s.clone().addScaledVector(far, 9 + i * 2).setY(0);
      v.fx.explosion(s, 1.1);
      sound('intercept', 0.7);
      await v.tween(1.1, (k) => { p.position.set(lerp(s.x, end.x, k), lerp(s.y, end.y, k * k), lerp(s.z, end.z, k)); p.rotation.z += 0.16; p.rotation.x += 0.05; if (Math.random() < 0.6) v.fx.trail(p.position.clone(), 0.6, true); });
      v.remove(p);
      v.fx.splash(end.setY(0.4), 1.4);
    });
  });
  if (e.stopped) { await Promise.all(flights); st.hit(); return; }
  await v.wait(sec * over ** (1 / 1.18) + 0.7);
  void Promise.all(flights);
}

/** A place in the water off the coast nearest to the attacker. */
function shore(from: Realm, to: Realm, at: THREE.Vector3, out = 7): { p: THREE.Vector3; dir: THREE.Vector3 } {
  const dir = at.clone().sub(to.base).setY(0).normalize();
  const side = from.base.clone().sub(to.base).setY(0).normalize();
  dir.lerp(side, 0.25).normalize();
  return { p: to.base.clone().addScaledVector(dir, to.isle.r * 1.12 + out).setY(0), dir };
}
async function submarine(st: Stage, e: Strike, from: Realm, to: Realm, at: THREE.Vector3) {
  const { v, sound } = st;
  from.disarm();
  const { p, dir } = shore(from, to, at);
  await v.rig.fly({ x: lerp(p.x, at.x, 0.45), z: lerp(p.z, at.z, 0.45), dist: 75, yaw: aside(p, at, 0.3), pitch: 0.68 }, 1.3);
  const s = vehicle(from.mat, 'sub');
  s.rotation.y = Math.atan2(-dir.x, -dir.z) + 1.3;
  v.add(s);
  sound('naval', 0.8);
  await v.tween(1.1, (k) => { s.position.copy(p).setY(lerp(-1.6, 0.1, inOut(k))); if (Math.random() < 0.5) v.fx.wake(p.clone().add(V((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3)), 1.6); });
  const r = vehicle(from.mat, 'interceptor');
  r.scale.setScalar(0.85);
  v.add(r);
  sound('launch', 0.9);
  v.fx.splash(p.clone().setY(0.4), 1.2);
  await fly(v, r, arc(p.clone().setY(0.8), at.clone().setY(3), 12), 1.35, { rocket: true, trail: 0.5 });
  v.remove(r);
  bang(st, to, at, e.city, e.payload);
  void v.tween(2, (k) => { s.position.y = lerp(0.1, -2.4, k * k); }).then(() => v.remove(s));
}
/** The ship stays while its three strikes go in; `more` says whether another follows. */
const ships = new Map<LeaderId, THREE.Mesh>();
async function flattop(st: Stage, e: Strike, from: Realm, to: Realm, at: THREE.Vector3, more: boolean) {
  const { v, sound } = st;
  let s = ships.get(e.by);
  const { p, dir } = shore(from, to, at, 12);
  if (!s) {
    from.disarm();
    s = vehicle(from.mat, 'carrier');
    ships.set(e.by, s);
    v.add(s);
    const o = s;
    const start = p.clone().addScaledVector(dir, 26);
    o.rotation.y = Math.atan2(-dir.x, -dir.z) + 0.7;
    sound('sail', 1);
    await v.rig.fly({ x: lerp(p.x, at.x, 0.3), z: lerp(p.z, at.z, 0.3), dist: 94, yaw: aside(p, at, 0.3), pitch: 0.66 }, 1.2);
    await v.tween(1.7, (k) => { o.position.copy(start).lerp(p, 1 - (1 - k) ** 2); if (Math.random() < 0.7) v.fx.wake(o.position.clone().addScaledVector(dir, 3), 1.7); });
  } else await v.rig.fly({ x: lerp(s.position.x, at.x, 0.5), z: lerp(s.position.z, at.z, 0.5), dist: 89, yaw: aside(s.position, at, 0.3), pitch: 0.68 }, 0.6);
  const j = vehicle(from.mat, 'jet');
  v.add(j);
  sound('jet', 0.9);
  const a = s.position.clone().setY(1.4);
  const path = (k: number) => { const q = a.clone().lerp(at, k); q.y = a.y + Math.sin(Math.min(1, k * 1.25) * Math.PI * 0.62) * 7; return q; };
  if (e.stopped) {
    const meet = path(0.72);
    await Promise.all([fly(v, j, path, 1.3, { until: 0.72 }), v.wait(0.4).then(() => intercept(st, to, meet, 0.54))]);
    v.remove(j);
    st.hit();
  } else {
    await fly(v, j, path, 1.15);
    const away = at.clone().sub(a).setY(0).normalize();
    void fly(v, j, (k) => at.clone().addScaledVector(away, k * 40).setY(path(1).y + k * 14), 1).then(() => v.remove(j));
    bang(st, to, at, e.city, e.payload);
  }
  if (!more) { const o = s; ships.delete(e.by); const q = o.position.clone(); void v.wait(1.4).then(() => v.tween(2.6, (k) => { o.position.copy(q).addScaledVector(dir, k * k * 34); })).then(() => v.remove(o)); }
}
async function orbit(st: Stage, e: Strike, from: Realm, to: Realm, at: THREE.Vector3) {
  const { v, sound } = st;
  await v.rig.fly({ x: from.base.x, z: from.base.z, dist: 77, pitch: 0.55, yaw: aside(at, from.base, 0.2) }, 0.9);
  from.disarm();
  const start = from.ramp.clone().add(V(0, 3, 0));
  const r = vehicle(from.mat, 'shuttle');
  v.add(r);
  sound('launch', 1);
  sound('lance', 0.6, 2.2);
  v.rig.shake(1);
  for (let i = 0; i < 46; i++) v.fx.trail(start.clone().add(V((Math.random() - 0.5) * 4, -2.4, (Math.random() - 0.5) * 4)), 1.7, i < 10, 3.4);
  await fly(v, r, (k) => start.clone().add(V(0, k ** 2.2 * 80, 0)), 2.1, { rocket: true, trail: 1.2 });
  v.remove(r);
  await v.rig.fly({ x: at.x, z: at.z, dist: 99, yaw: aside(from.base, at, 0.2), pitch: 0.62 }, 1.2);
  const color = new THREE.Color(1, 0.36, 0.2);
  v.fx.beam(at.clone().setY(1.6), color.clone().multiplyScalar(1.6), 0.5, 1);
  sound('lance', 1);
  await v.wait(0.7);
  v.fx.beam(at.clone().setY(1.6), color.multiplyScalar(2.4), 3.2, 2.4);
  v.flash(0.8, at);
  await v.wait(0.35);
  bang(st, to, at, e.city, 'warhead4');
}

export async function strike(st: Stage, e: Strike, more = false) {
  const from = st.v.realms.get(e.by), to = st.v.realms.get(e.target);
  if (!from || !to) { st.hit(); return; }
  const at = to.sites[e.city]!.clone();
  const line = ITEMS[e.carrier].line;
  if (e.carrier === 'sub') await submarine(st, e, from, to, at);
  else if (e.carrier === 'carrier') await flattop(st, e, from, to, at, more);
  else if (e.carrier === 'shuttle') await orbit(st, e, from, to, at);
  else if (line === 'air') await planes(st, e, from, to, at);
  else await rocket(st, e, from, to, at);
}

export async function raid(st: Stage, e: Raid) {
  const { v, sound } = st;
  const from = v.realms.get(e.by), to = v.realms.get(e.target);
  if (!from || !to) { st.hit(); return; }
  const at = to.sites[e.city]!.clone();
  const level = ITEMS[e.item].level;
  const gone: THREE.Object3D[] = [];
  const put = (g: THREE.BufferGeometry, size: number) => { const m = new THREE.Mesh(g, from.mat); m.scale.setScalar(size); m.castShadow = true; v.add(m); gone.push(m); return m; };
  const { p, dir } = shore(from, to, at, 5);
  void v.rig.fly({ x: at.x, z: at.z, dist: 54, yaw: aside(p, at, 0.3), pitch: 0.7 }, 1.1);
  const fight = async (spots: THREE.Vector3[], sec: number) => {
    let n = 0;
    sound('battle', 1);
    await v.tween(sec, (k) => { if (k * sec * 13 > n) { n++; const a = spots[n % spots.length]!; const b = at.clone().add(V((Math.random() - 0.5) * 5, Math.random() * 1.5, (Math.random() - 0.5) * 5)); v.fx.tracer(a.clone().setY(3), b, 0xffd070, 0.11, 0.2); if (n % 3 === 0) v.fx.explosion(b, 0.45 + Math.random() * 0.4); } });
    v.fx.explosion(at.clone().setY(3), 0.9 + level * 0.28);
    v.rig.shake(0.4 + level * 0.1);
    to.burning[e.city] = 3;
    st.hit();
  };
  const squad = (n: number, r: number) => Array.from({ length: n }, (_, i) => { const a = Math.atan2(dir.x, dir.z) + (i - (n - 1) / 2) * 0.34; return at.clone().add(V(Math.sin(a) * r, 0.05, Math.cos(a) * r)); });
  if (level === 1) {
    // Overland from the beach: a tank and its infantry.
    const spots = squad(4, 4.6);
    const men = spots.map((s, i) => { const m = put(i ? shape('infantry', infantryModel) : shape('tank', tankModel), i ? 0.6 : 0.62); m.position.copy(s).addScaledVector(dir, 5); m.rotation.y = Math.atan2(-dir.x, -dir.z); return m; });
    sound('march', 1);
    await v.wait(0.5);
    await v.tween(1, (k) => men.forEach((m, i) => m.position.copy(spots[i]!).addScaledVector(dir, 5 * (1 - k)).setY(2.05 + Math.abs(Math.sin(k * 18 + i)) * (i ? 0.16 : 0))));
    await fight(spots, 1.1);
  } else if (level === 2) {
    const side = V(dir.z, 0, -dir.x);
    const boats = [-3, 0, 3].map((o) => { const m = put(shape('lander', landerModel), 1.15); m.position.copy(p).addScaledVector(dir, 20).addScaledVector(side, o); m.rotation.y = Math.atan2(-dir.x, -dir.z); return { m, s: m.position.clone(), d: p.clone().addScaledVector(dir, -3).addScaledVector(side, o) }; });
    sound('naval', 0.9);
    await v.wait(0.6);
    await v.tween(1.2, (k) => boats.forEach((b) => { b.m.position.copy(b.s).lerp(b.d, 1 - (1 - k) ** 2); if (Math.random() < 0.6) v.fx.wake(b.m.position.clone().addScaledVector(dir, 1.2), 1); }));
    const spots = squad(5, 4.6);
    spots.forEach((s) => { const m = put(shape('infantry', infantryModel), 0.6); m.position.copy(s); m.rotation.y = Math.atan2(-dir.x, -dir.z); });
    await fight(spots, 1.1);
  } else if (level === 3) {
    const plane = put(shape('bomberDrop', () => shape('bomber', () => vehicle(from.mat, 'bomber').geometry)), 1.1);
    const a = at.clone().addScaledVector(dir, 44).setY(15), b = at.clone().addScaledVector(dir, -44).setY(16);
    sound('jet', 0.8);
    const spots = squad(6, 3.9);
    void fly(v, plane, (k) => a.clone().lerp(b, k), 2.4);
    await v.wait(1.05);
    const men = spots.map((s) => { const m = put(shape('chute', chuteModel), 0.95); return { m, s: s.clone().setY(13 + Math.random() * 3), d: s }; });
    await v.tween(1.7, (k) => men.forEach(({ m, s, d }, i) => { m.position.copy(s).lerp(d, k); m.position.x += Math.sin(k * 7 + i) * 0.4 * (1 - k); }));
    await fight(spots, 1.0);
  } else {
    const heli = [-2.6, 2.6].map((o, i) => { const m = put(shape('heli', heliModel), 1.15); const rotor = new THREE.Mesh(shape('rotor', rotorModel), from.mat); rotor.position.y = 0.55; m.add(rotor); const side = V(dir.z, 0, -dir.x).multiplyScalar(o); return { m, rotor, s: p.clone().addScaledVector(dir, 26 + i * 4).add(side).setY(9), d: at.clone().addScaledVector(dir, 4.2).add(side).setY(5.4) }; });
    void v.tween(5, () => heli.forEach((h) => { h.rotor.rotation.y += 0.9; }));
    sound('jet', 0.6);
    await v.tween(1.9, (k) => heli.forEach((h) => { h.m.position.copy(h.s).lerp(h.d, inOut(k)); h.m.rotation.set((1 - k) * 0.35, Math.atan2(-dir.x, -dir.z), 0); }));
    for (let i = 0; i < 10; i++) void v.wait(i * 0.09).then(() => { const h = heli[i % 2]!; v.fx.tracer(h.m.position.clone(), at.clone().add(V((Math.random() - 0.5) * 5, 1, (Math.random() - 0.5) * 5)), 0xff9040, 0.2, 0.25); });
    await fight(heli.map((h) => h.m.position), 1.1);
  }
  void v.wait(1.3).then(() => gone.forEach((o) => v.remove(o)));
}
/** Voices on the wind: people leave one city for another. */
export async function broadcast({ v, sound, hit }: Stage, e: Extract<Event, { type: 'propaganda' }>) {
  const from = v.realms.get(e.by), to = v.realms.get(e.target);
  if (!from || !to) { hit(); return; }
  const there = to.sites[e.city]!.clone(), home = from.sites[e.home]!.clone(), mid = there.clone().lerp(home, 0.5);
  void v.rig.fly({ x: mid.x, z: mid.z, dist: Math.max(100, there.distanceTo(home) * 1.85), pitch: 0.86 }, 1);
  sound('message', 0.9);
  const c = from.color.clone().lerp(new THREE.Color(1, 1, 1), 0.35);
  for (let i = 0; i < 3; i++) { v.fx.ring(from.base.clone().add(V(0, 1.5, 0)), 13, c, 1.3); await v.wait(0.28); }
  const [a, b] = e.won ? [there, home] : [home, there];
  v.fx.ring(there, 6, c, 1);
  v.fx.stream(a.setY(3), b.setY(3), (e.won ? from : to).color.clone().lerp(new THREE.Color(1, 1, 1), 0.4), 70, 1.7, 0.6);
  await v.wait(1.5);
  hit();
  sound(e.won ? 'annex' : 'lost', 0.8);
  v.fx.burst(b.clone(), 1.4, new THREE.Color(1, 0.86, 0.5));
}
export async function spying({ v, sound, hit }: Stage, e: Extract<Event, { type: 'spy' }>) {
  const to = v.realms.get(e.target);
  if (!to) { hit(); return; }
  void v.rig.fly({ x: to.base.x, z: to.base.z, dist: 80, pitch: 0.8 }, 0.9);
  sound('covert', 1);
  await v.wait(0.5);
  for (let i = 0; i < 3; i++) { v.fx.ring(to.base, 12, new THREE.Color(e.caught ? 0xff5030 : 0x50d0ff).multiplyScalar(1.2), 0.9); await v.wait(0.25); }
  if (e.caught) { v.fx.sparks(to.base.clone().setY(3), 1.2, 0xff5030, 26); sound('deny', 1); }
  else if (e.money > 0) { const h = v.realms.get(e.by); if (h) v.fx.stream(to.base.clone().setY(3), h.base.clone().setY(3), new THREE.Color(1, 0.8, 0.3), 30, 1.4, 0.55); sound('coin', 1); }
  hit();
  await v.wait(0.5);
}
export async function shields({ v, sound }: Stage, who: LeaderId) {
  const r = v.realms.get(who);
  if (!r) return;
  v.fx.dome(r.base, r.isle.r * 1.05, r.color.clone().lerp(new THREE.Color(0.5, 0.9, 1), 0.6), 2);
  sound('defcon', 0.5);
}
export function clearStage(v: WorldView) { for (const s of ships.values()) v.remove(s); ships.clear(); }
