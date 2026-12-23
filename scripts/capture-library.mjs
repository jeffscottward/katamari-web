#!/usr/bin/env node
/** Screenshots of the pickup card and the collection in real-GPU headless Chrome, at desktop and phone size. */
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const url = process.argv[2] ?? 'http://localhost:4173';
const out = process.argv[3] ?? '/tmp/bundlebop-library';
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const views = [
  { name: 'desktop', viewport: { width: 1440, height: 810 } },
  { name: 'phone', viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  { name: 'landscape', viewport: { width: 812, height: 375 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
];
for (const { name, ...options } of views) {
  const page = await (await browser.newContext({ ...options, colorScheme: 'dark' })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const shot = (what) => page.screenshot({ path: `${out}/${name}-${what}.png` });
  await page.goto(url);
  await page.waitForFunction(() => Boolean(window.__KATAMARI__));
  await shot('menu');
  await page.evaluate(() => window.__KATAMARI__.startMission('bundlebop:buttonhook-city'));
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__KATAMARI__.getShownItemId() !== null, undefined, { timeout: 30_000 });
  await page.waitForTimeout(250);
  await shot('card-1');
  await page.waitForTimeout(2500);
  await shot('card-2');
  await page.waitForTimeout(6000);
  await shot('card-3');
  await page.keyboard.up('KeyW');
  await page.evaluate(() => window.__KATAMARI__.togglePause());
  await shot('pause');
  await page.getByTestId('btn-pause-library').click();
  await page.getByTestId('library-progress').waitFor();
  await page.waitForTimeout(2500);
  await shot('library');
  await page.locator('.library-card.unknown').first().click();
  await page.waitForTimeout(800);
  await shot('library-unknown');
  console.log(name, await page.getByTestId('library-progress').textContent(), 'errors:', errors.length ? errors.slice(0, 5) : 'none');
}
await browser.close();
