import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { IconName } from '../content/icons';
import { ITEMS, LINES, ofLine, type Item } from '../content/items';
import { LEADERS, type LeaderId } from '../content/leaders';
import { ACTIONS, has, income, mood, nation, opinionOf, people, PER_TURN, threats, truceLeft } from '../core/rules';
import type { Action, ActionKind } from '../core/types';
import { confirm, hurry, noAim, pickCity, sfx, skipAll, stage, toggle, withdraw } from '../game/controller';
import { settings, setSetting } from '../game/settings';
import { aim, busy, caption, game, hover, me, notes, open, panel, plan, planned, planProblem, shown, tallies, type Mood } from '../game/store';
import { ACTION_NAMES, article, called, capital, goods, listOf, money, people1, surname } from '../game/words';
import type { Spot } from '../render/view';
import { colorOf, cx, Icon, Meter, Roll, Tip, turns } from './kit';
import { Portrait } from './portraits';

export const ACTION_ICONS: Record<ActionKind, IconName> = { resources: 'funds', production: 'factory', technology: 'lab', media: 'media', propaganda: 'chat', diplomacy: 'handshake', defence: 'shield', direct: 'attack', prepared: 'cruise' };
const ACTION_TIPS: Record<ActionKind, string> = {
  resources: 'Collect taxes. The more people, the more money.', production: 'Build weapons, batteries and spies.', technology: 'Learn to build something new. One subject a turn.',
  media: 'Take over the airwaves for 30 more propaganda power.', propaganda: 'Talk people in a rival city into moving to one of yours.', diplomacy: 'Offer a truce or a gift, make a demand, or spread a rumour.',
  defence: 'Raise your batteries for this turn.', direct: 'Send troops or a spy. They strike this turn.', prepared: 'Put a weapon on the ramp this turn, and launch it the next.',
};
export const moodOf = (o: number): Mood => (o < 35 ? 'angry' : o >= 65 ? 'pleased' : 'calm');
const MOOD_WORDS = { hates: 'Hates you', dislikes: 'Dislikes you', neutral: 'Neutral', likes: 'Likes you', adores: 'Adores you' };

/** A steel plate with a rivet in each corner. */
export const Plate = ({ children, class: cls, label }: { children: ComponentChildren; class?: string; label?: string }) => <section class={cx('plate', cls)} aria-label={label}>{children}</section>;

function Switches() {
  const n = me.value!;
  const on = plan.value;
  return (
    <Plate class="actions" label="Actions">
      {ACTIONS.map((k, i) => {
        const chosen = on.some((a) => a.kind === k);
        const sick = n.sick.includes(k);
        const wait = k === 'prepared' && !!n.ready;
        return (
          <Tip key={k} side="right" tip={open.value === k ? null : <><h4>{ACTION_NAMES[k]}</h4><p>{ACTION_TIPS[k]}</p>{sick && <p class="no">Shut by illness this turn.</p>}{wait && <p class="no">Your {called(n.ready!)} is on the ramp. Launch it this turn, or lose it.</p>}</>}>
            <button type="button" class={cx('switch-row', chosen && 'chosen', open.value === k && 'open', sick && 'sick', wait && !chosen && 'wait')} aria-disabled={busy.value || sick} aria-pressed={chosen} onClick={() => { if (sick) { sfx('deny'); return; } toggle(k); }}>
              <i class="lever" aria-hidden="true" />
              <Icon name={sick ? 'plague' : ACTION_ICONS[k]} />
              <span>{ACTION_NAMES[k]}</span>
              <kbd aria-hidden="true">{i + 1}</kbd>
            </button>
          </Tip>
        );
      })}
    </Plate>
  );
}

function Rival({ id }: { id: LeaderId }) {
  const g = shown.value!;
  const L = LEADERS[id];
  const n = nation(g, id);
  const o = opinionOf(g, id, g.player);
  const truce = truceLeft(g, g.player, id);
  const speaking = caption.value?.who === id ? caption.value.mood : null;
  return (
    <button type="button" class={cx('rival', !n.alive && 'gone', speaking && 'speaking')} style={{ '--c': L.color }} onClick={() => { sfx('open'); panel.value = { id: 'dossier', who: id }; }} aria-label={`${L.name}, ${L.nation}. ${n.alive ? `${people1(people(n))} people. ${MOOD_WORDS[mood(o)]}, ${o} of 100.${truce ? ` Truce, ${turns(truce)}.` : ''}${n.ready ? ` ${ITEMS[n.ready].name} on the ramp.` : ''}` : 'Fallen.'}`}>
      <span class="crt"><Portrait of={id} bust mood={!n.alive ? 'afraid' : (speaking ?? moodOf(o))} />{n.alive && <b class={cx('opinion', o < 35 ? 'low' : o >= 65 && 'high')}>{o}</b>}</span>
      <span class="who">
        <b>{surname(id)}</b>
        <small>{n.alive ? <><Icon name="people" />{people1(people(n))}</> : 'Fallen'}</small>
        <span class="flags">
          {truce > 0 && <em class="truce"><Icon name="dove" />{truce}</em>}
          {n.ready && <em class="ramp"><Icon name={ITEMS[n.ready].icon} />{ITEMS[n.ready].line === 'rocket' && <span>{ITEMS[n.ready].short.replace(' MT', '')}<i> MT</i></span>}</em>}
          {!truce && !n.ready && n.alive && <small>{MOOD_WORDS[mood(o)]}</small>}
        </span>
      </span>
    </button>
  );
}

function Readout({ icon, label, children, tip }: { icon: IconName; label: string; children: ComponentChildren; tip: ComponentChildren }) {
  return <Tip tip={tip} side="left"><div class="readout" tabIndex={0}><Icon name={icon} /><span>{label}</span><output>{children}</output></div></Tip>;
}
function You() {
  const g = shown.value!;
  const n = me.value!;
  const p = planned.value!;
  const L = LEADERS[g.player];
  const total = people(n);
  const first = n.cities.reduce((a, c) => a + c.first, 0);
  return (
    <Plate class="you" label="Your nation">
      <button type="button" class="self" style={{ '--c': L.color }} onClick={() => { sfx('open'); panel.value = { id: 'dossier', who: g.player }; }}>
        <span class="crt"><Portrait of={g.player} bust mood={caption.value?.who === g.player ? caption.value.mood : total < first * 0.4 ? 'afraid' : 'calm'} /></span>
        <span class="who"><b>{surname(g.player)}</b><small>{L.nation}</small></span>
      </button>
      <Readout icon="funds" label="Money" tip={<><h4>Money</h4><p>Resources would bring in {money(income(g, g.player))} this turn.</p>{!busy.value && p.money !== n.money && <p>After this turn’s plan: {money(p.money)}.</p>}</>}><Roll n={busy.value ? n.money : p.money} /><small>M</small></Readout>
      <Readout icon="people" label="People" tip={<><h4>People</h4><p>You began with {people1(first)}. When nobody is left, the game is over. People only come back through propaganda.</p></>}><Roll n={total} digits={1} /><small>M</small></Readout>
      <Readout icon="media" label="Propaganda" tip={<><h4>Propaganda power</h4><p>Decides how often your broadcasts work, and how well you resist the others. It fades by 4 a turn.</p></>}><Roll n={n.media} /></Readout>
      <div class="gauge"><Meter value={n.media} max={100} label={`Propaganda power ${n.media} of 100`} color="var(--amber)" /></div>
    </Plate>
  );
}
const cellName = (x: Item) => (x.line === 'rocket' || x.line === 'warhead' || x.line === 'bio' ? x.short.replace(' MT', '') : x.name);
const SHORT: Partial<Record<Item['id'], string>> = { troops1: 'Inf', troops2: 'Mar', troops3: 'Para', troops4: 'Spec', spy1: '1', spy2: '2', spy3: '3', spy4: '4', jet: 'Jet', bomber: 'Bomber', sub: 'Sub', carrier: 'Ship', shuttle: 'Space', satellite: 'Sat', am: 'Rocket', aa: 'Air', antispy: 'Spy' };
const ROWS: Partial<Record<Item['line'], string>> = { rocket: 'Rockets', warhead: 'Warheads', bio: 'Bio load', air: 'Aircraft', troops: 'Troops', spy: 'Spies', special: 'Special', defence: 'Anti-' };
function Stock() {
  const n = planned.value!;
  return (
    <Plate class="stock" label="Stock">
      {LINES.map((l) => (
        <div class="stock-row" key={l.id}>
          <h5><Icon name={l.icon} /><span>{ROWS[l.id]}</span></h5>
          {ofLine(l.id).map((x) => {
            const k = has(n, x.id);
            return <Tip key={x.id} side="left" tip={<><h4>{x.name}</h4><p>{x.text}</p>{x.kills && <p>Kills up to {x.kills >= 99 ? 'a whole city' : people1(x.kills)}{x.plague ? `, then about ${people1(x.plague)} a turn` : ''}.</p>}<p>{n.tech[x.id] ? `${k} in stock.` : 'You do not know how to build this yet.'}</p></>}><span class={cx('count', !n.tech[x.id] && 'dark', k > 0 && 'lit')}><small>{SHORT[x.id] ?? cellName(x)}</small><b>{n.tech[x.id] || k ? k : '\u2013'}</b></span></Tip>;
          })}
        </div>
      ))}
    </Plate>
  );
}

export function summary(a: Action): string {
  switch (a.kind) {
    case 'resources': return `Collect ${money(income(game.value!, game.value!.player))}`;
    case 'production': return capital(goods(a.buy));
    case 'technology': return `Learn ${called(a.item, true)}`;
    case 'media': return 'Go on air';
    case 'propaganda': return `${LEADERS[a.target].cities[a.city]}`;
    case 'diplomacy': return a.deal.type === 'truce' ? `${surname(a.target)}: truce, ${turns(a.deal.turns)}${a.deal.money ? `, ${money(a.deal.money)}` : ''}` : a.deal.type === 'gift' ? `${surname(a.target)}: give ${money(a.deal.money)}` : a.deal.type === 'demand' ? `${surname(a.target)}: demand ${money(a.deal.money)}` : `${surname(a.target)}: rumour about ${surname(a.deal.about)}`;
    case 'defence': return a.items.map((i) => ITEMS[i].name).join(' and ');
    case 'direct': return `${ITEMS[a.item].name}: ${ITEMS[a.item].kind === 'spy' ? surname(a.target) : LEADERS[a.target].cities[a.city]}`;
    case 'prepared': return a.step === 'prepare' ? `Prepare ${article(a.item)}` : `Launch: ${a.shots.map((s) => LEADERS[s.target].cities[s.city]).join(', ')}`;
  }
}
function Tubes() {
  const p = plan.value;
  return (
    <div class="tubes" role="group" aria-label="This turn">
      {Array.from({ length: PER_TURN }, (_, i) => {
        const a = p[i];
        return a
          ? <div key={i} class="tube full"><button type="button" class="edit" onClick={() => toggle(a.kind)} aria-label={`Change: ${ACTION_NAMES[a.kind]}, ${summary(a)}`}><Icon name={ACTION_ICONS[a.kind]} /><span><b>{ACTION_NAMES[a.kind]}</b><small>{summary(a)}</small></span></button>{!busy.value && <button type="button" class="x" aria-label={`Take out ${ACTION_NAMES[a.kind]}`} onClick={() => withdraw(a.kind)}><Icon name="close" /></button>}</div>
          : <div key={i} class="tube"><span class="empty">{i ? 'Second action' : 'First action'}</span></div>;
      })}
    </div>
  );
}
/** What the staff would say, if asked. */
function hint(): { text: string; tone: string } {
  const g = game.value!, n = nation(g, g.player), p = plan.value;
  if (g.offers.length) return { text: `${surname(g.offers[0]!.from)} is on the line.`, tone: 'plain' };
  if (planProblem.value && p.length) return { text: planProblem.value, tone: 'bad' };
  if (aim.value) return { text: aim.value.chosen.length ? 'Target set. Confirm it in the drawer, or choose another city.' : 'Choose a city, on the map or in the list.', tone: 'plain' };
  if (n.ready && !p.some((a) => a.kind === 'prepared')) return { text: `Your ${called(n.ready)} is on the ramp. Launch it with Prepared attack this turn, or lose it.`, tone: 'bad' };
  const t = threats(g, g.player);
  if (t.length && !p.some((a) => a.kind === 'defence')) {
    const all = listOf(t.map((x) => (t.length > 2 ? surname(x) : `${surname(x)} (${called(nation(g, x).ready!)})`)));
    const none = t.every((x) => !ITEMS[nation(g, x).ready!].stoppedBy);
    return { text: `On the ramp: ${all}. ${t.length > 2 ? 'Any of them' : t.length > 1 ? 'Either' : 'It'} could be coming here${none ? ', and nothing can stop it' : '. Defence would help'}.`, tone: 'bad' };
  }
  if (p.length >= PER_TURN) return { text: 'Orders are ready. Press Confirm.', tone: 'good' };
  if (g.turn === 1 && !p.length) return { text: `Welcome to the command centre, ${LEADERS[g.player].title}. Choose two actions, then press Confirm. Most leaders start with Resources and Prepared attack.`, tone: 'plain' };
  return { text: p.length ? 'Choose a second action.' : 'Make a selection.', tone: 'plain' };
}
function Message() {
  const h = busy.value ? null : hint();
  // A warning does not wait for old news.
  const list = h?.tone === 'bad' ? notes.value.filter((n) => !n.news) : notes.value;
  return (
    <button type="button" class="lcd message" onClick={() => { if (busy.value) { hurry(); return; } sfx('open'); panel.value = { id: 'log' }; }} aria-label="Messages. Open the log.">
      {h && !list.length && <span class={h.tone}>{h.text}</span>}
      {busy.value && !list.length && <span class={caption.value?.tone}>{caption.value?.text ?? 'Orders are going out.'}</span>}
      <span class="feed" role="status" aria-live="polite">{list.slice(-3).map((n) => <span key={n.key} class={n.tone}>{n.text}</span>)}</span>
    </button>
  );
}
function Confirm() {
  const p = plan.value;
  if (busy.value) return <button type="button" class="confirm skip" onClick={skipAll}><span>Skip</span><small>to the end of the turn</small></button>;
  const ok = p.length >= PER_TURN && !planProblem.value;
  return <button type="button" class={cx('confirm', ok && 'ready')} aria-disabled={!!game.value!.offers.length} onClick={() => void confirm()}><span>Confirm</span><small>Turn {game.value!.turn}</small></button>;
}

/** Names and numbers that stay over their cities. They are buttons, so a city can be chosen without a mouse. */
function Labels() {
  const g = shown.value!;
  const box = useRef<HTMLDivElement>(null);
  const a = aim.value;
  useEffect(() => {
    const v = stage.view;
    if (!v) return;
    const out = { x: 0, y: 0, on: false }, next = { x: 0, y: 0, on: false };
    const low = new Map<LeaderId, number>();
    const put = () => {
      const tall = (box.current?.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0;
      low.clear();
      const near = v.rig.at.dist < v.rig.home().dist * 0.72;
      // Where cities are close together on the screen the numbers are printed smaller, and closer still they are left out.
      const who = game.value?.player, a = who && v.cityAt({ who, city: 0 }), b = who && v.cityAt({ who, city: 1 });
      if (a && b) { v.project(a, out); v.project(b, next); }
      box.current?.classList.toggle('near', near);
      const gap = a ? Math.hypot(out.x - next.x, out.y - next.y) : 99, tiny = gap < 32;
      box.current?.classList.toggle('small', gap < 62);
      box.current?.classList.toggle('tiny', tiny);
      for (const el of (box.current?.children ?? []) as unknown as HTMLElement[]) {
        const who = el.dataset.who as LeaderId, city = el.dataset.city;
        const s = city ? v.cityAt({ who, city: Number(city) }) : v.shoreOf(who);
        if (!s) { el.style.visibility = 'hidden'; continue; }
        v.project(s, out);
        el.style.visibility = out.on ? '' : 'hidden';
        // A nation's name hangs in the water, below the lowest number on its island.
        const y = city ? out.y + (near ? 30 : 13) : tiny ? out.y + 2 : Math.max(out.y + 4, (low.get(who) ?? 0) + 3);
        if (city) low.set(who, Math.max(low.get(who) ?? 0, y + tall));
        el.style.transform = `translate(${out.x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, 0)`;
      }
    };
    labelHook.current = put;
    return () => { labelHook.current = null; };
  }, []);
  const same = (s: Spot, who: LeaderId, city: number) => s.who === who && s.city === city;
  return (
    <div class={cx('labels', a && 'aiming')} ref={box}>
      {g.order.flatMap((who) => nation(g, who).cities.map((c, city) => {
        const can = !!a && !busy.value && !noAimSafe(a.allowed, { who, city });
        const chosen = !!a?.chosen.some((s) => same(s, who, city));
        return (
          <button type="button" key={`${who}${city}`} data-who={who} data-city={city} tabIndex={a && !can ? -1 : 0} class={cx('city', can && 'can', chosen && 'chosen', c.pop <= 0 && 'dead', c.plague && 'ill', hover.value && same(hover.value, who, city) && 'hover')} style={{ '--c': colorOf(who) }}
            aria-label={`${c.name}, ${surname(who)}, ${c.pop > 0 ? people1(c.pop) : 'destroyed'}${c.plague ? ', sickness' : ''}`} onPointerEnter={(e) => { if (e.pointerType === 'mouse') hover.value = { who, city }; }} onPointerLeave={() => { hover.value = null; }} onClick={() => pickCity({ who, city })}>
            <span>{c.name}</span><b>{c.plague && <Icon name="plague" />}{c.pop > 0 ? c.pop.toFixed(1) : <Icon name="skull" />}</b>
          </button>
        );
      }))}
      {g.order.map((who) => <span key={who} data-who={who} class={cx('isle', who === g.player && 'mine', !nation(g, who).alive && 'dead')} style={{ '--c': colorOf(who) }} aria-hidden="true">{who === g.player ? 'You' : surname(who)}</span>)}
      {tallies.value.map((t) => <span key={t.key} data-who={t.spot.who} data-city={t.spot.city} class={cx('tally', t.good ? 'up' : 'down')}><b>{t.text}</b></span>)}
    </div>
  );
}
const noAimSafe = (f: (s: Spot) => string | null, s: Spot) => { try { return f(s); } catch { return noAim(s); } };
export const labelHook: { current: (() => void) | null } = { current: null };

function Caption() {
  const c = caption.value;
  if (!c) return null;
  return (
    <div class={cx('caption', c.tone)} key={c.key} style={{ '--c': colorOf(c.who) }} role="status">
      <span class="crt"><Portrait of={c.who} bust mood={c.mood} /></span>
      <div><p>{c.text}</p>{c.quote && <q>{c.quote.replace(/[\u201C\u201D]/g, '')}</q>}</div>
      {c.number && <strong>{c.number}</strong>}
    </div>
  );
}

function System() {
  const muted = settings.value.muted;
  const b = (icon: IconName, label: string, act: () => void) => <Tip tip={label}><button type="button" class="knob" aria-label={label} onClick={() => { sfx('click'); act(); }}><Icon name={icon} /></button></Tip>;
  return (
    <div class="system">
      {b('menu', 'Menu', () => { panel.value = { id: 'menu' }; })}
      {b('help', 'How to play', () => { panel.value = { id: 'help' }; })}
      {b('scroll', 'Log', () => { panel.value = { id: 'log' }; })}
      {b(muted ? 'mute' : 'sound', muted ? 'Sound is off' : 'Sound is on', () => setSetting('muted', !muted))}
      {b('globe', 'See everything', () => { void stage.view?.rig.goHome(); })}
    </div>
  );
}

/** The whole command centre. The map shows through the hole in the middle. */
export function Console({ drawer }: { drawer: ComponentChildren }) {
  const g = shown.value!;
  const hole = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = hole.current!, c = stage.view?.canvas;
    if (!c) return;
    const fit = () => {
      const r = el.getBoundingClientRect();
      Object.assign(c.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      // The steel is cut out around the map, with round corners.
      const k = 10, W = innerWidth, H = innerHeight, x = r.left, y = r.top, X = r.right, Y = r.bottom;
      el.parentElement!.style.setProperty('--around', `path(evenodd, 'M0 0H${W}V${H}H0Z M${x + k} ${y}H${X - k}A${k} ${k} 0 0 1 ${X} ${y + k}V${Y - k}A${k} ${k} 0 0 1 ${X - k} ${Y}H${x + k}A${k} ${k} 0 0 1 ${x} ${Y - k}V${y + k}A${k} ${k} 0 0 1 ${x + k} ${y}Z')`);
    };
    fit();
    const o = new ResizeObserver(fit);
    o.observe(el);
    addEventListener('resize', fit);
    return () => { o.disconnect(); removeEventListener('resize', fit); Object.assign(c.style, { left: '', top: '', width: '', height: '' }); };
  }, []);
  // The drawer covers part of the map, so the map makes room for it.
  useLayoutEffect(() => {
    const v = stage.view, el = hole.current;
    if (!v || !el) return;
    const fit = () => {
      const d = el.querySelector('.drawer');
      const a = el.getBoundingClientRect();
      if (!d) { v.rig.setCover({ b: (a.height < 230 ? 20 : 34) / a.height }); return; }
      // Measured where the drawer will come to rest, not where it is while it slides in.
      const b = d.getBoundingClientRect(), slid = new DOMMatrix(getComputedStyle(d).transform);
      const w = Math.max(0, Math.min(a.right, b.right - slid.e) - a.left) / a.width, h = Math.max(0, a.bottom - Math.max(a.top, b.top - slid.f)) / a.height;
      // A little more than the drawer itself: numbers and names hang below their cities.
      v.rig.setCover(b.width > a.width * 0.9 ? { b: Math.min(0.62, h + 24 / a.height) } : { l: Math.min(0.62, w), b: 34 / a.height });
    };
    fit();
    const o = new ResizeObserver(fit);
    const d = el.querySelector('.drawer');
    if (d) o.observe(d);
    o.observe(el);
    return () => o.disconnect();
  }, [open.value, busy.value]);
  return (
    <div class={cx('console', busy.value && 'busy')}>
      <header class="nameplate"><h1>World<br />Domination</h1><System /></header>
      <Switches />
      <Plate class="rivals" label="Rivals">{g.order.slice(1).map((id) => <Rival key={id} id={id} />)}</Plate>
      <You />
      <Stock />
      <div class="hole" ref={hole}><Labels /><Caption />{drawer}</div>
      <Plate class="orders" label="Orders"><Message /><Tubes /><Confirm /></Plate>
    </div>
  );
}
