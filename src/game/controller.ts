import { batch } from '@preact/signals';
import { Color } from 'three';
import { think } from '../ai/think';
import { silence, type Sound } from '../audio/api';
import { FACTIONS, type FactionId } from '../content/factions';
import type { LandUnit, SeaUnit } from '../content/units';
import { check, readyShips } from '../core/check';
import { availableFor } from '../core/combat';
import { apply } from '../core/engine';
import { REGION_IDS, SEA_IDS, isSea, within } from '../core/map';
import { airFor, airRange, atWar, connected, count, defcon, enemies, fac, ground, hostile, readyOf, regionsOf, sailRange, seaOpen, seaSteps, sourcesFor, targetsFrom } from '../core/rules';
import { newGame, type NewGame } from '../core/setup';
import type { AttackPlan, Command, GameEvent, GameState } from '../core/types';
import type { Arrow } from '../render/fx';
import type { TargetKind } from '../render/globe';
import { FACTION_COLOR, type Pick, type WorldView } from '../render/view';
import { Director } from './director';
import { atRisk, loadSave, save, type Slot } from './saves';
import { media, PHONE, settings, SIDEWAYS } from './settings';
import { acting, aimed, asked, banner, briefing, busy, canUndo, closeAll, confirmLaunch, dark, game, hover, mode, panel, plan, refresh, replacing, later, screen, sel, speech, state, tab, tale, toast, toasts, type Brief, type Mode, type Tab } from './store';

/** The things that live outside the interface: the globe, the speakers, and whoever is directing them. */
export const stage: { view: WorldView | null; sound: Sound; director: Director | null } = { view: null, sound: silence, director: null };
export const sfx = (...a: Parameters<Sound['play']>) => stage.sound.play(...a);

const undo: string[] = [];
const UNDOABLE = new Set<Command['type']>(['recruit', 'launchShip', 'build', 'move', 'sail', 'research', 'market', 'arm']);
let mark: GameState['log'][number] | null = null;
let run = 0;

export const player = (): FactionId => state.value!.player;
export const why = (c: Command): string | null => (state.value ? check(state.value, state.value.player, c) : 'No game');
export function sync() {
  const s = state.value;
  if (!s || !stage.view) return;
  stage.view.sync(s, s.player);
  refresh();
}
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

let warned = false;
/** Keep the automatic save up to date, and say so once if the browser will not hold it. */
function keep(s: GameState) {
  if (save('auto', s) || warned) return;
  warned = true;
  toast('This browser is not keeping saves. Your game will be lost when this page closes', 'warning', 'bad');
}
/** Called when the page may be about to vanish: whatever has been ordered so far this turn is worth keeping. */
export function stow() {
  const s = state.value;
  if (s && screen.value === 'play' && !busy.value && !s.outcome && s.active === s.player) keep(s);
}

// ---- starting and stopping -------------------------------------------------------------------------
/** Every game writes to the one automatic save, so nobody loses a campaign in progress without being asked. */
function guard(verb: 'start' | 'load', go: () => void, next?: GameState) {
  stow();
  const info = atRisk(next);
  if (info) { sfx('open'); replacing.value = { info, verb, go }; } else go();
}
export function begin(o: NewGame, prepare?: (s: GameState) => void) {
  guard('start', () => {
    const s = newGame(o);
    prepare?.(s);
    enter(s, true);
  });
}
export function resume(slot: Slot): boolean {
  const s = loadSave(slot);
  if (!s) { toast('That save is damaged and cannot be opened', 'warning', 'bad'); sfx('deny'); return false; }
  if (slot === 'auto') enter(s, false);
  else guard('load', () => enter(s, false), s);
  return true;
}
/** Stop and clear away everything that belongs to the game on screen: the scene being played, the marks on the map, the news. */
function leave() {
  run++;
  undo.length = 0;
  asked.value = 0;
  const v = stage.view;
  if (!v) return;
  if (stage.director) stage.director.dismissed = true;
  stage.director = new Director(v, stage.sound);
  v.fx.clear();
  v.figures.clearMovers();
  v.globe.clearScars();
  v.setTargets(new Map());
  v.setSelection(null);
  v.setArrows([]);
  v.setNaval(false);
  v.showHomes(null);
}
function enter(s: GameState, fresh: boolean) {
  leave();
  mark = s.log[s.log.length - 1] ?? null;
  batch(() => {
    closeAll();
    canUndo.value = false;
    busy.value = false;
    acting.value = null;
    speech.value = null;
    tale.value = null;
    later.value = [];
    banner.value = null;
    briefing.value = [];
    toasts.value = [];
    hover.value = null;
    game.value = { s };
    screen.value = s.outcome ? 'end' : 'play';
  });
  const v = stage.view;
  if (v) {
    stage.director!.player = s.player;
    v.setMood('play');
    v.interactive = true;
    v.rig.idleSpin = 0;
    v.setDanger(defcon(s) <= 1 ? 1 : defcon(s) === 2 ? 0.6 : 0);
    v.sync(s, s.player);
    void v.rig.flyTo({ at: v.latLon(fac(s, s.player).capital), dist: media(PHONE).matches ? 1.5 : 1.02 }, fresh ? 3.2 : 1.6);
  }
  stage.sound.score('game');
  stage.sound.tension(s.tension / 100);
  if (fresh) keep(s);
}
export function toTitle() {
  stow();
  leave();
  batch(() => { closeAll(); game.value = null; busy.value = false; acting.value = null; speech.value = null; tale.value = null; banner.value = null; briefing.value = []; toasts.value = []; hover.value = null; screen.value = 'title'; });
  const v = stage.view;
  if (v) { v.interactive = false; v.setMood('title'); v.setDanger(0); }
  stage.sound.score('title');
}

// ---- giving orders -----------------------------------------------------------------------------------
export async function dispatch(c: Command): Promise<boolean> {
  const s = state.value;
  if (!s || busy.value) return false;
  const no = check(s, s.player, c);
  if (no) { toast(no, 'warning', 'bad'); sfx('deny'); return false; }
  if (UNDOABLE.has(c.type)) { undo.push(JSON.stringify(s)); if (undo.length > 30) undo.shift(); } else undo.length = 0;
  canUndo.value = undo.length > 0;
  const mine = run;
  asked.value = 0;
  const events = apply(s, c);
  const slow = !['recruit', 'build', 'launchShip', 'research', 'market', 'arm', 'gift', 'charm', 'denounce', 'respond', 'vote', 'propose', 'cancel', 'declare', 'choose'].includes(c.type);
  if (slow) busy.value = true;
  if (stage.director) stage.director.hurry = false; // hurrying one battle along is not a wish to miss the next
  refresh();
  stage.view?.setArrows([]);
  await show(events, s, s.player);
  if (mine !== run) return false;
  if (slow) busy.value = false;
  sync();
  target();
  stage.sound.tension(s.tension / 100);
  if (s.outcome) await finish(s);
  return true;
}
async function show(events: GameEvent[], s: GameState, by: FactionId) {
  if (stage.director) await stage.director.play(events, s, by, sync);
}
export function undoLast() {
  const last = undo.pop();
  if (!last || busy.value) return;
  closePlan(); // it was drawn up for the army as it is now
  mode.value = { kind: 'idle' };
  game.value = { s: JSON.parse(last) as GameState };
  canUndo.value = undo.length > 0;
  sfx('close');
  sync();
  target();
}

/** What is still worth doing this turn. The End Turn button asks before throwing it away. */
export function loose(s: GameState): string[] {
  const F = fac(s, s.player);
  const out: string[] = [];
  if (!F.research && F.techs.length < 30) out.push('No research is under way');
  if (s.inbox.length) out.push(`${s.inbox.length} offer${s.inbox.length === 1 ? '' : 's'} unanswered`);
  if (s.council) out.push('You have not voted in the Council');
  return out;
}

/** End Turn, from the button or the keyboard. The first press points out what is still open; the second means it. */
export function askEnd() {
  const s = state.value;
  if (!s || s.outcome) return;
  if (busy.value) { if (acting.value && stage.director) stage.director.hurry = true; return; }
  if (loose(s).length && asked.value !== s.turn) { asked.value = s.turn; sfx('deny'); return; }
  void endTurn();
}
export async function endTurn() {
  const s = state.value;
  if (!s || busy.value || s.outcome) return;
  if (s.event) { sfx('deny'); return; }
  const mine = run;
  const dir = stage.director;
  stow(); // closing the page while the others move brings back this moment, orders and all
  undo.length = 0;
  mark = s.log[s.log.length - 1] ?? null;
  batch(() => { busy.value = true; canUndo.value = false; mode.value = { kind: 'idle' }; plan.value = null; panel.value = null; briefing.value = []; speech.value = null; tale.value = null; later.value = []; });
  stage.view?.setTargets(new Map());
  stage.view?.setArrows([]);
  if (dir) dir.hurry = false;
  sfx('end');
  await show(apply(s, { type: 'pass' }), s, s.active);
  if (mine !== run) return;
  sync();
  while (!s.outcome && !fac(s, s.active).human) {
    const f = s.active;
    acting.value = f;
    for (const c of think(s, f)) {
      const events = apply(s, c);
      if (events.length) { await show(events, s, f); if (mine !== run) return; }
      if (['attack', 'annex', 'build', 'recruit', 'move', 'airstrike', 'engage'].includes(c.type)) stage.view?.sync(s, s.player);
      if (s.outcome) break;
    }
    refresh();
    await breathe();
    if (mine !== run) return;
    if (!s.outcome) await show(apply(s, { type: 'pass' }), s, s.active);
    if (mine !== run) return;
    sync();
  }
  batch(() => { acting.value = null; busy.value = false; });
  if (dir) dir.hurry = false;
  stage.sound.tension(s.tension / 100);
  if (s.outcome) return finish(s);
  briefing.value = brief(s);
  sync();
  target();
  keep(s);
  sfx('turn');
  if (s.council) panel.value = { id: 'council' };
}

/** What changed while others were moving, told from the player's chair. */
function brief(s: GameState): Brief[] {
  const from = mark ? s.log.lastIndexOf(mark) + 1 : 0;
  const me = FACTIONS[s.player].short;
  const icon = { good: 'check', bad: 'warning', war: 'attack', alert: 'eye', neutral: 'news' } as const;
  const rank = { bad: 0, alert: 1, war: 2, good: 3, neutral: 4 };
  return s.log.slice(from)
    .filter((x) => x.tone === 'bad' || x.tone === 'alert' || x.tone === 'good' || (x.tone === 'war' && x.text.includes(me)))
    .map((x) => ({ icon: icon[x.tone], text: x.text, tone: x.tone, ...(x.at ? { at: x.at } : {}) }))
    .sort((a, b) => rank[a.tone] - rank[b.tone])
    .slice(0, 9);
}

async function finish(s: GameState) {
  const mine = run;
  keep(s);
  const v = stage.view;
  const won = s.outcome!.winner === s.player;
  batch(() => { busy.value = true; mode.value = { kind: 'idle' }; plan.value = null; panel.value = null; });
  stage.sound.score(won ? 'victory' : 'defeat');
  if (v) { v.setDanger(0); v.setTargets(new Map()); v.setMood('end'); v.setSelection(null); void v.rig.flyTo({ at: [18, v.rig.lon], dist: 2.7 }, 3); }
  await new Promise((r) => setTimeout(r, 2400));
  if (mine !== run) return; // they have already gone somewhere else
  batch(() => { busy.value = false; banner.value = null; speech.value = null; toasts.value = []; screen.value = 'end'; });
}

// ---- pointing at things --------------------------------------------------------------------------------
export function setMode(m: Mode) {
  mode.value = m;
  if (m.kind !== 'idle') plan.value = null;
  stage.view?.setArrows([]);
  target();
  // Nobody can choose a place they cannot see. A phone shows so little that it turns to the nearest few of them.
  const v = stage.view;
  const few = marked.slice(0, 5);
  if (!v || !few.length) return;
  const phone = media(PHONE).matches;
  if (phone && 'from' in m ? !few.every((id) => v.sees(id)) : !marked.some((id) => v.sees(id))) void v.frameAll(few, phone ? 0.5 : 0.6);
}
export function select(p: Pick | null, fly = false) {
  sel.value = p;
  mode.value = { kind: 'idle' };
  plan.value = null;
  stage.view?.setSelection(p);
  stage.view?.setArrows([]);
  if (fly && p) void stage.view?.focus((p.region ?? p.sea)!);
  target();
}
export const goto = (id: string) => select(isSea(id) ? { sea: id } : { region: id }, true);
/** Open one of your regions on a given page, with whatever it could act on in view as well. */
export function openRegion(from: string, page: Tab, others: string[] = []) {
  tab.value = page;
  select({ region: from });
  // The share of the screen's height left free by the panels.
  void stage.view?.frameAll([from, ...others], media(PHONE).matches ? 0.3 : media(SIDEWAYS).matches ? 0.5 : 0.6);
}

/** What can be chosen while an order needs a place, nearest first. */
let marked: string[] = [];
/** Mark every place that the current mode or selection could act on. */
export function target() {
  const s = state.value;
  const v = stage.view;
  if (!s || !v) return;
  const me = s.player;
  const m = mode.value;
  const t = new Map<string, TargetKind>();
  if (busy.value && m.kind === 'idle') { v.setTargets(t); return; }
  switch (m.kind) {
    case 'move': for (const id of connected(s, me, m.from)) if (id !== m.from && s.regions[id]!.owner === me) t.set(id, 'move'); break;
    case 'sail':
      for (const id of sailRange(s, me, m.from)) if (seaOpen(s, me, id)) t.set(id, 'move');
      for (const id of [m.from, ...seaSteps(s, me, m.from)]) if (foesAt(s, id).length) t.set(id, 'attack');
      break;
    case 'strike': for (const id of within((m.from.region ?? m.from.sea)!, m.from.region ? airRange(s, me) : fac(s, me).techs.includes('stealth') ? 2 : 1)) if (!isSea(id) && s.regions[id]!.owner !== me && hostile(s, me, id)) t.set(id, 'attack'); break;
    case 'missile': case 'lance': for (const id of REGION_IDS) if (s.regions[id]!.owner !== me && hostile(s, me, id)) t.set(id, 'special'); break;
    case 'covert': for (const id of regionsOf(s, m.target)) if (!why({ type: 'covert', op: m.op, target: m.target, region: id })) t.set(id, 'special'); break;
    case 'idle': {
      const id = sel.value?.region;
      if (id && s.regions[id]!.owner === me && !plan.value) {
        const q = readyOf(s.regions[id]!);
        if (ground(q) > 0) for (const x of targetsFrom(s, me, id)) t.set(x, 'attack');
      }
      const sea = sel.value?.sea;
      if (sea && count(readyShips(s, me, sea))) for (const x of [sea, ...seaSteps(s, me, sea)]) if (foesAt(s, x).length) t.set(x, 'attack');
      break;
    }
  }
  if (plan.value) t.set(plan.value.target, 'attack');
  v.setTargets(t);
  const near = v.dir('from' in m ? (typeof m.from === 'string' ? m.from : (m.from.region ?? m.from.sea)!) : fac(s, me).capital);
  marked = m.kind === 'idle' ? [] : [...t.keys()].sort((a, b) => v.dir(b).dot(near) - v.dir(a).dot(near));
  if (aimed.value && !marked.includes(aimed.value)) { aimed.value = null; hover.value = null; v.point(null); }
  v.setNaval(m.kind === 'sail' || !!sel.value?.sea);
}
export const foesAt = (s: GameState, sea: string) => enemies(s, s.player).filter((f) => count(s.seas[sea]!.fleets[f]?.ships ?? {}) > 0);
/** Everybody in a region who can march, down to the last of them. */
const everyone = (s: GameState, region: string) => { const q = readyOf(s.regions[region]!); return { region, units: { infantry: q.infantry, armor: q.armor, titan: q.titan } }; };

/** An attack with everyone these regions can spare. Where nobody can be, the last ones go, and the planner says what that leaves behind. */
export function draft(s: GameState, to: string, use: string[]): AttackPlan {
  const p = availableFor(s, s.player, to, use, airFor(s, s.player, to));
  return p.from.length ? p : { ...p, from: use.map((id) => everyone(s, id)) };
}
/** Open the battle planner with everything that can reach the target already assigned. */
export function openAttack(target_: string, from?: string) {
  const s = state.value;
  if (!s || busy.value) return;
  const o = s.regions[target_]!.owner;
  if (o === s.player) return;
  if (o && !atWar(s, s.player, o)) { panel.value = { id: 'diplomacy', faction: o }; toast(`You are not at war with ${FACTIONS[o].short}`, 'warning', 'alert'); sfx('deny'); return; }
  const sources = sourcesFor(s, s.player, target_).map((x) => x.id).filter((id) => ground(readyOf(s.regions[id]!)) > 0);
  if (!sources.length) { toast('No army of yours can reach that this turn', 'warning', 'bad'); sfx('deny'); return; }
  const use = from && sources.includes(from) ? [from] : sources;
  batch(() => {
    mode.value = { kind: 'idle' };
    sel.value = { region: target_ };
    plan.value = draft(s, target_, use);
  });
  stage.view?.setSelection({ region: target_ });
  sfx('open');
  arrows();
  target();
  void stage.view?.focus(target_, { seconds: 0.8 });
}
/** Draw the plan on the map. */
export function arrows() {
  const p = plan.value;
  const v = stage.view;
  if (!v) return;
  if (!p) { v.setArrows([]); return; }
  const c = FACTION_COLOR[state.value!.player];
  const to = v.dir(p.target);
  const list: Arrow[] = p.from.filter((x) => ground(x.units) > 0).map((x) => ({ from: v.dir(x.region), to, color: c, width: 0.008 + Math.min(0.016, ground(x.units) * 0.0011) }));
  for (const a of p.air) if (a.n) list.push({ from: v.dir(a.region), to, color: c.clone().lerp(new Color(1, 1, 1), 0.45), width: 0.006, hop: 0.03 });
  v.setArrows(list);
}
export const closePlan = () => { plan.value = null; arrows(); target(); };

/** A click on the map means different things depending on what is in hand. */
export function clickMap(p: Pick | null) {
  const s = state.value;
  if (!s || screen.value !== 'play') return;
  if (busy.value) { if (stage.director && s.active !== s.player) stage.director.hurry = true; return; }
  const m = mode.value;
  const id = p?.region ?? p?.sea;
  if (m.kind === 'idle') {
    if (plan.value && p?.region) {
      // With the planner open, clicking one of our regions adds or removes it from the attack.
      if (s.regions[p.region]!.owner === s.player && toggleSource(p.region)) return;
    }
    if (p?.region && sel.value?.region && s.regions[sel.value.region]!.owner === s.player && s.regions[p.region]!.owner !== s.player && ground(readyOf(s.regions[sel.value.region]!)) > 0 && targetsFrom(s, s.player, sel.value.region).includes(p.region)) { openAttack(p.region, sel.value.region); return; }
    sfx('click');
    select(p);
    return;
  }
  if (!id) { setMode({ kind: 'idle' }); return; }
  switch (m.kind) {
    case 'move': if (p?.region && p.region !== m.from) void dispatch({ type: 'move', from: m.from, to: p.region, units: m.units }).then((ok) => { if (ok) select({ region: p.region! }); }); break;
    case 'sail': {
      if (!p?.sea) { toast('Choose a sea', 'warning', 'bad'); break; }
      const foe = foesAt(s, p.sea)[0];
      if (foe) void dispatch({ type: 'engage', sea: p.sea, from: m.from, enemy: foe, ships: m.ships }).then((ok) => { if (ok) select({ sea: p.sea! }); });
      else if (p.sea !== m.from) void dispatch({ type: 'sail', from: m.from, to: p.sea, ships: m.ships }).then((ok) => { if (ok) select({ sea: p.sea! }); });
      break;
    }
    case 'strike': if (p?.region) void dispatch({ type: 'airstrike', from: m.from, target: p.region, n: m.n, focus: m.focus }).then((ok) => { if (ok) setMode({ kind: 'idle' }); }); break;
    case 'missile': {
      if (!p?.region) break;
      const no = why({ type: 'launch', missile: m.missile, target: p.region });
      if (no) { toast(no, 'warning', 'bad'); sfx('deny'); } else { sfx('open'); confirmLaunch.value = { missile: m.missile, target: p.region }; }
      break;
    }
    case 'lance': if (p?.region) void dispatch({ type: 'lance', target: p.region }).then((ok) => { if (ok) setMode({ kind: 'idle' }); }); break;
    case 'covert': if (p?.region) void dispatch({ type: 'covert', op: m.op, target: m.target, region: p.region }).then((ok) => { if (ok) setMode({ kind: 'idle' }); }); break;
  }
}
const asPick = (id: string): Pick => (isSea(id) ? { sea: id } : { region: id });
/** Choosing a place without a mouse: go through everything that is marked, and look at each. */
export function aim(by: 1 | -1) {
  const v = stage.view;
  if (!v) return;
  if (!marked.length) { sfx('deny'); toast('Nothing in reach', 'warning', 'bad'); return; }
  const at = marked.indexOf(aimed.value ?? '');
  const id = marked[at < 0 ? (by > 0 ? 0 : marked.length - 1) : (at + by + marked.length) % marked.length]!;
  sfx('tick');
  aimed.value = id;
  hover.value = null;
  v.point(id);
  void v.focus(id, { seconds: 0.5 }).then(() => { if (aimed.value === id) hover.value = { pick: asPick(id), ...v.screen(id) }; });
}
/** Take the place the keyboard is pointing at, exactly as a click on it would. */
export const choose = () => { if (aimed.value) clickMap(asPick(aimed.value)); else aim(1); };
/** Right-click is the quick order: march to friends, attack enemies, sail to seas. */
export function orderMap(p: Pick | null) {
  const s = state.value;
  if (!s || busy.value || screen.value !== 'play') return;
  if (mode.value.kind !== 'idle' || plan.value) { mode.value = { kind: 'idle' }; closePlan(); return; }
  const from = sel.value;
  if (!p || !from) return;
  if (from.region && p.region && s.regions[from.region]!.owner === s.player) {
    if (s.regions[p.region]!.owner === s.player) {
      if (p.region === from.region) return;
      const units = spareUnits(s, from.region);
      if (count(units)) void dispatch({ type: 'move', from: from.region, to: p.region, units }).then((ok) => { if (ok) select({ region: p.region! }); });
      else { sfx('deny'); toast('Nobody there is free to move', 'warning', 'bad'); }
    } else openAttack(p.region, from.region);
  } else if (from.sea && p.sea && p.sea !== from.sea) {
    const ships = readyShips(s, s.player, from.sea);
    const foe = foesAt(s, p.sea)[0];
    if (foe) void dispatch({ type: 'engage', sea: p.sea, from: from.sea, enemy: foe }).then((ok) => { if (ok) select({ sea: p.sea! }); });
    else void dispatch({ type: 'sail', from: from.sea, to: p.sea, ships }).then((ok) => { if (ok) select({ sea: p.sea! }); });
  }
}
export function toggleSource(id: string): boolean {
  const s = state.value!;
  const p = plan.value;
  if (!p || !sourcesFor(s, s.player, p.target).some((x) => x.id === id)) return false;
  const on = p.from.some((x) => x.region === id && ground(x.units) > 0);
  const add = availableFor(s, s.player, p.target, [id], []).from[0] ?? everyone(s, id);
  if (!on && !ground(add.units)) return false;
  plan.value = { ...p, from: on ? p.from.filter((x) => x.region !== id) : [...p.from.filter((x) => x.region !== id), add] };
  sfx('tick');
  arrows();
  return true;
}
/** Everyone who has not acted, leaving one unit behind so the region is never empty. */
export function spareUnits(s: GameState, id: string): Partial<Record<LandUnit, number>> {
  const r = s.regions[id]!;
  const q = readyOf(r);
  const left = ground(r.army) - ground(q);
  if (left < 1) { if (q.infantry) q.infantry--; else if (q.armor) q.armor--; else if (q.titan) q.titan--; }
  return q;
}
export const allShips = (s: GameState, sea: string): Partial<Record<SeaUnit, number>> => readyShips(s, s.player, sea);

/** The next place with something left to do, going on from the last one even if that has been dealt with. */
let visited = '';
export function nextIdle(by: 1 | -1 = 1) {
  const s = state.value;
  if (!s) return;
  const me = s.player;
  const list = [
    ...regionsOf(s, me).filter((id) => ground(readyOf(s.regions[id]!)) > 1 && targetsFrom(s, me, id).length > 0),
    ...SEA_IDS.filter((x) => count(readyShips(s, me, x)) > 0),
  ];
  if (!list.length) { toast('Everyone has their orders', 'check', 'good'); return; }
  const order = [...REGION_IDS, ...SEA_IDS].filter((id) => list.includes(id));
  const here = sel.value?.region ?? sel.value?.sea ?? '';
  const rank = (id: string) => (isSea(id) ? 1000 + SEA_IDS.indexOf(id) : REGION_IDS.indexOf(id));
  const from = rank(list.includes(here) ? here : visited);
  visited = (by > 0 ? order.find((id) => rank(id) > from) : order.findLast((id) => rank(id) < from)) ?? order.at(by > 0 ? 0 : -1)!;
  goto(visited);
  sfx('click');
}

export function attach(v: WorldView, sound: Sound) {
  stage.view = v;
  stage.sound = sound;
  stage.director = new Director(v, sound);
  v.rig.reduceMotion = settings.value.calm;
  settings.subscribe((x) => {
    v.rig.reduceMotion = x.calm;
    v.print = x.scale;
    if (v.marks !== x.marks) { v.marks = x.marks; if (state.value) v.sync(state.value, state.value.player); }
  });
  let blackout = 0;
  v.on = {
    select: (p) => clickMap(p),
    context: (p) => orderMap(p),
    hover: (p, x, y) => { hover.value = p && screen.value === 'play' ? { pick: p, x, y } : null; },
    activity: () => { if (speech.value && !busy.value) speech.value = null; },
    dark: (gone) => {
      clearTimeout(blackout);
      if (gone) { stow(); blackout = window.setTimeout(() => { dark.value = true; }, 5000); } else dark.value = false;
    },
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') stow(); });
  addEventListener('pagehide', stow);
}
