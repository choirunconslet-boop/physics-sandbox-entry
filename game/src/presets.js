// presets.js — the materials and the scenes TumbleYard can build.
// Every scene is assembled from the same physics bodies; nothing here is a
// picture or a script of a fixed animation, the simulation does the work.

import { makeBody } from './physics.js';

/** Deterministic random numbers, so a screenshot scene builds the same way. */
export function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export const MATERIALS = {
  wood: { density: 0.0011, restitution: 0.15, friction: 0.65, color: '#c98f4e', dark: '#9a6a33', name: 'Wood' },
  steel: { density: 0.004, restitution: 0.1, friction: 0.35, color: '#93a7bd', dark: '#5f7288', name: 'Steel' },
  rubber: { density: 0.0008, restitution: 0.85, friction: 0.75, color: '#e05252', dark: '#a83232', name: 'Rubber' },
  ice: { density: 0.0009, restitution: 0.05, friction: 0.03, color: '#a9d9e8', dark: '#6fb3c9', name: 'Ice' },
  balloon: { density: 0.0002, restitution: 0.4, friction: 0.2, color: '#f2c94c', dark: '#d9a521', name: 'Balloon' },
};

/** Spawn a circle of a material at (x, y). */
export function spawnBall(world, x, y, r, material) {
  const m = MATERIALS[material] ?? MATERIALS.wood;
  const body = makeBody({
    shape: 'circle',
    x,
    y,
    r,
    density: m.density,
    restitution: m.restitution,
    friction: m.friction,
    material,
    color: m.color,
  });
  if (material === 'balloon') {
    body.gravityScale = -0.55;
    body.drag = 1.4;
  }
  return world.add(body);
}

/** Spawn a box of a material at (x, y), optionally rotated. */
export function spawnBox(world, x, y, w, h, material, angle = 0) {
  const m = MATERIALS[material] ?? MATERIALS.wood;
  return world.add(
    makeBody({
      shape: 'box',
      x,
      y,
      w,
      h,
      angle,
      density: m.density,
      restitution: m.restitution,
      friction: m.friction,
      material,
      color: m.color,
    }),
  );
}

/** Spawn a long thin plank (a box with the plank tag, for bridge building). */
export function spawnPlank(world, x, y, angle = 0) {
  const body = spawnBox(world, x, y, 150, 18, 'wood', angle);
  body.tag = 'plank';
  return body;
}

/** The arena every scene shares: floor, walls, and a ceiling-free sky. */
export function buildArena(world, width, height) {
  const floor = makeBody({ shape: 'box', x: width / 2, y: height - 20, w: width + 400, h: 40, static: true });
  floor.tag = 'floor';
  world.add(floor);
  const left = makeBody({ shape: 'box', x: -20, y: height / 2, w: 40, h: height * 2, static: true });
  left.tag = 'wall';
  world.add(left);
  const right = makeBody({ shape: 'box', x: width + 20, y: height / 2, w: 40, h: height * 2, static: true });
  right.tag = 'wall';
  world.add(right);
  return { floorY: height - 40 };
}

function stackTower(world, cx, baseY, floors, rng) {
  const blocks = [];
  const w = 96;
  const h = 34;
  for (let f = 0; f < floors; f++) {
    const y = baseY - h / 2 - f * h;
    // No jitter: a built tower starts true, and the solver keeps it that way.
    const block = spawnBox(world, cx, y, w, h, f % 3 === 2 ? 'steel' : 'wood');
    block.tag = 'tower-block';
    blocks.push(block);
  }
  return blocks;
}

export const PRESETS = {
  sandbox: {
    label: 'Free Play Yard',
    hint: 'Drag parts, spawn more, and knock the little tower over.',
    build(world, width, height, rng) {
      stackTower(world, 640, height - 40, 6, rng);
      spawnBall(world, 300, 300, 34, 'rubber');
      spawnBall(world, 950, 200, 26, 'steel');
      spawnBall(world, 1050, 420, 22, 'ice');
      spawnPlank(world, 480, 620, 0.12);
      spawnPlank(world, 820, 560, -0.2);
      const balloon = spawnBall(world, 200, 620, 26, 'balloon');
      balloon.tag = 'balloon';
      return {};
    },
  },
  tower: {
    label: 'Topple the Tower',
    hint: 'Challenge: knock 8 of the 10 tower blocks off the platform.',
    challenge: 'topple-tower',
    build(world, width, height, rng) {
      const platform = makeBody({ shape: 'box', x: 640, y: 620, w: 340, h: 26, static: true });
      platform.tag = 'platform';
      world.add(platform);
      const blocks = stackTower(world, 640, 607, 10, rng);
      // A wrecking ball waiting on a shelf, and a rubber ball to throw.
      spawnBall(world, 250, 300, 40, 'steel').tag = 'wrecker';
      spawnBall(world, 1010, 300, 30, 'rubber');
      spawnPlank(world, 420, 700, 0.3);
      return { platformX: 640, platformHalf: 170, platformTop: 607, blocks };
    },
  },
  bridge: {
    label: 'Bridge the Gap',
    hint: 'Challenge: lay two planks across — left cliff to the pier, pier to the right cliff — then roll the ball over.',
    challenge: 'bridge-gap',
    build(world, width, height, rng) {
      const left = makeBody({ shape: 'box', x: 310, y: 560, w: 420, h: 360, static: true });
      left.tag = 'cliff';
      world.add(left);
      const right = makeBody({ shape: 'box', x: 970, y: 560, w: 420, h: 360, static: true });
      right.tag = 'cliff';
      world.add(right);
      // A mid-pier, so two planks make a real bridge: each plank rests on
      // two solid bearings instead of cantilevering off the last one.
      const pier = makeBody({ shape: 'box', x: 640, y: 560, w: 70, h: 360, static: true });
      pier.tag = 'pier';
      world.add(pier);
      // A few starter planks on the left cliff, ready to drag into place.
      spawnPlank(world, 250, 340, 0.06);
      spawnPlank(world, 330, 330, -0.08);
      spawnPlank(world, 170, 350, 0.15);
      spawnBall(world, 210, 300, 26, 'rubber');
      return { gapLeft: 520, gapRight: 760, cliffTop: 380 };
    },
  },
  dominoes: {
    label: 'Domino Dash',
    hint: 'Challenge: topple every domino. Tip the first one, or drop a ball on it.',
    challenge: 'domino-dash',
    build(world, width, height, rng) {
      const dominoes = [];
      const y = height - 40 - 46;
      for (let i = 0; i < 13; i++) {
        const x = 180 + i * 64;
        const d = spawnBox(world, x, y, 18, 92, i % 4 === 0 ? 'steel' : 'wood');
        d.tag = 'domino';
        dominoes.push(d);
      }
      // A ramp and a starter ball on the left to set the run off.
      const ramp = makeBody({ shape: 'box', x: 110, y: 560, w: 150, h: 20, angle: 0.5, static: true });
      ramp.tag = 'ramp';
      world.add(ramp);
      const starter = spawnBall(world, 115, 420, 30, 'steel');
      starter.tag = 'starter-ball';
      return { dominoes };
    },
  },
  avalanche: {
    label: 'Avalanche Run',
    hint: 'A slope full of balls and blocks. Drop the steel ball and watch the run.',
    build(world, width, height, rng) {
      const slope = makeBody({ shape: 'box', x: 640, y: 480, w: 1150, h: 24, angle: 0.22, static: true });
      slope.tag = 'slope';
      world.add(slope);
      for (let i = 0; i < 9; i++) {
        const x = 180 + i * 95;
        const y = 480 - (x - 640) * Math.tan(0.22) - 60 - rng() * 30;
        if (i % 3 === 0) spawnBox(world, x, y, 52, 52, 'wood');
        else spawnBall(world, x, y, 24 + rng() * 12, i % 2 ? 'rubber' : 'ice');
      }
      const big = spawnBall(world, 150, 260, 44, 'steel');
      big.tag = 'avalanche-ball';
      return {};
    },
  },
  pyramid: {
    label: 'Pyramid Stack',
    hint: 'A neat pyramid. How few throws does it take to flatten it?',
    build(world, width, height, rng) {
      const size = 54;
      const rows = 5;
      const baseY = height - 40;
      for (let row = 0; row < rows; row++) {
        const count = rows - row;
        for (let i = 0; i < count; i++) {
          const x = 640 + (i - (count - 1) / 2) * (size + 2);
          const y = baseY - size / 2 - row * size;
          const block = spawnBox(world, x, y, size, size, row % 2 ? 'steel' : 'wood');
          block.tag = 'pyramid-block';
        }
      }
      spawnBall(world, 200, 300, 36, 'rubber');
      spawnBall(world, 1080, 300, 36, 'rubber');
      return {};
    },
  },
};
