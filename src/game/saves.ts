import { signal } from '@preact/signals';
import { FACTION_IDS } from '../content/factions';
import { newGame, SAVE_VERSION } from '../core/setup';
import { dateOf, key, regionsOf } from '../core/rules';
import type { FactionId, GameState } from '../core/types';

const PREFIX = 'world-domination:save:';
export const SLOTS = ['auto', '1', '2', '3', '4', '5'] as const;
export type Slot = (typeof SLOTS)[number];
export interface SaveInfo { slot: Slot; at: number; faction: FactionId; turn: number; regions: number; difficulty: string; scenario: string | null; over: boolean }

/** Bumped whenever a slot changes, so lists of saves redraw. */
export const savesChanged = signal(0);

export function save(slot: Slot, s: GameState): boolean {
  const info: SaveInfo = { slot, at: Date.now(), faction: s.player, turn: s.turn, regions: regionsOf(s, s.player).length, difficulty: s.difficulty, scenario: s.options.scenario, over: !!s.outcome };
  try {
    localStorage.setItem(PREFIX + slot, JSON.stringify({ v: SAVE_VERSION, info, state: s }));
    savesChanged.value++;
    return true;
  } catch {
    return false;
  }
}
/** Records whose entries come and go during a game, so only their being there can be checked. */
const LOOSE = new Set(['memory', 'intel', 'flags', 'fleets', 'buildings', 'factions', 'pacts']);
/** Does `x` have everything `like` has, of the same kinds? */
function fits(x: unknown, like: unknown, name = ''): boolean {
  if (like === null) return x !== undefined;
  if (Array.isArray(like)) return Array.isArray(x);
  if (typeof like === 'object') return !!x && typeof x === 'object' && !Array.isArray(x) && (LOOSE.has(name) || Object.entries(like).every(([k, v]) => fits((x as Record<string, unknown>)[k], v, k)));
  if (typeof like === 'string') return typeof x === 'string' || x === null;
  return typeof x === typeof like && (typeof x !== 'number' || Number.isFinite(x));
}
let model: GameState | null = null;
/** A tab closed at the wrong moment, a full disk or a curious player can damage a save. It is told apart from a good one by comparing it with a new game. */
export function intact(s: GameState | null | undefined): s is GameState {
  model ??= newGame({ player: 'atlantic', difficulty: 'officer', seed: 1 });
  const like = model;
  if (!fits(s, like) || !s) return false;
  const all = s.order;
  return all.length > 1 && all.includes(s.player) && all.includes(s.active)
    && all.every((f) => FACTION_IDS.includes(f) && fits(s.factions[f], like.factions[f]) && all.every((g) => f === g || fits(s.pacts[key(f, g)], like.pacts[key(f, g)])))
    && Object.values(s.regions).every((r) => r.owner === null || all.includes(r.owner));
}
function read(slot: Slot): { v: number; info: SaveInfo; state: GameState } | null {
  try {
    const x = JSON.parse(localStorage.getItem(PREFIX + slot) ?? 'null') as { v: number; info: SaveInfo; state: GameState } | null;
    return x && x.v === SAVE_VERSION && x.info && intact(x.state) ? x : null;
  } catch {
    return null;
  }
}
export const loadSave = (slot: Slot): GameState | null => read(slot)?.state ?? null;
export function listSaves(): SaveInfo[] {
  void savesChanged.value;
  return SLOTS.flatMap((slot) => { const x = read(slot); return x ? [{ ...x.info, slot }] : []; });
}
/** There is something in this slot, and it is not a game any more. */
export function damaged(slot: Slot): boolean {
  try { return localStorage.getItem(PREFIX + slot) !== null && !read(slot); } catch { return false; }
}
/** The game in the automatic save, if starting or loading another would lose it for good. Going back to an earlier moment of the same game does not count. */
export function atRisk(next?: GameState): SaveInfo | null {
  const a = read('auto');
  if (!a || a.state.outcome || a.state.turn < 2) return null;
  if (next && next.seed === a.state.seed && next.player === a.state.player) return null;
  const text = JSON.stringify(a.state);
  return SLOTS.some((x) => x !== 'auto' && JSON.stringify(read(x)?.state) === text) ? null : { ...a.info, slot: 'auto' };
}
export function emptySlot(): Slot | null {
  try { return SLOTS.find((x) => x !== 'auto' && localStorage.getItem(PREFIX + x) === null) ?? null; } catch { return null; }
}
/** Copy the automatic save into a slot of its own, before another game takes it over. */
export function shelve(): Slot | null {
  const slot = emptySlot();
  try {
    const text = localStorage.getItem(PREFIX + 'auto');
    if (!slot || !text) return null;
    localStorage.setItem(PREFIX + slot, text);
    savesChanged.value++;
    return slot;
  } catch {
    return null;
  }
}
export function erase(slot: Slot) {
  try { localStorage.removeItem(PREFIX + slot); } catch { /* storage blocked: there was nothing to erase */ }
  savesChanged.value++;
}
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dateText = (turn: number) => { const d = dateOf(turn); return `${MONTHS[d.month]} ${d.year}`; };
