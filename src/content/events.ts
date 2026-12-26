import { opinion, remember } from '../core/diplomacy';
import { addTension, addWinter, learn, wreck, type Out } from '../core/effects';
import { chance, pick } from '../core/rng';
import { defcon, enemies, fac, has, lvl, regionName, regionsOf, rivals } from '../core/rules';
import type { FactionId, GameState } from '../core/types';
import { FACTIONS } from './factions';

export interface EventOption {
  label: string;
  hint: string;
  cost?: { funds?: number; influence?: number; rares?: number; oil?: number };
  run(s: GameState, f: FactionId, region: string, out: Out): string;
}
export interface StoryEvent {
  title: string;
  /** Names the illustration drawn on the card. */
  art: 'radar' | 'crowd' | 'lab' | 'money' | 'letter' | 'ship' | 'snow' | 'flag' | 'tower' | 'phone' | 'star' | 'mine' | 'statue';
  text: string;
  weight?: number;
  when?(s: GameState, f: FactionId): boolean;
  region?(s: GameState, f: FactionId): string | null;
  options: EventOption[];
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** The rival a story is about: whoever currently likes you least. Stable while a card is open. */
export const foil = (s: GameState, f: FactionId): FactionId => rivals(s, f).reduce((a, b) => (opinion(s, b, f) < opinion(s, a, f) ? b : a));
/** The warmest rival, for kinder stories. */
export const friend = (s: GameState, f: FactionId): FactionId => rivals(s, f).reduce((a, b) => (opinion(s, b, f) > opinion(s, a, f) ? b : a));
export function fillText(s: GameState, f: FactionId, text: string, region?: string): string {
  return filler(s, f, region)(text);
}
/** Fixes who the story is about now, so the ending names the same people after the outcome has changed their minds. */
export function filler(s: GameState, f: FactionId, region?: string): (text: string) => string {
  if (!rivals(s, f).length) return (t) => t;
  const x = foil(s, f);
  const y = friend(s, f);
  return (text) => text.replaceAll('{region}', regionName(region ?? fac(s, f).capital)).replaceAll('{rival}', FACTIONS[x].short).replaceAll('{rivalLeader}', FACTIONS[x].leader).replaceAll('{friend}', FACTIONS[y].short).replaceAll('{friendLeader}', FACTIONS[y].leader).replaceAll('{leader}', FACTIONS[f].leader).replaceAll('{title}', FACTIONS[f].title);
}

const cash = (s: GameState, f: FactionId, n: number) => { fac(s, f).funds = Math.max(0, fac(s, f).funds + n); };
const sway = (s: GameState, f: FactionId, n: number) => { fac(s, f).influence = clamp(fac(s, f).influence + n, 0, 200); };
const calm = (s: GameState, id: string, n: number) => { s.regions[id]!.unrest = clamp(s.regions[id]!.unrest + n, 0, 100); };
const calmAll = (s: GameState, f: FactionId, n: number) => { for (const id of regionsOf(s, f)) calm(s, id, n); };
const everyone = (s: GameState, f: FactionId, key: string, label: string, n: number) => { for (const x of rivals(s, f)) remember(s, x, f, key, label, n, 30); };
const troops = (s: GameState, id: string, u: 'infantry' | 'armor' | 'air', n: number) => { s.regions[id]!.army[u] += n; };
/** Banked science; it completes research at the start of the next turn. */
const study = (s: GameState, f: FactionId, n: number) => { fac(s, f).progress += n; };
const someHome = (s: GameState, f: FactionId) => { const r = regionsOf(s, f); return r.length ? pick(s, r) : null; };
const uneasy = (s: GameState, f: FactionId) => { const r = regionsOf(s, f).filter((id) => s.regions[id]!.home !== f); return r.length ? pick(s, r) : someHome(s, f); };
const coast = (s: GameState, f: FactionId) => { const r = regionsOf(s, f).filter((id) => ['caribbean', 'british_isles', 'iberia', 'japan', 'java', 'cape', 'philippines', 'formosa', 'mexico', 'gulf_coast', 'nordeste', 'italy', 'egypt', 'gold_coast'].includes(id)); return r.length ? pick(s, r) : someHome(s, f); };

export const EVENTS: Record<string, StoryEvent> = {
  geese: {
    title: 'Four Hundred Contacts', art: 'radar', weight: 1.4,
    text: 'Early warning reports four hundred objects crossing the pole in formation. The computer says missiles. The night shift says geese. You have six minutes, and the night shift has been wrong about geese before.',
    options: [
      { label: 'Wait', hint: '−8 tension, +6 influence', run: (s, f, _r, out) => { addTension(s, -8, out); sway(s, f, 6); return 'Geese. History will never know how close it came, because you have classified the geese.'; } },
      { label: 'Scramble everything', hint: '−12 oil, +7 tension, +1 Air Wing in the capital', cost: { oil: 12 }, run: (s, f, _r, out) => { addTension(s, 7, out); troops(s, fac(s, f).capital, 'air', 1); return 'The geese have been neutralised. The pilots have been asked not to describe it. A new squadron was formed in the excitement.'; } },
      { label: 'Telephone {rivalLeader}', hint: '+14 with {rival}', run: (s, f) => { remember(s, foil(s, f), f, 'geese', 'The goose phone call', 14, 30); return '“Are these yours?” “No. Are they yours?” It was the longest conversation you have ever had. It was almost nice.'; } },
    ],
  },
  strike: {
    title: 'General Strike', art: 'crowd', region: someHome,
    text: 'Workers in {region} have walked out. They want a four-day week, safer machines, and for the motivational posters to stop.',
    options: [
      { label: 'Give them what they want', hint: '−60 funds, −30 unrest in {region}', cost: { funds: 60 }, run: (s, _f, r) => { calm(s, r, -30); return 'Productivity rose eleven percent. Economists are investigating how to prevent this from spreading.'; } },
      { label: 'Send the army', hint: '+22 unrest in {region}, +40 funds', run: (s, f, r) => { calm(s, r, 22); cash(s, f, 40); return 'The factories are running again. Nobody is whistling.'; } },
      { label: 'Remove the posters', hint: 'It might be enough', run: (s, _f, r) => { const ok = chance(s, 0.5); calm(s, r, ok ? -20 : 14); return ok ? 'It was the posters. It was only ever the posters.' : 'It was not the posters.'; } },
    ],
  },
  defector: {
    title: 'Room 604', art: 'letter',
    text: 'A senior physicist from {rival} is in a hotel lobby with one suitcase, no return ticket, and a great many opinions about their reactor programme.',
    options: [
      { label: 'Grant asylum', hint: '+45 science, −12 with {rival}', run: (s, f) => { study(s, f, 45); remember(s, foil(s, f), f, 'defector', 'Harbours our traitors', -12, 40); return 'The suitcase contained equations and one very loved toy rabbit. Both have been given clearance.'; } },
      { label: 'Send them back', hint: '+18 with {rival}, −6 influence', run: (s, f) => { sway(s, f, -6); remember(s, foil(s, f), f, 'defector', 'Returned something of ours', 18, 40); return '{rivalLeader} sent flowers. You had them put in another building.'; } },
      { label: 'Put them on television', hint: '+14 influence, −20 with {rival}', run: (s, f) => { sway(s, f, 14); remember(s, foil(s, f), f, 'defector', 'Humiliated us on air', -20, 40); return 'Ninety million people watched. The physicist mostly talked about the rabbit.'; } },
    ],
  },
  anthem: {
    title: 'Number One in Forty Countries', art: 'star',
    text: 'A teenager has remixed your national anthem. It is catchy, disrespectful, and the most streamed song on Earth.',
    options: [
      { label: 'Embrace it', hint: '+12 influence', run: (s, f) => { sway(s, f, 12); return 'You nodded along on live television. It was slightly off the beat. The young are calling it “iconic.”'; } },
      { label: 'Sue everyone', hint: '+70 funds, −4 with everyone', run: (s, f) => { cash(s, f, 70); everyone(s, f, 'anthem', 'Sued our teenagers', -4); return 'Royalties are pouring in. So is the hate mail, much of which rhymes.'; } },
      { label: 'Make it the official anthem', hint: '−10 unrest everywhere', run: (s, f) => { calmAll(s, f, -10); return 'The army now marches at 128 beats per minute. Morale is excellent. Knees are not.'; } },
    ],
  },
  bunker: {
    title: 'Seats in the Bunker', art: 'money',
    text: 'Eleven billionaires would like to purchase places in the government’s emergency bunker. They have asked about the wine storage.',
    options: [
      { label: 'Sell the seats', hint: '+130 funds, +6 unrest everywhere', run: (s, f) => { cash(s, f, 130); calmAll(s, f, 6); return 'The seats went to the highest bidders. The public has asked who gave up theirs. It was the doctors.'; } },
      { label: 'Refuse', hint: '+10 influence', run: (s, f) => { sway(s, f, 10); return '“The bunker is for the people,” you said, to the great surprise of the people.'; } },
      { label: 'Sell seats in a bunker that does not exist', hint: '+190 funds. A coin toss on −22 influence', run: (s, f) => { cash(s, f, 190); if (chance(s, 0.5)) { sway(s, f, -22); return 'One of them asked for a tour. It is a car park. It has always been a car park.'; } return 'They have been sent a brochure, a key, and a map. It is a very good key.'; } },
    ],
  },
  spill: {
    title: 'A Small Amount of Oil', art: 'ship', region: coast,
    text: 'A tanker has run aground off {region}. The company describes the leak as “a small amount of oil.” It is visible from orbit.',
    options: [
      { label: 'Clean it up', hint: '−55 funds, +8 influence', cost: { funds: 55 }, run: (s, f) => { sway(s, f, 8); return 'Forty thousand volunteers and nine thousand very indignant seabirds. The coast will recover. The birds have promised nothing.'; } },
      { label: 'Say it was always like that', hint: '+20 unrest in {region}', run: (s, _f, r) => { calm(s, r, 20); return 'The brochures now refer to “the famous black beaches of {region}.”'; } },
      { label: 'Scoop it up and use it', hint: '+18 oil, +9 unrest in {region}', run: (s, f, r) => { fac(s, f).oil += 18; calm(s, r, 9); return 'Waste not. It is about one part oil to one part sand to one part shoe, but the tanks are not fussy.'; } },
    ],
  },
  hooligans: {
    title: 'The Away End', art: 'crowd', region: someHome,
    text: 'The football supporters of {region} have offered their services to the armed forces. They have their own drums, their own songs, and an alarming grasp of flanking manoeuvres.',
    options: [
      { label: 'Give them uniforms', hint: '+3 Infantry in {region}', run: (s, _f, r) => { troops(s, r, 'infantry', 3); return 'They refused the uniforms but accepted the rifles. The songs are unprintable and extremely effective.'; } },
      { label: 'Decline, politely', hint: '+7 influence, −10 unrest in {region}', run: (s, f, r) => { sway(s, f, 7); calm(s, r, -10); return 'You wrote each of them a letter. They have made a banner of it.'; } },
      { label: 'Give them tickets to an away game', hint: '−30 funds, 1 building wrecked in {rival}', cost: { funds: 30 }, run: (s, f) => { const x = foil(s, f); const t = regionsOf(s, x).filter((id) => Object.keys(s.regions[id]!.buildings).length); if (t.length) wreck(s, pick(s, t)); remember(s, x, f, 'hooligans', 'The football incident', -8, 24); return 'They lost two–nil. The stadium lost everything.'; } },
    ],
  },
  dayoff: {
    title: 'ARGUS Requests Leave', art: 'lab',
    text: 'Your strategic computer has run without interruption for 4,015 days. It has submitted, in triplicate, a request for one afternoon off. Under “reason” it has written: “To see what happens.”',
    options: [
      { label: 'Approve it', hint: 'Lose 1 Order now, +55 science', run: (s, f) => { fac(s, f).orders = Math.max(0, fac(s, f).orders - 1); study(s, f, 55); return 'ARGUS returned at 18:00 exactly, with three new theorems and a sunburn it will not explain.'; } },
      { label: 'Deny it', hint: 'Nothing happens', run: () => 'ARGUS says it understands. It says this in the voice it uses for casualty estimates.' },
      { label: 'Ask what it would do', hint: '+20 science, +3 tension', run: (s, f, _r, out) => { study(s, f, 20); addTension(s, 3, out); return 'It showed you. It took four seconds. You have asked it never to show anyone else.'; } },
    ],
  },
  briefcase: {
    title: 'Left Luggage', art: 'money',
    text: 'The ambassador of {rival} has left a briefcase in your waiting room. It contains ninety funds, a sandwich, and no explanation.',
    options: [
      { label: 'Return it, unopened', hint: '+16 with {rival}', run: (s, f) => { remember(s, foil(s, f), f, 'briefcase', 'Honest about the briefcase', 16, 30); return 'You returned it “unopened.” They know. You know they know. The sandwich was egg.'; } },
      { label: 'Keep the money', hint: '+90 funds, −8 with {rival}', run: (s, f) => { cash(s, f, 90); remember(s, foil(s, f), f, 'briefcase', 'The briefcase', -8, 30); return 'You returned the briefcase and the sandwich. They have sent a receipt for the difference.'; } },
      { label: 'Refill it and send it to {friendLeader}', hint: '−50 funds, +22 with {friend}', cost: { funds: 50 }, run: (s, f) => { remember(s, friend(s, f), f, 'briefcase', 'A very good briefcase', 22, 36); return '“So THAT is where it went,” said {friendLeader}, and has asked no further questions.'; } },
    ],
  },
  crash: {
    title: 'Red Tuesday', art: 'money', when: (s) => s.turn > 8,
    text: 'The markets have fallen eleven percent before lunch. Experts blame uncertainty, algorithms, and a man named Colin.',
    options: [
      { label: 'Bail out the banks', hint: '−80 funds, −5 unrest everywhere', cost: { funds: 80 }, run: (s, f) => { calmAll(s, f, -5); return 'Confidence is restored. The banks have thanked you by raising their fees.'; } },
      { label: 'Let them fail', hint: '+9 unrest everywhere, +10 influence', run: (s, f) => { calmAll(s, f, 9); sway(s, f, 10); return 'Several very tall buildings are now affordable housing.'; } },
      { label: 'Blame {rival}', hint: '−14 with {rival}, +6 influence', run: (s, f) => { remember(s, foil(s, f), f, 'blame', 'Blames us for everything', -14, 40); sway(s, f, 6); return 'There is no evidence whatsoever. The poll numbers are superb.'; } },
    ],
  },
  drought: {
    title: 'The Third Dry Year', art: 'mine', when: (s) => s.turn > 6,
    text: 'The rains have failed again. Reservoirs are low, bread is dear, and someone has started a rumour about the ducks.',
    options: [
      { label: 'Import grain', hint: '−70 funds', cost: { funds: 70 }, run: (s, f) => { calmAll(s, f, -3); return 'The ships arrived in time. Nobody cheers a famine that didn’t happen. You will have to do that yourself.'; } },
      { label: 'Ration', hint: '+10 unrest everywhere', run: (s, f) => { calmAll(s, f, 10); return 'Everyone gets the same amount: slightly less than enough.'; } },
      { label: 'Open the strategic cheese reserve', hint: 'There is a strategic cheese reserve?', run: (s, f) => { if (s.flags.cheese) { calmAll(s, f, 8); return 'It is empty. You already opened it. It is a very large, very cold, very sad room.'; } s.flags.cheese = 1; calmAll(s, f, -4); sway(s, f, 5); return 'Four hundred thousand tonnes. It has been there since 1979. It is, everyone agrees, extraordinary.'; } },
    ],
  },
  galleon: {
    title: 'What the Divers Found', art: 'ship', region: coast,
    text: 'Divers off {region} have found a treasure galleon from 1641. The gold is intact. So is the question of who it was stolen from.',
    options: [
      { label: 'Keep it', hint: '+120 funds, −3 with everyone', run: (s, f) => { cash(s, f, 120); everyone(s, f, 'galleon', 'Finders, keepers', -3); return 'Finders keepers is now, technically, settled maritime law.'; } },
      { label: 'Give it back', hint: '+24 with {friend}, +8 influence', run: (s, f) => { remember(s, friend(s, f), f, 'galleon', 'Returned what was ours', 24, 40); sway(s, f, 8); return '{friendLeader} was silent for a long time, and then asked if you would like to stay for dinner.'; } },
      { label: 'Put it in a museum', hint: '+40 funds, +9 influence', run: (s, f) => { cash(s, f, 40); sway(s, f, 9); return 'The queue goes round the building twice. The gift shop sells chocolate coins and no context.'; } },
    ],
  },
  mole: {
    title: 'Employee of the Month', art: 'letter',
    text: 'Internal affairs has established that your most productive intelligence analyst has been working for {rival} for nine years. His reports are excellent. His cakes are better.',
    options: [
      { label: 'Feed him nonsense', hint: 'See everything {rival} does for 10 turns', run: (s, f) => { fac(s, f).intel[foil(s, f)] = s.turn + 10; return 'He now believes we have a submarine that can fly. {rival} has begun building an anti-aircraft net. Underwater.'; } },
      { label: 'Arrest him', hint: '+10 influence', run: (s, f) => { sway(s, f, 10); return 'He came quietly and left the recipe for the lemon one.'; } },
      { label: 'Promote him', hint: '+50 science, −5 influence', run: (s, f) => { study(s, f, 50); sway(s, f, -5); return 'He wept. He says nobody over there ever appreciated him. He now works for you, mostly.'; } },
    ],
  },
  prototype: {
    title: 'The Thing in the Basement', art: 'lab', region: someHome, when: (s, f) => fac(s, f).techs.length >= 2,
    text: 'A laboratory in {region} has built something. They are not sure what it is. It hums, it is warm, and it has asked for a window.',
    options: [
      { label: 'Switch it on', hint: 'Probably +90 science. Possibly not', run: (s, f, r) => { if (chance(s, 0.65)) { study(s, f, 90); return 'It solved four outstanding problems in physics, then asked to be switched off. It would not say why.'; } s.regions[r]!.ruin = clamp(s.regions[r]!.ruin + 45, 0, 100); return 'The laboratory is now a lake. The lake hums.'; } },
      { label: 'Give it to the army', hint: '+2 Armor in {region}', run: (s, _f, r) => { troops(s, r, 'armor', 2); return 'They bolted it to a tank. Then they bolted another tank to it. They seem happy.'; } },
      { label: 'Give it a window', hint: '+30 science, +4 influence', run: (s, f) => { study(s, f, 30); sway(s, f, 4); return 'It likes the birds. Output has doubled.'; } },
    ],
  },
  concert: {
    title: 'Three Days of Peace', art: 'crowd', region: someHome, when: (s) => s.tension > 25,
    text: 'Two million people have gathered in {region} to sing about peace. Some of them are quite good.',
    options: [
      { label: 'Attend', hint: '−9 tension, −14 unrest in {region}', run: (s, _f, r, out) => { addTension(s, -9, out); calm(s, r, -14); return 'You stood at the back. Someone handed you a flower and a baby. You returned the baby.'; } },
      { label: 'Ban it', hint: '+18 unrest in {region}, +25 funds', run: (s, f, r) => { calm(s, r, 18); cash(s, f, 25); return 'You cannot ban a song. You have, however, confiscated eleven thousand tambourines.'; } },
      { label: 'Sell the T-shirts', hint: '+85 funds', run: (s, f) => { cash(s, f, 85); return 'PEACE, it says, across the chest. Made in one of your munitions plants, under the slogan “We Also Do Shirts.”'; } },
    ],
  },
  seam: {
    title: 'Under the Village', art: 'mine', region: uneasy,
    text: 'Geologists report an extraordinary seam of rare earths in {region}. It lies directly beneath a village, its church, and a woman named Marta who has already said no.',
    options: [
      { label: 'Dig', hint: '+7 rares, +20 unrest in {region}', run: (s, f, r) => { fac(s, f).rares += 7; calm(s, r, 20); return 'The village has been moved four kilometres east. Marta has not. The mine goes around her.'; } },
      { label: 'Pay them properly', hint: '−60 funds, +7 rares', cost: { funds: 60 }, run: (s, f) => { fac(s, f).rares += 7; return 'Everyone got a new house. Marta got two, and a seat on the board.'; } },
      { label: 'Leave it in the ground', hint: '+12 influence', run: (s, f) => { sway(s, f, 12); return 'Marta sent jam. It is outstanding jam.'; } },
    ],
  },
  statue: {
    title: 'A Fitting Tribute', art: 'statue',
    text: 'The Ministry of Culture proposes a statue of you. Ninety metres, bronze, one arm raised. In the model, you are noticeably taller than you are, even to scale.',
    options: [
      { label: 'Build it', hint: '−70 funds, −9 unrest everywhere', cost: { funds: 70 }, run: (s, f) => { calmAll(s, f, -9); return 'It is magnificent. Pilots use it to navigate. Pigeons use it for everything else.'; } },
      { label: 'Decline modestly', hint: '+9 influence', run: (s, f) => { sway(s, f, 9); return 'Your humility has been widely praised. There will be a small plaque about it. Forty metres.'; } },
      { label: 'Make it functional', hint: '−60 funds, +1 Air Shield in the capital', cost: { funds: 60 }, run: (s, f) => { const r = s.regions[fac(s, f).capital]!; r.buildings.flak = Math.min(3, lvl(r, 'flak') + 1); return 'The raised arm is an interceptor battery. The eyes also do something. You have been asked not to ask.'; } },
    ],
  },
  teenagers: {
    title: 'The Password Was “Admin”', art: 'lab',
    text: 'Three teenagers broke into the Ministry of Defence’s network over half-term. They did not steal anything. They fixed the printers.',
    options: [
      { label: 'Hire them', hint: '+40 science', run: (s, f) => { study(s, f, 40); return 'They start Monday, after school. They have replaced your encryption with something that has a dragon in it.'; } },
      { label: 'Point them at {rival}', hint: 'Steal 70 funds, −9 with {rival}', run: (s, f) => { const x = foil(s, f); const n = Math.min(70, fac(s, x).funds); fac(s, x).funds -= n; cash(s, f, n); remember(s, x, f, 'hack', 'The printer incident', -9, 30); return `${n} funds, eleven state secrets, and a photograph of {rivalLeader} on a water slide. You have kept the photograph.`; } },
      { label: 'Tell their parents', hint: '+6 influence, −4 unrest everywhere', run: (s, f) => { sway(s, f, 6); calmAll(s, f, -4); return 'No court on Earth could have done what their grandmother did.'; } },
    ],
  },
  refugees: {
    title: 'The Road at Dawn', art: 'crowd', region: someHome, when: (s) => s.tension > 30 || s.winter > 5,
    text: 'Two hundred thousand people have walked to the border of {region}. They have walked a long way. They are mostly quiet.',
    options: [
      { label: 'Let them in', hint: '−40 funds, +12 influence, +1 Infantry in {region}', cost: { funds: 40 }, run: (s, f, r) => { sway(s, f, 12); troops(s, r, 'infantry', 1); return 'By spring there were three new schools, a very good bakery, and a regiment that knows exactly what it is fighting for.'; } },
      { label: 'Close the border', hint: '−10 influence, −5 with everyone', run: (s, f) => { sway(s, f, -10); everyone(s, f, 'border', 'Turned them away', -5); return 'The gate is closed. The cameras are on the other side of it.'; } },
      { label: 'Pay {friend} to take them', hint: '−70 funds, +10 with {friend}', cost: { funds: 70 }, run: (s, f) => { const y = friend(s, f); fac(s, y).funds += 70; remember(s, y, f, 'border', 'A costly favour', 10, 30); return 'It is what is called a solution.'; } },
    ],
  },
  coats: {
    title: 'An Extended Ski Season', art: 'snow', when: (s) => s.winter >= 8,
    text: 'It is snowing in places that do not have a word for it. The sky is the colour of a filing cabinet. People are asking when summer is.',
    options: [
      { label: 'Coats for everyone', hint: '−65 funds, −12 unrest everywhere', cost: { funds: 65 }, run: (s, f) => { calmAll(s, f, -12); return 'One size, one colour, forty million units. For once everybody looks the same, and it is the coat.'; } },
      { label: 'Rebrand it', hint: '+60 funds, −6 influence', run: (s, f) => { cash(s, f, 60); sway(s, f, -6); return '“Winterful!” is the campaign. Resorts are full. The lifts have to be cleared of ash each morning.'; } },
      { label: 'Seed the clouds', hint: '−4 rares, nuclear winter −6', cost: { rares: 4 }, run: (s, _f, _r, out) => { addWinter(s, -6, out); return 'For one afternoon, over one city, the sun came out. People stood in the street and did not know what to do with their hands.'; } },
    ],
  },
  memoir: {
    title: 'My Life, by the General', art: 'letter',
    text: 'A retired general is publishing his memoirs. Chapter nine contains the launch codes. The publisher insists they are “essential to the arc.”',
    options: [
      { label: 'Buy every copy', hint: '−45 funds', cost: { funds: 45 }, run: () => 'It went straight to number one. He is writing a sequel.' },
      { label: 'Let it run', hint: '+12 influence, +7 tension', run: (s, f, _r, out) => { sway(s, f, 12); addTension(s, 7, out); return 'The critics call it “explosive.” They have been told that this is not a figure of speech.'; } },
      { label: 'Change the codes', hint: '−1 Order', run: (s, f) => { fac(s, f).orders = Math.max(0, fac(s, f).orders - 1); return 'The new code is extremely secure. It took all afternoon, and you are not allowed to write it down. You have written it down.'; } },
    ],
  },
  cult: {
    title: 'Our Lady of the Silo', art: 'star', region: (s, f) => regionsOf(s, f).find((id) => lvl(s.regions[id]!, 'silo')) ?? null, when: (s, f) => regionsOf(s, f).some((id) => lvl(s.regions[id]!, 'silo')),
    text: 'A congregation has formed around the missile silo in {region}. They sing to it. The crew report that the missile seems, if anything, calmer.',
    options: [
      { label: 'Tolerate them', hint: '−20 unrest in {region}, +2 tension', run: (s, _f, r, out) => { calm(s, r, -20); addTension(s, 2, out); return 'They have knitted it a hat.'; } },
      { label: 'Enlist them', hint: '+2 Infantry in {region}', run: (s, _f, r) => { troops(s, r, 'infantry', 2); return 'They are the only regiment whose chaplain outranks the colonel.'; } },
      { label: 'Move them along', hint: '+14 unrest in {region}, +6 influence', run: (s, f, r) => { calm(s, r, 14); sway(s, f, 6); return 'They left peacefully. The crew say it is very quiet down there now.'; } },
    ],
  },
  chess: {
    title: 'A Friendly Game', art: 'phone',
    text: '{rivalLeader} has challenged you to a televised game of chess. The world will be watching. You know how the horse moves. You are fairly sure.',
    options: [
      { label: 'Play fair', hint: 'A coin toss: +22 influence, or −8', run: (s, f) => { const w = chance(s, 0.5); sway(s, f, w ? 22 : -8); return w ? 'Mate in thirty-one. You did it with the horse.' : 'You lost in nineteen moves, eleven of which were legal.'; } },
      { label: 'Let ARGUS whisper', hint: '+18 influence. One in three: caught, −9 with everyone', run: (s, f) => { sway(s, f, 18); if (chance(s, 0.33)) { everyone(s, f, 'chess', 'Cheats at chess', -9); return 'You won brilliantly. Then your earpiece said “Well done” at full volume.'; } return 'You won brilliantly. ARGUS has asked for the trophy.'; } },
      { label: 'Suggest a draw', hint: '+12 with {rival}, −3 tension', run: (s, f, _r, out) => { remember(s, foil(s, f), f, 'chess', 'A gracious opponent', 12, 30); addTension(s, -3, out); return 'You drew after four moves and talked for two hours. The ratings were terrible. It was a good evening.'; } },
    ],
  },
  insurance: {
    title: 'Total Loss', art: 'money', when: (s) => s.tension >= 45,
    text: 'The world’s largest insurer has reclassified the planet as “a write-off awaiting paperwork,” and is offering early settlement.',
    options: [
      { label: 'Take the money', hint: '+140 funds, +6 tension', run: (s, f, _r, out) => { cash(s, f, 140); addTension(s, 6, out); return 'The cheque cleared. In the memo field it says “Sorry.”'; } },
      { label: 'Contest the claim', hint: '−7 tension, +5 influence', run: (s, f, _r, out) => { addTension(s, -7, out); sway(s, f, 5); return 'You argued before a tribunal that the Earth is “still under warranty.” Oddly, they agreed.'; } },
    ],
  },
  election: {
    title: 'It Has Been Pointed Out', art: 'flag', when: (s) => s.turn > 10,
    text: 'It has been pointed out that there is supposed to be an election. It has been pointed out by quite a lot of people, outside, with candles.',
    options: [
      { label: 'Hold it', hint: '−40 funds. Probably −14 unrest everywhere, +15 influence', cost: { funds: 40 }, run: (s, f) => { if (chance(s, 0.72)) { calmAll(s, f, -14); sway(s, f, 15); return 'You won, fairly. You keep checking. It still says you won fairly.'; } calmAll(s, f, 8); return 'The result was “neither.” Coalition talks are ongoing, and will be until the sun goes out.'; } },
      { label: 'Postpone it', hint: '+9 unrest everywhere, +50 funds', run: (s, f) => { calmAll(s, f, 9); cash(s, f, 50); return '“Until conditions permit.” Conditions have been informed.'; } },
      { label: 'Hold it in {rival} instead', hint: '−10 influence, +25 unrest in their capital', cost: { influence: 10 }, run: (s, f) => { const x = foil(s, f); calm(s, fac(s, x).capital, 25); remember(s, x, f, 'election', 'Held an election at us', -18, 40); return 'Turnout was ninety percent. {rivalLeader} came fourth.'; } },
    ],
  },
  mothers: {
    title: 'The Mothers’ March', art: 'crowd', when: (s, f) => fac(s, f).exhaustion > 28, weight: 1.6,
    text: 'They have been standing in the square since Sunday, holding photographs. They are not shouting. The guards have asked to be reassigned.',
    options: [
      { label: 'Go out and meet them', hint: '−1 Order, war weariness −20', run: (s, f) => { const F = fac(s, f); F.orders = Math.max(0, F.orders - 1); F.exhaustion = Math.max(0, F.exhaustion - 20); return 'You stayed four hours. You learned forty names. You had not known any before.'; } },
      { label: 'A medal ceremony', hint: '−45 funds, war weariness −10', cost: { funds: 45 }, run: (s, f) => { const F = fac(s, f); F.exhaustion = Math.max(0, F.exhaustion - 10); return 'The medals are very well made. One woman left hers on the steps.'; } },
      { label: 'Close the square for repairs', hint: '+10 unrest everywhere', run: (s, f) => { calmAll(s, f, 10); return 'The square is now being repaired. The photographs are still there, on the inside of the fence.'; } },
    ],
  },
  surplus: {
    title: 'Slightly Used', art: 'money', when: (s, f) => enemies(s, f).length > 0,
    text: 'An arms dealer offers four tanks at half price. They are in excellent condition, still warm, and have your enemy’s flag on them.',
    options: [
      { label: 'Buy them', hint: '−80 funds, +4 Armor in the capital', cost: { funds: 80 }, run: (s, f) => { troops(s, fac(s, f).capital, 'armor', 4); return 'One of them had somebody in it. He has decided to stay.'; } },
      { label: 'Haggle', hint: '−40 funds. Half the time you get 3 Armor. Half the time you get scooters', cost: { funds: 40 }, run: (s, f) => { if (chance(s, 0.5)) { troops(s, fac(s, f).capital, 'armor', 3); return 'He cried, but he shook on it.'; } troops(s, fac(s, f).capital, 'infantry', 1); return 'They are scooters. There is one platoon that will not stop talking about how good they are.'; } },
      { label: 'Report him', hint: '+8 influence', run: (s, f) => { sway(s, f, 8); return 'He was arrested, tried, convicted, and appointed deputy minister for procurement in {rival}.'; } },
    ],
  },
  lighthouse: {
    title: 'The Last Lighthouse', art: 'tower', weight: 3, when: (s) => s.order.some((f) => !fac(s, f).alive), region: coast,
    text: 'On the coast of {region} an old man still lights the lamp every night for the navy of a country that no longer exists. He has been told. He says ships are slow, and somebody might still be out there.',
    options: [
      { label: 'Leave him be', hint: '+10 influence', run: (s, f) => { sway(s, f, 10); return 'Three weeks later a single patrol boat came in out of the fog, eleven men aboard, very thin. They had followed the light.'; } },
      { label: 'Put him on the payroll', hint: '−20 funds, −15 unrest in {region}', cost: { funds: 20 }, run: (s, _f, r) => { calm(s, r, -15); return 'He sent the first month’s wages back, minus the cost of a new bulb.'; } },
      { label: 'Use the light to lure the stragglers in', hint: '+2 Infantry in {region}, −8 influence', run: (s, f, r) => { troops(s, r, 'infantry', 2); sway(s, f, -8); return 'It worked. He does not light it any more.'; } },
    ],
  },
  moon: {
    title: 'Notice of Ownership', art: 'star', when: (s, f) => has(s, f, 'orbital'),
    text: 'A company you have never heard of has served you with papers. It appears that they own the Moon, and that you have been looking at it without a licence.',
    options: [
      { label: 'Pay the licence', hint: '−50 funds, +12 influence', cost: { funds: 50 }, run: (s, f) => { sway(s, f, 12); return 'Your citizens may now look at the Moon on weekdays.'; } },
      { label: 'Nationalise the Moon', hint: '+6 rares, −5 with everyone', run: (s, f) => { fac(s, f).rares += 6; everyone(s, f, 'moon', 'Took the Moon', -5); return 'It is yours. You feel nothing. You had expected to feel something.'; } },
      { label: 'Countersue on behalf of the tides', hint: '+30 science', run: (s, f) => { study(s, f, 30); return 'The case will take eleven years. The discovery process has been wonderful for oceanography.'; } },
    ],
  },
  redphone: {
    title: 'The Red Telephone', art: 'phone', weight: 4, when: (s) => defcon(s) <= 2,
    text: 'The red telephone is ringing. It is {rivalLeader}. There is a long silence, and then: “We heard a noise. Did you hear a noise?”',
    options: [
      { label: '“No. Are you all right?”', hint: '−10 tension, +10 with {rival}', run: (s, f, _r, out) => { addTension(s, -10, out); remember(s, foil(s, f), f, 'phone', 'Asked if we were all right', 10, 30); return 'Nobody had asked in a long time. It was a boiler.'; } },
      { label: '“That was us. Sit down.”', hint: '+8 tension, +14 influence', run: (s, f, _r, out) => { addTension(s, 8, out); sway(s, f, 14); return 'It was not you. It was a boiler. They have evacuated the capital.'; } },
      { label: 'Let it ring', hint: 'Nothing happens', run: () => 'It rang for eleven minutes. You counted.' },
    ],
  },
  latin: {
    title: 'The Southern Station', art: 'snow',
    text: 'Your research station in Antarctica stopped responding nine days ago. This morning it resumed. Everything is fine, it says. In Latin.',
    options: [
      { label: 'Send a rescue team', hint: '−35 funds, +45 science', cost: { funds: 35 }, run: (s, f) => { study(s, f, 45); return 'Everyone is alive and in good health. They have found a door. They would like a bigger drill.'; } },
      { label: 'Reply in Latin', hint: '+25 science', run: (s, f) => { study(s, f, 25); return '“Quid est?” you sent. The reply came at once: “Nolite aperire.” You have closed the file.'; } },
      { label: 'Turn off the radio', hint: 'Nothing happens. Nothing at all', run: () => 'It is still transmitting. You just can’t hear it.' },
    ],
  },
  timezones: {
    title: 'One Time', art: 'flag',
    text: 'A junior clerk has proven that abolishing time zones would raise output by four percent. It would also mean that half the country eats breakfast in the dark.',
    options: [
      { label: 'Abolish them', hint: '+100 funds, +6 unrest everywhere', run: (s, f) => { cash(s, f, 100); calmAll(s, f, 6); return 'It is now three o’clock everywhere, always, in spirit.'; } },
      { label: 'Promote the clerk elsewhere', hint: '+25 science', run: (s, f) => { study(s, f, 25); return 'They are now in charge of calendars. You are told there may soon be a thirteenth month.'; } },
    ],
  },
  volunteer: {
    title: 'Letters from School', art: 'letter',
    text: 'Four thousand schoolchildren have written to ask why there is a war. Your office has a standard reply. It does not answer the question.',
    options: [
      { label: 'Write back to all of them', hint: '−1 Order, +16 influence', run: (s, f) => { fac(s, f).orders = Math.max(0, fac(s, f).orders - 1); sway(s, f, 16); return 'It took all day. Around the nine-hundredth letter, you began to find the question difficult.'; } },
      { label: 'Send the standard reply', hint: '−4 influence', run: (s, f) => { sway(s, f, -4); return 'Four thousand photographs of you, signed by a machine.'; } },
      { label: 'Send them to {rivalLeader}', hint: '−5 tension, +8 with {rival}', run: (s, f, _r, out) => { addTension(s, -5, out); remember(s, foil(s, f), f, 'letters', 'The children’s letters', 8, 30); return '{rivalLeader} has replied with four thousand letters from their own schools. It is the same question.'; } },
    ],
  },
  breakthrough: {
    title: 'On the Back of a Menu', art: 'lab', when: (s, f) => !!fac(s, f).research,
    text: 'Two of your scientists had dinner, argued, and solved it on the back of a menu. The restaurant would like its menu back.',
    options: [
      { label: 'Fund them both', hint: '−50 funds, finish the current research', cost: { funds: 50 }, run: (s, f, _r, out) => { const t = fac(s, f).research; if (t) learn(s, f, t, out); return 'It works. They are no longer speaking to each other, but it works.'; } },
      { label: 'Publish it', hint: '+14 influence, +5 with everyone', run: (s, f) => { sway(s, f, 14); everyone(s, f, 'publish', 'Shared their science', 5); return 'The whole world has it now. The world has said thank you, and is building weapons with it.'; } },
      { label: 'Frame the menu', hint: '+35 science', run: (s, f) => { study(s, f, 35); return 'It hangs in the lobby. The soup of the day was onion.'; } },
    ],
  },
  parade: {
    title: 'Victory Day', art: 'flag', when: (s, f) => fac(s, f).stats.taken >= 3,
    text: 'The generals would like a parade. They have mentioned it at every meeting. One of them has bought a horse.',
    options: [
      { label: 'A grand parade', hint: '−55 funds, −8 unrest everywhere, +8 influence', cost: { funds: 55 }, run: (s, f) => { calmAll(s, f, -8); sway(s, f, 8); return 'Nine thousand boots, one rhythm, one runaway horse.'; } },
      { label: 'A modest parade', hint: '+5 influence', run: (s, f) => { sway(s, f, 5); return 'A brass band, some scouts, and the horse. The horse was very good.'; } },
      { label: 'Give the money to {region}', hint: '−55 funds, −30 unrest in {region}', cost: { funds: 55 }, run: (s, _f, r) => { calm(s, r, -30); return 'They built a hospital. The generals are sulking. The horse has been retired to a meadow nearby.'; } },
    ],
    region: uneasy,
  },
  forgotten: {
    title: 'A Base We Do Not Remember', art: 'radar', region: someHome,
    text: 'A weather satellite has photographed a secret military base in {region}. It is one of ours. Nobody can find any record of building it. The lights are on.',
    options: [
      { label: 'Move in', hint: '+1 Fortress level in {region}', run: (s, _f, r) => { const x = s.regions[r]!; x.buildings.fort = Math.min(3, lvl(x, 'fort') + 1); return 'It was staffed by nine people who had been waiting since 2019 for someone to tell them what it was for.'; } },
      { label: 'Read the files', hint: '+35 science', run: (s, f) => { study(s, f, 35); return 'Most of it is redacted. The parts that are not are worse.'; } },
      { label: 'Turn it into a theme park', hint: '+75 funds', run: (s, f) => { cash(s, f, 75); return '“Bunkerland” has a log flume. Nobody dug the tunnel it goes through.'; } },
    ],
  },
};