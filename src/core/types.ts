import type { ItemId, Shield } from '../content/items';
import type { LeaderId } from '../content/leaders';

export type { ItemId, LeaderId, Shield };
export type ActionKind = 'resources' | 'production' | 'technology' | 'media' | 'propaganda' | 'diplomacy' | 'defence' | 'direct' | 'prepared';
export type Difficulty = 'easy' | 'normal' | 'hard';

/** What one leader can put to another. */
export type Deal =
  | { type: 'gift'; money: number }
  | { type: 'truce'; turns: number; money: number }
  | { type: 'demand'; money: number }
  | { type: 'rumour'; about: LeaderId };
export interface Shot { payload: ItemId; target: LeaderId; city: number }
export type Action =
  | { kind: 'resources' }
  | { kind: 'production'; buy: Partial<Record<ItemId, number>> }
  | { kind: 'technology'; item: ItemId }
  | { kind: 'media' }
  | { kind: 'propaganda'; target: LeaderId; city: number }
  | { kind: 'diplomacy'; target: LeaderId; deal: Deal }
  | { kind: 'defence'; items: Shield[] }
  | { kind: 'direct'; item: ItemId; target: LeaderId; city: number }
  | { kind: 'prepared'; step: 'prepare'; item: ItemId }
  | { kind: 'prepared'; step: 'launch'; shots: Shot[] };

export interface Plague { left: number; kills: number; by: LeaderId }
/** People in millions. */
export interface City { name: string; pop: number; first: number; plague: Plague | null }
export interface Nation {
  id: LeaderId;
  /** 0 is the middle island, 1 to 4 the corners. */
  seat: number;
  money: number;
  cities: City[];
  stock: Partial<Record<ItemId, number>>;
  tech: Partial<Record<ItemId, true>>;
  /** Propaganda power, 0 to 100. */
  media: number;
  /** What this leader thinks of the others, 0 to 100. */
  opinion: Partial<Record<LeaderId, number>>;
  /** Turns of peace left with the others, the same on both sides. */
  truce: Partial<Record<LeaderId, number>>;
  /** A weapon on the ramp, for everyone to see. It has to go next turn. */
  ready: ItemId | null;
  /** Departments shut by illness this turn. */
  sick: ActionKind[];
  /** Whose books are open to this nation, and for how many more turns. */
  intel: Partial<Record<LeaderId, number>>;
  alive: boolean;
  tally: { kills: number; lost: number; stolen: number; won: number; launched: number; stopped: number };
}
export interface Offer { from: LeaderId; deal: Extract<Deal, { type: 'truce' | 'demand' | 'gift' }> }
export interface Outcome { winner: LeaderId | null; turn: number }
export interface Game {
  v: number;
  seed: number;
  rng: number;
  turn: number;
  difficulty: Difficulty;
  player: LeaderId;
  order: LeaderId[];
  nations: Partial<Record<LeaderId, Nation>>;
  /** Proposals waiting for the player's answer. */
  offers: Offer[];
  log: { turn: number; events: Event[] }[];
  /** Population of each nation at the end of every turn, for the chart at the end. */
  history: Partial<Record<LeaderId, number>>[];
  outcome: Outcome | null;
}

export type Event =
  | { type: 'income'; who: LeaderId; money: number }
  | { type: 'built'; who: LeaderId; buy: Partial<Record<ItemId, number>> }
  | { type: 'learned'; who: LeaderId; item: ItemId }
  | { type: 'media'; who: LeaderId; power: number }
  | { type: 'shield'; who: LeaderId; items: Shield[] }
  | { type: 'prepare'; who: LeaderId; item: ItemId }
  | { type: 'wasted'; who: LeaderId; item: ItemId }
  /** Everyone there was gone before the order could be carried out. Nothing is used up. */
  | { type: 'late'; who: LeaderId; target: LeaderId; kind: 'prepared' | 'direct' | 'propaganda'; item: ItemId | null }
  | { type: 'strike'; by: LeaderId; target: LeaderId; city: number; carrier: ItemId; payload: ItemId; stopped: boolean; kills: number; left: number }
  | { type: 'troops'; by: LeaderId; target: LeaderId; city: number; item: ItemId; kills: number; left: number }
  | { type: 'spy'; by: LeaderId; target: LeaderId; item: ItemId; caught: boolean; money: number; loot: ItemId | null; plans: boolean }
  | { type: 'plague'; who: LeaderId; by: LeaderId; city: number; kills: number; left: number }
  | { type: 'sick'; who: LeaderId; kinds: ActionKind[] }
  | { type: 'propaganda'; by: LeaderId; target: LeaderId; city: number; home: number; moved: number; won: boolean }
  | { type: 'gift'; from: LeaderId; to: LeaderId; money: number }
  | { type: 'truce'; from: LeaderId; to: LeaderId; money: number; turns: number }
  | { type: 'refused'; from: LeaderId; to: LeaderId; deal: Deal }
  | { type: 'paid'; from: LeaderId; to: LeaderId; money: number }
  | { type: 'rumour'; by: LeaderId; to: LeaderId; about: LeaderId; believed: boolean }
  | { type: 'offer'; from: LeaderId; deal: Offer['deal'] }
  | { type: 'fallen'; who: LeaderId; by: LeaderId | null }
  | { type: 'end'; winner: LeaderId | null };
