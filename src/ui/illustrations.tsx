import type { JSX } from 'preact';
import type { StoryEvent } from '../content/events';

/** Cut-paper scenes for story cards, 560 by 230. Shapes only, few inks, light always from the upper left. */
const INK = '#10131d';
const PAPER = '#f2e8d2';
const RED = '#d8432f';
const GOLD = '#eab54c';

const seq = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Repeatable scatter, so a scene looks the same each time it is drawn. */
const rnd = (i: number, k = 1) => { const x = Math.sin(i * 127.1 * k + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const poly = (...p: number[]) => { let d = `M${p[0]} ${p[1]}`; for (let i = 2; i < p.length; i += 2) d += `L${p[i]} ${p[i + 1]}`; return `${d}Z`; };
const Rays = ({ x, y, n = 18, r = 700, c, o = 0.18 }: { x: number; y: number; n?: number; r?: number; c: string; o?: number }) => <path opacity={o} fill={c} d={seq(n).map((i) => { const a = (i / n) * Math.PI * 2; const b = a + Math.PI / n; return `M${x} ${y}L${x + Math.cos(a) * r} ${y + Math.sin(a) * r}L${x + Math.cos(b) * r} ${y + Math.sin(b) * r}Z`; }).join('')} />;
const Person = ({ x, y, s = 1, c = INK }: { x: number; y: number; s?: number; c?: string }) => <path transform={`translate(${x} ${y}) scale(${s})`} fill={c} d="M0-46a9 9 0 0 1 9 9c0 4-2 7-5 8.500 9 2 13 8 13 17V0H-17v-11.500c0-9 4-15 13-17-3-1.500-5-4.500-5-8.500a9 9 0 0 1 9-9z" />;
const Lamp = ({ x, y }: { x: number; y: number }) => <g><path d={poly(x, y, x - 210, 230, x + 190, 230)} fill="#ffe2a0" opacity=".2" /><path d={poly(x - 20, y - 4, x - 128, 230, x + 96, 230)} fill="#ffe9b8" opacity=".16" /><path d={`M${x - 30} ${y}Q${x - 26} ${y - 32} ${x} ${y - 34}Q${x + 26} ${y - 32} ${x + 30} ${y}Z`} fill="#2f6b52" /><path d={`M${x - 30} ${y}Q${x - 26} ${y - 32} ${x} ${y - 34}L${x} ${y}Z`} fill="#4c9574" /><rect x={x - 30} y={y} width="60" height="4" rx="2" fill={GOLD} /></g>;

const SCENES: Record<StoryEvent['art'], () => JSX.Element> = {
  radar: () => (
    <>
      <rect width="560" height="230" fill="#0c1f22" />
      <rect width="560" height="230" fill="#123036" opacity=".7" /><path d="M0 0H560V34H0zM0 200H560V230H0z" fill="#081416" />
      {seq(9).map((i) => <rect key={i} x={18 + i * 62} y="10" width="40" height="13" rx="2" fill={i % 4 === 1 ? '#c5442f' : i % 3 === 0 ? '#2b6d5e' : '#1a4640'} />)}
      <circle cx="225" cy="128" r="116" fill="#06120f" /><circle cx="225" cy="128" r="106" fill="#0d3b2e" />
      <path d="M225 128L225 22A106 106 0 0 1 316 74Z" fill="#54e39a" opacity=".5" /><path d="M225 128L316 74A106 106 0 0 1 331 128Z" fill="#54e39a" opacity=".16" />
      {[36, 71, 106].map((r) => <circle key={r} cx="225" cy="128" r={r} fill="none" stroke="#4fc98c" stroke-width="1.400" opacity=".6" />)}
      <path d="M119 128H331M225 22V234" stroke="#4fc98c" stroke-width="1.200" opacity=".45" />
      {seq(11).map((i) => { const k = i - 5; return <path key={i} transform={`translate(${186 + k * 12} ${62 + Math.abs(k) * 9})`} d="M-6-2Q-3-5 0 0Q3-5 6-2Q3-2 0 3Q-3-2-6-2Z" fill="#c9ffe2" />; })}
      <g transform="translate(452 230)"><path d="M-88 0Q-84-70-26-82L30-82Q82-68 88 0Z" fill={INK} /><path d="M-88 0Q-84-70-26-82L-6-82Q-56-60-58 0Z" fill="#1f5747" opacity=".75" /><ellipse cx="0" cy="-116" rx="33" ry="38" fill={INK} /><path d="M-33-116a33 38 0 0 1 20-34q-13 32-3 70a33 38 0 0 1-17-36z" fill="#2b7c62" opacity=".8" /><path d="M-36-116Q-36-160 0-160Q36-160 36-116" fill="none" stroke="#e6ddc4" stroke-width="7" /><rect x="-45" y="-130" width="17" height="33" rx="7" fill="#e6ddc4" /><rect x="29" y="-130" width="17" height="33" rx="7" fill="#b9ae92" /></g>
      <g transform="translate(362 201)"><path d="M-15-26H15V0H-15Z" fill={PAPER} /><path d="M4-26H15V0H4Z" fill="#c9bb98" /><path d="M15-21q12 0 12 8t-12 8" fill="none" stroke={PAPER} stroke-width="4" /><path d="M-6-34q-5-6 0-12t0-12M5-34q-5-6 0-12t0-12" fill="none" stroke="#e8f5ec" stroke-width="2" opacity=".5" /></g>
    </>
  ),
  crowd: () => (
    <>
      <rect width="560" height="230" fill="#e2572f" /><Rays x={280} y={190} c="#ffb84a" o={0.42} n={22} />
      <circle cx="280" cy="150" r="66" fill="#ffd98a" />
      <path d="M0 230V120H34V92H70V128H104V74H142V110H170V230ZM560 230V96H528V132H496V66H462V118H430V104H400V230Z" fill="#8f2a2b" />
      {seq(34).map((i) => <rect key={i} x={[8, 46, 112, 150, 404, 436, 470, 502, 536][i % 9]! + (i % 2) * 10} y={104 + Math.floor(i / 9) * 24 + (i % 3) * 5} width="6" height="9" fill="#f6b04c" opacity={rnd(i) > 0.4 ? 0.8 : 0.1} />)}
      {[[92, 96, -7, 74, 'M-24-6H24M-24 5H12'], [214, 74, 5, 82, 'M-26-6H26M-26 6H18'], [352, 82, -4, 78, 'M-22 0H22M0-9V9'], [468, 98, 8, 70, 'M-20-6H20M-20 5H20']].map(([x, y, r, w, d], i) => <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}><rect x="-2.500" y="0" width="5" height="120" fill="#5c1f22" /><rect x={-(w as number) / 2} y="-22" width={w} height="42" fill={PAPER} /><path d={`M${-(w as number) / 2} 20L${(w as number) / 2}-22V20Z`} fill="#d9caa6" opacity=".6" /><path d={d as string} stroke={RED} stroke-width="6" /></g>)}
      {seq(15).map((i) => <Person key={i} x={i * 41 - 6 + rnd(i) * 12} y={208 + rnd(i, 2) * 8} s={1.2 + rnd(i, 3) * 0.2} c="#5c1f22" />)}
      {[128, 284, 416].map((x, i) => <path key={x} transform={`translate(${x} ${148 + i * 5}) rotate(${i * 6 - 5})`} d="M-9-26Q-9-34 0-34Q11-34 11-24V-9L7-3V56H-8V-3L-11-10V-20Q-11-24-9-26Z" fill={INK} />)}
      {seq(12).map((i) => <Person key={i} x={i * 52 + 4 + rnd(i, 5) * 14} y={236 + rnd(i, 7) * 8} s={1.6 + rnd(i, 4) * 0.3} />)}
    </>
  ),
  lab: () => (
    <>
      <rect width="560" height="230" fill="#152a4e" /><Rays x={392} y={104} c="#4fa3d8" o={0.18} n={20} />
      {seq(4).map((i) => <g key={i} transform={`translate(${i * 58 + 12} 24)`}><rect width="50" height="180" rx="3" fill="#0b1730" /><rect width="16" height="180" rx="3" fill="#1b3158" />{seq(9).map((k) => <g key={k}><rect x="6" y={9 + k * 19} width="38" height="12" fill="#22406f" /><circle cx={12} cy={15 + k * 19} r="2.400" fill={rnd(i * 9 + k) > 0.6 ? '#ffb347' : '#5fe0c0'} /><path d={`M20 ${15 + k * 19}h${8 + rnd(i + k) * 14}`} stroke="#5f86bd" stroke-width="2" /></g>)}</g>)}
      <circle cx="392" cy="104" r="76" fill="#0b1730" /><circle cx="392" cy="104" r="64" fill="#1d5c8f" /><circle cx="392" cy="104" r="64" fill="none" stroke="#7fd0f5" stroke-width="3" />
      <path d="M334 104Q392 52 450 104Q392 156 334 104Z" fill={PAPER} /><circle cx="392" cy="104" r="25" fill={RED} /><circle cx="392" cy="104" r="11" fill={INK} /><circle cx="384" cy="96" r="5" fill="#fff" />
      <path d="M0 204H560V230H0Z" fill="#0a1224" />
      <g transform="translate(286 204)"><path d="M-11-88H11V-58L32-10Q36 0 24 0H-24Q-36 0-32-10L-11-58Z" fill="#d9ecf5" opacity=".34" /><path d="M-23-30H23L32-10Q36 0 24 0H-24Q-36 0-32-10Z" fill="#69e08e" /><path d="M2-30H23L32-10Q36 0 24 0H10Z" fill="#36a866" /><rect x="-15" y="-94" width="30" height="8" rx="3" fill="#d9ecf5" /><circle cx="-6" cy="-16" r="4" fill="#d6ffe2" /><circle cx="8" cy="-22" r="3" fill="#d6ffe2" /><circle cx="3" cy="-44" r="3" fill="#69e08e" /></g>
      <g transform="translate(508 230)"><path d="M-50 0Q-48-62-14-72H16Q48-62 50 0Z" fill={PAPER} /><path d="M6-72H16Q48-62 50 0H12Z" fill="#cdbf9e" /><path d="M-12-72L1-42L15-72Z" fill="#27406b" /><ellipse cx="0" cy="-98" rx="23" ry="27" fill="#b9805c" /><path d="M-24-102Q-26-132 2-132Q30-130 24-98Q14-116-6-114Q-18-112-24-102Z" fill={INK} /><path d="M-23-99H-3V-90H-23ZM1-99H21V-90H1Z" fill="#7fd0f5" /></g>
    </>
  ),
  money: () => (
    <>
      <rect width="560" height="230" fill="#17443a" /><Rays x={280} y={148} c="#f1c55f" o={0.26} n={26} />
      <ellipse cx="280" cy="206" rx="240" ry="22" fill="#0b241f" />
      <path d={poly(168, 118, 392, 118, 366, 34, 194, 34)} fill="#5a2f1c" /><path d={poly(184, 112, 376, 112, 354, 44, 206, 44)} fill="#8a4a2a" /><path d="M250 34Q250 16 280 16Q310 16 310 34" fill="none" stroke="#3b1e12" stroke-width="8" />
      <path d={poly(184, 112, 376, 112, 372, 100, 188, 100)} fill="#fff2bd" opacity=".85" />
      <rect x="156" y="118" width="248" height="82" rx="5" fill="#6b3a22" /><path d="M300 118H399Q404 118 404 123V195Q404 200 399 200H282Z" fill="#4c2716" /><rect x="156" y="134" width="248" height="5" fill="#3b1e12" /><rect x="198" y="126" width="26" height="20" rx="2" fill={GOLD} /><rect x="336" y="126" width="26" height="20" rx="2" fill="#c08c2c" />
      {seq(6).map((i) => <g key={i} transform={`translate(${190 + i * 31} ${108 - (i % 2) * 7}) rotate(${(i - 2.5) * 3})`}><rect width="34" height="20" fill="#9fd6a4" /><rect x="3" y="3" width="28" height="14" fill="none" stroke="#3e8a5c" stroke-width="2" /><circle cx="17" cy="10" r="4" fill="#3e8a5c" /></g>)}
      {[[66, 6], [106, 3], [452, 4], [492, 7]].map(([x, n]) => seq(n!).map((i) => <g key={`${x}-${i}`} transform={`translate(${x! + (i % 2) * 2} ${198 - i * 11})`}><path d="M-20-4V4A20 6 0 0 0 20 4V-4Z" fill="#a9751f" /><ellipse cx="0" cy="-4" rx="20" ry="6" fill={GOLD} /><ellipse cx="-3" cy="-5" rx="12" ry="3" fill="#ffe1a0" /></g>))}
      {seq(9).map((i) => <circle key={i} cx={60 + i * 55} cy={28 + rnd(i) * 62} r={2 + rnd(i, 2) * 2} fill="#ffe9ae" opacity=".8" />)}
    </>
  ),
  letter: () => (
    <>
      <rect width="560" height="230" fill="#2b1d25" /><path d="M0 0H560V120H0Z" fill="#35232d" />
      {seq(7).map((i) => <rect key={i} x={i * 84} y="0" width="2" height="120" fill="#241720" />)}
      <path d="M0 120H560V230H0Z" fill="#71412a" /><path d="M0 120H560V128H0Z" fill="#94593a" />{seq(5).map((i) => <path key={i} d={`M0 ${142 + i * 19}Q${180 + i * 30} ${136 + i * 20} 560 ${146 + i * 18}`} stroke="#5e3421" stroke-width="2" fill="none" />)}
      <Lamp x={420} y={62} /><path d="M417 30H423V0H417ZM450 62H456V188H450Z" fill={GOLD} /><ellipse cx="453" cy="190" rx="34" ry="8" fill="#2f6b52" />
      <g transform="translate(236 150) rotate(-7)"><path d="M-108-64H108V64H-108Z" transform="translate(7 9)" fill="#3e2015" opacity=".6" /><rect x="-108" y="-64" width="216" height="128" fill={PAPER} /><path d="M-108 64L-18-8H18L108 64Z" fill="#ddcfac" /><path d="M-108-64L0 24L108-64Z" fill="#fffaf0" /><path d="M-108-64L0 24L108-64" fill="none" stroke="#cbbb95" stroke-width="2.500" /><path d="M-24 16C-26-2-10-12 4-10C22-8 30 4 25 20C22 36 6 42-8 36C-18 33-23 28-24 16Z" fill="#8f1f1f" /><path d="M-19 14C-20 0-8-8 3-6C-6-1-10 8-8 22C-9 28-10 31-11 31C-16 28-19 23-19 14Z" fill="#c9403a" /><path d="M1 3l3.500 7.500 8 .8-6 5.400 1.800 8L1 20.500l-7.300 4.200 1.800-8-6-5.400 8-.8z" fill="#5c1012" /></g>
      <g transform="translate(76 176) rotate(28)"><rect x="-5" y="-74" width="10" height="88" rx="4" fill={INK} /><path d="M-5 14H5L0 34Z" fill={GOLD} /><rect x="-5" y="-22" width="10" height="5" fill={GOLD} /></g>
    </>
  ),
  ship: () => (
    <>
      <rect width="560" height="230" fill="#173a5e" /><path d="M0 0H560V132H0Z" fill="#20507c" /><circle cx="424" cy="56" r="34" fill="#fdf0c8" /><circle cx="424" cy="56" r="58" fill="#fdf0c8" opacity=".12" /><circle cx="424" cy="56" r="92" fill="#fdf0c8" opacity=".07" />
      {seq(22).map((i) => <circle key={i} cx={rnd(i) * 560} cy={rnd(i, 2) * 100} r={0.8 + rnd(i, 3) * 1.2} fill={PAPER} opacity=".8" />)}
      <path d="M0 58Q90 44 190 62T360 54L560 72V84Q440 74 330 82T120 78T0 84Z" fill="#2c6392" opacity=".7" />
      <path d="M0 138L46 96L78 112L120 74L176 138Z" fill="#0e2740" /><path d="M120 74L176 138H126Z" fill="#0a1d31" />
      <rect y="132" width="560" height="98" fill="#0f2f4e" />{seq(9).map((i) => <path key={i} d={`M${392 - i * 4} ${140 + i * 10}H${456 + i * 5}`} stroke="#f7e6b6" stroke-width={3.4 - i * 0.15} opacity={0.62 - i * 0.05} />)}
      <g transform="translate(262 150)"><path d="M-128-20H124L96 30H-100Z" fill={INK} /><path d="M-128-20H-52L-60 30H-100Z" fill="#a83426" /><path d="M-52-20H124L117-7H-54Z" fill="#c9412e" /><path d="M-96-20V-46H-34V-20Z" fill={PAPER} /><path d="M-62-46H-34V-20H-62Z" fill="#cbbd9b" /><path d="M-86-46V-66H-46V-46Z" fill="#e4d8ba" /><rect x="-72" y="-94" width="15" height="28" fill={RED} /><rect x="-72" y="-86" width="15" height="6" fill={INK} /><path d="M-64-96Q-52-116-34-108Q-16-128 8-112Q30-122 44-106Q24-98 8-102Q-14-92-34-98Q-50-92-64-96Z" fill="#8fa6b8" opacity=".6" />{seq(6).map((i) => <rect key={i} x={-22 + i * 22} y={-40 + (i % 2) * 0} width="20" height="20" fill={['#e0a63c', '#3a86a8', '#c9412e', '#5a9a6a', '#e0a63c', '#3a86a8'][i]} />)}{seq(4).map((i) => <rect key={i} x={0 + i * 22} y="-61" width="20" height="20" fill={['#5a9a6a', '#c9412e', '#3a86a8', '#e0a63c'][i]} />)}{seq(4).map((i) => <circle key={i} cx={-88 + i * 14} cy="-34" r="3" fill="#ffcf6a" />)}</g>
      {seq(4).map((r) => <path key={r} d={`M-20 ${178 + r * 15}${seq(16).map((i) => `q20 ${i % 2 ? 9 : -9} 40 0`).join('')}V260H-20Z`} transform={`translate(${-r * 13} 0)`} fill={['#1c5078', '#174467', '#123855', '#0d2a42'][r]} />)}
    </>
  ),
  snow: () => (
    <>
      <rect width="560" height="230" fill="#0d1b3a" />
      <path d="M0 74Q80 14 170 58T330 40T560 72V104Q440 60 340 84T170 92T0 122Z" fill="#3fd3a0" opacity=".42" /><path d="M0 98Q110 44 220 80T420 56T560 92V116Q440 80 320 102T120 104T0 138Z" fill="#7ce7f0" opacity=".28" /><path d="M0 52Q120 8 240 40T560 34V48Q400 30 250 58T0 74Z" fill="#a070e8" opacity=".3" />
      {seq(26).map((i) => <circle key={i} cx={rnd(i, 8) * 560} cy={rnd(i, 4) * 88} r={0.8 + rnd(i) * 1.1} fill="#fff" opacity=".85" />)}
      <path d="M0 150L70 106L130 140L214 88L286 146L372 112L452 148L510 122L560 144V230H0Z" fill="#6d8db5" /><path d="M214 88L286 146L240 150L222 118ZM70 106L130 140L92 146ZM372 112L452 148L398 150Z" fill="#48689a" />
      <path d="M0 172Q140 142 290 166T560 158V230H0Z" fill="#e8f0f7" /><path d="M0 200Q170 172 330 194T560 188V230H0Z" fill="#c3d5e6" />
      <g transform="translate(310 176)"><path d="M-92 0V-34Q-92-46-80-46H64Q76-46 76-34V0Z" fill="#c23a2c" /><path d="M10-46H64Q76-46 76-34V0H10Z" fill="#8f2620" /><path d="M-96-34Q-94-56-76-56H60Q80-56 80-34Q0-48-96-34Z" fill="#fff" />{[-72, -44, -16, 26].map((x) => <rect key={x} x={x} y="-29" width="17" height="14" rx="2" fill="#ffd97a" />)}<rect x="48" y="-29" width="17" height="29" fill="#3a1412" /><path d="M-82 0V12M-40 0V12M10 0V12M62 0V12" stroke="#40212a" stroke-width="5" /><path d="M96 4V-104M96-70L78 4M96-70L114 4M84-24H108" stroke="#2a3b5c" stroke-width="3.500" fill="none" /><path d="M96-104L132-94L96-84Z" fill={RED} /></g>
      <g transform="translate(142 206)">{[0, 34, 62].map((x, i) => <g key={x} transform={`translate(${x} ${i % 2 * 5}) scale(${1 - i * 0.13})`}><path d="M0-42Q15-42 15-22Q18-2 11 0H-11Q-18-2-15-22Q-15-42 0-42Z" fill={INK} /><path d="M0-30Q9-28 9-14Q9-2 0-1Q-9-2-9-14Q-9-28 0-30Z" fill="#fff" /><path d="M-3-35L-14-32L-3-30Z" fill={GOLD} /><path d="M-10 0h8v3h-8zM3 0h8v3H3z" fill={GOLD} /></g>)}</g>
      {seq(40).map((i) => <circle key={i} cx={rnd(i, 11) * 560} cy={rnd(i, 13) * 230} r={1.2 + rnd(i, 6) * 2.2} fill="#fff" opacity={0.4 + rnd(i, 5) * 0.5} />)}
    </>
  ),
  flag: () => (
    <>
      <rect width="560" height="230" fill="#e9a83a" /><Rays x={222} y={196} c="#fff0c2" o={0.4} n={24} />
      <path d="M0 176L64 140L128 166L206 118L296 172L372 138L456 170L560 134V230H0Z" fill="#b2622c" /><path d="M206 118L296 172L238 182ZM372 138L456 170L406 178ZM64 140L128 166L88 174Z" fill="#8b4822" />
      <path d="M0 206Q120 164 246 190T560 188V230H0Z" fill="#3a1d1c" />
      <g transform="translate(238 196)"><path d="M-4 0L4 0L2-184H-2Z" fill="#241215" /><circle cx="0" cy="-187" r="6" fill={PAPER} /><path d="M2-180C40-200 78-160 122-174C150-182 172-176 190-168L176-122L194-84C160-98 132-96 104-88C70-78 40-108 2-90Z" fill={RED} /><path d="M54-183C40-187 20-188 2-180V-90C20-99 38-94 54-90ZM122-174C150-182 172-176 190-168L176-122L194-84C160-98 136-96 118-91Z" fill="#a52c22" opacity=".65" /><path d="M88-158l6 13.500 14.600 1.600-10.900 9.900 3 14.400L88-126l-12.700 7.300 3-14.400-10.900-9.900 14.600-1.600z" transform="translate(4 2)" fill={PAPER} /></g>
      {[[204, 1.35], [174, 1.1], [282, 1.25], [316, 1.05]].map(([x, s]) => <Person key={x} x={x!} y={206} s={s!} c="#241215" />)}<path d="M206 156L236 128L240 134L214 168ZM280 160L246 140L244 147L274 172Z" fill="#241215" />
      {seq(14).map((i) => <path key={i} d="M0 0l7 2-4 5z" transform={`translate(${rnd(i, 9) * 560} ${rnd(i, 2) * 130}) rotate(${rnd(i) * 360})`} fill={i % 2 ? PAPER : RED} opacity=".85" />)}
    </>
  ),
  tower: () => (
    <>
      <rect width="560" height="230" fill="#25305c" /><path d="M0 120H560V230H0Z" fill="#3a3f74" /><path d="M0 98Q150 84 300 102T560 92V150H0Z" fill="#d9705a" opacity=".55" />
      {seq(26).map((i) => <circle key={i} cx={rnd(i, 3) * 560} cy={rnd(i, 9) * 90} r={0.8 + rnd(i) * 1.2} fill={PAPER} opacity=".8" />)}
      <path d={poly(352, 58, 0, 6, 0, 98)} fill="#fff0b4" opacity=".5" /><path d={poly(352, 58, 0, 34, 0, 76)} fill="#fff7d6" opacity=".55" /><path d={poly(352, 58, 560, 26, 560, 84)} fill="#fff0b4" opacity=".3" />
      <rect y="146" width="560" height="84" fill="#1b2a52" />{seq(8).map((i) => <path key={i} d={`M${rnd(i, 4) * 420} ${156 + i * 9}h${50 + rnd(i, 2) * 80}`} stroke="#6f83b8" stroke-width="2" opacity=".5" />)}
      <path d="M250 230Q276 184 318 176L402 170Q452 182 486 230Z" fill="#141b34" /><path d="M318 176L402 170Q424 175 442 188L336 200Z" fill="#2b3357" />
      <path d={poly(328, 184, 376, 184, 368, 74, 336, 74)} fill={PAPER} /><path d={poly(354, 184, 376, 184, 368, 74, 354, 74)} fill="#c5b592" /><path d={poly(330.200, 154, 373.800, 154, 371.900, 128, 332.100, 128)} fill={RED} /><path d={poly(334, 102, 370, 102, 368.600, 84, 335.300, 84)} fill={RED} /><path d={poly(354, 154, 373.800, 154, 371.900, 128, 354, 128)} fill="#9c2a20" /><path d={poly(354, 102, 370, 102, 368.600, 84, 354, 84)} fill="#9c2a20" />
      <rect x="328" y="68" width="48" height="7" fill={INK} /><rect x="338" y="46" width="28" height="22" fill="#fff3c0" /><path d="M334 46H370L352 28Z" fill={INK} /><path d="M345 46V68M359 46V68" stroke={INK} stroke-width="2" /><rect x="346" y="166" width="13" height="18" rx="6" fill={INK} />
      <path d="M398 176V152H436V178L398 182Z" fill="#8a3a30" /><path d="M392 154L417 136L442 154Z" fill="#54211f" /><rect x="408" y="160" width="10" height="9" fill="#ffd97a" />
    </>
  ),
  phone: () => (
    <>
      <rect width="560" height="230" fill="#17131f" /><path d={poly(280, -40, 40, 230, 520, 230)} fill="#3c2030" /><path d={poly(280, -40, 122, 230, 438, 230)} fill="#5e2a35" />
      <ellipse cx="280" cy="206" rx="218" ry="24" fill="#0d0a12" /><path d="M62 206A218 24 0 0 1 498 206Z" fill="#7b3a35" opacity=".55" />
      <g transform="translate(280 198)"><path d="M-104 0Q-104-40-64-70L-44-88H44L64-70Q104-40 104 0Z" fill="#c42a22" /><path d="M20-88H44L64-70Q104-40 104 0H44Q52-44 20-88Z" fill="#8c1a1a" /><path d="M-104 0H104V8H-104Z" fill="#5f1013" /><circle cx="0" cy="-38" r="34" fill="#7a1417" /><circle cx="0" cy="-38" r="29" fill={PAPER} />{seq(10).map((i) => { const a = (i / 11) * Math.PI * 2 - 1; return <circle key={i} cx={Math.cos(a) * 19.5} cy={-38 + Math.sin(a) * 19.5} r="4.300" fill="#4a1012" />; })}<circle cx="0" cy="-38" r="9" fill="#c42a22" />
        <g transform="translate(0-104) rotate(-9)"><path d="M-112 8Q-116-26-74-30Q-60-31-54-22Q0-34 54-22Q60-31 74-30Q116-26 112 8Q112 16 102 16H64Q54 16 54 6L50-2Q0-12-50-2L-54 6Q-54 16-64 16H-102Q-112 16-112 8Z" fill="#e0382c" /><path d="M-112 8Q-116-26-74-30Q-60-31-54-22Q0-34 54-22L52-15Q0-26-52-13Q-60-22-74-21Q-104-18-105 12Q-112 14-112 8Z" fill="#ff7d66" /></g></g>
      {[[-1, 140, 74], [1, 420, 56]].map(([d, x, y]) => <g key={d} fill="none" stroke={GOLD} stroke-width="6" stroke-linecap="round"><path d={`M${x} ${y}q${d! * 18} 20 0 42`} /><path d={`M${x! + d! * 18} ${y! - 12}q${d! * 28} 32 0 66`} opacity=".7" /><path d={`M${x! + d! * 36} ${y! - 24}q${d! * 38} 44 0 90`} opacity=".4" /></g>)}
      <path d="M384 196Q430 214 470 192T560 206" fill="none" stroke="#8c1a1a" stroke-width="6" />
    </>
  ),
  star: () => (
    <>
      <rect width="560" height="230" fill="#3a1b57" /><Rays x={280} y={96} c="#ff9f6b" o={0.3} n={28} />
      <path d={poly(76, 0, 128, 0, 326, 210, 214, 210)} fill="#ffe9ae" opacity=".22" /><path d={poly(432, 0, 484, 0, 346, 210, 234, 210)} fill="#ffe9ae" opacity=".22" />
      <path d="M280 14l24.500 56 61 6.300-45.700 40.700 13.200 60L280 146l-53 31 13.200-60-45.700-40.700 61-6.300z" fill={GOLD} /><path d="M280 14l24.500 56 61 6.300-45.700 40.700 13.200 60L280 146z" fill="#bf7f22" /><path d="M280 14v132l53 31-13.200-60zM194.500 76.300L280 104l-39.800 13z" fill="#ffd98a" opacity=".45" />
      {seq(20).map((i) => <path key={i} transform={`translate(${rnd(i, 3) * 560} ${rnd(i, 7) * 160}) scale(${0.5 + rnd(i) * 0.8})`} d="M0-7L1.700-1.700L7 0L1.700 1.700L0 7L-1.700 1.700L-7 0L-1.700-1.700Z" fill={PAPER} opacity=".85" />)}
      <path d="M0 196Q280 172 560 196V230H0Z" fill="#1a0c2b" />
      <path d="M0 0H46Q62 110 30 196L0 200ZM560 0H514Q498 110 530 196L560 200Z" fill="#a82a3a" /><path d="M14 0H26Q40 110 14 198L4 199Q24 110 14 0ZM546 0H534Q520 110 546 198L556 199Q536 110 546 0Z" fill="#6f1728" />
      {seq(12).map((i) => <Person key={i} x={26 + i * 46 + rnd(i) * 10} y={238} s={1.15 + rnd(i, 2) * 0.25} c="#0f0719" />)}
      {[96, 206, 356, 470].map((x) => <path key={x} transform={`translate(${x} 196)`} d="M-20 8L-12-26L-7-26L-5 0L6 0L9-26L14-26L18 8Z" fill="#0f0719" />)}
    </>
  ),
  mine: () => (
    <>
      <rect width="560" height="230" fill="#d98a4a" /><circle cx="130" cy="64" r="36" fill="#ffe0a0" /><circle cx="130" cy="64" r="64" fill="#ffe0a0" opacity=".2" />
      <path d="M0 118L90 92L170 112L268 82L360 116L470 86L560 110V230H0Z" fill="#b4602f" /><path d="M268 82L360 116L290 124ZM470 86L560 110V122L486 118Z" fill="#8f4722" />
      <path d="M0 136H560V230H0Z" fill="#7a3a20" /><path d="M96 136H498L458 156H134Z" fill="#5d2917" /><path d="M134 156H458L424 178H166Z" fill="#7a3a20" /><path d="M166 178H424L394 200H196Z" fill="#4c2013" /><path d="M196 200H394L374 230H216Z" fill="#1d0c0b" />
      <path d="M298 156H458L424 178H304ZM300 200H394L374 230H306Z" fill="#000" opacity=".16" />
      <g transform="translate(396 136)" stroke={INK} fill="none"><path d="M-34 0L-4-112H4L34 0M-26-30H26M-19-56H19M-12-82H12M-34 0L19-56L-12-82M34 0L-19-56L12-82" stroke-width="4.500" /><path d="M-4-112L-70 0" stroke-width="3" /><circle cx="0" cy="-114" r="12" fill="#c9412e" stroke-width="5" /></g>
      <path d="M396 22L300 200" stroke={INK} stroke-width="2.500" /><rect x="286" y="196" width="26" height="20" rx="2" fill={GOLD} /><path d="M299 196H310Q312 196 312 198V214Q312 216 310 216H299Z" fill="#a9751f" />
      <g transform="translate(166 136)"><path d="M-46 0V-22H-6L6-40H34V0Z" fill={GOLD} /><path d="M6-40H34V0H6Z" fill="#b57d24" /><rect x="11" y="-35" width="18" height="14" fill="#33425c" /><circle cx="-30" cy="2" r="10" fill={INK} /><circle cx="20" cy="2" r="12" fill={INK} /><path d="M-46-22L-52-34H-2L-8-22Z" fill="#5d2917" /></g>
      <path d="M20 170l18 8-8 14 22 10-6 20M494 168l-14 10 12 12-18 12 8 22M80 196l14 6-4 12" fill="none" stroke="#4c2013" stroke-width="3" />
      {[[232, 0.55], [252, 0.55], [348, 0.6]].map(([x, s]) => <Person key={x} x={x!} y={179} s={s!} />)}
    </>
  ),
  statue: () => (
    <>
      <rect width="560" height="230" fill="#4f8fb0" /><Rays x={286} y={64} c="#e9f4f2" o={0.28} n={20} />
      <path d="M0 78Q60 60 120 76Q170 56 226 78H0ZM380 58Q430 40 480 56Q520 44 560 58V72H380Z" fill="#e9f4f2" opacity=".8" />
      <path d="M0 230V150H40V128H72V158H110V138H146V170H182V230ZM560 230V140H524V162H490V122H452V156H412V230Z" fill="#2f5e7c" />
      <g transform="translate(286 0)"><path d="M-62 230L-54 178H54L62 230Z" fill={PAPER} /><path d="M8 178H54L62 230H8Z" fill="#c8b991" /><rect x="-60" y="172" width="120" height="9" fill="#fffaf0" /><path d="M-30 172V126L-36 86Q-34 66-14 62H14Q36 66 36 86L30 126V172H6L0 132L-6 172Z" fill={GOLD} /><path d="M4 62H14Q36 66 36 86L30 126V172H6L4 140Z" fill="#a9751f" /><path d="M-36 90L-70 34L-60 27L-26 72Z" fill={GOLD} /><circle cx="-67" cy="27" r="8" fill={GOLD} /><path d="M36 88L52 128L32 142L28 132L38 124L28 96Z" fill="#a9751f" /><circle cx="0" cy="44" r="18" fill={GOLD} /><path d="M0 26A18 18 0 0 1 0 62Q10 44 0 26Z" fill="#a9751f" /><path d="M-34 104H34V111H-34Z" fill="#8a5c18" opacity=".6" /></g>
      <path d="M150 230V22M166 230V22M150 40L166 56M166 40L150 56M150 72L166 88M166 72L150 88M150 104L166 120M166 104L150 120M150 136L166 152M166 136L150 152M150 168L166 184M166 168L150 184" stroke="#20384a" stroke-width="3" fill="none" /><path d="M96 26H336V18H96Z" fill="#d8432f" /><path d="M158 2L96 20M158 2L300 20M158 2V22" stroke="#20384a" stroke-width="2.500" fill="none" /><rect x="96" y="26" width="26" height="16" fill="#20384a" />
      {seq(9).map((i) => <Person key={i} x={24 + i * 64 + rnd(i) * 16} y={236} s={0.95 + rnd(i, 2) * 0.2} c="#16293a" />)}
    </>
  ),
};

export const Art = ({ name }: { name: StoryEvent['art'] }) => <svg class="art" viewBox="0 0 560 230" preserveAspectRatio="xMidYMid slice" aria-hidden="true">{SCENES[name]()}</svg>;
export const ART_NAMES = Object.keys(SCENES) as StoryEvent['art'][];
