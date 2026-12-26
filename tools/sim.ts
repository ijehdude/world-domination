/**
 * Headless balance simulator: eight AIs, no graphics, many games.
 *   npm run sim -- --games 20 --turns 120 --seed 1 [--workers 5] [--json]
 * Games are independent, so with --workers they are shared out between processes.
 */
import { spawn } from 'node:child_process';
import { think } from '../src/ai/think';
import { FACTION_IDS } from '../src/content/factions';
import { apply } from '../src/core/engine';
import { books, defcon, fac, living, regionsOf } from '../src/core/rules';
import { newGame } from '../src/core/setup';
import type { FactionId, GameState } from '../src/core/types';

const arg = (name: string, d: number) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? d : Number(process.argv[i + 1]); };
const games = arg('games', 8);
const turns = arg('turns', 120);
const seed0 = arg('seed', 1);

export interface Result {
  seed: number; turn: number; kind: string; winner: FactionId | null; nukes: number; winter: number; wars: number; battles: number; wins: number; annexed: number; revolts: number; eliminated: number; neutral: number[];
  regions: Record<string, number[]>; funds: Record<string, number[]>; ms: number; defcon2: number; commands: Record<string, number>; thinkMax: number; took: Record<string, number>; techs: number[];
}

export function play(seed: number, maxTurns: number): Result {
  const s: GameState = newGame({ player: FACTION_IDS[seed % 8]!, difficulty: 'officer', seed, options: { events: false } });
  for (const f of s.order) fac(s, f).human = false;
  const r: Result = { seed, turn: 0, kind: 'none', winner: null, nukes: 0, winter: 0, wars: 0, battles: 0, wins: 0, annexed: 0, revolts: 0, eliminated: 0, neutral: [], regions: {}, funds: {}, ms: 0, defcon2: 0, commands: {}, thinkMax: 0, took: {}, techs: [] };
  for (const f of FACTION_IDS) { r.regions[f] = []; r.funds[f] = []; }
  const t0 = performance.now();
  while (!s.outcome && s.turn <= maxTurns) {
    if (s.active === s.order.find((f) => fac(s, f).alive)) {
      for (const f of FACTION_IDS) { r.regions[f]!.push(regionsOf(s, f).length); r.funds[f]!.push(fac(s, f).alive ? books(s, f).net.funds : 0); }
      r.neutral.push(Object.values(s.regions).filter((x) => !x.owner).length);
      if (!r.defcon2 && defcon(s) <= 2) r.defcon2 = s.turn;
      r.winter = Math.max(r.winter, s.winter);
      r.techs.push(Math.max(...living(s).map((f) => fac(s, f).techs.length)));
    }
    const a = performance.now();
    let n = 0;
    for (const c of think(s, s.active)) {
      r.commands[c.type] = (r.commands[c.type] ?? 0) + 1;
      for (const e of apply(s, c)) tally(r, e);
      if (s.outcome || ++n > 200) break;
    }
    r.thinkMax = Math.max(r.thinkMax, performance.now() - a);
    if (n > 200) throw new Error(`runaway turn: ${s.active} on turn ${s.turn}`);
    if (!s.outcome) for (const e of apply(s, { type: 'pass' })) tally(r, e);
  }
  r.turn = s.turn;
  r.kind = s.outcome?.kind ?? 'none';
  r.winner = s.outcome?.winner ?? living(s).reduce((a, b) => (regionsOf(s, b).length > regionsOf(s, a).length ? b : a));
  r.ms = performance.now() - t0;
  return r;
}
function tally(r: Result, e: ReturnType<typeof apply>[number]) {
  if (e.e === 'war') r.wars++;
  else if (e.e === 'battle') { r.battles++; if (e.report.win) r.wins++; }
  else if (e.e === 'capture') { if (e.from) r.took[`${e.by}>${e.from}`] = (r.took[`${e.by}>${e.from}`] ?? 0) + 1; }
  else if (e.e === 'annex') r.annexed++;
  else if (e.e === 'revolt') r.revolts++;
  else if (e.e === 'eliminated') r.eliminated++;
  else if (e.e === 'impact' && !e.intercepted && (e.strike.type === 'nuke' || e.strike.type === 'thermo')) r.nukes++;
}

const workers = Math.min(games, arg('workers', 1));
const shard = (first: number, n: number) => new Promise<Result[]>((done, fail) => {
  const p = spawn('npx', ['vite-node', 'tools/sim.ts', '--games', String(n), '--turns', String(turns), '--seed', String(first), '--json'], { stdio: ['ignore', 'pipe', 'inherit'] });
  let text = '';
  p.stdout.on('data', (d) => (text += d));
  p.on('close', (code) => (code ? fail(new Error(`worker exited with ${code}`)) : done(JSON.parse(text))));
});
let out: Result[] = [];
if (workers > 1) {
  const sizes = Array.from({ length: workers }, (_, i) => Math.floor(games / workers) + (i < games % workers ? 1 : 0));
  let at = seed0;
  out = (await Promise.all(sizes.map((n) => { const p = shard(at, n); at += n; return p; }))).flat();
} else for (let i = 0; i < games; i++) out.push(play(seed0 + i, turns));
if (process.argv.includes('--json')) console.log(JSON.stringify(out));
else if (process.argv.includes('--csv')) {
  // Average regions held, month by month, for charting.
  console.log('month,power,regions');
  for (let t = 1; t <= turns; t += 6) for (const f of FACTION_IDS) {
    const v = out.map((r) => r.regions[f]![t - 1] ?? r.regions[f]!.at(-1) ?? 0);
    console.log(`${2061 + Math.floor((t - 1) / 12)}-${String(((t - 1) % 12) + 1).padStart(2, '0')},${f},${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)}`);
  }
}
else {
  const avg = (f: (r: Result) => number) => (out.reduce((a, r) => a + f(r), 0) / out.length).toFixed(1);
  for (const r of out) console.log(`seed ${r.seed}: ${r.kind.padEnd(10)} ${String(r.winner).padEnd(12)} turn ${r.turn}, ${r.eliminated} eliminated, ${r.nukes} nukes, winter ${r.winter.toFixed(0)}, ${r.wars} wars, battles ${r.wins}/${r.battles}, ${r.annexed} annexed, ${r.revolts} revolts, DEFCON 2 on ${r.defcon2 || '-'}, ${r.ms.toFixed(0)} ms (slowest turn ${r.thinkMax.toFixed(0)} ms)`);
  console.log(`\naverages: length ${avg((r) => r.turn)}, nukes ${avg((r) => r.nukes)}, winter ${avg((r) => r.winter)}, wars ${avg((r) => r.wars)}, battles ${avg((r) => r.battles)}, eliminated ${avg((r) => r.eliminated)}`);
  const at = [1, 10, 20, 30, 45, 60, 90, 120].filter((t) => t <= turns);
  console.log(`\nregions held on turn`.padEnd(22) + at.map((t) => String(t).padStart(6)).join(''));
  const mean = (a: number[][], t: number) => { const v = a.map((x) => x[t - 1] ?? x[x.length - 1] ?? 0); return (v.reduce((p, q) => p + q, 0) / v.length).toFixed(1).padStart(6); };
  for (const f of FACTION_IDS) console.log(`  ${f.padEnd(18)} ${at.map((t) => mean(out.map((r) => r.regions[f]!), t)).join('')}   wins ${out.filter((r) => r.winner === f && r.kind !== 'none').length}, leads ${out.filter((r) => r.winner === f && r.kind === 'none').length}`);
  console.log(`  ${'independent'.padEnd(18)} ${at.map((t) => mean(out.map((r) => r.neutral), t)).join('')}`);
  console.log(`\nregions taken per game (row from column)\n${' '.repeat(14)}${FACTION_IDS.map((f) => f.slice(0, 6).padStart(7)).join('')}`);
  for (const a of FACTION_IDS) console.log(`  ${a.padEnd(12)}${FACTION_IDS.map((b) => (a === b ? '-' : (out.reduce((n, r) => n + (r.took[`${a}>${b}`] ?? 0), 0) / out.length).toFixed(1)).padStart(7)).join('')}`);
  console.log(`\nmost technologies known`.padEnd(22) + at.map((t) => mean(out.map((r) => r.techs), t)).join(''));
  const kinds = out.reduce<Record<string, number>>((a, r) => { a[r.kind] = (a[r.kind] ?? 0) + 1; return a; }, {});
  console.log(`\nendings: ${Object.entries(kinds).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`\ncommands per game: ${Object.entries(out.reduce<Record<string, number>>((a, r) => { for (const [k, v] of Object.entries(r.commands)) a[k] = (a[k] ?? 0) + v; return a; }, {})).map(([k, v]) => `${k} ${(v / out.length).toFixed(0)}`).join(', ')}`);
}
