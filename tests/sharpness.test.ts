import { describe, expect, it } from 'vitest';
import { Sharpness } from '../src/render/sharpness';

/** A pretend display: frames arrive on multiples of its refresh, however quickly they were drawn. */
function run(s: Sharpness, seconds: number, refresh: number, cost: (ratio: number, t: number) => number) {
  let now = 0;
  const seen: { t: number; ratio: number; ms: number }[] = [];
  while (now < seconds * 1000) {
    const ms = Math.ceil(cost(s.ratio, now) / refresh) * refresh;
    now += ms;
    s.frame(ms, now);
    seen.push({ t: now, ratio: s.ratio, ms });
  }
  return seen;
}
const share = <T>(xs: T[], f: (x: T) => boolean) => xs.filter(f).length / xs.length;

describe('sharpness', () => {
  it('keeps full detail when the browser itself is limited to 30 frames a second', () => {
    const seen = run(new Sharpness(() => 1.6), 120, 33.3, () => 6);
    expect(share(seen, (x) => x.ratio === 1.6)).toBeGreaterThan(0.93);
  });
  it('softens the picture until a slow machine is smooth', () => {
    const seen = run(new Sharpness(() => 1.6), 60, 16.7, (r) => 3 + 11 * r * r);
    const late = seen.filter((x) => x.t > 20_000);
    expect(share(late, (x) => x.ms < 17)).toBeGreaterThan(0.9);
    expect(late[late.length - 1]!.ratio).toBeGreaterThan(0.85);
  });
  it('takes the detail back after a hiccup', () => {
    const s = new Sharpness(() => 1.6);
    const seen = run(s, 60, 16.7, (r, t) => (t > 5000 && t < 12000 ? 14 * r * r : 5 * r * r));
    expect(Math.min(...seen.map((x) => x.ratio))).toBeLessThan(1.4);
    expect(s.ratio).toBe(1.6);
  });
});
