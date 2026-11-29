// render.js — everything TumbleYard draws: the yard, the bodies, the
// particles and the impact flashes. All art is drawn in code; there are no
// image assets, so the game loads nothing over the network.

import { boxVertices } from './physics.js';
import { MATERIALS } from './presets.js';

const particles = [];
let shake = 0;

export function addShake(amount) {
  shake = Math.min(shake + amount, 14);
}

/** A burst of small debris at (x, y), coloured like the thing that broke. */
export function burst(x, y, color, count = 10, speed = 260) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.7);
    particles.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 120,
      life: 0.5 + Math.random() * 0.5,
      age: 0,
      size: 2 + Math.random() * 4,
      color,
    });
  }
}

export function confetti(x, y) {
  const colors = ['#f2c94c', '#e05252', '#6fcf97', '#56ccf2', '#bb6bd9'];
  for (let i = 0; i < 60; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
    const v = 300 + Math.random() * 420;
    particles.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: 1.2 + Math.random() * 0.8,
      age: 0,
      size: 3 + Math.random() * 5,
      color: colors[i % colors.length],
    });
  }
}

function drawBody(ctx, body) {
  const material = MATERIALS[body.material] ?? MATERIALS.wood;
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  if (body.shape === 'circle') {
    const gradient = ctx.createRadialGradient(-body.r * 0.3, -body.r * 0.3, body.r * 0.1, 0, 0, body.r);
    gradient.addColorStop(0, lighten(body.color));
    gradient.addColorStop(1, material.dark);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(0, 0, body.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // A spoke, so rolling is visible.
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(body.r * 0.8, 0);
    ctx.stroke();
    if (body.material === 'balloon') {
      ctx.strokeStyle = 'rgba(60,40,0,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, body.r);
      ctx.quadraticCurveTo(8, body.r + 26, -4, body.r + 52);
      ctx.stroke();
    }
  } else {
    const w = body.w;
    const h = body.h;
    ctx.fillStyle = body.color;
    roundRect(ctx, -w / 2, -h / 2, w, h, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Wood grain / steel sheen: two lines along the long side.
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 6, -h / 6);
    ctx.lineTo(w / 2 - 6, -h / 6);
    ctx.moveTo(-w / 2 + 6, h / 6);
    ctx.lineTo(w / 2 - 6, h / 6);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    roundRect(ctx, -w / 2, -h / 2, w, 5, 3);
    ctx.fill();
  }
  ctx.restore();
}

function lighten(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) + 70);
  const g = Math.min(255, ((n >> 8) & 255) + 70);
  const b = Math.min(255, (n & 255) + 70);
  return `rgb(${r},${g},${b})`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawStatic(ctx, body, width, height) {
  if (body.tag === 'floor') {
    ctx.fillStyle = '#5d8a4a';
    ctx.fillRect(0, height - 40, width, 40);
    ctx.fillStyle = '#6f9e58';
    ctx.fillRect(0, height - 40, width, 8);
    ctx.fillStyle = '#4a6e3a';
    for (let x = 20; x < width; x += 90) {
      ctx.beginPath();
      ctx.ellipse(x, height - 18, 26, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  if (body.tag === 'wall') return; // invisible bounds
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  if (body.tag === 'platform') {
    ctx.fillStyle = '#8a6b46';
    roundRect(ctx, -body.w / 2, -body.h / 2, body.w, body.h, 5);
    ctx.fill();
    ctx.fillStyle = '#a5825a';
    ctx.fillRect(-body.w / 2, -body.h / 2, body.w, 7);
  } else if (body.tag === 'cliff') {
    ctx.fillStyle = '#7a6a58';
    ctx.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
    ctx.fillStyle = '#8d7d68';
    ctx.fillRect(-body.w / 2, -body.h / 2, body.w, 14);
    ctx.fillStyle = '#6b5d4c';
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(-body.w / 2 + 30 + i * 70, -body.h / 2 + 40 + (i % 2) * 60, 34, 22);
    }
  } else {
    ctx.fillStyle = '#9a8a76';
    roundRect(ctx, -body.w / 2, -body.h / 2, body.w, body.h, 4);
    ctx.fill();
  }
  ctx.restore();
}

/** Draw the whole scene. `view` carries the mouse grab and spawn ghost. */
export function render(ctx, world, width, height, view, dt) {
  // Sky.
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#7ec3ee');
  sky.addColorStop(0.6, '#bfe3f7');
  sky.addColorStop(1, '#eef7e8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  // Sun + clouds.
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath();
  ctx.arc(300, 170, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const [cx, cy, s] of [[220, 110, 1], [520, 70, 0.7], [860, 150, 0.85]]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, 52 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 34 * s, cy + 6 * s, 36 * s, 16 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant hills.
  ctx.fillStyle = '#a8cf8e';
  ctx.beginPath();
  ctx.moveTo(0, height - 40);
  ctx.quadraticCurveTo(300, height - 190, 640, height - 60);
  ctx.quadraticCurveTo(950, height - 170, width, height - 50);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();

  ctx.save();
  if (shake > 0.3) {
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    shake *= 0.88;
  }
  // Statics first, then dynamics (sleeping bodies drawn slightly dimmer).
  for (const body of world.bodies) {
    if (body.static) drawStatic(ctx, body, width, height);
  }
  for (const body of world.bodies) {
    if (body.static) continue;
    if (body.sleeping) ctx.globalAlpha = 0.92;
    drawBody(ctx, body);
    ctx.globalAlpha = 1;
  }
  // Mouse grab: a spring line from the cursor to the grabbed point.
  if (view.grabbed) {
    ctx.strokeStyle = 'rgba(30,30,30,0.7)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(view.mouse.x, view.mouse.y);
    ctx.lineTo(view.grabbed.px, view.grabbed.py);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(view.mouse.x, view.mouse.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // Spawn ghost: where the next part will land.
  if (view.ghost) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    if (view.ghost.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(view.ghost.x, view.ghost.y, view.ghost.r, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.save();
      ctx.translate(view.ghost.x, view.ghost.y);
      ctx.rotate(view.ghost.angle);
      ctx.strokeRect(-view.ghost.w / 2, -view.ghost.h / 2, view.ghost.w, view.ghost.h);
      ctx.restore();
    }
    ctx.restore();
  }
  // Particles.
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.age += dt;
    if (p.age >= p.life) {
      particles.splice(i, 1);
      continue;
    }
    p.vy += 900 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    ctx.globalAlpha = 1 - p.age / p.life;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}
