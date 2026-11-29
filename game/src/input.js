// input.js — mouse and keyboard for TumbleYard: grab-and-fling, spawn with a
// slingshot throw, erase, and bombs. The canvas is scaled by CSS, so every
// pointer position is converted back into world pixels here.

import { boxVertices } from './physics.js';

export const TOOLS = [
  { id: 'grab', key: '1', label: 'Grab', hint: 'Drag parts, fling them' },
  { id: 'ball', key: '2', label: 'Ball', hint: 'Drag to aim, release to throw' },
  { id: 'box', key: '3', label: 'Box', hint: 'Drag to aim, release to throw' },
  { id: 'plank', key: '4', label: 'Plank', hint: 'Drag to aim, release to throw' },
  { id: 'balloon', key: '5', label: 'Balloon', hint: 'Floats up — drag to place' },
  { id: 'bomb', key: '6', label: 'Bomb', hint: 'Click to blast parts apart' },
  { id: 'erase', key: '7', label: 'Erase', hint: 'Click a part to remove it' },
];

/** Topmost dynamic body whose shape contains (x, y), or null. */
export function bodyAt(world, x, y) {
  for (let i = world.bodies.length - 1; i >= 0; i--) {
    const body = world.bodies[i];
    if (body.static) continue;
    if (body.shape === 'circle') {
      if (Math.hypot(x - body.x, y - body.y) <= body.r) return body;
    } else {
      const c = Math.cos(-body.angle);
      const s = Math.sin(-body.angle);
      const dx = x - body.x;
      const dy = y - body.y;
      const lx = dx * c - dy * s;
      const ly = dx * s + dy * c;
      if (Math.abs(lx) <= body.w / 2 && Math.abs(ly) <= body.h / 2) return body;
    }
  }
  return null;
}

export function createInput(canvas, hooks) {
  const state = {
    mouse: { x: 0, y: 0 },
    mouseDown: false,
    downAt: { x: 0, y: 0 },
    grabbed: null, // { body, lx, ly, px, py }
    tool: 'grab',
    material: 'wood',
    size: 1, // 0 small, 1 medium, 2 large
    ghost: null,
    recentMoves: [], // for fling velocity
  };

  function toWorld(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function trackMove(point) {
    const now = performance.now();
    state.recentMoves.push({ x: point.x, y: point.y, t: now });
    while (state.recentMoves.length > 2 && now - state.recentMoves[0].t > 90) state.recentMoves.shift();
  }

  function flingVelocity() {
    if (state.recentMoves.length < 2) return { x: 0, y: 0 };
    const first = state.recentMoves[0];
    const last = state.recentMoves[state.recentMoves.length - 1];
    const dt = Math.max((last.t - first.t) / 1000, 0.01);
    return {
      x: Math.max(-1400, Math.min(1400, (last.x - first.x) / dt)),
      y: Math.max(-1400, Math.min(1400, (last.y - first.y) / dt)),
    };
  }

  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    const point = toWorld(event);
    state.mouse = point;
    state.mouseDown = true;
    state.downAt = point;
    state.recentMoves = [{ x: point.x, y: point.y, t: performance.now() }];
    hooks.onGesture();
    if (state.tool === 'grab') {
      const body = bodyAt(hooks.world(), point.x, point.y);
      if (body) {
        body.sleeping = false;
        body.sleepTimer = 0;
        const c = Math.cos(-body.angle);
        const s = Math.sin(-body.angle);
        const dx = point.x - body.x;
        const dy = point.y - body.y;
        state.grabbed = {
          body,
          lx: dx * c - dy * s,
          ly: dx * s + dy * c,
          px: point.x,
          py: point.y,
        };
      }
    } else if (state.tool === 'bomb') {
      hooks.onBomb(point.x, point.y);
    } else if (state.tool === 'erase') {
      hooks.onErase(point.x, point.y);
    } else {
      state.ghost = ghostShape(state.tool, state.size, point);
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    const point = toWorld(event);
    state.mouse = point;
    trackMove(point);
    if (state.grabbed) {
      state.grabbed.px = point.x;
      state.grabbed.py = point.y;
    } else if (state.mouseDown && state.tool === 'erase') {
      hooks.onErase(point.x, point.y);
    } else if (state.mouseDown && state.ghost) {
      state.ghost.x = point.x;
      state.ghost.y = point.y;
    } else if (!state.mouseDown && (state.tool === 'ball' || state.tool === 'box' || state.tool === 'plank' || state.tool === 'balloon')) {
      state.ghost = ghostShape(state.tool, state.size, point);
    } else if (state.tool === 'grab' || state.tool === 'bomb' || state.tool === 'erase') {
      state.ghost = null;
    }
  });

  canvas.addEventListener('pointerup', (event) => {
    const point = toWorld(event);
    state.mouseDown = false;
    if (state.grabbed) {
      const fling = flingVelocity();
      const body = state.grabbed.body;
      body.vx = body.vx * 0.3 + fling.x * 0.7;
      body.vy = body.vy * 0.3 + fling.y * 0.7;
      state.grabbed = null;
      return;
    }
    if (state.ghost && (state.tool === 'ball' || state.tool === 'box' || state.tool === 'plank' || state.tool === 'balloon')) {
      // Slingshot: the throw velocity points from release back to press.
      const throwVelocity = {
        x: Math.max(-1100, Math.min(1100, (state.downAt.x - point.x) * 3)),
        y: Math.max(-1100, Math.min(1100, (state.downAt.y - point.y) * 3)),
      };
      hooks.onSpawn(state.tool, state.material, state.size, point.x, point.y, throwVelocity);
      state.ghost = null;
    }
  });

  canvas.addEventListener('pointercancel', () => {
    state.mouseDown = false;
    state.grabbed = null;
    state.ghost = null;
  });

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    state.size = Math.max(0, Math.min(2, state.size + (event.deltaY > 0 ? -1 : 1)));
    hooks.onSizeChange(state.size);
  }, { passive: false });

  window.addEventListener('keydown', (event) => {
    if (event.target && (event.target.tagName === 'INPUT' || event.target.tagName === 'SELECT')) return;
    const tool = TOOLS.find((t) => t.key === event.key);
    if (tool) {
      state.tool = tool.id;
      state.ghost = null;
      hooks.onToolChange(tool.id);
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      hooks.onTogglePause();
    } else if (event.key === 'g' || event.key === 'G') {
      hooks.onCycleGravity();
    } else if (event.key === 'c' || event.key === 'C') {
      hooks.onClear();
    } else if (event.key === 'r' || event.key === 'R') {
      hooks.onReset();
    } else if (event.key === 'm' || event.key === 'M') {
      hooks.onToggleMute();
    }
  });

  return state;
}

function ghostShape(tool, size, point) {
  const scale = [0.6, 1, 1.6][size];
  if (tool === 'ball' || tool === 'balloon') {
    return { shape: 'circle', x: point.x, y: point.y, r: 30 * scale };
  }
  if (tool === 'box') {
    return { shape: 'box', x: point.x, y: point.y, w: 62 * scale, h: 62 * scale, angle: 0 };
  }
  return { shape: 'box', x: point.x, y: point.y, w: 150 * scale, h: 18, angle: 0 };
}

export { boxVertices };
