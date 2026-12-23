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
  npmName?: string;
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
  const total = [...files.values()].reduce((sum, b) => sum + b.length, 0);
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
  return { dir, valid: true, npmName: readNpmName(dir), pack: res.pack.manifest, counts, errors: [], checked: res.pack };
}

function readNpmName(dir: string): string {
  try {
    const { name } = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) as { name?: unknown };
    return typeof name === 'string' ? name : '';
  } catch {
    return '';
  }
}

export interface NamedPack {
  npmName: string;
  pack: ValidPack;
}

/**
 * Checks the levels of packs against their own objects and those of the packs in `extra`, and that each level lists
 * exactly the packs a player must have.
 */
export function validateLevelsTogether(packs: readonly NamedPack[], extra: readonly NamedPack[] = []): ValidationIssue[] {
  const all = [...extra, ...packs];
  const lookup = objectLookup(all.map((p) => p.pack));
  const names = new Set(all.map((p) => p.npmName));
  const owners = new Map(all.flatMap((p) => p.pack.objects.map((o) => [o.id, p.npmName] as const)));
  return packs.flatMap((p) =>
    p.pack.levels.flatMap((level) => {
      const issues = checkLevel(level, lookup).map((i) => ({ path: i.file, message: i.message }));
      const used = new Set(level.placements.map((x) => owners.get(x.objectId)));
      for (const name of used) {
        if (name && name !== p.npmName && !level.packDependencies.includes(name)) {
          issues.push({ path: level.id, message: `uses objects of "${name}"; add it to packDependencies` });
        }
      }
      for (const name of level.packDependencies) {
        if (!names.has(name)) issues.push({ path: level.id, message: `lists "${name}"; give its folder with --with` });
      }
      return issues;
    }),
  );
}
