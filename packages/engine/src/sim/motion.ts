import type { MotionPathDef } from '@jeffscottward/katamari-schema';
import type { Vec3 } from './math3d.js';

export interface PathPose {
  /** Offset from the authored position, in metres. */
  offset: Vec3;
  /** Direction of travel; 0 faces +Z, the same as the models. */
  yaw: number;
}

const measured = new WeakMap<MotionPathDef, { lengths: number[]; total: number }>();

function measure(motion: MotionPathDef): { lengths: number[]; total: number } {
  const known = measured.get(motion);
  if (known) return known;
  const { points } = motion;
  const lengths = points.map((a, i) => {
    const b = points[(i + 1) % points.length]!;
    return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  });
  const result = { lengths, total: lengths.reduce((sum, n) => sum + n, 0) };
  measured.set(motion, result);
  return result;
}

/** Position on a closed path. It depends only on mission time, so every client and replay agrees. */
export function pathPoseAt(motion: MotionPathDef, elapsedSec: number): PathPose {
  const { points, speedMps, phase = 0 } = motion;
  const { lengths, total } = measure(motion);
  if (total <= 1e-6) return { offset: { x: 0, y: 0, z: 0 }, yaw: 0 };
  let left = (((elapsedSec * speedMps + phase * total) % total) + total) % total;
  let i = 0;
  while (i < lengths.length - 1 && left > lengths[i]!) {
    left -= lengths[i]!;
    i += 1;
  }
  const a = points[i]!;
  const b = points[(i + 1) % points.length]!;
  const t = lengths[i]! > 1e-6 ? Math.min(1, left / lengths[i]!) : 0;
  return {
    offset: {
      x: a[0] + (b[0] - a[0]) * t,
      y: a[1] + (b[1] - a[1]) * t,
      z: a[2] + (b[2] - a[2]) * t,
    },
    yaw: Math.atan2(b[0] - a[0], b[2] - a[2]),
  };
}
