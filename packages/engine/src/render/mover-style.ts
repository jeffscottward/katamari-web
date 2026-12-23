import type { MotionStyle } from '@jeffscottward/katamari-schema';
import type * as THREE from 'three';

/** Adds the toy-like movement of a traveller on top of its placed position. `phase` keeps neighbours out of step. */
export function applyMotionStyle(obj: THREE.Object3D, style: MotionStyle, timeSec: number, phase: number, sizeM: number): void {
  const t = timeSec + phase;
  if (style === 'walk') {
    obj.position.y += Math.abs(Math.sin(t * 7)) * sizeM * 0.05;
    obj.rotateZ(Math.sin(t * 7) * 0.1);
  } else if (style === 'hop') {
    obj.position.y += Math.abs(Math.sin(t * 5)) * sizeM * 0.22;
  } else if (style === 'fly') {
    obj.position.y += Math.sin(t * 1.8) * 0.18;
    obj.rotateZ(Math.sin(t * 1.3) * 0.3);
  } else {
    obj.position.y += Math.abs(Math.sin(t * 13)) * sizeM * 0.012;
    obj.rotateZ(Math.sin(t * 3) * 0.04);
  }
}
