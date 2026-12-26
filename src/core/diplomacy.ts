import { FACTIONS } from '../content/factions';
import { LINKS } from './map';
import { allied, atWar, worldGoal, enemies, fac, has, HEGEMONY_TURNS, living, pact, regionsOf, rivals, score, strength, type Line } from './rules';
import type { FactionId, GameState, ProposalKind } from './types';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** History between nations that predates the player. */
const CHEMISTRY: Partial<Record<string, { value: number; label: string }>> = {
  'atlantic|directorate': { value: -7, label: 'A century of mutual suspicion' },
  'atlantic|concord': { value: 12, label: 'Old friends' },
  'accord|mandate': { value: -12, label: 'A border drawn by a third party' },
  'atlantic|front': { value: -3, label: 'You know what you did' },
  'concord|league': { value: -8, label: 'Several museums' },
  'front|league': { value: 10, label: 'Solidarity' },
  'directorate|mandate': { value: 6, label: 'A friendship of convenience' },
  'accord|syndicate': { value: 5, label: 'A great many cousins' },
  'front|syndicate': { value: -8, label: 'Irreconcilable economics' },
  'concord|directorate': { value: -6, label: 'Gas bill dispute' },
};

export function remember(s: GameState, who: FactionId, about: FactionId, key: string, label: string, value: number, cap = 40) {
  if (who === about || !fac(s, who).alive) return;
  const list = (fac(s, who).memory[about] ??= []);
  const m = list.find((x) => x.key === key);
  if (m) {
    m.value = clamp(m.value + value, -cap, cap);
    m.label = label;
  } else list.push({ key, label, value: clamp(value, -cap, cap) });
}

export function fadeMemories(s: GameState, who: FactionId) {
  const M = fac(s, who).memory;
  for (const k of Object.keys(M) as FactionId[]) {
    M[k] = M[k]!.map((m) => ({ ...m, value: Math.sign(m.value) * Math.max(0, Math.abs(m.value) * 0.965 - 0.25) })).filter((m) => Math.abs(m.value) >= 1);
  }
}

export const borders = (s: GameState, a: FactionId, b: FactionId) =>
  regionsOf(s, a).reduce((n, id) => n + (LINKS[id]!.some((l) => s.regions[l.to]!.owner === b) ? 1 : 0), 0);

/** How close a power is to ending the game, from 0 to 1. Rivals act on this. */
export function menace(s: GameState, f: FactionId): number {
  const F = fac(s, f);
  const conquest = regionsOf(s, f).length / worldGoal(s);
  const olympus = F.doomsday ? 1 : (F.olympus * 0.27 + (F.olympusDue ? 0.3 : 0));
  const hegemony = F.hegemony ? 0.6 + (0.4 * F.hegemony) / HEGEMONY_TURNS : 0;
  return clamp(Math.max(conquest * conquest, olympus, hegemony), 0, 1);
}

/** What `of` thinks about `about`, item by item. */
export function opinionLines(s: GameState, of: FactionId, about: FactionId): Line[] {
  const out: Line[] = [];
  const add = (label: string, value: number) => {
    if (Math.abs(value) >= 0.5) out.push({ label, value: Math.round(value) });
  };
  const p = pact(s, of, about);
  const me = FACTIONS[of].ai;
  const chem = CHEMISTRY[of < about ? `${of}|${about}` : `${about}|${of}`];
  if (chem) add(chem.label, chem.value);
  if (p.war) add('At war', -45);
  if (p.ally) add('Alliance', 25);
  if (p.trade) add('Trade pact', 10);
  if (p.nap >= s.turn && !p.ally) add('Non-aggression pact', 6);
  const foes = enemies(s, of);
  const shared = foes.filter((x) => atWar(s, about, x)).length;
  if (shared) add('Common enemy', Math.min(24, shared * 12));
  const friendly = foes.filter((x) => x !== about && allied(s, about, x)).length;
  if (friendly) add('Allied with our enemy', -15 * friendly);
  if (!p.ally) add('Shared border', -Math.min(12, borders(s, of, about) * (1 + me.expansion * 1.2)));
  const all = living(s);
  const share = score(s, about) / Math.max(1, all.reduce((a, x) => a + score(s, x), 0));
  const fair = 1 / Math.max(2, all.length);
  if (share > fair * 1.6 && !p.ally) add('Too powerful', -clamp((share / fair - 1.6) * 16, 0, 28));
  const bad = fac(s, about).stats.betrayals;
  if (bad) add('Breaks their word', -Math.min(36, bad * 11));
  if (s.firstStrike === about) add('Used the bomb first', -22);
  const m = menace(s, about);
  if (m > 0.55) add('Close to ruling the world', -(m - 0.55) * 90);
  for (const x of fac(s, of).memory[about] ?? []) add(x.label, x.value);
  return out;
}
export const opinion = (s: GameState, of: FactionId, about: FactionId) => clamp(opinionLines(s, of, about).reduce((a, l) => a + l.value, 0), -100, 100);
export const mood = (v: number) => (v >= 45 ? 'Devoted' : v >= 20 ? 'Friendly' : v >= -10 ? 'Neutral' : v >= -40 ? 'Wary' : 'Hostile');

/** How a war is going for `a`: positive when winning. */
export function warScore(s: GameState, a: FactionId, b: FactionId): number {
  const took = (x: FactionId, y: FactionId) => regionsOf(s, x).filter((id) => s.regions[id]!.home === y || s.flags[`from:${id}:${y}`]).length;
  const ratio = strength(s, a) / Math.max(1, strength(s, b));
  return clamp((took(a, b) - took(b, a)) * 9 + Math.log2(clamp(ratio, 0.1, 10)) * 14, -100, 100);
}

export interface Terms {
  against?: FactionId;
  amount?: number;
  cede?: string[];
}
export interface Verdict {
  lines: Line[];
  score: number;
  yes: boolean;
}

/** Would `to` accept this proposal from `from`? Deterministic, so the interface can show the reasoning before the player asks. */
export function weigh(s: GameState, to: FactionId, from: FactionId, kind: ProposalKind, terms: Terms = {}): Verdict {
  const lines: Line[] = [];
  const add = (label: string, value: number) => {
    if (Math.abs(value) >= 0.5) lines.push({ label, value: Math.round(value) });
  };
  const me = FACTIONS[to].ai;
  const like = opinion(s, to, from);
  const ratio = strength(s, from) / Math.max(1, strength(s, to));
  const power = Math.log2(clamp(ratio, 0.2, 5));
  const wars = enemies(s, to).filter((x) => x !== from).length;
  const m = menace(s, from);

  if (kind === 'trade') {
    add('Commerce is good for everyone', 6 + me.economy * 8);
    add(like >= 0 ? 'They like you' : 'They dislike you', like * 0.6);
    if (m > 0.5) add('Would only make you stronger', -m * 30);
  } else if (kind === 'nap') {
    add('Values stability', me.diplomacy * 12 - 4);
    add(like >= 0 ? 'They like you' : 'They dislike you', like * 0.6);
    if (wars) add('Busy fighting elsewhere', Math.min(20, wars * 9));
    if (power > 0.2) add('You are stronger', power * 10);
    if (power < -0.4 && borders(s, to, from)) add('You look like an easy target', power * 10 * (0.4 + me.aggression));
    if (m > 0.5) add('You must be stopped', -m * 45);
  } else if (kind === 'alliance') {
    add('Alliances are a serious matter', -38);
    add(like >= 0 ? 'They like you' : 'They dislike you', like * 0.85);
    add(me.diplomacy >= 0.5 ? 'Believes in alliances' : 'Prefers to stand alone', (me.diplomacy - 0.5) * 24);
    if (enemies(s, to).some((x) => atWar(s, from, x))) add('Common enemy', 18);
    if (wars && power > 0) add('Needs a strong friend', 10);
    const have = rivals(s, to).filter((x) => allied(s, to, x)).length;
    if (have) add('Already has allies', -22 * have);
    if (rivals(s, to).some((x) => allied(s, to, x) && atWar(s, from, x))) add('You are at war with their ally', -60);
    if (m > 0.45) add('You are too close to winning', -m * 60);
  } else if (kind === 'peace') {
    const w = warScore(s, to, from);
    add(w >= 0 ? 'They are winning' : 'They are losing', -w * 0.7);
    add('Weary of war', fac(s, to).exhaustion * 0.8);
    add('Appetite for war', -me.aggression * 20);
    if (wars) add('Fighting on several fronts', Math.min(24, wars * 9));
    const age = s.turn - pact(s, to, from).war;
    if (age < 4) add('The war has barely started', -(4 - age) * 7);
    if (m > 0.6) add('You must be stopped', -m * 35);
    if (terms.amount) add('Reparations', clamp(terms.amount * 0.22, -60, 60));
    if (terms.cede?.length) add('Territory offered', terms.cede.length * 24);
  } else if (kind === 'demand') {
    const amount = terms.amount ?? 50;
    add('Has some pride', -20 - me.aggression * 14);
    add(power >= 0 ? 'You are stronger' : 'You are weaker', power * 26);
    if (borders(s, to, from) === 0) add('You are far away', -12);
    if (wars) add('Cannot afford another war', wars * 8);
    add('The price', -amount * 0.12);
    add(like >= 0 ? 'They like you' : 'They dislike you', like * 0.15);
    if (fac(s, to).funds < amount) add('Cannot pay', -100);
  } else if (kind === 'joinwar') {
    const foe = terms.against!;
    add('War is expensive', -26 + me.aggression * 14);
    add(like >= 0 ? 'They like you' : 'They dislike you', like * 0.5);
    const hate = opinion(s, to, foe);
    add(hate <= 0 ? 'Dislikes the target' : 'Likes the target', -hate * 0.45);
    if (allied(s, to, from)) add('Honours the alliance', 24);
    if (allied(s, to, foe) || pact(s, to, foe).nap >= s.turn) add('Bound by treaty to the target', -60);
    const odds = Math.log2(clamp((strength(s, to) + strength(s, from)) / Math.max(1, strength(s, foe)), 0.25, 4));
    add(odds >= 0 ? 'The odds look good' : 'The odds look bad', odds * 9);
    if (wars) add('Already at war', -wars * 13);
    if (menace(s, foe) > 0.5) add('The target must be stopped', menace(s, foe) * 40);
    if (terms.amount) add('Your generosity', Math.min(40, terms.amount * 0.2));
  }
  const total = lines.reduce((a, l) => a + l.value, 0);
  return { lines, score: total, yes: total > 0 };
}

/** Covert odds, itemised. */
export function covertLines(s: GameState, by: FactionId, on: FactionId, base: number): Line[] {
  const out: Line[] = [{ label: 'Difficulty', value: base }];
  if (has(s, by, 'tradecraft')) out.push({ label: 'Tradecraft', value: 0.08 });
  if (has(s, by, 'cyber')) out.push({ label: 'Cyber Warfare', value: 0.18 });
  if ((fac(s, by).intel[on] ?? 0) >= s.turn) out.push({ label: 'Agent in place', value: 0.1 });
  if (by === 'directorate') out.push({ label: 'Thirty years of practice', value: 0.06 });
  if (has(s, on, 'counterintel')) out.push({ label: 'Counter-Intelligence', value: -0.22 });
  if (on === 'directorate') out.push({ label: 'She already knows', value: -0.08 });
  return out;
}
export const covertChance = (s: GameState, by: FactionId, on: FactionId, base: number) => clamp(covertLines(s, by, on, base).reduce((a, l) => a + l.value, 0), 0.05, 0.95);
