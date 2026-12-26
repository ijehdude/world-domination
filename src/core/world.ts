import { CHANCELLOR_FROM, COUNCIL_EVERY, RESOLUTIONS } from '../content/council';
import { EVENTS } from '../content/events';
import { FACTIONS } from '../content/factions';
import { REGION } from '../content/regions';
import { fadeMemories, menace, opinion, remember } from './diplomacy';
import { addTension, addWinter, afterLoss, checkOver, decimate, finish, learn, log, makePeace, strikeLands, tallyVictories, type Out } from './effects';
import { LINKS, REGION_IDS } from './map';
import { agentsOf, atWar, books, effect, enemies, fac, fleet, ground, has, living, lvl, OLYMPUS_COUNTDOWN, ordersPerTurn, pact, regionName, regionsOf, rivals, score, stack, STORAGE, techCost } from './rules';
import { chance, range, weighted } from './rng';
import { snapshot } from './setup';
import type { CouncilSession, FactionId, GameState } from './types';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** A power's month begins: its missiles land, its money arrives, its people rest. */
export function beginTurn(s: GameState, f: FactionId, out: Out) {
  const F = fac(s, f);
  const mine = s.strikes.filter((k) => k.by === f);
  s.strikes = s.strikes.filter((k) => k.by !== f);
  for (const k of mine) {
    strikeLands(s, k, out);
    if (s.outcome) return;
  }
  if (!F.alive) return;

  const { net } = books(s, f);
  F.funds += net.funds;
  F.stats.earned += Math.max(0, net.funds);
  if (F.funds < 0) desert(s, f, out);
  F.oil = clamp(F.oil + net.oil, 0, STORAGE.oil);
  F.rares = Math.min(STORAGE.rares, Math.round((F.rares + net.rares) * 10) / 10);
  F.influence = Math.min(200, Math.round((F.influence + net.influence) * 10) / 10);
  F.progress += net.science;
  if (F.research && F.progress >= techCost(s, f, F.research)) {
    F.progress -= techCost(s, f, F.research);
    learn(s, f, F.research, out);
  }

  F.orders = ordersPerTurn(s, f);
  F.stunned = 0;
  F.launched = 0;
  F.busy = F.busy.filter((t) => t > s.turn);
  F.agents = agentsOf(s, f) - F.busy.length;
  for (const id of regionsOf(s, f)) {
    s.regions[id]!.spent = stack();
    s.regions[id]!.raised = 0;
  }
  for (const sea of Object.values(s.seas)) if (sea.fleets[f]) sea.fleets[f]!.spent = fleet();
  fadeMemories(s, f);
  F.exhaustion = clamp(F.exhaustion + (enemies(s, f).length ? 0.6 : -2.5), 0, 100);

  if (F.olympusDue && F.olympusDue <= s.turn) {
    F.olympus++;
    F.olympusDue = 0;
    out.push({ e: 'olympus', by: f, stage: F.olympus, started: false });
    log(s, `${FACTIONS[f].short} completed stage ${F.olympus} of Project OLYMPUS.`, F.human ? 'good' : 'alert', F.olympusAt ?? undefined, f);
    addTension(s, 3, out);
    if (F.olympus >= 3) {
      F.doomsday = s.turn + OLYMPUS_COUNTDOWN;
      out.push({ e: 'warning', kind: 'olympus', by: f, left: OLYMPUS_COUNTDOWN });
    }
  } else if (F.doomsday) {
    if (F.doomsday <= s.turn) return finish(s, { kind: 'olympus', winner: f, turn: s.turn }, out);
    out.push({ e: 'warning', kind: 'olympus', by: f, left: F.doomsday - s.turn });
  }
}

/** Payday came and went. The dearest units walk first. */
function desert(s: GameState, f: FactionId, out: Out) {
  const F = fac(s, f);
  let gone = 0;
  const homes = regionsOf(s, f);
  while (F.funds < 0 && gone < 8) {
    const id = homes.filter((x) => ground(s.regions[x]!.army) + s.regions[x]!.army.air > 1).sort((a, b) => ground(s.regions[b]!.army) - ground(s.regions[a]!.army))[0];
    if (!id) break;
    const r = s.regions[id]!;
    const u = (['titan', 'air', 'armor', 'infantry'] as const).find((x) => r.army[x] > 0)!;
    r.army[u]--;
    F.funds += { titan: 70, air: 30, armor: 22, infantry: 10 }[u];
    gone++;
  }
  F.funds = Math.max(0, F.funds);
  if (gone) {
    out.push({ e: 'note', text: `${FACTIONS[f].short} cannot make payroll. ${gone} unit${gone === 1 ? '' : 's'} deserted.`, tone: F.human ? 'bad' : 'neutral' });
    log(s, `${FACTIONS[f].short} cannot make payroll. ${gone} units deserted.`, F.human ? 'bad' : 'neutral', undefined, f);
  }
}

/** Change in unrest next turn, itemised for the region panel. */
export function unrestLines(s: GameState, id: string): { label: string; value: number }[] {
  const r = s.regions[id]!;
  const f = r.owner;
  if (!f) return [];
  const out: { label: string; value: number }[] = [];
  const native = r.home === f;
  out.push({ label: native ? 'Loyal population' : 'Getting used to it', value: native ? -5 : -2.5 });
  const police = Math.min(4, r.army.infantry) * 1.4 + Math.min(2, r.army.armor + r.army.titan) * 0.5;
  if (police) out.push({ label: 'Garrison', value: -police });
  else if (!native) out.push({ label: 'No garrison', value: 3 });
  if (lvl(r, 'media')) out.push({ label: 'Media Centre', value: -4 });
  if (has(s, f, 'mass_media')) out.push({ label: 'Mass Media', value: -2 });
  if (r.lean === f && !native) out.push({ label: 'Natural sympathy', value: -2 });
  if (has(s, f, 'panopticon') && !native) out.push({ label: 'Panopticon', value: -4 });
  if (fac(s, f).exhaustion > 35) out.push({ label: 'War weariness', value: (fac(s, f).exhaustion - 35) / 12 });
  if (s.winter > 15) out.push({ label: 'Nuclear winter', value: s.winter / 16 });
  if (r.plague) out.push({ label: 'Plague', value: 5 });
  if (f === 'league') {
    const relief = out.filter((l) => l.value < 0).reduce((a, l) => a + l.value, 0);
    out.push({ label: 'Cradle of Nations', value: relief });
  }
  return out;
}

function regionsPhase(s: GameState, out: Out) {
  const spread: string[] = [];
  for (const id of REGION_IDS) {
    const r = s.regions[id]!;
    if (r.radiation) {
      r.radiation--;
      if (ground(r.army) + r.army.air > 1) decimate(s, id, 0.08);
    }
    if (r.ruin) r.ruin = Math.max(0, r.ruin - 3);
    if (r.plague) {
      r.plague--;
      const safe = has(s, r.owner, 'contagion');
      if (!safe) decimate(s, id, 0.18, ['infantry']);
      r.dead += Math.max(0, REGION[id]!.pop - r.dead) * 0.012;
      if (!safe) for (const l of LINKS[id]!) if (!s.regions[l.to]!.plague && chance(s, l.kind === 'land' ? 0.14 : 0.07)) spread.push(l.to);
    }
    if (!r.owner) {
      // Independents dig in as the world gets worse, slowly.
      if (s.turn % 9 === 0 && ground(r.army) < 4 + REGION[id]!.industry && chance(s, 0.55)) r.army.infantry++;
      continue;
    }
    r.unrest = clamp(r.unrest + unrestLines(s, id).reduce((a, l) => a + l.value, 0), 0, 100);
    if (r.unrest >= 80 && s.turn - r.taken > 1 && chance(s, 0.3)) revolt(s, id, out);
    if (s.outcome) return;
  }
  for (const id of spread) {
    if (!s.regions[id]!.plague) {
      s.regions[id]!.plague = 4;
      log(s, `The contagion has spread to ${regionName(id)}.`, 'alert', id);
    }
  }
}

function revolt(s: GameState, id: string, out: Out) {
  const r = s.regions[id]!;
  const f = r.owner!;
  const rebels = 5 + REGION[id]!.industry * 2.2 + r.unrest / 12;
  const garrison = r.army.infantry * 3 + r.army.armor * 3 + r.army.titan * 11 + r.army.air;
  const won = rebels * range(s, 0.6, 1.4) > garrison;
  out.push({ e: 'revolt', region: id, from: f, won });
  if (!won) {
    r.unrest = 55;
    decimate(s, id, 0.12);
    log(s, `An uprising in ${regionName(id)} was put down.`, fac(s, f).human ? 'neutral' : 'war', id, f);
    return;
  }
  const back = r.home && r.home !== f && s.factions[r.home]?.alive ? r.home : null;
  r.owner = back;
  r.army = stack({ infantry: 2 + (REGION[id]!.industry > 2 ? 1 : 0) });
  r.spent = stack();
  r.unrest = 15;
  r.taken = s.turn;
  for (const k of Object.keys(s.flags)) if (k.startsWith(`from:${id}:`)) delete s.flags[k];
  log(s, back ? `${regionName(id)} rose up and rejoined ${FACTIONS[back].short}.` : `${regionName(id)} threw off ${FACTIONS[f].short} and declared independence.`, fac(s, f).human ? 'bad' : 'alert', id, f);
  afterLoss(s, f, null, id, out);
  checkOver(s, out);
}

// ---- World Council ----------------------------------------------------------------------------
export const seatsOf = (s: GameState, f: FactionId) => 6 + regionsOf(s, f).reduce((a, id) => a + 1 + REGION[id]!.industry * 0.35, 0);
export const SPEND_PER_VOTE = 2.5;
export const standing = (s: GameState, f: FactionId) => rivals(s, f).reduce((a, x) => a + opinion(s, x, f), 0) / Math.max(1, rivals(s, f).length) + fac(s, f).influence * 0.12 + (score(s, f) / 40);

export function aiVote(s: GameState, f: FactionId, c: CouncilSession): 'yes' | 'no' | 'abstain' {
  const me = FACTIONS[f].ai;
  const t = c.target;
  if (t === f) return c.resolution === 'chancellor' ? 'yes' : 'no';
  switch (c.resolution) {
    case 'chancellor': {
      const v = opinion(s, f, t!) + (pact(s, f, t!).ally ? 15 : 0);
      return v >= 50 ? 'yes' : v >= 32 ? 'abstain' : 'no';
    }
    case 'sanctions': {
      const v = opinion(s, f, t!) - menace(s, t!) * 40;
      return v < -6 ? 'yes' : v < 14 ? 'abstain' : 'no';
    }
    case 'testban':
      return has(s, f, 'fission') ? (me.nukes > 0.45 ? 'no' : 'yes') : me.nukes > 0.8 ? 'no' : 'yes';
    case 'openmarkets':
      return rivals(s, f).some((x) => pact(s, f, x).trade) || me.economy > 0.6 ? 'yes' : 'abstain';
    case 'climate':
      return s.winter > 35 || (s.winter > 12 && me.nukes < 0.45) ? 'yes' : me.economy > 0.7 ? 'no' : 'abstain';
    case 'ceasefire':
      return !enemies(s, f).length ? 'yes' : me.aggression > 0.6 && fac(s, f).exhaustion < 45 ? 'no' : fac(s, f).exhaustion > 15 ? 'yes' : 'abstain';
    default:
      return me.aggression > 0.68 || me.nukes > 0.8 ? 'no' : 'yes';
  }
}

/** A candidate for Chancellor who votes no is taking their own name off the ballot. */
export const withdraws = (c: CouncilSession | null, f: FactionId, choice: 'yes' | 'no' | 'abstain') => choice === 'no' && c?.resolution === 'chancellor' && c.target === f;
export function councilTally(s: GameState, c: CouncilSession, human: { choice: 'yes' | 'no' | 'abstain'; spend: number } | null) {
  const votes: Partial<Record<FactionId, 'yes' | 'no' | 'abstain'>> = {};
  let yes = 0;
  let no = 0;
  for (const f of living(s)) {
    const h = fac(s, f).human;
    const v = h ? (human?.choice ?? 'abstain') : aiVote(s, f, c);
    votes[f] = v;
    const w = seatsOf(s, f) + (h && human ? human.spend / SPEND_PER_VOTE : 0);
    if (c.resolution === 'chancellor') {
      // Nobody crowns themselves: the candidate has no vote, and silence counts against.
      if (f === c.target) { if (h && v === 'yes') yes += human!.spend / SPEND_PER_VOTE; continue; }
      if (v === 'yes') yes += w;
      else no += w;
      continue;
    }
    if (v === 'yes') yes += w;
    else if (v === 'no') no += w;
  }
  return { votes, yes: Math.round(yes), no: Math.round(no), passed: yes > 0 && yes / Math.max(1, yes + no) >= RESOLUTIONS[c.resolution]!.need && !(human && c.target && fac(s, c.target).human && withdraws(c, c.target, human.choice)) };
}

export function resolveCouncil(s: GameState, human: { choice: 'yes' | 'no' | 'abstain'; spend: number } | null, out: Out) {
  const c = s.council;
  if (!c) return;
  s.council = null;
  const t = councilTally(s, c, human);
  const R = RESOLUTIONS[c.resolution]!;
  out.push({ e: 'council', resolution: c.resolution, target: c.target, passed: t.passed, yes: t.yes, no: t.no, votes: t.votes });
  log(s, `World Council: ${R.name}${c.target ? ` (${FACTIONS[c.target].short})` : ''} ${t.passed ? 'passed' : 'failed'}, ${t.yes} to ${t.no}.`, 'alert');
  if (c.target) for (const f of living(s)) if (f !== c.target && t.votes[f] === 'yes' && c.resolution === 'sanctions') remember(s, c.target, f, 'council', 'Voted against us', -8, 20);
  if (!t.passed) return;
  if (R.turns) s.effects.push({ id: c.resolution, until: s.turn + R.turns, target: c.target });
  if (c.resolution === 'climate') addWinter(s, -12, out);
  if (c.resolution === 'detente') addTension(s, -25, out);
  if (c.resolution === 'ceasefire') for (const a of living(s)) for (const b of living(s)) if (a < b && atWar(s, a, b)) makePeace(s, a, b, [], out, 5);
  if (c.resolution === 'chancellor') finish(s, { kind: 'chancellor', winner: c.target, turn: s.turn }, out);
}

function convene(s: GameState, out: Out) {
  const all = living(s);
  const n = s.turn / COUNCIL_EVERY;
  let resolution: string;
  let target: FactionId | null = null;
  if (s.turn >= CHANCELLOR_FROM && n % 2 === 0) {
    resolution = 'chancellor';
    target = all.reduce((a, b) => (standing(s, b) > standing(s, a) ? b : a));
  } else {
    const wars = all.filter((f) => enemies(s, f).length).length;
    const last = Object.keys(RESOLUTIONS).find((r) => s.flags.lastCouncil === Object.keys(RESOLUTIONS).indexOf(r) + 1);
    const w: Record<string, number> = { sanctions: 3, testban: all.some((f) => has(s, f, 'fission')) ? 3 : 0, openmarkets: 2, climate: s.winter > 8 ? 5 : 0, ceasefire: wars >= 4 && !s.flags.total ? 3 : 0, detente: s.tension > 45 ? 3 : 0 };
    resolution = weighted(s, Object.keys(w).filter((k) => k !== last), (k) => w[k]!) ?? 'openmarkets';
    if (resolution === 'sanctions') {
      const dislike = (f: FactionId) => -rivals(s, f).reduce((a, x) => a + opinion(s, x, f), 0) + menace(s, f) * 160;
      target = all.reduce((a, b) => (dislike(b) > dislike(a) ? b : a));
    }
  }
  s.flags.lastCouncil = Object.keys(RESOLUTIONS).indexOf(resolution) + 1;
  s.council = { resolution, target, turn: s.turn };
  if (all.some((f) => fac(s, f).human)) out.push({ e: 'session', resolution, target });
  else resolveCouncil(s, null, out);
}

// ---- the end of the round -------------------------------------------------------------------------
export function worldPhase(s: GameState, out: Out) {
  // A dead power's last missiles still arrive.
  const orphans = s.strikes.filter((k) => !fac(s, k.by).alive);
  s.strikes = s.strikes.filter((k) => fac(s, k.by).alive);
  for (const k of orphans) {
    strikeLands(s, k, out);
    if (s.outcome) return;
  }
  if (s.council) resolveCouncil(s, null, out);
  if (s.outcome) return;
  regionsPhase(s, out);
  if (s.outcome) return;

  if (s.winter > 0) addWinter(s, effect(s, 'climate') ? -1.4 : -0.5, out);
  let wars = 0;
  const all = living(s);
  for (const a of all) for (const b of all) if (a < b && atWar(s, a, b)) wars++;
  // Tension follows the wars actually being fought, over a floor that creeps up with the years.
  const drift = Math.min(50, 3 + s.turn * 0.55) + Math.min(22, wars * 1.9);
  addTension(s, clamp((drift - s.tension) * 0.09, -2.2, 1.6), out);
  for (const g of ['oil', 'rares'] as const) {
    const base = g === 'oil' ? 6 : 16;
    s.market[g] = Math.round(clamp(s.market[g] + (base * (1 + s.tension / 160) - s.market[g]) * 0.2 + range(s, -0.06, 0.06) * base, base * 0.5, base * 3) * 10) / 10;
  }
  s.effects = s.effects.filter((e) => e.until > s.turn);
  for (const p of Object.values(s.pacts)) if (p.nap && p.nap < s.turn) p.nap = 0;
  tallyVictories(s, out);
  if (s.outcome) return;

  s.turn++;
  snapshot(s);
  out.push({ e: 'turn', turn: s.turn });
  if (s.turn % COUNCIL_EVERY === 0 && all.length > 2) convene(s, out);
}

/** Something happens to the human player's country about every third month. */
export function drawEvent(s: GameState, f: FactionId, out: Out) {
  if (!s.options.events || s.event || s.turn < 3 || s.outcome) return;
  const since = s.turn - (s.flags.lastEvent ?? 0);
  if (since < 2 || !chance(s, since >= 5 ? 1 : 0.42)) return;
  const ready = Object.keys(EVENTS).filter((id) => !s.seenEvents.includes(id) && (EVENTS[id]!.when?.(s, f) ?? true));
  const id = weighted(s, ready, (x) => EVENTS[x]!.weight ?? 1);
  if (!id) return;
  const region = EVENTS[id]!.region?.(s, f) ?? undefined;
  s.event = { id, turn: s.turn, ...(region ? { region } : {}) };
  s.flags.lastEvent = s.turn;
  s.seenEvents.push(id);
  if (s.seenEvents.length > 22) s.seenEvents.shift();
  out.push({ e: 'story', id });
}
