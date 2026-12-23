#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import type { NamedPack } from './node.js';
import { checkRepoPacks, validateLevelsTogether, validatePackDirectory } from './node.js';
import type { KatamariPackManifest } from './types.js';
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
  console.log(`Usage: katamari-validate <pack-dir-or-json-file>... [--with <pack-dir>]... [--built-in]
       katamari-validate --repo <repository-dir>

Checks packs with the same rules the game uses when a player opens a pack file.
--repo <repository-dir>  all packs in packages/ and packs/, with the extra rules for contributed packs
--with <pack-dir>        a pack whose objects your levels use, for example packages/pack-starter (repeat for more)
--built-in               skip the ID prefix rule (only for the core packs)`);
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

function describe({ id, version }: KatamariPackManifest, counts: Record<string, number>): string {
  const content = Object.entries(counts).filter(([, n]) => n > 0).map(([kind, n]) => `${n} ${kind}`);
  return `✅ Pack "${id}" v${version} (${content.join(', ')})`;
}

function checkRepo(dir: string): never {
  const { core, modules, issues } = checkRepoPacks(dir);
  for (const { pack, counts } of core) if (pack) console.log(describe(pack, counts));
  for (const { pack } of modules) {
    const { objects, levels, characters, ballSkins, texturePacks, music } = pack;
    const lists = { objects, levels, characters, ballSkins, texturePacks, music };
    console.log(describe(pack.manifest, Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.length]))));
  }
  for (const { path: where, message } of issues) console.error(`❌ ${where}: ${message}`);
  process.exit(issues.length > 0 ? 1 : 0);
}

function main(): void {
  const argv = process.argv.slice(2);
  if (argv[0] === '--repo') checkRepo(argv[1] ?? '.');
  const builtIn = argv.includes('--built-in');
  const args: string[] = [];
  const extra: NamedPack[] = [];
  const checked: NamedPack[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--with') {
      const dir = argv[++i];
      if (!dir || dir.startsWith('--')) {
        console.error('❌ --with needs the folder of a pack');
        process.exit(1);
      }
      const report = validatePackDirectory(dir, { builtIn: true });
      if (!report.checked) {
        console.error(`❌ --with ${dir}: not a valid pack folder`);
        process.exit(1);
      }
      extra.push({ packageName: report.packageName ?? '', pack: report.checked });
    } else if (arg !== '--built-in') args.push(arg);
  }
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
        checked.push({ packageName: report.packageName ?? '', pack: report.checked });
        console.log(describe(report.pack, report.counts));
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

  for (const err of validateLevelsTogether(checked, extra)) {
    console.error(`❌ ${err.path}: ${err.message}`);
    allOk = false;
  }

  process.exit(allOk ? 0 : 1);
}

main();
