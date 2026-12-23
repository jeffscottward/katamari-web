import type { KatamariLevelDef, KatamariObjectDef, MissionGrade } from '@katamari/schema';
import type { KatamariGhostReplay } from './ghost.js';
import { MAX_GHOST_PAYLOAD_BYTES } from './ghost.js';
import { sanitizeNickname } from './protocol.js';
import type { LevelClampBounds } from './protocol.js';

const DEFAULT_VOLUME_FACTOR = 0.72;
/** Mirrors DEFAULT_PICKUP_RATIO in KatamariSimulation. */
const DEFAULT_PICKUP_RATIO = 0.78;
/** Mega Bloom (size-surge) can raise the pickup ratio up to 1.0 (see getEffectivePickupRatio). */
const SURGE_MAX_PICKUP_RATIO = 1.0;

/**
 * Generous physical rate limits used to reject obviously forged runs while never
 * rejecting real play (magnet vacuuming included):
 * - at most MAX_ITEMS_PER_SEC sustained pickups over the whole run (+ burst slack),
 * - at most MAX_PICKUPS_PER_SEC_IN_FRAME pickups inside a single ghost frame interval,
 * - at least MIN_PATH_M_PER_ITEM metres of rolled path per collected item (+ slack).
 */
export const MAX_ITEMS_PER_SEC = 8;
export const ITEM_RATE_SLACK = 4;
export const MAX_PICKUPS_PER_SEC_IN_FRAME = 20;
export const MIN_PATH_M_PER_ITEM = 0.2;
export const PATH_SLACK_M = 3;
/** Ghost frame timing tolerances (recorder samples at 5 Hz from t=0). */
export const MAX_FIRST_FRAME_SEC = 0.6;
export const MAX_FRAME_GAP_SEC = 2;
export const ELAPSED_TOLERANCE_SEC = 2.5;

export function sphereVolumeCm3(diameterCm: number): number {
  const r = diameterCm * 0.5;
  return (4 / 3) * Math.PI * r * r * r;
}

export function diameterFromVolumeCm3(volumeCm3: number): number {
  const safeVol = Math.max(volumeCm3, 1);
  return 2 * Math.cbrt((3 * safeVol) / (4 * Math.PI));
}

/**
 * Canonical mission grade calculation shared between KatamariSimulation and the Worker anti-cheat.
 */
export function computeMissionGrade(
  finalDiameterCm: number,
  targetDiameterCm: number,
  easterEggsFoundCount = 0,
): MissionGrade {
  if (finalDiameterCm < targetDiameterCm) return 'TRY_AGAIN';
  const ratio = finalDiameterCm / Math.max(1, targetDiameterCm);
  if (ratio >= 1.45 || (ratio >= 1.25 && easterEggsFoundCount >= 1)) return 'S';
  if (ratio >= 1.3) return 'A';
  if (ratio >= 1.15) return 'B';
  return 'C';
}

export interface LevelScoreBounds {
  levelId: string;
  levelName: string;
  startDiameterCm: number;
  targetDiameterCm: number;
  timeLimitSec: number;
  bounds: KatamariLevelDef['bounds'];
  spawns: Array<[number, number, number]>;
  maxCollectibles: number;
  totalPowerUpPoints: number;
  maxEasterEggs: number;
  maxPoints: number;
  maxPossibleDiameterCm: number;
  sortedPointsDesc: number[];
  sortedVolumesDesc: number[];
  /**
   * Collectibles as [minimum katamari diameter (cm) able to pick it up, volume contribution (cm³)],
   * sorted ascending by minimum diameter. Drives the per-frame growth cap.
   */
  pickables: Array<[number, number]>;
  /** Every placement instance id of the level (same ids KatamariSimulation assigns). */
  instanceIds: Set<string>;
  clamp: LevelClampBounds;
}

export interface LevelScoreCatalog {
  levels: Map<string, LevelScoreBounds>;
  characterIds: Set<string>;
  catalogHash: string;
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function buildLevelScoreCatalog(
  levels: readonly KatamariLevelDef[],
  objects: readonly KatamariObjectDef[],
  characterIds: readonly string[],
): LevelScoreCatalog {
  const objMap = new Map<string, KatamariObjectDef>();
  for (const o of objects) objMap.set(o.id, o);

  const levelMap = new Map<string, LevelScoreBounds>();
  const hashParts: string[] = [];

  for (const level of levels) {
    const collectiblePoints: number[] = [];
    const collectibleVolumes: number[] = [];
    const pickables: Array<[number, number]> = [];
    let totalPowerUpPoints = 0;
    let maxEasterEggs = 0;
    const instanceIds = new Set<string>();
    level.placements.forEach((p, i) => instanceIds.add(p.instanceId ?? `item_${i}`));

    for (const p of level.placements) {
      const def = objMap.get(p.objectId);
      if (!def) continue;
      if (def.powerUp) {
        totalPowerUpPoints += def.points;
        continue;
      }
      const scaleMult = p.scaleMultiplier ?? 1;
      const sizeCm = def.sizeCm * scaleMult;
      const volFactor = def.volumeFactor ?? DEFAULT_VOLUME_FACTOR;
      const volContrib = sphereVolumeCm3(sizeCm) * volFactor;
      collectiblePoints.push(def.points);
      collectibleVolumes.push(volContrib);
      const maxRatio = Math.max(def.pickupRatioOverride ?? DEFAULT_PICKUP_RATIO, SURGE_MAX_PICKUP_RATIO);
      pickables.push([sizeCm / Math.max(0.05, maxRatio), volContrib]);
      if (def.easterEgg || def.tags.includes('easter-egg')) {
        maxEasterEggs += 1;
      }
    }

    collectiblePoints.sort((a, b) => b - a);
    collectibleVolumes.sort((a, b) => b - a);
    pickables.sort((a, b) => a[0] - b[0]);

    const totalCollectiblePoints = collectiblePoints.reduce((acc, v) => acc + v, 0);
    const totalCollectibleVol = collectibleVolumes.reduce((acc, v) => acc + v, 0);
    const maxPoints = totalCollectiblePoints + totalPowerUpPoints;
    const maxPossibleDiameterCm =
      diameterFromVolumeCm3(sphereVolumeCm3(level.startDiameterCm) + totalCollectibleVol) * 1.005 +
      0.25;

    const spawns: Array<[number, number, number]> = [level.playerSpawn.position];
    if (level.multiplayerSpawns) {
      for (const sp of level.multiplayerSpawns) {
        spawns.push(sp.position);
      }
    }

    const entry: LevelScoreBounds = {
      levelId: level.id,
      levelName: level.name,
      startDiameterCm: level.startDiameterCm,
      targetDiameterCm: level.targetDiameterCm,
      timeLimitSec: level.timeLimitSec,
      bounds: level.bounds,
      spawns,
      maxCollectibles: collectiblePoints.length,
      totalPowerUpPoints,
      maxEasterEggs,
      maxPoints,
      maxPossibleDiameterCm,
      sortedPointsDesc: collectiblePoints,
      sortedVolumesDesc: collectibleVolumes,
      pickables,
      instanceIds,
      clamp: {
        minX: level.bounds.minX,
        maxX: level.bounds.maxX,
        minZ: level.bounds.minZ,
        maxZ: level.bounds.maxZ,
        maxDiameterCm: maxPossibleDiameterCm,
        maxPoints,
        maxCollectibles: collectiblePoints.length,
      },
    };
    levelMap.set(level.id, entry);
    hashParts.push(`${level.id}:${level.placements.length}:${maxPoints}`);
  }

  return {
    levels: levelMap,
    characterIds: new Set(characterIds),
    catalogHash: fnv1aHex(hashParts.sort().join('|')),
  };
}

export function maxDiameterForCollectedCount(bounds: LevelScoreBounds, count: number): number {
  const k = Math.max(0, Math.min(bounds.sortedVolumesDesc.length, Math.floor(count)));
  let vol = sphereVolumeCm3(bounds.startDiameterCm);
  for (let i = 0; i < k; i += 1) {
    vol += bounds.sortedVolumesDesc[i]!;
  }
  // Tight floating-point tolerance (0.5% + 0.25 cm)
  return diameterFromVolumeCm3(vol) * 1.005 + 0.25;
}

export function maxPointsForCollectedCount(bounds: LevelScoreBounds, count: number): number {
  const k = Math.max(0, Math.min(bounds.sortedPointsDesc.length, Math.floor(count)));
  let pts = bounds.totalPowerUpPoints;
  for (let i = 0; i < k; i += 1) {
    pts += bounds.sortedPointsDesc[i]!;
  }
  return pts;
}

/**
 * Upper bound on volume (cm³) a katamari of `diameterCm` can gain by picking up at most
 * `maxPickups` items: the largest volumes among items small enough to be picked at that size.
 */
export function maxVolumeGainForPickups(
  bounds: LevelScoreBounds,
  diameterCm: number,
  maxPickups: number,
): number {
  const top: number[] = [];
  const k = Math.max(0, Math.floor(maxPickups));
  if (k === 0) return 0;
  for (const [minD, vol] of bounds.pickables) {
    if (minD > diameterCm) break;
    if (top.length < k) {
      top.push(vol);
      top.sort((a, b) => a - b);
    } else if (vol > top[0]!) {
      top[0] = vol;
      top.sort((a, b) => a - b);
    }
  }
  return top.reduce((acc, v) => acc + v, 0);
}

export interface ScoreSubmissionInput {
  levelId: string;
  nickname: string;
  characterId: string;
  finalDiameterCm: number;
  points: number;
  collectedCount: number;
  easterEggsFoundCount?: number;
  elapsedSec: number;
  mode?: 'single' | 'multiplayer';
  ghost?: KatamariGhostReplay | null;
}

export interface ValidatedScoreRecord {
  levelId: string;
  nickname: string;
  characterId: string;
  finalDiameterCm: number;
  points: number;
  collectedCount: number;
  easterEggsFoundCount: number;
  elapsedSec: number;
  grade: MissionGrade;
  mode: 'single' | 'multiplayer';
  ghost: KatamariGhostReplay | null;
}

export type ScoreValidationResult =
  | { ok: true; record: ValidatedScoreRecord }
  | { ok: false; reasons: string[] };

export function validateScoreSubmission(
  input: ScoreSubmissionInput,
  catalog: LevelScoreCatalog,
): ScoreValidationResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, reasons: ['Submission body must be a JSON object.'] };
  }
  const reasons: string[] = [];

  const levelBounds = catalog.levels.get(input.levelId);
  if (!levelBounds) {
    return { ok: false, reasons: [`Unknown levelId "${String(input.levelId)}".`] };
  }

  const nickCheck = sanitizeNickname(String(input.nickname ?? ''));
  if (!nickCheck.ok) {
    reasons.push(nickCheck.reason);
  }

  let characterId = input.characterId;
  if (typeof characterId !== 'string' || !catalog.characterIds.has(characterId)) {
    reasons.push(`Unknown characterId "${String(input.characterId)}".`);
    characterId = Array.from(catalog.characterIds)[0] ?? 'starter:cosmic-roller';
  }

  const elapsedSec = Number(input.elapsedSec);
  if (!Number.isFinite(elapsedSec) || elapsedSec < 3 || elapsedSec > levelBounds.timeLimitSec + 5) {
    reasons.push(
      `elapsedSec (${elapsedSec}) must be within [3, ${levelBounds.timeLimitSec + 5}].`,
    );
  }

  const collectedCount = Number(input.collectedCount);
  if (
    !Number.isInteger(collectedCount) ||
    collectedCount < 0 ||
    collectedCount > levelBounds.maxCollectibles
  ) {
    reasons.push(
      `collectedCount (${collectedCount}) must be an integer within [0, ${levelBounds.maxCollectibles}].`,
    );
  } else if (
    Number.isFinite(elapsedSec) &&
    collectedCount > MAX_ITEMS_PER_SEC * elapsedSec + ITEM_RATE_SLACK
  ) {
    reasons.push(
      `collectedCount (${collectedCount}) is impossible in ${elapsedSec}s (max ${MAX_ITEMS_PER_SEC} items/s).`,
    );
  }

  const easterEggsFoundCount = Number(input.easterEggsFoundCount ?? 0);
  if (
    !Number.isInteger(easterEggsFoundCount) ||
    easterEggsFoundCount < 0 ||
    // Not capped by collectedCount: an egg stays "found" after a knock-off removes it from the ball.
    easterEggsFoundCount > levelBounds.maxEasterEggs
  ) {
    reasons.push(`easterEggsFoundCount (${easterEggsFoundCount}) exceeds level bounds.`);
  }

  const points = Number(input.points);
  const safeCount = Number.isInteger(collectedCount) ? collectedCount : 0;
  const maxAllowedPoints = maxPointsForCollectedCount(levelBounds, safeCount);
  if (!Number.isFinite(points) || !Number.isInteger(points) || points < 0 || points > maxAllowedPoints) {
    reasons.push(`points (${points}) exceeds maximum plausible points (${maxAllowedPoints}) for ${safeCount} items.`);
  }

  const finalDiameterCm = Number(input.finalDiameterCm);
  const maxAllowedDiameter = maxDiameterForCollectedCount(levelBounds, safeCount);
  if (
    !Number.isFinite(finalDiameterCm) ||
    finalDiameterCm < levelBounds.startDiameterCm - 0.1 ||
    finalDiameterCm > maxAllowedDiameter
  ) {
    reasons.push(
      `finalDiameterCm (${finalDiameterCm}) outside plausible volume range [${levelBounds.startDiameterCm}, ${maxAllowedDiameter.toFixed(2)}].`,
    );
  }

  // Require ghost replay proof for any run that collected items (blocks trivial raw POST forgery)
  let validatedGhost: KatamariGhostReplay | null = null;
  if (safeCount > 0 && !input.ghost) {
    reasons.push('A valid ghost replay proof is required when collectedCount > 0.');
  }

  if (input.ghost) {
    const ghostErrors = validateGhostReplay(
      input.ghost,
      levelBounds,
      elapsedSec,
      finalDiameterCm,
      safeCount,
    );
    if (ghostErrors.length > 0) {
      reasons.push(...ghostErrors);
    } else {
      validatedGhost = {
        ...input.ghost,
        nickname: nickCheck.ok ? nickCheck.value : 'Roller',
        characterId,
        levelId: levelBounds.levelId,
        finalDiameterCm: Math.round(finalDiameterCm * 10) / 10,
        points: Math.round(points),
        collectedCount: safeCount,
        easterEggsFoundCount: Math.max(0, Math.round(easterEggsFoundCount)),
        elapsedSec: Math.round(elapsedSec * 100) / 100,
        grade: computeMissionGrade(finalDiameterCm, levelBounds.targetDiameterCm, easterEggsFoundCount),
        source: 'global',
      };
    }
  }

  if (reasons.length > 0) {
    return { ok: false, reasons };
  }

  const mode = input.mode === 'multiplayer' ? 'multiplayer' : 'single';
  const grade = computeMissionGrade(finalDiameterCm, levelBounds.targetDiameterCm, easterEggsFoundCount);

  return {
    ok: true,
    record: {
      levelId: levelBounds.levelId,
      nickname: nickCheck.ok ? nickCheck.value : 'Roller',
      characterId,
      finalDiameterCm: Math.round(finalDiameterCm * 10) / 10,
      points: Math.round(points),
      collectedCount: safeCount,
      easterEggsFoundCount: Math.max(0, Math.round(easterEggsFoundCount)),
      elapsedSec: Math.round(elapsedSec * 100) / 100,
      grade,
      mode,
      ghost: validatedGhost,
    },
  };
}

export function validateGhostReplay(
  ghost: KatamariGhostReplay,
  levelBounds: LevelScoreBounds,
  expectedElapsedSec: number,
  expectedDiameterCm: number,
  collectedCount: number,
): string[] {
  const errors: string[] = [];
  if (!ghost || typeof ghost !== 'object' || !Array.isArray(ghost.frames)) {
    return ['Ghost payload is malformed.'];
  }
  const serialized = JSON.stringify(ghost);
  if (serialized.length > MAX_GHOST_PAYLOAD_BYTES) {
    errors.push(`Ghost payload (${serialized.length} B) exceeds ${MAX_GHOST_PAYLOAD_BYTES} B limit.`);
    return errors;
  }

  const frames = ghost.frames;
  const maxFrames = Math.ceil((levelBounds.timeLimitSec + 5) * 10);
  const minFrames = Math.max(2, Math.floor(Math.max(1, expectedElapsedSec) * 1.5));
  if (frames.length < minFrames || frames.length > maxFrames) {
    errors.push(`Ghost frame count (${frames.length}) outside allowed range [${minFrames}, ${maxFrames}].`);
    return errors;
  }

  const first = frames[0]!;
  if (!Array.isArray(first) || first.length !== 7 || !first.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    return ['Ghost first frame tuple is invalid.'];
  }
  if (first[0] < 0 || first[0] > MAX_FIRST_FRAME_SEC) {
    errors.push(`Ghost first frame time (${first[0]}s) must be within [0, ${MAX_FIRST_FRAME_SEC}]s.`);
  }

  // First frame must start near a valid spawn and near startDiameterCm
  const nearSpawn = levelBounds.spawns.some((sp) => Math.hypot(first[1] - sp[0], first[3] - sp[2]) <= 3.5);
  if (!nearSpawn) {
    errors.push('Ghost starting position is too far from level spawn.');
  }
  if (Math.abs(first[5] - levelBounds.startDiameterCm) > 2.5) {
    errors.push(`Ghost starting diameter (${first[5]} cm) deviates from startDiameterCm (${levelBounds.startDiameterCm} cm).`);
  }

  const margin = 1.5;
  let totalPathDist = 0;

  for (let i = 0; i < frames.length; i += 1) {
    const f = frames[i]!;
    if (!Array.isArray(f) || f.length !== 7 || !f.every((n) => typeof n === 'number' && Number.isFinite(n))) {
      errors.push(`Ghost frame ${i} is malformed.`);
      break;
    }
    const [t, x, y, z, _yaw, d] = f;
    if (
      x < levelBounds.bounds.minX - margin ||
      x > levelBounds.bounds.maxX + margin ||
      z < levelBounds.bounds.minZ - margin ||
      z > levelBounds.bounds.maxZ + margin ||
      y < -2 ||
      y > 25
    ) {
      errors.push(`Ghost frame ${i} position (${x}, ${y}, ${z}) is outside level bounds.`);
      break;
    }
    if (d < levelBounds.startDiameterCm - 0.5 || d > levelBounds.maxPossibleDiameterCm + 0.5) {
      errors.push(`Ghost frame ${i} diameter (${d} cm) is out of plausible bounds.`);
      break;
    }

    if (i > 0) {
      const prev = frames[i - 1]!;
      const dt = t - prev[0];
      if (dt <= 0) {
        errors.push(`Ghost frame ${i} timestamp (${t}) is not strictly increasing.`);
        break;
      }
      const stepDist = Math.hypot(x - prev[1], z - prev[3]);
      totalPathDist += stepDist;
      const speed = stepDist / dt;
      // Size-aware max speed matching KatamariSimulation (base 2.65 * (d/12)^0.34 * 2.45 max mult + safety margin)
      const maxSpeedMps = 2.65 * Math.pow(Math.max(d, prev[5], 10) / 12, 0.34) * 2.75 + 2.5;
      if (speed > maxSpeedMps) {
        errors.push(`Ghost frame ${i} implied speed (${speed.toFixed(1)} m/s) exceeds physical max (${maxSpeedMps.toFixed(1)} m/s).`);
        break;
      }
      if (dt > MAX_FRAME_GAP_SEC) {
        errors.push(`Ghost frame ${i} gap (${dt.toFixed(2)}s) exceeds ${MAX_FRAME_GAP_SEC}s.`);
        break;
      }
      // Growth cap: the volume gained in this interval must fit the largest items that were
      // pickable at the previous size (10% in-frame growth tolerance), at a bounded pickup rate.
      const prevD = prev[5];
      if (d > prevD) {
        const maxPickups = Math.ceil(dt * MAX_PICKUPS_PER_SEC_IN_FRAME) + 2;
        const maxGain = maxVolumeGainForPickups(levelBounds, prevD * 1.1 + 0.3, maxPickups);
        const gain = sphereVolumeCm3(d) - sphereVolumeCm3(prevD);
        if (gain > maxGain * 1.05 + sphereVolumeCm3(prevD) * 0.01 + 1) {
          errors.push(
            `Ghost frame ${i} diameter growth (${prevD.toFixed(1)} → ${d.toFixed(1)} cm in ${dt.toFixed(2)}s) exceeds what pickable items allow.`,
          );
          break;
        }
      }
    }
  }

  const last = frames[frames.length - 1]!;
  if (last[0] > expectedElapsedSec + ELAPSED_TOLERANCE_SEC) {
    errors.push(`Ghost duration (${last[0]}s) exceeds submitted elapsedSec (${expectedElapsedSec}s).`);
  }
  if (last[0] < expectedElapsedSec - ELAPSED_TOLERANCE_SEC) {
    errors.push(`Ghost duration (${last[0]}s) is shorter than submitted elapsedSec (${expectedElapsedSec}s).`);
  }
  if (totalPathDist < MIN_PATH_M_PER_ITEM * collectedCount - PATH_SLACK_M) {
    errors.push(
      `Ghost path (${totalPathDist.toFixed(2)} m) is too short to collect ${collectedCount} items.`,
    );
  }
  if (Math.abs(last[5] - expectedDiameterCm) > 3.0) {
    errors.push(`Ghost final diameter (${last[5]} cm) disagrees with submitted diameter (${expectedDiameterCm} cm).`);
  }
  if (collectedCount >= 5 && totalPathDist < 0.5) {
    errors.push(`Ghost total movement (${totalPathDist.toFixed(2)} m) is too small for ${collectedCount} items.`);
  }

  return errors;
}
