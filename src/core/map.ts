import world from '../generated/world.json';
import { REGION_LIST, THEATERS, type TheaterId } from '../content/regions';
/** The static strategic graph, derived once from generated geodata. */
interface W { regions: { id: string; index: number; links: Record<string, unknown>; ports: Record<string, unknown>; anchor: number[] }[]; seas: { id: string; index: number; links: Record<string, unknown>; anchor: number[] }[]; straits: { a: string; b: string; name: string }[]; canals: { region: string; a: string; b: string; name: string }[] }
const w = world as unknown as W;
export type LinkKind = 'land' | 'strait';
export const LINKS: Record<string, { to: string; kind: LinkKind; name?: string }[]> = {};
export const PORTS: Record<string, string[]> = {};
export const COASTS: Record<string, string[]> = {};
export const SEA_LINKS: Record<string, { to: string; canal?: string }[]> = {};
export const REGION_IDS = REGION_LIST.map((r) => r.id);
export const SEA_IDS = w.seas.map((s) => s.id);
export const INDEX_OF: Record<string, number> = {};
export const BY_INDEX: Record<number, string> = {};
for (const r of w.regions) { LINKS[r.id] = Object.keys(r.links).map((to) => ({ to, kind: 'land' as const })); PORTS[r.id] = Object.keys(r.ports); INDEX_OF[r.id] = r.index; BY_INDEX[r.index] = r.id; }
for (const s of w.straits) for (const [a, b] of [[s.a, s.b], [s.b, s.a]] as const) if (!LINKS[a]!.some((l) => l.to === b)) LINKS[a]!.push({ to: b, kind: 'strait', name: s.name });
for (const s of w.seas) { SEA_LINKS[s.id] = Object.keys(s.links).map((to) => ({ to })); INDEX_OF[s.id] = s.index; BY_INDEX[s.index] = s.id; COASTS[s.id] = []; }
for (const c of w.canals) { SEA_LINKS[c.a]!.push({ to: c.b, canal: c.region }); SEA_LINKS[c.b]!.push({ to: c.a, canal: c.region }); }
for (const r of w.regions) for (const p of PORTS[r.id]!) COASTS[p]!.push(r.id);
export const CANALS = w.canals;
export const isSea = (id: string) => id in SEA_LINKS;
export const THEATER_REGIONS = Object.fromEntries((Object.keys(THEATERS) as TheaterId[]).map((t) => [t, REGION_LIST.filter((r) => r.theater === t).map((r) => r.id)])) as Record<TheaterId, string[]>;
export const linkKind = (a: string, b: string) => LINKS[a]?.find((l) => l.to === b)?.kind ?? null;
/** Regions within n steps by land, strait or shared sea: the reach of aircraft. */
const reachCache = new Map<string, string[]>();
export function within(from: string, n: number): string[] {
  const key = `${from}:${n}`, hit = reachCache.get(key); if (hit) return hit; const seen = new Map<string, number>([[from, 0]]); let edge = [from];
  for (let d = 1; d <= n; d++) { const next: string[] = []; for (const a of edge) { const ns = isSea(a) ? [...COASTS[a]!, ...SEA_LINKS[a]!.filter((l) => !l.canal).map((l) => l.to)] : [...LINKS[a]!.map((l) => l.to), ...PORTS[a]!]; for (const b of ns) if (!seen.has(b)) { seen.set(b, d); next.push(b); } } edge = next; }
  const out = [...seen.keys()].filter((id) => id !== from && !isSea(id)); reachCache.set(key, out); return out;
}
