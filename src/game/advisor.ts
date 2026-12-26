import { computed, signal } from '@preact/signals';
import type { IconName } from '../content/icons';
import { availableFor, forecast, setupBattle } from '../core/combat';
import { airFor, books, count, defcon, enemies, fac, ground, pact, readyOf, regionName, regionsOf, rivals, sees, silos, targetsFrom } from '../core/rules';
import type { GameState } from '../core/types';
import { goto, openRegion } from './controller';
import { settings, touch } from './settings';
import { busy, panel, plan, screen, sel, state } from './store';

/** One thing ARGUS would like to mention. `at` is a CSS selector for the control it is talking about. */
export interface Tip {
  id: string;
  title: string;
  text: string | ((s: GameState) => string);
  icon: IconName;
  at?: string;
  /** Lessons are the opening walkthrough, in order; the rest speak up the first time they apply. */
  lesson?: boolean;
  when(s: GameState): boolean;
  /** Takes the player to wherever this is done. */
  show?(s: GameState): void;
  /** Finished without being told so. */
  done?(s: GameState): boolean;
}
const KEY = 'world-domination:advice';
const load = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]; } catch { return []; } };
export const heard = signal<string[]>(load());
export function hear(id: string) {
  heard.value = [...new Set([...heard.value, id])];
  try { localStorage.setItem(KEY, JSON.stringify(heard.value)); } catch { /* storage blocked: advice repeats next visit */ }
}
/** Start the lessons again from the first. */
export function forgetAdvice() {
  heard.value = [];
  try { localStorage.removeItem(KEY); } catch { /* storage blocked: nothing was kept */ }
}
const mine = (s: GameState) => regionsOf(s, s.player);

/** The best first conquest on offer: what a newcomer cannot be expected to spot among a dozen grey neighbours. */
let looked = '';
let found: { from: string; to: string } | null = null;
export function easiest(s: GameState): { from: string; to: string } | null {
  const key = `${s.seed}:${s.turn}:${s.log.length}:${fac(s, s.player).orders}`;
  if (key === looked) return found;
  looked = key;
  found = null;
  let best = 0.7; // anything less is not a kindness to recommend
  for (const from of mine(s)) {
    if (!ground(readyOf(s.regions[from]!))) continue;
    for (const to of targetsFrom(s, s.player, from)) {
      if (s.regions[to]!.owner || !sees(s, s.player, to)) continue;
      const p = availableFor(s, s.player, to, [from], airFor(s, s.player, to));
      if (!p.from.length) continue;
      const f = forecast(setupBattle(s, s.player, p), 7, 80);
      const worth = f.win - f.costA / 4000; // of two sure things, the cheaper
      if (worth > best) { best = worth; found = { from, to }; }
    }
  }
  return found;
}

export const TIPS: Tip[] = [
  { id: 'hello', lesson: true, icon: 'globe', title: 'Good morning. I am ARGUS', text: `I advise heads of state. The last one stopped listening, which is why there is a vacancy. Drag to turn the globe, ${touch() ? 'pinch' : 'scroll'} to come closer. Then we shall begin.`, when: () => true },
  { id: 'research', lesson: true, icon: 'science', title: 'Give the scientists something to do', text: 'Open Research and choose any lit project. Automation pays for itself. Combined Arms pays for other people.', at: '.res.sci', show: () => { panel.value = { id: 'tech' }; }, when: () => true, done: (s) => !!fac(s, s.player).research || fac(s, s.player).techs.length > 0 },
  { id: 'recruit', lesson: true, icon: 'infantry', title: 'Raise an army', text: 'Select one of your regions on the globe, then recruit in the panel that opens. Troops can act the turn after they are raised.', at: '.context .roster', show: (s) => openRegion(fac(s, s.player).capital, 'recruit'), when: () => true, done: (s) => mine(s).some((id) => s.regions[id]!.raised > 0) || s.turn > 1 },
  { id: 'attack', lesson: true, icon: 'attack', title: 'Take something', text: (s) => { const e = easiest(s); return `Grey regions belong to nobody in particular. Select one of yours, and the ones it can reach glow red. Read the odds before you commit.${e ? ` The easiest today: ${regionName(e.to)}, from ${regionName(e.from)}.` : ''}`; }, at: '.reach li, .odds .btn.big', show: (s) => { const e = easiest(s); openRegion(e?.from ?? fac(s, s.player).capital, 'attack', e ? [e.to] : []); }, when: () => true, done: (s) => fac(s, s.player).stats.taken > 0 || fac(s, s.player).annexed > 0 },
  { id: 'trade', lesson: true, icon: 'trade', title: 'Make a friend', text: 'Open Diplomacy and propose a trade pact. You can see each leader\u2019s reasoning before you ask, which I am told is cheating.', at: '.dock button:first-child', show: () => { panel.value = { id: 'diplomacy' }; }, when: () => true, done: (s) => rivals(s, s.player).some((f) => pact(s, s.player, f).trade || pact(s, s.player, f).nap > 0) || s.turn > 3 },
  { id: 'end', lesson: true, icon: 'clock', title: 'End the turn', text: 'The gold arrows are your Orders. Attacks cost one each and unused ones are lost. When you are finished, end the turn and everybody else will have theirs.', at: '.end', when: () => true, done: (s) => s.turn > 1 },
  { id: 'oil', icon: 'oil', title: 'We are running out of oil', text: 'Tanks, aircraft and ships burn it. Without it they fight at 60%. Take an oil region, build a rig, or buy some on the world market in Economy.', at: '.dock button:nth-child(3)', show: () => { panel.value = { id: 'economy' }; }, when: (s) => fac(s, s.player).oil + books(s, s.player).net.oil * 3 < 0 },
  { id: 'broke', icon: 'funds', title: 'The money is going out faster than it comes in', text: 'Below zero, soldiers begin to go home. Trade pacts, factories and whole theatres all help. So does having fewer tanks.', at: '.res', show: () => { panel.value = { id: 'economy' }; }, when: (s) => books(s, s.player).net.funds < 0 },
  { id: 'unrest', icon: 'flame', title: 'Somebody is unhappy', text: 'A region has passed 50 unrest and will not raise troops. At 80 it may revolt. Station infantry there, or build a Media Centre and tell them they are happy.', show: (s) => { const id = mine(s).find((x) => s.regions[x]!.unrest >= 50); if (id) goto(id); }, when: (s) => mine(s).some((id) => s.regions[id]!.unrest >= 50) },
  { id: 'annex', icon: 'handshake', title: 'There is another way', text: 'You have enough influence to annex a small neighbour without firing a shot. Select an independent region on your border to see the price.', when: (s) => s.turn > 2 && fac(s, s.player).influence >= 26 && fac(s, s.player).annexed === 0 },
  { id: 'war', icon: 'warning', title: 'We are at war with a power', text: 'Your borders with them are now a front line. Keep troops there: armies that attacked cannot defend twice. Peace is offered in Diplomacy, and tired enemies are cheaper to persuade.', when: (s) => enemies(s, s.player).length > 0 },
  { id: 'council', icon: 'gavel', title: 'The World Council is sitting', text: 'Each power votes by size. You can spend influence to add votes to your side. Buttons show the count before you press them, unlike real life.', at: '.ballot', show: () => { panel.value = { id: 'council' }; }, when: (s) => !!s.council },
  { id: 'defcon4', icon: 'nuke', title: 'DEFCON 4', text: 'World tension has unlocked cruise missiles for everyone. At DEFCON 2 it will be warheads. An Air Shield in your capital is not a bad idea, statistically.', at: '.defcon', when: (s) => defcon(s) <= 4 && defcon(s) > 2 },
  { id: 'defcon2', icon: 'nuke', title: 'Warheads are unlocked', text: 'I have prepared two speeches for you. I would prefer to use the short one. Every detonation adds to nuclear winter, and at 100% nobody wins.', at: '.defcon', when: (s) => defcon(s) <= 2 },
  { id: 'silo', icon: 'silo', title: 'You now own a silo', text: 'Build missiles in the Arsenal, then choose a target. They land at the start of your next turn, which gives everyone time to think about what they have done.', at: '.dock button:nth-child(5)', show: () => { panel.value = { id: 'arsenal' }; }, when: (s) => silos(s, s.player) > 0 && count(fac(s, s.player).arsenal) === 0 },
];
export const advice = computed<Tip | null>(() => {
  const s = state.value;
  if (!s || !settings.value.advice || screen.value !== 'play' || busy.value || s.event || s.outcome) return null;
  void sel.value; void plan.value; void panel.value;
  const known = heard.value;
  const fresh = !s.options.scenario && s.turn <= 4;
  const lesson = fresh ? TIPS.find((t) => t.lesson && !known.includes(t.id) && !(t.done?.(s) ?? false)) : undefined;
  return lesson ?? TIPS.find((t) => !t.lesson && !known.includes(t.id) && t.when(s)) ?? null;
});
/** Lessons that were carried out count as heard, so they never come back. */
export function graduate() {
  const s = state.value;
  if (!s) return;
  for (const t of TIPS) if (t.lesson && t.done?.(s) && !heard.value.includes(t.id)) hear(t.id);
}
