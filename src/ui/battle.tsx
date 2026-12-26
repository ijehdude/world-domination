import { useMemo } from 'preact/hooks';
import { FACTIONS } from '../content/factions';
import { REGION } from '../content/regions';
import { LAND_UNITS, MISSILES, UNITS, type LandUnit } from '../content/units';
import { forecast, setupBattle, TACTICS, type Mod, type Side } from '../core/combat';
import { airFor, airRange, fac, ground, readyOf, regionName, route, sees, sourcesFor, stack } from '../core/rules';
import { within } from '../core/map';
import type { AttackPlan, GameState, Tactic } from '../core/types';
import { arrows, closePlan, dispatch, select, setMode, sfx, toggleSource, why } from '../game/controller';
import { confirmLaunch, plan, state } from '../game/store';
import { Btn, colorOf, cx, grab, Icon, percent, signed, Stepper, Tip } from './kit';

const verdict = (w: number) => (w >= 0.95 ? 'Certain' : w >= 0.8 ? 'Strong' : w >= 0.6 ? 'Favourable' : w >= 0.4 ? 'A coin toss' : w >= 0.2 ? 'Risky' : w >= 0.05 ? 'Desperate' : 'Hopeless');
export const tone = (w: number) => (w >= 0.75 ? 'var(--good)' : w >= 0.5 ? 'var(--gold)' : w >= 0.3 ? 'var(--alert)' : 'var(--bad)');

/** Where every attack is decided before a shot is fired. */
export function Planner() {
  const s = state.value;
  const p = plan.value;
  if (!s || !p) return null;
  return <Plan s={s} p={p} />;
}
function Plan({ s, p }: { s: GameState; p: AttackPlan }) {
  const me = s.player;
  const R = s.regions[p.target]!;
  const seen = sees(s, me, p.target);
  const setup = useMemo(() => setupBattle(s, me, p), [p, s.log.length]);
  const f = useMemo(() => forecast(setup, 7, 220), [setup]);
  const sources = sourcesFor(s, me, p.target).map((x) => x.id).filter((id) => ground(readyOf(s.regions[id]!)) > 0 || p.from.some((x) => x.region === id));
  const wings = [...new Set([...airFor(s, me, p.target), ...p.air.map((x) => x.region)])].filter((id) => within(id, airRange(s, me)).includes(p.target));
  const set = (next: AttackPlan) => { plan.value = next; arrows(); };
  const units = (region: string, u: LandUnit, n: number) => set({ ...p, from: p.from.map((x) => (x.region === region ? { ...x, units: { ...x.units, [u]: n } } : x)) });
  const force = stack();
  for (const x of p.from) for (const u of LAND_UNITS) force[u] += x.units[u] ?? 0;
  force.air = p.air.reduce((a, x) => a + x.n, 0);
  const no = why({ type: 'attack', plan: p });
  const go = async () => { const plan_ = p; closePlan(); if (await dispatch({ type: 'attack', plan: plan_ })) select({ region: plan_.target }); };
  const color = colorOf(me);
  const foe = colorOf(R.owner);
  return (
    <section class="planner" aria-label={`Attack on ${regionName(p.target)}`} style={{ '--a': color, '--d': foe }}>
      <header>
        <Icon name="attack" /><div><h2>Attack on {regionName(p.target)}</h2><p>{R.owner ? `Held by ${FACTIONS[R.owner].name}` : 'Independent'}, {REGION[p.target]!.terrain}{setup.via === 'sea' ? ', by sea' : setup.via === 'strait' ? ', across a strait' : ''}</p></div>
        <button type="button" class="x" aria-label="Close" onClick={() => { sfx('close'); closePlan(); }}><Icon name="close" /></button>
      </header>
      <div class="cols">
        <div class="side a">
          <h3>Your attack</h3>
          <ul class="sources">
            {sources.map((id) => {
              const x = p.from.find((y) => y.region === id);
              const q = readyOf(s.regions[id]!);
              const r = route(s, me, id, p.target);
              const bare = !!x && ground(x.units) > 0 && ground(x.units) >= ground(s.regions[id]!.army);
              return (
                <li key={id} class={cx(x && ground(x.units) > 0 && 'on')}>
                  <button type="button" class="src" onClick={() => toggleSource(id)} aria-pressed={!!x}><i>{x && ground(x.units) > 0 && <Icon name="check" />}</i><b>{regionName(id)}</b><small>{r?.via === 'sea' ? `by the ${r.name ?? 'sea'}` : r?.via === 'strait' ? 'strait' : ''}</small>{bare && <em>nobody stays behind</em>}</button>
                  {x && <div class="amounts">{LAND_UNITS.filter((u) => u !== 'air' && q[u]).map((u) => <span key={u}><Tip tip={<p>{UNITS[u].plural}</p>}><Icon name={u} /></Tip><Stepper label={`${UNITS[u].plural} from ${regionName(id)}`} value={x.units[u] ?? 0} max={q[u]} onChange={(n) => units(id, u, n)} /></span>)}</div>}
                </li>
              );
            })}
            {wings.map((id) => {
              const q = readyOf(s.regions[id]!).air;
              const n = p.air.find((x) => x.region === id)?.n ?? 0;
              return <li key={`air-${id}`} class={cx('wing', n > 0 && 'on')}><span class="src"><i><Icon name="air" /></i><b>{regionName(id)}</b><small>air support</small></span><div class="amounts"><span><Stepper label={`Air Wings from ${regionName(id)}`} value={n} max={q} onChange={(v) => set({ ...p, air: [...p.air.filter((x) => x.region !== id), ...(v ? [{ region: id, n: v }] : [])] })} /></span></div></li>;
            })}
          </ul>
        </div>
        <div class="odds">
          <Dial win={seen ? f.win : null} />
          <b class="verdict" style={{ color: seen ? tone(f.win) : 'var(--dim)' }}>{seen ? verdict(f.win) : 'Unknown'}</b>
          {seen && <p class="toll"><span>Expect to lose <b>{f.lossA.toFixed(1)}</b></span><span>They lose <b>{f.lossD.toFixed(1)}</b></span></p>}
          <div class="tactics" role="radiogroup" aria-label="Tactics">
            {(Object.keys(TACTICS) as Tactic[]).map((t) => <Tip key={t} tip={<><h4>{TACTICS[t].name}</h4><p>{TACTICS[t].blurb}</p></>}><button type="button" role="radio" aria-checked={p.tactic === t} class={p.tactic === t ? 'on' : ''} onClick={() => { sfx('tick'); set({ ...p, tactic: t }); }}>{TACTICS[t].name}</button></Tip>)}
          </div>
          <Btn big kind="danger" icon="attack" no={no} sound={null} onClick={() => void go()}>Attack</Btn>
          <small class="price">Takes one Order. You have {fac(s, me).orders}.</small>
        </div>
        <div class="side d">
          <h3>{R.owner ? FACTIONS[R.owner].short : 'Defenders'}</h3>
          {seen ? <Force side={setup.d} /> : <p class="fog">We cannot see their army.</p>}
          <Mods title="For them" mods={setup.d.mods} extra={setup.d.flat ? `Ships offshore add ${setup.d.flat.toFixed(0)} force` : undefined} aa={setup.d.antiAir && force.air ? 'Air defences will shoot at your aircraft' : undefined} />
        </div>
      </div>
      <footer><Force side={setup.a} /><Mods title="For you" mods={setup.a.mods} extra={setup.a.flat ? `Shore bombardment adds ${setup.a.flat.toFixed(0)} force` : undefined} /></footer>
    </section>
  );
}
function Force({ side }: { side: Side }) {
  const kinds = LAND_UNITS.filter((u) => side.units[u]);
  return (
    <div class="force">
      {kinds.map((u) => <Tip key={u} tip={<div class="lines"><h5>{side.units[u]} {UNITS[u].plural}</h5><div><span>Force each, after terrain and technology</span><b>{((side.power[u] ?? 0) * side.mult).toFixed(1)}</b></div></div>}><span><Icon name={u} /><b>{side.units[u]}</b></span></Tip>)}
      {side.militia >= 0.5 && <Tip tip={<p>Local volunteers. Industrial regions raise more of them.</p>}><span><Icon name="people" /><b>{Math.round(side.militia)}</b><small>militia</small></span></Tip>}
      {!kinds.length && side.militia < 0.5 && <p>Nobody.</p>}
    </div>
  );
}
function Mods({ title, mods, extra, aa }: { title: string; mods: Mod[]; extra?: string | undefined; aa?: string | undefined }) {
  if (!mods.length && !extra && !aa) return null;
  return <div class="mods"><h4>{title}</h4>{mods.map((m) => <p key={m.label}><span>{m.label}</span><b class={m.value > 0 ? 'up' : 'down'}>{signed(m.value * 100)}%</b></p>)}{extra && <p><span>{extra}</span></p>}{aa && <p class="aa"><span>{aa}</span></p>}</div>;
}
function Dial({ win }: { win: number | null }) {
  const w = win ?? 0;
  const L = Math.PI * 52;
  return (
    <svg class="dial" viewBox="0 0 128 78" role="img" aria-label={win === null ? 'Odds unknown' : `${percent(w)} chance to win`}>
      <path d="M12 70A52 52 0 0 1 116 70" fill="none" stroke="rgba(239,233,220,.14)" stroke-width="9" />
      <path d="M12 70A52 52 0 0 1 116 70" fill="none" stroke={tone(w)} stroke-width="9" stroke-dasharray={`${L * w} ${L}`} class="arc" />
      {[0.25, 0.5, 0.75].map((k) => { const a = Math.PI * (1 - k); return <path key={k} d={`M${64 + Math.cos(a) * 45} ${70 - Math.sin(a) * 45}L${64 + Math.cos(a) * 41} ${70 - Math.sin(a) * 41}`} stroke="rgba(239,233,220,.4)" stroke-width="1.5" />; })}
      <text x="64" y="66" text-anchor="middle">{win === null ? '?' : Math.round(w * 100)}<tspan class="pc">{win === null ? '' : '%'}</tspan></text>
    </svg>
  );
}

/** One last look before something that cannot be taken back. */
export function LaunchCard() {
  const s = state.value;
  const c = confirmLaunch.value;
  if (!s || !c) return null;
  const M = MISSILES[c.missile];
  const R = s.regions[c.target]!;
  const g = REGION[c.target]!;
  const first = !s.firstStrike && c.missile !== 'cruise' && c.missile !== 'plague';
  const close = () => { confirmLaunch.value = null; };
  return (
    <div class="veil" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <section class="launch" role="alertdialog" aria-modal="true" aria-label={`Launch ${M.name}`} tabIndex={-1} ref={grab}>
        <Icon name={c.missile} />
        <h2>{g.name}</h2>
        <p>{Math.round(g.pop)} million people live here{R.owner ? `, under ${FACTIONS[R.owner].leader}` : ''}. {M.effect}.{M.winter ? ` The sky darkens by ${M.winter}%. It is at ${Math.round(s.winter)}% now, and at 100% nobody wins.` : ''}</p>
        {first && <p class="first">Nobody has done this yet. Every power will remember who went first.</p>}
        <div><Btn big onClick={close}>Stand down</Btn><Btn big kind="danger" icon={c.missile} no={why({ type: 'launch', missile: c.missile, target: c.target })} sound={null} onClick={() => { close(); void dispatch({ type: 'launch', missile: c.missile, target: c.target }).then((ok) => { if (ok) setMode({ kind: 'idle' }); }); }}>Launch</Btn></div>
      </section>
    </div>
  );
}
