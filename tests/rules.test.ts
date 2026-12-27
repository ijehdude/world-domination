import { describe, expect, it } from 'vitest';
import { ITEMS, STOCK_MAX, type ItemId } from '../src/content/items';
import { answer, cannotAnswer, resolve } from '../src/core/resolve';
import { copy, has, income, nation, opinionOf, people, preview, refuse, refusePlan, swayChance, threats, workshops, yesChance } from '../src/core/rules';
import { newGame } from '../src/core/setup';
import type { Action, Event, Game, LeaderId } from '../src/core/types';

const start = (seed = 1, rivals: LeaderId[] = ['concord', 'front', 'mandate', 'league']) => newGame({ player: 'atlantic', rivals, difficulty: 'normal', seed });
const change = (g: Game, f: (g: Game) => void) => { const c = copy(g); f(c); return c; };
const of = <T extends Event['type']>(ev: Event[], type: T) => ev.filter((e): e is Extract<Event, { type: T }> => e.type === type);
const launch = (payload: ItemId, target: LeaderId, city = 0): Action => ({ kind: 'prepared', step: 'launch', shots: [{ payload, target, city }] });

describe('a new game', () => {
  it('seats the player first, with five cities each and the same number of people for every rival', () => {
    const g = start();
    expect(g.order).toEqual(['atlantic', 'concord', 'front', 'mandate', 'league']);
    for (const id of g.order) { expect(nation(g, id).cities).toHaveLength(5); expect(people(nation(g, id))).toBeCloseTo(id === 'atlantic' ? 105 : 100, 0); }
  });
  it('is the same again from the same seed, and different from another', () => {
    expect(start(5)).toEqual(start(5));
    expect(start(5)).not.toEqual(start(6));
  });
  it('takes from one to four rivals, and never the player twice', () => {
    expect(newGame({ player: 'front', rivals: ['front', 'front', 'accord'], difficulty: 'easy', seed: 1 }).order).toEqual(['front', 'accord']);
  });
});

describe('two actions a turn', () => {
  it('are different ones, and never three', () => {
    const g = start();
    expect(refusePlan(g, 'atlantic', [{ kind: 'resources' }, { kind: 'resources' }])).toMatch(/different/);
    expect(refusePlan(g, 'atlantic', [{ kind: 'resources' }, { kind: 'media' }, { kind: 'defence', items: ['aa'] }])).toMatch(/Two/);
    expect(refusePlan(g, 'atlantic', [{ kind: 'resources' }, { kind: 'media' }])).toBeNull();
  });
  it('can build on each other: taxes pay for this turn’s weapons', () => {
    const g = change(start(), (c) => { nation(c, 'atlantic').money = 8; });
    const buy: Action = { kind: 'production', buy: { warhead1: 3 } };
    expect(refusePlan(g, 'atlantic', [buy])).toMatch(/afford/);
    expect(refusePlan(g, 'atlantic', [buy, { kind: 'resources' }])).toBeNull();
    const r = resolve(g, { atlantic: [buy, { kind: 'resources' }] });
    expect(has(nation(r.game, 'atlantic'), 'warhead1')).toBe(4);
    expect(nation(r.game, 'atlantic').money).toBe(8 + income(g, 'atlantic') - 3 * ITEMS.warhead1.cost);
  });
  it('can build on each other: what is learned this turn can be built this turn', () => {
    const g = change(start(), (c) => { nation(c, 'atlantic').money = 60; });
    const plan: Action[] = [{ kind: 'production', buy: { warhead2: 1 } }, { kind: 'technology', item: 'warhead2' }];
    expect(refusePlan(g, 'atlantic', plan)).toBeNull();
    const n = nation(resolve(g, { atlantic: plan }).game, 'atlantic');
    expect([n.tech.warhead2, has(n, 'warhead2')]).toEqual([true, 1]);
  });
  it('cannot spend the same money twice', () => {
    const g = change(start(), (c) => { nation(c, 'atlantic').money = 20; });
    const a: Action = { kind: 'production', buy: { warhead1: 2 } }, b: Action = { kind: 'technology', item: 'warhead2' };
    expect(refuse(g, 'atlantic', a)).toBeNull();
    expect(refuse(g, 'atlantic', b)).toBeNull();
    expect(refusePlan(g, 'atlantic', [a, b])).toMatch(/afford/);
  });
  it('do what the preview says they will', () => {
    const g = start(3);
    const plan: Action[] = [{ kind: 'resources' }, { kind: 'production', buy: { jet: 2, am: 1 } }];
    const p = preview(g, 'atlantic', plan), n = nation(resolve(g, { atlantic: plan }).game, 'atlantic');
    expect([n.money, n.stock]).toEqual([p.money, p.stock]);
  });
  it('are refused with a reason', () => {
    const g = change(start(), (c) => { nation(c, 'atlantic').truce.front = 3; nation(c, 'front').truce.atlantic = 3; nation(c, 'atlantic').sick = ['media']; nation(c, 'mandate').cities[2]!.pop = 0; });
    const no = (a: Action) => refuse(g, 'atlantic', a);
    expect(no({ kind: 'media' })).toMatch(/illness/);
    expect(no({ kind: 'direct', item: 'troops1', target: 'front', city: 0 })).toMatch(/truce/);
    expect(no({ kind: 'propaganda', target: 'atlantic', city: 0 })).toMatch(/rival/);
    expect(no({ kind: 'propaganda', target: 'mandate', city: 2 })).toMatch(/Nobody/);
    expect(no({ kind: 'production', buy: { sub: 1 } })).toMatch(/know how/);
    expect(no({ kind: 'production', buy: { aa: STOCK_MAX } })).toMatch(/keep/);
    expect(no({ kind: 'production', buy: { aa: 3, am: 3, jet: 4 } })).toMatch(new RegExp(`${workshops(nation(g, 'atlantic'))} things`));
    expect(no({ kind: 'technology', item: 'rocket3' })).toMatch(/first/);
    expect(no({ kind: 'direct', item: 'troops3', target: 'mandate', city: 0 })).toMatch(/stock/);
    expect(no(launch('warhead1', 'mandate'))).toMatch(/Prepare/);
  });
});

describe('prepared attacks', () => {
  const ready = (item: ItemId, extra: (g: Game) => void = () => {}, seed = 1) => change(start(seed), (c) => { const n = nation(c, 'atlantic'); n.ready = item; for (const x of ['warhead1', 'warhead2', 'satellite', 'bio2'] as ItemId[]) n.stock[x] = 3; extra(c); });
  it('take two turns, and everyone can see them coming', () => {
    const a = resolve(start(), { atlantic: [{ kind: 'prepared', step: 'prepare', item: 'rocket1' }] });
    expect(nation(a.game, 'atlantic').ready).toBe('rocket1');
    expect(has(nation(a.game, 'atlantic'), 'rocket1')).toBe(0);
    expect(threats(a.game, 'front')).toContain('atlantic');
    const before = nation(a.game, 'front').cities[0]!.pop;
    const b = resolve(a.game, { atlantic: [launch('warhead1', 'front')] });
    const hit = of(b.events, 'strike')[0]!;
    expect(hit.kills).toBeGreaterThan(5);
    expect(nation(b.game, 'front').cities[0]!.pop).toBeCloseTo(before - hit.kills, 5);
    expect([nation(b.game, 'atlantic').ready, has(nation(b.game, 'atlantic'), 'warhead1')]).toEqual([null, 0]);
  });
  it('are lost if they are not launched', () => {
    const r = resolve(ready('rocket1'), { atlantic: [{ kind: 'resources' }] });
    expect(of(r.events, 'wasted')).toHaveLength(1);
    expect(nation(r.game, 'atlantic').ready).toBeNull();
  });
  it('can only carry what they can lift', () => {
    expect(refuse(ready('rocket1'), 'atlantic', launch('warhead2', 'front'))).toMatch(/cannot carry/);
    expect(refuse(ready('bomber'), 'atlantic', launch('satellite', 'front'))).toMatch(/cannot carry/);
    expect(refuse(ready('shuttle'), 'atlantic', launch('warhead1', 'front'))).toMatch(/cannot carry/);
    expect(refuse(ready('shuttle'), 'atlantic', launch('satellite', 'front'))).toBeNull();
  });
  it('are shot down about as often as the battery promises, and only by the right battery', () => {
    const rate = (weapon: ItemId, items: ('aa' | 'am')[]) => {
      let down = 0;
      for (let i = 0; i < 400; i++) { const r = resolve(ready(weapon, (c) => { c.rng = i * 7919; const f = nation(c, 'front'); f.stock.aa = f.stock.am = 1; }, 1), { atlantic: [launch('warhead1', 'front')], front: [{ kind: 'defence', items }] }); if (of(r.events, 'strike')[0]!.stopped) down++; }
      return down / 400;
    };
    expect(rate('rocket1', ['am'])).toBeGreaterThan(0.73);
    expect(rate('rocket1', ['am'])).toBeLessThan(0.87);
    expect(rate('rocket1', ['aa'])).toBe(0);
    expect(rate('jet', ['aa'])).toBeGreaterThan(0.73);
    expect(rate('sub', ['aa', 'am'])).toBe(0);
  });
  it('use up batteries whether or not anything comes', () => {
    const r = resolve(start(), { atlantic: [{ kind: 'defence', items: ['aa', 'am'] }] });
    expect([has(nation(r.game, 'atlantic'), 'aa'), has(nation(r.game, 'atlantic'), 'am')]).toEqual([0, 0]);
  });
  it('three times from a carrier, never with more warheads than there are', () => {
    const g = ready('carrier');
    const three = (n: number): Action => ({ kind: 'prepared', step: 'launch', shots: Array.from({ length: n }, (_, i) => ({ payload: 'warhead1' as const, target: 'front' as const, city: i % 5 })) });
    expect(refuse(g, 'atlantic', three(4))).toMatch(/that many/);
    expect(refuse(change(g, (c) => { nation(c, 'atlantic').stock.warhead1 = 2; }), 'atlantic', three(3))).toMatch(/enough/);
    expect(of(resolve(g, { atlantic: [three(3)] }).events, 'strike')).toHaveLength(3);
  });
  it('leave a satellite’s target empty', () => {
    const r = resolve(ready('shuttle'), { atlantic: [launch('satellite', 'front', 3)] });
    expect(nation(r.game, 'front').cities[3]!.pop).toBe(0);
  });
  it('go on to the largest city if the one aimed at is already gone', () => {
    const g = ready('rocket1', (c) => { nation(c, 'front').cities[0]!.pop = 2; const m = nation(c, 'concord'); m.ready = 'rocket1'; m.stock.warhead1 = 1; });
    const r = resolve(g, { concord: [launch('warhead1', 'front')], atlantic: [launch('warhead1', 'front')] });
    const hits = of(r.events, 'strike');
    expect(hits).toHaveLength(2);
    expect(hits[0]!.city).toBe(0);
    const c = nation(g, 'front').cities;
    expect(hits[1]!.city).toBe(c.findIndex((x) => x.pop === Math.max(...c.map((y) => y.pop))));
  });
  it('come home, with nothing used up, if nobody is left at all', () => {
    const g = ready('rocket1', (c) => { nation(c, 'front').cities.forEach((x, i) => { x.pop = i ? 0 : 1; }); const m = nation(c, 'concord'); m.ready = 'rocket1'; m.stock.warhead1 = 1; });
    const r = resolve(g, { concord: [launch('warhead1', 'front')], atlantic: [launch('warhead1', 'front'), { kind: 'direct', item: 'troops1', target: 'front', city: 0 }] });
    // Whoever goes first, one of them arrives too late.
    expect(of(r.events, 'strike')).toHaveLength(1);
    expect(of(r.events, 'late').length).toBeGreaterThan(0);
    const n = nation(r.game, 'atlantic'), flew = of(r.events, 'strike')[0]!.by === 'atlantic';
    expect([has(n, 'warhead1'), has(n, 'rocket1'), has(n, 'troops1')]).toEqual(flew ? [2, 1, 1] : [3, 2, 1]);
    expect(nation(r.game, 'front').alive).toBe(false);
  });
});

describe('sickness', () => {
  it('goes on for three turns after the hit, and then stops', () => {
    let g = change(start(), (c) => { const n = nation(c, 'atlantic'); n.ready = 'rocket2'; n.stock.bio2 = 1; nation(c, 'front').cities[1]!.pop = 60; });
    const r = resolve(g, { atlantic: [launch('bio2', 'front', 1)] });
    expect(of(r.events, 'plague')).toHaveLength(0);
    expect(nation(r.game, 'front').sick).toHaveLength(1);
    g = r.game;
    const died: number[] = [];
    for (let i = 0; i < 5; i++) { const t = resolve(g, {}); died.push(of(t.events, 'plague').length); g = t.game; }
    expect(died).toEqual([1, 1, 1, 0, 0]);
    expect(nation(g, 'front').sick).toHaveLength(0);
  });
});

describe('propaganda', () => {
  it('moves people without losing any', () => {
    for (let seed = 1; seed < 40; seed++) {
      const g = start(seed);
      const all = (x: Game) => x.order.reduce((a, id) => a + people(nation(x, id)), 0);
      const r = resolve(g, { atlantic: [{ kind: 'propaganda', target: 'league', city: 2 }] });
      expect(Math.abs(all(r.game) - all(g))).toBeLessThan(0.11);
      const e = of(r.events, 'propaganda')[0]!;
      expect(people(nation(r.game, 'atlantic')) - people(nation(g, 'atlantic'))).toBeCloseTo(e.won ? e.moved : -e.moved, 5);
    }
  });
  it('works better the louder you are', () => {
    const g = start();
    const loud = { ...nation(g, 'atlantic'), media: 90 };
    expect(swayChance(loud, nation(g, 'front'))).toBeGreaterThan(swayChance(nation(g, 'atlantic'), nation(g, 'front')));
  });
});

describe('talking', () => {
  const offered = (deal: Game['offers'][number]['deal'], f: (g: Game) => void = () => {}) => change(start(), (c) => { c.offers = [{ from: 'front', deal }]; f(c); });
  it('a truce binds both sides, for as long as was agreed', () => {
    const g = offered({ type: 'truce', turns: 3, money: 12 });
    const r = answer(g, 0, true).game;
    expect(nation(r, 'atlantic').money).toBe(nation(g, 'atlantic').money + 12);
    let x = r;
    const left: number[] = [];
    for (let i = 0; i < 4; i++) { left.push(nation(x, 'atlantic').truce.front!); expect(nation(x, 'front').truce.atlantic).toBe(nation(x, 'atlantic').truce.front); x = resolve(x, {}).game; }
    expect(left).toEqual([3, 2, 1, 0]);
  });
  it('money on offer goes back if the answer is no, or if there is none', () => {
    const g = offered({ type: 'truce', turns: 3, money: 12 });
    const was = nation(g, 'front').money;
    expect(nation(answer(g, 0, false).game, 'front').money).toBe(was + 12);
    expect(nation(resolve(g, {}).game, 'front').money).toBe(was + 12);
  });
  it('a demand can be paid or refused, but not paid with money that is not there', () => {
    const rich = offered({ type: 'demand', money: 20 }), poor = offered({ type: 'demand', money: 20 }, (c) => { nation(c, 'atlantic').money = 9; });
    expect(nation(answer(rich, 0, true).game, 'atlantic').money).toBe(nation(rich, 'atlantic').money - 20);
    expect(cannotAnswer(poor, poor.offers[0]!)).toMatch(/afford/);
    expect(nation(answer(poor, 0, true).game, 'atlantic').money).toBe(9);
  });
  it('gifts are remembered, and money makes a yes more likely', () => {
    const g = start();
    const r = resolve(g, { atlantic: [{ kind: 'diplomacy', target: 'front', deal: { type: 'gift', money: 20 } }] }).game;
    expect(opinionOf(r, 'front', 'atlantic')).toBeGreaterThan(opinionOf(g, 'front', 'atlantic') + 10);
    const p = (money: number) => yesChance(g, 'atlantic', 'front', { type: 'truce', turns: 4, money });
    expect(p(20)).toBeGreaterThan(p(0));
  });
  it('attacks are remembered too, by the victim most of all', () => {
    const r = resolve(start(), { atlantic: [{ kind: 'direct', item: 'troops1', target: 'front', city: 0 }] }).game;
    expect(opinionOf(r, 'front', 'atlantic')).toBeLessThan(opinionOf(start(), 'front', 'atlantic'));
  });
});

describe('the end', () => {
  const last = (who: LeaderId[]) => (c: Game) => { for (const id of who) nation(c, id).cities.forEach((x, i) => { x.pop = i ? 0 : 1; }); };
  it('comes when one nation is left', () => {
    const g = change(start(1, ['front']), (c) => { last(['front'])(c); });
    const r = resolve(g, { atlantic: [{ kind: 'direct', item: 'troops1', target: 'front', city: 0 }] });
    expect(r.game.outcome).toEqual({ winner: 'atlantic', turn: 1 });
    expect(of(r.events, 'fallen').map((e) => e.who)).toEqual(['front']);
  });
  it('comes for the player as soon as they fall, and the largest nation takes the world', () => {
    const g = change(start(), (c) => { last(['atlantic'])(c); nation(c, 'league').cities[0]!.pop = 70; nation(c, 'front').stock.troops1 = 1; });
    const r = resolve(g, { front: [{ kind: 'direct', item: 'troops1', target: 'atlantic', city: 0 }] });
    expect(r.game.outcome?.winner).toBe('league');
  });
  it('leaves nobody without the price of a loaf', () => {
    const g = change(start(), (c) => { nation(c, 'atlantic').money = 0; });
    expect(nation(resolve(g, {}).game, 'atlantic').money).toBeGreaterThan(0);
  });
});
