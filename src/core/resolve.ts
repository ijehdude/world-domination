import { ITEMS, STOCK_MAX, type ItemId } from '../content/items';
import { chance, pick, range } from './rng';
import { caughtChance, clamp, copy, has, income, living, nation, opinionOf, people, priceOf, refuse, rivals, round1, swayChance, swayGain, truceLeft, yesChance } from './rules';
import type { Action, ActionKind, City, Deal, Event, Game, LeaderId, Nation, Offer, Shield } from './types';

export type Plans = Partial<Record<LeaderId, Action[]>>;
const LIVING_WAGE = 8;
/** Departments that illness can shut. Never the treasury or the shelters, so there is always something to do. */
const FRAGILE: ActionKind[] = ['production', 'technology', 'media', 'propaganda', 'direct'];

export function feel(g: Game, whose: LeaderId, about: LeaderId, by: number) {
  if (whose !== about) nation(g, whose).opinion[about] = Math.round(clamp(opinionOf(g, whose, about) + by, 0, 100));
}
/** Harm done to `target` is felt by its friends and enjoyed by its enemies. */
function harm(g: Game, by: LeaderId, target: LeaderId, hurt: number) {
  feel(g, target, by, -hurt);
  feel(g, by, target, -hurt * 0.4);
  for (const o of living(g)) {
    if (o === by || o === target) continue;
    const o1 = opinionOf(g, o, target);
    if (o1 >= 65) feel(g, o, by, -hurt * 0.3);
    else if (o1 <= 30) feel(g, o, by, hurt * 0.25);
  }
}
const settle = (g: Game, a: LeaderId, b: LeaderId, turns: number) => { nation(g, a).truce[b] = turns; nation(g, b).truce[a] = turns; feel(g, a, b, 8); feel(g, b, a, 8); };
const give = (n: Nation, id: ItemId, k: number) => { n.stock[id] = clamp(has(n, id) + k, 0, STOCK_MAX); };
function kill(g: Game, by: LeaderId, target: LeaderId, c: City, most: number): number {
  const k = round1(Math.min(c.pop, most));
  c.pop = round1(c.pop - k);
  if (c.pop < 0.3) c.pop = 0;
  if (c.pop === 0) c.plague = null;
  nation(g, by).tally.kills = round1(nation(g, by).tally.kills + k);
  nation(g, target).tally.lost = round1(nation(g, target).tally.lost + k);
  return k;
}

/** Answer something a rival put to the player. Happens at once. */
export function answer(g0: Game, at: number, yes: boolean): { game: Game; events: Event[] } {
  const g = copy(g0);
  const o = g.offers.splice(at, 1)[0];
  const events: Event[] = o ? reply(g, o, yes && !cannotAnswer(g, o)) : [];
  return { game: g, events };
}
export const cannotAnswer = (g: Game, o: Offer): string | null => (o.deal.type === 'demand' && nation(g, g.player).money < o.deal.money ? 'You cannot afford that.' : null);
function reply(g: Game, o: Offer, yes: boolean): Event[] {
  const me = nation(g, g.player);
  const them = nation(g, o.from);
  const { deal } = o;
  if (!yes) {
    feel(g, o.from, g.player, deal.type === 'demand' ? -9 : -4);
    if (deal.type !== 'demand') them.money += deal.money;
    return [{ type: 'refused', from: o.from, to: g.player, deal }];
  }
  if (deal.type === 'demand') { me.money -= deal.money; them.money += deal.money; feel(g, o.from, g.player, 6); feel(g, g.player, o.from, -8); return [{ type: 'paid', from: g.player, to: o.from, money: deal.money }]; }
  me.money += deal.money;
  if (deal.type === 'truce') { settle(g, o.from, g.player, deal.turns); return [{ type: 'truce', from: o.from, to: g.player, money: deal.money, turns: deal.turns }]; }
  feel(g, o.from, g.player, 5);
  return [{ type: 'gift', from: o.from, to: g.player, money: deal.money }];
}

/** Everyone's plans are played out together. */
export function resolve(g0: Game, plans: Plans): { game: Game; events: Event[] } {
  const g = copy(g0);
  const ev: Event[] = [];
  const say = (e: Event) => { ev.push(e); };
  // Nobody always goes first.
  const all = living(g);
  const order = all.map((_, i) => all[(i + g.turn) % all.length]!);
  const plan = (who: LeaderId) => (plans[who] ?? []).slice(0, 2);
  const each = <K extends ActionKind>(kind: K, f: (who: LeaderId, a: Extract<Action, { kind: K }>, n: Nation) => void) => {
    for (const who of order) for (const a of plan(who)) if (a.kind === kind && !refuse(g, who, a)) f(who, a as Extract<Action, { kind: K }>, nation(g, who));
  };
  /** A city can be gone before an order reaches it. Then the nation's largest one is next, if there is one. */
  const reach = (target: LeaderId, city: number): number => {
    const c = nation(g, target).cities;
    return c[city]!.pop > 0 ? city : c.reduce((a, x, i) => (x.pop > (a < 0 ? 0 : c[a]!.pop) ? i : a), -1);
  };
  const dead = new Map<LeaderId, LeaderId>();
  const sick = new Map<LeaderId, number>();

  for (const o of g.offers) if (nation(g, o.from).alive) reply(g, o, false).forEach(say);
  g.offers = [];

  // ---- paperwork
  each('resources', (who, _, n) => { const money = income(g, who); n.money += money; say({ type: 'income', who, money }); });
  // Learning comes first, so that a new weapon can be built in the turn it is learned.
  each('technology', (who, a, n) => { n.money -= ITEMS[a.item].study; n.tech[a.item] = true; say({ type: 'learned', who, item: a.item }); });
  each('production', (who, a, n) => {
    n.money -= priceOf(a.buy);
    for (const [id, k] of Object.entries(a.buy) as [ItemId, number][]) if (k) give(n, id, k);
    say({ type: 'built', who, buy: a.buy });
  });
  each('media', (who, _, n) => { n.media = clamp(n.media + 30, 0, 100); for (const o of rivals(g, who)) feel(g, o, who, 2); say({ type: 'media', who, power: n.media }); });

  // ---- shields up, then fire
  const up = new Map<LeaderId, Set<Shield>>();
  each('defence', (who, a, n) => { up.set(who, new Set(a.items)); for (const i of a.items) give(n, i, -1); say({ type: 'shield', who, items: a.items }); });
  // Every order that made sense when it was given is carried out, whatever the others have done in the meantime.
  const sound = new Map(order.map((who) => [who, plan(who).filter((a) => !refuse(g, who, a))]));
  for (const who of order) {
    const n = nation(g, who);
    if (!n.ready) continue;
    const a = sound.get(who)!.find((x) => x.kind === 'prepared' && x.step === 'launch');
    const carrier = n.ready;
    n.ready = null;
    if (!a || a.kind !== 'prepared' || a.step !== 'launch') { say({ type: 'wasted', who, item: carrier }); continue; }
    let flown = 0;
    for (const s of a.shots) {
      const city = reach(s.target, s.city);
      if (city < 0) continue;
      flown++;
      const c = nation(g, s.target).cities[city]!;
      const x = ITEMS[s.payload];
      give(n, s.payload, -1);
      n.tally.launched++;
      const shield = ITEMS[carrier].stoppedBy;
      const stopped = !!shield && !!up.get(s.target)?.has(shield) && chance(g, ITEMS[carrier].stopChance!);
      if (stopped) nation(g, s.target).tally.stopped++;
      const spread = s.payload === 'satellite' ? 1 : range(g, 0.75, 1);
      const kills = stopped ? 0 : kill(g, who, s.target, c, x.kills! * spread);
      harm(g, who, s.target, stopped ? 8 : 8 + kills);
      if (!stopped && x.plague && c.pop > 0) c.plague = { left: 3, kills: Math.max(x.plague, c.plague?.kills ?? 0), by: who };
      if (!stopped && x.sick) sick.set(s.target, Math.max(x.sick, sick.get(s.target) ?? 0));
      if (kills) dead.set(s.target, who);
      say({ type: 'strike', by: who, target: s.target, city, carrier, payload: s.payload, stopped, kills, left: c.pop });
    }
    if (!flown) { give(n, carrier, 1); say({ type: 'late', who, target: a.shots[0]!.target, kind: 'prepared', item: carrier }); }
  }
  each('prepared', (who, a, n) => { if (a.step === 'prepare') { give(n, a.item, -1); n.ready = a.item; say({ type: 'prepare', who, item: a.item }); } });
  const act = <K extends 'direct' | 'propaganda'>(kind: K, f: (who: LeaderId, a: Extract<Action, { kind: K }>, n: Nation) => void) => {
    for (const who of order) for (const a of sound.get(who)!) if (a.kind === kind) {
      const city = reach(a.target, a.city);
      if (city < 0) say({ type: 'late', who, target: a.target, kind, item: a.kind === 'direct' ? a.item : null });
      else f(who, { ...a, city } as unknown as Extract<Action, { kind: K }>, nation(g, who));
    }
  };
  act('direct', (who, a, n) => {
    const x = ITEMS[a.item];
    const them = nation(g, a.target);
    const c = them.cities[a.city]!;
    if (x.kind === 'troops') {
      give(n, a.item, -1);
      const kills = kill(g, who, a.target, c, x.kills! * range(g, 0.7, 1));
      harm(g, who, a.target, 5 + kills);
      dead.set(a.target, who);
      say({ type: 'troops', by: who, target: a.target, city: a.city, item: a.item, kills, left: c.pop });
      return;
    }
    give(n, a.item, -1);
    const caught = chance(g, caughtChance(a.item, them));
    if (has(them, 'antispy') && caught) give(them, 'antispy', -1);
    let money = 0;
    let loot: ItemId | null = null;
    let plans = false;
    if (!caught) {
      n.intel[a.target] = 3 + x.level;
      money = Math.min(Math.round(them.money * range(g, 0.32, 0.48 + x.level * 0.08)), 20 + x.level * 20);
      them.money -= money;
      n.money += money;
      n.tally.stolen += money;
      if (chance(g, 0.5 + x.level * 0.1)) {
        const goods = (Object.keys(them.stock) as ItemId[]).filter((i) => has(them, i) && has(n, i) < STOCK_MAX && ITEMS[i].level <= x.level + 1);
        const secrets = (Object.keys(them.tech) as ItemId[]).filter((i) => !n.tech[i] && (ITEMS[i].needs === null || n.tech[ITEMS[i].needs!]) && ITEMS[i].level <= x.level + 1);
        if (secrets.length && chance(g, 0.4)) { loot = pick(g, secrets); n.tech[loot] = true; plans = true; }
        else if (goods.length) { loot = pick(g, goods); give(them, loot, -1); give(n, loot, 1); }
      }
    }
    harm(g, who, a.target, caught ? 12 : 4);
    say({ type: 'spy', by: who, target: a.target, item: a.item, caught, money, loot, plans });
  });
  // Illness from earlier turns goes on.
  for (const who of order) nation(g, who).cities.forEach((c, city) => {
    const p = c.plague;
    if (!p || ev.some((e) => e.type === 'strike' && e.target === who && e.city === city && !e.stopped && ITEMS[e.payload].plague)) return;
    const kills = kill(g, p.by, who, c, p.kills * range(g, 0.8, 1.1));
    p.left--;
    if (p.left <= 0) c.plague = null;
    dead.set(who, p.by);
    say({ type: 'plague', who, by: p.by, city, kills, left: c.pop });
  });

  // ---- words
  act('propaganda', (who, a, n) => {
    const them = nation(g, a.target);
    const homes = n.cities.map((c, i) => ({ c, i })).filter((x) => x.c.pop > 0);
    if (!homes.length) return;
    const home = pick(g, homes);
    const c = them.cities[a.city]!;
    const won = chance(g, swayChance(n, them));
    // A failed broadcast sends some of your own people the other way.
    const moved = won ? swayGain(n, c) : round1(Math.min(home.c.pop, swayGain(n, home.c) * 0.5));
    const k = won ? moved : -moved;
    home.c.pop = round1(home.c.pop + k);
    c.pop = round1(c.pop - k);
    for (const x of [home.c, c]) if (x.pop < 0.3) { x.pop = 0; x.plague = null; }
    n.tally.won = round1(n.tally.won + k);
    dead.set(won ? a.target : who, won ? who : a.target);
    harm(g, who, a.target, 5);
    say({ type: 'propaganda', by: who, target: a.target, city: a.city, home: home.i, moved, won });
  });
  each('diplomacy', (who, a) => talk(g, who, a.target, a.deal, say));

  // ---- the end of the turn
  for (const who of order) {
    const n = nation(g, who);
    n.media = clamp(n.media - 4, 10, 100);
    n.sick = [];
    const ill = sick.get(who);
    if (ill && people(n) > 0) {
      const open = [...FRAGILE];
      for (let i = 0; i < ill; i++) n.sick.push(open.splice(Math.floor(range(g, 0, open.length)), 1)[0]!);
      say({ type: 'sick', who, kinds: n.sick });
    }
    if (n.money < LIVING_WAGE) n.money = LIVING_WAGE; // nobody is ever left with nothing to do
    for (const o of Object.keys(n.truce) as LeaderId[]) if (n.truce[o]! > 0 && !ev.some((e) => e.type === 'truce' && [e.from, e.to].includes(who) && [e.from, e.to].includes(o))) { n.truce[o]!--; if (order.indexOf(o) > order.indexOf(who)) feelTruce(g, who, o); }
    for (const o of Object.keys(n.intel) as LeaderId[]) if (n.intel[o]! > 0 && !ev.some((e) => e.type === 'spy' && !e.caught && e.by === who && e.target === o)) n.intel[o]!--;
    for (const o of Object.keys(n.opinion) as LeaderId[]) if (n.opinion[o]! < 45) feel(g, who, o, 1);
  }
  for (const who of order) {
    const n = nation(g, who);
    if (people(n) > 0) continue;
    n.alive = false;
    n.ready = null;
    n.sick = [];
    say({ type: 'fallen', who, by: dead.get(who) ?? null });
    for (const o of order) { nation(g, o).truce[who] = 0; n.truce[o] = 0; }
  }
  g.offers = g.offers.filter((o) => nation(g, o.from).alive);
  const left = living(g);
  if (left.length <= 1 || !nation(g, g.player).alive) {
    // If the player has fallen, the largest survivor takes the world.
    const winner = left.length ? left.reduce((a, b) => (people(nation(g, b)) > people(nation(g, a)) ? b : a)) : null;
    g.outcome = { winner, turn: g.turn };
    say({ type: 'end', winner });
  }
  g.history.push(Object.fromEntries(g.order.map((id) => [id, people(nation(g, id))])));
  g.log.push({ turn: g.turn, events: ev });
  if (g.log.length > 60) g.log.shift();
  g.turn++;
  return { game: g, events: ev };
}
function feelTruce(g: Game, a: LeaderId, b: LeaderId) { feel(g, a, b, 1); feel(g, b, a, 1); }

function talk(g: Game, from: LeaderId, to: LeaderId, deal: Deal, say: (e: Event) => void) {
  const me = nation(g, from);
  const them = nation(g, to);
  if (deal.type === 'rumour') {
    const believed = chance(g, yesChance(g, from, to, deal));
    if (believed) { feel(g, to, deal.about, -18); feel(g, deal.about, to, -10); } else feel(g, to, from, -8);
    say({ type: 'rumour', by: from, to, about: deal.about, believed });
    return;
  }
  // The player decides for themselves, before the next turn is planned. Money on offer is set aside until then.
  if (to === g.player) {
    if (truceLeft(g, from, to) > 0 && deal.type === 'truce') return;
    if (deal.type !== 'demand') me.money -= deal.money;
    g.offers.push({ from, deal });
    say({ type: 'offer', from, deal });
    return;
  }
  if (deal.type === 'gift') {
    me.money -= deal.money;
    them.money += deal.money;
    feel(g, to, from, Math.round(6 + deal.money * 0.45));
    say({ type: 'gift', from, to, money: deal.money });
    return;
  }
  const yes = chance(g, yesChance(g, from, to, deal));
  if (deal.type === 'truce') {
    if (!yes) { feel(g, to, from, 1); say({ type: 'refused', from, to, deal }); return; }
    me.money -= deal.money;
    them.money += deal.money;
    settle(g, from, to, deal.turns);
    say({ type: 'truce', from, to, money: deal.money, turns: deal.turns });
    return;
  }
  feel(g, to, from, yes ? -8 : -12);
  if (!yes || them.money < deal.money) { say({ type: 'refused', from, to, deal }); return; }
  them.money -= deal.money;
  me.money += deal.money;
  say({ type: 'paid', from: to, to: from, money: deal.money });
}
