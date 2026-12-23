import type { ContentPackBundle, GltfAssetSource, KatamariGame } from '@jeffscottward/katamari-engine';
import type {
  InstallEnv,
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
  fetchPack,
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
/** Another tab saved this level after it was opened here. */
export class SaveConflictError extends Error {
  constructor() {
    super('This level was changed in another tab.');
  }
}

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
  private store: ModStore | undefined;
  /**
   * Items whose last write failed, with the revision that is really stored. They live in this tab only, so reading
   * the storage must not drop them.
   */
  private readonly unsaved = new Map<string, number | null>();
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
    return this.store?.persistent ?? true;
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

  /** Loads everything. Actions the player starts meanwhile wait for it. */
  init(): Promise<void> {
    const run = this.busy.then(() => this.load());
    this.busy = run.catch(() => undefined);
    return run;
  }

  private async load(): Promise<void> {
    const store = await openModStore();
    this.store = store;
    this.holdTabLock();
    this.safeMode = await this.lastStartCrashed();

    const [packs, levels, characters] = await Promise.all([
      store.list('packs').catch(() => []),
      store.list('levels').catch(() => []),
      store.list('characters').catch(() => []),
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

  /** Takes over what another tab has installed, removed or saved. Tells whether anything is different now. */
  private async sync(store: ModStore): Promise<boolean> {
    if (!store.persistent || this.safeMode) return false;
    const [packs, levels, characters] = await Promise.all([
      store.list('packs'),
      store.list('levels'),
      store.list('characters'),
    ]);
    const mine = (id: string) => this.unsaved.has(id);
    const gonePacks = this.installed.filter((i) => !packs.some((p) => p.name === i.stored.name));
    const newPacks = packs.filter(
      (p) =>
        !this.installed.some((i) => i.stored.name === p.name && i.stored.installedAt === p.installedAt) &&
        !this.broken.some((b) => b.name === p.name && b.version === p.version),
    );
    const goneLevels = this.levels.filter((l) => !mine(l.id) && !levels.some((x) => x.id === l.id));
    const newLevels = levels.filter(
      (l) => !mine(l.id) && !this.levels.some((x) => x.id === l.id && x.updatedAt === l.updatedAt),
    );
    const goneCharacters = this.characters.filter((c) => !mine(c.id) && !characters.some((x) => x.id === c.id));
    const newCharacters = characters.filter(
      (c) => !mine(c.id) && !this.characters.some((x) => x.id === c.id && x.updatedAt === c.updatedAt),
    );
    gonePacks.forEach((item) => this.dropPack(item));
    this.adoptPacks(newPacks);
    goneLevels.forEach((l) => this.dropLevel(l.id));
    newLevels.forEach((l) => this.addLevel(l));
    goneCharacters.forEach((c) => this.dropCharacter(c.id));
    newCharacters.forEach((c) => this.adoptCharacter(c));
    return [gonePacks, newPacks, goneLevels, newLevels, goneCharacters, newCharacters].some((list) => list.length > 0);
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

  /**
   * One change at a time, in this tab and between tabs. Each starts from what is really stored.
   * Jobs must be quick: other tabs cannot save while one runs.
   */
  private queue<T>(job: (store: ModStore) => Promise<T>): Promise<T> {
    const synced = async () => {
      if (!this.store) throw new Error('The mods did not load. Reload the page.');
      if (await this.sync(this.store).catch(() => false)) this.changed();
      return job(this.store);
    };
    const locked = async (): Promise<T> => (navigator.locks ? await navigator.locks.request(STORE_LOCK, synced) : synced());
    const run = this.busy.then(locked, locked);
    this.busy = run.catch(() => undefined);
    return run;
  }

  private installEnv(): InstallEnv {
    return {
      fetch: (url) =>
        fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(60_000) }),
      builtIns: new Set(this.builtIns.map((b) => b.npmName)),
      lookupBuiltIn: (id) => this.builtInObjects.get(id),
      installed: this.installed,
      savedLevels: this.levels.map((l) => l.level),
      blocked: this.blocked,
    };
  }

  async install(source: InstallSource): Promise<InstalledPack> {
    // The slow part comes first and holds no lock: block list, download, checks, loading each model.
    await this.queue(async () => undefined);
    if (this.safeMode) throw new PackError('Your mods are off. Turn them on under Installed, then try again.');
    await this.refreshBlocked();
    const ready = 'spec' in source ? await fetchPack(source.spec, this.installEnv()) : source;
    await this.checkModelsLoad((await preparePackInstall(ready, this.installEnv())).pack);

    return this.queue(async (store) => {
      // Checked again, because other packs or levels may have changed meanwhile.
      const item = await preparePackInstall(ready, this.installEnv());
      const old = this.installed.find((p) => p.stored.name === item.stored.name);
      if (old && old.pack.manifest.id !== item.pack.manifest.id) {
        throw new PackError('The new version changed its pack ID. Remove the old version first.');
      }
      await store.put('packs', item.stored);
      try {
        this.register(item);
      } catch (err) {
        if (old) await store.put('packs', old.stored);
        else await store.delete('packs', item.stored.name);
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
    return this.queue(async (store) => {
      const item = this.installed.find((p) => p.stored.name === npmName);
      if (item) {
        const users = findDependents(item, this.installed, this.levels.map((l) => l.level));
        if (users.length > 0) throw new PackError(`Still used by ${users.join(', ')}. Remove that first.`);
      }
      await store.delete('packs', npmName);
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

  /** Whether this level is stored as it is, and the revision to save on top of. */
  storedState({ id, updatedAt }: StoredLevel): { saved: boolean; base: number | null } {
    const pending = this.unsaved.get(id);
    return pending === undefined ? { saved: true, base: updatedAt } : { saved: false, base: pending };
  }

  /**
   * Saves a draft, also one that is not ready to play, and returns its new revision. `base` is the revision the
   * draft was opened from. Throws SaveConflictError without saving when the stored level is a different one.
   * When the write fails the level stays for this session and this throws.
   */
  saveLevel(level: KatamariLevelDef, base: number | null): Promise<number> {
    const copy = structuredClone(level);
    return this.queue(async (store) => {
      const now = (await store.list('levels')).find((l) => l.id === copy.id)?.updatedAt;
      if (now !== undefined && now !== base) throw new SaveConflictError();
      const stored: StoredLevel = { id: copy.id, level: copy, updatedAt: Math.max(Date.now(), (now ?? 0) + 1) };
      this.unsaved.set(copy.id, now ?? null);
      this.addLevel(stored);
      this.changed();
      await store.put('levels', stored);
      this.unsaved.delete(copy.id);
      this.askToKeep();
      return stored.updatedAt;
    });
  }

  deleteLevel(id: string): Promise<void> {
    return this.queue(async (store) => {
      await store.delete('levels', id);
      this.unsaved.delete(id);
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
    return this.queue(async (store) => {
      this.unsaved.set(id, null);
      this.addCharacter(stored);
      this.changed();
      await store.put('characters', stored);
      this.unsaved.delete(id);
      this.askToKeep();
      return stored;
    });
  }

  deleteCharacter(id: string): Promise<void> {
    return this.queue(async (store) => {
      await store.delete('characters', id);
      this.unsaved.delete(id);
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
