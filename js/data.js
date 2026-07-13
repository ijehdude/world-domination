'use strict';
/* Global Domination 2 — static data: leaders, geometry, costs, research. */
var DATA = (function () {

  // ---- Leader roster (original parody caricatures of 2000s world leaders) ----
  const LEADERS = [
    { id: 'tex', name: 'Tex W. Marshall', country: 'Novamerica', personality: 'aggressive',
      color: '#3f6fd4', desc: 'Shoot-first cowboy president. Believes every problem is nail-shaped.',
      face: { skin: '#f0c49a', hair: '#7a5c3e', hairStyle: 'side', facial: 'none', acc: 'cowboy', eyes: 'plain', mouth: 'smirk', suit: '#2b3a5e', tie: '#a41f1f' } },
    { id: 'vlad', name: 'Vladimir Bearov', country: 'Rusgard', personality: 'sneaky',
      color: '#b02f2f', desc: 'Ice-cold ex-spymaster. Smiles only when your treasury goes missing.',
      face: { skin: '#e9c3a4', hair: '#c9b89a', hairStyle: 'thin', facial: 'none', acc: 'none', eyes: 'narrow', mouth: 'stern', suit: '#23262b', tie: '#5b6d8f' } },
    { id: 'bok', name: 'Marshal Bok', country: 'Chosunia', personality: 'aggressive',
      color: '#c25a9e', desc: 'Reclusive marshal with a rocket hobby and a short fuse.',
      face: { skin: '#f2cf9f', hair: '#1c1c1c', hairStyle: 'bouffant', facial: 'none', acc: 'none', eyes: 'glasses', mouth: 'frown', suit: '#4a4f3d', tie: 'none' } },
    { id: 'tony', name: 'Tony Flair', country: 'Britannia', personality: 'diplomatic',
      color: '#3fa0d4', desc: 'Grinning prime minister. Will charm you, then invoice you.',
      face: { skin: '#f3cdaa', hair: '#6b503a', hairStyle: 'side', facial: 'none', acc: 'none', eyes: 'plain', mouth: 'grin', suit: '#31435f', tie: '#7a1f2b' } },
    { id: 'jacques', name: 'Jacques Escargot', country: 'Fromagia', personality: 'diplomatic',
      color: '#7a5fd4', desc: 'Elegant statesman. Prefers a strongly worded letter — and a backup fleet.',
      face: { skin: '#eec2a0', hair: '#3a3a3a', hairStyle: 'slick', facial: 'moustache', acc: 'none', eyes: 'plain', mouth: 'stern', suit: '#3b3f6e', tie: '#d4b23f' } },
    { id: 'greta', name: 'Greta Sturm', country: 'Rhinelandia', personality: 'defensive',
      color: '#d49a3f', desc: 'Unflappable chancellor. Her bunkers have bunkers.',
      face: { skin: '#f2cba6', hair: '#a8743f', hairStyle: 'bob', facial: 'none', acc: 'none', eyes: 'plain', mouth: 'flat', suit: '#7a2f3f', tie: 'none' } },
    { id: 'silvio', name: 'Silvio Fortissimo', country: 'Pastalia', personality: 'sneaky',
      color: '#3fb06f', desc: 'Media tycoon turned premier. Owns every channel, including yours.',
      face: { skin: '#e0a878', hair: '#22201e', hairStyle: 'slickback', facial: 'none', acc: 'none', eyes: 'plain', mouth: 'grin', suit: '#1e2430', tie: '#b0b6c4' } },
    { id: 'fidel', name: 'Comandante Cigarro', country: 'Isla Grande', personality: 'defensive',
      color: '#4f8f3f', desc: 'Bearded veteran of a hundred embargoes. Never surrenders, rarely attacks.',
      face: { skin: '#e3b98f', hair: '#5c5c56', hairStyle: 'none', facial: 'fullbeard', acc: 'cap', eyes: 'plain', mouth: 'stern', suit: '#3d4a33', tie: 'none' } },
    { id: 'hugo', name: 'Hugo Caudillo', country: 'Bolivaria', personality: 'aggressive',
      color: '#d4523f', desc: 'Booming populist. Gives four-hour speeches and two-minute warnings.',
      face: { skin: '#d9a375', hair: '#26221f', hairStyle: 'buzz', facial: 'none', acc: 'beret', eyes: 'plain', mouth: 'grin', suit: '#7a2f2f', tie: 'none' } },
    { id: 'mirage', name: 'Colonel Mirage', country: 'Saharistan', personality: 'sneaky',
      color: '#c4a03f', desc: 'Desert strongman in mirrored aviators. Nobody has seen his eyes since 1986.',
      face: { skin: '#d9a878', hair: '#1e1a17', hairStyle: 'none', facial: 'none', acc: 'peaked', eyes: 'aviator', mouth: 'flat', suit: '#6e5a2f', tie: 'none' } },
  ];

  const PLAYER_LEADER = {
    id: 'you', name: 'The Commander', country: 'Libertania', personality: 'player',
    color: '#2fb3a8', desc: 'You. Destined ruler of the world (pending).',
    face: { skin: '#e8b98c', hair: '#2e2a26', hairStyle: 'buzz', facial: 'none', acc: 'none', eyes: 'plain', mouth: 'stern', suit: '#2a2a2a', tie: '#c9a227' },
  };

  // ---- World geometry (canvas 1280 x 640). Slot 0 is always the player. ----
  const SLOTS = [
    { cx: 218, cy: 320, r: 152, seed: 3 },
    { cx: 648, cy: 148, r: 126, seed: 11 },
    { cx: 1066, cy: 186, r: 132, seed: 23 },
    { cx: 1014, cy: 498, r: 132, seed: 41 },
    { cx: 520, cy: 512, r: 126, seed: 57 },
  ];
  // Relative positions inside a landmass (fractions of r).
  const CITY_OFFSETS = [
    [0.02, -0.40], [-0.46, -0.02], [0.44, -0.06], [-0.16, 0.42], [0.34, 0.42],
  ];
  const SITE_OFFSETS = [[-0.30, -0.44], [0.55, 0.24], [-0.52, 0.36]];
  const SITE_TYPES = ['oil', 'mine', 'industry'];
  const START_POPS = [9, 7, 5, 4, 3]; // millions, capital first

  const SITE_INFO = {
    oil:      { name: 'Oil Field',   income: 400 },
    mine:     { name: 'Mine',        income: 300 },
    industry: { name: 'Industry',    income: 350 },
  };
  const TAX_PER_MILLION = 40;
  const START_TREASURY = 3000;

  // ---- City name generator (deterministic, cheap 2000s-atlas flavour) ----
  const SYL_A = ['Nor', 'Vel', 'San', 'Kar', 'Bel', 'Tor', 'Mar', 'Ost', 'Gran', 'Port'];
  const SYL_B = ['ta', 'go', 'vi', 'den', 'burg', 'grad', 'ford', 'mouth', 'ovo', 'lina'];
  function cityName(slot, i, country) {
    if (i === 0) return country.split(' ')[0] + ' City';
    const a = SYL_A[(slot * 5 + i * 3) % SYL_A.length];
    const b = SYL_B[(slot * 7 + i * 5) % SYL_B.length];
    return a + b;
  }

  // ---- Costs ----
  const COSTS = {
    gi: 300,
    rocket: 600, bomber: 500, sub: 900,
    carrier: 2000, attackCarrier: 800,
    shieldAir: 400, shieldRocket: 500,
    antiSpy: 800, spy: 400,
    prop: [500, 1200, 2500],
    giftS: 500, giftL: 1500, mission: 300, pact: 200, pressure: 400,
    satShot: 2500,
  };

  const PAYLOADS = {
    conv:   { name: 'Conventional Warhead', cost: 200,  dmg: [1, 2],   req: null },
    nuke5:  { name: '5 Mt Nuclear Warhead',  cost: 1200, dmg: [3, 5],   req: 'nuke5',  nuke: true },
    nuke10: { name: '10 Mt Nuclear Warhead', cost: 2000, dmg: [6, 9],   req: 'nuke10', nuke: true },
    nuke25: { name: '25 Mt Nuclear Warhead', cost: 3200, dmg: [10, 15], req: 'nuke25', nuke: true },
    bio:    { name: 'Bio Agent',             cost: 1500, pct: 0.35,     req: 'bio',    bio: true },
  };

  const RESEARCH = {
    nuke5:     { name: 'Nuclear Program I',  cost: 1500, turns: 2, req: null,     desc: 'Unlocks 5 Mt nuclear warheads.' },
    nuke10:    { name: 'Nuclear Program II', cost: 2500, turns: 3, req: 'nuke5',  desc: 'Unlocks 10 Mt nuclear warheads.' },
    nuke25:    { name: 'Nuclear Program III', cost: 4000, turns: 4, req: 'nuke10', desc: 'Unlocks 25 Mt nuclear warheads.' },
    bio:       { name: 'Bio Weapons Lab',    cost: 2000, turns: 3, req: null,     desc: 'Unlocks bio agent payloads (kills a share of a city).' },
    vehicles:  { name: 'Advanced Propulsion', cost: 1800, turns: 3, req: null,    desc: 'Carriers move twice as fast; your strikes are harder to intercept.' },
    spytech:   { name: 'Espionage Academy',  cost: 1200, turns: 2, req: null,     desc: 'Better spies and propaganda teams.' },
    defense:   { name: 'Defense Grid',       cost: 1600, turns: 2, req: null,     desc: 'Anti-Air / Anti-Rocket never miss and cost half price.' },
    satellite: { name: 'Orbital Satellite Weapon', cost: 6000, turns: 6, req: 'nuke10', desc: 'Late-game superweapon. Ignores ALL defenses.' },
  };

  const PERSONALITY_LABEL = {
    aggressive: 'Aggressive', diplomatic: 'Diplomatic', sneaky: 'Sneaky', defensive: 'Defensive', player: 'You',
  };

  return {
    LEADERS, PLAYER_LEADER, SLOTS, CITY_OFFSETS, SITE_OFFSETS, SITE_TYPES,
    START_POPS, SITE_INFO, TAX_PER_MILLION, START_TREASURY,
    COSTS, PAYLOADS, RESEARCH, PERSONALITY_LABEL, cityName,
  };
})();
if (typeof module !== 'undefined') module.exports = DATA;
