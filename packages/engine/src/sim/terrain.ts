import type { LevelSurfaceDef } from '@jeffscottward/katamari-schema';
import type { Vec3 } from './math3d.js';

/** The water of a pond lies this far below its edge. */
export const WATER_DROP_M = 0.05;

/** Height of a ramp at a point. Beside the ramp it is the height of the nearest end. */
export function rampTopAt(s: LevelSurfaceDef, x: number, z: number): number {
  const [cx, cy, cz] = s.position;
  const [sx, sy, sz] = s.size;
  let t = 0;
  if (s.rampDirection === '+x') t = (x - cx) / sx + 0.5;
  else if (s.rampDirection === '-x') t = (cx - x) / sx + 0.5;
  else if (s.rampDirection === '+z') t = (z - cz) / sz + 0.5;
  else if (s.rampDirection === '-z') t = (cz - z) / sz + 0.5;
  return cy - sy * 0.5 + Math.max(0, Math.min(1, t)) * sy;
}

/** 0 at the edge of the ellipse and outside, 1 in the middle. Flat at both, so nothing gets stuck on a rim. */
function roundness(s: LevelSurfaceDef, x: number, z: number): number {
  const u = (x - s.position[0]) / (s.size[0] * 0.5);
  const v = (z - s.position[2]) / (s.size[2] * 0.5);
  const inside = 1 - u * u - v * v;
  return inside <= 0 ? 0 : inside * inside;
}

/** Ground height of a hill, or of the bed of a pond. */
export function roundTopAt(s: LevelSurfaceDef, x: number, z: number): number {
  const [, cy] = s.position;
  const sy = s.size[1];
  return s.kind === 'pond'
    ? cy + sy * 0.5 - roundness(s, x, z) * sy
    : cy - sy * 0.5 + roundness(s, x, z) * sy;
}

export const isInWater = (s: LevelSurfaceDef, x: number, z: number) =>
  s.kind === 'pond' && roundness(s, x, z) * s.size[1] > WATER_DROP_M;

/** Upward normal of the ground on a surface; straight up on everything flat. */
export function groundNormalAt(s: LevelSurfaceDef | null, x: number, z: number): Vec3 {
  let slopeX = 0;
  let slopeZ = 0;
  if (s?.kind === 'ramp') {
    const [sx, sy, sz] = s.size;
    slopeX = s.rampDirection === '+x' ? sy / sx : s.rampDirection === '-x' ? -sy / sx : 0;
    slopeZ = s.rampDirection === '+z' ? sy / sz : s.rampDirection === '-z' ? -sy / sz : 0;
  } else if (s?.kind === 'hill' || s?.kind === 'pond') {
    const e = 0.01;
    slopeX = (roundTopAt(s, x + e, z) - roundTopAt(s, x - e, z)) / (2 * e);
    slopeZ = (roundTopAt(s, x, z + e) - roundTopAt(s, x, z - e)) / (2 * e);
  }
  const length = Math.hypot(slopeX, 1, slopeZ);
  return { x: -slopeX / length, y: 1 / length, z: -slopeZ / length };
}

/** Whether a point lies inside a polygon on the ground. */
export function insidePolygon(points: readonly (readonly [number, number])[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [ax, az] = points[i]!;
    const [bx, bz] = points[j]!;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

/** Shortest way from a turned box to a point: the vector and its length. `half` is half of the box size. */
export function boxToPoint(
  center: Vec3,
  half: Vec3,
  yaw: number,
  point: Vec3,
): { x: number; y: number; z: number; dist: number } {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const [dx, dy, dz] = [point.x - center.x, point.y - center.y, point.z - center.z];
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  let ox = lx - Math.max(-half.x, Math.min(half.x, lx));
  const oy = dy - Math.max(-half.y, Math.min(half.y, dy));
  let oz = lz - Math.max(-half.z, Math.min(half.z, lz));
  let dist = Math.hypot(ox, oy, oz);
  if (dist === 0) {
    // The point is inside: leave through the nearest side.
    const [px, pz] = [half.x - Math.abs(lx), half.z - Math.abs(lz)];
    if (px < pz) ox = (lx < 0 ? -1 : 1) * px;
    else oz = (lz < 0 ? -1 : 1) * pz;
    dist = -Math.min(px, pz);
  }
  return { x: ox * c + oz * s, y: oy, z: -ox * s + oz * c, dist };
}
