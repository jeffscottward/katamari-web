import type { ControlFrame } from '@katamari/controls';
import type { KatamariLevelDef, KatamariObjectDef, LevelSurfaceDef } from '@katamari/schema';
import type { ContentRegistry } from '../content/registry.js';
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
const DEFAULT_PICKUP_RATIO = 0.78;
const DEFAULT_VOLUME_FACTOR = 0.72;
const KNOCKOFF_COOLDOWN_SEC = 0.45;
const RE_PICKUP_COOLDOWN_SEC = 1.5;
const FLIP_DURATION_SEC = 0.28;

export interface WorldItemState {
  instanceId: string;
  objectId: string;
  def: KatamariObjectDef;
  position: Vec3;
  velocity: Vec3;
  rotationY: number;
  scaleMultiplier: number;
  sizeCm: number;
  radiusM: number;
  state: 'world' | 'stuck';
  /** Cooldown after knock-off before item can stick again */
  pickupCooldownSec: number;
  /** Local attachment data when stuck to katamari */
  localPos: Vec3;
  localQuat: Quat;
  /** Volume contributed when attached (cm^3) */
  volumeContribCm3: number;
}

export interface SimulationEvent {
  type: 'pickup' | 'bump' | 'knockoff' | 'dash' | 'flip' | 'goalReached';
  position: Vec3;
  objectId?: string;
  objectName?: string;
  sizeCm?: number;
  points?: number;
  sfxCategory?: string;
  intensity?: number;
  count?: number;
}

export interface KatamariSnapshot {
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
  /** Vertical lumpy rolling wobble offset (meters) */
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
  goalReached: boolean;
  elapsedSec: number;
  timeRemainingSec: number;
  activeControlSource: string;
  lastCollectedName: string | null;
  lastCollectedSizeCm: number | null;
  lastCollectedPoints: number | null;
  knockOffCount: number;
}

interface SurfaceQueryResult {
  groundY: number;
  normal: Vec3;
  surfaceId: string;
  onRamp: boolean;
}

function sphereVolumeCm3(diameterCm: number): number {
  const r = diameterCm * 0.5;
  return (4 / 3) * Math.PI * r * r * r;
}

function diameterFromVolumeCm3(volumeCm3: number): number {
  const safeVol = Math.max(volumeCm3, 1);
  return 2 * Math.cbrt((3 * safeVol) / (4 * Math.PI));
}

export class KatamariSimulation {
  readonly level: KatamariLevelDef;
  private readonly registry: ContentRegistry;
  readonly items: WorldItemState[] = [];
  private readonly stuckOrder: WorldItemState[] = [];
  private readonly climbSurfaces: LevelSurfaceDef[] = [];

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
  grounded = true;

  // Dash & 180 flip state
  private dashCharge = 0;
  private dashTimer = 0;
  private dashStrength = 0;
  private flipTimer = 0;
  private flipStartYaw = 0;
  private flipTargetYaw = 0;
  private knockOffCooldown = 0;

  // Progress & stats
  points = 0;
  goalReached = false;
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
    for (const s of level.surfaces) {
      if (s.kind === 'platform' || s.kind === 'ramp' || s.kind === 'rug') {
        this.climbSurfaces.push(s);
      }
    }
    this.reset();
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
    this.lumpyLiftM = 0;

    const [sx, sy, sz] = this.level.playerSpawn.position;
    this.position = { x: sx, y: sy + this.coreRadiusM, z: sz };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.quaternion = quatIdentity();
    this.facingYaw = this.level.playerSpawn.yaw;
    this.grounded = true;

    this.dashCharge = 0;
    this.dashTimer = 0;
    this.dashStrength = 0;
    this.flipTimer = 0;
    this.knockOffCooldown = 0;

    this.points = 0;
    this.goalReached = false;
    this.elapsedSec = 0;
    this.activeControlSource = 'none';
    this.lastCollectedName = null;
    this.lastCollectedSizeCm = null;
    this.lastCollectedPoints = null;
    this.knockOffCount = 0;
    this.accumulator = 0;
    this.latchedFlip180 = false;
    this.latchedDashBurst = false;
    this.latchedDashStrength = 0;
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
      this.items.push({
        instanceId: p.instanceId ?? `item_${i}`,
        objectId: p.objectId,
        def,
        position: { x: px, y: py + radiusM, z: pz },
        velocity: { x: 0, y: 0, z: 0 },
        rotationY: p.rotationY ?? 0,
        scaleMultiplier: scaleMult,
        sizeCm,
        radiusM,
        state: 'world',
        pickupCooldownSec: 0,
        localPos: { x: 0, y: 0, z: 0 },
        localQuat: quatIdentity(),
        volumeContribCm3: 0,
      });
    }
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
    this.elapsedSec += dt;
    if (control.activeSource !== 'none') {
      this.activeControlSource = control.activeSource;
    }
    this.dashCharge = control.dashCharge;
    if (this.knockOffCooldown > 0) {
      this.knockOffCooldown = Math.max(0, this.knockOffCooldown - dt);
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

    const chargeBrake = control.dashCharging && !dashActive ? 0.35 : 1.0;
    const speedMult = dashActive ? 1.55 + 0.55 * this.dashStrength : chargeBrake;
    const accelMult = dashActive ? 2.5 : chargeBrake;

    const maxSpeed = baseMaxSpeed * speedMult;
    const accel = baseAccel * accelMult;

    this.velocity.x += (fwdX * throttle + rightX * control.strafe * 0.72) * accel * dt;
    this.velocity.z += (fwdZ * throttle + rightZ * control.strafe * 0.72) * accel * dt;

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

    // 4. Integrate position + check climbable surfaces / solid platform edges / ramps
    const prevX = this.position.x;
    const prevZ = this.position.z;
    const prevGround = this.sampleGround(prevX, prevZ, this.position.y - this.coreRadiusM);

    let nextX = prevX + this.velocity.x * dt;
    let nextZ = prevZ + this.velocity.z * dt;

    // Check platform vertical step-wall blocking before finalizing XZ
    const stepResult = this.resolvePlatformSteps(prevX, prevZ, nextX, nextZ, prevGround.groundY, prevGround.onRamp);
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

    if (this.position.y <= targetY + 0.015 && this.velocity.y <= 0.15) {
      // Smooth climb interpolation onto steps/ramps
      if (targetY > this.position.y) {
        const climbDelta = targetY - this.position.y;
        this.position.y += Math.min(climbDelta, Math.max(2.6 * dt, climbDelta * 0.45));
      } else {
        this.position.y = targetY;
      }
      this.velocity.y = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
      this.velocity.y -= GRAVITY_MPS2 * dt;
      this.position.y += this.velocity.y * dt;
      if (this.position.y <= targetY) {
        this.position.y = targetY;
        this.velocity.y = 0;
        this.grounded = true;
      }
    }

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
      const effRadius = Math.max(this.compositeRadiusM, 0.04);
      const angle = dist / effRadius;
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

    // 9. Recompute lumpy composite shape radius & vertical rolling wobble
    this.updateCompositeShape();
  }

  private sampleGround(x: number, z: number, currentFootY: number): SurfaceQueryResult {
    let bestY = 0;
    let bestNormal: Vec3 = { x: 0, y: 1, z: 0 };
    let bestId = 'floor';
    let onRamp = false;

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
      } else if (s.kind === 'ramp') {
        const baseY = cy - sy * 0.5;
        const height = sy;
        let t = 0;
        let nx = 0;
        let nz = 0;
        switch (s.rampDirection) {
          case '+x': {
            t = (x - (cx - halfX)) / sx;
            const slope = height / sx;
            nx = -slope;
            break;
          }
          case '-x': {
            t = (cx + halfX - x) / sx;
            const slope = height / sx;
            nx = slope;
            break;
          }
          case '+z': {
            t = (z - (cz - halfZ)) / sz;
            const slope = height / sz;
            nz = -slope;
            break;
          }
          case '-z': {
            t = (cz + halfZ - z) / sz;
            const slope = height / sz;
            nz = slope;
            break;
          }
          default:
            break;
        }
        const clampedT = Math.max(0, Math.min(1, t));
        const rampY = baseY + clampedT * height;
        if (rampY > bestY) {
          const nLen = Math.hypot(nx, 1, nz);
          bestY = rampY;
          bestNormal = { x: nx / nLen, y: 1 / nLen, z: nz / nLen };
          bestId = s.id;
          onRamp = true;
        }
      } else if (s.kind === 'platform') {
        const topY = cy + sy * 0.5;
        const maxClimbHeight = Math.max(this.compositeRadiusM * 0.92, 0.08);
        if (topY <= currentFootY + maxClimbHeight + 0.05 && topY > bestY) {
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
    const maxStep = onRamp ? Math.max(r * 1.4, 0.22) : Math.max(r * 0.92, 0.08);

    for (const s of this.climbSurfaces) {
      if (s.kind !== 'platform') continue;
      const [cx, cy, cz] = s.position;
      const [sx, sy, sz] = s.size;
      const topY = cy + sy * 0.5;
      // If katamari is already high enough or big enough to climb the ledge, allow entry!
      if (topY <= currentFootY + maxStep) continue;

      const minX = cx - sx * 0.5 - r;
      const maxX = cx + sx * 0.5 + r;
      const minZ = cz - sz * 0.5 - r;
      const maxZ = cz + sz * 0.5 + r;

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
        // Keep prevX/prevZ valid if still inside
        if (Math.abs(x - prevX) > 2) x = prevX;
        if (Math.abs(z - prevZ) > 2) z = prevZ;
      }
    }
    return { x, z };
  }

  private resolveRoomBounds(): void {
    const r = this.compositeRadiusM;
    const minX = this.level.bounds.minX + r;
    const maxX = this.level.bounds.maxX - r;
    const minZ = this.level.bounds.minZ + r;
    const maxZ = this.level.bounds.maxZ - r;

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
    const knockOffThreshold = 2.85 * sizeScale;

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
    for (const item of this.items) {
      if (item.state !== 'world') continue;

      if (item.pickupCooldownSec > 0) {
        item.pickupCooldownSec = Math.max(0, item.pickupCooldownSec - dt);
      }

      // Scatter motion for recently knocked-off items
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
        if (item.position.y <= floorY) {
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

      // Check contact with katamari
      const dx = item.position.x - this.position.x;
      const dy = item.position.y - this.position.y;
      const dz = item.position.z - this.position.z;
      const dist = Math.hypot(dx, dy, dz);
      const contactDist = this.compositeRadiusM + item.radiusM * 0.92;

      if (dist >= contactDist) continue;

      const pickupRatio = item.def.pickupRatioOverride ?? DEFAULT_PICKUP_RATIO;
      const canPickUp =
        item.pickupCooldownSec <= 0 && item.sizeCm <= this.diameterCm * pickupRatio;

      if (canPickUp) {
        this.attachItem(item);
      } else if (item.pickupCooldownSec <= 0) {
        // Too big to pick up: push katamari back and evaluate hard-impact knock-off!
        const horizDist = Math.hypot(dx, dz);
        const nx = horizDist > 1e-5 ? -dx / horizDist : 0;
        const nz = horizDist > 1e-5 ? -dz / horizDist : 1;
        const overlap = contactDist - dist;
        this.position.x += nx * overlap;
        this.position.z += nz * overlap;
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

  private attachItem(item: WorldItemState): void {
    item.state = 'stuck';
    item.velocity = { x: 0, y: 0, z: 0 };

    // Transform contact offset into katamari local space and embed nicely onto shell
    const worldOffset = {
      x: item.position.x - this.position.x,
      y: item.position.y - this.position.y,
      z: item.position.z - this.position.z,
    };
    const invBallQ = quatInverse(this.quaternion);
    const rawLocal = rotateVecByQuat(worldOffset, invBallQ);
    const rawLen = Math.hypot(rawLocal.x, rawLocal.y, rawLocal.z);
    const targetDist = Math.max(0.01, this.coreRadiusM * 0.86 + item.radiusM * 0.18);

    if (rawLen > 1e-5) {
      const s = targetDist / rawLen;
      item.localPos = { x: rawLocal.x * s, y: rawLocal.y * s, z: rawLocal.z * s };
    } else {
      item.localPos = { x: 0, y: targetDist, z: 0 };
    }

    const itemWorldQ = quatFromYaw(item.rotationY);
    item.localQuat = quatNormalize(quatMultiply(invBallQ, itemWorldQ));

    // Cubic snowball volume growth
    const volumeFactor = item.def.volumeFactor ?? DEFAULT_VOLUME_FACTOR;
    const contrib = sphereVolumeCm3(item.sizeCm) * volumeFactor;
    item.volumeContribCm3 = contrib;
    this.volumeCm3 += contrib;
    this.diameterCm = diameterFromVolumeCm3(this.volumeCm3);
    this.coreRadiusM = (this.diameterCm * 0.5) / 100;

    this.stuckOrder.push(item);
    this.points += item.def.points;
    this.lastCollectedName = item.def.name;
    this.lastCollectedSizeCm = item.sizeCm;
    this.lastCollectedPoints = item.def.points;

    this.pendingEvents.push({
      type: 'pickup',
      position: { ...item.position },
      objectId: item.objectId,
      objectName: item.def.name,
      sizeCm: item.sizeCm,
      points: item.def.points,
      sfxCategory: item.def.sounds.sfxCategory ?? 'plastic',
    });

    if (!this.goalReached && this.diameterCm >= this.level.targetDiameterCm) {
      this.goalReached = true;
      this.pendingEvents.push({
        type: 'goalReached',
        position: { ...this.position },
      });
    }
  }

  /**
   * Computes lumpy composite radius and rolling wobble lift from stuck objects.
   * Large stuck protrusions rotating beneath the ball create authentic bumpy rolling!
   */
  private updateCompositeShape(): void {
    let maxProtrusion = this.coreRadiusM;
    let bottomLump = 0;

    // Evaluate up to the 24 largest/most recent protrusions for crisp performance
    const startIdx = Math.max(0, this.stuckOrder.length - 24);
    for (let i = startIdx; i < this.stuckOrder.length; i++) {
      const item = this.stuckOrder[i]!;
      const worldOff = rotateVecByQuat(item.localPos, this.quaternion);
      const radialReach = Math.hypot(worldOff.x, worldOff.y, worldOff.z) + item.radiusM * 0.45;
      if (radialReach > maxProtrusion) {
        maxProtrusion = radialReach;
      }
      // If protrusion is currently rotated near the bottom (-Y), compute subtle vertical lump lift
      if (worldOff.y < 0) {
        const bottomExtent = -worldOff.y + item.radiusM * 0.55 - this.coreRadiusM;
        if (bottomExtent > bottomLump) {
          bottomLump = bottomExtent;
        }
      }
    }

    // Blend smoothly so composite radius reflects lumpy stuck items without explosive jumps
    const targetComposite = Math.min(this.coreRadiusM * 1.32, Math.max(this.coreRadiusM, maxProtrusion));
    this.compositeRadiusM = this.compositeRadiusM + (targetComposite - this.compositeRadiusM) * 0.25;
    const clampedLift = Math.min(this.coreRadiusM * 0.22, Math.max(0, bottomLump));
    this.lumpyLiftM = this.lumpyLiftM + (clampedLift - this.lumpyLiftM) * 0.3;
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
    return {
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
      totalItems: this.items.length,
      points: this.points,
      targetDiameterCm: this.level.targetDiameterCm,
      goalReached: this.goalReached,
      elapsedSec: this.elapsedSec,
      timeRemainingSec: Math.max(0, this.level.timeLimitSec - this.elapsedSec),
      activeControlSource: this.activeControlSource,
      lastCollectedName: this.lastCollectedName,
      lastCollectedSizeCm: this.lastCollectedSizeCm,
      lastCollectedPoints: this.lastCollectedPoints,
      knockOffCount: this.knockOffCount,
    };
  }
}
