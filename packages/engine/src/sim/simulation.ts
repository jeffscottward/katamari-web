import type { ControlFrame } from '@jeffscottward/katamari-controls';
import type {
  KatamariLevelDef,
  KatamariObjectDef,
  LevelSurfaceDef,
  MissionGrade,
  MotionPathDef,
  PowerUpKind,
  SurfaceKind,
} from '@jeffscottward/katamari-schema';
import {
  DEFAULT_PICKUP_RATIO,
  MAX_PICKUP_RATIO,
  DEFAULT_VOLUME_FACTOR,
  diameterFromVolumeCm3,
  sphereVolumeCm3,
} from '@jeffscottward/katamari-schema';
import type { ContentRegistry } from '../content/registry.js';
import type { ExplorationCellMeta } from './exploration.js';
import { ExplorationGrid } from './exploration.js';
import type { Lump } from './lumps.js';
import { BallShape, LUMPS } from './lumps.js';
import { pathPoseAt } from './motion.js';
import {
  WATER_DROP_M,
  boxToPoint,
  groundNormalAt,
  insidePolygon,
  isInWater,
  rampTopAt,
  roundTopAt,
} from './terrain.js';
import type { Quat, Vec3 } from './math3d.js';
import {
  quatFromAxisAngle,
  quatFromYaw,
  quatIdentity,
  quatInverse,
  quatMultiply,
  quatNormalize,
  rotateVecByQuat,
} from './math3d.js';

export const FIXED_TIMESTEP_SEC = 1 / 60;
const MAX_FRAME_DT_SEC = 0.05;
const GRAVITY_MPS2 = 14.5;
/** The foot is a little below a slope while the ball climbs it. */
const STEP_TOLERANCE_M = 0.05;
const KNOCKOFF_COOLDOWN_SEC = 0.45;
const RE_PICKUP_COOLDOWN_SEC = 1.5;
const FLIP_DURATION_SEC = 0.28;
/** Landings slower than this stop instead of bouncing. */
const MIN_BOUNCE_MPS = 0.6;
const DEFAULT_LAUNCH_MPS = 7;
/** Water takes this share of the top speed away from a ball that rolls through it. */
const WATER_SPEED = 0.7;
/** People and animals that the ball could pick up run away when it comes this close, and stop at the second distance. */
const FLEE_START_M = 3;
const FLEE_STOP_M = 6;
const FLEE_SPEED_MPS = 1.9;

/** Share of the landing speed that a bounce returns: 45% for a small ball, 25% for a very large one. */
export function bounceRestitution(diameterCm: number): number {
  return Math.max(0.25, 0.45 - Math.max(0, diameterCm - 30) * 0.001);
}

export interface WorldItemState {
  instanceId: string;
  objectId: string;
  def: KatamariObjectDef;
  position: Vec3;
  velocity: Vec3;
  rotationY: number;
  /** Path the item follows until the ball touches it. */
  motion: MotionPathDef | null;
  motionOrigin: Vec3;
  /** Moving platform the item lies on. */
  carrierId: string | null;
  scaleMultiplier: number;
  sizeCm: number;
  radiusM: number;
  /** Half of the real box of the object; null for objects that collide as a sphere. */
  half: Vec3 | null;
  /** People and animals with the tag `flees`: they run from a ball that could pick them up. */
  alive: boolean;
  fleeing: boolean;
  state: 'world' | 'stuck' | 'consumed';
  /** Cooldown after knock-off before item can stick again */
  pickupCooldownSec: number;
  /** Local attachment data when stuck to katamari */
  localPos: Vec3;
  localQuat: Quat;
  /** Its part of the shape of the ball while it is stuck. */
  lump: Lump | null;
  /** Volume contributed when attached (cm^3) */
  volumeContribCm3: number;
}

export interface ActivePowerUpState {
  kind: PowerUpKind;
  remainingSec: number;
  durationSec: number;
  strength: number;
}

export interface DiscoveredEasterEgg {
  objectId: string;
  name: string;
  nod: string;
}

export type { MissionGrade };

export interface MissionResultSummary {
  levelId: string;
  levelName: string;
  success: boolean;
  grade: MissionGrade;
  finalDiameterCm: number;
  targetDiameterCm: number;
  startDiameterCm: number;
  points: number;
  collectedCount: number;
  totalItems: number;
  elapsedSec: number;
  timeRemainingSec: number;
  exploredRatio: number;
  powerUpsUsed: number;
  easterEggsFound: DiscoveredEasterEgg[];
  topItems: Array<{ objectId: string; name: string; sizeCm: number; points: number }>;
}

export interface SimulationEvent {
  type:
    | 'pickup'
    | 'bump'
    | 'knockoff'
    | 'dash'
    | 'bounce'
    | 'launch'
    | 'splash'
    | 'flip'
    | 'goalReached'
    | 'powerUpStart'
    | 'powerUpEnd'
    | 'easterEgg'
    | 'milestone'
    | 'timerWarning'
    | 'missionComplete';
  position: Vec3;
  instanceId?: string;
  objectId?: string;
  objectName?: string;
  sizeCm?: number;
  points?: number;
  sfxCategory?: string;
  intensity?: number;
  count?: number;
  powerUpKind?: PowerUpKind;
  easterEggNod?: string;
  milestoneCm?: number;
  secondsLeft?: number;
  success?: boolean;
  grade?: MissionGrade;
}

export interface KatamariSnapshot {
  levelId: string;
  levelName: string;
  startDiameterCm: number;
  position: Vec3;
  velocity: Vec3;
  quaternion: Quat;
  /** Facing yaw in radians (0 = facing -Z) */
  facingYaw: number;
  /** Base core diameter in cm */
  diameterCm: number;
  /** Core radius in meters */
  coreRadiusM: number;
  /** Composite outer radius including lumpy stuck items (meters) */
  compositeRadiusM: number;
  /** Height of the ball centre above its place on a smooth ball: the lump that the ball stands on, or a small hop. */
  lumpyLiftM: number;
  grounded: boolean;
  speedMps: number;
  dashCharge: number;
  dashActive: boolean;
  dashTimeLeft: number;
  flipActive: boolean;
  /** 0..1 progress of 180-degree hop-over-ball flip */
  flipProgress: number;
  collectedCount: number;
  totalItems: number;
  points: number;
  targetDiameterCm: number;
  /** Live boolean: true only while diameterCm >= targetDiameterCm */
  goalReached: boolean;
  goalReachedEver: boolean;
  missionEnded: boolean;
  elapsedSec: number;
  timeRemainingSec: number;
  activeControlSource: string;
  lastCollectedName: string | null;
  lastCollectedSizeCm: number | null;
  lastCollectedPoints: number | null;
  knockOffCount: number;
  activePowerUps: ActivePowerUpState[];
  powerUpsUsed: number;
  easterEggsFoundCount: number;
  exploredCount: number;
  exploredTotal: number;
  exploredRatio: number;
  exploredVersion: number;
}

interface SurfaceQueryResult {
  groundY: number;
  normal: Vec3;
  surfaceId: string;
  onRamp: boolean;
}

const STANDING_KINDS: ReadonlySet<SurfaceKind> = new Set(['rug', 'platform', 'ramp', 'launcher', 'hill', 'pond']);

/** Height of the highest surface at a point; 0 is the floor. On a pond it is the height of the water. */
export function surfaceTopAt(
  surfaces: readonly LevelSurfaceDef[],
  wx: number,
  wz: number,
): { y: number; surface: LevelSurfaceDef | null } {
  let y = 0;
  let surface: LevelSurfaceDef | null = null;
  for (const s of surfaces) {
    if (!STANDING_KINDS.has(s.kind)) continue;
    const [cx, cy, cz] = s.position;
    const [sx, sy, sz] = s.size;
    const halfX = sx * 0.5;
    const halfZ = sz * 0.5;
    if (wx < cx - halfX || wx > cx + halfX || wz < cz - halfZ || wz > cz + halfZ) continue;
    if (s.kind === 'pond') {
      if (surface === null && isInWater(s, wx, wz)) {
        y = cy + sy * 0.5 - WATER_DROP_M;
        surface = s;
      }
      continue;
    }
    if (s.kind === 'hill' && roundTopAt(s, wx, wz) <= cy - sy * 0.5) continue;
    const top = s.kind === 'ramp' ? rampTopAt(s, wx, wz) : s.kind === 'hill' ? roundTopAt(s, wx, wz) : cy + sy * 0.5;
    if (top >= y) {
      y = top;
      surface = s;
    }
  }
  return { y, surface };
}

function halfExtents(def: KatamariObjectDef, scale: number): Vec3 | null {
  const box = def.model.colliderExtents;
  return box ? { x: (box[0] * scale) / 2, y: (box[1] * scale) / 2, z: (box[2] * scale) / 2 } : null;
}

export class KatamariSimulation {
  readonly level: KatamariLevelDef;
  private readonly registry: ContentRegistry;
  readonly exploration: ExplorationGrid;
  readonly items: WorldItemState[] = [];
  private readonly stuckOrder: WorldItemState[] = [];
  /** What the ball rolls on: the core and the boxes of the items on it. */
  readonly shape = new BallShape();
  private readonly climbSurfaces: LevelSurfaceDef[] = [];
  /** Platforms and ramp sides (block until the ball can step up) and walls that stand inside the room (always block). */
  private readonly blockers: LevelSurfaceDef[] = [];
  /** Own copies of the moving platforms; their position changes every step. */
  private readonly carriers: Array<{ surface: LevelSurfaceDef; origin: Vec3; delta: Vec3 }> = [];
  private groundSurfaceId = 'floor';
  /** Upward speed gained on a ramp, released when the ball leaves its edge. */
  private rampLiftMps = 0;
  private collectibleTotal = 0;

  // Core ball state
  position: Vec3 = { x: 0, y: 0.06, z: 0 };
  velocity: Vec3 = { x: 0, y: 0, z: 0 };
  quaternion: Quat = quatIdentity();
  facingYaw = 0;
  private initialVolumeCm3 = 1;
  private volumeCm3 = 1;
  diameterCm = 12;
  coreRadiusM = 0.06;
  compositeRadiusM = 0.06;
  lumpyLiftM = 0;
  private liftMps = 0;
  /** Running mean of the lumps that passed under the ball. */
  private meanLumpM = 0;
  private groundNormal: Vec3 = { x: 0, y: 1, z: 0 };
  grounded = true;
  inWater = false;

  // Dash & 180 flip state
  private dashCharge = 0;
  private dashTimer = 0;
  private dashStrength = 0;
  private flipTimer = 0;
  private flipStartYaw = 0;
  private flipTargetYaw = 0;
  private knockOffCooldown = 0;

  // Power-ups, Easter eggs, milestones & mission lifecycle
  private readonly activePowerUps = new Map<PowerUpKind, ActivePowerUpState>();
  private readonly discoveredEasterEggIds = new Set<string>();
  private readonly discoveredEasterEggs: DiscoveredEasterEgg[] = [];
  private powerUpsUsed = 0;
  private nextMilestoneCm = 20;
  private lastWarnedSecond = 11;

  // Progress & stats
  points = 0;
  goalReached = false;
  goalReachedEver = false;
  missionEnded = false;
  elapsedSec = 0;
  activeControlSource = 'none';
  lastCollectedName: string | null = null;
  lastCollectedSizeCm: number | null = null;
  lastCollectedPoints: number | null = null;
  knockOffCount = 0;

  // Fixed-step accumulator, >60Hz one-shot input latch & event queue
  private accumulator = 0;
  private latchedFlip180 = false;
  private latchedDashBurst = false;
  private latchedDashStrength = 0;
  private pendingEvents: SimulationEvent[] = [];

  constructor(level: KatamariLevelDef, registry: ContentRegistry) {
    this.level = level;
    this.registry = registry;
    const surfaces = level.surfaces.map((s) => {
      if (!s.motion) return s;
      const own: LevelSurfaceDef = { ...s, position: [...s.position] };
      const [x, y, z] = s.position;
      this.carriers.push({ surface: own, origin: { x, y, z }, delta: { x: 0, y: 0, z: 0 } });
      return own;
    });
    for (const s of surfaces) {
      if (STANDING_KINDS.has(s.kind)) this.climbSurfaces.push(s);
    }
    const { minX, maxX, minZ, maxZ } = level.bounds;
    for (const s of surfaces) {
      const [x, , z] = s.position;
      // The outer walls lie on or behind the bounds, which already stop the ball.
      const inside = x > minX && x < maxX && z > minZ && z < maxZ;
      if (s.kind === 'platform' || s.kind === 'ramp' || (s.kind === 'wall' && inside)) this.blockers.push(s);
    }
    const floorColor = level.surfaces.find((s) => s.kind === 'floor')?.color ?? '#64748b';
    this.exploration = new ExplorationGrid(level.bounds, (wx, wz) =>
      this.sampleSurfaceMeta(wx, wz, floorColor),
    );
    this.reset();
  }

  private sampleSurfaceMeta(wx: number, wz: number, floorColor: string): ExplorationCellMeta {
    const top = surfaceTopAt(this.climbSurfaces, wx, wz);
    if (top.surface === null || top.surface.hidden) {
      const painted = (this.level.ground ?? [])
        .filter((g) => Math.abs((g.y ?? 0) - top.y) < 0.3 && insidePolygon(g.points, wx, wz))
        .sort((a, b) => (b.layer ?? 0) - (a.layer ?? 0))[0];
      if (painted) return { topY: top.y, color: painted.color, kind: top.surface?.kind ?? 'floor' };
    }
    return { topY: top.y, color: top.surface?.color ?? floorColor, kind: top.surface?.kind ?? 'floor' };
  }

  /** Moves the platforms to their place at the current mission time. */
  private updateCarriers(): void {
    for (const c of this.carriers) {
      const { offset } = pathPoseAt(c.surface.motion!, this.elapsedSec);
      const [px, py, pz] = c.surface.position;
      const x = c.origin.x + offset.x;
      const y = c.origin.y + offset.y;
      const z = c.origin.z + offset.z;
      c.delta = { x: x - px, y: y - py, z: z - pz };
      c.surface.position = [x, y, z];
    }
  }

  /** Flushes pending fixed-step accumulator & one-shot latches (called when entering pause/menus). */
  clearLatches(): void {
    this.accumulator = 0;
    this.latchedFlip180 = false;
    this.latchedDashBurst = false;
    this.latchedDashStrength = 0;
  }

  reset(): void {
    this.items.length = 0;
    this.stuckOrder.length = 0;
    this.pendingEvents = [];

    this.diameterCm = this.level.startDiameterCm;
    this.initialVolumeCm3 = sphereVolumeCm3(this.diameterCm);
    this.volumeCm3 = this.initialVolumeCm3;
    this.coreRadiusM = (this.diameterCm * 0.5) / 100;
    this.compositeRadiusM = this.coreRadiusM;
    this.shape.reset(this.coreRadiusM);
    this.lumpyLiftM = 0;
    this.liftMps = 0;
    this.meanLumpM = 0;
    this.groundNormal = { x: 0, y: 1, z: 0 };

    const [sx, sy, sz] = this.level.playerSpawn.position;
    this.position = { x: sx, y: sy + this.coreRadiusM, z: sz };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.quaternion = quatIdentity();
    this.facingYaw = this.level.playerSpawn.yaw;
    this.grounded = true;
    this.inWater = false;
    this.groundSurfaceId = 'floor';
    this.rampLiftMps = 0;

    this.dashCharge = 0;
    this.dashTimer = 0;
    this.dashStrength = 0;
    this.flipTimer = 0;
    this.knockOffCooldown = 0;

    this.activePowerUps.clear();
    this.discoveredEasterEggIds.clear();
    this.discoveredEasterEggs.length = 0;
    this.powerUpsUsed = 0;
    this.nextMilestoneCm = Math.ceil((this.diameterCm + 1) / 10) * 10;
    this.lastWarnedSecond = 11;

    this.points = 0;
    this.goalReached = false;
    this.goalReachedEver = false;
    this.missionEnded = false;
    this.elapsedSec = 0;
    this.activeControlSource = 'none';
    this.lastCollectedName = null;
    this.lastCollectedSizeCm = null;
    this.lastCollectedPoints = null;
    this.knockOffCount = 0;
    this.collectibleTotal = 0;
    this.clearLatches();
    this.updateCarriers();

    const fixedSurfaces = this.climbSurfaces.filter((s) => !s.motion);
    for (let i = 0; i < this.level.placements.length; i++) {
      const p = this.level.placements[i]!;
      const def = this.registry.getObject(p.objectId);
      if (!def) {
        throw new Error(`Level "${this.level.id}" references unknown objectId "${p.objectId}"`);
      }
      const scaleMult = p.scaleMultiplier ?? 1;
      const sizeCm = def.sizeCm * scaleMult;
      const radiusM = (sizeCm * 0.5) / 100;
      const [px, py, pz] = p.position;
      // Rest on the surface under the item; a placement can never float above it or sink into it.
      // What follows its own path does not ride on a platform that is there only at the start.
      const rest = surfaceTopAt(p.motion ? fixedSurfaces : this.climbSurfaces, px, pz);
      const restY = rest.y;
      if (!def.powerUp) {
        this.collectibleTotal += 1;
      }
      this.items.push({
        instanceId: p.instanceId ?? `item_${i}`,
        objectId: p.objectId,
        def,
        position: { x: px, y: restY + radiusM, z: pz },
        velocity: { x: 0, y: 0, z: 0 },
        rotationY: p.rotationY ?? 0,
        motion: p.motion ?? null,
        // Flying items keep their authored height; everything else travels on the surface.
        motionOrigin: { x: px, y: (p.motion?.style === 'fly' ? py : restY) + radiusM, z: pz },
        carrierId: rest.surface?.motion ? rest.surface.id : null,
        scaleMultiplier: scaleMult,
        sizeCm,
        radiusM,
        half: halfExtents(def, scaleMult),
        alive: def.tags.includes('flees'),
        fleeing: false,
        state: 'world',
        pickupCooldownSec: 0,
        localPos: { x: 0, y: 0, z: 0 },
        localQuat: quatIdentity(),
        lump: null,
        volumeContribCm3: 0,
      });
    }

    // Reset exploration fog and reveal immediate spawn area
    this.exploration.reset();
    this.revealAroundKatamari();
  }

  /**
   * Positions the katamari at a multiplayer spawn slot with ground-elevation sampling
   * and resets exploration fog cleanly around the actual spawn point.
   */
  setSpawnSlot(slotIndex: number, totalSlots = 4): void {
    const safeSlot = Math.max(0, Math.floor(slotIndex));
    const mpSpawns = this.level.multiplayerSpawns;
    let sx: number;
    let sy: number;
    let sz: number;
    let yaw: number;

    if (mpSpawns && safeSlot < mpSpawns.length) {
      const sp = mpSpawns[safeSlot]!;
      [sx, sy, sz] = sp.position;
      yaw = sp.yaw;
    } else {
      const [bx, by, bz] = this.level.playerSpawn.position;
      const count = Math.max(4, totalSlots);
      const angle = (safeSlot / count) * Math.PI * 2;
      const ringRadius = safeSlot === 0 ? 0 : 0.62;
      sx = bx + Math.cos(angle) * ringRadius;
      sz = bz + Math.sin(angle) * ringRadius;
      sy = by;
      yaw = this.level.playerSpawn.yaw;
    }

    const pad = this.compositeRadiusM + 0.15;
    sx = Math.max(this.level.bounds.minX + pad, Math.min(this.level.bounds.maxX - pad, sx));
    sz = Math.max(this.level.bounds.minZ + pad, Math.min(this.level.bounds.maxZ - pad, sz));
    const ground = this.sampleGround(sx, sz, sy);
    this.position = { x: sx, y: ground.groundY + this.coreRadiusM, z: sz };
    this.facingYaw = yaw;
    this.velocity = { x: 0, y: 0, z: 0 };
    this.exploration.reset();
    this.revealAroundKatamari();
  }

  /** Puts the ball somewhere with a given size, for tests and pictures. */
  placeBall(x: number, z: number, yaw: number, diameterCm: number): void {
    this.volumeCm3 = sphereVolumeCm3(diameterCm);
    this.diameterCm = diameterCm;
    this.coreRadiusM = diameterCm / 200;
    this.compositeRadiusM = this.coreRadiusM;
    this.resizeShape();
    this.position = { x, y: surfaceTopAt(this.climbSurfaces, x, z).y + this.coreRadiusM, z };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.facingYaw = yaw;
    this.grounded = true;
    this.revealAroundKatamari();
  }

  /** Marks an item claimed by another multiplayer peer so it vanishes from the local world. */
  markItemRemoteClaimed(instanceId: string): boolean {
    const item = this.items.find((it) => it.instanceId === instanceId);
    if (!item || item.state !== 'world') return false;
    item.state = 'consumed';
    item.velocity = { x: 0, y: 0, z: 0 };
    return true;
  }

  /**
   * Rolls back an optimistic local pickup rejected by the room authority (another peer won the race)
   * so phantom volume, diameter, and points never leak.
   */
  revertRejectedItemClaim(instanceId: string): boolean {
    const item = this.items.find((it) => it.instanceId === instanceId);
    if (!item) return false;
    if (item.state === 'stuck') {
      const idx = this.stuckOrder.indexOf(item);
      if (idx >= 0) this.stuckOrder.splice(idx, 1);
      this.volumeCm3 = Math.max(this.initialVolumeCm3, this.volumeCm3 - item.volumeContribCm3);
      item.volumeContribCm3 = 0;
      this.diameterCm = diameterFromVolumeCm3(this.volumeCm3);
      this.coreRadiusM = (this.diameterCm * 0.5) / 100;
      this.points = Math.max(0, this.points - item.def.points);
      this.goalReached = this.diameterCm >= this.level.targetDiameterCm;
      item.state = 'consumed';
      this.forgetRelic(item.objectId);
      this.dropLump(item);
      this.resizeShape();
      return true;
    }
    if (item.state === 'world') {
      // It was knocked off before the answer came.
      item.state = 'consumed';
      this.forgetRelic(item.objectId);
      return true;
    }
    return false;
  }

  /** The results do not list a relic that another player got, unless another one of its kind is on the ball. */
  private forgetRelic(objectId: string): void {
    if (this.stuckOrder.some((it) => it.objectId === objectId) || !this.discoveredEasterEggIds.delete(objectId)) return;
    this.discoveredEasterEggs.splice(this.discoveredEasterEggs.findIndex((e) => e.objectId === objectId), 1);
  }

  private revealAroundKatamari(): void {
    const revealRadius = Math.max(2.8, this.compositeRadiusM * 4.5 + 1.8);
    this.exploration.revealCircle(this.position.x, this.position.z, revealRadius);
  }

  private getMaxStepClimbM(onRamp: boolean): number {
    const r = this.compositeRadiusM;
    const base = onRamp ? Math.max(r * 1.4, 0.22) : Math.max(r * 0.92, 0.08);
    return this.activePowerUps.has('turbo') ? base * 1.25 : base;
  }

  private getEffectivePickupRatio(item: WorldItemState): number {
    const baseRatio = item.def.pickupRatioOverride ?? DEFAULT_PICKUP_RATIO;
    const surge = this.activePowerUps.get('size-surge');
    if (!surge) return baseRatio;
    return Math.max(baseRatio, Math.min(MAX_PICKUP_RATIO, baseRatio * surge.strength));
  }

  /**
   * Ends the current mission immediately (used by "Launch Star!" CTA once goal is met,
   * or by timer expiry). Returns the final summary if ended, or null if goal not yet met when forced early.
   */
  finishMissionNow(forceEvenIfIncomplete = false): MissionResultSummary | null {
    if (this.missionEnded) return this.getResultsSummary();
    if (!forceEvenIfIncomplete && !this.goalReached) return null;
    this.missionEnded = true;
    this.activePowerUps.clear();
    this.clearLatches();
    const summary = this.getResultsSummary();
    this.pendingEvents.push({
      type: 'missionComplete',
      position: { ...this.position },
      success: summary.success,
      grade: summary.grade,
    });
    return summary;
  }

  getResultsSummary(): MissionResultSummary {
    const success = this.diameterCm >= this.level.targetDiameterCm;
    const ratio = this.diameterCm / Math.max(1, this.level.targetDiameterCm);
    let grade: MissionGrade = 'TRY_AGAIN';
    if (success) {
      if (ratio >= 1.45 || (this.discoveredEasterEggs.length > 0 && ratio >= 1.25)) {
        grade = 'S';
      } else if (ratio >= 1.3) {
        grade = 'A';
      } else if (ratio >= 1.15) {
        grade = 'B';
      } else {
        grade = 'C';
      }
    }

    const topItems = [...this.stuckOrder]
      .sort((a, b) => b.sizeCm - a.sizeCm || b.def.points - a.def.points)
      .slice(0, 5)
      .map((it) => ({
        objectId: it.objectId,
        name: it.def.name,
        sizeCm: it.sizeCm,
        points: it.def.points,
      }));

    return {
      levelId: this.level.id,
      levelName: this.level.name,
      success,
      grade,
      finalDiameterCm: this.diameterCm,
      targetDiameterCm: this.level.targetDiameterCm,
      startDiameterCm: this.level.startDiameterCm,
      points: this.points,
      collectedCount: this.stuckOrder.length,
      totalItems: this.collectibleTotal,
      elapsedSec: this.elapsedSec,
      timeRemainingSec: Math.max(0, this.level.timeLimitSec - this.elapsedSec),
      exploredRatio: this.exploration.getStats().exploredRatio,
      powerUpsUsed: this.powerUpsUsed,
      easterEggsFound: [...this.discoveredEasterEggs],
      topItems,
    };
  }

  /** Step simulation with variable frame dt using deterministic 1/60 s fixed accumulator. */
  update(frameDtSec: number, control: ControlFrame): SimulationEvent[] {
    // Latch one-shot triggers so >60Hz frames with 0 fixed steps never drop flip/dash inputs
    if (control.flip180Triggered) {
      this.latchedFlip180 = true;
    }
    if (control.dashBurstTriggered) {
      this.latchedDashBurst = true;
      this.latchedDashStrength = Math.max(this.latchedDashStrength, control.dashBurstStrength);
    }

    const clampedDt = Math.max(0, Math.min(frameDtSec, MAX_FRAME_DT_SEC));
    this.accumulator += clampedDt;
    while (this.accumulator >= FIXED_TIMESTEP_SEC) {
      const stepControl: ControlFrame = {
        ...control,
        flip180Triggered: this.latchedFlip180,
        dashBurstTriggered: this.latchedDashBurst,
        dashBurstStrength: this.latchedDashBurst ? this.latchedDashStrength : 0,
      };
      this.latchedFlip180 = false;
      this.latchedDashBurst = false;
      this.latchedDashStrength = 0;
      this.stepFixed(stepControl, FIXED_TIMESTEP_SEC);
      this.accumulator -= FIXED_TIMESTEP_SEC;
    }
    return this.drainEvents();
  }

  /** Execute one exact fixed simulation tick (used by accumulator, unit tests, and replays). */
  stepFixed(control: ControlFrame, dt = FIXED_TIMESTEP_SEC): void {
    if (this.missionEnded) return;

    this.elapsedSec += dt;
    if (control.activeSource !== 'none') {
      this.activeControlSource = control.activeSource;
    }
    this.dashCharge = control.dashCharge;
    if (this.knockOffCooldown > 0) {
      this.knockOffCooldown = Math.max(0, this.knockOffCooldown - dt);
    }

    // Tick active power-up timers
    for (const [kind, pState] of this.activePowerUps.entries()) {
      pState.remainingSec = Math.max(0, pState.remainingSec - dt);
      if (pState.remainingSec <= 0) {
        this.activePowerUps.delete(kind);
        this.pendingEvents.push({
          type: 'powerUpEnd',
          position: { ...this.position },
          powerUpKind: kind,
        });
      }
    }

    // Countdown warning ticks (once per integer second <= 10)
    const timeLeft = Math.max(0, this.level.timeLimitSec - this.elapsedSec);
    if (timeLeft <= 10 && timeLeft > 0) {
      const secInt = Math.ceil(timeLeft);
      if (secInt < this.lastWarnedSecond) {
        this.lastWarnedSecond = secInt;
        this.pendingEvents.push({
          type: 'timerWarning',
          position: { ...this.position },
          secondsLeft: secInt,
        });
      }
    }

    // 1. Trigger 180-degree hop-over-ball flip
    if (control.flip180Triggered && this.flipTimer <= 0) {
      this.flipTimer = FLIP_DURATION_SEC;
      this.flipStartYaw = this.facingYaw;
      this.flipTargetYaw = this.facingYaw + Math.PI;
      // Preserve gentle momentum inversion feels snappy in Katamari: damp current velocity slightly
      this.velocity.x *= 0.35;
      this.velocity.z *= 0.35;
      this.pendingEvents.push({
        type: 'flip',
        position: { ...this.position },
      });
    }

    if (this.flipTimer > 0) {
      this.flipTimer = Math.max(0, this.flipTimer - dt);
      const t = 1 - this.flipTimer / FLIP_DURATION_SEC;
      // Smoothstep easing
      const ease = t * t * (3 - 2 * t);
      this.facingYaw = this.flipStartYaw + (this.flipTargetYaw - this.flipStartYaw) * ease;
    } else {
      // Yaw turning from twin-stick differential or single-hand steer
      const turnRate = 2.45;
      this.facingYaw -= control.turn * turnRate * dt;
    }

    // 2. Trigger Spin Charge Dash
    if (control.dashBurstTriggered) {
      const strength = Math.max(0.35, Math.min(1, control.dashBurstStrength));
      this.dashStrength = strength;
      this.dashTimer = 0.75 + 0.65 * strength;
      this.pendingEvents.push({
        type: 'dash',
        position: { ...this.position },
        intensity: strength,
      });
    }

    const dashActive = this.dashTimer > 0;
    if (dashActive) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
    }

    // 3. Compute drive acceleration along facingYaw (forward = (-sin(yaw), 0, -cos(yaw)))
    const fwdX = -Math.sin(this.facingYaw);
    const fwdZ = -Math.cos(this.facingYaw);
    const rightX = Math.cos(this.facingYaw);
    const rightZ = -Math.sin(this.facingYaw);

    // Speed scales gently with ball size so large katamaris glide across the room
    const sizeScale = Math.pow(Math.max(this.diameterCm, 10) / 12, 0.34);
    const baseMaxSpeed = 2.65 * sizeScale;
    const baseAccel = 8.4 * sizeScale;

    let throttle = control.throttle;
    if (dashActive) {
      // During dash burst, push strongly forward even if sticks just released
      throttle = Math.max(throttle, 0.92);
    }

    const turboActive = this.activePowerUps.has('turbo');
    const chargeBrake = control.dashCharging && !dashActive ? 0.35 : 1.0;
    const baseSpeedMult = dashActive ? 1.55 + 0.55 * this.dashStrength : chargeBrake;
    const speedMult = Math.min(2.45, baseSpeedMult + (turboActive ? 0.35 : 0));
    const accelMult = Math.min(3.1, (dashActive ? 2.5 : chargeBrake) * (turboActive ? 1.38 : 1));

    const maxSpeed = baseMaxSpeed * speedMult * (this.inWater ? WATER_SPEED : 1);
    const accel = baseAccel * accelMult;

    this.velocity.x += (fwdX * throttle + rightX * control.strafe * 0.72) * accel * dt;
    this.velocity.z += (fwdZ * throttle + rightZ * control.strafe * 0.72) * accel * dt;
    const push = Math.min(1, Math.hypot(throttle, control.strafe * 0.72));
    // A ball that spins for a dash on the spot stays on the spot.
    if (push > 0 || !control.dashCharging) this.pullOffLump(baseAccel, push > 0 ? Math.min(accel, baseAccel) * push : baseAccel, push > 0, dt);

    // Ground rolling friction
    const drag = Math.exp(-3.1 * dt);
    this.velocity.x *= drag;
    this.velocity.z *= drag;

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (horizSpeed > maxSpeed && horizSpeed > 1e-6) {
      const s = maxSpeed / horizSpeed;
      this.velocity.x *= s;
      this.velocity.z *= s;
    }

    // A moving platform takes the ball along before the ball's own movement.
    this.updateCarriers();
    if (this.grounded) {
      const carrier = this.carriers.find((c) => c.surface.id === this.groundSurfaceId);
      if (carrier) {
        this.position.x += carrier.delta.x;
        this.position.y += carrier.delta.y;
        this.position.z += carrier.delta.z;
      }
    }

    // 4. Integrate position + check climbable surfaces / solid platform edges / ramps
    const prevX = this.position.x;
    const prevZ = this.position.z;
    const prevGround = this.sampleGround(prevX, prevZ, this.position.y - this.coreRadiusM);

    let nextX = prevX + this.velocity.x * dt;
    let nextZ = prevZ + this.velocity.z * dt;

    // Check platform vertical step-wall blocking before finalizing XZ
    // A ball in the air clears every platform below its own height.
    const footY = Math.max(prevGround.groundY, this.position.y - this.coreRadiusM);
    const stepResult = this.resolvePlatformSteps(prevX, prevZ, nextX, nextZ, footY, prevGround.onRamp);
    nextX = stepResult.x;
    nextZ = stepResult.z;

    this.position.x = nextX;
    this.position.z = nextZ;

    // 5. Room wall boundaries + hard-hit bounce/knock-off
    this.resolveRoomBounds();

    // 6. Vertical ground/ramp height + gravity
    const currentFootY = this.position.y - this.coreRadiusM;
    const ground = this.sampleGround(this.position.x, this.position.z, currentFootY);
    const targetY = ground.groundY + this.coreRadiusM;
    const launcher = this.climbSurfaces.find((s) => s.kind === 'launcher' && s.id === ground.surfaceId);
    // Rolling down a ramp keeps contact; only a real edge lets the ball fall.
    const downhill = this.grounded && ground.onRamp && this.position.y - targetY < 0.12;
    const touching = (downhill || this.position.y <= targetY + 0.015) && this.velocity.y <= 0.15;

    if (touching && launcher) {
      this.position.y = targetY;
      this.velocity.y = launcher.launchSpeedMps ?? DEFAULT_LAUNCH_MPS;
      this.grounded = false;
      this.rampLiftMps = 0;
      this.pendingEvents.push({ type: 'launch', position: { ...this.position }, intensity: 1 });
    } else if (touching && !this.grounded && -this.velocity.y >= MIN_BOUNCE_MPS) {
      const impact = -this.velocity.y;
      this.land(targetY, impact);
    } else if (touching) {
      // Smooth climb interpolation onto steps/ramps
      if (targetY > this.position.y) {
        const climbDelta = targetY - this.position.y;
        this.position.y += Math.min(climbDelta, Math.max(2.6 * dt, climbDelta * 0.45));
      } else {
        this.position.y = targetY;
      }
      this.velocity.y = 0;
      this.grounded = true;
      const n = ground.normal;
      this.rampLiftMps = ground.onRamp
        ? Math.max(0, -(this.velocity.x * n.x + this.velocity.z * n.z) / n.y)
        : 0;
    } else {
      if (this.grounded && this.rampLiftMps > 0.4) this.velocity.y = this.rampLiftMps;
      this.rampLiftMps = 0;
      this.grounded = false;
      this.velocity.y -= GRAVITY_MPS2 * dt;
      this.position.y += this.velocity.y * dt;
      // A launcher answers on the next step, so its landing is not a bounce.
      if (this.position.y <= targetY && !launcher) this.land(targetY, -this.velocity.y);
    }
    this.groundSurfaceId = ground.surfaceId;
    this.groundNormal = ground.normal;
    const wet =
      this.grounded &&
      this.climbSurfaces.some((s) => s.id === ground.surfaceId && isInWater(s, this.position.x, this.position.z));
    if (wet && !this.inWater) {
      this.pendingEvents.push({ type: 'splash', position: { ...this.position }, intensity: 1 });
    }
    this.inWater = wet;

    // 7. Rolling quaternion update from surface displacement (guarded against zero displacement)
    const dx = this.position.x - prevX;
    const dz = this.position.z - prevZ;
    const dist = Math.hypot(dx, dz);
    if (dist > 1e-6) {
      // axis = normalize(surfaceNormal x displacement)
      const n = ground.normal;
      const ax = n.y * dz - n.z * 0;
      const ay = n.z * dx - n.x * dz;
      const az = n.x * 0 - n.y * dx;
      const angle = dist / Math.max(this.reachToward(-n.x, -n.y, -n.z), 0.04);
      const dq = quatFromAxisAngle({ x: ax, y: ay, z: az }, angle);
      this.quaternion = quatNormalize(quatMultiply(dq, this.quaternion));
    } else if (control.dashCharging) {
      // Spin in place along facing forward axis while charging dash!
      const spinAxis = { x: rightX, y: 0, z: rightZ };
      const dq = quatFromAxisAngle(spinAxis, -10.0 * dt);
      this.quaternion = quatNormalize(quatMultiply(dq, this.quaternion));
    }

    // 8. Update world items (knocked-off scatter physics & cooldowns) and check pickup / collision
    this.updateWorldItems(dt);

    // 9. The ball stands on its lumps
    this.standOnShape(dist, dt);

    // 10. Reveal explored fog-of-war cells around katamari
    this.revealAroundKatamari();

    // 11. End mission cleanly when countdown reaches 0
    if (this.elapsedSec >= this.level.timeLimitSec) {
      this.finishMissionNow(true);
    }
  }

  /** Puts the ball on the ground and returns part of a hard landing as a bounce. */
  private land(targetY: number, impactMps: number): void {
    this.position.y = targetY;
    if (impactMps < MIN_BOUNCE_MPS) {
      this.velocity.y = 0;
      this.grounded = true;
      return;
    }
    this.velocity.y = impactMps * bounceRestitution(this.diameterCm);
    this.grounded = false;
    this.pendingEvents.push({
      type: 'bounce',
      position: { ...this.position },
      intensity: Math.min(1, impactMps / 9),
    });
  }

  private sampleGround(x: number, z: number, currentFootY: number): SurfaceQueryResult {
    let bestY = 0;
    let bestNormal: Vec3 = { x: 0, y: 1, z: 0 };
    let bestId = 'floor';
    let onRamp = false;

    for (const s of this.climbSurfaces) {
      if (s.kind === 'pond' && bestId === 'floor' && isInWater(s, x, z)) {
        bestY = roundTopAt(s, x, z);
        bestNormal = groundNormalAt(s, x, z);
        bestId = s.id;
        onRamp = true;
      }
    }
    for (const s of this.climbSurfaces) {
      const [cx, cy, cz] = s.position;
      const [sx, sy, sz] = s.size;
      const halfX = sx * 0.5;
      const halfZ = sz * 0.5;
      if (x < cx - halfX || x > cx + halfX || z < cz - halfZ || z > cz + halfZ) {
        continue;
      }

      if (s.kind === 'rug') {
        const topY = cy + sy * 0.5;
        if (topY > bestY) {
          bestY = topY;
          bestNormal = { x: 0, y: 1, z: 0 };
          bestId = s.id;
          onRamp = false;
        }
      } else if (s.kind === 'ramp' || s.kind === 'hill') {
        const rampY = s.kind === 'ramp' ? rampTopAt(s, x, z) : roundTopAt(s, x, z);
        // A ramp far above the foot is a wall or a bridge, not the ground.
        if (rampY <= currentFootY + this.getMaxStepClimbM(true) + STEP_TOLERANCE_M && rampY > bestY) {
          bestY = rampY;
          bestNormal = groundNormalAt(s, x, z);
          bestId = s.id;
          onRamp = true;
        }
      } else if (s.kind === 'platform' || s.kind === 'launcher') {
        const topY = cy + sy * 0.5;
        const maxClimbHeight = this.getMaxStepClimbM(false);
        if (topY <= currentFootY + maxClimbHeight + STEP_TOLERANCE_M && topY > bestY) {
          bestY = topY;
          bestNormal = { x: 0, y: 1, z: 0 };
          bestId = s.id;
          onRamp = false;
        }
      }
    }

    return { groundY: bestY, normal: bestNormal, surfaceId: bestId, onRamp };
  }

  private resolvePlatformSteps(
    prevX: number,
    prevZ: number,
    nextX: number,
    nextZ: number,
    currentFootY: number,
    onRamp: boolean,
  ): { x: number; z: number } {
    let x = nextX;
    let z = nextZ;
    const r = this.compositeRadiusM;
    const [right, left] = [this.sideReach(1, 0), this.sideReach(-1, 0)];
    const [back, front] = [this.sideReach(0, 1), this.sideReach(0, -1)];
    const maxStep = this.getMaxStepClimbM(onRamp);

    for (const s of this.blockers) {
      const [cx, cy, cz] = s.position;
      const [sx, sy, sz] = s.size;
      const isRamp = s.kind === 'ramp';
      // The side of a ramp is as high as its nearest point, so the ball can still roll on at the lower end.
      const topY = isRamp
        ? rampTopAt(
            s,
            Math.max(cx - sx * 0.5, Math.min(cx + sx * 0.5, x)),
            Math.max(cz - sz * 0.5, Math.min(cz + sz * 0.5, z)),
          ) - STEP_TOLERANCE_M
        : cy + sy * 0.5;
      // If katamari is already high enough or big enough to climb the ledge, allow entry!
      if (s.kind !== 'wall' && topY <= currentFootY + maxStep) continue;
      // The ball fits below a ramp that bridges a gap, and below a wall that hangs, for example the frame of a bed.
      if ((isRamp || s.kind === 'wall') && currentFootY + r * 2 <= cy - sy * 0.5) continue;

      const minX = cx - sx * 0.5 - right;
      const maxX = cx + sx * 0.5 + left;
      const minZ = cz - sz * 0.5 - back;
      const maxZ = cz + sz * 0.5 + front;

      if (x > minX && x < maxX && z > minZ && z < maxZ) {
        // Compute shallowest pushback axis
        const penLeft = x - minX;
        const penRight = maxX - x;
        const penFront = z - minZ;
        const penBack = maxZ - z;
        const minPen = Math.min(penLeft, penRight, penFront, penBack);

        let nx = 0;
        let nz = 0;
        if (minPen === penLeft) {
          x = minX;
          nx = -1;
        } else if (minPen === penRight) {
          x = maxX;
          nx = 1;
        } else if (minPen === penFront) {
          z = minZ;
          nz = -1;
        } else {
          z = maxZ;
          nz = 1;
        }

        const impactSpeed = -(this.velocity.x * nx + this.velocity.z * nz);
        if (impactSpeed > 0) {
          this.handleHardImpact(nx, nz, impactSpeed, 'wood');
        }
        if (isRamp) {
          // Along the ramp the side grows out of the ground, so the ball slides off it without a jump.
          const limit = Math.hypot(nextX - prevX, nextZ - prevZ) + 0.02;
          x = Math.max(nextX - limit, Math.min(nextX + limit, x));
          z = Math.max(nextZ - limit, Math.min(nextZ + limit, z));
        }
        // Keep prevX/prevZ valid if still inside
        if (Math.abs(x - prevX) > 2) x = prevX;
        if (Math.abs(z - prevZ) > 2) z = prevZ;
      }
    }
    return { x, z };
  }

  private resolveRoomBounds(): void {
    const minX = this.level.bounds.minX + this.sideReach(-1, 0);
    const maxX = this.level.bounds.maxX - this.sideReach(1, 0);
    const minZ = this.level.bounds.minZ + this.sideReach(0, -1);
    const maxZ = this.level.bounds.maxZ - this.sideReach(0, 1);

    if (this.position.x < minX) {
      const impact = -this.velocity.x;
      this.position.x = minX;
      this.handleHardImpact(1, 0, impact, 'wood');
    } else if (this.position.x > maxX) {
      const impact = this.velocity.x;
      this.position.x = maxX;
      this.handleHardImpact(-1, 0, impact, 'wood');
    }

    if (this.position.z < minZ) {
      const impact = -this.velocity.z;
      this.position.z = minZ;
      this.handleHardImpact(0, 1, impact, 'wood');
    } else if (this.position.z > maxZ) {
      const impact = this.velocity.z;
      this.position.z = maxZ;
      this.handleHardImpact(0, -1, impact, 'wood');
    }
  }

  private handleHardImpact(nx: number, nz: number, impactSpeed: number, sfxCategory: string): void {
    // Bounce velocity cleanly along contact normal
    const vn = this.velocity.x * nx + this.velocity.z * nz;
    if (vn < 0) {
      const restitution = 0.52;
      this.velocity.x -= (1 + restitution) * vn * nx;
      this.velocity.z -= (1 + restitution) * vn * nz;
    }

    const sizeScale = Math.pow(Math.max(this.diameterCm, 10) / 12, 0.25);
    const bumpThreshold = 0.7 * sizeScale;
    const turboBoostGuard = this.activePowerUps.has('turbo') ? 1.45 : 1.0;
    const knockOffThreshold = 2.85 * sizeScale * turboBoostGuard;

    if (impactSpeed >= bumpThreshold) {
      this.pendingEvents.push({
        type: 'bump',
        position: { ...this.position },
        sfxCategory,
        intensity: Math.min(1, impactSpeed / (knockOffThreshold * 1.3)),
      });
    }

    if (
      impactSpeed >= knockOffThreshold &&
      this.knockOffCooldown <= 0 &&
      this.stuckOrder.length > 0
    ) {
      const count = Math.min(
        this.stuckOrder.length,
        impactSpeed >= knockOffThreshold * 1.45 ? 3 : impactSpeed >= knockOffThreshold * 1.2 ? 2 : 1,
      );
      this.knockOffItems(count, nx, nz);
    }
  }

  private knockOffItems(count: number, nx: number, nz: number): void {
    this.knockOffCooldown = KNOCKOFF_COOLDOWN_SEC;
    let ejected = 0;

    for (let i = 0; i < count; i++) {
      const item = this.stuckOrder.pop();
      if (!item) break;
      item.state = 'world';
      item.pickupCooldownSec = RE_PICKUP_COOLDOWN_SEC;
      this.dropLump(item);

      // Place safely outside composite radius and clamped inside room bounds
      const spreadAngle = (i - (count - 1) * 0.5) * 0.65;
      const dirX = nx * Math.cos(spreadAngle) - nz * Math.sin(spreadAngle);
      const dirZ = nx * Math.sin(spreadAngle) + nz * Math.cos(spreadAngle);
      const spawnDist = this.compositeRadiusM + item.radiusM + 0.14;
      const rawX = this.position.x + dirX * spawnDist;
      const rawZ = this.position.z + dirZ * spawnDist;

      const pad = item.radiusM + 0.15;
      const clampedX = Math.max(
        this.level.bounds.minX + pad,
        Math.min(this.level.bounds.maxX - pad, rawX),
      );
      const clampedZ = Math.max(
        this.level.bounds.minZ + pad,
        Math.min(this.level.bounds.maxZ - pad, rawZ),
      );

      item.position = {
        x: clampedX,
        y: Math.max(this.position.y + 0.08, item.radiusM),
        z: clampedZ,
      };
      item.velocity = {
        x: dirX * (1.8 + i * 0.35),
        y: 2.8 + i * 0.3,
        z: dirZ * (1.8 + i * 0.35),
      };

      // Reduce volume (strictly floored at initial volume to avoid NaN/underflow)
      this.volumeCm3 = Math.max(this.initialVolumeCm3, this.volumeCm3 - item.volumeContribCm3);
      item.volumeContribCm3 = 0;
      this.points = Math.max(0, this.points - item.def.points);
      ejected += 1;
    }

    if (ejected > 0) {
      this.diameterCm = diameterFromVolumeCm3(this.volumeCm3);
      this.coreRadiusM = (this.diameterCm * 0.5) / 100;
      this.resizeShape();
      // Keep live goalReached honest if knock-off dropped size below target
      this.goalReached = this.diameterCm >= this.level.targetDiameterCm;
      this.knockOffCount += ejected;
      this.pendingEvents.push({
        type: 'knockoff',
        position: { ...this.position },
        count: ejected,
        intensity: Math.min(1, ejected / 3),
      });
    }
  }

  private updateWorldItems(dt: number): void {
    const magnet = this.activePowerUps.get('magnet');
    const magnetRadius = magnet ? Math.max(2.5, this.compositeRadiusM * 5.2) : 0;
    const ballSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const magnetPullSpeed = magnet ? Math.max(4.5, ballSpeed + 2.5) * magnet.strength : 0;
    const magnetBlend = 1 - Math.exp(-8 * dt);

    for (const item of this.items) {
      if (item.state !== 'world') continue;

      if (item.pickupCooldownSec > 0) {
        item.pickupCooldownSec = Math.max(0, item.pickupCooldownSec - dt);
      }

      if (item.motion) {
        const pose = pathPoseAt(item.motion, this.elapsedSec);
        item.position.x = item.motionOrigin.x + pose.offset.x;
        item.position.y = item.motionOrigin.y + pose.offset.y;
        item.position.z = item.motionOrigin.z + pose.offset.z;
        item.rotationY = pose.yaw;
      } else if (item.carrierId !== null) {
        const carrier = this.carriers.find((c) => c.surface.id === item.carrierId);
        if (carrier) {
          item.position.x += carrier.delta.x;
          item.position.y += carrier.delta.y;
          item.position.z += carrier.delta.z;
        }
      }

      // Magnet power-up: damped velocity attraction on eligible nearby collectibles (no orbiting!)
      if (magnet && !item.def.powerUp && item.pickupCooldownSec <= 0) {
        const effRatio = this.getEffectivePickupRatio(item);
        if (item.sizeCm <= this.diameterCm * effRatio) {
          const mdx = this.position.x - item.position.x;
          const mdy = this.position.y - item.position.y;
          const mdz = this.position.z - item.position.z;
          const horizDist = Math.hypot(mdx, mdz);
          if (
            horizDist > 1e-4 &&
            horizDist <= magnetRadius &&
            Math.abs(mdy) <= Math.max(0.85, this.compositeRadiusM * 2.5)
          ) {
            item.motion = null;
            const targetVx = (mdx / horizDist) * magnetPullSpeed;
            const targetVz = (mdz / horizDist) * magnetPullSpeed;
            item.velocity.x += (targetVx - item.velocity.x) * magnetBlend;
            item.velocity.z += (targetVz - item.velocity.z) * magnetBlend;
          }
        }
      }

      // Scatter or magnet motion
      if (
        Math.abs(item.velocity.x) > 1e-4 ||
        Math.abs(item.velocity.y) > 1e-4 ||
        Math.abs(item.velocity.z) > 1e-4
      ) {
        item.velocity.y -= GRAVITY_MPS2 * dt;
        item.position.x += item.velocity.x * dt;
        item.position.y += item.velocity.y * dt;
        item.position.z += item.velocity.z * dt;

        // Clamp inside room bounds
        const pad = item.radiusM + 0.08;
        item.position.x = Math.max(
          this.level.bounds.minX + pad,
          Math.min(this.level.bounds.maxX - pad, item.position.x),
        );
        item.position.z = Math.max(
          this.level.bounds.minZ + pad,
          Math.min(this.level.bounds.maxZ - pad, item.position.z),
        );

        const g = this.sampleGround(item.position.x, item.position.z, item.position.y - item.radiusM);
        const floorY = g.groundY + item.radiusM;
        item.carrierId = null;
        if (item.position.y <= floorY) {
          if (this.carriers.some((c) => c.surface.id === g.surfaceId)) item.carrierId = g.surfaceId;
          item.position.y = floorY;
          item.velocity.y = 0;
          item.velocity.x *= Math.exp(-6 * dt);
          item.velocity.z *= Math.exp(-6 * dt);
          if (Math.hypot(item.velocity.x, item.velocity.z) < 0.05) {
            item.velocity.x = 0;
            item.velocity.z = 0;
          }
        }
      }

      if (item.alive) this.runFromBall(item, dt);

      // The farthest corner of a box is at most 1.74 times half of its longest side away.
      const near = Math.max(this.compositeRadiusM, this.shape.maxReachM) + item.radiusM * 1.74;
      if (Math.abs(this.position.x - item.position.x) > near || Math.abs(this.position.z - item.position.z) > near) continue;

      // Check contact with katamari: `out` points from the item to the ball, `away` is the space between its centre and the item.
      let out: Vec3;
      let away: number;
      if (item.half) {
        const center = { x: item.position.x, y: item.position.y - item.radiusM + item.half.y, z: item.position.z };
        const box = boxToPoint(center, item.half, item.rotationY, this.position);
        out = box;
        away = box.dist;
      } else {
        out = {
          x: this.position.x - item.position.x,
          y: this.position.y - item.position.y,
          z: this.position.z - item.position.z,
        };
        away = Math.hypot(out.x, out.y, out.z) - item.radiusM * 0.92;
      }
      if (away >= Math.max(this.compositeRadiusM, this.shape.maxReachM)) continue;
      // A lumpy ball picks up on every side as if its lumps were there, and further where a lump really is.
      const reach = this.reachToward(-out.x, -out.y, -out.z);
      if (away >= Math.max(this.compositeRadiusM, reach)) continue;

      // A lump reaches further than the ball gets to a wall, but never through it.
      if (away >= this.softSide(reach) && this.isWallBetween(out)) continue;

      // Power-ups are always collectible on touch and transition to 'consumed'
      if (item.def.powerUp) {
        this.consumePowerUp(item);
        continue;
      }

      const pickupRatio = this.getEffectivePickupRatio(item);
      const canPickUp =
        item.pickupCooldownSec <= 0 && item.sizeCm <= this.diameterCm * pickupRatio;

      if (canPickUp) {
        this.attachItem(item);
      } else if (item.pickupCooldownSec <= 0 && away < this.softSide(reach)) {
        const gap = away - this.softSide(reach);
        // Too big to pick up: push katamari back and evaluate hard-impact knock-off!
        const horizDist = Math.hypot(out.x, out.z);
        const nx = horizDist > 1e-5 ? out.x / horizDist : 0;
        const nz = horizDist > 1e-5 ? out.z / horizDist : 1;
        this.position.x -= nx * gap;
        this.position.z -= nz * gap;
        const impactSpeed = -(this.velocity.x * nx + this.velocity.z * nz);
        if (impactSpeed > 0) {
          this.handleHardImpact(
            nx,
            nz,
            impactSpeed,
            item.def.sounds.sfxCategory ?? 'wood',
          );
        }
      }
    }
  }

  /** Moves a person or animal away from a ball that is large enough to pick it up. */
  private runFromBall(item: WorldItemState, dt: number): void {
    const dx = item.position.x - this.position.x;
    const dz = item.position.z - this.position.z;
    const free = Math.hypot(dx, dz) - this.compositeRadiusM;
    const catchable = item.pickupCooldownSec <= 0 && item.sizeCm <= this.diameterCm * this.getEffectivePickupRatio(item);
    if (!catchable || free > (item.fleeing ? FLEE_STOP_M : FLEE_START_M) || item.carrierId !== null) {
      item.fleeing = false;
      return;
    }
    if (item.motion?.style === 'fly') return;
    item.fleeing = true;
    item.motion = null;
    const away = Math.atan2(dx, dz);
    const rest = item.position.y - item.radiusM;
    // Straight away first; along the obstacle when something stands in the way.
    for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
      const a = away + turn;
      const x = item.position.x + Math.sin(a) * FLEE_SPEED_MPS * dt;
      const z = item.position.z + Math.cos(a) * FLEE_SPEED_MPS * dt;
      // The step itself and the way ahead, close enough together for a thin fence.
      const blocked = [FLEE_SPEED_MPS * dt, 0.15, 0.28, 0.4].some(
        (d) => !this.isFree(item.position.x + Math.sin(a) * d, item.position.z + Math.cos(a) * d, rest),
      );
      const { y, surface } = surfaceTopAt(this.climbSurfaces, x, z);
      if (Math.abs(y - rest) > 0.06 || surface?.motion || surface?.kind === 'pond' || blocked) continue;
      item.position = { x, y: y + item.radiusM, z };
      item.rotationY = a;
      return;
    }
  }

  /** Whether a person who stands at this height can be here: inside the level and not in a wall or a high block. */
  private isFree(x: number, z: number, footY: number): boolean {
    const { minX, maxX, minZ, maxZ } = this.level.bounds;
    if (x < minX + 0.3 || x > maxX - 0.3 || z < minZ + 0.3 || z > maxZ - 0.3) return false;
    return !this.blockers.some((s) => {
      const [cx, cy, cz] = s.position;
      const [sx, sy, sz] = s.size;
      return (
        Math.abs(x - cx) < sx / 2 && Math.abs(z - cz) < sz / 2 && cy + sy / 2 > footY + 0.3 && cy - sy / 2 < footY + 1 &&
        !(s.kind === 'ramp' && rampTopAt(s, x, z) < footY + 0.3)
      );
    });
  }

  private consumePowerUp(item: WorldItemState): void {
    const pDef = item.def.powerUp;
    if (!pDef) return;
    item.state = 'consumed';
    item.velocity = { x: 0, y: 0, z: 0 };
    const existing = this.activePowerUps.get(pDef.kind);
    const nextRemaining = existing ? Math.max(existing.remainingSec, pDef.durationSec) : pDef.durationSec;
    this.activePowerUps.set(pDef.kind, {
      kind: pDef.kind,
      remainingSec: nextRemaining,
      durationSec: pDef.durationSec,
      strength: pDef.strength ?? (pDef.kind === 'size-surge' ? 1.3 : 1),
    });
    this.powerUpsUsed += 1;
    this.points += item.def.points;
    this.lastCollectedName = item.def.name;
    this.lastCollectedSizeCm = item.sizeCm;
    this.lastCollectedPoints = item.def.points;

    this.pendingEvents.push({
      type: 'powerUpStart',
      position: { ...item.position },
      instanceId: item.instanceId,
      objectId: item.objectId,
      objectName: item.def.name,
      sizeCm: item.sizeCm,
      points: item.def.points,
      powerUpKind: pDef.kind,
    });
  }

  private attachItem(item: WorldItemState): void {
    item.state = 'stuck';
    // Once caught, an item never returns to its path, also after a knock-off.
    item.motion = null;
    item.carrierId = null;
    item.velocity = { x: 0, y: 0, z: 0 };

    // Transform contact offset into katamari local space and embed nicely onto shell
    const worldOffset = {
      x: item.position.x - this.position.x,
      y: item.position.y - (item.half ? item.radiusM - item.half.y : 0) - this.position.y - this.lumpyLiftM,
      z: item.position.z - this.position.z,
    };
    item.fleeing = false;
    const invBallQ = quatInverse(this.quaternion);
    const itemWorldQ = quatFromYaw(item.rotationY);
    item.localQuat = quatNormalize(quatMultiply(invBallQ, itemWorldQ));
    const r = item.radiusM;
    item.lump = this.shape.add(
      rotateVecByQuat(worldOffset, invBallQ), item.localQuat, item.half ?? { x: r, y: r, z: r }, item.half === null || item.def.model.collider === 'sphere', this.coreRadiusM,
    );

    // Cubic snowball volume growth
    const volumeFactor = item.def.volumeFactor ?? DEFAULT_VOLUME_FACTOR;
    const contrib = sphereVolumeCm3(item.sizeCm) * volumeFactor * (this.level.growth ?? 1);
    item.volumeContribCm3 = contrib;
    this.volumeCm3 += contrib;
    this.diameterCm = diameterFromVolumeCm3(this.volumeCm3);
    this.coreRadiusM = (this.diameterCm * 0.5) / 100;

    this.stuckOrder.push(item);
    this.resizeShape();
    this.points += item.def.points;
    this.lastCollectedName = item.def.name;
    this.lastCollectedSizeCm = item.sizeCm;
    this.lastCollectedPoints = item.def.points;

    this.pendingEvents.push({
      type: 'pickup',
      position: { ...item.position },
      instanceId: item.instanceId,
      objectId: item.objectId,
      objectName: item.def.name,
      sizeCm: item.sizeCm,
      points: item.def.points,
      sfxCategory: item.def.sounds.sfxCategory ?? 'plastic',
    });

    // Easter egg discovery (emitted once per unique objectId per mission, never revoked)
    if (item.def.easterEgg && !this.discoveredEasterEggIds.has(item.objectId)) {
      this.discoveredEasterEggIds.add(item.objectId);
      this.discoveredEasterEggs.push({
        objectId: item.objectId,
        name: item.def.name,
        nod: item.def.easterEgg.nod,
      });
      this.pendingEvents.push({
        type: 'easterEgg',
        position: { ...item.position },
        objectId: item.objectId,
        objectName: item.def.name,
        easterEggNod: item.def.easterEgg.nod,
        points: item.def.points,
      });
    }

    // High-water +10 cm size growth milestones
    if (this.diameterCm >= this.nextMilestoneCm) {
      const hitCm = this.nextMilestoneCm;
      while (this.diameterCm >= this.nextMilestoneCm) {
        this.nextMilestoneCm += 10;
      }
      this.pendingEvents.push({
        type: 'milestone',
        position: { ...this.position },
        milestoneCm: hitCm,
      });
    }

    const meetsTarget = this.diameterCm >= this.level.targetDiameterCm;
    this.goalReached = meetsTarget;
    if (meetsTarget && !this.goalReachedEver) {
      this.goalReachedEver = true;
      this.pendingEvents.push({
        type: 'goalReached',
        position: { ...this.position },
      });
    }
  }

  /** Distance from the centre to the outside of the ball in a world direction of any length. */
  private reachToward(x: number, y: number, z: number): number {
    const length = Math.hypot(x, y, z);
    if (length < 1e-6) return this.coreRadiusM;
    const d = rotateVecByQuat({ x: x / length, y: y / length, z: z / length }, quatInverse(this.quaternion));
    return this.shape.reach(d.x, d.y, d.z);
  }

  /** Whether something that the ball cannot climb stands between its centre and the point that lies `out` before it. */
  private isWallBetween(out: Vec3): boolean {
    const { x, y, z } = this.position;
    const climb = y - this.coreRadiusM + this.getMaxStepClimbM(false);
    return this.blockers.some((s) => {
      const [cx, cy, cz] = s.position;
      const [sx, sy, sz] = s.size;
      if (s.kind === 'ramp' || (s.kind !== 'wall' && cy + sy / 2 <= climb) || cy - sy / 2 >= y + this.coreRadiusM) return false;
      // The part of the way from the ball (0) to the item (1) that lies inside the block.
      let from = 0;
      let to = 1;
      for (const [start, way, middle, half] of [[x, -out.x, cx, sx / 2], [z, -out.z, cz, sz / 2]] as const) {
        if (Math.abs(way) < 1e-9) {
          if (Math.abs(start - middle) >= half) return false;
          continue;
        }
        const a = (middle - half - start) / way;
        const b = (middle + half - start) / way;
        from = Math.max(from, Math.min(a, b));
        to = Math.min(to, Math.max(a, b));
      }
      return from < to;
    });
  }

  /** Walls and large items press a lump in a little, so that a lumpy ball still fits through a gate. */
  private softSide(reach: number): number {
    return this.coreRadiusM + (reach - this.coreRadiusM) * LUMPS.sides;
  }

  private sideReach(x: number, z: number): number {
    return this.softSide(this.reachToward(x, 0, z));
  }

  private dropLump(item: WorldItemState): void {
    if (item.lump) this.shape.remove(item.lump);
    item.lump = null;
  }

  /** The core has a new size or an item left: the items on the ball move with its surface. */
  private resizeShape(): void {
    this.shape.setCore(this.coreRadiusM);
    for (const item of this.stuckOrder) {
      const { dir, distM } = item.lump!;
      item.localPos = { x: dir.x * distM, y: dir.y * distM, z: dir.z * distM };
    }
  }

  /** A lump works like a small hill: the ball loses speed on the way up and gains it on the way down, also to the side. */
  private pullOffLump(drive: number, given: number, driven: boolean, dt: number): void {
    if (!this.grounded) return;
    const n = this.groundNormal;
    const [cos, sin] = [Math.cos(LUMPS.slopeSpan), Math.sin(LUMPS.slopeSpan)];
    const [px, pz] = [-n.x * cos, -n.z * cos];
    const down = -n.y * cos;
    const span = 2 * LUMPS.slopeSpan * this.coreRadiusM;
    let slopeX = (this.reachToward(px + sin, down, pz) - this.reachToward(px - sin, down, pz)) / span;
    let slopeZ = (this.reachToward(px, down, pz + sin) - this.reachToward(px, down, pz - sin)) / span;
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    if (speed > 0.05) {
      // Across the way of the ball the pull is weaker, so that a lump on one side bends the way and does not take over the steering.
      const [sideX, sideZ] = [-this.velocity.z / speed, this.velocity.x / speed];
      const across = (slopeX * sideX + slopeZ * sideZ) * (1 - LUMPS.veer);
      slopeX -= across * sideX;
      slopeZ -= across * sideZ;
    }
    const slope = Math.hypot(slopeX, slopeZ);
    if (slope < 1e-6 || (!driven && slope < LUMPS.restSlope)) return;
    const pull = (Math.min(given * LUMPS.pullLimit, drive * LUMPS.pull * slope) / slope) * dt;
    this.velocity.x -= slopeX * pull;
    this.velocity.z -= slopeZ * pull;
  }

  /** Sets the height of the centre from the lump under the ball. Behind a lump the ball falls, so a fast ball hops. */
  private standOnShape(rolledM: number, dt: number): void {
    const core = this.coreRadiusM;
    const target = core + (this.shape.maxReachM - core) * LUMPS.body;
    this.compositeRadiusM += (target - this.compositeRadiusM) * 0.25;
    const n = this.groundNormal;
    const real = this.reachToward(-n.x, -n.y, -n.z) - core;
    this.meanLumpM += (real - this.meanLumpM) * Math.min(1, 5 * dt);
    const blur = rolledM / dt / core / LUMPS.blurRate;
    const lump = this.meanLumpM + (real - this.meanLumpM) / (1 + blur ** 4);
    if (!this.grounded) {
      // In the air the ball slowly takes the height at which it will land.
      this.liftMps = 0;
      this.lumpyLiftM += Math.max(-LUMPS.rise * core, Math.min(LUMPS.rise * core, lump - this.lumpyLiftM));
      return;
    }
    if (lump >= this.lumpyLiftM) {
      // Rolling lifts the ball by no more than its way; a new item under it lifts it over some steps.
      const rise = Math.min(lump - this.lumpyLiftM, rolledM + core * LUMPS.rise);
      this.lumpyLiftM += rise;
      this.liftMps = Math.min(rise / dt, Math.sqrt(2 * GRAVITY_MPS2 * LUMPS.fall * LUMPS.hop * core));
      return;
    }
    this.liftMps -= GRAVITY_MPS2 * LUMPS.fall * dt;
    const next = this.lumpyLiftM + this.liftMps * dt;
    if (next <= lump) this.liftMps = Math.min(0, (lump - this.lumpyLiftM) / dt);
    this.lumpyLiftM = Math.max(next, lump);
  }

  drainEvents(): SimulationEvent[] {
    if (this.pendingEvents.length === 0) return [];
    const out = this.pendingEvents;
    this.pendingEvents = [];
    return out;
  }

  getStuckItems(): readonly WorldItemState[] {
    return this.stuckOrder;
  }

  getSnapshot(): KatamariSnapshot {
    const flipActive = this.flipTimer > 0;
    const flipProgress = flipActive ? 1 - this.flipTimer / FLIP_DURATION_SEC : 0;
    const exp = this.exploration.getStats();
    return {
      levelId: this.level.id,
      levelName: this.level.name,
      startDiameterCm: this.level.startDiameterCm,
      position: { ...this.position },
      velocity: { ...this.velocity },
      quaternion: { ...this.quaternion },
      facingYaw: this.facingYaw,
      diameterCm: this.diameterCm,
      coreRadiusM: this.coreRadiusM,
      compositeRadiusM: this.compositeRadiusM,
      lumpyLiftM: this.lumpyLiftM,
      grounded: this.grounded,
      speedMps: Math.hypot(this.velocity.x, this.velocity.z),
      dashCharge: this.dashCharge,
      dashActive: this.dashTimer > 0,
      dashTimeLeft: this.dashTimer,
      flipActive,
      flipProgress,
      collectedCount: this.stuckOrder.length,
      totalItems: this.collectibleTotal,
      points: this.points,
      targetDiameterCm: this.level.targetDiameterCm,
      goalReached: this.goalReached,
      goalReachedEver: this.goalReachedEver,
      missionEnded: this.missionEnded,
      elapsedSec: this.elapsedSec,
      timeRemainingSec: Math.max(0, this.level.timeLimitSec - this.elapsedSec),
      activeControlSource: this.activeControlSource,
      lastCollectedName: this.lastCollectedName,
      lastCollectedSizeCm: this.lastCollectedSizeCm,
      lastCollectedPoints: this.lastCollectedPoints,
      knockOffCount: this.knockOffCount,
      activePowerUps: Array.from(this.activePowerUps.values()).map((p) => ({ ...p })),
      powerUpsUsed: this.powerUpsUsed,
      easterEggsFoundCount: this.discoveredEasterEggs.length,
      exploredCount: exp.exploredCount,
      exploredTotal: exp.totalCells,
      exploredRatio: exp.exploredRatio,
      exploredVersion: exp.version,
    };
  }
}
