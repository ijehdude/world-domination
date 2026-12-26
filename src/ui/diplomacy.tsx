import { useMemo, useState } from 'preact/hooks';
import { FACTIONS, type FactionId, type LineKey, type Personality } from '../content/factions';
import type { IconName } from '../content/icons';
import { CHARM_COST } from '../core/check';
import { mood as moodOf, opinion, opinionLines, warScore, weigh } from '../core/diplomacy';
import { LINKS } from '../core/map';
import { allied, atWar, enemies, fac, NOTICE, pact, regionName, regionsOf, resourceShare, rivals, tradeValue } from '../core/rules';
import type { Command, GameState, ProposalKind } from '../core/types';
import { dispatch, goto, why } from '../game/controller';
import { touch } from '../game/settings';
import { panel, speech, state } from '../game/store';
import { Btn, colorOf, cx, Frame, Icon, lasts, Lines, Meter, percent, signed, Slider, Tip } from './kit';
import { Emblem, Portrait, type Mood } from './portraits';

const close = () => { panel.value = null; };
const pickLine = (f: FactionId, k: LineKey, n: number) => { const a = FACTIONS[f].lines[k]; return a[n % a.length]!; };

export function Diplomacy() {
  const s = state.value!;
  const me = s.player;
  const all = s.order.filter((f) => f !== me);
  const at = panel.value?.faction ?? all.filter((f) => fac(s, f).alive).sort((a, b) => Number(atWar(s, me, b)) - Number(atWar(s, me, a)) || regionsOf(s, b).length - regionsOf(s, a).length)[0] ?? all[0]!;
  return (
    <Frame title="Diplomacy" icon="handshake" sub={`${touch() ? 'Tap' : 'Point at'} any number to see the reasons behind it.`} onClose={close} class="diplo">
      <nav class="court" aria-label="Leaders">
        {all.map((f) => {
          const F = fac(s, f);
          const v = opinion(s, f, me);
          return (
            <button type="button" key={f} class={cx(f === at && 'on', !F.alive && 'dead')} style={{ '--c': FACTIONS[f].color }} aria-pressed={f === at} onClick={() => { speech.value = null; panel.value = { id: 'diplomacy', faction: f }; }}>
              <Portrait of={f} bust />
              <span><b>{FACTIONS[f].short}</b><small>{!F.alive ? 'Eliminated' : atWar(s, me, f) ? 'At war with you' : pact(s, me, f).ally ? 'Ally' : moodOf(v)}</small></span>
              {F.alive && <em class={v > 0 ? 'up' : v < 0 ? 'down' : ''}>{signed(v)}</em>}
            </button>
          );
        })}
      </nav>
      <Leader key={at} s={s} f={at} />
    </Frame>
  );
}

const TRAIT: Record<keyof Personality, [string, string]> = {
  aggression: ['Quick to war', 'Slow to war'], expansion: ['Hungry for land', 'Content with their borders'], treachery: ['Breaks promises', 'Keeps their word'], diplomacy: ['Loves a treaty', 'Distrusts treaties'], nukes: ['Fond of the bomb', 'Hates the bomb'], economy: ['Builds first', 'Neglects the books'], science: ['Values science', 'Unscientific'], covert: ['Spies on everyone', 'Plays it straight'], naval: ['Rules the waves', 'No sailor'],
};
/** Their three strongest leanings, in words. */
const character = (f: FactionId) => (Object.entries(FACTIONS[f].ai) as [keyof Personality, number][]).map(([k, v]) => ({ t: TRAIT[k][v > 0.5 ? 0 : 1], d: Math.abs(v - 0.5) })).sort((a, b) => b.d - a.d).slice(0, 3).map((x) => x.t);

type Deal = ProposalKind | 'gift' | 'charm' | 'denounce' | 'declare';
const DEALS: { id: Deal; name: string; icon: IconName; text: (s: GameState, f: FactionId) => string }[] = [
  { id: 'peace', name: 'Offer peace', icon: 'dove', text: () => 'End the war, with an eight-turn truce. Money and land help them agree.' },
  { id: 'trade', name: 'Trade pact', icon: 'trade', text: (s, f) => `Worth about ${tradeValue(s, s.player, f) * (s.player === 'syndicate' ? 2 : 1)} funds a turn to you and ${tradeValue(s, s.player, f) * (f === 'syndicate' ? 2 : 1)} to them, and half a point of influence.` },
  { id: 'nap', name: 'Non-aggression pact', icon: 'shield', text: () => 'Neither side attacks the other for twelve turns. Breaking it is remembered by everybody.' },
  { id: 'alliance', name: 'Alliance', icon: 'handshake', text: () => 'You trade, share what you see, and are called to each other\u2019s wars.' },
  { id: 'joinwar', name: 'Join our war', icon: 'attack', text: (s, f) => `Ask them to declare war on someone you are already fighting.${allied(s, f, s.player) ? ' They are your ally: if they refuse, that is over.' : ''}` },
  { id: 'gift', name: 'Send a gift', icon: 'gift', text: () => 'Money buys warmth, with diminishing returns. They will not say so.' },
  { id: 'charm', name: 'State visit', icon: 'star', text: () => `Dinner, speeches and a very long handshake. Costs ${CHARM_COST} influence, once a turn.` },
  { id: 'demand', name: 'Demand tribute', icon: 'funds', text: () => 'Pay, or else. Works on the weak and the frightened. They will not forget it.' },
  { id: 'denounce', name: 'Denounce', icon: 'news', text: () => 'Say what everyone is thinking. Their enemies will like you more. They will not.' },
  { id: 'declare', name: 'Declare war', icon: 'attack', text: (s, f) => (pact(s, s.player, f).ally || pact(s, s.player, f).nap >= s.turn ? 'You have a treaty with them. Break it, and every power will trust you less for years.' : 'Your armies may enter their territory at once. So may theirs.') },
];

function Leader({ s, f }: { s: GameState; f: FactionId }) {
  const me = s.player;
  const F = fac(s, f);
  const I = FACTIONS[f];
  const p = pact(s, me, f);
  const war = atWar(s, me, f);
  const v = opinion(s, f, me);
  const lines = opinionLines(s, f, me);
  const said = speech.value?.faction === f ? speech.value : null;
  const greet = pickLine(f, !F.alive ? 'defeat' : war ? 'greet_war' : v >= 20 ? 'greet_good' : v <= -25 ? 'greet_bad' : 'greet_neutral', s.turn + s.seed);
  const look: Mood = said?.mood ?? (!F.alive ? 'afraid' : war ? 'angry' : v >= 20 ? 'pleased' : 'calm');
  const [deal, setDeal] = useState<Deal>(war ? 'peace' : p.trade ? (p.nap >= s.turn || p.ally ? 'gift' : 'nap') : 'trade');
  const foes = enemies(s, f);
  const friends = rivals(s, f).filter((x) => allied(s, f, x));
  const seen = DEALS.filter((d) => (d.id === 'peace' ? war : war ? false : d.id === 'joinwar' ? enemies(s, me).some((x) => x !== f) : d.id === 'alliance' ? !p.ally : d.id === 'trade' ? !p.trade : d.id === 'nap' ? !p.ally && p.nap < s.turn : true));
  const cur = seen.find((d) => d.id === deal) ?? seen[0];
  return (
    <div class="leader" style={{ '--c': I.color }}>
      <div class="face">
        <Portrait of={f} mood={look} />
        <blockquote key={said?.line ?? greet}>{said?.line ?? greet}</blockquote>
      </div>
      <div class="dossier">
        <header><span class="em"><Emblem of={f} /></span><div><h3>{I.leader}</h3><p>{I.title}, {I.name}</p></div></header>
        <p class="nature">{character(f).join('. ')}.</p>
        <div class="stats">
          <span><b>{regionsOf(s, f).length}</b> regions</span><span><b>{F.techs.length}</b> technologies</span><span><b>{percent(resourceShare(s, f))}</b> of resources</span>
          {(foes.length > 0 || friends.length > 0) && <span class="ties">{foes.map((x) => <Tip key={x} tip={<p>At war with {x === me ? 'you' : FACTIONS[x].short}</p>}><i style={{ color: colorOf(x) }} class="foe"><Emblem of={x} /></i></Tip>)}{friends.map((x) => <Tip key={x} tip={<p>Allied with {x === me ? 'you' : FACTIONS[x].short}</p>}><i style={{ color: colorOf(x) }}><Emblem of={x} /></i></Tip>)}</span>}
        </div>
        {F.alive && (
          <Tip block side="bottom" tip={<Lines title={`${I.leader} on you`} lines={lines} total={v} />}>
            <div class="esteem" tabIndex={0}><span>Opinion of you</span><b class={v > 0 ? 'up' : v < 0 ? 'down' : ''}>{moodOf(v)} ({signed(v)})</b><div class="scale"><i style={{ left: `${(v + 100) / 2}%` }} /></div></div>
          </Tip>
        )}
        {(p.trade || p.nap >= s.turn || p.ally || war || p.truce > s.turn) && (
          <ul class="treaties">
            {war && <li class="war"><Icon name="attack" />At war since turn {p.war}<Tip tip={<p>Above zero, you are winning.</p>}><b>War score {signed(Math.round(warScore(s, me, f)))}</b></Tip></li>}
            {p.ally && <li><Icon name="handshake" />Alliance<Btn kind="ghost" side="left" tip={<p>They get {NOTICE} turns’ notice. Strike before it runs out and the world will call it a betrayal.</p>} onClick={() => void dispatch({ type: 'cancel', to: f, kind: 'alliance' })}>End</Btn></li>}
            {p.nap >= s.turn && !p.ally && <li><Icon name="shield" />Non-aggression pact, {lasts(p.nap - s.turn)}<Btn kind="ghost" side="left" no={why({ type: 'cancel', to: f, kind: 'nap' })} tip={<p>They get {NOTICE} turns’ notice. Strike before it runs out and the world will call it a betrayal.</p>} onClick={() => void dispatch({ type: 'cancel', to: f, kind: 'nap' })}>End</Btn></li>}
            {p.trade && <li><Icon name="trade" />Trade pact<Btn kind="ghost" onClick={() => void dispatch({ type: 'cancel', to: f, kind: 'trade' })}>End</Btn></li>}
            {p.truce > s.turn && <li><Icon name="dove" />Truce for {p.truce - s.turn} more turns</li>}
          </ul>
        )}
        {F.alive && cur && (
          <div class="table">
            <ul class="deals">{seen.map((d) => <li key={d.id}><button type="button" class={cx(cur.id === d.id && 'on', d.id === 'declare' && 'hot')} aria-pressed={cur.id === d.id} onClick={() => setDeal(d.id)}><Icon name={d.icon} />{d.name}</button></li>)}</ul>
            <Terms key={cur.id} s={s} f={f} deal={cur} />
          </div>
        )}
      </div>
    </div>
  );
}

function Terms({ s, f, deal }: { s: GameState; f: FactionId; deal: (typeof DEALS)[number] }) {
  const me = s.player;
  const F = fac(s, me);
  const foes = enemies(s, me).filter((x) => x !== f);
  const [amount, setAmount] = useState(deal.id === 'demand' ? 40 : deal.id === 'gift' ? Math.min(50, Math.floor(F.funds / 10) * 10) : 0);
  const [against, setAgainst] = useState<FactionId | undefined>(foes[0]);
  const [cede, setCede] = useState<string[]>([]);
  const border = useMemo(() => regionsOf(s, me).filter((id) => id !== F.capital && LINKS[id]!.some((l) => s.regions[l.to]!.owner === f)), [s.turn, s.log.length]);
  const proposal = (['peace', 'trade', 'nap', 'alliance', 'joinwar', 'demand'] as Deal[]).includes(deal.id);
  const cmd: Command = deal.id === 'gift' ? { type: 'gift', to: f, amount } : deal.id === 'charm' ? { type: 'charm', to: f } : deal.id === 'denounce' ? { type: 'denounce', to: f } : deal.id === 'declare' ? { type: 'declare', on: f }
    : { type: 'propose', to: f, kind: deal.id as ProposalKind, amount, ...(against && deal.id === 'joinwar' ? { against } : {}), ...(cede.length && deal.id === 'peace' ? { cede } : {}) };
  const no = why(cmd);
  const w = proposal ? weigh(s, f, me, deal.id as ProposalKind, { amount, ...(against ? { against } : {}), ...(cede.length ? { cede } : {}) }) : null;
  const money = deal.id === 'peace' || deal.id === 'joinwar' || deal.id === 'gift' ? Math.max(0, Math.floor(F.funds / 10) * 10) : deal.id === 'demand' ? 200 : 0;
  return (
    <div class="terms">
      <p>{deal.text(s, f)}</p>
      {deal.id === 'joinwar' && <div class="against">{foes.map((x) => <button type="button" key={x} class={x === against ? 'on' : ''} style={{ '--c': colorOf(x) }} onClick={() => setAgainst(x)}><i><Emblem of={x} /></i>{FACTIONS[x].short}</button>)}</div>}
      {money > 0 && <label class="sum"><span>{deal.id === 'demand' ? 'Demand' : 'Offer'}</span><Slider label="Funds" min={deal.id === 'gift' || deal.id === 'demand' ? 10 : 0} max={money} step={10} value={Math.min(amount, money)} onChange={setAmount} /><b><Icon name="funds" />{amount}</b></label>}
      {deal.id === 'peace' && border.length > 0 && <div class="cede"><span>Give up</span>{border.slice(0, 5).map((id) => <button type="button" key={id} class={cede.includes(id) ? 'on' : ''} aria-pressed={cede.includes(id)} onClick={() => setCede(cede.includes(id) ? cede.filter((x) => x !== id) : [...cede, id])}>{regionName(id)}</button>)}</div>}
      {w && (
        <div class="verdict-box">
          <Tip block side="left" tip={<Lines title="Their reasoning" lines={w.lines} total={Math.round(w.score)} note={w.yes ? 'At zero or above, they agree.' : 'They agree at zero or above.'} />}>
            <div tabIndex={0}><Icon name={w.yes ? 'check' : 'close'} /><b class={w.yes ? 'up' : 'down'}>{w.yes ? 'They will accept' : w.score > -12 ? 'They are tempted' : w.score > -40 ? 'They will refuse' : 'Not a chance'}</b><Meter value={Math.max(0, Math.min(100, w.score + 60))} max={120} marks={[60]} color={w.yes ? 'var(--good)' : 'var(--bad)'} /></div>
          </Tip>
          <ul>{[...w.lines].sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 4).map((l) => <li key={l.label}><span>{l.label}</span><b class={l.value > 0 ? 'up' : 'down'}>{signed(l.value)}</b></li>)}</ul>
        </div>
      )}
      <Btn big kind={deal.id === 'declare' || deal.id === 'demand' ? 'danger' : 'gold'} icon={deal.icon} no={no} sound={null} onClick={() => { if (deal.id === 'declare') { void dispatch(cmd).then(() => { const id = regionsOf(s, f)[0]; if (id) goto(id); }); close(); } else void dispatch(cmd); }}>
        {deal.id === 'gift' ? 'Send it' : deal.id === 'charm' ? 'Visit' : deal.id === 'denounce' ? 'Denounce them' : deal.id === 'declare' ? 'Declare war' : deal.id === 'demand' ? 'Make the demand' : 'Propose'}
      </Btn>
    </div>
  );
}
