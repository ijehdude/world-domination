import { useEffect, useRef } from 'preact/hooks';
import { advice, graduate, hear } from '../game/advisor';
import { setSetting } from '../game/settings';
import { inboxOpen } from './cards';
import { panel, plan, speech, state } from '../game/store';
import { Btn, Icon } from './kit';

/** The part of a control that the scrolling windows around it let through. */
function visible(el: Element) {
  let { left, top, right, bottom } = el.getBoundingClientRect();
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (!/auto|scroll|hidden/.test(getComputedStyle(p).overflow)) continue;
    const c = p.getBoundingClientRect();
    left = Math.max(left, c.left); top = Math.max(top, c.top); right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom);
  }
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}
export function Advisor() {
  const t = advice.value;
  const s = state.value;
  const ring = useRef<HTMLDivElement>(null);
  useEffect(() => { graduate(); }, [s?.turn, s?.log.length, panel.value, t?.id]);
  // The ring follows its control, wherever the layout has put it.
  useEffect(() => {
    let id = 0;
    const loop = () => {
      id = requestAnimationFrame(loop);
      const el = ring.current;
      if (!el) return;
      const at = t?.at ? document.querySelector(t.at) : null;
      const r = at ? visible(at) : null;
      const under = r && r.width ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
      if (!r || !r.width || !r.height || !(at!.contains(under) || under?.contains(at!))) { el.style.opacity = '0'; return; }
      el.style.cssText = `opacity:1;transform:translate(${r.left - 5}px,${r.top - 5}px);width:${r.width + 10}px;height:${r.height + 10}px`;
    };
    loop();
    return () => cancelAnimationFrame(id);
  }, [t?.id]);
  if (!t || speech.value || inboxOpen()) return null;
  const tucked = !!panel.value || !!plan.value;
  return (
    <>
      {t.at && <div class="ring" ref={ring} aria-hidden="true" />}
      {!tucked && (
        <section class="advisor" key={t.id} aria-label="Advice" aria-live="polite">
          <span class="eye"><Icon name={t.icon} /></span>
          <div><h3>{t.title}</h3><p>{typeof t.text === 'string' ? t.text : t.text(s!)}</p><footer>{t.show && <Btn kind="gold" onClick={() => t.show!(s!)}>Show me</Btn>}<Btn kind={t.show ? 'plain' : 'gold'} onClick={() => hear(t.id)}>{t.id === 'hello' ? 'Begin' : t.show ? 'Skip' : 'Understood'}</Btn><Btn kind="ghost" onClick={() => setSetting('advice', false)}>Stop advising me</Btn></footer></div>
        </section>
      )}
    </>
  );
}
