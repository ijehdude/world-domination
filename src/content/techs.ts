export type BranchId = 'land' | 'sky' | 'strategic' | 'industry' | 'shadow';
export interface TechInfo { id: string; name: string; branch: BranchId; tier: number; cost: number; effect: string; quote: string; also?: string }
export const BRANCHES: Record<BranchId, { name: string; blurb: string }> = {
  land: { name: 'Ground Doctrine', blurb: 'Armies, orders and very large robots' }, sky: { name: 'Air & Sea', blurb: 'Reach any coast, own any sky' }, strategic: { name: 'Strategic Command', blurb: 'Missiles, shields and last words' }, industry: { name: 'Industry', blurb: 'Money, oil, rares and orbit' }, shadow: { name: 'Shadow & Society', blurb: 'Agents, influence and obedience' },
};
const COST = [0, 45, 90, 150, 230, 330, 450];
const t = (branch: BranchId, tier: number, id: string, name: string, effect: string, quote: string, also?: string): TechInfo => ({ id, name, branch, tier, cost: COST[tier]!, effect, quote, also });
export const TECHS: TechInfo[] = [
  t('land', 1, 'combined_arms', 'Combined Arms', '+15% attack when infantry and armor fight together', 'It turns out tanks go further when someone checks the bushes.'),
  t('land', 2, 'general_staff', 'General Staff', '+1 Order every turn', 'Forty officers, one plan, no survivors in the meeting.'),
  t('land', 3, 'blitz', 'Blitz Doctrine', 'Armor +10% attack, and victorious armor can act again this turn', 'Stop only for petrol, and only if it\u2019s theirs.'),
  t('land', 4, 'powered_infantry', 'Powered Infantry', 'Infantry +30% attack and defence', 'The suit weighs 90 kilos. The confidence weighs nothing.'),
  t('land', 5, 'network', 'Networked Command', '+1 Order every turn and +10% to all land combat', 'Every soldier sees everything. Several have asked to stop.'),
  t('land', 6, 'titans', 'Titan Program', 'Unlocks Titans', 'Procurement asked if it needed to be that tall. It did.'),
  t('sky', 1, 'jet_age', 'Air Superiority', 'Air Wings +25% in combat and harder to shoot down', 'Whoever owns the sky decides what the ground is called.'),
  t('sky', 2, 'carriers', 'Carrier Groups', 'Unlocks Carriers', 'Four and a half acres of sovereign disagreement.'),
  t('sky', 3, 'marines', 'Amphibious Doctrine', 'No penalty when attacking from the sea, and shore bombardment is doubled', 'The beach is not the problem. The beach was never the problem.'),
  t('sky', 4, 'precision', 'Precision Munitions', 'Air strikes deal 40% more damage and always hit a building', 'We can now put it through a window. Legal asks whose.'),
  t('sky', 5, 'stealth', 'Stealth Wings', 'Air strikes are intercepted half as often and reach one region further', 'We\u2019ve lost sight of the budget, too.'),
  t('sky', 6, 'swarms', 'Autonomous Swarms', '+20% attack for every unit, and Air Wings cost no upkeep', 'They voted. We are allowed to stay.'),
  t('strategic', 1, 'rocketry', 'Rocketry', 'Unlocks Missile Silos and Cruise Missiles', 'What goes up must come down on somebody.'),
  t('strategic', 2, 'fission', 'Nuclear Fission', 'Unlocks Nuclear Warheads', 'The physicists cried. The accountants did not.'),
  t('strategic', 3, 'interceptors', 'Interceptor Grid', 'Air Shields stop 20% more, and half-protect neighbouring regions', 'Hitting a bullet with a bullet, then invoicing for both.'),
  t('strategic', 4, 'slbm', 'Silent Deterrent', 'Every Submarine can launch a missile, undetected until it does', 'Somewhere out there is an address you cannot bomb.'),
  t('strategic', 5, 'mirv', 'MIRV Warheads', 'Unlocks Thermonuclear MIRVs', 'One missile. Several opinions.'),
  t('strategic', 6, 'lance', 'Orbital Lance', 'A Spaceport can fire a beam from orbit every 3 turns. Nothing stops it', 'It has one button. It is a very nice button.', 'orbital'),
  t('industry', 1, 'automation', 'Automation', '+10% funds from every region', 'The robots took the jobs. The jobs were terrible.'),
  t('industry', 2, 'drilling', 'Deep Drilling', '+1 oil from every oil region', 'We went past \u201Cfar enough\u201D around Tuesday.'),
  t('industry', 3, 'refining', 'Rare Earth Refining', '+1 rares from every rares region', 'Seventeen elements nobody can pronounce and everybody will fight for.'),
  t('industry', 4, 'megafactories', 'Megafactories', 'Factories earn 60% more', 'The factory now has its own weather.'),
  t('industry', 5, 'fusion', 'Fusion Power', 'Oil upkeep halved and +10% funds from every region', 'Always thirty years away. It has now been thirty years.'),
  t('industry', 6, 'orbital', 'Orbital Industry', 'Unlocks Spaceports, satellites and Project OLYMPUS', 'From up here you can\u2019t see the borders. We are working on that.'),
  t('shadow', 1, 'tradecraft', 'Tradecraft', '+1 agent and better odds on every operation', 'Rule one: there is no rule one. Who told you there was?'),
  t('shadow', 2, 'mass_media', 'Mass Media', '\u22122 unrest everywhere each turn, +2 influence', 'We asked the people what they think. Then we told them.'),
  t('shadow', 3, 'cyber', 'Cyber Warfare', 'Operations far more likely to succeed; stolen technology comes complete', 'Their password was \u201Cpassword1\u201D. The 1 was for security.'),
  t('shadow', 4, 'counterintel', 'Counter-Intelligence', 'Enemy operations against you fail far more often', 'We found eleven spies. Nine of them were ours.'),
  t('shadow', 5, 'contagion', 'Synthetic Biology', 'Unlocks Contagion Payloads; your own armies are immune', 'The ethics board has been replaced by a smaller, quieter board.'),
  t('shadow', 6, 'panopticon', 'Panopticon', 'See every army on Earth, +1 agent, and conquered regions settle twice as fast', 'You have nothing to fear. We checked.'),
];
export const TECH: Record<string, TechInfo> = Object.fromEntries(TECHS.map((x) => [x.id, x]));
export const techAt = (b: BranchId, tier: number) => TECHS.find((x) => x.branch === b && x.tier === tier)!;
