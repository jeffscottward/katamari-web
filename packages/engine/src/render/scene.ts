import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { KatamariLevelDef, LevelSurfaceDef } from '@katamari/schema';
import type { ContentRegistry, GltfAssetSource } from '../content/registry.js';
import type { KatamariSnapshot, SimulationEvent, WorldItemState } from '../sim/simulation.js';
import { KatamariCameraController } from './camera.js';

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
  private pusherModel: THREE.Object3D | null = null;
  private dashTrailAccum = 0;

  // Shared FX geometries
  private readonly ringGeo = new THREE.RingGeometry(0.06, 0.1, 16);
  private readonly puffGeo = new THREE.DodecahedronGeometry(0.055, 0);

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

    this.scene = new THREE.Scene();
    this.cameraController = new KatamariCameraController(width / height);

    this.scene.add(this.levelGroup);
    this.scene.add(this.itemsGroup);
    this.scene.add(this.katamariGroup);
    this.scene.add(this.pusherPivot);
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

    this.gltfTemplateCache.set(cacheKey, gltf.scene);
    return gltf.scene;
  }

  async loadLevel(
    level: KatamariLevelDef,
    items: readonly WorldItemState[],
    registry: ContentRegistry,
  ): Promise<void> {
    this.clearLevel();

    // Sky & atmospheric warm lighting
    this.scene.background = new THREE.Color(level.skyColor);
    this.scene.fog = new THREE.Fog(level.skyColor, 20, 52);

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
    sun.shadow.camera.far = 48;
    const d = 15;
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

    // Subtle floor plank grid accent lines for joyful speed sense when rolling
    const gridHelper = new THREE.GridHelper(24, 24, 0xc79563, 0xd8a877);
    gridHelper.position.y = 0.003;
    const gridMats = Array.isArray(gridHelper.material)
      ? gridHelper.material
      : [gridHelper.material];
    for (const m of gridMats) {
      m.transparent = true;
      m.opacity = 0.25;
    }
    this.levelGroup.add(gridHelper);

    // Load unique GLTF object templates in parallel
    const uniqueObjIds = Array.from(new Set(items.map((it) => it.objectId)));
    await Promise.all(
      uniqueObjIds.map(async (objectId) => {
        const src = registry.resolveObjectGltf(objectId);
        if (src) {
          await this.loadGltfTemplate(`obj::${objectId}`, src);
        }
      }),
    );

    // Spawn item instances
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

    // Load original pusher character GLTF (Cosmic Roller)
    const characters = registry.getAllCharacters();
    const defaultChar = characters[0];
    if (defaultChar) {
      const charSrc = registry.resolveCharacterGltf(defaultChar.id);
      if (charSrc) {
        const charTpl = await this.loadGltfTemplate(`char::${defaultChar.id}`, charSrc);
        this.pusherModel = charTpl.clone(true);
        // GLTF character faces +Z by default; rotate 180° so arms push toward -Z (the ball)
        this.pusherModel.rotation.y = Math.PI;
        this.pusherPivot.add(this.pusherModel);
      }
    }

    this.cameraController.reset();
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
  }

  sync(
    snapshot: KatamariSnapshot,
    items: readonly WorldItemState[],
    events: readonly SimulationEvent[],
    level: KatamariLevelDef,
    dtSec: number,
  ): void {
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

    // 2. Sync world vs stuck meshes (parent stuck objects right onto katamariGroup!)
    for (const item of items) {
      const obj = this.worldItemMeshes.get(item.instanceId);
      if (!obj) continue;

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
        obj.position.set(item.position.x, item.position.y, item.position.z);
        obj.rotation.set(0, item.rotationY, 0);
      }
    }

    // 3. Animate stiff-rig pusher behind the ball (plus parabolic hop-over-ball 180 flip!)
    if (this.pusherModel) {
      const r = snapshot.compositeRadiusM;
      const charScale = Math.max(0.42, Math.min(1.55, 0.34 + r * 1.35));
      this.pusherModel.scale.setScalar(charScale);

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

      const strideBob =
        snapshot.speedMps > 0.12 && !snapshot.flipActive
          ? Math.abs(Math.sin(snapshot.elapsedSec * (9 + snapshot.speedMps * 3))) * 0.035 * charScale
          : 0;
      const stiffWaddle =
        snapshot.speedMps > 0.12 && !snapshot.flipActive
          ? Math.sin(snapshot.elapsedSec * (9 + snapshot.speedMps * 3)) * 0.16
          : 0;

      const groundY = snapshot.position.y - snapshot.coreRadiusM;
      this.pusherPivot.position.set(
        snapshot.position.x + backX * standDist,
        groundY + hopY + strideBob,
        snapshot.position.z + backZ * standDist,
      );
      this.pusherPivot.rotation.set(0, snapshot.facingYaw, 0);
      this.pusherModel.rotation.set(
        (snapshot.dashActive ? -0.35 : -0.14) + hopPitch,
        Math.PI,
        stiffWaddle,
      );
    }

    // 4. Spawn arcade FX for simulation events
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
      } else if (ev.type === 'goalReached') {
        this.spawnRingBurst(ev.position, 0x34d399, 2.8);
      }
    }

    // Dash trail puffs
    if (snapshot.dashActive || snapshot.dashCharge > 0.2) {
      this.dashTrailAccum += dtSec;
      if (this.dashTrailAccum >= 0.055) {
        this.dashTrailAccum = 0;
        const color = snapshot.dashActive ? 0xf59e0b : 0x38bdf8;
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

    // 5. Update camera and render frame
    this.cameraController.update(snapshot, level.bounds, dtSec);
    this.renderer.render(this.scene, this.cameraController.camera);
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
  }

  dispose(): void {
    this.clearLevel();
    for (const template of this.gltfTemplateCache.values()) {
      this.disposeGroupResources(template);
    }
    this.gltfTemplateCache.clear();
    this.disposeGroupResources(this.katamariCoreGroup);
    this.ringGeo.dispose();
    this.puffGeo.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }
}
