import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { inspectGltf } from './gltf-rules.js';
import { PACK_LIMITS } from './limits.js';
import type { ValidPack } from './pack-rules.js';
import { checkLevel, objectLookup, validatePackFiles } from './pack-rules.js';
import type { KatamariPackManifest, ValidationIssue } from './types.js';

export interface PackDirectoryValidationReport {
  dir: string;
  valid: boolean;
  /** Name in package.json, which is what levels list as a dependency. */
  packageName?: string;
  pack?: KatamariPackManifest;
  counts: {
    objects: number;
    levels: number;
    characters: number;
    ballSkins: number;
    texturePacks: number;
    music: number;
  };
  errors: ValidationIssue[];
}

const PACK_FILE = /(\.(json|gltf|glb|png|jpe?g|webp|md)|(^|\/)LICENSE)$/i;
const SKIP_DIRS = new Set(['node_modules', 'dist', 'src', 'scripts', '.git']);

/** Reads the data files of a pack folder. Code and dependency folders are not part of a pack. */
export function readPackDirectory(packDir: string): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  const walk = (dir: string, rel: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const next = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name), next);
      } else if (entry.isFile() && PACK_FILE.test(next)) {
        files.set(next, new Uint8Array(fs.readFileSync(path.join(dir, entry.name))));
      }
    }
  };
  walk(packDir, '');
  return files;
}

export function validateGltfFile(filePath: string): ValidationIssue[] {
  if (!fs.existsSync(filePath)) {
    return [{ path: filePath, message: 'Referenced GLTF/GLB asset file does not exist' }];
  }
  const bytes = new Uint8Array(fs.readFileSync(filePath));
  return inspectGltf(bytes, filePath.endsWith('.glb')).problems.map((p) => ({
    path: filePath,
    message: p.message,
  }));
}

/** Runs the same safety gate on a folder that the game runs on an installed pack. */
export function validatePackDirectory(
  packDir: string,
  opts: { builtIn?: boolean } = {},
): PackDirectoryValidationReport & { checked?: ValidPack } {
  const dir = path.resolve(packDir);
  const counts = { objects: 0, levels: 0, characters: 0, ballSkins: 0, texturePacks: 0, music: 0 };
  if (!fs.existsSync(path.join(dir, 'pack.json'))) {
    return { dir, valid: false, counts, errors: [{ path: 'pack.json', message: 'File not found' }] };
  }
  const files = readPackDirectory(dir);
  const res = validatePackFiles(files, opts);
  // As the game counts: the unpacked archive has a header for each file and fills up its last block.
  const total = [...files.values()].reduce((sum, b) => sum + 512 + Math.ceil(b.length / 512) * 512, 1024);
  const zipped = total > PACK_LIMITS.downloadBytes ? gzipSync(Buffer.concat([...files.values()])).length : 0;
  if (total > PACK_LIMITS.unpackedBytes || zipped > PACK_LIMITS.downloadBytes) {
    const mb = (n: number) => (n / 1048576).toFixed(1);
    const message = `the pack is ${mb(total)} MB, about ${mb(zipped)} MB as a download; the limits are 40 MB and 12 MB`;
    return { dir, valid: false, counts, errors: [{ path: 'pack', message }] };
  }
  if (!res.ok) {
    return { dir, valid: false, counts, errors: res.issues.map((i) => ({ path: i.file, message: i.message })) };
  }
  for (const key of Object.keys(counts) as Array<keyof typeof counts>) counts[key] = res.pack[key].length;
  return { dir, valid: true, packageName: readPackageName(dir), pack: res.pack.manifest, counts, errors: [], checked: res.pack };
}

function readPackageName(dir: string): string {
  try {
    const { name } = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) as { name?: unknown };
    return typeof name === 'string' ? name : '';
  } catch {
    return '';
  }
}

export interface NamedPack {
  packageName: string;
  pack: ValidPack;
}

/**
 * Checks the levels of packs against their own objects and those of the packs in `extra`, and that each level lists
 * exactly the packs a player must have.
 */
export function validateLevelsTogether(packs: readonly NamedPack[], extra: readonly NamedPack[] = []): ValidationIssue[] {
  const all = [...extra, ...packs];
  const lookup = objectLookup(all.map((p) => p.pack));
  const names = new Set(all.map((p) => p.packageName));
  const owners = new Map(all.flatMap((p) => p.pack.objects.map((o) => [o.id, p.packageName] as const)));
  return packs.flatMap((p) =>
    p.pack.levels.flatMap((level) => {
      const issues = checkLevel(level, lookup).map((i) => ({ path: i.file, message: i.message }));
      const models = [...(level.scenery ?? []), ...level.surfaces].flatMap((s) => (s.model ? [s.model.split(':')[0]] : []));
      const used = new Set([
        ...level.placements.map((x) => owners.get(x.objectId)),
        ...models.map((id) => all.find((x) => x.pack.manifest.id === id)?.packageName),
      ]);
      for (const name of used) {
        if (name && name !== p.packageName && !level.packDependencies.includes(name)) {
          issues.push({ path: level.id, message: `uses objects of "${name}"; add it to packDependencies` });
        }
      }
      for (const name of level.packDependencies) {
        if (!names.has(name)) issues.push({ path: level.id, message: `lists "${name}", which is not one of the checked packs (add its folder with --with)` });
      }
      return issues;
    }),
  );
}

/** Licenses that let the game and everybody else use and change a contributed pack. */
const REPO_LICENSES = /^(CC0-1\.0|CC-BY-4\.0|MIT)$/;

/** The game shows the name of every item: on the pickup card and in the collection. */
const PLACEHOLDER_NAME = /^(item|object|thing|model|mesh|cube|name|new|test|todo|tbd|placeholder|unnamed|untitled)[\s\d.-]*$/i;

/** Names a player could read. "jam-jar", "demo:a", "Object 3" and "x" are none. */
export function isReadableItemName(name: string): boolean {
  return /\p{L}{2}/u.test(name) && !/[_:/]/.test(name) && !/^[a-z0-9]+(-[a-z0-9]+)+$/.test(name) && !PLACEHOLDER_NAME.test(name.trim());
}

const PACK_DOCS = new Set(['README.md', 'CREDITS.md']);

export interface RepoPacks {
  /** Pack folders in packages/. They are compiled into the site. */
  core: PackDirectoryValidationReport[];
  /** Folders in packs/. The build puts each into the game as one file; nothing else has to be edited. */
  modules: Array<NamedPack & { folder: string; dir: string }>;
  issues: ValidationIssue[];
}

function modulePackIssues(dir: string, folder: string, report: ReturnType<typeof validatePackDirectory>): string[] {
  const issues = report.errors.map((e) => `${e.path}: ${e.message}`);
  if (report.pack && report.pack.id !== folder) issues.push(`the folder must have the name of the pack ID "${report.pack.id}"`);
  if (report.valid && !report.packageName) issues.push('package.json: file not found, or it has no name');
  for (const file of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (file.isDirectory() || file.name === '.DS_Store') continue;
    const rel = path.relative(dir, path.join(file.parentPath, file.name)).replaceAll('\\', '/');
    // Hidden folders and other Markdown files can hold settings for editors and coding agents.
    const parts = rel.split('/');
    const hidden = parts.some((p) => p.startsWith('.') || SKIP_DIRS.has(p));
    if (!file.isFile() || !PACK_FILE.test(rel) || hidden || (/\.md$/i.test(rel) && !PACK_DOCS.has(rel))) {
      issues.push(`${rel}: only data files, README.md and CREDITS.md are allowed; no code and no links`);
    }
  }
  const pack = report.checked;
  const content = pack ? [pack.manifest, ...pack.objects, ...pack.levels, ...pack.characters, ...pack.ballSkins, ...pack.texturePacks, ...pack.music] : [];
  for (const { license } of content) {
    if (!REPO_LICENSES.test(license)) issues.push(`the license "${license}" is not one of CC0-1.0, CC-BY-4.0 and MIT`);
  }
  return [...new Set(issues)];
}

/** Every check a pack must pass to be in this repository. The build, `--repo` and the pull request check call this. */
export function checkRepoPacks(repoDir: string): RepoPacks {
  // Git keeps no empty folder: without a module pack there is no packs/. Without packages/ the path is wrong.
  const entries = (parent: 'packages' | 'packs') =>
    parent === 'packages' || fs.existsSync(path.join(repoDir, parent)) ? fs.readdirSync(path.join(repoDir, parent), { withFileTypes: true }) : [];
  const folders = (parent: 'packages' | 'packs') =>
    entries(parent)
      .filter((e) => e.isDirectory())
      .map((e) => ({ folder: e.name, dir: path.join(path.resolve(repoDir), parent, e.name) }))
      .sort((a, b) => (a.folder < b.folder ? -1 : 1));
  const issues: ValidationIssue[] = [];
  const core = folders('packages')
    .filter(({ dir }) => fs.existsSync(path.join(dir, 'pack.json')))
    .map(({ folder, dir }) => {
      const report = validatePackDirectory(dir, { builtIn: true });
      issues.push(...report.errors.map((e) => ({ path: `packages/${folder}`, message: `${e.path}: ${e.message}` })));
      return report;
    });
  const named = (r: ReturnType<typeof validatePackDirectory>): NamedPack[] =>
    r.checked ? [{ packageName: r.packageName ?? '', pack: r.checked }] : [];
  const corePacks = core.flatMap(named);
  const names = new Set(corePacks.map((p) => p.packageName));
  for (const entry of entries('packs')) {
    if (!entry.isDirectory() && entry.name !== '.DS_Store') {
      issues.push({ path: `packs/${entry.name}`, message: 'only folders belong here; unpack a .tgz file into a folder' });
    }
  }
  const modules = folders('packs').flatMap(({ folder, dir }) => {
    const report = validatePackDirectory(dir);
    const found = modulePackIssues(dir, folder, report);
    if (report.packageName && names.has(report.packageName)) found.push(`package.json: the name "${report.packageName}" is taken`);
    names.add(report.packageName ?? '');
    issues.push(...found.map((message) => ({ path: `packs/${folder}`, message })));
    return named(report).map((p) => ({ ...p, folder, dir }));
  });
  issues.push(...validateLevelsTogether([...corePacks, ...modules]));
  for (const { packageName, pack } of [...corePacks, ...modules]) {
    for (const { id, name } of pack.objects) {
      if (!isReadableItemName(name)) issues.push({ path: packageName, message: `${id}: "${name}" is no name a player can read, like "Jam Jar"` });
    }
  }
  return { core, modules, issues };
}
