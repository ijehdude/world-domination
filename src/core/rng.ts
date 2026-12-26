/** mulberry32. The state lives in the save file, so a reload replays identically. */
export interface Rng { rng: number }
export function rand(s: Rng): number { s.rng = (s.rng + 0x6d2b79f5) | 0; let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
export const range = (s: Rng, a: number, b: number) => a + rand(s) * (b - a);
export const int = (s: Rng, a: number, b: number) => Math.floor(range(s, a, b + 1));
export const chance = (s: Rng, p: number) => rand(s) < p;
export const pick = <T>(s: Rng, a: readonly T[]): T => a[Math.floor(rand(s) * a.length)]!;
export function weighted<T>(s: Rng, items: readonly T[], w: (t: T) => number): T | null { const ws = items.map((i) => Math.max(0, w(i))), sum = ws.reduce((a, b) => a + b, 0); if (sum <= 0) return null; let r = rand(s) * sum; for (let i = 0; i < items.length; i++) if ((r -= ws[i]!) <= 0) return items[i]!; return items[items.length - 1]!; }
