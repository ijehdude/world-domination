import { useEffect, useMemo, useState } from 'preact/hooks';
import { LEADER_IDS, LEADERS, type LeaderId } from '../content/leaders';
import { nation } from '../core/rules';
import type { Difficulty, Game } from '../core/types';
import { begin, quit, resume, sfx } from '../game/controller';
import { listSaves } from '../game/saves';
import { game, panel, progress, screen } from '../game/store';
import { people1, surname } from '../game/words';
import { Btn, Choice, colorOf, cx, Icon, turns } from './kit';
import { Emblem, Portrait } from './portraits';

export function Loading() {
  const p = progress.value;
  return (
    <div class="loading" role="status">
      <Logo />
      <div class="bar"><i style={{ width: `${Math.round(p.f * 100)}%` }} /></div>
      <p>{p.label}</p>
    </div>
  );
}
const Logo = () => <h1 class="logo"><span>World</span><span>Domination</span></h1>;

// ---- title -------------------------------------------------------------------------------------------------
const TAGS = ['Five islands. One of them is yours, for now.', 'Peace talks resume Tuesday, weather and missiles permitting.', 'Somewhere, a red telephone is on hold.', 'Two actions a turn. Plenty of ways to regret both.'];
export function Title() {
  const last = listSaves().find((x) => !x.over && x.slot === 'auto') ?? listSaves().filter((x) => !x.over).sort((a, b) => b.at - a.at)[0];
  const tag = useMemo(() => TAGS[Math.floor(Math.random() * TAGS.length)]!, []);
  const item = (label: string, act: () => void, note?: string, first = false) => (
    <li><button type="button" class={cx('plate', first && 'first')} onPointerEnter={(e) => { if (e.pointerType === 'mouse') sfx('tick', { gain: 0.4 }); }} onClick={() => { sfx('confirm'); act(); }}><i class="lamp" /><b>{label}</b>{note && <small>{note}</small>}</button></li>
  );
  return (
    <main class="title">
      <Logo />
      <p class="tag-line">{tag}</p>
      <nav aria-label="Main menu">
        <ul>
          {last && item('Continue', () => resume(last.slot), `${surname(last.leader)}, turn ${last.turn}`, true)}
          {item('New game', () => { screen.value = 'setup'; }, undefined, !last)}
          {listSaves().length > 0 && item('Load game', () => { panel.value = { id: 'saves' }; })}
          {item('How to play', () => { panel.value = { id: 'help' }; })}
          {item('Settings', () => { panel.value = { id: 'settings' }; })}
        </ul>
      </nav>
    </main>
  );
}

// ---- choosing sides ----------------------------------------------------------------------------------------------
const LEVEL_TEXT: Record<Difficulty, string> = { easy: 'You start well ahead. Rivals miss chances and seldom pick on you.', normal: 'You start a little ahead. Rivals know what they are doing.', hard: 'Rivals start ahead, plan well and hold grudges.' };
const shuffled = (a: LeaderId[]) => a.map((x) => [Math.random(), x] as const).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
export function Setup() {
  const [me, setMe] = useState<LeaderId>('atlantic');
  const [foes, setFoes] = useState<LeaderId[]>(() => shuffled(LEADER_IDS.filter((x) => x !== 'atlantic')).slice(0, 4));
  const [level, setLevel] = useState<Difficulty>('normal');
  const L = LEADERS[me];
  const choose = (id: LeaderId) => {
    sfx('click');
    // The leader who was a rival makes room for the one you leave behind.
    setFoes(foes.map((x) => (x === id ? me : x)));
    setMe(id);
  };
  const flip = (id: LeaderId) => {
    if (foes.includes(id)) { if (foes.length < 2) { sfx('deny'); return; } sfx('close'); setFoes(foes.filter((x) => x !== id)); } else { if (foes.length > 3) { sfx('deny'); return; } sfx('click'); setFoes([...foes, id]); }
  };
  return (
    <main class="setup">
      <header><button type="button" class="knob" aria-label="Back" onClick={() => { sfx('close'); screen.value = 'title'; }}><Icon name="back" /></button><h1>Choose your leader</h1></header>
      <div class="cast plate" role="radiogroup" aria-label="Your leader">
        {LEADER_IDS.map((id) => <button type="button" key={id} role="radio" aria-checked={id === me} class={id === me ? 'on' : ''} style={{ '--c': colorOf(id) }} onClick={() => choose(id)}><span class="crt"><Portrait of={id} bust mood={id === me ? 'pleased' : 'calm'} /></span><b>{surname(id)}</b></button>)}
      </div>
      <section class="profile plate" style={{ '--c': L.color }}>
        <div class="crt big"><Portrait of={me} mood="calm" /></div>
        <div class="words">
          <small class="nation"><span class="badge"><Emblem of={me} /></span>{L.nation}</small>
          <h2>{L.title} {L.name}</h2>
          <q>{L.motto}</q>
          <p>{L.bio}</p>
          <dl><dt>Known for</dt><dd>{L.way}</dd><dt>Cities</dt><dd>{L.cities.join(', ')}</dd></dl>
        </div>
      </section>
      <section class="terms plate">
        <h3>Rivals <small>{foes.length} of 4</small></h3>
        <div class="foes" role="group" aria-label="Rivals">
          {LEADER_IDS.filter((x) => x !== me).map((id) => <button type="button" key={id} aria-pressed={foes.includes(id)} class={foes.includes(id) ? 'on' : ''} style={{ '--c': colorOf(id) }} onClick={() => flip(id)}><span class="crt"><Portrait of={id} bust mood={foes.includes(id) ? 'angry' : 'calm'} /></span><b>{surname(id)}</b></button>)}
        </div>
        <h3>Difficulty</h3>
        <Choice<Difficulty> label="Difficulty" value={level} onChange={setLevel} options={[{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }]} />
        <p class="hint">{LEVEL_TEXT[level]}</p>
        <button type="button" class="confirm ready" onClick={() => { sfx('confirm'); begin({ player: me, rivals: foes, difficulty: level }); }}><span>Start</span><small>{foes.length === 1 ? 'one rival' : `${foes.length} rivals`}</small></button>
      </section>
    </main>
  );
}

// ---- the end -----------------------------------------------------------------------------------------------------------
/** Everybody's population, turn by turn. The winner and the player are strong and named; the readout names the rest. */
function Rise({ g }: { g: Game }) {
  const n = g.history.length;
  const [at, setAt] = useState(n - 1);
  const X0 = 34, X1 = 440, Y0 = 170, Y1 = 12;
  const data = g.order.map((id) => ({ id, v: g.history.map((h) => h[id] ?? 0) }));
  const max = Math.max(10, ...data.flatMap((d) => d.v));
  const step = [10, 20, 25, 50, 100, 200].find((s) => max / s <= 5) ?? 200;
  const top = Math.ceil(max / step) * step;
  const x = (i: number) => (n < 2 ? X0 : X0 + (i / (n - 1)) * (X1 - X0));
  const y = (v: number) => Y0 - (v / top) * (Y0 - Y1);
  const strong = new Set([g.player, g.outcome?.winner].filter(Boolean) as LeaderId[]);
  const ends = data.filter((d) => strong.has(d.id)).map((d) => ({ id: d.id, y: y(d.v[n - 1]!) })).sort((a, b) => a.y - b.y);
  if (ends.length > 1 && ends[1]!.y - ends[0]!.y < 15) ends[0]!.y = ends[1]!.y - 15;
  const seek = (e: PointerEvent) => { const r = (e.currentTarget as SVGElement).getBoundingClientRect(); setAt(Math.max(0, Math.min(n - 1, Math.round((((e.clientX - r.left) / r.width) * 520 - X0) / (X1 - X0) * (n - 1))))); };
  const rows = [...data].sort((a, b) => b.v[at]! - a.v[at]!);
  return (
    <div class="rise">
      <svg viewBox="0 0 520 192" role="img" aria-label="Population over time" onPointerMove={seek} onPointerDown={seek}>
        {Array.from({ length: top / step + 1 }, (_, i) => i * step).map((v) => <g key={v}><path d={`M${X0} ${y(v)}H${X1}`} class="grid" /><text x={X0 - 6} y={y(v) + 4} text-anchor="end">{v}</text></g>)}
        <text x={X0} y={Y0 + 17}>Start</text><text x={X1} y={Y0 + 17} text-anchor="end">Turn {n - 1}</text>
        {[...data].sort((a, b) => Number(strong.has(a.id)) - Number(strong.has(b.id))).map((d) => <path key={d.id} d={d.v.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')} fill="none" stroke={colorOf(d.id)} stroke-width={strong.has(d.id) ? 2.6 : 1.6} stroke-linejoin="round" opacity={strong.has(d.id) ? 1 : 0.6} />)}
        <path d={`M${x(at)} ${Y1}V${Y0}`} class="cross" />
        {data.map((d) => <circle key={d.id} cx={x(at)} cy={y(d.v[at]!)} r={4} fill={colorOf(d.id)} class="dot" />)}
        {ends.map((e) => <text key={e.id} x={X1 + 8} y={e.y + 4} class="name">{e.id === g.player ? 'You' : surname(e.id)}</text>)}
        <rect width="520" height="192" fill="transparent" />
      </svg>
      <input class="slider" type="range" min={0} max={Math.max(1, n - 1)} value={at} aria-label="Turn" style={{ '--at': `${(at / Math.max(1, n - 1)) * 100}%` }} onInput={(e) => setAt(Math.min(n - 1, Number(e.currentTarget.value)))} />
      <table><caption>{at ? `After turn ${at}` : 'At the start'}</caption><tbody>{rows.map((r) => <tr key={r.id}><td><i style={{ background: colorOf(r.id) }} />{r.id === g.player ? 'You' : surname(r.id)}</td><td>{r.v[at]! > 0 ? people1(r.v[at]!) : 'Fallen'}</td></tr>)}</tbody></table>
    </div>
  );
}
export function End() {
  const g = game.value!;
  const o = g.outcome!;
  const won = o.winner === g.player;
  const w = o.winner ?? g.player;
  const t = nation(g, g.player).tally;
  const L = LEADERS[w];
  useEffect(() => { panel.value = null; }, []);
  return (
    <main class={cx('finale', won ? 'won' : 'over')} style={{ '--c': L.color }}>
      <section class="verdict plate">
        <div class="crt big"><Portrait of={w} mood={o.winner ? 'pleased' : 'afraid'} /></div>
        <div>
          <h1>{won ? 'The world is yours' : o.winner ? 'You have fallen' : 'Nobody is left'}</h1>
          <p>{won ? `The last flag standing after ${turns(o.turn)}.` : o.winner ? `${L.title} ${L.name} rules what is left, after ${turns(o.turn)}.` : `It took ${turns(o.turn)}.`}</p>
          {o.winner && <q>{L.lines.victory[0]}</q>}
          <dl class="tally">
            <div><dt>Launched</dt><dd>{t.launched}</dd></div><div><dt>Shot down</dt><dd>{t.stopped}</dd></div><div><dt>Won over</dt><dd>{people1(t.won)}</dd></div><div><dt>Killed</dt><dd>{people1(t.kills)}</dd></div><div><dt>Lost</dt><dd>{people1(t.lost)}</dd></div>
          </dl>
          <div class="row"><Btn kind="go" big onClick={() => begin({ player: g.player, rivals: g.order.slice(1), difficulty: g.difficulty })}>Play again</Btn><Btn big onClick={() => { quit(); screen.value = 'setup'; }}>New game</Btn><Btn big onClick={quit}>Title</Btn></div>
        </div>
      </section>
      <section class="record plate"><h2>Population, in millions</h2><Rise g={g} /></section>
    </main>
  );
}
