import type { IconName } from './icons';

export type Line = 'rocket' | 'warhead' | 'bio' | 'troops' | 'spy' | 'air' | 'special' | 'defence';
/** carrier: prepared one turn, launched the next. payload: what it carries. troops and spies act at once. */
export type Kind = 'carrier' | 'payload' | 'troops' | 'spy' | 'defence';
export type ItemId =
  | 'rocket1' | 'rocket2' | 'rocket3' | 'rocket4' | 'warhead1' | 'warhead2' | 'warhead3' | 'warhead4' | 'bio1' | 'bio2' | 'bio3' | 'bio4'
  | 'troops1' | 'troops2' | 'troops3' | 'troops4' | 'spy1' | 'spy2' | 'spy3' | 'spy4' | 'jet' | 'bomber' | 'sub' | 'carrier' | 'shuttle' | 'satellite' | 'aa' | 'am' | 'antispy';
export type Shield = 'aa' | 'am';

export interface Item {
  id: ItemId; line: Line; kind: Kind; level: number; name: string; plural: string; short: string; icon: IconName;
  /** Price of one, and of learning how to make it, in millions. */
  cost: number; study: number; needs: ItemId | null;
  /** People it kills at most, in millions. */
  kills?: number;
  /** Carriers: the heaviest payload it can lift, how many it carries, and what can stop it. */
  lifts?: number; shots?: number; stoppedBy?: Shield; stopChance?: number;
  /** Bio loads: deaths on each of the turns after the hit, and how many departments fall ill. */
  plague?: number; sick?: number;
  text: string;
}

const MT = [10, 25, 50, 95];
const list: Item[] = [];
const add = (x: Item) => list.push(x);
MT.forEach((mt, i) => {
  const level = i + 1;
  const prev = (l: string) => (i ? (`${l}${i}` as ItemId) : null);
  add({ id: `rocket${level}` as ItemId, line: 'rocket', kind: 'carrier', level, name: `Rocket ${mt} MT`, plural: `Rockets ${mt} MT`, short: `${mt} MT`, icon: 'cruise', cost: [5, 9, 14, 20][i]!, study: [5, 14, 24, 36][i]!, needs: prev('rocket'), lifts: level, shots: 1, stoppedBy: 'am', stopChance: 0.8, text: `Lifts a warhead or bio load of up to ${mt} megatons.` });
  add({ id: `warhead${level}` as ItemId, line: 'warhead', kind: 'payload', level, name: `Warhead ${mt} MT`, plural: `Warheads ${mt} MT`, short: `${mt} MT`, icon: 'nuke', cost: [6, 11, 17, 26][i]!, study: [5, 15, 26, 40][i]!, needs: prev('warhead'), kills: [9, 16, 25, 38][i]!, text: 'Kills at once.' });
  add({ id: `bio${level}` as ItemId, line: 'bio', kind: 'payload', level, name: `Bio load ${mt} MT`, plural: `Bio loads ${mt} MT`, short: `${mt} MT`, icon: 'plague', cost: [5, 10, 15, 22][i]!, study: [5, 14, 24, 36][i]!, needs: prev('bio'), kills: [3, 5, 8, 11][i]!, plague: [2, 3, 4.2, 6][i]!, sick: [0, 1, 1, 2][i]!, text: 'Kills few at first, then spreads for three turns.' });
});
const TROOPS = [['Infantry', 'They walk in and make trouble.'], ['Marines', 'They come in from the sea at dawn.'], ['Paratroopers', 'They arrive from above, politely late.'], ['Special forces', 'You will never read about them.']] as const;
TROOPS.forEach(([name, text], i) => add({ id: `troops${i + 1}` as ItemId, line: 'troops', kind: 'troops', level: i + 1, name, plural: name, short: name, icon: 'infantry', cost: [5, 9, 14, 20][i]!, study: [5, 12, 20, 32][i]!, needs: i ? (`troops${i}` as ItemId) : null, kills: [3, 5.5, 8.5, 12][i]!, text: `Strikes the same turn, and nothing can stop it. ${text}` }));
const SPIES = ['Informer', 'Field agent', 'Double agent', 'Mastermind'];
SPIES.forEach((name, i) => add({ id: `spy${i + 1}` as ItemId, line: 'spy', kind: 'spy', level: i + 1, name, plural: `${name}s`, short: name, icon: 'agent', cost: [5, 9, 13, 18][i]!, study: [5, 12, 18, 28][i]!, needs: i ? (`spy${i}` as ItemId) : null, text: `Opens a rival's books for ${3 + i} turns and may leave with money or a weapon.` }));
add({ id: 'jet', line: 'air', kind: 'carrier', level: 1, name: 'Fighter-bomber', plural: 'Fighter-bombers', short: 'Fighter-bomber', icon: 'air', cost: 6, study: 8, needs: null, lifts: 2, shots: 1, stoppedBy: 'aa', stopChance: 0.8, text: 'Carries up to 25 megatons.' });
add({ id: 'bomber', line: 'air', kind: 'carrier', level: 3, name: 'Heavy bomber', plural: 'Heavy bombers', short: 'Heavy bomber', icon: 'air', cost: 15, study: 30, needs: 'jet', lifts: 4, shots: 1, stoppedBy: 'aa', stopChance: 0.7, text: 'Carries anything up to 95 megatons, and is a little harder to shoot down.' });
add({ id: 'sub', line: 'special', kind: 'carrier', level: 2, name: 'Submarine', plural: 'Submarines', short: 'Submarine', icon: 'submarine', cost: 26, study: 28, needs: null, lifts: 3, shots: 1, text: 'Carries up to 50 megatons. Nothing can stop it.' });
add({ id: 'carrier', line: 'special', kind: 'carrier', level: 3, name: 'Aircraft carrier', plural: 'Aircraft carriers', short: 'Aircraft carrier', icon: 'carrier', cost: 38, study: 38, needs: 'sub', lifts: 2, shots: 3, stoppedBy: 'aa', stopChance: 0.4, text: 'Three strikes in one attack, up to 25 megatons each. Anti-air stops fewer than half.' });
add({ id: 'shuttle', line: 'special', kind: 'carrier', level: 3, name: 'Space rocket', plural: 'Space rockets', short: 'Space rocket', icon: 'spaceport', cost: 32, study: 28, needs: 'rocket2', lifts: 9, shots: 1, text: 'Puts a satellite in orbit. Nothing can stop it.' });
add({ id: 'satellite', line: 'special', kind: 'payload', level: 9, name: 'Satellite', plural: 'Satellites', short: 'Satellite', icon: 'satellite', cost: 36, study: 32, needs: 'shuttle', kills: 99, text: 'Burns a whole city off the map. Needs a space rocket.' });
add({ id: 'am', line: 'defence', kind: 'defence', level: 1, name: 'Anti-rocket', plural: 'Anti-rocket batteries', short: 'Anti-rocket', icon: 'flak', cost: 8, study: 6, needs: null, text: 'Raised for one turn. Stops 8 rockets in 10.' });
add({ id: 'aa', line: 'defence', kind: 'defence', level: 1, name: 'Anti-air', plural: 'Anti-air batteries', short: 'Anti-air', icon: 'shield', cost: 8, study: 6, needs: null, text: 'Raised for one turn. Stops 8 fighters in 10, 7 bombers in 10 and 4 carrier strikes in 10.' });
add({ id: 'antispy', line: 'defence', kind: 'defence', level: 1, name: 'Anti-spy', plural: 'Anti-spy teams', short: 'Anti-spy', icon: 'eye', cost: 7, study: 6, needs: null, text: 'Always on guard. Each team catches one spy, most of the time.' });

export const ITEMS = Object.fromEntries(list.map((x) => [x.id, x])) as Record<ItemId, Item>;
export const ITEM_IDS = list.map((x) => x.id);
export const ofLine = (l: Line) => list.filter((x) => x.line === l);
export const LINES: { id: Line; name: string; icon: IconName }[] = [
  { id: 'rocket', name: 'Rockets', icon: 'cruise' }, { id: 'warhead', name: 'Warheads', icon: 'nuke' }, { id: 'bio', name: 'Bio loads', icon: 'plague' }, { id: 'air', name: 'Aircraft', icon: 'air' },
  { id: 'troops', name: 'Troops', icon: 'infantry' }, { id: 'spy', name: 'Spies', icon: 'agent' }, { id: 'special', name: 'Special weapons', icon: 'satellite' }, { id: 'defence', name: 'Defence', icon: 'shield' },
];
/** Things every nation can make from the first day. */
export const BASICS: ItemId[] = ['rocket1', 'warhead1', 'bio1', 'troops1', 'spy1', 'jet', 'aa', 'am', 'antispy'];
export const STOCK_MAX = 4;
