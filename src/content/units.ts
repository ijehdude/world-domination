export type LandUnit = 'infantry' | 'armor' | 'air' | 'titan';
export type SeaUnit = 'warship' | 'submarine' | 'carrier';
export type UnitType = LandUnit | SeaUnit;
export interface UnitInfo { name: string; plural: string; cost: number; rares: number; atk: number; def: number; hp: number; upkeep: number; oil: number; tech?: string; needs?: 'shipyard'; blurb: string }
export const LAND_UNITS: LandUnit[] = ['infantry', 'armor', 'air', 'titan'];
export const SEA_UNITS: SeaUnit[] = ['warship', 'submarine', 'carrier'];
export const UNITS: Record<UnitType, UnitInfo> = {
  infantry: { name: 'Infantry', plural: 'Infantry', cost: 20, rares: 0, atk: 2, def: 3, hp: 10, upkeep: 1, oil: 0, blurb: 'Cheap, stubborn, and the only unit that keeps the peace. Quells unrest where stationed.' },
  armor: { name: 'Armor', plural: 'Armor', cost: 45, rares: 0, atk: 5, def: 3.5, hp: 15, upkeep: 2, oil: 1, blurb: 'The breakthrough. Superb on plains and desert, unhappy in mountains and jungle.' },
  air: { name: 'Air Wing', plural: 'Air Wings', cost: 60, rares: 0, atk: 5, def: 3, hp: 10, upkeep: 3, oil: 1, blurb: 'Supports attacks two regions away, or flies strikes of its own. Never leaves home for good.' },
  titan: { name: 'Titan', plural: 'Titans', cost: 140, rares: 3, atk: 12, def: 11, hp: 42, upkeep: 5, oil: 1, tech: 'titans', blurb: 'Eleven storeys of walking argument. Ignores terrain. Does not ignore fuel bills.' },
  warship: { name: 'Warship', plural: 'Warships', cost: 55, rares: 0, atk: 4, def: 4.5, hp: 17, upkeep: 2, oil: 1, needs: 'shipyard', blurb: 'Holds the sea, opens it to your armies, and shells the shore for them.' },
  submarine: { name: 'Submarine', plural: 'Submarines', cost: 50, rares: 0, atk: 6, def: 2.5, hp: 10, upkeep: 2, oil: 1, needs: 'shipyard', blurb: 'Fires first. With the right technology, carries the missiles nobody can find.' },
  carrier: { name: 'Carrier', plural: 'Carriers', cost: 120, rares: 0, atk: 8, def: 5, hp: 30, upkeep: 4, oil: 2, tech: 'carriers', needs: 'shipyard', blurb: 'A moving airfield. Launches air strikes on any coast it can reach.' },
};

export type BuildingType = 'factory' | 'lab' | 'rig' | 'mine' | 'fort' | 'flak' | 'shipyard' | 'silo' | 'media' | 'spaceport';
export interface BuildingInfo { name: string; cost: number; rares: number; max: number; tech?: string; blurb: string; effect: string }
export const BUILDINGS: Record<BuildingType, BuildingInfo> = {
  factory: { name: 'Factory', cost: 70, rares: 0, max: 2, blurb: 'Makes money, among other things nobody asks about.', effect: '+7 funds a turn' },
  lab: { name: 'Research Lab', cost: 65, rares: 0, max: 1, blurb: 'Bright people, poor lighting.', effect: '+4 science a turn' },
  rig: { name: 'Oil Rig', cost: 50, rares: 0, max: 1, blurb: 'Drill, baby. Requires an oil field.', effect: '+2 oil a turn' },
  mine: { name: 'Deep Mine', cost: 60, rares: 0, max: 1, blurb: 'Rare earths, uranium, and one very old fossil. Requires a rares deposit.', effect: '+1 rares a turn' },
  fort: { name: 'Fortress', cost: 55, rares: 0, max: 3, blurb: 'Concrete is the sincerest form of diplomacy.', effect: '+30% defence per level' },
  flak: { name: 'Air Shield', cost: 70, rares: 0, max: 3, blurb: 'Shoots down aircraft, missiles and the occasional weather balloon.', effect: 'Intercepts aircraft and missiles' },
  shipyard: { name: 'Shipyard', cost: 60, rares: 0, max: 1, blurb: 'Coastal regions only.', effect: 'Builds ships' },
  silo: { name: 'Missile Silo', cost: 110, rares: 2, max: 2, tech: 'rocketry', blurb: 'A hole in the ground that everyone suddenly respects.', effect: '1 launch a turn per silo' },
  media: { name: 'Media Centre', cost: 55, rares: 0, max: 1, blurb: 'All the news that\u2019s fit to approve.', effect: '\u22124 unrest here, +1 influence' },
  spaceport: { name: 'Spaceport', cost: 160, rares: 5, max: 1, tech: 'orbital', blurb: 'One giant leap for whoever gets there first.', effect: 'Satellites and Project OLYMPUS' },
};
export const BUILDING_LIST = Object.keys(BUILDINGS) as BuildingType[];

export type MissileType = 'cruise' | 'nuke' | 'thermo' | 'plague';
export interface MissileInfo { name: string; cost: number; rares: number; tech: string; defcon: number; winter: number; tension: number; blurb: string; effect: string }
export const MISSILES: Record<MissileType, MissileInfo> = {
  cruise: { name: 'Cruise Missile', cost: 60, rares: 1, tech: 'rocketry', defcon: 4, winter: 0, tension: 3, blurb: 'The polite one.', effect: 'Kills a quarter of an army and wrecks a building' },
  nuke: { name: 'Nuclear Warhead', cost: 130, rares: 4, tech: 'fission', defcon: 2, winter: 6, tension: 12, blurb: 'You know this one.', effect: 'Kills 65% of an army, flattens buildings, irradiates the region' },
  thermo: { name: 'Thermonuclear MIRV', cost: 220, rares: 8, tech: 'mirv', defcon: 2, winter: 11, tension: 18, blurb: 'For when one city isn\u2019t the message.', effect: 'Kills 90%, and the fallout reaches the neighbours' },
  plague: { name: 'Contagion Payload', cost: 120, rares: 3, tech: 'contagion', defcon: 3, winter: 0, tension: 10, blurb: 'Strictly speaking, it launches itself.', effect: 'Spreads through armies and across borders. Any borders.' },
};
