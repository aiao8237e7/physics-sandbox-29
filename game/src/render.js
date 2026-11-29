// Tumbleworks renderer: draws the whole scene on one canvas — sky, hills,
// ground, static platforms, every body, particles and tool overlays. All
// art is drawn in code; there are no image assets.

import { MATERIALS } from './physics.js';

const SKY_TOP = '#7ec8f2';
const SKY_BOTTOM = '#dff3ff';

export function drawScene(ctx, world, view) {
  const W = world.width, H = world.height;
  // Sky.
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, SKY_TOP);
  sky.addColorStop(0.62, SKY_BOTTOM);
  sky.addColorStop(0.62, '#cfe8c0');
  sky.addColorStop(1, '#a8c98f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Sun and drifting clouds.
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath(); ctx.arc(640, 80, 42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 4; i++) {
    const cx = ((world.time * 12 + i * 330) % (W + 260)) - 130;
    const cy = 70 + i * 46;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 62, 20, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 34, cy + 6, 44, 16, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant hills.
  ctx.fillStyle = '#9cc184';
  ctx.beginPath();
  ctx.moveTo(0, 560);
  for (let x = 0; x <= W; x += 40) ctx.lineTo(x, 560 - Math.sin(x * 0.006 + 1.2) * 46 - Math.sin(x * 0.013) * 18);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();

  // Ground and static platforms.
  for (const s of world.statics) {
    const isGround = s.y2 - s.y1 < 2 && s.y1 > H - 120;
    ctx.strokeStyle = isGround ? '#6b4f2a' : '#5d6b7a';
    ctx.lineWidth = isGround ? 10 : 8;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
    ctx.strokeStyle = isGround ? '#8a6a3c' : '#8d9aa8';
    ctx.lineWidth = isGround ? 6 : 4;
    ctx.beginPath(); ctx.moveTo(s.x1, s.y1 - 2); ctx.lineTo(s.x2, s.y2 - 2); ctx.stroke();
  }

  // Target zone (launch challenge).
  if (view.target) {
    const t = view.target;
    ctx.save();
    ctx.fillStyle = 'rgba(78,155,71,0.18)';
    ctx.strokeStyle = '#4e9b47';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#2f6b2a';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TARGET', t.x, t.y - t.r - 8);
    ctx.restore();
  }

  // Bodies.
  for (const body of world.bodies) drawBody(ctx, world, body);

  // Particles.
  for (const pt of world.particles) {
    const a = 1 - pt.life / pt.maxLife;
    ctx.globalAlpha = Math.max(0, a);
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Tool overlays: spawn ghost, rope drag line, grab spring.
  if (view.ghost) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#1c3d5a';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    if (view.ghost.kind === 'ball') {
      ctx.beginPath(); ctx.arc(view.ghost.x, view.ghost.y, view.ghost.r, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.strokeRect(view.ghost.x - view.ghost.w / 2, view.ghost.y - view.ghost.h / 2, view.ghost.w, view.ghost.h);
    }
    ctx.restore();
  }
  if (view.ropeDrag) {
    ctx.save();
    ctx.strokeStyle = '#c9a86a';
    ctx.lineWidth = 3;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(view.ropeDrag.x1, view.ropeDrag.y1); ctx.lineTo(view.ropeDrag.x2, view.ropeDrag.y2); ctx.stroke();
    ctx.restore();
  }
  if (view.grabLine) {
    ctx.save();
    ctx.strokeStyle = '#e4572e';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(view.grabLine.x1, view.grabLine.y1); ctx.lineTo(view.grabLine.x2, view.grabLine.y2); ctx.stroke();
    ctx.fillStyle = '#e4572e';
    ctx.beginPath(); ctx.arc(view.grabLine.x2, view.grabLine.y2, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function drawBody(ctx, world, body) {
  const mat = MATERIALS[body.mat];
  const pts = body.pts.map(i => world.points[i]);
  if (body.kind === 'rope') {
    ctx.strokeStyle = mat.color;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.fillStyle = mat.dark;
    for (const p of pts) { ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2); ctx.fill(); }
    return;
  }
  if (body.kind === 'ball' || body.kind === 'wheel') {
    const c = pts[0];
    const r = body.r;
    if (body.mat === 'balloon') {
      // Envelope + string + basket knot.
      ctx.fillStyle = mat.color;
      ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.ellipse(c.x - r * 0.35, c.y - r * 0.4, r * 0.3, r * 0.45, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = mat.dark;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(c.x, c.y + r); ctx.lineTo(c.x, c.y + r + 26); ctx.stroke();
      return;
    }
    if (body.kind === 'wheel') {
      ctx.fillStyle = mat.color;
      ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d8d8de';
      ctx.beginPath(); ctx.arc(c.x, c.y, r * 0.32, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#d8d8de';
      ctx.lineWidth = 3;
      for (let i = 1; i < pts.length; i++) {
        ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(pts[i].x, pts[i].y); ctx.stroke();
      }
      ctx.strokeStyle = mat.dark;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.stroke();
      return;
    }
    if (body.mat === 'bomb') {
      ctx.fillStyle = mat.color;
      ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ff9a3c';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(c.x, c.y - r); ctx.quadraticCurveTo(c.x + 8, c.y - r - 12, c.x + 16, c.y - r - 8); ctx.stroke();
      ctx.fillStyle = '#ffd23c';
      ctx.beginPath(); ctx.arc(c.x + 16, c.y - r - 8, 3.5, 0, Math.PI * 2); ctx.fill();
      return;
    }
    ctx.fillStyle = mat.color;
    ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(c.x - r * 0.3, c.y - r * 0.35, r * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = mat.dark;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.stroke();
    return;
  }
  // Box-like bodies: polygon through the corner points — unless the box has
  // come apart (its corners scattered far beyond its own size), in which case
  // draw each corner as a separate debris chunk instead of one giant slab.
  const maxEdge = Math.max(...pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    return Math.hypot(q.x - p.x, q.y - p.y);
  }));
  if (maxEdge > Math.max(body.w, body.h) * 1.9) {
    ctx.fillStyle = mat.color;
    ctx.strokeStyle = mat.dark;
    ctx.lineWidth = 1.5;
    pts.forEach((p, i) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(i * 0.7);
      ctx.fillRect(-6, -6, 12, 12);
      ctx.strokeRect(-6, -6, 12, 12);
      ctx.restore();
    });
    return;
  }
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = mat.color;
  ctx.fill();
  ctx.strokeStyle = mat.dark;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Material texture: wood grain, glass shine, stone cracks, crate cross.
  ctx.save();
  ctx.clip();
  if (body.mat === 'wood' || body.mat === 'crate') {
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 1.5;
    const cx = (pts[0].x + pts[2].x) / 2, cy = (pts[0].y + pts[2].y) / 2;
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(pts[2].x, pts[2].y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(pts[1].x, pts[1].y); ctx.lineTo(pts[3].x, pts[3].y); ctx.stroke();
    void cx; void cy;
  } else if (body.mat === 'glass') {
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(pts[1].x, pts[1].y);
    ctx.lineTo((pts[1].x + pts[2].x) / 2, (pts[1].y + pts[2].y) / 2);
    ctx.lineTo((pts[0].x + pts[3].x) / 2, (pts[0].y + pts[3].y) / 2);
    ctx.closePath(); ctx.fill();
  } else if (body.mat === 'metal') {
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(Math.min(...pts.map(p => p.x)), Math.min(...pts.map(p => p.y)),
      Math.abs(pts[1].x - pts[0].x), 4);
  } else if (body.mat === 'stone') {
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.arc((pts[0].x + pts[2].x) / 2, (pts[0].y + pts[2].y) / 2, 4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
