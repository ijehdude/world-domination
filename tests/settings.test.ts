import { describe, expect, it } from 'vitest';

const store = new Map<string, string>([['world-domination:settings', '{"pace":"brisk","follow":true,"advice":false,"marks":true,"music":0.2}']]);
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } },
  matchMedia: () => ({ matches: false }),
  addEventListener: () => {},
  document: { documentElement: { style: { setProperty: () => {} }, classList: { toggle: () => {} } }, styleSheets: [] },
});
const { sane, setSetting, settings } = await import('../src/game/settings');
const usual = sane(null);

describe('settings', () => {
  it('from the previous version of the game are taken over, without the ones that are gone', () => {
    expect(settings.value).toEqual({ ...usual, pace: 'brisk', music: 0.2 });
  });
  it('are kept', () => {
    setSetting('scale', 1.25);
    expect(sane(JSON.parse(store.get('world-domination:settings')!))).toEqual({ ...usual, pace: 'brisk', music: 0.2, scale: 1.25 });
  });
  it('that make no sense are left out', () => {
    for (const x of [null, undefined, 7, 'x', [], {}, { quality: 'ultra' }, { pace: 3 }, { music: -1 }, { effects: '0.4' }, { muted: 'no' }, { calm: null }, { scale: 40 }, { scale: 0 }]) expect(sane(x)).toEqual(usual);
    expect(sane({ quality: 'ultra', muted: true })).toEqual({ ...usual, muted: true });
  });
});
