import type { KatamariLevelDef, ObjectCost, ValidPack } from '@jeffscottward/katamari-schema';
import { PACK_LIMITS, checkLevel, objectLookup, validatePackFiles } from '@jeffscottward/katamari-schema';
import { PackError } from './errors.js';
import type { FetchLike, NpmDownload } from './npm-source.js';
import { downloadPack } from './npm-source.js';
import type { PackSpec } from './pack-spec.js';
import { parsePackSpec } from './pack-spec.js';
import type { StoredPack } from './store.js';
import { readTgz } from './tar.js';

export interface InstalledPack {
  stored: StoredPack;
  pack: ValidPack;
}

export interface InstallEnv {
  fetch: FetchLike;
  /** npm names of the packs that ship with the game. They always count as installed. */
  builtIns: ReadonlySet<string>;
  lookupBuiltIn: (objectId: string) => ObjectCost | undefined;
  installed: readonly InstalledPack[];
  /** Levels the player made. An update may not take away objects they use. */
  savedLevels: readonly KatamariLevelDef[];
  /** npm names the game refuses. */
  blocked: ReadonlySet<string>;
  now?: () => number;
}

/** An npm name, a download from `fetchPack`, or a file. */
export type InstallSource = { spec: string } | { npm: NpmDownload } | { tgz: Uint8Array };

const usesPack = (level: KatamariLevelDef, packId: string) =>
  level.placements.some((p) => p.objectId.startsWith(`${packId}:`));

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

function readPackageName(bytes: Uint8Array | undefined): PackSpec | null {
  if (!bytes) return null;
  try {
    const pkg = JSON.parse(new TextDecoder().decode(bytes)) as { name?: unknown; version?: unknown } | null;
    return typeof pkg?.name === 'string' ? parsePackSpec(`${pkg.name}@${String(pkg.version)}`) : null;
  } catch {
    return null;
  }
}

function refuseName(name: string, env: Pick<InstallEnv, 'builtIns' | 'blocked'>): void {
  if (env.builtIns.has(name)) throw new PackError(`"${name}" is already part of the game.`);
  if (env.blocked.has(name)) throw new PackError(`"${name}" is blocked in this game.`);
}

/** Only downloads, so a caller can do the slow part before it takes a lock. */
export async function fetchPack(
  name: string,
  env: Pick<InstallEnv, 'fetch' | 'builtIns' | 'blocked'>,
): Promise<{ npm: NpmDownload }> {
  const spec = parsePackSpec(name);
  if (!spec) throw new PackError('This is not an npm package name. Example: @scope/katamari-pack-name');
  refuseName(spec.name, env);
  return { npm: await downloadPack(env.fetch, spec) };
}

/**
 * Downloads or reads a pack and checks it completely. It changes nothing: the caller stores and
 * registers the result, or shows the PackError.
 */
export async function preparePackInstall(source: InstallSource, env: InstallEnv): Promise<InstalledPack> {
  let name: string;
  let version: string;
  let integrity = '';
  let tgz: Uint8Array;
  const from = 'tgz' in source ? 'file' : 'npm';

  let files: Map<string, Uint8Array>;
  if (!('tgz' in source)) {
    ({ name, version, integrity, tgz } = 'npm' in source ? source.npm : (await fetchPack(source.spec, env)).npm);
    refuseName(name, env);
    files = await readTgz(tgz);
  } else {
    tgz = source.tgz;
    files = await readTgz(tgz);
    const spec = readPackageName(files.get('package.json'));
    if (!spec) throw new PackError('The file has no package.json with a valid name and version.');
    ({ name, version } = spec);
    refuseName(name, env);
  }

  const old = env.installed.find((p) => p.stored.name === name);
  if (old && old.stored.source !== from) {
    throw new PackError(`"${name}" is already installed from ${old.stored.source === 'npm' ? 'npm' : 'a file'}. Remove it first.`);
  }

  if (!files.has('pack.json')) {
    throw new PackError(`"${name}" is not a Bundlebop pack.`, [
      { file: 'pack.json', rule: 'missing-file', message: 'the package has no pack.json' },
    ]);
  }
  const res = validatePackFiles(files);
  if (!res.ok) throw new PackError(`"${name}" was refused by the safety checks.`, res.issues);
  const { pack } = res;

  const others = env.installed.filter((p) => p !== old);
  const twin = others.find((p) => p.pack.manifest.id === pack.manifest.id);
  if (twin) {
    throw new PackError(`"${name}" was refused.`, [
      {
        file: 'pack.json',
        rule: 'pack-id',
        message: `the pack ID "${pack.manifest.id}" is already used by ${twin.stored.name}`,
      },
    ]);
  }

  const have = new Set([name, ...others.map((p) => p.stored.name)]);
  const needs = [...new Set(pack.levels.flatMap((l) => l.packDependencies))].filter(
    (dep) => !have.has(dep) && !env.builtIns.has(dep),
  );
  if (needs.length > 0) throw new PackError(`"${name}" needs ${needs.join(', ')}. Install that first.`, [], needs);

  const installedObjects = objectLookup([...others.map((p) => p.pack), pack]);
  const lookup = (id: string) => installedObjects(id) ?? env.lookupBuiltIn(id);
  checkPackLevels(pack, lookup);

  if (old) {
    const levels = [...others.flatMap((p) => p.pack.levels), ...env.savedLevels];
    const broken = levels.filter((l) => usesPack(l, old.pack.manifest.id) && l.placements.some((p) => !lookup(p.objectId)));
    if (broken.length > 0) {
      throw new PackError(`Version ${version} removes objects that "${broken[0]!.name}" uses, so the old version stays.`);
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
    source: from,
    integrity,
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
