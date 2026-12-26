import type { FactionId } from '../content/factions';
import type { BuildingType, LandUnit, MissileType, SeaUnit, UnitType } from '../content/units';
export type { FactionId, BuildingType, LandUnit, MissileType, SeaUnit, UnitType };
export type Stack = Record<LandUnit, number>;
export type Fleet = Record<SeaUnit, number>;
export type Difficulty = 'recruit' | 'officer' | 'general' | 'warlord';

export interface RegionState {
  id: string; owner: FactionId | null; home: FactionId | null; army: Stack; spent: Stack; buildings: Partial<Record<BuildingType, number>>;
  unrest: number; radiation: number; ruin: number; plague: number; dead: number; lean: FactionId | null; taken: number; raised: number;
}
export interface FleetState { ships: Fleet; spent: Fleet }
export interface SeaState { id: string; fleets: Partial<Record<FactionId, FleetState>> }
export interface Memory { key: string; label: string; value: number }
export interface FactionState {
  id: FactionId; human: boolean; alive: boolean; capital: string; funds: number; oil: number; rares: number; influence: number;
  techs: string[]; research: string | null; progress: number; orders: number; agents: number; busy: number[]; arsenal: Record<MissileType, number>;
  sats: { recon: boolean; aegis: boolean; lance: boolean }; lanceReady: number; launched: number; olympus: number; olympusDue: number; olympusAt: string | null; doomsday: number;
  memory: Partial<Record<FactionId, Memory[]>>; intel: Partial<Record<FactionId, number>>; exhaustion: number; hegemony: number; annexed: number; stunned: number; opsRun: number;
  stats: { taken: number; lost: number; kills: number; losses: number; nukes: number; built: number; earned: number; betrayals: number }; lastWar: number; lastTalk: number;
}
export interface Pact { war: number; trade: boolean; nap: number; ally: boolean; truce: number }
export interface Strike { id: number; by: FactionId; type: MissileType; from: { region?: string; sea?: string }; target: string; turn: number }
export type ProposalKind = 'trade' | 'nap' | 'alliance' | 'peace' | 'demand' | 'joinwar';
export interface Proposal { id: number; from: FactionId; kind: ProposalKind; amount: number; against?: FactionId; cede?: string[]; line: string }
export interface CouncilSession { resolution: string; target: FactionId | null; turn: number }
export interface Effect { id: string; until: number; target: FactionId | null }
export interface LogEntry { turn: number; text: string; tone: Tone; at?: string; who?: FactionId }
export type Tone = 'neutral' | 'good' | 'bad' | 'war' | 'alert';
export type VictoryKind = 'conquest' | 'hegemony' | 'olympus' | 'chancellor' | 'survivor' | 'score' | 'objective';
export interface Outcome { kind: VictoryKind | 'extinction' | 'eliminated' | 'failed'; winner: FactionId | null; turn: number }
export interface GameOptions { conquest: number; maxTurns: number; events: boolean; nukes: boolean; scenario: string | null }
export interface GameState {
  version: number; seed: number; rng: number; turn: number; active: FactionId; order: FactionId[]; player: FactionId; difficulty: Difficulty; options: GameOptions;
  regions: Record<string, RegionState>; seas: Record<string, SeaState>; factions: Partial<Record<FactionId, FactionState>>; pacts: Record<string, Pact>;
  tension: number; winter: number; firstStrike: FactionId | null; strikes: Strike[]; nextId: number; market: { oil: number; rares: number };
  council: CouncilSession | null; effects: Effect[]; inbox: Proposal[]; event: { id: string; turn: number; region?: string } | null; seenEvents: string[];
  log: LogEntry[]; history: { turn: number; owners: string; scores: Partial<Record<FactionId, number>> }[]; outcome: Outcome | null; flags: Record<string, number>;
}

export type Tactic = 'probe' | 'assault' | 'allout';
export type CovertOp = 'infiltrate' | 'steal' | 'sabotage' | 'incite' | 'embezzle' | 'frame' | 'decapitate';
export type Satellite = 'recon' | 'aegis' | 'lance';
export interface AttackPlan { target: string; from: { region: string; units: Partial<Stack> }[]; air: { region: string; n: number }[]; tactic: Tactic }
export type Command =
  | { type: 'recruit'; region: string; unit: LandUnit; n: number } | { type: 'launchShip'; region: string; sea: string; unit: SeaUnit } | { type: 'build'; region: string; building: BuildingType }
  | { type: 'move'; from: string; to: string; units: Partial<Stack> } | { type: 'attack'; plan: AttackPlan } | { type: 'airstrike'; from: { region?: string; sea?: string }; target: string; n: number; focus: 'army' | 'industry' }
  | { type: 'sail'; from: string; to: string; ships: Partial<Fleet> } | { type: 'engage'; sea: string; from: string; enemy: FactionId; ships?: Partial<Fleet> } | { type: 'annex'; region: string; pay?: 'influence' | 'funds' } | { type: 'research'; tech: string }
  | { type: 'arm'; missile: MissileType } | { type: 'launch'; missile: MissileType; target: string } | { type: 'satellite'; kind: Satellite } | { type: 'lance'; target: string } | { type: 'olympus' }
  | { type: 'covert'; op: CovertOp; target: FactionId; region?: string; other?: FactionId } | { type: 'market'; good: 'oil' | 'rares'; n: number }
  | { type: 'gift'; to: FactionId; amount: number } | { type: 'charm'; to: FactionId } | { type: 'denounce'; to: FactionId } | { type: 'declare'; on: FactionId } | { type: 'propose'; to: FactionId; kind: ProposalKind; against?: FactionId; amount?: number; cede?: string[] } | { type: 'cancel'; to: FactionId; kind: 'trade' | 'nap' | 'alliance' }
  | { type: 'respond'; id: number; accept: boolean } | { type: 'vote'; choice: 'yes' | 'no' | 'abstain'; spend: number } | { type: 'choose'; option: number } | { type: 'pass' };

export interface BattleRound { a: number; d: number }
export interface BattleReport { win: boolean; rounds: BattleRound[]; attackers: Partial<Record<UnitType, number>>; defenders: Partial<Record<UnitType, number>>; lostA: Partial<Record<UnitType, number>>; lostD: Partial<Record<UnitType, number>>; retreated: boolean }
export type GameEvent =
  | { e: 'battle'; by: FactionId; on: FactionId | null; region: string; from: string[]; via: 'land' | 'strait' | 'sea'; report: BattleReport } | { e: 'capture'; region: string; by: FactionId; from: FactionId | null; loot: number } | { e: 'move'; by: FactionId; from: string; to: string; units: Partial<Stack> }
  | { e: 'recruit'; by: FactionId; region: string; unit: UnitType; n: number; sea?: string } | { e: 'build'; by: FactionId; region: string; building: BuildingType } | { e: 'airstrike'; by: FactionId; from: { region?: string; sea?: string }; region: string; lost: number; sent: number; killed: number; wrecked: BuildingType | null }
  | { e: 'sail'; by: FactionId; from: string; to: string; ships: Partial<Fleet> } | { e: 'naval'; by: FactionId; on: FactionId; sea: string; report: BattleReport } | { e: 'annex'; by: FactionId; region: string } | { e: 'tech'; by: FactionId; tech: string }
  | { e: 'arm'; by: FactionId; missile: MissileType } | { e: 'launch'; strike: Strike } | { e: 'impact'; strike: Strike; intercepted: boolean; dead: number; region: string } | { e: 'satellite'; by: FactionId; kind: Satellite } | { e: 'lance'; by: FactionId; target: string; from: string } | { e: 'olympus'; by: FactionId; stage: number; started: boolean }
  | { e: 'covert'; by: FactionId; on: FactionId; op: CovertOp; ok: boolean; caught: boolean; region?: string; detail: string } | { e: 'war'; by: FactionId; on: FactionId; betrayal: boolean } | { e: 'peace'; a: FactionId; b: FactionId; ceded: string[] } | { e: 'pact'; a: FactionId; b: FactionId; kind: 'trade' | 'nap' | 'alliance' } | { e: 'broken'; by: FactionId; on: FactionId; kind: 'trade' | 'nap' | 'alliance'; call?: boolean }
  | { e: 'gift'; by: FactionId; to: FactionId; amount: number } | { e: 'denounce'; by: FactionId; on: FactionId } | { e: 'demand'; by: FactionId; on: FactionId; amount: number; paid: boolean } | { e: 'refused'; by: FactionId; to: FactionId; kind: ProposalKind } | { e: 'proposal'; proposal: Proposal }
  | { e: 'revolt'; region: string; from: FactionId; won: boolean } | { e: 'capital'; of: FactionId; by: FactionId; region: string; moved: string | null } | { e: 'eliminated'; faction: FactionId; by: FactionId | null } | { e: 'defcon'; from: number; to: number }
  | { e: 'council'; resolution: string; target: FactionId | null; passed: boolean; yes: number; no: number; votes: Partial<Record<FactionId, 'yes' | 'no' | 'abstain'>> } | { e: 'session'; resolution: string; target: FactionId | null } | { e: 'story'; id: string } | { e: 'outcome'; id: string; label: string; text: string }
  | { e: 'warning'; kind: 'conquest' | 'hegemony' | 'olympus'; by: FactionId; left: number } | { e: 'turn'; turn: number } | { e: 'over'; outcome: Outcome } | { e: 'note'; text: string; tone: Tone; at?: string };
