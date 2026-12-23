#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { validatePackDirectory } from './node.js';
import {
  validateBallSkin,
  validateCharacter,
  validateLevel,
  validateObject,
  validatePack,
} from './validate.js';

function usage(): void {
  console.log('Usage: katamari-validate <pack-dir-or-json-file> [more-paths...]');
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
  const args = process.argv.slice(2);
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
      const report = validatePackDirectory(abs);
      if (report.valid && report.pack) {
        console.log(
          `✅ Pack "${report.pack.id}" v${report.pack.version} (${report.counts.objects} objects, ${report.counts.levels} levels, ${report.counts.characters} characters, ${report.counts.ballSkins} ball skins)`,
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

  process.exit(allOk ? 0 : 1);
}

main();
