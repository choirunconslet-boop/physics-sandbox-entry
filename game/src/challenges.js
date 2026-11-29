// challenges.js — the three goals that give TumbleYard something to win.
// Each challenge watches the live simulation and reports its progress; the
// game never scripts the outcome, the physics decides it.

export const CHALLENGES = [
  {
    id: 'topple-tower',
    title: 'Topple the Tower',
    description: 'Knock 8 of the 10 tower blocks off the platform.',
    preset: 'tower',
    progress(world, scene) {
      const blocks = world.bodies.filter((b) => b.tag === 'tower-block');
      if (blocks.length === 0) return { done: false, text: '0 / 8 down', count: 0 };
      const down = blocks.filter(
        (b) => Math.abs(b.x - scene.platformX) > scene.platformHalf + 12 || b.y > scene.platformTop + 120,
      ).length;
      return { done: down >= 8, text: `${Math.min(down, 8)} / 8 down`, count: down };
    },
  },
  {
    id: 'domino-dash',
    title: 'Domino Dash',
    description: 'Topple all 13 dominoes in one run.',
    preset: 'dominoes',
    progress(world, scene) {
      const dominoes = world.bodies.filter((b) => b.tag === 'domino');
      if (dominoes.length === 0) return { done: false, text: '0 / 13 down', count: 0 };
      const down = dominoes.filter((b) => Math.abs(Math.sin(b.angle)) > 0.65).length;
      return { done: down >= dominoes.length, text: `${down} / ${dominoes.length} down`, count: down };
    },
  },
  {
    id: 'bridge-gap',
    title: 'Bridge the Gap',
    description: 'Lay two planks across — left cliff to the pier, pier to the right cliff — then roll the steel ball across the gap.',
    preset: 'bridge',
    progress(world, scene) {
      const ball = world.bodies.find((b) => b.tag === 'bridge-ball');
      if (!ball) return { done: false, text: 'Press “Roll the ball”', count: 0 };
      const crossed = ball.x > scene.gapRight + 40 && ball.y < scene.cliffTop + 260;
      const fallen = ball.y > 700;
      return {
        done: crossed,
        text: crossed ? 'Across!' : fallen ? 'It fell — try again' : 'Rolling…',
        count: crossed ? 1 : 0,
      };
    },
  },
];

export function challengeForPreset(presetName) {
  return CHALLENGES.find((c) => c.preset === presetName) ?? null;
}
