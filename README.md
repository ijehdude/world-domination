# World Domination

Eight powers, one planet, very few adults in the room.

A turn-based grand strategy game on a living 3D Earth, for the browser. Conquer it, buy it, bribe it, vote yourself in charge of it, or make sure nobody else gets it.

![A game in progress over Europe](docs/images/play.jpg)

## Play

```sh
npm install
npm run dev
```

Open the address it prints. You need Node 20.19 or newer, and a browser with WebGL 2. It has been tested on the engines behind Safari and Chrome, and has layouts for tablets and phones, upright and sideways.

## The game

- **88 regions and 35 seas** on a real Earth, with terrain, cities at night, weather and borders that follow your armies.
- **Eight powers**, each with its own leader, strengths, personality and long memory. Rivals play by the same rules as you do.
- **Five ways to win:** conquest, control of the world's oil and rares, Project OLYMPUS, election as Supreme Chancellor, or being the last one left. Nuclear winter is the way everyone loses.
- **Orders** are the heart of a turn. Building, recruiting, moving, research and talking cost no Orders. Attacks, air strikes and naval battles each take an Order, and you start with three.
- **Nothing is hidden.** Battle odds, treaty decisions, income and unrest all show their reasons before you commit.
- **Six scenarios**, from four years of nervous peace to a war against all seven rivals at once.
- **Sound with no recordings.** The score and every effect are synthesised as you play, and the orchestra gets more worried as the world does.

An adviser called ARGUS explains the first few turns, and "Show me" takes you to whatever it is talking about. The Codex (press `H`) covers everything else.

### Controls

| | |
|---|---|
| Drag, scroll or pinch | Turn the globe, move closer |
| Click or tap | Select a region, sea or fleet; a red region opens an attack plan |
| Hold a finger on a button | What it does, and why it may be refusing |
| Right-click | Send the selected army there |
| `Space` | End turn |
| `Tab` | Next army or fleet with something to do |
| `1` to `6` | Diplomacy, Research, Economy, Shadow, Arsenal, Council |
| `F` `L` `H` `M` | Your capital, Chronicle, Codex, mute |
| `Z` | Undo the last order that has not touched a rival |
| `Esc` | Cancel, close or pause |

Everything can also be done from the keyboard alone: `Enter` steps into the open panel, `Tab` and the arrows move around it, and while you are choosing a target `Tab` goes through the places in reach and `Enter` takes one.

Settings has text size (the layout and the map follow it), reduced motion, emblems on the map for players who cannot rely on colour, battle speed and picture detail. The game saves itself every turn, in this browser only, and there are five slots of your own. Starting another game offers to keep the one in progress.

## Build and deploy

```sh
npm run build     # type-check, then write a static site to dist/
npm run preview   # serve that build locally
```

`dist/` is plain files with relative paths, so any static host will do. On Vercel, import the repository: `vercel.json` holds the settings.

## Working on it

```sh
npm test                                        # rules, scenarios, drawing resolution
npm run sim -- --games 24 --turns 60 --workers 4  # AI against AI, for balance
```

| | |
|---|---|
| `src/core` | The rules. Pure, deterministic, plain JSON state |
| `src/ai` | Rivals: reads the state, returns commands |
| `src/content` | Powers, regions, units, technologies, events, scenarios |
| `src/render` | The Earth, units, effects and camera |
| `src/ui` | The interface |
| `src/audio` | The synthesiser, score and effects |
| `src/game` | Turn flow, staging, saves, settings, adviser |
| `tools/earth` | How the map data was made (not needed to play) |

[docs/DESIGN.md](docs/DESIGN.md) explains the design.

## Credits

- Land imagery and city lights: NASA Blue Marble and Black Marble.
- Borders, coasts and places: Natural Earth.
- Terrain: the Terrain Tiles open dataset on AWS.
- Fonts, under the SIL Open Font License: Barlow, Barlow Condensed, League Gothic, Newsreader.
- Built with Three.js, Preact and Vite.

## License

MIT, see [LICENSE](LICENSE). Every leader and power is invented. Any resemblance to actual politicians, living or voted out, is satire.
