import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ICONS, type IconName } from '../content/icons';
import { FACTIONS, type FactionId } from '../content/factions';
import type { Line } from '../core/rules';
import { sfx } from '../game/controller';
import { media, settings, touch } from '../game/settings';

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');
export const signed = (n: number, digits = 0) => `${n > 0 ? '+' : n < 0 ? '\u2212' : ''}${Math.abs(n).toFixed(digits)}`;
export const percent = (n: number) => `${Math.round(n * 100)}%`;
/** How long a treaty has to run, given the turns left on it. */
export const lasts = (n: number) => (n <= 0 ? 'ends this turn' : `${n} turn${n === 1 ? '' : 's'} left`);
export const colorOf = (f: FactionId | null) => (f ? FACTIONS[f].color : '#8a929d');

export function Icon({ name, size, class: cls }: { name: IconName; size?: number; class?: string }) {
  return <svg class={cx('icon', cls)} viewBox="0 0 24 24" aria-hidden="true" style={size ? { width: `${size / 16}rem`, height: `${size / 16}rem` } : undefined}><path d={ICONS[name]} fill="currentColor" fill-rule="evenodd" /></svg>;
}

// ---- tooltips -----------------------------------------------------------------------------------
type Side = 'top' | 'bottom' | 'left' | 'right';
const tipped = signal<{ body: ComponentChildren; at: DOMRect; side: Side } | null>(null);
export const hideTip = () => { tipped.value = null; };
/** On a touch screen the note stays up after the finger leaves, so the next touch puts it away. */
addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') hideTip(); }, true);
/** Wraps anything with an explanation. Point at it, or on a touch screen tap it. Buttons already do something when tapped, so those are held. */
export function Tip({ tip, side = 'top', children, class: cls, block }: { tip: ComponentChildren; side?: Side; children: ComponentChildren; class?: string; block?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const open = useRef(false);
  const timer = useRef(0);
  const reading = useRef(false);
  const show = () => { if (tip && ref.current) { open.current = true; tipped.value = { body: tip, at: (ref.current.firstElementChild ?? ref.current).getBoundingClientRect(), side }; } };
  const hide = () => { open.current = false; hideTip(); };
  const lift = () => clearTimeout(timer.current);
  useEffect(() => () => { lift(); if (open.current) hideTip(); }, []);
  useEffect(() => { if (open.current && tipped.value) show(); }, [tip]);
  return (
    <span
      ref={ref} class={cx('tip', block && 'block', cls)}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') show(); }}
      onPointerLeave={(e) => { lift(); if (e.pointerType === 'mouse') hide(); }}
      onPointerDown={(e) => { reading.current = false; lift(); if (e.pointerType !== 'mouse') timer.current = window.setTimeout(() => { reading.current = true; show(); }, 420); }}
      onPointerUp={lift} onPointerCancel={lift}
      onContextMenu={(e) => { if (reading.current) e.preventDefault(); }}
      onClickCapture={(e) => { if (reading.current) { reading.current = false; e.preventDefault(); e.stopPropagation(); } }}
      onClick={(e) => { if (touch() && !(e.target as Element).closest('button:not([aria-disabled=true])')) show(); }}
      onFocusCapture={(e) => { if ((e.target as Element).matches(':focus-visible')) show(); }} onBlurCapture={hide}
    >
      {children}
    </span>
  );
}
export function TipLayer() {
  const t = tipped.value;
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !t) return;
    const r = el.getBoundingClientRect();
    const gap = 10;
    let { side } = t;
    if (side === 'top' && t.at.top - r.height - gap < 6) side = 'bottom';
    if (side === 'bottom' && t.at.bottom + r.height + gap > innerHeight - 6) side = 'top';
    if (side === 'right' && t.at.right + r.width + gap > innerWidth - 6) side = 'left';
    if (side === 'left' && t.at.left - r.width - gap < 6) side = 'right';
    const mid = side === 'top' || side === 'bottom';
    const x = mid ? t.at.left + t.at.width / 2 - r.width / 2 : side === 'right' ? t.at.right + gap : t.at.left - r.width - gap;
    const y = mid ? (side === 'top' ? t.at.top - r.height - gap : t.at.bottom + gap) : t.at.top + t.at.height / 2 - r.height / 2;
    el.style.transform = `translate(${Math.round(Math.min(innerWidth - r.width - 8, Math.max(8, x)))}px, ${Math.round(Math.min(innerHeight - r.height - 8, Math.max(8, y)))}px)`;
    el.style.opacity = '1';
  });
  if (!t) return null;
  return <div class="tooltip" role="tooltip" ref={ref} style={{ opacity: 0 }}>{t.body}</div>;
}

/** An itemised sum: the reason behind every number in the game. */
export function Lines({ lines, total, unit = '', digits = 0, title, scale = 1, note }: { lines: Line[]; total?: number; unit?: string; digits?: number; title?: ComponentChildren; scale?: number; note?: ComponentChildren }) {
  return (
    <div class="lines">
      {title && <h5>{title}</h5>}
      {lines.map((l, i) => <div key={i} class={l.value > 0 ? 'up' : l.value < 0 ? 'down' : ''}><span>{l.label}</span><b>{signed(l.value * scale, digits)}{unit}</b></div>)}
      {total !== undefined && <div class="sum"><span>Total</span><b>{signed(total * scale, digits)}{unit}</b></div>}
      {note && <p>{note}</p>}
    </div>
  );
}

// ---- controls ---------------------------------------------------------------------------------------
interface BtnProps { children?: ComponentChildren; icon?: IconName; onClick?: () => void; kind?: 'gold' | 'plain' | 'danger' | 'ghost'; no?: string | null; tip?: ComponentChildren; side?: Side; class?: string; big?: boolean; on?: boolean; sound?: Parameters<typeof sfx>[0] | null; label?: string; type?: 'button' }
/** A button that explains itself when it cannot be pressed. */
export function Btn({ children, icon, onClick, kind = 'plain', no, tip, side, class: cls, big, on, sound = 'click', label }: BtnProps) {
  const b = (
    <button type="button" class={cx('btn', kind, big && 'big', on && 'on', !children && 'square', cls)} aria-disabled={!!no} aria-label={label} aria-pressed={on} onClick={() => { if (no) { sfx('deny'); return; } if (sound) sfx(sound); onClick?.(); }}>
      {icon && <Icon name={icon} />}
      {children && <span>{children}</span>}
    </button>
  );
  const body = no || tip ? <>{tip}{no && <p class="no">{no}</p>}</> : null;
  return body ? <Tip tip={body} {...(side ? { side } : {})}>{b}</Tip> : b;
}
export function Stepper({ value, max, min = 0, onChange, label }: { value: number; max: number; min?: number; onChange: (n: number) => void; label: string }) {
  const set = (n: number) => { const v = Math.max(min, Math.min(max, n)); if (v !== value) { sfx('tick'); onChange(v); } };
  return (
    <div class="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`Fewer ${label}`} disabled={value <= min} onClick={(e) => set(e.shiftKey ? min : value - 1)}><Icon name="minus" /></button>
      <output>{value}<small>/{max}</small></output>
      <button type="button" aria-label={`More ${label}`} disabled={value >= max} onClick={(e) => set(e.shiftKey ? max : value + 1)}><Icon name="plus" /></button>
    </div>
  );
}
export function Meter({ value, max = 1, color, marks, label }: { value: number; max?: number; color?: string; marks?: number[]; label?: string }) {
  return (
    <div class="meter" role="img" aria-label={label ?? percent(value / max)}>
      <i style={{ width: `${Math.max(0, Math.min(1, value / max)) * 100}%`, ...(color ? { background: color } : {}) }} />
      {marks?.map((m) => <s key={m} style={{ left: `${(m / max) * 100}%` }} />)}
    </div>
  );
}
export function Slider({ value, min = 0, max = 1, step = 0.05, onChange, label }: { value: number; min?: number; max?: number; step?: number; onChange: (n: number) => void; label: string }) {
  return <input class="slider" type="range" aria-label={label} min={min} max={max} step={step} value={value} style={{ '--at': `${((value - min) / Math.max(1e-6, max - min)) * 100}%` }} onInput={(e) => onChange(Number(e.currentTarget.value))} />;
}
export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} class="switch" onClick={() => { sfx('tick'); onChange(!on); }}><i /></button>;
}
export function Choice<T extends string | number>({ value, options, onChange, label }: { value: T; options: { value: T; label: string; tip?: ComponentChildren }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div class="choice" role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const b = <button type="button" key={o.value} role="radio" aria-checked={o.value === value} class={o.value === value ? 'on' : ''} onClick={() => { sfx('tick'); onChange(o.value); }}>{o.label}</button>;
        return o.tip ? <Tip key={o.value} tip={o.tip}>{b}</Tip> : b;
      })}
    </div>
  );
}
/** What something costs, with the parts you cannot afford picked out. */
export function Cost({ funds, rares, influence, have }: { funds?: number; rares?: number; influence?: number; have?: { funds: number; rares: number; influence: number } }) {
  const one = (icon: IconName, n: number | undefined, h: number | undefined) => (n ? <span class={cx('cost', h !== undefined && h < n && 'short')}><Icon name={icon} />{n}</span> : null);
  return <span class="costs">{one('funds', funds, have?.funds)}{one('rares', rares, have?.rares)}{one('influence', influence, have?.influence)}</span>;
}
export const Tag = ({ f }: { f: FactionId | null }) => <span class="tag" style={{ '--c': colorOf(f) }}>{f ? FACTIONS[f].short : 'Independent'}</span>;

/** A window over the map. */
export function Frame({ title, sub, icon, onClose, children, class: cls, aside }: { title: string; sub?: ComponentChildren; icon?: IconName; onClose?: () => void; children: ComponentChildren; class?: string; aside?: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  return (
    <div class="veil" onPointerDown={(e) => { if (e.target === e.currentTarget && onClose) { sfx('close'); onClose(); } }}>
      <section class={cx('frame', cls)} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <header>
          {icon && <Icon name={icon} />}
          <div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
          {aside}
          {onClose && <button type="button" class="x" aria-label="Close" onClick={() => { sfx('close'); onClose(); }}><Icon name="close" /></button>}
        </header>
        <div class="body">{children}</div>
      </section>
    </div>
  );
}
/** Windows take the keyboard when they appear. */
export const grab = (el: HTMLElement | null) => el?.focus({ preventScroll: true });

/** Numbers that roll to their new value instead of jumping. */
export function Roll({ n, digits = 0 }: { n: number; digits?: number }) {
  const [v, set] = useState(n);
  const at = useRef(n);
  useEffect(() => {
    const from = at.current;
    if (Math.abs(from - n) < 0.05 || document.documentElement.classList.contains('calm')) { at.current = n; set(n); return; }
    const t0 = performance.now();
    let id = 0;
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 420); at.current = from + (n - from) * (1 - (1 - k) ** 3); set(at.current); if (k < 1) id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [n]);
  return <>{v.toFixed(digits)}</>;
}
export function useMedia(q: string): boolean {
  const [on, set] = useState(() => media(q).matches);
  useEffect(() => { const m = media(q); const f = () => set(m.matches); m.addEventListener('change', f); f(); return () => m.removeEventListener('change', f); }, [q, settings.value.scale]);
  return on;
}
