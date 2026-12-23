import * as THREE from 'three';
import { isStageLevel, type GroundTexture, type KatamariLevelDef, type LevelGroundDef, type LevelSurfaceDef } from '@jeffscottward/katamari-schema';
import { surfaceTopAt } from '../sim/simulation.js';
import { WATER_DROP_M, insidePolygon, roundTopAt } from '../sim/terrain.js';
import { createStageMaterial, createWaterMaterial, textureIndex } from './stage-material.js';

type P2 = readonly [number, number];

/** Side of the squares that scenery is merged in, so that squares outside the view cost nothing. */
const CHUNK_M = 16;
const LAYER_M = 0.006;
const RINGS = 12;
const SEGMENTS = 40;

/** Collects triangles with a color and a pattern, and makes one mesh of them. */
class Batch {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly textures: number[] = [];

  get empty(): boolean {
    return this.positions.length === 0;
  }

  triangle(a: readonly number[], b: readonly number[], c: readonly number[], color: THREE.Color, tex: number): void {
    this.positions.push(a[0]!, a[1]!, a[2]!, b[0]!, b[1]!, b[2]!, c[0]!, c[1]!, c[2]!);
    for (let i = 0; i < 3; i += 1) {
      this.colors.push(color.r, color.g, color.b);
      this.textures.push(tex);
    }
  }

  quad(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], color: THREE.Color, tex: number): void {
    this.triangle(a, b, c, color, tex);
    this.triangle(a, c, d, color, tex);
  }

  /** Adds a loaded model. The name of a material can carry a pattern: `tex:brick`. */
  model(root: THREE.Object3D, matrix: THREE.Matrix4): void {
    root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const tex = textureIndex(/^tex:([a-z]+)/.exec(mat.name)?.[1] as GroundTexture | undefined);
      const pos = mesh.geometry.getAttribute('position');
      const index = mesh.geometry.getIndex();
      const full = matrix.clone().multiply(mesh.matrixWorld);
      const count = index ? index.count : pos.count;
      for (let i = 0; i < count; i += 1) {
        v.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(full);
        this.positions.push(v.x, v.y, v.z);
        this.colors.push(mat.color.r, mat.color.g, mat.color.b);
        this.textures.push(tex);
      }
    });
  }

  mesh(material: THREE.Material, castShadow: boolean): THREE.Mesh {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.setAttribute('aTex', new THREE.Float32BufferAttribute(this.textures, 1));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

const ellipse = (s: LevelSurfaceDef, k: number, segments = SEGMENTS): P2[] =>
  Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * Math.PI * 2;
    return [s.position[0] + Math.cos(a) * s.size[0] * 0.5 * k, s.position[2] + Math.sin(a) * s.size[2] * 0.5 * k];
  });

/** The outline moved outwards by `width`, with mitred corners. */
export function offsetOutline(points: readonly P2[], width: number): P2[] {
  let area = 0;
  points.forEach(([x, z], i) => {
    const [nx, nz] = points[(i + 1) % points.length]!;
    area += x * nz - nx * z;
  });
  const side = area > 0 ? 1 : -1;
  const normal = (a: P2, b: P2): P2 => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [((b[1] - a[1]) / l) * side, (-(b[0] - a[0]) / l) * side];
  };
  return points.map((p, i) => {
    const n1 = normal(points[(i - 1 + points.length) % points.length]!, p);
    const n2 = normal(p, points[(i + 1) % points.length]!);
    const [mx, mz] = [n1[0] + n2[0], n1[1] + n2[1]];
    const k = width / Math.max(0.35, (mx * mx + mz * mz) / 2);
    return [p[0] + mx * k, p[1] + mz * k];
  });
}

/** A stage that brings its own ground, painted lines and scenery. */
export class StageSet {
  readonly group = new THREE.Group();
  /** Meshes that a photo style can cover, with the name of what they show. */
  readonly parts: Array<{ mesh: THREE.Mesh; tag: string }> = [];
  private readonly material = createStageMaterial();
  private readonly time = { value: 0 };
  private readonly water = createWaterMaterial(this.time);

  constructor(level: KatamariLevelDef, models: ReadonlyMap<string, THREE.Object3D>) {
    this.buildGround(level);
    this.buildLines(level);
    this.buildScenery(level, models);
    this.buildSky(level);
  }

  static isStage(level: KatamariLevelDef): boolean {
    return isStageLevel(level);
  }

  /** Model names that a level draws. */
  static modelsOf(level: KatamariLevelDef): string[] {
    const names = [...(level.scenery ?? []).map((s) => s.model), ...level.surfaces.flatMap((s) => (s.model ? [s.model] : []))];
    return [...new Set(names)];
  }

  update(timeSec: number): void {
    this.time.value = timeSec;
  }

  /** One mesh of a scenery model in its own coordinates, for things that move. */
  movingModel(root: THREE.Object3D): THREE.Object3D {
    const batch = new Batch();
    batch.model(root, new THREE.Matrix4());
    const mesh = batch.mesh(this.material, true);
    mesh.matrixAutoUpdate = true;
    return mesh;
  }

  private add(batch: Batch, tag: string, castShadow: boolean): void {
    if (batch.empty) return;
    const mesh = batch.mesh(this.material, castShadow);
    this.group.add(mesh);
    this.parts.push({ mesh, tag });
  }

  private buildGround(level: KatamariLevelDef): void {
    const ponds = level.surfaces.filter((s) => s.kind === 'pond');
    const byTexture = new Map<GroundTexture, Batch>();
    const batchOf = (t: GroundTexture) => {
      if (!byTexture.has(t)) byTexture.set(t, new Batch());
      return byTexture.get(t)!;
    };
    const kerbs = new Batch();
    // A level with a hill or scenery but no painted ground keeps its plain floor.
    const floors: LevelGroundDef[] = level.surfaces.filter((s) => s.kind === 'floor').map((s) => {
      const [[x, y, z], [w, h, d]] = [s.position, s.size];
      const points: Array<[number, number]> = [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
      return { texture: s.texture ?? 'plain', color: s.color, points, y: y + h / 2 };
    });
    for (const g of level.ground?.length ? level.ground : floors) {
      const color = new THREE.Color(g.color);
      const y = (g.y ?? 0) + (g.layer ?? 0) * LAYER_M;
      const holes = Math.abs(g.y ?? 0) > 0.01 ? [] : ponds
        .map((s) => ellipse(s, 1))
        .filter((ring) => ring.every(([x, z]) => insidePolygon(g.points, x, z)));
      const v2 = (pts: readonly P2[]) => pts.map(([x, z]) => new THREE.Vector2(x, z));
      const contour = v2(g.points);
      if (THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
      const rings = holes.map((h) => {
        const r = v2(h);
        if (!THREE.ShapeUtils.isClockWise(r)) r.reverse();
        return r;
      });
      const all = [...contour, ...rings.flat()];
      const batch = batchOf(g.texture);
      const at = (i: number) => [all[i]!.x, y, all[i]!.y];
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, rings) as Array<[number, number, number]>) {
        // Counter-clockwise in x and z looks down; turn it to look up.
        batch.triangle(at(a), at(c), at(b), color, textureIndex(g.texture));
      }
      if (g.border) this.buildKerb(kerbs, g.points, g.y ?? 0, g.border);
    }
    for (const s of level.surfaces) {
      if (s.kind === 'hill' || s.kind === 'pond') this.buildRound(batchOf(s.texture ?? 'grass'), s);
    }
    for (const [texture, batch] of byTexture) this.add(batch, texture, false);
    this.add(kerbs, 'plain', false);
    for (const s of ponds) {
      // Where the bed is deeper than the water level.
      const k = Math.sqrt(1 - Math.sqrt(Math.min(1, WATER_DROP_M / s.size[1])));
      const batch = new Batch();
      const y = s.position[1] + s.size[1] / 2 - WATER_DROP_M;
      const ring = ellipse(s, k + 0.01);
      ring.forEach(([x, z], i) => {
        const [nx, nz] = ring[(i + 1) % ring.length]!;
        batch.triangle([s.position[0], y, s.position[2]], [nx, y, nz], [x, y, z], new THREE.Color(1, 1, 1), 0);
      });
      const mesh = batch.mesh(this.water, false);
      this.group.add(mesh);
    }
  }

  private buildKerb(batch: Batch, points: readonly P2[], base: number, border: { widthM: number; heightM: number; color: string }): void {
    const outer = offsetOutline(points, border.widthM);
    const color = new THREE.Color(border.color);
    const top = base + border.heightM;
    points.forEach((p, i) => {
      const j = (i + 1) % points.length;
      const [a, b, c, d] = [p, points[j]!, outer[j]!, outer[i]!];
      const up = [a, b, c, d].map(([x, z]) => [x, top, z]);
      const down = [a, b, c, d].map(([x, z]) => [x, base, z]);
      const flip = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) > 0;
      const face = (q: number[][]) =>
        flip ? batch.quad(q[3]!, q[2]!, q[1]!, q[0]!, color, 0) : batch.quad(q[0]!, q[1]!, q[2]!, q[3]!, color, 0);
      face([up[0]!, up[1]!, up[2]!, up[3]!]);
      face([down[0]!, down[1]!, up[1]!, up[0]!]);
      face([up[3]!, up[2]!, down[2]!, down[3]!]);
    });
  }

  private buildRound(batch: Batch, s: LevelSurfaceDef): void {
    const color = new THREE.Color(s.color);
    const tex = textureIndex(s.texture ?? 'grass');
    // A hill lies over the ground below it; the edge of a pond meets the hole in the ground.
    const lift = s.kind === 'hill' ? 5 * LAYER_M : 0;
    const at = (ring: number, seg: number) => {
      const k = ring / RINGS;
      const a = (seg / SEGMENTS) * Math.PI * 2;
      const x = s.position[0] + Math.cos(a) * s.size[0] * 0.5 * k;
      const z = s.position[2] + Math.sin(a) * s.size[2] * 0.5 * k;
      return [x, roundTopAt(s, x, z) + (k === 1 ? 0 : lift), z];
    };
    for (let r = 0; r < RINGS; r += 1) {
      for (let i = 0; i < SEGMENTS; i += 1) {
        batch.triangle(at(r + 1, i), at(r, i + 1), at(r + 1, i + 1), color, tex);
        if (r > 0) batch.triangle(at(r + 1, i), at(r, i), at(r, i + 1), color, tex);
      }
    }
  }

  private buildLines(level: KatamariLevelDef): void {
    const batch = new Batch();
    const still = level.surfaces.filter((s) => !s.motion);
    const heightAt = (x: number, z: number) => surfaceTopAt(still, x, z).y + 6 * LAYER_M;
    for (const line of level.lines ?? []) {
      const color = new THREE.Color(line.color);
      const points = line.closed ? [...line.points, line.points[0]!] : line.points;
      let walked = 0;
      for (let i = 1; i < points.length; i += 1) {
        const [ax, az] = points[i - 1]!;
        const [bx, bz] = points[i]!;
        const length = Math.hypot(bx - ax, bz - az);
        if (length < 1e-6) continue;
        const [ux, uz] = [(bx - ax) / length, (bz - az) / length];
        const step = line.dashM ?? 0.7;
        const half = line.widthM / 2;
        // Lines reach half a width past each corner, so corners have no gap.
        const reach = line.dashM ? 0 : half * 0.8;
        for (let t = -reach; t < length + reach - 1e-6; t += step) {
          if (line.dashM && Math.round((walked + t) / step) % 2 === 1) continue;
          const end = Math.min(length + reach, t + step);
          const corner = (d: number, side: number) => {
            const x = ax + ux * d - uz * side;
            const z = az + uz * d + ux * side;
            return [x, heightAt(x, z), z];
          };
          batch.quad(corner(t, -half), corner(t, half), corner(end, half), corner(end, -half), color, 0);
        }
        walked += length;
      }
    }
    this.add(batch, 'plain', false);
  }

  private buildScenery(level: KatamariLevelDef, models: ReadonlyMap<string, THREE.Object3D>): void {
    const chunks = new Map<string, Batch>();
    const chunkAt = (x: number, z: number) => {
      const key = `${Math.floor(x / CHUNK_M)},${Math.floor(z / CHUNK_M)}`;
      if (!chunks.has(key)) chunks.set(key, new Batch());
      return chunks.get(key)!;
    };
    const matrix = new THREE.Matrix4();
    const up = new THREE.Vector3(0, 1, 0);
    for (const s of level.scenery ?? []) {
      const model = models.get(s.model);
      if (!model) continue;
      const scale = Array.isArray(s.scale) ? new THREE.Vector3(...s.scale) : new THREE.Vector3().setScalar(s.scale ?? 1);
      matrix.compose(new THREE.Vector3(...s.position), new THREE.Quaternion().setFromAxisAngle(up, s.rotationY ?? 0), scale);
      chunkAt(s.position[0], s.position[2]).model(model, matrix);
    }
    for (const s of level.surfaces) {
      if (s.hidden || (s.model && models.has(s.model)) || s.motion || !['platform', 'wall', 'ramp', 'rug', 'decor'].includes(s.kind)) continue;
      this.buildBox(chunkAt(s.position[0], s.position[2]), s);
    }
    for (const batch of chunks.values()) this.add(batch, 'scenery', true);
  }

  private buildBox(batch: Batch, s: LevelSurfaceDef): void {
    const [cx, cy, cz] = s.position;
    const [hx, hy, hz] = [s.size[0] / 2, s.size[1] / 2, s.size[2] / 2];
    const color = new THREE.Color(s.color);
    const tex = textureIndex(s.texture);
    const dir = s.rampDirection;
    const topY = (x: number, z: number) => {
      if (s.kind !== 'ramp') return hy;
      const high = dir === '+x' ? x > 0 : dir === '-x' ? x < 0 : dir === '+z' ? z > 0 : z < 0;
      return high ? hy : -hy;
    };
    const p = (x: number, z: number, top: boolean) => [cx + x * hx, cy + (top ? topY(x, z) : -hy), cz + z * hz];
    const corners: P2[] = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
    batch.quad(...(corners.map(([x, z]) => p(x, z, true)) as [number[], number[], number[], number[]]), color, tex);
    corners.forEach(([x, z], i) => {
      const [nx, nz] = corners[(i + 1) % 4]!;
      batch.quad(p(x, z, false), p(nx, nz, false), p(nx, nz, true), p(x, z, true), color, tex);
    });
  }

  private buildSky(level: KatamariLevelDef): void {
    const geo = new THREE.SphereGeometry(120, 24, 12);
    const top = new THREE.Color(level.skyColor);
    const low = new THREE.Color('#f4f1e6').lerp(top, 0.25);
    const pos = geo.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i += 1) {
      const h = Math.max(0, Math.min(1, pos.getY(i) / 70));
      low.clone().lerp(top, Math.sqrt(h)).toArray(colors, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
    sky.renderOrder = -10;
    // It goes with the camera, so that it never leaves the far limit of the view.
    sky.frustumCulled = false;
    sky.onBeforeRender = (_renderer, _scene, camera) => {
      sky.matrixWorld.makeTranslation(camera.matrixWorld.elements[12], 0, camera.matrixWorld.elements[14]);
    };
    this.group.add(sky);
  }
}
