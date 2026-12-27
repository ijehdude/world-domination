import { ITEMS, STOCK_MAX, type Item, type ItemId } from '../content/items';
import type { Action, ActionKind, City, Deal, Difficulty, Game, LeaderId, Nation, Shield } from './types';

export const ACTIONS: ActionKind[] = ['resources', 'production', 'technology', 'media', 'propaganda', 'diplomacy', 'defence', 'direct', 'prepared'];
export const PER_TURN = 2;

/** What each level of difficulty changes. Money and people in millions. */
export const LEVELS: Record<Difficulty, { money: [mine: number, theirs: number]; pop: [number, number]; income: [number, number]; opinion: number; wits: number; spite: number; stock: boolean }> = {
  easy: { money: [80, 30], pop: [120, 85], income: [1.7, 2.6], opinion: 62, wits: 0.45, spite: 0.5, stock: true },
  normal: { money: [50, 40], pop: [105, 100], income: [1.75, 2.15], opinion: 56, wits: 0.7, spite: 0.7, stock: true },
  hard: { money: [40, 50], pop: [100, 105], income: [2, 1.9], opinion: 46, wits: 1, spite: 1, stock: true },
};

export const round1 = (n: number) => Math.round(n * 10) / 10;
export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
export const nation = (g: Game, id: LeaderId): Nation => g.nations[id]!;
/** A game to work on. What is past never changes, so it is shared rather than copied. */
export const copy = (g: Game): Game => ({ ...structuredClone({ ...g, log: [], history: [] }), log: [...g.log], history: [...g.history] });
export const people = (n: Nation) => round1(n.cities.reduce((a, c) => a + c.pop, 0));
export const living = (g: Game) => g.order.filter((id) => nation(g, id).alive);
export const rivals = (g: Game, of: LeaderId) => living(g).filter((id) => id !== of);
export const has = (n: Nation, id: ItemId) => n.stock[id] ?? 0;
export const opinionOf = (g: Game, whose: LeaderId, about: LeaderId) => nation(g, whose).opinion[about] ?? 50;
export const truceLeft = (g: Game, a: LeaderId, b: LeaderId) => nation(g, a).truce[b] ?? 0;
export const income = (g: Game, id: LeaderId) => Math.round(people(nation(g, id)) / LEVELS[g.difficulty].income[id === g.player ? 0 : 1]);
/** How many things the workshops can finish in one turn: more hands, more weapons. */
export const workshops = (n: Nation) => clamp(Math.ceil(people(n) / 16), 2, 8);
export const mood = (o: number): 'hates' | 'dislikes' | 'neutral' | 'likes' | 'adores' => (o < 20 ? 'hates' : o < 40 ? 'dislikes' : o < 60 ? 'neutral' : o < 80 ? 'likes' : 'adores');

export const canLearn = (n: Nation, id: ItemId) => !n.tech[id] && (ITEMS[id].needs === null || !!n.tech[ITEMS[id].needs!]);
export const carriersIn = (n: Nation): Item[] => Object.values(ITEMS).filter((x) => x.kind === 'carrier' && has(n, x.id) > 0);
export const fits = (carrier: ItemId, payload: ItemId) => (carrier === 'shuttle') === (payload === 'satellite') && ITEMS[payload].level <= ITEMS[carrier].lifts!;
export const payloadsFor = (n: Nation, carrier: ItemId): Item[] => Object.values(ITEMS).filter((x) => x.kind === 'payload' && has(n, x.id) > 0 && fits(carrier, x.id));

/** Chance that a broadcast at `target` wins people over rather than driving some of yours away. */
export const swayChance = (me: Nation, them: Nation) => clamp(0.55 + (me.media - them.media) / 110, 0.1, 0.95);
/** How many change sides if it works, in millions. */
export const swayGain = (me: Nation, c: City) => round1(Math.min(c.pop, 1.2 + c.pop * (0.05 + me.media / 900)));
/** Chance that a spy is caught. */
export const caughtChance = (spy: ItemId, them: Nation) => (has(them, 'antispy') ? 0.8 - 0.1 * (ITEMS[spy].level - 1) : 0.22 - 0.05 * (ITEMS[spy].level - 1));

/** A rough measure of how frightening a nation is, from what anyone can see: its people, and what stands on the ramp. */
export const might = (g: Game, id: LeaderId) => people(nation(g, id)) + (nation(g, id).ready ? 25 : 0);
/** Chance that `to` says yes. Every term is explained to the player by `reasons`. */
export function reasons(g: Game, from: LeaderId, to: LeaderId, deal: Deal): { label: string; value: number }[] {
  const them = nation(g, to);
  const o = opinionOf(g, to, from);
  const gap = (might(g, from) - might(g, to)) / 100;
  const hated = rivals(g, to).filter((x) => x !== from && opinionOf(g, to, x) < o).length;
  if (deal.type === 'truce') {
    return [
      { label: 'Opinion of you', value: (o - 50) / 90 },
      { label: 'Your money', value: deal.money / 60 },
      { label: `${deal.turns} turns is ${deal.turns > 5 ? 'a long time' : 'soon over'}`, value: deal.turns > 7 ? -0.22 : deal.turns > 4 ? -0.08 : 0.06 },
      { label: 'Your strength', value: clamp(gap * 0.45, -0.2, 0.3) },
      { label: hated ? 'Has worse enemies' : 'You are the main enemy', value: hated ? 0.12 * Math.min(2, hated) : rivals(g, to).length > 1 ? -0.12 : -0.5 },
      { label: 'Ordinary caution', value: 0.18 },
    ];
  }
  if (deal.type === 'demand') {
    return [
      { label: 'Your strength', value: clamp(gap * 0.7, -0.4, 0.45) },
      { label: 'A weapon on your ramp', value: nation(g, from).ready ? 0.3 : 0 },
      { label: 'The size of the bill', value: -deal.money / 90 },
      { label: them.money >= deal.money ? 'Can pay' : 'Cannot pay', value: them.money >= deal.money ? 0.08 : -1 },
      { label: 'Opinion of you', value: (o - 50) / 220 },
    ];
  }
  if (deal.type === 'rumour') {
    return [{ label: 'Your propaganda power', value: 0.3 + nation(g, from).media / 220 }, { label: 'Opinion of you', value: (o - 50) / 160 }, { label: 'Opinion of the other', value: (50 - opinionOf(g, to, deal.about)) / 200 }];
  }
  return [{ label: 'Nobody refuses money', value: 1 }];
}
export const yesChance = (g: Game, from: LeaderId, to: LeaderId, deal: Deal) => clamp(reasons(g, from, to, deal).reduce((a, r) => a + r.value, 0), 0, deal.type === 'gift' ? 1 : 0.95);

export const priceOf = (buy: Partial<Record<ItemId, number>>) => Object.entries(buy).reduce((a, [id, n]) => a + ITEMS[id as ItemId].cost * n!, 0);
export const countOf = (buy: Partial<Record<ItemId, number>>) => Object.values(buy).reduce((a, n) => a + n!, 0);

/** Why an action is not possible, or null if it is. `me` may already include the other action planned for this turn. */
export function refuse(g: Game, who: LeaderId, a: Action, me: Nation = nation(g, who)): string | null {
  if (me.sick.includes(a.kind)) return 'Shut by illness this turn.';
  const enemy = (t: LeaderId, city: number, doing: string): string | null => {
    const n = g.nations[t];
    if (!n || t === who) return 'Choose a rival.';
    if (!n.alive) return 'That nation has fallen.';
    if (truceLeft(g, who, t) > 0) return `You have a truce, so ${doing} is not possible.`;
    const c = n.cities[city];
    if (!c) return 'Choose a city.';
    return c.pop <= 0 ? 'Nobody lives there any more.' : null;
  };
  switch (a.kind) {
    case 'resources': case 'media': return null;
    case 'production': {
      const n = countOf(a.buy);
      if (!n) return 'Choose something to build.';
      for (const [id, k] of Object.entries(a.buy) as [ItemId, number][]) {
        if (k < 0 || !Number.isInteger(k)) return 'That is not a number of things.';
        if (k && !me.tech[id]) return `You do not know how to build ${ITEMS[id].plural.toLowerCase()} yet.`;
        if (has(me, id) + k > STOCK_MAX) return `You can keep ${STOCK_MAX} of each.`;
      }
      if (n > workshops(me)) return `Your people can finish ${workshops(me)} things a turn.`;
      return priceOf(a.buy) > me.money ? 'You cannot afford that.' : null;
    }
    case 'technology': return me.tech[a.item] ? 'You already know this.' : !canLearn(me, a.item) ? `Learn ${ITEMS[ITEMS[a.item].needs!].name} first.` : ITEMS[a.item].study > me.money ? 'You cannot afford that.' : null;
    case 'propaganda': return enemy(a.target, a.city, 'a broadcast');
    case 'defence': return !a.items.length ? 'Choose a battery.' : a.items.some((i) => !has(me, i)) ? 'You have none in stock.' : null;
    case 'direct': {
      const x = ITEMS[a.item];
      if (x.kind !== 'troops' && x.kind !== 'spy') return 'Choose troops or a spy.';
      return !has(me, a.item) ? 'You have none in stock.' : enemy(a.target, a.city, 'an attack');
    }
    case 'prepared': {
      if (a.step === 'prepare') return me.ready ? 'There is already a weapon on the ramp.' : ITEMS[a.item].kind !== 'carrier' ? 'That cannot be launched.' : !has(me, a.item) ? 'You have none in stock.' : null;
      if (!me.ready) return 'Prepare a weapon first.';
      if (!a.shots.length) return 'Choose a payload and a city.';
      if (a.shots.length > ITEMS[me.ready].shots!) return 'It cannot carry that many.';
      const used: Partial<Record<ItemId, number>> = {};
      for (const s of a.shots) {
        if (ITEMS[s.payload].kind !== 'payload' || !fits(me.ready, s.payload)) return `${ITEMS[me.ready].name} cannot carry that.`;
        used[s.payload] = (used[s.payload] ?? 0) + 1;
        if (used[s.payload]! > has(me, s.payload)) return 'You do not have enough of those.';
        const no = enemy(s.target, s.city, 'an attack');
        if (no) return no;
      }
      return null;
    }
    case 'diplomacy': {
      const n = g.nations[a.target];
      if (!n || a.target === who) return 'Choose a rival.';
      if (!n.alive) return 'That nation has fallen.';
      const d = a.deal;
      if ((d.type === 'gift' || d.type === 'truce') && d.money > me.money) return 'You cannot afford that.';
      if (d.type === 'truce' && truceLeft(g, who, a.target) > 0) return 'You already have a truce.';
      if (d.type === 'rumour') return d.about === who || d.about === a.target || !g.nations[d.about]?.alive ? 'Choose someone to talk about.' : null;
      return d.type !== 'truce' && d.money <= 0 ? 'Choose an amount.' : null;
    }
  }
}

/** This nation as it will be once the planned paperwork is done, so that what is planned first can be used by what is planned second. */
export function preview(g: Game, who: LeaderId, plan: Action[]): Nation {
  const was = nation(g, who);
  const n: Nation = { ...was, stock: { ...was.stock }, tech: { ...was.tech } };
  const by = (k: ActionKind) => plan.find((a) => a.kind === k);
  if (by('resources')) n.money += income(g, who);
  const p = by('production');
  if (p?.kind === 'production') { n.money -= priceOf(p.buy); for (const [id, k] of Object.entries(p.buy) as [ItemId, number][]) n.stock[id] = has(n, id) + k; }
  const t = by('technology');
  if (t?.kind === 'technology') { n.money -= ITEMS[t.item].study; n.tech[t.item] = true; }
  const d = by('diplomacy');
  if (d?.kind === 'diplomacy' && (d.deal.type === 'gift' || d.deal.type === 'truce')) n.money -= d.deal.money;
  return n;
}
/** Problems with a whole plan: what fits alone may not fit together. */
export function refusePlan(g: Game, who: LeaderId, plan: Action[]): string | null {
  if (plan.length > PER_TURN) return 'Two actions a turn.';
  if (new Set(plan.map((a) => a.kind)).size !== plan.length) return 'The two actions have to be different.';
  for (const a of plan) {
    const no = refuse(g, who, a, preview(g, who, plan.filter((x) => x !== a)));
    if (no) return no;
  }
  // Two bills, one treasury: money spent twice shows up here.
  return preview(g, who, plan).money < 0 ? 'You cannot afford both.' : null;
}

/** Everyone with something on the ramp who could aim it at `me`. */
export const threats = (g: Game, me: LeaderId) => rivals(g, me).filter((r) => nation(g, r).ready && !truceLeft(g, r, me));
export const shieldFor = (carrier: ItemId): Shield | null => ITEMS[carrier].stoppedBy ?? null;
