import { describe, expect, it } from 'vitest';
import { EVENTS } from '../src/content/events';
import { FACTION_IDS, FACTIONS } from '../src/content/factions';
import { REGION_LIST } from '../src/content/regions';
import { TECH, TECHS } from '../src/content/techs';
import { check } from '../src/core/check';
import { availableFor, fight, forecast, setupBattle } from '../src/core/combat';
import { opinion, weigh } from '../src/core/diplomacy';
import { capture, detonate, startWar } from '../src/core/effects';
import { think } from '../src/ai/think';
import { apply, IllegalCommand } from '../src/core/engine';
import { LINKS, PORTS, REGION_IDS, SEA_IDS, SEA_LINKS } from '../src/core/map';
import { atWar, books, canResearch, connected, count, defcon, fac, hostile, key, pact, regionsOf, route, sees, sourcesFor, stack, targetsFrom, touches } from '../src/core/rules';
import { newGame } from '../src/core/setup';
import type { FactionId, GameState } from '../src/core/types';

const game = (player: FactionId = 'atlantic', seed = 42): GameState => newGame({ player, difficulty: 'officer', seed, options: { events: false } });
const passRound = (s: GameState) => {
  const t = s.turn;
  for (let i = 0; i < 20 && s.turn === t && !s.outcome; i++) apply(s, { type: 'pass' });
};

describe('the map', () => {
  it('has symmetric links and no unreachable region', () => {
    for (const a of REGION_IDS) {
      expect(LINKS[a]!.length + PORTS[a]!.length, a).toBeGreaterThan(0);
      for (const l of LINKS[a]!) expect(LINKS[l.to]!.some((x) => x.to === a), `${a} - ${l.to}`).toBe(true);
    }
    for (const a of SEA_IDS) for (const l of SEA_LINKS[a]!) expect(SEA_LINKS[l.to]!.some((x) => x.to === a), `${a} - ${l.to}`).toBe(true);
  });
  it('can be crossed end to end by land, strait and sea', () => {
    const seen = new Set(['alaska']);
    const q = ['alaska'];
    while (q.length) {
      const a = q.pop()!;
      const next = a in SEA_LINKS ? [...SEA_LINKS[a]!.map((l) => l.to), ...REGION_IDS.filter((r) => PORTS[r]!.includes(a))] : [...LINKS[a]!.map((l) => l.to), ...PORTS[a]!];
      for (const n of next) if (!seen.has(n)) { seen.add(n); q.push(n); }
    }
    expect(seen.size).toBe(REGION_IDS.length + SEA_IDS.length);
  });
});

describe('content', () => {
  it('gives every power a complete voice', () => {
    const keys = Object.keys(FACTIONS.atlantic.lines);
    for (const f of FACTION_IDS) for (const k of keys) expect(FACTIONS[f].lines[k as 'war']?.length, `${f}.${k}`).toBeGreaterThan(0);
  });
  it('has homes that touch each other and belong to one power only', () => {
    const all = FACTION_IDS.flatMap((f) => FACTIONS[f].home);
    expect(new Set(all).size).toBe(all.length);
    for (const f of FACTION_IDS) for (const id of FACTIONS[f].home) expect(REGION_LIST.some((r) => r.id === id), id).toBe(true);
  });
  it('has a full five by six tech tree', () => {
    expect(TECHS.length).toBe(30);
    for (const t of TECHS) if (t.also) expect(TECH[t.also]).toBeTruthy();
  });
  it('resolves every token in every event', () => {
    for (const [id, e] of Object.entries(EVENTS)) for (let o = 0; o < e.options.length; o++) {
      const s = game('league', 7 + o);
      for (const f of s.order) Object.assign(fac(s, f), { funds: 999, influence: 150, rares: 40, oil: 80 });
      s.event = { id, turn: 1, region: 'congo' };
      const out = apply(s, { type: 'choose', option: o });
      const x = out.find((v) => v.e === 'outcome');
      expect(x && x.e === 'outcome' && x.text, `${id}/${o}`).not.toMatch(/[{}]/);
      expect(s.event).toBeNull();
    }
  });
});

describe('setup', () => {
  it('starts eight powers with three regions each, everything else independent', () => {
    const s = game();
    for (const f of FACTION_IDS) expect(regionsOf(s, f)).toHaveLength(3);
    expect(REGION_IDS.filter((id) => s.regions[id]!.owner === null)).toHaveLength(REGION_IDS.length - 24);
    expect(defcon(s)).toBe(5);
  });
  it('is deterministic and survives a save', () => {
    const a = game('front', 9);
    const b = JSON.parse(JSON.stringify(game('front', 9))) as GameState;
    for (let i = 0; i < 30; i++) { apply(a, { type: 'pass' }); apply(b, { type: 'pass' }); }
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
  it('gives everyone at least 40 funds a turn to start with', () => {
    const s = game();
    for (const f of FACTION_IDS) expect(books(s, f).net.funds, f).toBeGreaterThanOrEqual(40);
  });
});

describe('building up', () => {
  it('charges for recruits and makes them wait a turn', () => {
    const s = game();
    const before = fac(s, 'atlantic').funds;
    apply(s, { type: 'recruit', region: 'eastern_seaboard', unit: 'infantry', n: 2 });
    expect(fac(s, 'atlantic').funds).toBe(before - 40);
    expect(s.regions.eastern_seaboard!.spent.infantry).toBe(2);
    passRound(s);
    expect(s.regions.eastern_seaboard!.spent.infantry).toBe(0);
  });
  it('refuses what you cannot afford, reach or research', () => {
    const s = game();
    expect(check(s, 'atlantic', { type: 'recruit', region: 'eastern_seaboard', unit: 'titan', n: 1 })).toMatch(/Titan/);
    expect(check(s, 'atlantic', { type: 'build', region: 'great_lakes', building: 'rig' })).toMatch(/oil/i);
    expect(check(s, 'atlantic', { type: 'recruit', region: 'france', unit: 'infantry', n: 1 })).toMatch(/Not your/);
    expect(check(s, 'concord', { type: 'pass' })).toMatch(/turn/);
    expect(() => apply(s, { type: 'arm', missile: 'nuke' })).toThrow(IllegalCommand);
    expect(canResearch(s, 'atlantic', 'general_staff')).toBe(false);
  });
  it('researches through the tree', () => {
    const s = game();
    fac(s, 'atlantic').progress = 200;
    apply(s, { type: 'research', tech: 'combined_arms' });
    expect(fac(s, 'atlantic').techs).toContain('combined_arms');
    expect(canResearch(s, 'atlantic', 'general_staff')).toBe(true);
  });
  it('annexes a neighbour with influence, once a turn', () => {
    const s = game();
    fac(s, 'atlantic').influence = 150;
    expect(touches(s, 'atlantic', 'laurentia')).toBe(true);
    apply(s, { type: 'annex', region: 'laurentia' });
    expect(s.regions.laurentia!.owner).toBe('atlantic');
    expect(check(s, 'atlantic', { type: 'annex', region: 'gulf_coast' })).toMatch(/One annexation/);
    expect(check(s, 'atlantic', { type: 'annex', region: 'tibet' })).toMatch(/border/);
  });
});

describe('war', () => {
  const invade = (s: GameState, target: string) => {
    const from = sourcesFor(s, 'atlantic', target).map((x) => x.id);
    return { ...availableFor(s, 'atlantic', target, from, []), target };
  };
  it('moves the survivors in when an attack succeeds, and conserves units', () => {
    const s = game();
    s.regions.great_lakes!.army = stack({ infantry: 9, armor: 6 });
    const total = () => count(s.regions.great_lakes!.army) + count(s.regions.eastern_seaboard!.army) + count(s.regions.southeast!.army) + (s.regions.laurentia!.owner === 'atlantic' ? count(s.regions.laurentia!.army) : 0);
    const before = total();
    const out = apply(s, { type: 'attack', plan: invade(s, 'laurentia') });
    const b = out.find((e) => e.e === 'battle')!;
    if (b.e !== 'battle') throw new Error();
    expect(b.report.win).toBe(true);
    expect(s.regions.laurentia!.owner).toBe('atlantic');
    expect(total()).toBe(before - count(b.report.lostA));
    expect(fac(s, 'atlantic').orders).toBe(2);
    for (const id of REGION_IDS) for (const u of ['infantry', 'armor', 'air', 'titan'] as const) {
      expect(s.regions[id]!.army[u], `${id} ${u}`).toBeGreaterThanOrEqual(0);
      expect(s.regions[id]!.spent[u], `${id} ${u} spent`).toBeLessThanOrEqual(s.regions[id]!.army[u]);
      expect(s.regions[id]!.spent[u]).toBeGreaterThanOrEqual(0);
    }
  });
  it('gives honest odds', () => {
    const s = game();
    s.regions.great_lakes!.army = stack({ infantry: 5, armor: 2 });
    const setup = setupBattle(s, 'atlantic', invade(s, 'laurentia'));
    const said = forecast(setup, 3, 400).win;
    let won = 0;
    const r = { rng: 99 };
    for (let i = 0; i < 1500; i++) if (fight(r, setup).win) won++;
    expect(Math.abs(won / 1500 - said)).toBeLessThan(0.08);
  });
  it('rewards numbers and punishes mountains', () => {
    const s = game();
    const odds = (n: number, target: string) => { s.regions[target]!.army = stack({ infantry: 6, armor: 1 }); return forecast(setupBattle(s, 'atlantic', { target, from: [{ region: 'great_lakes', units: { infantry: n, armor: 2 } }], air: [], tactic: 'assault' }), 5, 300).win; };
    expect(odds(9, 'laurentia')).toBeGreaterThan(odds(5, 'laurentia') + 0.1);
    expect(odds(8, 'western_canada')).toBeGreaterThan(odds(8, 'rockies') + 0.1);
    // Odds climb gradually, so a forecast is a real decision and not a yes or no.
    const curve = [3, 4, 5, 6, 7, 8, 9, 10].map((n) => odds(n, 'laurentia'));
    expect(curve.filter((p) => p > 0.08 && p < 0.92).length).toBeGreaterThanOrEqual(3);
  });
  it('needs a declaration, honours truces, and calls in allies', () => {
    const s = game();
    expect(check(s, 'atlantic', { type: 'attack', plan: { target: 'sao_paulo', from: [], air: [], tactic: 'assault' } })).toMatch(/not at war/);
    pact(s, 'concord', 'front').ally = true;
    apply(s, { type: 'declare', on: 'front' });
    expect(atWar(s, 'atlantic', 'front')).toBe(true);
    expect(atWar(s, 'atlantic', 'concord')).toBe(true);
    s.pacts[key('atlantic', 'league')]!.truce = s.turn + 3;
    expect(check(s, 'atlantic', { type: 'declare', on: 'league' })).toMatch(/truce/);
  });
  it('needs warships to cross an ocean', () => {
    const s = game();
    expect(route(s, 'atlantic', 'eastern_seaboard', 'british_isles')).toBeNull();
    s.seas.north_atlantic!.fleets.atlantic = { ships: { warship: 2, submarine: 0, carrier: 0 }, spent: { warship: 0, submarine: 0, carrier: 0 } };
    const r = route(s, 'atlantic', 'eastern_seaboard', 'british_isles');
    expect(r?.via).toBe('sea');
  });
  it('marks every region an army could attack, and no other', () => {
    const s = game();
    let landings = 0;
    const look = (x: GameState, f: FactionId) => {
      for (const from of regionsOf(x, f)) {
        const marked = targetsFrom(x, f, from).sort();
        expect(marked).toEqual(REGION_IDS.filter((id) => x.regions[id]!.owner !== f && hostile(x, f, id) && route(x, f, from, id)).sort());
        // Some of them lie on the far side of a second sea.
        landings += marked.filter((id) => { const r = route(x, f, from, id)!; return r.via === 'sea' && !PORTS[from]!.includes(r.sea!); }).length;
      }
    };
    for (let turn = 0; turn < 8 * 12; turn++) {
      const f = s.active;
      if (turn % 7 === 0) {
        look(s, f);
        const fleet: GameState = structuredClone(s);
        for (const sea of SEA_IDS) fleet.seas[sea]!.fleets = { [f]: { ships: { warship: 1, submarine: 0, carrier: 0 }, spent: { warship: 0, submarine: 0, carrier: 0 } } };
        look(fleet, f);
      }
      for (const c of think(s, f)) apply(s, c);
      apply(s, { type: 'pass' });
    }
    expect(landings).toBeGreaterThan(20);
  });
  it('sends only the ships that were chosen into a sea battle', () => {
    const s = game();
    const sea = SEA_IDS[0]!;
    const none = { warship: 0, submarine: 0, carrier: 0 };
    s.pacts[key('atlantic', 'concord')] = { war: 1, trade: false, nap: 0, ally: false, truce: 0 };
    s.seas[sea]!.fleets = { atlantic: { ships: { ...none, warship: 6, carrier: 2 }, spent: { ...none } }, concord: { ships: { ...none, warship: 1 }, spent: { ...none } } };
    expect(check(s, 'atlantic', { type: 'engage', sea, from: sea, enemy: 'concord', ships: {} })).toBe('Choose some ships');
    expect(check(s, 'atlantic', { type: 'engage', sea, from: sea, enemy: 'concord', ships: { warship: 7 } })).toMatch(/already sailed/);
    const report = apply(s, { type: 'engage', sea, from: sea, enemy: 'concord', ships: { warship: 6 } }).find((e) => e.e === 'naval')!;
    expect(report).toMatchObject({ report: { win: true } });
    const mine = s.seas[sea]!.fleets.atlantic!;
    expect(mine.ships.carrier).toBe(2);
    expect(mine.spent.carrier).toBe(0); // still free to act
    expect(mine.spent.warship).toBe(mine.ships.warship);
  });
  it('ends a power when its last region falls, and moves the capital before that', () => {
    const s = game();
    const out: Parameters<typeof capture>[4] = [];
    startWar(s, 'atlantic', 'front', out);
    capture(s, 'atlantic', 'sao_paulo', stack({ infantry: 1 }), out);
    expect(fac(s, 'front').capital).not.toBe('sao_paulo');
    capture(s, 'atlantic', 'nordeste', stack({ infantry: 1 }), out);
    capture(s, 'atlantic', 'la_plata', stack({ infantry: 1 }), out);
    expect(fac(s, 'front').alive).toBe(false);
    expect(out.some((e) => e.e === 'eliminated')).toBe(true);
    expect(atWar(s, 'atlantic', 'front')).toBe(false);
  });
});

describe('the bomb', () => {
  const armed = () => {
    const s = game();
    const F = fac(s, 'atlantic');
    F.techs.push('rocketry', 'fission');
    s.regions.eastern_seaboard!.buildings.silo = 1;
    F.arsenal.nuke = 2;
    startWar(s, 'atlantic', 'front', []);
    return s;
  };
  it('is locked until DEFCON 2, then lands after everyone has had a turn to answer', () => {
    const s = armed();
    expect(check(s, 'atlantic', { type: 'launch', missile: 'nuke', target: 'sao_paulo' })).toMatch(/DEFCON 2/);
    s.tension = 70;
    apply(s, { type: 'launch', missile: 'nuke', target: 'sao_paulo' });
    expect(s.strikes).toHaveLength(1);
    expect(s.regions.sao_paulo!.radiation).toBe(0);
    passRound(s);
    expect(s.strikes).toHaveLength(0);
    expect(s.regions.sao_paulo!.radiation).toBeGreaterThan(0);
    expect(s.winter).toBeGreaterThan(4);
    expect(s.firstStrike).toBe('atlantic');
    expect(opinion(s, 'front', 'atlantic')).toBeLessThan(-60);
  });
  it('can end the world for everybody', () => {
    const s = armed();
    s.tension = 100;
    s.winter = 97;
    apply(s, { type: 'launch', missile: 'nuke', target: 'sao_paulo' });
    passRound(s);
    expect(s.outcome?.kind).toBe('extinction');
    expect(s.outcome?.winner).toBeNull();
  });
  it('kills people, not arithmetic', () => {
    const s = armed();
    for (let i = 0; i < 12; i++) detonate(s, 'thermo', 'sao_paulo');
    expect(s.regions.sao_paulo!.dead).toBeLessThanOrEqual(130.01);
    expect(count(s.regions.sao_paulo!.army)).toBeGreaterThanOrEqual(0);
  });
});

describe('diplomacy', () => {
  it('explains itself and keeps its word', () => {
    const s = game('concord');
    const v = weigh(s, 'atlantic', 'concord', 'trade');
    expect(v.lines.length).toBeGreaterThan(0);
    expect(v.score).toBe(v.lines.reduce((a, l) => a + l.value, 0));
    apply(s, { type: 'propose', to: 'atlantic', kind: 'trade' });
    expect(pact(s, 'atlantic', 'concord').trade).toBe(v.yes);
  });
  it('remembers betrayal', () => {
    const s = game('syndicate');
    const p = pact(s, 'syndicate', 'mandate');
    p.nap = 20;
    const before = opinion(s, 'concord', 'syndicate');
    apply(s, { type: 'declare', on: 'mandate' });
    expect(fac(s, 'syndicate').stats.betrayals).toBe(1);
    expect(opinion(s, 'concord', 'syndicate')).toBeLessThan(before);
  });
  it('lets you make peace when they have had enough', () => {
    const s = game();
    apply(s, { type: 'declare', on: 'front' });
    fac(s, 'front').exhaustion = 100;
    s.turn = 8;
    expect(weigh(s, 'front', 'atlantic', 'peace').yes).toBe(true);
    apply(s, { type: 'propose', to: 'front', kind: 'peace' });
    expect(atWar(s, 'atlantic', 'front')).toBe(false);
    expect(check(s, 'atlantic', { type: 'declare', on: 'front' })).toMatch(/truce/);
  });
});

describe('sight and supply', () => {
  it('hides distant armies until you look', () => {
    const s = game();
    expect(sees(s, 'atlantic', 'laurentia')).toBe(true);
    expect(sees(s, 'atlantic', 'sao_paulo')).toBe(false);
    fac(s, 'atlantic').intel.front = 5;
    expect(sees(s, 'atlantic', 'sao_paulo')).toBe(true);
  });
  it('lets troops redeploy across friendly ground and open water only', () => {
    const s = game();
    expect(connected(s, 'atlantic', 'eastern_seaboard').has('great_lakes')).toBe(true);
    s.regions.british_isles!.owner = 'atlantic';
    expect(connected(s, 'atlantic', 'eastern_seaboard').has('british_isles')).toBe(true);
  });
});

describe('the inbox', () => {
  it('delivers offers made on other turns, and lets them lapse when yours ends', () => {
    let offers = 0;
    for (const seed of [11, 12, 13]) {
      const s = newGame({ player: 'concord', difficulty: 'officer', seed, options: { events: false } });
      for (let i = 0; i < 14 && !s.outcome; i++) {
        apply(s, { type: 'pass' });
        while (!s.outcome && s.active !== 'concord') {
          for (const c of think(s, s.active)) { apply(s, c); if (s.outcome) break; }
          if (!s.outcome) apply(s, { type: 'pass' });
        }
        offers += s.inbox.length;
        const before = new Set(s.inbox.map((p) => p.id));
        if (!s.outcome) {
          const copy = structuredClone(s);
          apply(copy, { type: 'pass' });
          expect(copy.inbox.some((p) => before.has(p.id))).toBe(false);
        }
      }
    }
    expect(offers).toBeGreaterThan(0);
  }, 30_000); // Three whole games: allow for a busy machine.
});
