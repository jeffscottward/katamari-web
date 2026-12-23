import type { ContentPackBundle, GltfAssetSource, KatamariGame } from '@jeffscottward/katamari-engine';
import type { InstalledPack, InstallSource, ModStore, StoredCharacter, StoredLevel } from '@jeffscottward/katamari-mods';
import {
  PackError,
  checkPackLevels,
  findDependents,
  newLocalId,
  openModStore,
  preparePackInstall,
  recheckStoredPack,
} from '@jeffscottward/katamari-mods';
import type {
  CharacterCustomization,
  KatamariCharacterDef,
  KatamariLevelDef,
  ObjectCost,
  ValidPack,
} from '@jeffscottward/katamari-schema';
import { inspectGltf, objectLookup, validateCharacter, validateLevel } from '@jeffscottward/katamari-schema';

/** Registry owner of the levels and characters the player made. */
const LOCAL = 'local';
const LOADING_FLAG = 'katamari:mods-loading';

export interface BuiltInPack {
  npmName: string;
  bundle: ContentPackBundle;
}

export interface BrokenPack {
  name: string;
  version: string;
  source: 'npm' | 'file';
  error: PackError;
}

function toBundle(pack: ValidPack): { bundle: ContentPackBundle; urls: string[] } {
  const imageUrls: Record<string, string> = {};
  for (const [path, { bytes, mime }] of pack.images) {
    imageUrls[path] = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  }
  const { manifest, objects, levels, characters, ballSkins, texturePacks, music } = pack;
  return {
    urls: Object.values(imageUrls),
    bundle: {
      manifest,
      objects,
      levels,
      characters,
      ballSkins,
      texturePacks,
      music,
      imageUrls,
      gltfAssets: Object.fromEntries([...pack.models].map(([path, m]) => [path, m.bytes])),
    },
  };
}

function modelBytes(source: GltfAssetSource): Uint8Array {
  if (typeof source === 'string') throw new Error('This model cannot be copied.');
  return source instanceof Uint8Array ? source : new TextEncoder().encode(JSON.stringify(source));
}

/** Everything the player adds to the game: installed packs, own levels and own characters. */
export class ModsService {
  readonly installed: InstalledPack[] = [];
  readonly broken: BrokenPack[] = [];
  readonly levels: StoredLevel[] = [];
  readonly characters: StoredCharacter[] = [];
  /** True when the last start crashed while mods were loading, so this start left them out. */
  safeMode = false;

  private readonly game: KatamariGame;
  private readonly builtIns: readonly BuiltInPack[];
  private readonly builtInObjects = new Map<string, ObjectCost>();
  private readonly blobUrls = new Map<string, string[]>();
  private readonly listeners = new Set<() => void>();
  private store!: ModStore;
  private blocked: ReadonlySet<string> = new Set();
  private busy: Promise<unknown> = Promise.resolve();

  constructor(game: KatamariGame, builtIns: readonly BuiltInPack[]) {
    this.game = game;
    this.builtIns = builtIns;
    for (const { bundle } of builtIns) {
      for (const def of bundle.objects ?? []) {
        const model = bundle.gltfAssets?.[def.model.gltf];
        const cost = model ? inspectGltf(modelBytes(model), false) : { primitives: 0, vertices: 0 };
        this.builtInObjects.set(def.id, { def, primitives: cost.primitives, vertices: cost.vertices });
      }
    }
  }

  /** False when the browser blocks storage. Mods then last until the page is closed. */
  get persistent(): boolean {
    return this.store.persistent;
  }

  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }

  private changed(): void {
    for (const l of this.listeners) l();
  }

  isBuiltIn(npmName: string): boolean {
    return this.builtIns.some((b) => b.npmName === npmName);
  }

  readonly lookup = (objectId: string): ObjectCost | undefined =>
    this.builtInObjects.get(objectId) ?? objectLookup(this.installed.map((p) => p.pack))(objectId);

  /** npm name of the pack an object comes from. */
  readonly ownerOf = (objectId: string): string | undefined => {
    const packId = this.game.registry.getOwner('object', objectId);
    return (
      this.builtIns.find((b) => b.bundle.manifest.id === packId)?.npmName ??
      this.installed.find((p) => p.pack.manifest.id === packId)?.stored.name
    );
  };

  /** Levels from installed packs. */
  packLevels(): Array<{ level: KatamariLevelDef; packName: string }> {
    return this.installed.flatMap((p) => p.pack.levels.map((level) => ({ level, packName: p.pack.manifest.name })));
  }

  async init(): Promise<void> {
    this.store = await openModStore();
    this.safeMode = this.readFlag();
    this.setFlag(false);
    if (this.safeMode) return;

    const [packs, levels, characters] = await Promise.all([
      this.store.list('packs').catch(() => []),
      this.store.list('levels').catch(() => []),
      this.store.list('characters').catch(() => []),
    ]);
    if (packs.length + characters.length > 0) {
      // Cleared after a few seconds of normal running or when the page closes. A crash leaves it set.
      this.setFlag(true);
      window.setTimeout(() => this.setFlag(false), 5000);
      window.addEventListener('pagehide', () => this.setFlag(false));
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') this.setFlag(false);
      });
    }
    if (packs.length > 0) this.blocked = await this.fetchBlocked();

    const checked: InstalledPack[] = [];
    for (const stored of packs) {
      const { name, version, source } = stored;
      try {
        if (this.blocked.has(name)) throw new PackError('This pack is blocked in this game.');
        checked.push({ stored, pack: recheckStoredPack(stored) });
      } catch (err) {
        this.broken.push({ name, version, source, error: err instanceof PackError ? err : new PackError(String(err)) });
      }
    }
    // Levels may use objects of other packs, so all objects must be known before levels are checked.
    const objects = objectLookup(checked.map((p) => p.pack));
    for (const item of checked) {
      try {
        checkPackLevels(item.pack, (id) => this.builtInObjects.get(id) ?? objects(id));
        this.register(item);
      } catch (err) {
        const { name, version, source } = item.stored;
        this.broken.push({ name, version, source, error: err instanceof PackError ? err : new PackError(String(err)) });
      }
    }
    for (const stored of levels) {
      // A draft with problems stays in the list, so the player can open and repair it.
      if (stored?.level && typeof stored.id === 'string') this.addLevel(stored);
    }
    for (const stored of characters) {
      if (!validateCharacter(stored?.def).valid) continue;
      const report = inspectGltf(stored.model, stored.def.model.gltf.endsWith('.glb'));
      if (report.problems.length === 0) this.addCharacter(stored);
    }
    this.changed();
  }

  private readFlag(): boolean {
    try {
      return window.localStorage.getItem(LOADING_FLAG) !== null;
    } catch {
      return false;
    }
  }

  private setFlag(on: boolean): void {
    try {
      if (on) window.localStorage.setItem(LOADING_FLAG, '1');
      else window.localStorage.removeItem(LOADING_FLAG);
    } catch {
      // Without storage there are no saved mods either.
    }
  }

  private async fetchBlocked(): Promise<ReadonlySet<string>> {
    try {
      const res = await fetch('/blocked-packs.json', { cache: 'no-cache' });
      const body = (await res.json()) as { packs?: unknown };
      return new Set(Array.isArray(body.packs) ? body.packs.filter((x): x is string => typeof x === 'string') : []);
    } catch {
      return this.blocked;
    }
  }

  private register(item: InstalledPack): void {
    const packId = item.pack.manifest.id;
    const { bundle, urls } = toBundle(item.pack);
    try {
      this.game.addPack(bundle);
    } catch (err) {
      for (const url of urls) URL.revokeObjectURL(url);
      throw err;
    }
    for (const url of this.blobUrls.get(packId) ?? []) URL.revokeObjectURL(url);
    this.blobUrls.set(packId, urls);
    const at = this.installed.findIndex((p) => p.stored.name === item.stored.name);
    if (at >= 0) this.installed[at] = item;
    else this.installed.push(item);
  }

  /** One install, update or removal at a time, so two taps cannot mix. */
  private queue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.busy.then(job, job);
    this.busy = run.catch(() => undefined);
    return run;
  }

  install(source: InstallSource): Promise<InstalledPack> {
    return this.queue(async () => {
      this.blocked = await this.fetchBlocked();
      const item = await preparePackInstall(source, {
        fetch: (url) => fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' }),
        builtIns: new Set(this.builtIns.map((b) => b.npmName)),
        lookupBuiltIn: (id) => this.builtInObjects.get(id),
        installed: this.installed,
        savedLevels: this.levels.map((l) => l.level),
        blocked: this.blocked,
      });
      const old = this.installed.find((p) => p.stored.name === item.stored.name);
      if (old && old.pack.manifest.id !== item.pack.manifest.id) {
        throw new PackError('The new version changed its pack ID. Remove the old version first.');
      }
      await this.store.put('packs', item.stored);
      try {
        this.register(item);
      } catch (err) {
        if (old) await this.store.put('packs', old.stored);
        else await this.store.delete('packs', item.stored.name);
        throw err;
      }
      const wasBroken = this.broken.findIndex((b) => b.name === item.stored.name);
      if (wasBroken >= 0) this.broken.splice(wasBroken, 1);
      this.askToKeep();
      this.changed();
      return item;
    });
  }

  remove(npmName: string): Promise<void> {
    return this.queue(async () => {
      const at = this.installed.findIndex((p) => p.stored.name === npmName);
      const item = this.installed[at];
      if (item) {
        const users = findDependents(item, this.installed, this.levels.map((l) => l.level));
        if (users.length > 0) throw new PackError(`Still used by ${users.join(', ')}. Remove that first.`);
      }
      await this.store.delete('packs', npmName);
      if (item) {
        const packId = item.pack.manifest.id;
        this.installed.splice(at, 1);
        this.game.removePack(packId);
        for (const url of this.blobUrls.get(packId) ?? []) URL.revokeObjectURL(url);
        this.blobUrls.delete(packId);
      }
      const wasBroken = this.broken.findIndex((b) => b.name === npmName);
      if (wasBroken >= 0) this.broken.splice(wasBroken, 1);
      this.changed();
    });
  }

  private addLevel(stored: StoredLevel): void {
    const at = this.levels.findIndex((l) => l.id === stored.id);
    if (at >= 0) this.levels[at] = stored;
    else this.levels.push(stored);
    if (validateLevel(stored.level).valid) this.game.registry.registerLevel(stored.level, LOCAL);
    else this.game.registry.unregister('level', stored.id);
  }

  /** Makes a level playable without saving it, for the editor's test play. */
  registerDraft(level: KatamariLevelDef): void {
    this.game.registry.registerLevel(level, LOCAL);
  }

  /** Saves a draft, also one that is not ready to play. When the write fails it stays for this session and throws. */
  async saveLevel(level: KatamariLevelDef): Promise<void> {
    const stored: StoredLevel = { id: level.id, level: structuredClone(level), updatedAt: Date.now() };
    this.addLevel(stored);
    this.changed();
    await this.store.put('levels', stored);
    this.askToKeep();
  }

  async deleteLevel(id: string): Promise<void> {
    await this.store.delete('levels', id);
    const at = this.levels.findIndex((l) => l.id === id);
    if (at >= 0) this.levels.splice(at, 1);
    this.game.registry.unregister('level', id);
    this.changed();
  }

  private addCharacter(stored: StoredCharacter): void {
    const at = this.characters.findIndex((c) => c.id === stored.id);
    if (at >= 0) this.characters[at] = stored;
    else this.characters.push(stored);
    this.game.sceneRenderer.evictModels([stored.id]);
    this.game.registry.registerCharacter(stored.def, stored.model, LOCAL);
  }

  /** Saves a customized character with its own copy of the model. `replaceId` updates an existing one. */
  async saveCharacter(
    baseId: string,
    name: string,
    customization: CharacterCustomization,
    replaceId?: string,
  ): Promise<StoredCharacter> {
    const { registry } = this.game;
    const base = registry.getCharacter(baseId);
    const source = registry.resolveCharacterGltf(baseId);
    if (!base || !source) throw new Error('The model of this character is missing.');
    const id = replaceId ?? newLocalId('char');
    const ext = base.model.gltf.endsWith('.glb') ? 'glb' : 'gltf';
    const def: KatamariCharacterDef = {
      ...base,
      id,
      name,
      model: { ...base.model, gltf: `models/${id.replace(':', '-')}.${ext}` },
      customization,
      basedOn: base.basedOn ?? base.id,
    };
    const res = validateCharacter(def);
    if (!res.valid) throw new Error(res.errors.map((e) => `${e.path} ${e.message}`).join('; '));
    const stored: StoredCharacter = {
      id,
      def,
      model: modelBytes(source),
      // Saving an own character again keeps the credits of the pack its model came from.
      credits:
        this.characters.find((c) => c.id === baseId)?.credits ?? `${base.name}: ${base.author}, ${base.license}`,
      updatedAt: Date.now(),
    };
    this.addCharacter(stored);
    this.changed();
    await this.store.put('characters', stored);
    this.askToKeep();
    return stored;
  }

  async deleteCharacter(id: string): Promise<void> {
    await this.store.delete('characters', id);
    const at = this.characters.findIndex((c) => c.id === id);
    if (at >= 0) this.characters.splice(at, 1);
    this.game.registry.unregister('character', id);
    this.changed();
  }

  /** Asks the browser not to clear our storage when the disk is full. It may say no. */
  private askToKeep(): void {
    void navigator.storage?.persist?.().catch(() => false);
  }
}
