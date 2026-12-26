import type { Sfx } from './api';
import { drive, filter, hiss, hz, tone, type Ctx, type Recipe } from './synth';

/** Struck metal: partials that do not line up, each dying at its own speed. */
function bell(c: Ctx, out: AudioNode, midi: number, at: number, decay: number, gain: number) {
  [[1, 1], [2.01, 0.55], [2.76, 0.4], [4.07, 0.22], [5.4, 0.14]].forEach(([m, g]) => tone(c, out, { f: hz(midi) * m!, at, decay: decay / Math.sqrt(m!), gain: gain * g! }));
}
/** A brass section playing one note. */
function brass(c: Ctx, out: AudioNode, midi: number, at: number, hold: number, gain: number, bright = 2200) {
  const f = filter(c, out, 'lowpass', 300, 0.9);
  f.frequency.setValueAtTime(280, at);
  f.frequency.exponentialRampToValueAtTime(bright, at + 0.09);
  f.frequency.exponentialRampToValueAtTime(bright * 0.45, at + hold + 0.3);
  for (const d of [-9, 0, 8]) tone(c, f, { f: hz(midi), type: 'sawtooth', detune: d, at, attack: 0.035, hold, decay: 0.28, gain: gain / 3 });
}
function thump(c: Ctx, out: AudioNode, at: number, gain: number, f = 150, decay = 0.4) {
  tone(c, out, { f, to: f * 0.28, glide: 0.12, at, decay, gain });
  hiss(c, out, { f: 1400, to: 200, at, decay: 0.09, gain: gain * 0.5, seed: 5 + Math.round(at * 97) });
}
function blast(c: Ctx, out: AudioNode, at: number, size: number, gain: number) {
  const d = drive(c, out, 2.6);
  tone(c, d, { f: 118, to: 26, glide: 0.35 * size, at, decay: 0.9 * size, gain });
  hiss(c, d, { f: 3600, to: 90, at, decay: 1.1 * size, gain: gain * 0.95, seed: 11 + Math.round(at * 131) });
  hiss(c, out, { f: 420, to: 60, at: at + 0.08, attack: 0.08, decay: 1.7 * size, gain: gain * 0.6, seed: 29 });
}
function crackle(c: Ctx, out: AudioNode, from: number, to: number, n: number, gain: number) {
  for (let i = 0; i < n; i++) { const u = (Math.sin(i * 12.9898) * 43758.5453) % 1; hiss(c, out, { type: 'bandpass', f: 900 + Math.abs(u) * 2600, q: 1.2, at: from + ((i + Math.abs(u) * 0.8) / n) * (to - from), decay: 0.045, gain: gain * (0.5 + Math.abs(u) * 0.5), seed: i + 40 }); }
}
function chord(c: Ctx, out: AudioNode, notes: number[], at: number, hold: number, gain: number) { notes.forEach((m) => brass(c, out, m, at, hold, gain)); }

interface Made { seconds: number; level: number; wet?: number; draw: Recipe }
/** `level` is the peak each effect reaches: interface sounds sit far below the war. */
export const EFFECTS: Record<Sfx, Made> = {
  click: { seconds: 0.12, level: 0.1, draw: (c, o) => { hiss(c, o, { type: 'bandpass', f: 2600, q: 2, decay: 0.02 }); tone(c, o, { f: 1250, to: 760, decay: 0.03, gain: 0.5 }); } },
  tick: { seconds: 0.08, level: 0.05, draw: (c, o) => hiss(c, o, { type: 'bandpass', f: 4200, q: 4, decay: 0.014 }) },
  open: { seconds: 0.4, level: 0.13, wet: 0.2, draw: (c, o) => { hiss(c, o, { type: 'bandpass', f: 600, to: 2600, q: 0.8, attack: 0.05, decay: 0.16, gain: 0.7 }); tone(c, o, { f: 392, to: 588, glide: 0.09, decay: 0.16, gain: 0.35 }); } },
  close: { seconds: 0.35, level: 0.11, wet: 0.2, draw: (c, o) => { hiss(c, o, { type: 'bandpass', f: 2200, to: 500, q: 0.8, attack: 0.02, decay: 0.15, gain: 0.7 }); tone(c, o, { f: 523, to: 349, glide: 0.09, decay: 0.13, gain: 0.35 }); } },
  confirm: { seconds: 0.8, level: 0.2, wet: 0.3, draw: (c, o) => { bell(c, o, 74, 0, 0.4, 0.5); bell(c, o, 81, 0.07, 0.6, 0.5); thump(c, o, 0, 0.35, 120, 0.12); } },
  deny: { seconds: 0.45, level: 0.17, wet: 0.1, draw: (c, o) => { const f = filter(c, o, 'lowpass', 900); tone(c, f, { f: 156, type: 'square', decay: 0.1, gain: 0.5 }); tone(c, f, { f: 117, type: 'square', at: 0.11, decay: 0.2, gain: 0.5 }); } },
  coin: { seconds: 0.7, level: 0.17, wet: 0.2, draw: (c, o) => { [88, 95, 100].forEach((m, i) => bell(c, o, m, i * 0.045, 0.3, 0.4)); crackle(c, o, 0, 0.15, 6, 0.3); } },
  build: { seconds: 1, level: 0.3, wet: 0.25, draw: (c, o) => { [0, 0.16, 0.3].forEach((t, i) => { hiss(c, o, { type: 'bandpass', f: 2100 + i * 300, q: 5, at: t, decay: 0.09, gain: 0.8, seed: i + 2 }); bell(c, o, 62 + i * 3, t, 0.18, 0.25); }); thump(c, o, 0.3, 0.9, 110, 0.3); } },
  recruit: { seconds: 0.7, level: 0.24, wet: 0.15, draw: (c, o) => { [0, 0.11, 0.22].forEach((t, i) => { hiss(c, o, { f: 900, to: 240, at: t, decay: 0.07, gain: 0.9, seed: i + 8 }); thump(c, o, t, 0.35, 96, 0.08); }); hiss(c, o, { type: 'bandpass', f: 3300, q: 6, at: 0.33, decay: 0.05, gain: 0.7 }); } },
  march: { seconds: 1.3, level: 0.2, wet: 0.2, draw: (c, o) => { for (let i = 0; i < 6; i++) hiss(c, o, { f: i % 2 ? 620 : 760, to: 200, at: i * 0.19, attack: 0.012, decay: 0.1, gain: 0.8 - i * 0.07, seed: i + 60 }); } },
  battle: { seconds: 3.4, level: 0.62, wet: 0.35, draw: (c, o) => { crackle(c, o, 0, 1.9, 34, 0.5); blast(c, o, 0.25, 0.55, 0.75); blast(c, o, 0.95, 0.7, 0.9); blast(c, o, 1.6, 0.85, 1); } },
  boom: { seconds: 3, level: 0.7, wet: 0.35, draw: (c, o) => blast(c, o, 0, 1, 1) },
  naval: { seconds: 3.4, level: 0.62, wet: 0.45, draw: (c, o) => { blast(c, o, 0, 0.7, 1); blast(c, o, 0.5, 0.6, 0.8); hiss(c, o, { type: 'bandpass', f: 1600, to: 500, q: 0.5, at: 1.1, attack: 0.1, decay: 1.3, gain: 0.5 }); } },
  sail: { seconds: 2.2, level: 0.26, wet: 0.35, draw: (c, o) => { const f = filter(c, o, 'lowpass', 620); for (const [m, d] of [[41, 0], [41, 9], [48, -5]]) tone(c, f, { f: hz(m!), detune: d!, type: 'sawtooth', attack: 0.12, hold: 0.55, decay: 0.7, gain: 0.35 }); hiss(c, o, { type: 'bandpass', f: 700, to: 300, q: 0.5, at: 0.2, attack: 0.5, decay: 1.2, gain: 0.25 }); } },
  jet: { seconds: 2.4, level: 0.42, wet: 0.2, draw: (c, o) => { hiss(c, o, { type: 'bandpass', f: 520, to: 3400, q: 0.9, attack: 0.75, decay: 0.3, gain: 0.6 }); hiss(c, o, { type: 'bandpass', f: 3000, to: 260, q: 0.8, at: 0.8, attack: 0.03, decay: 1.3, gain: 1, seed: 12 }); tone(c, o, { f: 1450, to: 380, glide: 1.1, at: 0.45, attack: 0.3, decay: 0.9, gain: 0.1, type: 'sawtooth' }); } },
  launch: { seconds: 4, level: 0.6, wet: 0.3, draw: (c, o) => { const d = drive(c, o, 2.2); hiss(c, d, { f: 260, to: 1500, attack: 0.5, hold: 0.6, decay: 2.4, gain: 0.9 }); hiss(c, o, { type: 'bandpass', f: 800, to: 4200, q: 0.6, at: 0.3, attack: 0.9, decay: 2, gain: 0.35, seed: 17 }); tone(c, d, { f: 38, to: 68, attack: 0.3, hold: 0.6, decay: 2, gain: 0.6 }); } },
  siren: { seconds: 5, level: 0.36, wet: 0.6, draw: (c, o) => { const f = filter(c, o, 'bandpass', 720, 0.6); for (const [d, g] of [[0, 1], [1.007, 0.6]]) { const n = c.createOscillator(); n.type = 'sawtooth'; const k = d || 1; n.frequency.setValueAtTime(190 * k, 0); n.frequency.exponentialRampToValueAtTime(560 * k, 1.5); n.frequency.setValueAtTime(560 * k, 2.1); n.frequency.exponentialRampToValueAtTime(170 * k, 4.2); const e = c.createGain(); e.gain.setValueAtTime(0, 0); e.gain.linearRampToValueAtTime(0.5 * g!, 0.4); e.gain.setValueAtTime(0.5 * g!, 2.4); e.gain.linearRampToValueAtTime(0, 4.4); n.connect(e).connect(f); n.start(0); n.stop(4.5); } } },
  nuke: { seconds: 9, level: 0.92, wet: 0.5, draw: (c, o) => { hiss(c, o, { type: 'highpass', f: 2400, decay: 0.25, gain: 0.7 }); const d = drive(c, o, 3); tone(c, d, { f: 74, to: 19, glide: 3.2, at: 0.5, attack: 0.05, hold: 0.8, decay: 5, gain: 1 }); hiss(c, d, { f: 1700, to: 45, at: 0.5, attack: 0.04, hold: 0.5, decay: 5.8, gain: 0.95 }); hiss(c, o, { f: 260, to: 70, at: 1.7, attack: 1, decay: 5.2, gain: 0.8, seed: 91 }); } },
  intercept: { seconds: 1.8, level: 0.5, wet: 0.35, draw: (c, o) => { tone(c, o, { f: 500, to: 2300, glide: 0.25, attack: 0.1, decay: 0.16, gain: 0.3, type: 'sawtooth' }); blast(c, o, 0.28, 0.35, 0.9); [79, 86, 91].forEach((m, i) => bell(c, o, m, 0.42 + i * 0.06, 0.6, 0.18)); } },
  lance: { seconds: 5, level: 0.75, wet: 0.4, draw: (c, o) => { tone(c, o, { f: 90, to: 1900, glide: 1.4, attack: 1.2, decay: 0.25, gain: 0.3, type: 'sawtooth' }); const d = drive(c, o, 3); for (const m of [36, 48, 55]) tone(c, d, { f: hz(m), detune: m, type: 'sawtooth', at: 1.45, attack: 0.01, hold: 0.7, decay: 1.2, gain: 0.35 }); blast(c, o, 1.45, 1.2, 0.9); } },
  tech: { seconds: 2.6, level: 0.3, wet: 0.5, draw: (c, o) => { [62, 69, 74, 77, 81].forEach((m, i) => bell(c, o, m, i * 0.085, 0.9, 0.3)); tone(c, o, { f: hz(50), attack: 0.2, decay: 1.2, gain: 0.3, type: 'triangle' }); } },
  annex: { seconds: 2.6, level: 0.36, wet: 0.4, draw: (c, o) => { chord(c, o, [57, 62, 65], 0, 0.22, 0.4); chord(c, o, [58, 62, 65, 70], 0.32, 0.7, 0.4); } },
  treaty: { seconds: 2.4, level: 0.3, wet: 0.45, draw: (c, o) => { [62, 66, 69].forEach((m) => tone(c, filter(c, o, 'lowpass', 1300), { f: hz(m), type: 'sawtooth', attack: 0.15, hold: 0.5, decay: 0.9, gain: 0.2 })); hiss(c, o, { type: 'bandpass', f: 3600, q: 1.4, at: 0.05, attack: 0.05, decay: 0.12, gain: 0.14 }); hiss(c, o, { type: 'bandpass', f: 3000, q: 1.4, at: 0.22, attack: 0.08, decay: 0.16, gain: 0.14 }); } },
  war: { seconds: 3.6, level: 0.62, wet: 0.45, draw: (c, o) => { [0, 0.18, 0.36, 0.72].forEach((t, i) => thump(c, o, t, i === 3 ? 1 : 0.7, 105, 0.6)); chord(c, o, [38, 45, 50, 53], 0.72, 0.9, 0.55); brass(c, o, 56, 0.72, 0.9, 0.3); } },
  betray: { seconds: 3.4, level: 0.55, wet: 0.5, draw: (c, o) => { hiss(c, o, { type: 'bandpass', f: 5200, to: 2600, q: 2, decay: 0.3, gain: 0.5 }); bell(c, o, 85, 0.02, 0.5, 0.2); chord(c, o, [38, 44, 50, 51], 0.18, 1.1, 0.55); thump(c, o, 0.18, 1, 90, 0.8); } },
  revolt: { seconds: 3, level: 0.46, wet: 0.35, draw: (c, o) => { const f = filter(c, o, 'bandpass', 640, 1.1); for (let i = 0; i < 9; i++) tone(c, f, { f: 150 + i * 27, to: 185 + i * 30, glide: 0.6, type: 'sawtooth', detune: i * 13, at: i * 0.05, attack: 0.25, hold: 0.5, decay: 1, gain: 0.14 }); hiss(c, o, { type: 'bandpass', f: 4300, to: 2000, q: 1.5, at: 0.6, decay: 0.35, gain: 0.5 }); thump(c, o, 0.55, 0.7, 120, 0.3); thump(c, o, 1.05, 0.7, 120, 0.3); } },
  capture: { seconds: 2.6, level: 0.42, wet: 0.4, draw: (c, o) => { thump(c, o, 0, 0.8, 110, 0.4); brass(c, o, 57, 0, 0.1, 0.5); brass(c, o, 57, 0.16, 0.06, 0.5); chord(c, o, [50, 57, 62, 66], 0.3, 0.6, 0.45); thump(c, o, 0.3, 1, 100, 0.6); } },
  lost: { seconds: 3, level: 0.42, wet: 0.5, draw: (c, o) => { chord(c, o, [50, 57, 62], 0, 0.3, 0.4); chord(c, o, [49, 55, 58], 0.4, 0.3, 0.4); chord(c, o, [46, 50, 53], 0.85, 0.8, 0.45); thump(c, o, 0.85, 0.8, 80, 0.9); } },
  gavel: { seconds: 1.3, level: 0.48, wet: 0.55, draw: (c, o) => { [0, 0.24].forEach((t, i) => { hiss(c, o, { type: 'bandpass', f: 900, q: 3, at: t, decay: 0.05, gain: 1, seed: i + 4 }); tone(c, o, { f: 330, to: 205, glide: 0.05, at: t, decay: 0.1, gain: 0.8 }); }); } },
  story: { seconds: 2.4, level: 0.24, wet: 0.5, draw: (c, o) => { hiss(c, o, { type: 'bandpass', f: 1500, to: 3400, q: 0.7, attack: 0.06, decay: 0.2, gain: 0.35 }); [69, 72, 76].forEach((m, i) => bell(c, o, m, 0.12 + i * 0.12, 0.8, 0.3)); } },
  message: { seconds: 1, level: 0.18, wet: 0.35, draw: (c, o) => { [81, 86].forEach((m, i) => tone(c, o, { f: hz(m), at: i * 0.1, decay: 0.3, gain: 0.5, type: 'triangle' })); } },
  covert: { seconds: 2.6, level: 0.32, wet: 0.5, draw: (c, o) => { [50, 53, 56, 61].forEach((m, i) => { tone(c, filter(c, o, 'lowpass', 1500), { f: hz(m + 12), at: i * 0.13, decay: 0.5, gain: 0.4, type: 'triangle' }); tone(c, o, { f: hz(m), at: i * 0.13, decay: 0.3, gain: 0.4 }); }); } },
  defcon: { seconds: 3.2, level: 0.5, wet: 0.35, draw: (c, o) => { const f = filter(c, o, 'lowpass', 1900); [0, 0.36, 0.72].forEach((t) => { tone(c, f, { f: 466, type: 'square', at: t, attack: 0.008, hold: 0.16, decay: 0.06, gain: 0.3 }); tone(c, f, { f: 311, type: 'square', at: t, attack: 0.008, hold: 0.16, decay: 0.06, gain: 0.3 }); }); tone(c, o, { f: 58, to: 33, at: 0.72, decay: 1.9, gain: 0.8 }); } },
  turn: { seconds: 2, level: 0.26, wet: 0.5, draw: (c, o) => { thump(c, o, 0, 0.7, 92, 0.5); brass(c, o, 50, 0.02, 0.16, 0.4, 1500); brass(c, o, 57, 0.2, 0.4, 0.4, 1500); } },
  end: { seconds: 1, level: 0.28, wet: 0.35, draw: (c, o) => { thump(c, o, 0, 1, 84, 0.4); hiss(c, o, { type: 'bandpass', f: 500, to: 1700, q: 0.7, attack: 0.12, decay: 0.22, gain: 0.25 }); } },
  victory: { seconds: 5, level: 0.62, wet: 0.5, draw: (c, o) => { [[62, 0, 0.12], [62, 0.2, 0.08], [66, 0.34, 0.14], [69, 0.56, 0.2]].forEach(([m, t, h]) => { brass(c, o, m!, t!, h!, 0.5); brass(c, o, m! - 12, t!, h!, 0.4); }); chord(c, o, [50, 57, 62, 66, 69, 74], 0.9, 1.7, 0.42); [0, 0.34, 0.9].forEach((t) => thump(c, o, t, 0.9, 105, 0.7)); hiss(c, o, { type: 'highpass', f: 3800, at: 0.9, decay: 1.9, gain: 0.2 }); } },
  defeat: { seconds: 6, level: 0.55, wet: 0.6, draw: (c, o) => { chord(c, o, [50, 53, 57], 0, 0.7, 0.4); chord(c, o, [46, 50, 53], 0.95, 0.7, 0.4); chord(c, o, [38, 45, 50, 53], 1.9, 1.8, 0.45); thump(c, o, 1.9, 1, 70, 1.6); bell(c, o, 50, 1.9, 3, 0.4); } },
};
