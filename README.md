# World Domination

Five islands. Two actions a turn. One red button.

A turn-based game for the browser about world leaders who should not have been given one. Tax your people, build rockets, buy peace, broadcast nonsense, and be the last nation with anybody left in it.

![A 50 megaton answer to a diplomatic note](docs/images/play.jpg)

It is a tribute to *World Domination 2*, the 2007 Flash game by Youda Games, rebuilt from scratch with new rules, art, sound and writing. It is not made by, or connected with, Youda Games, and contains nothing of theirs. All leaders and nations are invented.

## Play

```sh
npm install
npm run dev
```

Open the address it prints. You need Node 20.19 or newer, and a browser with WebGL 2. There are layouts for desktops, tablets and phones, upright and sideways.

## The game

Every nation has an island with five cities. People do not grow back. A city with nobody left in it is gone, and so is a nation with no cities.

Each turn you choose **two different actions** of nine and press **Confirm**. Your one to four rivals have chosen too, and everything happens at once.

| Action | |
|---|---|
| Resources | Collect taxes. More people, more money |
| Production | Build weapons, batteries, troops and spies |
| Technology | Learn one new thing |
| Mass media | Gain propaganda power, which fades |
| Propaganda | Move people from a rival city into yours. It can backfire |
| Diplomacy | Offer a truce or a gift, make a demand, spread a rumour |
| Defence | Raise batteries against rockets or aircraft, for this turn only |
| Direct attack | Send troops or a spy. They act this turn, and no battery stops them |
| Prepared attack | Put a rocket, aircraft, submarine or carrier on the ramp, where everyone can see it. Next turn, load it and launch it, or lose it |

The number on each portrait is what that leader thinks of you. It decides whom they aim at, and what they agree to.

The game saves itself every turn, in this browser only, and there are five slots of your own.

### Controls

| | |
|---|---|
| `1` to `9` | The nine actions |
| `Space` or `Enter` | Confirm the turn; hurry it along while it plays |
| `Esc` | Close what is open; skip to the end of the turn; menu |
| Drag, or `W` `A` `S` `D` | Move the map |
| Scroll, pinch, or `+` and `-` | Zoom |
| `Q` `E`, `0` | Turn the map, see everything |
| `H` `L` `M` | How to play, the log, sound on or off |
| Hold a finger on a button | What it does |

Everything can be done from the keyboard alone. Settings has text size, reduced motion, the speed of the show and the detail of the picture.

## Build and deploy

```sh
npm run build     # type-check, then write a static site to dist/
npm run preview   # serve that build locally
```

`dist/` is plain files with relative paths, so any static host will do. On Vercel, import the repository: `vercel.json` holds the settings.

## Working on it

```sh
npm test                          # rules, whole games, saves, wording
npm run sim -- 80 normal plain    # 80 games on Normal, with a simple player in the player's seat
```

| | |
|---|---|
| `src/core` | The rules and the rivals' heads. Pure, deterministic, plain JSON state |
| `src/content` | Leaders, weapons, icons |
| `src/render` | Islands, sea, weapons, explosions and camera |
| `src/ui` | The command centre |
| `src/audio` | The synthesiser, score and effects. There are no recordings |
| `src/game` | Turn flow, the show, saves, settings |

[docs/DESIGN.md](docs/DESIGN.md) explains the design.

## Credits

- Fonts, under the SIL Open Font License: Barlow, Barlow Condensed, Saira Stencil One, Share Tech Mono.
- Built with Three.js, Preact and Vite.

## License

MIT, see [LICENSE](LICENSE). Any resemblance to actual politicians, living or voted out, is satire.
