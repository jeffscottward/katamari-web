#!/usr/bin/env node
/** Plays each Bundlebop level in real-GPU headless Chrome. Saves screenshots and reports frame time and page errors. */
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const url = process.argv[2] ?? 'http://localhost:4173';
const out = process.argv[3] ?? '/tmp/bundlebop-shots';
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const views = [
  { name: 'desktop', viewport: { width: 1440, height: 810 } },
  { name: 'phone', viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
];
for (const { name, ...options } of views) {
  const page = await (await browser.newContext({ ...options, colorScheme: 'dark' })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url);
  await page.waitForFunction(() => Boolean(window.__KATAMARI__));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${name}-menu.png` });
  if (name === 'desktop') {
    // Frame times mean nothing on a software renderer, so the output names the one in use.
    const renderer = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const info = gl?.getExtension('WEBGL_debug_renderer_info');
      return gl && info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
    });
    console.log('renderer:', renderer);
  }
  for (const id of ['buttonhook-city', 'picnic-park', 'pillowfort-room']) {
    await page.evaluate((levelId) => window.__KATAMARI__.startMission(levelId), `bundlebop:${id}`);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/${name}-${id}-start.png` });
    await page.keyboard.down('KeyW');
    const measure = () => page.evaluate(
      () => new Promise((resolve) => {
        const times = [];
        let last = performance.now();
        const tick = (now) => {
          times.push(now - last);
          last = now;
          if (times.length < 240) requestAnimationFrame(tick);
          else resolve(times.sort((a, b) => a - b));
        };
        requestAnimationFrame(tick);
      }),
    );
    const frames = await measure();
    const { calls, triangles } = await page.evaluate(() => window.__KATAMARI__.getRenderStats());
    // A processor four times slower shows how much room weaker devices have. It does not slow down the graphics card.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const slow = await measure();
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.keyboard.up('KeyW');
    await page.screenshot({ path: `${out}/${name}-${id}-rolling.png` });
    const badge = await page.locator('#version-badge').isVisible();
    console.log(`${name} ${id}: median ${frames[120].toFixed(1)} ms, p95 ${frames[228].toFixed(1)} ms, with a 4x slower CPU ${slow[120].toFixed(1)} ms, ${calls} draw calls, ${triangles} triangles, version label visible: ${badge}`);
  }
  console.log(`${name} errors: ${errors.length ? errors.slice(0, 5).join(' | ') : 'none'}`);
}
await browser.close();
