# World Domination: design

Five islands, five leaders, two actions a turn, one winner. A tribute to Youda Games' *World Domination 2* (2007): its shape, with new rules, numbers, art and jokes.

## Pillars
1. **Two actions are never enough.** Every turn is one hard choice, made in seconds.
2. **Everyone shows their cards at once.** Orders are secret, then the whole turn plays out together. You are always guessing.
3. **The ramp is public.** Big weapons take two turns, and everyone can see them coming. That is where bluffing, defence and diplomacy come from.
4. **People do not grow back.** The only way up is to talk other people's citizens into moving.
5. **Leaders are characters.** They have an opinion of you, act on it, and say so.

## A turn
Plans are made at the same time and carried out in this order. What comes earlier helps what comes later, so taxes pay for this turn's weapons, and something learned can be built at once.

1. Resources, technology, production, mass media
2. Defence batteries go up
3. Launches, then new weapons onto the ramps
4. Troops and spies
5. Sickness from earlier turns
6. Propaganda, then diplomacy
7. Opinions cool down, media fades by 4, truces run out, the fallen are counted

An order is sound if it was sound when it was given. If its city is gone by the time it arrives, it goes on to the largest city left. If nobody is left at all, it comes home and nothing is used up.

A weapon on the ramp that is not launched is lost. Money never falls below $8 M, so nobody is left with nothing to do.

## Weapons
- **Rockets, warheads and bio loads** come in 10, 25, 50 and 95 megatons. A rocket lifts up to its own size.
- **Warheads** kill at once. **Bio loads** kill fewer, then go on for three turns, and from 25 megatons up they shut a department or two for a turn.
- **Aircraft** lift more for less, and need anti-air instead of anti-rocket. **Submarines** and **satellites** cannot be stopped. A **carrier** strikes three times.
- **Troops** kill a little, at once, and cannot be stopped. **Spies** open a rival's books, and bring back money, a weapon or its plans.

## Rivals
`src/core/ai.ts` lists everything a nation could do, gives each idea a weight, and picks the best two that fit together. Leaders differ in habits (war, media, spies, talk, science, favourite weapon). They aim at whoever they dislike, and at whoever is running away with it. They follow the player's rules, except that the difficulty changes what everybody starts with, how much money people bring in, how well rivals judge a threat, and how much they pick on the player.

`npm run sim` plays whole games. The marks to keep, with four rivals, for somebody who plays simply: about 50% on Easy, 25% on Normal, 8% on Hard. Leaders should win about equally often as rivals.

## The show
The rules return a list of events. `src/game/director.ts` plays the ones the player may know about (`seen` in `words.ts`) as a film. `src/game/reveal.ts` applies each event to the picture on the console as it is seen. A test adds up all of them, over whole games, and checks that they come to what the rules decided.

The result is saved before the show starts, so closing the page halfway neither loses a turn nor undoes one. Dice are part of the save, so a reload plays out the same way again.

## Look
A riveted steel console around a bright, toy-like map. Amber readouts are the player's own numbers. Red letters are messages. The one red button is Confirm. Each turn moves the clock: morning, noon, dusk, night.

Everything is made in code: the islands from noise and a list of features for each land, the cities from their population, the music and effects by a synthesiser.

## Notes for whoever changes this
- State is plain JSON. Go through `copy` before changing a game.
- `src/ui/small.css` holds every layout for small, short and narrow windows. Its limits are written for normal text and are rescaled when the text size changes (`src/game/settings.ts`).
- Numbers on the map shrink when cities are closer together than 62 pixels, and below 32 they are left out: names and rings stay, and the map itself takes the taps. Both limits are in `Labels` in `src/ui/console.tsx`.
- `src/ui/keys.ts` is the whole keyboard, including Tab, because Safari skips buttons by default.
- `src/render/sharpness.ts` lowers the resolution when frames come too slowly, and brings it back when it did not help.
- In development, `?me=atlantic&turns=12&seed=3` starts a game twelve turns in, and the game's modules are on `window`.
