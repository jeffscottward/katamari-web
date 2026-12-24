import * as THREE from 'three';
import { DEFAULT_PICKUP_RATIO, MAX_PICKUP_RATIO, type KatamariLevelDef } from '@jeffscottward/katamari-schema';
import type { ExplorationCellMeta, ExplorationGrid } from '../sim/exploration.js';
import type { KatamariSnapshot, WorldItemState } from '../sim/simulation.js';

export interface AutomapViewState {
  active: boolean;
  azimuthRad: number;
  elevationRad: number;
  zoom: number;
  renderedFloorTiles: number;
  totalCells: number;
  exploredRatio: number;
  visibleItemPins: number;
}

const DEFAULT_AZIMUTH = Math.PI * 0.25;
const DEFAULT_ELEVATION = 0.72;
const DEFAULT_ZOOM = 1.0;

/** Height of a tile on the map. Water lies below the floor. */
export const automapTileHeight = (meta: ExplorationCellMeta | undefined) =>
  meta?.kind === 'pond' ? 0.05 : Math.max(0.14, (meta?.topY ?? 0) * 2.4 + 0.16);

/**
 * Rotatable isometric 3D automap scene rendered using the EXISTING WebGLRenderer
 * when the game is paused (zero extra WebGL contexts, zero fog leakage).
 * Renders ONLY explored cells from ExplorationGrid as instanced holographic prisms
 * plus explored item/power-up/easter-egg pins and a pulsing player beacon.
 */
export class PauseAutomapScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.OrthographicCamera;

  private readonly terrainGroup = new THREE.Group();
  private readonly pinsGroup = new THREE.Group();
  private readonly playerGroup = new THREE.Group();

  private floorInstanced: THREE.InstancedMesh | null = null;
  private pinInstanced: THREE.InstancedMesh | null = null;
  private beaconRing: THREE.Mesh;
  private beaconDot: THREE.Mesh;

  private readonly tileGeo = new THREE.BoxGeometry(0.76, 1, 0.76);
  private readonly tileMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.4,
    metalness: 0.15,
    flatShading: true,
  });
  private readonly pinGeo = new THREE.OctahedronGeometry(0.22, 0);
  private readonly pinMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  private lastBuiltLevelId = '';
  private lastBuiltVersion = -1;
  private renderedFloorTiles = 0;
  private totalCells = 0;
  private visibleItemPins = 0;
  private levelSpan = 24;
  private centerX = 0;
  private centerZ = 0;
  private aspect = 16 / 9;

  azimuthRad = DEFAULT_AZIMUTH;
  elevationRad = DEFAULT_ELEVATION;
  zoom = DEFAULT_ZOOM;
  private pulseTime = 0;

  constructor(aspect: number) {
    this.aspect = Math.max(0.4, aspect);
    this.camera = new THREE.OrthographicCamera(-12 * this.aspect, 12 * this.aspect, 12, -12, 0.1, 160);
    this.scene.background = new THREE.Color('#432352');

    const hemi = new THREE.HemisphereLight(0xffffff, 0x6d3f80, 1.7);
    const dir = new THREE.DirectionalLight(0xfff7ed, 1.5);
    dir.position.set(14, 24, 16);
    this.scene.add(hemi, dir);

    this.scene.add(this.terrainGroup);
    this.scene.add(this.pinsGroup);
    this.scene.add(this.playerGroup);

    // Player holographic katamari beacon + vertical spire
    const dotGeo = new THREE.SphereGeometry(0.42, 12, 10);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    this.beaconDot = new THREE.Mesh(dotGeo, dotMat);
    this.playerGroup.add(this.beaconDot);

    const spireGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6);
    const spireMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.85 });
    const spire = new THREE.Mesh(spireGeo, spireMat);
    spire.position.y = 1.2;
    this.playerGroup.add(spire);

    const ringGeo = new THREE.RingGeometry(0.55, 0.78, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    this.beaconRing = new THREE.Mesh(ringGeo, ringMat);
    this.beaconRing.rotation.x = -Math.PI / 2;
    this.beaconRing.position.y = 0.08;
    this.playerGroup.add(this.beaconRing);
  }

  resize(width: number, height: number): void {
    this.aspect = Math.max(width, 1) / Math.max(height, 1);
    this.updateCameraProjection();
  }

  orbit(deltaAzimuthRad: number, deltaElevationRad: number, deltaZoom = 0): void {
    this.azimuthRad = (this.azimuthRad + deltaAzimuthRad) % (Math.PI * 2);
    this.elevationRad = Math.max(0.42, Math.min(1.28, this.elevationRad + deltaElevationRad));
    if (deltaZoom !== 0) {
      this.zoom = Math.max(0.6, Math.min(2.2, this.zoom + deltaZoom));
      this.updateCameraProjection();
    }
  }

  resetView(): void {
    this.azimuthRad = DEFAULT_AZIMUTH;
    this.elevationRad = DEFAULT_ELEVATION;
    this.zoom = DEFAULT_ZOOM;
    this.updateCameraProjection();
  }

  private updateCameraProjection(): void {
    // On narrow portrait viewports (aspect < 1), keep horizontal span wide enough to frame explored area
    const portraitBoost = this.aspect < 1 ? 1 / Math.max(0.55, this.aspect) : 1;
    const frustumHalf = (this.levelSpan * 0.52 * portraitBoost) / this.zoom;
    this.camera.left = -frustumHalf * this.aspect;
    this.camera.right = frustumHalf * this.aspect;
    // The buttons are at the bottom, so the map stands above the middle.
    const lift = this.aspect < 0.8 ? 0.42 : 0.14;
    this.camera.top = frustumHalf * (1 - lift);
    this.camera.bottom = -frustumHalf * (1 + lift);
    this.camera.updateProjectionMatrix();
  }

  private rebuildExploredTerrain(level: KatamariLevelDef, exploration: ExplorationGrid): void {
    if (this.floorInstanced) {
      this.terrainGroup.remove(this.floorInstanced);
      this.floorInstanced.dispose();
      this.floorInstanced = null;
    }

    // The map shows what the player has seen, as large as it fits, and grows with it.
    const seen = new THREE.Box2();
    exploration.cells.forEach((cell, i) => {
      if (cell !== 1) return;
      const { x, z } = exploration.getCellWorldCenter(i % exploration.cols, Math.floor(i / exploration.cols));
      seen.expandByPoint(new THREE.Vector2(x, z));
    });
    if (seen.isEmpty()) seen.set(new THREE.Vector2(level.bounds.minX, level.bounds.minZ), new THREE.Vector2(level.bounds.maxX, level.bounds.maxZ));
    this.centerX = (seen.min.x + seen.max.x) / 2;
    this.centerZ = (seen.min.y + seen.max.y) / 2;
    this.levelSpan = Math.max((seen.max.x - seen.min.x) * 1.45, (seen.max.y - seen.min.y) * 1.45, 14);
    this.totalCells = exploration.totalCells;
    this.updateCameraProjection();

    const count = exploration.exploredCount;
    this.renderedFloorTiles = count;
    if (count === 0) return;

    const inst = new THREE.InstancedMesh(this.tileGeo, this.tileMat, count);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    let writeIdx = 0;
    const tileScaleXZ = exploration.cellSizeM / 0.8;
    for (let r = 0; r < exploration.rows; r++) {
      for (let c = 0; c < exploration.cols; c++) {
        const cellIdx = r * exploration.cols + c;
        if (exploration.cells[cellIdx] !== 1) continue;

        const meta = exploration.meta[cellIdx];
        const center = exploration.getCellWorldCenter(c, r);
        const h = automapTileHeight(meta);

        dummy.position.set(center.x, h * 0.5, center.z);
        dummy.scale.set(tileScaleXZ, h, tileScaleXZ);
        dummy.updateMatrix();
        inst.setMatrixAt(writeIdx, dummy.matrix);

        if (meta?.kind === 'platform') {
          color.set('#34d399');
        } else if (meta?.kind === 'ramp') {
          color.set('#fbbf24');
        } else if (meta?.kind === 'launcher') {
          color.set('#f472b6');
        } else if (meta?.kind === 'rug') {
          color.set('#7fb2e0');
        } else if (meta?.kind === 'hill') {
          color.set('#84cc16');
        } else if (meta?.kind === 'pond') {
          color.set('#2563eb');
        } else {
          color.set('#ecd6a6');
        }
        inst.setColorAt(writeIdx, color);
        writeIdx += 1;
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.floorInstanced = inst;
    this.terrainGroup.add(inst);
  }

  private rebuildExploredPins(
    snapshot: KatamariSnapshot,
    items: readonly WorldItemState[],
    exploration: ExplorationGrid,
  ): void {
    if (this.pinInstanced) {
      this.pinsGroup.remove(this.pinInstanced);
      this.pinInstanced.dispose();
      this.pinInstanced = null;
    }

    const surge = snapshot.activePowerUps.find((p) => p.kind === 'size-surge');
    const eligible: Array<{ item: WorldItemState; hex: string; scale: number }> = [];
    for (const item of items) {
      if (item.state !== 'world') continue;
      if (!exploration.isPointExplored(item.position.x, item.position.z)) continue;

      if (item.def.powerUp) {
        eligible.push({ item, hex: '#22d3ee', scale: 1.55 });
      } else if (item.def.easterEgg) {
        eligible.push({ item, hex: '#facc15', scale: 1.7 });
      } else {
        const baseRatio = item.def.pickupRatioOverride ?? DEFAULT_PICKUP_RATIO;
        const effRatio = surge
          ? Math.max(baseRatio, Math.min(MAX_PICKUP_RATIO, baseRatio * surge.strength))
          : baseRatio;
        const pickable = item.sizeCm <= snapshot.diameterCm * effRatio;
        eligible.push({
          item,
          hex: pickable ? '#4ade80' : '#f43f5e',
          scale: pickable ? 0.85 : 1.05,
        });
      }
    }

    this.visibleItemPins = eligible.length;
    if (eligible.length === 0) return;

    const inst = new THREE.InstancedMesh(this.pinGeo, this.pinMat, eligible.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    for (let i = 0; i < eligible.length; i++) {
      const entry = eligible[i]!;
      const cell = exploration.worldToCell(entry.item.position.x, entry.item.position.z);
      const meta = exploration.meta[cell.row * exploration.cols + cell.col];
      const baseH = automapTileHeight(meta);
      dummy.position.set(entry.item.position.x, baseH + 0.34, entry.item.position.z);
      dummy.scale.setScalar(entry.scale);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      color.set(entry.hex);
      inst.setColorAt(i, color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.pinInstanced = inst;
    this.pinsGroup.add(inst);
  }

  /** Updates explored geometry if needed, positions the isometric camera, and renders into the shared renderer. */
  render(
    renderer: THREE.WebGLRenderer,
    level: KatamariLevelDef,
    snapshot: KatamariSnapshot,
    items: readonly WorldItemState[],
    exploration: ExplorationGrid,
    dtSec: number,
  ): void {
    this.pulseTime += Math.min(0.05, Math.max(0.001, dtSec));

    if (this.lastBuiltLevelId !== level.id || this.lastBuiltVersion !== exploration.version) {
      this.rebuildExploredTerrain(level, exploration);
      this.rebuildExploredPins(snapshot, items, exploration);
      this.lastBuiltLevelId = level.id;
      this.lastBuiltVersion = exploration.version;
    }

    const pCell = exploration.worldToCell(snapshot.position.x, snapshot.position.z);
    const pMeta = exploration.meta[pCell.row * exploration.cols + pCell.col];
    const pBaseH = automapTileHeight(pMeta);
    this.playerGroup.position.set(snapshot.position.x, pBaseH + 0.35, snapshot.position.z);

    const pulse = 1 + Math.sin(this.pulseTime * 5) * 0.22;
    this.beaconRing.scale.setScalar(pulse);
    this.beaconDot.position.y = Math.sin(this.pulseTime * 3.5) * 0.12;

    const targetX = this.centerX * 0.7 + snapshot.position.x * 0.3;
    const targetZ = this.centerZ * 0.7 + snapshot.position.z * 0.3;
    const orbitRadius = 38;
    const horiz = Math.cos(this.elevationRad) * orbitRadius;
    const camX = targetX + Math.sin(this.azimuthRad) * horiz;
    const camY = Math.sin(this.elevationRad) * orbitRadius;
    const camZ = targetZ + Math.cos(this.azimuthRad) * horiz;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(targetX, 0.3, targetZ);
    renderer.render(this.scene, this.camera);
  }

  invalidate(): void {
    this.lastBuiltVersion = -1;
  }

  getState(active: boolean): AutomapViewState {
    return {
      active,
      azimuthRad: this.azimuthRad,
      elevationRad: this.elevationRad,
      zoom: this.zoom,
      renderedFloorTiles: this.renderedFloorTiles,
      totalCells: this.totalCells,
      exploredRatio: this.totalCells > 0 ? this.renderedFloorTiles / this.totalCells : 0,
      visibleItemPins: this.visibleItemPins,
    };
  }

  dispose(): void {
    if (this.floorInstanced) {
      this.terrainGroup.remove(this.floorInstanced);
      this.floorInstanced.dispose();
      this.floorInstanced = null;
    }
    if (this.pinInstanced) {
      this.pinsGroup.remove(this.pinInstanced);
      this.pinInstanced.dispose();
      this.pinInstanced = null;
    }
    this.tileGeo.dispose();
    this.tileMat.dispose();
    this.pinGeo.dispose();
    this.pinMat.dispose();
    this.playerGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
  }
}
