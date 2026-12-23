import * as THREE from 'three';

/** Node names of the parts that move, as numbers for the shader. Animals use a suffix, for example `LeftLegBack`. */
const LIMBS = ['Head', 'LeftArm', 'RightArm', 'LeftLeg', 'RightLeg'].map((name) => new RegExp(`^${name}(Back|Front|Stilt)?(_\\d+)?$`));

/** The limb that a part belongs to: 0 for the body, else 1 to 5, and the point it turns around. */
export function limbOf(part: THREE.Object3D): { index: number; pivot: THREE.Vector3 } {
  for (let o: THREE.Object3D | null = part; o; o = o.parent) {
    const index = LIMBS.findIndex((name) => name.test(o!.name)) + 1;
    if (index > 0) return { index, pivot: new THREE.Vector3().setFromMatrixPosition(o.matrixWorld) };
  }
  return { index: 0, pivot: new THREE.Vector3() };
}

export type Mood = 'idle' | 'walk' | 'flee' | 'stuck';

/** x: step angle, y: how far the arms are up, z: head turn, w: body lift in metres. */
type Pose = { value: THREE.Vector4 };

const POSE_SHADER = /* glsl */ `
attribute vec4 aLimb;
uniform vec4 uPose;
vec3 turnX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
vec3 posed(vec3 p) {
  float limb = aLimb.w;
  vec3 q = p - aLimb.xyz;
  if (limb > 4.5) q = turnX(q, -uPose.x);
  else if (limb > 3.5) q = turnX(q, uPose.x);
  else if (limb > 2.5) q = turnX(q, uPose.x * 0.8 - uPose.y);
  else if (limb > 1.5) q = turnX(q, -uPose.x * 0.8 - uPose.y * 0.94);
  else if (limb > 0.5) { float c = cos(uPose.z), s = sin(uPose.z); q = vec3(q.x * c + q.z * s, q.y, q.z * c - q.x * s); }
  return q + aLimb.xyz + vec3(0.0, uPose.w, 0.0);
}`;

/** A copy of the material that can pose the limbs of one figure. */
function poseMaterial(base: THREE.MeshStandardMaterial, pose: Pose): THREE.MeshStandardMaterial {
  const material = base.clone();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPose = pose;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${POSE_SHADER}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = posed(position);');
  };
  material.customProgramCacheKey = () => 'bundlebop-figure';
  return material;
}

/** Moves the limbs of one person or animal. */
export class Figure {
  private readonly pose: Pose = { value: new THREE.Vector4() };
  private readonly material: THREE.MeshStandardMaterial;
  private readonly offset: number;
  private phase = 0;

  private constructor(mesh: THREE.Mesh, seed: number) {
    this.material = poseMaterial(mesh.material as THREE.MeshStandardMaterial, this.pose);
    mesh.material = this.material;
    this.offset = seed;
    this.phase = seed;
  }

  /** Null when the model has no limbs. */
  static of(root: THREE.Object3D, seed: number): Figure | null {
    let found: THREE.Mesh | null = null;
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.hasAttribute('aLimb')) found = o as THREE.Mesh;
    });
    return found ? new Figure(found, seed) : null;
  }

  update(mood: Mood, timeSec: number, dtSec: number, sizeM: number, speedMps = 1): void {
    const p = this.pose.value;
    const t = timeSec + this.offset;
    if (mood === 'idle') {
      // Looks around, and now and then waves.
      const wave = Math.max(0, Math.sin(t * 0.45) - 0.9) * 10;
      p.set(Math.sin(t * 1.6) * 0.05, wave * (1.3 + Math.sin(t * 9) * 0.25), Math.sin(t * 0.7) * 0.5, Math.max(0, Math.sin(t * 1.6)) * sizeM * 0.006);
      return;
    }
    this.phase += dtSec * (mood === 'walk' ? 4.5 + (speedMps / Math.max(0.3, sizeM)) * 3 : mood === 'flee' ? 15 : 11);
    const swing = Math.sin(this.phase);
    if (mood === 'walk') p.set(swing * 0.55, 0, Math.sin(t * 0.8) * 0.2, Math.abs(Math.cos(this.phase)) * sizeM * 0.02);
    else if (mood === 'flee') p.set(swing * 0.95, 2.6 + swing * 0.35, swing * 0.15, Math.abs(Math.cos(this.phase)) * sizeM * 0.05);
    else p.set(swing * 0.5, 1.9 + Math.sin(this.phase * 0.7) * 0.8, swing * 0.4, 0);
  }

  dispose(): void {
    this.material.dispose();
  }
}
