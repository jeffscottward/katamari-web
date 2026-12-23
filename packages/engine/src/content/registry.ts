import type {
  KatamariBallSkinDef,
  KatamariCharacterDef,
  KatamariLevelDef,
  KatamariMusicDef,
  KatamariObjectDef,
  KatamariPackManifest,
  KatamariTexturePackDef,
  ValidationResult,
} from '@jeffscottward/katamari-schema';
import {
  validateBallSkin,
  validateCharacter,
  validateLevel,
  validateMusic,
  validateObject,
  validatePack,
  validateTexturePack,
} from '@jeffscottward/katamari-schema';

/** Parsed GLTF JSON, GLTF or GLB bytes, or a URL. */
export type GltfAssetSource = Record<string, unknown> | Uint8Array | string;

export interface ContentPackBundle {
  manifest: KatamariPackManifest;
  objects?: readonly KatamariObjectDef[];
  levels?: readonly KatamariLevelDef[];
  characters?: readonly KatamariCharacterDef[];
  ballSkins?: readonly KatamariBallSkinDef[];
  texturePacks?: readonly KatamariTexturePackDef[];
  music?: readonly KatamariMusicDef[];
  /** Map of model.gltf relative path -> parsed GLTF JSON object, bytes or URL string */
  gltfAssets?: Record<string, GltfAssetSource>;
  /** Map of texture image path -> URL (http, blob: or data:) */
  imageUrls?: Record<string, string>;
}

export type ContentKind = 'object' | 'level' | 'character' | 'ballSkin' | 'texturePack' | 'music';

interface ContentTypes {
  object: KatamariObjectDef;
  level: KatamariLevelDef;
  character: KatamariCharacterDef;
  ballSkin: KatamariBallSkinDef;
  texturePack: KatamariTexturePackDef;
  music: KatamariMusicDef;
}

interface Entry<T> {
  def: T;
  packId: string;
}

const VALIDATORS: { [K in ContentKind]: (input: unknown) => ValidationResult<ContentTypes[K]> } = {
  object: validateObject,
  level: validateLevel,
  character: validateCharacter,
  ballSkin: validateBallSkin,
  texturePack: validateTexturePack,
  music: validateMusic,
};
const LABELS: Record<ContentKind, string> = {
  object: 'object',
  level: 'level',
  character: 'character',
  ballSkin: 'ball skin',
  texturePack: 'texture pack',
  music: 'music track',
};
/** Pack ID for content that is registered on its own, without a pack. */
const CUSTOM_PACK = 'custom';

/**
 * Pure data-driven registry for modular Katamari packs.
 * Adding a new object via JSON + GLTF requires zero engine code changes.
 */
export class ContentRegistry {
  private readonly packs = new Map<string, KatamariPackManifest>();
  private readonly tables: { [K in ContentKind]: Map<string, Entry<ContentTypes[K]>> } = {
    object: new Map(),
    level: new Map(),
    character: new Map(),
    ballSkin: new Map(),
    texturePack: new Map(),
    music: new Map(),
  };
  /** Keyed by `${packId}::${path}`. */
  private readonly gltf = new Map<string, GltfAssetSource>();
  private readonly images = new Map<string, string>();

  /** Adds a whole pack, or throws and adds nothing. An ID that another pack owns is refused. */
  registerPack(bundle: ContentPackBundle): void {
    const manifestRes = validatePack(bundle.manifest);
    if (!manifestRes.valid) {
      const msg = manifestRes.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
      throw new Error(`Invalid pack manifest "${bundle.manifest?.id ?? 'unknown'}": ${msg}`);
    }
    const packId = bundle.manifest.id;
    const content: { [K in ContentKind]: readonly ContentTypes[K][] } = {
      object: bundle.objects ?? [],
      level: bundle.levels ?? [],
      character: bundle.characters ?? [],
      ballSkin: bundle.ballSkins ?? [],
      texturePack: bundle.texturePacks ?? [],
      music: bundle.music ?? [],
    };
    const kinds = Object.keys(content) as ContentKind[];
    for (const kind of kinds) for (const def of content[kind]) this.check(kind, def, packId);

    this.unregisterPack(packId);
    this.packs.set(packId, bundle.manifest);
    for (const kind of kinds) for (const def of content[kind]) this.commit(kind, def, packId);
    for (const [path, asset] of Object.entries(bundle.gltfAssets ?? {})) {
      this.gltf.set(`${packId}::${path}`, asset);
    }
    for (const [path, url] of Object.entries(bundle.imageUrls ?? {})) {
      this.images.set(`${packId}::${path}`, url);
    }
  }

  /** Removes a pack and returns the IDs of everything that went with it. */
  unregisterPack(packId: string): string[] {
    const removed: string[] = [];
    for (const table of Object.values(this.tables) as Array<Map<string, Entry<unknown>>>) {
      for (const [id, entry] of table) {
        if (entry.packId !== packId) continue;
        table.delete(id);
        removed.push(id);
      }
    }
    for (const map of [this.gltf, this.images]) {
      for (const key of map.keys()) if (key.startsWith(`${packId}::`)) map.delete(key);
    }
    this.packs.delete(packId);
    return removed;
  }

  private check<K extends ContentKind>(kind: K, def: ContentTypes[K], packId: string): void {
    const res = VALIDATORS[kind](def);
    if (!res.valid) {
      const msg = res.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
      throw new Error(`Invalid ${LABELS[kind]} "${def?.id ?? 'unknown'}": ${msg}`);
    }
    const owner = this.tables[kind].get(def.id)?.packId;
    if (owner !== undefined && owner !== packId) {
      throw new Error(`The ${LABELS[kind]} ID "${def.id}" already belongs to pack "${owner}"`);
    }
  }

  private commit<K extends ContentKind>(kind: K, def: ContentTypes[K], packId: string): void {
    this.tables[kind].set(def.id, { def, packId });
  }

  private add<K extends ContentKind>(kind: K, def: ContentTypes[K], packId: string): void {
    this.check(kind, def, packId);
    this.commit(kind, def, packId);
  }

  registerObject(def: KatamariObjectDef, gltfAsset?: GltfAssetSource, packId = CUSTOM_PACK): void {
    this.add('object', def, packId);
    if (gltfAsset) this.gltf.set(`${packId}::${def.model.gltf}`, gltfAsset);
  }

  registerLevel(def: KatamariLevelDef, packId = CUSTOM_PACK): void {
    this.add('level', def, packId);
  }

  registerCharacter(def: KatamariCharacterDef, gltfAsset?: GltfAssetSource, packId = CUSTOM_PACK): void {
    this.add('character', def, packId);
    if (gltfAsset) this.gltf.set(`${packId}::${def.model.gltf}`, gltfAsset);
  }

  registerBallSkin(def: KatamariBallSkinDef, packId = CUSTOM_PACK): void {
    this.add('ballSkin', def, packId);
  }

  /** Removes one item, for example a deleted player level. */
  unregister(kind: ContentKind, id: string): void {
    this.tables[kind].delete(id);
  }

  private all<K extends ContentKind>(kind: K): Array<ContentTypes[K]> {
    return [...this.tables[kind].values()].map((e) => e.def as ContentTypes[K]);
  }

  /** The pack an item belongs to; "custom" for items registered on their own. */
  getOwner(kind: ContentKind, id: string): string | undefined {
    return this.tables[kind].get(id)?.packId;
  }

  getObject(id: string): KatamariObjectDef | undefined {
    return this.tables.object.get(id)?.def;
  }

  getAllObjects(): KatamariObjectDef[] {
    return this.all('object');
  }

  getLevel(id: string): KatamariLevelDef | undefined {
    return this.tables.level.get(id)?.def;
  }

  getAllLevels(): KatamariLevelDef[] {
    return this.all('level');
  }

  getCharacter(id: string): KatamariCharacterDef | undefined {
    return this.tables.character.get(id)?.def;
  }

  getAllCharacters(): KatamariCharacterDef[] {
    return this.all('character');
  }

  getBallSkin(id: string): KatamariBallSkinDef | undefined {
    return this.tables.ballSkin.get(id)?.def;
  }

  getAllBallSkins(): KatamariBallSkinDef[] {
    return this.all('ballSkin');
  }

  getTexturePack(id: string): KatamariTexturePackDef | undefined {
    return this.tables.texturePack.get(id)?.def;
  }

  getAllTexturePacks(): KatamariTexturePackDef[] {
    return this.all('texturePack');
  }

  getAllMusic(): KatamariMusicDef[] {
    return this.all('music');
  }

  getPacks(): KatamariPackManifest[] {
    return Array.from(this.packs.values());
  }

  private asset(kind: 'object' | 'character' | 'ballSkin', id: string, path?: string): GltfAssetSource | undefined {
    const packId = this.tables[kind].get(id)?.packId;
    return packId === undefined || path === undefined ? undefined : this.gltf.get(`${packId}::${path}`);
  }

  resolveObjectGltf(objectId: string): GltfAssetSource | undefined {
    return this.asset('object', objectId, this.getObject(objectId)?.model.gltf);
  }

  /** A scenery model: `pack:name` is the file `models/name.gltf` of that pack. */
  resolveSceneryGltf(model: string): GltfAssetSource | undefined {
    const [packId, name] = model.split(':');
    return this.gltf.get(`${packId}::models/${name}.gltf`) ?? this.gltf.get(`${packId}::models/${name}.glb`);
  }

  resolveCharacterGltf(characterId: string): GltfAssetSource | undefined {
    return this.asset('character', characterId, this.getCharacter(characterId)?.model.gltf);
  }

  resolveBallSkinGltf(skinId: string): GltfAssetSource | undefined {
    return this.asset('ballSkin', skinId, this.getBallSkin(skinId)?.model?.gltf);
  }

  resolveTextureUrl(texturePackId: string, path: string): string | undefined {
    const packId = this.tables.texturePack.get(texturePackId)?.packId;
    return packId === undefined ? undefined : this.images.get(`${packId}::${path}`);
  }
}
