import * as THREE from 'three';
import type {
  CharacterAccessory,
  CharacterCustomization,
  CharacterRegion,
} from '@jeffscottward/katamari-schema';

const REGION_NODES: Record<CharacterRegion, readonly string[]> = {
  torso: ['Torso'],
  head: ['Head'],
  arms: ['LeftArm', 'RightArm'],
  legs: ['LeftLeg', 'RightLeg'],
};
const RIG_NODES = new Set(['Hips', ...Object.values(REGION_NODES).flat()]);

/** The meshes that belong to a rig node itself, not to the rig nodes below it. */
function ownMeshes(node: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const visit = (obj: THREE.Object3D) => {
    if ((obj as THREE.Mesh).isMesh) out.push(obj as THREE.Mesh);
    for (const child of obj.children) if (!RIG_NODES.has(child.name)) visit(child);
  };
  visit(node);
  return out;
}

function surfaceArea(geometry: THREE.BufferGeometry): number {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = g.getAttribute('position');
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let area = 0;
  for (let i = 0; i + 2 < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1).sub(a);
    c.fromBufferAttribute(pos, i + 2).sub(a);
    area += b.cross(c).length() / 2;
  }
  return area;
}

/** Regions whose nodes exist in this model. A customizer turns off the controls of the others. */
export function customizableRegions(model: THREE.Object3D): CharacterRegion[] {
  return (Object.keys(REGION_NODES) as CharacterRegion[]).filter((r) =>
    REGION_NODES[r].every((n) => model.getObjectByName(n)),
  );
}

function buildAccessory(kind: CharacterAccessory, color: string): THREE.Group | null {
  const group = new THREE.Group();
  const main = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.05, flatShading: true });
  const light = new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.6, flatShading: true });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  };
  // Sizes are in head widths; y = 0 is the top of the head.
  switch (kind) {
    case 'party-hat':
      add(new THREE.ConeGeometry(0.34, 0.8, 8), main, 0, 0.36);
      add(new THREE.IcosahedronGeometry(0.12, 0), light, 0, 0.8);
      break;
    case 'top-hat':
      add(new THREE.CylinderGeometry(0.62, 0.62, 0.08, 12), main);
      add(new THREE.CylinderGeometry(0.4, 0.36, 0.62, 12), main, 0, 0.33);
      add(new THREE.CylinderGeometry(0.385, 0.375, 0.13, 12), light, 0, 0.12);
      break;
    case 'crown':
      add(new THREE.CylinderGeometry(0.42, 0.4, 0.24, 10, 1, true), main, 0, 0.1).material.side = THREE.DoubleSide;
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2;
        add(new THREE.ConeGeometry(0.11, 0.26, 4), main, Math.sin(a) * 0.41, 0.33, Math.cos(a) * 0.41);
        add(new THREE.IcosahedronGeometry(0.06, 0), light, Math.sin(a) * 0.41, 0.48, Math.cos(a) * 0.41);
      }
      break;
    case 'antenna':
      add(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 6), light, 0, 0.26);
      add(new THREE.IcosahedronGeometry(0.16, 1), main, 0, 0.62);
      break;
    case 'flower':
      add(new THREE.CylinderGeometry(0.03, 0.03, 0.26, 5), light, 0.18, 0.1);
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        add(new THREE.IcosahedronGeometry(0.13, 0), main, 0.18 + Math.cos(a) * 0.17, 0.32, Math.sin(a) * 0.17);
      }
      add(new THREE.IcosahedronGeometry(0.1, 0), light, 0.18, 0.35);
      break;
    case 'headphones': {
      add(new THREE.TorusGeometry(0.58, 0.07, 6, 14, Math.PI), main, 0, -0.42);
      for (const side of [1, -1]) {
        add(new THREE.CylinderGeometry(0.22, 0.22, 0.16, 10), main, side * 0.56, -0.46).rotation.z = Math.PI / 2;
      }
      break;
    }
    default:
      return null;
  }
  return group;
}

/**
 * Applies a look to one cloned character. Materials and geometry that change are copied first, because
 * clones share them with the cached template. Returns a function that frees those copies.
 */
export function applyCustomization(model: THREE.Object3D, custom: CharacterCustomization): () => void {
  const owned: Array<{ dispose(): void }> = [];
  const nodes = (region: CharacterRegion) =>
    REGION_NODES[region].map((n) => model.getObjectByName(n)).filter((n): n is THREE.Object3D => Boolean(n));

  for (const [region, color] of Object.entries(custom.colors ?? {}) as Array<[CharacterRegion, string]>) {
    for (const node of nodes(region)) {
      const biggest = ownMeshes(node)
        .map((mesh) => ({ mesh, area: surfaceArea(mesh.geometry) }))
        .sort((a, b) => b.area - a.area)[0]?.mesh;
      if (!biggest || Array.isArray(biggest.material)) continue;
      const copy = biggest.material.clone() as THREE.MeshStandardMaterial;
      copy.color?.set(color);
      biggest.material = copy;
      owned.push(copy);
    }
  }

  const { headScale = 1, bodyScale = 1, limbScale = 1 } = custom;
  const [torso] = nodes('torso');
  if (torso && bodyScale !== 1) {
    // Scale the torso shape, not its node: the head and the arms are children of the node.
    for (const mesh of ownMeshes(torso)) {
      const geo = mesh.geometry.clone().scale(bodyScale, 1, bodyScale);
      mesh.geometry = geo;
      owned.push(geo);
    }
    for (const arm of nodes('arms')) arm.position.x *= bodyScale;
  }
  for (const limb of [...nodes('arms'), ...nodes('legs')]) limb.scale.multiplyScalar(limbScale);
  const hips = model.getObjectByName('Hips');
  if (hips && nodes('legs').length > 0) hips.position.y *= limbScale;

  const [head] = nodes('head');
  if (head) {
    const accessory = buildAccessory(custom.accessory ?? 'none', custom.accessoryColor ?? '#f43f5e');
    if (accessory) {
      const boxes = ownMeshes(head).map((mesh) => {
        mesh.geometry.computeBoundingBox();
        const own = mesh.geometry.boundingBox!.clone();
        return mesh === head ? own : own.applyMatrix4(mesh.matrix);
      });
      const widest = Math.max(...boxes.map((b) => b.max.x - b.min.x));
      // Thin parts such as an antenna or a bobble do not count: the hat sits on the skull or cap.
      const box = new THREE.Box3();
      for (const b of boxes) if (b.max.x - b.min.x > widest * 0.6) box.union(b);
      const size = box.getSize(new THREE.Vector3());
      accessory.position.set((box.min.x + box.max.x) / 2, box.max.y - size.y * 0.06, (box.min.z + box.max.z) / 2);
      accessory.scale.setScalar(Math.min(size.x, size.z * 1.3));
      head.add(accessory);
      accessory.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) owned.push(mesh.geometry, mesh.material as THREE.Material);
      });
    }
    head.scale.multiplyScalar(headScale);
  }
  return () => {
    for (const o of owned) o.dispose();
  };
}
