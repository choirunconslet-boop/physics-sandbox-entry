# TumbleYard — a physics sandbox game

Build it, break it, build it better. TumbleYard is a complete 2D physics
sandbox that runs offline in a desktop browser from static files — no
network requests, no libraries, no build step.

## How to play

Open `game/index.html` in desktop Chrome (or serve `game/` with
`node serve.ts` and open http://localhost:8080).

- **Grab** any part with the mouse and drag it — fling it to throw it.
- **Ball, Box, Plank, Balloon**: pick the tool, then drag on the yard to
  aim and release to throw the part. Scroll wheel changes the size.
- **Bomb**: click to blast parts apart. **Erase**: click a part to remove it.
- **Materials matter**: Steel is heavy, Rubber bounces, Ice slides, Wood is
  the all-rounder, Balloons float up.
- **Gravity and Wind sliders**: turn gravity down for moon physics, up for
  heavy drops; wind pushes balloons and light parts around.
- **Scenes**: Free Play Yard, Topple the Tower, Bridge the Gap, Domino Dash,
  Avalanche Run, Pyramid Stack.
- **Keys**: 1–7 tools · Space pause · G gravity · C clear · R reset scene ·
  M mute.

## Challenges

Each scene has a goal worth +100 points:

- **Topple the Tower** — knock 8 of the 10 tower blocks off the platform.
- **Domino Dash** — topple all 13 dominoes in one run.
- **Bridge the Gap** — lay two planks across (left cliff to the pier, pier
  to the right cliff), then roll the steel ball across with "Roll the ball".

## What I built

- `game/src/physics.js` — a 2D rigid-body engine written from scratch for
  this game: circles and boxes, gravity, SAT collision with a proper
  two-point contact manifold, sequential-impulse solving with friction and
  restitution (including the rotational effective mass, so stacks stand
  instead of exploding), warm starting, sleeping bodies, and radial blasts.
- `game/src/presets.js` — the materials and the six scenes.
- `game/src/challenges.js` — the three goals and how progress is measured.
- `game/src/render.js` — all art drawn in code (sky, hills, materials,
  particles, screen shake); no image assets.
- `game/src/audio.js` — impact thuds and win chimes synthesized with
  WebAudio; no audio files.
- `game/src/input.js` — mouse grab-and-fling, slingshot spawning, erase,
  bombs, keyboard shortcuts.
- `game/src/main.js` — the game loop, toolbar wiring, and the screenshot
  mode (`?shot=start|play|end|wreck&seed=1`) that builds a scene, runs it,
  and freezes it at its best moment.
- `main.ts` — the entry program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with the vendored make.fun library.
- `screenshots/` — four real renders of the game's own code, taken in
  headless Chrome: the tower standing, the domino run mid-fall, the bridge
  crossed, and the tower mid-collapse.

## Screenshots

1. `1-tower.jpg` — the tower standing on its platform, tools ready.
2. `2-dominoes.jpg` — the domino run mid-fall, 13/13 down.
3. `3-bridge.jpg` — the plank bridge built, the steel ball across.
4. `4-collapse.jpg` — the tower mid-collapse after a blast.

## License

MIT — see `LICENSE`.
