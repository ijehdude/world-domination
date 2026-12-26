const WINDOW = 40;
/** Slower than this, in milliseconds a frame, and it is worth trying a softer picture. */
const SLOW = 21;

/**
 * Finds the sharpest picture this machine can draw smoothly. Every change is a trial: if a softer picture is not
 * faster (a browser saving battery at 30 frames a second, say) the detail comes back, and if a sharper one is slower
 * it goes away again. Failed trials are repeated less and less often.
 */
export class Sharpness {
  ratio: number;
  private times: number[] = [];
  private trial: { from: number; before: number } | null = null;
  private rest = 0;
  private downWait = 30_000;
  private upWait = 5_000;
  constructor(private readonly max: () => number, private readonly min = 0.7) { this.ratio = max(); }

  /** Report one frame. `ms` is the time since the last one. */
  frame(ms: number, now: number): number {
    if (this.ratio > this.max()) this.ratio = this.max();
    if (ms > 250) return this.ratio;
    this.times.push(ms);
    if (this.times.length < WINDOW) return this.ratio;
    // The first few frames after a change pay for the change itself.
    const m = this.times.slice(8).sort((a, b) => a - b)[(WINDOW - 8) >> 1]!;
    this.times.length = 0;
    const t = this.trial;
    this.trial = null;
    if (t && this.ratio < t.from) {
      const helped = m <= t.before * 0.9;
      // Frames land on whole refreshes, so a small step can gain nothing by a hair. Go all the way before giving up.
      if (!helped && this.ratio > this.min) { this.ratio = this.min; this.trial = t; return this.ratio; }
      if (!helped) { this.ratio = t.from; this.rest = now + this.downWait; this.downWait = Math.min(600_000, this.downWait * 3); return this.ratio; }
      this.downWait = 30_000;
      this.rest = now + 1500;
    } else if (t) {
      if (m > t.before * 1.15) { this.ratio = t.from; this.rest = now + this.upWait; this.upWait = Math.min(120_000, this.upWait * 2); return this.ratio; }
      this.upWait = 5_000;
    }
    if (now < this.rest) return this.ratio;
    if (m > SLOW && this.ratio > this.min) this.change(Math.max(this.min, this.ratio * 0.7), m);
    else if (this.ratio < this.max() - 0.01) this.change(Math.min(this.max(), this.ratio * 1.12), m);
    return this.ratio;
  }
  private change(to: number, before: number) { this.trial = { from: this.ratio, before }; this.ratio = to; }
}
