import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type {
  CharacterCustomization,
  KatamariLevelDef,
  LevelSurfaceDef,
  SfxCategory,
} from '@jeffscottward/katamari-schema';
import type { ContentRegistry, GltfAssetSource } from '../content/registry.js';
import type { ExplorationGrid } from '../sim/exploration.js';
import type { KatamariSnapshot, SimulationEvent, WorldItemState } from '../sim/simulation.js';
import { modelBaseDrop, placeOnSurface } from './placement.js';
import { mergeModel } from './merge-model.js';
import { applyMotionStyle } from './mover-style.js';
import { pathPoseAt } from '../sim/motion.js';
import { chooseEdges, isSoftwareRenderer, readRendererName } from './antialias.js';
import type { AutomapViewState } from './automap-scene.js';
import { PauseAutomapScene } from './automap-scene.js';
import { KatamariCameraController } from './camera.js';
import { DEFAULT_BALL_SKIN_ID, buildBallSkin } from './ball-skin.js';
import { CharacterAnimator } from './character-animator.js';
import { applyCustomization, customizableRegions } from './character-style.js';
import type { ItemView } from './item-stage.js';
import { ItemStage } from './item-stage.js';
import { Showroom } from './showroom.js';
import { ItemBatches, liesStill } from './item-batches.js';
import { Figure, type Mood } from './people.js';
import { StageSet } from './stage-set.js';
import { LOW_POLY, SurfaceStyler } from './surface-style.js';

export interface RemotePlayerVisualState {
  peerId: string;
  nickname: string;
  colorHex: string;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  diameterCm: number;
  compositeRadiusM: number;
  collectedCount: number;
  dashActive: boolean;
}

export interface GhostVisualState {
  active: boolean;
  nickname: string;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  diameterCm: number;
  radiusM: number;
  dashActive: boolean;
}

interface RemoteVisualEntry {
  root: THREE.Group;
  ballGroup: THREE.Group;
  coreMat: THREE.MeshStandardMaterial;
  bandMat: THREE.MeshStandardMaterial;
  nubGroup: THREE.Group;
  labelSprite: THREE.Sprite;
  labelTexture: THREE.CanvasTexture;
  labelMat: THREE.SpriteMaterial;
  lastLabelText: string;
  targetPos: THREE.Vector3;
  targetQuat: THREE.Quaternion;
}

interface GhostVisualEntry {
  root: THREE.Group;
  ballGroup: THREE.Group;
  shellMesh: THREE.Mesh;
  wireMesh: THREE.Mesh;
  haloMesh: THREE.Mesh;
  labelSprite: THREE.Sprite;
  labelTexture: THREE.CanvasTexture;
  labelMat: THREE.SpriteMaterial;
  lastLabelText: string;
}

/** What stands on the customizer stage. */
export interface ShowroomSubjects {
  characterId: string;
  /** Replaces the look stored in the character file while the player edits it. */
  customization?: CharacterCustomization;
  skinId: string;
}

export type ThumbnailKind = 'object' | 'character' | 'ballSkin';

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
  /** Objects whose template is a single mesh. */
  private readonly mergedTemplates = new Set<string>();
  private readonly worldItemMeshes = new Map<string, THREE.Object3D>();
  /** Metres from an item's centre down to the lowest point of its model. */
  private readonly itemBaseDrop = new Map<string, number>();
  private readonly attachedIds = new Set<string>();
  private readonly ownedFallbackMeshes: THREE.Object3D[] = [];
  private readonly levelGroup = new THREE.Group();
  private readonly itemsGroup = new THREE.Group();
  private readonly remoteGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();
  private readonly remoteEntries = new Map<string, RemoteVisualEntry>();
  private ghostEntry: GhostVisualEntry | null = null;
  private readonly effects: BurstEffect[] = [];
  /** Materials of ended effects. Disposing the last one would drop its shader, and the next pickup would build it again. */
  private readonly freeFxMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly styler: SurfaceStyler;
  private readonly showroom: Showroom;
  private readonly itemStage = new ItemStage();
  /** What the last picture of the level cost, without the pickup card. */
  lastDraw = { calls: 0, triangles: 0 };
  private readonly surfaceMeshes: Array<{ mesh: THREE.Object3D; surface: LevelSurfaceDef }> = [];
  private readonly itemLooks = new Map<string, { objectId: string; category?: SfxCategory; sizeM: number }>();
  private gridHelper: THREE.GridHelper | null = null;
  /** Ground and scenery of a level that brings its own. */
  private stage: StageSet | null = null;
  private readonly batches = new ItemBatches();
  private readonly figures = new Map<string, Figure>();
  private lights: { ambient: THREE.HemisphereLight; sun: THREE.DirectionalLight; level: KatamariLevelDef } | null = null;
  private environment: THREE.WebGLRenderTarget | null = null;
  private visualStyle: string = LOW_POLY;
  private styleToken = 0;
  private skinToken = 0;
  private showroomToken = 0;
  /** Empty until a real skin is loaded; the first ball is only a stand-in. */
  private activeSkinId = '';
  /** True when the ball look is built from code; its geometry is then ours to free. */
  private ownsSkinResources = true;
  private releasePusher: (() => void) | null = null;
  private releaseShowroom: (() => void) | null = null;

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

  // Shared FX & Remote/Ghost geometries
  private readonly ringGeo = new THREE.RingGeometry(0.06, 0.1, 16);
  private readonly puffGeo = new THREE.DodecahedronGeometry(0.055, 0);
  private readonly auraGeo = new THREE.RingGeometry(1.15, 1.38, 28);
  private readonly sharedBallGeo = new THREE.DodecahedronGeometry(1, 1);
  private readonly sharedBandGeo = new THREE.TorusGeometry(0.95, 0.1, 6, 14);
  private readonly sharedNubGeo = new THREE.IcosahedronGeometry(0.26, 0);

  constructor(container: HTMLElement) {
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    const driver = readRendererName();
    const edges = chooseEdges(driver, window.devicePixelRatio);
    this.renderer = new THREE.WebGLRenderer({
      antialias: edges.antialias,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.setPixelRatio(edges.pixelRatio);
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !isSoftwareRenderer(driver);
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
    this.styler = new SurfaceStyler(this.renderer.capabilities.getMaxAnisotropy());
    this.showroom = new Showroom(width / height);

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
    this.scene.add(this.batches.group);
    this.scene.add(this.remoteGroup);
    this.scene.add(this.katamariGroup);
    this.scene.add(this.pusherPivot);
    this.scene.add(this.auraRingMesh);
    this.scene.add(this.fxGroup);

    this.buildCoreBallVisual();
  }

  private buildCoreBallVisual(): void {
    this.katamariCoreGroup.add(
      buildBallSkin(
        {
          schemaVersion: '1.0.0',
          id: DEFAULT_BALL_SKIN_ID,
          name: 'Quilt Bundle',
          shape: 'sphere',
          primaryColor: '#fff4dc',
          accentColor: '#e8553d',
          license: 'CC0-1.0',
          author: 'katamari-web contributors',
        },
        null,
      ),
    );
    this.katamariGroup.add(this.katamariCoreGroup);
  }

  private async createSkin(skinId: string, registry: ContentRegistry) {
    const def = registry.getBallSkin(skinId) ?? registry.getBallSkin(DEFAULT_BALL_SKIN_ID);
    if (!def) return null;
    const source = registry.resolveBallSkinGltf(def.id);
    try {
      const model = source ? await this.loadGltfTemplate(`skin::${def.id}`, source) : null;
      return { id: def.id, look: buildBallSkin(def, model), owned: model === null };
    } catch (err) {
      console.warn(`Ball "${def.id}" did not load`, err);
      const fallback = registry.getBallSkin(DEFAULT_BALL_SKIN_ID);
      return fallback ? { id: fallback.id, look: buildBallSkin(fallback, null), owned: true } : null;
    }
  }

  /** Changes the look of the ball. The size and the physics stay the same. */
  async setBallSkin(skinId: string, registry: ContentRegistry): Promise<void> {
    const token = ++this.skinToken;
    const next = await this.createSkin(skinId, registry);
    if (!next) return;
    if (this.disposed || token !== this.skinToken) {
      if (next.owned) this.disposeGroupResources(next.look);
      return;
    }
    this.styler.release(this.katamariCoreGroup);
    if (this.ownsSkinResources) this.disposeGroupResources(this.katamariCoreGroup);
    this.katamariCoreGroup.clear();
    this.katamariCoreGroup.add(next.look);
    this.ownsSkinResources = next.owned;
    this.activeSkinId = next.id;
    this.styler.styleObject(this.katamariCoreGroup, 'plastic', 2);
  }

  getActiveBallSkinId(): string {
    return this.activeSkinId;
  }

  getVisualStyle(): string {
    return this.visualStyle;
  }

  /**
   * Switches between the low-poly look and a texture pack, also during a mission. Returns the names of
   * materials whose image did not load; those parts stay low-poly.
   */
  async setVisualStyle(styleId: string, registry: ContentRegistry): Promise<string[]> {
    const token = ++this.styleToken;
    const def = styleId === LOW_POLY ? undefined : registry.getTexturePack(styleId);
    const lowPoly = () => {
      this.styler.deactivate();
      this.visualStyle = LOW_POLY;
      this.scene.environment = null;
      this.applyVisualStyle();
    };
    if (!def) {
      lowPoly();
      return [];
    }
    const current = () => token === this.styleToken && !this.disposed;
    const all = Object.keys(def.materials);
    const room = await import('three/examples/jsm/environments/RoomEnvironment.js').catch(() => null);
    if (!current()) return [];
    const failed = room
      ? await this.styler.activate(def, (path) => registry.resolveTextureUrl(def.id, path), current)
      : all;
    if (!current()) return failed;
    if (!room || failed.length === all.length) {
      // Offline, or the files are gone: a half-applied style would only look dark.
      lowPoly();
      return all;
    }
    if (!this.environment) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const scene = new room.RoomEnvironment();
      this.environment = pmrem.fromScene(scene, 0.04);
      scene.dispose();
      pmrem.dispose();
    }
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.28;
    this.visualStyle = def.id;
    this.applyVisualStyle();
    const shown = this.itemStage.objectId;
    if (shown) this.styleCardItem(shown, registry);
    return failed;
  }

  private applyVisualStyle(): void {
    const photo = this.styler.active;
    if (this.gridHelper) this.gridHelper.visible = !photo;
    if (this.lights) {
      // Photos carry their own light and dark. Less flat light and more sun keeps shadows and bumps visible.
      const { ambient, sun, level } = this.lights;
      ambient.intensity = level.lighting.ambientIntensity * (photo ? 0.35 : 1);
      sun.intensity = level.lighting.sunIntensity * (photo ? 1.1 : 1);
    }
    if (photo) this.applyPhotoLook();
    this.itemStage.warmUp(this.renderer);
  }

  private applyPhotoLook(): void {
    for (const { mesh, surface } of this.surfaceMeshes) this.styler.styleSurface(mesh, surface);
    for (const { mesh, tag } of this.stage?.parts ?? []) this.styler.styleStagePart(mesh, tag);
    for (const { mesh, item } of this.batches.kinds()) {
      this.styler.styleObject(mesh, item.def.sounds.sfxCategory, item.def.sizeCm / 100 / (item.def.model.scale ?? 1));
    }
    for (const [id, look] of this.itemLooks) {
      const obj = this.worldItemMeshes.get(id);
      if (obj) this.styler.styleObject(obj, look.category, look.sizeM);
      const onCard = this.itemStage.getModel(look.objectId);
      if (onCard) this.styler.styleObject(onCard, look.category, look.sizeM);
    }
    this.styler.styleObject(this.katamariCoreGroup, 'plastic', 2);
    if (this.pusherModel) this.styler.styleObject(this.pusherModel, 'soft', 0.26);
  }

  /** Loads a model once with the real loader. Rejects when the file cannot be shown. */
  async tryLoadModel(source: GltfAssetSource): Promise<void> {
    const key = 'try';
    this.gltfTemplateCache.delete(key);
    const template = await this.loadGltfTemplate(key, source);
    this.gltfTemplateCache.delete(key);
    this.disposeTemplate(template);
  }

  /** Drops cached models, so a pack that was updated or removed never shows its old look. */
  evictModels(ids: readonly string[]): void {
    for (const id of ids) {
      const onCard = this.itemStage.getModel(id);
      if (onCard) this.styler.release(onCard);
    }
    this.itemStage.evict(ids);
    for (const id of ids) {
      for (const kind of ['obj', 'char', 'skin']) {
        const key = `${kind}::${id}`;
        const template = this.gltfTemplateCache.get(key);
        if (!template) continue;
        this.gltfTemplateCache.delete(key);
        this.mergedTemplates.delete(id);
        this.disposeTemplate(template);
      }
    }
  }

  /** Drops the scenery models of a pack that was updated or removed. */
  evictScenery(packId: string): void {
    for (const [key, template] of this.gltfTemplateCache) {
      if (!key.startsWith(`set::${packId}:`)) continue;
      this.gltfTemplateCache.delete(key);
      this.disposeTemplate(template);
    }
  }

  /** Frees a cached model with the textures it brought. */
  private disposeTemplate(template: THREE.Object3D): void {
    template.traverse((o) => {
      const material = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const m of [material ?? []].flat()) {
        for (const value of Object.values(m)) if (value instanceof THREE.Texture) value.dispose();
      }
    });
    this.disposeGroupResources(template);
  }

  private async createCharacter(characterId: string, registry: ContentRegistry, look?: CharacterCustomization) {
    const first = registry.getAllCharacters()[0];
    let def = registry.getCharacter(characterId) ?? first;
    let template: THREE.Group | null = null;
    // A model that does not load must not stop the game: the first built-in character takes its place.
    for (const candidate of [def, first]) {
      const source = candidate && registry.resolveCharacterGltf(candidate.id);
      if (!candidate || !source) continue;
      try {
        template = await this.loadGltfTemplate(`char::${candidate.id}`, source);
        def = candidate;
        break;
      } catch (err) {
        console.warn(`Character "${candidate.id}" did not load`, err);
      }
    }
    if (!def || !template) return null;
    let model: THREE.Object3D = template.clone(true);
    if ((def.model.scale ?? 1) !== 1) {
      // The animator sets the scale of the outer object on every frame.
      model.scale.multiplyScalar(def.model.scale!);
      model = new THREE.Group().add(model);
    }
    const custom = look ?? def.customization;
    const release = custom ? applyCustomization(model, custom) : () => {};
    return { def, model, release };
  }

  /**
   * Puts a character and a ball on the customizer stage. Returns the parts of the character that can change,
   * or null when a newer call has taken over.
   */
  async showInShowroom(subjects: ShowroomSubjects, registry: ContentRegistry) {
    const token = ++this.showroomToken;
    const [character, skin] = await Promise.all([
      this.createCharacter(subjects.characterId, registry, subjects.customization),
      this.createSkin(subjects.skinId, registry),
    ]);
    const release = () => {
      character?.release();
      if (skin?.owned) this.disposeGroupResources(skin.look);
    };
    if (this.disposed || token !== this.showroomToken) {
      release();
      return null;
    }
    this.releaseShowroom?.();
    this.releaseShowroom = release;
    const stage: THREE.Object3D[] = [];
    if (character) {
      // Scale by the plain model, so that a bigger head or longer legs show as bigger.
      const template = this.gltfTemplateCache.get(`char::${character.def.id}`);
      const height = template ? new THREE.Box3().setFromObject(template).getSize(new THREE.Vector3()).y : 0.26;
      character.model.scale.multiplyScalar(1.45 / Math.max(height * (character.def.model.scale ?? 1), 0.01));
      character.model.position.set(-0.55, 0, 0);
      stage.push(character.model);
    }
    if (skin) {
      skin.look.scale.setScalar(0.5);
      skin.look.position.set(0.75, 0.5, 0.1);
      stage.push(skin.look);
    }
    this.showroom.setSubjects(...stage);
    return character ? customizableRegions(character.model) : [];
  }

  leaveShowroom(): void {
    this.showroomToken += 1;
    this.showroom.clear();
    this.releaseShowroom?.();
    this.releaseShowroom = null;
  }

  spinShowroom(deltaRad: number): void {
    this.showroom.spin(deltaRad);
  }

  setShowroomShift(x: number, y: number): void {
    this.showroom.setShift(x, y);
  }

  renderShowroom(dtSec: number): void {
    this.showroom.render(this.renderer, dtSec);
  }

  /**
   * Shows one item, slowly turning, in a part of the canvas: over the game, or alone. A model that is not
   * loaded yet appears when it is. `null` ends it.
   */
  showItem(view: ItemView | null, registry: ContentRegistry): void {
    const key = `obj::${view?.objectId}`;
    const template = this.gltfTemplateCache.get(key);
    this.itemStage.show(view, template);
    if (view) this.styleCardItem(view.objectId, registry);
    const source = view && !template ? registry.resolveObjectGltf(view.objectId) : undefined;
    if (!source) return;
    this.loadGltfTemplate(key, source).then(
      (loaded) => {
        if (this.disposed) return;
        this.itemStage.ready(view!.objectId, loaded);
        this.styleCardItem(view!.objectId, registry);
      },
      (err: unknown) => console.warn(`Model of "${view!.objectId}" did not load`, err),
    );
  }

  /** Items of other levels get the photo look when they are first shown. */
  private styleCardItem(objectId: string, registry: ContentRegistry): void {
    const def = registry.getObject(objectId);
    const model = this.itemStage.getModel(objectId);
    if (def && model && !def.powerUp) {
      this.styler.styleObject(model, def.sounds.sfxCategory, def.sizeCm / 100 / (def.model.scale ?? 1));
    }
  }

  isItemAlone(): boolean {
    return this.itemStage.alone;
  }

  spinItem(deltaRad: number): void {
    this.itemStage.spin(deltaRad);
  }

  /** The item whose model is on screen now, or null. */
  getShownItemId(): string | null {
    return this.itemStage.objectId;
  }

  /** Draws the item that has the canvas for itself. False when there is none. */
  private renderItemAlone(dtSec: number): boolean {
    if (!this.itemStage.alone) return false;
    this.itemStage.render(this.renderer, dtSec);
    return true;
  }

  /** A small picture (PNG data URL) of one item, or an empty string when its model cannot be drawn. */
  async renderThumbnail(kind: ThumbnailKind, id: string, registry: ContentRegistry): Promise<string> {
    if (kind === 'object') {
      const source = registry.resolveObjectGltf(id);
      return source ? this.showroom.thumbnail(this.renderer, (await this.loadGltfTemplate(`obj::${id}`, source)).clone(true)) : '';
    }
    if (kind === 'character') {
      const character = await this.createCharacter(id, registry);
      if (!character) return '';
      const url = this.showroom.thumbnail(this.renderer, character.model);
      character.release();
      return url;
    }
    const skin = await this.createSkin(id, registry);
    if (!skin) return '';
    const url = this.showroom.thumbnail(this.renderer, skin.look);
    if (skin.owned) this.disposeGroupResources(skin.look);
    return url;
  }

  private async loadGltfTemplate(cacheKey: string, source: GltfAssetSource): Promise<THREE.Group> {
    const cached = this.gltfTemplateCache.get(cacheKey);
    if (cached) return cached;

    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      if (typeof source === 'string') {
        this.loader.load(source, resolve, undefined, reject);
      } else {
        const data = source instanceof Uint8Array ? source.slice().buffer : JSON.stringify(source);
        this.loader.parse(data, '', resolve, reject);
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
    // Notes from the file would be copied with every placed object.
    gltf.scene.traverse((o) => (o.userData = {}));
    // Levels hold hundreds of objects: one draw call each instead of one per colored part.
    const merged = cacheKey.startsWith('obj::') ? mergeModel(gltf.scene) : null;
    if (merged) this.mergedTemplates.add(cacheKey.slice(5));
    if (merged) this.disposeGroupResources(gltf.scene);
    const template = merged ?? gltf.scene;
    this.gltfTemplateCache.set(cacheKey, template);
    return template;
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
        if (!src) return;
        try {
          await this.loadGltfTemplate(`obj::${objectId}`, src);
        } catch (err) {
          // One bad model must not stop the level: the object shows as a plain box instead.
          console.warn(`Model of "${objectId}" did not load`, err);
        }
      }),
    );
    const scenery = await this.loadScenery(level, registry);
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
    const isStage = StageSet.isStage(level);
    this.scene.background = new THREE.Color(level.skyColor);
    this.scene.fog = isStage
      ? new THREE.Fog(new THREE.Color('#f4f1e6').lerp(new THREE.Color(level.skyColor), 0.45), 45, 190)
      : new THREE.Fog(level.skyColor, maxSpan * 0.9, maxSpan * 2.4);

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
    const shadowSide = isStage ? 2048 : 1024;
    sun.shadow.mapSize.set(shadowSide, shadowSide);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = Math.max(52, maxSpan * 2.2);
    const d = maxSpan * 0.65;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.levelGroup.add(sun, sun.target);
    this.lights = { ambient: hemi, sun, level };
    if (isStage) {
      this.stage = new StageSet(level, scenery.models);
      this.levelGroup.add(this.stage.group);
    }

    // Build stylized room surfaces (floors, rugs, platforms, true wedge ramps, walls, windows)
    for (const surface of level.surfaces) {
      const model = surface.model ? scenery.models.get(surface.model) : undefined;
      // Without its scenery a level shows what the ball bumps into, so nothing is invisible.
      const drawnByStage = isStage && surface.kind !== 'launcher' && !surface.motion && !(surface.hidden && !scenery.complete);
      if (!model && ((surface.hidden && scenery.complete) || drawnByStage)) continue;
      let mesh: THREE.Object3D;
      if (model && this.stage) {
        // Models stand on their origin; a surface is placed by its middle.
        const body = this.stage.movingModel(model);
        body.position.y = -surface.size[1] / 2;
        mesh = new THREE.Group().add(body);
        mesh.position.set(...surface.position);
      } else mesh = this.createSurfaceMesh(surface);
      this.surfaceMeshes.push({ mesh, surface });
      this.levelGroup.add(mesh);
    }

    if (!isStage) {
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
      this.gridHelper = gridHelper;
    }

    for (const item of items) {
      if (item.def.powerUp) continue;
      this.itemLooks.set(item.instanceId, {
        objectId: item.objectId,
        category: item.def.sounds.sfxCategory,
        sizeM: item.def.sizeCm / 100 / (item.def.model.scale ?? 1),
      });
    }
    this.batches.build(items, (id) => this.mergedTemplates.has(id) ? this.gltfTemplateCache.get(`obj::${id}`) : undefined, level.surfaces);
    for (const item of items) if (!this.batches.has(item.instanceId)) this.spawnItem(item, level.surfaces);

    // Load requested or default playable rigged character
    const targetCharId = characterId ?? this.activeCharacterId ?? registry.getAllCharacters()[0]?.id;
    if (targetCharId) {
      await this.setCharacter(targetCharId, registry);
      if (this.disposed || token !== this.levelLoadToken) return;
    }

    for (const id of uniqueObjIds) {
      const template = this.gltfTemplateCache.get(`obj::${id}`);
      if (template) this.itemStage.add(id, template);
    }
    this.applyVisualStyle();
    this.cameraController.setBlockers(level.surfaces);
    this.cameraController.reset();
  }

  /** Models of houses, trees and trains. `complete` is false when one is missing or broken. */
  private async loadScenery(level: KatamariLevelDef, registry: ContentRegistry) {
    const models = new Map<string, THREE.Object3D>();
    await Promise.all(
      StageSet.modelsOf(level).map(async (name) => {
        const source = registry.resolveSceneryGltf(name);
        try {
          if (source) models.set(name, await this.loadGltfTemplate(`set::${name}`, source));
          else console.warn(`Scenery "${name}" is not in any loaded pack`);
        } catch (err) {
          console.warn(`Scenery "${name}" did not load`, err);
        }
      }),
    );
    return { models, complete: models.size === StageSet.modelsOf(level).length };
  }

  /** Gives an item its own mesh. */
  private spawnItem(item: WorldItemState, surfaces: readonly LevelSurfaceDef[]): THREE.Object3D {
    const template = this.gltfTemplateCache.get(`obj::${item.objectId}`);
    let meshObj: THREE.Object3D;
    if (template) {
      meshObj = template.clone(true);
      const figure = Figure.of(meshObj, (item.motionOrigin.x * 1.7 + item.motionOrigin.z * 2.3) % 10);
      if (figure) this.figures.set(item.instanceId, figure);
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
    const drop = modelBaseDrop(meshObj, item.radiusM);
    this.itemBaseDrop.set(item.instanceId, drop);
    placeOnSurface(meshObj, item, surfaces, item.rotationY, drop);

    this.worldItemMeshes.set(item.instanceId, meshObj);
    this.itemsGroup.add(meshObj);
    return meshObj;
  }

  /** Keeps the shadow map around the ball, so that shadows stay sharp in a large level. */
  private followSun(x: number, y: number, z: number, radiusM: number): void {
    if (!this.lights || !this.stage) return;
    const { sun, level } = this.lights;
    const half = 13 + radiusM * 16;
    const camera = sun.shadow.camera;
    if (Math.abs(camera.right - half) > half * 0.12) {
      camera.left = camera.bottom = -half;
      camera.right = camera.top = half;
      camera.updateProjectionMatrix();
    }
    // Whole shadow pixels only; a smooth move would make the edges crawl.
    const texel = (camera.right * 2) / sun.shadow.mapSize.x;
    const snap = (n: number) => Math.round(n / (texel * 8)) * texel * 8;
    sun.target.position.set(snap(x), y, snap(z));
    const dir = new THREE.Vector3(...level.lighting.sunPosition).normalize();
    sun.position.copy(sun.target.position).addScaledVector(dir, 45);
  }

  /** Hot-swaps the active rigged pusher character without reloading the level. */
  async setCharacter(characterId: string, registry: ContentRegistry): Promise<void> {
    const token = ++this.charLoadToken;
    const next = await this.createCharacter(characterId, registry);
    if (!next) return;
    if (this.disposed || token !== this.charLoadToken) {
      next.release();
      return;
    }
    this.removePusher();
    this.pusherModel = next.model;
    this.releasePusher = next.release;
    this.pusherModel.rotation.y = Math.PI;
    this.pusherPivot.add(this.pusherModel);
    this.characterAnimator.bind(this.pusherModel, next.def.rigStyle, next.def.walk);
    this.activeCharacterId = next.def.id;
    this.styler.styleObject(this.pusherModel, 'soft', 0.26);
  }

  private removePusher(): void {
    if (!this.pusherModel) return;
    this.styler.release(this.pusherModel);
    this.pusherPivot.remove(this.pusherModel);
    this.pusherModel = null;
    this.releasePusher?.();
    this.releasePusher = null;
  }

  getActiveCharacterId(): string | null {
    return this.activeCharacterId;
  }

  clearFx(): void {
    for (const fx of this.effects) {
      this.endEffect(fx);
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
    mesh.castShadow = surface.kind === 'platform' || surface.kind === 'wall' || surface.kind === 'launcher';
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
      this.endEffect(fx);
    }
    this.effects.length = 0;
    this.fxGroup.clear();

    this.styler.restore();
    this.surfaceMeshes.length = 0;
    this.itemLooks.clear();
    this.batches.clear();
    for (const figure of this.figures.values()) figure.dispose();
    this.figures.clear();
    this.stage = null;
    this.gridHelper = null;
    this.lights = null;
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
    this.itemBaseDrop.clear();

    this.removePusher();
    this.characterAnimator.clear();
    this.auraRingMesh.visible = false;
    this.clearRemoteAndGhostVisuals();
  }

  private drawNameplateTexture(
    existingTex: THREE.CanvasTexture | null,
    text: string,
    accentHex: string,
    isGhost = false,
  ): THREE.CanvasTexture {
    const canvas =
      (existingTex?.image as HTMLCanvasElement | undefined) ?? document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 72;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = isGhost ? 'rgba(8, 47, 73, 0.86)' : 'rgba(15, 23, 42, 0.86)';
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 4;
      const r = 18;
      ctx.beginPath();
      ctx.moveTo(r + 6, 8);
      ctx.lineTo(canvas.width - r - 6, 8);
      ctx.quadraticCurveTo(canvas.width - 6, 8, canvas.width - 6, r + 8);
      ctx.lineTo(canvas.width - 6, canvas.height - r - 8);
      ctx.quadraticCurveTo(canvas.width - 6, canvas.height - 8, canvas.width - r - 6, canvas.height - 8);
      ctx.lineTo(r + 6, canvas.height - 8);
      ctx.quadraticCurveTo(6, canvas.height - 8, 6, canvas.height - r - 8);
      ctx.lineTo(6, r + 8);
      ctx.quadraticCurveTo(6, 8, r + 6, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isGhost ? '#a5f3fc' : '#f8fafc';
      ctx.font = '700 22px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text.slice(0, 26), canvas.width / 2, canvas.height / 2 + 1);
    }
    if (existingTex) {
      existingTex.needsUpdate = true;
      return existingTex;
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  private disposeRemoteEntry(entry: RemoteVisualEntry): void {
    this.remoteGroup.remove(entry.root);
    entry.coreMat.dispose();
    entry.bandMat.dispose();
    entry.labelTexture.dispose();
    entry.labelMat.dispose();
  }

  private disposeGhostEntry(): void {
    if (!this.ghostEntry) return;
    this.remoteGroup.remove(this.ghostEntry.root);
    (this.ghostEntry.shellMesh.material as THREE.Material).dispose();
    (this.ghostEntry.wireMesh.material as THREE.Material).dispose();
    (this.ghostEntry.haloMesh.material as THREE.Material).dispose();
    this.ghostEntry.labelTexture.dispose();
    this.ghostEntry.labelMat.dispose();
    this.ghostEntry = null;
  }

  clearRemoteAndGhostVisuals(): void {
    for (const entry of this.remoteEntries.values()) {
      this.disposeRemoteEntry(entry);
    }
    this.remoteEntries.clear();
    this.disposeGhostEntry();
  }

  /** Renders color-coded multiplayer rival balls and crisp floating nameplates with GPU disposal. */
  syncRemotePlayers(remotes: readonly RemotePlayerVisualState[], dtSec: number): void {
    const activeIds = new Set<string>();
    const blend = 1 - Math.exp(-14 * Math.min(0.05, Math.max(0.001, dtSec)));

    for (const r of remotes) {
      activeIds.add(r.peerId);
      let entry = this.remoteEntries.get(r.peerId);
      const labelText = `${r.nickname} · ${r.diameterCm.toFixed(1)}cm`;

      if (!entry) {
        const root = new THREE.Group();
        const ballGroup = new THREE.Group();
        const coreMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(r.colorHex),
          roughness: 0.45,
          metalness: 0.08,
          flatShading: true,
        });
        const coreMesh = new THREE.Mesh(this.sharedBallGeo, coreMat);
        coreMesh.castShadow = true;
        coreMesh.receiveShadow = true;
        ballGroup.add(coreMesh);

        const bandMat = new THREE.MeshStandardMaterial({
          color: 0xfef08a,
          roughness: 0.35,
          metalness: 0.15,
          flatShading: true,
        });
        const band = new THREE.Mesh(this.sharedBandGeo, bandMat);
        ballGroup.add(band);

        const nubGroup = new THREE.Group();
        const nubDirs = [
          [1, 0, 0],
          [-1, 0, 0],
          [0, 1, 0],
          [0, -1, 0],
          [0, 0, 1],
          [0, 0, -1],
        ];
        for (const [nx, ny, nz] of nubDirs) {
          const nub = new THREE.Mesh(this.sharedNubGeo, bandMat);
          nub.position.set(nx! * 0.92, ny! * 0.92, nz! * 0.92);
          nub.visible = false;
          nubGroup.add(nub);
        }
        ballGroup.add(nubGroup);
        root.add(ballGroup);

        const labelTexture = this.drawNameplateTexture(null, labelText, r.colorHex, false);
        const labelMat = new THREE.SpriteMaterial({
          map: labelTexture,
          transparent: true,
          depthTest: false,
        });
        const labelSprite = new THREE.Sprite(labelMat);
        labelSprite.renderOrder = 20;
        root.add(labelSprite);

        root.position.set(r.x, r.y, r.z);
        this.remoteGroup.add(root);

        entry = {
          root,
          ballGroup,
          coreMat,
          bandMat,
          nubGroup,
          labelSprite,
          labelTexture,
          labelMat,
          lastLabelText: labelText,
          targetPos: new THREE.Vector3(r.x, r.y, r.z),
          targetQuat: new THREE.Quaternion(r.qx, r.qy, r.qz, r.qw),
        };
        this.remoteEntries.set(r.peerId, entry);
      }

      entry.targetPos.set(r.x, r.y, r.z);
      entry.targetQuat.set(r.qx, r.qy, r.qz, r.qw).normalize();
      entry.root.position.lerp(entry.targetPos, blend);
      entry.ballGroup.quaternion.slerp(entry.targetQuat, blend);

      const scale = Math.max(0.05, r.compositeRadiusM);
      entry.ballGroup.scale.setScalar(scale);

      // Show collected nubs proportionally to collectedCount
      const nubCount = Math.min(entry.nubGroup.children.length, Math.floor(r.collectedCount / 2));
      for (let i = 0; i < entry.nubGroup.children.length; i += 1) {
        entry.nubGroup.children[i]!.visible = i < nubCount;
      }

      entry.labelSprite.position.set(0, scale + Math.max(0.075, scale * 0.55), 0);
      const labelScale = Math.max(0.13, Math.min(0.65, 0.09 + scale * 0.85));
      entry.labelSprite.scale.set(labelScale * 2.15, labelScale * 0.46, 1);

      if (entry.lastLabelText !== labelText) {
        this.drawNameplateTexture(entry.labelTexture, labelText, r.colorHex, false);
        entry.lastLabelText = labelText;
      }
    }

    // Dispose any rival entries who left the room
    for (const [peerId, entry] of this.remoteEntries.entries()) {
      if (!activeIds.has(peerId)) {
        this.disposeRemoteEntry(entry);
        this.remoteEntries.delete(peerId);
      }
    }
  }

  /** Renders a translucent glowing holographic Ghost Ball alongside the live player. */
  syncGhostPlayer(ghost: GhostVisualState | null, _dtSec: number): void {
    if (!ghost || !ghost.active) {
      this.disposeGhostEntry();
      return;
    }

    const labelText = `GHOST · ${ghost.nickname} · ${ghost.diameterCm.toFixed(1)}cm`;
    if (!this.ghostEntry) {
      const root = new THREE.Group();
      const ballGroup = new THREE.Group();

      const shellMat = new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x0891b2,
        emissiveIntensity: 0.55,
        transparent: true,
        opacity: 0.42,
        roughness: 0.2,
        flatShading: true,
        depthWrite: false,
      });
      const shellMesh = new THREE.Mesh(this.sharedBallGeo, shellMat);
      ballGroup.add(shellMesh);

      const wireMat = new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        wireframe: true,
        transparent: true,
        opacity: 0.65,
      });
      const wireMesh = new THREE.Mesh(this.sharedBallGeo, wireMat);
      wireMesh.scale.setScalar(1.03);
      ballGroup.add(wireMesh);
      root.add(ballGroup);

      const haloMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.58,
      });
      const haloMesh = new THREE.Mesh(this.auraGeo, haloMat);
      haloMesh.rotation.x = -Math.PI / 2;
      root.add(haloMesh);

      const labelTexture = this.drawNameplateTexture(null, labelText, '#22d3ee', true);
      const labelMat = new THREE.SpriteMaterial({
        map: labelTexture,
        transparent: true,
        depthTest: false,
      });
      const labelSprite = new THREE.Sprite(labelMat);
      labelSprite.renderOrder = 22;
      root.add(labelSprite);

      this.remoteGroup.add(root);
      this.ghostEntry = {
        root,
        ballGroup,
        shellMesh,
        wireMesh,
        haloMesh,
        labelSprite,
        labelTexture,
        labelMat,
        lastLabelText: labelText,
      };
    }

    const g = this.ghostEntry;
    const scale = Math.max(0.05, ghost.radiusM);
    g.root.position.set(ghost.x, ghost.y, ghost.z);
    g.ballGroup.quaternion.set(ghost.qx, ghost.qy, ghost.qz, ghost.qw);
    g.ballGroup.scale.setScalar(scale);
    g.haloMesh.position.set(0, -scale + 0.03, 0);
    g.haloMesh.scale.setScalar(Math.max(0.14, scale * 1.15));
    g.haloMesh.rotation.z = this.visualTimeSec * 2.0;

    g.labelSprite.position.set(0, scale + Math.max(0.085, scale * 0.6), 0);
    const labelScale = Math.max(0.14, Math.min(0.7, 0.1 + scale * 0.88));
    g.labelSprite.scale.set(labelScale * 2.25, labelScale * 0.46, 1);

    if (g.lastLabelText !== labelText) {
      this.drawNameplateTexture(g.labelTexture, labelText, '#22d3ee', true);
      g.lastLabelText = labelText;
    }
  }

  sync(
    snapshot: KatamariSnapshot,
    items: readonly WorldItemState[],
    events: readonly SimulationEvent[],
    level: KatamariLevelDef,
    dtSec: number,
  ): void {
    this.visualTimeSec += Math.min(0.05, Math.max(0.001, dtSec));

    // 1. Update katamari transform; the lift is the lump that the ball stands on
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
      if (this.batches.has(item.instanceId)) {
        if (liesStill(item)) continue;
        this.batches.release(item.instanceId);
        const own = this.spawnItem(item, level.surfaces);
        const look = this.itemLooks.get(item.instanceId);
        if (look && this.styler.active) this.styler.styleObject(own, look.category, look.sizeM);
      }
      const obj = this.worldItemMeshes.get(item.instanceId);
      if (!obj) continue;
      const figure = this.figures.get(item.instanceId);
      if (figure && item.state !== 'consumed') {
        const mood: Mood = item.state === 'stuck' ? 'stuck' : item.fleeing ? 'flee' : item.motion ? 'walk' : 'idle';
        figure.update(mood, this.visualTimeSec, dtSec, item.radiusM * 2, item.motion?.speedMps);
      }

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
        // A very large item shrinks a little while it settles into the ball.
        const size = (item.def.model.scale ?? 1) * item.scaleMultiplier * (item.lump?.fit ?? 1);
        obj.scale.setScalar(obj.scale.x + (size - obj.scale.x) * Math.min(1, dtSec * 14));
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
          obj.scale.setScalar((item.def.model.scale ?? 1) * item.scaleMultiplier);
        }
        const isPowerUp = Boolean(item.def.powerUp);
        const isEasterEgg = Boolean(item.def.easterEgg);
        const spinY = isPowerUp
          ? this.visualTimeSec * 2.1
          : isEasterEgg
            ? item.rotationY + this.visualTimeSec * 1.1
            : item.rotationY;
        placeOnSurface(obj, item, level.surfaces, spinY, this.itemBaseDrop.get(item.instanceId) ?? item.radiusM);
        if (item.motion && !(figure && item.motion.style === 'walk')) {
          const phase = item.motionOrigin.x * 1.7 + item.motionOrigin.z;
          applyMotionStyle(obj, item.motion.style ?? 'roll', this.visualTimeSec, phase, item.radiusM * 2);
        }
      }
    }

    // Moving platforms follow the same mission clock as the physics.
    for (const { mesh, surface } of this.surfaceMeshes) {
      if (!surface.motion) continue;
      const { offset } = pathPoseAt(surface.motion, snapshot.elapsedSec);
      const [x, y, z] = surface.position;
      mesh.position.set(x + offset.x, y + offset.y, z + offset.z);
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
      } else if (ev.type === 'bounce') {
        this.cameraController.addShake((ev.intensity ?? 0.3) * 0.4);
        this.spawnDustPuffs(ev.position, 0xfff4dc, 4);
      } else if (ev.type === 'splash') {
        this.spawnRingBurst(ev.position, 0xe6f7ff, 2.6);
        this.spawnDustPuffs(ev.position, 0xbfe8ff, 7);
      } else if (ev.type === 'launch') {
        this.spawnRingBurst(ev.position, 0xf58fb0, 2.2);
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

    this.stage?.update(this.visualTimeSec);
    this.followSun(snapshot.position.x, snapshot.position.y - snapshot.coreRadiusM, snapshot.position.z, snapshot.compositeRadiusM);

    // 6. Update camera and render frame
    this.cameraController.update(snapshot, level.bounds, dtSec);
    this.renderer.render(this.scene, this.cameraController.camera);
    this.lastDraw = { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles };
    this.itemStage.render(this.renderer, dtSec);
  }

  /** Renders a gentle orbiting scenic backdrop for Splash & Select screens (no simulation tick). */
  renderAttract(
    snapshot: KatamariSnapshot,
    items: readonly WorldItemState[],
    level: KatamariLevelDef,
    dtSec: number,
  ): void {
    if (this.renderItemAlone(dtSec)) return;
    this.visualTimeSec += Math.min(0.05, Math.max(0.001, dtSec));
    this.katamariGroup.position.set(snapshot.position.x, snapshot.position.y, snapshot.position.z);
    this.katamariCoreGroup.scale.setScalar(snapshot.coreRadiusM);
    this.characterAnimator.update(this.pusherPivot, snapshot, dtSec);
    for (const item of items) {
      const obj = this.worldItemMeshes.get(item.instanceId);
      if (!obj || item.state !== 'world') continue;
      if (item.def.powerUp || item.def.easterEgg) {
        placeOnSurface(obj, item, level.surfaces, this.visualTimeSec * 1.4, this.itemBaseDrop.get(item.instanceId) ?? item.radiusM);
      }
    }
    this.stage?.update(this.visualTimeSec);
    this.followSun((level.bounds.minX + level.bounds.maxX) / 2, 0, (level.bounds.minZ + level.bounds.maxZ) / 2, 1.2);
    this.cameraController.updateAttractOrbit(level.bounds, this.visualTimeSec, this.stage !== null);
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
    if (this.renderItemAlone(dtSec)) return;
    this.automapScene.render(this.renderer, level, snapshot, items, exploration, dtSec);
  }

  getAutomapState(active: boolean): AutomapViewState {
    return this.automapScene.getState(active);
  }

  private fxMaterial(color: number, side: THREE.Side, opacity: number): THREE.MeshBasicMaterial {
    const at = this.freeFxMaterials.findIndex((m) => m.side === side);
    const mat = this.freeFxMaterials.splice(at, at < 0 ? 0 : 1)[0] ?? new THREE.MeshBasicMaterial({ side, transparent: true });
    mat.color.setHex(color);
    mat.opacity = opacity;
    return mat;
  }

  private endEffect(fx: BurstEffect): void {
    this.fxGroup.remove(fx.mesh);
    this.freeFxMaterials.push(fx.mesh.material as THREE.MeshBasicMaterial);
  }

  private spawnRingBurst(pos: { x: number; y: number; z: number }, colorHex: number, scale: number): void {
    const mesh = new THREE.Mesh(this.ringGeo, this.fxMaterial(colorHex, THREE.DoubleSide, 0.9));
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
      const mesh = new THREE.Mesh(this.puffGeo, this.fxMaterial(colorHex, THREE.FrontSide, 0.8));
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
        this.endEffect(fx);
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
    this.showroom.resize(width, height);
  }

  dispose(): void {
    this.disposed = true;
    this.levelLoadToken += 1;
    this.charLoadToken += 1;
    this.clearLevel();
    this.leaveShowroom();
    this.showroom.dispose();
    this.styler.deactivate();
    this.itemStage.dispose();
    this.environment?.dispose();
    this.automapScene.dispose();
    for (const template of this.gltfTemplateCache.values()) {
      this.disposeGroupResources(template);
    }
    this.gltfTemplateCache.clear();
    if (this.ownsSkinResources) this.disposeGroupResources(this.katamariCoreGroup);
    for (const m of this.freeFxMaterials) m.dispose();
    this.ringGeo.dispose();
    this.puffGeo.dispose();
    this.auraGeo.dispose();
    this.sharedBallGeo.dispose();
    this.sharedBandGeo.dispose();
    this.sharedNubGeo.dispose();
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
