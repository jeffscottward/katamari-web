import type { KatamariCharacterDef } from '@jeffscottward/katamari-schema';
import type * as THREE from 'three';
import type { KatamariSnapshot } from '../sim/simulation.js';

interface RigNodes {
  hips: THREE.Object3D;
  torso: THREE.Object3D;
  head: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  restHipsY: number;
  restHeadY: number;
}

/**
 * Animates multi-node hierarchical low-poly character rigs:
 *   Root -> Hips -> { Torso -> [Head, LeftArm, RightArm], LeftLeg, RightLeg }
 * Supports authentic 12 Hz quantized 'stiff' toy style and smooth 'articulated' style,
 * with automatic fallback to Phase 1 whole-model bob/waddle if a custom GLTF lacks named nodes.
 */
export class CharacterAnimator {
  private model: THREE.Object3D | null = null;
  private rigStyle: 'stiff' | 'articulated' = 'stiff';
  private walk: KatamariCharacterDef['walk'];
  private nodes: RigNodes | null = null;
  private stridePhase = 0;
  private idlePhase = 0;
  private victoryBurstLeft = 0;
  private lastGoalReachedEver = false;

  bind(model: THREE.Object3D, rigStyle: 'stiff' | 'articulated', walk?: KatamariCharacterDef['walk']): void {
    this.model = model;
    this.rigStyle = rigStyle;
    this.walk = walk;
    this.stridePhase = 0;
    this.idlePhase = 0;
    this.victoryBurstLeft = 0;
    this.lastGoalReachedEver = false;

    const hips = model.getObjectByName('Hips');
    const torso = model.getObjectByName('Torso');
    const head = model.getObjectByName('Head');
    const leftArm = model.getObjectByName('LeftArm');
    const rightArm = model.getObjectByName('RightArm');
    const leftLeg = model.getObjectByName('LeftLeg');
    const rightLeg = model.getObjectByName('RightLeg');

    if (hips && torso && head && leftArm && rightArm && leftLeg && rightLeg) {
      this.nodes = {
        hips,
        torso,
        head,
        leftArm,
        rightArm,
        leftLeg,
        rightLeg,
        restHipsY: hips.position.y,
        restHeadY: head.position.y,
      };
    } else {
      this.nodes = null;
    }
  }

  clear(): void {
    this.model = null;
    this.nodes = null;
  }

  hasHierarchicalRig(): boolean {
    return this.nodes !== null;
  }

  update(
    pivot: THREE.Group,
    snapshot: KatamariSnapshot,
    dtSec: number,
  ): void {
    if (!this.model) return;
    const dt = Math.min(Math.max(dtSec, 0.001), 0.05);

    if (snapshot.goalReachedEver && !this.lastGoalReachedEver) {
      this.victoryBurstLeft = 1.2;
    }
    this.lastGoalReachedEver = snapshot.goalReachedEver;
    if (this.victoryBurstLeft > 0) {
      this.victoryBurstLeft = Math.max(0, this.victoryBurstLeft - dt);
    }

    const r = snapshot.compositeRadiusM;
    const charScale = Math.max(0.42, Math.min(1.55, 0.34 + r * 1.35));
    this.model.scale.setScalar(charScale);

    const backX = Math.sin(snapshot.facingYaw);
    const backZ = Math.cos(snapshot.facingYaw);
    const standDist = r + 0.11 * charScale;

    let hopY = 0;
    let hopPitch = 0;
    if (snapshot.flipActive) {
      const arc = Math.sin(snapshot.flipProgress * Math.PI);
      hopY = arc * (r * 2.3 + 0.25);
      hopPitch = snapshot.flipProgress * Math.PI * 2;
    }

    // Integrate monotonic phase so speed changes never cause animation jumps
    const turboActive = snapshot.activePowerUps.some((p) => p.kind === 'turbo');
    const isMoving = snapshot.speedMps > 0.1;
    const isCharging = snapshot.dashCharge > 0.06 && !snapshot.dashActive;
    const strideFreq = isCharging
      ? 20
      : isMoving
        ? 7.5 + snapshot.speedMps * (snapshot.dashActive || turboActive ? 4.2 : 3.0)
        : 0;
    this.stridePhase += dt * strideFreq;
    this.idlePhase += dt * 2.8;

    const posePhase =
      this.rigStyle === 'stiff' ? Math.floor(this.stridePhase * 12) / 12 : this.stridePhase;
    const idleQuant =
      this.rigStyle === 'stiff' ? Math.floor(this.idlePhase * 8) / 8 : this.idlePhase;

    const victoryPose =
      !snapshot.flipActive &&
      ((snapshot.missionEnded && snapshot.goalReached) || this.victoryBurstLeft > 0);
    const victoryHop = victoryPose
      ? Math.abs(Math.sin(snapshot.elapsedSec * 9.5)) * 0.09 * charScale
      : 0;

    const groundY = snapshot.position.y - snapshot.coreRadiusM;
    pivot.position.set(
      snapshot.position.x + backX * standDist,
      groundY + hopY + victoryHop,
      snapshot.position.z + backZ * standDist,
    );
    pivot.rotation.set(0, snapshot.facingYaw, 0);

    // Fallback for custom single-mesh community GLTFs lacking named rig nodes
    if (!this.nodes) {
      const strideBob = isMoving && !snapshot.flipActive ? Math.abs(Math.sin(posePhase)) * 0.035 * charScale : 0;
      const stiffWaddle = isMoving && !snapshot.flipActive ? Math.sin(posePhase) * 0.16 : 0;
      pivot.position.y += strideBob;
      this.model.rotation.set(
        (snapshot.dashActive ? -0.35 : -0.14) + hopPitch,
        Math.PI,
        stiffWaddle,
      );
      return;
    }

    // Hierarchical rig pose (smooth 60fps flip on model, joint poses on Hips/Torso/Limbs)
    this.model.rotation.set(hopPitch, Math.PI, 0);
    const { hips, torso, head, leftArm, rightArm, leftLeg, rightLeg, restHipsY, restHeadY } = this.nodes;
    head.position.y = restHeadY;

    if (snapshot.flipActive) {
      hips.position.y = restHipsY;
      torso.rotation.set(0.45, 0, 0);
      head.rotation.set(-0.2, 0, 0);
      leftArm.rotation.set(-0.9, 0, 0.35);
      rightArm.rotation.set(-0.9, 0, -0.35);
      leftLeg.rotation.set(-0.8, 0, 0);
      rightLeg.rotation.set(-0.8, 0, 0);
      return;
    }

    if (victoryPose) {
      hips.position.y = restHipsY;
      torso.rotation.set(-0.08, 0, Math.sin(idleQuant * 3) * 0.12);
      head.rotation.set(-0.18, Math.sin(idleQuant * 2) * 0.25, 0);
      leftArm.rotation.set(-2.35, 0, 0.28);
      rightArm.rotation.set(-2.35, 0, -0.28);
      leftLeg.rotation.set(0.25, 0, 0);
      rightLeg.rotation.set(-0.25, 0, 0);
      return;
    }

    const swing = isCharging || isMoving ? Math.sin(posePhase) : 0;
    const bounce = isCharging || isMoving ? Math.abs(Math.sin(posePhase)) * 0.012 : Math.sin(idleQuant) * 0.004;
    hips.position.y = restHipsY + bounce;

    if (snapshot.dashActive || turboActive) {
      // Full sprint push: deep torso lean, wide leg stride, arms locked forward on ball
      torso.rotation.set(0.42, 0, swing * 0.09);
      head.rotation.set(-0.28, 0, -swing * 0.06);
      leftArm.rotation.set(-0.25 + swing * 0.12, 0, 0);
      rightArm.rotation.set(-0.25 - swing * 0.12, 0, 0);
      leftLeg.rotation.set(swing * 0.85, 0, 0);
      rightLeg.rotation.set(-swing * 0.85, 0, 0);
    } else if (isCharging) {
      // Spin charge: lean back slightly while feet patter frantically
      torso.rotation.set(-0.14, 0, swing * 0.12);
      head.rotation.set(0.1, 0, -swing * 0.1);
      leftArm.rotation.set(0.15, 0, 0.15);
      rightArm.rotation.set(0.15, 0, -0.15);
      leftLeg.rotation.set(swing * 0.72, 0, 0);
      rightLeg.rotation.set(-swing * 0.72, 0, 0);
    } else if (isMoving) {
      // Classic pushing stride: torso leans into ball, feet stay planted beneath hips!
      const lean = Math.min(0.32, 0.12 + snapshot.speedMps * 0.06);
      torso.rotation.set(lean, 0, swing * 0.08);
      head.rotation.set(-lean * 0.55, 0, -swing * 0.05);
      leftArm.rotation.set(-lean * 0.65 + swing * 0.08, 0, 0);
      rightArm.rotation.set(-lean * 0.65 - swing * 0.08, 0, 0);
      const legAmp = Math.min(0.68, 0.25 + snapshot.speedMps * 0.15);
      leftLeg.rotation.set(swing * legAmp, 0, 0);
      rightLeg.rotation.set(-swing * legAmp, 0, 0);
    } else {
      // Gentle idle breathing & look around
      torso.rotation.set(0.05, 0, Math.sin(idleQuant) * 0.03);
      head.rotation.set(Math.sin(idleQuant * 0.8) * 0.06, Math.sin(idleQuant * 0.5) * 0.18, 0);
      leftArm.rotation.set(0.08, 0, 0.06);
      rightArm.rotation.set(0.08, 0, -0.06);
      leftLeg.rotation.set(0, 0, 0);
      rightLeg.rotation.set(0, 0, 0);
      return;
    }

    // The character's own movement comes on top of the stride.
    if (this.walk === 'swing') {
      torso.rotation.z += swing * 0.24;
      head.rotation.z -= swing * 0.16;
    } else if (this.walk === 'hop') {
      head.position.y += Math.abs(swing) * restHeadY * 0.55;
    } else if (this.walk === 'lean') {
      torso.rotation.x += 0.3;
      head.rotation.x -= 0.2;
    } else if (this.walk === 'twist') {
      torso.rotation.y = swing * 0.5;
      head.rotation.y = -swing * 0.5;
    }
  }
}
