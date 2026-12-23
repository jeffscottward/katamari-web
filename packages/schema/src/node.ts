import fs from 'node:fs';
import path from 'node:path';
import type {
  KatamariBallSkinDef,
  KatamariCharacterDef,
  KatamariLevelDef,
  KatamariObjectDef,
  KatamariPackManifest,
  ValidationIssue,
} from './types.js';
import {
  validateBallSkin,
  validateCharacter,
  validateLevel,
  validateObject,
  validatePack,
} from './validate.js';

export interface PackDirectoryValidationReport {
  dir: string;
  valid: boolean;
  pack?: KatamariPackManifest;
  counts: {
    objects: number;
    levels: number;
    characters: number;
    ballSkins: number;
  };
  errors: ValidationIssue[];
}

function readJsonFile(filePath: string): { ok: true; data: unknown } | { ok: false; error: string } {
  if (!fs.existsSync(filePath)) {
    return { ok: false, error: `File not found: ${filePath}` };
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return { ok: true, data: JSON.parse(raw) };
  } catch (err) {
    return { ok: false, error: `Invalid JSON in ${filePath}: ${(err as Error).message}` };
  }
}

export function validateGltfFile(filePath: string): ValidationIssue[] {
  if (!fs.existsSync(filePath)) {
    return [{ path: filePath, message: 'Referenced GLTF/GLB asset file does not exist' }];
  }
  if (filePath.endsWith('.glb')) {
    const buf = fs.readFileSync(filePath);
    if (buf.length < 12 || buf.subarray(0, 4).toString('ascii') !== 'glTF') {
      return [{ path: filePath, message: 'Invalid GLB header (missing glTF magic)' }];
    }
    return [];
  }
  const parsed = readJsonFile(filePath);
  if (!parsed.ok) {
    return [{ path: filePath, message: parsed.error }];
  }
  const doc = parsed.data as Record<string, unknown>;
  const asset = doc.asset as Record<string, unknown> | undefined;
  if (!asset || asset.version !== '2.0') {
    return [{ path: filePath, message: 'GLTF file must declare asset.version === "2.0"' }];
  }
  if (!Array.isArray(doc.meshes) || doc.meshes.length === 0) {
    return [{ path: filePath, message: 'GLTF file must contain at least one mesh' }];
  }
  return [];
}

export function validatePackDirectory(packDir: string): PackDirectoryValidationReport {
  const absDir = path.resolve(packDir);
  const errors: ValidationIssue[] = [];
  const counts = { objects: 0, levels: 0, characters: 0, ballSkins: 0 };

  const packJsonPath = path.join(absDir, 'pack.json');
  const packRead = readJsonFile(packJsonPath);
  if (!packRead.ok) {
    return {
      dir: absDir,
      valid: false,
      counts,
      errors: [{ path: 'pack.json', message: packRead.error }],
    };
  }

  const packRes = validatePack(packRead.data);
  if (!packRes.valid || !packRes.data) {
    return {
      dir: absDir,
      valid: false,
      counts,
      errors: packRes.errors.map((e) => ({ path: `pack.json:${e.path}`, message: e.message })),
    };
  }

  const pack = packRes.data;
  const creditsPath = path.resolve(absDir, pack.creditsFile);
  if (!fs.existsSync(creditsPath)) {
    errors.push({
      path: pack.creditsFile,
      message: `Declared creditsFile does not exist: ${pack.creditsFile}`,
    });
  }

  const seenIds = new Set<string>();

  const checkEntryList = <T extends { id: string }>(
    relPaths: string[] | undefined,
    validator: (d: unknown) => { valid: boolean; data?: T; errors: ValidationIssue[] },
    onValid: (item: T, itemDir: string) => void,
    kind: keyof typeof counts,
  ) => {
    for (const rel of relPaths ?? []) {
      const fullPath = path.resolve(absDir, rel);
      const read = readJsonFile(fullPath);
      if (!read.ok) {
        errors.push({ path: rel, message: read.error });
        continue;
      }
      const res = validator(read.data);
      if (!res.valid || !res.data) {
        for (const err of res.errors) {
          errors.push({ path: `${rel}:${err.path}`, message: err.message });
        }
        continue;
      }
      if (seenIds.has(res.data.id)) {
        errors.push({ path: rel, message: `Duplicate ID "${res.data.id}" inside pack` });
      }
      seenIds.add(res.data.id);
      counts[kind] += 1;
      onValid(res.data, path.dirname(fullPath));
    }
  };

  checkEntryList<KatamariObjectDef>(
    pack.entries.objects,
    validateObject,
    (obj) => {
      const gltfPath = path.resolve(absDir, obj.model.gltf);
      errors.push(...validateGltfFile(gltfPath));
    },
    'objects',
  );

  checkEntryList<KatamariLevelDef>(
    pack.entries.levels,
    validateLevel,
    () => {
      // Cross-pack object references are resolved by ContentRegistry at runtime.
    },
    'levels',
  );

  checkEntryList<KatamariCharacterDef>(
    pack.entries.characters,
    validateCharacter,
    (ch) => {
      const gltfPath = path.resolve(absDir, ch.model.gltf);
      errors.push(...validateGltfFile(gltfPath));
    },
    'characters',
  );

  checkEntryList<KatamariBallSkinDef>(
    pack.entries.ballSkins,
    validateBallSkin,
    (skin) => {
      if (skin.model?.gltf) {
        const gltfPath = path.resolve(absDir, skin.model.gltf);
        errors.push(...validateGltfFile(gltfPath));
      }
    },
    'ballSkins',
  );

  return {
    dir: absDir,
    valid: errors.length === 0,
    pack,
    counts,
    errors,
  };
}
