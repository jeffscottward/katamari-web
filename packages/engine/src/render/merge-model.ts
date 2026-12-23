import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { limbOf } from './people.js';

/**
 * Bakes the part colors of a plain model into its vertices, so the whole object is one draw call.
 * Returns null for models with glass, metal, light, textures, open faces or several materials per mesh; those stay as they are.
 */
export function mergeModel(root: THREE.Object3D): THREE.Group | null {
  root.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  let roughness = 0;
  let plain = true;
  const limbs: Array<ReturnType<typeof limbOf>> = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !plain) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (Array.isArray(mesh.material) || !mat.isMeshStandardMaterial || mat.transparent || mat.map || mat.vertexColors || mat.emissive.getHex() !== 0 || mat.metalness > 0.1 || mat.side !== THREE.FrontSide) {
      plain = false;
      return;
    }
    const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    const position = source.getAttribute('position').clone();
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) mat.color.toArray(colors, i * 3);
    const part = new THREE.BufferGeometry();
    part.setAttribute('position', position);
    part.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    part.applyMatrix4(mesh.matrixWorld);
    part.computeVertexNormals();
    parts.push(part);
    limbs.push(limbOf(mesh));
    roughness += mat.roughness;
  });
  if (!plain || parts.length === 0) {
    for (const p of parts) p.dispose();
    return null;
  }
  // Figures also carry, for every point, the limb it belongs to and the joint that limb turns around.
  if (limbs.some((l) => l.index > 0)) {
    parts.forEach((part, i) => {
      const { index, pivot } = limbs[i]!;
      const data = new Float32Array(part.getAttribute('position').count * 4);
      for (let k = 0; k < data.length; k += 4) data.set([pivot.x, pivot.y, pivot.z, index], k);
      part.setAttribute('aLimb', new THREE.BufferAttribute(data, 4));
    });
  }
  const geometry = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  if (!geometry) return null;
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: roughness / parts.length,
    metalness: 0.03,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return new THREE.Group().add(mesh);
}
