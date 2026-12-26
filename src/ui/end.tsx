import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { FACTION_IDS, FACTIONS, type FactionId } from '../content/factions';
import { SCENARIO } from '../content/scenarios';
import { INDEX_OF, REGION_IDS } from '../core/map';
import { conquestGoal, fac, regionsOf } from '../core/rules';
import type { GameState, Outcome } from '../core/types';
import { sfx, stage, toTitle } from '../game/controller';
import { people } from '../game/director';
import { dateText } from '../game/saves';
import { screen, state } from '../game/store';
import { Btn, Choice, colorOf, cx } from './kit';
import { Art } from './illustrations';
import { Emblem, Portrait } from './portraits';

// ---- the front page --------------------------------------------------------------------------------------
function headline(s: GameState, o: Outcome): { head: string; sub: string } {
  const w = o.winner ? FACTIONS[o.winner] : null;
  const won = o.winner === s.player;
  switch (o.kind) {
    case 'conquest': return { head: `${w!.short} rules the world`, sub: `${w!.leader} controls ${regionsOf(s, o.winner!).length} regions and has asked everyone to update their letterheads.` };
    case 'hegemony': return { head: `${w!.short} owns everything that burns`, sub: `Half of the planet\u2019s oil and rare earths now answer to ${w!.leader}. The other half has asked for a discount.` };
    case 'olympus': return { head: 'OLYMPUS is awake', sub: `A ring of light closed over the equator at dawn. ${w!.leader} describes it as \u201Ca security measure.\u201D It is visible from every bedroom.` };
    case 'chancellor': return { head: `All hail Chancellor ${w!.leader.split(' ').pop()}`, sub: 'The World Council votes to abolish the World Council. Delegates are thanked for their service and shown the car park.' };
    case 'survivor': return { head: 'And then there was one', sub: `With nobody left to sign it, ${w!.leader} has declared peace.` };
    case 'score': return { head: won ? `${w!.short} comes out on top` : `${w!.short} takes the century`, sub: `When the clock ran out, ${w!.leader} had the most of everything. Historians call it decisive. The runners-up call it early.` };
    case 'objective': return { head: 'Still standing', sub: `Seven powers signed a declaration to erase ${FACTIONS[s.player].name}. It has outlived the ink.` };
    case 'extinction': return { head: 'Snow', sub: 'This is the final edition. There is nobody to deliver it, and, on reflection, nobody to read it. It was a lovely planet.' };
    case 'eliminated': return { head: `${FACTIONS[s.player].short} is no more`, sub: `${FACTIONS[s.player].leader} was last seen boarding a small aeroplane with several large suitcases.` };
    case 'failed': return { head: 'Board loses patience', sub: `The acquisition was not completed on schedule. ${FACTIONS[s.player].leader} will be spending more time with their lawyers.` };
  }
}
function stories(s: GameState): { title: string; text: string }[] {
  const F = fac(s, s.player);
  const dead = Object.values(s.regions).reduce((a, r) => a + r.dead, 0);
  const nukes = s.order.reduce((a, f) => a + fac(s, f).stats.nukes, 0);
  const gone = s.order.filter((f) => !fac(s, f).alive && f !== s.player);
  const traitor = s.order.reduce((a, f) => (fac(s, f).stats.betrayals > fac(s, a).stats.betrayals ? f : a));
  const out: { title: string; text: string }[] = [];
  if (nukes) out.push({ title: `${nukes} warhead${nukes === 1 ? '' : 's'} used`, text: `${people(dead)} dead. All sides agree that the other side started it.` });
  else out.push({ title: 'No warheads used', text: 'Experts are baffled. The warheads are said to be disappointed.' });
  if (gone.length) out.push({ title: gone.length === 1 ? `Farewell to ${FACTIONS[gone[0]!].short}` : `${gone.length} powers gone`, text: gone.length === 1 ? 'Its embassies are now, mostly, coffee shops.' : `${gone.map((f) => FACTIONS[f].short).join(', ')}. Their embassies are now, mostly, coffee shops.` });
  if (fac(s, traitor).stats.betrayals) out.push({ title: 'Handshake of the year', text: `${FACTIONS[traitor].leader} broke ${fac(s, traitor).stats.betrayals} treat${fac(s, traitor).stats.betrayals === 1 ? 'y' : 'ies'}. Pens have been taken away.` });
  out.push({ title: 'By the numbers', text: `You took ${F.stats.taken} region${F.stats.taken === 1 ? '' : 's'}, lost ${F.stats.lost}, raised ${F.stats.built} unit${F.stats.built === 1 ? '' : 's'} and mastered ${F.techs.length} technologies.` });
  if (F.opsRun) out.push({ title: 'Sources say', text: `Your agents ran ${F.opsRun} operation${F.opsRun === 1 ? '' : 's'}. This newspaper knows nothing about any of them, and would like its editor back.` });
  return out.slice(0, 4);
}
function Paper({ s }: { s: GameState }) {
  const o = s.outcome!;
  const { head, sub } = headline(s, o);
  const face = o.winner ?? (o.kind === 'extinction' ? null : s.player);
  return (
    <article class="paper">
      <header><small>{dateText(s.turn)}</small><b>The Geneva Observer</b><small>{o.kind === 'extinction' ? 'Final edition' : 'Late edition'}</small></header>
      <h1 class={head.length > 22 ? 'long' : ''}>{head}</h1>
      <p class="standfirst">{sub}</p>
      <figure style={{ '--c': colorOf(face) }}>{face ? <Portrait of={face} mood={o.winner ? 'pleased' : 'afraid'} /> : <Art name="snow" />}<figcaption>{o.winner ? `${FACTIONS[o.winner].title} ${FACTIONS[o.winner].leader}: \u201C${FACTIONS[o.winner].lines.victory[0]}\u201D` : face ? `${FACTIONS[face].leader}: \u201C${FACTIONS[face].lines.defeat[0]}\u201D` : 'Geneva, this morning. Probably morning.'}</figcaption></figure>
      <div class="columns">{stories(s).map((x) => <section key={x.title}><h3>{x.title}</h3><p>{x.text}</p></section>)}</div>
    </article>
  );
}

// ---- the war, played back --------------------------------------------------------------------------------------
const W = 512;
const H = 236;
const TOP = 82;
const BOTTOM = -58;
const RGB = FACTION_IDS.map((f) => { const n = parseInt(FACTIONS[f].color.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255] as const; });
const SLOT = new Map([...REGION_IDS].sort((a, b) => INDEX_OF[a]! - INDEX_OF[b]!).map((id, i) => [INDEX_OF[id]!, i]));

function Replay({ s, at }: { s: GameState; at: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cells = useMemo(() => {
    const ids = stage.view?.globe.assets.ids;
    if (!ids) return null;
    const iw = Math.sqrt(ids.length * 2);
    const out = new Int16Array(W * H).fill(-1);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const lat = TOP - ((y + 0.5) / H) * (TOP - BOTTOM);
      const slot = SLOT.get(ids[Math.floor(((90 - lat) / 180) * (iw / 2)) * iw + Math.floor(((x + 0.5) / W) * iw)]!);
      if (slot !== undefined) out[y * W + x] = slot;
    }
    return out;
  }, []);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g || !cells) return;
    const owners = s.history[at]!.owners;
    const img = g.createImageData(W, H);
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]!;
      const own = c < 0 ? '' : owners[c]!;
      const edge = c >= 0 && ((cells[i + 1] ?? c) !== c || (cells[i + W] ?? c) !== c);
      const [r, gr, b] = c < 0 ? [16, 27, 41] : own === '.' ? [84, 90, 97] : RGB[Number(own)]!;
      const k = edge ? 0.55 : c < 0 ? 1 : 0.9;
      img.data[i * 4] = r * k; img.data[i * 4 + 1] = gr * k; img.data[i * 4 + 2] = b * k; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, [at, cells]);
  return <canvas class="replay" ref={ref} width={W} height={H} role="img" aria-label={`Who held what in ${dateText(s.history[at]!.turn)}`} />;
}

type Measure = 'regions' | 'score';
/** One line per power. The winner and the player are drawn strongly and named; the rest are context, and the readout names everyone. */
function Rise({ s, at, onAt, measure }: { s: GameState; at: number; onAt: (i: number) => void; measure: Measure }) {
  const n = s.history.length;
  const X0 = 30;
  const X1 = 430;
  const Y0 = 150;
  const Y1 = 10;
  const val = (i: number, f: FactionId) => (measure === 'score' ? (s.history[i]!.scores[f] ?? 0) : [...s.history[i]!.owners].filter((c) => c === String(FACTION_IDS.indexOf(f))).length);
  const data = useMemo(() => s.order.map((f) => ({ f, v: s.history.map((_, i) => val(i, f)) })), [measure, n]);
  const max = Math.max(1, ...data.flatMap((d) => d.v));
  const step = [5, 10, 20, 50, 100, 200, 500, 1000, 2000].find((x) => max / x <= 4) ?? 5000;
  const top = Math.ceil(max / step) * step;
  const x = (i: number) => (n < 2 ? X0 : X0 + (i / (n - 1)) * (X1 - X0));
  const y = (v: number) => Y0 - (v / top) * (Y0 - Y1);
  const strong = new Set([s.player, s.outcome?.winner].filter(Boolean) as FactionId[]);
  const ends = data.filter((d) => strong.has(d.f)).map((d) => ({ f: d.f, y: y(d.v[n - 1]!) })).sort((a, b) => a.y - b.y);
  if (ends.length > 1 && ends[1]!.y - ends[0]!.y < 13) ends[1]!.y = ends[0]!.y + 13;
  const move = (e: PointerEvent) => { const r = (e.currentTarget as SVGElement).getBoundingClientRect(); const u = ((e.clientX - r.left) / r.width) * 520; onAt(Math.max(0, Math.min(n - 1, Math.round(((u - X0) / (X1 - X0)) * (n - 1))))); };
  return (
    <svg class="rise" viewBox="0 0 520 168" role="img" aria-label={`${measure === 'score' ? 'Score' : 'Regions held'} over time`} onPointerMove={move} onPointerDown={move}>
      {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => <g key={v}><path d={`M${X0} ${y(v)}H${X1}`} class="grid" /><text x={X0 - 6} y={y(v) + 3.5} text-anchor="end">{v}</text></g>)}
      {[0, n - 1].map((i) => <text key={i} x={x(i)} y={Y0 + 14} text-anchor={i ? 'end' : 'start'}>{dateText(s.history[i]!.turn)}</text>)}
      {[...data].sort((a, b) => Number(strong.has(a.f)) - Number(strong.has(b.f))).map((d) => <path key={d.f} d={d.v.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')} fill="none" stroke={colorOf(d.f)} stroke-width={strong.has(d.f) ? 2.4 : 1.4} opacity={strong.has(d.f) ? 1 : 0.55} stroke-linejoin="round" />)}
      <path d={`M${x(at)} ${Y1}V${Y0}`} class="cross" />
      {data.map((d) => <circle key={d.f} cx={x(at)} cy={y(d.v[at]!)} r={strong.has(d.f) ? 4 : 3} fill={colorOf(d.f)} class="dot" />)}
      {ends.map((e) => <text key={e.f} x={X1 + 8} y={e.y + 4} class="name">{e.f === s.player ? 'You' : FACTIONS[e.f].short}</text>)}
      <rect x="0" y="0" width="520" height="168" fill="transparent" />
    </svg>
  );
}

export function End() {
  const s = state.value!;
  const o = s.outcome!;
  const n = s.history.length;
  const [at, setAt] = useState(0);
  const [run, setRun] = useState(true);
  const [measure, setMeasure] = useState<Measure>('regions');
  useEffect(() => {
    if (!run) return;
    const id = setInterval(() => setAt((i) => { if (i >= n - 1) { setRun(false); return i; } return i + 1; }), Math.max(60, Math.min(220, 9000 / n)));
    return () => clearInterval(id);
  }, [run]);
  const seek = (i: number) => { setRun(false); setAt(i); };
  const rows = s.order.map((f) => ({ f, score: s.history[at]!.scores[f] ?? 0, held: [...s.history[at]!.owners].filter((c) => c === String(FACTION_IDS.indexOf(f))).length })).sort((a, b) => b.held - a.held || b.score - a.score);
  const sc = s.options.scenario ? SCENARIO[s.options.scenario] : null;
  return (
    <main class={cx('finale', o.winner === s.player && 'won')}>
      <Paper s={s} />
      <section class="record">
        <header><h2>{sc ? sc.name : 'The whole story'}</h2><b>{dateText(s.history[at]!.turn)}</b></header>
        <Replay s={s} at={at} />
        <div class="scrub"><Btn icon={run ? 'minus' : 'play'} label={run ? 'Pause' : 'Play'} onClick={() => { if (!run && at >= n - 1) setAt(0); setRun(!run); }} /><input class="slider" type="range" min={0} max={Math.max(1, n - 1)} value={at} aria-label="Turn" style={{ '--at': `${(at / Math.max(1, n - 1)) * 100}%` }} onInput={(e) => seek(Number(e.currentTarget.value))} /></div>
        <div class="chart"><header><h3>{measure === 'regions' ? 'Regions held' : 'Score'}</h3><Choice<Measure> label="Measure" value={measure} onChange={setMeasure} options={[{ value: 'regions', label: 'Regions' }, { value: 'score', label: 'Score' }]} /></header><Rise s={s} at={at} onAt={seek} measure={measure} /></div>
        <table><thead><tr><th>Power</th><th>Regions</th><th>Score</th></tr></thead><tbody>{rows.map((r) => <tr key={r.f} class={cx(!r.held && 'gone', r.f === s.player && 'me')}><td><i style={{ color: colorOf(r.f) }}><Emblem of={r.f} /></i>{FACTIONS[r.f].name}{r.f === s.player ? ' (you)' : ''}</td><td>{r.held}{o.kind === 'conquest' && r.f === o.winner && at === n - 1 ? ` of ${conquestGoal(s, r.f)}` : ''}</td><td>{r.score}</td></tr>)}</tbody></table>
        <footer><Btn big kind="gold" onClick={() => { sfx('confirm'); toTitle(); screen.value = s.options.scenario ? 'scenarios' : 'select'; }}>Play again</Btn><Btn big onClick={toTitle}>Title</Btn></footer>
      </section>
    </main>
  );
}
