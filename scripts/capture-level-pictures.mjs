#!/usr/bin/env node
/**
 * Takes the photos of the levels for the mission screen: node scripts/capture-level-pictures.mjs [level ID ...]
 * Start the built game first (node scripts/local-online-server.mjs). Needs ImageMagick (`magick`).
 * A stage that changed needs a new photo.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const OUT = new URL('../apps/web/src/level-pictures/', import.meta.url);
/** Metres ahead of the start, to its right, and above the ground: where the camera stands, and what it looks at. */
const VIEW = { from: [-1.6, -0.9, 0.9], to: [3, 0.6, 0.5] };
const VIEWS = { 'bundlebop:pillowfort-room': { from: [-10, -8, 9], to: [10, 2, 0] } };

const only = process.argv.slice(2);
const executablePath = process.env.CHROME_PATH ?? ['/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl-egl'] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
await page.goto(`http://127.0.0.1:${process.env.PORT ?? 4173}`);
await page.waitForFunction(() => window.__KATAMARI__);
await page.evaluate(() => document.getElementById('btn-start-story').click());
const ids = await page.evaluate(() => [...document.querySelectorAll('.mission-card')].map((el) => el.dataset.id));
await page.addStyleTag({ content: '#app > :not(#viewport) { opacity: 0 !important; }' });
for (const id of ids.filter((i) => only.length === 0 || only.includes(i))) {
  await page.evaluate(
    async ([level, view]) => {
      const { position: p, facingYaw } = await window.__KATAMARI__.startMission(level);
      const [fx, fz] = [-Math.sin(facingYaw), -Math.cos(facingYaw)];
      const at = ([ahead, right, up]) => [p.x + fx * ahead - fz * right, up, p.z + fz * ahead + fx * right];
      window.__KATAMARI__.photoView({ from: at(view.from), to: at(view.to), fov: 50 });
    },
    [id, VIEWS[id] ?? VIEW],
  );
  await page.waitForTimeout(600);
  const file = new URL(`${id.replace(':', '_')}.webp`, OUT).pathname;
  execFileSync('magick', ['-', '-resize', '480x300', '-quality', '82', file], { input: await page.screenshot() });
  console.log(file, fs.statSync(file).size);
}
await browser.close();
