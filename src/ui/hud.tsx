import { FACTIONS, type FactionId } from '../content/factions';
import type { IconName } from '../content/icons';
import { SEA_NAMES } from '../content/regions';
import { TECH } from '../content/techs';
import { MISSILES } from '../content/units';
import { mood, opinion, opinionLines } from '../core/diplomacy';
import { allied, atWar, books, conquestGoal, count, countsSubs, defcon, fac, HEGEMONY_SHARE, HEGEMONY_TURNS, ordersPerTurn, pact, regionName, regionsOf, resourceShare, sees, STORAGE, techCost, theatersHeld } from '../core/rules';
import type { Fleet, GameState } from '../core/types';
import { askEnd, goto, loose, nextIdle, setMode, stage, undoLast } from '../game/controller';
import { dateText } from '../game/saves';
import { PHONE, touch } from '../game/settings';
import { acting, aimed, asked, banner, briefing, busy, canUndo, hover, keyed, mode, panel, plan, sel, state, toasts, type PanelId } from '../game/store';
import { Btn, colorOf, cx, Icon, lasts, Lines, Roll, signed, Tip, useMedia } from './kit';
import { Minimap } from './minimap';
import { Emblem, Portrait } from './portraits';

export function Hud() {
  const s = state.value;
  if (!s) return null;
  return (
    <>
      <TopBar s={s} />
      <Rivals s={s} />
      <Dock s={s} />
      <Corner s={s} />
      <Turn s={s} />
      <ModeBar />
      <Announce />
      <HoverCard s={s} />
    </>
  );
}

// ---- resources ------------------------------------------------------------------------------------
function TopBar({ s }: { s: GameState }) {
  const me = s.player;
  const F = fac(s, me);
  const b = books(s, me);
  const phone = useMedia(PHONE);
  const fine = phone ? 0 : 1; // tenths cost more room than they are worth there
  const res = (icon: IconName, key: 'funds' | 'oil' | 'rares' | 'influence', name: string, note: string, digits = 0) => {
    const net = b.net[key];
    const v = F[key];
    return (
      <Tip side="bottom" tip={<Lines title={name} lines={b[key]} total={net} digits={digits} note={note} />}>
        <button type="button" class={cx('res', (v < 0 || (key !== 'influence' && v + net < 0)) && 'low')} onClick={() => { panel.value = { id: 'economy' }; }}>
          <Icon name={icon} /><b><Roll n={digits || key === 'funds' || key === 'oil' ? v : Math.floor(v)} digits={digits} /></b><small class={net < 0 ? 'down' : 'up'}>{signed(net, digits)}</small>
        </button>
      </Tip>
    );
  };
  const t = F.research ? TECH[F.research]! : null;
  const left = t ? Math.ceil((techCost(s, me, t.id) - F.progress) / Math.max(0.1, b.net.science)) : 0;
  return (
    <header class="top">
      <button type="button" class="crest" style={{ '--c': FACTIONS[me].color }} onClick={() => goto(F.capital)} aria-label={`${FACTIONS[me].name}. Go to your capital`}>
        <Portrait of={me} bust />
        <span><b>{FACTIONS[me].short}</b><small>{dateText(s.turn)}</small></span>
      </button>
      <div class="purse">
        {res('funds', 'funds', 'Funds', 'Pays for everything. Below zero, soldiers go home.')}
        {res('oil', 'oil', 'Oil', `Moves tanks, aircraft and ships. When it runs out they fight at 60%. Your depots hold ${STORAGE.oil}.`)}
        {res('rares', 'rares', 'Rares', `Rare earths and uranium: warheads, Titans and orbit. Your vaults hold ${STORAGE.rares}.`, fine)}
        {res('influence', 'influence', 'Influence', 'Buys agents, votes, friendships and whole countries.', fine)}
        <Tip side="bottom" tip={<Lines title="Science" lines={b.science} total={b.net.science} note={t ? `${t.name}: ${Math.floor(F.progress)} of ${techCost(s, me, t.id)}. ${left <= 1 ? 'Ready next turn.' : `${left} turns left.`}` : 'Nothing is being researched. Points are banked until you choose.'} />}>
          <button type="button" class={cx('res sci', !t && F.techs.length < 30 && 'idle')} aria-label={t ? `Research: ${t.name}, ${left <= 1 ? 'ready next turn' : `${left} turns left`}` : 'Choose research'} onClick={() => { panel.value = { id: 'tech' }; }}>
            <Icon name="science" />
            {t ? <><b>{t.name}</b><small>{left <= 1 ? 'next turn' : `${left} turns`}</small><i style={{ width: `${Math.min(100, (F.progress / techCost(s, me, t.id)) * 100)}%` }} /></> : <b>{F.techs.length >= 30 ? 'All known' : 'Choose research'}</b>}
          </button>
        </Tip>
      </div>
      <Danger s={s} />
      <div class="sys">
        <Btn icon="scroll" kind="ghost" label="Chronicle" tip="Chronicle (L)" side="bottom" onClick={() => { panel.value = { id: 'chronicle' }; }} />
        <Btn icon="help" kind="ghost" label="Codex" tip="Codex (H)" side="bottom" onClick={() => { panel.value = { id: 'codex' }; }} />
        <Btn icon="menu" kind="ghost" label="Menu" tip="Menu (Esc)" side="bottom" onClick={() => { panel.value = { id: 'menu' }; }} />
      </div>
    </header>
  );
}
function Danger({ s }: { s: GameState }) {
  const d = defcon(s);
  const live = (Object.keys(MISSILES) as (keyof typeof MISSILES)[]).filter((m) => MISSILES[m].defcon >= d);
  return (
    <Tip side="bottom" tip={<div class="lines"><h5>DEFCON {d}</h5><div><span>World tension</span><b>{Math.round(s.tension)}%</b></div>{s.winter > 0 && <div class="down"><span>Nuclear winter</span><b>{Math.round(s.winter)}%</b></div>}<p>{live.length ? `Unlocked for everyone: ${live.map((m) => MISSILES[m].name).join(', ')}.` : 'Missiles unlock as tension rises: cruise missiles at DEFCON 4, warheads at 2.'}{s.winter > 0 ? ' At 100% winter, everybody loses.' : ''}</p></div>}>
      <div class={cx('defcon', `d${d}`)} tabIndex={0}>
        <span><small>DEFCON</small><b>{d}</b></span>
        <div>{[5, 4, 3, 2, 1].map((x) => <i key={x} class={x >= d ? 'on' : ''} />)}</div>
        {s.winter >= 1 && <em><Icon name="snow" />{Math.round(s.winter)}%</em>}
      </div>
    </Tip>
  );
}

// ---- the other seven ------------------------------------------------------------------------------------
function Rivals({ s }: { s: GameState }) {
  const me = s.player;
  const list = s.order.filter((f) => f !== me).sort((a, b) => regionsOf(s, b).length - regionsOf(s, a).length);
  return (
    <nav class="rivals" aria-label="Other powers">
      {list.map((f) => {
        const F = fac(s, f);
        const n = regionsOf(s, f).length;
        const p = pact(s, me, f);
        const v = opinion(s, f, me);
        const war = atWar(s, me, f);
        const tie: IconName | null = !F.alive ? 'skull' : war ? 'attack' : p.ally ? 'handshake' : p.nap >= s.turn ? 'dove' : p.trade ? 'trade' : null;
        return (
          <Tip key={f} side="right" tip={<><h4 style={{ color: FACTIONS[f].accent }}>{FACTIONS[f].name}</h4><p>{F.alive ? `${n} regions, ${F.techs.length} technologies${war ? '. At war with you' : p.ally ? '. Your ally' : p.nap >= s.turn ? `. Non-aggression pact, ${lasts(p.nap - s.turn)}` : p.trade ? '. Trading with you' : ''}.` : 'Eliminated.'}</p>{F.alive && <Lines title={`Thinks of you: ${mood(v)} (${signed(v)})`} lines={opinionLines(s, f, me)} />}</>}>
            <button type="button" class={cx('rival', war && 'war', !F.alive && 'dead', acting.value === f && 'acting')} style={{ '--c': FACTIONS[f].color }} aria-label={`${FACTIONS[f].name}, ${n} regions`} onClick={() => { panel.value = { id: 'diplomacy', faction: f }; }}>
              <Portrait of={f} bust mood={!F.alive ? 'afraid' : war ? 'angry' : v > 25 ? 'pleased' : 'calm'} />
              <b>{F.alive ? n : ''}</b>
              {tie && <em><Icon name={tie} /></em>}
              {F.alive && <i class={v >= 20 ? 'warm' : v <= -40 ? 'cold' : ''} />}
            </button>
          </Tip>
        );
      })}
    </nav>
  );
}

// ---- departments ----------------------------------------------------------------------------------------
const DOCK: { id: PanelId; icon: IconName; name: string; key: string }[] = [
  { id: 'diplomacy', icon: 'handshake', name: 'Diplomacy', key: '1' },
  { id: 'tech', icon: 'science', name: 'Research', key: '2' },
  { id: 'economy', icon: 'funds', name: 'Economy', key: '3' },
  { id: 'shadow', icon: 'agent', name: 'Shadow', key: '4' },
  { id: 'arsenal', icon: 'nuke', name: 'Arsenal', key: '5' },
  { id: 'council', icon: 'gavel', name: 'Council', key: '6' },
];
export const DOCK_KEYS = Object.fromEntries(DOCK.map((d) => [d.key, d.id])) as Record<string, PanelId>;
function Dock({ s }: { s: GameState }) {
  const F = fac(s, s.player);
  const ping: Partial<Record<PanelId, string | boolean>> = {
    diplomacy: s.inbox.length ? String(s.inbox.length) : false,
    tech: !F.research && F.techs.length < 30,
    shadow: F.agents > 0 && F.influence >= 5 ? String(F.agents) : false,
    arsenal: count(F.arsenal) ? String(count(F.arsenal)) : false,
    council: !!s.council,
  };
  return (
    <nav class="dock" aria-label="Departments">
      {DOCK.map((d) => (
        <button type="button" key={d.id} class={cx(panel.value?.id === d.id && 'on')} aria-label={d.name} onClick={() => { stage.sound.play('open'); panel.value = panel.value?.id === d.id ? null : { id: d.id }; }}>
          <Icon name={d.icon} /><span>{d.name}</span><kbd>{d.key}</kbd>
          {ping[d.id] && <em class={d.id === 'shadow' || d.id === 'arsenal' ? 'soft' : ''}>{ping[d.id] === true ? '!' : ping[d.id]}</em>}
        </button>
      ))}
    </nav>
  );
}

// ---- the way to win -----------------------------------------------------------------------------------------
function Corner({ s }: { s: GameState }) {
  const me = s.player;
  const mine = regionsOf(s, me).length;
  const goal = conquestGoal(s);
  const F = fac(s, me);
  const paths: { icon: IconName; name: string; at: number; text: string; tip: string; opens: PanelId }[] = [
    { icon: 'flag', name: 'Conquest', at: mine / goal, text: `${mine}/${goal}`, tip: `Hold ${goal} of 88 regions.`, opens: 'codex' },
    { icon: 'oil', name: 'Hegemony', at: resourceShare(s, me) / HEGEMONY_SHARE, text: F.hegemony ? `${F.hegemony}/${HEGEMONY_TURNS} turns` : `${Math.round(resourceShare(s, me) * 100)}/${HEGEMONY_SHARE * 100}%`, tip: `Control ${HEGEMONY_SHARE * 100}% of the world\u2019s oil and rares for ${HEGEMONY_TURNS} turns.`, opens: 'economy' },
    { icon: 'spaceport', name: 'OLYMPUS', at: F.olympus / 3, text: F.doomsday ? `${Math.max(0, F.doomsday - s.turn)} turns` : `${F.olympus}/3`, tip: 'Build all three stages of Project OLYMPUS and hold the Spaceport until it fires.', opens: 'arsenal' },
    { icon: 'gavel', name: 'Chancellor', at: 0, text: s.council?.resolution === 'chancellor' ? 'Vote now' : 'By vote', tip: 'Be loved, or owe enough favours, to be elected Supreme Chancellor by the World Council. Votes begin in the third year.', opens: 'council' },
  ];
  return (
    <aside class="corner">
      <Briefing />
      <div class="paths">
        {paths.map((p) => (
          <Tip key={p.name} side="right" tip={<><h4>{p.name}</h4><p>{p.tip}</p></>} block>
            <button type="button" class="path" aria-label={`${p.name}: ${p.text}`} onClick={() => { stage.sound.play('open'); panel.value = { id: p.opens }; }}>
              <Icon name={p.icon} /><span>{p.name}</span><b>{p.text}</b><i style={{ width: `${Math.min(100, p.at * 100)}%` }} />
            </button>
          </Tip>
        ))}
        {theatersHeld(s, me).length > 0 && <p class="held"><Icon name="crown" />{theatersHeld(s, me).length} whole theatre{theatersHeld(s, me).length === 1 ? '' : 's'} held</p>}
      </div>
      <Minimap />
    </aside>
  );
}
function Briefing() {
  const items = briefing.value;
  if (!items.length) return null;
  return (
    <section class="brief" aria-label="What happened">
      <header><h3>Since you last looked</h3><button type="button" class="x" aria-label="Dismiss" onClick={() => { briefing.value = []; }}><Icon name="close" /></button></header>
      <ul>{items.map((b, i) => <li key={i} class={b.tone}>{b.at ? <button type="button" onClick={() => goto(b.at!)}><Icon name={b.icon} /><span>{b.text}</span></button> : <div><Icon name={b.icon} /><span>{b.text}</span></div>}</li>)}</ul>
    </section>
  );
}

// ---- end turn --------------------------------------------------------------------------------------------------
function Turn({ s }: { s: GameState }) {
  const me = s.player;
  const F = fac(s, me);
  const max = Math.max(F.orders, ordersPerTurn(s, me));
  const open = loose(s);
  const waiting = busy.value && acting.value;
  const sure = asked.value === s.turn && open.length > 0;
  return (
    <div class="turn">
      <div class="aux">
        {canUndo.value && !busy.value && <Btn icon="back" kind="plain" label="Undo" tip="Undo the last order (Z)" onClick={undoLast} />}
        {!busy.value && <Btn icon="next" kind="plain" label="Next" tip="Next army or fleet with something to do (Tab)" onClick={() => nextIdle()} />}
      </div>
      <Tip side="left" tip={<><h4>{F.orders} of {max} Orders left</h4><p>Each attack, air strike, naval battle or orbital shot takes one Order. Moving, building, recruiting and talking are free.</p></>}>
        <div class="orders" tabIndex={0} aria-label={`${F.orders} Orders left`}>{Array.from({ length: max }, (_, i) => <i key={i} class={i < F.orders ? 'on' : ''}><Icon name="orders" /></i>)}</div>
      </Tip>
      <Tip side="left" tip={waiting ? <p>Press to hurry them along.</p> : <><h4>End turn</h4>{open.length ? open.map((x) => <p class="no" key={x}>{x}</p>) : <p>{F.orders ? `You still have ${F.orders} Order${F.orders === 1 ? '' : 's'}. They do not carry over.` : 'All Orders given.'}</p>}</>}>
        <button type="button" class={cx('end', waiting && 'wait', !F.orders && !open.length && 'ready', sure && 'sure')} onClick={askEnd} style={waiting ? { '--c': FACTIONS[waiting].color } : undefined}>
          {waiting ? <><span class="who"><Emblem of={waiting} /></span><b>{FACTIONS[waiting].short}</b><small>is moving</small></> : <><b>{sure ? 'End anyway' : 'End turn'}</b><small>{sure ? open[0] : `Turn ${s.turn}${s.options.maxTurns ? ` of ${s.options.maxTurns}` : ''}`}</small></>}
        </button>
      </Tip>
    </div>
  );
}

// ---- what a click will do ------------------------------------------------------------------------------------------
function ModeBar() {
  const m = mode.value;
  if (m.kind === 'idle' || plan.value) return null;
  const text = {
    move: 'Choose a region of yours to move to', sail: 'Choose a sea to sail to, or an enemy fleet to attack', strike: 'Choose a target for the air strike', missile: 'Choose where it lands', lance: 'Choose a target for the Orbital Lance', covert: 'Choose one of their regions',
  }[m.kind];
  return <div class="modebar" role="status"><Icon name={m.kind === 'missile' ? m.missile : m.kind === 'lance' ? 'lance' : m.kind === 'covert' ? 'agent' : m.kind === 'strike' ? 'air' : m.kind === 'sail' ? 'warship' : 'move'} /><span>{text}{keyed.value && <small>{aimed.value ? 'Enter to choose it, Tab for the next' : 'Tab to go through them'}</small>}</span><Btn kind="ghost" onClick={() => setMode({ kind: 'idle' })}>Cancel</Btn></div>;
}

// ---- news ---------------------------------------------------------------------------------------------------------------
function Announce() {
  const b = banner.value;
  return (
    <div class="announce">
      <div aria-live="polite">{b && <div key={b.id} class={cx('banner', b.tone)}><Icon name={b.icon} /><div><h2>{b.title}</h2>{b.sub && <p>{b.sub}</p>}</div></div>}</div>
      <div class="toasts" aria-live="polite">{toasts.value.map((t) => <button type="button" key={t.id} class={cx('toast', t.tone)} onClick={() => { if (t.at) goto(t.at); toasts.value = toasts.value.filter((x) => x.id !== t.id); }}><Icon name={t.icon} /><span>{t.text}</span></button>)}</div>
    </div>
  );
}

const afloat = (x: Fleet, all: boolean) => {
  const n = count(x) - (all ? 0 : x.submarine);
  return [n ? `${n} ship${n === 1 ? '' : 's'}` : '', !all && x.submarine ? 'submarines, number unknown' : ''].filter(Boolean).join(' and ');
};

// ---- a glance at whatever is under the pointer ----------------------------------------------------------------------------
function HoverCard({ s }: { s: GameState }) {
  const h = hover.value;
  if (!h || busy.value || plan.value || touch()) return null;
  const id = (h.pick.region ?? h.pick.sea)!;
  if (id === (sel.value?.region ?? sel.value?.sea) && mode.value.kind === 'idle') return null;
  const flip = h.x > innerWidth - 250;
  const above = h.y > innerHeight - 190; // clear of the buttons along the bottom
  const style = { transform: `translate(${Math.round(flip ? h.x - 18 : h.x + 18)}px, ${Math.round(above ? h.y - 14 : h.y + 16)}px) translate(${flip ? '-100%' : '0'}, ${above ? '-100%' : '0'})` };
  if (h.pick.sea) {
    const fleets = Object.entries(s.seas[id]!.fleets).filter(([, v]) => count(v!.ships));
    return <div class="hovercard" style={style}><b>{SEA_NAMES[id]}</b>{fleets.length ? fleets.map(([f, v]) => <span key={f} class="tag" style={{ '--c': colorOf(f as FactionId) }}>{FACTIONS[f as FactionId].short}, {afloat(v!.ships, countsSubs(s, s.player, f as FactionId))}</span>) : <span>Open water</span>}</div>;
  }
  const r = s.regions[id]!;
  const seen = sees(s, s.player, id);
  return (
    <div class="hovercard" style={style}>
      <b>{regionName(id)}</b>
      <span class="tag" style={{ '--c': colorOf(r.owner) }}>{r.owner ? FACTIONS[r.owner].short : 'Independent'}{r.owner && r.owner !== s.player ? (atWar(s, s.player, r.owner) ? ', at war' : allied(s, s.player, r.owner) ? ', ally' : '') : ''}</span>
      <span>{seen ? `Army ${count(r.army)}` : 'Army unknown'}{r.unrest >= 50 ? `, unrest ${Math.round(r.unrest)}` : ''}</span>
    </div>
  );
}
