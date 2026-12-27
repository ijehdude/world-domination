import { ITEMS, STOCK_MAX, type ItemId } from '../content/items';
import type { LeaderId } from '../content/leaders';
import { copy, nation, priceOf, round1 } from '../core/rules';
import type { Event, Game } from '../core/types';

/** The world as it stands once this event has been seen. Added up over a turn, it comes to what the rules decided. */
export function reveal(before: Game, e: Event): Game {
  const g = copy(before);
  const n = (id: LeaderId) => nation(g, id);
  const add = (id: LeaderId, item: ItemId, k: number) => { n(id).stock[item] = Math.min(STOCK_MAX, Math.max(0, (n(id).stock[item] ?? 0) + k)); };
  const pay = (from: LeaderId, to: LeaderId, money: number) => { n(from).money -= money; n(to).money += money; };
  const city = (who: LeaderId, i: number, pop: number) => { const c = n(who).cities[i]!; c.pop = round1(pop); if (c.pop < 0.3) { c.pop = 0; c.plague = null; } };
  switch (e.type) {
    case 'income': n(e.who).money += e.money; break;
    case 'built': n(e.who).money -= priceOf(e.buy); for (const [id, k] of Object.entries(e.buy) as [ItemId, number][]) add(e.who, id, k); break;
    case 'learned': n(e.who).money -= ITEMS[e.item].study; n(e.who).tech[e.item] = true; break;
    case 'media': n(e.who).media = e.power; break;
    case 'shield': for (const i of e.items) add(e.who, i, -1); break;
    case 'prepare': n(e.who).ready = e.item; add(e.who, e.item, -1); break;
    case 'wasted': n(e.who).ready = null; break;
    case 'late': if (e.kind === 'prepared') { n(e.who).ready = null; if (e.item) add(e.who, e.item, 1); } break;
    case 'strike': {
      n(e.by).ready = null;
      add(e.by, e.payload, -1);
      if (e.stopped) break;
      city(e.target, e.city, e.left);
      const c = n(e.target).cities[e.city]!, x = ITEMS[e.payload];
      if (x.plague && c.pop > 0) c.plague = { left: 3, kills: Math.max(x.plague, c.plague?.kills ?? 0), by: e.by };
      break;
    }
    case 'troops': add(e.by, e.item, -1); city(e.target, e.city, e.left); break;
    case 'spy':
      add(e.by, e.item, -1);
      if (e.caught) { add(e.target, 'antispy', -1); break; }
      pay(e.target, e.by, e.money);
      if (e.loot && e.plans) n(e.by).tech[e.loot] = true;
      else if (e.loot) { add(e.target, e.loot, -1); add(e.by, e.loot, 1); }
      break;
    case 'plague': city(e.who, e.city, e.left); break;
    case 'sick': n(e.who).sick = [...e.kinds]; break;
    case 'propaganda': {
      const k = e.won ? e.moved : -e.moved;
      city(e.by, e.home, n(e.by).cities[e.home]!.pop + k);
      city(e.target, e.city, n(e.target).cities[e.city]!.pop - k);
      break;
    }
    case 'gift': case 'truce': case 'paid': pay(e.from, e.to, e.money); break;
    case 'offer': if (e.deal.type !== 'demand') n(e.from).money -= e.deal.money; break;
    case 'fallen': n(e.who).alive = false; n(e.who).ready = null; break;
    case 'refused': case 'rumour': case 'end': break;
  }
  return g;
}
