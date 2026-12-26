import { useEffect } from 'preact/hooks';
import { EVENTS, fillText } from '../content/events';
import { FACTIONS } from '../content/factions';
import type { IconName } from '../content/icons';
import { opinion } from '../core/diplomacy';
import { allied, fac, regionName, strength, tradeValue } from '../core/rules';
import type { GameState, Proposal } from '../core/types';
import { dispatch, sfx, why } from '../game/controller';
import { settings } from '../game/settings';
import { acting, busy, later, panel, speech, state, tale } from '../game/store';
import { Btn, cx, grab } from './kit';
import { Art } from './illustrations';
import { Emblem, Portrait } from './portraits';

/** A month in the life of a head of state. */
export function StoryCard() {
  const s = state.value;
  const t = tale.value;
  const e = s?.event;
  const id = t?.id ?? e?.id;
  if (!s || !id || busy.value) return null;
  const E = EVENTS[id]!;
  const fill = (x: string) => fillText(s, s.player, x, e?.region);
  return (
    <div class="veil">
      <section class="story" role="dialog" aria-modal="true" aria-label={E.title} tabIndex={-1} ref={grab} key={t ? 'end' : 'start'}>
        <Art name={E.art} />
        <div class="words">
          <h2>{E.title}</h2>
          {t ? <><p class="chose">{t.choice}</p><p>{t.text}</p><Btn big kind="gold" onClick={() => { tale.value = null; }}>Carry on</Btn></> : (
            <>
              <p>{fill(E.text)}</p>
              <ul>
                {E.options.map((o, i) => {
                  const no = why({ type: 'choose', option: i });
                  return (
                    <li key={i}>
                      <button type="button" aria-disabled={!!no} onClick={() => { if (no) { sfx('deny'); return; } sfx('confirm'); void dispatch({ type: 'choose', option: i }); }}>
                        <b>{fill(o.label)}</b><small>{fill(o.hint)}</small>{no && <em>{no}</em>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

const OFFER: Record<Proposal['kind'], { icon: IconName; title: string; yes: string; no: string }> = {
  trade: { icon: 'trade', title: 'proposes a trade pact', yes: 'Sign', no: 'Decline' },
  nap: { icon: 'shield', title: 'proposes a non-aggression pact', yes: 'Sign', no: 'Decline' },
  alliance: { icon: 'handshake', title: 'proposes an alliance', yes: 'Sign', no: 'Decline' },
  peace: { icon: 'dove', title: 'offers peace', yes: 'Accept peace', no: 'Fight on' },
  joinwar: { icon: 'attack', title: 'asks you to join a war', yes: 'Join the war', no: 'Stay out' },
  demand: { icon: 'funds', title: 'demands tribute', yes: 'Pay', no: 'Refuse' },
};
function terms(s: GameState, p: Proposal): string {
  const me = s.player;
  const own = (f: typeof me) => tradeValue(s, me, p.from) * (f === 'syndicate' ? 2 : 1);
  switch (p.kind) {
    case 'trade': return `Worth about ${own(me)} funds a turn to you and ${own(p.from)} to them.`;
    case 'nap': return 'Neither side attacks the other for twelve turns.';
    case 'alliance': return 'You trade, share what you see, and are called to each other\u2019s wars.';
    case 'peace': return `An eight-turn truce${p.amount ? `, and ${p.amount} funds paid to you` : ''}${p.cede?.length ? `. You receive ${p.cede.map(regionName).join(', ')}` : ''}.`;
    case 'joinwar': return `You would be at war with ${FACTIONS[p.against!].name}${p.amount ? `. They will pay you ${p.amount} funds` : ''}.${allied(s, p.from, me) ? ' You are allies: stay out, or leave them waiting, and that is over.' : ''}`;
    case 'demand': { const k = strength(s, p.from) / Math.max(1, strength(s, me)); return `${p.amount} funds, or their opinion of you falls further. Silence counts as a refusal. Their forces are ${k > 1.6 ? 'far stronger than' : k > 1.1 ? 'stronger than' : k > 0.85 ? 'about equal to' : 'weaker than'} yours.`; }
  }
}
/** Is an offer on the table right now? */
export const inboxOpen = () => { const s = state.value; return !!s && !busy.value && !s.event && !tale.value && !panel.value && s.inbox.some((x) => !later.value.includes(x.id)); };
/** Someone wants something. One at a time, in the order they knocked. */
export function Offer() {
  const s = state.value;
  if (!s || !inboxOpen()) return null;
  const wait = s.inbox.filter((x) => !later.value.includes(x.id));
  const p = wait[0];
  if (!p) return null;
  const O = OFFER[p.kind];
  const F = FACTIONS[p.from];
  const v = opinion(s, p.from, s.player);
  const no = why({ type: 'respond', id: p.id, accept: true });
  return (
    <section class="offer" key={p.id} style={{ '--c': F.color }} aria-label={`${F.name} ${O.title}`}>
      <Portrait of={p.from} mood={p.kind === 'demand' ? 'angry' : p.kind === 'peace' && fac(s, p.from).exhaustion > 35 ? 'afraid' : v > 15 ? 'pleased' : 'calm'} bust />
      <div>
        <h3>{F.leader} {O.title}</h3>
        <blockquote>{p.line}</blockquote>
        <p>{terms(s, p)}</p>
        <footer>
          <Btn kind="gold" icon={O.icon} no={no} sound={null} onClick={() => void dispatch({ type: 'respond', id: p.id, accept: true })}>{O.yes}</Btn>
          <Btn sound={null} onClick={() => void dispatch({ type: 'respond', id: p.id, accept: false })}>{O.no}</Btn>
          <Btn kind="ghost" onClick={() => { later.value = [...later.value, p.id]; }}>Decide later</Btn>
          {wait.length > 1 && <small>{wait.length - 1} more waiting</small>}
        </footer>
      </div>
    </section>
  );
}

/** A leader breaks into the broadcast. */
export function Comms() {
  const x = speech.value;
  const live = x && panel.value?.id !== 'diplomacy' ? x : null;
  useEffect(() => {
    if (!live) return;
    const id = setTimeout(() => { if (speech.value === live) speech.value = null; }, (settings.value.pace === 'instant' ? 3600 : 5200) + live.line.length * 28);
    return () => clearTimeout(id);
  }, [live]);
  if (!live) return null;
  const F = FACTIONS[live.faction];
  return (
    <button type="button" class={cx('comms', acting.value && 'early')} key={live.line} style={{ '--c': F.color }} onClick={() => { speech.value = null; }} aria-label={`${F.leader}: ${live.line}`}>
      <Portrait of={live.faction} mood={live.mood} bust />
      <span><b><i><Emblem of={live.faction} /></i>{F.leader}{live.heading && <small>{live.heading}</small>}</b><q>{live.line}</q></span>
    </button>
  );
}
/** Anything on screen that must be dealt with before the map gets the keyboard back. */
export const blocked = () => !!(tale.value || state.value?.event);
