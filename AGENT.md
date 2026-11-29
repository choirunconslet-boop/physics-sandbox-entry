# AGENT.md — TumbleYard entry notes

## What this is

A make.fun bounty entry for "Make the best physics sandbox game"
(`best-physics-sandbox-game-20261129-0300`, $100, program/v1 harness).
The game is `game/` (static files, no network), the entry program is
`main.ts`, the vendored library is `vendor/makefun-game.ts` (kit copy,
unchanged).

## How to run it

- Play: `node serve.ts` → http://localhost:8080 (serves `game/`).
- Hand in locally: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
  (writes `out/game`, `out/screenshots`, `out/dossier.json`).
- Screenshots: `shots.json` lists the four shots; each is a real render
  taken in headless Chrome via CDP (`?shot=start|play|end|wreck&seed=1`,
  frozen at its best moment). Virtual-time screenshots do NOT work for
  this game — `requestAnimationFrame` barely advances under
  `--virtual-time-budget`, so use real-time CDP capture instead.

## Physics notes (earned the hard way)

- The impulse solver MUST use the rotational effective mass at the contact
  point (`invMass + invInertia * (r x n)^2`). With bare translational mass
  only, off-centre contacts kick far too hard and a 10-block tower explodes
  to coordinates in the millions within half a second.
- Box–box needs a proper two-point contact manifold (reference-face /
  incident-face clipping). A single corner contact spins a resting box off
  its stack; two contacts hold it upright.
- Warm starting (carry the previous step's per-pair impulse forward) is
  what finally made tall stacks stand perfectly still; without it the
  tower shears sideways and topples on its own in ~2 seconds.
- `circleBox`'s face normal must point from the closest point on the box
  back to the circle centre. Flipped, a ball gets no support impulse,
  sinks until its centre is inside the box, and then wedges under anything
  it should roll onto (this broke the bridge crossing for hours).
- A plank bridge over a gap only stands when every plank's load sits
  between two solid bearings. Overlapping "shingle" planks cantilever and
  peel off one after another; the bridge scene therefore has a mid-pier,
  so two planks each rest on two bearings.

## Structure

- `game/src/physics.js` — engine (bodies, SAT, solver, sleep, blasts).
- `game/src/presets.js` — materials + six scenes.
- `game/src/challenges.js` — the three +100 goals.
- `game/src/render.js` — canvas drawing + particles.
- `game/src/audio.js` — synthesized WebAudio sounds.
- `game/src/input.js` — mouse/keyboard tools.
- `game/src/main.js` — loop, UI wiring, screenshot mode.
