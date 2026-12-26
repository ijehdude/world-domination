# World Domination: design

Eight powers, one planet, 88 regions, 35 seas. Turn-based grand strategy on a living 3D Earth, told with a straight face and a black sense of humour.

## Pillars
1. **Every turn is a decision, not a chore.** Economy is free to manage, but *Orders* (3 to 7 a turn) limit offensives. This keeps the "two actions a turn" tension of the original prototype and stops large empires steamrolling.
2. **You can always see why.** Battle odds, treaty reasoning, income and unrest are all itemised before you commit.
3. **The world escalates.** Expansion gives way to rivalry, then to brinkmanship. Tension drives DEFCON; DEFCON unlocks the weapons; the weapons bring nuclear winter, which everyone can lose to.
4. **Leaders are characters.** They remember, bluff, sulk, betray and gloat.

## Turn
Player, then each rival, then the world: strikes land, income arrives, unrest moves, events fire. One turn is one month, starting January 2061.

## Resources
Funds ($), Oil (upkeep for anything with an engine), Rares (missiles, mechs, orbit), Science (research), Influence (diplomacy, covert work, peaceful annexation), Orders. Oil and Rares fill a limited store (150 and 80), so a hoard has to be spent or sold.

## War
Units: Infantry, Armor, Air Wing, Titan; Warship, Submarine, Carrier. Attacks come from any adjacent region, across straits, or over a sea you control. Units may redeploy anywhere through connected friendly ground, but moving uses up their turn. Win a battle and the survivors occupy.
Terrain, forts, militia, combined arms, air support, shore bombardment and technology all modify strength. An army you cannot see shows as "?", and so does the number of submarines in a rival fleet: you know they are there, because they close the sea to you, but not how many.

## Treaties
Ending a pact or an alliance gives two turns' notice, and striking before it runs out is a betrayal that everyone remembers. Peace brings a truce, which an ally's call to war does not override. An offer lapses when your turn ends, but silence is an answer to a threat and to an ally who asks for help: it counts as a refusal.

## The bomb
Missiles launch on your turn and land at the end of the round, so the victim gets one turn to answer. Interceptors roll per missile. Nukes unlock at DEFCON 2. Each detonation deepens nuclear winter; at 100% nobody wins.

## Winning
Conquest (hold a set share of regions), Resource Hegemony (50% of world oil and rares for 5 turns), Project OLYMPUS (science), Supreme Chancellor (World Council vote), or last power standing.

## Code map
- `src/core` pure deterministic rules. State is plain JSON; everything goes through `apply(state, command) -> GameEvent[]`.
- `src/ai` turns state into commands. It plays by the same rules as the player.
- `src/content` data and writing. `src/render` the Earth. `src/ui` Preact interface. `src/audio` synthesised score and effects. `src/game` glue: controller, director (turns events into cinema), tutorial, saves.
- One stylesheet, `src/ui/small.css`, holds every layout for small, short and narrow windows. Its limits are written for normal text and are rescaled when the text size changes (`src/game/settings.ts`), so ask about the window through `media()` or `useMedia()` and never `matchMedia`.
- `src/ui/keys.ts` is the whole keyboard, including Tab, because Safari skips buttons by default.
- `tools/earth` offline geodata pipeline; `tools/sim.ts` headless balance simulator.
