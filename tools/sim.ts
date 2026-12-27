import { LEADER_IDS, type LeaderId } from '../src/content/leaders';
import { ITEMS, ofLine, type ItemId, type Shield } from '../src/content/items';
import { think, thinkAll } from '../src/core/ai';
import { answer, resolve } from '../src/core/resolve';
import { canLearn, carriersIn, has, living, nation, opinionOf, payloadsFor, people, preview, refusePlan, rivals, threats, truceLeft } from '../src/core/rules';
import { rand } from '../src/core/rng';
import { newGame } from '../src/core/setup';
import type { Action, Difficulty, Game } from '../src/core/types';

/** Ways a person might play, to see what the game makes of them. `computer` is the same mind the rivals have. */
const STYLES: Record<string, (g: Game) => Action[]> = {
  computer: (g) => think(g, g.player),
  idle: () => [],
  // Somebody who has read the first page of the manual: launch, shield when it matters, build, learn, tax.
  plain: (g) => plain(g, 'angriest'),
  // The same, but always against whoever is weakest.
  bully: (g) => plain(g, 'weakest'),
  // Buys peace from everyone first, and fights whoever will not sell it.
  peace: (g) => {
    const list = plain(g, 'weakest');
    const t = rivals(g, g.player).filter((r) => !truceLeft(g, g.player, r)).sort((a, b) => opinionOf(g, a, g.player) - opinionOf(g, b, g.player));
    const a: Action = { kind: 'diplomacy', target: t[0]!, deal: { type: 'truce', turns: 6, money: nation(g, g.player).money > 40 ? 15 : 0 } };
    return t.length > 1 && list[0] && !refusePlan(g, g.player, [list[0], a]) ? [list[0], a] : list;
  },
};
function plain(g: Game, whom: 'angriest' | 'weakest'): Action[] {
  const me = g.player, out: Action[] = [];
  const now = () => preview(g, me, out);
  const tryIt = (a: Action | null) => { if (a && out.length < 2 && !out.some((x) => x.kind === a.kind) && !refusePlan(g, me, [...out, a])) out.push(a); };
  const foes = rivals(g, me).filter((r) => !truceLeft(g, me, r)).sort((a, b) => (whom === 'weakest' ? people(nation(g, a)) - people(nation(g, b)) : opinionOf(g, a, me) - opinionOf(g, b, me)));
  const best = (l: 'rocket' | 'warhead', f: (i: ItemId) => boolean) => ofLine(l).filter((x) => f(x.id)).at(-1)?.id;
  const n = nation(g, me);
  if (n.ready && foes[0]) {
    const load = payloadsFor(n, n.ready).sort((a, b) => b.kills! - a.kills!)[0];
    const c = nation(g, foes[0]).cities, big = c.reduce((a, x, i) => (x.pop > c[a]!.pop ? i : a), 0);
    if (load) tryIt({ kind: 'prepared', step: 'launch', shots: [{ payload: load.id, target: foes[0], city: big }] });
  }
  const danger = threats(g, me).map((t) => ITEMS[nation(g, t).ready!].stoppedBy).filter((x): x is Shield => !!x && has(n, x) > 0);
  if (danger.length) tryIt({ kind: 'defence', items: [...new Set(danger)] });
  if (!n.ready && foes[0]) { const c = carriersIn(n).filter((x) => payloadsFor(n, x.id).length).at(-1); if (c) tryIt({ kind: 'prepared', step: 'prepare', item: c.id }); }
  const buy: Partial<Record<ItemId, number>> = {};
  let cash = now().money;
  for (const id of [best('warhead', (i) => !!n.tech[i]), best('rocket', (i) => !!n.tech[i]), 'am', 'aa'] as ItemId[]) if (!has(n, id) && ITEMS[id].cost <= cash) { buy[id] = 1; cash -= ITEMS[id].cost; }
  if (Object.keys(buy).length > 1) tryIt({ kind: 'production', buy });
  const next = [...ofLine('warhead'), ...ofLine('rocket')].filter((x) => canLearn(n, x.id) && x.study <= now().money).sort((a, b) => a.study - b.study)[0];
  if (n.money < 35) tryIt({ kind: 'resources' });
  if (next) tryIt({ kind: 'technology', item: next.id });
  tryIt({ kind: 'resources' });
  tryIt({ kind: 'media' });
  return out;
}
const style = process.argv[4] ?? 'computer';

/** Plays whole games with the computer in every chair, to see how long they last and who wins. */
const games = Number(process.argv[2] ?? 60);
// One level at a time, so the three can run side by side: npm run sim -- 60 hard plain
for (const difficulty of (process.argv[3] ? [process.argv[3]] : ['easy', 'normal', 'hard']) as Difficulty[]) {
  const turns: number[] = [];
  let won = 0;
  let none = 0;
  let long = 0;
  const wins: Partial<Record<LeaderId, number>> = {};
  const seats: Partial<Record<LeaderId, number>> = {};
  const acts: Record<string, number> = {};
  const kills: Record<string, number> = {};
  let first = 0;
  for (let i = 0; i < games; i++) {
    const dice = { rng: 77 + i };
    const ids = LEADER_IDS.map((id) => ({ id, k: rand(dice) })).sort((a, b) => a.k - b.k).map((x) => x.id);
    let g = newGame({ player: ids[0]!, rivals: ids.slice(1, 5), difficulty, seed: 1000 + i });
    // Leaders are compared as rivals only. The player's seat is easier or harder than the others by design.
    for (const id of g.order.slice(1)) seats[id] = (seats[id] ?? 0) + 1;
    let fell = 0;
    while (!g.outcome && g.turn < 150) {
      // Calls: a truce or a present is welcome, a demand is not.
      while (g.offers.length) g = answer(g, 0, g.offers[0]!.deal.type !== 'demand').game;
      const plans = { ...thinkAll(g), [g.player]: STYLES[style]!(g) };
      for (const p of Object.values(plans)) for (const a of p!) { const k = a.kind === 'prepared' ? a.step : a.kind; acts[k] = (acts[k] ?? 0) + 1; }
      const r = resolve(g, plans);
      g = r.game;
      for (const e of r.events) if (e.type === 'strike' || e.type === 'troops' || e.type === 'plague') { const k = e.type === 'strike' ? e.payload : e.type; kills[k] = (kills[k] ?? 0) + e.kills; }
      if (!fell && living(g).length < 5) { fell = g.turn; first += fell; }
    }
    if (!g.outcome) { long++; continue; }
    turns.push(g.outcome.turn);
    if (g.outcome.winner === g.player) won++;
    if (!g.outcome.winner) none++;
    else if (g.outcome.winner !== g.player) wins[g.outcome.winner] = (wins[g.outcome.winner] ?? 0) + 1;
  }
  turns.sort((a, b) => a - b);
  const q = (p: number) => turns[Math.floor(p * (turns.length - 1))];
  const sum = Object.values(acts).reduce((a, b) => a + b, 0);
  console.log(`${difficulty}, ${style}: player's seat wins ${((won / games) * 100).toFixed(0)}% | turns ${q(0.1)}/${q(0.5)}/${q(0.9)} | first to fall ${(first / games).toFixed(1)} | nobody left ${none} | too long ${long}`);
  console.log('  ', Object.entries(acts).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${((n / sum) * 100).toFixed(0)}%`).join('  '));
  console.log('  ', Object.entries(kills).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${(n / games).toFixed(0)}`).join('  '));
  console.log('  ', LEADER_IDS.map((id) => `${id} ${(((wins[id] ?? 0) / (seats[id] ?? 1)) * 100).toFixed(0)}%`).join('  '));
}
