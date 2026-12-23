#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { validateLevelsTogether, validatePackDirectory } from './node.js';
import type { ValidPack } from './pack-rules.js';
import {
  validateBallSkin,
  validateCharacter,
  validateLevel,
  validateMusic,
  validateObject,
  validatePack,
  validateTexturePack,
} from './validate.js';

function usage(): void {
  console.log(`Usage: katamari-validate [--built-in] <pack-dir-or-json-file> [more-paths...]

Checks packs with the same rules the game uses when a player installs them.
Give the folders of the packs your level depends on too, so its objects can be found.
--built-in  skip the ID prefix rule (only for the packs that ship with the game)`);
}

function validateSingleFile(filePath: string): boolean {
  const abs = path.resolve(filePath);
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch (err) {
    console.error(`❌ ${filePath}: invalid JSON (${(err as Error).message})`);
    return false;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    console.error(`❌ ${filePath}: expected a JSON object at root`);
    return false;
  }
  const raw = parsed as Record<string, unknown>;
  let label = 'unknown';
  let res: { valid: boolean; errors: Array<{ path: string; message: string }> };
  if ('packType' in raw) {
    label = 'pack';
    res = validatePack(raw);
  } else if ('placements' in raw && 'surfaces' in raw) {
    label = 'level';
    res = validateLevel(raw);
  } else if ('sizeCm' in raw && 'weightGrams' in raw) {
    label = 'object';
    res = validateObject(raw);
  } else if ('rigStyle' in raw) {
    label = 'character';
    res = validateCharacter(raw);
  } else if ('shape' in raw && 'primaryColor' in raw) {
    label = 'ball-skin';
    res = validateBallSkin(raw);
  } else if ('materials' in raw && 'surfaces' in raw) {
    label = 'texture-pack';
    res = validateTexturePack(raw);
  } else if ('lead' in raw && 'bpm' in raw) {
    label = 'music';
    res = validateMusic(raw);
  } else {
    console.error(`❌ ${filePath}: unable to infer Katamari schema type`);
    return false;
  }

  if (!res.valid) {
    console.error(`❌ ${filePath} (${label}):`);
    for (const err of res.errors) {
      console.error(`   - ${err.path}: ${err.message}`);
    }
    return false;
  }
  console.log(`✅ ${filePath} (${label})`);
  return true;
}

function main(): void {
  const argv = process.argv.slice(2);
  const builtIn = argv.includes('--built-in');
  const args = argv.filter((a) => a !== '--built-in');
  const checked: ValidPack[] = [];
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    usage();
    process.exit(args.length === 0 ? 1 : 0);
  }

  let allOk = true;
  for (const target of args) {
    const abs = path.resolve(target);
    if (!fs.existsSync(abs)) {
      console.error(`❌ Path not found: ${target}`);
      allOk = false;
      continue;
    }
    const stat = fs.statSync(abs);
    if (stat.isDirectory()) {
      const report = validatePackDirectory(abs, { builtIn });
      if (report.valid && report.pack && report.checked) {
        checked.push(report.checked);
        console.log(
          `✅ Pack "${report.pack.id}" v${report.pack.version} (${Object.entries(report.counts)
            .filter(([, n]) => n > 0)
            .map(([kind, n]) => `${n} ${kind}`)
            .join(', ')})`,
        );
      } else {
        console.error(`❌ Pack validation failed for ${target}:`);
        for (const err of report.errors) {
          console.error(`   - ${err.path}: ${err.message}`);
        }
        allOk = false;
      }
    } else {
      if (!validateSingleFile(abs)) {
        allOk = false;
      }
    }
  }

  for (const err of validateLevelsTogether(checked)) {
    console.error(`❌ ${err.path}: ${err.message}`);
    allOk = false;
  }

  process.exit(allOk ? 0 : 1);
}

main();
