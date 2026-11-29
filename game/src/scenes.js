// Tumbleworks scenes: ground layout, the free-play starter scene, the two
// challenges (bridge the gap, launch the cart), and the scripted states the
// screenshots are taken from. Nothing here is a level from another game;
// every scene is built from the same spawn calls the player uses.

import { addBall, addBox, addLink, addPoint, addRope, addWheel, createWorld, weldBoxes, weldCart } from './physics.js';

export const WORLD_W = 1280;
export const WORLD_H = 800;
const FLOOR_Y = 720;

export function baseWorld() {
  const world = createWorld(WORLD_W, WORLD_H);
  // Floor with a gap in the middle (the bridge challenge lives there).
  world.statics.push({ x1: 0, y1: FLOOR_Y, x2: 500, y2: FLOOR_Y, mat: 'ground' });
  world.statics.push({ x1: 780, y1: FLOOR_Y, x2: WORLD_W, y2: FLOOR_Y, mat: 'ground' });
  // Left cliff ledge and right launch ramp.
  world.statics.push({ x1: 40, y1: 560, x2: 220, y2: 560, mat: 'platform' });
  world.statics.push({ x1: 1060, y1: 640, x2: 1240, y2: 560, mat: 'ramp' });
  return world;
}

// A busy free-play scene: a tower, a bridge over the gap, a little cart,
// balloons and a hanging crate — the state the cover screenshot shows.
export function freePlayScene() {
  const world = baseWorld();
  // Tower on the left ledge, boxes welded into one standing structure.
  const t1 = addBox(world, 130, 520, 90, 26, 'wood');
  const t2 = addBox(world, 130, 494, 90, 26, 'wood');
  const t3 = addBox(world, 130, 468, 70, 26, 'stone');
  const t4 = addBox(world, 130, 442, 70, 26, 'wood');
  const t5 = addBox(world, 130, 418, 46, 22, 'wood');
  const t6 = addBox(world, 130, 396, 46, 22, 'glass');
  weldBoxes(world, t1, t2);
  weldBoxes(world, t2, t3);
  weldBoxes(world, t3, t4);
  weldBoxes(world, t4, t5);
  weldBoxes(world, t5, t6);
  // Bridge across the gap: planks chained together and anchored to both
  // banks, so it sags under its own weight instead of falling through.
  buildBridge(world, 500, 780, 6, 712);
  // A little cart: two wheels, a plank chassis, a crate on top — welded
  // into one vehicle.
  const wL = addWheel(world, 880, 690, 22);
  const wR = addWheel(world, 960, 690, 22);
  const chassis = addBox(world, 920, 660, 110, 16, 'metal');
  const cartCrate = addBox(world, 920, 636, 40, 26, 'crate');
  weldCart(world, wL, wR, chassis, cartCrate);
  addBall(world, 920, 606, 12, 'ball');
  // Balloons drifting up on the right, one tethered to a crate.
  addBall(world, 1080, 300, 26, 'balloon');
  addBall(world, 1160, 220, 22, 'balloon');
  const hangCrate = addBox(world, 1080, 470, 44, 44, 'crate');
  const tether = addRope(world, 1080, 330, 1080, 448, 6);
  addLink(world, tether.pts[tether.pts.length - 1], hangCrate.pts[0], { mat: 'rope', stiff: 1, break: 0.45 });
  addLink(world, tether.pts[tether.pts.length - 1], hangCrate.pts[1], { mat: 'rope', stiff: 1, break: 0.45 });
  // A bomb and a stack of balls on the left floor, ready to play with.
  addBall(world, 60, 690, 18, 'bomb');
  addBall(world, 330, 700, 16, 'ball');
  addBall(world, 366, 700, 16, 'ball');
  addBall(world, 348, 668, 16, 'ball');
  return world;
}

// Chain of planks spanning x1..x2 at height y, each plank welded to the next
// and the end planks anchored to fixed points on the banks.
export function buildBridge(world, x1, x2, count, y, anchorRight = true) {
  const span = (x2 - x1) / count;
  const planks = [];
  for (let i = 0; i < count; i++) {
    planks.push(addBox(world, x1 + span * (i + 0.5), y, span - 2, 14, 'wood'));
  }
  for (let i = 0; i < count - 1; i++) {
    // Weld the facing corners of neighbouring planks.
    addLink(world, planks[i].pts[1], planks[i + 1].pts[0], { mat: 'metal', stiff: 1, break: 2.5 });
    addLink(world, planks[i].pts[2], planks[i + 1].pts[3], { mat: 'metal', stiff: 1, break: 2.5 });
  }
  // Anchor both ends to the banks.
  const anchorL = addPoint(world, x1, y - 6, { mat: 'metal', fixed: true, r: 4 });
  const anchorR = addPoint(world, x2, y - 6, { mat: 'metal', fixed: true, r: 4 });
  addLink(world, anchorL, planks[0].pts[0], { mat: 'metal', stiff: 1, break: 2.5 });
  addLink(world, anchorL, planks[0].pts[3], { mat: 'metal', stiff: 1, break: 2.5 });
  if (anchorRight) {
    addLink(world, anchorR, planks[count - 1].pts[1], { mat: 'metal', stiff: 1, break: 2.5 });
    addLink(world, anchorR, planks[count - 1].pts[2], { mat: 'metal', stiff: 1, break: 2.5 });
  }
  return planks;
}

// Bridge challenge: the gap is empty. The player builds across it, then
// drops the weight. Returns {world, weight} — the weight body is spawned
// by main.js when the player presses "Drop the weight".
export function bridgeScene() {
  const world = baseWorld();
  const t1 = addBox(world, 130, 520, 90, 26, 'wood');
  const t2 = addBox(world, 130, 494, 90, 26, 'wood');
  const t3 = addBox(world, 130, 468, 70, 26, 'stone');
  weldBoxes(world, t1, t2);
  weldBoxes(world, t2, t3);
  // A few spare planks on the left bank so the player can start building.
  addBox(world, 400, 700, 48, 14, 'wood');
  addBox(world, 452, 700, 48, 14, 'wood');
  addBox(world, 426, 678, 48, 14, 'wood');
  addBall(world, 1080, 300, 26, 'balloon');
  addBall(world, 1160, 220, 22, 'balloon');
  return world;
}

// Launch challenge: a cart on the left floor, a ramp on the right, a target
// ring high above the ramp's flight path. The player launches the cart
// across the floor, up the ramp and into the ring.
export function launchScene() {
  const world = baseWorld();
  // A launch ramp on the left floor, rising toward the gap's edge.
  world.statics.push({ x1: 340, y1: 720, x2: 500, y2: 560, mat: 'ramp' });
  const wL = addWheel(world, 260, 690, 22);
  const wR = addWheel(world, 340, 690, 22);
  const chassis = addBox(world, 300, 660, 110, 16, 'metal');
  const cartCrate = addBox(world, 300, 636, 40, 26, 'crate');
  weldCart(world, wL, wR, chassis, cartCrate);
  addBall(world, 300, 606, 12, 'ball');
  const t1 = addBox(world, 130, 520, 90, 26, 'wood');
  const t2 = addBox(world, 130, 494, 90, 26, 'wood');
  weldBoxes(world, t1, t2);
  addBall(world, 1080, 300, 26, 'balloon');
  addBall(world, 880, 700, 16, 'ball');
  addBall(world, 916, 700, 16, 'ball');
  return world;
}

export const LAUNCH_TARGET = { x: 660, y: 460, r: 75 };

// Scripted screenshot states: ?shot=cover | collapse | vehicle | build
// Each returns a world plus a list of timed actions main.js runs while the
// page sits open (so the headless screenshot catches motion).
export function shotScene(name) {
  if (name === 'collapse') {
    const world = freePlayScene();
    return { world, actions: [{ at: 0.4, run: (w, api) => api.boomAt(130, 430) }] };
  }
  if (name === 'vehicle') {
    const world = launchScene();
    return {
      world,
      actions: [{
        at: 0.6,
        run: (w, api) => api.launchCart(),
      }],
    };
  }
  if (name === 'build') {
    const world = bridgeScene();
    // A half-finished bridge, mid-build: the first three planks chained
    // from the left bank, the rest still to come.
    buildBridge(world, 500, 640, 3, 712, false);
    return { world, actions: [] };
  }
  return { world: freePlayScene(), actions: [] };
}
