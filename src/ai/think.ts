import { REGION } from '../content/regions';
import { TECHS, type BranchId } from '../content/techs';
import { OPS } from '../content/ops';
import { MISSILES, UNITS, type BuildingType } from '../content/units';
import { check, marketPrice, readyShips } from '../core/check';
import { forecast, setupBattle, setupNaval } from '../core/combat';
import { borders, menace, opinion, warScore, weigh } from '../core/diplomacy';
import { COASTS, LINKS, PORTS, SEA_IDS } from '../core/map';
import {
  airFor, allied, annexCost, atWar, books, canResearch, connected, count, DIFFICULTY, enemies, fac, ground, has, health, hostile, lvl, nukesAllowed, OLYMPUS_COST, pact, readyOf, regionsOf, rivals, sailRange, seaOpen, silos,
  slots, sourcesFor, spaceport, stack, strength, techCost, touches, unitCost, usedSlots,
} from '../core/rules';
import type { AttackPlan, Command, FactionId, Fleet, GameState, MissileType, Stack } from '../core/types';
import { defence, fleetPower, frontier, mySeas, objective, power, seaPrize, spare, temper, threat, worth } from './evaluate';

/** The AI's own dice. Kept out of the game's stream so that thinking harder never changes what happens. */
function dice(s: GameState, f: FactionId) {
  let x = (s.seed ^ (s.turn * 7919) ^ (f.length * 104729) ^ (f.charCodeAt(0) * 1299709) ^ (f.charCodeAt(1) * 15485863)) >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

/**
 * One turn, one decision at a time. The state changes between yields, so every step looks at the world again.
 * It only ever issues commands the player could, and looks only at regions the rules let it see.
 */
export function* think(s: GameState, f: FactionId): Generator<Command, void, void> {
  const roll = dice(s, f);
  const wit = DIFFICULTY[s.difficulty].wit;
  const ok = (c: Command) => check(s, f, c) === null;
  const alive = () => !s.outcome && s.active === f && fac(s, f).alive;
  const lazy = () => roll() > wit * 0.9 + 0.1; // lesser commanders forget things

  yield* research(s, f, roll);
  if (!alive()) return;
  yield* diplomacy(s, f, roll, ok);
  if (!alive()) return;
  if (!lazy()) yield* weapons(s, f, roll, ok);
  if (!alive()) return;
  if (!lazy()) yield* shadows(s, f, roll, ok);
  if (!alive()) return;
  yield* annexations(s, f, ok);
  if (!alive()) return;
  yield* navy(s, f, ok);
  if (!alive()) return;
  yield* campaign(s, f, wit, roll, ok);
  if (!alive()) return;
  yield* bombing(s, f, ok);
  if (!alive()) return;
  yield* market(s, f, ok);
  yield* spend(s, f, roll, ok, wit);
  if (!alive()) return;
  yield* redeploy(s, f, ok);
}

// ---- science ------------------------------------------------------------------------
function* research(s: GameState, f: FactionId, roll: () => number): Generator<Command> {
  const F = fac(s, f);
  if (F.research) return;
  const me = temper(f);
  const want: Record<BranchId, number> = { land: 0.7 + me.aggression * 0.7, sky: 0.35 + me.naval * 0.6, strategic: 0.2 + me.nukes * 0.95 + (enemies(s, f).some((x) => has(s, x, 'fission')) ? 0.4 : 0), industry: 0.75 + me.economy * 0.7, shadow: 0.3 + me.covert * 0.6 };
  const open = TECHS.filter((t) => canResearch(s, f, t.id));
  if (!open.length) return;
  const value = (t: (typeof TECHS)[number]) => (want[t.branch] * (t.id === 'general_staff' || t.id === 'network' ? 1.7 : t.id === 'automation' ? 1.4 : 1) * (0.75 + roll() * 0.5)) / Math.sqrt(techCost(s, f, t.id));
  let best = open[0]!;
  let bv = -1;
  for (const t of open) {
    const v = value(t);
    if (v > bv) {
      bv = v;
      best = t;
    }
  }
  yield { type: 'research', tech: best.id };
}

// ---- talking ---------------------------------------------------------------------------
function* diplomacy(s: GameState, f: FactionId, roll: () => number, ok: (c: Command) => boolean): Generator<Command> {
  const F = fac(s, f);
  const me = temper(f);
  const others = rivals(s, f);
  const human = others.find((x) => fac(s, x).human);
  // The player hears from each power now and then, not constantly.
  const quiet = (x: FactionId) => x === human && (F.lastTalk > s.turn - 4 || s.inbox.length >= 2);

  // Peace first: a war we can no longer win or afford.
  for (const x of enemies(s, f)) {
    if (quiet(x)) continue;
    const mine = weigh(s, f, x, 'peace');
    const w = warScore(s, f, x);
    if (mine.score < 4) continue;
    const desperate = w < -28 && F.exhaustion > 30;
    const cede = desperate ? regionsOf(s, f).filter((id) => F.capital !== id && LINKS[id]!.some((l) => s.regions[l.to]!.owner === x)).sort((a, b) => worth(s, f, a) - worth(s, f, b)).slice(0, 1) : [];
    const amount = desperate ? Math.min(150, Math.floor(F.funds * 0.4)) : 0;
    const offer: Command = { type: 'propose', to: x, kind: 'peace', amount, ...(cede.length && regionsOf(s, f).length > 3 ? { cede } : {}) };
    if (!ok(offer)) continue;
    if (fac(s, x).human ? roll() < 0.6 : weigh(s, x, f, 'peace', { amount, cede: offer.cede }).yes) yield offer;
    if (s.outcome) return;
  }

  // Treaties that both sides would want.
  let talks = 0;
  for (const x of [...others].sort((a, b) => opinion(s, f, b) - opinion(s, f, a))) {
    if (talks >= 2 || !fac(s, x).alive || atWar(s, f, x) || quiet(x)) continue;
    const p = pact(s, f, x);
    const like = opinion(s, f, x);
    const likes = (kind: 'trade' | 'nap' | 'alliance') => weigh(s, f, x, kind).score;
    const theirs = (kind: 'trade' | 'nap' | 'alliance') => (fac(s, x).human ? roll() < 0.55 : weigh(s, x, f, kind).yes);
    if (!p.ally && like > 28 && likes('alliance') > 6 && theirs('alliance') && ok({ type: 'propose', to: x, kind: 'alliance' })) {
      talks++;
      yield { type: 'propose', to: x, kind: 'alliance' };
    } else if (!p.trade && likes('trade') > 3 && theirs('trade') && ok({ type: 'propose', to: x, kind: 'trade' })) {
      talks++;
      yield { type: 'propose', to: x, kind: 'trade' };
    } else if (p.nap < s.turn && !p.ally && likes('nap') > 10 && borders(s, f, x) > 0 && theirs('nap') && ok({ type: 'propose', to: x, kind: 'nap' })) {
      talks++;
      yield { type: 'propose', to: x, kind: 'nap' };
    }
  }

  // Ask friends to join in.
  for (const foe of enemies(s, f)) {
    if (roll() > 0.4) continue;
    const pal = others.find((x) => x !== foe && !atWar(s, x, foe) && !quiet(x) && opinion(s, f, x) > 10 && (fac(s, x).human ? allied(s, f, x) : weigh(s, x, f, 'joinwar', { against: foe }).yes));
    const c: Command | null = pal ? { type: 'propose', to: pal, kind: 'joinwar', against: foe, amount: 0 } : null;
    if (c && ok(c)) {
      yield c;
      break;
    }
  }

  // Lean on the weak; insult the hated.
  if (s.turn > 6) {
    for (const x of others) {
      if (atWar(s, f, x) || allied(s, f, x) || quiet(x) || roll() > 0.12 + me.aggression * 0.14) continue;
      const ratio = strength(s, f) / Math.max(1, strength(s, x));
      const amount = Math.round(Math.min(120, 30 + fac(s, x).funds * 0.25) / 5) * 5;
      const c: Command = { type: 'propose', to: x, kind: 'demand', amount };
      if (ratio > 1.35 && opinion(s, f, x) < 10 && borders(s, f, x) > 0 && ok(c) && (fac(s, x).human || weigh(s, x, f, 'demand', { amount }).yes)) {
        yield c;
        break;
      }
      const d: Command = { type: 'denounce', to: x };
      if (opinion(s, f, x) < -35 && roll() < 0.3 && ok(d)) {
        yield d;
        break;
      }
    }
  }

  // War is a decision, not a mood.
  if (s.turn < 5) return;
  const wars = enemies(s, f).length;
  const crowded = !regionsOf(s, f).some((id) => LINKS[id]!.some((l) => s.regions[l.to]!.owner === null));
  let best: FactionId | null = null;
  let bv = 0;
  for (const x of others) {
    const p = pact(s, f, x);
    if (p.war || p.truce > s.turn) continue;
    const near = borders(s, f, x);
    const ratio = strength(s, f) / Math.max(1, strength(s, x) + rivals(s, x).filter((y) => y !== f && allied(s, x, y)).reduce((a, y) => a + strength(s, y) * 0.5, 0));
    const m = menace(s, x);
    let v = -46 + me.aggression * 34 + (crowded ? me.expansion * 18 : 0) + Math.log2(Math.max(0.25, Math.min(4, ratio))) * 24 - opinion(s, f, x) * 0.42 - wars * 30 - F.exhaustion * 0.7;
    v += near ? Math.min(12, near * 4) : -26;
    if (m > 0.5) v += (m - 0.5) * 170;
    v += Math.min(14, enemies(s, x).length * 7); // they are busy
    if (p.ally) v -= 60 - me.treachery * 28;
    else if (p.nap >= s.turn) v -= 34 - me.treachery * 26;
    if (p.trade) v -= 6;
    if (s.turn < 12) v -= (12 - s.turn) * 3;
    v += (roll() - 0.5) * 16;
    if (v > bv) {
      bv = v;
      best = x;
    }
  }
  if (best && ok({ type: 'declare', on: best })) yield { type: 'declare', on: best };
}

// ---- the arsenal -------------------------------------------------------------------------
function* weapons(s: GameState, f: FactionId, roll: () => number, ok: (c: Command) => boolean): Generator<Command> {
  const F = fac(s, f);
  const me = temper(f);
  if (has(s, f, 'orbital') && spaceport(s, f)) {
    for (const kind of ['recon', 'aegis', 'lance'] as const) if (F.funds > 300 && roll() < 0.35 && ok({ type: 'satellite', kind })) yield { type: 'satellite', kind };
    if (F.funds > OLYMPUS_COST.funds + 60 && ok({ type: 'olympus' }) && (me.science > 0.5 || F.olympus > 0 || roll() < 0.3)) yield { type: 'olympus' };
  }
  const foes = enemies(s, f);
  if (silos(s, f) && F.rares >= 3) {
    const want: MissileType[] = has(s, f, 'mirv') && me.nukes > 0.4 ? ['thermo', 'nuke', 'cruise'] : has(s, f, 'fission') ? ['nuke', 'cruise'] : ['cruise'];
    if (has(s, f, 'contagion') && me.nukes > 0.45 && me.treachery > 0.3) want.splice(1, 0, 'plague');
    const stock = count(F.arsenal);
    if (stock < 2 + Math.round(me.nukes * 4) && (foes.length || roll() < me.nukes * 0.6)) for (const m of want) if (F.funds > MISSILES[m].cost + 50 && ok({ type: 'arm', missile: m })) { yield { type: 'arm', missile: m }; break; }
  }
  if (!foes.length) return;

  // Would we rather lose than use it? Winter is counted, revenge is not.
  const burned = foes.filter((x) => (F.memory[x] ?? []).some((m) => m.key === 'nuked' && m.value < -15));
  for (let guard = 0; guard < 6; guard++) {
    const m = (['thermo', 'nuke', 'plague', 'cruise'] as MissileType[]).find((k) => F.arsenal[k] > 0 && nukesAllowed(s, k) && (k === 'cruise' || willing(k)));
    if (!m || F.launched >= silos(s, f)) break;
    const target = foes.flatMap((x) => regionsOf(s, x).map((id) => ({ id, v: prize(id, x, m) }))).filter((x) => !s.strikes.some((k) => k.target === x.id)).sort((a, b) => b.v - a.v)[0];
    if (!target || target.v < (m === 'cruise' ? 9 : 26) || !ok({ type: 'launch', missile: m, target: target.id })) break;
    yield { type: 'launch', missile: m, target: target.id };
    if (s.outcome || !F.alive) return;
  }
  if (F.sats.lance) {
    const t = foes.flatMap((x) => regionsOf(s, x)).sort((a, b) => power(s.regions[b]!.army, 'def') + lvl(s.regions[b]!, 'fort') * 6 - power(s.regions[a]!.army, 'def') - lvl(s.regions[a]!, 'fort') * 6)[0];
    if (t && F.orders > 1 && ok({ type: 'lance', target: t })) yield { type: 'lance', target: t };
  }

  function willing(k: MissileType): boolean {
    const cost = MISSILES[k].winter;
    const worst = Math.min(...foes.map((x) => warScore(s, f, x)));
    const doom = foes.some((x) => menace(s, x) > 0.8);
    if (s.winter + cost + s.strikes.reduce((a, x) => a + MISSILES[x.type].winter, 0) > (burned.length ? 88 : 68)) return false;
    const urge = me.nukes * 0.5 + (burned.length ? 0.75 : 0) + (worst < -25 ? 0.35 : 0) + (doom ? 0.4 : 0) + (s.firstStrike && s.firstStrike !== f ? 0.15 : 0) - (s.firstStrike ? 0 : 0.35) - s.winter / 200 + (k === 'plague' ? 0.1 : 0);
    return roll() < urge;
  }
  function prize(id: string, owner: FactionId, k: MissileType): number {
    const r = s.regions[id]!;
    const revenge = burned.includes(owner) ? 14 : 0;
    const army = power(r.army, 'def');
    if (k === 'cruise') return army * 0.35 + (LINKS[id]!.some((l) => s.regions[l.to]!.owner === f) ? 5 : 0) + lvl(r, 'fort') * 4;
    if (r.radiation || (r.home === f && k !== 'plague')) return -99;
    // Not next door to our own people, if it can be helped.
    const near = LINKS[id]!.filter((l) => s.regions[l.to]!.owner === f).length * (k === 'thermo' ? 9 : k === 'plague' ? 12 : 3);
    return worth(s, f, id) * 0.45 + army + revenge + (fac(s, owner).capital === id ? 12 : 0) + lvl(r, 'silo') * 14 + lvl(r, 'spaceport') * (14 + menace(s, owner) * 40) - lvl(r, 'flak') * 9 - near;
  }
}

// ---- spies -----------------------------------------------------------------------------------
function* shadows(s: GameState, f: FactionId, roll: () => number, ok: (c: Command) => boolean): Generator<Command> {
  const F = fac(s, f);
  const me = temper(f);
  while (F.agents > 0 && roll() < me.covert * 0.7) {
    const marks = rivals(s, f).filter((x) => !allied(s, f, x) && (atWar(s, f, x) || opinion(s, f, x) < 5 || roll() < me.treachery * 0.3));
    if (!marks.length) return;
    const hate = (x: FactionId) => opinion(s, f, x) - (atWar(s, f, x) ? 25 : 0) - (menace(s, x) > 0.5 ? 60 : 0);
    const t = marks.sort((a, b) => hate(a) - hate(b))[0]!;
    const lands = regionsOf(s, t);
    const angry = [...lands].sort((a, b) => s.regions[b]!.unrest - s.regions[a]!.unrest)[0]!;
    const rich = [...lands].sort((a, b) => count(s.regions[b]!.buildings) - count(s.regions[a]!.buildings))[0]!;
    const menu: Command[] = [];
    if (s.regions[angry]!.unrest > 35 || f === 'front') menu.push({ type: 'covert', op: 'incite', target: t, region: angry });
    menu.push({ type: 'covert', op: 'steal', target: t }, { type: 'covert', op: 'embezzle', target: t });
    if (atWar(s, f, t)) menu.push({ type: 'covert', op: 'decapitate', target: t }, { type: 'covert', op: 'sabotage', target: t, region: rich });
    const pad = lands.find((id) => lvl(s.regions[id]!, 'spaceport') > 0);
    if (pad && menace(s, t) > 0.4) menu.splice(0, menu.length, { type: 'covert', op: 'sabotage', target: t, region: pad });
    const other = rivals(s, t).find((x) => x !== f && opinion(s, t, x) > 15);
    if (other && me.treachery > 0.5) menu.push({ type: 'covert', op: 'frame', target: t, other });
    const c = menu.filter((x) => x.type === 'covert' && F.influence > OPS[x.op].cost + 4 && ok(x));
    if (!c.length) return;
    yield c[Math.floor(roll() * c.length)]!;
    if (s.outcome) return;
  }
}

// ---- growth without gunfire ---------------------------------------------------------------------
function* annexations(s: GameState, f: FactionId, ok: (c: Command) => boolean): Generator<Command> {
  const F = fac(s, f);
  const near = Object.keys(s.regions).filter((id) => s.regions[id]!.owner === null && touches(s, f, id));
  const best = near.map((id) => ({ id, v: worth(s, f, id) / annexCost(s, f, id).influence })).sort((a, b) => b.v - a.v);
  for (const { id } of best.slice(0, 4)) {
    if (ok({ type: 'annex', region: id })) {
      yield { type: 'annex', region: id };
      return;
    }
    if (f === 'syndicate' && F.funds > annexCost(s, f, id).funds + 40 && ok({ type: 'annex', region: id, pay: 'funds' })) {
      yield { type: 'annex', region: id, pay: 'funds' };
      return;
    }
  }
}

// ---- ships ------------------------------------------------------------------------------------------
function* navy(s: GameState, f: FactionId, ok: (c: Command) => boolean): Generator<Command> {
  const F = fac(s, f);
  // Clear hostile fleets out of reach first, if the odds are good.
  for (const sea of mySeas(s, f)) {
    if (F.orders < 2) break;
    const near = [sea, ...SEA_IDS.filter((x) => x !== sea && ok({ type: 'engage', sea: x, from: sea, enemy: enemies(s, f).find((e) => fleetPower(s, x, e) > 0) ?? f }))];
    for (const at of near) for (const e of enemies(s, f)) {
      const c: Command = { type: 'engage', sea: at, from: sea, enemy: e };
      if (F.orders < 2 || !ok(c)) continue;
      const p = forecast(setupNaval(s, f, e, readyShips(s, f, sea), { ...s.seas[at]!.fleets[e]!.ships }), 11, 60).win;
      if (p > 0.66) yield c;
      if (s.outcome) return;
    }
  }
  // Gather where the prizes are.
  for (const sea of mySeas(s, f)) {
    const ships = readyShips(s, f, sea);
    if (!count(ships)) continue;
    const here = seaPrize(s, f, sea);
    const guard = PORTS[F.capital]!.includes(sea) ? 6 : 0;
    const best = sailRange(s, f, sea).filter((x) => seaOpen(s, f, x)).map((x) => {
      const danger = enemies(s, f).reduce((a, e) => a + fleetPower(s, x, e), 0);
      const coast = COASTS[x]!.some((c) => s.regions[c]!.owner === f) ? 8 : 0;
      return { x, v: seaPrize(s, f, x) + coast - danger };
    }).sort((a, b) => b.v - a.v)[0];
    if (best && best.v > here + guard + 8 && ok({ type: 'sail', from: sea, to: best.x, ships: ships as Partial<Fleet> })) yield { type: 'sail', from: sea, to: best.x, ships };
  }
}

// ---- the army ------------------------------------------------------------------------------------------
function planFor(s: GameState, f: FactionId, target: string, wit: number): { plan: AttackPlan; p: number; v: number } | null {
  const src = sourcesFor(s, f, target).map((x) => ({ region: x.id, units: spare(s, f, x.id, readyOf(s.regions[x.id]!)) })).filter((x) => ground(x.units) > 0).sort((a, b) => power(b.units, 'atk') - power(a.units, 'atk')).slice(0, 5);
  if (!src.length) return null;
  const def = defence(s, target);
  if (src.reduce((a, x) => a + power(x.units, 'atk'), 0) < def * 0.55) return null;
  const strip = (x: { region: string; units: Stack }) => ({ region: x.region, units: { infantry: x.units.infantry, armor: x.units.armor, titan: x.units.titan } });
  const air = airFor(s, f, target).slice(0, 3).map((region) => ({ region, n: readyOf(s.regions[region]!).air }));
  const n = wit > 0.7 ? 60 : 30;
  let chosen: { plan: AttackPlan; p: number; loss: number } | null = null;
  // Use as little as will do the job.
  for (let k = 1; k <= src.length; k++) {
    const plan: AttackPlan = { target, from: src.slice(0, k).map(strip), air, tactic: 'assault' };
    const fc = forecast(setupBattle(s, f, plan), 17 + k, n);
    chosen = { plan, p: fc.win, loss: fc.costA };
    if (fc.win > 0.9) break;
  }
  if (!chosen) return null;
  if (chosen.p > 0.55 && chosen.p < 0.8 && temper(f).aggression > 0.5) {
    const plan: AttackPlan = { ...chosen.plan, tactic: 'allout' };
    const fc = forecast(setupBattle(s, f, plan), 29, n);
    if (fc.win > chosen.p + 0.08) chosen = { plan, p: fc.win, loss: fc.costA };
  }
  return { plan: chosen.plan, p: chosen.p, v: worth(s, f, target) * chosen.p - chosen.loss * 0.42 };
}

function* campaign(s: GameState, f: FactionId, wit: number, roll: () => number, ok: (c: Command) => boolean): Generator<Command> {
  const F = fac(s, f);
  const me = temper(f);
  const tried = new Set<string>();
  const floor = 0.76 - me.aggression * 0.14;
  while (F.orders > 0 && F.alive && !s.outcome) {
    const targets = Object.keys(s.regions).filter((id) => !tried.has(id) && s.regions[id]!.owner !== f && hostile(s, f, id) && !(s.regions[id]!.radiation > 2));
    let best: { plan: AttackPlan; v: number } | null = null;
    for (const id of targets) {
      const x = planFor(s, f, id, wit);
      if (!x) continue;
      const p = x.p + (roll() - 0.5) * (1 - wit) * 0.7;
      if (p < floor) continue;
      // Finish the war we are in before picking at the edges.
      const v = x.v * (s.regions[id]!.owner ? 1.25 : 1);
      if (v > 4 && (!best || v > best.v)) best = { plan: x.plan, v };
    }
    if (!best || !ok({ type: 'attack', plan: best.plan })) return;
    tried.add(best.plan.target);
    yield { type: 'attack', plan: best.plan };
  }
}

function* bombing(s: GameState, f: FactionId, ok: (c: Command) => boolean): Generator<Command> {
  const F = fac(s, f);
  const foes = enemies(s, f);
  if (!foes.length) return;
  for (let guard = 0; guard < 4 && F.orders > 0 && !s.outcome; guard++) {
    let best: { c: Command; v: number } | null = null;
    for (const id of foes.flatMap((x) => regionsOf(s, x))) {
      const r = s.regions[id]!;
      const risk = lvl(r, 'flak') * 0.2 + r.army.air * 0.1;
      if (risk > 0.35) continue;
      for (const from of airFor(s, f, id)) {
        const n = readyOf(s.regions[from]!).air;
        const v = Math.min(count(r.army), n * 1.2) * 12 * (1 - risk) - n * risk * 50 + (LINKS[id]!.some((l) => s.regions[l.to]!.owner === f) ? 6 : 0);
        const c: Command = { type: 'airstrike', from: { region: from }, target: id, n, focus: count(r.army) >= 2 ? 'army' : 'industry' };
        if (v > 9 && (!best || v > best.v) && ok(c)) best = { c, v };
      }
      for (const sea of mySeas(s, f)) {
        const n = readyShips(s, f, sea).carrier * 2;
        const c: Command = { type: 'airstrike', from: { sea }, target: id, n, focus: count(r.army) >= 2 ? 'army' : 'industry' };
        const v = Math.min(count(r.army) + 1, n) * 12 * (1 - risk);
        if (n && v > 9 && (!best || v > best.v) && ok(c)) best = { c, v };
      }
    }
    if (!best) return;
    yield best.c;
  }
}

// ---- money ------------------------------------------------------------------------------------------------
function* market(s: GameState, f: FactionId, ok: (c: Command) => boolean): Generator<Command> {
  const F = fac(s, f);
  const net = books(s, f).net;
  if (F.oil + net.oil * 2 < 4) {
    const n = Math.min(15, Math.ceil(8 - net.oil * 2));
    if (F.funds > marketPrice(s, f, 'oil', n) * 1.5 && ok({ type: 'market', good: 'oil', n })) yield { type: 'market', good: 'oil', n };
  } else if (F.oil > 80 && net.oil > 2 && ok({ type: 'market', good: 'oil', n: -20 })) yield { type: 'market', good: 'oil', n: -20 };
  if (F.rares > 40 && net.rares > 2 && ok({ type: 'market', good: 'rares', n: -8 })) yield { type: 'market', good: 'rares', n: -8 };
  const F2 = temper(f);
  if (has(s, f, 'fission') && F2.nukes > 0.6 && F.rares < 4 && F.funds > 260 && ok({ type: 'market', good: 'rares', n: 4 })) yield { type: 'market', good: 'rares', n: 4 };
}

function* spend(s: GameState, f: FactionId, roll: () => number, ok: (c: Command) => boolean, wit: number): Generator<Command> {
  const F = fac(s, f);
  const me = temper(f);
  const foes = enemies(s, f);
  const saving = has(s, f, 'orbital') && me.science > 0.5 && !foes.length ? 120 : 0;
  const aim = objective(s, f);
  for (let guard = 0; guard < 26 && F.funds > 14 + saving && !s.outcome; guard++) {
    const net = books(s, f).net;
    const mine = regionsOf(s, f);
    const picks: { c: Command; v: number }[] = [];
    const add = (c: Command, v: number) => { if (v > 0) picks.push({ c, v: v * (0.85 + roll() * 0.3 * (2 - wit)) }); };

    for (const id of mine) {
      const r = s.regions[id]!;
      const g = REGION[id]!;
      const safe = 1 / (1 + threat(s, f, id) / 14);
      const h = health(r);
      if (usedSlots(r) < slots(id) && r.unrest < 60) {
        const b = (building: BuildingType, v: number) => add({ type: 'build', region: id, building }, v);
        b('factory', (0.62 + me.economy * 0.6) * h * safe * (s.turn > 55 ? 0.5 : 1) * (f === 'mandate' ? 1.4 : 1));
        if (g.industry >= 2) b('lab', (0.4 + me.science * 0.5) * h * safe);
        if (g.oil) b('rig', (net.oil < 2 ? 1.5 : 0.35) * safe);
        if (g.rares) b('mine', (0.55 + me.nukes * 0.4) * safe);
        if (r.unrest > 30 || g.industry >= 3) b('media', (0.18 + me.diplomacy * 0.3 + r.unrest / 110) * safe);
        const t = threat(s, f, id);
        if (t > 8) b('fort', Math.min(1.25, (t / Math.max(6, defence(s, id))) * 0.8) * (f === 'concord' ? 1.5 : 1));
        if (enemies(s, f).some((x) => has(s, x, 'rocketry') || has(s, x, 'fission')) && (F.capital === id || g.industry >= 4)) b('flak', 0.75);
        if (PORTS[id]!.length && !mine.some((x) => lvl(s.regions[x]!, 'shipyard')) && s.turn > 3) b('shipyard', 0.4 + me.naval * 0.6);
        if (has(s, f, 'rocketry') && silos(s, f) < 1 + Math.round(me.nukes * 2.4) && F.capital !== id) b('silo', (0.3 + me.nukes) * safe);
        if (has(s, f, 'orbital') && !spaceport(s, f)) b('spaceport', 3 * safe * h);
      }
    }

    // Soldiers go where they are needed, or where the next conquest starts.
    if (net.funds > 8 || foes.length) {
      const front = frontier(s, f);
      const spots = (front.length ? front : mine).map((id) => ({ id, need: threat(s, f, id) * 1.15 - defence(s, id), open: LINKS[id]!.filter((l) => hostile(s, f, l.to)).reduce((a, l) => Math.max(a, worth(s, f, l.to)), 0) })).sort((a, b) => b.need + b.open * 0.25 + (b.id === aim?.stage ? 14 : 0) - a.need - a.open * 0.25 - (a.id === aim?.stage ? 14 : 0)).slice(0, 4);
      const poor = net.funds < 18 ? 0.45 : 1;
      for (const { id, need, open } of spots) {
        const urgent = Math.max(0, Math.min(1.4, need / 12));
        const v = (0.42 + urgent + (open / 90) * (0.5 + me.expansion * 0.6) + (foes.length ? 0.35 : 0) + (id === aim?.stage ? 0.3 + me.aggression * 0.3 : 0)) * poor;
        const army = s.regions[id]!.army;
        const r = roll();
        const unit = has(s, f, 'titans') && F.rares > 6 && F.funds > 260 ? 'titan' : army.infantry < 3 || need > 10 ? 'infantry' : r < 0.4 ? 'armor' : r < 0.55 && net.oil > -2 && army.air < 3 ? 'air' : r < 0.6 && f !== 'accord' ? 'armor' : 'infantry';
        const n = unit === 'infantry' ? Math.max(1, Math.min(3, Math.floor(F.funds / unitCost(f, 'infantry').funds))) : 1;
        add({ type: 'recruit', region: id, unit: UNITS[unit].oil && net.oil < -4 && F.oil < 15 ? 'infantry' : unit, n }, v);
      }
      // A navy for whoever has run out of road, but never while the homeland is short of soldiers.
      const yard = mine.find((x) => lvl(s.regions[x]!, 'shipyard'));
      if (yard && !(spots[0] && spots[0].need > 5)) {
        const afloat = mySeas(s, f).reduce((a, x) => a + fleetPower(s, x, f), 0);
        const road = mine.some((id) => LINKS[id]!.some((l) => hostile(s, f, l.to)));
        const want = 12 + me.naval * 24 + (road ? 0 : 14);
        const sea = PORTS[yard]!.map((x) => ({ x, v: seaPrize(s, f, x) })).sort((a, b) => b.v - a.v)[0];
        if (sea && afloat < want) add({ type: 'launchShip', region: yard, sea: sea.x, unit: has(s, f, 'carriers') && F.funds > 200 && roll() < 0.4 ? 'carrier' : roll() < 0.3 ? 'submarine' : 'warship' }, (0.35 + me.naval * 0.5 + (road ? 0 : 0.6)) * poor);
      }
    }
    picks.sort((a, b) => b.v - a.v);
    const best = picks.filter((x) => x.v > 0.3).find((x) => ok(x.c));
    if (!best) {
      // Save for something better only if we are close to affording it.
      return;
    }
    yield best.c;
  }
}

/** Idle troops in the interior walk to where they matter. */
function* redeploy(s: GameState, f: FactionId, ok: (c: Command) => boolean): Generator<Command> {
  const front = new Set(frontier(s, f));
  if (!front.size) return;
  const aim = objective(s, f);
  let moves = 0;
  for (const id of regionsOf(s, f)) {
    if (moves >= 7) return;
    const free = spare(s, f, id, readyOf(s.regions[id]!));
    const inland = !front.has(id);
    if (id === aim?.stage || !count(free) || (!inland && LINKS[id]!.some((l) => l.to === aim?.target))) continue;
    const reach = connected(s, f, id);
    const to = [...reach].filter((x) => front.has(x)).map((x) => ({ x, v: threat(s, f, x) - defence(s, x) + LINKS[x]!.filter((l) => hostile(s, f, l.to)).reduce((a, l) => Math.max(a, worth(s, f, l.to) * 0.3), 0) + (x === aim?.stage ? 22 : 0) })).sort((a, b) => b.v - a.v)[0];
    // Do not strip one front to feed a worse one.
    if (to && !inland && to.v < threat(s, f, id) - defence(s, id) + 12) continue;
    const units = stack(free);
    if (to && ok({ type: 'move', from: id, to: to.x, units })) {
      moves++;
      yield { type: 'move', from: id, to: to.x, units };
    }
  }
}
