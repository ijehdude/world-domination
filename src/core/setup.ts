import { BASICS, type ItemId } from '../content/items';
import { LEADERS, LEADER_IDS, type LeaderId } from '../content/leaders';
import { int, range } from './rng';
import { LEVELS, round1 } from './rules';
import type { City, Difficulty, Game, Nation } from './types';

export const SAVE_VERSION = 11;
export interface Setup { player: LeaderId; rivals: LeaderId[]; difficulty: Difficulty; seed: number }

export function newGame({ player, rivals, difficulty, seed }: Setup): Game {
  const others = rivals.filter((r, i) => r !== player && rivals.indexOf(r) === i && LEADER_IDS.includes(r)).slice(0, 4);
  const g: Game = { v: SAVE_VERSION, seed, rng: seed | 0, turn: 1, difficulty, player, order: [player, ...others], nations: {}, offers: [], log: [], history: [], outcome: null };
  const L = LEVELS[difficulty];
  g.order.forEach((id, seat) => {
    const mine = id === player ? 0 : 1;
    // Five cities of different sizes that always add up to the same total.
    const parts = Array.from({ length: 5 }, () => range(g, 0.7, 1.3));
    const sum = parts.reduce((a, b) => a + b, 0);
    const cities: City[] = LEADERS[id].cities.map((name, i) => { const pop = round1((parts[i]! / sum) * L.pop[mine]); return { name, pop, first: pop, plague: null }; });
    const stock: Partial<Record<ItemId, number>> = {};
    if (L.stock || !mine) for (const x of ['rocket1', 'warhead1', 'troops1', 'spy1', 'aa', 'am'] as ItemId[]) stock[x] = 1;
    if (difficulty === 'hard' && mine) for (const x of ['rocket1', 'warhead1', 'jet', 'troops1', 'aa', 'am', 'antispy', 'spy1'] as ItemId[]) stock[x] = 1;
    const n: Nation = {
      id, seat, money: L.money[mine], cities, stock, tech: Object.fromEntries(BASICS.map((b) => [b, true])), media: mine ? 35 : 45,
      opinion: {}, truce: {}, ready: null, sick: [], intel: {}, alive: true, tally: { kills: 0, lost: 0, stolen: 0, won: 0, launched: 0, stopped: 0 },
    };
    for (const o of g.order) if (o !== id) n.opinion[o] = o === player ? L.opinion + int(g, -8, 8) : int(g, 34, 60);
    g.nations[id] = n;
  });
  g.history.push(Object.fromEntries(g.order.map((id) => [id, L.pop[id === player ? 0 : 1]])));
  return g;
}
