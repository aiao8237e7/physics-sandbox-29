// Tumbleworks physics core: a small verlet point-and-link engine.
// Bodies are clouds of points tied by distance links. Boxes are four corner
// points with edge and diagonal links; balls are one heavy point with a
// radius; ropes are chains of light points. Links can snap when strained,
// which is what makes structures collapse instead of just wobbling.

export const MATERIALS = {
  wood:   { name: 'Wood',   color: '#b07a3e', dark: '#7d5527', mass: 1.0, bounce: 0.15, break: 0.34, friction: 0.6 },
  metal:  { name: 'Metal',  color: '#8d9aa8', dark: '#5d6b7a', mass: 1.8, bounce: 0.10, break: 0.45, friction: 0.4 },
  stone:  { name: 'Stone',  color: '#6f6a63', dark: '#4a4641', mass: 2.6, bounce: 0.05, break: 0.55, friction: 0.8 },
  glass:  { name: 'Glass',  color: '#9fd8e8', dark: '#5fa8bd', mass: 0.7, bounce: 0.20, break: 0.07, friction: 0.2 },
  rope:   { name: 'Rope',   color: '#c9a86a', dark: '#9a7c46', mass: 0.4, bounce: 0.05, break: 0.45, friction: 0.5 },
  balloon:{ name: 'Balloon',color: '#e4572e', dark: '#a83218', mass: 0.25, bounce: 0.45, break: 0.20, friction: 0.3 },
  wheel:  { name: 'Wheel',  color: '#3d3d4d', dark: '#23232e', mass: 1.4, bounce: 0.35, break: 0.25, friction: 0.9 },
  bomb:   { name: 'Bomb',   color: '#22222a', dark: '#000000', mass: 1.2, bounce: 0.10, break: 0.99, friction: 0.5 },
  crate:  { name: 'Crate',  color: '#c98f4e', dark: '#8f6228', mass: 1.1, bounce: 0.20, break: 0.30, friction: 0.7 },
  ball:   { name: 'Ball',   color: '#4e9b47', dark: '#2f6b2a', mass: 1.0, bounce: 0.62, break: 0.99, friction: 0.4 },
};

export function createWorld(width, height) {
  return {
    width, height,
    points: [],      // {x,y,px,py,r,invMass,mat,body,static}
    links: [],       // {a,b,rest,stiff,break,mat,alive}
    bodies: [],      // {id,kind,mat,pts,extra}
    statics: [],     // {x1,y1,x2,y2,mat} ground / platforms / ramps
    particles: [],   // {x,y,vx,vy,life,maxLife,color,size,grav}
    gravity: { x: 0, y: 980 },
    wind: 0,
    paused: false,
    time: 0,
    nextBodyId: 1,
    events: [],      // {type, x, y, power} filled by the step, read by audio/render
  };
}

export function addPoint(world, x, y, opts = {}) {
  const mat = MATERIALS[opts.mat || 'wood'];
  const p = {
    x, y, px: x, py: y,
    r: opts.r ?? 6,
    invMass: opts.fixed ? 0 : 1 / (mat.mass * (opts.massMul ?? 1)),
    mat: opts.mat || 'wood',
    body: opts.body ?? -1,
    fixed: !!opts.fixed,
    bounce: mat.bounce,
  };
  world.points.push(p);
  return world.points.length - 1;
}

export function addLink(world, a, b, opts = {}) {
  const pa = world.points[a], pb = world.points[b];
  const dx = pb.x - pa.x, dy = pb.y - pa.y;
  const link = {
    a, b,
    rest: opts.rest ?? Math.hypot(dx, dy),
    stiff: opts.stiff ?? 1,
    break: opts.break ?? MATERIALS[opts.mat || 'wood'].break,
    mat: opts.mat || 'wood',
    alive: true,
  };
  world.links.push(link);
  return world.links.length - 1;
}

function bodyId(world) { return world.nextBodyId++; }

export function addBox(world, cx, cy, w, h, mat, angle = 0) {
  const id = bodyId(world);
  const hw = w / 2, hh = h / 2;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  const pts = corners.map(([lx, ly]) => addPoint(world,
    cx + lx * cos - ly * sin, cy + lx * sin + ly * cos,
    { mat, body: id, r: 5, massMul: (w * h) / 3600 }));
  for (let i = 0; i < 4; i++) addLink(world, pts[i], pts[(i + 1) % 4], { mat, stiff: 1 });
  addLink(world, pts[0], pts[2], { mat, stiff: 0.9 });
  addLink(world, pts[1], pts[3], { mat, stiff: 0.9 });
  const body = { id, kind: 'box', mat, pts, w, h, label: MATERIALS[mat].name };
  world.bodies.push(body);
  return body;
}

export function addBall(world, cx, cy, r, mat) {
  const id = bodyId(world);
  const p = addPoint(world, cx, cy, { mat, body: id, r, massMul: (r * r) / 400 });
  const body = { id, kind: 'ball', mat, pts: [p], r, label: MATERIALS[mat].name };
  world.bodies.push(body);
  return body;
}

export function addRope(world, x1, y1, x2, y2, segments = 8, mat = 'rope') {
  const id = bodyId(world);
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    pts.push(addPoint(world, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t,
      { mat, body: id, r: 3, massMul: 0.5, fixed: i === 0 }));
  }
  for (let i = 0; i < segments; i++) {
    addLink(world, pts[i], pts[i + 1], { mat, stiff: 1, break: MATERIALS.rope.break });
  }
  const body = { id, kind: 'rope', mat, pts, label: 'Rope' };
  world.bodies.push(body);
  return body;
}

export function weldBoxes(world, lower, upper, breakVal = 1.0) {
  // Join two stacked boxes with two short steel links so a tower stands as
  // one structure until something knocks it over.
  addLink(world, lower.pts[0], upper.pts[3], { mat: 'metal', stiff: 1, break: breakVal });
  addLink(world, lower.pts[1], upper.pts[2], { mat: 'metal', stiff: 1, break: breakVal });
}

export function weldCart(world, wheelL, wheelR, chassis, crate) {
  // Pin the chassis to both wheel hubs and the crate to the chassis, so the
  // cart rolls as one vehicle instead of falling apart on its own.
  addLink(world, chassis.pts[3], wheelL.pts[0], { mat: 'metal', stiff: 1, break: 2.5 });
  addLink(world, chassis.pts[2], wheelR.pts[0], { mat: 'metal', stiff: 1, break: 2.5 });
  addLink(world, crate.pts[3], chassis.pts[0], { mat: 'metal', stiff: 1, break: 2.5 });
  addLink(world, crate.pts[2], chassis.pts[1], { mat: 'metal', stiff: 1, break: 2.5 });
}

export function addWheel(world, cx, cy, r) {
  const id = bodyId(world);
  const hub = addPoint(world, cx, cy, { mat: 'wheel', body: id, r: 7, massMul: 1.2 });
  const rim = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    rim.push(addPoint(world, cx + Math.cos(a) * r, cy + Math.sin(a) * r,
      { mat: 'wheel', body: id, r: 7, massMul: 0.8 }));
  }
  for (let i = 0; i < 8; i++) {
    addLink(world, hub, rim[i], { mat: 'wheel', stiff: 1, break: 1.5 });
    addLink(world, rim[i], rim[(i + 1) % 8], { mat: 'wheel', stiff: 1, break: 1.5 });
  }
  const body = { id, kind: 'wheel', mat: 'wheel', pts: [hub, ...rim], r, label: 'Wheel' };
  world.bodies.push(body);
  return body;
}

export function spawnDebris(world, x, y, count, color, speed = 260) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.3 + Math.random() * 0.7);
    world.particles.push({
      x, y,
      vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120,
      life: 0, maxLife: 0.5 + Math.random() * 0.7,
      color, size: 2 + Math.random() * 4, grav: 700,
    });
  }
}

export function explode(world, x, y, radius = 170, power = 1400) {
  world.events.push({ type: 'boom', x, y, power });
  spawnDebris(world, x, y, 42, '#ff9a3c', 420);
  spawnDebris(world, x, y, 24, '#5a5a66', 300);
  spawnDebris(world, x, y, 16, '#ffd23c', 520);
  for (const p of world.points) {
    if (p.fixed || p.invMass === 0) continue;
    const dx = p.x - x, dy = p.y - y;
    const d = Math.hypot(dx, dy);
    if (d < radius && d > 1) {
      const f = (1 - d / radius) * power * p.invMass;
      p.px -= (dx / d) * f * 0.016;
      p.py -= (dy / d) * f * 0.016;
    }
  }
  // Snap weak links near the blast.
  for (const l of world.links) {
    if (!l.alive) continue;
    const pa = world.points[l.a], pb = world.points[l.b];
    const mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2;
    if (Math.hypot(mx - x, my - y) < radius * 0.8 && l.break < 0.5) {
      l.alive = false;
      const mat = MATERIALS[l.mat];
      spawnDebris(world, mx, my, 5, mat.color, 160);
      world.events.push({ type: 'snap', x: mx, y: my });
    }
  }
  // Bombs caught in the blast chain-detonate.
  for (const b of [...world.bodies]) {
    if (b.mat !== 'bomb') continue;
    const p = world.points[b.pts[0]];
    if (Math.hypot(p.x - x, p.y - y) < radius) {
      removeBodySafe(world, b);
      explode(world, p.x, p.y, 150, 1100);
    }
  }
}

// Remove a body and re-index everything that pointed at its points.
export function removeBodySafe(world, body) {
  const gone = new Set(body.pts);
  const oldPoints = world.points;
  const remap = new Map();
  const kept = [];
  oldPoints.forEach((p, i) => { if (!gone.has(i)) { remap.set(i, kept.length); kept.push(p); } });
  world.points = kept;
  world.links = world.links
    .filter(l => remap.has(l.a) && remap.has(l.b))
    .map(l => ({ ...l, a: remap.get(l.a), b: remap.get(l.b) }));
  for (const b of world.bodies) b.pts = b.pts.map(i => remap.get(i)).filter(i => i !== undefined);
  world.bodies = world.bodies.filter(b => b !== body);
}

function collideStatics(world, p) {
  for (const s of world.statics) {
    const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
    const len2 = dx * dx + dy * dy || 1;
    let t = ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = s.x1 + dx * t, cy = s.y1 + dy * t;
    const ox = p.x - cx, oy = p.y - cy;
    const d = Math.hypot(ox, oy);
    if (d < p.r && d > 0.0001) {
      const push = (p.r - d) / d;
      p.x += ox * push;
      p.y += oy * push;
      // Kill the velocity component pushing into the surface, keep the rest.
      const nx = ox / d, ny = oy / d;
      const vx = p.x - p.px, vy = p.y - p.py;
      const vn = vx * nx + vy * ny;
      if (vn < 0) {
        p.px = p.x - (vx - nx * vn * (1 + p.bounce));
        p.py = p.y - (vy - ny * vn * (1 + p.bounce));
      }
    }
  }
  // World walls.
  if (p.x < p.r) p.x = p.r;
  if (p.x > world.width - p.r) p.x = world.width - p.r;
  if (p.y < p.r) p.y = p.r;
  if (p.y > world.height - p.r) p.y = world.height - p.r;
}

function collideBalls(world) {
  const pts = world.points;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    if (a.invMass === 0) continue;
    for (let j = i + 1; j < pts.length; j++) {
      const b = pts[j];
      if (b.invMass === 0 || a.body === b.body) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const rr = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr || d2 < 0.0001) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d, ny = dy / d;
      const overlap = (rr - d) / 2;
      const wa = a.invMass / (a.invMass + b.invMass);
      const wb = 1 - wa;
      a.x -= nx * overlap * wa;
      a.y -= ny * overlap * wa;
      b.x += nx * overlap * wb;
      b.y += ny * overlap * wb;
      const rvx = (b.x - b.px) - (a.x - a.px);
      const rvy = (b.y - b.py) - (a.y - a.py);
      const vn = rvx * nx + rvy * ny;
      if (vn < 0) {
        const rest = Math.min(a.bounce, b.bounce);
        const imp = -(1 + rest) * vn / (a.invMass + b.invMass);
        a.px += nx * imp * a.invMass * 0.5;
        a.py += ny * imp * a.invMass * 0.5;
        b.px -= nx * imp * b.invMass * 0.5;
        b.py -= ny * imp * b.invMass * 0.5;
        if (-vn > 6) world.events.push({ type: 'hit', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, power: -vn });
      }
    }
  }
}

export function stepWorld(world, dt) {
  if (world.paused) return;
  world.events.length = 0; // fresh events for this step; main.js reads them after
  world.time += dt;
  const sub = 4;
  const h = dt / sub;
  for (let s = 0; s < sub; s++) {
    for (const p of world.points) {
      if (p.fixed || p.invMass === 0) continue;
      const vx = (p.x - p.px) * 0.995;
      const vy = (p.y - p.py) * 0.995;
      p.px = p.x; p.py = p.y;
      let gx = world.gravity.x, gy = world.gravity.y;
      if (p.mat === 'balloon') gy = -260; // balloons rise
      p.x += vx + (gx + world.wind * 260) * h * h;
      p.y += vy + gy * h * h;
    }
    for (let iter = 0; iter < 4; iter++) {
      for (const l of world.links) {
        if (!l.alive) continue;
        const a = world.points[l.a], b = world.points[l.b];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.0001;
        // Strain is measured against the longer of the rest length and 12px:
        // short weld and anchor links would otherwise snap from a few
        // pixels of ordinary sag or settle.
        const strain = Math.abs(d - l.rest) / Math.max(l.rest, 12);
        if (strain > l.break) {
          l.alive = false;
          const mat = MATERIALS[l.mat];
          spawnDebris(world, (a.x + b.x) / 2, (a.y + b.y) / 2, 4, mat.color, 120);
          world.events.push({ type: 'snap', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
          continue;
        }
        const diff = (d - l.rest) / d;
        const wa = a.invMass / (a.invMass + b.invMass || 1);
        const wb = 1 - wa;
        const k = l.stiff * 0.5;
        a.x += dx * diff * k * wa;
        a.y += dy * diff * k * wa;
        b.x -= dx * diff * k * wb;
        b.y -= dy * diff * k * wb;
      }
    }
    for (const p of world.points) collideStatics(world, p);
    collideBalls(world);
  }
  // Particles.
  for (const pt of world.particles) {
    pt.life += dt;
    pt.vy += pt.grav * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
  }
  world.particles = world.particles.filter(pt => pt.life < pt.maxLife);
}
