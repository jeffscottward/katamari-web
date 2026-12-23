import type { KatamariLevelDef } from '@jeffscottward/katamari-schema';
import { KatamariSimulation, boxToPoint, surfaceTopAt, type ContentRegistry } from '../src/index.js';

const grounds = new WeakMap<KatamariLevelDef['surfaces'], Map<number, Float32Array>>();

/** Ground that a ball of one size can reach from the start, on a grid. Items that it cannot pick up are in its way. */
export function reachable(level: KatamariLevelDef, registry: ContentRegistry, diameterCm: number): (x: number, z: number) => boolean {
  const STEP = Math.min(0.1, diameterCm / 400);
  const { minX, maxX, minZ, maxZ } = level.bounds;
  const r = diameterCm / 200;
  const cols = Math.ceil((maxX - minX) / STEP);
  const rows = Math.ceil((maxZ - minZ) / STEP);
  const height = new Float32Array(cols * rows);
  const blocked = new Uint8Array(cols * rows);
  const still = level.surfaces.filter((s) => !s.motion);
  const paint = (x: number, z: number, reach: number, hit: (px: number, pz: number) => boolean) => {
    for (let c = Math.max(0, Math.floor((x - reach - minX) / STEP)); c <= Math.min(cols - 1, Math.ceil((x + reach - minX) / STEP)); c += 1) {
      for (let q = Math.max(0, Math.floor((z - reach - minZ) / STEP)); q <= Math.min(rows - 1, Math.ceil((z + reach - minZ) / STEP)); q += 1) {
        if (hit(minX + c * STEP, minZ + q * STEP)) blocked[q * cols + c] = 1;
      }
    }
  };
  // The edge of the level stops the side of the ball.
  for (let q = 0; q < rows; q += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (Math.min(c, cols - 1 - c) * STEP < r || Math.min(q, rows - 1 - q) * STEP < r) blocked[q * cols + c] = 1;
    }
  }
  // The ground is the same for every ball size, and measuring it takes most of the time.
  const known = grounds.get(level.surfaces)?.get(STEP);
  if (known) height.set(known);
  else {
    for (let q = 0; q < rows; q += 1) for (let c = 0; c < cols; c += 1) height[q * cols + c] = surfaceTopAt(still, minX + c * STEP, minZ + q * STEP).y;
    if (!grounds.has(level.surfaces)) grounds.set(level.surfaces, new Map());
    grounds.get(level.surfaces)!.set(STEP, height);
  }
  for (const s of still) {
    // The ball passes below a wall that hangs.
    if (s.kind !== 'wall' || s.position[1] - s.size[1] / 2 > height[Math.round((s.position[2] - minZ) / STEP) * cols + Math.round((s.position[0] - minX) / STEP)]! + diameterCm / 100) continue;
    const [w, , d] = s.size;
    paint(s.position[0], s.position[2], Math.max(w, d) / 2 + r, (x, z) => Math.abs(x - s.position[0]) < w / 2 + r && Math.abs(z - s.position[2]) < d / 2 + r);
  }
  const sim = new KatamariSimulation(level, registry);
  for (const item of sim.items) {
    if (item.motion || item.sizeCm <= diameterCm || !item.half) continue;
    const foot = item.position.y - item.radiusM;
    paint(item.position.x, item.position.z, item.radiusM * 1.5 + r, (x, z) => {
      const point = { x, y: foot + r, z };
      const center = { x: item.position.x, y: foot + item.half!.y, z: item.position.z };
      return boxToPoint(center, item.half!, item.rotationY, point).dist < r;
    });
  }
  const step = Math.max(r * 0.92, 0.08) + 0.05;
  // The ball stops with its side at a fence or a deck, unless it is high enough to roll onto it.
  for (const s of still) {
    if (s.kind !== 'platform') continue;
    const [w, h, d] = s.size;
    const top = s.position[1] + h / 2;
    paint(s.position[0], s.position[2], Math.max(w, d) / 2 + r, (x, z) => {
      const c = Math.round((x - minX) / STEP);
      const q = Math.round((z - minZ) / STEP);
      return Math.abs(x - s.position[0]) < w / 2 + r && Math.abs(z - s.position[2]) < d / 2 + r && height[q * cols + c]! + step < top;
    });
  }
  const seen = new Uint8Array(cols * rows);
  const cell = (x: number, z: number) => Math.round((z - minZ) / STEP) * cols + Math.round((x - minX) / STEP);
  const queue = [cell(level.playerSpawn.position[0], level.playerSpawn.position[2])];
  seen[queue[0]!] = 1;
  while (queue.length > 0) {
    const at = queue.pop()!;
    for (const next of [at % cols > 0 ? at - 1 : -1, at % cols < cols - 1 ? at + 1 : -1, at - cols, at + cols]) {
      if (next < 0 || next >= seen.length || seen[next] || blocked[next] || height[next]! - height[at]! > step) continue;
      seen[next] = 1;
      queue.push(next);
    }
  }
  return (x, z) => seen[cell(x, z)] === 1;
}
