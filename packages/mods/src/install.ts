import type { KatamariLevelDef, ObjectCost, ValidPack } from '@jeffscottward/katamari-schema';
import { PACK_LIMITS, checkLevel, objectLookup, sceneryKey, validatePackFiles } from '@jeffscottward/katamari-schema';
import { PackError } from './errors.js';
import { readPackageJson } from './package-json.js';
import type { StoredPack } from './store.js';
import { readTgz } from './tar.js';

export interface InstalledPack {
  stored: StoredPack;
  pack: ValidPack;
}

export interface InstallEnv {
  /** Package name and pack ID of every pack that is part of the game. */
  builtIns: ReadonlyMap<string, string>;
  lookupBuiltIn: (objectId: string) => ObjectCost | undefined;
  installed: readonly InstalledPack[];
  /** Levels the player made. An update may not take away objects they use. */
  savedLevels: readonly KatamariLevelDef[];
  now?: () => number;
}

const usesPack = (level: KatamariLevelDef, packId: string) =>
  [...level.placements.map((p) => p.objectId), ...[...(level.scenery ?? []), ...level.surfaces].map((s) => s.model)].some((name) =>
    name?.startsWith(`${packId}:`),
  );

/** Names of the packs and saved levels that would break without this pack. */
export function findDependents(
  target: InstalledPack,
  installed: readonly InstalledPack[],
  savedLevels: readonly KatamariLevelDef[],
): string[] {
  const id = target.pack.manifest.id;
  return [
    ...installed
      .filter((p) => p !== target && p.pack.levels.some((l) => usesPack(l, id)))
      .map((p) => p.pack.manifest.name),
    ...savedLevels.filter((l) => usesPack(l, id)).map((l) => `your level "${l.name}"`),
  ];
}

/** Runs the gate on a pack that is already stored. Used at every start. */
export function recheckStoredPack(stored: StoredPack): ValidPack {
  const res = validatePackFiles(new Map(Object.entries(stored.files)));
  if (!res.ok) throw new PackError('This pack no longer passes the safety checks.', res.issues);
  return res.pack;
}

/** Levels can only be checked once the objects of every installed pack are known. */
export function checkPackLevels(pack: ValidPack, lookup: (id: string) => ObjectCost | undefined): void {
  const issues = pack.levels.flatMap((l) => checkLevel(l, lookup));
  if (issues.length > 0) throw new PackError('A level in this pack cannot be played.', issues);
}

/**
 * Splits packs into those whose levels can be played together and those that must stay out. Levels may use objects of
 * the other packs, so when one is refused the rest is checked again without it.
 */
export function packsThatFit<T extends { pack: ValidPack }>(
  items: readonly T[],
  lookupBuiltIn: (objectId: string) => ObjectCost | undefined,
): { fit: T[]; refused: Array<{ item: T; error: PackError }> } {
  let fit = [...items];
  const refused: Array<{ item: T; error: PackError }> = [];
  for (let before = -1; before !== fit.length; ) {
    before = fit.length;
    const objects = objectLookup(fit.map((i) => i.pack));
    fit = fit.filter((item) => {
      try {
        checkPackLevels(item.pack, (id) => lookupBuiltIn(id) ?? objects(id));
        return true;
      } catch (err) {
        refused.push({ item, error: err as PackError });
        return false;
      }
    });
  }
  return { fit, refused };
}

/** Reads a .tgz pack and checks it completely. It changes nothing: the caller stores and registers the result. */
export async function preparePackInstall(tgz: Uint8Array, env: InstallEnv): Promise<InstalledPack> {
  const files = await readTgz(tgz);
  const spec = readPackageJson(files.get('package.json'));
  if (!spec) throw new PackError('The file has no package.json with a valid name and version.');
  const { name, version } = spec;
  if (env.builtIns.has(name)) throw new PackError(`"${name}" is already part of the game.`);
  const old = env.installed.find((p) => p.stored.name === name);

  if (!files.has('pack.json')) {
    throw new PackError(`"${name}" is not a Bundlebop pack.`, [
      { file: 'pack.json', rule: 'missing-file', message: 'the package has no pack.json' },
    ]);
  }
  const res = validatePackFiles(files);
  if (!res.ok) throw new PackError(`"${name}" was refused by the safety checks.`, res.issues);
  const { pack } = res;

  const others = env.installed.filter((p) => p !== old);
  const { id } = pack.manifest;
  const twin =
    [...env.builtIns].find(([, builtInId]) => builtInId === id)?.[0] ??
    others.find((p) => p.pack.manifest.id === id)?.stored.name;
  if (twin) {
    throw new PackError(`"${name}" was refused.`, [
      {
        file: 'pack.json',
        rule: 'pack-id',
        message: `the pack ID "${id}" is already used by ${twin}`,
      },
    ]);
  }

  const have = new Set([name, ...others.map((p) => p.stored.name)]);
  const needs = [...new Set(pack.levels.flatMap((l) => l.packDependencies))].filter(
    (dep) => !have.has(dep) && !env.builtIns.has(dep),
  );
  if (needs.length > 0) throw new PackError(`"${name}" needs ${needs.join(', ')}. Open the file of that pack first.`);

  const installedObjects = objectLookup([...others.map((p) => p.pack), pack]);
  const lookup = (id: string) => installedObjects(id) ?? env.lookupBuiltIn(id);
  checkPackLevels(pack, lookup);

  if (old) {
    const levels = [...others.flatMap((p) => p.pack.levels), ...env.savedLevels];
    const gone = (l: KatamariLevelDef) =>
      l.placements.some((p) => !lookup(p.objectId)) ||
      [...(l.scenery ?? []), ...l.surfaces].some((s) => {
        if (!s.model?.startsWith(`${old.pack.manifest.id}:`)) return false;
        // Scenery cannot have image textures, so a model that gets them is as good as gone.
        return lookup(sceneryKey(s.model))?.pictured !== false;
      });
    const broken = levels.filter((l) => usesPack(l, old.pack.manifest.id) && gone(l));
    if (broken.length > 0) {
      throw new PackError(`Version ${version} removes things that "${broken[0]!.name}" uses, so the old version stays.`);
    }
  }

  // Store only what the game reads.
  const keep = new Set([
    'pack.json',
    'package.json',
    pack.manifest.creditsFile,
    ...Object.values(pack.manifest.entries).flat(),
    ...pack.models.keys(),
    ...pack.images.keys(),
  ]);
  const stored: StoredPack = {
    name,
    version,
    installedAt: (env.now ?? Date.now)(),
    bytes: 0,
    files: {},
  };
  for (const [path, bytes] of files) {
    if (!keep.has(path)) continue;
    stored.files[path] = bytes;
    stored.bytes += bytes.length;
  }
  const total = others.reduce((sum, p) => sum + p.stored.bytes, stored.bytes);
  if (others.length + 1 > PACK_LIMITS.installedPacks || total > PACK_LIMITS.installedBytes) {
    throw new PackError(
      `You can have ${PACK_LIMITS.installedPacks} packs and ${PACK_LIMITS.installedBytes / 1048576} MB. Remove a pack first.`,
    );
  }
  return { stored, pack };
}
