import { ITEMS, type ItemId } from '../content/items';
import { LEADERS, type LeaderId, type LineKey } from '../content/leaders';
import { nation, opinionOf, people, truceLeft } from '../core/rules';
import type { ActionKind, Event, Game } from '../core/types';
import type { Mood } from './store';

export const ACTION_NAMES: Record<ActionKind, string> = { resources: 'Resources', production: 'Production', technology: 'Technology', media: 'Mass media', propaganda: 'Propaganda', diplomacy: 'Diplomacy', defence: 'Defence', direct: 'Direct attack', prepared: 'Prepared attack' };
export const people1 = (n: number) => `${n.toFixed(1)} M`;
export const money = (n: number) => `$${Math.round(n)} M`;
export const surname = (id: LeaderId) => LEADERS[id].name.split(' ').pop()!;
/** "the Atlantic Union", for the middle of a sentence. */
export const land = (id: LeaderId) => `the ${LEADERS[id].nation}`;
export const listOf = (a: string[]) => (a.length < 2 ? (a[0] ?? '') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const ONE: Partial<Record<ItemId, string>> = { am: 'anti-rocket battery', aa: 'anti-air battery', antispy: 'anti-spy team' };
/** "10 MT rocket", "anti-air batteries": what a thing is called in the middle of a sentence. */
export const called = (id: ItemId, many = false) => (!many && ONE[id]) || (many ? ITEMS[id].plural : ITEMS[id].name).toLowerCase().replace(/^(.*) (\d+) mt$/, '$2 MT $1');
export const article = (id: ItemId) => (ITEMS[id].kind === 'troops' ? called(id) : `${/^[aeiou]/.test(called(id)) ? 'an' : 'a'} ${called(id)}`);
const COUNT = ['no', 'one', 'two', 'three', 'four'];
export const goods = (buy: Partial<Record<ItemId, number>>) => listOf((Object.entries(buy) as [ItemId, number][]).filter(([, n]) => n).map(([id, n]) => (n === 1 ? article(id) : ITEMS[id].kind === 'troops' ? `${COUNT[n]} lots of ${called(id)}` : `${COUNT[n]} ${called(id, true)}`)));
export const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** What the player is allowed to know. Rivals do their paperwork behind closed doors, unless a spy has left one open. */
export function seen(g: Game, e: Event): boolean {
  if (e.type === 'income' || e.type === 'built' || e.type === 'learned') return e.who === g.player || (nation(g, g.player).intel[e.who] ?? 0) > 0;
  if (e.type === 'spy') return e.by === g.player || (e.target === g.player ? e.caught || e.money > 0 || !!e.loot : e.caught);
  if (e.type === 'gift' || e.type === 'refused' || e.type === 'paid') return e.from === g.player || e.to === g.player;
  if (e.type === 'rumour') return e.by === g.player || (e.about === g.player && e.believed);
  return true;
}
export interface Told { text: string; tone: 'bad' | 'good' | 'plain'; who: LeaderId; mood: Mood; line?: [LeaderId, LineKey, Mood]; number?: string }
/** An event in one sentence, from the player's side of the table. */
export function tell(g: Game, e: Event): Told {
  const my = g.player;
  const S = (id: LeaderId) => (id === my ? 'You' : surname(id));
  const s = (id: LeaderId) => (id === my ? 'you' : surname(id));
  const v = (id: LeaderId, a: string, b: string) => (id === my ? a : b);
  const at = (id: LeaderId, city: number) => LEADERS[id].cities[city]!;
  const hurt = (id: LeaderId): Told['tone'] => (id === my ? 'bad' : 'plain');
  /** Somebody who had no quarrel with the player, and does this anyway. */
  const friendly = (id: LeaderId) => opinionOf(g, id, my) >= 55;
  switch (e.type) {
    case 'income': return { text: `${S(e.who)} collected ${money(e.money)}.`, tone: v(e.who, 'good', 'plain') as Told['tone'], who: e.who, mood: 'pleased' };
    case 'built': return { text: `${S(e.who)} built ${goods(e.buy)}.`, tone: v(e.who, 'good', 'plain') as Told['tone'], who: e.who, mood: 'calm' };
    case 'learned': return { text: `${S(e.who)} can now build ${called(e.item, true)}.`, tone: v(e.who, 'good', 'plain') as Told['tone'], who: e.who, mood: 'pleased' };
    case 'media': return { text: `${S(e.who)} took over the airwaves. Propaganda power ${e.power}.`, tone: v(e.who, 'good', 'plain') as Told['tone'], who: e.who, mood: 'pleased' };
    case 'shield': return { text: `${S(e.who)} raised ${listOf(e.items.map((i) => ITEMS[i].name.toLowerCase()))} batteries.`, tone: v(e.who, 'good', 'plain') as Told['tone'], who: e.who, mood: 'calm' };
    case 'prepare': return { text: `${S(e.who)} ${v(e.who, 'are', 'is')} preparing ${article(e.item)}.`, tone: e.who === my ? 'good' : 'bad', who: e.who, mood: 'angry', ...(e.who !== my && opinionOf(g, e.who, my) < 40 && !truceLeft(g, e.who, my) ? { line: [e.who, 'threat', 'angry'] } : {}) };
    case 'wasted': return { text: `${S(e.who)} stood down ${article(e.item)}. It is lost.`, tone: 'plain', who: e.who, mood: 'calm' };
    case 'late': return { text: `Nobody was left in ${land(e.target)} when ${v(e.who, 'your', `${surname(e.who)}\u2019s`)} ${e.item ? called(e.item) : 'broadcast'} got there. Nothing was used up.`, tone: 'plain', who: e.who, mood: 'calm' };
    case 'strike': {
      const load = e.payload === 'satellite' ? 'from orbit' : `with ${article(e.payload)}`;
      if (e.stopped) return { text: `${at(e.target, e.city)} is safe. ${e.target === my ? 'Your' : `${surname(e.target)}\u2019s`} batteries shot down ${v(e.by, 'your', `${surname(e.by)}\u2019s`)} ${called(e.carrier)}.`, tone: e.target === my ? 'good' : e.by === my ? 'bad' : 'plain', who: e.target, mood: 'pleased' };
      const heavy = e.kills >= 9;
      return { text: `${S(e.by)} hit ${at(e.target, e.city)} ${load}.${e.left <= 0 ? ' Nothing is left of it.' : ''}`, tone: e.target === my ? 'bad' : e.by === my ? 'good' : 'plain', number: `\u2212${people1(e.kills)}`, who: e.by, mood: 'angry', ...(heavy || e.left <= 0 ? { line: e.target === my ? [e.by, friendly(e.by) ? 'betrayed' : 'nuke', 'angry'] : [e.target, people(nation(g, e.target)) < 30 && people(nation(g, e.target)) > 0 ? 'losing' : 'nuked', 'afraid'] } : {}) };
    }
    case 'troops': return { text: `${v(e.by, 'Your', `${surname(e.by)}\u2019s`)} ${called(e.item, true)} raided ${at(e.target, e.city)}.${e.left <= 0 ? ' Nothing is left of it.' : ''}`, tone: e.target === my ? 'bad' : e.by === my ? 'good' : 'plain', number: `\u2212${people1(e.kills)}`, who: e.by, mood: 'angry', ...(e.by === my ? { line: [e.target, 'attacked', 'angry'] } : e.target === my && friendly(e.by) ? { line: [e.by, 'betrayed', 'calm'] } : {}) };
    case 'spy': {
      if (e.caught) return { text: `${v(e.target, 'You', surname(e.target))} caught ${v(e.by, 'your', `${surname(e.by)}\u2019s`)} spy.`, tone: e.target === my ? 'good' : e.by === my ? 'bad' : 'plain', who: e.target, mood: 'pleased' };
      const took = [e.money > 0 ? money(e.money) : '', e.loot ? (e.plans ? `the plans for ${article(e.loot)}` : article(e.loot)) : ''].filter(Boolean);
      return e.by === my ? { text: `Your spy opened ${surname(e.target)}\u2019s books${took.length ? ` and left with ${listOf(took)}` : ''}.`, tone: 'good', who: e.by, mood: 'pleased' } : { text: `${took.length ? `${capital(listOf(took))} ${took.length > 1 || (e.loot && (e.plans || ITEMS[e.loot].kind === 'troops')) ? 'are' : 'is'} missing` : 'Something is missing'}. Someone has been in your files.`, tone: 'bad', who: my, mood: 'angry' };
    }
    case 'plague': return { text: `Sickness spreads in ${at(e.who, e.city)}.${e.left <= 0 ? ' Nobody is left.' : ''}`, tone: hurt(e.who), number: `\u2212${people1(e.kills)}`, who: e.who, mood: 'afraid' };
    case 'sick': return { text: `Illness shuts ${v(e.who, 'your', `${surname(e.who)}\u2019s`)} ${listOf(e.kinds.map((k) => ACTION_NAMES[k]))} for a turn.`, tone: hurt(e.who), who: e.who, mood: 'afraid' };
    case 'propaganda': return e.won
      ? { text: `${people1(e.moved)} people left ${at(e.target, e.city)} for ${at(e.by, e.home)}.`, tone: e.by === my ? 'good' : e.target === my ? 'bad' : 'plain', who: e.by, mood: 'pleased' }
      : { text: `${v(e.by, 'Your', `${surname(e.by)}\u2019s`)} broadcast backfired. ${people1(e.moved)} people left ${at(e.by, e.home)} for ${at(e.target, e.city)}.`, tone: e.by === my ? 'bad' : e.target === my ? 'good' : 'plain', who: e.target, mood: 'pleased' };
    case 'gift': return { text: `${S(e.from)} gave ${s(e.to)} ${money(e.money)}.`, tone: e.to === my ? 'good' : 'plain', who: e.to, mood: 'pleased', ...(e.to !== my ? { line: [e.to, 'thanks', 'pleased'] } : {}) };
    case 'truce': return { text: `${S(e.from)} and ${s(e.to)} agreed on a truce of ${e.turns} turns.`, tone: e.from === my || e.to === my ? 'good' : 'plain', who: e.from === my ? e.to : e.from, mood: 'pleased', ...(e.from === my ? { line: [e.to, 'accept', 'pleased'] } : {}) };
    case 'refused': return e.to === my ? { text: `You turned ${surname(e.from)} down.`, tone: 'plain', who: e.from, mood: 'angry' } : { text: `${surname(e.to)} said no.`, tone: 'bad', who: e.to, mood: 'angry', line: [e.to, 'refuse', 'angry'] };
    case 'paid': return { text: `${S(e.from)} paid ${s(e.to)} ${money(e.money)}.`, tone: e.to === my ? 'good' : 'bad', who: e.from, mood: 'afraid' };
    case 'rumour': return e.by === my
      ? e.believed ? { text: `${surname(e.to)} believed every word about ${surname(e.about)}.`, tone: 'good', who: e.to, mood: 'angry' } : { text: `${surname(e.to)} did not believe you.`, tone: 'bad', who: e.to, mood: 'angry' }
      : { text: `${surname(e.by)} is telling ${surname(e.to)} stories about you.`, tone: 'bad', who: e.by, mood: 'pleased' };
    case 'offer': return { text: `${surname(e.from)} is on the line.`, tone: 'plain', who: e.from, mood: e.deal.type === 'demand' ? 'angry' : 'calm' };
    case 'fallen': return { text: e.who === my ? 'Your nation has fallen.' : `The ${LEADERS[e.who].nation} has fallen.`, tone: e.who === my ? 'bad' : 'good', who: e.who, mood: 'afraid', line: [e.who, 'defeat', 'afraid'] };
    case 'end': return { text: e.winner === my ? 'The world is yours.' : e.winner ? `${surname(e.winner)} rules the world.` : 'There is nobody left to rule.', tone: e.winner === my ? 'good' : 'bad', who: e.winner ?? my, mood: 'pleased' };
  }
}
