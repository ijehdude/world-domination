import { describe, expect, it } from 'vitest';
import { think } from '../src/ai/think';
import { motion, RESOLUTIONS } from '../src/content/council';
import { EVENTS } from '../src/content/events';
import { FACTION_IDS, type FactionId } from '../src/content/factions';
import { SCENARIOS } from '../src/content/scenarios';
import { check } from '../src/core/check';
import { remember } from '../src/core/diplomacy';
import { startWar } from '../src/core/effects';
import { apply } from '../src/core/engine';
import { REGION_IDS } from '../src/core/map';
import { allied, atWar, conquestGoal, countsSubs, fac, key, NOTICE, pact, readyOf, regionName, regionsOf, STORAGE, tradeValue } from '../src/core/rules';
import { newGame } from '../src/core/setup';
import type { Command, GameEvent, GameState, Proposal } from '../src/core/types';
import { councilTally } from '../src/core/world';
import { atRisk, emptySlot, intact, loadSave, save, shelve } from '../src/game/saves';

/** Enough of a browser's storage for the saves. */
const disk = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) } });

const game = (player: FactionId = 'atlantic', seed = 42): GameState => newGame({ player, difficulty: 'officer', seed, options: { events: false } });
const war = (s: GameState, a: FactionId, b: FactionId) => { s.pacts[key(a, b)] = { war: s.turn, trade: false, nap: 0, ally: false, truce: 0 }; };
const offer = (s: GameState, p: Omit<Proposal, 'id' | 'line' | 'amount'> & { amount?: number }) => { const id = s.nextId++; s.inbox.push({ amount: 0, line: '', ...p, id }); return id; };

describe('peace treaties', () => {
  it('can hand over the region that wins the game', () => {
    const s = game();
    war(s, 'atlantic', 'concord');
    const goal = conquestGoal(s, 'atlantic');
    for (const id of REGION_IDS) if (regionsOf(s, 'atlantic').length < goal - 1 && !s.regions[id]!.owner) s.regions[id]!.owner = 'atlantic';
    expect(regionsOf(s, 'atlantic').length).toBe(goal - 1);
    const id = offer(s, { from: 'concord', kind: 'peace', cede: [regionsOf(s, 'concord').find((x) => x !== fac(s, 'concord').capital)!] });
    apply(s, { type: 'respond', id, accept: true });
    expect(s.outcome).toMatchObject({ kind: 'conquest', winner: 'atlantic' });
    // The replay on the last screen ends on the region that won it.
    const held = (i: number) => [...s.history.at(i)!.owners].filter((c) => c === String(FACTION_IDS.indexOf('atlantic'))).length;
    expect(held(-1)).toBe(goal);
  });
});

describe('ending a treaty', () => {
  const betrayed = (events: GameEvent[]) => events.find((e) => e.e === 'war')!;
  it('gives notice, and striking before it runs out is a betrayal', () => {
    const s = game();
    pact(s, 'atlantic', 'concord').ally = true;
    apply(s, { type: 'cancel', to: 'concord', kind: 'alliance' });
    expect(allied(s, 'atlantic', 'concord')).toBe(false);
    expect(check(s, 'atlantic', { type: 'cancel', to: 'concord', kind: 'nap' })).toMatch(/running out/);
    expect(betrayed(apply(s, { type: 'declare', on: 'concord' }))).toMatchObject({ betrayal: true });
  });
  it('leaves a longer pact only its notice to run', () => {
    const s = game();
    pact(s, 'atlantic', 'concord').nap = s.turn + 10;
    apply(s, { type: 'cancel', to: 'concord', kind: 'nap' });
    expect(pact(s, 'atlantic', 'concord').nap).toBe(s.turn + NOTICE);
    s.turn += NOTICE + 1;
    expect(betrayed(apply(s, { type: 'declare', on: 'concord' }))).toMatchObject({ betrayal: false });
  });
});

describe('an ally who calls for help', () => {
  const call = (ally: boolean) => {
    const s = game();
    pact(s, 'atlantic', 'concord').ally = ally;
    war(s, 'concord', 'league');
    return { s, id: offer(s, { from: 'concord', kind: 'joinwar', against: 'league' }) };
  };
  it('is lost by saying no, and by saying nothing, and it is reported', () => {
    for (const answer of ['no', 'silence']) {
      const { s, id } = call(true);
      const events = apply(s, answer === 'no' ? { type: 'respond', id, accept: false } : { type: 'pass' });
      expect(allied(s, 'atlantic', 'concord')).toBe(false);
      expect(events).toContainEqual({ e: 'broken', by: 'atlantic', on: 'concord', kind: 'alliance', call: true });
      expect(s.log.some((l) => l.text.includes('Their alliance is over'))).toBe(true);
    }
  });
  it('has no claim on somebody who is not an ally', () => {
    const { s } = call(false);
    const events = apply(s, { type: 'pass' });
    expect(events.some((e) => e.e === 'broken')).toBe(false);
    expect((s.factions.concord!.memory.atlantic ?? []).some((m) => m.key === 'abandoned')).toBe(false);
  });
});

describe('a candidate for Chancellor', () => {
  const ballot = () => {
    const s = game();
    for (const f of FACTION_IDS) if (f !== 'atlantic') remember(s, f, 'atlantic', 'gift', 'Adores you', 95, 90);
    s.council = { resolution: 'chancellor', target: 'atlantic', turn: s.turn };
    fac(s, 'atlantic').influence = 50;
    return s;
  };
  it('who declines is not elected, whatever was spent, and pays nothing', () => {
    const s = ballot();
    expect(councilTally(s, s.council!, { choice: 'abstain', spend: 0 }).passed).toBe(true);
    expect(councilTally(s, s.council!, { choice: 'no', spend: 50 }).passed).toBe(false);
    apply(s, { type: 'vote', choice: 'no', spend: 50 });
    expect(s.outcome).toBeNull();
    expect(fac(s, 'atlantic').influence).toBe(50);
  });
  it('gains votes by campaigning', () => {
    const s = ballot();
    const quiet = councilTally(s, s.council!, { choice: 'yes', spend: 0 });
    const loud = councilTally(s, s.council!, { choice: 'yes', spend: 50 });
    expect(loud.yes).toBeGreaterThan(quiet.yes);
    expect(loud.no).toBe(quiet.no);
    apply(s, { type: 'vote', choice: 'yes', spend: 50 });
    expect(s.outcome).toMatchObject({ kind: 'chancellor', winner: 'atlantic' });
    expect(fac(s, 'atlantic').influence).toBe(0);
  });
});

describe('a truce', () => {
  const setup = () => {
    const s = game();
    pact(s, 'atlantic', 'mandate').truce = s.turn + 5;
    war(s, 'concord', 'mandate');
    return s;
  };
  it('cannot be broken by joining somebody else\u2019s war', () => {
    const s = setup();
    pact(s, 'concord', 'league').truce = s.turn + 3;
    war(s, 'atlantic', 'league');
    expect(check(s, 'atlantic', { type: 'propose', to: 'concord', kind: 'joinwar', against: 'league' })).toMatch(/truce holds for 3 more turns/);
    const id = offer(s, { from: 'concord', kind: 'joinwar', against: 'mandate' });
    apply(s, { type: 'respond', id, accept: true });
    expect(atWar(s, 'atlantic', 'mandate')).toBe(false);
  });
  it('excuses allies from being called in, without blame', () => {
    const s = setup();
    pact(s, 'concord', 'mandate').war = 0;
    for (const x of ['atlantic', 'league'] as const) { pact(s, x, 'concord').ally = true; pact(s, x, 'mandate').truce = s.turn + 5; }
    const out: GameEvent[] = [];
    startWar(s, 'mandate', 'concord', out);
    expect(atWar(s, 'league', 'mandate') || atWar(s, 'atlantic', 'mandate')).toBe(false);
    expect(s.inbox).toHaveLength(0);
    expect(out.some((e) => e.e === 'refused')).toBe(false);
    expect(out.some((e) => e.e === 'note' && /truce/.test(e.text))).toBe(true);
    expect(allied(s, 'league', 'concord')).toBe(true);
  });
});

describe('an offer that events have overtaken', () => {
  it('lapses instead of ending an alliance', () => {
    for (const accept of [true, false]) {
      const s = game();
      pact(s, 'atlantic', 'concord').ally = true;
      war(s, 'concord', 'mandate');
      const id = offer(s, { from: 'concord', kind: 'joinwar', against: 'mandate' });
      war(s, 'atlantic', 'mandate'); // we were attacked by the same power before answering
      const out = apply(s, { type: 'respond', id, accept });
      expect(allied(s, 'atlantic', 'concord')).toBe(true);
      expect(out.map((e) => e.e)).toEqual(['note']);
      expect(s.inbox).toHaveLength(0);
    }
  });
});

describe('orders that make no sense', () => {
  it('are refused with a reason, never with a crash', () => {
    const s = newGame({ player: 'atlantic', difficulty: 'officer', seed: 3, powers: ['atlantic', 'concord', 'mandate'], options: { events: false } });
    fac(s, 'atlantic').funds = 1e6;
    fac(s, 'atlantic').influence = 200;
    for (const to of ['atlantic', 'league', 'nobody'] as FactionId[]) {
      const all: Command[] = [
        { type: 'gift', to, amount: 5 }, { type: 'charm', to }, { type: 'denounce', to }, { type: 'declare', on: to },
        { type: 'propose', to, kind: 'trade' }, { type: 'propose', to: 'concord', kind: 'joinwar', against: to },
        { type: 'cancel', to, kind: 'trade' }, { type: 'cancel', to, kind: 'alliance' }, { type: 'covert', op: 'steal', target: to },
      ];
      for (const c of all) expect(check(s, 'atlantic', c), JSON.stringify(c)).toEqual(expect.any(String));
    }
    s.council = { resolution: 'detente', target: null, turn: 1 };
    const home = fac(s, 'atlantic').capital;
    for (const n of [-5, 0.5, NaN]) {
      const all: Command[] = [
        { type: 'gift', to: 'concord', amount: n }, { type: 'vote', choice: 'yes', spend: n }, { type: 'propose', to: 'concord', kind: 'demand', amount: n },
        { type: 'recruit', region: home, unit: 'infantry', n }, ...(n === -5 ? [] : [{ type: 'market', good: 'oil', n } as const]),
      ];
      for (const c of all) expect(check(s, 'atlantic', c), JSON.stringify(c)).toEqual(expect.any(String));
    }
  });
});

describe('the market', () => {
  it('will not sell what the depots cannot hold', () => {
    const s = game();
    for (const good of ['oil', 'rares'] as const) {
      Object.assign(fac(s, 'atlantic'), { funds: 1e6, [good]: STORAGE[good] - 2 });
      expect(check(s, 'atlantic', { type: 'market', good, n: 2 })).toBeNull();
      expect(check(s, 'atlantic', { type: 'market', good, n: 3 })).toMatch(/No room/);
    }
  });
});

describe('words on screen', () => {
  it('names the choice that was made, in the place it was made', () => {
    for (const [id, E] of Object.entries(EVENTS)) for (let option = 0; option < E.options.length; option++) {
      const s = game('atlantic', 9);
      Object.assign(fac(s, 'atlantic'), { funds: 999, influence: 150, rares: 40, oil: 80 });
      const region = regionsOf(s, 'atlantic').find((x) => x !== fac(s, 'atlantic').capital)!;
      s.event = { id, turn: s.turn, region };
      const e = apply(s, { type: 'choose', option }).find((x) => x.e === 'outcome');
      if (e?.e !== 'outcome') throw new Error(`${id} has no ending`);
      expect(e.label, id).not.toMatch(/[{}]/);
      expect(e.text, id).not.toMatch(/[{}]/);
      if (E.options[option]!.label.includes('{region}')) expect(e.label, id).toContain(regionName(region));
    }
  });
  it('speaks to the person a motion is about', () => {
    for (const [id, R] of Object.entries(RESOLUTIONS)) for (const target of R.target ? FACTION_IDS : [null]) for (const reader of FACTION_IDS) {
      const m = motion(id, target, reader);
      expect(m.text + m.effect).not.toMatch(/[{}]/);
      if (target === reader) expect(m.text + m.effect, id).toMatch(/\b[Yy]ou(rs?)?\b/);
    }
  });
});

describe('saved games', () => {
  const copy = (s: GameState) => JSON.parse(JSON.stringify(s)) as GameState;
  it('are recognised at every point of a real game', () => {
    const s = newGame({ player: 'league', difficulty: 'warlord', seed: 77 });
    fac(s, 'league').human = false;
    const until = Date.now() + 6000;
    while (!s.outcome && s.turn < 45 && Date.now() < until) {
      for (const c of think(s, s.active)) { apply(s, c); if (s.outcome) break; }
      expect(intact(copy(s)), `turn ${s.turn}, ${s.active}`).toBe(true);
      if (!s.outcome) apply(s, { type: 'pass' });
    }
    expect(s.turn).toBeGreaterThan(5);
  }, 30_000);
  it('are recognised in every scenario', () => {
    for (const sc of SCENARIOS) for (const player of sc.sides) {
      const s = newGame({ player, difficulty: sc.difficulty, seed: 5, options: sc.options, ...(sc.powers ? { powers: sc.powers } : {}) });
      sc.prepare(s);
      expect(intact(copy(s)), `${sc.id}, ${player}`).toBe(true);
    }
  });
  it('are refused when any part is missing or unreadable', () => {
    const good = game();
    const breaks: Record<string, (s: GameState) => void> = {
      factions: (s) => { delete (s as Partial<GameState>).factions; },
      pacts: (s) => { delete (s as Partial<GameState>).pacts; },
      'one power': (s) => { delete s.factions.league; },
      'one treaty': (s) => { delete s.pacts[key('atlantic', 'league')]; },
      'one region': (s) => { delete s.regions[REGION_IDS[4]!]; },
      'an army': (s) => { delete (s.regions[REGION_IDS[4]!] as { army?: unknown }).army; },
      'a number': (s) => { (fac(s, 'atlantic') as { funds: number | null }).funds = null; },
      'an owner': (s) => { s.regions[REGION_IDS[4]!]!.owner = 'nobody' as FactionId; },
      player: (s) => { s.player = 'nobody' as FactionId; },
      log: (s) => { (s as { log: unknown }).log = {}; },
    };
    expect(intact(copy(good))).toBe(true);
    for (const [what, hurt] of Object.entries(breaks)) { const s = copy(good); hurt(s); expect(intact(s), what).toBe(false); }
    for (const junk of [null, undefined, 0, 'x', [], {}]) expect(intact(junk as unknown as GameState)).toBe(false);
  });
});

describe('the automatic save', () => {
  const campaign = (turn: number, seed = 42) => { const s = game('atlantic', seed); s.turn = turn; return s; };
  it('is not handed to another game while its own is unfinished', () => {
    disk.clear();
    expect(atRisk()).toBeNull();
    save('auto', campaign(1));
    expect(atRisk()).toBeNull(); // nothing has happened yet
    save('auto', campaign(12));
    expect(atRisk()).toMatchObject({ slot: 'auto', turn: 12, faction: 'atlantic' });
    expect(atRisk(campaign(5))).toBeNull(); // the same game, earlier
    expect(atRisk(campaign(5, 43))).not.toBeNull(); // a different one
    const over = campaign(12);
    over.outcome = { kind: 'conquest', winner: 'atlantic', turn: 12 };
    save('auto', over);
    expect(atRisk()).toBeNull();
  });
  it('can be put aside in the first empty slot, once', () => {
    disk.clear();
    save('1', campaign(3, 9));
    save('auto', campaign(12));
    expect(shelve()).toBe('2');
    expect(loadSave('2')).toEqual(campaign(12));
    expect(atRisk()).toBeNull(); // it is safe now
    for (const x of ['3', '4', '5'] as const) save(x, campaign(4, 7));
    expect(emptySlot()).toBeNull();
    expect(shelve()).toBeNull();
  });
});

describe('promises the rules make', () => {
  it('pays half as much again for trade under the Open Markets Act', () => {
    const s = game();
    const n = regionsOf(s, 'atlantic').length + regionsOf(s, 'concord').length;
    expect(tradeValue(s, 'atlantic', 'concord')).toBe(Math.round(4 + 0.22 * n));
    s.effects.push({ id: 'openmarkets', until: s.turn + 10 } as never);
    expect(tradeValue(s, 'atlantic', 'concord')).toBe(Math.round((4 + 0.22 * n) * 1.5));
  });
  it('makes rivals wait as long as the player between demands', () => {
    const s = game();
    const demand: Command = { type: 'propose', to: 'atlantic', kind: 'demand', amount: 30 };
    s.active = 'directorate';
    apply(s, demand);
    s.inbox = [];
    s.turn += 5;
    expect(check(s, 'directorate', demand)).toMatch(/recently/);
    s.turn += 1;
    expect(check(s, 'directorate', demand)).toBeNull();
  });
  it('gives the garrison of a ceded region no second move', () => {
    const s = game();
    war(s, 'atlantic', 'concord');
    const from = regionsOf(s, 'atlantic').find((x) => x !== fac(s, 'atlantic').capital)!;
    for (const id of regionsOf(s, 'atlantic')) if (id !== from) s.regions[id]!.army = { infantry: 0, armor: 0, air: 0, titan: 0 };
    s.regions[from]!.army = { infantry: 5, armor: 2, air: 0, titan: 0 };
    for (const x of s.order) if (x !== 'atlantic') remember(s, x, 'atlantic', 'gift', 'Friendly', 90, 60);
    fac(s, 'concord').exhaustion = 100;
    const events = apply(s, { type: 'propose', to: 'concord', kind: 'peace', cede: [from] });
    expect(events.some((e) => e.e === 'peace')).toBe(true);
    expect(s.regions[from]!.owner).toBe('concord');
    const home = regionsOf(s, 'atlantic').map((x) => s.regions[x]!);
    expect(home.reduce((n, r) => n + r.army.infantry, 0)).toBe(5);
    expect(home.reduce((n, r) => n + readyOf(r).infantry + readyOf(r).armor, 0)).toBe(0);
  });
  it('counts submarines only for those who can see them', () => {
    const s = game();
    expect(countsSubs(s, 'atlantic', 'atlantic')).toBe(true);
    expect(countsSubs(s, 'atlantic', 'directorate')).toBe(false);
    fac(s, 'atlantic').intel.directorate = s.turn + 2;
    expect(countsSubs(s, 'atlantic', 'directorate')).toBe(true);
  });
});

describe('treaties and the war they end or start', () => {
  it('calls off a missile aimed at ground that the treaty hands to whoever launched it', () => {
    const s = game();
    war(s, 'atlantic', 'concord');
    const region = regionsOf(s, 'concord').find((x) => x !== fac(s, 'concord').capital)!;
    s.strikes.push({ id: 1, by: 'atlantic', type: 'nuke', from: { region: fac(s, 'atlantic').capital }, target: region, turn: s.turn } as never);
    apply(s, { type: 'respond', id: offer(s, { from: 'concord', kind: 'peace', cede: [region] }), accept: true });
    expect(s.regions[region]!.owner).toBe('atlantic');
    expect(s.strikes).toEqual([]);
  });
  it('lets a rival with a pact on each side stay out of it', () => {
    const s = game();
    pact(s, 'league', 'concord').ally = true;
    pact(s, 'league', 'atlantic').nap = s.turn + 8;
    apply(s, { type: 'declare', on: 'concord' });
    expect(atWar(s, 'league', 'atlantic')).toBe(false);
    expect(fac(s, 'league').stats.betrayals).toBe(0);
    pact(s, 'mandate', 'directorate').ally = true;
    apply(s, { type: 'declare', on: 'directorate' });
    expect(atWar(s, 'mandate', 'atlantic')).toBe(true);
  });
});
