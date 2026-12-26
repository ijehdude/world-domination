import { useState } from 'preact/hooks';
import { FACTIONS } from '../content/factions';
import { SCENARIO } from '../content/scenarios';
import { TERRAIN } from '../content/regions';
import { BUILDING_LIST, BUILDINGS, LAND_UNITS, MISSILES, SEA_UNITS, UNITS, type MissileType } from '../content/units';
import { DIFFICULTY } from '../core/rules';
import type { Difficulty } from '../core/types';
import type { Quality } from '../render/assets';
import { forgetAdvice } from '../game/advisor';
import { resume, sfx, toTitle } from '../game/controller';
import { damaged, dateText, emptySlot, erase, listSaves, save, shelve, SLOTS, type SaveInfo, type Slot } from '../game/saves';
import { setSetting, settings, type Pace } from '../game/settings';
import { busy, panel, replacing, state, toast, type PanelId } from '../game/store';
import { Btn, Choice, Frame, Icon, Slider, Switch } from './kit';
import { Portrait } from './portraits';

const close = () => { panel.value = null; };
const go = (id: PanelId) => { panel.value = { id }; };

export function Menu() {
  const s = state.value!;
  return (
    <Frame title="Paused" class="menu" onClose={close} sub={`${FACTIONS[s.player].name}, ${dateText(s.turn)}`}>
      <Btn big kind="gold" onClick={close}>Resume</Btn>
      <Btn big icon="save" onClick={() => go('saves')}>Save and load</Btn>
      <Btn big icon="gear" onClick={() => go('settings')}>Settings</Btn>
      <Btn big icon="help" onClick={() => go('codex')}>Codex</Btn>
      <Btn big icon="back" onClick={toTitle}>Leave to title</Btn>
      <p class="hint">The game saves itself every turn, and whenever you leave.</p>
    </Frame>
  );
}

export function SettingsPanel() {
  const x = settings.value;
  const [was] = useState(x.quality);
  return (
    <Frame title="Settings" icon="gear" class="prefs" onClose={close}>
      <section>
        <h3>Picture</h3>
        <div class="pref"><span>Detail<small>{x.quality === was ? 'Lower it if the globe stutters.' : 'Takes effect after a reload.'}</small></span><Choice<Quality> label="Detail" value={x.quality} onChange={(v) => setSetting('quality', v)} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }, { value: 'ultra', label: 'Ultra' }]} />{x.quality !== was && <Btn kind="gold" onClick={() => location.reload()}>Reload now</Btn>}</div>
        <div class="pref"><span>Text size</span><Choice label="Text size" value={x.scale} onChange={(v) => setSetting('scale', v)} options={[{ value: 0.9, label: 'Small' }, { value: 1, label: 'Normal' }, { value: 1.12, label: 'Large' }, { value: 1.25, label: 'Huge' }]} /></div>
        <label class="pref"><span>Reduce motion<small>The camera cuts instead of flying, flashes are softer, and nothing shakes or slides.</small></span><Switch label="Reduce motion" on={x.calm} onChange={(v) => setSetting('calm', v)} /></label>
        <label class="pref"><span>Emblems on the map<small>Mark each power with its emblem as well as its colour.</small></span><Switch label="Emblems on the map" on={x.marks} onChange={(v) => setSetting('marks', v)} /></label>
      </section>
      <section>
        <h3>Sound</h3>
        <div class="pref"><span>Music</span><Slider label="Music volume" value={x.music} onChange={(v) => setSetting('music', v)} /></div>
        <div class="pref"><span>Effects</span><Slider label="Effects volume" value={x.effects} onChange={(v) => { setSetting('effects', v); }} /></div>
        <label class="pref"><span>Mute everything</span><Switch label="Mute everything" on={x.muted} onChange={(v) => setSetting('muted', v)} /></label>
      </section>
      <section>
        <h3>Play</h3>
        <div class="pref"><span>Pace<small>How long battles and rival turns take to watch.</small></span><Choice<Pace> label="Pace" value={x.pace} onChange={(v) => setSetting('pace', v)} options={[{ value: 'cinematic', label: 'Cinematic' }, { value: 'brisk', label: 'Brisk' }, { value: 'instant', label: 'Instant' }]} /></div>
        <label class="pref"><span>Follow the action<small>Move the camera when something happens to you.</small></span><Switch label="Follow the action" on={x.follow} onChange={(v) => setSetting('follow', v)} /></label>
        <label class="pref"><span>Advice from ARGUS<small>Guidance in your first turns, and when something new happens.</small></span><Switch label="Advice from ARGUS" on={x.advice} onChange={(v) => { setSetting('advice', v); if (v) forgetAdvice(); }} /></label>
      </section>
    </Frame>
  );
}

const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };
export function Saves() {
  const s = state.value;
  const all = listSaves();
  const [sure, setSure] = useState<string | null>(null);
  const by = (slot: Slot): SaveInfo | undefined => all.find((x) => x.slot === slot);
  // A save made while rivals move would open on somebody else's turn.
  const wait = s && !s.outcome && (busy.value || s.active !== s.player) ? 'You can save when it is your turn again' : null;
  const put = (slot: Slot) => {
    if (by(slot) && sure !== `save${slot}`) { setSure(`save${slot}`); return; }
    setSure(null);
    if (save(slot, s!)) { sfx('confirm'); toast(`Saved in slot ${slot}`, 'save', 'good'); } else { sfx('deny'); toast('Could not save. The browser\u2019s storage is full or blocked', 'warning', 'bad'); }
  };
  return (
    <Frame title={s ? 'Save and load' : 'Load game'} icon="save" class="saves" onClose={close}>
      <ul>
        {SLOTS.map((slot) => {
          const x = by(slot);
          const bad = !x && damaged(slot);
          return (
            <li key={slot} class={x ? '' : 'empty'}>
              {x ? <Portrait of={x.faction} bust /> : <i />}
              <div><b>{slot === 'auto' ? 'Autosave' : `Slot ${slot}`}</b>{x ? <p>{FACTIONS[x.faction].short}, {dateText(x.turn)}. {x.regions} regions, {DIFFICULTY[x.difficulty as Difficulty]?.name ?? x.difficulty}{x.scenario ? `, ${SCENARIO[x.scenario]?.name ?? ''}` : ''}{x.over ? '. Finished' : ''}</p> : <p>{bad ? 'Damaged, and cannot be opened' : 'Empty'}</p>}{x && <small>{ago(x.at)}</small>}</div>
              {s && slot !== 'auto' && <Btn icon="save" sound={null} no={wait} side="left" onClick={() => put(slot)}>{sure === `save${slot}` ? 'Overwrite?' : 'Save'}</Btn>}
              {x && <Btn kind="gold" onClick={() => { close(); resume(slot); }}>Load</Btn>}
              {(bad || (x && slot !== 'auto')) && <Btn kind="ghost" icon="trash" label={`Delete slot ${slot}`} on={sure === `del${slot}`} tip={sure === `del${slot}` ? 'Press again to delete for good' : 'Delete'} onClick={() => { if (sure === `del${slot}`) { erase(slot); setSure(null); } else setSure(`del${slot}`); }} />}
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
  if (!x) return null;
  const free = emptySlot();
  const cancel = () => { replacing.value = null; };
  const go = (kept: Slot | null) => { cancel(); x.go(); if (kept) toast(`Your other game is in slot ${kept}`, 'save', 'good'); };
  const keep = () => { const slot = shelve(); if (slot) { sfx('confirm'); go(slot); } else { sfx('deny'); toast('Could not save. The browser\u2019s storage is full or blocked', 'warning', 'bad'); } };
  return (
    <Frame title="You have a game in progress" class="menu keep" onClose={cancel}>
      <div class="was"><Portrait of={x.info.faction} bust /><div><b>{FACTIONS[x.info.faction].name}</b><p>{dateText(x.info.turn)}. {x.info.regions} regions, {DIFFICULTY[x.info.difficulty as Difficulty]?.name ?? x.info.difficulty}{x.info.scenario ? `, ${SCENARIO[x.info.scenario]?.name ?? ''}` : ''}</p></div></div>
      <p>The game you {x.verb} now will take over its automatic save.{free ? '' : ' Your five slots are all in use, so to keep it you would have to delete one of them first.'}</p>
      {free ? <Btn big kind="gold" icon="save" sound={null} onClick={keep}>Keep it in slot {free} and {x.verb}</Btn> : <Btn big kind="gold" icon="save" onClick={() => { cancel(); panel.value = { id: 'saves' }; }}>See your saves</Btn>}
      <Btn big kind="danger" onClick={() => go(null)}>Lose it and {x.verb}</Btn>
      <Btn big onClick={cancel}>Cancel</Btn>
    </Frame>
  );
}

// ---- the manual --------------------------------------------------------------------------------------------
type Page = 'start' | 'war' | 'realm' | 'people' | 'bomb' | 'units' | 'buildings' | 'keys';
const PAGES: { id: Page; name: string }[] = [
  { id: 'start', name: 'The basics' }, { id: 'war', name: 'Fighting' }, { id: 'realm', name: 'Money and unrest' }, { id: 'people', name: 'Diplomacy and spies' }, { id: 'bomb', name: 'DEFCON and winter' }, { id: 'units', name: 'Units' }, { id: 'buildings', name: 'Buildings' }, { id: 'keys', name: 'Controls' },
];
export function Codex() {
  const [at, setAt] = useState<Page>('start');
  return (
    <Frame title="Codex" icon="help" class="codex" onClose={close}>
      <nav aria-label="Pages">{PAGES.map((p) => <button type="button" key={p.id} class={p.id === at ? 'on' : ''} aria-current={p.id === at} onClick={() => { sfx('tick'); setAt(p.id); }}>{p.name}</button>)}</nav>
      <article key={at}>{PAGE[at]()}</article>
    </Frame>
  );
}
const PAGE: Record<Page, () => preact.JSX.Element> = {
  start: () => (
    <>
      <h3>Five ways to win</h3>
      <dl>
        <dt><Icon name="flag" />Conquest</dt><dd>Hold enough of the world’s 88 regions. A standard game needs 40.</dd>
        <dt><Icon name="oil" />Hegemony</dt><dd>Control half the world’s oil and rares for five turns in a row.</dd>
        <dt><Icon name="spaceport" />Project OLYMPUS</dt><dd>Build three stages at a Spaceport, then hold it for five turns while everybody tries to stop you.</dd>
        <dt><Icon name="gavel" />Supreme Chancellor</dt><dd>From the third year the World Council may vote its best-regarded member into power.</dd>
        <dt><Icon name="skull" />Survival</dt><dd>Be the last power standing.</dd>
      </dl>
      <h3>A turn</h3>
      <p>One turn is one month. Recruiting, building, moving, research and talking are free, as long as you can pay. Attacks, air strikes, naval battles and orbital shots each take one <b>Order</b>, and you start with three. Orders do not carry over, so use them.</p>
      <p>A good first turn: pick something to research, recruit in a border region, take the weakest independent neighbour, and sign a trade pact with whoever likes you.</p>
    </>
  ),
  war: () => (
    <>
      <h3>Attacking</h3>
      <p>Select a region of yours and then a red one, or select any target and choose Attack. Either opens the planner. You can attack overland, across a marked strait, or from the sea if you have warships there. Every neighbouring region that can reach the target may join in. The planner shows your odds before you commit.</p>
      <p>Win and the survivors move in. They cannot act again that turn, so leave someone at home.</p>
      <h3>What moves the odds</h3>
      <ul><li>Numbers, and the right troops for the ground. Armor hates mountains and jungle.</li><li>Fortresses, at 30% defence per level.</li><li>Air Wings within two regions, and warships offshore.</li><li>Attacking from several sides at once.</li><li>Oil. Engines without fuel fight at 60%.</li></ul>
      <h3>Tactics</h3>
      <p><b>Probe</b> breaks off early if it goes badly. <b>Assault</b> presses on. <b>All-out</b> hits harder and does not come back.</p>
      <h3>Terrain</h3>
      <table><thead><tr><th>Ground</th><th>Defenders</th><th>Armor</th></tr></thead><tbody>{Object.values(TERRAIN).map((t) => <tr key={t.name}><td>{t.name}</td><td>+{Math.round(t.defense * 100)}%</td><td>{Math.round(t.armor * 100)}%</td></tr>)}</tbody></table>
    </>
  ),
  realm: () => (
    <>
      <h3>Four things to run out of</h3>
      <dl>
        <dt><Icon name="funds" />Funds</dt><dd>From industry, factories, trade and whole theatres. Below zero, soldiers go home.</dd>
        <dt><Icon name="oil" />Oil</dt><dd>Keeps armor, aircraft and ships moving. Take oil regions, drill, or buy it on the world market.</dd>
        <dt><Icon name="rares" />Rares</dt><dd>Warheads, Titans, satellites and OLYMPUS all need them.</dd>
        <dt><Icon name="influence" />Influence</dt><dd>Pays for agents, state visits, votes, and annexing independent regions without a shot.</dd>
      </dl>
      <h3>Unrest</h3>
      <p>Conquered people are not grateful. Unrest cuts a region’s output, stops recruiting at 50, and may become a revolt at 80. Infantry in the region, a Media Centre and time all calm it down.</p>
    </>
  ),
  people: () => (
    <>
      <h3>Opinion</h3>
      <p>Every leader has an opinion of you from −100 to +100, and will tell you exactly why if you point at it. Gifts, trade, common enemies and state visits raise it. Broken treaties, spies and being too close to winning lower it. Everybody remembers a betrayal, including people it did not happen to.</p>
      <h3>Offers</h3>
      <p>Each proposal shows their reasoning before you make it. If they are not convinced, change the terms or their mind.</p>
      <h3>Spies</h3>
      <p>Agents rest for three turns after a job. Infiltrate first: it shows you all their regions and makes everything after it easier. Being caught costs you their friendship.</p>
      <h3>The World Council</h3>
      <p>Meets every eight turns. Votes follow size and standing, and influence buys more of them.</p>
    </>
  ),
  bomb: () => (
    <>
      <h3>World tension</h3>
      <p>Wars, missiles and spies push tension up. As it rises, DEFCON falls, and heavier weapons unlock for everyone at once.</p>
      <table><thead><tr><th>Weapon</th><th>Unlocks at</th><th>Nuclear winter</th></tr></thead><tbody>{(Object.keys(MISSILES) as MissileType[]).map((m) => <tr key={m}><td>{MISSILES[m].name}</td><td>DEFCON {MISSILES[m].defcon}</td><td>{MISSILES[m].winter ? `+${MISSILES[m].winter}%` : 'None'}</td></tr>)}</tbody></table>
      <p>Missiles launch on your turn and land at the start of your next one, so the target has one turn to answer. Air Shields may shoot them down.</p>
      <h3>Nuclear winter</h3>
      <p>Each warhead darkens the sky. Harvests and incomes fall for everybody. At 100% there is nothing left to win, and nobody does.</p>
    </>
  ),
  units: () => (
    <table class="wide"><thead><tr><th>Unit</th><th>Attack</th><th>Defence</th><th>Health</th><th>Cost</th><th>Upkeep</th></tr></thead><tbody>{[...LAND_UNITS, ...SEA_UNITS].map((u) => { const x = UNITS[u]; return <tr key={u}><td><b><Icon name={u} />{x.name}</b><small>{x.blurb}</small></td><td>{x.atk}</td><td>{x.def}</td><td>{x.hp}</td><td>{x.cost}{x.rares ? ` + ${x.rares} rares` : ''}</td><td>{x.upkeep}{x.oil ? ` + ${x.oil} oil` : ''}</td></tr>; })}</tbody></table>
  ),
  buildings: () => (
    <table class="wide"><thead><tr><th>Building</th><th>Effect</th><th>Cost</th></tr></thead><tbody>{BUILDING_LIST.map((b) => { const x = BUILDINGS[b]; return <tr key={b}><td><b><Icon name={b} />{x.name}</b><small>{x.blurb}</small></td><td>{x.effect}</td><td>{x.cost}{x.rares ? ` + ${x.rares} rares` : ''}</td></tr>; })}</tbody></table>
  ),
  keys: () => (
    <table class="wide keys"><tbody>
      {[
        ['Drag, or W A S D', 'Move the globe'], ['Scroll, or + and −', 'Zoom'], ['Middle-drag, or Q and E', 'Turn the view'], ['Click', 'Select. With an army selected, click a red region to attack it'], ['Right-click', 'Send the selected army or fleet there'], ['Shift-click + or −', 'All or none'],
        ['Space', 'End turn'], ['Tab, or N', 'Next army or fleet with something to do. While you choose a target, the next target'], ['Enter', 'Step into the open panel, or choose the target you are looking at'], ['Arrows and Tab', 'Go from button to button in panels, windows and menus'], ['F', 'Your capital'], ['1 to 6', 'Diplomacy, Research, Economy, Shadow, Arsenal, Council'], ['Z', 'Undo the last order that has not touched a rival'], ['L', 'Chronicle'], ['H', 'Codex'], ['M', 'Mute'], ['Esc', 'Cancel, close, or pause'],
      ].map(([k, v]) => <tr key={k}><td><b>{k}</b></td><td>{v}</td></tr>)}
      <tr><td><b>On a touch screen</b></td><td>Drag with one finger, pinch to zoom, twist to turn, double-tap to dive in. Tap a number to see where it comes from, and hold a button to read what it does</td></tr>
    </tbody></table>
  ),
};
