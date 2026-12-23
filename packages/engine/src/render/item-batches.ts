import * as THREE from 'three';
import type { LevelSurfaceDef } from '@jeffscottward/katamari-schema';
import type { WorldItemState } from '../sim/simulation.js';
import { modelBaseDrop, placeOnSurface } from './placement.js';

/** An item can share a draw call as long as it lies still and does not turn or move its limbs. */
export function liesStill(item: WorldItemState): boolean {
  const { velocity: v } = item;
  return (
    item.state === 'world' && !item.motion && !item.alive && item.carrierId === null &&
    !item.def.powerUp && !item.def.easterEgg && v.x === 0 && v.y === 0 && v.z === 0
  );
}

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** Draws all still items of one kind with one draw call. An item that starts to move leaves its batch for good. */
export class ItemBatches {
  readonly group = new THREE.Group();
  private readonly slots = new Map<string, { mesh: THREE.InstancedMesh; index: number }>();
  private readonly looks: Array<{ mesh: THREE.InstancedMesh; item: WorldItemState }> = [];

  build(
    items: readonly WorldItemState[],
    templateOf: (objectId: string) => THREE.Object3D | undefined,
    surfaces: readonly LevelSurfaceDef[],
  ): void {
    this.clear();
    const kinds = new Map<string, WorldItemState[]>();
    for (const item of items) {
      if (!liesStill(item)) continue;
      const list = kinds.get(item.objectId);
      if (list) list.push(item);
      else kinds.set(item.objectId, [item]);
    }
    const place = new THREE.Object3D();
    for (const [objectId, list] of kinds) {
      const template = templateOf(objectId);
      const source = template?.children[0] as THREE.Mesh | undefined;
      if (list.length < 2 || !source?.isMesh || template!.children.length !== 1 || Array.isArray(source.material)) continue;
      const mesh = new THREE.InstancedMesh(source.geometry, source.material, list.length);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const baseDrop = modelBaseDrop(template!, 0);
      list.forEach((item, index) => {
        const scale = (item.def.model.scale ?? 1) * item.scaleMultiplier;
        place.scale.setScalar(scale);
        placeOnSurface(place, item, surfaces, item.rotationY, baseDrop * scale);
        place.updateMatrix();
        mesh.setMatrixAt(index, place.matrix.multiply(source.matrix));
        this.slots.set(item.instanceId, { mesh, index });
      });
      mesh.computeBoundingSphere();
      this.group.add(mesh);
      this.looks.push({ mesh, item: list[0]! });
    }
  }

  has(instanceId: string): boolean {
    return this.slots.has(instanceId);
  }

  release(instanceId: string): void {
    const slot = this.slots.get(instanceId);
    if (!slot) return;
    slot.mesh.setMatrixAt(slot.index, HIDDEN);
    slot.mesh.instanceMatrix.needsUpdate = true;
    this.slots.delete(instanceId);
  }

  /** One mesh per kind with an example item, for the photo styles. */
  kinds(): ReadonlyArray<{ mesh: THREE.InstancedMesh; item: WorldItemState }> {
    return this.looks;
  }

  clear(): void {
    for (const { mesh } of this.looks) mesh.dispose();
    this.looks.length = 0;
    this.slots.clear();
    this.group.clear();
  }
}
