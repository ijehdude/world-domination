import { ITEMS, ITEM_IDS, STOCK_MAX, type ItemId } from '../content/items';
import { LEADERS } from '../content/leaders';
import { rand, range } from './rng';
import { canLearn, carriersIn, clamp, has, income, LEVELS, living, nation, opinionOf, payloadsFor, people, PER_TURN, preview, priceOf, refusePlan, rivals, shieldFor, swayChance, swayGain, threats, truceLeft, workshops } from './rules';
import type { Action, Game, LeaderId, Nation, Shield, Shot } from './types';

interface Idea { a: Action; w: number }

/** How much `who` would like to see harm come to `t`. */
function spite(g: Game, who: LeaderId, t: LeaderId): number {
  const o = opinionOf(g, who, t);
  // Whoever is well ahead of everybody else is everybody's problem.
  const all = living(g), usual = all.reduce((a, x) => a + people(nation(g, x)), 0) / all.length;
  const ahead = clamp(people(nation(g, t)) / Math.max(1, usual) - 1.1, 0, 1);
  return Math.max(0.15, 1 + (50 - o) / 45 + ahead * 1.1) * (t === g.player ? LEVELS[g.difficulty].spite : 1);
}
const targets = (g: Game, who: LeaderId) => rivals(g, who).filter((t) => !truceLeft(g, who, t));

/** The best city for something that kills up to `most`. */
function aim(g: Game, who: LeaderId, most: number, plague = 0, taken: Shot[] = []): { target: LeaderId; city: number; w: number } | null {
  let best: { target: LeaderId; city: number; w: number } | null = null;
  for (const target of targets(g, who)) {
    const n = nation(g, target);
    const total = people(n);
    n.cities.forEach((c, city) => {
      const pop = c.pop - taken.filter((s) => s.target === target && s.city === city).reduce((a, s) => a + ITEMS[s.payload].kills! * 0.85, 0);
      if (pop <= 0) return;
      const hit = Math.min(pop, most * 0.87) + Math.min(Math.max(0, pop - most), plague * 3 * (c.plague ? 0.4 : 1));
      const w = (hit + (hit >= pop ? 1.5 : 0) + (hit >= total ? 14 : 0)) * spite(g, who, target) * range(g, 0.85, 1.15);
      if (!best || w > best.w) best = { target, city, w };
    });
  }
  return best;
}
function shots(g: Game, who: LeaderId, me: Nation, carrier: ItemId): { shots: Shot[]; w: number } {
  const out: Shot[] = [];
  let w = 0;
  const left: Nation = { ...me, stock: { ...me.stock } };
  for (let i = 0; i < ITEMS[carrier].shots!; i++) {
    let best: { s: Shot; w: number } | null = null;
    for (const p of payloadsFor(left, carrier)) {
      const t = aim(g, who, p.kills!, p.plague ?? 0, out);
      // Do not waste a great bomb on a village.
      if (t && (!best || t.w - p.cost * 0.12 > best.w)) best = { s: { payload: p.id, target: t.target, city: t.city }, w: t.w - p.cost * 0.12 };
    }
    if (!best) break;
    out.push(best.s);
    w += best.w;
    left.stock[best.s.payload]!--;
  }
  return { shots: out, w };
}

/** What this nation is short of, dearest wishes first. */
function shopping(g: Game, who: LeaderId, me: Nation): Partial<Record<ItemId, number>> {
  const h = LEADERS[who].habits;
  const buy: Partial<Record<ItemId, number>> = {};
  let money = me.money;
  let room = workshops(me);
  const best = (f: (id: ItemId) => boolean) => ITEM_IDS.filter((id) => me.tech[id] && f(id)).sort((a, b) => ITEMS[b].level - ITEMS[a].level)[0];
  const want = (id: ItemId | undefined, upTo: number) => {
    if (!id || !me.tech[id]) return;
    while (room > 0 && has(me, id) + (buy[id] ?? 0) < Math.min(upTo, STOCK_MAX) && ITEMS[id].cost <= money) { buy[id] = (buy[id] ?? 0) + 1; money -= ITEMS[id].cost; room--; }
  };
  const lift = best((id) => (h.line === 'jet' ? ITEMS[id].line === 'air' : ITEMS[id].line === 'rocket')) ?? best((id) => ITEMS[id].kind === 'carrier' && ITEMS[id].line !== 'special');
  const load = (max: number, line: string) => ITEM_IDS.filter((id) => me.tech[id] && ITEMS[id].line === line && ITEMS[id].level <= max).sort((a, b) => ITEMS[b].level - ITEMS[a].level)[0];
  if (me.tech.satellite && me.tech.shuttle && me.money > 70) { want('satellite', 1); want('shuttle', 1); }
  if (lift) {
    want(load(ITEMS[lift].lifts!, h.load), 1);
    want(lift, 1);
  }
  const foes = targets(g, who);
  const seen = foes.map((f) => nation(g, f).ready).filter((x): x is ItemId => !!x).map(shieldFor);
  if (seen.includes('am') || rand(g) < 0.4) want('am', 1);
  if (seen.includes('aa') || rand(g) < 0.4) want('aa', 1);
  if (me.tech[h.prize] && h.prize !== 'shuttle' && money > 60) { want(h.prize, 1); want(load(ITEMS[h.prize].lifts!, h.load), ITEMS[h.prize].shots! + 1); }
  want(best((id) => ITEMS[id].kind === 'troops'), h.foot ? 2 : 1);
  if (h.spy > 0.8) want(best((id) => ITEMS[id].kind === 'spy'), 1);
  if (lift && money > 20) { want(load(ITEMS[lift].lifts!, h.load === 'bio' ? 'warhead' : 'bio'), 1); want(load(ITEMS[lift].lifts!, h.load), 2); want(lift, 2); }
  if (money > 25) want('antispy', 1);
  return buy;
}
function study(g: Game, who: LeaderId, me: Nation): { item: ItemId; w: number } | null {
  const h = LEADERS[who].habits;
  let best: { item: ItemId; w: number } | null = null;
  for (const id of ITEM_IDS) {
    if (!canLearn(me, id) || ITEMS[id].study > me.money) continue;
    const x = ITEMS[id];
    const top = (l: string) => Math.max(0, ...ITEM_IDS.filter((i) => me.tech[i] && ITEMS[i].line === l).map((i) => ITEMS[i].level));
    let w = 0.35;
    if (x.line === h.load) w = 1.5;
    else if (x.line === 'rocket') w = h.line === 'rocket' ? (x.level <= top(h.load) ? 1.9 : 0.9) : h.prize === 'shuttle' && id === 'rocket2' ? 1.2 : 0.2;
    else if (x.line === 'air') w = h.line === 'jet' ? (top(h.load) >= 2 ? 2 : 0.6) : 0.2;
    else if (x.line === 'troops') w = 0.5 * (h.foot ?? 1);
    else if (x.line === 'spy') w = 0.35 * h.spy;
    else if (x.line === 'special') w = id === h.prize ? 1.3 : id === 'sub' ? 0.8 : id === 'satellite' && h.prize === 'shuttle' ? 2.2 : 0.15;
    w *= range(g, 0.75, 1.25);
    if (!best || w > best.w) best = { item: id, w };
  }
  return best;
}

function ideas(g: Game, who: LeaderId, plan: Action[]): Idea[] {
  const me = preview(g, who, plan);
  const h = LEADERS[who].habits;
  const L = LEVELS[g.difficulty];
  const wits = who === g.player ? 0.9 : L.wits;
  const out: Idea[] = [];
  const add = (a: Action, w: number) => { if (w > 0) out.push({ a, w }); };
  const inc = income(g, who);
  const foes = targets(g, who);

  // Money: more pressing the emptier the treasury.
  add({ kind: 'resources' }, 26 * Math.max(0.12, 1.25 - me.money / (inc * 1.25)));
  // Something is on the ramp: use it, or lose it.
  if (me.ready) {
    const s = shots(g, who, me, me.ready);
    if (s.shots.length) add({ kind: 'prepared', step: 'launch', shots: s.shots }, 60 + s.w);
  } else {
    for (const c of carriersIn(me)) {
      const s = shots(g, who, me, c.id);
      if (s.shots.length) add({ kind: 'prepared', step: 'prepare', item: c.id }, (7 + s.w * 1.05) * h.war);
    }
  }
  for (const id of ITEM_IDS) {
    if (!has(me, id)) continue;
    if (ITEMS[id].kind === 'troops') { const t = aim(g, who, ITEMS[id].kills!); if (t) add({ kind: 'direct', item: id, target: t.target, city: t.city }, (5 + t.w * 1.8) * h.war * (h.foot ?? 1)); }
    if (ITEMS[id].kind === 'spy' && foes.length) {
      const t = foes.map((f) => ({ f, w: spite(g, who, f) * range(g, 0.7, 1.3) + (nation(g, who).intel[f] ? -0.6 : 0.3) })).sort((a, b) => b.w - a.w)[0]!;
      add({ kind: 'direct', item: id, target: t.f, city: nation(g, t.f).cities.findIndex((c) => c.pop > 0) }, (6 + ITEMS[id].level * 1.5) * h.spy * Math.max(0.2, t.w));
    }
  }
  // Shields: only worth raising if something is pointing this way.
  const danger = threats(g, who).map((t) => {
    const all = rivals(g, t).filter((x) => !truceLeft(g, t, x));
    const sum = all.reduce((a, x) => a + spite(g, t, x), 0);
    return { shield: shieldFor(nation(g, t).ready!), p: sum ? spite(g, t, who) / sum : 0, level: ITEMS[nation(g, t).ready!].lifts! };
  });
  const items = (['aa', 'am'] as Shield[]).filter((s) => has(me, s) && danger.some((d) => d.shield === s && d.p > 0.12));
  if (items.length) add({ kind: 'defence', items }, danger.filter((d) => d.shield && items.includes(d.shield)).reduce((a, d) => a + d.p * (14 + d.level * 9), 0) * wits);
  const buy = shopping(g, who, me);
  if (Object.keys(buy).length) {
    const armed = carriersIn(me).some((c) => payloadsFor(me, c.id).length > 0);
    add({ kind: 'production', buy }, Math.min(30, 6 + priceOf(buy) * 0.35) * (armed ? 0.75 : 1.35));
  }
  const s = study(g, who, me);
  if (s) add({ kind: 'technology', item: s.item }, (8 + s.w * 6) * h.science * (g.turn < 25 ? 1 : 0.6));
  add({ kind: 'media' }, Math.max(0, 15 - me.media * 0.17) * h.media);
  for (const t of foes) {
    const them = nation(g, t);
    const p = swayChance(me, them);
    them.cities.forEach((c, city) => { if (c.pop > 0) { const k = swayGain(me, c); add({ kind: 'propaganda', target: t, city }, (p * (k * 3.4 + (k >= people(them) ? 12 : 0)) - (1 - p) * 4.5) * h.media * (0.7 + 0.3 * spite(g, who, t))); } });
  }
  // Talk: buy off whoever is most dangerous, or squeeze whoever is weakest.
  const mine = people(nation(g, who));
  for (const t of rivals(g, who)) {
    const o = opinionOf(g, t, who);
    const alone = rivals(g, who).length === 1;
    if (!truceLeft(g, who, t) && !alone) {
      const fear = Math.max(0, 55 - o) / 9 + (nation(g, t).ready ? 3 : 0) + Math.max(0, people(nation(g, t)) - mine) / 18;
      const money = me.money > 45 ? 15 : me.money > 20 ? 5 : 0;
      const likes = opinionOf(g, who, t) > 34 ? 1 : 0.35;
      add({ kind: 'diplomacy', target: t, deal: { type: 'truce', turns: rand(g) < 0.5 ? 3 : 6, money } }, (2 + fear) * h.talk * likes);
    }
    if (mine > people(nation(g, t)) * 1.15) add({ kind: 'diplomacy', target: t, deal: { type: 'demand', money: rand(g) < 0.5 ? 10 : 25 } }, (3 + (me.ready ? 3 : 0)) * h.talk * (o < 50 ? 1 : 0.5));
  }
  if (foes.length && rand(g) < 0.25) {
    const a = [...foes].sort((x, y) => opinionOf(g, who, x) - opinionOf(g, who, y))[0]!;
    // Nobody tries this on the player, who can make up their own mind.
    const b = rivals(g, who).filter((x) => x !== a && x !== g.player).sort((x, y) => opinionOf(g, y, who) - opinionOf(g, x, who))[0];
    if (b) add({ kind: 'diplomacy', target: b, deal: { type: 'rumour', about: a } }, 7 * h.talk);
  }
  return out;
}

/** Two different actions for one rival. */
export function think(g: Game, who: LeaderId): Action[] {
  const plan: Action[] = [];
  const noise = who === g.player ? 0.2 : 0.55 - 0.4 * LEVELS[g.difficulty].wits;
  for (let i = 0; i < PER_TURN; i++) {
    const list = ideas(g, who, plan)
      .filter((x) => !plan.some((p) => p.kind === x.a.kind) && !refusePlan(g, who, [...plan, x.a]))
      .map((x) => ({ ...x, w: x.w * range(g, 1 - noise, 1 + noise) }))
      .sort((a, b) => b.w - a.w);
    if (!list[0]) break;
    plan.push(list[0].a);
  }
  return plan;
}
/** Everyone but the player makes up their mind. The dice used are part of the game, so a reload replays the same. */
export function thinkAll(g: Game): Partial<Record<LeaderId, Action[]>> {
  return Object.fromEntries(rivals(g, g.player).map((r) => [r, think(g, r)]));
}
