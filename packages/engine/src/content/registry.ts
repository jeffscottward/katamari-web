import type {
  KatamariBallSkinDef,
  KatamariCharacterDef,
  KatamariLevelDef,
  KatamariObjectDef,
  KatamariPackManifest,
} from '@katamari/schema';
import {
  validateBallSkin,
  validateCharacter,
  validateLevel,
  validateObject,
  validatePack,
} from '@katamari/schema';

export type GltfAssetSource = Record<string, unknown> | string;

export interface ContentPackBundle {
  manifest: KatamariPackManifest;
  objects?: readonly KatamariObjectDef[];
  levels?: readonly KatamariLevelDef[];
  characters?: readonly KatamariCharacterDef[];
  ballSkins?: readonly KatamariBallSkinDef[];
  /** Map of model.gltf relative path -> parsed GLTF JSON object or URL string */
  gltfAssets?: Record<string, GltfAssetSource>;
}

/**
 * Pure data-driven registry for modular Katamari npm packs.
 * Adding a new object via JSON + GLTF requires zero engine code changes.
 */
export class ContentRegistry {
  private readonly packs = new Map<string, KatamariPackManifest>();
  private readonly objects = new Map<string, KatamariObjectDef>();
  private readonly levels = new Map<string, KatamariLevelDef>();
  private readonly characters = new Map<string, KatamariCharacterDef>();
  private readonly ballSkins = new Map<string, KatamariBallSkinDef>();
  /** Keyed by `${packId}::${gltfRelPath}` as well as direct `gltfRelPath` fallback */
  private readonly gltfByKey = new Map<string, GltfAssetSource>();
  private readonly objectPackById = new Map<string, string>();
  private readonly characterPackById = new Map<string, string>();

  registerPack(bundle: ContentPackBundle): void {
    const manifestRes = validatePack(bundle.manifest);
    if (!manifestRes.valid) {
      const msg = manifestRes.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
      throw new Error(`Invalid pack manifest "${bundle.manifest?.id ?? 'unknown'}": ${msg}`);
    }
    const packId = bundle.manifest.id;
    this.packs.set(packId, bundle.manifest);

    if (bundle.gltfAssets) {
      for (const [relPath, asset] of Object.entries(bundle.gltfAssets)) {
        this.gltfByKey.set(`${packId}::${relPath}`, asset);
        if (!this.gltfByKey.has(relPath)) {
          this.gltfByKey.set(relPath, asset);
        }
      }
    }

    for (const obj of bundle.objects ?? []) {
      this.registerObject(obj, undefined, packId);
    }
    for (const lvl of bundle.levels ?? []) {
      this.registerLevel(lvl);
    }
    for (const ch of bundle.characters ?? []) {
      this.registerCharacter(ch, undefined, packId);
    }
    for (const skin of bundle.ballSkins ?? []) {
      this.registerBallSkin(skin);
    }
  }

  registerObject(
    def: KatamariObjectDef,
    gltfAsset?: GltfAssetSource,
    packId = 'custom',
  ): void {
    const res = validateObject(def);
    if (!res.valid) {
      const msg = res.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
      throw new Error(`Invalid object "${def?.id ?? 'unknown'}": ${msg}`);
    }
    this.objects.set(def.id, def);
    this.objectPackById.set(def.id, packId);
    if (gltfAsset) {
      this.gltfByKey.set(`${packId}::${def.model.gltf}`, gltfAsset);
      this.gltfByKey.set(def.model.gltf, gltfAsset);
    }
  }

  registerLevel(def: KatamariLevelDef): void {
    const res = validateLevel(def);
    if (!res.valid) {
      const msg = res.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
      throw new Error(`Invalid level "${def?.id ?? 'unknown'}": ${msg}`);
    }
    this.levels.set(def.id, def);
  }

  registerCharacter(
    def: KatamariCharacterDef,
    gltfAsset?: GltfAssetSource,
    packId = 'custom',
  ): void {
    const res = validateCharacter(def);
    if (!res.valid) {
      const msg = res.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
      throw new Error(`Invalid character "${def?.id ?? 'unknown'}": ${msg}`);
    }
    this.characters.set(def.id, def);
    this.characterPackById.set(def.id, packId);
    if (gltfAsset) {
      this.gltfByKey.set(`${packId}::${def.model.gltf}`, gltfAsset);
      this.gltfByKey.set(def.model.gltf, gltfAsset);
    }
  }

  registerBallSkin(def: KatamariBallSkinDef): void {
    const res = validateBallSkin(def);
    if (!res.valid) {
      const msg = res.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
      throw new Error(`Invalid ball skin "${def?.id ?? 'unknown'}": ${msg}`);
    }
    this.ballSkins.set(def.id, def);
  }

  getObject(id: string): KatamariObjectDef | undefined {
    return this.objects.get(id);
  }

  getAllObjects(): KatamariObjectDef[] {
    return Array.from(this.objects.values());
  }

  getLevel(id: string): KatamariLevelDef | undefined {
    return this.levels.get(id);
  }

  getAllLevels(): KatamariLevelDef[] {
    return Array.from(this.levels.values());
  }

  getCharacter(id: string): KatamariCharacterDef | undefined {
    return this.characters.get(id);
  }

  getAllCharacters(): KatamariCharacterDef[] {
    return Array.from(this.characters.values());
  }

  getBallSkin(id: string): KatamariBallSkinDef | undefined {
    return this.ballSkins.get(id);
  }

  getPacks(): KatamariPackManifest[] {
    return Array.from(this.packs.values());
  }

  resolveObjectGltf(objectId: string): GltfAssetSource | undefined {
    const def = this.objects.get(objectId);
    if (!def) return undefined;
    const packId = this.objectPackById.get(objectId);
    if (packId) {
      const scoped = this.gltfByKey.get(`${packId}::${def.model.gltf}`);
      if (scoped) return scoped;
    }
    return this.gltfByKey.get(def.model.gltf);
  }

  resolveCharacterGltf(characterId: string): GltfAssetSource | undefined {
    const def = this.characters.get(characterId);
    if (!def) return undefined;
    const packId = this.characterPackById.get(characterId);
    if (packId) {
      const scoped = this.gltfByKey.get(`${packId}::${def.model.gltf}`);
      if (scoped) return scoped;
    }
    return this.gltfByKey.get(def.model.gltf);
  }
}
