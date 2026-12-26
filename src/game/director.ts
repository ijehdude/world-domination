import * as THREE from 'three';
import type { Sound } from '../audio/api';
import { FACTIONS, type FactionId, type LineKey } from '../content/factions';
import { OPS } from '../content/ops';
import { SEA_NAMES } from '../content/regions';
import { motion, RESOLUTIONS } from '../content/council';
import { TECH } from '../content/techs';
import { BUILDINGS, LAND_UNITS, SEA_UNITS, UNITS, type UnitType } from '../content/units';
import { atWar, NOTICE, regionName, sees } from '../core/rules';
import type { CovertOp, GameEvent, GameState } from '../core/types';
import type { WorldView } from '../render/view';
import { FACTION_COLOR } from '../render/view';
import { settings } from './settings';
import { flash, speech, tale, toast, type Speech } from './store';

const GREY = new THREE.Color(0x9aa3ae);
const FIRE = new THREE.Color(0xffa040);
const any = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!;
const jitter = (d: THREE.Vector3, r: number) => d.clone().add(new THREE.Vector3((Math.random() - 0.5) * r, (Math.random() - 0.5) * r, (Math.random() - 0.5) * r)).normalize();
export const people = (millions: number) => (millions >= 1000 ? `${(millions / 1000).toFixed(2)} billion` : millions >= 10 ? `${Math.round(millions)} million` : `${Math.max(0.1, millions).toFixed(1)} million`);
export const tally = (u: Partial<Record<UnitType, number>>) => (Object.keys(u) as UnitType[]).filter((k) => (u[k] ?? 0) > 0).map((k) => `${u[k]} ${u[k] === 1 ? UNITS[k].name : UNITS[k].plural}`).join(', ') || 'nothing';

const CAUGHT: Record<CovertOp, string> = { infiltrate: 'photographing our filing cabinets', embezzle: 'inside the treasury with a spreadsheet', sabotage: 'carrying a suspiciously heavy toolbox', incite: 'handing out pre-written placards', steal: 'copying research files', frame: 'printing false passports', decapitate: 'following a general home' };
const VICTIM: Record<CovertOp, string> = { infiltrate: 'Somebody is reading our mail', embezzle: 'Money is missing from the treasury', sabotage: 'An explosion at one of our sites. Cause unknown', incite: 'Agitators are drawing crowds. Funding unknown', steal: 'Research files were copied. Culprit unknown', frame: 'Someone is putting words in our mouth', decapitate: 'A senior general has had an accident. Orders are delayed' };

/** Turns what the engine says happened into something worth watching. */
export class Director {
  /** Set to hurry through whatever is on screen. */
  hurry = false;
  /** The game this belongs to has been left. Whatever was playing stops where it is and never resumes. */
  dismissed = false;
  player: FactionId | null = null;
  constructor(readonly view: WorldView, private readonly sound: Sound) {}

  private get rate() { return this.hurry ? 0 : { cinematic: 1, brisk: 0.45, instant: 0 }[settings.value.pace]; }
  private async here() { if (this.dismissed) await new Promise<never>(() => {}); }
  async wait(ms: number) {
    let left = ms * this.rate;
    while (left > 0 && this.rate > 0 && !this.dismissed) { const step = Math.min(60, left); await new Promise((r) => setTimeout(r, step)); left -= step; }
    await this.here();
  }
  private pan(at: THREE.Vector3) { return THREE.MathUtils.clamp(at.clone().project(this.view.rig.cam).x * 0.7, -0.8, 0.8); }
  private color(f: FactionId | null) { return f ? FACTION_COLOR[f] : GREY; }
  private speak(f: FactionId, key: LineKey, mood: Speech['mood'], heading?: string) { speech.value = { faction: f, line: any(FACTIONS[f].lines[key]), mood, ...(heading ? { heading } : {}) }; }

  /**
   * Show a list of events. `acting` is whoever caused them. The caller syncs the map afterwards;
   * events that change the map in the middle of a scene call `sync` themselves.
   */
  async play(events: GameEvent[], s: GameState, acting: FactionId, sync: () => void) {
    for (const e of events) { await this.here(); await this.one(e, s, acting, sync); }
    await this.here();
  }

  /** Should the camera travel to this? */
  private async frame(id: string, mine: boolean, o: { dist?: number; tilt?: number; force?: boolean } = {}): Promise<boolean> {
    const v = this.view;
    if (this.rate === 0) return false;
    const near = v.sees(id) && v.rig.dist < 1.7;
    if (mine || o.force) {
      if ((!near || o.dist) && (settings.value.follow || o.force)) { await v.rig.flyTo({ at: v.latLon(id), dist: o.dist ?? Math.min(v.rig.dist, 0.95), tilt: o.tilt ?? 0 }, 0.9 * Math.max(0.5, this.rate)); await this.here(); return true; }
      return v.sees(id);
    }
    return v.sees(id);
  }

  private async one(e: GameEvent, s: GameState, acting: FactionId, sync: () => void) {
    const me = s.player;
    const v = this.view;
    switch (e.e) {
      case 'battle': {
        const mine = e.by === me || e.on === me;
        const show = await this.frame(e.region, mine);
        if (show) await this.battle(e, mine);
        if (mine) {
          const attack = e.by === me;
          const lost = tally(attack ? e.report.lostA : e.report.lostD);
          const cost = tally(attack ? e.report.lostD : e.report.lostA);
          if (attack && !e.report.win) { flash(e.report.retreated ? 'Attack called off' : 'Attack broken', `${regionName(e.region)} holds. You lost ${lost}. They lost ${cost}.`, 'attack', 'bad', 3600); this.sound.play('lost'); }
          else if (!attack && !e.report.win) { flash(`${regionName(e.region)} holds`, `${FACTIONS[e.by].short} thrown back. You lost ${lost}. They lost ${cost}.`, 'shield', 'good', 3200); this.sound.play('confirm'); }
        }
        break;
      }
      case 'capture': {
        const at = v.dir(e.region);
        sync();
        const show = v.sees(e.region) && this.rate > 0;
        if (show) { v.fx.burst(at, 0.016, this.color(e.by).clone()); v.globe.shock(at, 0.32, 0.13, 1.1); }
        if (e.by === me) { this.sound.play('capture', { pan: this.pan(at) }); flash(regionName(e.region), e.loot ? `Taken. ${e.loot} funds found in the treasury.` : 'Taken.', 'flag', 'good', 2600); }
        else if (e.from === me) { this.sound.play('lost'); flash(`${regionName(e.region)} has fallen`, `${FACTIONS[e.by].short} holds it now.`, 'flag', 'bad', 3600); }
        else if (show) this.sound.play('capture', { gain: 0.3, pan: this.pan(at) });
        if (show) await this.wait(e.by === me ? 420 : e.from === me ? 900 : 160);
        break;
      }
      case 'move': {
        if (e.by !== me && !(sees(s, me, e.to) && v.sees(e.to))) break;
        await this.march(e.by, e.from, e.to, LAND_UNITS.filter((u) => (e.units[u] ?? 0) > 0), e.by === me ? 1 : 0.7);
        break;
      }
      case 'sail': {
        if (e.by !== me && !v.sees(e.to)) break;
        this.sound.play('sail', { gain: e.by === me ? 0.8 : 0.25, pan: this.pan(v.dir(e.to)) });
        await this.march(e.by, e.from, e.to, SEA_UNITS.filter((u) => (e.ships[u] ?? 0) > 0), 1, 0);
        break;
      }
      case 'recruit':
        if (e.by === me) { sync(); this.sound.play('recruit'); v.fx.burst(v.dir(e.sea ?? e.region), 0.009, this.color(me).clone()); }
        break;
      case 'build':
        if (e.by === me) { sync(); this.sound.play('build'); v.fx.burst(v.dir(e.region), 0.012, new THREE.Color(0xf0b840)); toast(`${BUILDINGS[e.building].name} built in ${regionName(e.region)}`, e.building, 'good', e.region); }
        break;
      case 'airstrike': {
        const mine = e.by === me || s.regions[e.region]!.owner === me;
        if (await this.frame(e.region, mine)) await this.bombing(e);
        sync();
        if (e.by === me) toast(`Air strike on ${regionName(e.region)}: ${e.killed} destroyed${e.wrecked ? `, ${BUILDINGS[e.wrecked].name} wrecked` : ''}${e.lost ? `. ${e.lost} of ours lost` : ''}`, 'air', e.killed || e.wrecked ? 'good' : 'neutral', e.region);
        else if (s.regions[e.region]!.owner === me) toast(`${FACTIONS[e.by].short} bombed ${regionName(e.region)}: ${e.killed} lost${e.wrecked ? `, ${BUILDINGS[e.wrecked].name} wrecked` : ''}`, 'air', 'bad', e.region);
        break;
      }
      case 'naval': {
        const mine = e.by === me || e.on === me;
        if (await this.frame(e.sea, mine)) await this.broadside(e);
        sync();
        if (mine) {
          const won = (e.by === me) === e.report.win;
          const lost = tally(e.by === me ? e.report.lostA : e.report.lostD);
          const cost = tally(e.by === me ? e.report.lostD : e.report.lostA);
          flash(won ? 'Victory at sea' : 'Defeat at sea', `${SEA_NAMES[e.sea]}. You lost ${lost}. They lost ${cost}.`, 'warship', won ? 'good' : 'bad', 3400);
          this.sound.play(won ? 'capture' : 'lost');
        }
        break;
      }
      case 'annex': {
        const at = v.dir(e.region);
        sync();
        if (e.by === me) { this.sound.play('annex'); v.fx.burst(at, 0.018, this.color(me).clone()); flash(`${regionName(e.region)} joins you`, 'They were very moved by the brochure.', 'handshake', 'good', 2800); await this.wait(400); }
        else if (v.sees(e.region)) { v.fx.burst(at, 0.012, this.color(e.by).clone()); await this.wait(120); }
        break;
      }
      case 'tech':
        if (e.by === me) { this.sound.play('tech'); flash(TECH[e.tech]!.name, TECH[e.tech]!.effect, 'science', 'good', 4200); }
        break;
      case 'arm':
        if (e.by === me) this.sound.play('build');
        break;
      case 'launch': {
        const mine = e.strike.by === me;
        const at = s.regions[e.strike.target]!.owner === me;
        const slow = e.strike.type !== 'cruise'; // cruise missiles land at once; the rest give everybody a turn to think about it
        sync();
        const from = e.strike.from.region ?? e.strike.from.sea!;
        if (mine || at) { if (this.rate) await this.frame(from, true, { dist: 0.85, force: true }); }
        if (v.sees(from) && this.rate) await this.liftoff(from, e.strike.target);
        if (at) { this.sound.play('siren'); flash('Incoming missile', `${FACTIONS[e.strike.by].short} has launched at ${regionName(e.strike.target)}.${slow ? ' It lands at the start of their next turn.' : ''}`, 'nuke', 'alert', 5200); this.speak(e.strike.by, 'nuke', 'angry'); await this.wait(900); }
        else if (mine) flash('Missile away', `${regionName(e.strike.target)}.${slow ? ' It lands at the start of your next turn.' : ''}`, 'nuke', 'war', 3400);
        else toast(`${FACTIONS[e.strike.by].short} launched a missile at ${regionName(e.strike.target)}`, 'nuke', 'alert', e.strike.target);
        break;
      }
      case 'impact': await this.impact(e, s, sync); break;
      case 'satellite': {
        const from = Object.values(s.regions).find((r) => r.owner === e.by && r.buildings.spaceport)?.id;
        if (e.by === me) { this.sound.play('launch'); if (from && (await this.frame(from, true, { dist: 0.8 }))) await this.liftoff(from, null); flash({ recon: 'Recon satellite in orbit', aegis: 'Aegis shield in orbit', lance: 'Orbital Lance in position' }[e.kind], { recon: 'You can see every army on Earth.', aegis: 'It will knock down some of what comes over.', lance: 'It has one button.' }[e.kind], 'satellite', 'good'); }
        else toast(`${FACTIONS[e.by].short} put ${{ recon: 'a recon satellite', aegis: 'a missile shield', lance: 'an Orbital Lance' }[e.kind]} in orbit`, 'satellite', e.kind === 'lance' ? 'alert' : 'neutral');
        sync();
        break;
      }
      case 'lance': {
        const at = v.dir(e.target);
        const mine = e.by === me || s.regions[e.target]!.owner === me;
        if (await this.frame(e.target, true, { dist: 0.62, tilt: 8, force: mine })) {
          v.fx.beam(at, this.color(e.by).clone());
          this.sound.play('lance');
          await this.wait(260);
          v.whiteout(0.35);
          v.rig.shake(0.8);
          v.fx.explosion(at, 0.026);
          v.globe.shock(at, 0.7, 0.2, 1.8);
          for (let i = 0; i < 5; i++) v.fx.explosion(jitter(at, 0.05), 0.011, 0.2 + i * 0.12);
          v.globe.scorch(...v.latLon(e.target), 190, 0.8);
          sync();
          await this.wait(1500);
        }
        if (s.regions[e.target]!.owner === me) flash('Struck from orbit', `${FACTIONS[e.by].short} fired its Orbital Lance at ${regionName(e.target)}.`, 'lance', 'bad', 4200);
        break;
      }
      case 'olympus':
        if (e.by === me) { this.sound.play(e.started ? 'build' : 'launch'); flash(e.started ? `OLYMPUS: stage ${e.stage} begun` : `OLYMPUS: stage ${e.stage} complete`, e.started ? 'Four turns to completion.' : e.stage >= 3 ? 'Five turns until it fires. Hold the capital of the sky.' : 'Fund the next stage when ready.', 'spaceport', 'good', 4000); }
        else if (!e.started) { this.sound.play('defcon'); flash(`${FACTIONS[e.by].short} completed OLYMPUS stage ${e.stage}`, e.stage >= 3 ? 'In five turns it fires, and nobody else wins. Take or destroy the Spaceport.' : 'Three stages, and the planet is theirs.', 'spaceport', 'alert', 5600); }
        break;
      case 'covert':
        if (e.by === me) { this.sound.play(e.ok ? 'covert' : 'deny'); flash(e.ok ? `${OPS[e.op].name}: success` : `${OPS[e.op].name}: failed`, `${e.detail}${e.caught ? ` ${FACTIONS[e.on].short} knows it was you.` : ''}`, 'agent', e.ok ? 'good' : 'bad', 4600); }
        else if (e.on === me && (e.caught || (e.ok && e.op !== 'infiltrate'))) { this.sound.play('covert'); toast(e.caught ? `Caught ${FACTIONS[e.by].adjective} agents ${CAUGHT[e.op]}${e.ok ? ', too late' : ''}` : VICTIM[e.op], 'agent', e.caught && !e.ok ? 'good' : 'bad', e.region); }
        break;
      case 'war': {
        if (e.on === me) { this.sound.play(e.betrayal ? 'betray' : 'war'); flash(e.betrayal ? 'Betrayed' : 'War', `${FACTIONS[e.by].name} has declared war on you.`, 'attack', 'war', 4600); this.speak(e.by, e.betrayal ? 'betray' : 'war', 'angry', e.betrayal ? 'The treaty is void' : 'Declaration of war'); await this.wait(1100); }
        else if (e.by === me) { this.sound.play('war'); flash('War', `You are at war with ${FACTIONS[e.on].name}.`, 'attack', 'war', 3600); this.speak(e.on, 'war_on_me', 'angry'); }
        else toast(`${FACTIONS[e.by].short} declared war on ${FACTIONS[e.on].short}`, 'attack', 'war');
        break;
      }
      case 'peace': {
        sync();
        const other = e.a === me ? e.b : e.b === me ? e.a : null;
        if (other) { this.sound.play('treaty'); const got = e.ceded.filter((id) => s.regions[id]!.owner === me); flash('Peace', `The war with ${FACTIONS[other].short} is over.${got.length ? ` You receive ${got.map(regionName).join(', ')}.` : e.ceded.length ? ` You give up ${e.ceded.map(regionName).join(', ')}.` : ''}`, 'dove', 'good', 4200); }
        else toast(`${FACTIONS[e.a].short} and ${FACTIONS[e.b].short} made peace`, 'dove', 'neutral');
        break;
      }
      case 'pact': {
        const other = e.a === me ? e.b : e.b === me ? e.a : null;
        const what = { trade: 'Trade pact', nap: 'Non-aggression pact', alliance: 'Alliance' }[e.kind];
        if (other) { this.sound.play('treaty'); flash(what, `Signed with ${FACTIONS[other].name}.`, e.kind === 'trade' ? 'trade' : 'handshake', 'good'); if (acting === me) this.speak(other, 'accept', 'pleased'); }
        else if (e.kind === 'alliance') toast(`${FACTIONS[e.a].short} and ${FACTIONS[e.b].short} are now allies`, 'handshake', 'alert');
        break;
      }
      case 'broken': {
        const what = { trade: 'trade pact', nap: 'non-aggression pact', alliance: 'alliance' }[e.kind];
        if (e.on === me) { this.sound.play('betray'); flash(e.call ? 'They did not come' : 'Treaty broken', e.call ? `${FACTIONS[e.by].short} would not join your war. Your alliance is over.` : `${FACTIONS[e.by].short} ended your ${what}.`, 'warning', 'bad', 4000); }
        else if (e.by === me && e.call) { this.sound.play('betray'); flash('Alliance over', `${FACTIONS[e.on].short} called, and you did not come.`, 'warning', 'bad', 4000); }
        else if (e.by === me) { this.sound.play('close'); toast(e.kind === 'trade' ? `Trade with ${FACTIONS[e.on].short} has stopped` : `The ${what} with ${FACTIONS[e.on].short} runs out in ${NOTICE} turns`, 'warning', 'neutral'); }
        break;
      }
      case 'gift':
        if (e.by === me) { this.sound.play('coin'); this.speak(e.to, 'thanks', 'pleased'); } else if (e.to === me) { this.sound.play('coin'); toast(`${FACTIONS[e.by].short} sent you ${e.amount} funds`, 'gift', 'good'); }
        break;
      case 'denounce':
        if (e.on === me) { this.sound.play('message'); toast(`${FACTIONS[e.by].short} denounced you before the world`, 'news', 'bad'); } else if (e.by === me) { this.sound.play('message'); this.speak(e.on, 'greet_bad', 'angry'); }
        break;
      case 'demand':
        if (e.by === me) { if (e.paid) { this.sound.play('coin'); flash('They paid', `${FACTIONS[e.on].short} sends ${e.amount} funds and its regards.`, 'funds', 'good'); } else this.speak(e.on, 'refuse', 'angry'); }
        break;
      case 'refused':
        if (e.by === me) break;
        if (e.to === me) { this.sound.play('deny'); this.speak(e.by, 'refuse', atWar(s, me, e.by) ? 'angry' : 'calm'); }
        break;
      case 'proposal':
        break; // waits in the inbox as a card
      case 'revolt': {
        const mine = e.from === me;
        if (mine) { await this.frame(e.region, true); this.sound.play('revolt'); }
        if (v.sees(e.region) && this.rate) for (let i = 0; i < 6; i++) { const d = jitter(v.dir(e.region), 0.04); v.fx.fire(d, 0.01); v.fx.smoke(d, 0.012, 0.8); }
        sync();
        if (mine) flash(e.won ? `${regionName(e.region)} revolts` : 'Uprising crushed', e.won ? 'The garrison was not enough. The region is independent.' : `${regionName(e.region)} remains yours, resentfully.`, 'flame', e.won ? 'bad' : 'neutral', 4200);
        break;
      }
      case 'capital':
        if (e.by === me) { this.sound.play('victory', { gain: 0.5 }); flash(`${regionName(e.region)} has fallen`, `You hold the capital of ${FACTIONS[e.of].name}.`, 'crown', 'good', 4600); if (s.factions[e.of]!.alive) this.speak(e.of, 'losing', 'afraid'); }
        else if (e.of === me) { this.sound.play('lost'); flash('Your capital has fallen', e.moved ? `The government has fled to ${regionName(e.moved)}.` : 'There is nowhere left to flee to.', 'crown', 'bad', 5200); }
        else toast(`${FACTIONS[e.by].short} took the capital of ${FACTIONS[e.of].short}`, 'crown', 'alert', e.region);
        break;
      case 'eliminated':
        if (e.faction !== me) { this.sound.play('gavel'); flash(`${FACTIONS[e.faction].name} is no more`, e.by === me ? 'Your doing. History will be kind; you own it.' : e.by ? `Finished by ${FACTIONS[e.by].short}.` : 'It simply ran out of country.', 'skull', e.by === me ? 'good' : 'alert', 5200); this.speak(e.faction, 'defeat', 'afraid', 'Last transmission'); await this.wait(900); }
        break;
      case 'defcon': {
        const worse = e.to < e.from;
        v.setDanger(e.to <= 1 ? 1 : e.to === 2 ? 0.6 : e.to === 3 ? 0.18 : 0);
        if (worse) { this.sound.play('defcon'); flash(`DEFCON ${e.to}`, e.to === 2 ? 'Nuclear weapons are unlocked. For everyone.' : e.to === 1 ? 'Fingers are on buttons.' : e.to === 3 ? 'Contagion weapons are unlocked.' : 'Cruise missiles are unlocked.', 'warning', 'alert', 4200); await this.wait(500); }
        break;
      }
      case 'session': this.sound.play('gavel'); break;
      case 'council': {
        const R = RESOLUTIONS[e.resolution]!;
        this.sound.play('gavel');
        flash(`${R.name} ${e.passed ? 'passed' : 'failed'}`, `${e.yes} votes for, ${e.no} against.${e.passed ? ` ${motion(e.resolution, e.target, me).effect}.` : ''}`, 'gavel', e.passed ? 'alert' : 'neutral', 4600);
        break;
      }
      case 'story': this.sound.play('story'); break;
      case 'outcome': tale.value = { id: e.id, choice: e.label, text: e.text }; break;
      case 'warning': {
        if (e.by === me) { flash({ conquest: 'The world is nearly yours', hegemony: 'You control half the world\u2019s resources', olympus: 'OLYMPUS is charging' }[e.kind], e.kind === 'conquest' ? `${e.left} more region${e.left === 1 ? '' : 's'}.` : `Hold for ${e.left} more turn${e.left === 1 ? '' : 's'}.`, 'crown', 'good', 4200); break; }
        this.sound.play('defcon');
        flash(`${FACTIONS[e.by].short} is about to win`, { conquest: `${e.left} more region${e.left === 1 ? '' : 's'} and the world is theirs.`, hegemony: `It holds half the world\u2019s oil and rares. ${e.left} turn${e.left === 1 ? '' : 's'} left to break it.`, olympus: `OLYMPUS fires in ${e.left} turn${e.left === 1 ? '' : 's'}. Take or destroy its Spaceport.` }[e.kind], 'warning', 'alert', 5200);
        break;
      }
      case 'turn': case 'over': break;
      case 'note': toast(e.text, 'news', e.tone, e.at); break;
    }
  }

  // ---- scenes ------------------------------------------------------------------------------------
  private async battle(e: Extract<GameEvent, { e: 'battle' }>, mine: boolean) {
    const v = this.view;
    const at = v.dir(e.region);
    const R = Math.min(0.03, (v.distFor(e.region) - 0.16) * 0.09);
    const secs = (mine ? 1.25 : 0.7) * Math.max(0.4, this.rate);
    const n = mine ? 26 : 12;
    const A = this.color(e.by);
    const D = this.color(e.on);
    const from = e.from.map((id) => v.dir(id));
    this.sound.play('battle', { gain: mine ? 1 : 0.45, pan: this.pan(at) });
    for (let i = 0; i < n; i++) {
      const t = (i / n) * secs;
      const src = any(from);
      const hit = jitter(at, R * 2.2);
      v.fx.tracer(jitter(src, 0.022), hit, A, 0.32, t, 0.006 + Math.random() * 0.014);
      v.fx.explosion(hit, 0.0035 + Math.random() * 0.0045, t + 0.3);
      if (i % 2) v.fx.tracer(jitter(at, R * 1.6), jitter(src.clone().lerp(at, 0.45).normalize(), 0.018), D, 0.28, t + 0.12, 0.008);
    }
    if (mine) v.rig.shake(0.16);
    await this.wait((mine ? 1250 : 700) * 1);
    if (e.report.win) {
      const kinds = (Object.keys(e.report.attackers) as UnitType[]).filter((u) => LAND_UNITS.includes(u as never) && u !== 'air').slice(0, 3);
      const go = from.slice(0, 3).flatMap((f, i) => kinds.slice(0, 2).map((k, j) => v.figures.travel({ kind: k, color: A, from: f, to: at, size: 0.0095, dur: 0.6 * Math.max(0.4, this.rate), delay: (i + j) * 0.07 })));
      await Promise.race([Promise.all(go), this.wait(760)]);
      await this.here();
    }
  }

  private async march(by: FactionId, from: string, to: string, kinds: UnitType[], pace: number, hop = 0) {
    const v = this.view;
    if (this.rate === 0 || !kinds.length) return;
    if (by === this.player && !v.sees(to)) { await v.focus(to, { seconds: 0.7 }); await this.here(); }
    const a = v.dir(from);
    const b = v.dir(to);
    const dur = Math.min(1.1, 0.45 + a.angleTo(b) * 1.1) * pace * Math.max(0.4, this.rate);
    if (LAND_UNITS.includes(kinds[0] as never)) this.sound.play('march', { gain: 0.6, pan: this.pan(b) });
    await Promise.race([Promise.all(kinds.map((k, i) => v.figures.travel({ kind: k === 'air' ? 'jet' : k, color: this.color(by), from: a, to: b, size: 0.01, dur, hop: k === 'air' ? 0.02 : hop, delay: i * 0.08 }))), this.wait(1600)]);
  }

  private async bombing(e: Extract<GameEvent, { e: 'airstrike' }>) {
    const v = this.view;
    const src = v.dir(e.from.region ?? e.from.sea!);
    const at = v.dir(e.region);
    const beyond = at.clone().multiplyScalar(1.35).addScaledVector(src, -0.35).normalize();
    this.sound.play('jet', { pan: this.pan(at) });
    const flights = Math.min(5, Math.max(2, e.sent));
    const T = 1.15 * Math.max(0.4, this.rate);
    for (let i = 0; i < flights; i++) {
      const shot = i < e.lost;
      const path = jitter(beyond, 0.02);
      void v.figures.travel({ kind: 'jet', color: this.color(e.by), from: jitter(src, 0.012), to: shot ? jitter(at, 0.02) : path, size: 0.0085, dur: T * (shot ? 0.8 : 1), hop: 0.022, delay: i * 0.09 }).then(() => { if (shot && this.rate) v.fx.explosion(jitter(at, 0.015), 0.006); });
      if (e.sent) v.fx.tracer(jitter(at, 0.012), jitter(at.clone().lerp(src, 0.2).normalize(), 0.03), FIRE, 0.3, T * 0.45 + i * 0.1, 0.02);
    }
    await this.wait(720);
    this.sound.play('boom', { pan: this.pan(at) });
    for (let i = 0; i < 4 + flights * 2; i++) v.fx.explosion(jitter(at, 0.03), 0.005 + Math.random() * 0.005, i * 0.06);
    v.rig.shake(0.14);
    await this.wait(720);
  }

  private async broadside(e: Extract<GameEvent, { e: 'naval' }>) {
    const v = this.view;
    const at = v.dir(e.sea);
    this.sound.play('naval', { pan: this.pan(at) });
    const a = jitter(at, 0.001).addScaledVector(new THREE.Vector3(0, 0.02, 0), 1).normalize();
    const b = jitter(at, 0.001).addScaledVector(new THREE.Vector3(0, -0.02, 0), 1).normalize();
    for (let i = 0; i < 18; i++) {
      const out = i % 2 === 0;
      const hit = jitter(out ? b : a, 0.016);
      const t = i * 0.06;
      v.fx.tracer(jitter(out ? a : b, 0.01), hit, this.color(out ? e.by : e.on), 0.34, t, 0.012);
      if (i % 3) v.fx.splash(hit, 0.006, t + 0.32); else v.fx.explosion(hit, 0.006, t + 0.32);
    }
    await this.wait(1500);
  }

  /** A launch climbing away. With no target it goes to orbit. */
  private async liftoff(from: string, target: string | null) {
    const v = this.view;
    const a = v.dir(from);
    const b = target ? v.dir(target) : jitter(a, 0.16);
    this.sound.play('launch', { pan: this.pan(a) });
    v.rig.shake(0.2);
    for (let i = 0; i < 10; i++) v.fx.smoke(jitter(a, 0.006), 0.014, 0.1);
    v.fx.explosion(a, 0.006);
    const color = new THREE.Color(0xffb060);
    v.fx.arcs.fire({ from: a, to: b, hop: target ? 0.2 + a.angleTo(b) * 0.1 : 0.5, width: 0.0022, color: color.multiplyScalar(2), dur: 2.4, tail: 0.5, linger: 0.4 });
    void v.figures.travel({ kind: 'missile', color: GREY, from: a, to: b, size: 0.008, dur: 2.4, hop: target ? 0.2 + a.angleTo(b) * 0.1 : 0.5, tumble: true });
    await this.wait(1300);
  }

  private async impact(e: Extract<GameEvent, { e: 'impact' }>, s: GameState, sync: () => void) {
    const v = this.view;
    const me = s.player;
    const k = e.strike;
    const at = v.dir(e.region);
    const mine = s.regions[e.region]!.owner === me || k.by === me;
    const big = k.type === 'nuke' || k.type === 'thermo';
    const from = v.dir(k.from.region ?? k.from.sea ?? e.region);
    // A mushroom cloud is a world event. Everybody watches.
    const staged = await this.frame(e.region, mine, { dist: big ? 0.6 : 0.75, tilt: big ? 10 : 0, force: mine || (big && settings.value.follow) });
    if (staged) {
      const hop = 0.16 + from.angleTo(at) * 0.09;
      v.fx.arcs.fire({ from, to: at, hop, width: 0.002, color: new THREE.Color(3, 1.6, 0.8), dur: 1.25, tail: 0.35, linger: 0.25 });
      void v.figures.travel({ kind: 'missile', color: GREY, from, to: at, size: 0.008, dur: 1.25, hop, tumble: true });
      if (big) this.sound.duck(9, 0.12);
      await this.wait(e.intercepted ? 900 : 1230);
      if (e.intercepted) {
        this.sound.play('intercept');
        for (let i = 0; i < 6; i++) v.fx.tracer(jitter(at, 0.02), jitter(at.clone().lerp(from, 0.12).normalize(), 0.02), new THREE.Color(0x8fe0ff), 0.25, i * 0.05, 0.05);
        v.fx.explosion(at.clone().lerp(from, 0.08).normalize(), 0.012, 0.25);
        await this.wait(500);
      } else if (big) {
        const size = k.type === 'thermo' ? 0.2 : 0.15;
        v.whiteout(settings.value.calm ? 0.45 : 1.15);
        v.rig.shake(1.4);
        this.sound.play('nuke');
        v.globe.shock(at, 1, k.type === 'thermo' ? 0.62 : 0.42, 4.2);
        v.globe.scorch(...v.latLon(e.region), k.type === 'thermo' ? 620 : 380, 0.95);
        v.fx.mushroom(at, size, 11);
        sync();
      } else if (k.type === 'plague') {
        this.sound.play('boom', { gain: 0.6 });
        for (let i = 0; i < 26; i++) v.fx.haze(at, 0.045, new THREE.Color(0.4, 0.8, 0.12));
        sync();
      } else {
        this.sound.play('boom');
        v.rig.shake(0.3);
        v.fx.explosion(at, 0.016);
        for (let i = 0; i < 5; i++) v.fx.explosion(jitter(at, 0.03), 0.007, 0.1 + i * 0.09);
        sync();
      }
    }
    const who = k.by === me ? 'You' : FACTIONS[k.by].short;
    if (e.intercepted) flash('Intercepted', `The missile aimed at ${regionName(e.region)} was shot down.`, 'shield', k.by === me ? 'bad' : 'good', 3600);
    else if (big) flash(regionName(e.region), `${people(e.dead)} dead. ${who === 'You' ? 'By your order.' : `By order of ${FACTIONS[k.by].leader}.`}`, 'nuke', 'alert', 6200);
    else if (mine) flash(regionName(e.region), k.type === 'plague' ? 'Something is spreading.' : 'Struck by a cruise missile.', k.type, s.regions[e.region]!.owner === me ? 'bad' : 'war', 3400);
    if (staged) await this.wait(big && !e.intercepted ? 5200 : 700);
    if (staged && big && !e.intercepted) await v.rig.flyTo({ at: v.latLon(e.region), dist: 0.95 }, 1.2 * Math.max(0.3, this.rate));
    await this.here();
    if (big && !e.intercepted && k.by === me) { const o = s.regions[e.region]!.owner; if (o && o !== me && s.factions[o]!.alive) this.speak(o, 'nuked', 'afraid'); }
  }
}
