#!/usr/bin/env node
/**
 * Publishes every public workspace package to npm, in dependency order.
 *
 *   node scripts/publish-packages.mjs --dry-run   packs and checks everything, publishes nothing
 *   node scripts/publish-packages.mjs             publishes versions that are not on npm yet
 *
 * It stops at the first error. Run it again after fixing the cause: versions that are already on npm are skipped.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DRY = process.argv.includes('--dry-run');

const packages = new Map();
for (const dir of fs.readdirSync(path.join(ROOT, 'packages'))) {
  const cwd = path.join(ROOT, 'packages', dir);
  const file = path.join(cwd, 'package.json');
  if (!fs.existsSync(file)) continue;
  const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!pkg.private) packages.set(pkg.name, { cwd, pkg });
}

const order = [];
const visit = (name) => {
  if (order.includes(name)) return;
  for (const dep of Object.keys(packages.get(name).pkg.dependencies ?? {})) if (packages.has(dep)) visit(dep);
  order.push(name);
};
for (const name of packages.keys()) visit(name);

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'katamari-publish-'));
for (const name of order) {
  const { cwd, pkg } = packages.get(name);
  const label = `${name}@${pkg.version}`;
  const view = spawnSync('npm', ['view', label, 'version'], { encoding: 'utf8' });
  const known = view.status === 0 && view.stdout.trim() === pkg.version;
  if (view.status !== 0 && !/E404/.test(view.stderr)) throw new Error(`npm view failed for ${label}: ${view.stderr.slice(0, 300)}`);

  // pnpm replaces "workspace:*" with real versions while packing; npm would not.
  const dir = path.join(out, path.basename(cwd));
  fs.mkdirSync(dir);
  execFileSync('pnpm', ['pack', '--pack-destination', dir], { cwd, stdio: 'pipe' });
  const tgz = path.join(dir, fs.readdirSync(dir)[0]);
  const packed = execFileSync('tar', ['-xzOf', tgz, 'package/package.json'], { encoding: 'utf8' });
  if (packed.includes('workspace:')) throw new Error(`${label} still has a workspace: dependency`);
  const files = execFileSync('tar', ['-tzf', tgz], { encoding: 'utf8' });
  for (const need of [...Object.values(pkg.bin ?? {}), pkg.main, pkg.exports?.['./pack.json'], 'LICENSE'].filter(Boolean)) {
    if (!files.includes(`package/${need.replace('./', '')}\n`)) throw new Error(`${label} does not contain ${need}`);
  }

  const size = `${Math.round(fs.statSync(tgz).size / 1024)} KB`;
  if (known) console.log(`skip     ${label} (already on npm)`);
  else if (DRY) console.log(`ready    ${label} (${size}, ${files.trim().split('\n').length} files)`);
  else {
    execFileSync('npm', ['publish', tgz, '--access', 'public'], { stdio: 'inherit' });
    console.log(`published ${label} (${size})`);
  }
}
fs.rmSync(out, { recursive: true });
