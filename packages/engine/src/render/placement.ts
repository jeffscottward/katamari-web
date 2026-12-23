import * as THREE from 'three';
import type { LevelSurfaceDef } from '@jeffscottward/katamari-schema';
import { surfaceTopAt, type WorldItemState } from '../sim/simulation.js';
import { groundNormalAt } from '../sim/terrain.js';

const UP = new THREE.Vector3(0, 1, 0);

/** Metres from the origin of a scaled, unplaced model down to its lowest point. */
export function modelBaseDrop(obj: THREE.Object3D, fallback: number): number {
  const box = new THREE.Box3().setFromObject(obj, true);
  return box.isEmpty() ? fallback : -box.min.y;
}

/** Upward normal of the ground at a point; straight up on every flat surface. */
export function surfaceNormal(surface: LevelSurfaceDef | null, x = 0, z = 0): THREE.Vector3 {
  // What lies on a pond floats, so the slope of the bed does not matter.
  if (surface?.kind === 'pond') return UP.clone();
  const n = groundNormalAt(surface, x, z);
  return new THREE.Vector3(n.x, n.y, n.z);
}

/** Puts the lowest point of a loose item on the surface under it, tilted when that surface is a ramp. People stay upright. */
export function placeOnSurface(
  obj: THREE.Object3D,
  item: Pick<WorldItemState, 'position' | 'radiusM'> & Partial<Pick<WorldItemState, 'def'>>,
  surfaces: readonly LevelSurfaceDef[],
  yaw: number,
  drop: number,
): void {
  const { x, y, z } = item.position;
  const footY = y - item.radiusM;
  const top = surfaceTopAt(surfaces, x, z);
  const resting = Math.abs(footY - top.y) <= 0.02;
  const normal = resting && item.def?.category !== 'person' ? surfaceNormal(top.surface, x, z) : UP;
  obj.rotation.set(0, yaw, 0);
  obj.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(UP, normal));
  obj.position.set(x, footY, z).addScaledVector(normal, drop);
}
