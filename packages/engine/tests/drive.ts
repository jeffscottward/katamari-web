import { EMPTY_CONTROL_FRAME } from '@jeffscottward/katamari-controls';
import type { KatamariLevelDef, Vec2Tuple } from '@jeffscottward/katamari-schema';
import type { KatamariSimulation } from '../src/index.js';

export interface DriveStop {
  point: Vec2Tuple;
  seconds: number;
  diameterCm: number;
  /** False when the ball gave up on this point, for example at a gate that is still closed. */
  reached: boolean;
}

/**
 * A simple player: steers at the next point of the route and rolls. When it does not get closer for a while it backs
 * up and tries again, and after `patience` seconds it goes on to the next point.
 */
export function driveRoute(sim: KatamariSimulation, level: KatamariLevelDef, opts: { laps?: number; patience?: number } = {}): DriveStop[] {
  const stops: DriveStop[] = [];
  const points = Array.from({ length: opts.laps ?? 1 }, () => level.route ?? []).flat();
  for (const point of points) {
    const begin = sim.elapsedSec;
    let reached = false;
    let best = Infinity;
    let bestAt = begin;
    while (!sim.missionEnded && sim.elapsedSec - begin < (opts.patience ?? 12)) {
      const dx = point[0] - sim.position.x;
      const dz = point[1] - sim.position.z;
      const distance = Math.hypot(dx, dz);
      if (distance < 0.5 + sim.compositeRadiusM * 0.8) {
        reached = true;
        break;
      }
      if (distance < best - 0.05) [best, bestAt] = [distance, sim.elapsedSec];
      const stuck = sim.elapsedSec - bestAt;
      const backing = stuck > 1.2 && stuck % 2.4 > 1.2;
      let turn = Math.atan2(-dx, -dz) - sim.facingYaw;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      sim.stepFixed({
        ...EMPTY_CONTROL_FRAME,
        turn: Math.max(-1, Math.min(1, -turn * 3)),
        // Slower in a tight turn, or a fast ball circles around the point for ever.
        throttle: backing ? -0.7 : Math.abs(turn) > 1 ? 0.15 : Math.abs(turn) > 0.5 && distance < 3 ? 0.4 : 1,
        strafe: backing ? (stuck % 4.8 > 2.4 ? 0.8 : -0.8) : 0,
      });
    }
    stops.push({ point, seconds: sim.elapsedSec, diameterCm: sim.diameterCm, reached });
    if (sim.missionEnded) break;
  }
  return stops;
}
