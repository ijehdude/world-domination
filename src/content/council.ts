import { FACTIONS, type FactionId } from './factions';

export interface ResolutionInfo {
  name: string;
  text: string;
  effect: string;
  turns: number;
  target?: boolean;
  /** Share of the votes cast needed to pass. */
  need: number;
  /** The same words when the motion is about whoever is reading it. */
  you?: { text: string; effect: string };
}

export const RESOLUTIONS: Record<string, ResolutionInfo> = {
  sanctions: { name: 'Sanctions', text: 'This Council views the conduct of {target} with the gravest concern, and proposes to express it through their bank.', effect: '{target} earns 20% less for 8 turns', turns: 8, target: true, need: 0.5, you: { text: 'This Council views your conduct with the gravest concern, and proposes to express it through your bank.', effect: 'You earn 20% less for 8 turns' } },
  testban: { name: 'Test Ban Treaty', text: 'Whereas the sky has been on fire on more occasions than is customary, this Council proposes that it stop.', effect: 'Nuclear warheads cost double for 10 turns', turns: 10, need: 0.5 },
  openmarkets: { name: 'Open Markets Act', text: 'A proposal to remove tariffs, quotas, and the awkward silences between trading partners.', effect: 'Trade pacts pay 50% more for 10 turns', turns: 10, need: 0.5 },
  climate: { name: 'Emergency Climate Accord', text: 'Scientists have submitted a one-page report. It reads “PLEASE.”', effect: 'Everyone earns 10% less for 8 turns. Nuclear winter falls by 12 and recovers faster', turns: 8, need: 0.5 },
  ceasefire: { name: 'Global Ceasefire', text: 'All parties are invited to stop. Refreshments will be served.', effect: 'Every war on Earth ends, with a 5-turn truce', turns: 0, need: 0.6 },
  detente: { name: 'Détente Summit', text: 'A proposal that everyone step back from the button and describe one thing they like about each other.', effect: 'World tension falls by 25', turns: 0, need: 0.5 },
  chancellor: { name: 'Supreme Chancellor', text: 'A motion to end the age of nations and place the planet under a single, steady hand. The hand of {target}.', effect: '{target} wins the game. The candidate cannot vote, and abstentions count against', turns: 0, target: true, need: 0.62, you: { text: 'A motion to end the age of nations and place the planet under a single, steady hand. Yours.', effect: 'You win the game. You cannot vote, and abstentions count against you' } },
};
/** What a motion says and does, as read by `reader`. */
export function motion(resolution: string, target: FactionId | null, reader: FactionId): { text: string; effect: string } {
  const R = RESOLUTIONS[resolution]!;
  if (R.you && target === reader) return R.you;
  const name = target ? FACTIONS[target].name : '';
  return { text: R.text.replaceAll('{target}', name), effect: R.effect.replaceAll('{target}', name) };
}
export const COUNCIL_EVERY = 8;
export const CHANCELLOR_FROM = 32;
