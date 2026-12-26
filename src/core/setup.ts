import { FACTION_IDS, FACTIONS } from '../content/factions';
import { REGION } from '../content/regions';
import { INDEX_OF, PORTS, REGION_IDS, SEA_IDS } from './map';
import { fleet, ordersPerTurn, regionsOf, score, stack } from './rules';
import { int, rand } from './rng';
import type { Difficulty, FactionId, FactionState, GameOptions, GameState, RegionState } from './types';

export const SAVE_VERSION = 3;

/** Neutral regions with a natural sympathy for one power. Cheaper for that power to annex, dearer for everyone else. */
export const LEANS: Partial<Record<string, FactionId>> = {
  laurentia: 'atlantic', pacific_coast: 'atlantic', gulf_coast: 'atlantic', rockies: 'atlantic', british_isles: 'atlantic',
  italy: 'concord', vistula: 'concord', scandinavia: 'concord', balkans: 'concord',
  central_siberia: 'directorate', kazakhstan: 'directorate', dnieper: 'directorate', caucasus: 'directorate',
  pearl_river: 'mandate', sichuan: 'mandate', tarim: 'mandate', gobi: 'mandate',
  indus: 'accord', tibet: 'accord', siam: 'accord', madagascar: 'accord',
  sahel: 'league', angola: 'league', great_rift: 'league', zambezi: 'league',
  patagonia: 'front', altiplano: 'front', orinoco: 'front', caribbean: 'front',
  borneo: 'syndicate', queensland: 'syndicate', western_australia: 'syndicate', philippines: 'syndicate', new_zealand: 'syndicate',
};

export interface NewGame {
  player: FactionId;
  difficulty: Difficulty;
  seed: number;
  options?: Partial<GameOptions>;
  /** Powers taking part. Everyone, unless a scenario says otherwise. */
  powers?: FactionId[];
}

export const DEFAULT_OPTIONS: GameOptions = { conquest: 0.45, maxTurns: 0, events: true, nukes: true, scenario: null };

function blankRegion(id: string): RegionState {
  return { id, owner: null, home: null, army: stack(), spent: stack(), buildings: {}, unrest: 0, radiation: 0, ruin: 0, plague: 0, dead: 0, lean: LEANS[id] ?? null, taken: 0, raised: 0 };
}

function blankFaction(id: FactionId, human: boolean): FactionState {
  const F = FACTIONS[id];
  return {
    id, human, alive: true, capital: F.capital, funds: 110 + (F.start.funds ?? 0), oil: 30, rares: 4, influence: 18,
    techs: [...(F.start.techs ?? [])], research: null, progress: 0, orders: 3, agents: 1, busy: [], arsenal: { cruise: 0, nuke: 0, thermo: 0, plague: 0 },
    sats: { recon: false, aegis: false, lance: false }, lanceReady: 0, launched: 0, olympus: 0, olympusDue: 0, olympusAt: null, doomsday: 0,
    memory: {}, intel: {}, exhaustion: 0, hegemony: 0, annexed: 0, stunned: 0, opsRun: 0,
    stats: { taken: 0, lost: 0, kills: 0, losses: 0, nukes: 0, built: 0, earned: 0, betrayals: 0 }, lastWar: 0, lastTalk: 0,
  };
}

export function newGame(o: NewGame): GameState {
  const powers = o.powers ?? FACTION_IDS;
  const others = powers.filter((f) => f !== o.player);
  const s: GameState = {
    version: SAVE_VERSION, seed: o.seed, rng: o.seed | 0, turn: 1, active: o.player, order: [o.player, ...others], player: o.player, difficulty: o.difficulty, options: { ...DEFAULT_OPTIONS, ...o.options },
    regions: {}, seas: {}, factions: {}, pacts: {}, tension: 6, winter: 0, firstStrike: null, strikes: [], nextId: 1, market: { oil: 6, rares: 16 },
    council: null, effects: [], inbox: [], event: null, seenEvents: [], log: [], history: [], outcome: null, flags: {},
  };
  for (const id of REGION_IDS) s.regions[id] = blankRegion(id);
  for (const id of SEA_IDS) s.seas[id] = { id, fleets: {} };
  for (const f of s.order) s.factions[f] = blankFaction(f, f === o.player);
  for (const a of s.order) for (const b of s.order) if (a < b) s.pacts[`${a}|${b}`] = { war: 0, trade: false, nap: 0, ally: false, truce: 0 };

  for (const f of s.order) {
    const F = FACTIONS[f];
    for (const id of F.home) {
      const r = s.regions[id]!;
      const cap = id === F.capital;
      r.owner = r.home = f;
      r.lean = null;
      r.army = stack({ infantry: cap ? 4 : 3, armor: cap ? 2 : 1, air: cap ? 1 : 0 });
      r.buildings = { ...(F.start.buildings?.[id] ?? (cap ? { factory: 1, lab: 1, fort: 1 } : {})) };
    }
    const extra = F.start.units ?? {};
    const capital = s.regions[F.capital]!;
    capital.army.infantry += extra.infantry ?? 0;
    capital.army.armor += extra.armor ?? 0;
    const dock = F.home.find((id) => PORTS[id]!.length);
    if (dock) {
      s.regions[dock]!.buildings.shipyard = 1;
      s.seas[homeSea(f)!]!.fleets[f] = { ships: fleet({ warship: F.start.ships ?? 1 }), spent: fleet() };
    }
  }
  for (const id of REGION_IDS) {
    const r = s.regions[id]!;
    if (r.owner) continue;
    const g = REGION[id]!;
    const crowd = g.pop > 200 ? 2 : g.pop > 80 ? 1 : 0;
    // Tough enough that the scramble for independents lasts a couple of years, not a couple of months.
    r.army = stack({ infantry: 3 + Math.round(g.industry * 1.2) + crowd + (rand(s) < 0.5 ? 1 : 0), armor: g.industry >= 2 ? 1 + Math.floor((g.industry - 1) / 2) : 0 });
    if (g.industry >= 4) r.buildings.factory = 1;
    if (g.oil >= 3) r.buildings.rig = int(s, 0, 1);
    for (const b of Object.keys(r.buildings) as (keyof typeof r.buildings)[]) if (!r.buildings[b]) delete r.buildings[b];
  }
  for (const f of s.order) s.factions[f]!.orders = ordersPerTurn(s, f);
  snapshot(s);
  return s;
}

/** The sea a power starts its navy in: the first port of its first coastal home region. */
export function homeSea(f: FactionId): string | null {
  const prefer: Partial<Record<FactionId, string>> = { atlantic: 'sargasso_sea', concord: 'north_atlantic', directorate: 'barents_sea', mandate: 'east_china_sea', accord: 'bay_of_bengal', league: 'gulf_of_guinea', front: 'argentine_sea', syndicate: 'java_sea' };
  const ports = FACTIONS[f].home.flatMap((id) => PORTS[id]!);
  return ports.includes(prefer[f] ?? '') ? prefer[f]! : (ports[0] ?? null);
}

/** One character per region, in map order, so the end screen can replay the whole war. */
export function snapshot(s: GameState) {
  const ids = [...REGION_IDS].sort((a, b) => INDEX_OF[a]! - INDEX_OF[b]!);
  const owners = ids.map((id) => { const o = s.regions[id]!.owner; return o ? String(FACTION_IDS.indexOf(o)) : '.'; }).join('');
  const last = s.history[s.history.length - 1];
  if (last?.turn === s.turn && last.owners === owners) s.history.pop();
  s.history.push({ turn: s.turn, owners, scores: Object.fromEntries(s.order.map((f) => [f, regionsOf(s, f).length ? score(s, f) : 0])) });
}
