import type { Stick2D } from './types.js';

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Radial dead-zone rescaling (0.15 inner -> 0.95 outer by default).
 * Eliminates idle stick drift while keeping smooth ramp from zero.
 */
export function applyRadialDeadzone(
  x: number,
  y: number,
  inner = 0.15,
  outer = 0.95,
): Stick2D {
  const mag = Math.hypot(x, y);
  if (mag <= inner || mag < 1e-6) {
    return { x: 0, y: 0 };
  }
  const scaled = clamp((mag - inner) / Math.max(outer - inner, 1e-4), 0, 1);
  return {
    x: (x / mag) * scaled,
    y: (y / mag) * scaled,
  };
}

/**
 * Classic Katamari twin-stick tank kinematics:
 * - Both forward (+y) -> throttle +1
 * - Left forward + right back -> clockwise right turn (+1)
 * - Both left/right -> crab strafe
 */
export function computeTwinStickTank(left: Stick2D, right: Stick2D): {
  throttle: number;
  turn: number;
  strafe: number;
} {
  const throttle = clamp((left.y + right.y) * 0.5, -1, 1);
  const turn = clamp((left.y - right.y) * 0.5, -1, 1);
  const strafe = clamp((left.x + right.x) * 0.5, -1, 1);
  return { throttle, turn, strafe };
}
