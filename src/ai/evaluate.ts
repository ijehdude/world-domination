import { FACTIONS } from '../content/factions';
import { REGION, THEATERS } from '../content/regions';
import { LAND_UNITS, UNITS } from '../content/units';
import { opinion } from '../core/diplomacy';
import { COASTS, LINKS, PORTS, SEA_IDS, THEATER_REGIONS } from '../core/map';
import { allied, atWar, count, fac, hostile, lvl, regionsOf, seaHeld, shipsAt, terrainOf } from '../core/rules';
import type { FactionId, GameState, Stack } from '../core/types';

/** Rough fighting value of a stack. */
export const power = (a: Partial<Stack>, side: 'atk' | 'def') => LAND_UNITS.reduce((n, u) => n + (a[u] ?? 0) * UNITS[u][side] * Math.sqrt(UNITS[u].hp / 10), 0);
export const fleetPower = (s: GameState, sea: string, f: FactionId) => { const x = shipsAt(s, sea, f); return x.warship * 5.5 + x.submarine * 5 + x.carrier * 12; };

/** What a region is worth to a power, in roughly "funds a year". */
export function worth(s: GameState, f: FactionId, id: string): number {
  const g = REGION[id]!;
  const r = s.regions[id]!;
  const F = fac(s, f);
  let v = 8 + g.industry * 8 + g.oil * (F.oil < 20 ? 6 : 3) + g.rares * (F.rares < 10 ? 6 : 4) + count(r.buildings) * 3;
  if (r.home === f) v += 26;
  if (r.owner && fac(s, r.owner).capital === id) v += 30;
  if (r.owner && lvl(r, 'silo') + lvl(r, 'spaceport') > 0) v += 18;
  if (r.owner && r.owner !== f && lvl(r, 'spaceport') && fac(s, r.owner).olympusAt === id) v += 60;
  const ids = THEATER_REGIONS[g.theater];
  const mine = ids.filter((x) => s.regions[x]!.owner === f).length / ids.length;
  v += mine * mine * THEATERS[g.theater].bonus * 0.9;
  v += LINKS[id]!.filter((l) => s.regions[l.to]!.owner === f).length * 2.5;
  if (r.radiation) v *= 0.2;
  else if (r.ruin > 50) v *= 0.75;
  return v;
}

/** Force that could fall on one of our regions soon, weighted by how likely its owner is to use it. */
export function threat(s: GameState, f: FactionId, id: string): number {
  let t = 0;
  const from = (o: FactionId | null, army: Stack) => {
    if (!o || o === f || allied(s, f, o)) return 0;
    const w = atWar(s, f, o) ? 1 : s.pacts[f < o ? `${f}|${o}` : `${o}|${f}`]!.nap >= s.turn ? 0.1 : opinion(s, o, f) < -25 ? 0.45 : 0.22;
    return power(army, 'atk') * w;
  };
  for (const l of LINKS[id]!) t += from(s.regions[l.to]!.owner, s.regions[l.to]!.army);
  for (const p of PORTS[id]!) for (const x of Object.keys(s.seas[p]!.fleets) as FactionId[]) if (atWar(s, f, x) && seaHeld(s, x, p)) t += 7 + Math.max(0, ...COASTS[p]!.filter((c) => s.regions[c]!.owner === x).map((c) => power(s.regions[c]!.army, 'atk') * 0.5));
  return t;
}
export const defence = (s: GameState, id: string) => (power(s.regions[id]!.army, 'def') + REGION[id]!.industry * 0.8) * (1 + terrainOf(id).defense + lvl(s.regions[id]!, 'fort') * 0.3);

/** How much of a region's army may leave without inviting trouble. Infantry stays behind first. */
export function spare(s: GameState, f: FactionId, id: string, ready: Stack): Stack {
  const r = s.regions[id]!;
  const need = threat(s, f, id) * 0.55 + (fac(s, f).capital === id ? 6 : 0) + (r.unrest > 45 && r.home !== f ? 5 : 0);
  const hold = { infantry: 0, armor: 0, air: 0, titan: 0 };
  const total = r.army.infantry + r.army.armor + r.army.titan;
  let kept = 0;
  let cover = REGION[id]!.industry * 0.8 + lvl(r, 'fort') * 3;
  while (kept < 1 || cover < need) {
    if (kept >= total) break;
    const u = hold.infantry < r.army.infantry ? 'infantry' : hold.armor < r.army.armor ? 'armor' : 'titan';
    hold[u]++;
    kept++;
    cover += UNITS[u].def * Math.sqrt(UNITS[u].hp / 10) * (1 + terrainOf(id).defense);
  }
  const free = (u: 'infantry' | 'armor' | 'titan') => Math.max(0, Math.min(ready[u], r.army[u] - hold[u]));
  return { infantry: free('infantry'), armor: free('armor'), titan: free('titan'), air: ready.air };
}

/** Prizes on a sea's shores that we could only reach by ship. */
export function seaPrize(s: GameState, f: FactionId, sea: string): number {
  let v = 0;
  for (const c of COASTS[sea]!) {
    if (s.regions[c]!.owner === f || !hostile(s, f, c)) continue;
    if (LINKS[c]!.some((l) => s.regions[l.to]!.owner === f)) continue;
    v = Math.max(v, worth(s, f, c) - defence(s, c) * 1.4);
  }
  return v;
}
export const mySeas = (s: GameState, f: FactionId) => SEA_IDS.filter((x) => count(shipsAt(s, x, f)) > 0);
export const frontier = (s: GameState, f: FactionId) => regionsOf(s, f).filter((id) => LINKS[id]!.some((l) => { const o = s.regions[l.to]!.owner; return o !== f && !(o && allied(s, f, o)); }) || threat(s, f, id) > 0);
export const temper = (f: FactionId) => FACTIONS[f].ai;

export interface Objective {
  target: string;
  /** Our region the blow will be struck from. */
  stage: string;
}
/** The main effort: the best prize for its price that touches our ground, and where to mass for it. */
export function objective(s: GameState, f: FactionId): Objective | null {
  let best: (Objective & { v: number }) | null = null;
  for (const id of regionsOf(s, f)) for (const l of LINKS[id]!) {
    if (!hostile(s, f, l.to) || s.regions[l.to]!.radiation > 2) continue;
    const here = power(s.regions[id]!.army, 'atk');
    const v = (worth(s, f, l.to) * (s.regions[l.to]!.owner ? 1.3 : 1) + here * 0.6) / (8 + defence(s, l.to) * (l.kind === 'strait' ? 1.15 : 1));
    if (!best || v > best.v) best = { target: l.to, stage: id, v };
  }
  return best;
}
