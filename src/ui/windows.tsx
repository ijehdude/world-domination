import { useMemo, useState } from 'preact/hooks';
import { ITEMS, LINES, ofLine } from '../content/items';
import { LEADERS, type LeaderId, type LineKey } from '../content/leaders';
import { ACTIONS, has, income, mood, nation, opinionOf, people, rivals, truceLeft, workshops } from '../core/rules';
import { cannotAnswer } from '../core/resolve';
import type { Offer } from '../core/types';
import { confirm, quit, respond, resume, sfx } from '../game/controller';
import { note } from '../game/director';
import { atRisk, damaged, emptySlot, erase, listSaves, save, shelve, SLOTS, type SaveInfo, type Slot } from '../game/saves';
import { setSetting, settings, type Pace } from '../game/settings';
import { askEnd, busy, game, panel, plan, replacing, shown, type PanelId } from '../game/store';
import { ACTION_NAMES, called, money, people1, seen, surname, tell } from '../game/words';
import type { Detail } from '../render/fx';
import { ACTION_ICONS, moodOf } from './console';
import { Btn, Choice, colorOf, cx, Frame, Icon, Meter, Slider, Switch, turns } from './kit';
import { Portrait } from './portraits';

const close = () => { panel.value = null; };
const go = (id: PanelId) => { panel.value = { id }; };
const LEVEL = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

function Menu() {
  const g = game.value!;
  return (
    <Frame title="Paused" class="menu" onClose={close} sub={`${LEADERS[g.player].nation}, turn ${g.turn}`}>
      <Btn big kind="go" onClick={close}>Resume</Btn>
      <Btn big icon="save" onClick={() => go('saves')}>Save and load</Btn>
      <Btn big icon="gear" onClick={() => go('settings')}>Settings</Btn>
      <Btn big icon="help" onClick={() => go('help')}>How to play</Btn>
      <Btn big icon="back" onClick={quit}>Leave to title</Btn>
      <p class="hint">The game saves itself every turn.</p>
    </Frame>
  );
}
function SettingsPanel() {
  const x = settings.value;
  const [was] = useState(x.quality);
  return (
    <Frame title="Settings" icon="gear" class="prefs" onClose={close}>
      <section>
        <h3>Picture</h3>
        <div class="pref"><span>Detail<small>{x.quality === was ? 'Lower it if the picture stutters.' : 'Takes effect after a reload.'}</small></span><Choice<Detail> label="Detail" value={x.quality} onChange={(v) => setSetting('quality', v)} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }]} /></div>
        <div class="pref"><span>Text size</span><Choice label="Text size" value={x.scale} onChange={(v) => setSetting('scale', v)} options={[{ value: 0.9, label: 'Small' }, { value: 1, label: 'Normal' }, { value: 1.12, label: 'Large' }, { value: 1.25, label: 'Huge' }]} /></div>
        <label class="pref"><span>Reduce motion<small>The camera cuts instead of flying, flashes are softer, and nothing shakes or slides.</small></span><Switch label="Reduce motion" on={x.calm} onChange={(v) => setSetting('calm', v)} /></label>
      </section>
      <section>
        <h3>Sound</h3>
        <div class="pref"><span>Music</span><Slider label="Music volume" value={x.music} onChange={(v) => setSetting('music', v)} /></div>
        <div class="pref"><span>Effects</span><Slider label="Effects volume" value={x.effects} onChange={(v) => setSetting('effects', v)} /></div>
        <label class="pref"><span>Mute everything</span><Switch label="Mute everything" on={x.muted} onChange={(v) => setSetting('muted', v)} /></label>
      </section>
      <section>
        <h3>Play</h3>
        <div class="pref"><span>Pace<small>How long a turn takes to watch. Instant skips the pictures and gives you the news.</small></span><Choice<Pace> label="Pace" value={x.pace} onChange={(v) => setSetting('pace', v)} options={[{ value: 'cinematic', label: 'Cinematic' }, { value: 'brisk', label: 'Brisk' }, { value: 'instant', label: 'Instant' }]} /></div>
      </section>
    </Frame>
  );
}

// ---- saves ------------------------------------------------------------------------------------------------------
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };
const FULL = 'Could not save. The browser’s storage is full or blocked.';
const about = (x: SaveInfo) => `Turn ${x.turn}, ${people1(x.people)} people, ${x.rivals.length === 1 ? 'one rival' : `${x.rivals.length} rivals`}, ${LEVEL[x.difficulty]}${x.over ? '. Finished' : ''}`;
function Saves() {
  const g = game.value;
  const all = listSaves();
  const [sure, setSure] = useState<string | null>(null);
  const [said, say] = useState('');
  const wait = busy.value ? 'You can save when the turn is over.' : null;
  const put = (slot: Slot) => {
    if ((all.some((x) => x.slot === slot) || damaged(slot)) && sure !== `save${slot}`) { sfx('click'); setSure(`save${slot}`); return; }
    setSure(null);
    if (save(slot, g!)) { sfx('confirm'); say(`Saved in slot ${slot}.`); } else { sfx('deny'); say(FULL); }
  };
  return (
    <Frame title={g ? 'Save and load' : 'Load game'} icon="save" class="saves" onClose={close} sub={said && <span role="status">{said}</span>}>
      <ul>
        {SLOTS.map((slot) => {
          const x = all.find((y) => y.slot === slot);
          const bad = !x && damaged(slot);
          return (
            <li key={slot} class={x ? '' : 'empty'}>
              {x ? <span class="crt" style={{ '--c': colorOf(x.leader) }}><Portrait of={x.leader} bust /></span> : <i />}
              <div><b>{slot === 'auto' ? 'Autosave' : `Slot ${slot}`}{x && `: ${surname(x.leader)}`}</b>{x ? <p>{about(x)}<small>{ago(x.at)}</small></p> : <p>{bad ? 'This save is damaged and cannot be opened.' : 'Empty'}</p>}</div>
              {g && slot !== 'auto' && <Btn icon="save" sound={null} no={wait} side="left" onClick={() => put(slot)}>{sure === `save${slot}` ? 'Overwrite?' : 'Save'}</Btn>}
              {x && <Btn kind="go" onClick={() => { close(); resume(slot); }}>Load</Btn>}
              {(bad || (x && slot !== 'auto')) && <Btn kind="ghost" icon="trash" label={sure === `del${slot}` ? `Press again to delete slot ${slot} for good` : `Delete ${slot === 'auto' ? 'autosave' : `slot ${slot}`}`} on={sure === `del${slot}`} tip={sure === `del${slot}` ? 'Press again to delete for good' : 'Delete'} onClick={() => { if (sure === `del${slot}`) { erase(slot); setSure(null); } else setSure(`del${slot}`); }} />}
            </li>
          );
        })}
      </ul>
    </Frame>
  );
}
/** There is one automatic save. Before another game takes it over, offer to keep the one that is in it. */
export function Replace() {
  const x = replacing.value;
  const info = useMemo(() => (x ? atRisk() : null), [x]);
  if (!x || !info) return null;
  const free = emptySlot();
  const cancel = () => { replacing.value = null; };
  const on = (kept: Slot | null) => { cancel(); x.then(); if (kept) note(`Your other game is in slot ${kept}.`, 'good'); };
  const keep = () => { const slot = shelve(); if (slot) { sfx('confirm'); on(slot); } else { sfx('deny'); note(FULL, 'bad'); } };
  return (
    <Frame title="You have a game in progress" class="menu keep" onClose={cancel}>
      <div class="was"><span class="crt" style={{ '--c': colorOf(info.leader) }}><Portrait of={info.leader} bust /></span><div><b>{LEADERS[info.leader].nation}</b><p>{about(info)}</p></div></div>
      <p>The next game will take over its automatic save.{free ? '' : ' Your five slots are all in use, so to keep it you would have to delete one of them first.'}</p>
      {free ? <Btn big kind="go" icon="save" sound={null} onClick={keep}>Keep it in slot {free}</Btn> : <Btn big kind="go" icon="save" onClick={() => { cancel(); go('saves'); }}>See your saves</Btn>}
      <Btn big kind="danger" onClick={() => on(null)}>Lose it</Btn>
      <Btn big onClick={cancel}>Cancel</Btn>
    </Frame>
  );
}
/** Fewer than two actions is allowed, but it is usually a slip. */
export function AskEnd() {
  if (!askEnd.value) return null;
  const n = plan.value.length;
  const cancel = () => { askEnd.value = false; };
  const ready = nation(game.value!, game.value!.player).ready;
  const loses = ready && !plan.value.some((a) => a.kind === 'prepared');
  return (
    <Frame title={n ? 'One action left' : 'No orders yet'} class="menu" onClose={cancel}>
      <p>{n ? 'You can still choose a second action this turn.' : 'You have not chosen anything this turn.'}{loses && ` Your ${called(ready)} will be lost.`}</p>
      <Btn big kind="go" onClick={cancel}>Go back</Btn>
      <Btn big onClick={() => void confirm(true)}>End the turn anyway</Btn>
    </Frame>
  );
}

// ---- people -----------------------------------------------------------------------------------------------------------
const MOODS = { hates: 'hates', dislikes: 'dislikes', neutral: 'does not mind', likes: 'likes', adores: 'adores' };
function Dossier({ who }: { who: LeaderId }) {
  const g = shown.value!;
  const L = LEADERS[who], n = nation(g, who), mine = who === g.player;
  const o = opinionOf(g, who, g.player);
  const t = truceLeft(g, g.player, who);
  const books = mine ? 99 : (nation(g, g.player).intel[who] ?? 0);
  const line = useMemo(() => { const k: LineKey = !n.alive ? 'defeat' : mine ? 'winning' : o < 35 ? 'bad' : o >= 65 ? 'good' : 'neutral'; const a = L.lines[k]; return a[Math.floor(Math.random() * a.length)]!; }, [who]);
  return (
    <Frame title={`${L.title} ${L.name}`} class="dossier" onClose={close} sub={<>{L.nation}{!n.alive && ', fallen'}</>}>
      <div class="sheet" style={{ '--c': L.color }}>
        <div class="crt big"><Portrait of={who} mood={!n.alive ? 'afraid' : mine ? 'calm' : moodOf(o)} /></div>
        <div>
          <q>{line}</q>
          <p>{L.bio}</p>
          <p class="way"><b>Known for:</b> {L.way}</p>
          {!mine && n.alive && <div class="bar-row"><span>{surname(who)} {MOODS[mood(o)]} you</span><Meter value={o} max={100} color={o < 35 ? 'var(--bad)' : o >= 65 ? 'var(--good)' : 'var(--amber)'} label={`Opinion of you: ${o} of 100`} /><b>{o}</b></div>}
          {t > 0 && <p class="up"><Icon name="dove" /> Truce for {turns(t)}</p>}
          {n.ready && <p class="no"><Icon name={ITEMS[n.ready].icon} /> On the ramp: {ITEMS[n.ready].name}</p>}
        </div>
      </div>
      <div class="cols">
        <section>
          <h3>Cities <small>{people1(people(n))} people</small></h3>
          <ul class="towns">{n.cities.map((c) => <li key={c.name} class={c.pop <= 0 ? 'dead' : ''}><span>{c.name}{c.plague && <em class="no"><Icon name="plague" />Sickness</em>}</span><Meter value={c.pop} max={Math.max(c.first, c.pop)} color={L.color} label={people1(c.pop)} /><b>{c.pop > 0 ? c.pop.toFixed(1) : <Icon name="skull" />}</b></li>)}</ul>
          {!mine && n.alive && rivals(g, who).length > 1 && <><h3>What they think of the others</h3><ul class="towns">{rivals(g, who).filter((x) => x !== g.player).map((x) => <li key={x}><span>{surname(x)}</span><Meter value={opinionOf(g, who, x)} max={100} color={colorOf(x)} label={`${opinionOf(g, who, x)} of 100`} /><b>{opinionOf(g, who, x)}</b></li>)}</ul></>}
        </section>
        <section>
          <h3>{mine ? 'Your books' : 'Their books'} {books > 0 && !mine && <small>open for {turns(books)}</small>}</h3>
          {books > 0 ? (
            <>
              <p class="cash"><span>Money <b>{money(n.money)}</b></span><span>Taxes <b>{money(income(g, who))}</b></span><span>Workshops <b>{workshops(n)}</b></span><span>Propaganda <b>{n.media}</b></span></p>
              <div class="held">{LINES.map((l) => { const list = ofLine(l.id).filter((x) => has(n, x.id) || n.tech[x.id]); return <div key={l.id}><h4>{l.name}</h4><p>{list.length ? list.map((x) => <span key={x.id} class={has(n, x.id) ? 'lit' : ''}>{x.short} <b>{has(n, x.id)}</b></span>) : <span>Nothing yet</span>}</p></div>; })}</div>
            </>
          ) : <p class="closed"><Icon name="lock" />{n.alive ? 'Closed. A spy could open them.' : 'Burned.'}</p>}
        </section>
      </div>
    </Frame>
  );
}
const ask = (o: Offer) => (o.deal.type === 'truce' ? `A truce of ${turns(o.deal.turns)}${o.deal.money ? `, and ${money(o.deal.money)} for you` : ''}.` : o.deal.type === 'demand' ? `Pay ${money(o.deal.money)}, or else.` : `A gift of ${money(o.deal.money)}.`);
/** A rival on the telephone. They wait until they have an answer. */
export function Call() {
  const g = game.value!;
  const o = g.offers[0];
  const line = useMemo(() => { if (!o) return ''; const a = LEADERS[o.from].lines[o.deal.type === 'demand' ? 'demand' : o.deal.type === 'truce' ? 'peace' : 'offer']; return a[g.turn % a.length]!; }, [o?.from, o?.deal.type, g.turn]);
  if (!o || busy.value) return null;
  const L = LEADERS[o.from], no = cannotAnswer(g, o), demand = o.deal.type === 'demand';
  return (
    <section class="call plate" key={`${g.turn}${o.from}`} role="dialog" aria-label={`${L.name} is calling`} style={{ '--c': L.color }}>
      <div class="crt big"><Portrait of={o.from} mood={demand ? 'angry' : 'pleased'} /><span class="live">Live</span></div>
      <div class="words">
        <small><Icon name="phone" />{L.title} {L.name}, opinion of you {opinionOf(g, o.from, g.player)}</small>
        <q>{line}</q>
        <h2>{ask(o)}</h2>
        <p>{demand ? 'Pay, and they will think better of you. Refuse, and they will remember it.' : o.deal.type === 'truce' ? 'Neither of you can attack the other until it runs out.' : 'There is always a reason.'}</p>
        <div class="row"><Btn big kind="go" sound={null} no={no} onClick={() => respond(true)}>{demand ? 'Pay' : 'Agree'}</Btn><Btn big sound={null} onClick={() => respond(false)}>Refuse</Btn></div>
      </div>
    </section>
  );
}

// ---- the record, and the manual ------------------------------------------------------------------------------------------
function Log() {
  const g = game.value!;
  const list = [...g.log].filter((x) => !busy.value || x.turn < g.turn - 1).reverse();
  return (
    <Frame title="Log" icon="scroll" class="log" onClose={close}>
      {!list.length && <p>Nothing has happened yet. Give it a turn.</p>}
      {list.map((t) => { const ev = t.events.filter((e) => seen(g, e) && e.type !== 'offer'); return <section key={t.turn}><h3>Turn {t.turn}</h3><ul>{ev.map((e, i) => { const x = tell(g, e); return <li key={i} class={x.tone}><i style={{ background: colorOf(x.who) }} /><span>{x.text}</span>{x.number && <b>{x.number}</b>}</li>; })}</ul></section>; })}
    </Frame>
  );
}
type Page = 'start' | 'actions' | 'weapons' | 'people' | 'keys';
const PAGES: { id: Page; name: string }[] = [{ id: 'start', name: 'The basics' }, { id: 'actions', name: 'Nine actions' }, { id: 'weapons', name: 'Weapons' }, { id: 'people', name: 'Words' }, { id: 'keys', name: 'Controls' }];
const WHAT: Record<(typeof ACTIONS)[number], string> = {
  resources: 'Collect taxes. The more people you have, the more you get.',
  production: 'Build weapons, batteries, troops and spies. You keep up to four of each.',
  technology: 'Learn one new thing. Bigger weapons need the one before them first. You can build it in the same turn.',
  media: 'Thirty more propaganda power. It fades by four a turn.',
  propaganda: 'Move people from a rival city into one of yours. It is the only way to grow, and it can backfire.',
  diplomacy: 'Offer a truce, send a gift, make a demand, or spread a rumour. The odds are shown before you decide.',
  defence: 'Raise batteries for this turn. They cover all your cities, and are used up.',
  direct: 'Send troops at a city, or a spy at a rival. It happens this turn and cannot be shot down.',
  prepared: 'First put a rocket, aircraft, submarine or carrier on the ramp, where everyone can see it. The turn after, load it, choose a city and launch.',
};
const PAGE: Record<Page, () => preact.JSX.Element> = {
  start: () => <><h3>Be the last nation alive</h3><p>Every nation has an island with five cities. A city with nobody left in it is gone, and so is a nation with no cities. People do not grow back.</p><h3>A turn</h3><ol><li>Choose <b>two different actions</b> of the nine.</li><li>Press <b>Confirm</b>. Your rivals have chosen too, and everything happens at once.</li><li>Watch what it did, and choose again.</li></ol><h3>The one rule to remember</h3><p>Big weapons take two turns. This turn you put one on the ramp, next turn you launch it with a warhead or a bio load. Everyone can see what is on a ramp. So can you: when a rival has a rocket up, that is the turn for Defence.</p><h3>A good start</h3><p>Prepared attack and Resources on the first turn. Then launch, and use the second action to build what you need next.</p></>,
  actions: () => <dl>{ACTIONS.map((k) => <><dt key={k}><Icon name={ACTION_ICONS[k]} />{ACTION_NAMES[k]}</dt><dd>{WHAT[k]}</dd></>)}</dl>,
  weapons: () => <>{LINES.map((l) => <section key={l.id}><h3>{l.name}</h3><table><thead><tr><th>Name</th><th>What it does</th><th>Learn</th><th>Build</th></tr></thead><tbody>{ofLine(l.id).map((x) => <tr key={x.id}><td><b>{x.name}</b></td><td>{x.text}{x.kills ? ` ${x.kills >= 99 ? '' : `Up to ${people1(x.kills)}${x.plague ? `, then about ${people1(x.plague)} a turn` : ''}.`}` : ''}</td><td>{money(x.study)}</td><td>{money(x.cost)}</td></tr>)}</tbody></table></section>)}</>,
  people: () => <><h3>Opinion</h3><p>The number on each portrait is what that leader thinks of you, from 0 to 100. Gifts, truces and paid demands raise it. Attacks, spies who get caught and refused demands lower it. Leaders who hate you aim at you first.</p><h3>Truces</h3><p>During a truce neither side can attack the other, in any way. Use one to deal with one rival at a time.</p><h3>Calls</h3><p>Rivals may ring you with a proposal at the start of a turn. Answering is free. It does not use an action.</p></>,
  keys: () => <table><tbody>{[['1 to 9', 'Open an action. Resources and Mass media are chosen at once'], ['Space or Enter', 'Confirm the turn. While a turn plays out, hurry on'], ['Escape', 'Close what is open. While a turn plays out, skip to the end'], ['Arrows and Tab', 'Go from button to button'], ['W A S D, or drag', 'Move the map'], ['+ and −, or scroll', 'Zoom'], ['Q and E', 'Turn the map'], ['0', 'See everything'], ['H, L, M', 'How to play, the log, sound on or off'], ['On a touch screen', 'Drag to move, pinch to zoom, hold a button to read what it does']].map(([k, v]) => <tr key={k}><td><b>{k}</b></td><td>{v}</td></tr>)}</tbody></table>,
};
function Help() {
  const [at, setAt] = useState<Page>('start');
  return (
    <Frame title="How to play" icon="help" class="help" onClose={close}>
      <nav aria-label="Pages">{PAGES.map((p) => <button type="button" key={p.id} class={cx(p.id === at && 'on')} aria-current={p.id === at} onClick={() => { sfx('tick'); setAt(p.id); }}>{p.name}</button>)}</nav>
      <article key={at}>{PAGE[at]()}</article>
    </Frame>
  );
}
export function Windows() {
  const p = panel.value;
  switch (p?.id) {
    case 'help': return <Help />;
    case 'settings': return <SettingsPanel />;
    case 'saves': return <Saves />;
    case 'menu': return game.value ? <Menu /> : null;
    case 'log': return game.value ? <Log /> : null;
    case 'dossier': return shown.value && p.who ? <Dossier key={p.who} who={p.who} /> : null;
    default: return null;
  }
}
