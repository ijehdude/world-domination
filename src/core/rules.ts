import { FACTIONS } from '../content/factions';
import { REGION, TERRAIN, THEATERS, type TheaterId } from '../content/regions';
import { TECH, TECHS } from '../content/techs';
import { BUILDINGS, LAND_UNITS, MISSILES, SEA_UNITS, UNITS } from '../content/units';
import { COASTS, LINKS, PORTS, REGION_IDS, SEA_LINKS, THEATER_REGIONS, within } from './map';
import type { BuildingType, Difficulty, FactionId, FactionState, Fleet, GameState, MissileType, Pact, RegionState, Stack, UnitType } from './types';

export const stack = (p: Partial<Stack> = {}): Stack => ({ infantry: 0, armor: 0, air: 0, titan: 0, ...p });
export const fleet = (p: Partial<Fleet> = {}): Fleet => ({ warship: 0, submarine: 0, carrier: 0, ...p });
export const count = (o: Partial<Record<string, number>>): number => Object.values(o).reduce<number>((a, b) => a + (b ?? 0), 0);
export const ground = (s: Partial<Stack>) => (s.infantry ?? 0) + (s.armor ?? 0) + (s.titan ?? 0);
export const fac = (s: GameState, f: FactionId): FactionState => s.factions[f]!;
export const has = (s: GameState, f: FactionId | null, t: string) => !!f && (s.factions[f]?.techs.includes(t) ?? false);
export const key = (a: FactionId, b: FactionId) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export const pact = (s: GameState, a: FactionId, b: FactionId): Pact => s.pacts[key(a, b)]!;
export const atWar = (s: GameState, a: FactionId | null, b: FactionId | null) => !!a && !!b && a !== b && (s.pacts[key(a, b)]?.war ?? 0) > 0;
export const allied = (s: GameState, a: FactionId | null, b: FactionId | null) => !!a && !!b && (a === b || (s.pacts[key(a, b)]?.ally ?? false));
/** Turns left on a truce. While one holds, neither side may go to war with the other by any road, including somebody else's war. */
export const truceLeft = (s: GameState, a: FactionId, b: FactionId) => Math.max(0, (s.pacts[key(a, b)]?.truce ?? 0) - s.turn);
export const living = (s: GameState) => s.order.filter((f) => fac(s, f).alive);
export const rivals = (s: GameState, f: FactionId) => living(s).filter((x) => x !== f);
export const enemies = (s: GameState, f: FactionId) => rivals(s, f).filter((x) => atWar(s, f, x));
export const regionsOf = (s: GameState, f: FactionId) => REGION_IDS.filter((id) => s.regions[id]!.owner === f);
export const readyOf = (r: RegionState): Stack => stack(Object.fromEntries(LAND_UNITS.map((u) => [u, Math.max(0, r.army[u] - r.spent[u])])));
export const lvl = (r: RegionState, b: BuildingType) => r.buildings[b] ?? 0;
export const shipsAt = (s: GameState, sea: string, f: FactionId): Fleet => s.seas[sea]!.fleets[f]?.ships ?? fleet();
export const defconOf = (t: number) => (t >= 80 ? 1 : t >= 60 ? 2 : t >= 40 ? 3 : t >= 20 ? 4 : 5);
export const defcon = (s: GameState) => defconOf(s.tension);
export const dateOf = (turn: number) => { const m = turn - 1; return { month: m % 12, year: 2061 + Math.floor(m / 12) }; };
export const effect = (s: GameState, id: string, f?: FactionId) => s.effects.some((e) => e.id === id && e.until >= s.turn && (f === undefined || e.target === null || e.target === f));
export const DIFFICULTY: Record<Difficulty, { name: string; ai: number; you: number; wit: number; blurb: string }> = {
  recruit: { name: 'Recruit', ai: 0.8, you: 1.15, wit: 0.55, blurb: 'Rivals are poorer and make mistakes. Learn the ropes.' }, officer: { name: 'Officer', ai: 1, you: 1, wit: 0.8, blurb: 'A fair fight. The way it was meant to be played.' },
  general: { name: 'General', ai: 1.2, you: 1, wit: 0.95, blurb: 'Rivals earn 20% more and rarely blunder.' }, warlord: { name: 'Warlord', ai: 1.42, you: 1, wit: 1, blurb: 'Rivals earn 42% more and make none. You asked.' },
};

// ---- costs ---------------------------------------------------------------------
/** What the depots hold. Anything beyond it is lost when the turn ends. */
export const STORAGE = { oil: 150, rares: 80 } as const;
/** Turns that a cancelled alliance or non-aggression pact stays in force. Striking sooner is a betrayal. */
export const NOTICE = 2;
export function unitCost(f: FactionId, u: UnitType): { funds: number; rares: number } { let c = UNITS[u].cost; if (f === 'atlantic' && u !== 'infantry' && u !== 'titan') c *= 0.85; if (f === 'accord' && u === 'infantry') c *= 0.7; return { funds: Math.round(c), rares: UNITS[u].rares }; }
export function buildCost(f: FactionId, b: BuildingType, level = 0): { funds: number; rares: number } { let c = BUILDINGS[b].cost * (1 + level * 0.4); if (f === 'mandate' && b === 'factory') c *= 0.75; if (f === 'concord' && b === 'fort') c *= 0.5; if (f === 'league' && b === 'mine') c *= 0.5; if (f === 'directorate' && b === 'silo') c *= 0.7; return { funds: Math.round(c), rares: BUILDINGS[b].rares }; }
export function missileCost(s: GameState, f: FactionId, m: MissileType): { funds: number; rares: number } { let c = MISSILES[m].cost; if (f === 'directorate') c *= 0.7; if (effect(s, 'testban') && (m === 'nuke' || m === 'thermo')) c *= 2; return { funds: Math.round(c), rares: MISSILES[m].rares }; }
export const SAT_COST = { recon: { funds: 120, rares: 4 }, aegis: { funds: 180, rares: 8 }, lance: { funds: 250, rares: 12 } } as const;
export const OLYMPUS_COST = { funds: 280, rares: 10 }, OLYMPUS_TECHS = 16, OLYMPUS_TURNS = 4, OLYMPUS_COUNTDOWN = 5;
export function annexCost(s: GameState, f: FactionId, id: string): { influence: number; funds: number } { const r = REGION[id]!, st = s.regions[id]!; let c = 11 + r.industry * 7 + r.oil * 3 + r.rares * 2 + fac(s, f).annexed * 3; if (st.lean === f) c *= 0.6; else if (st.lean) c *= 1.15; if (f === 'mandate') c *= 0.75; return { influence: Math.round(c), funds: Math.round(c * 7.5) }; }
export const recruitCap = (s: GameState, id: string) => 2 + REGION[id]!.industry + (s.factions[s.regions[id]!.owner!]?.capital === id ? 3 : 0) - s.regions[id]!.raised;
export const canRaise = (s: GameState, id: string) => { const r = s.regions[id]!; return !!r.owner && r.unrest < 50 && r.radiation === 0; };

// ---- economy -------------------------------------------------------------------
export interface Line { label: string; value: number }
export interface Books { funds: Line[]; oil: Line[]; rares: Line[]; science: Line[]; influence: Line[]; net: { funds: number; oil: number; rares: number; science: number; influence: number } }
export const health = (r: RegionState) => (1 - r.unrest / 125) * (1 - r.ruin / 180) * (r.radiation > 0 ? 0.3 : 1) * (r.plague > 0 ? 0.65 : 1) * (1 - Math.min(0.6, (r.dead / Math.max(1, REGION[r.id]!.pop)) * 0.7));
export function yieldOf(s: GameState, id: string) {
  const r = s.regions[id]!, g = REGION[id]!, f = r.owner, h = health(r), t = (x: string) => has(s, f, x); const fund = g.industry * 5 * (1 + (t('automation') ? 0.1 : 0) + (t('fusion') ? 0.1 : 0)), fact = lvl(r, 'factory') * 7 * (f === 'mandate' ? 1.4 : 1) * (t('megafactories') ? 1.6 : 1);
  const oil = g.oil ? g.oil + (t('drilling') ? 1 : 0) + lvl(r, 'rig') * 2 : 0, rares = g.rares ? (g.rares + (t('refining') ? 1 : 0) + lvl(r, 'mine')) * (f === 'league' ? 1.5 : 1) : 0;
  return { funds: (fund + fact) * h, oil: oil * Math.min(1, h + 0.2), rares: rares * 0.5 * Math.min(1, h + 0.2), science: (g.industry * 0.4 + lvl(r, 'lab') * 4) * h, influence: lvl(r, 'media') * 1 };
}
export const theatersHeld = (s: GameState, f: FactionId) => (Object.keys(THEATERS) as TheaterId[]).filter((t) => THEATER_REGIONS[t].every((id) => s.regions[id]!.owner === f));
export const armyOf = (s: GameState, f: FactionId) => { const n: Record<UnitType, number> = { infantry: 0, armor: 0, air: 0, titan: 0, warship: 0, submarine: 0, carrier: 0 }; for (const id of regionsOf(s, f)) for (const u of LAND_UNITS) n[u] += s.regions[id]!.army[u]; for (const sea of Object.values(s.seas)) { const x = sea.fleets[f]; if (x) for (const u of SEA_UNITS) n[u] += x.ships[u]; } return n; };
export const tradeValue = (s: GameState, a: FactionId, b: FactionId) => Math.round((4 + 0.22 * (regionsOf(s, a).length + regionsOf(s, b).length)) * (effect(s, 'openmarkets') ? 1.5 : 1));
export function books(s: GameState, f: FactionId): Books {
  const F = fac(s, f), mine = regionsOf(s, f), sum = { funds: 0, oil: 0, rares: 0, science: 0, influence: 0 }; for (const id of mine) { const y = yieldOf(s, id); for (const k of Object.keys(sum) as (keyof typeof sum)[]) sum[k] += y[k]; }
  const D = DIFFICULTY[s.difficulty], m = F.human ? D.you : D.ai, funds: Line[] = [{ label: 'Regions', value: sum.funds }, { label: 'Capital', value: F.capital && s.regions[F.capital]?.owner === f ? 20 : 0 }];
  for (const t of theatersHeld(s, f)) funds.push({ label: `Control of ${THEATERS[t].name}`, value: THEATERS[t].bonus });
  let trade = 0, partners = 0, allies = 0; for (const x of rivals(s, f)) { const p = pact(s, f, x); if (p.trade && !p.war) { trade += tradeValue(s, f, x) * (f === 'syndicate' ? 2 : 1); partners++; } if (p.ally) allies++; } if (trade) funds.push({ label: 'Trade pacts', value: trade });
  if (m !== 1) funds.push({ label: 'Difficulty', value: funds.reduce((a, l) => a + l.value, 0) * (m - 1) }); const gross = funds.reduce((a, l) => a + l.value, 0);
  if (s.winter > 0) funds.push({ label: 'Nuclear winter', value: (-gross * s.winter) / 130 }); if (effect(s, 'sanctions', f) && s.effects.some((e) => e.id === 'sanctions' && e.target === f && e.until >= s.turn)) funds.push({ label: 'Sanctions', value: -gross * 0.2 }); if (effect(s, 'climate')) funds.push({ label: 'Climate Accord levy', value: -gross * 0.1 });
  const a = armyOf(s, f); let keep = 0, fuel = 0; for (const u of [...LAND_UNITS, ...SEA_UNITS]) { keep += a[u] * (u === 'air' && has(s, f, 'swarms') ? 0 : UNITS[u].upkeep); fuel += a[u] * UNITS[u].oil; } if (has(s, f, 'fusion')) fuel *= 0.5; funds.push({ label: 'Armed forces', value: -keep });
  const oil: Line[] = [{ label: 'Oil fields', value: sum.oil }, { label: 'Synthetic fuel', value: 5 }, { label: 'Fuel for engines', value: -fuel }], rares: Line[] = [{ label: 'Deposits', value: sum.rares }];
  const science: Line[] = [{ label: 'Universities', value: 5 }, { label: 'Regions and labs', value: sum.science }]; if (f === 'accord') science.push({ label: 'Brain Gain', value: (5 + sum.science) * 0.25 }); if (m !== 1) science.push({ label: 'Difficulty', value: science.reduce((x, l) => x + l.value, 0) * (m - 1) * 0.6 });
  const influence: Line[] = [{ label: 'Government', value: 3 }]; if (sum.influence) influence.push({ label: 'Media centres', value: sum.influence }); if (has(s, f, 'mass_media')) influence.push({ label: 'Mass Media', value: 2 }); if (partners) influence.push({ label: 'Trade pacts', value: partners * 0.5 }); if (allies) influence.push({ label: 'Alliances', value: allies }); if (f === 'concord') influence.push({ label: 'The Machinery', value: influence.reduce((x, l) => x + l.value, 0) * 0.5 });
  const tot = (l: Line[]) => Math.round(l.reduce((x, y) => x + y.value, 0) * 10) / 10; return { funds, oil, rares, science, influence, net: { funds: Math.round(tot(funds)), oil: tot(oil), rares: tot(rares), science: tot(science), influence: tot(influence) } };
}
export const ordersPerTurn = (s: GameState, f: FactionId) => Math.max(1, 3 + (has(s, f, 'general_staff') ? 1 : 0) + (has(s, f, 'network') ? 1 : 0) + (theatersHeld(s, f).length ? 1 : 0) + (regionsOf(s, f).length >= 24 ? 1 : 0) - fac(s, f).stunned);
export const agentsOf = (s: GameState, f: FactionId) => 1 + (has(s, f, 'tradecraft') ? 1 : 0) + (has(s, f, 'panopticon') ? 1 : 0);
export const dry = (s: GameState, f: FactionId) => fac(s, f).oil <= 0 && books(s, f).net.oil < 0;

// ---- research ------------------------------------------------------------------
export const techCost = (s: GameState, f: FactionId, id: string) => Math.round(TECH[id]!.cost * (1 - 0.06 * Math.min(4, rivals(s, f).filter((x) => has(s, x, id)).length)));
export const canResearch = (s: GameState, f: FactionId, id: string) => { const t = TECH[id]!; return !has(s, f, id) && (t.tier === 1 || TECHS.some((x) => x.branch === t.branch && x.tier === t.tier - 1 && has(s, f, x.id))) && (!t.also || has(s, f, t.also)); };

// ---- sight and movement ----------------------------------------------------------
/** Submarines are heard but not counted, unless they are yours, a satellite is watching, or you have someone inside. */
export const countsSubs = (s: GameState, f: FactionId, owner: FactionId) => f === owner || fac(s, f).sats.recon || has(s, f, 'panopticon') || (fac(s, f).intel[owner] ?? 0) >= s.turn || allied(s, f, owner);
export function sees(s: GameState, f: FactionId, id: string): boolean {
  const F = fac(s, f); if (F.sats.recon || has(s, f, 'panopticon')) return true; const o = s.regions[id]!.owner; if (o === f || (o && allied(s, f, o)) || (o && (F.intel[o] ?? 0) >= s.turn)) return true;
  return LINKS[id]!.some((l) => s.regions[l.to]!.owner === f) || PORTS[id]!.some((p) => count(shipsAt(s, p, f)) > 0);
}
/** A sea is open unless somebody you are at war with has ships there. */
export const seaOpen = (s: GameState, f: FactionId, sea: string) => !Object.entries(s.seas[sea]!.fleets).some(([x, v]) => atWar(s, f, x as FactionId) && count(v!.ships) > 0);
export const seaHeld = (s: GameState, f: FactionId, sea: string) => { const x = shipsAt(s, sea, f); return x.warship + x.carrier > 0 && seaOpen(s, f, sea); };
export const canalOpen = (s: GameState, f: FactionId, region: string) => { const o = s.regions[region]!.owner; return !o || !atWar(s, f, o); };
export const seaSteps = (s: GameState, f: FactionId, sea: string) => SEA_LINKS[sea]!.filter((l) => !l.canal || canalOpen(s, f, l.canal)).map((l) => l.to);
export function sailRange(s: GameState, f: FactionId, from: string): string[] { const n = f === 'atlantic' ? 3 : 2, seen = new Map([[from, 0]]); let edge = [from]; for (let d = 1; d <= n; d++) { const next: string[] = []; for (const a of edge) { if (a !== from && !seaOpen(s, f, a)) continue; for (const b of seaSteps(s, f, a)) if (!seen.has(b)) { seen.set(b, d); next.push(b); } } edge = next; } return [...seen.keys()].filter((x) => x !== from); }
/** Everywhere units in a region may redeploy to this turn: friendly ground joined by land, strait or open water. */
export function connected(s: GameState, f: FactionId, from: string): Set<string> {
  const seen = new Set([from]), seas = new Set<string>(), q = [from]; const mine = (id: string) => s.regions[id]!.owner === f;
  while (q.length) { const a = q.pop()!; for (const l of LINKS[a]!) if (mine(l.to) && !seen.has(l.to)) { seen.add(l.to); q.push(l.to); } const wave = PORTS[a]!.filter((p) => !seas.has(p) && seaOpen(s, f, p)); while (wave.length) { const p = wave.pop()!; if (seas.has(p)) continue; seas.add(p); for (const c of COASTS[p]!) if (mine(c) && !seen.has(c)) { seen.add(c); q.push(c); } for (const n of seaSteps(s, f, p)) if (!seas.has(n) && seaOpen(s, f, n)) wave.push(n); } }
  seen.delete(from); return seen;
}
export type Via = 'land' | 'strait' | 'sea';
/** How region a could assault region b: overland, across a strait, or over seas we hold. */
export function route(s: GameState, f: FactionId, a: string, b: string): { via: Via; sea?: string; name?: string } | null {
  const l = LINKS[a]!.find((x) => x.to === b); if (l) return { via: l.kind, name: l.name }; for (const p of PORTS[a]!) if (seaHeld(s, f, p)) { if (PORTS[b]!.includes(p)) return { via: 'sea', sea: p }; for (const q of seaSteps(s, f, p)) if (seaHeld(s, f, q) && PORTS[b]!.includes(q)) return { via: 'sea', sea: q }; } return null;
}
/** Every hostile region that troops in `from` could attack this turn. */
export function targetsFrom(s: GameState, f: FactionId, from: string): string[] {
  const near = new Set(LINKS[from]!.map((l) => l.to));
  for (const p of PORTS[from]!) if (seaHeld(s, f, p)) for (const q of [p, ...seaSteps(s, f, p).filter((x) => seaHeld(s, f, x))]) for (const c of COASTS[q]!) near.add(c);
  return [...near].filter((x) => x !== from && s.regions[x]!.owner !== f && hostile(s, f, x) && route(s, f, from, x));
}
export const sourcesFor = (s: GameState, f: FactionId, target: string) => regionsOf(s, f).filter((id) => id !== target).map((id) => ({ id, r: route(s, f, id, target) })).filter((x): x is { id: string; r: NonNullable<ReturnType<typeof route>> } => !!x.r);
export const airRange = (s: GameState, f: FactionId) => 2 + (has(s, f, 'stealth') ? 1 : 0);
export const airFor = (s: GameState, f: FactionId, target: string) => regionsOf(s, f).filter((id) => readyOf(s.regions[id]!).air > 0 && within(id, airRange(s, f)).includes(target));
/** Seas from which our guns can reach a region's coast. */
export const guns = (s: GameState, f: FactionId, id: string) => PORTS[id]!.filter((p) => count(shipsAt(s, p, f)) > 0);
export const hostile = (s: GameState, f: FactionId, id: string) => { const o = s.regions[id]!.owner; return o === null || atWar(s, f, o); };
export const silos = (s: GameState, f: FactionId) => { let n = 0; for (const id of regionsOf(s, f)) n += lvl(s.regions[id]!, 'silo'); if (has(s, f, 'slbm')) n += armyOf(s, f).submarine; return n; };
export const spaceport = (s: GameState, f: FactionId) => regionsOf(s, f).find((id) => lvl(s.regions[id]!, 'spaceport') > 0) ?? null;
export function interceptChance(s: GameState, target: string, m: MissileType, by: FactionId): number { const o = s.regions[target]!.owner; let miss = 1; const grid = has(s, o, 'interceptors'), p = 0.3 + (grid ? 0.2 : 0); for (let i = 0; i < lvl(s.regions[target]!, 'flak'); i++) miss *= 1 - p; if (grid && o) for (const l of LINKS[target]!) if (s.regions[l.to]!.owner === o) for (let i = 0; i < lvl(s.regions[l.to]!, 'flak'); i++) miss *= 1 - p * 0.5; if (o && fac(s, o).sats.aegis) miss *= 0.8; void by; const c = 1 - miss; return Math.min(0.92, m === 'thermo' ? c * 0.75 : m === 'cruise' ? c * 1.1 : c); }

// ---- power and progress ------------------------------------------------------------
export const strength = (s: GameState, f: FactionId) => { const a = armyOf(s, f); let n = 0; for (const u of [...LAND_UNITS, ...SEA_UNITS]) n += a[u] * (UNITS[u].atk + UNITS[u].def + UNITS[u].hp / 5); return n + (fac(s, f).arsenal.nuke * 22 + fac(s, f).arsenal.thermo * 40); };
export const score = (s: GameState, f: FactionId) => Math.round(regionsOf(s, f).reduce((a, id) => a + 6 + REGION[id]!.industry * 4, 0) + strength(s, f) * 0.35 + fac(s, f).techs.length * 9 + fac(s, f).olympus * 40);
/** How many regions win the game. In a race against a deadline, only the player has the lower bar. */
export const conquestGoal = (s: GameState, f: FactionId = s.player) => (f === s.player ? Math.ceil(REGION_IDS.length * s.options.conquest) : worldGoal(s));
/** The bar everybody else is held to. Rivals also judge the player by it, or a low goal would make the player look like a tyrant on turn four. */
export const worldGoal = (s: GameState) => Math.ceil(REGION_IDS.length * (s.flags.deadline ? Math.max(0.5, s.options.conquest) : s.options.conquest));
const WORLD_OUTPUT = REGION_IDS.reduce((a, id) => a + REGION[id]!.oil + REGION[id]!.rares, 0);
export const resourceShare = (s: GameState, f: FactionId) => regionsOf(s, f).reduce((a, id) => a + REGION[id]!.oil + REGION[id]!.rares, 0) / WORLD_OUTPUT;
export const HEGEMONY_SHARE = 0.5, HEGEMONY_TURNS = 5;
export const terrainOf = (id: string) => TERRAIN[REGION[id]!.terrain];
export const factionName = (f: FactionId | null) => (f ? FACTIONS[f].short : 'Independent');
export const regionName = (id: string) => REGION[id]?.name ?? id;

// ---- construction --------------------------------------------------------------
export const slots = (id: string) => 3 + REGION[id]!.industry;
export const usedSlots = (r: RegionState) => count(r.buildings);
export const effectOn = (s: GameState, id: string, f: FactionId) => s.effects.some((e) => e.id === id && e.target === f && e.until >= s.turn);
/** Annexations already made this turn, and how many are allowed. */
export const annexedNow = (s: GameState, f: FactionId) => { const k = s.flags[`annex:${f}`] ?? 0; return Math.floor(k / 10) === s.turn ? k % 10 : 0; };
export const annexLimit = (s: GameState, f: FactionId) => (s.flags.spree && f === s.player ? 2 : 1);
/** Regions a power may annex: neutral, and touching its ground or a shared sea it has a port on. */
export const touches = (s: GameState, f: FactionId, id: string) => LINKS[id]!.some((l) => s.regions[l.to]!.owner === f) || PORTS[id]!.some((p) => count(shipsAt(s, p, f)) > 0 || COASTS[p]!.some((c) => s.regions[c]!.owner === f));
export const nukesAllowed = (s: GameState, m: MissileType) => (s.options.nukes || m === 'cruise') && defcon(s) <= MISSILES[m].defcon;
