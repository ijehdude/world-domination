import { confirm, hurry, shut, skipAll, stage, toggle } from '../game/controller';
import { setSetting, settings } from '../game/settings';
import { askEnd, busy, game, open, panel, replacing, screen } from '../game/store';
import { sfx } from '../game/controller';
import { ACTIONS } from '../core/rules';

/** Everything can be done without a mouse. In play, 1 to 9 open the departments; the arrows and Tab go from button to button. */

// ---- the camera ------------------------------------------------------------------------------------------
const held = new Map<string, string>();
const PAN = new Set(['w', 'a', 's', 'd', 'q', 'e', '+', '=', '-', '_']);
/** Held keys steer the camera, a little every frame. */
export function steer(dt: number) {
  const rig = stage.view?.rig;
  if (!rig || !held.size) return;
  const down = new Set(held.values());
  const v = 620 * dt;
  const x = Number(down.has('a')) - Number(down.has('d')), y = Number(down.has('w')) - Number(down.has('s'));
  if (x || y) rig.drag(x * v, y * v, innerHeight);
  const r = Number(down.has('e')) - Number(down.has('q'));
  if (r) rig.turn(r * 0.9 * dt);
  const z = Number(down.has('-') || down.has('_')) - Number(down.has('+') || down.has('='));
  if (z) rig.zoom(Math.exp(z * 1.6 * dt), null);
}

// ---- from button to button ---------------------------------------------------------------------------------
// Safari leaves buttons out when Tab is pressed unless told otherwise in its settings, so none of this is left to the browser.
const STOPS = 'button:not([disabled]), input:not([disabled]), a[href], [tabindex="0"]';
/** Where Enter leads, the most urgent first. */
const PANELS = ['.call', '.drawer', '.actions'];
/** The button most likely to be wanted on arrival. */
const BEST = '.drawer .btn.go, .call .btn.go, .title nav button, .frame .btn.go';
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
/** Escape always undoes the most recent thing the player opened. */
function escape() {
  if (replacing.value) { sfx('close'); replacing.value = null; return; }
  if (askEnd.value) { sfx('close'); askEnd.value = false; return; }
  if (panel.value) { sfx('close'); panel.value = null; return; }
  if (screen.value === 'setup') { sfx('close'); screen.value = 'title'; return; }
  if (screen.value !== 'play') return;
  if (busy.value) { skipAll(); return; }
  if (open.value) { shut(); return; }
  const on = document.activeElement as HTMLElement | null;
  if (on && on !== document.body && on.matches(':focus-visible')) { inside = null; on.blur(); return; }
  sfx('open');
  panel.value = { id: 'menu' };
}
function onKey(e: KeyboardEvent) {
  const k = e.key.toLowerCase();
  if (k === 'escape') { e.preventDefault(); if (!e.repeat) escape(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
  const el = e.target as HTMLElement;
  const focused = el.matches(STOPS) && el.matches(':focus-visible');
  const arrow = ARROWS[k];
  if (k === 'tab' || (arrow && !(arrow[0] && el instanceof HTMLInputElement))) {
    e.preventDefault();
    if (!focused && inside?.isConnected && !dialog()) into(inside);
    else if (!focused && screen.value === 'play' && !dialog()) { if (!PANELS.some((q) => into(document.querySelector(q)))) into(app()); }
    else if (!arrow) step(e.shiftKey ? -1 : 1);
    else if (!toward(...arrow)) scroll(arrow[1] * 70);
    return;
  }
  const page = PAGES[k];
  if (page) { e.preventDefault(); scroll(page, true); return; }
  // Holding a key down means one thing once. Only steering the camera goes on for as long as it is held.
  if (e.repeat && !PAN.has(k)) { if (k === ' ' || k === 'enter') e.preventDefault(); return; }
  if (k === 'm') { setSetting('muted', !settings.value.muted); return; }
  if (screen.value !== 'play' || replacing.value || askEnd.value) return;
  if (busy.value) { if (k === ' ' || k === 'enter') { e.preventDefault(); hurry(); } return; }
  if (k === 'h') { sfx('open'); panel.value = panel.value?.id === 'help' ? null : { id: 'help' }; return; }
  if (k === 'l') { sfx('open'); panel.value = panel.value?.id === 'log' ? null : { id: 'log' }; return; }
  if (panel.value || game.value?.offers.length) return;
  const n = Number(k);
  if (n >= 1 && n <= 9) { toggle(ACTIONS[n - 1]!); requestAnimationFrame(() => requestAnimationFrame(() => into(document.querySelector('.drawer')))); return; }
  if (PAN.has(k)) { held.set(e.code, k); e.preventDefault(); return; }
  if (k === '0') { void stage.view?.rig.goHome(); return; }
  if ((k === ' ' || k === 'enter') && !focused && !open.value) { e.preventDefault(); void confirm(); }
}
/** Start listening. Returns the way to stop. */
export function listen(): () => void {
  const off = new AbortController();
  const o = { signal: off.signal };
  addEventListener('keydown', onKey, o);
  // A Mac says nothing about keys let go while Command is down, so releasing it lets go of everything.
  addEventListener('keyup', (e) => { if (e.key === 'Meta') held.clear(); else held.delete(e.code); }, o);
  addEventListener('blur', () => held.clear(), o);
  addEventListener('pointerdown', () => { inside = null; }, { ...o, capture: true });
  addEventListener('focusin', (e) => { const x = e.target as Element; inside = x.matches(':focus-visible') ? x.closest(PANELS.join()) : null; }, o);
  return () => off.abort();
}
