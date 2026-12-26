import { signal } from '@preact/signals';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { FACTION_IDS, FACTIONS, type FactionId } from '../content/factions';
import { SCENARIOS } from '../content/scenarios';
import type { StoryEvent } from '../content/events';
import { DEFAULT_OPTIONS } from '../core/setup';
import { DIFFICULTY } from '../core/rules';
import type { Difficulty } from '../core/types';
import { begin, resume, sfx, stage } from '../game/controller';
import { dateText, listSaves } from '../game/saves';
import { media, PHONE } from '../game/settings';
import { panel, progress, screen } from '../game/store';
import { Btn, Choice, cx, Icon, Switch } from './kit';
import { Art } from './illustrations';
import { Emblem, Portrait } from './portraits';

const seedNow = () => (Math.random() * 2 ** 31) | 0;
export const GOALS = [{ value: 0.35, label: 'Short', regions: 31 }, { value: 0.45, label: 'Standard', regions: 40 }, { value: 0.6, label: 'Epic', regions: 53 }];

export function Loading() {
  const p = progress.value;
  const [stuck, setStuck] = useState(false);
  // Every byte that arrives counts as progress, so a long silence means that nothing is coming.
  useEffect(() => { setStuck(false); const t = setTimeout(() => setStuck(true), 15000); return () => clearTimeout(t); }, [p]);
  return (
    <div class="loading" role="status">
      <h1>World<br />Domination</h1>
      <div class="bar"><i style={{ width: `${Math.round(p.f * 100)}%` }} /></div>
      <p>{stuck ? 'Nothing has arrived for a while. The connection may have dropped.' : p.label}</p>
      {stuck && <Btn big kind="gold" sound={null} onClick={() => location.reload()}>Try again</Btn>}
    </div>
  );
}

// ---- title -------------------------------------------------------------------------------------------
const TAGS = [
  'Eight powers, one planet, very few adults in the room.',
  'The geese have been cleared of all charges.',
  'Peace talks resume Tuesday, weather and missiles permitting.',
  'Somewhere, a red telephone is on hold.',
  'Your enemies have been told you are \u201Cin a meeting.\u201D',
];
export function Title() {
  const saves = listSaves().filter((x) => !x.over).sort((a, b) => b.at - a.at);
  const last = saves[0];
  const tag = useMemo(() => TAGS[Math.floor(Math.random() * TAGS.length)]!, []);
  const item = (label: string, act: () => void, note?: string, first = false) => (
    <li><button type="button" class={first ? 'first' : ''} onPointerEnter={() => sfx('tick', { gain: 0.4 })} onClick={() => { sfx('confirm'); act(); }}><b>{label}</b>{note && <small>{note}</small>}</button></li>
  );
  return (
    <main class="title">
      <h1>World<br />Domination</h1>
      <p class="tag-line">{tag}</p>
      <nav>
        <ul>
          {last && item('Continue', () => resume(last.slot), `${FACTIONS[last.faction].short}, ${dateText(last.turn)}`, true)}
          {item('New game', () => { screen.value = 'select'; }, undefined, !last)}
          {item('Scenarios', () => { screen.value = 'scenarios'; })}
          {saves.length > 1 && item('Load game', () => { panel.value = { id: 'saves' }; })}
          {item('How to play', () => { panel.value = { id: 'codex' }; })}
          {item('Settings', () => { panel.value = { id: 'settings' }; })}
        </ul>
      </nav>
    </main>
  );
}

// ---- choosing a side ------------------------------------------------------------------------------------
const chosen = signal<FactionId>('atlantic');
const level = signal<Difficulty>('officer');
const CHALLENGE = ['', 'Forgiving', 'Demanding', 'Punishing'];

/** Point the camera at a power's homeland and dim everyone else's. */
function useHome(f: FactionId | null) {
  useEffect(() => {
    const v = stage.view;
    if (!v) return;
    v.showHomes(f);
    if (f) void v.rig.flyTo({ at: v.latLon(FACTIONS[f].capital), dist: media(PHONE).matches ? 2.2 : 1.55 }, 1.5);
  }, [f]);
}
export function Strip({ value, only, onChange }: { value: FactionId; only?: FactionId[]; onChange: (f: FactionId) => void }) {
  const list = only ?? FACTION_IDS;
  const ref = useRef<HTMLDivElement>(null);
  const step = (d: number) => { sfx('tick'); onChange(list[(list.indexOf(value) + d + list.length) % list.length]!); requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>('.on')?.focus()); };
  return (
    <div class="strip" role="radiogroup" aria-label="Powers" ref={ref} onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); step(d); } }}>
      {list.map((f) => <button type="button" key={f} role="radio" aria-checked={f === value} aria-label={FACTIONS[f].name} tabIndex={f === value ? 0 : -1} class={f === value ? 'on' : ''} style={{ '--c': FACTIONS[f].color }} onClick={() => { sfx('tick'); onChange(f); }}><Portrait of={f} bust /><span>{FACTIONS[f].short}</span></button>)}
    </div>
  );
}
export function Select() {
  const f = chosen.value;
  const F = FACTIONS[f];
  const [goal, setGoal] = useState(DEFAULT_OPTIONS.conquest);
  const [events, setEvents] = useState(true);
  const [nukes, setNukes] = useState(true);
  useHome(f);
  return (
    <main class="select" style={{ '--c': F.color }}>
      <header><Btn kind="ghost" icon="back" sound="close" onClick={() => { screen.value = 'title'; }}>Back</Btn></header>
      <section class="poster" key={f}>
        <Portrait of={f} />
        <div><i><Emblem of={f} /></i><h1>{F.name}</h1></div>
      </section>
      <section class="about" key={`${f}-about`}>
        <h2>{F.leader}</h2>
        <p class="rank">{F.title}</p>
        <blockquote>{F.motto}</blockquote>
        <p>{F.bio}</p>
        <ul class="traits">{F.traits.map((t) => <li key={t.name}><b>{t.name}</b><span>{t.text}</span></li>)}</ul>
        <p class="style"><span>{F.style}</span><span class="pips" aria-label={`Challenge: ${CHALLENGE[F.difficulty]}`}>{CHALLENGE[F.difficulty]}{[1, 2, 3].map((n) => <i key={n} class={n <= F.difficulty ? 'on' : ''} />)}</span></p>
      </section>
      <section class="rules">
        <div class="row"><h3>Difficulty</h3><Choice label="Difficulty" value={level.value} onChange={(v) => { level.value = v; }} options={(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => ({ value: d, label: DIFFICULTY[d].name }))} /><p>{DIFFICULTY[level.value].blurb}</p></div>
        <div class="row"><h3>Length</h3><Choice label="Length" value={goal} onChange={setGoal} options={GOALS.map((g) => ({ value: g.value, label: g.label }))} /><p>Conquest needs {GOALS.find((g) => g.value === goal)?.regions} of 88 regions.</p></div>
        <div class="row two"><label><Switch label="Story events" on={events} onChange={setEvents} />Story events</label><label><Switch label="Weapons of mass destruction" on={nukes} onChange={setNukes} />Nuclear and biological weapons</label></div>
        <Btn big kind="gold" sound="confirm" onClick={() => begin({ player: f, difficulty: level.value, seed: seedNow(), options: { conquest: goal, events, nukes } })}>Take office</Btn>
      </section>
      <Strip value={f} onChange={(x) => { chosen.value = x; }} />
    </main>
  );
}

// ---- scenarios --------------------------------------------------------------------------------------------
const PICTURE: Record<string, StoryEvent['art']> = { long_peace: 'letter', powder_keg: 'crowd', last_winter: 'snow', cold_war: 'phone', takeover: 'money', one_against_all: 'radar' };
export function Scenarios() {
  const [id, setId] = useState(SCENARIOS[0]!.id);
  const sc = SCENARIOS.find((x) => x.id === id)!;
  const [side, setSide] = useState<FactionId>(sc.sides[0]!);
  const me = sc.sides.includes(side) ? side : sc.sides[0]!;
  useEffect(() => { const v = stage.view; if (v) { v.showHomes(me); void v.rig.flyTo({ at: sc.at, dist: 2.1 }, 1.6); } }, [id, me]);
  return (
    <main class="scenarios">
      <header><Btn kind="ghost" icon="back" sound="close" onClick={() => { screen.value = 'title'; }}>Back</Btn><h1>Scenarios</h1></header>
      <ul class="cases" role="radiogroup" aria-label="Scenarios">
        {SCENARIOS.map((x) => <li key={x.id}><button type="button" role="radio" aria-checked={x.id === id} class={cx(x.id === id && 'on')} onClick={() => { sfx('tick'); setId(x.id); }}><Art name={PICTURE[x.id]!} /><span><b>{x.name}</b><small>{x.hook}</small></span></button></li>)}
      </ul>
      <section class="briefing" key={id}>
        <Art name={PICTURE[id]!} />
        <div>
          <h2>{sc.name}</h2>
          <p class="lead">{sc.text}</p>
          <p class="aim"><Icon name="crown" /><span>{sc.goal}</span></p>
          <ul>{sc.rules.map((r) => <li key={r}>{r}</li>)}</ul>
          <footer>
            {sc.sides.length > 1 && <Strip value={me} only={sc.sides} onChange={setSide} />}
            <Btn big kind="gold" sound="confirm" onClick={() => begin({ player: me, difficulty: sc.difficulty, seed: seedNow(), options: sc.options, ...(sc.powers ? { powers: sc.powers } : {}) }, sc.prepare)}>Begin as {FACTIONS[me].short}</Btn>
          </footer>
        </div>
      </section>
    </main>
  );
}
