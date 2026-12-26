import { effect } from '@preact/signals';
import { settings } from '../game/settings';
import type { Score, Sfx, Sound } from './api';
import { EFFECTS } from './effects';
import { assemble, Performance, type Orchestra } from './music';
import { bake, room } from './synth';

const RATE = 44100;
/** Effects that may differ a little each time; anything with a tune in it may not. */
const LOOSE = new Set<Sfx>(['click', 'tick', 'open', 'close', 'build', 'recruit', 'march', 'battle', 'boom', 'jet', 'naval', 'launch', 'nuke', 'gavel', 'coin']);
const breathe = () => new Promise((r) => setTimeout(r, 4));

/** Everything heard is made here. Browsers only allow sound after the player touches something, so it waits for that. */
export class Studio implements Sound {
  private c: AudioContext | null = null;
  private music!: GainNode;
  private dip!: GainNode;
  private fx!: GainNode;
  private wet!: ConvolverNode;
  private band: Orchestra | null = null;
  private readonly made = new Map<Sfx, AudioBuffer>();
  private readonly last = new Map<Sfx, number>();
  private now: Performance | null = null;
  private want: Score = 'silent';
  private mood = 0;
  private playing = 0;

  constructor() {
    const wake = () => this.wake();
    for (const e of ['pointerdown', 'pointerup', 'keydown'] as const) addEventListener(e, wake, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (!this.c) return; if (document.hidden) void this.c.suspend(); else void this.c.resume(); });
    effect(() => { const s = settings.value; this.levels(s.muted ? 0 : s.music, s.muted ? 0 : s.effects); });
    setInterval(() => this.tick(), 100);
    void this.prepare();
  }
  /** Draw every sound in the background, the small common ones first. */
  private async prepare() {
    try {
      const order = (Object.keys(EFFECTS) as Sfx[]).sort((a, b) => EFFECTS[a].seconds - EFFECTS[b].seconds);
      for (const k of order.slice(0, 12)) { await this.make(k); await breathe(); }
      this.band = await assemble(RATE, breathe);
      this.conduct();
      for (const k of order.slice(12)) { await this.make(k); await breathe(); }
    } catch (e) { console.warn('Sound is unavailable', e); }
  }
  private async make(k: Sfx) { const m = EFFECTS[k]; this.made.set(k, await bake(RATE, m.seconds, m.level, m.draw, m.wet ?? 0)); }

  private wake() {
    if (!this.c) {
      if (typeof AudioContext === 'undefined') return;
      const c = (this.c = new AudioContext());
      const master = c.createDynamicsCompressor();
      master.threshold.value = -12;
      master.ratio.value = 5;
      master.attack.value = 0.004;
      master.release.value = 0.22;
      master.connect(c.destination);
      this.music = c.createGain();
      this.dip = c.createGain();
      this.fx = c.createGain();
      this.wet = c.createConvolver();
      this.wet.buffer = room(c, 3.2);
      this.wet.connect(this.dip);
      this.dip.connect(this.music).connect(master);
      this.fx.connect(master);
      const s = settings.value;
      this.levels(s.muted ? 0 : s.music, s.muted ? 0 : s.effects);
      this.conduct();
    }
    if (this.c.state !== 'running' && !document.hidden) void this.c.resume();
  }
  private levels(music: number, effects: number) {
    if (!this.c) return;
    this.music.gain.setTargetAtTime(music ** 1.7 * 1.5, this.c.currentTime, 0.05);
    this.fx.gain.setTargetAtTime(effects ** 1.7 * 1.2, this.c.currentTime, 0.05);
  }
  /** Change pieces if a different one is wanted. */
  private conduct() {
    if (!this.c || !this.band || this.now?.score === this.want) return;
    const t = this.c.currentTime;
    const old = this.now;
    if (old) { old.stop(t, 2.2); setTimeout(() => old.out.disconnect(), 6000); }
    this.now = new Performance(this.c, this.dip, this.wet, this.band, this.want, t + (old && old.score !== 'silent' ? 1.1 : 0), 1 + Math.floor(Math.random() * 9999));
    this.now.tension = this.mood;
  }
  private tick() { if (this.c?.state === 'running' && this.now) this.now.advance(this.c.currentTime + 0.6); }

  play(name: Sfx, o: { gain?: number; pan?: number; delay?: number } = {}) {
    const c = this.c;
    const b = this.made.get(name);
    if (!c || !b || c.state !== 'running' || settings.value.muted || this.playing > 24) return;
    const t = c.currentTime + (o.delay ?? 0);
    if (Math.abs(t - (this.last.get(name) ?? -9)) < 0.045) return;
    this.last.set(name, t);
    const n = c.createBufferSource();
    const g = c.createGain();
    const p = c.createStereoPanner();
    n.buffer = b;
    if (LOOSE.has(name)) n.playbackRate.value = 0.94 + Math.random() * 0.12;
    g.gain.value = o.gain ?? 1;
    p.pan.value = Math.max(-1, Math.min(1, o.pan ?? 0));
    n.connect(g).connect(p).connect(this.fx);
    this.playing++;
    n.onended = () => { this.playing--; p.disconnect(); };
    n.start(t);
  }
  score(s: Score) { this.want = s; this.conduct(); }
  tension(v: number) { this.mood = Math.max(0, Math.min(1, v)); if (this.now) this.now.tension = this.mood; }
  duck(seconds: number, depth = 0.3) {
    if (!this.c) return;
    const g = this.dip.gain;
    const t = this.c.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(depth, t, 0.12);
    g.setTargetAtTime(1, t + seconds, 1.4);
  }
}
