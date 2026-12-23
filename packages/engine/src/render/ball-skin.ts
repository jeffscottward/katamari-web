import * as THREE from 'three';
import type { KatamariBallSkinDef } from '@jeffscottward/katamari-schema';

/** Used when a chosen skin is missing, for example after its pack was removed. */
export const DEFAULT_BALL_SKIN_ID = 'bundlebop:quilt-ball';

const AXES: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 0],
  [0, -1, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/**
 * Builds the look of the ball for a skin. Every skin fits a sphere of radius 1; the caller scales it to
 * the simulated core radius. The simulation never sees the skin, so every shape rolls the same.
 */
export function buildBallSkin(def: KatamariBallSkinDef, model: THREE.Object3D | null): THREE.Group {
  const group = new THREE.Group();
  const material = (color: string, roughness: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.08, flatShading: true, ...extra });
  const add = (geometry: THREE.BufferGeometry, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const primary = material(def.primaryColor, 0.5);
  const accent = material(def.accentColor, 0.4);

  if (model) {
    const copy = model.clone(true);
    const box = new THREE.Box3().setFromObject(copy);
    const size = box.getSize(new THREE.Vector3());
    const scale = 2 / Math.max(size.x, size.y, size.z, 1e-4);
    copy.scale.multiplyScalar(scale);
    copy.position.sub(box.getCenter(new THREE.Vector3()).multiplyScalar(scale));
    group.add(copy);
    primary.dispose();
    accent.dispose();
    return group;
  }

  switch (def.shape) {
    case 'sphere': {
      // Beach-ball stripes, so the rolling direction is easy to read on a smooth ball.
      const geo = new THREE.SphereGeometry(1, 24, 16).toNonIndexed();
      const pos = geo.getAttribute('position');
      const colors = new Float32Array(pos.count * 3);
      const pair = [new THREE.Color(def.primaryColor), new THREE.Color(def.accentColor)];
      for (let i = 0; i < pos.count; i += 3) {
        const x = pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2);
        const z = pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2);
        const stripe = Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * 8 + 0.001) % 2;
        for (let k = 0; k < 3; k += 1) pair[stripe]!.toArray(colors, (i + k) * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      add(geo, material('#ffffff', 0.35, { flatShading: false, vertexColors: true }));
      primary.dispose();
      const cap = new THREE.CylinderGeometry(0.2, 0.26, 0.08, 12);
      for (const side of [1, -1]) {
        const mesh = add(cap, accent);
        mesh.position.y = side * 0.97;
        if (side < 0) mesh.rotation.x = Math.PI;
      }
      break;
    }
    case 'cube': {
      add(new THREE.BoxGeometry(1.42, 1.42, 1.42), primary);
      const pip = new THREE.CylinderGeometry(0.13, 0.13, 0.04, 10);
      const layouts = [
        [[0, 0]],
        [[-0.4, -0.4], [0.4, 0.4]],
        [[-0.4, -0.4], [0, 0], [0.4, 0.4]],
        [[-0.4, -0.4], [0.4, 0.4], [-0.4, 0.4], [0.4, -0.4]],
        [[-0.4, -0.4], [0.4, 0.4], [-0.4, 0.4], [0.4, -0.4], [0, 0]],
        [[-0.4, -0.4], [0.4, 0.4], [-0.4, 0.4], [0.4, -0.4], [-0.4, 0], [0.4, 0]],
      ];
      AXES.forEach((axis, face) => {
        const holder = new THREE.Group();
        holder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...axis));
        for (const [x, z] of layouts[face]!) {
          const mesh = new THREE.Mesh(pip, accent);
          mesh.position.set(x!, 0.72, z!);
          holder.add(mesh);
        }
        group.add(holder);
      });
      break;
    }
    case 'star': {
      add(new THREE.IcosahedronGeometry(0.66, 1), primary);
      const spike = new THREE.ConeGeometry(0.24, 0.5, 5);
      const corners = new THREE.IcosahedronGeometry(1, 0).getAttribute('position');
      const seen = new Set<string>();
      for (let i = 0; i < corners.count; i += 1) {
        const dir = new THREE.Vector3().fromBufferAttribute(corners, i).normalize();
        const key = dir.toArray().map((n) => n.toFixed(2)).join();
        if (seen.has(key)) continue;
        seen.add(key);
        const mesh = add(spike, accent);
        mesh.position.copy(dir).multiplyScalar(0.76);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      }
      break;
    }
    default: {
      add(new THREE.DodecahedronGeometry(1, 1), primary);
      const band = new THREE.TorusGeometry(0.95, 0.11, 6, 14);
      add(band, accent);
      add(band, accent).rotation.x = Math.PI / 2;
      const dotMat = material(def.id === DEFAULT_BALL_SKIN_ID ? '#f43f5e' : def.accentColor, 0.45);
      const dot = new THREE.IcosahedronGeometry(0.24, 0);
      for (const [x, y, z] of AXES) add(dot, dotMat).position.set(x * 0.92, y * 0.92, z * 0.92);
    }
  }
  return group;
}
