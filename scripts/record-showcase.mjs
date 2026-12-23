#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const OUT_DIR = path.resolve(process.cwd(), 'docs/screenshots');
const TMP_VIDEO_DIR = '/tmp/katamari-phase2-video';
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.rmSync(TMP_VIDEO_DIR, { recursive: true, force: true });
fs.mkdirSync(TMP_VIDEO_DIR, { recursive: true });

const PORT = 4179;
const server = spawn(
  'pnpm',
  ['--filter', '@jeffscottward/katamari-web', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
  { stdio: 'ignore' },
);

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Preview server did not start in time');
}

const chromePath = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find((p) =>
  fs.existsSync(p),
);

try {
  await waitForServer(`http://127.0.0.1:${PORT}/`);
  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
    ],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: TMP_VIDEO_DIR, size: { width: 1280, height: 720 } },
  });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForFunction(() => Boolean(window.__KATAMARI__?.getScreen));
  await page.waitForTimeout(1000);

  // Story Select + Prism Scout pick
  await page.getByTestId('btn-start-story').click();
  await page.waitForTimeout(700);
  await page.getByTestId('char-card-story:prism-scout').click();
  await page.waitForTimeout(700);
  await page.getByTestId('btn-launch-mission').click();
  await page.waitForTimeout(400);

  // Roll straight down runway collecting coins & Magnet power-up
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2600);
  await page.keyboard.up('KeyW');

  // Turn slightly + Spin Charge Dash + 180 Flip
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(450);
  await page.keyboard.up('KeyD');
  await page.keyboard.down('ShiftLeft');
  await page.waitForTimeout(600);
  await page.keyboard.up('ShiftLeft');
  await page.waitForTimeout(700);
  await page.keyboard.press('KeyQ');
  await page.waitForTimeout(650);

  // Pause & smoothly orbit the 3D explored automap!
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(400);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(120);
  }

  // Finish to Results screen
  await page.getByTestId('btn-resume').click();
  await page.waitForTimeout(250);
  await page.evaluate(() => window.__KATAMARI__?.finishMissionNow(true));
  await page.waitForTimeout(1500);

  const videoPath = await page.video()?.path();
  await context.close();
  await browser.close();

  if (videoPath && fs.existsSync(videoPath)) {
    const outMp4 = path.join(OUT_DIR, 'phase2-showcase.mp4');
    execFileSync('ffmpeg', [
      '-y',
      '-i',
      videoPath,
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      '-crf',
      '24',
      outMp4,
    ]);
    console.log('Recorded showcase MP4:', outMp4, fs.statSync(outMp4).size, 'bytes');
  }
} finally {
  server.kill('SIGTERM');
}
