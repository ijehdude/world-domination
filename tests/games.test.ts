import { describe, expect, it } from 'vitest';
import { STOCK_MAX } from '../src/content/items';
import { LEADER_IDS } from '../src/content/leaders';
import { think, thinkAll } from '../src/core/ai';
import { answer, resolve } from '../src/core/resolve';
import { copy, living, nation, people, refusePlan } from '../src/core/rules';
import { newGame } from '../src/core/setup';
import type { Difficulty, Event, Game } from '../src/core/types';
import { reveal } from '../src/game/reveal';
import { seen, tell } from '../src/game/words';

/** Whole games with the computer in every chair. */
function* war(seed: number, difficulty: Difficulty, rivals = 4): Generator<{ before: Game; plans: ReturnType<typeof thinkAll>; after: Game; events: Event[] }> {
  const ids = [...LEADER_IDS].sort((a, b) => ((seed * 31 + a.length * 17 + a.charCodeAt(2)) % 23) - ((seed * 31 + b.length * 17 + b.charCodeAt(2)) % 23));
  let g = newGame({ player: ids[0]!, rivals: ids.slice(1, 1 + rivals), difficulty, seed });
  while (!g.outcome) {
    while (g.offers.length) g = answer(g, 0, seed % 2 === 0).game;
    const before = g, table = copy(g);
    const plans = { ...thinkAll(table), [g.player]: think(table, g.player) };
    const r = resolve(table, plans);
    yield { before, plans, after: r.game, events: r.events };
    g = r.game;
    if (g.turn > 400) throw new Error('this one never ends');
  }
}
const LEVEL: Difficulty[] = ['easy', 'normal', 'hard'];
const SEEDS = Array.from({ length: 45 }, (_, i) => i + 1);

describe('whole games', () => {
  it('end, and stay within the rules on every turn', () => {
    for (const seed of SEEDS) for (const { before, plans, after, events } of war(seed, LEVEL[seed % 3]!, 1 + (seed % 4))) {
      const at = `seed ${seed}, turn ${before.turn}`;
      for (const [who, plan] of Object.entries(plans)) expect(refusePlan(before, who as 'atlantic', plan!), `${at}, ${who} ${JSON.stringify(plan)}`).toBeNull();
      const lost = events.reduce((a, e) => a + (e.type === 'strike' || e.type === 'troops' || e.type === 'plague' ? e.kills : 0), 0);
      const all = (g: Game) => g.order.reduce((a, id) => a + people(nation(g, id)), 0);
      // The last few hundred thousand of a dying city leave it, so a little may be missing.
      const gone = all(before) - lost - all(after);
      expect(gone, at).toBeGreaterThan(-0.11);
      expect(gone, at).toBeLessThan(0.31 * events.length + 0.11);
      for (const id of after.order) {
        const n = nation(after, id);
        for (const c of n.cities) { expect(c.pop, at).toBeGreaterThanOrEqual(0); expect(Number.isFinite(c.pop), at).toBe(true); if (!c.pop) expect(c.plague, at).toBeNull(); }
        for (const [k, v] of Object.entries(n.stock)) { expect(v, `${at} ${k}`).toBeGreaterThanOrEqual(0); expect(v, `${at} ${k}`).toBeLessThanOrEqual(STOCK_MAX); }
        for (const o of Object.values(n.opinion)) { expect(o, at).toBeGreaterThanOrEqual(0); expect(o, at).toBeLessThanOrEqual(100); }
        for (const [o, t] of Object.entries(n.truce)) expect(nation(after, o as 'atlantic').truce[id] ?? 0, at).toBe(t);
        expect(Number.isInteger(n.money) && n.money > 0, `${at} money ${n.money}`).toBe(true);
        expect(n.alive, at).toBe(people(n) > 0);
      }
      if (after.outcome) expect(living(after).length <= 1 || !nation(after, after.player).alive, at).toBe(true);
      expect(after.history).toHaveLength(after.turn);
    }
  });
  it('play out the same way again after being saved and loaded', () => {
    for (const seed of [3, 8, 14]) {
      let g = newGame({ player: 'accord', rivals: ['front', 'league', 'concord'], difficulty: 'hard', seed });
      let h = JSON.parse(JSON.stringify(g)) as Game;
      for (let i = 0; i < 15 && !g.outcome; i++) {
        const step = (x: Game) => { const t = copy(x); return resolve(t, { ...thinkAll(t), accord: think(t, 'accord') }).game; };
        g = step(g);
        h = JSON.parse(JSON.stringify(step(h))) as Game;
      }
      expect(h).toEqual(JSON.parse(JSON.stringify(g)));
    }
  });
  it('leave the game they were given alone', () => {
    const g = newGame({ player: 'accord', rivals: ['front', 'league'], difficulty: 'normal', seed: 4 }), was = JSON.stringify(g);
    const t = copy(g);
    resolve(t, thinkAll(t));
    resolve(g, thinkAll(copy(g)));
    expect(JSON.stringify(g)).toBe(was);
  });
});

describe('the show', () => {
  it('adds up to what really happened, event by event', () => {
    for (const seed of SEEDS) for (const { before, after, events } of war(seed, LEVEL[seed % 3]!, 1 + (seed % 4))) {
      const end = events.reduce(reveal, before);
      for (const id of after.order) {
        const at = `seed ${seed}, turn ${before.turn}, ${id}`, a = nation(end, id), b = nation(after, id);
        expect(a.cities.map((c) => c.pop), at).toEqual(b.cities.map((c) => c.pop));
        const stock = (n: typeof a) => Object.entries(n.stock).filter(([, k]) => k).sort();
        expect(stock(a), at).toEqual(stock(b));
        expect([a.ready, a.alive, Object.keys(a.tech).sort()], at).toEqual([b.ready, b.alive, Object.keys(b.tech).sort()]);
        expect(Math.max(8, a.money), at).toBe(b.money);
        a.cities.forEach((c, i) => expect(!!c.plague || !b.cities[i]!.plague, `${at}: sickness in ${c.name}`).toBe(true));
      }
    }
  });
});

describe('the news', () => {
  it('puts every kind of event into words', () => {
    const met = new Set<string>();
    for (const seed of SEEDS) for (const { after, events } of war(seed, LEVEL[seed % 3]!)) for (const e of events) {
      met.add(e.type);
      const t = tell(after, e);
      expect(t.text, JSON.stringify(e)).toMatch(/^[A-Z$\d\u00a1].*[.!?]$/);
      expect(t.text, JSON.stringify(e)).not.toMatch(/undefined|NaN|null|\[object| {2}|\ba [aeiou]/);
    }
    for (const k of ['income', 'built', 'learned', 'media', 'shield', 'prepare', 'strike', 'troops', 'spy', 'plague', 'sick', 'propaganda', 'truce', 'refused', 'offer', 'fallen', 'end']) expect(met, k).toContain(k);
  });
  it('keeps what rivals do behind closed doors to itself', () => {
    const g = newGame({ player: 'atlantic', rivals: ['front', 'league'], difficulty: 'normal', seed: 1 });
    const theirs: Event = { type: 'built', who: 'front', buy: { sub: 1 } };
    expect(seen(g, theirs)).toBe(false);
    nation(g, 'atlantic').intel.front = 2;
    expect(seen(g, theirs)).toBe(true);
    expect(seen(g, { type: 'gift', from: 'front', to: 'league', money: 10 })).toBe(false);
    expect(seen(g, { type: 'prepare', who: 'league', item: 'jet' })).toBe(true);
    // A clean job by somebody else's spy: only the victim notices, and not who it was.
    const job: Event = { type: 'spy', by: 'front', target: 'atlantic', item: 'spy1', caught: false, money: 9, loot: null, plans: false };
    expect(seen(g, job)).toBe(true);
    expect(tell(g, job).text).not.toMatch(/Cordero/);
    expect(seen(g, { ...job, target: 'league' })).toBe(false);
  });
});

describe('what leaders say', () => {
  const at = (opinion: number) => { const g = newGame({ player: 'atlantic', rivals: ['front', 'league'], difficulty: 'normal', seed: 1 }); nation(g, 'front').opinion.atlantic = opinion; return g; };
  const hit: Event = { type: 'strike', by: 'front', target: 'atlantic', city: 0, carrier: 'rocket2', payload: 'warhead2', stopped: false, kills: 14, left: 6 };
  it('depends on what they think of you', () => {
    expect(tell(at(30), hit).line?.[1]).toBe('nuke');
    expect(tell(at(70), hit).line?.[1]).toBe('betrayed');
    expect(tell(at(30), { type: 'prepare', who: 'front', item: 'rocket1' }).line?.[1]).toBe('threat');
    expect(tell(at(60), { type: 'prepare', who: 'front', item: 'rocket1' }).line).toBeUndefined();
  });
  it('changes when they are nearly gone', () => {
    const g = at(50), mine: Event = { ...hit, by: 'atlantic', target: 'front' };
    expect(tell(g, mine).line?.[1]).toBe('nuked');
    nation(g, 'front').cities.forEach((c) => { c.pop = 4; });
    expect(tell(g, mine).line?.[1]).toBe('losing');
  });
});
