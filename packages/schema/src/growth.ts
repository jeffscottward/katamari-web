/** Growth math shared by the simulation bounds, the leaderboard checks and the level editor. */
export const DEFAULT_VOLUME_FACTOR = 0.72;
/** A ball picks up an object when objectSize <= ballDiameter * ratio. */
export const DEFAULT_PICKUP_RATIO = 1;
/** The size-surge power-up multiplies the ratio, but never past this. */
export const MAX_PICKUP_RATIO = 1.5;

export function sphereVolumeCm3(diameterCm: number): number {
  const r = diameterCm * 0.5;
  return (4 / 3) * Math.PI * r * r * r;
}

export function diameterFromVolumeCm3(volumeCm3: number): number {
  const safeVol = Math.max(volumeCm3, 1);
  return 2 * Math.cbrt((3 * safeVol) / (4 * Math.PI));
}
