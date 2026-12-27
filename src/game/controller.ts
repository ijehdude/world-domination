import type { Sfx, Sound } from '../audio/api';
import { silence } from '../audio/api';
import { LEADER_IDS, type LeaderId } from '../content/leaders';
import { thinkAll } from '../core/ai';
import { answer, cannotAnswer, resolve } from '../core/resolve';
import { copy, nation, people, refuse, preview, rivals, truceLeft } from '../core/rules';
import { newGame, type Setup } from '../core/setup';
import type { Action, ActionKind } from '../core/types';
import type { Spot, WorldView } from '../render/view';
import { Director, note } from './director';
import { atRisk, loadSave, save, type Slot } from './saves';
import { settings } from './settings';
import { aim, askEnd, busy, caption, dark, game, hover, notes, open, panel, plan, planProblem, replacing, screen, shown, tallies } from './store';
import { tell } from './words';

export const stage: { view: WorldView | null; sound: Sound; director: Director | null } = { view: null, sound: silence, director: null };
export const sfx = (n: Sfx, o?: { gain?: number; delay?: number }) => stage.sound.play(n, o);

export function attach(view: WorldView, sound: Sound) {
  stage.view = view;
  stage.sound = sound;
  stage.director = new Director(view, sound);
  view.on = {
    spot: (s) => { const h = hover.value; if (h?.who !== s?.who || h?.city !== s?.city) { hover.value = s; if (s && aim.value) sfx('tick', { gain: 0.4 }); } },
    press: (s) => { if (busy.value) stage.director?.push(); else if (s) pickCity(s); else if (!aim.value && open.value) shut(); },
    dark: (d) => { dark.value = d; },
  };
  const apply = () => { view.rig.still = settings.value.calm; };
  settings.subscribe(apply);
  aim.subscribe(marks);
  hover.subscribe(marks);
}
/** Show which cities can be chosen, and which are. */
function marks() {
  const v = stage.view, a = aim.value, g = game.value;
  if (!v) return;
  if (!a || !g || busy.value) { v.setMarks([]); v.canvas.style.cursor = hover.value && !busy.value && screen.value === 'play' ? 'pointer' : ''; return; }
  const list = g.order.flatMap((who) => nation(g, who).cities.map((_, city) => ({ who, city }))).filter((s) => !a.allowed(s));
  const chosen = (s: Spot) => a.chosen.some((c) => c.who === s.who && c.city === s.city);
  v.setMarks(list.map((s) => ({ ...s, mark: chosen(s) || (hover.value?.who === s.who && hover.value.city === s.city) ? 'aim' : 'open' })));
  v.canvas.style.cursor = hover.value && !a.allowed(hover.value) ? 'crosshair' : '';
}
/** A city was pressed, on the map or on its label. */
export function pickCity(s: Spot) {
  const a = aim.value;
  if (busy.value || screen.value !== 'play') return;
  if (a) {
    const no = a.allowed(s);
    if (no) { sfx('deny'); note(no, 'plain', 2600); return; }
    sfx('click');
    a.choose(s);
    return;
  }
  sfx('open');
  panel.value = { id: 'dossier', who: s.who };
}

// ---- a game -----------------------------------------------------------------------------------------------
const seedNow = () => (Math.random() * 2 ** 31) | 0;
export function begin(o: Omit<Setup, 'seed'> & { seed?: number }) {
  const go = () => { enter(newGame({ seed: seedNow(), ...o })); save('auto', game.value!); };
  if (atRisk()) replacing.value = { then: go }; else go();
}
export function resume(slot: Slot) {
  const g = loadSave(slot);
  if (!g) return;
  const go = () => { enter(g); if (slot !== 'auto') save('auto', g); };
  if (slot !== 'auto' && atRisk(g)) replacing.value = { then: go }; else go();
}
function clear() {
  plan.value = []; open.value = null; aim.value = null; caption.value = null; notes.value = []; tallies.value = []; askEnd.value = false; busy.value = false; hover.value = null;
}
function enter(g: ReturnType<typeof newGame>) {
  const v = stage.view;
  clear();
  panel.value = null;
  replacing.value = null;
  game.value = shown.value = g;
  v?.populate(g.order, g.seed);
  v?.sync(g, true);
  screen.value = g.outcome ? 'end' : 'play';
  if (v) { void v.rig.fly({ x: 0, z: 6, dist: 130, pitch: 0.66, yaw: 0.2 }, 0); void v.rig.goHome(2.4); }
  stage.sound.score(g.outcome ? 'silent' : 'game');
  tension();
}
/** Leave the table. The game is kept in the automatic save. */
export function quit() {
  clear();
  panel.value = null;
  replacing.value = null;
  game.value = shown.value = null;
  screen.value = 'title';
  stage.sound.score('title');
}
/** The war behind the title: whoever happens to be around. */
export function backdrop() {
  const v = stage.view;
  if (!v) return;
  const r = Math.floor(Date.now() / 6e4);
  const ids = [...LEADER_IDS].sort((a, b) => ((a.length * 7 + r * (a.charCodeAt(1) + 3)) % 17) - ((b.length * 7 + r * (b.charCodeAt(1) + 3)) % 17));
  const g = newGame({ player: ids[0]!, rivals: ids.slice(1, 5), difficulty: 'normal', seed: 7 + (r % 50) });
  g.turn = 3;
  v.populate(g.order, g.seed);
  v.sync(g, true);
}
/** The music knows how badly things are going. */
function tension() {
  const g = game.value;
  if (!g) return;
  const mine = nation(g, g.player), start = mine.cities.reduce((a, c) => a + c.first, 0);
  const ramps = rivals(g, g.player).filter((r) => nation(g, r).ready).length;
  stage.sound.tension(Math.min(1, g.turn / 60 + (1 - people(mine) / start) * 0.6 + ramps * 0.12));
}

// ---- planning -------------------------------------------------------------------------------------------------
export function toggle(kind: ActionKind) {
  if (busy.value || !game.value || screen.value !== 'play') return;
  if (game.value.offers.length) { sfx('deny'); note('Answer the call first.'); return; }
  if (open.value === kind) { shut(); return; }
  // Two of the nine need no choices, so the switch itself is the order.
  if (kind === 'resources' || kind === 'media') { if (already(kind)) withdraw(kind); else commit({ kind }); return; }
  sfx('open');
  aim.value = null;
  hover.value = null;
  open.value = kind;
}
export function shut() { if (open.value) sfx('close'); open.value = null; aim.value = null; }
/** The other action planned for this turn, whichever slot it is in. */
export const others = (kind: ActionKind) => plan.value.filter((a) => a.kind !== kind);
export const already = (kind: ActionKind) => plan.value.find((a) => a.kind === kind) ?? null;
/** Put an action in the plan, in place of an earlier one of the same kind. */
export function commit(a: Action) {
  const g = game.value;
  if (!g || busy.value) return;
  const rest = plan.value;
  const at = rest.findIndex((x) => x.kind === a.kind);
  if (at < 0 && rest.length >= 2) { sfx('deny'); note('Two actions a turn. Take one out first.'); return; }
  const no = refuse(g, g.player, a, preview(g, g.player, rest.filter((x) => x.kind !== a.kind)));
  if (no) { sfx('deny'); note(no); return; }
  const next = at < 0 ? [...rest, a] : rest.map((x, i) => (i === at ? a : x));
  plan.value = keepSound(next, a);
  sfx('confirm');
  open.value = null;
  aim.value = null;
}
/** Changing one action can pull the ground from under the other. */
function keepSound(list: Action[], fresh?: Action): Action[] {
  const g = game.value!;
  let out = list;
  for (const x of [...list]) {
    if (x === fresh) continue;
    const no = refuse(g, g.player, x, preview(g, g.player, out.filter((y) => y !== x)));
    if (no) { out = out.filter((y) => y !== x); note(`Your other action was taken out. ${no}`, 'bad'); }
  }
  return out;
}
export function withdraw(kind: ActionKind) {
  if (busy.value) return;
  sfx('close');
  plan.value = keepSound(plan.value.filter((a) => a.kind !== kind));
}
/** Answer a rival who is on the line. */
export function respond(yes: boolean) {
  const g = game.value;
  if (!g || busy.value || !g.offers.length) return;
  if (yes && cannotAnswer(g, g.offers[0]!)) { sfx('deny'); return; }
  const r = answer(g, 0, yes);
  game.value = shown.value = r.game;
  for (const e of r.events) { const t = tell(r.game, e); note(t.text, t.tone); }
  sfx(r.events.some((e) => e.type === 'truce') ? 'treaty' : yes ? 'coin' : 'close');
  save('auto', r.game);
}

/** Everybody shows their cards. */
export async function confirm(force = false) {
  const g = game.value;
  if (!g || busy.value || g.offers.length || g.outcome || screen.value !== 'play' || replacing.value) return;
  if (planProblem.value) { sfx('deny'); note(planProblem.value, 'bad'); return; }
  if (plan.value.length < 2 && !force) { sfx('open'); askEnd.value = true; return; }
  askEnd.value = false;
  busy.value = true;
  open.value = null;
  aim.value = null;
  hover.value = null;
  panel.value = null;
  marks();
  sfx('turn');
  // Thinking uses up dice, so what happens next is thrown with fresh ones.
  const table = copy(g);
  const plans = { ...thinkAll(table), [g.player]: plan.value };
  const { game: next, events } = resolve(table, plans);
  // Saved before the show starts: closing the page in the middle loses nothing, and undoes nothing.
  game.value = next;
  save('auto', next);
  const mark = next;
  try { await stage.director?.play(next, events); } catch (e) { console.error(e); }
  if (game.value !== mark) return; // the player has left, or loaded something else
  shown.value = next;
  plan.value = [];
  busy.value = false;
  const v = stage.view;
  v?.sync(next);
  tension();
  if (next.outcome) {
    screen.value = 'end';
    stage.sound.score(next.outcome.winner === next.player ? 'victory' : 'defeat');
    return;
  }
  void v?.rig.goHome(1.2);
  if (next.offers.length) sfx('message');
}
export const hurry = () => { if (busy.value) stage.director?.push(); };
export const skipAll = () => { if (busy.value) { sfx('click'); stage.director?.skipAll(); } };
/** Why this city cannot be aimed at. */
export function noAim(s: Spot): string | null {
  const g = game.value!;
  if (s.who === g.player) return 'That is one of yours.';
  if (!nation(g, s.who).alive) return 'That nation has fallen.';
  if (nation(g, s.who).cities[s.city]!.pop <= 0) return 'Nobody lives there any more.';
  const t = truceLeft(g, g.player, s.who as LeaderId);
  return t > 0 ? `You have a truce with them for ${t} more turn${t === 1 ? '' : 's'}.` : null;
}
