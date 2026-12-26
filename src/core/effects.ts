import { FACTIONS } from '../content/factions';
import { REGION } from '../content/regions';
import { TECH } from '../content/techs';
import { LAND_UNITS, MISSILES, SEA_UNITS } from '../content/units';
import { remember } from './diplomacy';
import { LINKS } from './map';
import { allied, atWar, conquestGoal, count, defconOf, enemies, fac, fleet, has, HEGEMONY_SHARE, HEGEMONY_TURNS, interceptChance, key, living, lvl, pact, regionName, regionsOf, resourceShare, rivals, score, stack, truceLeft } from './rules';
import { chance, pick, range } from './rng';
import type { BuildingType, FactionId, FactionState, GameEvent, GameState, MissileType, Outcome, Stack, Strike, Tone } from './types';

/** Everything here changes the world and reports what happened, so the renderer can stage it. */
export type Out = GameEvent[];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const nameOf = (f: FactionId) => FACTIONS[f].short;

export function log(s: GameState, text: string, tone: Tone = 'neutral', at?: string, who?: FactionId) {
  s.log.push({ turn: s.turn, text, tone, ...(at ? { at } : {}), ...(who ? { who } : {}) });
  if (s.log.length > 400) s.log.splice(0, s.log.length - 400);
}

export function addTension(s: GameState, x: number, out: Out) {
  const before = defconOf(s.tension);
  s.tension = clamp(s.tension + x, 0, 100);
  const after = defconOf(s.tension);
  if (after !== before) {
    out.push({ e: 'defcon', from: before, to: after });
    log(s, after < before ? `DEFCON ${after}. The world holds its breath.` : `DEFCON ${after}. The world breathes out.`, after < before ? 'alert' : 'good');
  }
}

export function addWinter(s: GameState, x: number, out: Out) {
  s.winter = clamp(s.winter + x, 0, 100);
  if (s.winter >= 100) finish(s, { kind: 'extinction', winner: null, turn: s.turn }, out);
}

export function finish(s: GameState, outcome: Outcome, out: Out) {
  if (s.outcome) return;
  s.outcome = outcome;
  out.push({ e: 'over', outcome });
}

export function learn(s: GameState, f: FactionId, tech: string, out: Out) {
  const F = fac(s, f);
  if (F.techs.includes(tech)) return;
  F.techs.push(tech);
  if (F.research === tech) F.research = null;
  if (tech === 'tradecraft' || tech === 'panopticon') F.agents++;
  out.push({ e: 'tech', by: f, tech });
  log(s, `${nameOf(f)} completed ${TECH[tech]!.name}.`, F.human ? 'good' : 'neutral', undefined, f);
}

// ---- losses ----------------------------------------------------------------------
/** Remove a share of a region's army at random. Returns how many units died. */
export function decimate(s: GameState, id: string, share: number, only?: (keyof Stack)[]): number {
  const r = s.regions[id]!;
  let dead = 0;
  for (const u of only ?? LAND_UNITS) {
    let gone = 0;
    for (let i = 0; i < r.army[u]; i++) if (chance(s, share)) gone++;
    r.army[u] -= gone;
    r.spent[u] = Math.min(r.spent[u], r.army[u]);
    dead += gone;
  }
  if (r.owner) {
    fac(s, r.owner).stats.losses += dead;
    fac(s, r.owner).exhaustion = clamp(fac(s, r.owner).exhaustion + dead * 0.6, 0, 100);
  }
  return dead;
}

export function wreck(s: GameState, id: string, prefer?: BuildingType): BuildingType | null {
  const r = s.regions[id]!;
  const have = (Object.keys(r.buildings) as BuildingType[]).filter((b) => lvl(r, b) > 0);
  if (!have.length) return null;
  const b = prefer && have.includes(prefer) ? prefer : pick(s, have);
  const left = lvl(r, b) - 1;
  if (left > 0) r.buildings[b] = left;
  else delete r.buildings[b];
  if (b === 'spaceport' && r.owner && fac(s, r.owner).olympusAt === id) scrub(fac(s, r.owner));
  return b;
}

/** The launch site is gone: the stage in progress is lost, and one finished stage with it. */
function scrub(F: FactionState) {
  F.olympusAt = null;
  F.olympusDue = F.doomsday = 0;
  F.olympus = Math.max(0, F.olympus - 1);
}

// ---- territory ----------------------------------------------------------------------
export function capture(s: GameState, by: FactionId, id: string, army: Stack, out: Out) {
  const r = s.regions[id]!;
  const from = r.owner;
  const F = fac(s, by);
  let loot = 6 + REGION[id]!.industry * 4;

  if (from) {
    const V = fac(s, from);
    V.stats.lost++;
    remember(s, from, by, 'land', 'Took our land', -9, 45);
    if (V.capital === id) {
      const prize = Math.round(V.funds * 0.25);
      V.funds -= prize;
      loot += prize;
    }
    for (const k of Object.keys(s.flags)) if (k.startsWith(`from:${id}:`)) delete s.flags[k];
    if (r.home !== by) s.flags[`from:${id}:${from}`] = s.turn;
  } else if (r.lean && r.lean !== by && s.factions[r.lean]) {
    remember(s, r.lean, by, 'sphere', 'Moved in on our neighbours', -8, 24);
  }

  r.owner = by;
  r.army = stack(army);
  r.spent = stack(army);
  if (has(s, by, 'blitz')) r.spent.armor = 0;
  r.taken = s.turn;
  r.raised = 99; // nothing can be raised here this turn
  r.unrest = r.home === by ? 8 : clamp((by === 'front' ? 38 : 56) - (r.lean === by ? 16 : 0), 0, 100);
  r.ruin = clamp(r.ruin + 14, 0, 100);
  delete r.buildings.fort;
  delete r.buildings.silo;
  for (const b of Object.keys(r.buildings) as BuildingType[]) if (chance(s, 0.3)) wreck(s, id, b);

  F.funds += loot;
  F.stats.taken++;
  out.push({ e: 'capture', region: id, by, from, loot });
  log(s, from ? `${nameOf(by)} took ${regionName(id)} from ${nameOf(from)}.` : `${nameOf(by)} occupied ${regionName(id)}.`, from && fac(s, from).human ? 'bad' : F.human ? 'good' : 'war', id, by);
  if (from) {
    addTension(s, 0.35, out);
    afterLoss(s, from, by, id, out);
  }
  checkOver(s, out);
}

/** A power has lost a region, one way or another: move the government, or end it. */
export function afterLoss(s: GameState, f: FactionId, by: FactionId | null, id: string, out: Out) {
  const F = fac(s, f);
  const left = regionsOf(s, f);
  if (!left.length) {
    F.alive = false;
    for (const sea of Object.values(s.seas)) delete sea.fleets[f];
    for (const x of s.order) if (x !== f) s.pacts[key(f, x)] = { war: 0, trade: false, nap: 0, ally: false, truce: 0 };
    s.inbox = s.inbox.filter((p) => p.from !== f && p.against !== f);
    if (s.council?.target === f) s.council = null;
    F.olympusDue = F.doomsday = F.hegemony = 0;
    out.push({ e: 'eliminated', faction: f, by });
    log(s, `${FACTIONS[f].name} has ceased to exist.`, F.human ? 'bad' : 'alert', id, f);
    addTension(s, 3, out);
    if (F.human) finish(s, { kind: 'eliminated', winner: null, turn: s.turn }, out);
    return;
  }
  if (F.capital === id) {
    const next = left.reduce((a, b) => (REGION[b]!.industry + (s.regions[b]!.home === f ? 3 : 0) > REGION[a]!.industry + (s.regions[a]!.home === f ? 3 : 0) ? b : a));
    F.capital = next;
    F.exhaustion = clamp(F.exhaustion + 14, 0, 100);
    for (const x of left) s.regions[x]!.unrest = clamp(s.regions[x]!.unrest + 10, 0, 100);
    if (by) out.push({ e: 'capital', of: f, by, region: id, moved: next });
    log(s, `${nameOf(f)} has lost its capital. The government is now in ${regionName(next)}.`, F.human ? 'bad' : 'alert', id, f);
    addTension(s, 4, out);
  }
  if (F.olympusAt === id) {
    scrub(F);
    out.push({ e: 'note', text: `Project OLYMPUS has been set back. ${nameOf(f)} lost its launch site.`, tone: F.human ? 'bad' : 'good', at: id });
  }
}

// ---- the bomb --------------------------------------------------------------------------
export function strikeLands(s: GameState, k: Strike, out: Out) {
  const r = s.regions[k.target]!;
  const owner = r.owner;
  const stopped = owner !== k.by && chance(s, interceptChance(s, k.target, k.type, k.by));
  if (stopped) {
    out.push({ e: 'impact', strike: k, intercepted: true, dead: 0, region: k.target });
    log(s, `A ${MISSILES[k.type].name} was intercepted over ${regionName(k.target)}.`, owner && fac(s, owner).human ? 'good' : 'alert', k.target, k.by);
    return;
  }
  const dead = detonate(s, k.type, k.target);
  out.push({ e: 'impact', strike: k, intercepted: false, dead, region: k.target });
  log(s, k.type === 'cruise' ? `A cruise missile struck ${regionName(k.target)}.` : k.type === 'plague' ? `A contagion is loose in ${regionName(k.target)}.` : `${regionName(k.target)} was hit by a ${MISSILES[k.type].name}. ${dead.toFixed(1)} million dead.`, owner && fac(s, owner).human ? 'bad' : 'alert', k.target, k.by);
  const atomic = k.type === 'nuke' || k.type === 'thermo';
  if (atomic) {
    if (!s.firstStrike) s.firstStrike = k.by;
    fac(s, k.by).stats.nukes++;
    for (const x of rivals(s, k.by)) {
      if (x === owner) remember(s, x, k.by, 'nuked', 'Burned our cities', -45, 80);
      else remember(s, x, k.by, 'nuker', 'Uses nuclear weapons', atWar(s, x, owner) ? -5 : -13, 45);
    }
  } else if (owner && owner !== k.by) remember(s, owner, k.by, k.type === 'plague' ? 'plague' : 'missiles', k.type === 'plague' ? 'Released a plague' : 'Fired missiles at us', k.type === 'plague' ? -30 : -6, 60);
  addTension(s, MISSILES[k.type].tension, out);
  addWinter(s, MISSILES[k.type].winter, out);
}

/** The physical effect of a warhead. Returns the dead, in millions. */
export function detonate(s: GameState, type: MissileType, id: string): number {
  const r = s.regions[id]!;
  const pop = Math.max(0, REGION[id]!.pop - r.dead);
  const share = { cruise: 0.27, nuke: 0.65, thermo: 0.9, plague: 0.3 }[type];
  const toll = { cruise: [0.0004, 0.002], nuke: [0.14, 0.26], thermo: [0.38, 0.56], plague: [0.03, 0.07] }[type] as [number, number];
  decimate(s, id, share, type === 'plague' ? ['infantry'] : undefined);
  const dead = Math.round(pop * range(s, toll[0], toll[1]) * 100) / 100;
  r.dead += dead;
  if (type === 'cruise') {
    wreck(s, id);
    r.ruin = clamp(r.ruin + 10, 0, 100);
    r.unrest = clamp(r.unrest + 4, 0, 100);
  } else if (type === 'plague') {
    r.plague = has(s, r.owner, 'contagion') ? 2 : 6;
    r.unrest = clamp(r.unrest + 14, 0, 100);
  } else {
    const p = type === 'nuke' ? 0.6 : 0.9;
    for (const b of Object.keys(r.buildings) as BuildingType[]) for (let i = lvl(r, b); i > 0; i--) if (chance(s, p)) wreck(s, id, b);
    r.ruin = clamp(r.ruin + (type === 'nuke' ? 60 : 100), 0, 100);
    r.radiation = Math.max(r.radiation, type === 'nuke' ? 6 : 10);
    r.unrest = clamp(r.unrest + 22, 0, 100);
    if (type === 'thermo') {
      for (const l of LINKS[id]!) {
        const n = s.regions[l.to]!;
        decimate(s, l.to, 0.2);
        n.radiation = Math.max(n.radiation, 3);
        n.ruin = clamp(n.ruin + 15, 0, 100);
        n.dead += Math.max(0, REGION[l.to]!.pop - n.dead) * 0.04;
      }
    }
  }
  return dead;
}

// ---- war and peace -------------------------------------------------------------------------
export function startWar(s: GameState, by: FactionId, on: FactionId, out: Out, joining = false) {
  const p = pact(s, by, on);
  if (p.war || by === on) return;
  const betrayal = p.ally || p.nap >= s.turn;
  s.pacts[key(by, on)] = { war: s.turn, trade: false, nap: 0, ally: false, truce: 0 };
  fac(s, by).lastWar = s.turn;
  s.inbox = s.inbox.filter((x) => !(x.from === by && fac(s, on).human) && !(x.from === on && fac(s, by).human));
  out.push({ e: 'war', by, on, betrayal });
  log(s, joining ? `${nameOf(by)} has joined the war against ${nameOf(on)}.` : `${nameOf(by)} has declared war on ${nameOf(on)}.`, fac(s, on).human ? 'bad' : 'war', FACTIONS[on].capital, by);
  if (!joining) remember(s, on, by, 'war', 'Started a war with us', -18, 45);
  if (betrayal) {
    fac(s, by).stats.betrayals++;
    remember(s, on, by, 'betrayal', 'Betrayed us', -40, 70);
  }
  addTension(s, (joining ? 0.8 : 2.6) + (betrayal ? 3 : 0), out);
  for (const x of rivals(s, by)) {
    if (x === on) continue;
    if (atWar(s, x, on)) remember(s, x, by, 'friend', 'Fights our enemy', 10, 24);
    else if (!joining) remember(s, x, by, 'warmonger', betrayal ? 'Cannot be trusted' : 'Warmonger', betrayal ? -12 : -5, 36);
  }
  if (joining) return;
  // Allies of the victim are bound to answer. A human ally is asked; the rest keep their word unless they are bound to both sides.
  // A truce with the attacker excuses anybody, and nobody holds it against them.
  for (const x of rivals(s, on)) {
    if (x === by || !allied(s, x, on) || atWar(s, x, by)) continue;
    if (truceLeft(s, x, by)) {
      if (fac(s, x).human) out.push({ e: 'note', text: `Your truce with ${FACTIONS[by].short} keeps you out of ${nameOf(on)}\u2019s war`, tone: 'neutral' });
      continue;
    }
    if (allied(s, x, by) || (!fac(s, x).human && pact(s, x, by).nap >= s.turn)) remember(s, x, by, 'torn', 'Attacked our ally', -20, 40);
    else if (fac(s, x).human) {
      const line = pick(s, FACTIONS[on].lines.war_on_me);
      const proposal = { id: s.nextId++, from: on, kind: 'joinwar' as const, amount: 0, against: by, line };
      s.inbox.push(proposal);
      out.push({ e: 'proposal', proposal });
    } else if (enemies(s, x).length < 2) startWar(s, x, by, out, true);
    else {
      // Already stretched thin: they send their regrets.
      remember(s, on, x, 'absent', 'Did not come to our aid', -10, 30);
      out.push({ e: 'refused', by: x, to: on, kind: 'joinwar' });
    }
  }
}

export function makePeace(s: GameState, a: FactionId, b: FactionId, ceded: { region: string; to: FactionId }[], out: Out, truce = 8) {
  s.pacts[key(a, b)] = { war: 0, trade: false, nap: 0, ally: false, truce: s.turn + truce };
  // Missiles in the air between them are called off before any ground changes hands, or one would land on its own side.
  s.strikes = s.strikes.filter((k) => !((k.by === a && s.regions[k.target]!.owner === b) || (k.by === b && s.regions[k.target]!.owner === a)));
  for (const { region, to } of ceded) cede(s, region, to, out);
  for (const k of Object.keys(s.flags)) if (k.startsWith('from:') && (k.endsWith(`:${a}`) || k.endsWith(`:${b}`))) { const o = s.regions[k.split(':')[1]!]!.owner; if (o === a || o === b) delete s.flags[k]; }
  for (const x of [a, b]) {
    if (!fac(s, x).alive) continue;
    fac(s, x).exhaustion = Math.max(0, fac(s, x).exhaustion - 18);
    const other = x === a ? b : a;
    remember(s, x, other, 'war', 'The last war', 8, 45);
    evictFleets(s, x);
  }
  out.push({ e: 'peace', a, b, ceded: ceded.map((c) => c.region) });
  log(s, `${nameOf(a)} and ${nameOf(b)} have signed a peace.`, 'good');
  if (ceded.length) checkOver(s, out);
}

/** Hand a region over by treaty: the garrison marches home first. */
export function cede(s: GameState, id: string, to: FactionId, out: Out) {
  const r = s.regions[id]!;
  const from = r.owner;
  if (!from || from === to) return;
  const home = regionsOf(s, from).filter((x) => x !== id);
  if (!home.length) return;
  const refuge = s.regions[home.find((x) => LINKS[id]!.some((l) => l.to === x)) ?? home[0]!]!;
  // The march home is their move for this turn.
  for (const u of LAND_UNITS) { refuge.army[u] += r.army[u]; refuge.spent[u] += r.army[u]; }
  r.owner = to;
  r.army = stack({ infantry: 2 });
  r.spent = stack({ infantry: 2 });
  r.unrest = r.home === to ? 5 : 40;
  r.taken = s.turn;
  for (const k of Object.keys(s.flags)) if (k.startsWith(`from:${id}:`)) delete s.flags[k];
  log(s, `${regionName(id)} was ceded to ${nameOf(to)}.`, 'neutral', id, to);
  afterLoss(s, from, to, id, out);
}

/** Ships may share a sea in peace, so nothing moves; kept as one place to change that rule. */
function evictFleets(s: GameState, f: FactionId) {
  for (const sea of Object.values(s.seas)) if (sea.fleets[f] && count(sea.fleets[f]!.ships) === 0) delete sea.fleets[f];
}

export function sink(s: GameState, sea: string, f: FactionId, lost: Partial<Record<string, number>>): number {
  const v = s.seas[sea]!.fleets[f];
  if (!v) return 0;
  let n = 0;
  for (const u of SEA_UNITS) {
    const k = Math.min(v.ships[u], lost[u] ?? 0);
    v.ships[u] -= k;
    v.spent[u] = Math.min(v.spent[u], v.ships[u]);
    n += k;
  }
  if (!count(v.ships)) delete s.seas[sea]!.fleets[f];
  return n;
}
export function berth(s: GameState, sea: string, f: FactionId) {
  return (s.seas[sea]!.fleets[f] ??= { ships: fleet(), spent: fleet() });
}

// ---- endings ------------------------------------------------------------------------------------
export function checkOver(s: GameState, out: Out) {
  if (s.outcome) return;
  const all = living(s);
  if (all.length === 1) return finish(s, { kind: 'survivor', winner: all[0]!, turn: s.turn }, out);
  for (const f of all) {
    const goal = conquestGoal(s, f);
    const n = regionsOf(s, f).length;
    if (n >= goal) return finish(s, { kind: 'conquest', winner: f, turn: s.turn }, out);
    const k = `warn:conquest:${f}`;
    if (goal - n <= 5 && !s.flags[k]) {
      s.flags[k] = s.turn;
      out.push({ e: 'warning', kind: 'conquest', by: f, left: goal - n });
      log(s, `${nameOf(f)} is ${goal - n} region${goal - n === 1 ? '' : 's'} from ruling the world.`, fac(s, f).human ? 'good' : 'alert', undefined, f);
    } else if (goal - n > 7) delete s.flags[k];
  }
}

/** Once a round: the slow victories. */
export function tallyVictories(s: GameState, out: Out) {
  for (const f of living(s)) {
    const F = fac(s, f);
    if (resourceShare(s, f) >= HEGEMONY_SHARE) {
      F.hegemony++;
      const left = HEGEMONY_TURNS - F.hegemony;
      if (left <= 0) return finish(s, { kind: 'hegemony', winner: f, turn: s.turn }, out);
      out.push({ e: 'warning', kind: 'hegemony', by: f, left });
      log(s, `${nameOf(f)} controls half the world's resources. ${left} turn${left === 1 ? '' : 's'} until that is permanent.`, F.human ? 'good' : 'alert', undefined, f);
    } else F.hegemony = 0;
  }
  if (s.options.maxTurns && s.turn >= s.options.maxTurns) {
    if (s.flags.survive) return finish(s, { kind: 'objective', winner: s.player, turn: s.turn }, out);
    if (s.flags.deadline) return finish(s, { kind: 'failed', winner: null, turn: s.turn }, out);
    const best = living(s).reduce((a, b) => (score(s, b) > score(s, a) ? b : a));
    finish(s, { kind: 'score', winner: best, turn: s.turn }, out);
  }
}

export const anyWar = (s: GameState) => living(s).some((f) => enemies(s, f).length > 0);
