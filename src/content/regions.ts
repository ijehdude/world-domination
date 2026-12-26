export type Terrain = 'plains' | 'forest' | 'mountains' | 'desert' | 'jungle' | 'arctic' | 'urban';
export type TheaterId = 'north_america' | 'south_america' | 'europe' | 'north_asia' | 'middle_east' | 'south_asia' | 'east_asia' | 'southeast_asia' | 'oceania' | 'north_africa' | 'sub_saharan';
export interface RegionInfo { id: string; name: string; theater: TheaterId; terrain: Terrain; industry: number; pop: number; oil: number; rares: number }

export const THEATERS: Record<TheaterId, { name: string; bonus: number }> = {
  north_america: { name: 'North America', bonus: 40 }, south_america: { name: 'South America', bonus: 25 }, europe: { name: 'Europe', bonus: 40 },
  north_asia: { name: 'Northern Asia', bonus: 25 }, middle_east: { name: 'Middle East', bonus: 30 }, south_asia: { name: 'South Asia', bonus: 15 },
  east_asia: { name: 'East Asia', bonus: 40 }, southeast_asia: { name: 'Southeast Asia', bonus: 20 }, oceania: { name: 'Oceania', bonus: 12 },
  north_africa: { name: 'North Africa', bonus: 15 }, sub_saharan: { name: 'Sub-Saharan Africa', bonus: 30 },
};

export const TERRAIN: Record<Terrain, { name: string; defense: number; armor: number; note: string }> = {
  plains: { name: 'Plains', defense: 0, armor: 1.15, note: 'Tank country' },
  forest: { name: 'Forest', defense: 0.12, armor: 0.95, note: 'Some cover' },
  mountains: { name: 'Mountains', defense: 0.3, armor: 0.75, note: 'A defender\u2019s dream' },
  desert: { name: 'Desert', defense: 0, armor: 1.1, note: 'Nowhere to hide' },
  jungle: { name: 'Jungle', defense: 0.2, armor: 0.75, note: 'Tanks sink, ambushes don\u2019t' },
  arctic: { name: 'Arctic', defense: 0.18, armor: 0.85, note: 'The cold takes its own tithe' },
  urban: { name: 'Urban', defense: 0.25, armor: 0.85, note: 'Street by street' },
};

// id | name | theater | terrain | industry 1-5 | population (millions) | oil 0-3 | rares 0-3
const T = `
alaska|Alaska|north_america|arctic|1|1|2|0
nunavut|Nunavut|north_america|arctic|1|1|0|1
western_canada|Western Canada|north_america|forest|2|12|2|0
laurentia|Laurentia|north_america|forest|3|26|0|1
greenland|Greenland|north_america|arctic|1|1|0|2
pacific_coast|Pacific Coast|north_america|urban|5|56|0|0
rockies|The Rockies|north_america|mountains|2|25|0|1
great_lakes|Great Lakes|north_america|plains|4|68|0|0
gulf_coast|Gulf Coast|north_america|plains|3|42|3|0
eastern_seaboard|Eastern Seaboard|north_america|urban|5|75|0|0
southeast|The Southeast|north_america|forest|3|75|0|0
mexico|Mexico|north_america|desert|3|130|1|0
central_america|Central America|north_america|jungle|1|52|0|0
caribbean|Caribbean|north_america|jungle|1|44|0|0
new_granada|New Granada|south_america|jungle|2|70|1|0
orinoco|Orinoco|south_america|jungle|1|31|3|0
altiplano|Altiplano|south_america|mountains|2|46|0|2
amazonia|Amazonia|south_america|jungle|1|22|0|1
nordeste|Nordeste|south_america|plains|2|57|0|0
sao_paulo|S\u00e3o Paulo|south_america|urban|4|130|1|0
la_plata|La Plata|south_america|plains|3|55|0|0
patagonia|Patagonia|south_america|mountains|1|22|0|1
british_isles|British Isles|europe|urban|4|73|1|0
iberia|Iberia|europe|mountains|3|58|0|0
france|France|europe|plains|5|98|0|0
rhineland|Rhineland|europe|urban|5|112|0|0
italy|Italia|europe|mountains|3|60|0|0
scandinavia|Scandinavia|europe|arctic|3|22|2|0
baltica|Baltica|europe|forest|2|12|0|0
vistula|Vistula|europe|plains|3|53|0|0
balkans|Balkans|europe|mountains|2|60|0|0
dnieper|Dnieper|europe|plains|3|52|0|1
muscovy|Muscovy|north_asia|urban|4|70|0|0
urals|Urals|north_asia|mountains|3|40|1|1
west_siberia|West Siberia|north_asia|arctic|2|18|3|0
central_siberia|Central Siberia|north_asia|forest|1|9|0|2
yakutia|Yakutia|north_asia|arctic|1|1|0|1
amur|Amur|north_asia|forest|1|5|1|0
kazakhstan|Kazakh Steppe|north_asia|plains|2|20|2|1
gobi|Gobi|north_asia|desert|1|28|0|2
anatolia|Anatolia|middle_east|mountains|3|86|0|0
caucasus|Caucasus|middle_east|mountains|2|32|2|0
mesopotamia|Mesopotamia|middle_east|desert|2|95|3|0
arabia|Arabia|middle_east|desert|3|50|3|0
hadhramaut|Hadhramaut|middle_east|desert|1|40|1|0
persia|Persia|middle_east|mountains|3|90|3|0
transoxiana|Transoxiana|middle_east|desert|1|60|1|1
hindu_kush|Hindu Kush|middle_east|mountains|1|42|0|1
indus|Indus Valley|south_asia|desert|2|240|0|0
ganges|Ganges Plain|south_asia|plains|4|700|0|0
deccan|Deccan|south_asia|urban|4|560|0|0
bengal|Bengal|south_asia|jungle|2|330|0|0
tibet|Tibetan Plateau|east_asia|mountains|1|10|0|2
tarim|Tarim Basin|east_asia|desert|1|26|1|1
north_china|North China|east_asia|urban|5|420|0|0
manchuria|Manchuria|east_asia|forest|3|98|1|0
yangtze|Yangtze Delta|east_asia|urban|5|330|0|0
sichuan|Sichuan|east_asia|mountains|3|230|0|1
pearl_river|Pearl River|east_asia|urban|4|330|0|0
korea|Korea|east_asia|mountains|4|78|0|0
japan|Japan|east_asia|urban|5|123|0|0
formosa|Formosa|east_asia|urban|3|23|0|1
siam|Siam|southeast_asia|jungle|2|125|0|0
indochina|Indochina|southeast_asia|jungle|2|123|0|0
malacca|Malacca|southeast_asia|urban|4|90|1|0
borneo|Borneo|southeast_asia|jungle|1|25|2|0
java|Java|southeast_asia|jungle|3|175|0|0
philippines|Philippines|southeast_asia|jungle|2|117|0|0
new_guinea|New Guinea|oceania|jungle|1|15|0|2
western_australia|Western Australia|oceania|desert|2|3|0|3
queensland|Queensland|oceania|desert|2|6|1|1
new_south_wales|New South Wales|oceania|urban|3|19|0|0
new_zealand|New Zealand|oceania|mountains|2|5|0|0
maghreb|Maghreb|north_africa|desert|2|97|2|0
libya|Libya|north_africa|desert|1|7|3|0
egypt|Egypt|north_africa|desert|3|110|0|0
nubia|Nubia|north_africa|desert|1|60|1|0
sahel|Sahel|north_africa|desert|1|100|0|2
horn_of_africa|Horn of Africa|sub_saharan|mountains|1|155|0|0
gold_coast|Gold Coast|sub_saharan|jungle|2|130|0|0
niger_delta|Niger Delta|sub_saharan|jungle|3|250|3|0
congo|Congo Basin|sub_saharan|jungle|1|115|0|3
great_rift|Great Rift|sub_saharan|mountains|2|185|0|0
angola|Angola|sub_saharan|plains|1|57|2|1
zambezi|Zambezi|sub_saharan|plains|1|70|0|1
cape|The Cape|sub_saharan|plains|3|65|0|2
kalahari|Kalahari|sub_saharan|desert|1|5|0|2
madagascar|Madagascar|sub_saharan|jungle|1|32|0|1
`;
export const REGION_LIST: RegionInfo[] = T.trim().split('\n').map((l) => { const [id, name, theater, terrain, ind, pop, oil, rares] = l.split('|') as string[]; return { id: id!, name: name!, theater: theater as TheaterId, terrain: terrain as Terrain, industry: +ind!, pop: +pop!, oil: +oil!, rares: +rares! }; });
export const REGION: Record<string, RegionInfo> = Object.fromEntries(REGION_LIST.map((r) => [r.id, r]));

export const SEA_NAMES: Record<string, string> = {
  beaufort_sea: 'Beaufort Sea', barents_sea: 'Barents Sea', laptev_sea: 'Laptev Sea', labrador_sea: 'Labrador Sea', norwegian_sea: 'Norwegian Sea', north_sea: 'North Sea', north_atlantic: 'North Atlantic', sargasso_sea: 'Sargasso Sea', caribbean_sea: 'Caribbean Sea', central_atlantic: 'Central Atlantic', west_mediterranean: 'Western Mediterranean', east_mediterranean: 'Eastern Mediterranean', black_sea: 'Black Sea', gulf_of_guinea: 'Gulf of Guinea', argentine_sea: 'Argentine Sea', cape_basin: 'Cape Basin', red_sea: 'Red Sea', arabian_sea: 'Arabian Sea', bay_of_bengal: 'Bay of Bengal', indian_ocean: 'Indian Ocean', mozambique_channel: 'Mozambique Channel', java_sea: 'Java Sea', australian_bight: 'Australian Bight', south_china_sea: 'South China Sea', east_china_sea: 'East China Sea', sea_of_japan: 'Sea of Japan', philippine_sea: 'Philippine Sea', north_pacific: 'North Pacific', bering_sea: 'Bering Sea', california_basin: 'California Basin', central_pacific: 'Central Pacific', peru_basin: 'Peru Basin', south_pacific: 'South Pacific', coral_sea: 'Coral Sea', southern_ocean: 'Southern Ocean',
};
