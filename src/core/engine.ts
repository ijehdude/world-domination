import { EVENTS, filler } from '../content/events';
import { FACTIONS } from '../content/factions';
import { AGENT_REST, OPS } from '../content/ops';
import { BUILDINGS, LAND_UNITS, SEA_UNITS } from '../content/units';
import { check, covertCost, CHARM_COST, marketPrice, readyShips } from './check';
import { fight, setupBattle, setupNaval } from './combat';
import { covertChance, opinion, remember, weigh } from './diplomacy';
import { addTension, berth, capture, checkOver, decimate, learn, log, makePeace, sink, startWar, strikeLands, wreck, type Out } from './effects';
import { LINKS } from './map';
import { snapshot } from './setup';
import { allied, annexCost, annexedNow, atWar, buildCost, count, fac, has, lvl, missileCost, NOTICE, OLYMPUS_COST, OLYMPUS_TURNS, pact, regionName, rivals, SAT_COST, spaceport, stack, techCost, truceLeft, unitCost } from './rules';
import { chance, pick, rand } from './rng';
import type { AttackPlan, BattleReport, Command, FactionId, GameEvent, GameState, Proposal, Stack } from './types';
import { beginTurn, drawEvent, resolveCouncil, withdraws, worldPhase } from './world';

export class IllegalCommand extends Error {}
type Of<T extends Command['type']> = Extract<Command, { type: T }>;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** The only way anything ever changes. Mutates the state, returns what happened in order. */
export function apply(s: GameState, c: Command): GameEvent[] {
  const f = s.active;
  const why = check(s, f, c);
  if (why) throw new IllegalCommand(`${c.type}: ${why}`);
  const out: Out = [];
  (HANDLERS[c.type] as (s: GameState, f: FactionId, c: Command, out: Out) => void)(s, f, c, out);
  if (s.outcome) snapshot(s); // the last frame of the story is the one that ended it
  return out;
}

const HANDLERS: { [T in Command['type']]: (s: GameState, f: FactionId, c: Of<T>, out: Out) => void } = {
  // ---- building up -------------------------------------------------------------------
  recruit(s, f, c, out) {
    const F = fac(s, f);
    const x = unitCost(f, c.unit);
    const r = s.regions[c.region]!;
    F.funds -= x.funds * c.n;
    F.rares -= x.rares * c.n;
    r.army[c.unit] += c.n;
    r.spent[c.unit] += c.n;
    r.raised += c.n;
    F.stats.built += c.n;
    out.push({ e: 'recruit', by: f, region: c.region, unit: c.unit, n: c.n });
  },
  launchShip(s, f, c, out) {
    const F = fac(s, f);
    const x = unitCost(f, c.unit);
    F.funds -= x.funds;
    F.rares -= x.rares;
    const v = berth(s, c.sea, f);
    v.ships[c.unit]++;
    v.spent[c.unit]++;
    s.regions[c.region]!.raised += 2;
    F.stats.built++;
    out.push({ e: 'recruit', by: f, region: c.region, unit: c.unit, n: 1, sea: c.sea });
  },
  build(s, f, c, out) {
    const F = fac(s, f);
    const r = s.regions[c.region]!;
    const x = buildCost(f, c.building, lvl(r, c.building));
    F.funds -= x.funds;
    F.rares -= x.rares;
    r.buildings[c.building] = lvl(r, c.building) + 1;
    out.push({ e: 'build', by: f, region: c.region, building: c.building });
    if (c.building === 'silo' || c.building === 'spaceport') log(s, `${FACTIONS[f].short} built a ${BUILDINGS[c.building].name} in ${regionName(c.region)}.`, F.human ? 'neutral' : 'alert', c.region, f);
  },
  research(s, f, c, out) {
    const F = fac(s, f);
    F.research = c.tech;
    const cost = techCost(s, f, c.tech);
    if (F.progress >= cost) {
      F.progress -= cost;
      learn(s, f, c.tech, out);
    }
  },
  market(s, f, c) {
    const F = fac(s, f);
    const p = marketPrice(s, f, c.good, c.n);
    F.funds += c.n > 0 ? -p : p;
    F[c.good] = Math.round((F[c.good] + c.n) * 10) / 10;
    const base = c.good === 'oil' ? 6 : 16;
    s.market[c.good] = Math.round(clamp(s.market[c.good] * (1 + c.n * (c.good === 'oil' ? 0.006 : 0.015)), base * 0.5, base * 3) * 10) / 10;
  },

  // ---- moving and fighting -----------------------------------------------------------------
  move(s, f, c, out) {
    const a = s.regions[c.from]!;
    const b = s.regions[c.to]!;
    const moved: Partial<Stack> = {};
    for (const u of LAND_UNITS) {
      const n = c.units[u] ?? 0;
      if (!n) continue;
      a.army[u] -= n;
      b.army[u] += n;
      b.spent[u] += n;
      moved[u] = n;
    }
    out.push({ e: 'move', by: f, from: c.from, to: c.to, units: moved });
  },
  attack(s, f, c, out) {
    const plan = c.plan;
    const F = fac(s, f);
    const T = s.regions[plan.target]!;
    const foe = T.owner;
    F.orders--;
    const setup = setupBattle(s, f, plan);
    const report = fight(s, setup);
    out.push({ e: 'battle', by: f, on: foe, region: plan.target, from: plan.from.map((x) => x.region), via: setup.via, report });

    // Everyone who took part is spent; the dead come off evenly across the regions that sent them.
    const alive = settle(s, plan, report);
    const lostA = count(report.lostA);
    const lostD = count(report.lostD);
    F.stats.kills += lostD;
    F.stats.losses += lostA;
    F.exhaustion = clamp(F.exhaustion + lostA * 0.55 + (foe && !report.win ? 1 : 0), 0, 100);
    if (foe) {
      const V = fac(s, foe);
      V.stats.kills += lostA;
      V.stats.losses += lostD;
      V.exhaustion = clamp(V.exhaustion + lostD * 0.55, 0, 100);
      remember(s, foe, f, 'attack', 'Attacked us', -4, 40);
    }
    T.ruin = clamp(T.ruin + 6, 0, 100);
    if (report.win) {
      for (const x of plan.from) for (const u of LAND_UNITS) if (u !== 'air') { const n = alive[x.region]![u]; s.regions[x.region]!.army[u] -= n; s.regions[x.region]!.spent[u] -= n; }
      const arriving = stack();
      for (const x of plan.from) for (const u of LAND_UNITS) if (u !== 'air') arriving[u] += alive[x.region]![u];
      if (!foe) addTension(s, 0.35, out);
      capture(s, f, plan.target, arriving, out);
    } else {
      for (const u of LAND_UNITS) {
        T.army[u] = Math.max(0, T.army[u] - (report.lostD[u] ?? 0));
        T.spent[u] = Math.min(T.spent[u], T.army[u]);
      }
      log(s, `${FACTIONS[f].short} attacked ${regionName(plan.target)} and was thrown back.`, foe && fac(s, foe).human ? 'good' : F.human ? 'bad' : 'war', plan.target, f);
    }
  },
  airstrike(s, f, c, out) {
    const F = fac(s, f);
    const r = s.regions[c.target]!;
    F.orders--;
    let sent = c.n;
    if (c.from.region) s.regions[c.from.region]!.spent.air += sent;
    else berth(s, c.from.sea!, f).spent.carrier += Math.ceil(sent / 2);
    const quality = (has(s, f, 'jet_age') ? 1.25 : 1) * (has(s, f, 'precision') ? 1.4 : 1);
    const guns = (lvl(r, 'flak') * 0.2 + r.army.air * 0.1 + 0.03) * (has(s, f, 'stealth') ? 0.5 : 1) * (has(s, f, 'jet_age') ? 0.8 : 1);
    let lost = 0;
    for (let i = 0; i < sent; i++) if (chance(s, clamp(guns, 0, 0.7))) lost++;
    if (c.from.region) {
      s.regions[c.from.region]!.army.air -= lost;
      s.regions[c.from.region]!.spent.air -= lost;
    } else lost = Math.min(lost, sent - 1); // carrier wings are replaced from stores
    sent -= lost;
    let killed = 0;
    let wrecked = null;
    if (c.focus === 'army') {
      let hits = sent * 0.75 * quality * (0.7 + rand(s) * 0.7);
      while (hits > 0) {
        const have = LAND_UNITS.filter((u) => r.army[u] > 0 && u !== 'titan');
        if (!have.length || (hits < 1 && !chance(s, hits))) break;
        const u = pick(s, have);
        r.army[u]--;
        r.spent[u] = Math.min(r.spent[u], r.army[u]);
        killed++;
        hits--;
      }
    } else {
      for (let i = 0; i < sent; i++) if (chance(s, has(s, f, 'precision') ? 0.85 : 0.5) || (i === sent - 1 && has(s, f, 'precision') && !wrecked)) wrecked = wreck(s, c.target) ?? wrecked;
      r.ruin = clamp(r.ruin + sent * 5 * quality, 0, 100);
    }
    r.unrest = clamp(r.unrest + 3, 0, 100);
    F.stats.kills += killed;
    F.stats.losses += c.from.region ? lost : 0;
    if (r.owner) {
      fac(s, r.owner).stats.losses += killed;
      fac(s, r.owner).exhaustion = clamp(fac(s, r.owner).exhaustion + killed * 0.6 + 0.5, 0, 100);
      remember(s, r.owner, f, 'attack', 'Attacked us', -3, 40);
    }
    out.push({ e: 'airstrike', by: f, from: c.from, region: c.target, lost, sent: c.n, killed, wrecked });
    log(s, `${FACTIONS[f].short} bombed ${regionName(c.target)}.`, r.owner && fac(s, r.owner).human ? 'bad' : 'war', c.target, f);
  },
  sail(s, f, c, out) {
    transfer(s, f, c.from, c.to, c.ships);
    out.push({ e: 'sail', by: f, from: c.from, to: c.to, ships: c.ships });
  },
  engage(s, f, c, out) {
    const F = fac(s, f);
    F.orders--;
    const mine = c.ships ? { warship: 0, submarine: 0, carrier: 0, ...c.ships } : readyShips(s, f, c.from);
    const theirs = { ...s.seas[c.sea]!.fleets[c.enemy]!.ships };
    const report = fight(s, setupNaval(s, f, c.enemy, mine, theirs));
    out.push({ e: 'naval', by: f, on: c.enemy, sea: c.sea, report });
    const a = sink(s, c.from, f, report.lostA);
    const d = sink(s, c.sea, c.enemy, report.win ? theirs : report.lostD);
    F.stats.kills += d;
    F.stats.losses += a;
    fac(s, c.enemy).stats.kills += a;
    fac(s, c.enemy).stats.losses += d;
    F.exhaustion = clamp(F.exhaustion + a * 0.8, 0, 100);
    fac(s, c.enemy).exhaustion = clamp(fac(s, c.enemy).exhaustion + d * 0.8, 0, 100);
    const left = Object.fromEntries(SEA_UNITS.map((u) => [u, Math.max(0, mine[u] - (report.lostA[u] ?? 0))]));
    if (report.win && c.from !== c.sea && count(left) && !Object.entries(s.seas[c.sea]!.fleets).some(([x, v]) => atWar(s, f, x as FactionId) && count(v!.ships) > 0)) transfer(s, f, c.from, c.sea, left);
    else {
      const v = s.seas[c.from]!.fleets[f];
      if (v) for (const u of SEA_UNITS) v.spent[u] = Math.min(v.ships[u], v.spent[u] + left[u]!);
    }
    log(s, report.win ? `${FACTIONS[f].short} sank the ${FACTIONS[c.enemy].adjective} fleet.` : `${FACTIONS[f].short} attacked the ${FACTIONS[c.enemy].adjective} fleet and was driven off.`, fac(s, c.enemy).human ? (report.win ? 'bad' : 'good') : 'war', c.sea, f);
  },
  annex(s, f, c, out) {
    const F = fac(s, f);
    const r = s.regions[c.region]!;
    const x = annexCost(s, f, c.region);
    if (c.pay === 'funds') F.funds -= x.funds;
    else F.influence -= x.influence;
    F.annexed++;
    s.flags[`annex:${f}`] = s.turn * 10 + annexedNow(s, f) + 1;
    if (r.lean && r.lean !== f && s.factions[r.lean]) remember(s, r.lean, f, 'sphere', 'Moved in on our neighbours', -6, 24);
    r.owner = f;
    r.army = stack({ infantry: Math.max(1, Math.ceil(r.army.infantry * 0.6)), armor: Math.floor(r.army.armor * 0.5) });
    r.spent = stack(r.army);
    r.raised = 99;
    r.unrest = 14;
    r.taken = s.turn;
    F.stats.taken++;
    out.push({ e: 'annex', by: f, region: c.region });
    log(s, `${regionName(c.region)} has joined ${FACTIONS[f].short}${c.pay === 'funds' ? '. The price was not disclosed' : ' by treaty'}.`, F.human ? 'good' : 'neutral', c.region, f);
    checkOver(s, out);
  },

  // ---- the arsenal ----------------------------------------------------------------------------
  arm(s, f, c, out) {
    const F = fac(s, f);
    const x = missileCost(s, f, c.missile);
    F.funds -= x.funds;
    F.rares -= x.rares;
    F.arsenal[c.missile]++;
    out.push({ e: 'arm', by: f, missile: c.missile });
  },
  launch(s, f, c, out) {
    const F = fac(s, f);
    F.arsenal[c.missile]--;
    F.launched++;
    const strike = { id: s.nextId++, by: f, type: c.missile, from: launchSite(s, f, c.target), target: c.target, turn: s.turn };
    out.push({ e: 'launch', strike });
    const foe = s.regions[c.target]!.owner;
    if (c.missile === 'cruise') strikeLands(s, strike, out);
    else {
      s.strikes.push(strike);
      log(s, `${FACTIONS[f].short} has launched. Target: ${regionName(c.target)}.`, foe && fac(s, foe).human ? 'bad' : 'alert', c.target, f);
      addTension(s, 4, out);
    }
  },
  satellite(s, f, c, out) {
    const F = fac(s, f);
    F.funds -= SAT_COST[c.kind].funds;
    F.rares -= SAT_COST[c.kind].rares;
    F.sats[c.kind] = true;
    if (c.kind === 'lance') {
      F.lanceReady = s.turn + 1;
      addTension(s, 6, out);
    }
    out.push({ e: 'satellite', by: f, kind: c.kind });
    log(s, `${FACTIONS[f].short} put a ${{ recon: 'reconnaissance satellite', aegis: 'missile shield', lance: 'weapon' }[c.kind]} in orbit.`, F.human ? 'good' : 'alert', undefined, f);
  },
  lance(s, f, c, out) {
    const F = fac(s, f);
    F.orders--;
    F.lanceReady = s.turn + 3;
    out.push({ e: 'lance', by: f, target: c.target, from: spaceport(s, f) ?? F.capital });
    const r = s.regions[c.target]!;
    const killed = decimate(s, c.target, 0.5);
    F.stats.kills += killed;
    wreck(s, c.target, 'fort');
    wreck(s, c.target);
    r.ruin = clamp(r.ruin + 25, 0, 100);
    if (r.owner) remember(s, r.owner, f, 'lance', 'Burned us from orbit', -15, 60);
    addTension(s, 5, out);
    log(s, `A beam from orbit struck ${regionName(c.target)}.`, r.owner && fac(s, r.owner).human ? 'bad' : 'alert', c.target, f);
  },
  olympus(s, f, _c, out) {
    const F = fac(s, f);
    F.funds -= OLYMPUS_COST.funds;
    F.rares -= OLYMPUS_COST.rares;
    F.olympusDue = s.turn + OLYMPUS_TURNS;
    F.olympusAt = spaceport(s, f);
    out.push({ e: 'olympus', by: f, stage: F.olympus + 1, started: true });
    log(s, `${FACTIONS[f].short} has begun stage ${F.olympus + 1} of Project OLYMPUS.`, F.human ? 'good' : 'alert', F.olympusAt ?? undefined, f);
  },

  // ---- shadows --------------------------------------------------------------------------------
  covert(s, f, c, out) {
    const F = fac(s, f);
    const V = fac(s, c.target);
    const op = OPS[c.op];
    F.influence -= covertCost(f, c.op);
    F.agents--;
    F.busy.push(s.turn + AGENT_REST);
    F.opsRun++;
    const ok = chance(s, covertChance(s, f, c.target, op.chance));
    const caught = chance(s, (ok ? 0.16 : 0.6) * (has(s, f, 'cyber') ? 0.6 : 1) * (has(s, c.target, 'counterintel') ? 1.4 : 1));
    let detail = '';
    if (ok) {
      switch (c.op) {
        case 'infiltrate':
          F.intel[c.target] = s.turn + 8;
          detail = `Our people are inside. ${FACTIONS[c.target].leader} takes two sugars.`;
          break;
        case 'embezzle': {
          const n = Math.min(160, Math.round(V.funds * 0.2) + 10);
          V.funds = Math.max(0, V.funds - n);
          F.funds += n;
          detail = `${n} funds moved through eleven shell companies and a bakery.`;
          break;
        }
        case 'sabotage': {
          const b = wreck(s, c.region!);
          s.regions[c.region!]!.ruin = clamp(s.regions[c.region!]!.ruin + 8, 0, 100);
          detail = b ? `The ${BUILDINGS[b].name} in ${regionName(c.region!)} is no longer with us.` : 'There was nothing left to break.';
          break;
        }
        case 'incite': {
          const r = s.regions[c.region!]!;
          r.unrest = clamp(r.unrest + (f === 'front' ? 48 : 35), 0, 100);
          detail = `Crowds are gathering in ${regionName(c.region!)}. Unrest is now ${Math.round(r.unrest)}.`;
          break;
        }
        case 'steal': {
          const know = V.techs.filter((t) => !has(s, f, t));
          const t = pick(s, know);
          const gain = Math.round(techCost(s, f, t) * (has(s, f, 'cyber') ? 1 : 0.6));
          F.progress += gain;
          if (F.research && F.progress >= techCost(s, f, F.research)) {
            F.progress -= techCost(s, f, F.research);
            learn(s, f, F.research, out);
          }
          detail = `${gain} science, still warm.`;
          break;
        }
        case 'frame':
          remember(s, c.target, c.other!, 'framed', 'An outrage we can prove', -38, 60);
          detail = `${FACTIONS[c.target].leader} now blames ${FACTIONS[c.other!].leader}. The evidence is excellent. We made it.`;
          break;
        case 'decapitate':
          V.stunned = Math.min(3, V.stunned + 2);
          if (V.orders > 0 && s.active !== c.target) V.orders = Math.max(1, V.orders - 2);
          detail = `${FACTIONS[c.target].short} loses 2 Orders next turn while they find a new general.`;
          break;
      }
    } else detail = caught ? 'They have our agent, and our agent has told them everything.' : 'The operation failed. Nobody will ever know. Except us. And you.';
    if (caught) {
      remember(s, c.target, f, 'spies', 'Caught your spies', ok ? -10 : -14, 45);
      addTension(s, 0.3, out);
      log(s, `${FACTIONS[c.target].short} caught ${FACTIONS[f].adjective} agents.`, V.human ? 'good' : F.human ? 'bad' : 'neutral', undefined, f);
    }
    out.push({ e: 'covert', by: f, on: c.target, op: c.op, ok, caught, ...(c.region ? { region: c.region } : {}), detail });
    if (ok && V.human && !caught && c.op !== 'infiltrate') log(s, { embezzle: 'Money is missing from the treasury.', sabotage: `An explosion in ${regionName(c.region ?? '')}. Cause unknown.`, incite: `Agitators in ${regionName(c.region ?? '')}. Funding unknown.`, steal: 'Research files were copied. Culprit unknown.', frame: 'Someone is putting words in our mouth.', decapitate: 'A senior general has had an accident.' }[c.op as 'embezzle'], 'bad', c.region);
  },

  // ---- diplomacy ----------------------------------------------------------------------------------
  gift(s, f, c, out) {
    fac(s, f).funds -= c.amount;
    fac(s, c.to).funds += c.amount;
    remember(s, c.to, f, 'gift', 'Generous gifts', c.amount / 6, 30);
    out.push({ e: 'gift', by: f, to: c.to, amount: c.amount });
  },
  charm(s, f, c, out) {
    fac(s, f).influence -= CHARM_COST;
    s.flags[`charm:${f}:${c.to}`] = s.turn;
    remember(s, c.to, f, 'charm', 'State visits', 9, 27);
    out.push({ e: 'gift', by: f, to: c.to, amount: 0 });
  },
  denounce(s, f, c, out) {
    s.flags[`denounce:${f}:${c.to}`] = s.turn;
    remember(s, c.to, f, 'denounce', 'Insulted us publicly', -15, 40);
    for (const x of rivals(s, f)) if (x !== c.to) { const v = opinion(s, x, c.to); remember(s, x, f, 'words', v < 0 ? 'Says what we are thinking' : 'Insults our friends', v < -15 ? 6 : v > 20 ? -7 : 0, 20); }
    addTension(s, 1, out);
    out.push({ e: 'denounce', by: f, on: c.to });
    log(s, `${FACTIONS[f].leader} denounced ${FACTIONS[c.to].leader}.`, fac(s, c.to).human ? 'bad' : 'neutral', undefined, f);
  },
  declare(s, f, c, out) {
    startWar(s, f, c.on, out);
  },
  propose(s, f, c, out) {
    const proposal: Proposal = { id: s.nextId++, from: f, kind: c.kind, amount: c.amount ?? 0, ...(c.against ? { against: c.against } : {}), ...(c.cede?.length ? { cede: c.cede } : {}), line: lineFor(s, f, c.kind) };
    fac(s, f).lastTalk = s.turn;
    if (c.kind === 'demand') s.flags[`demand:${f}:${c.to}`] = s.turn;
    if (fac(s, c.to).human) {
      if (s.inbox.some((p) => p.from === f && p.kind === c.kind)) return;
      s.inbox.push(proposal);
      out.push({ e: 'proposal', proposal });
      return;
    }
    if (weigh(s, c.to, f, c.kind, { against: c.against, amount: c.amount, cede: c.cede }).yes) enact(s, proposal, c.to, out);
    else decline(s, proposal, c.to, out);
  },
  cancel(s, f, c, out) {
    const p = pact(s, f, c.to);
    if (c.kind === 'trade') p.trade = false;
    else {
      p.ally = false;
      p.nap = s.turn + NOTICE;
    }
    remember(s, c.to, f, 'cancel', 'Tore up an agreement', c.kind === 'alliance' ? -18 : c.kind === 'nap' ? -10 : -6, 36);
    out.push({ e: 'broken', by: f, on: c.to, kind: c.kind });
    log(s, `${FACTIONS[f].short} ended its ${{ trade: 'trade pact', nap: 'non-aggression pact', alliance: 'alliance' }[c.kind]} with ${FACTIONS[c.to].short}.`, fac(s, c.to).human ? 'bad' : 'neutral', undefined, f);
  },
  respond(s, f, c, out) {
    const p = s.inbox.find((x) => x.id === c.id)!;
    s.inbox = s.inbox.filter((x) => x.id !== c.id);
    if (!fac(s, p.from).alive) return;
    if (!stillValid(s, p, f)) out.push({ e: 'note', text: 'Events have overtaken that offer', tone: 'neutral' });
    else if (c.accept) enact(s, p, f, out);
    else decline(s, p, f, out);
  },
  vote(s, f, c, out) {
    // Nobody pays to stay silent, or to take their own name off the ballot.
    const free = c.choice === 'abstain' || withdraws(s.council, f, c.choice);
    if (!free) fac(s, f).influence -= c.spend;
    resolveCouncil(s, { choice: c.choice, spend: free ? 0 : c.spend }, out);
  },
  choose(s, f, c, out) {
    const e = s.event!;
    const o = EVENTS[e.id]!.options[c.option]!;
    const F = fac(s, f);
    F.funds -= o.cost?.funds ?? 0;
    F.influence -= o.cost?.influence ?? 0;
    F.rares -= o.cost?.rares ?? 0;
    F.oil -= o.cost?.oil ?? 0;
    s.event = null;
    const fill = filler(s, f, e.region);
    const text = fill(o.run(s, f, e.region ?? F.capital, out));
    out.push({ e: 'outcome', id: e.id, label: fill(o.label), text });
    checkOver(s, out);
  },
  pass(s, f, _c, out) {
    // Offers wait for the player's turn, and lapse when it ends. An ally's call and a threat are answered by silence.
    if (fac(s, f).human) {
      const open = s.inbox.filter((p) => (p.kind === 'demand' || (p.kind === 'joinwar' && allied(s, p.from, f))) && fac(s, p.from).alive && stillValid(s, p, f));
      s.inbox = [];
      for (const p of open) decline(s, p, f, out);
    }
    const next = (from: number) => {
      for (let i = from; i < s.order.length; i++) if (fac(s, s.order[i]!).alive) return i;
      return -1;
    };
    // Loops only when a power is destroyed by its own opening strikes before it can act.
    for (let guard = 0; guard < 20 && !s.outcome; guard++) {
      let i = next(s.order.indexOf(s.active) + 1);
      if (i < 0) {
        worldPhase(s, out);
        if (s.outcome) return;
        i = next(0);
      }
      s.active = s.order[i]!;
      beginTurn(s, s.active, out);
      if (s.outcome) return;
      if (fac(s, s.active).alive) break;
    }
    if (fac(s, s.active).human) drawEvent(s, s.active, out);
  },
};

// ---- helpers --------------------------------------------------------------------------------------
function transfer(s: GameState, f: FactionId, from: string, to: string, ships: Partial<Record<string, number>>) {
  const a = s.seas[from]!.fleets[f];
  if (!a) return;
  const b = berth(s, to, f);
  for (const u of SEA_UNITS) {
    const n = Math.min(a.ships[u], ships[u] ?? 0);
    a.ships[u] -= n;
    b.ships[u] += n;
    b.spent[u] += n;
  }
  if (!count(a.ships)) delete s.seas[from]!.fleets[f];
  if (!count(b.ships)) delete s.seas[to]!.fleets[f];
}

/** Apply an attack's losses to the regions that sent troops and mark survivors as spent. Returns who is left from each. */
function settle(s: GameState, plan: AttackPlan, report: BattleReport): Record<string, Stack> {
  const left: Record<string, Stack> = {};
  for (const x of plan.from) left[x.region] = stack(x.units);
  for (const u of LAND_UNITS) {
    if (u === 'air') continue;
    let lost = report.lostA[u] ?? 0;
    while (lost > 0) {
      const x = plan.from.filter((p) => left[p.region]![u] > 0).sort((a, b) => left[b.region]![u] - left[a.region]![u])[0];
      if (!x) break;
      left[x.region]![u]--;
      s.regions[x.region]!.army[u]--;
      lost--;
    }
  }
  for (const x of plan.from) for (const u of LAND_UNITS) if (u !== 'air') s.regions[x.region]!.spent[u] += left[x.region]![u];
  let air = report.lostA.air ?? 0;
  for (const x of plan.air) {
    const n = Math.min(air, x.n);
    s.regions[x.region]!.army.air -= n;
    s.regions[x.region]!.spent.air += x.n - n;
    air -= n;
  }
  return left;
}

/** The nearest silo, or a submarine if that is all there is. */
function launchSite(s: GameState, f: FactionId, target: string): { region?: string; sea?: string } {
  const near = new Set([target]);
  let edge = [target];
  for (let d = 0; d < 40 && edge.length; d++) {
    for (const id of edge) if (s.regions[id]!.owner === f && lvl(s.regions[id]!, 'silo')) return { region: id };
    const nxt: string[] = [];
    for (const id of edge) for (const l of LINKS[id]!) if (!near.has(l.to)) { near.add(l.to); nxt.push(l.to); }
    edge = nxt;
  }
  const silo = Object.values(s.regions).find((r) => r.owner === f && lvl(r, 'silo'));
  if (silo) return { region: silo.id };
  const sub = Object.values(s.seas).find((x) => (x.fleets[f]?.ships.submarine ?? 0) > 0);
  return sub ? { sea: sub.id } : { region: fac(s, f).capital };
}

function lineFor(s: GameState, f: FactionId, kind: Proposal['kind']) {
  const L = FACTIONS[f].lines;
  return pick(s, kind === 'demand' ? L.demand : kind === 'peace' ? L.peace : L.offer);
}

/** Whether an offer still means anything. One that does not simply lapses: nobody accepted it and nobody refused it. */
function stillValid(s: GameState, p: Proposal, to: FactionId): boolean {
  const x = pact(s, p.from, to);
  if (p.kind === 'peace') return x.war > 0;
  if (x.war) return false;
  if (p.kind === 'joinwar') return !!p.against && fac(s, p.against).alive && atWar(s, p.from, p.against) && !atWar(s, to, p.against) && !truceLeft(s, to, p.against);
  if (p.kind === 'alliance') return !x.ally;
  if (p.kind === 'nap') return !x.ally && x.nap < s.turn;
  if (p.kind === 'trade') return !x.trade;
  return true;
}

/** `to` said yes to `p`. */
export function enact(s: GameState, p: Proposal, to: FactionId, out: Out) {
  const from = p.from;
  const x = pact(s, from, to);
  switch (p.kind) {
    case 'trade':
      x.trade = true;
      break;
    case 'nap':
      x.nap = s.turn + 12;
      break;
    case 'alliance':
      x.ally = true;
      x.trade = true;
      x.nap = 0;
      break;
    case 'peace': {
      const pay = Math.min(p.amount, fac(s, from).funds);
      fac(s, from).funds -= pay;
      fac(s, to).funds += pay;
      makePeace(s, from, to, (p.cede ?? []).filter((id) => s.regions[id]?.owner === from).map((region) => ({ region, to })), out);
      return;
    }
    case 'demand':
      fac(s, to).funds -= p.amount;
      fac(s, from).funds += p.amount;
      remember(s, to, from, 'extort', 'Extorted us', -16, 40);
      out.push({ e: 'demand', by: from, on: to, amount: p.amount, paid: true });
      log(s, `${FACTIONS[to].short} paid ${FACTIONS[from].short} ${p.amount} to go away.`, fac(s, to).human ? 'bad' : fac(s, from).human ? 'good' : 'neutral', undefined, from);
      return;
    case 'joinwar': {
      const pay = Math.min(p.amount, fac(s, from).funds);
      fac(s, from).funds -= pay;
      fac(s, to).funds += pay;
      remember(s, from, to, 'answered', 'Came when we called', 18, 36);
      startWar(s, to, p.against!, out, true);
      return;
    }
  }
  const kind = p.kind;
  out.push({ e: 'pact', a: from, b: to, kind });
  log(s, `${FACTIONS[from].short} and ${FACTIONS[to].short} signed ${{ trade: 'a trade pact', nap: 'a non-aggression pact', alliance: 'an alliance' }[kind]}.`, fac(s, from).human || fac(s, to).human ? 'good' : 'neutral');
  if (kind === 'alliance') for (const e of rivals(s, to)) if (atWar(s, to, e) && e !== from) remember(s, e, from, 'side', 'Sided with our enemy', -10, 30);
}

function decline(s: GameState, p: Proposal, to: FactionId, out: Out) {
  if (p.kind === 'demand') {
    remember(s, p.from, to, 'defied', 'Defied us', -8, 24);
    remember(s, to, p.from, 'extort', 'Tried to extort us', -10, 40);
    out.push({ e: 'demand', by: p.from, on: to, amount: p.amount, paid: false });
  } else {
    if (p.kind === 'joinwar' && allied(s, p.from, to)) {
      pact(s, p.from, to).ally = false;
      remember(s, p.from, to, 'abandoned', 'Abandoned us', -30, 50);
      out.push({ e: 'broken', by: to, on: p.from, kind: 'alliance', call: true });
      log(s, `${FACTIONS[to].short} did not come when ${FACTIONS[p.from].short} called. Their alliance is over.`, fac(s, to).human || fac(s, p.from).human ? 'bad' : 'neutral', undefined, to);
    }
    out.push({ e: 'refused', by: to, to: p.from, kind: p.kind });
  }
}
