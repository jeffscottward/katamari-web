#!/usr/bin/env node
/**
 * Takes fixed pictures of one level in real-GPU headless Chrome.
 * Usage: capture-views.mjs <url> <views.json> <out folder> [desktop|phone]
 * views.json: [{ "name", "level", "ball": [x, z, yaw, diameterCm] | "photo": { "from", "to", "fov" }, "waitMs",
 *   "roll": [[x, z], ...] moves the ball along these points first, so that it has items on it }]
 */
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const [url, viewsFile, out, mode = 'desktop'] = process.argv.slice(2);
const views = JSON.parse(fs.readFileSync(viewsFile, 'utf8'));
fs.mkdirSync(out, { recursive: true });
const phone = mode === 'phone';
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const page = await (await browser.newContext({
  colorScheme: 'dark',
  ...(phone
    ? { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
    : { viewport: { width: 1440, height: 810 } }),
})).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(url);
await page.waitForFunction(() => Boolean(window.__KATAMARI__));
await page.waitForTimeout(800);
let level = '';
for (const v of views) {
  if (v.level !== level || v.restart) {
    await page.evaluate((id) => window.__KATAMARI__.startMission(id), v.level);
    level = v.level;
    await page.waitForTimeout(600);
  }
  await page.evaluate(async (view) => {
    const k = window.__KATAMARI__;
    k.photoView(view.photo ?? null);
    for (let i = 1; i < (view.roll?.length ?? 0); i += 1) {
      const [a, b] = [view.roll[i - 1], view.roll[i]];
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.35);
      for (let n = 0; n < steps; n += 1) {
        const at = (axis) => a[axis] + ((b[axis] - a[axis]) * n) / steps;
        k.placeBall(at(0), at(1), Math.atan2(a[0] - b[0], a[1] - b[1]) + n * 0.4, view.ball[3] * 0.92);
        await new Promise((done) => setTimeout(done, 34));
      }
    }
    if (view.ball) k.placeBall(...view.ball);
  }, v);
  await page.waitForTimeout(v.waitMs ?? 700);
  await page.screenshot({ path: `${out}/${mode}-${v.name}.png` });
}
console.log(`${views.length} pictures in ${out}; page errors: ${errors.length ? errors.slice(0, 5).join(' | ') : 'none'}`);
await browser.close();
