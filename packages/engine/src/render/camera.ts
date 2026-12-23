import * as THREE from 'three';
import type { LevelBoundsDef } from '@jeffscottward/katamari-schema';
import type { KatamariSnapshot } from '../sim/simulation.js';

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

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(54, aspect, 0.04, 140);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = Math.max(width, 1) / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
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

  /** Gentle scenic orbit around the room center used on the Splash/Select backdrop. */
  updateAttractOrbit(bounds: LevelBoundsDef, timeSec: number): void {
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    const cz = (bounds.minZ + bounds.maxZ) * 0.5;
    const span = Math.min(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ);
    const radius = Math.max(4.5, span * 0.34);
    const angle = timeSec * 0.24;
    this.camera.position.set(
      cx + Math.sin(angle) * radius,
      3.4 + Math.sin(timeSec * 0.5) * 0.35,
      cz + Math.cos(angle) * radius,
    );
    this.camera.lookAt(cx, 0.45, cz);
  }

  update(snapshot: KatamariSnapshot, bounds: LevelBoundsDef, dtSec: number): void {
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
    const baseDist = 0.62 + r * 6.5;
    const baseHeight = 0.46 + r * 3.85;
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

    const lookX = snapshot.position.x - backX * (r * 1.6);
    const lookY = snapshot.position.y + r * 0.45;
    const lookZ = snapshot.position.z - backZ * (r * 1.6);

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
