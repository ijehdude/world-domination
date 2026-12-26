/** Small building blocks for making sounds out of nothing. Every recipe draws into a context from time zero. */
export type Ctx = BaseAudioContext;
export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** White noise that is the same every time, so a recipe always renders the same sound. */
export function noiseBuffer(c: Ctx, seconds: number, channels = 1, seed = 7): AudioBuffer {
  const b = c.createBuffer(channels, Math.ceil(seconds * c.sampleRate), c.sampleRate);
  let x = seed >>> 0 || 1;
  for (let ch = 0; ch < channels; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < d.length; i++) { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; d[i] = x / 2147483648 - 1; }
  }
  return b;
}
export interface Env { at?: number; attack?: number; hold?: number; decay: number; gain?: number }
/** A gain node that swells and dies away. */
export function env(c: Ctx, out: AudioNode, e: Env): GainNode {
  const g = c.createGain();
  const t = e.at ?? 0;
  const a = e.attack ?? 0.003;
  const v = e.gain ?? 1;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(v, t + a);
  g.gain.setValueAtTime(v, t + a + (e.hold ?? 0));
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + (e.hold ?? 0) + e.decay);
  g.connect(out);
  return g;
}
const span = (e: Env) => (e.attack ?? 0.003) + (e.hold ?? 0) + e.decay + 0.02;
export function filter(c: Ctx, out: AudioNode, type: BiquadFilterType, f: number, q = 0.7): BiquadFilterNode {
  const b = c.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  b.connect(out);
  return b;
}
export interface Tone extends Env { f: number; to?: number; glide?: number; type?: OscillatorType; detune?: number; vibrato?: number }
export function tone(c: Ctx, out: AudioNode, o: Tone) {
  const t = o.at ?? 0;
  const g = env(c, out, o);
  const n = c.createOscillator();
  n.type = o.type ?? 'sine';
  n.detune.value = o.detune ?? 0;
  n.frequency.setValueAtTime(o.f, t);
  if (o.to) n.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide ?? span(o)));
  if (o.vibrato) {
    const l = c.createOscillator();
    const lg = c.createGain();
    l.frequency.value = 5.1;
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(o.vibrato, t + 0.6);
    l.connect(lg).connect(n.detune);
    l.start(t);
    l.stop(t + span(o));
  }
  n.connect(g);
  n.start(t);
  n.stop(t + span(o));
}
export interface Hiss extends Env { type?: BiquadFilterType; f: number; to?: number; q?: number; seed?: number }
export function hiss(c: Ctx, out: AudioNode, o: Hiss) {
  const t = o.at ?? 0;
  const g = env(c, out, o);
  const b = filter(c, g, o.type ?? 'lowpass', o.f, o.q ?? 0.7);
  if (o.to) { b.frequency.setValueAtTime(o.f, t); b.frequency.exponentialRampToValueAtTime(o.to, t + span(o)); }
  const n = c.createBufferSource();
  n.buffer = noiseBuffer(c, span(o), 1, o.seed ?? 7);
  n.connect(b);
  n.start(t);
}
/** Soft clipping: makes drums and engines sound like they hurt. */
export function drive(c: Ctx, out: AudioNode, amount: number): WaveShaperNode {
  const w = c.createWaveShaper();
  const k = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) k[i] = Math.tanh((i / 511.5 - 1) * amount) / Math.tanh(amount);
  w.curve = k;
  w.connect(out);
  return w;
}
/** The room: a decaying cloud of noise that darkens as it fades. */
export function room(c: Ctx, seconds: number, seed = 3): AudioBuffer {
  const b = noiseBuffer(c, seconds, 2, seed);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < d.length; i++) {
      const u = i / d.length;
      low += (d[i]! - low) * (0.55 * (1 - u) ** 2 + 0.04);
      d[i] = low * Math.min(1, i / (0.012 * c.sampleRate)) * Math.exp(-6.2 * u);
    }
  }
  return b;
}
export type Recipe = (c: Ctx, out: AudioNode) => void;
/** Draw a recipe once and bring it to a known loudness. `level` is the peak it should reach. */
export async function bake(rate: number, seconds: number, level: number, recipe: Recipe, wet = 0): Promise<AudioBuffer> {
  const c = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  const bus = c.createGain();
  bus.connect(c.destination);
  if (wet) {
    const v = c.createConvolver();
    v.buffer = room(c, Math.min(2.6, seconds));
    const g = c.createGain();
    g.gain.value = wet;
    bus.connect(v).connect(g).connect(c.destination);
  }
  recipe(c, bus);
  const b = await c.startRendering();
  let peak = 0;
  for (let ch = 0; ch < 2; ch++) for (const v of b.getChannelData(ch)) peak = Math.max(peak, Math.abs(v));
  const k = peak ? level / peak : 0;
  const tail = Math.floor(0.03 * rate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i]! *= k * Math.min(1, (d.length - i) / tail); }
  return b;
}
