import { beforeEach, describe, expect, it } from 'vitest';
import { newGame } from '../src/core/setup';

const store = new Map<string, string>();
let full = false;
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { if (full) throw new Error('QuotaExceededError'); store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
};
const saves = await import('../src/game/saves');
const game = (seed = 1, turn = 5) => ({ ...newGame({ player: 'league', rivals: ['front', 'accord'], difficulty: 'normal', seed }), turn });
const key = (slot: string) => [...store.keys()].find((k) => k.endsWith(slot))!;
beforeEach(() => { store.clear(); full = false; });

describe('saves', () => {
  it('come back exactly as they were', () => {
    const g = game();
    expect(saves.save('1', g)).toBe(true);
    expect(saves.loadSave('1')).toEqual(JSON.parse(JSON.stringify(g)));
    expect(saves.listSaves()).toMatchObject([{ slot: '1', leader: 'league', rivals: ['front', 'accord'], turn: 5, over: false }]);
  });
  it('say so when there is no room', () => { full = true; expect(saves.save('1', game())).toBe(false); });
  it('are told apart from damaged ones, whatever is broken', () => {
    const ways: ((x: { v: number; state: Record<string, any> }) => unknown)[] = [
      (x) => { x.v = 3; }, (x) => { delete x.state.nations.front; }, (x) => { x.state.nations.front.cities.pop(); }, (x) => { x.state.nations.league.money = null; },
      (x) => { x.state.order = ['front', 'league', 'accord']; }, (x) => { x.state.nations.accord.cities[2].pop = 'many'; }, (x) => { x.state.order.push('nobody'); }, (x) => { delete x.state.rng; }, (x) => { x.state = {}; },
    ];
    for (const [i, w] of ways.entries()) {
      saves.save('2', game());
      const x = JSON.parse(store.get(key('2'))!) as { v: number; state: Record<string, unknown> };
      w(x);
      store.set(key('2'), JSON.stringify(x));
      expect(saves.loadSave('2'), `way ${i}`).toBeNull();
      expect(saves.damaged('2'), `way ${i}`).toBe(true);
    }
    store.set(key('2'), '{"v":11,"in');
    expect(saves.damaged('2')).toBe(true);
    expect(saves.damaged('3')).toBe(false);
  });
  it('warn before a game in progress is lost, and only then', () => {
    expect(saves.atRisk()).toBeNull();
    saves.save('auto', game(1, 1));
    expect(saves.atRisk()).toBeNull(); // nothing has been played yet
    saves.save('auto', game(1, 9));
    expect(saves.atRisk()?.turn).toBe(9);
    expect(saves.atRisk(game(1, 4))).toBeNull(); // an earlier moment of the same game
    expect(saves.atRisk(game(2, 4))?.turn).toBe(9);
    expect(saves.shelve()).toBe('1');
    expect(saves.atRisk()).toBeNull(); // it is safe in a slot of its own
    expect(saves.loadSave('1')?.turn).toBe(9);
  });
  it('do not touch the saves of the game that was here before', () => {
    store.set('world-domination:save:auto', 'old');
    saves.save('auto', game());
    saves.erase('auto');
    expect(store.get('world-domination:save:auto')).toBe('old');
  });
});
