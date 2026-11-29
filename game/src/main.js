// main.js — TumbleYard: the game loop, the toolbar wiring, the challenges,
// and the screenshot mode (?shot=start|play|end|wreck&seed=1) that builds a
// scene, runs it, and freezes it at its best moment for a real render.

import { PhysicsWorld } from './physics.js';
import { MATERIALS, PRESETS, buildArena, mulberry32, spawnBall, spawnBox, spawnPlank } from './presets.js';
import { CHALLENGES, challengeForPreset } from './challenges.js';
import { render, burst, confetti, addShake } from './render.js';
import { createInput, TOOLS } from './input.js';
import { playThud, playWin, unlockAudio, setMuted, isMuted } from './audio.js';

const WIDTH = 1280;
const HEIGHT = 800;
const STEP = 1 / 240;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const scoreEl = document.getElementById('score');
const partsEl = document.getElementById('parts');
const sceneNameEl = document.getElementById('scene-name');
const toastEl = document.getElementById('toast');

window.__tumbleyard = { ready: false, error: null, parts: 0, score: 0 };
window.addEventListener('error', (event) => {
  window.__tumbleyard.error = String(event.message);
  statusEl.textContent = `error: ${event.message}`;
});

const world = new PhysicsWorld();
world.onImpact = (x, y, speed, a, b) => {
  if (speed < 240) return;
  burst(x, y, a.color ?? '#c98f4e', Math.min(12, Math.floor(speed / 90)), speed * 0.35);
  addShake(Math.min(speed / 160, 5));
  playThud(speed);
};

let sceneName = 'sandbox';
let sceneData = {};
let activeChallenge = null;
let completedChallenges = new Set();
let score = 0;
let paused = false;
let toastTimer = 0;

function showToast(text, seconds = 2.5) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, seconds * 1000);
}

/** Build a scene fresh: new arena, new preset, reset the challenge panel. */
function loadScene(name, seed = 1) {
  sceneName = name;
  world.bodies = [];
  buildArena(world, WIDTH, HEIGHT);
  const preset = PRESETS[name];
  const rng = mulberry32(seed);
  sceneData = preset.build(world, WIDTH, HEIGHT, rng) ?? {};
  activeChallenge = challengeForPreset(name);
  document.getElementById('roll-btn').hidden = name !== 'bridge';
  sceneNameEl.textContent = preset.label;
  document.getElementById('challenge-title').textContent = activeChallenge ? activeChallenge.title : 'Free play';
  document.getElementById('challenge-desc').textContent = activeChallenge
    ? activeChallenge.description
    : 'No challenge in this scene — pick Tower, Bridge or Dominoes below.';
  document.getElementById('challenge-progress').textContent = activeChallenge ? '0 — get going!' : '—';
  document.getElementById('challenge-done').hidden = true;
  for (const button of document.querySelectorAll('#scenes button')) {
    button.classList.toggle('active', button.dataset.scene === name);
  }
  statusEl.textContent = `Scene: ${preset.label}. ${preset.hint}`;
}

function refreshHud() {
  const parts = world.bodies.filter((b) => !b.static).length;
  partsEl.textContent = String(parts);
  scoreEl.textContent = String(score);
  window.__tumbleyard.parts = parts;
  window.__tumbleyard.score = score;
  if (activeChallenge && !completedChallenges.has(activeChallenge.id)) {
    const progress = activeChallenge.progress(world, sceneData);
    document.getElementById('challenge-progress').textContent = progress.text;
    score = completedChallenges.size * 100 + progress.count;
    if (progress.done) {
      completedChallenges.add(activeChallenge.id);
      score = completedChallenges.size * 100;
      document.getElementById('challenge-done').hidden = false;
      confetti(WIDTH / 2, 200);
      playWin();
      showToast(`🏆 ${activeChallenge.title} complete! +100`, 3);
    }
  } else if (activeChallenge) {
    score = completedChallenges.size * 100;
  }
  scoreEl.textContent = String(score);
  window.__tumbleyard.score = score;
}

// ---- toolbar ----

const toolsEl = document.getElementById('tools');
for (const tool of TOOLS) {
  const button = document.createElement('button');
  button.dataset.tool = tool.id;
  button.innerHTML = `${tool.label} <small>${tool.hint}</small>`;
  button.addEventListener('click', () => {
    input.tool = tool.id;
    input.ghost = null;
    syncToolButtons();
  });
  toolsEl.appendChild(button);
}

const materialsEl = document.getElementById('materials');
for (const [id, material] of Object.entries(MATERIALS)) {
  const button = document.createElement('button');
  button.dataset.material = id;
  button.textContent = material.name;
  button.style.borderLeft = `8px solid ${material.color}`;
  button.addEventListener('click', () => {
    input.material = id;
    syncMaterialButtons();
  });
  materialsEl.appendChild(button);
}

function syncToolButtons() {
  for (const button of toolsEl.querySelectorAll('button')) {
    button.classList.toggle('active', button.dataset.tool === input.tool);
  }
  const tool = TOOLS.find((t) => t.id === input.tool);
  document.getElementById('tool-hint').textContent = tool ? tool.hint : '';
}

function syncMaterialButtons() {
  for (const button of materialsEl.querySelectorAll('button')) {
    button.classList.toggle('active', button.dataset.material === input.material);
  }
}

for (const button of document.querySelectorAll('#sizes button')) {
  button.addEventListener('click', () => {
    input.size = Number(button.dataset.size);
    syncSizeButtons();
  });
}

function syncSizeButtons() {
  for (const button of document.querySelectorAll('#sizes button')) {
    button.classList.toggle('active', Number(button.dataset.size) === input.size);
  }
}

const scenesEl = document.getElementById('scenes');
for (const [id, preset] of Object.entries(PRESETS)) {
  const button = document.createElement('button');
  button.dataset.scene = id;
  button.textContent = preset.label;
  button.title = preset.hint;
  button.addEventListener('click', () => loadScene(id, 1));
  scenesEl.appendChild(button);
}

// ---- input ----

const input = createInput(canvas, {
  world: () => world,
  onGesture: () => unlockAudio(),
  onBomb: (x, y) => {
    world.explode(x, y, 340, 950);
    burst(x, y, '#f2994a', 26, 520);
    burst(x, y, '#f2c94c', 16, 380);
    addShake(9);
    playThud(800);
  },
  onErase: (x, y) => {
    const body = world.bodies.find((b) => !b.static && bodyContains(b, x, y));
    if (body) {
      burst(body.x, body.y, body.color, 8, 200);
      world.remove(body);
    }
  },
  onSpawn: (tool, material, size, x, y, velocity) => {
    const scale = [0.6, 1, 1.6][size];
    let body = null;
    if (tool === 'ball') body = spawnBall(world, x, y, 30 * scale, material);
    else if (tool === 'box') body = spawnBox(world, x, y, 62 * scale, 62 * scale, material);
    else if (tool === 'plank') body = spawnPlank(world, x, y, 0);
    else if (tool === 'balloon') body = spawnBall(world, x, y, 30 * scale, 'balloon');
    if (body) {
      body.vx = velocity.x;
      body.vy = velocity.y;
      body.sleeping = false;
    }
  },
  onSizeChange: () => syncSizeButtons(),
  onToolChange: () => syncToolButtons(),
  onTogglePause: () => togglePause(),
  onCycleGravity: () => cycleGravity(),
  onClear: () => clearDynamic(),
  onReset: () => loadScene(sceneName, 1),
  onToggleMute: () => toggleMute(),
});

function bodyContains(body, x, y) {
  if (body.shape === 'circle') return Math.hypot(x - body.x, y - body.y) <= body.r;
  const c = Math.cos(-body.angle);
  const s = Math.sin(-body.angle);
  const dx = x - body.x;
  const dy = y - body.y;
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  return Math.abs(lx) <= body.w / 2 && Math.abs(ly) <= body.h / 2;
}

// ---- bottom-bar controls ----

function togglePause() {
  paused = !paused;
  document.getElementById('pause-btn').textContent = paused ? '▶ Play' : '⏸ Pause';
}

function clearDynamic() {
  world.clearDynamic();
  showToast('Yard cleared — build something new', 1.6);
}

function cycleGravity() {
  const slider = document.getElementById('gravity');
  const values = [0, 0.4, 1, 1.6, 2];
  const current = Number(slider.value);
  const next = values[(values.indexOf(current) + 1) % values.length];
  slider.value = String(next);
  applyGravity();
}

function applyGravity() {
  const value = Number(document.getElementById('gravity').value);
  world.gravity = 1500 * value;
  document.getElementById('gravity-val').textContent = `${value.toFixed(1)}×`;
  for (const body of world.bodies) {
    if (!body.static) {
      body.sleeping = false;
      body.sleepTimer = 0;
    }
  }
}

function applyWind() {
  const value = Number(document.getElementById('wind').value);
  world.wind = value;
  document.getElementById('wind-val').textContent = String(value);
}

function toggleMute() {
  setMuted(!isMuted());
  document.getElementById('mute-btn').textContent = isMuted() ? '🔇' : '🔊';
}

document.getElementById('pause-btn').addEventListener('click', togglePause);
document.getElementById('clear-btn').addEventListener('click', clearDynamic);
document.getElementById('reset-btn').addEventListener('click', () => loadScene(sceneName, 1));
document.getElementById('gravity').addEventListener('input', applyGravity);
document.getElementById('wind').addEventListener('input', applyWind);
document.getElementById('mute-btn').addEventListener('click', toggleMute);
document.getElementById('help-btn').addEventListener('click', () => {
  document.getElementById('help').hidden = false;
});
document.getElementById('help-close').addEventListener('click', () => {
  document.getElementById('help').hidden = true;
});
document.getElementById('roll-btn').addEventListener('click', rollBridgeBall);

function rollBridgeBall() {
  const old = world.bodies.find((b) => b.tag === 'bridge-ball');
  if (old) world.remove(old);
  const ball = spawnBall(world, 430, 330, 26, 'steel');
  ball.tag = 'bridge-ball';
  ball.vx = 450;
  ball.sleeping = false;
}

// ---- screenshot mode ----
// ?shot=start  — tower, freshly built, settled.
// ?shot=play  — dominoes, first domino tipped, frozen mid-run.
// ?shot=end   — bridge, planks laid and the steel ball rolling across.
// ?shot=wreck — tower, blasted at its base, frozen mid-collapse.

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const shotSeed = Number(params.get('seed') ?? 1) || 1;
const SHOTS = {
  start: { preset: 'tower', freezeAfter: 1.6, actions: [] },
  play: {
    preset: 'dominoes',
    freezeAfter: 3.2,
    actions: [
      {
        at: 0.4,
        run: () => {
          const first = world.bodies.find((b) => b.tag === 'domino');
          if (first) {
            first.av = 3.0;
            first.vx = 150;
            first.sleeping = false;
          }
        },
      },
    ],
  },
  end: {
    preset: 'bridge',
    freezeAfter: 3.4,
    actions: [
      {
        at: 0.2,
        run: () => {
          spawnPlank(world, 565, 372, 0);
          spawnPlank(world, 715, 372, 0);
        },
      },
      { at: 0.9, run: () => rollBridgeBall() },
    ],
  },
  wreck: {
    preset: 'tower',
    freezeAfter: 2.3,
    actions: [
      {
        at: 0.9,
        run: () => {
          world.explode(640, 560, 340, 950);
          burst(640, 560, '#f2994a', 26, 520);
          addShake(9);
        },
      },
    ],
  },
};
const shot = shotName ? SHOTS[shotName] : null;

// ---- main loop ----

loadScene(shot ? shot.preset : 'sandbox', shotSeed);
syncToolButtons();
syncMaterialButtons();
syncSizeButtons();

let last = performance.now();
let accumulator = 0;
let elapsed = 0;
let frozen = false;
let hudTimer = 0;
let firstFrame = true;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  elapsed += dt;

  if (shot) {
    for (const action of shot.actions) {
      if (!action.done && elapsed >= action.at) {
        action.done = true;
        action.run();
      }
    }
    if (!frozen && elapsed >= shot.freezeAfter) frozen = true;
  }

  // The grabbed body follows the pointer with a stiff spring.
  if (input.grabbed && !paused && !frozen) {
    const body = input.grabbed.body;
    const tx = Math.max(10, Math.min(WIDTH - 10, input.grabbed.px));
    const ty = Math.max(10, Math.min(HEIGHT - 10, input.grabbed.py));
    const tvx = Math.max(-1600, Math.min(1600, (tx - body.x) * 10));
    const tvy = Math.max(-1600, Math.min(1600, (ty - body.y) * 10));
    body.vx += (tvx - body.vx) * 0.35;
    body.vy += (tvy - body.vy) * 0.35;
    body.av *= 0.8;
    body.sleeping = false;
    body.sleepTimer = 0;
  }

  if (!paused && !frozen) {
    accumulator += dt;
    let steps = 0;
    while (accumulator >= STEP && steps < 12) {
      world.step(STEP);
      accumulator -= STEP;
      steps++;
    }
    if (steps >= 12) accumulator = 0;
  }

  render(ctx, world, WIDTH, HEIGHT, { grabbed: input.grabbed, mouse: input.mouse, ghost: input.ghost }, dt);

  hudTimer += dt;
  if (hudTimer > 0.25) {
    hudTimer = 0;
    refreshHud();
  }

  if (firstFrame) {
    firstFrame = false;
    window.__tumbleyard.ready = true;
    statusEl.textContent = 'TumbleYard ready. Drag parts, spawn shapes, finish the challenge.';
  }
}

requestAnimationFrame(frame);
