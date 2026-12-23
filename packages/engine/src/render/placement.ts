import * as THREE from 'three';
import type { LevelSurfaceDef } from '@jeffscottward/katamari-schema';
import { surfaceTopAt, type WorldItemState } from '../sim/simulation.js';

const UP = new THREE.Vector3(0, 1, 0);

/** Metres from the origin of a scaled, unplaced model down to its lowest point. */
export function modelBaseDrop(obj: THREE.Object3D, fallback: number): number {
  const box = new THREE.Box3().setFromObject(obj, true);
  return box.isEmpty() ? fallback : -box.min.y;
}

/** Upward normal of a ramp; straight up for every other surface. */
export function surfaceNormal(surface: LevelSurfaceDef | null): THREE.Vector3 {
  if (surface?.kind !== 'ramp') return UP.clone();
  const [sx, sy, sz] = surface.size;
  const dir = surface.rampDirection;
  const slopeX = dir === '+x' ? sy / sx : dir === '-x' ? -sy / sx : 0;
  const slopeZ = dir === '+z' ? sy / sz : dir === '-z' ? -sy / sz : 0;
  return new THREE.Vector3(-slopeX, 1, -slopeZ).normalize();
}

/** Puts the lowest point of a loose item on the surface under it, tilted when that surface is a ramp. */
export function placeOnSurface(
  obj: THREE.Object3D,
  item: Pick<WorldItemState, 'position' | 'radiusM'>,
  surfaces: readonly LevelSurfaceDef[],
  yaw: number,
  drop: number,
): void {
  const { x, y, z } = item.position;
  const footY = y - item.radiusM;
  const top = surfaceTopAt(surfaces, x, z);
  const resting = Math.abs(footY - top.y) <= 0.02;
  const normal = resting ? surfaceNormal(top.surface) : UP;
  obj.rotation.set(0, yaw, 0);
  obj.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(UP, normal));
  obj.position.set(x, footY, z).addScaledVector(normal, drop);
}
