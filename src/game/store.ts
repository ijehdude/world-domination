import { batch, signal } from '@preact/signals';
import { Component } from 'preact';
import type { FactionId } from '../content/factions';
import type { IconName } from '../content/icons';
import type { MissileType } from '../content/units';
import type { AttackPlan, CovertOp, Fleet, GameState, Stack, Tone } from '../core/types';
import type { Pick } from '../render/view';
import type { SaveInfo } from './saves';

export type Screen = 'loading' | 'title' | 'select' | 'scenarios' | 'play' | 'end';
export type PanelId = 'diplomacy' | 'tech' | 'shadow' | 'arsenal' | 'council' | 'economy' | 'chronicle' | 'codex' | 'settings' | 'saves' | 'menu';
export type Mode =
  | { kind: 'idle' }
  | { kind: 'move'; from: string; units: Partial<Stack> }
  | { kind: 'sail'; from: string; ships: Partial<Fleet> }
  | { kind: 'strike'; from: { region?: string; sea?: string }; n: number; focus: 'army' | 'industry' }
  | { kind: 'missile'; missile: MissileType }
  | { kind: 'lance' }
  | { kind: 'covert'; op: CovertOp; target: FactionId };
export interface Toast { id: number; icon: IconName; text: string; tone: Tone; at?: string }
export interface Banner { id: number; title: string; sub?: string; icon: IconName; tone: Tone }
export interface Speech { faction: FactionId; line: string; mood: 'calm' | 'pleased' | 'angry' | 'afraid'; heading?: string }
/** How a story ended, kept on screen until the player has read it. */
export interface Tale { id: string; choice: string; text: string }
export interface Brief { icon: IconName; text: string; tone: Tone; at?: string }

export const screen = signal<Screen>('loading');
export const progress = signal<{ f: number; label: string }>({ f: 0, label: 'Waking the satellites' });
/** The engine mutates its state in place, so the wrapper is replaced to tell the interface something changed. */
export const game = signal<{ s: GameState } | null>(null);
export const state = { get value(): GameState | null { return game.value?.s ?? null; } };
// For the same reason, the signals library must not skip children whose `s` prop is still the same object.
delete (Component.prototype as { shouldComponentUpdate?: unknown }).shouldComponentUpdate;
export const refresh = () => { if (game.value) game.value = { s: game.value.s }; };

export const sel = signal<Pick | null>(null);
export const hover = signal<{ pick: Pick; x: number; y: number } | null>(null);
export const mode = signal<Mode>({ kind: 'idle' });
/** While a target is being chosen from the keyboard: the place it is pointing at. */
export const aimed = signal<string | null>(null);
/** Was the last thing the player touched the keyboard? */
export const keyed = signal(false);
export const plan = signal<AttackPlan | null>(null);
/** Which page of a region's panel is open. */
export type Tab = 'recruit' | 'build' | 'army' | 'attack';
export const tab = signal<Tab>('recruit');
export const panel = signal<{ id: PanelId; faction?: FactionId } | null>(null);
/** True while other powers move or something is being shown. */
export const busy = signal(false);
export const acting = signal<FactionId | null>(null);
export const toasts = signal<Toast[]>([]);
export const banner = signal<Banner | null>(null);
export const speech = signal<Speech | null>(null);
export const tale = signal<Tale | null>(null);
/** Offers the player has put aside this turn. */
export const later = signal<number[]>([]);
export const briefing = signal<Brief[]>([]);
export const canUndo = signal(false);
/** A missile with a target and no permission yet. */
export const confirmLaunch = signal<{ missile: MissileType; target: string } | null>(null);
/** Another game is about to take over the automatic save of one still in progress. */
export const replacing = signal<{ info: SaveInfo; verb: 'start' | 'load'; go: () => void } | null>(null);
/** The turn on which End Turn has already pointed out what was left undone. */
export const asked = signal(0);
export const zoomed = signal(2.6);
/** The browser took the graphics away and has not given them back. */
export const dark = signal(false);

let id = 1;
export function toast(text: string, icon: IconName = 'news', tone: Tone = 'neutral', at?: string) {
  const t: Toast = { id: id++, icon, text, tone, ...(at ? { at } : {}) };
  toasts.value = [...toasts.value.slice(-4), t];
  setTimeout(() => { toasts.value = toasts.value.filter((x) => x.id !== t.id); }, 5200);
}
let clear = 0;
export function flash(title: string, sub: string | undefined, icon: IconName, tone: Tone, ms = 3000) {
  const b: Banner = { id: id++, title, icon, tone, ...(sub ? { sub } : {}) };
  banner.value = b;
  clearTimeout(clear);
  clear = window.setTimeout(() => { if (banner.value?.id === b.id) banner.value = null; }, ms);
}
export function closeAll() {
  batch(() => { panel.value = null; mode.value = { kind: 'idle' }; plan.value = null; sel.value = null; confirmLaunch.value = null; replacing.value = null; });
}
