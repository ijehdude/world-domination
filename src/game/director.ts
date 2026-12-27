import { LEADERS, type LeaderId, type LineKey } from '../content/leaders';
import type { Sfx, Sound } from '../audio/api';
import { nation } from '../core/rules';
import type { Event, Game } from '../core/types';
import * as cinema from '../render/cinema';
import type { Spot, WorldView } from '../render/view';
import { reveal } from './reveal';
import { settings } from './settings';
import { caption, notes, shown, tallies, type Caption, type Note } from './store';
import { called, people1, seen, tell } from './words';

let key = 0;
const timers = new Set<number>();
const later = (ms: number, f: () => void) => { const t = window.setTimeout(() => { timers.delete(t); f(); }, ms); timers.add(t); };
export function note(text: string, tone: Note['tone'] = 'plain', ms = 5200, news = false) {
  const n = { key: ++key, text, tone, news };
  notes.value = [...notes.value.slice(-3), n];
  later(ms, () => { notes.value = notes.value.filter((x) => x.key !== n.key); });
}
export function tally(spot: Spot, change: number) {
  if (Math.abs(change) < 0.05) return;
  const t = { key: ++key, spot, text: `${change > 0 ? '+' : '\u2212'}${people1(Math.abs(change))}`, good: change > 0 };
  tallies.value = [...tallies.value, t];
  later(2600, () => { tallies.value = tallies.value.filter((x) => x.key !== t.key); });
}
const quote = (id: LeaderId, k: LineKey) => { const a = LEADERS[id].lines[k]; return a[Math.floor(Math.random() * a.length)]!; };

/** Bring the picture the player has up to date with one event, and let the changes float up over the cities. */
function show(e: Event) {
  const was = shown.value!, g = reveal(was, e);
  for (const who of g.order) nation(g, who).cities.forEach((c, city) => tally({ who, city }, c.pop - nation(was, who).cities[city]!.pop));
  shown.value = g;
}

/** Plays out a turn: every event the player may know about, in order, on the big screen. */
export class Director {
  /** Hurry through what is on now; or through everything that is left. */
  hurry = false;
  skip = false;
  constructor(private readonly v: WorldView, private readonly sound: Sound) {}

  private say(g: Game, e: Event, extra: Partial<Caption> = {}) {
    const t = tell(g, e);
    const line = t.line && !this.skip ? { who: t.line[0], mood: t.line[2], quote: `\u201C${quote(t.line[0], t.line[1])}\u201D` } : {};
    caption.value = { key: ++key, who: t.who, mood: t.mood, text: t.text, tone: t.tone, ...(t.number ? { number: t.number } : {}), ...line, ...extra };
  }
  private pace(mine: boolean) {
    const p = settings.value.pace;
    this.v.speed = this.hurry || this.skip ? 7 : (p === 'brisk' ? 2 : 1.25) * (mine ? 1 : 1.35);
  }
  push() { this.hurry = true; this.v.speed = 7; }
  skipAll() { this.skip = true; this.v.speed = 9; }

  async play(after: Game, events: Event[]) {
    const { v, sound } = this;
    this.hurry = this.skip = settings.value.pace === 'instant';
    const st: cinema.Stage = { v, sound: (n, gain = 1, delay = 0) => { if (!this.skip) sound.play(n, { gain, delay: delay / v.speed }); }, hit: () => {} };
    const my = after.player;
    const list = events.filter((e) => seen(after, e));
    const report = (e: Event, tone?: Note['tone']) => { const t = tell(after, e); note(t.text, tone ?? t.tone, 5200, true); };
    for (let i = 0; i < list.length; i++) {
      const e = list[i]!;
      if (settings.value.pace !== 'instant' && !this.skip) this.hurry = false;
      const mine = (['who', 'by', 'target', 'from', 'to'] as const).some((k) => (e as Partial<Record<typeof k, LeaderId>>)[k] === my);
      this.pace(mine);
      let done = false;
      const hit = () => { if (done) return; done = true; show(e); const s = shown.value!; for (const id of s.order) { const n = nation(s, id); v.realms.get(id)?.setPeople(n.cities.map((c) => c.pop), n.cities.map((c) => c.first), n.cities.map((c) => !!c.plague)); } };
      if (this.skip) { hit(); if (e.type === 'prepare') v.realms.get(e.who)?.arm(e.item); if (e.type === 'strike' || e.type === 'wasted') v.realms.get('by' in e ? e.by : e.who)?.arm(null); this.brief(after, e); continue; }
      const stage = { ...st, hit };
      switch (e.type) {
        case 'strike': {
          const next = list[i + 1];
          const t = tell(after, e);
          caption.value = { key: ++key, who: e.by, mood: 'angry', text: `${e.by === my ? 'Your' : `${LEADERS[e.by].name}\u2019s`} ${vehicleWord(e.carrier)} ${e.carrier === 'jet' ? 'are' : 'is'} on ${e.carrier === 'jet' ? 'their' : 'its'} way to ${LEADERS[e.target].cities[e.city]}.`, tone: e.target === my ? 'bad' : 'plain' };
          await cinema.strike({ ...stage, hit: () => { hit(); this.say(after, e); } }, e, next?.type === 'strike' && next.by === e.by && e.carrier === 'carrier');
          await v.wait(t.line ? 2.4 : e.kills > 0 ? 1.7 : 1.1);
          break;
        }
        case 'troops':
          caption.value = { key: ++key, who: e.by, mood: 'angry', text: `${e.by === my ? 'Your' : `${LEADERS[e.by].name}\u2019s`} ${called(e.item, true)} are closing in on ${LEADERS[e.target].cities[e.city]}.`, tone: e.target === my ? 'bad' : 'plain' };
          await cinema.raid({ ...stage, hit: () => { hit(); this.say(after, e); } }, e); await v.wait(tell(after, e).line ? 2.6 : mine ? 1.9 : 1.4); break;
        case 'propaganda': this.say(after, e, { number: undefined as never }); await cinema.broadcast(stage, e); await v.wait(0.9); break;
        case 'spy':
          caption.value = e.by === my ? { key: ++key, who: my, mood: 'calm', text: `Your spy slips into ${LEADERS[e.target].name}\u2019s office.`, tone: 'plain' } : null;
          await cinema.spying({ ...stage, hit: () => { hit(); this.say(after, e); } }, e); await v.wait(1.2); break;
        case 'prepare': {
          const r = v.realms.get(e.who);
          hit();
          this.say(after, e);
          if (r) { void v.rig.fly({ x: r.base.x, z: r.base.z, dist: 84, pitch: 0.8 }, 0.8); await v.wait(0.45); r.arm(e.item); v.fx.ring(r.ramp, 7, r.color, 0.9); }
          st.sound('defcon', 0.7);
          await v.wait(tell(after, e).line ? 2.6 : 1.05);
          break;
        }
        case 'wasted': case 'late': v.realms.get(e.who)?.arm(nation(after, e.who).ready); hit(); report(e, e.who === my ? 'bad' : 'plain'); break;
        case 'shield': hit(); this.say(after, e); void cinema.shields(st, e.who); await v.wait(0.75); break;
        case 'plague': {
          const at = v.cityAt({ who: e.who, city: e.city });
          this.say(after, e);
          if (at) { void v.rig.fly({ x: at.x, z: at.z, dist: 80, pitch: 0.8 }, 0.7); await v.wait(0.5); }
          hit();
          st.sound('covert', 0.6);
          await v.wait(0.9);
          break;
        }
        case 'fallen': {
          const r = v.realms.get(e.who);
          hit();
          caption.value = null;
          if (r) { void v.rig.fly({ x: r.base.x, z: r.base.z, dist: 96, pitch: 0.78 }, 1); await v.wait(0.9); r.setFlag(false); r.arm(null); v.fx.ring(r.base, 24, r.color, 1.8); }
          this.say(after, e);
          sound.play(e.who === my ? 'lost' : 'capture');
          sound.duck(2.5);
          v.speed = this.skip ? 7 : 1;
          await v.wait(3.4);
          break;
        }
        case 'income': hit(); st.sound('coin'); report(e); break;
        case 'built': hit(); st.sound('build'); report(e); break;
        case 'learned': hit(); st.sound('tech'); report(e); break;
        case 'media': {
          hit();
          const r = v.realms.get(e.who);
          if (r) for (let k = 0; k < 2; k++) v.fx.ring(r.base, 12 + k * 6, r.color, 1.3);
          st.sound('message', 0.7);
          report(e);
          await v.wait(0.3);
          break;
        }
        case 'gift': case 'truce': case 'refused': case 'paid': case 'rumour': case 'sick':
          hit();
          this.say(after, e);
          st.sound(({ gift: 'coin', truce: 'treaty', refused: 'deny', paid: 'coin', rumour: 'covert', sick: 'lost' } as Record<typeof e.type, Sfx>)[e.type], 0.8);
          await v.wait(e.type === 'refused' && e.to === my ? 0.5 : 1.8);
          break;
        case 'offer': case 'end': break;
      }
      hit();
    }
    caption.value = null;
    cinema.clearStage(v);
    v.speed = 1;
  }
  /** With the pictures switched off, the news still comes in. */
  private brief(g: Game, e: Event) {
    if (e.type === 'end' || e.type === 'offer') return;
    const t = tell(g, e);
    if (t.tone !== 'plain' || e.type === 'fallen') note(t.text, t.tone, 7000);
  }
}
const vehicleWord = (c: string) => (c.startsWith('rocket') ? 'rocket' : c === 'jet' ? 'fighters' : c === 'bomber' ? 'heavy bomber' : c === 'sub' ? 'submarine' : c === 'carrier' ? 'aircraft carrier' : 'satellite');
