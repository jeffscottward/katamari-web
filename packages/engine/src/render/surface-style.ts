import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { KatamariTexturePackDef, LevelSurfaceDef, SfxCategory } from '@jeffscottward/katamari-schema';

/** The built-in look: flat colors, no textures. Any other visual style is the ID of a texture pack. */
export const LOW_POLY = 'low-poly';

interface LoadedMaterial {
  map: THREE.Texture;
  normalMap: THREE.Texture | null;
  /** Average color of the image, so that tinting keeps the brightness of the model's own color. */
  average: THREE.Color;
}

function averageColor(image: CanvasImageSource): THREE.Color {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 8;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return new THREE.Color(1, 1, 1);
  ctx.drawImage(image, 0, 0, 8, 8);
  const { data } = ctx.getImageData(0, 0, 8, 8);
  const sum = new THREE.Color(0, 0, 0);
  const px = new THREE.Color();
  for (let i = 0; i < data.length; i += 4) {
    sum.add(px.setRGB(data[i]! / 255, data[i + 1]! / 255, data[i + 2]! / 255, THREE.SRGBColorSpace));
  }
  return sum.multiplyScalar(4 / data.length);
}

/**
 * Gives every triangle texture coordinates from the side it faces most (box projection), in object
 * space. The low-poly models have no texture coordinates; this way a texture also sticks to an object that rolls.
 */
export function boxProjectedGeometry(source: THREE.BufferGeometry, tileM: number, smooth: boolean): THREE.BufferGeometry {
  let geo = source.index ? source.toNonIndexed() : source.clone();
  const pos = geo.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i + 2 < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1).sub(a);
    c.fromBufferAttribute(pos, i + 2).sub(a);
    const n = b.cross(c);
    const [ax, ay, az] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    for (let k = i; k < i + 3; k += 1) {
      const [x, y, z] = [pos.getX(k), pos.getY(k), pos.getZ(k)];
      const [u, v] = ay >= ax && ay >= az ? [x, -z] : ax >= az ? [z, y] : [x, y];
      uv[k * 2] = u / tileM;
      uv[k * 2 + 1] = v / tileM;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (smooth) geo = toCreasedNormals(geo, 0.7);
  return geo;
}

/** Color to multiply an image with: `tint` 0 leaves the image as it is, 1 gives it the color of the object. */
function tintOver(color: THREE.Color, average: THREE.Color, tint: number): THREE.Color {
  const tinted = new THREE.Color(
    color.r / Math.max(0.08, average.r),
    color.g / Math.max(0.08, average.g),
    color.b / Math.max(0.08, average.b),
  );
  return new THREE.Color(1, 1, 1).lerp(tinted, tint);
}

/** Does the same per vertex, for models whose part colors are baked into their vertices. */
export function tintVertexColors(geo: THREE.BufferGeometry, base: THREE.Color, average: THREE.Color, tint: number): void {
  const source = geo.getAttribute('color');
  if (!source) return;
  const out = new Float32Array(source.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < source.count; i += 1) {
    tintOver(c.fromBufferAttribute(source, i).multiply(base), average, tint).toArray(out, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
}

/** Swaps the materials of meshes between their own flat look and the textures of one texture pack. */
export class SurfaceStyler {
  private def: KatamariTexturePackDef | null = null;
  private readonly loaded = new Map<string, LoadedMaterial>();
  private readonly originals = new Map<
    THREE.Mesh,
    { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] }
  >();
  private readonly geometries = new Map<string, THREE.BufferGeometry>();
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly anisotropy: number;

  constructor(anisotropy: number) {
    this.anisotropy = Math.min(8, anisotropy);
  }

  get active(): boolean {
    return this.def !== null;
  }

  /** Loads the images of a pack and makes it the active one. Returns the names of materials that did not load. */
  async activate(
    def: KatamariTexturePackDef,
    urlOf: (path: string) => string | undefined,
    stillWanted: () => boolean,
  ): Promise<string[]> {
    const loader = new THREE.TextureLoader();
    const load = async (path: string, srgb: boolean) => {
      const url = urlOf(path);
      if (!url) throw new Error(`No image for ${path}`);
      const tex = await loader.loadAsync(url);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = this.anisotropy;
      if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };
    const next = new Map<string, LoadedMaterial>();
    const failed: string[] = [];
    await Promise.all(
      Object.entries(def.materials).map(async ([name, m]) => {
        try {
          const map = await load(m.map, true);
          const normalMap = m.normalMap ? await load(m.normalMap, false).catch(() => null) : null;
          next.set(name, { map, normalMap, average: averageColor(map.image as CanvasImageSource) });
        } catch {
          failed.push(name);
        }
      }),
    );
    if (!stillWanted()) {
      // The player switched again while the images loaded.
      for (const m of next.values()) {
        m.map.dispose();
        m.normalMap?.dispose();
      }
      return failed;
    }
    this.deactivate();
    this.def = def;
    for (const [name, m] of next) this.loaded.set(name, m);
    return failed;
  }

  /** Puts every mesh back to its own look and frees the copies. The textures stay loaded. */
  restore(): void {
    for (const [mesh, base] of this.originals) {
      mesh.geometry = base.geometry;
      mesh.material = base.material;
    }
    this.originals.clear();
    for (const g of this.geometries.values()) g.dispose();
    for (const m of this.materials.values()) m.dispose();
    this.geometries.clear();
    this.materials.clear();
  }

  /** Back to the low-poly look: restores the meshes and frees the textures. */
  deactivate(): void {
    this.restore();
    for (const l of this.loaded.values()) {
      l.map.dispose();
      l.normalMap?.dispose();
    }
    this.loaded.clear();
    this.def = null;
  }

  /** Forgets meshes that leave the scene, after giving them back their own geometry and material. */
  release(root: THREE.Object3D): void {
    root.traverse((o) => {
      const base = this.originals.get(o as THREE.Mesh);
      if (!base) return;
      (o as THREE.Mesh).geometry = base.geometry;
      (o as THREE.Mesh).material = base.material;
      this.originals.delete(o as THREE.Mesh);
    });
  }

  styleSurface(root: THREE.Object3D, surface: LevelSurfaceDef): void {
    if (!this.def) return;
    const tag = surface.materialTag;
    const byTag = tag !== undefined && Object.hasOwn(this.def.materialTags ?? {}, tag) ? this.def.materialTags![tag] : undefined;
    // A launch pad looks like a prop, so its color still shows that it is one.
    const byKind = surface.kind === 'launcher' ? this.def.surfaces.decor : this.def.surfaces[surface.kind];
    this.apply(root, byTag ?? byKind, null);
  }

  /** Ground and scenery of a stage. `tag` is the name of the ground pattern, or `scenery`. */
  styleStagePart(mesh: THREE.Mesh, tag: string): void {
    if (!this.def) return;
    const tags = this.def.materialTags ?? {};
    const name = Object.hasOwn(tags, tag) ? tags[tag] : tag === 'scenery' ? this.def.surfaces.wall : this.def.surfaces.floor;
    this.apply(mesh, name, null);
  }

  /** `sizeM` is the size of the object, so that small and large things both show about one tile. */
  styleObject(root: THREE.Object3D, category: SfxCategory | undefined, sizeM: number): void {
    if (this.def) this.apply(root, this.def.objects[category ?? 'plastic'], Math.max(0.01, sizeM * 0.9));
  }

  private apply(root: THREE.Object3D, name: string | undefined, tileM: number | null): void {
    const spec = name === undefined ? undefined : this.def?.materials[name];
    const loaded = name === undefined ? undefined : this.loaded.get(name);
    if (!spec || !loaded) return;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || this.originals.has(mesh) || Array.isArray(mesh.material)) return;
      // Figures keep the material that moves their limbs.
      if (mesh.geometry.hasAttribute('aLimb')) return;
      const base = mesh.material as THREE.MeshStandardMaterial;
      // Glass, lamps and models that bring their own texture keep their look.
      if (!base.isMeshStandardMaterial || base.transparent || base.map || base.emissive.getHex() !== 0) return;
      this.originals.set(mesh, { geometry: mesh.geometry, material: mesh.material });

      const tile = tileM ?? spec.repeatM;
      const geoKey = `${mesh.geometry.uuid}|${tile}${base.vertexColors ? `|${name}|${base.color.getHexString()}` : ''}`;
      let geo = this.geometries.get(geoKey);
      if (!geo) {
        geo = boxProjectedGeometry(mesh.geometry, tile, tileM !== null);
        if (base.vertexColors) tintVertexColors(geo, base.color, loaded.average, spec.tint);
        this.geometries.set(geoKey, geo);
      }
      const matKey = `${base.uuid}|${name}`;
      let mat = this.materials.get(matKey);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({
          map: loaded.map,
          normalMap: loaded.normalMap,
          color: base.vertexColors ? new THREE.Color(1, 1, 1) : tintOver(base.color, loaded.average, spec.tint),
          roughness: spec.roughness,
          metalness: spec.metalness,
          vertexColors: base.vertexColors,
          side: base.side,
        });
        this.materials.set(matKey, mat);
      }
      mesh.geometry = geo;
      mesh.material = mat;
    });
  }
}
