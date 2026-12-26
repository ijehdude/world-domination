import { EVENTS } from '../content/events';
import { OPS } from '../content/ops';
import { REGION } from '../content/regions';
import { BUILDINGS, LAND_UNITS, MISSILES, SEA_UNITS, UNITS } from '../content/units';
import { TECH } from '../content/techs';
import { PORTS, within } from './map';
import {
  airRange, allied, annexCost, annexedNow, annexLimit, atWar, buildCost, canRaise, canResearch, connected, count, fac, ground, has, hostile, lvl, missileCost, NOTICE, nukesAllowed, OLYMPUS_COST, OLYMPUS_TECHS, pact, readyOf, recruitCap, regionName, route, SAT_COST, sailRange,
  seaOpen, seaSteps, silos, slots, spaceport, STORAGE, touches, truceLeft, unitCost, usedSlots,
} from './rules';
import type { Command, FactionId, Fleet, GameState, ProposalKind } from './types';

export const CARRIER_WINGS = 2;
export const CHARM_COST = 6;
export const readyShips = (s: GameState, f: FactionId, sea: string): Fleet => {
  const v = s.seas[sea]?.fleets[f];
  return { warship: 0, submarine: 0, carrier: 0, ...(v ? Object.fromEntries(SEA_UNITS.map((u) => [u, Math.max(0, v.ships[u] - v.spent[u])])) : {}) };
};
/** Prices move with demand; buying a lot at once costs more. */
export function marketPrice(s: GameState, f: FactionId, good: 'oil' | 'rares', n: number): number {
  const base = s.market[good];
  const edge = f === 'syndicate' ? 0.85 : 1;
  const slope = good === 'oil' ? 0.012 : 0.03;
  let total = 0;
  for (let i = 0; i < Math.abs(n); i++) total += n > 0 ? base * edge * (1 + slope * i) : (base * 0.6 * (1 - Math.min(0.7, slope * i))) / edge;
  return Math.round(total);
}
export const lanceCost = 1;

const truceText = (n: number, whose = 'A') => `${whose} truce holds for ${n} more turn${n === 1 ? '' : 's'}`;
/** A number of things: whole, and at least `min`. */
const whole = (n: number, min: number) => Number.isInteger(n) && n >= min;
/** Whole units, and no more than are ready to go. */
const ready = <U extends string>(want: Partial<Record<U, number>>, have: Record<U, number>, kinds: readonly U[]) => kinds.every((u) => whole(want[u] ?? 0, 0) && (want[u] ?? 0) <= have[u]);
const need = (have: number, want: number, what: string) => (have < want ? `Needs ${want} ${what} (you have ${Math.floor(have)})` : null);

function checkProposal(s: GameState, f: FactionId, to: FactionId, kind: ProposalKind, against?: FactionId, amount = 0): string | null {
  if (to === f || !s.factions[to]?.alive) return 'Nobody is answering';
  if (!whole(amount, 0)) return 'Choose an amount';
  const p = pact(s, f, to);
  if (kind === 'peace') return s.flags.total && (fac(s, f).human || fac(s, to).human) ? 'They have sworn to finish this' : p.war ? (amount > 0 ? need(fac(s, f).funds, amount, 'funds') : null) : 'You are not at war';
  if (p.war) return 'You are at war';
  if (kind === 'trade') return p.trade ? 'You already have a trade pact' : null;
  if (kind === 'nap') return p.ally ? 'You are already allies' : p.nap >= s.turn ? 'A pact is already in force' : null;
  if (kind === 'alliance') return p.ally ? 'You are already allies' : null;
  if (kind === 'demand') {
    if (p.ally) return 'One does not extort allies. Openly';
    if ((s.flags[`demand:${f}:${to}`] ?? -99) > s.turn - 6) return 'You have already squeezed them recently';
    return amount > 0 ? null : 'Ask for something';
  }
  if (!against || !s.factions[against]?.alive || against === to || against === f) return 'Choose a target';
  if (!atWar(s, f, against)) return 'You must be at war with the target yourself';
  if (atWar(s, to, against)) return 'They are already fighting them';
  const calm = truceLeft(s, to, against);
  if (calm) return truceText(calm, 'Their');
  return amount > 0 ? need(fac(s, f).funds, amount, 'funds') : null;
}

/** Why a command is not allowed right now, in words fit for a tooltip, or null if it is. */
export function check(s: GameState, f: FactionId, c: Command): string | null {
  if (s.outcome) return 'The game is over';
  if (s.active !== f) return 'It is not your turn';
  const F = fac(s, f);
  const mine = (id: string) => s.regions[id]?.owner === f;
  const afford = (x: { funds: number; rares: number }) => need(F.funds, x.funds, 'funds') ?? need(F.rares, x.rares, 'rares');
  const order = () => (F.orders < 1 ? 'No Orders left this turn' : null);

  switch (c.type) {
    case 'recruit': {
      if (!mine(c.region)) return 'Not your region';
      if (!whole(c.n, 1)) return 'Choose how many';
      const u = UNITS[c.unit];
      if (u.tech && !has(s, f, u.tech)) return `Requires ${TECH[u.tech]!.name}`;
      const r = s.regions[c.region]!;
      if (r.radiation) return 'The region is irradiated';
      if (!canRaise(s, c.region)) return 'Too much unrest to recruit here';
      if (recruitCap(s, c.region) < c.n) return r.raised >= 90 ? 'Newly taken. Recruiting starts next turn' : 'Barracks are full this turn';
      const x = unitCost(f, c.unit);
      return afford({ funds: x.funds * c.n, rares: x.rares * c.n });
    }
    case 'launchShip': {
      if (!mine(c.region)) return 'Not your region';
      const r = s.regions[c.region]!;
      if (!lvl(r, 'shipyard')) return 'Requires a Shipyard';
      const u = UNITS[c.unit];
      if (u.tech && !has(s, f, u.tech)) return `Requires ${TECH[u.tech]!.name}`;
      if (!PORTS[c.region]!.includes(c.sea)) return 'No port on that sea';
      if (!seaOpen(s, f, c.sea)) return 'The port is blockaded';
      if (!canRaise(s, c.region)) return 'Too much unrest to work the yards';
      if (recruitCap(s, c.region) < 2) return 'The yards are busy this turn';
      return afford(unitCost(f, c.unit));
    }
    case 'build': {
      if (!mine(c.region)) return 'Not your region';
      const b = BUILDINGS[c.building];
      const r = s.regions[c.region]!;
      if (b.tech && !has(s, f, b.tech)) return `Requires ${TECH[b.tech]!.name}`;
      if (c.building === 'rig' && !REGION[c.region]!.oil) return 'No oil here';
      if (c.building === 'mine' && !REGION[c.region]!.rares) return 'No deposits here';
      if (c.building === 'shipyard' && !PORTS[c.region]!.length) return 'No coast';
      if (lvl(r, c.building) >= b.max) return 'Already at maximum';
      if (usedSlots(r) >= slots(c.region)) return 'No room left to build';
      if (r.radiation) return 'The region is irradiated';
      if (r.unrest >= 65) return 'Too much unrest to build here';
      return afford(buildCost(f, c.building, lvl(r, c.building)));
    }
    case 'move': {
      if (!mine(c.from) || !mine(c.to)) return 'Both regions must be yours';
      if (c.from === c.to) return 'Already there';
      if (!count(c.units)) return 'Choose some units';
      if (!ready(c.units, readyOf(s.regions[c.from]!), LAND_UNITS)) return 'Those units have already acted';
      return connected(s, f, c.from).has(c.to) ? null : 'No safe route there';
    }
    case 'attack': {
      const { target, from, air } = c.plan;
      if (!s.regions[target]) return 'No such place';
      if (mine(target)) return 'That is already yours';
      if (!hostile(s, f, target)) return allied(s, f, s.regions[target]!.owner) ? 'They are your allies' : 'You are not at war with them';
      if (!from.some((x) => ground(x.units) > 0)) return 'Needs ground forces to take territory';
      for (const x of from) {
        if (!mine(x.region)) return 'Not your region';
        if (!route(s, f, x.region, target)) return `${regionName(x.region)} cannot reach the target`;
        if (!ready(x.units, readyOf(s.regions[x.region]!), LAND_UNITS)) return 'Those units have already acted';
        if (x.units.air) return 'Air Wings join as support';
      }
      for (const x of air) {
        if (!mine(x.region) || readyOf(s.regions[x.region]!).air < x.n || x.n < 0) return 'Those aircraft have already flown';
        if (!within(x.region, airRange(s, f)).includes(target)) return 'Target is out of range';
      }
      return order();
    }
    case 'airstrike': {
      if (!s.regions[c.target] || mine(c.target) || !hostile(s, f, c.target)) return 'Not a hostile target';
      if (!whole(c.n, 1)) return 'Choose some aircraft';
      if (c.from.region) {
        if (!mine(c.from.region) || readyOf(s.regions[c.from.region]!).air < c.n) return 'No Air Wings ready there';
        if (!within(c.from.region, airRange(s, f)).includes(c.target)) return 'Target is out of range';
      } else if (c.from.sea) {
        if (readyShips(s, f, c.from.sea).carrier * CARRIER_WINGS < c.n) return 'No Carriers ready there';
        if (!within(c.from.sea, has(s, f, 'stealth') ? 2 : 1).includes(c.target)) return 'Target is out of range';
      } else return 'Choose where to launch from';
      return order();
    }
    case 'sail': {
      if (!count(c.ships)) return 'Choose some ships';
      if (!ready(c.ships, readyShips(s, f, c.from), SEA_UNITS)) return 'Those ships have already sailed';
      if (!sailRange(s, f, c.from).includes(c.to)) return 'Too far to sail this turn';
      return seaOpen(s, f, c.to) ? null : 'Enemy ships are in the way. Attack them instead';
    }
    case 'engage': {
      if (!atWar(s, f, c.enemy)) return 'You are not at war with them';
      if (!count(s.seas[c.sea]?.fleets[c.enemy]?.ships ?? {})) return 'No enemy ships there';
      if (!count(readyShips(s, f, c.from))) return 'No ships ready there';
      if (c.ships && !count(c.ships)) return 'Choose some ships';
      if (c.ships && !ready(c.ships, readyShips(s, f, c.from), SEA_UNITS)) return 'Those ships have already sailed';
      if (c.from !== c.sea && !seaSteps(s, f, c.from).includes(c.sea)) return 'Too far away';
      return order();
    }
    case 'annex': {
      if (s.regions[c.region]?.owner !== null) return 'Only independent regions can be annexed';
      if (!touches(s, f, c.region)) return 'Must border your territory or share a sea';
      if (annexedNow(s, f) >= annexLimit(s, f)) return annexLimit(s, f) > 1 ? 'Two annexations per turn' : 'One annexation per turn';
      const x = annexCost(s, f, c.region);
      if (c.pay === 'funds') return f === 'syndicate' ? need(F.funds, x.funds, 'funds') : 'Only the Meridian Syndicate buys countries outright';
      return need(F.influence, x.influence, 'influence');
    }
    case 'research':
      return has(s, f, c.tech) ? 'Already known' : canResearch(s, f, c.tech) ? null : 'Research the previous tier first';
    case 'arm': {
      const m = MISSILES[c.missile];
      if (!has(s, f, m.tech)) return `Requires ${TECH[m.tech]!.name}`;
      if (!s.options.nukes && c.missile !== 'cruise') return 'Banned in this game';
      const cap = silos(s, f) * 3;
      if (!cap) return 'Requires a Missile Silo';
      if (count(F.arsenal) >= cap) return `Silos are full (${cap})`;
      return afford(missileCost(s, f, c.missile));
    }
    case 'launch': {
      if (F.arsenal[c.missile] < 1) return 'None in the arsenal';
      if (!nukesAllowed(s, c.missile)) return `Locked until DEFCON ${MISSILES[c.missile].defcon}`;
      if (F.launched >= silos(s, f)) return 'Every silo has fired this turn';
      if (mine(c.target)) return 'That is your own territory';
      return hostile(s, f, c.target) ? null : 'You are not at war with them';
    }
    case 'satellite': {
      if (!has(s, f, 'orbital')) return `Requires ${TECH.orbital!.name}`;
      if (!spaceport(s, f)) return 'Requires a Spaceport';
      if (F.sats[c.kind]) return 'Already in orbit';
      if (c.kind === 'lance' && !has(s, f, 'lance')) return `Requires ${TECH.lance!.name}`;
      return afford(SAT_COST[c.kind]);
    }
    case 'lance': {
      if (!F.sats.lance) return 'No Orbital Lance in orbit';
      if (F.lanceReady > s.turn) return `Recharging. Ready in ${F.lanceReady - s.turn} turn${F.lanceReady - s.turn === 1 ? '' : 's'}`;
      if (mine(c.target) || !hostile(s, f, c.target)) return 'Not a hostile target';
      return order();
    }
    case 'olympus': {
      if (!has(s, f, 'orbital')) return `Requires ${TECH.orbital!.name}`;
      if (F.techs.length < OLYMPUS_TECHS) return `Requires ${OLYMPUS_TECHS} technologies (you have ${F.techs.length})`;
      if (!spaceport(s, f)) return 'Requires a Spaceport';
      if (F.olympusDue) return 'A stage is already under construction';
      if (F.olympus >= 3) return 'Project OLYMPUS is complete';
      return afford(OLYMPUS_COST);
    }
    case 'covert': {
      const op = OPS[c.op];
      if (c.target === f || !s.factions[c.target]?.alive) return 'Choose a target';
      if (F.agents < 1) return 'No agents available';
      if (op.needs === 'region' && (!c.region || s.regions[c.region]?.owner !== c.target)) return 'Choose one of their regions';
      if (c.op === 'sabotage' && !usedSlots(s.regions[c.region!]!)) return 'Nothing there to sabotage';
      if (op.needs === 'other' && (!c.other || c.other === f || c.other === c.target || !s.factions[c.other]?.alive)) return 'Choose who to blame';
      if (c.op === 'steal' && !fac(s, c.target).techs.some((t) => !has(s, f, t))) return 'They know nothing you do not';
      return need(F.influence, covertCost(f, c.op), 'influence');
    }
    case 'market': {
      if (!c.n || !Number.isInteger(c.n)) return 'Choose an amount';
      if (c.n > 0) return F[c.good] + c.n > STORAGE[c.good] ? `No room to store it. You can hold ${STORAGE[c.good]}` : need(F.funds, marketPrice(s, f, c.good, c.n), 'funds');
      return need(F[c.good], -c.n, c.good);
    }
    case 'gift':
      return c.to === f || !s.factions[c.to]?.alive ? 'Nobody is answering' : atWar(s, f, c.to) ? 'You are at war' : !whole(c.amount, 1) ? 'Choose an amount' : need(F.funds, c.amount, 'funds');
    case 'charm':
      return c.to === f || !s.factions[c.to]?.alive ? 'Nobody is answering' : atWar(s, f, c.to) ? 'You are at war' : s.flags[`charm:${f}:${c.to}`] === s.turn ? 'You visited this month already' : need(F.influence, CHARM_COST, 'influence');
    case 'denounce':
      return c.to === f || !s.factions[c.to]?.alive ? 'Nobody is listening' : allied(s, f, c.to) ? 'They are your ally' : (s.flags[`denounce:${f}:${c.to}`] ?? -99) > s.turn - 5 ? 'You said all that recently' : null;
    case 'declare': {
      if (c.on === f || !s.factions[c.on]?.alive) return 'Choose a target';
      if (atWar(s, f, c.on)) return 'You are already at war';
      const calm = truceLeft(s, f, c.on);
      return calm ? truceText(calm) : null;
    }
    case 'propose':
      return checkProposal(s, f, c.to, c.kind, c.against, c.amount);
    case 'cancel': {
      if (c.to === f || !s.factions[c.to]?.alive) return 'There is nothing to cancel';
      const p = pact(s, f, c.to);
      if (c.kind === 'nap' && p.nap >= s.turn && p.nap <= s.turn + NOTICE) return 'It is already running out';
      return (c.kind === 'trade' ? p.trade : c.kind === 'nap' ? p.nap >= s.turn : p.ally) ? null : 'There is nothing to cancel';
    }
    case 'respond': {
      const p = s.inbox.find((x) => x.id === c.id);
      if (!p || !F.human) return 'That offer has expired';
      if (c.accept && p.kind === 'demand') return need(F.funds, p.amount, 'funds');
      return null;
    }
    case 'vote':
      if (!s.council || !F.human) return 'The Council is not in session';
      return whole(c.spend, 0) ? need(F.influence, c.spend, 'influence') : 'Choose an amount';
    case 'choose': {
      const e = s.event && EVENTS[s.event.id];
      if (!e) return 'Nothing to decide';
      const o = e.options[c.option];
      if (!o) return 'No such option';
      return o.cost ? (need(F.funds, o.cost.funds ?? 0, 'funds') ?? need(F.influence, o.cost.influence ?? 0, 'influence') ?? need(F.rares, o.cost.rares ?? 0, 'rares') ?? need(F.oil, o.cost.oil ?? 0, 'oil')) : null;
    }
    case 'pass':
      return F.human && s.event ? 'There is a decision waiting' : null;
  }
}
export const covertCost = (f: FactionId, op: keyof typeof OPS) => Math.round(OPS[op].cost * (f === 'front' && op === 'incite' ? 0.5 : 1));
