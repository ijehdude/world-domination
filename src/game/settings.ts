import { effect, signal } from '@preact/signals';
import type { Quality } from '../render/assets';

export type Pace = 'cinematic' | 'brisk' | 'instant';
export interface Settings {
  quality: Quality;
  music: number;
  effects: number;
  muted: boolean;
  pace: Pace;
  /** Move the camera to important things that happen on other people's turns. */
  follow: boolean;
  calm: boolean;
  scale: number;
  advice: boolean;
  /** Letters on badges, for players who cannot rely on colour. */
  marks: boolean;
}
const KEY = 'world-domination:settings';
/** A phone or small tablet held upright: panels rise from the bottom instead of sitting at the side. */
export const PHONE = '(max-width: 820px) and (min-height: 541px)';
/** A phone held sideways: very little height, so panels take the right-hand side or the whole screen. */
export const SIDEWAYS = '(max-height: 540px)';
/** Fingers cannot point at a thing without pressing it. */
export const touch = () => matchMedia('(hover: none)').matches;
const small = matchMedia(`${PHONE}, ${SIDEWAYS}`).matches;
const DEFAULTS: Settings = {
  quality: small ? 'medium' : 'high',
  music: 0.6,
  effects: 0.8,
  muted: false,
  pace: 'cinematic',
  follow: true,
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  scale: 1,
  advice: true,
  marks: false,
};
function load(): Settings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
  } catch {
    return DEFAULTS;
  }
}
export const settings = signal<Settings>(load());
export const setSetting = <K extends keyof Settings>(k: K, v: Settings[K]) => { settings.value = { ...settings.value, [k]: v }; };

/** Larger letters leave room for less, so a window counts as smaller by as much as the text is larger. */
const fitted = (q: string, k: number) => (k === 1 ? q : q.replace(/(min|max)-(width|height): ?([\d.]+)px/g, (_, end: string, side: string, n: string) => `${end}-${side}: ${(end === 'max' ? +n * k : (+n - 1) * k + 0.02).toFixed(2)}px`));
/** Does the window answer this description, at the text size in use? */
export const media = (q: string) => matchMedia(fitted(q, settings.value.scale));
/** What each rule said to begin with. Held for good: a rule that was forgotten would be scaled a second time. */
const written = new Map<CSSMediaRule, string>();
/** The stylesheets have to agree with the line above. */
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
