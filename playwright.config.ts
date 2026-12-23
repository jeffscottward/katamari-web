import fs from 'node:fs';
import { defineConfig } from '@playwright/test';

const systemChrome =
  process.env.CHROME_PATH ??
  (!process.env.GITHUB_ACTIONS
    ? ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find((p) =>
        fs.existsSync(p),
      )
    : undefined);

/** Point the suite at another deployment (local `wrangler dev` or the live site) and skip the local server. */
const externalBaseUrl = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: externalBaseUrl ?? 'http://127.0.0.1:4173',
    headless: true,
    launchOptions: {
      executablePath: systemChrome,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
      ],
    },
    trace: 'retain-on-failure',
  },
  webServer: externalBaseUrl
    ? undefined
    : {
        command: 'node scripts/local-online-server.mjs',
        url: 'http://127.0.0.1:4173/api/health',
        reuseExistingServer: !process.env.CI,
        timeout: 30_000,
      },
});
