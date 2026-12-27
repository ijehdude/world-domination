import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { ITEMS, LINES, ofLine, STOCK_MAX, type Item, type ItemId } from '../content/items';
import { LEADERS, type LeaderId } from '../content/leaders';
import { canLearn, carriersIn, caughtChance, countOf, has, nation, opinionOf, payloadsFor, people, preview, priceOf, reasons, refuse, rivals, swayChance, swayGain, threats, truceLeft, workshops, yesChance } from '../core/rules';
import type { Action, ActionKind, Deal, Game, Nation, Shield, Shot } from '../core/types';
import { already, commit, noAim, others, sfx, shut, withdraw } from '../game/controller';
import { aim, game, hover, open, plan } from '../game/store';
import { ACTION_NAMES, called, listOf, money, people1, surname } from '../game/words';
import type { Spot } from '../render/view';
import { ACTION_ICONS, moodOf } from './console';
import { Btn, Choice, colorOf, cx, Icon, Lines, percent, Slider, Stepper, Tip } from './kit';
import { Portrait } from './portraits';

/** My nation as it will be once the other action is done. */
const after = (g: Game, kind: ActionKind): Nation => preview(g, g.player, others(kind));

function Drawer({ kind, text, children, act, label, no }: { kind: ActionKind; text: ComponentChildren; children: ComponentChildren; act: () => Action; label: string; no?: string | null }) {
  const g = game.value!;
  const planned = already(kind);
  const full = !planned && plan.value.length >= 2;
  const why = no ?? (full ? 'Two actions a turn. Take one out first.' : refuse(g, g.player, act(), after(g, kind)));
  return (
    <section class={cx('drawer plate', `d-${kind}`)} role="group" aria-label={ACTION_NAMES[kind]}>
      <header><Icon name={ACTION_ICONS[kind]} /><h2>{ACTION_NAMES[kind]}</h2><button type="button" class="x" aria-label="Close" onClick={shut}><Icon name="close" /></button></header>
      <div class="inside"><p class="about">{text}</p>{children}</div>
      <footer>
        {why && <p class="why">{why}</p>}
        {planned && <Btn onClick={() => { withdraw(kind); open.value = null; }}>Take out</Btn>}
        <Btn kind="go" class="do" sound={null} no={why} onClick={() => commit(act())}>{label}</Btn>
      </footer>
    </section>
  );
}
/** While a drawer needs a city, the map offers them. */
function useAim(allowed: (s: Spot) => string | null, chosen: Spot[], choose: (s: Spot) => void) {
  const key = JSON.stringify(chosen);
  useEffect(() => { aim.value = { allowed, chosen, choose }; }, [key]);
  useEffect(() => () => { aim.value = null; }, []);
}
/** The same choice as on the map, as a list. `note` says what would happen there. */
function Targets({ chosen, choose, note, head, whole }: { chosen: Spot[]; choose: (s: Spot) => void; note?: (s: Spot) => string; head?: (who: LeaderId) => string; whole?: boolean }) {
  const g = game.value!;
  const on = (who: LeaderId, city?: number) => chosen.filter((c) => c.who === who && (city === undefined || c.city === city)).length;
  return (
    <div class="targets" role="group" aria-label="Targets">
      {g.order.slice(1).map((who) => {
        const n = nation(g, who), t = truceLeft(g, g.player, who);
        const no = !n.alive ? 'Fallen' : t ? `Truce, ${t}` : null;
        const first = n.cities.findIndex((c) => c.pop > 0);
        return (
          <div class={cx('nation', no && 'shut', on(who) > 0 && 'on')} key={who} style={{ '--c': colorOf(who) }}>
            {whole
              ? <button type="button" class="head" aria-disabled={!!no} aria-pressed={on(who) > 0} onClick={() => { if (no) sfx('deny'); else { sfx('click'); choose({ who, city: first }); } }}><b>{surname(who)}</b><small>{no ?? note?.({ who, city: first })}</small></button>
              : <h4><b>{surname(who)}</b><small>{no ?? head?.(who)}</small></h4>}
            {!whole && !no && <div class="cities">{n.cities.map((c, city) => c.pop > 0 && (
              <button type="button" key={city} class={on(who, city) ? 'on' : ''} aria-pressed={on(who, city) > 0} onPointerEnter={(e) => { if (e.pointerType === 'mouse') hover.value = { who, city }; }} onPointerLeave={() => { hover.value = null; }} onClick={() => { sfx('click'); choose({ who, city }); }}>
                <span>{c.name}</span><b>{on(who, city) > 1 && <em>{on(who, city)}×</em>}{note ? note({ who, city }) : c.pop.toFixed(1)}</b>
              </button>
            ))}</div>}
          </div>
        );
      })}
    </div>
  );
}
/** A row of things to pick one from. */
function Pick({ items, value, onPick, note, no, label }: { items: Item[]; value: ItemId | null; onPick: (id: ItemId) => void; note: (x: Item) => string; no?: (x: Item) => string | null; label: string }) {
  return (
    <div class="pick" role="radiogroup" aria-label={label}>
      {items.map((x) => {
        const bad = no?.(x) ?? null;
        return <Tip key={x.id} side="right" tip={<><h4>{x.name}</h4><p>{x.text}</p>{bad && <p class="no">{bad}</p>}</>}><button type="button" role="radio" aria-checked={value === x.id} aria-disabled={!!bad} class={value === x.id ? 'on' : ''} onClick={() => { if (bad) { sfx('deny'); return; } sfx('click'); onPick(x.id); }}><Icon name={x.icon} /><b>{x.name}</b><small>{note(x)}</small></button></Tip>;
      })}
    </div>
  );
}
function Odds({ p, label }: { p: number; label: string }) {
  return <div class={cx('odds', p >= 0.6 ? 'fair' : p < 0.35 && 'poor')}><span>{label}</span><b>{percent(p)}</b><i style={{ width: percent(p) }} /></div>;
}

// ---- production and technology -----------------------------------------------------------------------------------
function Production() {
  const g = game.value!, n = after(g, 'production');
  const was = already('production');
  const [buy, setBuy] = useState<Partial<Record<ItemId, number>>>(was?.kind === 'production' ? was.buy : {});
  const spent = priceOf(buy), count = countOf(buy), hands = workshops(n);
  const set = (id: ItemId, k: number) => { const b = { ...buy, [id]: k }; if (!k) delete b[id]; setBuy(b); };
  return (
    <Drawer kind="production" act={() => ({ kind: 'production', buy })} label={count ? `Build for ${money(spent)}` : 'Build'}
      text={<>Your people can finish <b>{hands}</b> things a turn. You keep up to {STOCK_MAX} of each.</>}>
      <div class="bill"><span>Money <b class={spent > n.money ? 'no' : ''}>{money(n.money - spent)}</b></span><span>Workshops <b>{count}/{hands}</b></span></div>
      {LINES.map((l) => {
        const list = ofLine(l.id).filter((x) => n.tech[x.id]);
        return list.length > 0 && (
          <div class="shelf" key={l.id}>
            {list.map((x) => {
              const k = buy[x.id] ?? 0;
              const room = Math.min(STOCK_MAX - has(n, x.id), k + Math.max(0, hands - count), k + Math.max(0, Math.floor((n.money - spent) / x.cost)));
              return <Tip key={x.id} side="right" block tip={<><h4>{x.name}</h4><p>{x.text}</p></>}><div class={cx('ware', k > 0 && 'on')}><Icon name={x.icon} /><span><b>{x.name}</b><small>{money(x.cost)} · {has(n, x.id)} in stock</small></span><Stepper label={x.plural} value={k} max={Math.max(k, room)} onChange={(v) => set(x.id, v)} /></div></Tip>;
            })}
          </div>
        );
      })}
    </Drawer>
  );
}
function Technology() {
  const g = game.value!, n = after(g, 'technology');
  const was = already('technology');
  const [item, setItem] = useState<ItemId | null>(was?.kind === 'technology' ? was.item : null);
  const x = item ? ITEMS[item] : null;
  return (
    <Drawer kind="technology" act={() => ({ kind: 'technology', item: item! })} no={item ? null : 'Choose a subject.'} label={x ? `Learn for ${money(x.study)}` : 'Learn'} text={<>One subject a turn. You have <b>{money(n.money)}</b>.</>}>
      <div class="tree">
        {LINES.map((l) => (
          <div class="branch" key={l.id}>
            <h4><Icon name={l.icon} />{l.name}</h4>
            <div>
              {ofLine(l.id).map((y) => {
                const known = !!n.tech[y.id], can = canLearn(n, y.id), dear = can && y.study > n.money;
                const no = known ? null : !can ? `Learn ${called(y.needs!, true)} first.` : dear ? 'You cannot afford that.' : null;
                return <Tip key={y.id} side="right" tip={<><h4>{y.name}</h4><p>{y.text}</p><p>{known ? 'You know this already.' : `Costs ${money(y.study)} to learn, then ${money(y.cost)} each.`}</p>{no && <p class="no">{no}</p>}</>}>
                  <button type="button" class={cx(known ? 'known' : !can ? 'locked' : dear && 'dear', item === y.id && 'on')} aria-pressed={item === y.id} aria-disabled={known || !!no} aria-label={`${y.name}, ${known ? 'known' : no ?? money(y.study)}`} onClick={() => { if (known || no) { sfx('deny'); return; } sfx('click'); setItem(y.id); }}>
                    <b>{y.line === 'rocket' || y.line === 'warhead' || y.line === 'bio' ? y.short : y.name}</b><small>{known ? <Icon name="check" /> : can ? money(y.study) : <Icon name="lock" />}</small>
                  </button>
                </Tip>;
              })}
            </div>
          </div>
        ))}
      </div>
    </Drawer>
  );
}

// ---- words -----------------------------------------------------------------------------------------------------------
function Propaganda() {
  const g = game.value!, me = after(g, 'propaganda');
  const was = already('propaganda');
  const [at, setAt] = useState<Spot | null>(was?.kind === 'propaganda' ? { who: was.target, city: was.city } : null);
  // Mass media goes on air first, so it helps a broadcast in the same turn.
  const loud = { ...me, media: Math.min(100, me.media + (already('media') ? 30 : 0)) };
  const chance = (who: LeaderId) => swayChance(loud, nation(g, who));
  const gain = at ? swayGain(loud, nation(g, at.who).cities[at.city]!) : 0;
  useAim(noAim, at ? [at] : [], setAt);
  return (
    <Drawer kind="propaganda" act={() => ({ kind: 'propaganda', target: at!.who, city: at!.city })} no={at ? null : 'Choose a city.'} label="Broadcast"
      text={<>Talk people into leaving a rival city for yours. Your power is <b>{loud.media}</b>; they resist with theirs. If it backfires, some of yours leave instead.</>}>
      {at && <div class="result"><Odds p={chance(at.who)} label={`Chance in ${LEADERS[at.who].cities[at.city]}`} /><p>If it works, about <b>{people1(gain)}</b> people move to you.</p></div>}
      <Targets chosen={at ? [at] : []} choose={setAt} head={(who) => `Chance ${percent(chance(who))}`} note={(s) => `+${swayGain(loud, nation(g, s.who).cities[s.city]!).toFixed(1)}`} />
    </Drawer>
  );
}
type Talk = Deal['type'];
function Diplomacy() {
  const g = game.value!, me = after(g, 'diplomacy');
  const was = already('diplomacy');
  const w = was?.kind === 'diplomacy' ? was : null;
  const alive = rivals(g, g.player);
  const [to, setTo] = useState<LeaderId>(w?.target ?? alive[0]!);
  const [type, setType] = useState<Talk>(w?.deal.type ?? 'truce');
  const [cash, setCash] = useState(w && 'money' in w.deal ? w.deal.money : 0);
  const [time, setTime] = useState(w?.deal.type === 'truce' ? w.deal.turns : 4);
  const others2 = alive.filter((x) => x !== to);
  const [about, setAbout] = useState<LeaderId | null>(w?.deal.type === 'rumour' ? w.deal.about : null);
  const victim = about && others2.includes(about) ? about : (others2[0] ?? null);
  const most = type === 'demand' ? 60 : Math.max(0, Math.floor(me.money / 5) * 5);
  const sum = Math.min(cash, most);
  const deal: Deal = type === 'truce' ? { type, turns: time, money: sum } : type === 'gift' ? { type, money: sum } : type === 'demand' ? { type, money: sum } : { type, about: victim! };
  const ok = type !== 'rumour' || victim;
  const p = ok ? yesChance(g, g.player, to, deal) : 0;
  const pickType = (t: Talk) => { setType(t); if (t === 'demand' && cash < 5) setCash(15); if (t === 'gift' && cash < 5) setCash(Math.min(10, most)); if (t === 'truce') setCash(Math.min(cash, 10, most)); };
  const TEXT: Record<Talk, string> = { truce: 'Neither of you can attack the other until it runs out. Money helps.', gift: 'Everyone likes money. It raises their opinion of you.', demand: 'Pay up, or else. It works best with a weapon on your ramp.', rumour: 'If they believe you, they will think less of the other one.' };
  return (
    <Drawer kind="diplomacy" act={() => ({ kind: 'diplomacy', target: to, deal })} no={!ok ? 'There is nobody else left to talk about.' : null} label={{ truce: 'Offer a truce', gift: 'Send the money', demand: 'Make the demand', rumour: 'Spread it' }[type]} text={TEXT[type]}>
      <div class="faces" role="radiogroup" aria-label="Talk to">
        {alive.map((id) => <button type="button" key={id} role="radio" aria-checked={id === to} class={id === to ? 'on' : ''} style={{ '--c': colorOf(id) }} onClick={() => { sfx('click'); setTo(id); }}><span class="crt"><Portrait of={id} bust mood={moodOf(opinionOf(g, id, g.player))} /></span><b>{surname(id)}</b><small>{truceLeft(g, g.player, id) ? `Truce, ${truceLeft(g, g.player, id)}` : `Opinion ${opinionOf(g, id, g.player)}`}</small></button>)}
      </div>
      <Choice<Talk> label="What" value={type} onChange={pickType} options={[{ value: 'truce', label: 'Truce' }, { value: 'gift', label: 'Gift' }, { value: 'demand', label: 'Demand' }, { value: 'rumour', label: 'Rumour' }]} />
      {type === 'truce' && <div class="field"><span>For</span><Stepper label="turns" value={time} min={2} max={10} onChange={setTime} /><span>turns</span></div>}
      {type !== 'rumour' && <div class="field wide"><span>{type === 'demand' ? 'Ask for' : 'Give'}</span><Slider label="Money" min={0} max={Math.max(5, most)} step={5} value={sum} onChange={setCash} /><b>{money(sum)}</b></div>}
      {type === 'rumour' && victim && <div class="field"><span>About</span><Choice<LeaderId> label="About" value={victim} onChange={setAbout} options={others2.map((id) => ({ value: id, label: surname(id) }))} /></div>}
      {ok && type !== 'gift' && <div class="result"><Odds p={p} label={type === 'rumour' ? 'Chance of being believed' : 'Chance of a yes'} /><Lines lines={reasons(g, g.player, to, deal).filter((r) => Math.abs(r.value) >= 0.005)} scale={100} unit="%" /></div>}
    </Drawer>
  );
}

// ---- weapons -----------------------------------------------------------------------------------------------------------
function Defence() {
  const g = game.value!, n = after(g, 'defence');
  const was = already('defence');
  const danger = threats(g, g.player);
  const wanted = (i: Shield) => danger.some((d) => ITEMS[nation(g, d).ready!].stoppedBy === i);
  const [items, setItems] = useState<Shield[]>(was?.kind === 'defence' ? was.items : (['am', 'aa'] as Shield[]).filter((i) => has(n, i) && (wanted(i) || !danger.length)));
  const flip = (i: Shield) => setItems(items.includes(i) ? items.filter((x) => x !== i) : [...items, i]);
  return (
    <Drawer kind="defence" act={() => ({ kind: 'defence', items })} label="Raise the shield" text="Batteries stand guard for this turn only, over all five cities. Each one you raise is used up.">
      <div class="pick" role="group" aria-label="Batteries">
        {(['am', 'aa'] as Shield[]).map((i) => <button type="button" key={i} aria-pressed={items.includes(i)} aria-disabled={!has(n, i)} class={items.includes(i) ? 'on' : ''} onClick={() => { if (!has(n, i)) { sfx('deny'); return; } sfx('click'); flip(i); }}><Icon name={ITEMS[i].icon} /><b>{ITEMS[i].name}</b><small>{has(n, i)} in stock. {i === 'am' ? 'Stops rockets.' : 'Stops aircraft.'}</small></button>)}
      </div>
      <h4 class="sub">On their ramps</h4>
      {danger.length ? <ul class="dangers">{danger.map((d) => { const x = ITEMS[nation(g, d).ready!]; return <li key={d}><Icon name={x.icon} /><span><b>{surname(d)}: {called(x.id)}</b><small>{x.stoppedBy ? `${ITEMS[x.stoppedBy].name} stops ${Math.round(x.stopChance! * 10)} in 10` : 'Nothing can stop it'}</small></span></li>; })}</ul> : <p>Nothing that could reach you. Anything put on a ramp this turn cannot be launched before the next.</p>}
    </Drawer>
  );
}
function Direct() {
  const g = game.value!, n = after(g, 'direct');
  const was = already('direct');
  const w = was?.kind === 'direct' ? was : null;
  const stock = [...ofLine('troops'), ...ofLine('spy')].filter((x) => has(n, x.id));
  const [item, setItem] = useState<ItemId | null>(w?.item ?? stock.at(0)?.id ?? null);
  const [at, setAt] = useState<Spot | null>(w ? { who: w.target, city: w.city } : null);
  const x = item && has(n, item) ? ITEMS[item] : null;
  const spy = x?.kind === 'spy';
  useAim(noAim, at ? [at] : [], setAt);
  const open2 = at ? (nation(g, g.player).intel[at.who] ?? 0) > 0 : false;
  const bare = { stock: {} } as Nation, guarded = { stock: { antispy: 1 } } as Nation;
  return (
    <Drawer kind="direct" act={() => ({ kind: 'direct', item: item!, target: at!.who, city: at!.city })} no={!stock.length ? 'No troops or spies in stock. Build some with Production first.' : !x ? 'Choose who to send.' : !at ? (spy ? 'Choose a rival.' : 'Choose a city.') : null} label={spy ? 'Send the spy' : 'Attack'} text="Troops and spies act this turn, and no battery can stop them.">
      {stock.length > 0 && <Pick label="Who" items={stock} value={item} onPick={setItem} note={(y) => (y.kind === 'troops' ? `Up to ${people1(y.kills!)}` : `${has(n, y.id)} in stock`)} />}
      {x && spy && <div class="result"><p>Opens their books and may bring back money, a weapon or its plans.</p>{at && (open2 ? <Odds p={caughtChance(x.id, nation(g, at.who))} label="Chance of being caught" /> : <p>Caught <b>{percent(caughtChance(x.id, bare))}</b> of the time, or <b>{percent(caughtChance(x.id, guarded))}</b> if they have an anti-spy team.</p>)}</div>}
      {x && !spy && at && <div class="result"><p>Kills up to <b>{people1(Math.min(x.kills!, nation(g, at.who).cities[at.city]!.pop))}</b> of the <b>{people1(nation(g, at.who).cities[at.city]!.pop)}</b> in {LEADERS[at.who].cities[at.city]}.</p></div>}
      {stock.length > 0 && <Targets whole={spy} chosen={at ? [at] : []} choose={setAt} note={spy ? (s) => people1(people(nation(g, s.who))) : undefined} />}
    </Drawer>
  );
}
function Prepared() {
  return nation(game.value!, game.value!.player).ready ? <Launch /> : <Prepare />;
}
function Prepare() {
  const g = game.value!, n = after(g, 'prepared');
  const was = already('prepared');
  const stock = carriersIn(n);
  const [item, setItem] = useState<ItemId | null>(was?.kind === 'prepared' && was.step === 'prepare' ? was.item : (stock[0]?.id ?? null));
  const x = item && has(n, item) ? ITEMS[item] : null;
  const loads = x ? payloadsFor(n, x.id) : [];
  return (
    <Drawer kind="prepared" act={() => ({ kind: 'prepared', step: 'prepare', item: item! })} no={!stock.length ? 'Nothing to launch in stock. Build a rocket or an aircraft with Production first.' : !x ? 'Choose a weapon.' : null} label="Put it on the ramp" text="A weapon stands on the ramp for one turn, where everyone can see it. Next turn you load it and choose a city. If you do not, it is lost.">
      {stock.length > 0 && <Pick label="Weapon" items={stock} value={item} onPick={setItem} note={(y) => `${has(n, y.id)} in stock. ${y.stoppedBy ? `${ITEMS[y.stoppedBy].name} can stop it.` : 'Nothing can stop it.'}`} />}
      {x && <div class="result">{loads.length ? <p>You have something for it to carry: <b>{listOf(loads.map((l) => called(l.id, has(n, l.id) > 1)))}</b>.</p> : <p class="no">You have nothing it can carry yet. Build {x.id === 'shuttle' ? 'a satellite' : `a warhead or bio load of up to ${[10, 25, 50, 95][Math.min(4, x.lifts!) - 1]} MT`} before next turn’s launch.</p>}</div>}
    </Drawer>
  );
}
function Launch() {
  const g = game.value!, n = after(g, 'prepared');
  const was = already('prepared');
  const x = ITEMS[n.ready!];
  const loads = payloadsFor(n, x.id).sort((a, b) => (b.kills ?? 0) - (a.kills ?? 0));
  const [shots, setShots] = useState<Shot[]>(was?.kind === 'prepared' && was.step === 'launch' ? was.shots : []);
  const [load, setLoad] = useState<ItemId | null>(shots[0]?.payload ?? loads[0]?.id ?? null);
  const left = (id: ItemId, list = shots) => has(n, id) - list.filter((s) => s.payload === id).length;
  const many = x.shots! > 1;
  const choose = (s: Spot) => {
    // The map keeps the function it was first given, so the latest choices are read from here.
    setShots((now) => {
      const free = (id: ItemId) => left(id, now) > 0;
      if (!many) return load0() ? [{ payload: load0()!, target: s.who, city: s.city }] : now;
      const p = load0() && free(load0()!) ? load0()! : loads.find((l) => free(l.id))?.id;
      return now.length < x.shots! && p ? [...now, { payload: p, target: s.who, city: s.city }] : now;
    });
  };
  const load0 = () => loadNow.current;
  const loadNow = useLatest(load);
  const spots = shots.map((s) => ({ who: s.target, city: s.city }));
  useAim(noAim, spots, choose);
  const pickLoad = (id: ItemId) => { setLoad(id); if (!many && shots[0]) setShots([{ ...shots[0], payload: id }]); };
  return (
    <Drawer kind="prepared" act={() => ({ kind: 'prepared', step: 'launch', shots })} no={!loads.length ? `Nothing in stock that your ${called(x.id)} can carry. Add Production to this turn, or lose it.` : !shots.length ? 'Choose a city.' : null} label="Launch" text={<>Your <b>{called(x.id)}</b> is on the ramp. {many ? `It strikes up to ${x.shots} times. Choose a city for each.` : 'Load it and choose a city.'} {x.stoppedBy ? `${ITEMS[x.stoppedBy].name} stops ${Math.round(x.stopChance! * 10)} in 10, if they raise it.` : 'Nothing can stop it.'}</>}>
      {loads.length > 0 && <Pick label="Load" items={loads} value={load} onPick={pickLoad} note={(y) => (y.kills! >= 99 ? 'A whole city' : `Up to ${people1(y.kills!)}${y.plague ? `, then ${people1(y.plague)} a turn` : ''}`)} no={(y) => (many && left(y.id) <= 0 ? 'All of these are aimed already.' : null)} />}
      {shots.length > 0 && <ul class="shots">{shots.map((s, i) => { const c = nation(g, s.target).cities[s.city]!; return <li key={i}><Icon name={ITEMS[s.payload].icon} /><span><b>{c.name}</b><small>{ITEMS[s.payload].name} on {people1(c.pop)} people</small></span><button type="button" class="x" aria-label={`Do not aim at ${c.name}`} onClick={() => { sfx('close'); setShots(shots.filter((_, k) => k !== i)); }}><Icon name="close" /></button></li>; })}</ul>}
      {loads.length > 0 && <Targets chosen={spots} choose={choose} />}
    </Drawer>
  );
}
function useLatest<T>(v: T) { const [r] = useState(() => ({ current: v })); r.current = v; return r; }

const DRAWERS: Partial<Record<ActionKind, () => preact.JSX.Element>> = { production: Production, technology: Technology, propaganda: Propaganda, diplomacy: Diplomacy, defence: Defence, direct: Direct, prepared: Prepared };
export function Drawers() {
  const k = open.value;
  const D = k ? DRAWERS[k] : null;
  return D && game.value ? <D key={k} /> : null;
}
