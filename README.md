# Global Domination 2

A turn-based strategy browser game in the spirit of the classic mid-2000s Flash
world-domination games. Vanilla JavaScript + Canvas — **no frameworks, no build step**.

Pick 4 rival caricature leaders, then out-spend, out-scheme and out-nuke them across a
5-nation world map.

## How to play

- **Goal:** be the last leader standing, *or* control the majority of the world's resource
  sites for 5 consecutive turns. A nation is eliminated when its population hits zero or it
  is bankrupt with no income.
- **Turns:** you get **2 actions** per turn, then each AI leader takes 2 actions. Income
  comes from city taxes (scaled to population) and captured resource sites (oil, mines,
  industry). There is no natural population growth — propaganda is the only way to gain
  citizens.
- **Military:** rockets, bombers and submarines take two turns — *prepare* (visible to
  everyone), then next turn choose a payload (conventional / nuclear / bio) and a target
  city. Unlaunched prepared vehicles are wasted. Infantry is instant and cheap, and can
  capture resource sites. Aircraft carriers steam toward an enemy coast over several turns
  and strike repeatedly once in range — sink them at sea before they arrive.
- **Defense:** play Anti-Air / Anti-Rocket *on the turn an attack lands* to intercept it.
  Submarines can never be intercepted. Anti-Spy protection is passive.
- **Covert:** spies reveal enemy treasuries, stockpiles and plans (ⓘ on their portrait)
  and sometimes steal money or tech. Propaganda converts enemy citizens — or backfires.
- **Diplomacy:** opinion scores drive AI targeting. Gifts and missions buy friendship,
  which unlocks non-aggression pacts and joint pressure. Anyone can demand tribute under
  threat of attack — including you.
- **Development:** research bigger warheads, faster vehicles, better spies and defenses,
  and the late-game orbital satellite weapon that ignores all defenses.
- **Controls:** mouse only. Select an action, click a highlighted target, press **EXECUTE**.

## Run locally

```sh
npx serve
```

then open the printed URL — or simply open `index.html` in a browser (no server needed).

## Deploy on Vercel

1. Push this repo to GitHub.
2. Go to [vercel.com/new](https://vercel.com/new) and import the repository.
3. No settings needed — it's a static site served as-is. Click **Deploy**.

## License

MIT — see [LICENSE](LICENSE). All characters are original parodies; any resemblance to
actual politicians, living or voted out, is satirical.
