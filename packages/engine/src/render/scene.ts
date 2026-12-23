import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { KatamariLevelDef, LevelSurfaceDef } from '@katamari/schema';
import type { ContentRegistry, GltfAssetSource } from '../content/registry.js';
import type { ExplorationGrid } from '../sim/exploration.js';
import type { KatamariSnapshot, SimulationEvent, WorldItemState } from '../sim/simulation.js';
import type { AutomapViewState } from './automap-scene.js';
import { PauseAutomapScene } from './automap-scene.js';
import { KatamariCameraController } from './camera.js';
import { CharacterAnimator } from './character-animator.js';

interface BurstEffect {
  mesh: THREE.Mesh;
  age: number;
  lifetime: number;
  velocity: THREE.Vector3;
  growSpeed: number;
}

/**
 * Pure Three.js renderer for Katamari Web.
 * Loads real GLTF 2.0 assets from ContentRegistry, parents stuck meshes directly
 * onto the rolling katamari group, animates the stiff-rig pusher, and renders FX.
 */
export class KatamariSceneRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly cameraController: KatamariCameraController;
  readonly automapScene: PauseAutomapScene;
  readonly characterAnimator = new CharacterAnimator();

  private readonly loader = new GLTFLoader();
  private readonly gltfTemplateCache = new Map<string, THREE.Group>();
  private readonly worldItemMeshes = new Map<string, THREE.Object3D>();
  private readonly attachedIds = new Set<string>();
  private readonly ownedFallbackMeshes: THREE.Object3D[] = [];
  private readonly levelGroup = new THREE.Group();
  private readonly itemsGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();
  private readonly effects: BurstEffect[] = [];

  private readonly katamariGroup = new THREE.Group();
  private readonly katamariCoreGroup = new THREE.Group();
  private readonly pusherPivot = new THREE.Group();
  private readonly auraRingMesh: THREE.Mesh;
  private readonly auraRingMat: THREE.MeshBasicMaterial;
  private pusherModel: THREE.Object3D | null = null;
  private activeCharacterId: string | null = null;
  private levelLoadToken = 0;
  private charLoadToken = 0;
  private disposed = false;
  private dashTrailAccum = 0;
  private visualTimeSec = 0;
  private contextLostHandler: ((e: Event) => void) | null = null;

  // Shared FX geometries
  private readonly ringGeo = new THREE.RingGeometry(0.06, 0.1, 16);
  private readonly puffGeo = new THREE.DodecahedronGeometry(0.055, 0);
  private readonly auraGeo = new THREE.RingGeometry(1.15, 1.38, 28);

  constructor(container: HTMLElement) {
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.contextLostHandler = (e: Event) => {
      e.preventDefault();
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.contextLostHandler, false);

    this.scene = new THREE.Scene();
    this.cameraController = new KatamariCameraController(width / height);
    this.automapScene = new PauseAutomapScene(width / height);

    this.auraRingMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    });
    this.auraRingMesh = new THREE.Mesh(this.auraGeo, this.auraRingMat);
    this.auraRingMesh.rotation.x = -Math.PI / 2;
    this.auraRingMesh.visible = false;

    this.scene.add(this.levelGroup);
    this.scene.add(this.itemsGroup);
    this.scene.add(this.katamariGroup);
    this.scene.add(this.pusherPivot);
    this.scene.add(this.auraRingMesh);
    this.scene.add(this.fxGroup);

    this.buildCoreBallVisual();
  }

  private buildCoreBallVisual(): void {
    // Stylized low-poly two-tone faceted core so rolling rotation reads clearly
    const coreGeo = new THREE.DodecahedronGeometry(1, 1);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      roughness: 0.55,
      metalness: 0.05,
      flatShading: true,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.castShadow = true;
    coreMesh.receiveShadow = true;
    this.katamariCoreGroup.add(coreMesh);

    // Decorative gold equatorial belt + crimson cap accents
    const bandGeo = new THREE.TorusGeometry(0.95, 0.11, 6, 14);
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.4,
      metalness: 0.15,
      flatShading: true,
    });
    const band1 = new THREE.Mesh(bandGeo, bandMat);
    band1.castShadow = true;
    this.katamariCoreGroup.add(band1);

    const band2 = new THREE.Mesh(bandGeo, bandMat);
    band2.rotation.x = Math.PI / 2;
    band2.castShadow = true;
    this.katamariCoreGroup.add(band2);

    const dotGeo = new THREE.IcosahedronGeometry(0.24, 0);
    const dotMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      roughness: 0.45,
      flatShading: true,
    });
    for (const [x, y, z] of [
      [0, 0.92, 0],
      [0, -0.92, 0],
      [0.92, 0, 0],
      [-0.92, 0, 0],
      [0, 0, 0.92],
      [0, 0, -0.92],
    ]) {
      const dot = new THREE.Mesh(dotGeo, dotMat);
      dot.position.set(x!, y!, z!);
      this.katamariCoreGroup.add(dot);
    }

    this.katamariGroup.add(this.katamariCoreGroup);
  }

  private async loadGltfTemplate(cacheKey: string, source: GltfAssetSource): Promise<THREE.Group> {
    const cached = this.gltfTemplateCache.get(cacheKey);
    if (cached) return cached;

    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      if (typeof source === 'string') {
        this.loader.load(source, resolve, undefined, reject);
      } else {
        this.loader.parse(JSON.stringify(source), '', resolve, reject);
      }
    });

    gltf.scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (mesh.material && !Array.isArray(mesh.material)) {
          const mat = mesh.material as THREE.MeshStandardMaterial;
          if ('flatShading' in mat) {
            mat.flatShading = true;
            mat.needsUpdate = true;
          }
        }
      }
    });

    if (this.disposed) {
      this.disposeGroupResources(gltf.scene);
      return gltf.scene;
    }
    this.gltfTemplateCache.set(cacheKey, gltf.scene);
    return gltf.scene;
  }

  async loadLevel(
    level: KatamariLevelDef,
    items: readonly WorldItemState[],
    registry: ContentRegistry,
    characterId?: string,
  ): Promise<void> {
    const token = ++this.levelLoadToken;

    // Preload unique GLTF object templates BEFORE clearing/mutating live scene groups
    const uniqueObjIds = Array.from(new Set(items.map((it) => it.objectId)));
    await Promise.all(
      uniqueObjIds.map(async (objectId) => {
        const src = registry.resolveObjectGltf(objectId);
        if (src) {
          await this.loadGltfTemplate(`obj::${objectId}`, src);
        }
      }),
    );
    if (this.disposed || token !== this.levelLoadToken) return;

    this.clearLevel();
    this.automapScene.invalidate();

    // Derive fog, shadow frustum, and floor grid dynamically from level.bounds
    const spanX = Math.max(12, level.bounds.maxX - level.bounds.minX);
    const spanZ = Math.max(12, level.bounds.maxZ - level.bounds.minZ);
    const maxSpan = Math.max(spanX, spanZ);
    const cx = (level.bounds.minX + level.bounds.maxX) * 0.5;
    const cz = (level.bounds.minZ + level.bounds.maxZ) * 0.5;

    // Sky & atmospheric lighting
    this.scene.background = new THREE.Color(level.skyColor);
    this.scene.fog = new THREE.Fog(level.skyColor, maxSpan * 0.9, maxSpan * 2.4);

    const hemi = new THREE.HemisphereLight(
      new THREE.Color(level.lighting.ambientColor),
      new THREE.Color('#c28b5b'),
      level.lighting.ambientIntensity,
    );
    this.levelGroup.add(hemi);

    const sun = new THREE.DirectionalLight(
      new THREE.Color(level.lighting.sunColor),
      level.lighting.sunIntensity,
    );
    sun.position.set(...level.lighting.sunPosition);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = Math.max(52, maxSpan * 2.2);
    const d = maxSpan * 0.65;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.levelGroup.add(sun);

    // Build stylized room surfaces (floors, rugs, platforms, true wedge ramps, walls, windows)
    for (const surface of level.surfaces) {
      this.levelGroup.add(this.createSurfaceMesh(surface));
    }

    // Subtle floor grid accent lines scaled dynamically to level bounds
    const gridDivs = Math.max(12, Math.round(maxSpan));
    const gridHelper = new THREE.GridHelper(maxSpan, gridDivs, 0xc79563, 0xd8a877);
    gridHelper.position.set(cx, 0.003, cz);
    const gridMats = Array.isArray(gridHelper.material)
      ? gridHelper.material
      : [gridHelper.material];
    for (const m of gridMats) {
      m.transparent = true;
      m.opacity = 0.22;
    }
    this.levelGroup.add(gridHelper);

    // Spawn item instances from preloaded templates
    for (const item of items) {
      const template = this.gltfTemplateCache.get(`obj::${item.objectId}`);
      let meshObj: THREE.Object3D;
      if (template) {
        meshObj = template.clone(true);
      } else {
        // Fallback geometric primitive if a pack object omits GLTF in a custom test
        const fallback = new THREE.Mesh(
          new THREE.BoxGeometry(item.radiusM * 2, item.radiusM * 2, item.radiusM * 2),
          new THREE.MeshStandardMaterial({ color: 0xf43f5e, flatShading: true }),
        );
        fallback.castShadow = true;
        fallback.receiveShadow = true;
        this.ownedFallbackMeshes.push(fallback);
        meshObj = fallback;
      }
      const scale = (item.def.model.scale ?? 1) * item.scaleMultiplier;
      meshObj.scale.setScalar(scale);
      meshObj.position.set(item.position.x, item.position.y, item.position.z);
      meshObj.rotation.y = item.rotationY;

      this.worldItemMeshes.set(item.instanceId, meshObj);
      this.itemsGroup.add(meshObj);
    }

    // Load requested or default playable rigged character
    const targetCharId = characterId ?? this.activeCharacterId ?? registry.getAllCharacters()[0]?.id;
    if (targetCharId) {
      await this.setCharacter(targetCharId, registry);
      if (this.disposed || token !== this.levelLoadToken) return;
    }

    this.cameraController.reset();
  }

  /** Hot-swaps the active rigged pusher character without reloading the level. */
  async setCharacter(characterId: string, registry: ContentRegistry): Promise<void> {
    const token = ++this.charLoadToken;
    const def = registry.getCharacter(characterId) ?? registry.getAllCharacters()[0];
    if (!def) return;
    const charSrc = registry.resolveCharacterGltf(def.id);
    if (!charSrc) return;
    const charTpl = await this.loadGltfTemplate(`char::${def.id}`, charSrc);
    if (this.disposed || token !== this.charLoadToken) return;
    if (this.pusherModel) {
      this.pusherPivot.remove(this.pusherModel);
      this.pusherModel = null;
    }
    this.pusherModel = charTpl.clone(true);
    this.pusherModel.rotation.y = Math.PI;
    this.pusherPivot.add(this.pusherModel);
    this.characterAnimator.bind(this.pusherModel, def.rigStyle);
    this.activeCharacterId = def.id;
  }

  getActiveCharacterId(): string | null {
    return this.activeCharacterId;
  }

  clearFx(): void {
    for (const fx of this.effects) {
      this.fxGroup.remove(fx.mesh);
      (fx.mesh.material as THREE.Material).dispose();
    }
    this.effects.length = 0;
    this.fxGroup.clear();
    this.dashTrailAccum = 0;
    this.auraRingMesh.visible = false;
  }

  private createSurfaceMesh(surface: LevelSurfaceDef): THREE.Object3D {
    const [sx, sy, sz] = surface.size;
    const [px, py, pz] = surface.position;
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(surface.color),
      roughness: surface.kind === 'decor' ? 0.2 : 0.78,
      metalness: surface.kind === 'decor' ? 0.1 : 0.02,
      flatShading: true,
    });

    if (surface.kind === 'ramp') {
      return this.createRampWedge(sx, sy, sz, px, py, pz, surface.rampDirection ?? '+x', mat);
    }

    const geo = new THREE.BoxGeometry(sx, sy, sz);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(px, py, pz);
    mesh.receiveShadow = true;
    mesh.castShadow = surface.kind === 'platform' || surface.kind === 'wall';
    return mesh;
  }

  private createRampWedge(
    sx: number,
    sy: number,
    sz: number,
    px: number,
    py: number,
    pz: number,
    dir: '+x' | '-x' | '+z' | '-z',
    mat: THREE.Material,
  ): THREE.Mesh {
    // Create a triangular prism in local space rising along +X from -L/2 to +L/2, then orient
    const isX = dir === '+x' || dir === '-x';
    const len = isX ? sx : sz;
    const width = isX ? sz : sx;

    const shape = new THREE.Shape();
    shape.moveTo(-len / 2, -sy / 2);
    shape.lineTo(len / 2, -sy / 2);
    shape.lineTo(len / 2, sy / 2);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: false,
    });
    geo.translate(0, 0, -width / 2);

    const mesh = new THREE.Mesh(geo, mat);
    if (dir === '-x') mesh.rotation.y = Math.PI;
    else if (dir === '+z') mesh.rotation.y = -Math.PI / 2;
    else if (dir === '-z') mesh.rotation.y = Math.PI / 2;

    mesh.position.set(px, py, pz);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    return mesh;
  }

  private disposeGroupResources(group: THREE.Object3D): void {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          for (const m of obj.material) m.dispose();
        } else {
          obj.material?.dispose();
        }
      } else if (obj instanceof THREE.Light) {
        obj.dispose();
      }
    });
  }

  private clearLevel(): void {
    for (const fx of this.effects) {
      this.fxGroup.remove(fx.mesh);
      (fx.mesh.material as THREE.Material).dispose();
    }
    this.effects.length = 0;
    this.fxGroup.clear();

    this.disposeGroupResources(this.levelGroup);
    this.levelGroup.clear();

    for (const fallback of this.ownedFallbackMeshes) {
      this.disposeGroupResources(fallback);
    }
    this.ownedFallbackMeshes.length = 0;
    this.itemsGroup.clear();

    // Remove previously attached stuck meshes from katamariGroup (keep katamariCoreGroup)
    for (const id of this.attachedIds) {
      const obj = this.worldItemMeshes.get(id);
      if (obj) this.katamariGroup.remove(obj);
    }
    this.attachedIds.clear();
    this.worldItemMeshes.clear();

    if (this.pusherModel) {
      this.pusherPivot.remove(this.pusherModel);
      this.pusherModel = null;
    }
    this.characterAnimator.clear();
    this.auraRingMesh.visible = false;
  }

  sync(
    snapshot: KatamariSnapshot,
    items: readonly WorldItemState[],
    events: readonly SimulationEvent[],
    level: KatamariLevelDef,
    dtSec: number,
  ): void {
    this.visualTimeSec += Math.min(0.05, Math.max(0.001, dtSec));

    // 1. Update katamari transform (including lumpy vertical rolling bounce!)
    this.katamariGroup.position.set(
      snapshot.position.x,
      snapshot.position.y + snapshot.lumpyLiftM,
      snapshot.position.z,
    );
    this.katamariGroup.quaternion.set(
      snapshot.quaternion.x,
      snapshot.quaternion.y,
      snapshot.quaternion.z,
      snapshot.quaternion.w,
    );
    this.katamariCoreGroup.scale.setScalar(snapshot.coreRadiusM);

    // 2. Sync world vs stuck vs consumed meshes
    for (const item of items) {
      const obj = this.worldItemMeshes.get(item.instanceId);
      if (!obj) continue;

      if (item.state === 'consumed') {
        obj.visible = false;
        if (this.attachedIds.has(item.instanceId)) {
          this.katamariGroup.remove(obj);
          this.itemsGroup.add(obj);
          this.attachedIds.delete(item.instanceId);
        }
        continue;
      }

      obj.visible = true;
      if (item.state === 'stuck') {
        if (!this.attachedIds.has(item.instanceId)) {
          this.itemsGroup.remove(obj);
          this.katamariGroup.add(obj);
          this.attachedIds.add(item.instanceId);
        }
        obj.position.set(item.localPos.x, item.localPos.y, item.localPos.z);
        obj.quaternion.set(
          item.localQuat.x,
          item.localQuat.y,
          item.localQuat.z,
          item.localQuat.w,
        );
      } else {
        if (this.attachedIds.has(item.instanceId)) {
          this.katamariGroup.remove(obj);
          this.itemsGroup.add(obj);
          this.attachedIds.delete(item.instanceId);
        }
        const isPowerUp = Boolean(item.def.powerUp);
        const isEasterEgg = Boolean(item.def.easterEgg);
        const floatY = isPowerUp
          ? 0.14 + Math.sin(this.visualTimeSec * 3.4 + item.position.x) * 0.06
          : isEasterEgg
            ? Math.sin(this.visualTimeSec * 2.8 + item.position.z) * 0.03
            : 0;
        obj.position.set(item.position.x, item.position.y + floatY, item.position.z);
        const spinY = isPowerUp
          ? this.visualTimeSec * 2.1
          : isEasterEgg
            ? item.rotationY + this.visualTimeSec * 1.1
            : item.rotationY;
        obj.rotation.set(0, spinY, 0);
      }
    }

    // 3. Animate hierarchical rigged pusher behind the ball (stiff or articulated + 180 flip!)
    this.characterAnimator.update(this.pusherPivot, snapshot, dtSec);

    // 4. Power-up aura ring around the katamari
    const topPower = snapshot.activePowerUps[0];
    if (topPower) {
      this.auraRingMesh.visible = true;
      const auraColor =
        topPower.kind === 'magnet'
          ? 0x22d3ee
          : topPower.kind === 'turbo'
            ? 0xfbbf24
            : 0xf43f5e;
      this.auraRingMat.color.setHex(auraColor);
      this.auraRingMat.opacity = 0.55 + Math.sin(this.visualTimeSec * 8) * 0.2;
      const auraScale = snapshot.compositeRadiusM * (1.2 + Math.sin(this.visualTimeSec * 6) * 0.08);
      this.auraRingMesh.scale.setScalar(Math.max(0.14, auraScale));
      this.auraRingMesh.position.set(
        snapshot.position.x,
        snapshot.position.y - snapshot.coreRadiusM + 0.03,
        snapshot.position.z,
      );
      this.auraRingMesh.rotation.z = this.visualTimeSec * 2.2;
    } else {
      this.auraRingMesh.visible = false;
    }

    // 5. Spawn arcade FX for simulation events
    for (const ev of events) {
      if (ev.type === 'pickup') {
        this.spawnRingBurst(ev.position, 0xfacc15, 0.9 + (ev.sizeCm ?? 5) * 0.04);
      } else if (ev.type === 'bump') {
        this.cameraController.addShake((ev.intensity ?? 0.4) * 0.5);
        this.spawnDustPuffs(ev.position, 0xfef3c7, 3);
      } else if (ev.type === 'knockoff') {
        this.cameraController.addShake(0.95);
        this.spawnRingBurst(ev.position, 0xf43f5e, 1.8);
        this.spawnDustPuffs(ev.position, 0xfda4af, 6);
      } else if (ev.type === 'dash') {
        this.spawnRingBurst(ev.position, 0x38bdf8, 1.5);
      } else if (ev.type === 'powerUpStart') {
        const pHex =
          ev.powerUpKind === 'magnet' ? 0x22d3ee : ev.powerUpKind === 'turbo' ? 0xfbbf24 : 0xf43f5e;
        this.spawnRingBurst(ev.position, pHex, 2.4);
        this.spawnDustPuffs(ev.position, pHex, 6);
      } else if (ev.type === 'easterEgg') {
        this.spawnRingBurst(ev.position, 0xfacc15, 3.0);
        this.spawnDustPuffs(ev.position, 0xfef08a, 10);
      } else if (ev.type === 'milestone') {
        this.spawnRingBurst(ev.position, 0x34d399, 2.2);
      } else if (ev.type === 'goalReached' || ev.type === 'missionComplete') {
        this.spawnRingBurst(ev.position, 0x34d399, 3.2);
        this.spawnDustPuffs(ev.position, 0xfacc15, 10);
      }
    }

    // Dash / Turbo trail puffs
    const turboActive = snapshot.activePowerUps.some((p) => p.kind === 'turbo');
    if (snapshot.dashActive || snapshot.dashCharge > 0.2 || (turboActive && snapshot.speedMps > 0.6)) {
      this.dashTrailAccum += dtSec;
      if (this.dashTrailAccum >= 0.055) {
        this.dashTrailAccum = 0;
        const color = snapshot.dashActive || turboActive ? 0xf59e0b : 0x38bdf8;
        this.spawnDustPuffs(
          {
            x: snapshot.position.x,
            y: snapshot.position.y - snapshot.coreRadiusM * 0.6,
            z: snapshot.position.z,
          },
          color,
          1,
        );
      }
    }

    this.updateEffects(dtSec);

    // 6. Update camera and render frame
    this.cameraController.update(snapshot, level.bounds, dtSec);
    this.renderer.render(this.scene, this.cameraController.camera);
  }

  /** Renders a gentle orbiting scenic backdrop for Splash & Select screens (no simulation tick). */
  renderAttract(
    snapshot: KatamariSnapshot,
    items: readonly WorldItemState[],
    level: KatamariLevelDef,
    dtSec: number,
  ): void {
    this.visualTimeSec += Math.min(0.05, Math.max(0.001, dtSec));
    this.katamariGroup.position.set(snapshot.position.x, snapshot.position.y, snapshot.position.z);
    this.katamariCoreGroup.scale.setScalar(snapshot.coreRadiusM);
    this.characterAnimator.update(this.pusherPivot, snapshot, dtSec);
    for (const item of items) {
      const obj = this.worldItemMeshes.get(item.instanceId);
      if (!obj || item.state !== 'world') continue;
      if (item.def.powerUp || item.def.easterEgg) {
        obj.rotation.y = this.visualTimeSec * 1.4;
      }
    }
    this.cameraController.updateAttractOrbit(level.bounds, this.visualTimeSec);
    this.renderer.render(this.scene, this.cameraController.camera);
  }

  /** Renders the rotatable isometric 3D explored-areas-only automap inside the single WebGLRenderer. */
  renderAutomap(
    level: KatamariLevelDef,
    snapshot: KatamariSnapshot,
    items: readonly WorldItemState[],
    exploration: ExplorationGrid,
    dtSec: number,
  ): void {
    this.automapScene.render(this.renderer, level, snapshot, items, exploration, dtSec);
  }

  getAutomapState(active: boolean): AutomapViewState {
    return this.automapScene.getState(active);
  }

  private spawnRingBurst(pos: { x: number; y: number; z: number }, colorHex: number, scale: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(pos.x, pos.y + 0.03, pos.z);
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.setScalar(scale * 0.5);
    this.fxGroup.add(mesh);
    this.effects.push({
      mesh,
      age: 0,
      lifetime: 0.36,
      velocity: new THREE.Vector3(0, 0.35, 0),
      growSpeed: scale * 4.5,
    });
  }

  private spawnDustPuffs(pos: { x: number; y: number; z: number }, colorHex: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.8,
      });
      const mesh = new THREE.Mesh(this.puffGeo, mat);
      mesh.position.set(pos.x, pos.y + 0.04, pos.z);
      const a = (i / Math.max(count, 1)) * Math.PI * 2 + Math.random();
      this.fxGroup.add(mesh);
      this.effects.push({
        mesh,
        age: 0,
        lifetime: 0.42,
        velocity: new THREE.Vector3(Math.cos(a) * 0.9, 0.8 + Math.random() * 0.5, Math.sin(a) * 0.9),
        growSpeed: 1.4,
      });
    }
  }

  private updateEffects(dtSec: number): void {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i]!;
      fx.age += dtSec;
      if (fx.age >= fx.lifetime) {
        this.fxGroup.remove(fx.mesh);
        (fx.mesh.material as THREE.Material).dispose();
        this.effects.splice(i, 1);
        continue;
      }
      const t = fx.age / fx.lifetime;
      fx.mesh.position.addScaledVector(fx.velocity, dtSec);
      fx.mesh.scale.addScalar(fx.growSpeed * dtSec);
      const mat = fx.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - t) * 0.88;
    }
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(Math.max(width, 1), Math.max(height, 1));
    this.cameraController.resize(width, height);
    this.automapScene.resize(width, height);
  }

  dispose(): void {
    this.disposed = true;
    this.levelLoadToken += 1;
    this.charLoadToken += 1;
    this.clearLevel();
    this.automapScene.dispose();
    for (const template of this.gltfTemplateCache.values()) {
      this.disposeGroupResources(template);
    }
    this.gltfTemplateCache.clear();
    this.disposeGroupResources(this.katamariCoreGroup);
    this.ringGeo.dispose();
    this.puffGeo.dispose();
    this.auraGeo.dispose();
    this.auraRingMat.dispose();
    if (this.contextLostHandler) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLostHandler);
      this.contextLostHandler = null;
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }
}
