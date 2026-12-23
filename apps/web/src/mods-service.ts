import type { ContentPackBundle, GltfAssetSource, KatamariGame } from '@jeffscottward/katamari-engine';
import type {
  InstalledPack,
  InstallSource,
  ModStore,
  StoredCharacter,
  StoredLevel,
  StoredPack,
} from '@jeffscottward/katamari-mods';
import {
  PackError,
  checkPackLevels,
  draftProblems,
  findDependents,
  openModStore,
  preparePackInstall,
  recheckStoredPack,
} from '@jeffscottward/katamari-mods';
import type {
  CharacterCustomization,
  GateIssue,
  KatamariCharacterDef,
  KatamariLevelDef,
  ObjectCost,
  ValidPack,
} from '@jeffscottward/katamari-schema';
import { inspectGltf, objectLookup, validateCharacter, validateLevel } from '@jeffscottward/katamari-schema';

/** Registry owner of the levels and characters the player made. */
const LOCAL = 'local';
/** Followed by the ID of the tab that is loading mods. */
const LOADING_FLAG = 'katamari:mods-loading:';
/** Held by one tab at a time while it changes stored content. */
const STORE_LOCK = 'katamari-mods';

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
  /** In safe mode: saved characters that were left out, so the player can delete a bad one. */
  readonly leftOutCharacters: StoredCharacter[] = [];
  /** npm names the game refuses. Filled when the gallery opens and before each install. */
  blocked: ReadonlySet<string> = new Set();

  private readonly game: KatamariGame;
  private readonly builtIns: readonly BuiltInPack[];
  private readonly builtInObjects = new Map<string, ObjectCost>();
  private readonly blobUrls = new Map<string, string[]>();
  private readonly listeners = new Set<() => void>();
  private store!: ModStore;
  private readonly tabId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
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

  /** npm name of the pack an object or a music track comes from. */
  readonly ownerOf = (id: string, kind: 'object' | 'music' = 'object'): string | undefined => {
    const packId = this.game.registry.getOwner(kind, id);
    return (
      this.builtIns.find((b) => b.bundle.manifest.id === packId)?.npmName ??
      this.installed.find((p) => p.pack.manifest.id === packId)?.stored.name
    );
  };

  /** The player's own levels that are ready to play. */
  playableLevels(): KatamariLevelDef[] {
    return this.levels.map((l) => l.level).filter((l) => this.isPlayable(l));
  }

  isPlayable(level: KatamariLevelDef): boolean {
    return draftProblems(level, this.lookup).length === 0;
  }

  /** Levels from installed packs. */
  packLevels(): Array<{ level: KatamariLevelDef; packName: string }> {
    return this.installed.flatMap((p) => p.pack.levels.map((level) => ({ level, packName: p.pack.manifest.name })));
  }

  async init(): Promise<void> {
    this.store = await openModStore();
    this.holdTabLock();
    this.safeMode = await this.lastStartCrashed();

    const [packs, levels, characters] = await Promise.all([
      this.store.list('packs').catch(() => []),
      this.store.list('levels').catch(() => []),
      this.store.list('characters').catch(() => []),
    ]);
    if (this.safeMode) {
      // Packs and characters bring models, so they stay out. They are listed, so the bad one can be removed.
      const error = new PackError('Left out because the last start did not finish.');
      this.broken.push(...packs.map(({ name, version, source }) => ({ name, version, source, error })));
      this.leftOutCharacters.push(...characters);
      for (const stored of levels) if (stored?.level && typeof stored.id === 'string') this.addLevel(stored);
      this.changed();
      return;
    }
    // A tab in the background draws nothing, so it cannot tell whether the mods are fine.
    if (packs.length + characters.length > 0 && document.visibilityState === 'visible') {
      // Cleared by markStable or when the page closes. A crash leaves it set.
      this.setFlag(true);
      window.addEventListener('pagehide', () => this.setFlag(false));
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') this.setFlag(false);
      });
    }
    if (packs.length > 0) await this.refreshBlocked();

    this.adoptPacks(packs);
    for (const stored of levels) {
      // A draft with problems stays in the list, so the player can open and repair it.
      if (stored?.level && typeof stored.id === 'string') this.addLevel(stored);
    }
    for (const stored of characters) this.adoptCharacter(stored);
    this.changed();
  }

  /** Checks stored packs again and registers them. Those that fail go to `broken` with the reason. */
  private adoptPacks(packs: readonly StoredPack[]): void {
    const refuse = ({ name, version, source }: StoredPack, err: unknown) => {
      this.broken.push({ name, version, source, error: err instanceof PackError ? err : new PackError(String(err)) });
    };
    const checked: InstalledPack[] = [];
    for (const stored of packs) {
      try {
        if (this.blocked.has(stored.name)) throw new PackError('This pack is blocked in this game.');
        const pack = recheckStoredPack(stored);
        const { id } = pack.manifest;
        const twin = [...this.installed, ...checked].find((p) => p.pack.manifest.id === id && p.stored.name !== stored.name);
        if (twin) throw new PackError(`Its pack ID "${id}" is already used by ${twin.stored.name}.`);
        checked.push({ stored, pack });
      } catch (err) {
        refuse(stored, err);
      }
    }
    // Levels may use objects of other packs, so all objects must be known before levels are checked.
    const objects = objectLookup([...this.installed, ...checked].map((p) => p.pack));
    for (const item of checked) {
      try {
        checkPackLevels(item.pack, (id) => this.builtInObjects.get(id) ?? objects(id));
        this.register(item);
      } catch (err) {
        refuse(item.stored, err);
      }
    }
  }

  private adoptCharacter(stored: StoredCharacter): void {
    if (!validateCharacter(stored?.def).valid) return;
    const report = inspectGltf(stored.model, stored.def.model.gltf.endsWith('.glb'));
    if (report.problems.length === 0) this.addCharacter(stored);
  }

  /** Takes over what another tab has installed, removed or saved since this tab read the storage. */
  private async sync(): Promise<void> {
    if (!this.store.persistent || this.safeMode) return;
    const [packs, levels, characters] = await Promise.all([
      this.store.list('packs'),
      this.store.list('levels'),
      this.store.list('characters'),
    ]);
    for (const item of [...this.installed]) {
      if (!packs.some((p) => p.name === item.stored.name)) this.dropPack(item);
    }
    const known = (p: StoredPack) =>
      this.installed.some((i) => i.stored.name === p.name && i.stored.installedAt === p.installedAt) ||
      this.broken.some((b) => b.name === p.name && b.version === p.version);
    this.adoptPacks(packs.filter((p) => !known(p)));
    for (const mine of [...this.levels]) if (!levels.some((l) => l.id === mine.id)) this.dropLevel(mine.id);
    for (const l of levels) if (!this.levels.some((x) => x.id === l.id && x.updatedAt === l.updatedAt)) this.addLevel(l);
    for (const mine of [...this.characters]) if (!characters.some((c) => c.id === mine.id)) this.dropCharacter(mine.id);
    for (const c of characters) {
      if (!this.characters.some((x) => x.id === c.id && x.updatedAt === c.updatedAt)) this.adoptCharacter(c);
    }
  }

  /** The game has run for a while with everything loaded, so the mods did not crash it. */
  markStable(): void {
    this.setFlag(false);
  }

  /** A lock ends when its tab closes or crashes, so other tabs can see that this one is alive. */
  private holdTabLock(): void {
    void navigator.locks?.request(LOADING_FLAG + this.tabId, () => new Promise(() => {})).catch(() => undefined);
  }

  /** True when a tab that is gone left its "loading mods" flag behind. */
  private async lastStartCrashed(): Promise<boolean> {
    try {
      const flags = Object.keys(window.localStorage).filter((key) => key.startsWith(LOADING_FLAG));
      if (flags.length === 0) return false;
      const held = (await navigator.locks?.query())?.held ?? [];
      const dead = flags.filter((key) => !held.some((lock) => lock.name === key));
      for (const key of dead) window.localStorage.removeItem(key);
      return dead.length > 0;
    } catch {
      return false;
    }
  }

  private setFlag(on: boolean): void {
    try {
      if (on) window.localStorage.setItem(LOADING_FLAG + this.tabId, '1');
      else window.localStorage.removeItem(LOADING_FLAG + this.tabId);
    } catch {
      // Without storage there are no saved mods either.
    }
  }

  async refreshBlocked(): Promise<void> {
    try {
      const res = await fetch('/blocked-packs.json', { cache: 'no-cache', signal: AbortSignal.timeout(4000) });
      const body = (await res.json()) as { packs?: unknown };
      if (Array.isArray(body.packs)) this.blocked = new Set(body.packs.filter((x): x is string => typeof x === 'string'));
    } catch {
      // Offline or slow: keep the last known list.
    }
  }

  /** The gate checks the file format. This loads each new model once, so nothing is stored that cannot be shown. */
  private async checkModelsLoad(pack: ValidPack): Promise<void> {
    const issues: GateIssue[] = [];
    for (const [file, { bytes }] of pack.models) {
      try {
        await this.game.sceneRenderer.tryLoadModel(bytes);
      } catch (err) {
        issues.push({ file, rule: 'gltf-load', message: `the model does not load: ${err instanceof Error ? err.message.slice(0, 140) : 'unknown error'}` });
      }
    }
    if (issues.length > 0) throw new PackError('A model in this pack cannot be shown.', issues);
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

  /** One change at a time, in this tab and between tabs. Each starts from what is really stored. */
  private queue<T>(job: () => Promise<T>): Promise<T> {
    const synced = async () => {
      await this.sync().catch(() => undefined);
      return job();
    };
    const locked = async (): Promise<T> => (navigator.locks ? await navigator.locks.request(STORE_LOCK, synced) : synced());
    const run = this.busy.then(locked, locked);
    this.busy = run.catch(() => undefined);
    return run;
  }

  install(source: InstallSource): Promise<InstalledPack> {
    if (this.safeMode) return Promise.reject(new PackError('Your mods are off. Turn them on under Installed, then try again.'));
    return this.queue(async () => {
      await this.refreshBlocked();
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
      await this.checkModelsLoad(item.pack);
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
      const item = this.installed.find((p) => p.stored.name === npmName);
      if (item) {
        const users = findDependents(item, this.installed, this.levels.map((l) => l.level));
        if (users.length > 0) throw new PackError(`Still used by ${users.join(', ')}. Remove that first.`);
      }
      await this.store.delete('packs', npmName);
      if (item) this.dropPack(item);
      const wasBroken = this.broken.findIndex((b) => b.name === npmName);
      if (wasBroken >= 0) this.broken.splice(wasBroken, 1);
      this.changed();
    });
  }

  private dropPack(item: InstalledPack): void {
    const packId = item.pack.manifest.id;
    this.installed.splice(this.installed.indexOf(item), 1);
    this.game.removePack(packId);
    for (const url of this.blobUrls.get(packId) ?? []) URL.revokeObjectURL(url);
    this.blobUrls.delete(packId);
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

  /** Ends a test play: the saved version counts again, or nothing when the level was never saved. */
  dropDraft(id: string): void {
    const saved = this.levels.find((l) => l.id === id);
    if (saved) this.addLevel(saved);
    else this.game.registry.unregister('level', id);
  }

  /**
   * Saves a draft, also one that is not ready to play. When the write fails it stays for this session and throws.
   * Throws without saving when another tab has saved a newer version.
   */
  saveLevel(level: KatamariLevelDef): Promise<void> {
    const seen = this.levels.find((l) => l.id === level.id)?.updatedAt;
    const stored: StoredLevel = { id: level.id, level: structuredClone(level), updatedAt: Date.now() };
    return this.queue(async () => {
      const now = this.levels.find((l) => l.id === level.id)?.updatedAt;
      if (now !== undefined && now !== seen) {
        throw new Error('Not saved: this level was changed in another tab.');
      }
      this.addLevel(stored);
      this.changed();
      await this.store.put('levels', stored);
      this.askToKeep();
    });
  }

  deleteLevel(id: string): Promise<void> {
    return this.queue(async () => {
      await this.store.delete('levels', id);
      this.dropLevel(id);
      this.changed();
    });
  }

  private dropLevel(id: string): void {
    const at = this.levels.findIndex((l) => l.id === id);
    if (at >= 0) this.levels.splice(at, 1);
    this.game.registry.unregister('level', id);
  }

  private addCharacter(stored: StoredCharacter): void {
    const at = this.characters.findIndex((c) => c.id === stored.id);
    if (at >= 0) this.characters[at] = stored;
    else this.characters.push(stored);
    this.game.sceneRenderer.evictModels([stored.id]);
    this.game.registry.registerCharacter(stored.def, stored.model, LOCAL);
  }

  /** Saves a customized character with its own copy of the model. An `id` that exists is replaced. */
  async saveCharacter(
    id: string,
    baseId: string,
    name: string,
    customization: CharacterCustomization,
  ): Promise<StoredCharacter> {
    const { registry } = this.game;
    const base = registry.getCharacter(baseId);
    const source = registry.resolveCharacterGltf(baseId);
    if (!base || !source) throw new Error('The model of this character is missing.');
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
    return this.queue(async () => {
      this.addCharacter(stored);
      this.changed();
      await this.store.put('characters', stored);
      this.askToKeep();
      return stored;
    });
  }

  deleteCharacter(id: string): Promise<void> {
    return this.queue(async () => {
      await this.store.delete('characters', id);
      this.dropCharacter(id);
      const leftOut = this.leftOutCharacters.findIndex((c) => c.id === id);
      if (leftOut >= 0) this.leftOutCharacters.splice(leftOut, 1);
      this.changed();
    });
  }

  private dropCharacter(id: string): void {
    const at = this.characters.findIndex((c) => c.id === id);
    if (at >= 0) this.characters.splice(at, 1);
    this.game.registry.unregister('character', id);
  }

  /** Asks the browser not to clear our storage when the disk is full. It may say no. */
  private askToKeep(): void {
    void navigator.storage?.persist?.().catch(() => false);
  }
}
