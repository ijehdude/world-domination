import { signal } from '@preact/signals';
import { LEADER_IDS, type LeaderId } from '../content/leaders';
import { nation, people } from '../core/rules';
import { newGame, SAVE_VERSION } from '../core/setup';
import type { Difficulty, Game } from '../core/types';

const PREFIX = 'world-domination:war:';
export const SLOTS = ['auto', '1', '2', '3', '4', '5'] as const;
export type Slot = (typeof SLOTS)[number];
export interface SaveInfo { slot: Slot; at: number; leader: LeaderId; rivals: LeaderId[]; turn: number; people: number; difficulty: Difficulty; over: boolean }

/** Bumped whenever a slot changes, so lists of saves redraw. */
export const savesChanged = signal(0);

export function save(slot: Slot, s: Game): boolean {
  const info: SaveInfo = { slot, at: Date.now(), leader: s.player, rivals: s.order.slice(1), turn: s.turn, people: people(nation(s, s.player)), difficulty: s.difficulty, over: !!s.outcome };
  try {
    localStorage.setItem(PREFIX + slot, JSON.stringify({ v: SAVE_VERSION, info, state: s }));
    savesChanged.value++;
    return true;
  } catch {
    return false;
  }
}
/** Records whose entries come and go during a game, so only their being there can be checked. */
const LOOSE = new Set(['nations', 'stock', 'tech', 'opinion', 'truce', 'intel']);
/** Does `x` have everything `like` has, of the same kinds? */
function fits(x: unknown, like: unknown, name = ''): boolean {
  if (like === null) return x !== undefined;
  if (Array.isArray(like)) return Array.isArray(x);
  if (typeof like === 'object') return !!x && typeof x === 'object' && !Array.isArray(x) && (LOOSE.has(name) || Object.entries(like).every(([k, v]) => fits((x as Record<string, unknown>)[k], v, k)));
  if (typeof like === 'string') return typeof x === 'string' || x === null;
  return typeof x === typeof like && (typeof x !== 'number' || Number.isFinite(x));
}
let model: Game | null = null;
/** A tab closed at the wrong moment, a full disk or a curious player can damage a save. It is told apart from a good one by comparing it with a new game. */
export function intact(s: Game | null | undefined): s is Game {
  model ??= newGame({ player: 'atlantic', rivals: ['concord'], difficulty: 'normal', seed: 1 });
  const like = model;
  if (!fits(s, like) || !s) return false;
  const all = s.order;
  return all.length > 1 && all[0] === s.player && new Set(all).size === all.length
    && all.every((id) => { const n = s.nations[id]; return LEADER_IDS.includes(id) && fits(n, nation(like, 'atlantic')) && n!.cities.length === 5 && n!.cities.every((c) => fits(c, nation(like, 'atlantic').cities[0])); });
}
function read(slot: Slot): { v: number; info: SaveInfo; state: Game } | null {
  try {
    const x = JSON.parse(localStorage.getItem(PREFIX + slot) ?? 'null') as { v: number; info: SaveInfo; state: Game } | null;
    return x && x.v === SAVE_VERSION && x.info && intact(x.state) ? x : null;
  } catch {
    return null;
  }
}
export const loadSave = (slot: Slot): Game | null => read(slot)?.state ?? null;
export function listSaves(): SaveInfo[] {
  void savesChanged.value;
  return SLOTS.flatMap((slot) => { const x = read(slot); return x ? [{ ...x.info, slot }] : []; });
}
/** There is something in this slot, and it is not a game any more. */
export function damaged(slot: Slot): boolean {
  try { return localStorage.getItem(PREFIX + slot) !== null && !read(slot); } catch { return false; }
}
/** The game in the automatic save, if starting or loading another would lose it for good. Going back to an earlier moment of the same game does not count. */
export function atRisk(next?: Game): SaveInfo | null {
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
