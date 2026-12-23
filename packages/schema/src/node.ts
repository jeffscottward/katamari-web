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
  return { dir, valid: true, pack: res.pack.manifest, counts, errors: [], checked: res.pack };
}

/** Checks the levels of packs against their own objects and those of the packs in `extra`. */
export function validateLevelsTogether(packs: readonly ValidPack[], extra: readonly ValidPack[] = []): ValidationIssue[] {
  const lookup = objectLookup([...extra, ...packs]);
  return packs.flatMap((p) =>
    p.levels.flatMap((l) => checkLevel(l, lookup).map((i) => ({ path: i.file, message: i.message }))),
  );
}
