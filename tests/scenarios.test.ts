import { describe, expect, it } from 'vitest';
import { think } from '../src/ai/think';
import { SCENARIOS } from '../src/content/scenarios';
import { apply } from '../src/core/engine';
import { newGame } from '../src/core/setup';
import { check } from '../src/core/check';
import { menace } from '../src/core/diplomacy';
import { conquestGoal, fac, regionsOf } from '../src/core/rules';
import type { GameState } from '../src/core/types';

/** Let the AI play every seat, answering the player's own cards with the first legal choice. */
function autoplay(s: GameState, turns: number) {
  while (!s.outcome && s.turn <= turns) {
    const f = s.active;
    if (s.event) for (const i of [0, 1, 2, 3]) { try { apply(s, { type: 'choose', option: i }); break; } catch { /* cannot afford that one */ } }
    for (const c of think(s, f)) { apply(s, c); if (s.outcome) return; }
    apply(s, { type: 'pass' });
  }
}

describe('scenarios', () => {
  for (const sc of SCENARIOS) {
    it(`${sc.name} can be played from every seat it offers`, () => {
      for (const player of sc.sides) {
        const s = newGame({ player, difficulty: sc.difficulty, seed: 7, options: sc.options, ...(sc.powers ? { powers: sc.powers } : {}) });
        sc.prepare(s);
        expect(s.history).toHaveLength(1);
        expect(s.history[0]!.owners.split('').filter((x) => x !== '.')).toHaveLength(s.order.reduce((a, f) => a + regionsOf(s, f).length, 0));
        expect(JSON.parse(JSON.stringify(s))).toEqual(s);
        for (const f of s.order) expect(regionsOf(s, f)).toContain(fac(s, f).capital);
        if (player === sc.sides[0]) autoplay(s, 10);
      }
    });
  }
  it('ends on time, the way each briefing says it will', () => {
    const run = (id: string) => {
      const sc = SCENARIOS.find((x) => x.id === id)!;
      const s = newGame({ player: sc.sides[0]!, difficulty: 'officer', seed: 3, options: { ...sc.options, events: false }, ...(sc.powers ? { powers: sc.powers } : {}) });
      sc.prepare(s);
      s.turn = sc.options.maxTurns!;
      for (let i = 0; i < 10 && !s.outcome; i++) apply(s, { type: 'pass' });
      return s.outcome;
    };
    expect(run('long_peace')?.kind).toBe('score');
    expect(run('takeover')).toMatchObject({ kind: 'failed', winner: null });
    expect(run('one_against_all')).toMatchObject({ kind: 'objective', winner: 'atlantic' });
  });
  it('gives the buyer in Hostile Takeover a lower bar and a second signature, and nobody else', () => {
    const sc = SCENARIOS.find((x) => x.id === 'takeover')!;
    const s = newGame({ player: 'syndicate', difficulty: 'officer', seed: 7, options: sc.options });
    sc.prepare(s);
    expect(conquestGoal(s)).toBe(15);
    expect(sc.goal).toContain('15 regions');
    expect(conquestGoal(s, 'atlantic')).toBe(44);
    // Twelve regions is most of the way to the player's goal, but no reason for the whole world to gang up.
    for (const id of Object.keys(s.regions).filter((r) => !s.regions[r]!.owner).slice(0, 9)) s.regions[id]!.owner = 'syndicate';
    expect(menace(s, 'syndicate')).toBeLessThan(0.2);
    const buy = () => Object.keys(s.regions).find((region) => !check(s, 'syndicate', { type: 'annex', region, pay: 'funds' }));
    for (let i = 0; i < 2; i++) apply(s, { type: 'annex', region: buy()!, pay: 'funds' });
    expect(buy()).toBeUndefined();
  });
});
