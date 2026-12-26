import { REGION } from '../content/regions';
import { LAND_UNITS, SEA_UNITS, UNITS } from '../content/units';
import { atWar, dry, guns, has, lvl, readyOf, route, shipsAt, stack, terrainOf, type Via } from './rules';
import { rand, type Rng } from './rng';
import type { AttackPlan, BattleReport, BattleRound, FactionId, Fleet, GameState, Stack, Tactic, UnitType } from './types';

export interface Mod { label: string; value: number }
export interface Side { units: Partial<Record<UnitType, number>>; power: Partial<Record<UnitType, number>>; mods: Mod[]; mult: number; flat: number; militia: number; antiAir: number }
export interface Setup { a: Side; d: Side; retreat: number; via: Via; taken: number }
const K = 0.5, ORDER: UnitType[] = ['infantry', 'submarine', 'warship', 'armor', 'titan', 'carrier', 'air'];
export const TACTICS: Record<Tactic, { name: string; blurb: string; atk: number; retreat: number; taken: number }> = {
  probe: { name: 'Probe', blurb: 'Falls back early. Few losses, less force.', atk: -0.1, retreat: 0.62, taken: 0.85 }, assault: { name: 'Assault', blurb: 'Presses hard and withdraws if broken.', atk: 0, retreat: 0.3, taken: 1 }, allout: { name: 'All-out', blurb: '+15% attack. Nobody comes home without a flag.', atk: 0.15, retreat: 0, taken: 1.12 },
};
const total = (m: Mod[]) => Math.max(0.2, 1 + m.reduce((a, x) => a + x.value, 0));

function landPower(s: GameState, f: FactionId | null, attack: boolean, region: string): Partial<Record<UnitType, number>> {
  const T = terrainOf(region), g = f && dry(s, f) ? 0.6 : 1, k = attack ? 'atk' : 'def', air = has(s, f, 'jet_age') ? 1.25 : 1; const p: Partial<Record<UnitType, number>> = {};
  p.infantry = UNITS.infantry[k] * (has(s, f, 'powered_infantry') ? 1.3 : 1); p.armor = UNITS.armor[k] * T.armor * g * (attack && has(s, f, 'blitz') ? 1.1 : 1); p.air = UNITS.air[k] * air * g; p.titan = UNITS.titan[k] * g; return p;
}
/** Everything that decides a ground battle, before the dice. */
export function setupBattle(s: GameState, by: FactionId, plan: AttackPlan): Setup {
  const R = s.regions[plan.target]!, G = REGION[plan.target]!, T = terrainOf(plan.target), own = R.owner, units = stack(); let via: Via = 'land', worst = -1;
  for (const x of plan.from) { for (const u of LAND_UNITS) if (u !== 'air') units[u] += x.units[u] ?? 0; const r = route(s, by, x.region, plan.target); const w = r ? { land: 0, strait: 1, sea: 2 }[r.via] : 0; if (w > worst && r) { worst = w; via = r.via; } }
  units.air = plan.air.reduce((a, x) => a + x.n, 0); const A: Mod[] = [], D: Mod[] = [], tac = TACTICS[plan.tactic];
  if (tac.atk) A.push({ label: `${tac.name} tactics`, value: tac.atk }); if (has(s, by, 'combined_arms') && units.infantry && units.armor + units.titan) A.push({ label: 'Combined Arms', value: 0.15 }); if (has(s, by, 'network')) A.push({ label: 'Networked Command', value: 0.1 }); if (has(s, by, 'swarms')) A.push({ label: 'Autonomous Swarms', value: 0.2 });
  if (plan.from.length > 1) A.push({ label: 'Attack from several sides', value: Math.min(0.15, 0.05 * (plan.from.length - 1) + 0.03) }); if (dry(s, by)) A.push({ label: 'Out of fuel', value: -0.1 });
  let flat = 0; const mar = has(s, by, 'marines'); for (const sea of guns(s, by, plan.target)) { const f = shipsAt(s, sea, by); flat += (f.warship * 1.6 + f.carrier * 4) * (mar ? 2 : 1); }
  if (T.defense) D.push({ label: `${T.name}`, value: units.titan && !units.infantry && !units.armor ? T.defense * 0.4 : T.defense }); const fort = lvl(R, 'fort'); if (fort) D.push({ label: `Fortress level ${fort}`, value: fort * (own === 'concord' ? 0.45 : 0.3) });
  if (via === 'strait') D.push({ label: 'Attacking across a strait', value: 0.15 }); if (via === 'sea' && !mar) D.push({ label: 'Amphibious landing', value: 0.3 });
  if (s.flags.siege && own === s.player) D.push({ label: 'Nowhere left to go', value: 0.5 });
  if (own === 'directorate' && (R.home === 'directorate' || G.terrain === 'arctic')) D.push({ label: 'General Winter', value: 0.45 }); if (own === 'front' && (G.terrain === 'jungle' || G.terrain === 'mountains')) D.push({ label: 'Guerrilla Heart', value: 0.3 });
  if (has(s, own, 'network')) D.push({ label: 'Networked Command', value: 0.1 }); if (has(s, own, 'swarms')) D.push({ label: 'Autonomous Swarms', value: 0.2 }); if (R.unrest > 50 && own) D.push({ label: 'Unrest behind the lines', value: -0.15 }); if (R.radiation) D.push({ label: 'Fallout', value: -0.1 });
  const local = own === null || R.home === own ? 1 : 0.25; let support = 0; if (own) for (const sea of guns(s, own, plan.target)) if (atWar(s, own, by)) { const f = shipsAt(s, sea, own); support += f.warship * 1 + f.carrier * 2.5; }
  return { a: { units, power: landPower(s, by, true, plan.target), mods: A, mult: total(A), flat, militia: 0, antiAir: 0 }, d: { units: { ...R.army }, power: landPower(s, own, false, plan.target), mods: D, mult: total(D), flat: support, militia: G.industry * local, antiAir: (lvl(R, 'flak') * 3.2 + R.army.air * 1.4) * (has(s, by, 'stealth') ? 0.5 : has(s, by, 'jet_age') ? 0.75 : 1) }, retreat: tac.retreat, via, taken: tac.taken };
}
export function setupNaval(s: GameState, by: FactionId, on: FactionId, a: Fleet, d: Fleet): Setup {
  const p = (f: FactionId, k: 'atk' | 'def') => { const g = dry(s, f) ? 0.65 : 1; return Object.fromEntries(SEA_UNITS.map((u) => [u, UNITS[u][k] * g])) as Partial<Record<UnitType, number>>; }, m = (f: FactionId): Mod[] => [...(has(s, f, 'swarms') ? [{ label: 'Autonomous Swarms', value: 0.2 }] : []), ...(has(s, f, 'slbm') ? [{ label: 'Silent running', value: 0.1 }] : [])];
  const A = m(by), D = m(on); return { a: { units: { ...a }, power: p(by, 'atk'), mods: A, mult: total(A), flat: a.submarine * 1.5, militia: 0, antiAir: 0 }, d: { units: { ...d }, power: p(on, 'def'), mods: D, mult: total(D), flat: d.submarine * 1.5, militia: 0, antiAir: 0 }, retreat: 0.3, via: 'sea', taken: 1 };
}
interface Pool { hp: Partial<Record<UnitType, number>>; militia: number }
const mk = (x: Side): Pool => ({ hp: Object.fromEntries(ORDER.map((u) => [u, (x.units[u] ?? 0) * UNITS[u].hp])), militia: x.militia * 5 });
const left = (p: Pool, air = true) => ORDER.reduce((a, u) => a + (u === 'air' && !air ? 0 : p.hp[u] ?? 0), 0);
const force = (x: Side, p: Pool) => ORDER.reduce((a, u) => a + ((p.hp[u] ?? 0) / UNITS[u].hp) * (x.power[u] ?? 0), 0) * x.mult + (p.militia / 5) * 1.5 * Math.sqrt(x.mult);
function hurt(p: Pool, dmg: number, skipAir: boolean) { const m = Math.min(p.militia, dmg * 0.6); p.militia -= m; dmg -= m; for (const u of ORDER) { if (dmg <= 0) return; if (skipAir && u === 'air') continue; const h = p.hp[u] ?? 0, d = Math.min(h, dmg); p.hp[u] = h - d; dmg -= d; } }
export function fight(rng: Rng, S: Setup): BattleReport {
  const A = mk(S.a), D = mk(S.d), a0 = left(A, false) || 1, d0 = left(D) + D.militia || 1, rounds: BattleRound[] = []; let retreated = false;
  // Weather, nerve and a good or bad colonel: one roll each for the whole battle. Without it the per-round dice average out and every forecast is 0% or 100%.
  const fa = 0.78 + 0.44 * rand(rng), fd = 0.78 + 0.44 * rand(rng);
  for (let r = 0; r < 12; r++) {
    const pa = (force(S.a, A) + S.a.flat * (r < 3 ? 1 : 0.5)) * K * fa * (0.72 + 0.56 * rand(rng)), pd = (force(S.d, D) + S.d.flat) * K * fd * (0.72 + 0.56 * rand(rng)) * S.taken; hurt(D, pa, false); hurt(A, pd, true); if ((A.hp.air ?? 0) > 0 && S.d.antiAir) A.hp.air = Math.max(0, A.hp.air! - S.d.antiAir * (0.5 + rand(rng)));
    const a = left(A, false) / a0, d = (left(D) + D.militia) / d0; rounds.push({ a, d }); if (d <= 0.001 || a <= 0.001) break; if (a < S.retreat && a < d + 0.15) { retreated = true; break; }
  }
  const win = left(D) + D.militia <= 0.001 && left(A, false) > 0.001; if (!win) retreated = retreated || left(A, false) > 0.001; const lost = (x: Side, p: Pool) => { const o: Partial<Record<UnitType, number>> = {}; for (const u of ORDER) { const n = x.units[u] ?? 0; if (!n) continue; const q = (p.hp[u] ?? 0) / UNITS[u].hp, keep = Math.floor(q + 1e-6), f = q - keep; const k = Math.min(n, keep + (f > 0.02 && rand(rng) < Math.sqrt(f) ? 1 : 0)); if (n - k) o[u] = n - k; } return o; };
  const lostA = lost(S.a, A), lostD = win ? Object.fromEntries(Object.entries(S.d.units).filter(([, n]) => n)) : lost(S.d, D); // a beaten garrison is gone; a winner always has somebody left to raise the flag
  if (win && LAND_UNITS.some((u) => S.a.units[u])) { const g = (['infantry', 'armor', 'titan'] as const).filter((u) => S.a.units[u]); if (g.every((u) => (lostA[u] ?? 0) >= (S.a.units[u] ?? 0))) { const u = g[g.length - 1]!; lostA[u] = (lostA[u] ?? 1) - 1; } }
  return { win, rounds, attackers: { ...S.a.units }, defenders: { ...S.d.units }, lostA, lostD, retreated: !win && retreated };
}
export interface Forecast { win: number; lossA: number; lossD: number; costA: number; costD: number }
export function forecast(S: Setup, seed = 7, n = 140): Forecast { const r: Rng = { rng: seed }; let w = 0, la = 0, ld = 0, ca = 0, cd = 0; for (let i = 0; i < n; i++) { const b = fight(r, S); if (b.win) w++; for (const u of ORDER) { la += b.lostA[u] ?? 0; ld += b.lostD[u] ?? 0; ca += (b.lostA[u] ?? 0) * UNITS[u].cost; cd += (b.lostD[u] ?? 0) * UNITS[u].cost; } } return { win: w / n, lossA: la / n, lossD: ld / n, costA: ca / n, costD: cd / n }; }
/** Every ready unit that could join an attack, leaving one infantry (or one of anything) behind to hold each region. */
export function availableFor(s: GameState, by: FactionId, target: string, from: string[], air: string[]): AttackPlan {
  const F = from.map((region) => { const r = s.regions[region]!, q = readyOf(r), units: Partial<Stack> = { infantry: q.infantry, armor: q.armor, titan: q.titan }; const stay = r.army.infantry + r.army.armor + r.army.titan - q.infantry - q.armor - q.titan; if (stay < 1) { if (units.infantry) units.infantry--; else if (units.armor) units.armor--; else if (units.titan) units.titan--; } return { region, units }; }).filter((x) => (x.units.infantry ?? 0) + (x.units.armor ?? 0) + (x.units.titan ?? 0) > 0); void by;
  return { target, from: F, air: air.map((region) => ({ region, n: readyOf(s.regions[region]!).air })).filter((x) => x.n > 0), tactic: 'assault' };
}
