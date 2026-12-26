import { useState } from 'preact/hooks';
import { COUNCIL_EVERY, CHANCELLOR_FROM, motion, RESOLUTIONS } from '../content/council';
import { FACTIONS, type FactionId } from '../content/factions';
import { OP_LIST, OPS } from '../content/ops';
import { BRANCHES, TECH, techAt, type BranchId } from '../content/techs';
import { MISSILES, type MissileType } from '../content/units';
import { covertCost, marketPrice } from '../core/check';
import { covertChance, covertLines, opinion } from '../core/diplomacy';
import { agentsOf, atWar, books, canResearch, count, defcon, fac, has, HEGEMONY_SHARE, HEGEMONY_TURNS, living, missileCost, OLYMPUS_COST, OLYMPUS_TECHS, OLYMPUS_TURNS, regionName, regionsOf, resourceShare, rivals, SAT_COST, silos, spaceport, techCost, yieldOf } from '../core/rules';
import type { GameState, Satellite, Tone } from '../core/types';
import { aiVote, councilTally, seatsOf, SPEND_PER_VOTE, withdraws } from '../core/world';
import { dispatch, goto, setMode, sfx, stage, why } from '../game/controller';
import { dateText } from '../game/saves';
import { panel, state } from '../game/store';
import { Btn, Choice, colorOf, Cost, cx, Frame, Icon, Lines, Meter, percent, signed, Slider, Tip } from './kit';
import { Emblem, Portrait } from './portraits';

const close = () => { panel.value = null; };

// ---- research ------------------------------------------------------------------------------------------
export function Research() {
  const s = state.value!;
  const me = s.player;
  const F = fac(s, me);
  const rate = Math.max(0.1, books(s, me).net.science);
  const cur = F.research ? TECH[F.research]! : null;
  return (
    <Frame title="Research" icon="science" class="tech" onClose={close} sub={cur ? `${cur.name}: ${Math.floor(F.progress)} of ${techCost(s, me, cur.id)}, at ${rate.toFixed(0)} science a turn` : `Choose what to study. You make ${rate.toFixed(0)} science a turn${F.progress > 0 ? `, with ${Math.floor(F.progress)} banked` : ''}.`}>
      <div class="tree">
        {(Object.keys(BRANCHES) as BranchId[]).map((b) => (
          <section key={b}>
            <h3>{BRANCHES[b].name}</h3><p>{BRANCHES[b].blurb}</p>
            <ol>
              {[1, 2, 3, 4, 5, 6].map((tier) => {
                const t = techAt(b, tier);
                const known = has(s, me, t.id);
                const open = canResearch(s, me, t.id);
                const now = F.research === t.id;
                const cost = techCost(s, me, t.id);
                const who = rivals(s, me).filter((x) => has(s, x, t.id));
                const turns = Math.max(1, Math.ceil((cost - F.progress) / rate));
                return (
                  <li key={t.id}>
                    <Tip side={b === 'shadow' ? 'left' : 'right'} tip={<><h4>{t.name}</h4><p>{t.effect}.</p><p class="q">{t.quote}</p>{!known && <p>{cost} science{who.length ? `, ${who.length * 6}% off because others already know it` : ''}. About {turns} turn{turns === 1 ? '' : 's'}.</p>}{t.also && !has(s, me, t.also) && <p class="no">Also requires {TECH[t.also]!.name}</p>}{!known && !open && !(t.also && !has(s, me, t.also)) && <p class="no">Research the tier above first</p>}</>}>
                      <button type="button" class={cx('node', known && 'known', open && 'open', now && 'now')} aria-disabled={!open} onClick={() => { if (open && !now) { sfx('confirm'); void dispatch({ type: 'research', tech: t.id }); } }}>
                        <b>{t.name}</b><small>{t.effect}</small>
                        <span>{known ? 'Known' : now ? `${turns} turn${turns === 1 ? '' : 's'} left` : `${cost}`}</span>
                        {who.length > 0 && <em>{who.map((x) => <i key={x} style={{ background: colorOf(x) }} />)}</em>}
                        {now && <u style={{ width: `${Math.min(100, (F.progress / cost) * 100)}%` }} />}
                      </button>
                    </Tip>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
    </Frame>
  );
}

// ---- spies ------------------------------------------------------------------------------------------------
export function Shadow() {
  const s = state.value!;
  const me = s.player;
  const F = fac(s, me);
  const all = rivals(s, me);
  const [target, setTarget] = useState<FactionId>(panel.value?.faction && all.includes(panel.value.faction) ? panel.value.faction : (all.find((x) => atWar(s, me, x)) ?? all[0]!));
  const [blame, setBlame] = useState<FactionId | null>(null);
  if (!target) return null;
  const intel = F.intel[target] ?? 0;
  return (
    <Frame title="Shadow Operations" icon="agent" class="shadow" onClose={close} sub={`${F.agents} of ${agentsOf(s, me)} agents free. ${F.busy.length ? `The next returns in ${Math.max(1, Math.min(...F.busy) - s.turn)} turns.` : 'Each rests three turns after a job.'}`}>
      <div class="marks" role="radiogroup" aria-label="Target">{all.map((x) => <button type="button" role="radio" aria-checked={x === target} key={x} class={x === target ? 'on' : ''} style={{ '--c': colorOf(x) }} onClick={() => { sfx('tick'); setTarget(x); }}><Portrait of={x} bust /><span>{FACTIONS[x].short}</span></button>)}</div>
      {intel > s.turn && <p class="known"><Icon name="eye" />Our people are inside. You can see all of their regions for {intel - s.turn} more turns.</p>}
      <ul class="ops">
        {OP_LIST.map((op) => {
          const O = OPS[op];
          const base = O.chance;
          const p = covertChance(s, me, target, base);
          const pick = O.needs === 'region';
          const no = pick ? (F.agents < 1 ? 'No agents available' : F.influence < covertCost(me, op) ? `Needs ${covertCost(me, op)} influence` : null) : why({ type: 'covert', op, target, ...(blame ? { other: blame } : {}) });
          return (
            <li key={op}>
              <div><h3>{O.name}</h3><p>{O.effect}.</p><p class="q">{O.blurb}</p>
                {O.needs === 'other' && <div class="against">{all.filter((x) => x !== target).map((x) => <button type="button" key={x} class={x === blame ? 'on' : ''} style={{ '--c': colorOf(x) }} onClick={() => setBlame(x)}><i><Emblem of={x} /></i>{FACTIONS[x].short}</button>)}</div>}
              </div>
              <Tip side="left" tip={<Lines title="Chance of success" lines={covertLines(s, me, target, base)} scale={100} unit="%" total={p} note="Failure costs the influence. Being caught costs the friendship." />}><b class="chance" tabIndex={0} style={{ color: p >= 0.65 ? 'var(--good)' : p >= 0.45 ? 'var(--gold)' : 'var(--bad)' }}>{percent(p)}</b></Tip>
              <Btn kind="gold" no={no} side="left" sound={null} onClick={() => { if (pick) { close(); setMode({ kind: 'covert', op, target }); goto_(s, target); } else void dispatch({ type: 'covert', op, target, ...(blame && O.needs === 'other' ? { other: blame } : {}) }); }}>{pick ? 'Choose region' : 'Go'} <Cost influence={covertCost(me, op)} have={F} /></Btn>
            </li>
          );
        })}
      </ul>
    </Frame>
  );
}
/** Look at a power without disturbing the current mode. */
const goto_ = (s: GameState, f: FactionId) => { void stage.view?.focus(fac(s, f).capital, { dist: 0.95 }); };

// ---- the big red buttons --------------------------------------------------------------------------------------
export function Arsenal() {
  const s = state.value!;
  const me = s.player;
  const F = fac(s, me);
  const n = silos(s, me);
  const port = spaceport(s, me);
  const SATS: { id: Satellite; name: string; text: string }[] = [{ id: 'recon', name: 'Recon satellite', text: 'See every army on Earth, and count every submarine' }, { id: 'aegis', name: 'Aegis shield', text: 'A chance to stop any missile aimed at you' }, { id: 'lance', name: 'Orbital Lance', text: 'Burns an army from orbit every third turn. Cannot be stopped' }];
  const next = Math.min(3, F.olympus + 1);
  const noOlympus = why({ type: 'olympus' });
  return (
    <Frame title="Arsenal" icon="nuke" class="arsenal" onClose={close} sub={n ? `${n} launch site${n === 1 ? '' : 's'}. Fired ${F.launched} of ${n} this turn. Storing ${count(F.arsenal)} of ${n * 3}.` : 'Build a Missile Silo to store and launch missiles.'}>
      <div class="halves">
        <section>
          <h3>Missiles</h3>
          <ul class="arms">
            {(Object.keys(MISSILES) as MissileType[]).map((m) => {
              const M = MISSILES[m];
              const locked = defcon(s) > M.defcon;
              return (
                <li key={m}>
                  <Icon name={m} />
                  <div><h4>{M.name}</h4><p>{M.effect.replace(/\.$/, '')}.{M.winter ? ` Adds ${M.winter}% nuclear winter.` : ''}</p>{locked && <p class="no">Locked until DEFCON {M.defcon}</p>}</div>
                  <b>{F.arsenal[m]}</b>
                  <Btn no={why({ type: 'arm', missile: m })} side="left" tip={<p class="q">{M.blurb}</p>} sound={null} onClick={() => void dispatch({ type: 'arm', missile: m })}>Build <Cost {...missileCost(s, me, m)} have={F} /></Btn>
                  <Btn kind="danger" icon="target" label={`Target ${M.name}`} no={F.arsenal[m] < 1 ? 'None in the arsenal' : locked ? `Locked until DEFCON ${M.defcon}` : F.launched >= n ? 'Every silo has fired this turn' : !rivals(s, me).some((x) => atWar(s, me, x)) ? 'You are not at war with anyone' : null} side="left" onClick={() => { close(); setMode({ kind: 'missile', missile: m }); }} />
                </li>
              );
            })}
          </ul>
          {s.strikes.length > 0 && <><h3>In the air</h3><ul class="flights">{s.strikes.map((k) => <li key={k.id}><Icon name="nuke" /><button type="button" onClick={() => { close(); goto(k.target); }}>{FACTIONS[k.by].short} to {regionName(k.target)}</button><span>lands at the start of {k.by === me ? 'your' : 'their'} next turn</span></li>)}</ul></>}
        </section>
        <section>
          <h3>Orbit</h3>
          <ul class="arms">
            {SATS.map((x) => <li key={x.id}><Icon name={x.id === 'lance' ? 'lance' : x.id === 'aegis' ? 'shield' : 'satellite'} /><div><h4>{x.name}</h4><p>{x.text}.</p></div>{F.sats[x.id] ? <span class="up">In orbit</span> : <Btn no={why({ type: 'satellite', kind: x.id })} side="left" sound={null} onClick={() => { close(); void dispatch({ type: 'satellite', kind: x.id }); }}>Launch <Cost {...SAT_COST[x.id]} have={F} /></Btn>}{F.sats.lance && x.id === 'lance' && <Btn kind="danger" icon="target" label="Fire the Lance" no={F.lanceReady > s.turn ? `Recharging. Ready in ${F.lanceReady - s.turn} turns` : F.orders < 1 ? 'No Orders left this turn' : null} side="left" onClick={() => { close(); setMode({ kind: 'lance' }); }} />}</li>)}
          </ul>
          <div class={cx('olympus', F.olympus >= 3 && 'done')}>
            <h3>Project OLYMPUS</h3>
            <p>A ring of lances with one owner. Three stages, {OLYMPUS_TURNS} turns each, built at your Spaceport{port ? ` in ${regionName(port)}` : ''}. Hold it for five turns afterwards and nobody can argue with you again. They will try.</p>
            <ol>{[1, 2, 3].map((x) => <li key={x} class={x <= F.olympus ? 'on' : x === next && F.olympusDue ? 'now' : ''}><i />{x === next && F.olympusDue ? `${F.olympusDue - s.turn} turns` : `Stage ${x}`}</li>)}</ol>
            {F.doomsday ? <p class="up">Fires in {F.doomsday - s.turn} turns. Hold {F.olympusAt ? regionName(F.olympusAt) : 'the Spaceport'}.</p> : <Btn big kind="gold" icon="spaceport" no={noOlympus} side="left" tip={<p>Requires Orbital Industry, a Spaceport and {OLYMPUS_TECHS} technologies.</p>} sound={null} onClick={() => void dispatch({ type: 'olympus' })}>Begin stage {next} <Cost {...OLYMPUS_COST} have={F} /></Btn>}
          </div>
        </section>
      </div>
    </Frame>
  );
}

// ---- the World Council ----------------------------------------------------------------------------------------------
export function Council() {
  const s = state.value!;
  const c = s.council;
  const me = s.player;
  const F = fac(s, me);
  const [spend, setSpend] = useState(0);
  const until = COUNCIL_EVERY - (s.turn % COUNCIL_EVERY);
  if (!c) {
    const would = living(s).filter((x) => x !== me);
    const votes = would.map((x) => ({ x, v: aiVote(s, x, { resolution: 'chancellor', target: me, turn: s.turn }), w: seatsOf(s, x) }));
    const yes = votes.filter((v) => v.v === 'yes').reduce((a, v) => a + v.w, 0);
    const tot = votes.reduce((a, v) => a + v.w, 0);
    return (
      <Frame title="World Council" icon="gavel" class="council" onClose={close} sub={`Next session in ${until} turn${until === 1 ? '' : 's'}.`}>
        <div class="halves">
          <section>
            <h3>In force</h3>
            {s.effects.length ? <ul class="acts-list">{s.effects.map((e, i) => <li key={i}><b>{RESOLUTIONS[e.id]?.name ?? e.id}{e.target ? `: ${FACTIONS[e.target].short}` : ''}</b><span>{e.until - s.turn} turns left</span><p>{RESOLUTIONS[e.id]?.effect.replaceAll('{target}', e.target ? FACTIONS[e.target].short : '')}</p></li>)}</ul> : <p class="fog">Nothing. The Council has agreed only on lunch.</p>}
          </section>
          <section>
            <h3>If they voted for Chancellor today</h3>
            <p>From turn {CHANCELLOR_FROM}, the Council may elect its best-regarded member Supreme Chancellor of Earth. You would need {percent(RESOLUTIONS.chancellor!.need)} of everyone else’s votes.</p>
            <ul class="whip">{votes.map((v) => <li key={v.x}><span class="tag" style={{ '--c': colorOf(v.x) }}>{FACTIONS[v.x].short}</span><small>{Math.round(v.w)} votes, opinion {signed(opinion(s, v.x, me))}</small><b class={v.v === 'yes' ? 'up' : 'down'}>{v.v === 'yes' ? 'For you' : v.v === 'no' ? 'Against' : 'Abstains'}</b></li>)}</ul>
            <Meter value={yes / Math.max(1, tot)} marks={[RESOLUTIONS.chancellor!.need]} label={`${percent(yes / Math.max(1, tot))} in favour`} />
          </section>
        </div>
      </Frame>
    );
  }
  const R = RESOLUTIONS[c.resolution]!;
  const words = motion(c.resolution, c.target, me);
  const crown = c.resolution === 'chancellor';
  const t = (choice: 'yes' | 'no' | 'abstain') => councilTally(s, c, { choice, spend: choice === 'abstain' ? 0 : spend });
  const abstain = t('abstain');
  const candidate = crown && c.target === me;
  const card = (choice: 'yes' | 'no' | 'abstain', label: string) => {
    const r = t(choice);
    return <Btn big kind={choice === 'yes' ? 'gold' : choice === 'no' ? 'danger' : 'plain'} side="top" tip={withdraws(c, me, choice) ? <p>Your name comes off the ballot and the motion fails. It costs nothing.</p> : <p>{r.yes} for, {r.no} against. It would {r.passed ? 'pass' : 'fail'}.</p>} sound={null} onClick={() => { sfx('gavel'); void dispatch({ type: 'vote', choice, spend: choice === 'abstain' ? 0 : spend }).then(() => { if (panel.value?.id === 'council') close(); }); }}>{label}</Btn>;
  };
  return (
    <Frame title={R.name} icon="gavel" class="council" onClose={close} sub="The World Council is in session">
      <p class="motion">{words.text}</p>
      <p class="means"><b>If it passes:</b> {words.effect}.</p>
      <Chamber s={s} votes={abstain.votes} />
      <div class="lobby">
        <div><h3>Lobbying</h3><p>Every {SPEND_PER_VOTE} influence adds a vote to your side.</p></div>
        <Slider label="Influence to spend" min={0} max={Math.floor(F.influence)} step={1} value={Math.min(spend, Math.floor(F.influence))} onChange={setSpend} />
        <b><Icon name="influence" />{spend}<small>+{(spend / SPEND_PER_VOTE).toFixed(0)} votes</small></b>
      </div>
      <div class="ballot">{card('yes', candidate ? 'Campaign' : 'Vote for')}{card('no', candidate ? 'Decline the honour' : 'Vote against')}{card('abstain', 'Abstain')}</div>
    </Frame>
  );
}
/** The hemicycle: one dot per vote, coloured by delegation, sorted by how they lean. */
function Chamber({ s, votes }: { s: GameState; votes: Partial<Record<FactionId, 'yes' | 'no' | 'abstain'>> }) {
  const me = s.player;
  const rank = { yes: 0, abstain: 1, no: 2 };
  const list = living(s).map((f) => ({ f, v: f === me ? 'abstain' as const : votes[f]!, n: Math.round(seatsOf(s, f)) })).sort((a, b) => rank[a.v] - rank[b.v] || b.n - a.n);
  const total = list.reduce((a, x) => a + x.n, 0);
  const rows = 6;
  const seats: { x: number; y: number; a: number }[] = [];
  const radii = Array.from({ length: rows }, (_, i) => 92 + i * 19);
  const sum = radii.reduce((a, r) => a + r, 0);
  let left = total;
  radii.forEach((r, i) => { const n = i === rows - 1 ? left : Math.round((total * r) / sum); left -= n; for (let k = 0; k < n; k++) { const a = Math.PI - (Math.PI * (k + 0.5)) / Math.max(1, n); seats.push({ x: 200 + Math.cos(a) * r, y: 196 - Math.sin(a) * r * 0.96, a }); } });
  seats.sort((p, q) => q.a - p.a);
  let k = 0;
  return (
    <div class="chamber">
      <svg viewBox="0 0 400 204" role="img" aria-label="How the Council leans">{list.flatMap((x) => Array.from({ length: x.n }, () => { const p = seats[k++]; return p ? <circle key={k} cx={p.x} cy={p.y} r="5.6" fill={colorOf(x.f)} opacity={x.v === 'abstain' && x.f !== me ? 0.4 : 1} stroke={x.f === me ? '#fff' : 'none'} stroke-width="1.4" /> : null; }))}</svg>
      <ul>{(['yes', 'abstain', 'no'] as const).map((v) => <li key={v}><h4>{{ yes: 'For', abstain: 'Undecided', no: 'Against' }[v]}</h4>{list.filter((x) => x.v === v).map((x) => <p key={x.f}><span class="tag" style={{ '--c': colorOf(x.f) }}>{x.f === me ? 'You' : FACTIONS[x.f].short}</span><b>{x.n}</b></p>)}</li>)}</ul>
    </div>
  );
}

// ---- the books ---------------------------------------------------------------------------------------------------------------
export function Economy() {
  const s = state.value!;
  const me = s.player;
  const F = fac(s, me);
  const b = books(s, me);
  const [sort, setSort] = useState<'funds' | 'unrest' | 'army' | 'name'>('funds');
  const rows = regionsOf(s, me).map((id) => ({ id, y: yieldOf(s, id), r: s.regions[id]!, army: count(s.regions[id]!.army) })).sort((p, q) => (sort === 'name' ? regionName(p.id).localeCompare(regionName(q.id)) : sort === 'unrest' ? q.r.unrest - p.r.unrest : sort === 'army' ? q.army - p.army : q.y.funds - p.y.funds));
  const good = (g: 'oil' | 'rares') => {
    const lots = g === 'oil' ? 5 : 2;
    return (
      <li key={g}><Icon name={g} /><h4>{g === 'oil' ? 'Oil' : 'Rares'}</h4><small>{F[g].toFixed(g === 'rares' ? 1 : 0)} in store</small>
        <Btn no={why({ type: 'market', good: g, n: -lots })} side="top" sound={null} onClick={() => { sfx('coin'); void dispatch({ type: 'market', good: g, n: -lots }); }}>Sell {lots} for {marketPrice(s, me, g, -lots)}</Btn>
        <Btn kind="gold" no={why({ type: 'market', good: g, n: lots })} side="top" sound={null} onClick={() => { sfx('coin'); void dispatch({ type: 'market', good: g, n: lots }); }}>Buy {lots} for {marketPrice(s, me, g, lots)}</Btn>
      </li>
    );
  };
  return (
    <Frame title="Economy" icon="funds" class="economy" onClose={close} sub={`${signed(b.net.funds)} funds a turn from ${rows.length} regions`}>
      <div class="ledger">
        <Lines title="Funds" lines={b.funds} total={b.net.funds} /><Lines title="Oil" lines={b.oil} total={b.net.oil} /><Lines title="Rares" lines={b.rares} total={b.net.rares} digits={1} /><Lines title="Science" lines={b.science} total={b.net.science} digits={1} /><Lines title="Influence" lines={b.influence} total={b.net.influence} digits={1} />
      </div>
      <div class="market"><h3>World market</h3><p>You control {percent(resourceShare(s, me))} of the world’s oil and rares. Hold {percent(HEGEMONY_SHARE)} for {HEGEMONY_TURNS} turns in a row and you win.</p><ul>{good('oil')}{good('rares')}</ul></div>
      <div class="estate">
        <header><h3>Your regions</h3><Choice label="Sort by" value={sort} onChange={setSort} options={[{ value: 'funds', label: 'Income' }, { value: 'unrest', label: 'Unrest' }, { value: 'army', label: 'Army' }, { value: 'name', label: 'Name' }]} /></header>
        <ul>{rows.map(({ id, y, r, army }) => <li key={id}><button type="button" onClick={() => { close(); goto(id); }}><b>{regionName(id)}</b><span><Icon name="funds" />{y.funds.toFixed(0)}</span><span>{y.oil > 0 && <><Icon name="oil" />{y.oil.toFixed(0)}</>}</span><span>{y.rares > 0 && <><Icon name="rares" />{y.rares.toFixed(1)}</>}</span><span><Icon name="infantry" />{army}</span><span class={r.unrest >= 50 ? 'down' : ''}><Icon name="flame" />{Math.round(r.unrest)}</span></button></li>)}</ul>
      </div>
    </Frame>
  );
}

// ---- everything that ever happened ---------------------------------------------------------------------------------------------------
export function Chronicle() {
  const s = state.value!;
  const [show, setShow] = useState<'all' | 'mine' | 'wars'>('all');
  const mine = FACTIONS[s.player].short;
  const list = s.log.filter((l) => show === 'all' || (show === 'mine' ? l.who === s.player || l.text.includes(mine) || l.tone === 'good' || l.tone === 'bad' : l.tone === 'war' || l.tone === 'alert')).slice(-220).reverse();
  const icon: Record<Tone, 'news' | 'check' | 'warning' | 'attack' | 'eye'> = { neutral: 'news', good: 'check', bad: 'warning', war: 'attack', alert: 'eye' };
  let last = -1;
  return (
    <Frame title="Chronicle" icon="scroll" class="chronicle" onClose={close} aside={<Choice label="Show" value={show} onChange={setShow} options={[{ value: 'all', label: 'Everything' }, { value: 'mine', label: 'Yours' }, { value: 'wars', label: 'Wars and alarms' }]} />}>
      {list.length ? <ul>{list.map((l, i) => { const head = l.turn !== last; last = l.turn; return <li key={i} class={l.tone}>{head && <h3>{dateText(l.turn)}</h3>}{l.at ? <button type="button" onClick={() => { close(); goto(l.at!); }}><Icon name={icon[l.tone]} />{l.text}</button> : <p><Icon name={icon[l.tone]} />{l.text}</p>}</li>; })}</ul> : <p class="fog">Nothing yet. Give it a month.</p>}
    </Frame>
  );
}
