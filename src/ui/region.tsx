import { useEffect, useMemo, useState } from 'preact/hooks';
import { FACTIONS, type FactionId } from '../content/factions';
import { REGION, SEA_NAMES, TERRAIN, THEATERS } from '../content/regions';
import { BUILDING_LIST, BUILDINGS, LAND_UNITS, MISSILES, SEA_UNITS, UNITS, type BuildingType, type LandUnit, type MissileType, type SeaUnit, type UnitType } from '../content/units';
import { CARRIER_WINGS, readyShips } from '../core/check';
import { forecast, setupBattle } from '../core/combat';
import { isSea, PORTS, THEATER_REGIONS, within } from '../core/map';
import { airFor, allied, annexCost, atWar, buildCost, count, countsSubs, fac, ground, hostile, lvl, readyOf, recruitCap, regionsOf, route, sees, slots, sourcesFor, targetsFrom, unitCost, usedSlots, yieldOf } from '../core/rules';
import type { Fleet, GameState, Stack } from '../core/types';
import { unrestLines } from '../core/world';
import { allShips, dispatch, draft, foesAt, goto, nextIdle, openAttack, select, openRegion, setMode, spareUnits, stage, undoLast, why } from '../game/controller';
import { PHONE, SIDEWAYS, touch } from '../game/settings';
import { acting, busy, canUndo, confirmLaunch, game, mode, panel, plan, sel, state, tab, type Tab } from '../game/store';
import { tone } from './battle';
import { Btn, colorOf, Cost, cx, Icon, Lines, Meter, percent, signed, Stepper, Tag, Tip, useMedia } from './kit';


export function Context() {
  const s = state.value;
  // While a battle plays out the panel would give away how it ends.
  if (!s || plan.value || (busy.value && acting.value === null)) return null;
  const p = sel.value;
  if (p?.region) return <RegionPanel key={p.region} s={s} id={p.region} />;
  if (p?.sea) return <SeaPanel key={p.sea} s={s} id={p.sea} />;
  return null;
}

/** On a phone this panel covers the turn controls, so the two that are wanted between orders come along with it. */
function Quick() {
  const phone = useMedia(`${PHONE}, ${SIDEWAYS}`);
  if (!phone || busy.value) return null;
  return <span class="quick">{canUndo.value && <Btn icon="back" kind="ghost" label="Undo" onClick={undoLast} />}<Btn icon="next" kind="ghost" label="Next army or fleet" onClick={nextIdle} /></span>;
}
export function UnitTip({ u, f }: { u: UnitType; f: FactionId }) {
  const i = UNITS[u];
  return (
    <div class="lines">
      <h5>{i.name}</h5>
      <div><span>Attack</span><b>{i.atk}</b></div><div><span>Defence</span><b>{i.def}</b></div><div><span>Endurance</span><b>{i.hp}</b></div>
      <div><span>Upkeep</span><b>{i.upkeep} funds{i.oil ? `, ${i.oil} oil` : ''}</b></div>
      <div><span>Cost</span><b><Cost {...unitCost(f, u)} /></b></div>
      <p>{i.blurb}</p>
    </div>
  );
}

function RegionPanel({ s, id }: { s: GameState; id: string }) {
  const small = useMedia(PHONE);
  const g = REGION[id]!;
  const r = s.regions[id]!;
  const me = s.player;
  const mine = r.owner === me;
  const seen = sees(s, me, id);
  const T = TERRAIN[g.terrain];
  const y = yieldOf(s, id);
  const theater = THEATER_REGIONS[g.theater];
  const held = theater.filter((x) => s.regions[x]!.owner === me).length;
  return (
    <aside class={cx('context', small && 'sheet')} style={{ '--c': colorOf(r.owner) }} aria-label={g.name}>
      <header>
        <div><h2>{g.name}</h2><p><Tag f={r.owner} />{r.owner && fac(s, r.owner).capital === id && <span class="capital"><Icon name="star" />Capital</span>}</p></div>
        <Quick />
        <button type="button" class="x" aria-label="Close" onClick={() => select(null)}><Icon name="close" /></button>
      </header>
      <div class="facts">
        <Tip tip={<><h4>{T.name}</h4><p>{T.note}. {T.defense ? `Defenders +${T.defense * 100}%. ` : ''}Armor fights at {Math.round(T.armor * 100)}%.</p></>}><span><Icon name="globe" />{T.name}</span></Tip>
        <Tip tip={<><h4>{g.pop} million people</h4><p>{r.dead >= 0.1 ? `${r.dead.toFixed(1)} million have died here.` : 'Most of them just want a quiet life.'}</p></>}><span><Icon name="people" />{Math.max(0, g.pop - r.dead).toFixed(0)}m</span></Tip>
        <Tip tip={<><h4>{THEATERS[g.theater].name}</h4><p>Hold all {theater.length} regions for +{THEATERS[g.theater].bonus} funds a turn and an extra Order. You have {held}.</p></>}><span><Icon name="crown" />{held}/{theater.length}</span></Tip>
      </div>
      <div class="yields">
        <Tip tip={<p>Funds this region earns each turn, after unrest and damage.</p>}><span><Icon name="funds" />{y.funds.toFixed(0)}</span></Tip>
        {y.oil > 0 && <Tip tip={<p>Oil a turn</p>}><span><Icon name="oil" />{y.oil.toFixed(1)}</span></Tip>}
        {y.rares > 0 && <Tip tip={<p>Rares a turn</p>}><span><Icon name="rares" />{y.rares.toFixed(1)}</span></Tip>}
        <Tip tip={<p>Science a turn</p>}><span><Icon name="science" />{y.science.toFixed(1)}</span></Tip>
        {y.influence > 0 && <Tip tip={<p>Influence a turn</p>}><span><Icon name="influence" />{y.influence}</span></Tip>}
      </div>
      {r.owner && <Unrest s={s} id={id} />}
      {(r.radiation > 0 || r.plague > 0 || r.ruin > 5 || s.strikes.some((k) => k.target === id)) && (
        <ul class="ills">
          {s.strikes.filter((k) => k.target === id).map((k) => <li key={k.id} class="hot"><Icon name="nuke" />{MISSILES[k.type].name} inbound from {FACTIONS[k.by].short}</li>)}
          {r.radiation > 0 && <li><Icon name="nuke" />Irradiated for {r.radiation} more turns. No recruiting, 30% income</li>}
          {r.plague > 0 && <li><Icon name="plague" />Plague for {r.plague} more turns. It spreads</li>}
          {r.ruin > 5 && <li><Icon name="flame" />{Math.round(r.ruin)}% in ruins</li>}
        </ul>
      )}
      <Garrison s={s} id={id} seen={seen} />
      {mine ? <Own s={s} id={id} /> : <Foreign s={s} id={id} />}
    </aside>
  );
}
function Unrest({ s, id }: { s: GameState; id: string }) {
  const r = s.regions[id]!;
  const lines = unrestLines(s, id);
  const net = lines.reduce((a, l) => a + l.value, 0);
  const u = Math.round(r.unrest);
  return (
    <Tip side="left" block tip={<Lines title="Unrest next turn" lines={lines} total={net} digits={1} note="At 50, recruiting stops. At 80, the region may revolt. Infantry keeps the peace." />}>
      <div class={cx('unrest', u >= 80 ? 'boil' : u >= 50 ? 'warm' : '')} tabIndex={0}><Icon name="flame" /><span>Unrest</span><Meter value={u} max={100} marks={[50, 80]} label={`Unrest ${u} of 100`} /><b>{u}</b><small>{signed(net, 0)}</small></div>
    </Tip>
  );
}
function Garrison({ s, id, seen }: { s: GameState; id: string; seen: boolean }) {
  const r = s.regions[id]!;
  if (!seen) return <p class="fog"><Icon name="eye" />Army unknown. Border it, infiltrate its owner, or put a satellite overhead.</p>;
  const q = readyOf(r);
  const kinds = LAND_UNITS.filter((u) => r.army[u]);
  return (
    <div class="garrison">
      {kinds.length ? kinds.map((u) => (
        <Tip key={u} tip={<UnitTip u={u} f={r.owner ?? s.player} />}><span class={cx(r.owner === s.player && !q[u] && 'spent')}><Icon name={u} /><b>{r.army[u]}</b>{r.owner === s.player && q[u] < r.army[u] && <small>{q[u]} ready</small>}</span></Tip>
      )) : <p>No army here.</p>}
      {BUILDING_LIST.filter((b) => lvl(r, b)).map((b) => <Tip key={b} tip={<><h4>{BUILDINGS[b].name}{BUILDINGS[b].max > 1 ? ` ${lvl(r, b)}` : ''}</h4><p>{BUILDINGS[b].effect}</p></>}><span class="bld"><Icon name={b} />{lvl(r, b) > 1 && <b>{lvl(r, b)}</b>}</span></Tip>)}
    </div>
  );
}

// ---- your own ground ---------------------------------------------------------------------------------
function Own({ s, id }: { s: GameState; id: string }) {
  const small = useMedia(`${PHONE}, ${SIDEWAYS}`);
  const foes = ground(readyOf(s.regions[id]!)) ? targetsFrom(s, s.player, id) : [];
  const T: { id: Tab; label: string; n?: number }[] = [{ id: 'recruit', label: 'Recruit' }, { id: 'build', label: 'Build' }, { id: 'army', label: 'Move' }, { id: 'attack', label: 'Attack', n: foes.length }];
  const moving = mode.value.kind === 'move' || mode.value.kind === 'strike';
  // Coming from elsewhere, an attack page with nobody to attack is no use to anyone.
  const [asked, setAsked] = useState(false);
  const at = moving ? 'army' : tab.value === 'attack' && !foes.length && !asked ? 'recruit' : tab.value;
  const turn = (t: Tab) => {
    tab.value = t;
    setAsked(true);
    if (moving) setMode({ kind: 'idle' });
    // The sheet covers most of a small screen, so the camera brings what it lists into the part that is left.
    if (t === 'attack' && small && foes.length) openRegion(id, 'attack', foes);
  };
  return (
    <>
      <div class="tabs" role="tablist">{T.map((t) => <button type="button" role="tab" key={t.id} aria-selected={at === t.id} class={at === t.id ? 'on' : ''} onClick={() => turn(t.id)}>{t.label}{!!t.n && <i>{t.n}</i>}</button>)}</div>
      {at === 'recruit' && <Recruit s={s} id={id} />}
      {at === 'build' && <Build s={s} id={id} />}
      {at === 'army' && <March s={s} id={id} />}
      {at === 'attack' && <Reach s={s} id={id} foes={foes} />}
      {at === 'army' && !touch() && !moving && ground(readyOf(s.regions[id]!)) > 0 && <p class="hint">Or right-click another of your regions to send everyone there.</p>}
      {at === 'attack' && foes.length > 0 && <p class="hint">They glow red on the map. Choose one there or here.</p>}
    </>
  );
}
/** Everywhere this army could go to war today, best odds first: what glows red on the map, for anyone who would rather read it. */
function Reach({ s, id, foes }: { s: GameState; id: string; foes: string[] }) {
  const me = s.player;
  const list = useMemo(() => foes.map((to) => {
    const seen = sees(s, me, to);
    return { to, win: seen ? forecast(setupBattle(s, me, draft(s, to, [id])), 7, 220).win : null, army: seen ? ground(s.regions[to]!.army) : null, via: route(s, me, id, to)?.via };
  }).sort((a, b) => (b.win ?? -1) - (a.win ?? -1)), [game.value, id]);
  useEffect(() => () => stage.view?.point(null), [id]);
  const quiet = [...new Set(within(id, 1).flatMap((x) => { const o = isSea(x) ? null : s.regions[x]!.owner; return o && o !== me && !hostile(s, me, x) ? [o] : []; }))];
  return (
    <>
      {!foes.length && <p class="fog"><Icon name={ground(readyOf(s.regions[id]!)) ? 'shield' : 'clock'} />{ground(readyOf(s.regions[id]!)) ? 'Nobody within reach of here to attack.' : 'Everyone here has already acted this turn.'}</p>}
      <ul class="reach">
        {list.map((x) => {
          const o = s.regions[x.to]!.owner;
          return (
            <li key={x.to}>
              <button type="button" style={{ '--c': colorOf(o) }} aria-label={`Attack ${REGION[x.to]!.name}, ${o ? FACTIONS[o].short : 'independent'}, ${x.win === null ? 'odds unknown' : `${percent(x.win)} chance to win`}`} onClick={() => openAttack(x.to, id)} onPointerEnter={(e) => { if (e.pointerType === 'mouse') stage.view?.point(x.to); }} onPointerLeave={() => stage.view?.point(null)} onFocus={() => stage.view?.point(x.to)} onBlur={() => stage.view?.point(null)}>
                <span><b>{REGION[x.to]!.name}</b><small>{o ? FACTIONS[o].short : 'Independent'}{x.via === 'sea' ? ', by sea' : x.via === 'strait' ? ', across a strait' : ''}</small></span>
                <span class="n"><Icon name="infantry" />{x.army ?? '?'}</span>
                <em style={{ color: x.win === null ? 'var(--dim)' : tone(x.win) }}>{x.win === null ? '?' : percent(x.win)}</em>
              </button>
            </li>
          );
        })}
      </ul>
      {quiet.length > 0 && <p class="hint">Not at war with {quiet.map((f, i) => <>{i > 0 && (i === quiet.length - 1 ? ' or ' : ', ')}<button type="button" class="link" key={f} onClick={() => { panel.value = { id: 'diplomacy', faction: f }; }}>{FACTIONS[f].short}</button></>)}, next door.</p>}
    </>
  );
}
function Recruit({ s, id }: { s: GameState; id: string }) {
  const me = s.player;
  const F = fac(s, me);
  const r = s.regions[id]!;
  const cap = Math.max(0, recruitCap(s, id));
  const yard = lvl(r, 'shipyard') > 0;
  const ports = PORTS[id]!;
  const [port, setPort] = useState(ports[0] ?? '');
  const row = (u: UnitType, n: number, no: string | null, go: (k: number) => void) => {
    const c = unitCost(me, u);
    return (
      <li key={u} class={cx(no && 'off')}>
        <Tip side="left" tip={<UnitTip u={u} f={me} />}><span class="u" tabIndex={0}><Icon name={u} /><span><b>{UNITS[u].name}</b><small>{UNITS[u].atk} attack, {UNITS[u].def} defence</small></span></span></Tip>
        <Cost {...c} have={F} />
        <Btn icon="plus" kind="gold" label={`Recruit ${UNITS[u].name}`} no={no} side="left" sound={null} onClick={() => go(n)} />
      </li>
    );
  };
  const [shift, setShift] = useState(false);
  useEffect(() => { const f = (e: KeyboardEvent) => setShift(e.shiftKey); addEventListener('keydown', f); addEventListener('keyup', f); return () => { removeEventListener('keydown', f); removeEventListener('keyup', f); }; }, []);
  return (
    <div class="recruit">
      <Tip side="left" tip={<p>How many units this region can still raise this turn.{touch() ? '' : ' Shift-click a + for several at once.'}</p>}><p class="cap" tabIndex={0}><span>Barracks</span>{Array.from({ length: Math.min(12, cap + r.raised) }, (_, i) => <i key={i} class={i < cap ? 'on' : ''} />)}<b>{r.raised >= 90 ? 'Opens next turn' : `${cap} left this turn`}</b></p></Tip>
      <ul class="roster">
        {LAND_UNITS.map((u) => {
          const c = unitCost(me, u);
          const most = Math.max(1, Math.min(5, cap, Math.floor(F.funds / c.funds), c.rares ? Math.floor(F.rares / c.rares) : 99));
          const n = shift ? most : 1;
          return row(u, n, why({ type: 'recruit', region: id, unit: u, n: 1 }), (k) => void dispatch({ type: 'recruit', region: id, unit: u, n: k }));
        })}
        {yard && SEA_UNITS.map((u) => row(u, 1, why({ type: 'launchShip', region: id, sea: port, unit: u }), () => void dispatch({ type: 'launchShip', region: id, sea: port, unit: u })))}
      </ul>
      {yard && ports.length > 1 && <p class="port"><span>Ships launch into</span>{ports.map((p) => <button type="button" key={p} class={port === p ? 'on' : ''} onClick={() => setPort(p)}>{SEA_NAMES[p]}</button>)}</p>}
    </div>
  );
}
function Build({ s, id }: { s: GameState; id: string }) {
  const me = s.player;
  const F = fac(s, me);
  const r = s.regions[id]!;
  const g = REGION[id]!;
  const fits = (b: BuildingType) => !(b === 'rig' && !g.oil) && !(b === 'mine' && !g.rares) && !(b === 'shipyard' && !PORTS[id]!.length);
  return (
    <>
      <p class="cap"><span>Building plots</span>{Array.from({ length: slots(id) }, (_, i) => <i key={i} class={i >= usedSlots(r) ? 'on' : ''} />)}<b>{Math.max(0, slots(id) - usedSlots(r))} free</b></p>
      <ul class="works">
        {BUILDING_LIST.filter(fits).map((b) => {
          const B = BUILDINGS[b];
          const have = lvl(r, b);
          const no = why({ type: 'build', region: id, building: b });
          const c = buildCost(me, b, have);
          return (
            <li key={b}>
              <Tip side="left" tip={<><h4>{B.name}{have ? ` (level ${have})` : ''}</h4><p>{B.effect}</p><p class="q">{B.blurb}</p>{no && <p class="no">{no}</p>}</>}>
                <button type="button" aria-disabled={!!no} class={cx(no && 'off', have > 0 && 'have')} onClick={() => { if (!no) void dispatch({ type: 'build', region: id, building: b }); }}>
                  <Icon name={b} /><span>{B.name}</span>{have >= B.max ? <small>Built</small> : <Cost {...c} have={F} />}
                </button>
              </Tip>
            </li>
          );
        })}
      </ul>
    </>
  );
}
function March({ s, id }: { s: GameState; id: string }) {
  const r = s.regions[id]!;
  const q = readyOf(r);
  const [want, setWant] = useState<Partial<Stack>>(() => spareUnits(s, id));
  // Rivals and new orders change who is here: start again from whoever can go.
  useEffect(() => { setWant(spareUnits(s, id)); }, [s.turn, q.infantry, q.armor, q.titan, q.air]);
  const u = Object.fromEntries(LAND_UNITS.map((k) => [k, Math.min(want[k] ?? 0, q[k])])) as Stack;
  const m = mode.value;
  const has = count(q) > 0;
  const air = q.air;
  const [focus, setFocus] = useState<'army' | 'industry'>('army');
  const set = (k: LandUnit, n: number) => { const next = { ...u, [k]: n }; setWant(next); if (m.kind === 'move') mode.value = { ...m, units: next }; else if (m.kind === 'strike' && k === 'air') mode.value = { ...m, n: n || air }; };
  if (!has) return <p class="fog"><Icon name="clock" />Everyone here has already acted this turn.</p>;
  return (
    <div class="march">
      <ul class="pick">{LAND_UNITS.filter((k) => q[k]).map((k) => <li key={k}><Icon name={k} /><span>{UNITS[k].plural}</span><Stepper label={UNITS[k].plural} value={u[k]} max={q[k]} onChange={(n) => set(k, n)} /></li>)}</ul>
      {m.kind === 'move' ? <Btn big icon="close" onClick={() => setMode({ kind: 'idle' })}>Cancel</Btn> : <Btn big kind="gold" icon="move" no={count(u) ? null : 'Choose some units'} onClick={() => setMode({ kind: 'move', from: id, units: u })}>Choose destination</Btn>}
      {air > 0 && (
        <div class="sortie">
          <div class="choice" role="radiogroup" aria-label="Bombing priority">{(['army', 'industry'] as const).map((f) => <button type="button" role="radio" aria-checked={focus === f} key={f} class={focus === f ? 'on' : ''} onClick={() => { setFocus(f); if (m.kind === 'strike') mode.value = { ...m, focus: f }; }}>{f === 'army' ? 'Bomb armies' : 'Bomb buildings'}</button>)}</div>
          <Btn icon="air" big on={m.kind === 'strike'} tip={<p>Send {u.air || air} Air Wing{(u.air || air) === 1 ? '' : 's'} against a hostile region up to two away. Takes one Order. Air Shields and defending aircraft will shoot back.</p>} side="left" no={fac(s, s.player).orders ? null : 'No Orders left this turn'} onClick={() => setMode(m.kind === 'strike' ? { kind: 'idle' } : { kind: 'strike', from: { region: id }, n: u.air || air, focus })}>Air strike</Btn>
        </div>
      )}
    </div>
  );
}

// ---- other people's ground --------------------------------------------------------------------------------
function Foreign({ s, id }: { s: GameState; id: string }) {
  const me = s.player;
  const F = fac(s, me);
  const r = s.regions[id]!;
  const o = r.owner;
  const war = atWar(s, me, o);
  const can = !o || war;
  const from = useMemo(() => sourcesFor(s, me, id).map((x) => x.id).filter((x) => ground(readyOf(s.regions[x]!)) > 0), [game.value, id, busy.value]);
  const wings = airFor(s, me, id);
  const arsenal = (Object.keys(F.arsenal) as MissileType[]).filter((m) => F.arsenal[m] > 0);
  const lead = o ? FACTIONS[o].leader : '';
  const cost = !o ? annexCost(s, me, id) : null;
  const no = !can ? (allied(s, me, o) ? 'They are your allies' : `You are not at war with ${FACTIONS[o!].short}`) : !from.length ? 'No army of yours can reach it this turn' : F.orders < 1 ? 'No Orders left this turn' : null;
  return (
    <div class="acts">
      <Btn big kind="danger" icon="attack" no={no} tip={<p>Plan an attack, with the odds shown before you commit.</p>} side="left" sound={null} onClick={() => openAttack(id)}>Attack</Btn>
      {!o && cost && (
        <>
          <Btn big kind="gold" icon="handshake" no={why({ type: 'annex', region: id })} side="left" tip={<><p>Persuade it to join you. No shots fired, buildings intact. One a turn, and each costs a little more.</p>{r.lean && <p>{r.lean === me ? 'The locals already lean your way.' : `The locals lean towards ${FACTIONS[r.lean].short}.`}</p>}</>} sound={null} onClick={() => void dispatch({ type: 'annex', region: id })}>Annex <Cost influence={cost.influence} have={F} /></Btn>
          {me === 'syndicate' && <Btn big kind="gold" icon="funds" no={why({ type: 'annex', region: id, pay: 'funds' })} side="left" tip={<p>Hostile Takeover: buy it outright.</p>} sound={null} onClick={() => void dispatch({ type: 'annex', region: id, pay: 'funds' })}>Buy it <Cost funds={cost.funds} have={F} /></Btn>}
        </>
      )}
      {wings.length > 0 && can && wings.slice(0, 2).map((w) => <Btn key={w} icon="air" no={why({ type: 'airstrike', from: { region: w }, target: id, n: readyOf(s.regions[w]!).air, focus: 'army' })} side="left" tip={<p>{readyOf(s.regions[w]!).air} Air Wings from {REGION[w]!.name} bomb the army here. Takes one Order.</p>} sound={null} onClick={() => void dispatch({ type: 'airstrike', from: { region: w }, target: id, n: readyOf(s.regions[w]!).air, focus: 'army' })}>Bomb from {REGION[w]!.name}</Btn>)}
      {arsenal.map((m) => <Btn key={m} icon={m} kind="danger" no={why({ type: 'launch', missile: m, target: id })} side="left" tip={<><h4>{MISSILES[m].name}</h4><p>{MISSILES[m].effect}.{MISSILES[m].winter ? ` Adds ${MISSILES[m].winter}% nuclear winter.` : ''}</p></>} sound={null} onClick={() => { panel.value = null; confirmLaunch.value = { missile: m, target: id }; }}>{MISSILES[m].name} <small>x{F.arsenal[m]}</small></Btn>)}
      {F.sats.lance && <Btn icon="lance" kind="danger" no={why({ type: 'lance', target: id })} side="left" tip={<p>Burn the army here from orbit. Nothing stops it. Takes one Order.</p>} sound={null} onClick={() => void dispatch({ type: 'lance', target: id })}>Orbital Lance</Btn>}
      {o && <Btn icon="chat" onClick={() => { panel.value = { id: 'diplomacy', faction: o }; }}>Talk to {lead.split(' ')[0]}</Btn>}
      {o && F.agents > 0 && <Btn icon="agent" onClick={() => { panel.value = { id: 'shadow', faction: o }; }}>Send an agent</Btn>}
    </div>
  );
}
/** Weapons of mass destruction ask first. */

// ---- the sea -----------------------------------------------------------------------------------------------
function SeaPanel({ s, id }: { s: GameState; id: string }) {
  const small = useMedia(PHONE);
  const me = s.player;
  const S = s.seas[id]!;
  const fleets = (Object.keys(S.fleets) as FactionId[]).filter((f) => count(S.fleets[f]!.ships));
  const q = readyShips(s, me, id);
  const [want, setWant] = useState<Partial<Fleet>>(() => allShips(s, id));
  const ships = Object.fromEntries(SEA_UNITS.map((k) => [k, Math.min(want[k] ?? 0, q[k])])) as unknown as Fleet;
  const m = mode.value;
  const foes = foesAt(s, id);
  const mine = S.fleets[me];
  const yards = regionsOf(s, me).filter((r) => PORTS[r]!.includes(id) && lvl(s.regions[r]!, 'shipyard'));
  useEffect(() => { setWant(allShips(s, id)); }, [s.turn, q.warship, q.submarine, q.carrier]);
  const tally = (f: FactionId, u: SeaUnit) => (u === 'submarine' && !countsSubs(s, me, f) ? '?' : S.fleets[f]!.ships[u]);
  return (
    <aside class={cx('context sea', small && 'sheet')} aria-label={SEA_NAMES[id]}>
      <header><div><h2>{SEA_NAMES[id]}</h2><p><span class="tag" style={{ '--c': '#5fb4d8' }}>Sea zone</span></p></div><Quick /><button type="button" class="x" aria-label="Close" onClick={() => select(null)}><Icon name="close" /></button></header>
      {fleets.length ? <ul class="fleets">{fleets.map((f) => <li key={f}><Tag f={f} />{SEA_UNITS.filter((u) => S.fleets[f]!.ships[u]).map((u) => <Tip key={u} tip={<UnitTip u={u} f={f} />}><span><Icon name={u} /><b>{tally(f, u)}</b></span></Tip>)}</li>)}</ul> : <p class="fog"><Icon name="warship" />Open water. Whoever parks a Warship here controls it: their armies can cross, and enemies cannot.</p>}
      {mine && count(q) > 0 && (
        <div class="march">
          <ul class="pick">{SEA_UNITS.filter((k) => q[k]).map((k) => <li key={k}><Icon name={k} /><span>{UNITS[k].plural}</span><Stepper label={UNITS[k].plural} value={ships[k]} max={q[k]} onChange={(n) => { const next = { ...ships, [k]: n }; setWant(next); if (m.kind === 'sail') mode.value = { ...m, ships: next }; }} /></li>)}</ul>
          {foes.map((f) => <Btn key={f} big kind="danger" icon="attack" no={why({ type: 'engage', sea: id, from: id, enemy: f, ships })} sound={null} onClick={() => void dispatch({ type: 'engage', sea: id, from: id, enemy: f, ships })}>Attack {FACTIONS[f].short} fleet</Btn>)}
          <Btn big kind="gold" icon={m.kind === 'sail' ? 'close' : 'move'} no={count(ships) ? null : 'Choose some ships'} onClick={() => setMode(m.kind === 'sail' ? { kind: 'idle' } : { kind: 'sail', from: id, ships })}>{m.kind === 'sail' ? 'Cancel' : 'Set sail'}</Btn>
          {q.carrier > 0 && <Btn icon="air" on={m.kind === 'strike'} no={fac(s, me).orders ? null : 'No Orders left this turn'} tip={<p>Each Carrier launches {CARRIER_WINGS} Air Wings at a hostile coast.</p>} side="left" onClick={() => setMode({ kind: 'strike', from: { sea: id }, n: q.carrier * CARRIER_WINGS, focus: 'army' })}>Carrier strike</Btn>}
        </div>
      )}
      {mine && !count(q) && <p class="fog"><Icon name="clock" />These ships have sailed this turn.</p>}
      {yards.length > 0 && <p class="hint">Shipyard on this sea: {yards.map((r) => <button type="button" class="link" key={r} onClick={() => { tab.value = 'recruit'; goto(r); }}>{REGION[r]!.name}</button>)}</p>}
    </aside>
  );
}
