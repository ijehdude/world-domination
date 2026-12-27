import { computed, signal } from '@preact/signals';
import type { LeaderId } from '../content/leaders';
import { nation, preview, refusePlan } from '../core/rules';
import type { Action, ActionKind, Game } from '../core/types';
import type { Spot } from '../render/view';

export type Screen = 'loading' | 'title' | 'setup' | 'play' | 'end';
export type PanelId = 'help' | 'settings' | 'saves' | 'menu' | 'log' | 'dossier';
export type Mood = 'calm' | 'pleased' | 'angry' | 'afraid';

export const screen = signal<Screen>('loading');
export const progress = signal<{ f: number; label: string }>({ f: 0, label: 'Sweeping the war room' });
export const panel = signal<{ id: PanelId; who?: LeaderId } | null>(null);
/** The game as the rules have it. */
export const game = signal<Game | null>(null);
/** The game as the player has seen it so far: while a turn is being played out it lags behind. */
export const shown = signal<Game | null>(null);
export const busy = signal(false);
export const dark = signal(false);

/** What the player has decided for this turn. */
export const plan = signal<Action[]>([]);
/** The department whose drawer is open. */
export const open = signal<ActionKind | null>(null);
/** A drawer that needs a city says which ones will do, and is told which was chosen. */
export interface Aim { allowed: (s: Spot) => string | null; chosen: Spot[]; choose: (s: Spot) => void }
export const aim = signal<Aim | null>(null);
export const hover = signal<Spot | null>(null);

/** A line on the big screen while the turn plays out. */
export interface Caption { key: number; who: LeaderId; mood: Mood; text: string; quote?: string; number?: string; tone: 'bad' | 'good' | 'plain' }
export const caption = signal<Caption | null>(null);
/** `news` has been seen on the map already, and gives way to a warning. */
export interface Note { key: number; text: string; tone: 'bad' | 'good' | 'plain'; news: boolean }
export const notes = signal<Note[]>([]);
/** People lost or won over a city, floating up from it. */
export interface Tally { key: number; spot: Spot; text: string; good: boolean }
export const tallies = signal<Tally[]>([]);
/** Starting or loading would lose this game. */
export const replacing = signal<{ then: () => void } | null>(null);
export const askEnd = signal(false);

export const me = computed(() => (shown.value ? nation(shown.value, shown.value.player) : null));
/** My nation once the planned paperwork is done. */
export const planned = computed(() => { const g = game.value; return g && !busy.value ? preview(g, g.player, plan.value) : me.value; });
export const planProblem = computed(() => { const g = game.value; return g ? refusePlan(g, g.player, plan.value) : null; });
