import { remember } from '../core/diplomacy';
import { fac, key, regionsOf } from '../core/rules';
import { snapshot } from '../core/setup';
import type { Difficulty, FactionId, GameOptions, GameState } from '../core/types';
import { LINKS } from '../core/map';
import { FACTIONS } from './factions';
import { REGION } from './regions';

export interface Scenario {
  id: string;
  name: string;
  /** One line for the card, a paragraph for the briefing. */
  hook: string;
  text: string;
  /** What winning looks like, in plain words. */
  goal: string;
  rules: string[];
  difficulty: Difficulty;
  /** Who may be played. */
  sides: FactionId[];
  powers?: FactionId[];
  options: Partial<GameOptions>;
  /** Where the camera looks while the briefing is open. */
  at: [number, number];
  prepare(s: GameState): void;
}
const ALL = Object.keys(FACTIONS) as FactionId[];

const give = (s: GameState, f: FactionId, ids: string[], infantry = 4, armor = 1) => {
  for (const id of ids) {
    const r = s.regions[id]!;
    r.owner = f;
    r.home = f;
    r.lean = null;
    r.army = { infantry, armor, air: 0, titan: 0 };
  }
};
const pairs = (s: GameState): [FactionId, FactionId][] => s.order.flatMap((a, i) => s.order.slice(i + 1).map((b): [FactionId, FactionId] => [a, b]));
const war = (s: GameState, a: FactionId, b: FactionId) => { s.pacts[key(a, b)] = { war: 1, trade: false, nap: 0, ally: false, truce: 0 }; };
const bond = (s: GameState, a: FactionId, b: FactionId) => { s.pacts[key(a, b)] = { war: 0, trade: true, nap: 0, ally: true, truce: 0 }; };
/** The opening position is the first frame of the replay. */
const settle = (s: GameState) => { s.history = []; snapshot(s); };

const BLOCS: [FactionId[], FactionId[]] = [['atlantic', 'concord', 'accord', 'league'], ['directorate', 'mandate', 'front', 'syndicate']];

export const SCENARIOS: Scenario[] = [
  {
    id: 'long_peace', name: 'The Long Peace', at: [46, 14], difficulty: 'officer', sides: ALL,
    hook: 'No warheads, no grudges, four years.',
    text: 'The Geneva Protocols have held for a decade. Every silo has been filled in and turned into a car park. Everybody has signed everything with everybody, and the only thing anyone still wants is all of it.',
    goal: 'Have the highest score when the Protocols expire on turn 48.',
    rules: ['Nuclear and biological weapons are banned', 'Every power starts with a non-aggression pact and goodwill', 'You begin with more influence'],
    options: { nukes: false, maxTurns: 48, scenario: 'long_peace' },
    prepare(s) {
      for (const [a, b] of pairs(s)) { s.pacts[key(a, b)]!.nap = 10; remember(s, a, b, 'geneva', 'The Geneva Protocols', 14, 40); remember(s, b, a, 'geneva', 'The Geneva Protocols', 14, 40); }
      for (const f of s.order) fac(s, f).influence += 14;
      s.tension = 0;
      settle(s);
    },
  },
  {
    id: 'powder_keg', name: 'Powder Keg', at: [44, 24], difficulty: 'officer', sides: ALL,
    hook: 'Two alliances, one dead archduke.',
    text: 'It was a very small assassination, of a very minor archduke, who was mostly known for his ducks. Within six hours two alliances had mobilised on a timetable nobody could find the page to cancel.',
    goal: 'Win by any means. Your allies would like the same thing, so watch them.',
    rules: ['Atlantic, Concord, Accord and League against Directorate, Mandate, Front and Meridian', 'The war has already begun, and DEFCON stands at 3', 'Everyone has mobilised extra troops'],
    options: { scenario: 'powder_keg' },
    prepare(s) {
      for (const [a, b] of pairs(s)) if (BLOCS[0].includes(a) === BLOCS[0].includes(b)) bond(s, a, b); else war(s, a, b);
      for (const f of s.order) { for (const id of regionsOf(s, f)) { s.regions[id]!.army.infantry += 2; s.regions[id]!.army.armor += 1; } fac(s, f).funds += 60; fac(s, f).techs.push('combined_arms'); fac(s, f).lastWar = 1; }
      s.tension = 46;
      settle(s);
    },
  },
  {
    id: 'last_winter', name: 'The Last Winter', at: [52, 40], difficulty: 'officer', sides: ALL,
    hook: 'The war is over. Everybody lost. Begin.',
    text: 'Eleven cities are gone, the wheat will not grow, and the sky is the colour of a filing cabinet. One more bad decision and the snow never stops. Naturally, there are still several warheads left over.',
    goal: 'Have the highest score on turn 36, on a planet that still exists. At 100% winter, nobody wins.',
    rules: ['Nuclear winter begins at 62%', 'Every power has two warheads left and the means to use them', 'Many regions are ruined or irradiated'],
    options: { maxTurns: 36, scenario: 'last_winter' },
    prepare(s) {
      const hit = ['great_lakes', 'pacific_coast', 'british_isles', 'vistula', 'dnieper', 'urals', 'yangtze', 'japan', 'ganges', 'mesopotamia', 'sao_paulo'];
      for (const id of hit) { const r = s.regions[id]!; r.ruin = 70; r.radiation = 3; r.dead = 14; r.unrest = r.owner ? 30 : 0; r.army.infantry = Math.max(1, r.army.infantry - 2); r.army.armor = 0; }
      for (const f of s.order) { const F = fac(s, f); F.techs.push('rocketry', 'fission'); F.arsenal.nuke = 2; s.regions[F.capital]!.buildings.silo = 1; F.influence += 8; }
      s.winter = 62;
      s.tension = 58;
      settle(s);
    },
  },
  {
    id: 'cold_war', name: 'Cold War II', at: [62, -20], difficulty: 'general', sides: ['atlantic', 'directorate'], powers: ['atlantic', 'directorate'],
    hook: 'Two superpowers and a very short telephone cord.',
    text: 'The other six gave up, merged, or went into tourism. What remains is Augusta Sterling, Irina Volkonskaya, four thousand miles of ice, and a red telephone that each of them believes the other one is supposed to answer.',
    goal: 'Hold 60% of the world, finish OLYMPUS, or be the last one standing.',
    rules: ['Only two powers. The rest of the world is for sale, or for taking', 'Both sides have an empire, a silo and a submarine', 'Conquest needs 53 regions'],
    options: { conquest: 0.6, scenario: 'cold_war' },
    prepare(s) {
      give(s, 'atlantic', ['laurentia', 'western_canada', 'pacific_coast', 'rockies', 'gulf_coast', 'british_isles', 'france', 'rhineland', 'japan', 'new_south_wales']);
      give(s, 'directorate', ['central_siberia', 'yakutia', 'amur', 'kazakhstan', 'dnieper', 'vistula', 'baltica', 'balkans', 'north_china', 'caribbean']);
      for (const f of s.order) { const F = fac(s, f); F.techs.push('combined_arms', 'rocketry', 'fission', 'automation', 'tradecraft'); F.arsenal.nuke = 1; F.arsenal.cruise = 1; F.funds += 120; F.rares += 8; s.regions[F.capital]!.buildings.silo = 1; s.regions[F.capital]!.army.armor += 2; F.agents = 2; }
      const dock = (sea: string, f: FactionId) => { (s.seas[sea]!.fleets[f] ??= { ships: { warship: 0, submarine: 0, carrier: 0 }, spent: { warship: 0, submarine: 0, carrier: 0 } }).ships.submarine += 1; };
      dock('north_atlantic', 'atlantic');
      dock('barents_sea', 'directorate');
      remember(s, 'atlantic', 'directorate', 'coldwar', 'The entire twentieth century', -40, 80);
      remember(s, 'directorate', 'atlantic', 'coldwar', 'The entire twentieth century', -40, 80);
      s.tension = 52;
      settle(s);
    },
  },
  {
    id: 'takeover', name: 'Hostile Takeover', at: [2, 114], difficulty: 'officer', sides: ['syndicate'],
    hook: 'Why conquer the world when you can afford it?',
    text: 'Meridian\u2019s board has reviewed the planet and found it undervalued. You have a war chest, a small navy, an army that is mostly receptionists, and three years to complete the acquisition before the shareholders ask questions.',
    goal: 'Hold 15 regions before turn 36 ends. Annexing counts. Annexing is the point.',
    rules: ['Start with 1,400 funds and 40 influence', 'You may annex two regions a turn', 'Your army is small and your rivals know it', 'If time runs out, you lose'],
    options: { conquest: 0.17, maxTurns: 36, scenario: 'takeover' },
    prepare(s) {
      const F = fac(s, 'syndicate');
      F.funds = 1400;
      F.influence = 40;
      F.techs.push('tradecraft');
      F.agents = 2;
      for (const id of regionsOf(s, 'syndicate')) s.regions[id]!.army = { infantry: 2, armor: 0, air: 0, titan: 0 };
      s.flags.spree = 1;
      s.flags.deadline = 1;
      settle(s);
    },
  },
  {
    id: 'one_against_all', name: 'One Against All', at: [20, 0], difficulty: 'officer', sides: ALL,
    hook: 'Seven signatures on one declaration.',
    text: 'They could not agree on a font, a flag or a lunch order. They agreed on you. Seven powers have signed a single declaration of war, and it is a surprisingly well-written document.',
    goal: 'Still exist when turn 20 ends. If you somehow conquer the world first, that also counts.',
    rules: ['All seven rivals are allied, and at war with you', 'Nobody will discuss peace', 'You begin dug in: three buffer states, fortresses, a large army and a full treasury', 'Your troops defend 50% harder. They have nowhere left to go'],
    options: { maxTurns: 20, scenario: 'one_against_all' },
    prepare(s) {
      const me = s.player;
      for (const [a, b] of pairs(s)) if (a === me || b === me) war(s, a, b); else bond(s, a, b);
      const F = fac(s, me);
      F.funds += 500;
      F.oil += 60;
      F.rares += 10;
      F.techs.push('combined_arms', 'general_staff', 'automation');
      // Three neighbours take your side, mostly because of where they live.
      for (let i = 0; i < 3; i++) {
        const next = regionsOf(s, me).flatMap((id) => LINKS[id]!.map((l) => l.to)).filter((id) => !s.regions[id]!.owner);
        if (next.length) give(s, me, [next.reduce((a, x) => (REGION[x]!.industry > REGION[a]!.industry ? x : a))], 6, 2);
      }
      for (const id of regionsOf(s, me)) { const r = s.regions[id]!; r.army.infantry += 9; r.army.armor += 3; r.buildings.fort = id === F.capital ? 3 : 2; }
      s.flags.siege = 1;
      s.flags.survive = 1;
      s.flags.total = 1;
      s.tension = 34;
      settle(s);
    },
  },
];
export const SCENARIO: Record<string, Scenario> = Object.fromEntries(SCENARIOS.map((x) => [x.id, x]));
