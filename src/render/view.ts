import * as THREE from 'three';
import { FACTIONS, type FactionId } from '../content/factions';
import type { IconName } from '../content/icons';
import { REGION, SEA_NAMES } from '../content/regions';
import { BUILDING_LIST, LAND_UNITS, SEA_UNITS } from '../content/units';
import { BY_INDEX, INDEX_OF, LINKS } from '../core/map';
import { count, countsSubs, sees } from '../core/rules';
import type { GameState } from '../core/types';
import { GEO, loadEarth, type EarthAssets, type Quality, type RegionGeo, type SeaGeo } from './assets';
import { Atlas } from './atlas';
import { CameraRig } from './camera';
import { Effects, type Arrow } from './fx';
import { Cities, Figures, spotOf, type Placed } from './figures';
import { dirOf, frameAt, latLonOf, type LatLon } from './geo';
import { Globe, type TargetKind } from './globe';
import { PostFX } from './post';
import { Sharpness } from './sharpness';
import { ALWAYS, Badges, SurfaceText } from './text';

export const PLACE: Record<string, RegionGeo | SeaGeo> = Object.fromEntries([...GEO.regions, ...GEO.seas].map((x) => [x.id, x]));
const REGION_GEO: Record<string, RegionGeo> = Object.fromEntries(GEO.regions.map((r) => [r.id, r]));
export const FACTION_COLOR = Object.fromEntries((Object.keys(FACTIONS) as FactionId[]).map((f) => [f, new THREE.Color(FACTIONS[f].color)])) as Record<FactionId, THREE.Color>;
const ACCENT = Object.fromEntries((Object.keys(FACTIONS) as FactionId[]).map((f) => [f, new THREE.Color(FACTIONS[f].accent)])) as Record<FactionId, THREE.Color>;
const INK = new THREE.Color(0x070a10);
const PAPER = new THREE.Color(0xf5eedf);
const GREY = new THREE.Color(0x737b86);
const GOLD = new THREE.Color(0xf0b840);
const HOT = new THREE.Color(0xff4a36);
const SICK = new THREE.Color(0x9be04a);
const NEAR: [number, number, number, number] = [-1, 0, 1.12, 1.26];
const FAR: [number, number, number, number] = [1.12, 1.26, 90, 91];

const KM = 1 / 6371;
interface Layout { size: number; units: LatLon[]; buildings: LatLon[] }

export interface Pick { region?: string; sea?: string }
export interface ViewEvents { hover(p: Pick | null, x: number, y: number): void; select(p: Pick | null, x: number, y: number): void; context(p: Pick | null): void; activity(): void; /** The browser took the graphics away (true) or gave them back. */ dark(gone: boolean): void }
export type Mood = 'play' | 'title' | 'end';
const SUN: Record<Mood, [number, number, number]> = { play: [-0.62, 0.52, 0.58], title: [0.86, 0.36, -0.06], end: [-0.7, 0.2, 0.25] };

/** The living Earth: owns the canvas, draws the state of the game, and reports what the pointer touches. */
export class WorldView {
  readonly rig = new CameraRig();
  readonly globe: Globe;
  readonly fx: Effects;
  readonly figures: Figures;
  private readonly cities: Cities;
  private readonly atlas: Atlas;
  private readonly names: SurfaceText;
  private readonly badges: Badges;
  private readonly post: PostFX;
  private readonly scene = new THREE.Scene();
  private last = performance.now();
  private raf = 0;
  private sunCoef: [number, number, number] = [...SUN.title];
  private mood: Mood = 'title';
  private targets = new Map<string, TargetKind>();
  private hovered: Pick | null = null;
  private selected: Pick | null = null;
  private ownerSig = '';
  private readonly layout: Record<string, Layout> = {};
  /** Where the badges are, in pixels from their anchor, so a click on a badge means the place it belongs to. */
  private plates: { dir: THREE.Vector3; pick: Pick; w: number; far: number; y: number }[] = [];
  private smoulder: { dir: THREE.Vector3; size: number; kind: 'smoke' | 'fire' | 'toxic' | 'fallout' }[] = [];
  private smokeT = 0;
  private flash = 0;
  private danger = 0;
  private dangerTarget = 0;
  private winter = 0;
  private winterTarget = 0;
  private naval = 0;
  private navalTarget = 0;
  private labelTarget = 1;
  private label = 0;
  private frames = 0;
  private readonly sharp: Sharpness;
  /** When false the map ignores the pointer (menus, title). */
  interactive = false;
  on: Partial<ViewEvents> = {};
  frameHook: ((dt: number) => void) | null = null;
  readonly ready: { quality: Quality };

  static async create(canvas: HTMLCanvasElement, quality: Quality, progress: (f: number, label: string) => void): Promise<WorldView> {
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    r.autoClear = false;
    const assets = await loadEarth(r, quality, progress);
    await Promise.all([document.fonts.load('600 40px "Barlow Condensed"', 'ABCabcã'), document.fonts.load('400 40px "League Gothic"', 'ABC')]);
    return new WorldView(r, canvas, assets, quality);
  }

  private constructor(private readonly r: THREE.WebGLRenderer, readonly canvas: HTMLCanvasElement, assets: EarthAssets, readonly quality: Quality) {
    this.ready = { quality };
    this.globe = new Globe(assets, quality);
    this.globe.bakeStars(r, quality === 'low' ? 1024 : 2048);
    this.atlas = new Atlas({ map: '600 {px}px "Barlow Condensed"', title: '400 {px}px "League Gothic"' });
    this.names = new SurfaceText(this.atlas);
    this.badges = new Badges(this.atlas);
    this.figures = new Figures(this.globe);
    this.cities = new Cities(this.globe);
    this.fx = new Effects(this.globe, quality);
    this.post = new PostFX(quality === 'low' ? 0 : quality === 'medium' ? 2 : 4);
    this.scene.add(this.globe.group, this.names.mesh, this.cities.mesh, this.figures.group, this.fx.group, this.badges.mesh);
    for (const g of GEO.regions) this.layout[g.id] = this.arrange(g);
    this.sharp = new Sharpness(() => this.maxRatio);
    this.input();
    canvas.addEventListener('webglcontextlost', () => { canvas.style.visibility = 'hidden'; this.on.dark?.(true); });
    canvas.addEventListener('webglcontextrestored', () => { this.globe.restore(r); canvas.style.visibility = ''; this.on.dark?.(false); });
    this.rig.flyTo({ at: [22, 20], dist: 2.7 }, 0);
    this.rig.onCut = () => { canvas.animate?.([{ opacity: 0.2 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' }); };
    this.raf = requestAnimationFrame(this.frame);
  }

  /** Give the name, the badge, the army and the buildings of a region their own ground. */
  private arrange(g: RegionGeo): Layout {
    const w = this.atlas.measure('map', REGION[g.id]!.name.toUpperCase(), 0.08);
    const size = THREE.MathUtils.clamp(Math.min((g.radius * KM * 1.7) / w, g.inner * KM * 0.95), 0.0066, 0.0165);
    const cos = Math.max(0.25, Math.cos(g.anchor[0] / 57.3));
    const half = Math.max(0.021, (w * size) / 2);
    const free = g.spots.map((p, i) => {
      const x = Math.abs(((p[1] - g.anchor[1]) / 57.3) * cos);
      const y = (p[0] - g.anchor[0]) / 57.3;
      const clash = x < half + 0.004 && y > -0.016 && y < size * 1.7;
      return { p, i, d: Math.hypot(x, y) + (clash ? 10 - Math.hypot(x, y) * 40 : 0) };
    }).sort((a, b) => a.d - b.d).map((x) => x.p);
    return { size, units: free.slice(0, 4), buildings: free.slice(4) };
  }

  // ---- places -----------------------------------------------------------------------
  dir(id: string): THREE.Vector3 { const p = PLACE[id]!; return dirOf(p.anchor[0], p.anchor[1]); }
  latLon(id: string): LatLon { return PLACE[id]!.anchor; }
  /** Close enough to fill the view with a region and its neighbours. A tall, narrow window has to stand further back to fit them in. */
  distFor(id: string): number { return THREE.MathUtils.clamp((PLACE[id]?.radius ?? 600) * KM * 4.2 + 0.2, 0.42, 0.95) * THREE.MathUtils.clamp(1.2 / this.rig.cam.aspect, 1, 1.7); }
  focus(id: string, o: { dist?: number; seconds?: number; heading?: number } = {}): Promise<void> {
    return this.rig.flyTo({ at: this.latLon(id), dist: o.dist ?? Math.min(Math.max(this.rig.dist, 0.42), this.distFor(id)), heading: o.heading ?? 0 }, o.seconds ?? 1.1);
  }
  /** Stand back far enough to have all of these in view. `room` is the share of the screen's height that nothing covers. */
  frameAll(ids: string[], room = 0.6): Promise<void> {
    const dirs = ids.map((id) => this.dir(id));
    const mid = dirs.reduce((a, d) => a.add(d), new THREE.Vector3()).normalize();
    const reach = Math.max(...dirs.map((d, i) => d.angleTo(mid) + (PLACE[ids[i]!]?.radius ?? 600) * KM * 0.5));
    const cam = this.rig.cam;
    const fit = Math.tan((cam.fov * Math.PI) / 360) * Math.min(room, cam.aspect * 0.8);
    return this.rig.flyTo({ at: latLonOf(mid), dist: THREE.MathUtils.clamp(reach / fit, 0.42, 1.7), heading: 0 }, 1.1);
  }
  /** Light a place up as if it were being pointed at. */
  point(id: string | null) { this.hovered = id ? (id in REGION_GEO ? { region: id } : { sea: id }) : null; this.flags(); }
  /** Is this place on screen and close enough to be worth staging? */
  sees(id: string): boolean {
    const d = this.dir(id);
    const v = d.clone().project(this.rig.cam);
    return Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95 && d.dot(this.rig.cam.position) > 1.02; // on this side of the horizon, however near it is
  }
  screen(id: string): { x: number; y: number; visible: boolean } {
    const d = this.dir(id);
    const v = d.clone().multiplyScalar(1.01).project(this.rig.cam);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (0.5 - v.y * 0.5) * innerHeight, visible: v.z < 1 && d.dot(this.rig.cam.position) > 1.0 };
  }

  // ---- state to picture -------------------------------------------------------------------
  setMood(m: Mood) { this.mood = m; this.labelTarget = m === 'play' ? 1 : 0; }
  /** Put each power's emblem on its badges, so colour is never the only clue. */
  marks = false;
  /** The text size chosen in the settings, which badges follow like everything else. */
  print = 1;
  private get badge() { return this.print * (innerWidth < 700 ? 0.92 : 1); }
  setDanger(v: number) { this.dangerTarget = v; }
  setNaval(on: boolean) { this.navalTarget = on ? 1 : 0; }
  whiteout(v: number) { this.flash = Math.max(this.flash, v); }
  setSelection(p: Pick | null) { this.selected = p; this.flags(); }
  setTargets(t: Map<string, TargetKind>) { this.targets = t; this.flags(); }
  setArrows(a: Arrow[]) { this.fx.arcs.setArrows(a); }
  private flags() {
    const h = this.hovered?.region ?? this.hovered?.sea;
    const s = this.selected?.region ?? this.selected?.sea;
    for (const id of Object.keys(PLACE)) this.globe.setFlags(INDEX_OF[id]!, id === h ? 1 : 0, id === s ? 1 : 0, this.targets.get(id) ?? 'none');
  }
  /** Colour the map for the faction picker without a game in progress. */
  showHomes(focus: FactionId | null) {
    this.ownerSig = '';
    for (const g of GEO.regions) { this.globe.setOwner(g.index, null, 0); this.globe.setCondition(g.index, 0, 0, 0); }
    this.winterTarget = 0;
    this.figures.satellites = [];
    (Object.keys(FACTIONS) as FactionId[]).forEach((f, i) => { for (const id of FACTIONS[f].home) this.globe.setOwner(INDEX_OF[id]!, focus && focus !== f ? FACTION_COLOR[f].clone().multiplyScalar(0.4) : FACTION_COLOR[f], i + 1); });
    this.names.clear(); this.names.commit(); this.badges.clear(); this.badges.commit(); this.figures.sync([]); this.smoulder = [];
  }

  sync(s: GameState, viewer: FactionId) {
    const keys = Object.keys(FACTIONS) as FactionId[];
    let sig = '';
    for (const g of GEO.regions) {
      const r = s.regions[g.id]!;
      sig += r.owner ? keys.indexOf(r.owner) : '.';
      this.globe.setOwner(g.index, r.owner ? FACTION_COLOR[r.owner] : null, r.owner ? keys.indexOf(r.owner) + 1 : 0);
      this.globe.setCondition(g.index, Math.min(1, r.radiation / 5), Math.min(1, r.ruin / 90), Math.max(0, (r.unrest - 40) / 60));
    }
    this.winterTarget = s.winter / 100;
    if (sig !== this.ownerSig) { this.ownerSig = sig; this.lettering(s); }
    this.tokens(s, viewer);
    this.figures.satellites = s.order.flatMap((f, i) => { const F = s.factions[f]!; return F.alive ? (['recon', 'aegis', 'lance'] as const).filter((k) => F.sats[k]).map((_, j) => ({ color: FACTION_COLOR[f], phase: i * 1.7 + j * 2.1, tilt: 0.5 + i * 0.13, speed: 0.045 + j * 0.012 })) : []; });
    this.flags();
  }

  /** Region names, and empire names that follow the shape of what they rule. */
  private lettering(s: GameState) {
    const T = this.names;
    T.clear();
    for (const g of GEO.regions) {
      const name = REGION[g.id]!.name.toUpperCase();
      const size = this.layout[g.id]!.size;
      const o = s.regions[g.id]!.owner;
      T.flat('map', name, [g.anchor[0] + size * 57.3 * 0.62, g.anchor[1]], size, 0.08, o ? ACCENT[o].clone().lerp(PAPER, 0.55) : PAPER, o ? 0.92 : 0.6, [-1, 0, 1.0, 1.3]);
    }
    for (const g of GEO.seas) {
      const name = (SEA_NAMES[g.id] ?? '').toUpperCase();
      const w = this.atlas.measure('map', name, 0.3);
      T.flat('map', name, g.anchor, Math.min(0.021, (g.radius * KM * 1.5) / w), 0.3, new THREE.Color(0x9fc3dc), 0.4, [0.2, 0.34, 1.5, 1.9]);
    }
    for (const f of s.order) if (s.factions[f]!.alive) this.empire(s, f);
    T.commit();
  }
  private empire(s: GameState, f: FactionId) {
    const mine = new Set(GEO.regions.filter((g) => s.regions[g.id]!.owner === f).map((g) => g.id));
    let best: string[] = [];
    let area = 0;
    const left = new Set(mine);
    while (left.size) {
      const q = [left.values().next().value as string];
      left.delete(q[0]!);
      const comp: string[] = [];
      while (q.length) { const a = q.pop()!; comp.push(a); for (const l of LINKS[a]!) if (left.has(l.to)) { left.delete(l.to); q.push(l.to); } }
      const sum = comp.reduce((n, id) => n + REGION_GEO[id]!.area, 0);
      if (sum > area) { area = sum; best = comp; }
    }
    if (!best.length) return;
    const pts: { d: THREE.Vector3; w: number }[] = best.flatMap((id) => { const g = REGION_GEO[id]!; return [g.anchor, ...g.spots].map((p) => ({ d: dirOf(p[0], p[1]), w: g.area / (g.spots.length + 1) })); });
    const c = pts.reduce((v, p) => v.addScaledVector(p.d, p.w), new THREE.Vector3()).normalize();
    const { east, north } = frameAt(c);
    // Azimuthal equidistant plane around the heartland.
    const flat = pts.map(({ d, w }) => { const r = Math.acos(THREE.MathUtils.clamp(d.dot(c), -1, 1)); const x = d.dot(east); const y = d.dot(north); const l = Math.hypot(x, y) || 1; return { x: (x / l) * r, y: (y / l) * r, w }; });
    const W = flat.reduce((a, p) => a + p.w, 0);
    let xx = 0; let yy = 0; let xy = 0;
    for (const p of flat) { xx += p.w * p.x * p.x; yy += p.w * p.y * p.y; xy += p.w * p.x * p.y; }
    const angle = THREE.MathUtils.clamp(0.5 * Math.atan2(2 * xy, xx - yy), -0.95, 0.95);
    const ca = Math.cos(angle); const sa = Math.sin(angle);
    const uv = flat.map((p) => ({ u: p.x * ca + p.y * sa, v: -p.x * sa + p.y * ca, w: p.w })).sort((a, b) => a.u - b.u);
    // Weighted quadratic fit: the baseline bends with the land.
    let s0 = 0; let s1 = 0; let s2 = 0; let s3 = 0; let s4 = 0; let t0 = 0; let t1 = 0; let t2 = 0;
    for (const p of uv) { const u2 = p.u * p.u; s0 += p.w; s1 += p.w * p.u; s2 += p.w * u2; s3 += p.w * u2 * p.u; s4 += p.w * u2 * u2; t0 += p.w * p.v; t1 += p.w * p.u * p.v; t2 += p.w * u2 * p.v; }
    const m = new THREE.Matrix3().set(s4 + 1e-9, s3, s2, s3, s2 + 1e-9, s1, s2, s1, s0);
    const q = new THREE.Vector3(t2, t1, t0).applyMatrix3(m.clone().invert());
    let acc = 0; let lo = uv[0]!.u; let hi = uv[uv.length - 1]!.u;
    for (const p of uv) { const before = acc; acc += p.w; if (before < W * 0.03 && acc >= W * 0.03) lo = p.u; if (before < W * 0.97 && acc >= W * 0.97) hi = p.u; }
    const span = Math.max(0.09, hi - lo);
    const A = THREE.MathUtils.clamp(q.x, -0.55 / span, 0.55 / span);
    const thick = Math.sqrt(uv.reduce((a, p) => a + p.w * (p.v - (q.x * p.u * p.u + q.y * p.u + q.z)) ** 2, 0) / W);
    const text = FACTIONS[f].short.toUpperCase();
    const w = this.atlas.measure('title', text, 0.06);
    const size = THREE.MathUtils.clamp(Math.min((span * 0.92) / w, thick * 2.6 + 0.014), 0.026, 0.13);
    const track = THREE.MathUtils.clamp(0.06 + ((span * 0.8) / size - w) / text.length, 0.06, 0.55);
    const mid = (lo + hi) / 2;
    const vm = A * mid * mid + q.y * mid + q.z;
    const at = (d: number) => {
      const slope = 2 * A * mid + q.y;
      const u = mid + d / Math.sqrt(1 + slope * slope);
      const v = A === q.x ? A * u * u + q.y * u + q.z : vm + slope * (u - mid) + A * (u - mid) ** 2;
      const x = u * ca - v * sa; const y = u * sa + v * ca; const r = Math.hypot(x, y) || 1e-6;
      return c.clone().multiplyScalar(Math.cos(r)).addScaledVector(east, (Math.sin(r) * x) / r).addScaledVector(north, (Math.sin(r) * y) / r).normalize();
    };
    this.names.along('title', text, size, track, ACCENT[f].clone().lerp(PAPER, 0.35), 0.94, [1.02, 1.3, 90, 91], at);
  }

  /** Miniatures and their badges. */
  private tokens(s: GameState, viewer: FactionId) {
    const B = this.badges;
    const list: Placed[] = [];
    B.clear();
    this.plates = [];
    this.smoulder = [];
    const strikes = new Map<string, number>();
    for (const k of s.strikes) strikes.set(k.target, (strikes.get(k.target) ?? 0) + 1);
    for (const g of GEO.regions) {
      const r = s.regions[g.id]!;
      const color = r.owner ? FACTION_COLOR[r.owner] : GREY;
      const seen = sees(s, viewer, g.id);
      const dir = dirOf(g.anchor[0], g.anchor[1]);
      const lay = this.layout[g.id]!;
      const size = THREE.MathUtils.clamp(g.inner * KM * 0.24, 0.0056, 0.0098);
      const kinds = LAND_UNITS.filter((u) => r.army[u] > 0);
      if (seen || !r.owner) for (const u of kinds) {
        const n = u === 'titan' ? Math.min(2, r.army[u]) : Math.min(3, Math.ceil(r.army[u] / 3));
        const p = lay.units[LAND_UNITS.indexOf(u) % lay.units.length]!;
        for (let i = 0; i < n; i++) {
          const a = i * 2.1 + 0.6;
          const k = n > 1 ? size * (u === 'infantry' ? 0.75 : 1.15) * 57.3 : 0;
          list.push({ kind: u, at: [p[0] + Math.sin(a) * k, p[1] + (Math.cos(a) * k) / Math.max(0.3, Math.cos(p[0] / 57.3))], heading: -0.5 + g.index * 0.37, size, color });
        }
      }
      let k = 0;
      for (const b of BUILDING_LIST) if (r.buildings[b] && (seen || b === 'fort' || b === 'factory')) list.push({ kind: b, at: lay.buildings[k++ % lay.buildings.length]!, heading: 0.5 + g.index, size: size * 0.95, color: r.owner ? color : new THREE.Color(0x9aa0a8) });

      const total = count(r.army);
      const capital = r.owner && s.factions[r.owner]!.capital === g.id;
      const light = color.r * 0.3 + color.g * 0.6 + color.b * 0.1 > 0.42;
      const on = light ? INK : PAPER;
      // From orbit: one number. Up close: the order of battle.
      if (r.owner || total) {
        const label = seen ? String(total) : '?';
        const farFade: [number, number, number, number] = r.owner ? FAR : [1.12, 1.26, 1.55, 1.8];
        const sign = this.marks && r.owner ? (`mark:${r.owner}` as const) : null;
        const w = 13 + label.length * 6 + (sign ? 15 : 0);
        B.box(dir, 0, -2, w + 3, 19, 6, INK, 0.8, { fade: farFade });
        B.box(dir, 0, -2, w, 16, 5, color, 1, { fade: farFade });
        B.text(dir, sign ? 7 : 0, -2, 14, label, on, 1, { fade: farFade });
        if (sign) B.icon(dir, -w / 2 + 11, -2, 13, sign, on, 1, { fade: farFade });
        if (capital) B.icon(dir, 0, 14, 13, 'star', GOLD, 1, { fade: farFade }, false, 1);
        const parts = seen ? kinds.map((u) => ({ icon: u as IconName, n: String(r.army[u]) })) : [];
        const wide = parts.map((p) => 21 + B.measure(p.n, 15));
        const tab = 12 + B.measure(label, 17) + (sign ? 19 : 0);
        const full = tab + (parts.length ? wide.reduce((a, b) => a + b, 0) + 8 : 0);
        const y = -15;
        const near = { fade: NEAR, lift: 1.001 };
        B.box(dir, 0, y, full + 4, 26, 7, INK, 0.62, near);
        B.box(dir, 0, y, full, 22, 5, INK, 0.86, near);
        B.box(dir, -full / 2 + tab / 2, y, tab, 22, 5, color, 1, near);
        B.text(dir, -full / 2 + tab / 2 + (sign ? 9 : 0), y, 17, label, on, 1, near);
        if (sign) B.icon(dir, -full / 2 + 13, y, 16, sign, on, 1, near);
        let x = -full / 2 + tab + 5;
        parts.forEach((p, i) => { B.icon(dir, x + 8, y, 14, p.icon, PAPER, 0.92, near); B.text(dir, x + 17 + B.measure(p.n, 15) / 2, y, 15, p.n, PAPER, 1, near); x += wide[i]!; });
        if (capital) B.icon(dir, -full / 2 - 11, y, 16, 'star', GOLD, 1, near, false, 1);
        this.plates.push({ dir, pick: { region: g.id }, w: full + 6, far: r.owner ? w + 6 : 0, y });
      }
      const flags: { icon: IconName; c: THREE.Color; pulse?: boolean }[] = [];
      if (strikes.has(g.id)) flags.push({ icon: 'nuke', c: HOT, pulse: true });
      if (r.radiation) flags.push({ icon: 'nuke', c: GOLD });
      if (r.plague) flags.push({ icon: 'plague', c: SICK });
      if (r.owner && r.unrest >= 50) flags.push({ icon: 'flame', c: r.unrest >= 80 ? HOT : new THREE.Color(0xff9a4a), pulse: r.unrest >= 80 });
      flags.forEach((x, i) => { const px = (i - (flags.length - 1) / 2) * 24; B.box(dir, px, 24, 22, 22, 11, INK, 0.8, { fade: x.pulse ? ALWAYS : [-1, 0, 1.7, 1.95] }); B.icon(dir, px, 24, 15, x.icon, x.c, 1, { fade: x.pulse ? ALWAYS : [-1, 0, 1.7, 1.95] }, x.pulse); });

      if (r.radiation) this.smoulder.push({ dir, size: g.inner * KM * 0.9, kind: 'fallout' });
      if (r.plague) this.smoulder.push({ dir, size: g.inner * KM * 0.9, kind: 'toxic' });
      if (r.ruin > 38 || r.unrest > 74) { const c = g.cities[0]; const d = c ? dirOf(c[1], c[2]) : dir; this.smoulder.push({ dir: d, size: 0.008, kind: 'smoke' }); if (r.unrest > 74 || r.ruin > 62) this.smoulder.push({ dir: d, size: 0.0055, kind: 'fire' }); }
    }
    for (const g of GEO.seas) {
      const fleets = Object.entries(s.seas[g.id]!.fleets).filter(([, v]) => count(v!.ships) > 0) as [FactionId, NonNullable<(typeof s.seas)[string]['fleets'][FactionId]>][];
      const dir = dirOf(g.anchor[0], g.anchor[1]);
      let spot = 0;
      fleets.forEach(([f, v], row) => {
        const color = FACTION_COLOR[f];
        const kinds = SEA_UNITS.filter((u) => v.ships[u] > 0);
        const shy = !countsSubs(s, viewer, f);
        for (const u of kinds) for (let i = 0; i < (shy && u === 'submarine' ? 1 : Math.min(2, Math.ceil(v.ships[u] / 2))); i++) list.push({ kind: u, at: spotOf(g as unknown as RegionGeo, spot++), heading: 0.9 + g.index * 0.7 + row, size: 0.0105, color, sea: true });
        const parts = kinds.map((u) => ({ icon: u as IconName, n: shy && u === 'submarine' ? '?' : String(v.ships[u]) }));
        const wide = parts.map((p) => 22 + B.measure(p.n, 14));
        const full = wide.reduce((a, b) => a + b, 0) + 8 + (this.marks ? 20 : 0);
        const y = -row * 24;
        const fade: [number, number, number, number] = [-1, 0, 2.1, 2.4];
        B.box(dir, 0, y, full + 3, 21, 10, INK, 0.8, { fade });
        B.outline(dir, 0, y, full + 3, 21, 10, 2, color, 1, { fade });
        this.plates.push({ dir, pick: { sea: g.id }, w: full + 4, far: full + 4, y });
        let x = -full / 2 + 4;
        if (this.marks) { B.icon(dir, x + 9, y, 15, `mark:${f}`, ACCENT[f], 1, { fade }); x += 20; }
        parts.forEach((p, i) => { B.icon(dir, x + 9, y, 14, p.icon, ACCENT[f], 1, { fade }); B.text(dir, x + 18 + B.measure(p.n, 14) / 2, y, 14, p.n, PAPER, 1, { fade }); x += wide[i]!; });
      });
    }
    B.commit();
    this.figures.sync(list);
  }

  // ---- the frame -------------------------------------------------------------------------------
  private get maxRatio() { const cap = { low: 1, medium: 1.25, high: 1.6, ultra: 2 }[this.quality]; return Math.min(window.devicePixelRatio || 1, cap); }
  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const raw = (now - this.last) / 1000;
    this.last = now;
    const dt = Math.min(0.05, raw);
    this.frames++;
    // Trade resolution for smoothness when the machine is struggling, and take it back when it is not.
    if (this.frames > 90) this.sharp.frame(raw * 1000, now);
    const w = innerWidth;
    const h = innerHeight;
    const pw = Math.max(2, Math.floor(w * this.sharp.ratio));
    const ph = Math.max(2, Math.floor(h * this.sharp.ratio));
    if (this.canvas.width !== pw || this.canvas.height !== ph) { this.r.setPixelRatio(1); this.r.setSize(pw, ph, false); }
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.post.resize(pw, ph);
    this.frameHook?.(dt);
    const rig = this.rig;
    rig.update(dt, w / h);

    // The sun rides with the camera, always over the player's left shoulder, so terrain never reads inside out.
    const up = dirOf(rig.lat, rig.lon);
    const fr = frameAt(up);
    const right = fr.east.clone().multiplyScalar(Math.cos(rig.heading)).addScaledVector(fr.north, -Math.sin(rig.heading));
    const fwd = fr.north.clone().multiplyScalar(Math.cos(rig.heading)).addScaledVector(fr.east, Math.sin(rig.heading));
    const k = 1 - Math.exp(-dt * 1.8);
    for (let i = 0; i < 3; i++) this.sunCoef[i]! += (SUN[this.mood][i]! - this.sunCoef[i]!) * k;
    this.globe.sun.copy(right).multiplyScalar(this.sunCoef[0]).addScaledVector(fwd, this.sunCoef[1]).addScaledVector(up, this.sunCoef[2]).normalize();

    this.label += (this.labelTarget - this.label) * (1 - Math.exp(-dt * 4));
    this.winter += (this.winterTarget - this.winter) * (1 - Math.exp(-dt * 0.7));
    this.danger += (this.dangerTarget - this.danger) * (1 - Math.exp(-dt * 2.4));
    this.naval += (this.navalTarget - this.naval) * (1 - Math.exp(-dt * 6));
    this.flash *= Math.exp(-dt * 1.9);
    const G = this.globe.uniforms;
    G.uCloudAmt!.value = THREE.MathUtils.smoothstep(rig.dist, 0.78, 1.7) * (this.mood === 'title' ? 1 : 0.85);
    G.uWinter!.value = this.winter;
    G.uNaval!.value = this.naval;
    const L = this.post.look;
    L.uWinter!.value = this.winter;
    L.uDanger!.value = this.danger;
    L.uFlash!.value = this.flash;
    L.uTime!.value += dt;
    for (const x of [this.names, this.badges]) x.uniforms.uZoom!.value = rig.dist;
    this.names.uniforms.uAlpha!.value = this.label;
    this.badges.uniforms.uAlpha!.value = this.label;
    this.badges.uniforms.uTime!.value += dt;
    (this.badges.uniforms.uRes!.value as THREE.Vector2).set(pw, ph);
    this.badges.uniforms.uScale!.value = this.sharp.ratio * this.badge;
    this.figures.uniforms.uGrow!.value = THREE.MathUtils.clamp(rig.dist / 0.52, 0.72, 1.75) * (1 - THREE.MathUtils.smoothstep(rig.dist, 1.05, 1.4)) * this.label;
    this.figures.group.visible = rig.dist < 1.45 || this.mood === 'title';
    this.cities.uniforms.uGrow!.value = 1 - THREE.MathUtils.smoothstep(rig.dist, 0.55, 0.9);
    this.cities.mesh.visible = rig.dist < 0.9;

    if ((this.smokeT += dt) > 0.13 && rig.dist < 1.7) {
      this.smokeT = 0;
      for (const x of this.smoulder) {
        if (x.dir.dot(rig.cam.position) < 1 || Math.random() > 0.55) continue;
        if (x.kind === 'smoke') this.fx.smoke(x.dir, x.size, 0.75);
        else if (x.kind === 'fire') this.fx.fire(x.dir, x.size);
        else this.fx.haze(x.dir, Math.min(0.05, x.size), x.kind === 'toxic' ? new THREE.Color(0.34, 0.6, 0.1) : new THREE.Color(0.55, 0.5, 0.12));
      }
    }
    this.figures.update(dt);
    this.fx.update(dt, rig.cam.position);
    this.globe.update(this.r, dt, rig.dist);
    this.r.setRenderTarget(this.post.scene);
    this.r.clear();
    this.r.render(this.scene, rig.cam);
    this.post.render(this.r);
  };

  // ---- hands ---------------------------------------------------------------------------------------
  private at(x: number, y: number): { pick: Pick | null; dir: THREE.Vector3 | null } {
    const dir = this.rig.pick((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2);
    const plate = this.plateAt(x, y);
    if (!dir) return { pick: plate, dir: null };
    if (plate) return { pick: plate, dir };
    const id = BY_INDEX[this.globe.idAt(dir)];
    return { pick: id ? (id in REGION_GEO ? { region: id } : { sea: id }) : null, dir };
  }
  /** A fingertip hides small islands, so a tap that lands in the water beside a place it could act on counts as a hit. */
  private nearly(x: number, y: number, pick: Pick | null): Pick | null {
    if (pick?.region || (pick?.sea && this.targets.has(pick.sea))) return pick;
    let best = pick;
    let d = 34;
    for (const id of this.targets.keys()) {
      const q = this.screen(id);
      const far = q.visible ? Math.hypot(q.x - x, q.y - y) : Infinity;
      if (far < d) { d = far; best = id in REGION_GEO ? { region: id } : { sea: id }; }
    }
    return best;
  }
  private plateAt(x: number, y: number): Pick | null {
    if (this.mood !== 'play') return null;
    const near = this.rig.dist < 1.19;
    const eye = this.rig.cam.position;
    const k = this.badge;
    const v = new THREE.Vector3();
    let best: Pick | null = null;
    let d = Infinity;
    for (const p of this.plates) {
      if (p.dir.dot(eye) < 1.02) continue;
      const half = (near ? p.w : p.far) / 2;
      v.copy(p.dir).multiplyScalar(1.001).project(this.rig.cam);
      const dx = Math.abs((v.x * 0.5 + 0.5) * innerWidth - x) / k;
      const dy = Math.abs((0.5 - v.y * 0.5) * innerHeight - (near || p.pick.sea ? p.y : -2) * k - y) / k;
      if (half && dx <= half && dy <= 13 && dx + dy < d) { d = dx + dy; best = p.pick; }
    }
    return best;
  }
  private input() {
    const c = this.canvas;
    const touches = new Map<number, { x: number; y: number }>();
    let start: { x: number; y: number; t: number } | null = null;
    let moved = false;
    let pinch = 0;
    let turn = 0;
    let lastTap = { t: 0, x: 0, y: 0 };
    c.style.touchAction = 'none';
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      if (!this.interactive) return;
      this.on.activity?.();
      c.setPointerCapture(e.pointerId);
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 1) { start = { x: e.clientX, y: e.clientY, t: performance.now() }; moved = false; this.rig.dragging = true; this.rig.vel.set(0, 0); }
      else { moved = true; const [a, b] = [...touches.values()]; pinch = Math.hypot(a!.x - b!.x, a!.y - b!.y); turn = Math.atan2(b!.y - a!.y, b!.x - a!.x); }
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.interactive) return;
      const p = touches.get(e.pointerId);
      if (!p) { this.hover(e.clientX, e.clientY); return; }
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {
        const [a, b] = [...touches.values()];
        const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        const r = Math.atan2(b!.y - a!.y, b!.x - a!.x);
        if (pinch > 0) this.rig.zoom(pinch / d, null);
        let dr = r - turn;
        if (dr > Math.PI) dr -= Math.PI * 2;
        if (dr < -Math.PI) dr += Math.PI * 2;
        if (Math.abs(dr) < 0.4) this.rig.rotate(-dr);
        pinch = d;
        turn = r;
        this.rig.drag(dx / 2, dy / 2, innerHeight);
        return;
      }
      if (!moved && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < (e.pointerType === 'mouse' ? 5 : 12)) return; // fingers are never quite still
      moved = true;
      if (e.buttons & 4 || (e.buttons & 1 && e.altKey)) this.rig.rotate(dx * 0.006);
      else this.rig.drag(dx, dy, innerHeight);
      c.style.cursor = 'grabbing';
    });
    const end = (e: PointerEvent) => {
      if (!touches.has(e.pointerId)) return;
      touches.delete(e.pointerId);
      if (touches.size) return;
      this.rig.dragging = false;
      c.style.cursor = '';
      if (moved || !start || !this.interactive || e.type === 'pointercancel') return;
      if (e.pointerType === 'mouse' && e.button === 1) return; // the middle button only turns the view
      const { pick, dir } = this.at(e.clientX, e.clientY);
      if (e.button === 2 || (e.ctrlKey && e.pointerType === 'mouse')) { this.on.context?.(pick); return; } // Control-click is a right-click on a Mac
      const now = performance.now();
      const twice = now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30;
      if (twice && dir) { this.rig.zoom(0.55, [Math.asin(dir.y) * 57.2958, Math.atan2(dir.x, dir.z) * 57.2958]); lastTap.t = 0; return; }
      lastTap = { t: now, x: e.clientX, y: e.clientY };
      this.on.select?.(e.pointerType === 'mouse' ? pick : this.nearly(e.clientX, e.clientY, pick), e.clientX, e.clientY);
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => { if (this.hovered) { this.hovered = null; this.flags(); this.on.hover?.(null, 0, 0); } });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (!this.interactive) return;
      this.on.activity?.();
      const unit = e.deltaMode === 1 ? 16 : 1;
      const { dir } = this.at(e.clientX, e.clientY);
      const under: LatLon | null = dir ? [Math.asin(dir.y) * 57.2958, Math.atan2(dir.x, dir.z) * 57.2958] : null;
      this.rig.zoom(Math.exp(THREE.MathUtils.clamp(e.deltaY * unit, -90, 90) * (e.ctrlKey ? 0.011 : 0.0021)), under);
    }, { passive: false });
  }
  private hover(x: number, y: number) {
    const { pick } = this.at(x, y);
    const a = pick?.region ?? pick?.sea;
    const b = this.hovered?.region ?? this.hovered?.sea;
    if (a !== b) { this.hovered = pick; this.flags(); this.canvas.style.cursor = a ? 'pointer' : ''; }
    this.on.hover?.(pick, x, y);
  }
  get frameCount() { return this.frames; }
  get pixelRatio() { return this.sharp.ratio; }
  dispose() { cancelAnimationFrame(this.raf); this.globe.dispose(); this.r.dispose(); }
}
