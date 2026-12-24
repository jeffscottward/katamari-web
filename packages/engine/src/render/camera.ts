import * as THREE from 'three';
import type { LevelBoundsDef, LevelSurfaceDef } from '@jeffscottward/katamari-schema';
import type { KatamariSnapshot } from '../sim/simulation.js';

export interface PhotoView {
  from: [number, number, number];
  to: [number, number, number];
  fov?: number;
}

/**
 * Classic Katamari third-person camera:
 * - Tracks smoothly behind the pusher using frame-rate-independent lerp
 * - Pulls back & lifts dynamically as katamari diameter grows
 * - Adds snappy FOV kick during Spin Charge Dash and impact shake on bumps/knock-offs
 */
export class KatamariCameraController {
  readonly camera: THREE.PerspectiveCamera;
  private readonly currentPos = new THREE.Vector3();
  private readonly currentLookAt = new THREE.Vector3();
  private currentYaw = 0;
  private currentFov = 54;
  private shakeIntensity = 0;
  private initialized = false;
  /** A fixed camera for pictures. Null while the camera follows the ball. */
  photo: PhotoView | null = null;

  /** Buildings that can stand between the camera and the ball. */
  private blockers: LevelSurfaceDef[] = [];
  /** Share of the normal distance that is free; it closes at once and opens slowly. */
  private free = 1;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(54, aspect, 0.04, 140);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = Math.max(width, 1) / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  setBlockers(surfaces: readonly LevelSurfaceDef[]): void {
    this.blockers = surfaces.filter((s) => s.kind === 'wall' && s.hidden && !s.motion && s.size[1] > 1.2);
  }

  /** How far a straight line gets before it meets a building, from 0 to 1. */
  private freeShare(from: THREE.Vector3, to: THREE.Vector3): number {
    let nearest = 1;
    for (const s of this.blockers) {
      // Close to a wall the margin shrinks with the distance, so the camera moves smoothly when the ball leaves it.
      const gap = Math.max(...[0, 1, 2].map((axis) => Math.abs(from.getComponent(axis) - s.position[axis]!) - s.size[axis]! / 2));
      nearest = Math.min(nearest, Math.max(0, this.entry(s, from, to, Math.min(0.25, Math.max(0.03, gap * 0.4)))));
    }
    return nearest;
  }

  /** Where the line enters a building with this margin around it: 0 or less when it starts inside, 1 when it never does. */
  private entry(s: LevelSurfaceDef, from: THREE.Vector3, to: THREE.Vector3, margin: number): number {
    let enter = -1;
    let leave = 1;
    for (let axis = 0; axis < 3; axis += 1) {
      const half = s.size[axis]! / 2 + margin;
      const start = from.getComponent(axis) - s.position[axis]!;
      const delta = to.getComponent(axis) - from.getComponent(axis);
      if (Math.abs(delta) < 1e-6) {
        if (Math.abs(start) > half) return 1;
        continue;
      }
      const [a, b] = [(-half - start) / delta, (half - start) / delta];
      enter = Math.max(enter, Math.min(a, b));
      leave = Math.min(leave, Math.max(a, b));
    }
    return enter < leave && leave > 0 ? enter : 1;
  }

  addShake(intensity: number): void {
    this.shakeIntensity = Math.min(1, Math.max(this.shakeIntensity, intensity));
  }

  getYaw(): number {
    return this.currentYaw;
  }

  reset(): void {
    this.initialized = false;
    this.shakeIntensity = 0;
    this.currentFov = 54;
    this.camera.fov = 54;
    this.camera.updateProjectionMatrix();
  }

  /** Behind the menus: close to the ball, swinging slowly behind it, so that the stage ahead is in the picture. */
  updateMenuView(snapshot: KatamariSnapshot, bounds: LevelBoundsDef, timeSec: number): void {
    const r = Math.max(snapshot.compositeRadiusM, 0.06);
    const { x, y, z } = snapshot.position;
    // Upright phones have the buttons in the lower half, so the ball has to be higher and further away.
    const upright = this.camera.aspect < 0.8;
    const dist = (0.55 + r * 6) * (upright ? 1.35 : 1);
    const angle = snapshot.facingYaw + 0.5 * Math.sin(timeSec * 0.22) + 0.25;
    const inside = (v: number, min: number, max: number) => Math.max(min + 0.55, Math.min(max - 0.55, v));
    const wanted = new THREE.Vector3(
      inside(x + Math.sin(angle) * dist, bounds.minX, bounds.maxX),
      y + 0.1 + r * 0.9,
      inside(z + Math.cos(angle) * dist, bounds.minZ, bounds.maxZ),
    );
    const ball = new THREE.Vector3(x, y + r * 0.6, z);
    this.camera.position.copy(ball).lerp(wanted, this.freeShare(ball, wanted) * 0.96);
    // On a wide window the menu stands on the left, so the ball goes to the right.
    const aside = upright ? 0 : dist * 0.24;
    this.camera.lookAt(x - Math.cos(angle) * aside, y + r * (upright ? -0.2 - Math.max(0, this.camera.aspect - 0.47) * 12 : 0.9), z + Math.sin(angle) * aside);
  }

  update(snapshot: KatamariSnapshot, bounds: LevelBoundsDef, dtSec: number): void {
    if (this.photo) {
      this.camera.fov = this.currentFov = this.photo.fov ?? 50;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(...this.photo.from);
      this.camera.lookAt(...this.photo.to);
      this.initialized = false;
      return;
    }
    const dt = Math.min(Math.max(dtSec, 0.001), 0.05);
    // Smooth angular interpolation toward facingYaw (faster during 180 flip)
    const yawRate = snapshot.flipActive ? 14 : 7.5;
    const yawAlpha = 1 - Math.exp(-yawRate * dt);
    if (!this.initialized) {
      this.currentYaw = snapshot.facingYaw;
    } else {
      let delta = snapshot.facingYaw - this.currentYaw;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      this.currentYaw += delta * yawAlpha;
    }

    // Dynamic pullback proportional to katamari radius (super readable from 12 cm to 140+ cm!)
    const r = Math.max(snapshot.compositeRadiusM, 0.06);
    // Between houses the camera is lower and looks further ahead, so that the street and the skyline are in view.
    const inTown = this.blockers.length > 0;
    // On an upright phone the stick controls cover the lower third, so the ball sits higher and more ground is in view.
    const upright = inTown && this.camera.aspect < 0.8;
    const baseDist = (0.62 + r * 6.5) * (upright ? 1.2 : 1);
    const baseHeight = inTown ? (0.3 + r * 2.9) * (upright ? 1.3 : 1) : 0.46 + r * 3.85;
    const dashPull = snapshot.dashActive ? 0.35 + r * 1.1 : 0;
    const dist = baseDist + dashPull;
    const height = baseHeight + (snapshot.dashActive ? 0.08 : 0);

    // Camera sits behind facing direction (-fwd = (+sin(yaw), 0, +cos(yaw)))
    const backX = Math.sin(this.currentYaw);
    const backZ = Math.cos(this.currentYaw);

    let desiredX = snapshot.position.x + backX * dist;
    let desiredY = snapshot.position.y + height;
    let desiredZ = snapshot.position.z + backZ * dist;

    // Keep camera comfortably inside the room walls so walls don't block the view
    const margin = 0.55;
    desiredX = Math.max(bounds.minX + margin, Math.min(bounds.maxX - margin, desiredX));
    desiredZ = Math.max(bounds.minZ + margin, Math.min(bounds.maxZ - margin, desiredZ));
    desiredY = Math.max(0.35, Math.min(bounds.wallHeight + 3.5, desiredY));
    if (this.blockers.length > 0) {
      const ball = new THREE.Vector3(snapshot.position.x, snapshot.position.y + r * 0.6, snapshot.position.z);
      const share = this.freeShare(ball, new THREE.Vector3(desiredX, desiredY, desiredZ));
      this.free = share < this.free ? share : this.free + (share - this.free) * (1 - Math.exp(-2.5 * dt));
      if (this.free < 0.999) {
        // Closer, but also steeper, so that the ball does not cover the way ahead.
        const keep = this.free * 0.96;
        desiredX = ball.x + (desiredX - ball.x) * keep;
        desiredZ = ball.z + (desiredZ - ball.z) * keep;
        desiredY = ball.y + (desiredY - ball.y) * Math.max(keep, 0.6) + r * (1 - keep);
      }
    }

    // Close to a wall behind it the camera looks down, so that the ball stays in the picture.
    const open = inTown ? Math.min(1, 0.3 + this.free * 1.2) : 1;
    const ahead = r * (inTown ? 3.4 : 1.6) * open;
    const lookX = snapshot.position.x - backX * ahead;
    const lookY = snapshot.position.y + r * (upright ? 0.1 : inTown ? 1.5 * open - 0.6 * (1 - open) : 0.45);
    const lookZ = snapshot.position.z - backZ * ahead;

    const posAlpha = 1 - Math.exp(-9.5 * dt);
    if (!this.initialized) {
      this.currentPos.set(desiredX, desiredY, desiredZ);
      this.currentLookAt.set(lookX, lookY, lookZ);
      this.initialized = true;
    } else {
      this.currentPos.lerp(new THREE.Vector3(desiredX, desiredY, desiredZ), posAlpha);
      this.currentLookAt.lerp(new THREE.Vector3(lookX, lookY, lookZ), posAlpha);
    }

    // Apply decaying screen shake on bumps / knock-offs
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.005) {
      const mag = this.shakeIntensity * (0.04 + r * 0.14);
      shakeX = (Math.sin(snapshot.elapsedSec * 73.1) * 0.7 + Math.cos(snapshot.elapsedSec * 41.3) * 0.3) * mag;
      shakeY = Math.cos(snapshot.elapsedSec * 61.7) * mag * 0.7;
      this.shakeIntensity *= Math.exp(-8.5 * dt);
    } else {
      this.shakeIntensity = 0;
    }

    this.camera.position.set(
      this.currentPos.x + shakeX,
      this.currentPos.y + shakeY,
      this.currentPos.z,
    );
    this.camera.lookAt(this.currentLookAt);

    // Smooth FOV kick on dash burst
    const targetFov = snapshot.dashActive ? 65 : snapshot.dashCharge > 0.1 ? 50 : 54;
    const fovAlpha = 1 - Math.exp(-8 * dt);
    if (Math.abs(targetFov - this.currentFov) > 0.05) {
      this.currentFov += (targetFov - this.currentFov) * fovAlpha;
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }
}
