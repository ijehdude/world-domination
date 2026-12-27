import { effect, signal } from '@preact/signals';
import type { Detail } from '../render/fx';

export type Pace = 'cinematic' | 'brisk' | 'instant';
export interface Settings {
  quality: Detail;
  music: number;
  effects: number;
  muted: boolean;
  pace: Pace;
  calm: boolean;
  scale: number;
}
const KEY = 'world-domination:settings';
/** Fingers cannot point at a thing without pressing it. */
export const touch = () => matchMedia('(hover: none)').matches;
const small = matchMedia('(max-width: 820px), (max-height: 540px)').matches;
const DEFAULTS: Settings = {
  quality: small ? 'medium' : 'high',
  music: 0.6,
  effects: 0.8,
  muted: false,
  pace: 'cinematic',
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  scale: 1,
};
/** What was stored, as far as it makes sense. An older version, or a curious player, may have left something else. */
export function sane(x: unknown): Settings {
  const s = (x && typeof x === 'object' ? x : {}) as Partial<Record<keyof Settings, unknown>>;
  const one = <T extends string>(v: unknown, of: readonly T[], or: T) => (of.includes(v as T) ? (v as T) : or);
  const between = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : or);
  const yes = (v: unknown, or: boolean) => (typeof v === 'boolean' ? v : or);
  return {
    quality: one(s.quality, ['low', 'medium', 'high'], DEFAULTS.quality),
    music: between(s.music, 0, 1, DEFAULTS.music),
    effects: between(s.effects, 0, 1, DEFAULTS.effects),
    muted: yes(s.muted, DEFAULTS.muted),
    pace: one(s.pace, ['cinematic', 'brisk', 'instant'], DEFAULTS.pace),
    calm: yes(s.calm, DEFAULTS.calm),
    scale: between(s.scale, 0.8, 1.5, DEFAULTS.scale),
  };
}
function load(): Settings {
  try { return sane(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return DEFAULTS; }
}
export const settings = signal<Settings>(load());
export const setSetting = <K extends keyof Settings>(k: K, v: Settings[K]) => { settings.value = { ...settings.value, [k]: v }; };

/** Larger letters leave room for less, so a window counts as smaller by as much as the text is larger. */
const fitted = (q: string, k: number) => (k === 1 ? q : q.replace(/(min|max)-(width|height): ?([\d.]+)px/g, (_, end: string, side: string, n: string) => `${end}-${side}: ${(end === 'max' ? +n * k : (+n - 1) * k + 0.02).toFixed(2)}px`));
/** What each rule said to begin with. Held for good: a rule that was forgotten would be scaled a second time. */
const written = new Map<CSSMediaRule, string>();
/** The stylesheets are told the same. */
function rescale() {
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try { rules = sheet.cssRules; } catch { continue; } // a browser extension's, and none of our business
    for (const r of rules) {
      if (!(r instanceof CSSMediaRule)) continue;
      const q = written.get(r) ?? r.media.mediaText;
      written.set(r, q);
      const to = fitted(q, settings.value.scale);
      if (r.media.mediaText !== to) r.media.mediaText = to;
    }
  }
}
addEventListener('load', rescale);
effect(() => {
  const s = settings.value;
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private browsing: settings last for the visit */ }
  document.documentElement.style.setProperty('--scale', String(s.scale));
  document.documentElement.classList.toggle('calm', s.calm);
  rescale();
});
