import type { Score } from './api';
import { bake, drive, filter, hiss, hz, tone, type Ctx, type Recipe } from './synth';

// ---- the orchestra: each instrument is drawn once per few notes, then played back at the right speed --------
type Voice = 'piano' | 'horn' | 'strings';
type Drum = 'taiko' | 'tom' | 'rim' | 'clock' | 'snare' | 'swell' | 'crash';
export interface Orchestra { voices: Record<Voice, Map<number, AudioBuffer>>; drums: Record<Drum, AudioBuffer> }

const PIANO = (m: number): Recipe => (c, out) => {
  const f = filter(c, out, 'lowpass', 900 + (m - 30) * 62, 0.3);
  for (let k = 1; k <= 9; k++) {
    const p = hz(m) * k * Math.sqrt(1 + 0.0004 * k * k);
    if (p < 9000) for (const d of [-1.6, 1.6]) tone(c, f, { f: p, detune: d, decay: (4.6 - m * 0.028) / (1 + k * 0.32), gain: 0.5 / k ** 1.25 });
  }
  hiss(c, f, { type: 'bandpass', f: 700, q: 0.8, decay: 0.035, gain: 0.22 });
};
const HORN = (m: number): Recipe => (c, out) => {
  const f = filter(c, out, 'lowpass', 340, 0.6);
  f.frequency.setValueAtTime(320, 0);
  f.frequency.linearRampToValueAtTime(hz(m) * 3.4, 0.22);
  f.frequency.linearRampToValueAtTime(hz(m) * 2.4, 2.4);
  for (const d of [-7, 0, 6]) tone(c, f, { f: hz(m), type: 'sawtooth', detune: d, vibrato: 7, attack: 0.09, hold: 2.6, decay: 1.2, gain: 0.3 });
};
const STRINGS = (m: number): Recipe => (c, out) => {
  const f = filter(c, filter(c, out, 'highpass', 110), 'lowpass', 2700, 0.8);
  for (const d of [-14, -6, 0, 7, 13]) tone(c, f, { f: hz(m), type: 'sawtooth', detune: d, attack: 0.012, hold: 0.03, decay: 0.24, gain: 0.2 });
  hiss(c, f, { type: 'bandpass', f: 2600, q: 0.7, decay: 0.04, gain: 0.18 });
};
const DRUMS: Record<Drum, [number, number, Recipe]> = {
  taiko: [1.9, 0.9, (c, o) => { const d = drive(c, o, 1.7); tone(c, d, { f: 112, to: 46, glide: 0.16, decay: 1.1, gain: 0.9 }); tone(c, d, { f: 178, to: 92, glide: 0.1, decay: 0.32, gain: 0.35 }); hiss(c, o, { f: 1500, to: 220, decay: 0.09, gain: 0.45 }); }],
  tom: [1, 0.7, (c, o) => { tone(c, o, { f: 205, to: 112, glide: 0.1, decay: 0.42, gain: 0.9 }); hiss(c, o, { f: 2100, to: 400, decay: 0.05, gain: 0.35 }); }],
  rim: [0.25, 0.4, (c, o) => { hiss(c, o, { type: 'bandpass', f: 1700, q: 3.5, decay: 0.045 }); tone(c, o, { f: 820, to: 560, decay: 0.035, gain: 0.5 }); }],
  clock: [0.14, 0.3, (c, o) => { hiss(c, o, { type: 'bandpass', f: 5200, q: 5, decay: 0.016 }); tone(c, o, { f: 2300, decay: 0.02, gain: 0.25 }); }],
  snare: [0.5, 0.5, (c, o) => { hiss(c, o, { type: 'bandpass', f: 2700, q: 0.5, decay: 0.15, gain: 0.8 }); tone(c, o, { f: 225, to: 165, decay: 0.09, gain: 0.5 }); }],
  swell: [3.7, 0.5, (c, o) => hiss(c, o, { type: 'highpass', f: 2600, to: 5200, attack: 3.2, decay: 0.35, gain: 1 })],
  crash: [3.4, 0.6, (c, o) => { hiss(c, o, { type: 'highpass', f: 3300, decay: 2.6, gain: 0.8 }); hiss(c, o, { type: 'bandpass', f: 6800, q: 0.7, decay: 1.4, gain: 0.5, seed: 21 }); }],
};
export async function assemble(rate: number, rest: () => Promise<unknown> = async () => {}): Promise<Orchestra> {
  const voices: Orchestra['voices'] = { piano: new Map(), horn: new Map(), strings: new Map() };
  for (let m = 36; m <= 86; m += 5) { voices.piano.set(m, await bake(rate, 3.4, 0.7, PIANO(m))); await rest(); }
  for (let m = 45; m <= 75; m += 5) { voices.horn.set(m, await bake(rate, 4, 0.6, HORN(m))); await rest(); }
  for (let m = 38; m <= 78; m += 5) voices.strings.set(m, await bake(rate, 0.5, 0.6, STRINGS(m)));
  const drums = {} as Orchestra['drums'];
  for (const k of Object.keys(DRUMS) as Drum[]) { const [s, l, r] = DRUMS[k]; drums[k] = await bake(rate, s, l, r); await rest(); }
  return { voices, drums };
}

// ---- the writing: D minor, mostly ------------------------------------------------------------------------------
/** Pitch classes, bass note first. */
const CHORDS = { i: [2, 5, 9], VI: [10, 2, 5], III: [5, 9, 0], VII: [0, 4, 7], iv: [7, 10, 2], V: [9, 1, 4], v: [9, 0, 4], bII: [3, 7, 10], dim: [8, 11, 2], I: [2, 6, 9], IV: [7, 11, 2], Vmaj: [9, 1, 4], vi: [11, 2, 6] } as const;
type Chord = keyof typeof CHORDS;
const CALM: Chord[][] = [['i', 'VI', 'III', 'VII'], ['i', 'iv', 'VI', 'v'], ['VI', 'VII', 'i', 'i'], ['i', 'III', 'iv', 'VI'], ['iv', 'i', 'VI', 'VII']];
const TENSE: Chord[][] = [['i', 'bII', 'i', 'V'], ['i', 'VI', 'iv', 'V'], ['i', 'dim', 'iv', 'bII'], ['i', 'i', 'bII', 'dim'], ['iv', 'i', 'bII', 'V']];
const THEME_CHORDS: Chord[] = ['i', 'VI', 'III', 'VII', 'i', 'VI', 'iv', 'V'];
/** The tune: start beat, length in beats, note. Eight bars of four. */
const THEME: [number, number, number][] = [
  [0, 1.5, 62], [1.5, 0.5, 64], [2, 1, 65], [3, 1, 69], [4, 1.5, 70], [5.5, 0.5, 69], [6, 2, 65], [8, 1.5, 72], [9.5, 0.5, 70], [10, 1, 69], [11, 1, 65], [12, 3, 67], [15, 1, 64],
  [16, 1.5, 62], [17.5, 0.5, 64], [18, 1, 65], [19, 1, 69], [20, 1.5, 74], [21.5, 0.5, 72], [22, 1, 70], [23, 1, 65], [24, 1.5, 67], [25.5, 0.5, 69], [26, 1, 70], [27, 1, 74], [28, 2, 73], [30, 2, 69],
];
/** Raise the thirds and sixths and the same tune wins the war instead of dreading it. */
const major = (m: number) => ([5, 10, 0].includes(m % 12) ? m + 1 : m);

type Layer = 'pad' | 'low' | 'piano' | 'strings' | 'drums' | 'horn';
const LAYERS: Layer[] = ['pad', 'low', 'piano', 'strings', 'drums', 'horn'];
const ramp = (x: number, a: number, b: number) => Math.max(0, Math.min(1, (x - a) / (b - a)));

/** One continuous performance of one piece. Call `advance` often; it writes the music a little ahead of the clock. */
export class Performance {
  /** 0 to 1: how worried the orchestra is. Heard at the next bar. */
  tension = 0;
  readonly out: GainNode;
  private readonly bus = {} as Record<Layer, GainNode>;
  private step = 0;
  private next: number;
  private bpm = 72;
  private section = -1;
  private chords: Chord[] = ['i', 'VI', 'III', 'VII'];
  private held = [50, 57, 62, 65];
  private seed: number;
  private tune: 'none' | 'piano' | 'horn' = 'none';
  private line = 0;

  constructor(private readonly c: Ctx, dry: AudioNode, wet: AudioNode, private readonly band: Orchestra, readonly score: Score, at: number, seed = 1) {
    this.seed = seed * 7919 + 13;
    this.next = at + 0.08;
    this.out = c.createGain();
    this.out.connect(dry);
    const send = c.createGain();
    this.out.connect(send).connect(wet);
    send.gain.value = 0.5;
    for (const l of LAYERS) { const g = c.createGain(); g.gain.value = 0; g.connect(this.out); this.bus[l] = g; }
  }
  private rnd() { this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff; return this.seed / 0x7fffffff; }

  advance(until: number) {
    if (this.score === 'silent') return;
    // After a long pause, pick up from now instead of catching up in a rush.
    if (this.next < this.c.currentTime - 0.5) this.next = this.c.currentTime + 0.05;
    while (this.next < until) {
      const bar = Math.floor(this.step / 16);
      if (this.step % 128 === 0) this.compose(bar / 8);
      if (this.step % 16 === 0) this.mix(this.next, bar);
      this.play(this.step, this.next);
      this.next += 60 / this.bpm / 4;
      this.step++;
    }
  }
  stop(at: number, seconds: number) {
    this.out.gain.cancelScheduledValues(at);
    this.out.gain.setValueAtTime(this.out.gain.value, at);
    this.out.gain.linearRampToValueAtTime(0, at + seconds);
  }

  /** Decide what the next eight bars are about. */
  private compose(n: number) {
    this.section = n;
    const t = this.tension;
    this.line = Math.floor(this.rnd() * 4);
    if (this.score === 'title') {
      this.bpm = 70;
      this.chords = THEME_CHORDS;
      this.tune = (['piano', 'horn', 'none'] as const)[n % 3]!;
    } else if (this.score === 'victory') {
      this.bpm = 92;
      this.chords = n % 2 ? ['I', 'vi', 'IV', 'Vmaj', 'I', 'vi', 'IV', 'I'] : ['I', 'IV', 'vi', 'Vmaj', 'I', 'IV', 'IV', 'Vmaj'];
      this.tune = n % 2 ? 'none' : 'horn';
    } else if (this.score === 'defeat') {
      this.bpm = 56;
      this.chords = THEME_CHORDS;
      this.tune = n % 2 ? 'none' : 'piano';
    } else {
      this.bpm = 74 + 26 * t;
      const from = t > 0.5 ? TENSE : CALM;
      const four = from[Math.floor(this.rnd() * from.length)]!;
      this.chords = four.flatMap((x) => [x, x]);
      this.tune = this.rnd() < 0.3 + t * 0.25 ? 'horn' : 'none';
      if (this.tune === 'horn') this.chords = THEME_CHORDS;
    }
  }
  /** How loud each section of the orchestra is, eased over the coming bar. */
  private mix(at: number, bar: number) {
    const t = this.tension;
    const n = this.section % 3;
    const v: Record<Layer, number> = this.score === 'title' ? { pad: 0.5, low: 0.4, piano: n === 0 ? 0.62 : 0.34, strings: n === 0 ? 0 : 0.26, drums: n === 1 ? 0.55 : 0.18, horn: 0.5 }
      : this.score === 'victory' ? { pad: 0.55, low: 0.45, piano: 0.3, strings: 0.36, drums: 0.62, horn: 0.6 }
      : this.score === 'defeat' ? { pad: 0.45, low: 0.5, piano: 0.6, strings: 0, drums: 0.12, horn: 0.3 }
      : { pad: 0.42 - 0.12 * t, low: 0.3 + 0.2 * t, piano: 0.42 * (1 - ramp(t, 0.35, 0.8) * 0.8), strings: 0.42 * ramp(t, 0.16, 0.6), drums: 0.75 * ramp(t, 0.22, 0.75), horn: 0.3 + 0.28 * t };
    const soon = bar === 0 ? 0.6 : 2.2;
    for (const l of LAYERS) this.bus[l].gain.setTargetAtTime(v[l], at, soon / 3);
  }

  private play(step: number, at: number) {
    const s = step % 16;
    const bar = Math.floor(step / 16) % 8;
    const name = this.chords[bar % this.chords.length]!;
    const chord = CHORDS[name];
    const t = this.score === 'title' ? 0.4 : this.score === 'victory' ? 0.7 : this.score === 'defeat' ? 0 : this.tension;
    const beat = 60 / this.bpm;
    const fresh = s === 0 && (bar === 0 || this.chords[bar] !== this.chords[bar - 1]);
    if (fresh) { let n = 1; while (bar + n < 8 && this.chords[bar + n] === name) n++; this.pad(chord, at, n * 4 * beat); }

    // Low strings: a long floor when calm, a heartbeat when not.
    const root = 26 + ((chord[0]! - 2 + 12) % 12);
    if (s === 0) this.floor(root + (root < 31 ? 12 : 0), at, 4 * beat);

    // The tune, or little thoughts at the piano.
    if (this.tune !== 'none') {
      const b = bar * 4 + s / 4;
      for (const [on, len, m] of THEME) {
        if (on !== b) continue;
        const note = this.score === 'victory' ? major(m) : m;
        if (this.tune === 'horn') { this.voice('horn', note, at, 0.5, len * beat * 0.96, 'horn'); if (this.score !== 'game') this.voice('horn', note - 12, at, 0.3, len * beat * 0.96, 'horn'); }
        else this.voice('piano', note + (this.score === 'title' ? 12 : 0), at, 0.6, 3, 'piano');
      }
    }
    if (this.score === 'title' || this.score === 'victory') {
      if (this.tune !== 'piano' && s % 2 === 0) { const up = [0, 1, 2, 3, 4, 3, 2, 1][s / 2]!; this.voice('piano', this.near(chord[up % 3]!, 62) + (up > 2 ? 12 : 0), at, 0.24 + (s === 0 ? 0.12 : 0), 1.6, 'piano'); }
      else if (this.tune === 'piano' && s === 0) this.voice('piano', 38 + ((chord[0]! - 2 + 12) % 12), at, 0.45, 3, 'piano');
    } else if (this.tune !== 'piano' && s % 4 === 0 && this.rnd() < (this.score === 'defeat' ? 0.3 : s === 0 ? 0.55 : 0.26)) {
      const m = this.near(chord[Math.floor(this.rnd() * 3)]!, 74);
      this.voice('piano', m, at, 0.3 + this.rnd() * 0.22, 3, 'piano');
      if (this.rnd() < 0.35) this.voice('piano', this.near(chord[Math.floor(this.rnd() * 3)]!, 67), at + beat * 0.75, 0.24, 3, 'piano');
    }
    // Short strings.
    const busy = t > 0.62;
    if (t > 0.12 && (busy || s % 2 === 0) && this.score !== 'defeat') {
      const shape = [[0, 0, 2, 0, 0, 1, 0, 2], [0, 2, 1, 2, 0, 2, 1, 2], [0, 0, 0, 1, 0, 0, 2, 1], [0, 1, 2, 1, 0, 1, 2, 2]][this.line]!;
      const k = shape[Math.floor(s / 2) % 8]!;
      const accent = s === 0 ? 1 : s === 6 || s === 12 ? 0.8 : s % 2 ? 0.34 : 0.55;
      this.voice('strings', this.near(chord[k]!, 50), at, accent * 0.75, 0.5, 'strings', -0.25);
      if (t > 0.45 && s % 2 === 0) this.voice('strings', this.near(chord[k]!, 62), at, accent * 0.42, 0.5, 'strings', 0.3);
    }
    // Drums.
    if (t > 0.2) {
      if (s === 0) this.drum('taiko', at, 0.9);
      if (s === 10 && t > 0.34) this.drum('taiko', at, 0.6);
      if ((s === 6 || s === 14) && t > 0.5) this.drum('tom', at, 0.5);
      if (t > 0.66 && (s === 3 || s === 11 || (bar === 7 && s > 11))) this.drum('tom', at, 0.55);
      if (t > 0.72 && (s === 4 || s === 12)) this.drum('snare', at, 0.42);
      if (t > 0.86 && s % 2 === 1) this.drum('rim', at, 0.24);
      if (bar === 0 && s === 0 && t > 0.55) this.drum('crash', at, 0.32);
      if (bar === 7 && s === 0 && t > 0.38) this.drum('swell', at + Math.max(0, 4 * beat - 3.25), 0.32);
    }
    if (this.score === 'game' && t > 0.46 && s % 4 === 0) this.drum('clock', at, 0.5 * ramp(t, 0.46, 0.8));
  }
  /** The nearest note of a pitch class to a given one. */
  private near(pc: number, to: number) { const d = (((pc - to) % 12) + 12) % 12; return to + (d > 6 ? d - 12 : d); }

  private voice(v: Voice, midi: number, at: number, gain: number, len: number, layer: Layer, pan = 0) {
    let root = 0;
    let b: AudioBuffer | null = null;
    for (const [m, x] of this.band.voices[v]) if (!b || Math.abs(m - midi) < Math.abs(root - midi)) { root = m; b = x; }
    const n = this.c.createBufferSource();
    const g = this.c.createGain();
    n.buffer = b;
    n.playbackRate.value = 2 ** ((midi - root) / 12);
    const end = at + len;
    g.gain.setValueAtTime(gain, at);
    if (v !== 'strings') { g.gain.setValueAtTime(gain, Math.max(at, end - 0.02)); g.gain.exponentialRampToValueAtTime(0.0005, end + 0.34); }
    n.connect(g);
    if (pan) { const p = this.c.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(this.bus[layer]); } else g.connect(this.bus[layer]);
    n.start(at);
    n.stop(end + 0.4);
  }
  private drum(d: Drum, at: number, gain: number) {
    const n = this.c.createBufferSource();
    const g = this.c.createGain();
    n.buffer = this.band.drums[d];
    n.playbackRate.value = 0.98 + this.rnd() * 0.04;
    g.gain.value = gain;
    n.connect(g).connect(this.bus.drums);
    n.start(at);
  }
  /** Held chords. Each voice moves as little as it can to reach the next one. */
  private pad(chord: readonly number[], at: number, len: number) {
    this.held = [50, 57, 62, 65].map((_, i) => { const from = this.held[i]!; const pc = chord[i % 3]!; const m = this.near(pc, from); const mid = [50, 57, 62, 67][i]!; return Math.abs(m - mid) > 6 ? this.near(pc, mid) : m; });
    const f = filter(this.c, this.bus.pad, 'lowpass', 380 + this.tension * 500, 0.5);
    const top = 760 + this.tension * 900;
    f.frequency.setValueAtTime(top * 0.5, at);
    f.frequency.linearRampToValueAtTime(top, at + len * 0.5);
    f.frequency.linearRampToValueAtTime(top * 0.55, at + len);
    this.held.forEach((m, i) => {
      const p = this.c.createStereoPanner();
      p.pan.value = [-0.5, 0.35, -0.2, 0.55][i]!;
      p.connect(f);
      for (const d of [-8, 7]) {
        const o = this.c.createOscillator();
        const g = this.c.createGain();
        o.type = 'sawtooth';
        o.frequency.value = hz(m);
        o.detune.value = d + i;
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(0.075, at + Math.min(1.6, len * 0.4));
        g.gain.setValueAtTime(0.075, at + len - 0.1);
        g.gain.linearRampToValueAtTime(0, at + len + 1.3);
        o.connect(g).connect(p);
        o.start(at);
        o.stop(at + len + 1.4);
      }
    });
  }
  private floor(midi: number, at: number, len: number) {
    for (const [m, type, v] of [[midi, 'sine', 0.27], [midi + 12, 'triangle', 0.17]] as const) {
      const o = this.c.createOscillator();
      const g = this.c.createGain();
      o.type = type;
      o.frequency.value = hz(m);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(v, at + 0.12);
      g.gain.linearRampToValueAtTime(v * 0.7, at + len * 0.9);
      g.gain.linearRampToValueAtTime(0, at + len + 0.12);
      o.connect(g).connect(this.bus.low);
      o.start(at);
      o.stop(at + len + 0.2);
    }
  }
}
