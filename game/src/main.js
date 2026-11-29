// Tumbleworks main: wires the physics world to the canvas, the build
// toolbar, the tools and the two challenges. The game starts in free play
// with a busy scene already built, so the first thing a player sees is a
// world in motion, not an empty field.
//
// Tools: spawn (pick a material, click to place; drag for rope), grab
// (drag any part), weld (click two parts to join them), delete, explode.
// World controls: wind, gravity flip, pause, clear, and the two challenges.

import {
  MATERIALS, addBall, addBox, addLink, addRope, addWheel, createWorld,
  explode, removeBodySafe, spawnDebris, stepWorld,
} from './physics.js';
import { drawScene } from './render.js';
import { LAUNCH_TARGET, WORLD_H, WORLD_W, bridgeScene, freePlayScene, launchScene, shotScene } from './scenes.js';
import { ensureAudio, playSound } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = WORLD_W;
canvas.height = WORLD_H;

const $ = id => document.getElementById(id);
const hudParts = $('hud-parts');
const hudScore = $('hud-score');
const hudMode = $('hud-mode');
const hudMsg = $('hud-msg');
const toastEl = $('toast');

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const shot = shotName ? shotScene(shotName) : null;

let world = shot ? shot.world : freePlayScene();
let mode = shotName === 'build' ? 'bridge' : 'free';
if (shotName === 'vehicle') mode = 'launch';
if (shotName === 'collapse') mode = 'free';

let score = 0;
let builtCount = 0;
let selectedMat = 'wood';
let tool = 'spawn';
let windLevel = 0; // -1, 0, 1
let gravityDown = true;
let challenge = null; // {kind:'bridge'|'launch', state, weightBody, holdT}
let mouse = { x: 0, y: 0, down: false };
let ropeStart = null;
let grabPoint = -1;
let weldFirst = -1;
let pendingActions = shot ? shot.actions.map(a => ({ ...a, done: false })) : [];

// Screenshot mode: headless browsers run requestAnimationFrame at an
// unpredictable rate, so pre-run the world in fixed 1/60 steps before the
// first paint. The shot is then a real, settled state of the simulation —
// the bridge sagging, the tower mid-collapse, the cart mid-flight —
// instead of whatever the first few frames happened to catch.
const SHOT_PRERUN = { cover: 2.2, collapse: 1.5, vehicle: 1.3, build: 2.0 };
function shotApi() {
  return {
    boomAt: (x, y) => { explode(world, x, y, 200, 1500); },
    launchCart,
  };
}
if (shot) {
  const total = SHOT_PRERUN[shotName] ?? 2;
  const step = 1 / 60;
  for (let t = 0; t < total; t += step) {
    for (const a of pendingActions) {
      if (!a.done && world.time >= a.at) { a.done = true; a.run(world, shotApi()); }
    }
    stepWorld(world, step);
  }
}

function toast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => toastEl.classList.remove('show'), 2600);
}

function addScore(n, why) {
  score += n;
  hudScore.textContent = 'Score ' + score;
  if (why) toast(why + '  +' + n);
}

function refreshHud() {
  hudParts.textContent = 'Parts ' + world.bodies.length + '  ·  Links ' + world.links.filter(l => l.alive).length;
  hudMode.textContent = mode === 'free' ? 'Free Play' : mode === 'bridge' ? 'Challenge: Bridge the Gap' : 'Challenge: Launch the Cart';
}

// ---- spawning -------------------------------------------------------------

const SPAWN_SIZE = {
  wood: [64, 18], metal: [64, 18], stone: [56, 56], glass: [56, 56],
  crate: [44, 44], ball: [16], bomb: [18], balloon: [24], wheel: [22],
};

function spawnAt(mat, x, y) {
  let body;
  if (mat === 'ball' || mat === 'bomb' || mat === 'balloon') {
    body = addBall(world, x, y, SPAWN_SIZE[mat][0], mat);
  } else if (mat === 'wheel') {
    body = addWheel(world, x, y, SPAWN_SIZE.wheel[0]);
  } else {
    const [w, h] = SPAWN_SIZE[mat];
    body = addBox(world, x, y, w, h, mat);
  }
  builtCount++;
  playSound('place');
  spawnDebris(world, x, y, 6, MATERIALS[mat].color, 90);
  refreshHud();
  return body;
}

// ---- challenges -----------------------------------------------------------

function startBridge() {
  world = bridgeScene();
  mode = 'bridge';
  challenge = { kind: 'bridge', state: 'build', weightBody: null, holdT: 0 };
  score = 0; builtCount = 0;
  hudScore.textContent = 'Score 0';
  refreshHud();
  toast('Build a bridge across the gap, then drop the weight!');
}

function startLaunch() {
  world = launchScene();
  mode = 'launch';
  challenge = { kind: 'launch', state: 'ready', weightBody: null, holdT: 0 };
  score = 0; builtCount = 0;
  hudScore.textContent = 'Score 0';
  refreshHud();
  toast('Build or nudge the cart, then launch it into the target ring!');
}

function startFree() {
  world = freePlayScene();
  mode = 'free';
  challenge = null;
  refreshHud();
  toast('Free play — build anything, then break it.');
}

function dropWeight() {
  if (!challenge || challenge.kind !== 'bridge' || challenge.state !== 'build') return;
  challenge.weightBody = addBall(world, 640, 120, 30, 'stone');
  challenge.state = 'falling';
  toast('Weight dropped — hold it!');
  playSound('launch');
}

// Shove the cart as one vehicle: find the leftmost wheel, then push every
// body near it (wheels, chassis, crate, the ball on top) so the assembly
// flies together instead of tearing apart at its welds.
function shoveCart() {
  const wheels = world.bodies.filter(b => b.kind === 'wheel');
  if (!wheels.length) return;
  let cx = Infinity, cy = 0;
  for (const w of wheels) {
    const p = world.points[w.pts[0]];
    if (p.x < cx) { cx = p.x; cy = p.y; }
  }
  for (const b of world.bodies) {
    let bx = 0, by = 0;
    for (const i of b.pts) { bx += world.points[i].x; by += world.points[i].y; }
    bx /= b.pts.length; by /= b.pts.length;
    if (Math.hypot(bx - cx, by - cy) < 200) {
      for (const i of b.pts) {
        const p = world.points[i];
        p.px -= 8; p.py -= 5;
      }
    }
  }
}

function launchCart() {
  if (!challenge || challenge.kind !== 'launch') {
    // In free play, launch just shoves the cart right and up.
    shoveCart();
    playSound('launch');
    return;
  }
  if (challenge.state !== 'ready') return;
  challenge.state = 'flying';
  shoveCart();
  playSound('launch');
  toast('Cart launched!');
}

function checkChallenge() {
  if (!challenge) return;
  if (challenge.kind === 'bridge' && challenge.state === 'falling' && challenge.weightBody) {
    const p = world.points[challenge.weightBody.pts[0]];
    if (!p) { challenge.state = 'failed'; toast('The weight fell through!'); return; }
    const overGap = p.x > 500 && p.x < 780;
    const held = p.y < 700 && Math.abs(p.x - p.px) < 1.5 && Math.abs(p.y - p.py) < 1.5;
    if (overGap && held) {
      challenge.holdT += 1 / 60;
      if (challenge.holdT > 3) {
        challenge.state = 'won';
        addScore(500, 'Bridge held the weight!');
        playSound('win');
      }
    } else if (p.y > 705) {
      challenge.state = 'failed';
      addScore(0);
      toast('The bridge gave way… rebuild and try again!');
    }
  }
  if (challenge.kind === 'launch' && challenge.state === 'flying') {
    for (const b of world.bodies) {
      for (const i of b.pts) {
        const p = world.points[i];
        if (Math.hypot(p.x - LAUNCH_TARGET.x, p.y - LAUNCH_TARGET.y) < LAUNCH_TARGET.r) {
          challenge.state = 'won';
          addScore(500, 'Bullseye! Cart reached the target!');
          playSound('win');
          return;
        }
      }
    }
    const cartGone = world.bodies.every(b => b.kind !== 'wheel');
    const settled = world.bodies.some(b => b.kind === 'wheel' &&
      world.points[b.pts[0]] && Math.abs(world.points[b.pts[0]].y - world.points[b.pts[0]].py) < 0.4);
    if (cartGone || (settled && world.time > 6)) {
      challenge.state = 'failed';
      toast('The cart missed the target. Rebuild and launch again!');
    }
  }
}

// ---- tools ---------------------------------------------------------------

function nearestPoint(x, y, maxDist = 34) {
  let best = -1, bestD = maxDist;
  world.points.forEach((p, i) => {
    if (p.fixed) return;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

function bodyAt(x, y) {
  let best = null, bestD = 60;
  for (const b of world.bodies) {
    for (const i of b.pts) {
      const p = world.points[i];
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = b; }
    }
  }
  return best;
}

function onPointerDown(e) {
  ensureAudio();
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * (WORLD_W / rect.width);
  const y = (e.clientY - rect.top) * (WORLD_H / rect.height);
  mouse.x = x; mouse.y = y; mouse.down = true;

  if (tool === 'spawn') {
    if (selectedMat === 'rope') { ropeStart = { x, y }; return; }
    spawnAt(selectedMat, x, y);
  } else if (tool === 'grab') {
    grabPoint = nearestPoint(x, y, 60);
  } else if (tool === 'weld') {
    const p = nearestPoint(x, y);
    if (p < 0) return;
    if (weldFirst < 0) { weldFirst = p; toast('Weld: first joint picked — click a second part.'); }
    else if (weldFirst !== p) {
      addLink(world, weldFirst, p, { mat: 'metal', stiff: 1, break: 0.3 });
      weldFirst = -1;
      playSound('place');
      toast('Welded!');
    }
  } else if (tool === 'delete') {
    const b = bodyAt(x, y);
    if (b) {
      const p0 = world.points[b.pts[0]];
      spawnDebris(world, p0.x, p0.y, 10, MATERIALS[b.mat].color, 160);
      removeBodySafe(world, b);
      playSound('snap');
      refreshHud();
    }
  } else if (tool === 'explode') {
    explode(world, x, y, 180, 1500);
    playSound('boom');
    addScore(5, 'Boom!');
  }
}

function onPointerMove(e) {
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * (WORLD_W / rect.width);
  const y = (e.clientY - rect.top) * (WORLD_H / rect.height);
  mouse.x = x; mouse.y = y;
  if (!mouse.down) return;
  if (tool === 'grab' && grabPoint >= 0) {
    const p = world.points[grabPoint];
    if (p) {
      p.x = x; p.y = y;
      p.px = x - (x - p.px) * 0.2; p.py = y - (y - p.py) * 0.2;
    }
  }
}

function onPointerUp(e) {
  mouse.down = false;
  if (tool === 'spawn' && selectedMat === 'rope' && ropeStart) {
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (WORLD_W / rect.width);
    const y = (e.clientY - rect.top) * (WORLD_H / rect.height);
    const len = Math.hypot(x - ropeStart.x, y - ropeStart.y);
    if (len > 30) {
      addRope(world, ropeStart.x, ropeStart.y, x, y, Math.max(4, Math.min(16, Math.round(len / 28))));
      builtCount++;
      playSound('place');
      refreshHud();
    }
    ropeStart = null;
  }
  grabPoint = -1;
}

canvas.addEventListener('pointerdown', onPointerDown);
canvas.addEventListener('pointermove', onPointerMove);
window.addEventListener('pointerup', onPointerUp);

// ---- toolbar --------------------------------------------------------------

const MAT_BUTTONS = ['wood', 'metal', 'stone', 'glass', 'crate', 'ball', 'wheel', 'balloon', 'rope', 'bomb'];
const toolbar = $('toolbar');
for (const mat of MAT_BUTTONS) {
  const btn = document.createElement('button');
  btn.className = 'mat-btn' + (mat === selectedMat ? ' active' : '');
  btn.dataset.mat = mat;
  btn.innerHTML = '<span class="swatch" style="background:' + MATERIALS[mat].color + '"></span>' + MATERIALS[mat].name;
  btn.addEventListener('click', () => {
    selectedMat = mat;
    tool = 'spawn';
    document.querySelectorAll('.mat-btn').forEach(b => b.classList.toggle('active', b.dataset.mat === mat));
    document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
    $('tool-spawn').classList.add('active');
    hudMsg.textContent = mat === 'rope'
      ? 'Drag across the canvas to hang a rope.'
      : 'Click the canvas to place ' + MATERIALS[mat].name + '.';
  });
  toolbar.appendChild(btn);
}

function setTool(name, label) {
  tool = name;
  document.querySelectorAll('.tool-btn').forEach(b => b.classList.toggle('active', b.id === 'tool-' + name));
  if (name !== 'spawn') document.querySelectorAll('.mat-btn').forEach(b => b.classList.remove('active'));
  hudMsg.textContent = label;
}

$('tool-spawn').addEventListener('click', () => setTool('spawn', 'Click the canvas to place ' + MATERIALS[selectedMat].name + '.'));
$('tool-grab').addEventListener('click', () => setTool('grab', 'Drag any part around — throw it, stack it, swing it.'));
$('tool-weld').addEventListener('click', () => setTool('weld', 'Click two parts to weld them together.'));
$('tool-delete').addEventListener('click', () => setTool('delete', 'Click a part to remove it.'));
$('tool-explode').addEventListener('click', () => setTool('explode', 'Click anywhere to detonate a blast.'));

$('btn-wind').addEventListener('click', () => {
  windLevel = windLevel === 0 ? 1 : windLevel === 1 ? -1 : 0;
  world.wind = windLevel;
  $('btn-wind').textContent = windLevel === 0 ? 'Wind: calm' : windLevel === 1 ? 'Wind: → east' : 'Wind: ← west';
});
$('btn-gravity').addEventListener('click', () => {
  gravityDown = !gravityDown;
  world.gravity.y = gravityDown ? 980 : -980;
  $('btn-gravity').textContent = gravityDown ? 'Gravity: down' : 'Gravity: UP!';
  toast(gravityDown ? 'Gravity back to normal.' : 'Gravity flipped — everything floats up!');
});
$('btn-pause').addEventListener('click', () => {
  world.paused = !world.paused;
  $('btn-pause').textContent = world.paused ? '▶ Resume' : '⏸ Pause';
});
$('btn-clear').addEventListener('click', () => {
  world = mode === 'bridge' ? bridgeScene() : mode === 'launch' ? launchScene() : freePlayScene();
  challenge = mode === 'bridge' ? { kind: 'bridge', state: 'build', weightBody: null, holdT: 0 }
    : mode === 'launch' ? { kind: 'launch', state: 'ready', weightBody: null, holdT: 0 } : null;
  refreshHud();
  toast('Scene reset.');
});
$('btn-boom').addEventListener('click', () => {
  explode(world, 640, 400, 260, 1600);
  playSound('boom');
  addScore(5, 'Big boom!');
});
$('btn-free').addEventListener('click', startFree);
$('btn-bridge').addEventListener('click', startBridge);
$('btn-launch').addEventListener('click', startLaunch);
$('btn-drop').addEventListener('click', dropWeight);
$('btn-fire').addEventListener('click', launchCart);

window.addEventListener('keydown', e => {
  if (e.key === ' ') { e.preventDefault(); world.paused = !world.paused; $('btn-pause').textContent = world.paused ? '▶ Resume' : '⏸ Pause'; }
  if (e.key === 'g' || e.key === 'G') $('btn-gravity').click();
  if (e.key === 'w' || e.key === 'W') $('btn-wind').click();
  if (e.key === '1') setTool('spawn', 'Click the canvas to place ' + MATERIALS[selectedMat].name + '.');
  if (e.key === '2') setTool('grab', 'Drag any part around.');
  if (e.key === '3') setTool('delete', 'Click a part to remove it.');
  if (e.key === '4') setTool('explode', 'Click anywhere to detonate a blast.');
});

// ---- game loop ------------------------------------------------------------

let last = performance.now();
let fpsAcc = 0, fpsN = 0, fpsShown = 0;

function frame(now) {
  const dt = Math.min(1 / 30, (now - last) / 1000 || 1 / 60);
  last = now;

  // Scripted screenshot actions.
  for (const a of pendingActions) {
    if (!a.done && world.time >= a.at) {
      a.done = true;
      a.run(world, { boomAt: (x, y) => { explode(world, x, y, 200, 1500); playSound('boom'); }, launchCart });
    }
  }

  stepWorld(world, dt);
  checkChallenge();

  // Sound for impacts and snaps (rate-limited inside audio.js).
  for (const ev of world.events) {
    if (ev.type === 'hit') playSound('hit', ev.power);
    if (ev.type === 'snap') playSound('snap');
    if (ev.type === 'boom') playSound('boom');
  }

  const view = {
    target: mode === 'launch' || shotName === 'vehicle' ? LAUNCH_TARGET : null,
    ghost: null,
    ropeDrag: null,
    grabLine: null,
  };
  if (tool === 'spawn' && !mouse.down) {
    if (selectedMat === 'ball' || selectedMat === 'bomb' || selectedMat === 'balloon' || selectedMat === 'wheel') {
      view.ghost = { kind: 'ball', x: mouse.x, y: mouse.y, r: SPAWN_SIZE[selectedMat][0] };
    } else if (selectedMat !== 'rope') {
      const [w, h] = SPAWN_SIZE[selectedMat];
      view.ghost = { kind: 'box', x: mouse.x, y: mouse.y, w, h };
    }
  }
  if (ropeStart) view.ropeDrag = { x1: ropeStart.x, y1: ropeStart.y, x2: mouse.x, y2: mouse.y };
  if (grabPoint >= 0 && world.points[grabPoint]) {
    const p = world.points[grabPoint];
    view.grabLine = { x1: mouse.x, y1: mouse.y, x2: p.x, y2: p.y };
  }
  drawScene(ctx, world, view);

  fpsAcc += 1 / dt; fpsN++;
  if (fpsN >= 30) { fpsShown = Math.round(fpsAcc / fpsN); fpsAcc = 0; fpsN = 0; $('hud-fps').textContent = fpsShown + ' fps'; }
  requestAnimationFrame(frame);
}

refreshHud();
hudMsg.textContent = 'Click the canvas to place Wood. Drag parts with the Grab tool. Build, then break it!';
requestAnimationFrame(frame);

// Screenshot helper: expose a stable hook so the shot runner can wait for
// the world to settle before capturing.
window.__tumbleworks = { get world() { return world; }, get score() { return score; } };
