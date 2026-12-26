import { fac } from '../core/rules';
import { aim, askEnd, choose, closePlan, goto, nextIdle, select, setMode, sfx, stage, undoLast } from '../game/controller';
import { setSetting, settings } from '../game/settings';
import { aimed, busy, confirmLaunch, keyed, mode, panel, plan, replacing, screen, sel, speech, state, tale, type PanelId } from '../game/store';
import { DOCK_KEYS } from './hud';

/** Everything can be done without a mouse. In play, keys are orders until Enter steps into a panel; in menus and windows, the arrows and Tab go from button to button. */

// ---- the camera ------------------------------------------------------------------------------------------
/** Which keys are down, and what each meant when it went down: letting go of Shift first turns a + back into an =. */
const held = new Map<string, string>();
const PAN = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'q', 'e', '+', '=', '-', '_']);
/** Held keys steer the camera, a little every frame. */
export function steer(dt: number) {
  const rig = stage.view?.rig;
  if (!rig || !held.size) return;
  const down = new Set(held.values());
  const v = 620 * dt;
  const x = Number(down.has('a') || down.has('arrowleft')) - Number(down.has('d') || down.has('arrowright'));
  const y = Number(down.has('w') || down.has('arrowup')) - Number(down.has('s') || down.has('arrowdown'));
  if (x || y) rig.drag(x * v, y * v, innerHeight);
  const r = Number(down.has('e')) - Number(down.has('q'));
  if (r) rig.rotate(r * 1.5 * dt);
  const z = Number(down.has('-') || down.has('_')) - Number(down.has('+') || down.has('='));
  if (z) rig.zoom(Math.exp(z * 1.6 * dt), null);
}

// ---- from button to button ---------------------------------------------------------------------------------
// Safari leaves buttons out when Tab is pressed unless told otherwise in its settings, so none of this is left to the browser.
const STOPS = 'button:not([disabled]), input:not([disabled]), a[href], [tabindex="0"]';
/** Where Enter leads, the most urgent first. */
const PANELS = ['.planner', '.context', '.offer', '.advisor', '.brief'];
/** The button most likely to be wanted on arrival. */
const BEST = '.planner .btn.danger.big, .context .btn.danger.big, .context .tabs .on, .context.sea .btn.gold, .offer .btn.gold, .advisor .btn.gold, .title nav button, .select .strip .on, .cases .on';
const ARROWS: Record<string, [number, number]> = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] };
const PAGES: Record<string, number> = { pageup: -0.85, pagedown: 0.85, home: -1e4, end: 1e4 };
/** The panel the keyboard is in. A button that vanishes when it is pressed must not throw the player out. */
let inside: Element | null = null;

const app = () => document.getElementById('app')!;
/** The window on top, if there is one. */
const dialog = () => [...document.querySelectorAll<HTMLElement>('[aria-modal=true]')].pop() ?? null;
/** Everything that can be pressed or asked about right now, in reading order. */
function stops(box: Element = dialog() ?? app()): HTMLElement[] {
  return [...box.querySelectorAll<HTMLElement>(STOPS)].filter((x) => x.tabIndex >= 0 && x.getClientRects().length > 0 && getComputedStyle(x).visibility === 'visible');
}
function land(x: HTMLElement) {
  x.focus({ preventScroll: true });
  x.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function into(box: Element | null): boolean {
  if (!box) return false;
  const all = stops(box);
  const x = all.find((y) => y.matches(BEST)) ?? all.find((y) => y.closest('.frame .body')) ?? all[0];
  if (x) land(x);
  return !!x;
}
function step(by: 1 | -1) {
  const all = stops();
  const at = all.indexOf(document.activeElement as HTMLElement);
  if (at < 0 && by > 0) into(dialog() ?? app());
  else if (all.length) land(all[at < 0 ? all.length - 1 : (at + by + all.length) % all.length]!);
}
/** The nearest button in a direction, as the eye would find it. */
function toward(dx: number, dy: number): boolean {
  const all = stops();
  const on = document.activeElement as HTMLElement;
  if (!all.includes(on)) return into(dialog() ?? app());
  const a = on.getBoundingClientRect();
  const apart = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, b0 - a1, a0 - b1);
  let best: HTMLElement | null = null;
  let score = Infinity;
  for (const x of all) {
    if (x === on) continue;
    const b = x.getBoundingClientRect();
    const ahead = dx > 0 ? b.left - a.right : dx < 0 ? a.left - b.right : dy > 0 ? b.top - a.bottom : a.top - b.bottom;
    if (ahead < -4) continue;
    const aside = dx ? apart(a.top, a.bottom, b.top, b.bottom) : apart(a.left, a.right, b.left, b.right);
    const drift = dx ? Math.abs(a.top + a.bottom - b.top - b.bottom) : Math.abs(a.left - b.left);
    const d = ahead + aside * 3 + drift * 0.1;
    if (d < score) { score = d; best = x; }
  }
  if (best) land(best);
  return !!best;
}
/** Where there is no button to go to, the keys scroll, so every word can be read. */
function scroll(by: number, pages = false) {
  const top = dialog() ?? app();
  const boxes = [top, ...top.querySelectorAll<HTMLElement>('*')].filter((x) => x.scrollHeight > x.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(x).overflowY));
  const box = boxes.find((x) => x !== top && x.contains(document.activeElement)) ?? boxes.sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth)[0];
  box?.scrollBy({ top: by * (pages ? box.clientHeight : 1) });
}

// ---- keys --------------------------------------------------------------------------------------------------
const toggle = (id: PanelId) => { sfx('open'); panel.value = panel.value?.id === id ? null : { id }; };
/** Take the keyboard out of whatever it is in. */
function leave(): boolean {
  const on = document.activeElement as HTMLElement | null;
  const was = !!on && on !== document.body && on.matches(':focus-visible');
  inside = null;
  on?.blur();
  return was;
}
/** Escape always undoes the most recent thing the player opened. */
function escape() {
  if (replacing.value) { sfx('close'); replacing.value = null; return; }
  if (confirmLaunch.value) { confirmLaunch.value = null; return; }
  if (tale.value) { tale.value = null; return; }
  if (state.value?.event) return;
  if (panel.value) { sfx('close'); panel.value = null; return; }
  if (screen.value === 'select' || screen.value === 'scenarios') { sfx('close'); screen.value = 'title'; return; }
  if (screen.value !== 'play') return;
  if (busy.value) { if (stage.director) stage.director.hurry = true; return; }
  if (mode.value.kind !== 'idle') { setMode({ kind: 'idle' }); return; }
  const on = document.activeElement;
  if (!on?.closest('.planner, .context') && leave()) return;
  if (plan.value) { closePlan(); return; }
  if (speech.value) { speech.value = null; return; }
  if (sel.value) { select(null); return; }
  toggle('menu');
}
function onKey(e: KeyboardEvent) {
  const k = e.key.toLowerCase();
  keyed.value = true;
  if (k === 'escape') { e.preventDefault(); escape(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
  const el = e.target as HTMLElement;
  // Space, Enter, Tab and the arrows belong to whatever control has the keyboard's attention, if any does.
  const focused = el.matches(STOPS) && el.matches(':focus-visible');
  const menus = screen.value !== 'play' || !!dialog();
  const back = e.shiftKey ? -1 : 1;
  if (!menus && mode.value.kind !== 'idle') {
    if (k === 'tab') { e.preventDefault(); if (!e.repeat) aim(back); return; }
    if (k === 'enter' ? aimed.value || !focused : k === ' ' && aimed.value) { e.preventDefault(); if (!e.repeat) choose(); return; }
  } else if (menus || focused || inside?.isConnected) {
    const lost = !menus && !focused;
    const arrow = ARROWS[k];
    if (k === 'tab' || (arrow && !(arrow[0] && el instanceof HTMLInputElement))) {
      e.preventDefault();
      if (lost) into(inside);
      else if (!arrow) step(back);
      else if (!toward(...arrow)) scroll(arrow[1] * 70);
      return;
    }
    const page = PAGES[k];
    if (page) { e.preventDefault(); scroll(page, true); return; }
  }
  // Holding a key down means one thing once. Only steering the camera goes on for as long as it is held.
  if (e.repeat && !PAN.has(k)) { if (k === ' ' || k === 'enter') e.preventDefault(); return; }
  if (k === 'm') { setSetting('muted', !settings.value.muted); return; }
  if (screen.value !== 'play' || replacing.value) return;
  if (tale.value || state.value?.event || confirmLaunch.value) return;
  const dept = DOCK_KEYS[k];
  if (dept) { toggle(dept); return; }
  if (k === 'l') { toggle('chronicle'); return; }
  if (k === 'h') { toggle('codex'); return; }
  if (panel.value) return;
  if (PAN.has(k)) { held.set(e.code, k); e.preventDefault(); return; }
  if (busy.value) { if (k === ' ') { e.preventDefault(); askEnd(); } return; }
  switch (k) {
    case ' ': if (!focused) { e.preventDefault(); askEnd(); } break;
    case 'enter': if (!focused) { e.preventDefault(); PANELS.some((q) => into(document.querySelector(q))); } break;
    case 'tab': e.preventDefault(); nextIdle(back); break;
    case 'n': leave(); nextIdle(back); break;
    case 'f': goto(fac(state.value!, state.value!.player).capital); break;
    case 'z': undoLast(); break;
  }
}
/** Start listening. Returns the way to stop. */
export function listen(): () => void {
  const off = new AbortController();
  const o = { signal: off.signal };
  // A Mac says nothing about keys let go while Command is down, so releasing it lets go of everything.
  addEventListener('keydown', onKey, o);
  addEventListener('keyup', (e) => { if (e.key === 'Meta') held.clear(); else held.delete(e.code); }, o);
  addEventListener('blur', () => held.clear(), o);
  addEventListener('pointerdown', () => { keyed.value = false; inside = null; }, { ...o, capture: true });
  addEventListener('focusin', (e) => { const x = e.target as Element; inside = x.matches(':focus-visible') ? x.closest(PANELS.join()) : null; }, o);
  // While a target is being chosen the keyboard belongs to the map, and a battle plan opened from the keyboard starts on its Attack button.
  const a = mode.subscribe((m) => { if (m.kind !== 'idle') leave(); });
  let planning = false;
  const b = plan.subscribe((p) => { if (p && !planning && keyed.value) requestAnimationFrame(() => into(document.querySelector('.planner'))); planning = !!p; });
  return () => { off.abort(); a(); b(); };
}
