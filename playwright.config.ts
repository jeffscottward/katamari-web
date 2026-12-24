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

/** Set PORT when another copy of the repository runs its tests at the same time. */
const localUrl = `http://127.0.0.1:${process.env.PORT ?? 4173}`;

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
    baseURL: externalBaseUrl ?? localUrl,
    headless: true,
    launchOptions: {
      executablePath: systemChrome,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--use-gl=angle',
        // GPU=1 draws on the graphics card of this computer, which is many times faster.
        ...(process.env.GPU ? ['--use-angle=gl-egl'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
      ],
    },
    trace: 'retain-on-failure',
  },
  webServer: externalBaseUrl
    ? undefined
    : {
        command: 'node scripts/local-online-server.mjs',
        url: `${localUrl}/api/health`,
        reuseExistingServer: !process.env.CI,
        timeout: 30_000,
      },
});
