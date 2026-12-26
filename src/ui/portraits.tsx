import { MARKS } from '../content/marks';
import type { ComponentChildren, JSX } from 'preact';
import { FACTIONS, type FactionId } from '../content/factions';
import type { Speech } from '../game/store';

export type Mood = Speech['mood'];
type P = JSX.Element | null;

/** Poster inks for one person: three skin tones, three hair tones, three cloth tones. */
interface Look {
  skin: [string, string, string];
  hair: [string, string, string];
  cloth: [string, string, string];
  lips: string;
  iris: string;
  /** Half-widths of cheek, jaw and chin, then the top of the skull and the bottom of the chin. */
  head: [number, number, number, number, number];
  brow: { w: number; y: number; arch: number; color?: string };
  eye: { y: number; gap: number; w: number; open: number; lash?: boolean };
  nose: { w: number; y: number };
  mouth: { y: number; w: number; full: number; smile: number; teeth?: boolean };
  age: number;
  back?: (l: Look) => P;
  cloth_: (l: Look, c: string) => P;
  front: (l: Look, c: string) => P;
  over?: (l: Look, c: string, m: Mood) => P;
}
const INK = '#12131c';
const C = 120;

const headPath = ([w, j, c, t, b]: Look['head']) =>
  `M${C - w} 130C${C - w} ${t + 26} ${C - w * 0.62} ${t} ${C} ${t}C${C + w * 0.62} ${t} ${C + w} ${t + 26} ${C + w} 130C${C + w} 158 ${C + j + 4} 174 ${C + j - 2} 187C${C + j - 10} 201 ${C + c + 4} ${b} ${C} ${b}C${C - c - 4} ${b} ${C - j + 10} 201 ${C - j + 2} 187C${C - j - 4} 174 ${C - w} 158 ${C - w} 130Z`;
/** The unlit half: runs down the brow, bridge and side of the nose, over the lips, to the chin. */
const shadePath = (l: Look) => {
  const n = l.nose;
  const b = l.head[4];
  return `M${C + 16} 40L${C + 13} ${l.eye.y - 22}C${C + 9} ${l.eye.y - 12} ${C + 5} ${l.eye.y - 6} ${C + 6} ${l.eye.y + 4}L${C + 5 + n.w * 0.35} ${n.y - 10}C${C + n.w + 1} ${n.y - 6} ${C + n.w + 2} ${n.y + 1} ${C + 3} ${n.y + 4}L${C + 5} ${l.mouth.y - 6}L${C + 10} ${l.mouth.y + 5}L${C + 4} ${l.mouth.y + 13}C${C + 12} ${b - 12} ${C + 9} ${b - 4} ${C + 2} ${b + 4}L${C + 80} ${b + 10}L${C + 80} 40Z`;
};

function Eyes({ l, m }: { l: Look; m: Mood }) {
  const { y, gap, w, open } = l.eye;
  const o = open * { calm: 1, pleased: 0.78, angry: 0.74, afraid: 1.35 }[m];
  const one = (side: 1 | -1) => {
    const x = C + side * gap;
    const inn = x - side * (w / 2);
    const out = x + side * (w / 2);
    const lid = m === 'angry' ? 2.4 : 0;
    const top = y - o * 6.4;
    const almond = `M${inn} ${y + 1.4}C${inn + side * w * 0.2} ${top + lid} ${out - side * w * 0.34} ${top - 0.8} ${out} ${y - 1.2}C${out - side * w * 0.28} ${y + o * 4.4} ${inn + side * w * 0.24} ${y + o * 4.6} ${inn} ${y + 1.4}Z`;
    const id = `e${side}${l.iris.slice(1)}${m}`;
    const look = m === 'afraid' ? 1.5 : 0;
    return (
      <g>
        <path d={`M${inn - side * 3} ${y - 9}C${x} ${y - 17} ${out + side * 5} ${y - 12} ${out + side * 6} ${y - 1}C${out} ${y + 10} ${inn} ${y + 11} ${inn - side * 2} ${y + 4}Z`} fill={l.skin[side > 0 ? 2 : 1]} opacity={side > 0 ? 0.55 : 0.5} />
        <clipPath id={id}><path d={almond} /></clipPath>
        <path d={almond} fill={side > 0 ? '#c9c4bd' : '#f4efe6'} />
        <g clip-path={`url(#${id})`}>
          <circle cx={x + look} cy={y - 0.6} r={m === 'afraid' ? 4.1 : 5} fill={l.iris} />
          <circle cx={x + look} cy={y - 0.6} r={m === 'afraid' ? 1.7 : 2.4} fill={INK} />
          <circle cx={x - 1.7 + look} cy={y - 2.4} r={1.25} fill="#fff" />
          <path d={`M${inn - side * 2} ${y - 12}H${out + side * 2}V${top + 3.4 + lid}H${inn - side * 2}Z`} fill={INK} opacity=".28" />
        </g>
        <path d={`M${inn} ${y + 1.4}C${inn + side * w * 0.2} ${top + lid} ${out - side * w * 0.34} ${top - 0.8} ${out + side * (l.eye.lash ? 4 : 1)} ${y - (l.eye.lash ? 4.4 : 1.2)}`} fill="none" stroke={INK} stroke-width={l.eye.lash ? 2.9 : 2.1} stroke-linecap="round" />
        <path d={`M${inn + side * 3} ${y + o * 4.2 + 4.2}Q${x + side} ${y + o * 4.2 + 7.4} ${out - side * 1} ${y + o * 2.6 + 3.6}`} fill="none" stroke={l.skin[2]} stroke-width="1.3" opacity={0.25 + l.age * 0.5} stroke-linecap="round" />
      </g>
    );
  };
  return <>{one(-1)}{one(1)}</>;
}
function Brows({ l, m }: { l: Look; m: Mood }) {
  const { w, y, arch } = l.brow;
  const inner = { calm: 0, pleased: -2.5, angry: 6.5, afraid: -6.5 }[m];
  const outer = { calm: 0, pleased: -3.5, angry: -2, afraid: 2.5 }[m];
  const lift = { calm: 0, pleased: -3, angry: 2, afraid: -4 }[m];
  const one = (side: 1 | -1) => {
    const a = C + side * (l.eye.gap - l.eye.w * 0.58);
    const b = C + side * (l.eye.gap + l.eye.w * 0.72);
    const q = side < 0 && l.brow.arch > 5 && m === 'calm' ? -3 : 0; // one eyebrow has opinions
    const yi = y + inner + lift;
    const yo = y + outer + lift + q;
    return <path d={`M${a} ${yi + w * 0.5}C${a + side * 6} ${yi - w * 0.6} ${b - side * 14} ${yo - arch - w * 0.7} ${b} ${yo + 1.5}C${b - side * 12} ${yo - arch + w * 0.55} ${a + side * 8} ${yi + w * 0.6} ${a} ${yi + w * 0.5}Z`} fill={l.brow.color ?? l.hair[1]} />;
  };
  return <>{one(-1)}{one(1)}{m === 'angry' && <path d={`M${C - 3} ${y + 2}l1 8M${C + 4} ${y + 2}l-1 8`} stroke={l.skin[2]} stroke-width="1.6" stroke-linecap="round" />}</>;
}
function Mouth({ l, m }: { l: Look; m: Mood }) {
  const { y, full } = l.mouth;
  const smile = { calm: l.mouth.smile, pleased: l.mouth.smile + 5, angry: -3.4, afraid: -3 }[m];
  const w = l.mouth.w * { calm: 1, pleased: 1.14, angry: 0.92, afraid: 0.74 }[m];
  const L = C - w;
  const R = C + w;
  const cy = y - smile * 0.8;
  const dark = l.skin[2];
  if ((l.mouth.teeth && (m === 'pleased' || m === 'calm')) || m === 'afraid' || (m === 'angry' && l.mouth.teeth)) {
    const deep = m === 'afraid' ? 7 : 5 + Math.max(0, smile) * 0.55;
    return (
      <g>
        <path d={`M${L} ${cy}C${C - w * 0.45} ${y - full - 1.5} ${C - 4} ${y - full - 2.4} ${C} ${y - full}C${C + 4} ${y - full - 2.4} ${C + w * 0.45} ${y - full - 1.5} ${R} ${cy}C${C + w * 0.5} ${y + deep + full} ${C - w * 0.5} ${y + deep + full} ${L} ${cy}Z`} fill={l.lips} />
        <path d={`M${L + 3} ${cy + 0.6}Q${C} ${y - 1.4} ${R - 3} ${cy + 0.6}Q${C} ${y + deep * 1.55} ${L + 3} ${cy + 0.6}Z`} fill={INK} />
        {m !== 'afraid' && <path d={`M${L + 4.5} ${cy + 0.8}Q${C} ${y - 0.6} ${R - 4.5} ${cy + 0.8}Q${C} ${y + deep * 0.98} ${L + 4.5} ${cy + 0.8}Z`} fill="#f7f1e4" />}
      </g>
    );
  }
  const low = Math.max(cy, y);
  return (
    <g>
      <path d={`M${L} ${cy}C${C - w * 0.45} ${y - full - 1} ${C - 4} ${y - full - 2} ${C} ${y - full + 0.4}C${C + 4} ${y - full - 2} ${C + w * 0.45} ${y - full - 1} ${R} ${cy}Q${C} ${2 * y - cy + 1.8} ${L} ${cy}Z`} fill={l.lips} />
      <path d={`M${L + 3} ${cy + 0.4}Q${C} ${2 * y - cy + 1.4} ${R - 3} ${cy + 0.4}C${C + w * 0.4} ${low + full * 1.5 + 1.6} ${C - w * 0.4} ${low + full * 1.5 + 1.6} ${L + 3} ${cy + 0.4}Z`} fill={l.lips} opacity=".78" />
      <path d={`M${L - 1.5} ${cy - 0.6}Q${C} ${2 * y - cy + 2.4} ${R + 1.5} ${cy - 0.6}`} fill="none" stroke={INK} stroke-width="1.9" stroke-linecap="round" />
      <path d={`M${C - 7} ${low + full * 1.6 + 5}Q${C} ${low + full * 1.6 + 7.4} ${C + 7} ${low + full * 1.6 + 5}`} fill="none" stroke={dark} stroke-width="1.6" opacity=".6" stroke-linecap="round" />
    </g>
  );
}

const torso = (l: Look, y = 236, wide = 104, top = 208): JSX.Element => (
  <>
    <path d={`M${C - 26} ${top}L${C - 25} ${y - 4}C${C - 60} ${y + 6} ${C - wide} ${y + 16} ${C - wide - 14} 310H${C + wide + 14}C${C + wide} ${y + 16} ${C + 60} ${y + 6} ${C + 25} ${y - 4}L${C + 26} ${top}Q${C} ${top + 22} ${C - 26} ${top}Z`} fill={l.cloth[0]} />
    <path d={`M${C + 8} ${Math.max(220, top + 9)}L${C + 25} ${y - 4}C${C + 60} ${y + 6} ${C + wide} ${y + 16} ${C + wide + 14} 310H${C + 6}Z`} fill={l.cloth[1]} />
  </>
);
const neck = (l: Look, w = 23): JSX.Element => (
  <>
    <path d={`M${C - w} 176V236Q${C} 262 ${C + w} 236V176Z`} fill={l.skin[1]} />
    <path d={`M${C - w} 190Q${C - 4} 226 ${C + w} 204V236Q${C} 262 ${C - w * 0.2} 247Q${C - w} 220 ${C - w} 206Z`} fill={l.skin[2]} />
  </>
);

const LOOKS: Record<FactionId, Look> = {
  // The grin that sold two million mattresses.
  atlantic: {
    skin: ['#f6cfae', '#d99c7b', '#a3644f'], hair: ['#f0dfb6', '#c7a56c', '#8d6c40'], cloth: ['#1d3f86', '#122a5e', '#f4efe2'], lips: '#c8283c', iris: '#3f86c9',
    head: [44, 34, 15, 74, 208], brow: { w: 4, y: 119, arch: 6, color: '#9c7a48' }, eye: { y: 136, gap: 20.5, w: 21, open: 0.92, lash: true }, nose: { w: 9, y: 163 }, mouth: { y: 182, w: 19, full: 4, smile: 5, teeth: true }, age: 0.6,
    back: (l) => <><path d="M120 34C70 32 48 70 50 112C52 148 40 172 28 196C52 204 72 200 84 188H156C168 200 188 204 212 196C200 172 188 148 190 112C192 70 170 32 120 34Z" fill={l.hair[1]} /><path d="M150 40C186 54 194 88 190 112C188 148 200 172 212 196C188 204 168 200 156 188Z" fill={l.hair[2]} /></>,
    cloth_: (l) => <>{torso(l, 238, 104, 232)}<path d="M94 236L120 296L146 236L134 226H106Z" fill={l.cloth[2]} /><path d="M120 296L146 236L134 226L122 262Z" fill="#cfc7b4" /><path d="M95 230L62 244L84 268L74 276L112 310H120Z" fill="#2a55ab" /><path d="M145 230L178 244L156 268L166 276L128 310H120Z" fill="#183672" /><path d="M66 281l3.4 6.9 7.6 1.1-5.5 5.4 1.3 7.6-6.8-3.6-6.8 3.6 1.3-7.6-5.5-5.4 7.6-1.1z" fill="#ffd45e" /></>,
    front: (l) => <><path d="M74 134C66 102 78 74 108 66C98 84 94 92 78 112C76 120 76 126 74 134Z" fill={l.hair[0]} /><path d="M104 62C146 50 172 78 168 134C162 112 152 98 134 92C118 88 104 80 104 62Z" fill={l.hair[1]} /><path d="M56 110C52 66 82 38 120 38C158 38 186 62 185 108C178 84 164 66 138 62C112 58 92 68 82 88C72 106 76 130 72 158C70 176 58 188 40 192C54 172 58 142 56 110Z" fill={l.hair[0]} /><path d="M120 38C158 38 186 62 185 108C186 142 188 172 204 192C186 190 172 178 169 158C166 128 172 104 158 84C150 72 136 64 122 62C142 58 148 46 120 38Z" fill={l.hair[1]} /><path d="M66 96C70 68 92 50 118 47C96 56 80 72 74 98Z" fill="#fff6dc" opacity=".75" /></>,
    over: () => <>{[-20, -12.5, -4.4, 4.4, 12.5, 20].map((x, i) => <circle cx={C + x} cy={238 + (12 - Math.abs(x) * 0.55)} r="4.6" fill={i > 3 ? '#cdc6b8' : '#fffaf0'} stroke="#9d937f" stroke-width=".7" />)}<circle cx="75" cy="166" r="5" fill="#fffaf0" stroke="#9d937f" stroke-width=".7" /><circle cx="165" cy="166" r="5" fill="#cdc6b8" stroke="#8d836f" stroke-width=".7" /></>,
  },
  // Nine hundred pages, and he will read you all of them.
  concord: {
    skin: ['#f0cdb2', '#cf9d80', '#946553'], hair: ['#d3d6de', '#9aa0b0', '#666c80'], cloth: ['#33324a', '#22213a', '#eae6dc'], lips: '#a8685a', iris: '#6f8fa8',
    head: [40, 29, 12, 66, 214], brow: { w: 4.4, y: 121, arch: 3, color: '#8d92a3' }, eye: { y: 138, gap: 19, w: 18, open: 0.72 }, nose: { w: 10, y: 168 }, mouth: { y: 188, w: 14, full: 2.2, smile: -1 }, age: 1,
    cloth_: (l, c) => <>{torso(l, 238, 92)}<path d="M96 222L120 262L144 222L150 236L128 276H112L90 236Z" fill={l.cloth[2]} /><path d="M144 222L150 236L128 276L120 262Z" fill="#bdb7aa" /><path d="M112 262L120 256L128 262L125 274L133 310H107L115 274Z" fill={c} /><path d="M120 256L128 262L125 274L133 310H121Z" fill="#6a35ad" /><path d="M92 230L70 246L98 310H107Z" fill="#403f5c" /><path d="M148 230L170 246L142 310H133Z" fill="#1b1a30" /><path d="M60 276h22v4H60zM64 266h3v12h-3zM70 264h3v14h-3z" fill="#e9c767" /></>,
    front: (l) => <><path d="M77 134C70 104 72 78 92 64C112 50 142 52 156 66C170 82 170 106 163 134C160 118 158 106 150 96C134 84 104 82 92 96C82 106 80 118 77 134Z" fill={l.hair[1]} /><path d="M92 96C96 78 116 68 144 70C126 60 104 60 90 72C76 86 74 108 77 130C80 116 84 104 92 96Z" fill={l.hair[0]} /><path d="M98 88C108 78 128 74 150 80M94 82C106 70 126 66 146 70" fill="none" stroke={l.hair[2]} stroke-width="1.6" opacity=".6" /></>,
    over: (l) => <><g fill="rgba(214,232,255,.13)" stroke="#d9c083" stroke-width="2.4"><circle cx="100" cy="139" r="14.4" /><circle cx="140" cy="139" r="14.4" /><path d="M114.400 137Q120 133 125.600 137M85.600 137L78 134M154.400 137L162 134" fill="none" /></g><path d="M92 131l9-3-14 17z" fill="#fff" opacity=".5" /><path d="M132 131l9-3-14 17z" fill="#fff" opacity=".3" /><path d="M92 92Q120 86 148 93M95 102Q120 97 145 103" fill="none" stroke={l.skin[1]} stroke-width="1.6" opacity=".8" /></>,
  },
  // She has the recording.
  directorate: {
    skin: ['#f1d2c0', '#c9988a', '#86585a'], hair: ['#5b5e6e', '#343644', '#1f202b'], cloth: ['#4a1d2a', '#2f111b', '#c9a24a'], lips: '#8e2f3c', iris: '#a9c3cf',
    head: [42, 32, 14, 74, 210], brow: { w: 3.6, y: 122, arch: 4, color: '#2b2c38' }, eye: { y: 138, gap: 20, w: 20, open: 0.7, lash: true }, nose: { w: 8.5, y: 165 }, mouth: { y: 185, w: 14.5, full: 3, smile: -1.5 }, age: 0.7,
    back: (l) => <path d="M76 110C70 140 74 170 88 186H152C166 170 170 140 164 110Z" fill={l.hair[2]} />,
    cloth_: (l, c) => <>{torso(l, 232, 108)}<path d="M92 214L84 240L118 262L120 310H122L122 262L156 240L148 214L140 236L120 248L100 236Z" fill="#5d2636" /><path d="M148 214L156 240L122 262V310H128L170 250Z" fill="#240c14" /><path d="M92 214L84 240L118 262M148 214L156 240L122 262" fill="none" stroke={c} stroke-width="2.6" /><path d="M20 268L70 246L78 258L24 284Z" fill={l.cloth[2]} /><path d="M220 268L170 246L162 258L216 284Z" fill="#8d6d2c" /><path d="M28 268L70 250M32 275L74 256" stroke="#7d5f22" stroke-width="1.6" />{[270, 288].map((y) => <><circle cx="106" cy={y} r="4" fill="#e6c469" /><circle cx="135" cy={y} r="4" fill="#9d7c35" /></>)}<g transform="translate(58 284)"><path d="M0 0h26v6H0z" fill={c} /><path d="M9 0h4v6H9z" fill="#f0e6cf" /><path d="M17 0h4v6h-4z" fill="#d9b14e" /></g></>,
    front: (l) => <><path d="M78 136C74 118 76 104 82 98L92 104C84 112 82 124 80 140Z" fill={l.hair[0]} /><path d="M162 136C166 118 164 104 158 98L148 104C156 112 158 124 160 140Z" fill={l.hair[1]} /></>,
    over: (l, c) => <><path d="M46 70C56 38 92 30 120 30C148 30 184 38 194 70C186 86 168 92 164 96H76C72 92 54 86 46 70Z" fill="#5a2333" /><path d="M120 30C148 30 184 38 194 70C186 86 168 92 164 96H124Z" fill="#35121d" /><path d="M46 70C60 82 180 82 194 70" fill="none" stroke={c} stroke-width="2.4" /><path d="M75 88Q120 78 165 88V106Q120 95 75 106Z" fill={c} /><path d="M120 83Q146 83 165 88V106Q146 99 120 99Z" fill="#a81f2c" /><path d="M72 104Q120 90 168 104Q172 116 160 120Q120 104 80 120Q68 116 72 104Z" fill="#17131b" /><path d="M78 107Q108 97 138 100" fill="none" stroke="#6b6474" stroke-width="2.4" stroke-linecap="round" /><path d="M81 120Q120 105 159 120V131Q120 116 81 131Z" fill={l.skin[2]} opacity=".55" /><circle cx="120" cy="66" r="13" fill="#d9b14e" /><circle cx="120" cy="66" r="10" fill="#8f1f2b" /><path d="M110 66Q120 57 130 66Q120 75 110 66Z" fill="#f3e2b4" /><circle cx="120" cy="66" r="3.300" fill={INK} /><path d="M88 152L101 174" stroke="#f8e6da" stroke-width="2.6" stroke-linecap="round" /><path d="M90 152L103 174" stroke={l.skin[1]} stroke-width="1.4" stroke-linecap="round" /></>,
  },
  // The river does not hurry.
  mandate: {
    skin: ['#f0c898', '#cb9563', '#8c5d3c'], hair: ['#4a4c56', '#24252e', '#15161d'], cloth: ['#3b3a40', '#26252b', '#f5b700'], lips: '#b06d55', iris: '#4a3426',
    head: [47, 40, 19, 72, 208], brow: { w: 5.4, y: 121, arch: 2.4, color: '#2a2a33' }, eye: { y: 138, gap: 21.5, w: 20, open: 0.56 }, nose: { w: 11, y: 165 }, mouth: { y: 185, w: 16, full: 3, smile: 1.6 }, age: 0.95,
    cloth_: (l) => <>{torso(l, 236, 110)}<path d="M90 214L86 242L118 256L120 262L122 256L154 242L150 214L142 234L120 243L98 234Z" fill="#4c4b52" /><path d="M150 214L154 242L122 256L120 262V243L142 234Z" fill="#1d1c21" /><path d="M120 258V310" stroke="#15141a" stroke-width="2" />{[268, 286, 304].map((y) => <circle cx="126" cy={y} r="4.200" fill="#f0c246" stroke="#8f6a10" stroke-width="1" />)}<path d="M54 270H92V292H54Z" fill="#45444b" /><path d="M54 270H92V276H54Z" fill="#5a5961" /><path d="M66 281q5-6 10 0t10 0" fill="none" stroke={l.cloth[2]} stroke-width="2.600" stroke-linecap="round" /></>,
    front: (l) => <><path d="M71 138C64 104 68 74 94 60C122 48 154 54 166 76C174 92 174 114 169 138C166 122 165 112 160 102C146 98 124 98 104 90C94 98 84 104 80 110C76 118 74 126 71 138Z" fill={l.hair[1]} /><path d="M80 108C82 84 104 66 146 72C122 58 98 60 84 76C74 90 72 112 72 130Z" fill={l.hair[0]} /><path d="M72 138C70 124 72 112 78 106L82 122L77 146ZM168 138C170 124 168 112 162 106L158 122L163 146Z" fill="#c9cbd3" /></>,
    over: (l) => <><path d="M94 112Q120 107 146 112" fill="none" stroke={l.skin[1]} stroke-width="1.8" opacity=".8" /><path d="M89 170Q85 180 90 191M151 170Q155 180 150 191" fill="none" stroke={l.skin[2]} stroke-width="1.700" opacity=".55" stroke-linecap="round" /></>,
  },
  // She has already found the error in your proof.
  accord: {
    skin: ['#c98a5d', '#9a6040', '#65392a'], hair: ['#3d3240', '#1f1822', '#120d15'], cloth: ['#c22c74', '#8b1a52', '#f2c14e'], lips: '#a53a4e', iris: '#3a2418',
    head: [42, 32, 14, 74, 207], brow: { w: 4.6, y: 119, arch: 6.5, color: '#1c141c' }, eye: { y: 136, gap: 20.5, w: 22, open: 0.95, lash: true }, nose: { w: 9.5, y: 163 }, mouth: { y: 183, w: 16.5, full: 4.4, smile: 2.4 }, age: 0.35,
    back: (l) => <><path d="M120 44C82 42 62 72 64 112C66 146 62 176 74 200C88 216 152 216 166 200C178 176 174 146 176 112C178 72 158 42 120 44Z" fill={l.hair[1]} /><path d="M132 46C162 50 178 76 176 112C174 146 178 176 166 200C160 208 146 212 132 213Z" fill={l.hair[2]} /></>,
    cloth_: (l) => <><path d="M96 230C60 242 26 250 14 310H226C214 250 180 242 144 230Q120 262 96 230Z" fill="#3b1430" /><path d="M144 230C180 242 214 250 226 310H126L122 246Q134 244 144 230Z" fill="#280c21" /><path d="M96 230C62 240 22 252 12 310H150C146 276 124 250 96 230Z" fill={l.cloth[0]} /><path d="M96 230C124 250 146 276 150 310H132C126 280 110 254 84 235Z" fill={l.cloth[2]} /><path d="M46 254C64 272 76 292 80 310M28 268C42 282 50 296 52 310M68 244C90 264 104 290 108 310" fill="none" stroke={l.cloth[1]} stroke-width="3.400" /></>,
    front: (l) => <><path d="M120 60C92 58 74 82 73 136C80 116 90 100 119 84ZM120 60C148 58 166 82 167 136C160 116 150 100 121 84Z" fill={l.hair[1]} /><path d="M118 62C94 62 80 82 76 118C84 98 98 86 118 78Z" fill={l.hair[0]} /><path d="M122 60C140 62 154 74 162 98C150 80 137 71 122 68Z" fill="#d9d0d8" /><path d="M122 72C138 76 150 88 160 110M121 80C134 84 144 94 154 112" fill="none" stroke="#3d3240" stroke-width="1.6" /><path d="M116 70C98 74 86 90 79 112M117 78C102 82 92 94 84 112" fill="none" stroke="#5a4c5c" stroke-width="1.6" /></>,
    over: (l) => <><circle cx="120" cy="113" r="3.200" fill="#d3224f" /><g fill={l.cloth[2]}><circle cx="77" cy="164" r="4.200" /><path d="M77 169L71 182H83Z" /><circle cx="77" cy="185" r="2.600" /></g><g fill="#b88a2a"><circle cx="163" cy="164" r="4.200" /><path d="M163 169L157 182H169Z" /><circle cx="163" cy="185" r="2.600" /></g><path d="M97 236Q120 258 143 236" fill="none" stroke={l.cloth[2]} stroke-width="3.400" /><circle cx="120" cy="248" r="4.800" fill="#e0356f" stroke={l.cloth[2]} stroke-width="1.600" /></>,
  },
  // He kept the receipts.
  league: {
    skin: ['#8d5a3a', '#643a25', '#3d2016'], hair: ['#3a3230', '#1d1817', '#100d0c'], cloth: ['#3a2a20', '#241912', '#ff7a1f'], lips: '#6f3528', iris: '#2c1a10',
    head: [47, 41, 20, 74, 212], brow: { w: 6, y: 121, arch: 3, color: '#1a1412' }, eye: { y: 138, gap: 21, w: 20.5, open: 0.8 }, nose: { w: 13.5, y: 165 }, mouth: { y: 186, w: 18, full: 5.2, smile: 1.4 }, age: 0.5,
    cloth_: (l, c) => <>{torso(l, 234, 116)}<path d="M90 216L78 244L120 292L162 244L150 216L120 250Z" fill={c} /><path d="M150 216L162 244L120 292V250Z" fill="#bb5210" /><path d="M84 238l9-6 7 12-9 6zM98 254l9-6 7 12-9 6zM112 268l8-5v16z" fill="#16110d" /><path d="M156 238l-9-6-7 12 9 6zM142 254l-9-6-7 12 9 6zM128 268l-8-5v16z" fill="#16110d" /><path d="M88 230l6 8M104 246l6 8" stroke="#ffd257" stroke-width="3" /><path d="M152 230l-6 8M136 246l-6 8" stroke="#d79c2c" stroke-width="3" /><path d="M10 278L60 252L72 266L14 300Z" fill="#d9a83c" /><path d="M230 278L180 252L168 266L226 300Z" fill="#8f6a1e" /><path d="M20 282L62 260M24 290L66 266" stroke="#7b5a18" stroke-width="2" /><path d="M58 284l3 6 6.600 1-4.800 4.700 1.100 6.600-5.900-3.100-5.900 3.100 1.100-6.600-4.800-4.700 6.600-1z" fill="#ffd257" /></>,
    front: (l) => <><path d="M72 130C68 98 82 70 120 70C158 70 172 98 168 130C164 116 160 104 150 97C134 90 106 90 90 97C80 104 76 116 72 130Z" fill={l.hair[1]} /><path d="M74 122C74 96 90 76 118 74C100 82 86 92 82 106Z" fill={l.hair[0]} /></>,
    over: (l) => <><path d="M74 150C76 178 84 204 104 214C114 219 126 219 136 214C156 204 164 178 166 150C162 166 156 174 148 176C140 172 130 170 120 173C110 170 100 172 92 176C84 174 78 166 74 150ZM98 186C104 180 112 178 120 179C128 178 136 180 142 186C140 196 132 200 120 200C108 200 100 196 98 186Z" fill={l.hair[1]} fill-rule="evenodd" /><path d="M104 204C112 210 128 210 136 204C132 214 126 217 120 217C114 217 108 214 104 204Z" fill="#8d8580" /><path d="M94 111Q120 106 146 111" fill="none" stroke={l.skin[1]} stroke-width="1.900" opacity=".9" /></>,
  },
  // He does his own stunts.
  front: {
    skin: ['#e0a878', '#b0754c', '#74452f'], hair: ['#4c3324', '#2b1b14', '#1a0f0b'], cloth: ['#4d5a34', '#333d22', '#d8392f'], lips: '#a4594a', iris: '#5a7a3a',
    head: [43, 35, 17, 74, 209], brow: { w: 6, y: 120, arch: 6, color: '#24160f' }, eye: { y: 137, gap: 20.5, w: 20.5, open: 0.82 }, nose: { w: 10, y: 164 }, mouth: { y: 185, w: 17, full: 3.4, smile: 3, teeth: true }, age: 0.4,
    back: (l) => <><path d="M74 92C58 116 62 150 56 178C54 196 66 206 82 204L92 180H148L158 204C174 206 186 196 184 178C178 150 182 116 166 92Z" fill={l.hair[1]} /><path d="M150 92H166C182 116 178 150 184 178C186 196 174 206 158 204L148 180Z" fill={l.hair[2]} /></>,
    cloth_: (l) => <>{torso(l, 238, 108, 232)}<path d="M96 216L70 244L104 310H120V262Z" fill="#617143" /><path d="M144 216L170 244L136 310H120V262Z" fill="#28301a" /><path d="M88 214C92 236 108 252 124 258C140 250 150 236 152 214C158 226 160 240 152 250C140 262 128 268 120 270C104 266 88 256 82 242C80 230 84 220 88 214Z" fill={l.cloth[2]} /><path d="M124 258C140 250 150 236 152 214C158 226 160 240 152 250C140 262 128 268 120 270Z" fill="#971f1c" /><path d="M116 262L104 300L122 294L132 310L130 264Z" fill="#c02d26" /><path d="M46 276h30v18H46z" fill="#5c6b3e" /><path d="M46 276h30v5H46z" fill="#75874f" /></>,
    front: (l) => <><path d="M76 146C72 122 76 100 88 90L98 98C84 108 84 126 82 150ZM164 146C168 122 164 100 152 90L142 98C156 108 156 126 158 150Z" fill={l.hair[1]} /><path d="M100 170C106 165 114 165 120 169C126 165 134 165 140 170C146 174 150 178 152 182C144 180 136 176 120 176C104 176 96 180 88 182C90 178 94 174 100 170Z" fill={l.hair[1]} /></>,
    over: (l) => <><path d="M106 199C112 195 128 195 134 199C134 208 128 216 120 217C112 216 106 208 106 199Z" fill={l.hair[1]} /><path d="M80 172Q88 196 104 206M160 172Q152 196 136 206" fill="none" stroke={l.hair[1]} stroke-width="5" opacity=".28" /><path d="M66 100C50 74 74 42 118 40C164 38 200 58 192 84C188 98 172 98 164 96C140 84 100 84 76 104Z" fill="#3f6b3a" /><path d="M126 40C166 40 200 58 192 84C188 98 172 98 164 96C152 90 138 88 124 88Z" fill="#294a27" /><path d="M72 106C96 84 144 82 168 98L166 108C142 94 100 96 76 114Z" fill="#1d2b18" /><path d="M84 74C92 58 108 50 126 50" fill="none" stroke="#6fa064" stroke-width="3" stroke-linecap="round" /><path d="M100 56l4.700 9.500 10.500 1.500-7.600 7.400 1.800 10.400-9.400-4.900-9.400 4.900 1.800-10.400-7.600-7.400 10.500-1.500z" fill="#e63b2e" stroke="#ffd257" stroke-width="1.600" /></>,
  },
  // You are a legacy stakeholder.
  syndicate: {
    skin: ['#f7d6b5', '#d7a27d', '#9c6852'], hair: ['#2c3140', '#141722', '#0a0c13'], cloth: ['#ece8df', '#b9b5ad', '#14c8b8'], lips: '#b3243f', iris: '#2b2320',
    head: [41, 29, 11, 74, 207], brow: { w: 3.4, y: 121, arch: 5, color: '#1a1c26' }, eye: { y: 138, gap: 20, w: 21, open: 0.7, lash: true }, nose: { w: 8, y: 163 }, mouth: { y: 183, w: 14.5, full: 4.2, smile: 1.6 }, age: 0.05,
    back: (l) => <><path d="M120 40C78 40 58 70 60 110L58 176L84 190H150L186 214L180 110C182 70 162 40 120 40Z" fill={l.hair[1]} /><path d="M140 42C168 50 182 76 180 110L186 214L150 190Z" fill={l.hair[2]} /></>,
    cloth_: (l) => <><path d="M92 206L90 230C58 240 26 250 12 310H228C214 250 182 240 150 230L148 206Z" fill={l.cloth[0]} /><path d="M130 224L150 230C182 240 214 250 228 310H112Z" fill={l.cloth[1]} /><path d="M88 200L82 234L132 262L166 240L152 200L146 230L120 242L94 230Z" fill="#fffdf6" /><path d="M152 200L166 240L132 262L120 242L146 230Z" fill="#cfcbc2" /><path d="M82 234L132 262L108 310H98L118 264L80 243Z" fill={l.cloth[2]} /><path d="M166 240L182 237L214 264L196 262Z" fill="#a19d95" /></>,
    front: (l) => <><path d="M77 134V88C82 52 158 52 163 88V134L158 112C142 106 98 106 82 112Z" fill={l.hair[1]} /><path d="M79 104C88 84 116 78 140 82C120 88 100 94 90 109L82 111Z" fill={l.hair[0]} /><path d="M60 112C58 72 82 46 116 44C90 54 80 78 79 108L80 176L84 192L56 178Z" fill={l.hair[1]} /><path d="M66 100C68 74 84 56 104 50C88 64 76 84 75 112L74 168L66 166Z" fill={l.hair[0]} /><path d="M180 112C182 72 158 46 124 44C150 54 160 78 161 108L160 180L158 194L188 216Z" fill={l.hair[2]} /><path d="M146 56C160 72 165 94 166 118L173 204L165 198L160 122C159 98 156 76 146 56Z" fill="#dff6f2" /></>,
    over: (l) => <><g><path d="M81 128H114L112 146Q98 154 85 146ZM126 128H159L155 146Q142 154 128 146Z" fill="#0f5f63" opacity=".45" /><path d="M81 128H159" stroke="#d8c27a" stroke-width="2.600" /><path d="M81 128H114L112 146Q98 154 85 146ZM126 128H159L155 146Q142 154 128 146Z" fill="none" stroke="#d8c27a" stroke-width="1.500" /><path d="M88 131l9 0-9 11z" fill="#fff" opacity=".45" /></g><path d="M79 168L74 188L79 196L84 188Z" fill={l.cloth[2]} /></>,
  },
};

/** The wall behind them: rays in the power's colour, printed slightly out of register. */
function Backdrop({ c, id }: { c: string; id: string }) {
  const rays = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; const b = a + Math.PI / 12; return `M120 128L${120 + Math.cos(a) * 320} ${128 + Math.sin(a) * 320}L${120 + Math.cos(b) * 320} ${128 + Math.sin(b) * 320}Z`; }).join('');
  return (
    <>
      <defs>
        <radialGradient id={`${id}g`} cx=".5" cy=".42" r=".78"><stop offset="0" stop-color="#f1e6cd" /><stop offset=".3" stop-color={c} /><stop offset="1" stop-color="#0a0d16" /></radialGradient>
        <pattern id={`${id}d`} width="4.200" height="4.200" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><circle cx="2.100" cy="2.100" r=".95" fill="#0b0c14" /></pattern>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset=".68" stop-color="#0a0d16" stop-opacity="0" /><stop offset="1" stop-color="#0a0d16" stop-opacity=".6" /></linearGradient>
      </defs>
      <rect width="240" height="300" fill={`url(#${id}g)`} />
      <path d={rays} fill="#0a0d16" opacity=".2" />
    </>
  );
}

let uid = 0;
export function Portrait({ of, mood = 'calm', bust = false, class: cls = '' }: { of: FactionId; mood?: Mood; bust?: boolean; class?: string }) {
  const l = LOOKS[of];
  const c = FACTIONS[of].color;
  const id = `p${(uid = (uid + 1) % 1e6)}`;
  const ear = (x: number, s: number): ComponentChildren => <path d={`M${x} 134C${x + s * 9} 128 ${x + s * 12} 140 ${x + s * 8} 152C${x + s * 6} 160 ${x + s * 1} 160 ${x - s * 2} 156Z`} fill={l.skin[s > 0 ? 2 : 1]} />;
  return (
    <svg class={`portrait ${cls}`} viewBox={bust ? '34 46 172 172' : '0 0 240 300'} role="img" aria-label={FACTIONS[of].leader} preserveAspectRatio="xMidYMid slice">
      <Backdrop c={c} id={id} />
      <g>
        {l.back?.(l)}
        {neck(l, of === 'league' || of === 'mandate' ? 28 : 22)}
        {l.cloth_(l, c)}
        {ear(C - l.head[0] + 1, -1)}
        {ear(C + l.head[0] - 1, 1)}
        <clipPath id={`${id}h`}><path d={headPath(l.head)} /></clipPath>
        <path d={headPath(l.head)} fill={l.skin[0]} />
        <g clip-path={`url(#${id}h)`}>
          <path d={`M${C - l.head[0] - 4} 120C${C - l.head[0] + 8} 150 ${C - l.head[1] + 6} 176 ${C - l.head[1] + 16} 200L${C - 60} 220V120Z`} fill={l.skin[1]} opacity=".55" />
          <path d={shadePath(l)} fill={l.skin[1]} />
          <path d={`M${C + l.head[0] - 12} 100C${C + l.head[0] - 6} 150 ${C + l.head[1] - 8} 180 ${C + 12} ${l.head[4] + 2}L${C + 80} 220V80Z`} fill={l.skin[2]} opacity=".72" />
          <path d={shadePath(l)} fill={`url(#${id}d)`} opacity=".1" />
          {l.age > 0.3 && <path d={`M${C - l.nose.w - 4} ${l.nose.y + 2}Q${C - l.mouth.w - 7} ${l.nose.y + 9} ${C - l.mouth.w - 5} ${l.mouth.y + 5}M${C + l.nose.w + 4} ${l.nose.y + 2}Q${C + l.mouth.w + 7} ${l.nose.y + 9} ${C + l.mouth.w + 5} ${l.mouth.y + 5}`} fill="none" stroke={l.skin[2]} stroke-width="1.700" opacity={l.age * 0.6} stroke-linecap="round" />}
          <path d={`M${C - 24} ${l.head[3] + 22}Q${C - 4} ${l.head[3] + 12} ${C + 8} ${l.head[3] + 20}L${C + 4} ${l.eye.y - 24}Q${C - 14} ${l.eye.y - 30} ${C - 26} ${l.eye.y - 24}Z`} fill="#fff" opacity=".13" />
        </g>
        <path d={`M${C - l.nose.w} ${l.nose.y}Q${C - l.nose.w - 1.5} ${l.nose.y - 7} ${C - l.nose.w * 0.45} ${l.nose.y - 7}M${C - l.nose.w * 0.72} ${l.nose.y + 2.2}Q${C - 3} ${l.nose.y + 0.4} ${C} ${l.nose.y + 3.8}Q${C + 3} ${l.nose.y + 0.4} ${C + l.nose.w * 0.72} ${l.nose.y + 2.2}`} fill="none" stroke={l.skin[2]} stroke-width="2.200" stroke-linecap="round" />
        <path d={`M${C - 3.5} ${l.eye.y + 2}L${C - 3} ${l.nose.y - 5}Q${C - 1} ${l.nose.y - 1} ${C + 2} ${l.nose.y - 4}L${C + 1} ${l.eye.y + 2}Z`} fill="#fff" opacity=".2" />
        <Eyes l={l} m={mood} />
        <Mouth l={l} m={mood} />
        {l.front(l, c)}
        <Brows l={l} m={mood} />
        {l.over?.(l, c, mood)}
      </g>
      {!bust && <rect width="240" height="300" fill={`url(#${id}f)`} />}
    </svg>
  );
}

export const Emblem = ({ of, class: cls = '' }: { of: FactionId; class?: string }) => <svg class={`emblem ${cls}`} viewBox="0 0 48 48" aria-hidden="true"><path d={MARKS[of]} fill="currentColor" fill-rule="evenodd" /></svg>;
