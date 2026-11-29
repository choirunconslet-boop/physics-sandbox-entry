// physics.js — a small 2D rigid-body engine written from scratch for TumbleYard.
// Circles and boxes, gravity, SAT collision, sequential-impulse solving with
// friction and restitution, sleeping bodies, and a mouse spring grab.
// No library: every line here was written for this game.

let nextBodyId = 1;

/** A rigid body: a circle or a box. All units are pixels, seconds, radians. */
export function makeBody(options) {
  const body = {
    id: nextBodyId++,
    shape: options.shape, // 'circle' | 'box'
    x: options.x,
    y: options.y,
    vx: 0,
    vy: 0,
    angle: options.angle ?? 0,
    av: 0, // angular velocity
    static: !!options.static,
    // material
    density: options.density ?? 1,
    restitution: options.restitution ?? 0.2,
    friction: options.friction ?? 0.5,
    gravityScale: options.gravityScale ?? 1,
    drag: options.drag ?? 0,
    material: options.material ?? 'wood',
    color: options.color ?? '#c98f4e',
    label: options.label ?? '',
    // sleep state
    sleeping: false,
    sleepTimer: 0,
    // per-step scratch
    contacts: 0,
  };
  if (body.shape === 'circle') {
    body.r = options.r;
    const mass = Math.PI * body.r * body.r * body.density;
    body.invMass = body.static ? 0 : 1 / mass;
    const inertia = 0.5 * mass * body.r * body.r;
    body.invInertia = body.static ? 0 : 1 / inertia;
  } else {
    body.w = options.w;
    body.h = options.h;
    const mass = body.w * body.h * body.density;
    body.invMass = body.static ? 0 : 1 / mass;
    const inertia = (mass * (body.w * body.w + body.h * body.h)) / 12;
    body.invInertia = body.static ? 0 : 1 / inertia;
  }
  return body;
}

/** Vertices of a box in world space (clockwise). */
export function boxVertices(body) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const hw = body.w / 2;
  const hh = body.h / 2;
  const local = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];
  return local.map(([lx, ly]) => ({
    x: body.x + lx * c - ly * s,
    y: body.y + lx * s + ly * c,
  }));
}

/** Axis-aligned bounding box of a body. */
function bodyAABB(body) {
  if (body.shape === 'circle') {
    return { minX: body.x - body.r, maxX: body.x + body.r, minY: body.y - body.r, maxY: body.y + body.r };
  }
  const verts = boxVertices(body);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const v of verts) {
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
  }
  return { minX, maxX, minY, maxY };
}

function aabbsOverlap(a, b) {
  return a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
}

/** Velocity of a body at a world point (linear + angular). */
function pointVelocity(body, px, py) {
  const rx = px - body.x;
  const ry = py - body.y;
  return { x: body.vx - body.av * ry, y: body.vy + body.av * rx };
}

function applyImpulse(body, px, py, ix, iy) {
  if (body.invMass === 0) return;
  body.vx += ix * body.invMass;
  body.vy += iy * body.invMass;
  const rx = px - body.x;
  const ry = py - body.y;
  body.av += body.invInertia * (rx * iy - ry * ix);
}

function wakeBody(body) {
  if (!body.sleeping) return;
  body.sleeping = false;
  body.sleepTimer = 0;
}

export class PhysicsWorld {
  constructor() {
    this.bodies = [];
    this.gravity = 1500; // px / s^2, Earth-like at this scale
    this.wind = 0; // px / s^2 sideways
    this.onImpact = null; // (x, y, speed, bodyA, bodyB) => void
    this.impacts = []; // impacts recorded this step, for sound/particles
    this.velocityIterations = 16; // sequential-impulse passes per step; stacks need many
    this.contactCache = new Map(); // pair key -> { jn, jt, step } for warm starting
    this.stepCount = 0;
  }

  add(body) {
    this.bodies.push(body);
    return body;
  }

  remove(body) {
    const i = this.bodies.indexOf(body);
    if (i !== -1) this.bodies.splice(i, 1);
    // Waking the neighbours matters: a stack whose support was erased must
    // fall, not hang in the air asleep.
    const gone = bodyAABB(body);
    for (const other of this.bodies) {
      if (!other.static && aabbsOverlap(gone, bodyAABB(other))) wakeBody(other);
    }
  }

  clearDynamic() {
    this.bodies = this.bodies.filter((b) => b.static);
  }

  /** Radial blast: push bodies away from (x, y) and wake them. */
  explode(x, y, radius, power) {
    for (const body of this.bodies) {
      if (body.static) continue;
      const dx = body.x - x;
      const dy = body.y - y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > radius + 60) continue;
      wakeBody(body);
      const falloff = 1 - Math.min(d / radius, 1) * 0.7;
      const push = (power * falloff) / Math.max(1, Math.sqrt(body.invMass === 0 ? 1 : 1 / body.invMass) / 40);
      body.vx += (dx / d) * push;
      body.vy += (dy / d) * push - push * 0.35;
      body.av += ((Math.random() - 0.5) * push) / 40;
    }
  }

  step(dt) {
    this.stepCount++;
    this.impacts.length = 0;
    const gravity = this.gravity;
    // Integrate forces, with a whisper of air drag so jitter dies out
    // instead of accumulating in a tall stack.
    for (const body of this.bodies) {
      if (body.static || body.sleeping) continue;
      body.vy += gravity * body.gravityScale * dt;
      body.vx += this.wind * dt;
      const airDrag = 1 - Math.min(0.12 * dt, 0.05);
      body.vx *= airDrag;
      body.vy *= airDrag;
      body.av *= 1 - Math.min(0.3 * dt, 0.1);
      if (body.drag > 0) {
        body.vx *= 1 - Math.min(body.drag * dt, 0.9);
        body.vy *= 1 - Math.min(body.drag * dt, 0.9);
        body.av *= 1 - Math.min(body.drag * dt, 0.9);
      }
      body.x += body.vx * dt;
      body.y += body.vy * dt;
      body.angle += body.av * dt;
    }
    // Collide + solve.
    const contacts = this.findContacts();
    this.solveContacts(contacts, dt);
    // Sleep bookkeeping.
    for (const body of this.bodies) {
      if (body.static) continue;
      const speed = Math.hypot(body.vx, body.vy);
      if (speed < 12 && Math.abs(body.av) < 0.12) {
        body.sleepTimer += dt;
        if (body.sleepTimer > 0.4) {
          body.sleeping = true;
          body.vx = 0;
          body.vy = 0;
          body.av = 0;
        }
      } else {
        body.sleepTimer = 0;
      }
    }
  }

  findContacts() {
    const contacts = [];
    const bodies = this.bodies;
    const boxes = new Map();
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      const aabbA = bodyAABB(a);
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        if (a.static && b.static) continue;
        if (a.sleeping && b.sleeping) continue;
        const aabbB = bodyAABB(b);
        if (!aabbsOverlap(aabbA, aabbB)) continue;
        const found = this.narrowPhase(a, b);
        for (const c of found) contacts.push(c);
      }
    }
    return contacts;
  }

  narrowPhase(a, b) {
    if (a.shape === 'circle' && b.shape === 'circle') return circleCircle(a, b);
    if (a.shape === 'circle' && b.shape === 'box') return circleBox(a, b);
    if (a.shape === 'box' && b.shape === 'circle') {
      // circleBox returns contacts with normal pointing from box to circle;
      // swap so the pair order matches (a, b) by flipping the normal.
      return circleBox(b, a).map((c) => ({ ...c, nx: -c.nx, ny: -c.ny, a: b, b: a }));
    }
    return boxBox(a, b);
  }

  solveContacts(contacts, dt) {
    // Warm-start: a resting stack rebuilds the same supporting impulse every
    // step; carrying the previous step's per-pair impulse forward means the
    // iterations only correct the change, so the stack stops ratcheting
    // sideways from iteration-order asymmetry.
    const pairCounts = new Map();
    for (const c of contacts) {
      const key = pairKey(c.a, c.b);
      pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
    }
    for (const c of contacts) {
      c.jn = 0;
      c.jt = 0;
      const key = pairKey(c.a, c.b);
      const cached = this.contactCache.get(key);
      if (cached && cached.step === this.stepCount - 1) {
        const n = pairCounts.get(key) ?? 1;
        c.jn = cached.jn / n;
        c.jt = cached.jt / n;
        const tx = -c.ny;
        const ty = c.nx;
        applyImpulseTo(c.a, c.b, c.px, c.py, c.nx * c.jn + tx * c.jt, c.ny * c.jn + ty * c.jt);
      }
      // Wake a sleeping body hit hard enough.
      const rel = relativeVelocity(c);
      const speed = Math.hypot(rel.x, rel.y);
      if (speed > 40) {
        wakeBody(c.a);
        wakeBody(c.b);
      }
    }
    const iterations = this.velocityIterations;
    for (let it = 0; it < iterations; it++) {
      for (const c of contacts) solveContact(c);
    }
    // Remember this step's per-pair impulses for the next warm start.
    const totals = new Map();
    for (const c of contacts) {
      const key = pairKey(c.a, c.b);
      const total = totals.get(key) ?? { jn: 0, jt: 0 };
      total.jn += c.jn;
      total.jt += c.jt;
      totals.set(key, total);
    }
    for (const [key, total] of totals) {
      this.contactCache.set(key, { jn: total.jn, jt: total.jt, step: this.stepCount });
    }
    // Positional correction (split by inverse mass). Gentle: a hard shove
    // along a slightly tilted normal is what shears a tall stack sideways.
    for (const c of contacts) {
      const percent = 0.25;
      const slop = 0.5;
      const invMassSum = effectiveInvMass(c.a) + effectiveInvMass(c.b);
      if (invMassSum === 0) continue;
      const correction = (Math.max(c.penetration - slop, 0) / invMassSum) * percent;
      moveAlongNormal(c.a, -correction * effectiveInvMass(c.a), c);
      moveAlongNormal(c.b, correction * effectiveInvMass(c.b), c);
    }
    // Record hard impacts for sound and particles (once per step).
    for (const c of contacts) {
      const rel = relativeVelocity(c);
      const vn = rel.x * c.nx + rel.y * c.ny;
      if (vn < -90) {
        this.impacts.push({ x: c.px, y: c.py, speed: -vn, a: c.a, b: c.b });
        if (this.onImpact) this.onImpact(c.px, c.py, -vn, c.a, c.b);
      }
    }
  }
}

function pairKey(a, b) {
  return a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
}

function effectiveInvMass(body) {
  return body.sleeping ? 0 : body.invMass;
}

function moveAlongNormal(body, amount, c) {
  if (body.invMass === 0 || body.sleeping) return;
  body.x += c.nx * amount;
  body.y += c.ny * amount;
}

function relativeVelocity(c) {
  const va = pointVelocity(c.a, c.px, c.py);
  const vb = pointVelocity(c.b, c.px, c.py);
  return { x: vb.x - va.x, y: vb.y - va.y };
}

function solveContact(c) {
  const a = c.a;
  const b = c.b;
  const invMassSum = effectiveInvMass(a) + effectiveInvMass(b);
  if (invMassSum === 0) return;
  // Effective mass at the contact point, including rotation: an impulse at
  // a corner also spins the body, so the point resists more than the bare
  // translational mass. Ignoring the rotational term makes off-centre
  // contacts kick far too hard and a stack of boxes explodes.
  const rAx = c.px - a.x;
  const rAy = c.py - a.y;
  const rBx = c.px - b.x;
  const rBy = c.py - b.y;
  const invIA = a.sleeping ? 0 : a.invInertia;
  const invIB = b.sleeping ? 0 : b.invInertia;
  const rnA = rAx * c.ny - rAy * c.nx;
  const rnB = rBx * c.ny - rBy * c.nx;
  const kNormal = invMassSum + invIA * rnA * rnA + invIB * rnB * rnB;
  const rel = relativeVelocity(c);
  const vn = rel.x * c.nx + rel.y * c.ny;
  const restitution = Math.min(a.restitution, b.restitution);
  // Restitution only kicks in above a speed floor, so stacks rest quietly.
  const targetVn = vn < -45 ? -restitution * vn : 0;
  let djn = (targetVn - vn) / kNormal;
  const oldJn = c.jn;
  c.jn = Math.max(oldJn + djn, 0);
  djn = c.jn - oldJn;
  applyImpulseTo(a, b, c.px, c.py, c.nx * djn, c.ny * djn);
  // Friction: tangent impulse clamped by mu * accumulated normal impulse,
  // with the same rotational effective mass along the tangent.
  const tx = -c.ny;
  const ty = c.nx;
  const rel2 = relativeVelocity(c);
  const vt = rel2.x * tx + rel2.y * ty;
  const rtA = rAx * ty - rAy * tx;
  const rtB = rBx * ty - rBy * tx;
  const kTangent = invMassSum + invIA * rtA * rtA + invIB * rtB * rtB;
  const mu = Math.sqrt(a.friction * b.friction);
  let djt = -vt / kTangent;
  const maxFriction = mu * c.jn;
  const oldJt = c.jt;
  c.jt = Math.max(-maxFriction, Math.min(oldJt + djt, maxFriction));
  djt = c.jt - oldJt;
  applyImpulseTo(a, b, c.px, c.py, tx * djt, ty * djt);
}

function applyImpulseTo(a, b, px, py, ix, iy) {
  if (!a.sleeping) applyImpulse(a, px, py, -ix, -iy);
  if (!b.sleeping) applyImpulse(b, px, py, ix, iy);
}

// ---- narrow phase ----

function circleCircle(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const minDist = a.r + b.r;
  if (dist >= minDist || dist === 0) return [];
  const nx = dx / dist;
  const ny = dy / dist;
  return [
    {
      a,
      b,
      px: a.x + nx * a.r,
      py: a.y + ny * a.r,
      nx,
      ny,
      penetration: minDist - dist,
      jn: 0,
      jt: 0,
    },
  ];
}

function circleBox(circle, box) {
  // Circle vs box: closest point on the box to the circle centre.
  const c = Math.cos(-box.angle);
  const s = Math.sin(-box.angle);
  const dx = circle.x - box.x;
  const dy = circle.y - box.y;
  const localX = dx * c - dy * s;
  const localY = dx * s + dy * c;
  const hw = box.w / 2;
  const hh = box.h / 2;
  const clampedX = Math.max(-hw, Math.min(localX, hw));
  const clampedY = Math.max(-hh, Math.min(localY, hh));
  const inside = localX >= -hw && localX <= hw && localY >= -hh && localY <= hh;
  let nx;
  let ny;
  let penetration;
  let px;
  let py;
  if (inside) {
    // Centre inside the box: push out along the shallowest axis.
    const pushLeft = localX + hw;
    const pushRight = hw - localX;
    const pushTop = localY + hh;
    const pushBottom = hh - localY;
    const min = Math.min(pushLeft, pushRight, pushTop, pushBottom);
    let lx = 0;
    let ly = 0;
    if (min === pushLeft) lx = -1;
    else if (min === pushRight) lx = 1;
    else if (min === pushTop) ly = -1;
    else ly = 1;
    const wc = Math.cos(box.angle);
    const ws = Math.sin(box.angle);
    nx = lx * wc - ly * ws;
    ny = lx * ws + ly * wc;
    penetration = circle.r + min;
    px = circle.x;
    py = circle.y;
  } else {
    // The normal points from the box towards the circle: from the closest
    // point on the box back to the circle's centre. (The sign matters: the
    // other way, a resting ball gets no support impulse, sinks until its
    // centre is inside the box, and wedges under anything it should roll on.)
    const wx = localX - clampedX;
    const wy = localY - clampedY;
    const dist = Math.hypot(wx, wy);
    if (dist >= circle.r || dist === 0) return [];
    const wc = Math.cos(box.angle);
    const ws = Math.sin(box.angle);
    // Local normal (from box towards circle) rotated into world space.
    nx = (wx / dist) * wc - (wy / dist) * ws;
    ny = (wx / dist) * ws + (wy / dist) * wc;
    penetration = circle.r - dist;
    px = box.x + clampedX * wc - clampedY * ws;
    py = box.y + clampedX * ws + clampedY * wc;
  }
  return [{ a: box, b: circle, px, py, nx, ny, penetration, jn: 0, jt: 0 }];
}

function projectVertices(verts, ax, ay) {
  let min = Infinity;
  let max = -Infinity;
  for (const v of verts) {
    const d = v.x * ax + v.y * ay;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

function boxBox(a, b) {
  const vertsA = boxVertices(a);
  const vertsB = boxVertices(b);
  const axes = [];
  for (const body of [a, b]) {
    const c = Math.cos(body.angle);
    const s = Math.sin(body.angle);
    axes.push({ x: c, y: s, fromA: body === a });
    axes.push({ x: -s, y: c, fromA: body === a });
  }
  let minOverlap = Infinity;
  let bestAxis = null;
  for (const axis of axes) {
    const pa = projectVertices(vertsA, axis.x, axis.y);
    const pb = projectVertices(vertsB, axis.x, axis.y);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return [];
    if (overlap < minOverlap) {
      minOverlap = overlap;
      bestAxis = axis;
    }
  }
  // Normal should point from A to B.
  let nx = bestAxis.x;
  let ny = bestAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  // Contact manifold (Box2D-lite style): the face of least penetration is
  // the reference face, the most anti-parallel face of the other box is the
  // incident face, and the incident face is clipped against the reference
  // face's sides. That yields TWO contact points for a resting box — one at
  // each bottom corner — so the solver can hold a stack upright instead of
  // spinning it off a single corner contact.
  const ref = bestAxis.fromA ? a : b;
  const inc = bestAxis.fromA ? b : a;
  // Reference face normal: the axis direction pointing from ref to inc.
  let refNx = nx;
  let refNy = ny;
  if (ref === b) {
    refNx = -nx;
    refNy = -ny;
  }
  const refFace = faceOf(ref, refNx, refNy);
  const incFace = mostAntiParallelFace(inc, refNx, refNy);
  // Clip the incident face against the reference face's side planes.
  const tangent = { x: -refNy, y: refNx };
  const half = refFace.half;
  let segment = [incFace.p1, incFace.p2];
  segment = clipSegment(segment, tangent, -half, refFace.center);
  segment = clipSegment(segment, { x: -tangent.x, y: -tangent.y }, -half, refFace.center);
  const contacts = [];
  for (const p of segment) {
    const separation = (p.x - refFace.center.x) * refNx + (p.y - refFace.center.y) * refNy;
    if (separation > 0.5) continue;
    contacts.push({
      a,
      b,
      px: p.x,
      py: p.y,
      nx,
      ny,
      penetration: Math.max(0, -separation),
      jn: 0,
      jt: 0,
    });
  }
  if (contacts.length > 0) return contacts.slice(0, 2);
  // Fallback: the deepest overlap, so a graze still collides.
  return [
    {
      a,
      b,
      px: (a.x + b.x) / 2,
      py: (a.y + b.y) / 2,
      nx,
      ny,
      penetration: minOverlap,
      jn: 0,
      jt: 0,
    },
  ];
}

/** The face of `body` whose outward normal best matches (nx, ny). */
function faceOf(body, nx, ny) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const u = { x: c, y: s }; // local +x
  const v = { x: -s, y: c }; // local +y
  const faces = [
    { n: u, half: body.h / 2, center: { x: body.x + u.x * (body.w / 2), y: body.y + u.y * (body.w / 2) } },
    { n: { x: -u.x, y: -u.y }, half: body.h / 2, center: { x: body.x - u.x * (body.w / 2), y: body.y - u.y * (body.w / 2) } },
    { n: v, half: body.w / 2, center: { x: body.x + v.x * (body.h / 2), y: body.y + v.y * (body.h / 2) } },
    { n: { x: -v.x, y: -v.y }, half: body.w / 2, center: { x: body.x - v.x * (body.h / 2), y: body.y - v.y * (body.h / 2) } },
  ];
  let best = faces[0];
  let bestDot = -Infinity;
  for (const face of faces) {
    const d = face.n.x * nx + face.n.y * ny;
    if (d > bestDot) {
      bestDot = d;
      best = face;
    }
  }
  return best;
}

/** The endpoints of the face of `body` most opposed to (nx, ny). */
function mostAntiParallelFace(body, nx, ny) {
  const face = faceOf(body, -nx, -ny);
  const tangent = { x: -face.n.y, y: face.n.x };
  return {
    p1: { x: face.center.x + tangent.x * face.half, y: face.center.y + tangent.y * face.half },
    p2: { x: face.center.x - tangent.x * face.half, y: face.center.y - tangent.y * face.half },
  };
}

/** Clip a 2-point segment to the half-plane dot(p - origin, dir) >= offset. */
function clipSegment(segment, dir, offset, origin) {
  const out = [];
  const dist = (p) => (p.x - origin.x) * dir.x + (p.y - origin.y) * dir.y - offset;
  const [p1, p2] = segment;
  const d1 = dist(p1);
  const d2 = dist(p2);
  if (d1 >= 0) out.push(p1);
  if (d2 >= 0) out.push(p2);
  if ((d1 >= 0) !== (d2 >= 0)) {
    const t = d1 / (d1 - d2);
    out.push({ x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t });
  }
  return out.slice(0, 2);
}
