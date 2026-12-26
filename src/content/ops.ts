import type { CovertOp } from '../core/types';

export interface OpInfo {
  name: string;
  cost: number;
  chance: number;
  needs?: 'region' | 'other';
  blurb: string;
  effect: string;
}

export const OPS: Record<CovertOp, OpInfo> = {
  infiltrate: { name: 'Infiltrate', cost: 5, chance: 0.78, blurb: 'A new intern starts Monday. Excellent references. All of them us.', effect: 'See all their regions for 8 turns, and +10% to later operations against them' },
  embezzle: { name: 'Embezzle', cost: 8, chance: 0.58, blurb: 'It is not theft if you use a spreadsheet.', effect: 'Move a fifth of their treasury into yours' },
  sabotage: { name: 'Sabotage', cost: 10, chance: 0.55, needs: 'region', blurb: 'Faulty wiring. Tragic. Again.', effect: 'Destroy one building in a region' },
  incite: { name: 'Incite Unrest', cost: 10, chance: 0.6, needs: 'region', blurb: 'The people have legitimate grievances. We printed them.', effect: '+35 unrest in a region. At 80 it may revolt' },
  steal: { name: 'Steal Technology', cost: 13, chance: 0.5, blurb: 'Research and development, minus the research.', effect: 'Gain 60% of the cost of a technology they have and you do not' },
  frame: { name: 'False Flag', cost: 14, chance: 0.5, needs: 'other', blurb: 'We found your enemy’s passport at the scene. We also printed it.', effect: 'They blame a third power for an outrage. Their relationship collapses' },
  decapitate: { name: 'Decapitate', cost: 22, chance: 0.4, blurb: 'The general has decided to spend less time with everybody.', effect: 'Their command loses 2 Orders next turn' },
};
export const OP_LIST = Object.keys(OPS) as CovertOp[];
export const AGENT_REST = 3;
