import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { packTgz } from '../packages/mods/tests/fixtures.js';

/** Set to run the npm test against the real registry (after publishing). */
const LIVE_NPM = process.env.E2E_LIVE_NPM === '1';
const CARNIVAL = '@jeffscottward/katamari-pack-carnival';
const SIZES = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 812, height: 375 },
  { width: 375, height: 812 },
];

/** The real carnival package, packed the way it is published. */
const carnivalTgz = (() => {
  let file: Buffer | null = null;
  return () => {
    if (!file) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'katamari-'));
      execFileSync('pnpm', ['pack', '--pack-destination', dir], { cwd: path.resolve('packages/pack-carnival') });
      file = fs.readFileSync(path.join(dir, fs.readdirSync(dir)[0]!));
      fs.rmSync(dir, { recursive: true });
    }
    return file;
  };
})();

const ready = (page: Page) => page.waitForFunction(() => window.__KATAMARI__ !== undefined, null, { timeout: 60_000 });

/** Opens the game and collects script errors and blocked requests; a test must end with none. */
async function openGame(page: Page): Promise<string[]> {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && /Content Security Policy|Uncaught/i.test(m.text())) problems.push(m.text());
  });
  await page.goto('/');
  await ready(page);
  return problems;
}

/** Stands in for registry.npmjs.org. */
async function mockNpm(page: Page, packages: Record<string, Buffer>, version = '0.4.0'): Promise<void> {
  const cors = { 'access-control-allow-origin': '*' };
  await page.route('https://registry.npmjs.org/**', async (route) => {
    const url = decodeURIComponent(route.request().url());
    if (url.includes('/-/v1/search')) {
      return route.fulfill({
        headers: cors,
        json: {
          objects: Object.keys(packages).map((name) => ({
            package: { name, version, description: `${name} for tests`, publisher: { username: 'tester' } },
          })),
        },
      });
    }
    const name = Object.keys(packages).find((n) => url.includes(`.org/${n}/`));
    if (!name) return route.fulfill({ status: 404, headers: cors, json: {} });
    const body = packages[name]!;
    if (url.endsWith('.tgz')) return route.fulfill({ headers: cors, body });
    return route.fulfill({
      headers: cors,
      json: {
        name,
        version,
        dist: {
          tarball: `https://registry.npmjs.org/${name}/-/pack.tgz`,
          integrity: `sha512-${crypto.createHash('sha512').update(body).digest('base64')}`,
        },
      },
    });
  });
}

const mods = (page: Page) => page.evaluate(() => window.__KATAMARI__!.getModsState());
const screen = (page: Page) => page.evaluate(() => window.__KATAMARI__!.getScreen());

/** Rolls to the goal with the simulation's own clock, so the test does not depend on the frame rate. */
async function finish(page: Page): Promise<void> {
  await page.evaluate(() => window.__KATAMARI__!.finishMissionNow(true));
  await expect(page.getByTestId('screen-results')).toHaveClass(/active/);
}

test.describe('packs', () => {
  test('a pack from npm installs in the gallery, plays, and is there after reloads', async ({ page }) => {
    if (!LIVE_NPM) await mockNpm(page, { [CARNIVAL]: carnivalTgz() });
    const problems = await openGame(page);
    await page.getByTestId('btn-gallery').click();
    await page.getByTestId(`install-${CARNIVAL}`).click();
    await expect(page.getByTestId('gallery-message')).toContainText('Moonlit Carnival 0.4.', { timeout: 30_000 });

    await page.getByTestId('btn-play-installed').click();
    await expect.poll(() => screen(page), { timeout: 60_000 }).toBe('playing');
    await expect(page.locator('#hud-level-name')).toHaveText('Moonlit Midway');
    await page.keyboard.down('KeyW');
    await expect.poll(() => page.evaluate(() => window.__KATAMARI__!.getSnapshot().collectedCount), { timeout: 40_000 }).toBeGreaterThan(1);
    await page.keyboard.up('KeyW');
    await finish(page);
    await expect(page.getByTestId('btn-submit-score')).toBeDisabled();
    await expect(page.locator('#results-submit-status')).toContainText('Only the built-in levels');

    // Two reloads without playing: the crash guard must not switch the pack off.
    for (let i = 0; i < 2; i += 1) {
      await page.reload();
      await ready(page);
      expect(await mods(page)).toMatchObject({ safeMode: false, packs: [expect.stringContaining(CARNIVAL)] });
    }
    await page.getByTestId('btn-single-player').click();
    await page.getByTestId('mission-card-carnival:midway').click();
    await expect(page.locator('#briefing-title')).toContainText('Moonlit Midway');
    await page.getByTestId('btn-select-back').click();

    await page.getByTestId('btn-gallery').click();
    await page.getByTestId('gallery-tab-characters').click();
    await page.getByTestId('use-carnival:ringmaster-rolo').click();
    await page.getByTestId('gallery-tab-balls').click();
    await page.getByTestId('use-carnival:gumball-machine').click();
    await expect.poll(async () => (await mods(page)).skinId).toBe('carnival:gumball-machine');
    await page.getByTestId('gallery-tab-installed').click();
    await page.getByTestId(`remove-${CARNIVAL}`).click();
    await expect.poll(() => mods(page)).toMatchObject({
      packs: [],
      characterId: 'starter:cosmic-roller',
      skinId: 'starter:classic-core',
    });
    expect(problems).toEqual([]);
  });

  test('bad packs are refused with the file and the reason, and leave nothing behind', async ({ page }) => {
    const bad = {
      'bad-schema': await packTgz({ name: 'bad-schema', change: (_f, set) => set('objects/a.json', { id: 'demo:a' }) }),
      'bad-link': await packTgz({
        name: 'bad-link',
        change: (_f, set) =>
          set('models/a.gltf', { asset: { version: '2.0' }, meshes: [{ primitives: [] }], buffers: [{ byteLength: 1, uri: 'https://evil.example/x.js' }] }),
      }),
      'bad-file': await packTgz({ name: 'bad-file', change: (f) => f.delete('models/a.gltf') }),
      'bad-size': await packTgz({ name: 'bad-size', change: (f) => f.set('models/a.gltf', new Uint8Array(3 * 1048576 + 1)) }),
      'bad-id': await packTgz({ name: 'bad-id', id: 'starter' }),
      'not-a-pack': Buffer.from('hello'),
    };
    await mockNpm(page, Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, Buffer.from(v)])));
    const problems = await openGame(page);
    let outside = 0;
    page.on('request', (r) => {
      if (r.url().includes('evil.example')) outside += 1;
    });
    await page.getByTestId('btn-gallery').click();
    const expected: Record<keyof typeof bad, string[]> = {
      'bad-schema': ['objects/a.json', 'required property'],
      'bad-link': ['models/a.gltf', 'must be embedded'],
      'bad-file': ['models/a.gltf', 'not in the pack'],
      'bad-size': ['models/a.gltf', 'limit for a model is 3 MB'],
      'bad-id': ['pack.json', 'reserved'],
      'not-a-pack': ['not a valid npm package'],
    };
    for (const [name, texts] of Object.entries(expected)) {
      await page.getByTestId('gallery-npm-name').fill(name);
      await page.getByTestId('btn-install-name').click();
      for (const text of texts) await expect(page.getByTestId('gallery-message')).toContainText(text);
    }
    expect((await mods(page)).packs).toEqual([]);
    await page.reload();
    await ready(page);
    expect(await mods(page)).toMatchObject({ packs: [], broken: [] });
    expect(outside).toBe(0);
    expect(problems).toEqual([]);
  });

  test('pack text is shown as text, and a .tgz file installs without npm', async ({ page }) => {
    await page.route('https://registry.npmjs.org/**', (route) => route.abort());
    const problems = await openGame(page);
    await page.getByTestId('btn-gallery').click();
    await expect(page.getByTestId('gallery-npm-note')).toContainText('npm cannot be reached');
    const evil = '<img src=x onerror="window.__hacked=1">';
    const tgz = await packTgz({
      change: (f, set) => {
        const edit = (p: string, over: object) => set(p, { ...JSON.parse(new TextDecoder().decode(f.get(p))), ...over });
        edit('pack.json', { name: evil, description: evil });
        edit('levels/l.json', { name: evil, description: evil });
        edit('objects/a.json', { name: evil });
      },
    });
    await page.getByTestId('gallery-file').setInputFiles({ name: 'x.tgz', mimeType: 'application/gzip', buffer: Buffer.from(tgz) });
    await expect(page.getByTestId('gallery-message')).toContainText('is installed');
    for (const tab of ['installed', 'levels', 'objects']) await page.getByTestId(`gallery-tab-${tab}`).click();
    await page.getByTestId('btn-gallery-back').click();
    await page.getByTestId('btn-single-player').click();
    await page.getByTestId('mission-card-demo:l').click();
    await page.getByTestId('btn-launch-mission').click();
    await expect.poll(() => screen(page), { timeout: 60_000 }).toBe('playing');
    await finish(page);
    expect(await page.evaluate(() => (window as unknown as { __hacked?: number }).__hacked)).toBeUndefined();
    expect(problems).toEqual([]);
  });
});

test('editor: build, undo, save, reload, play and return', async ({ page }) => {
  const problems = await openGame(page);
  await page.getByTestId('btn-editor').click();
  await expect(page.getByTestId('editor-problems')).toContainText('Add at least one object');
  await expect(page.getByTestId('btn-editor-play')).toBeDisabled();

  const box = (await page.getByTestId('editor-canvas').boundingBox())!;
  const tap = (fx: number, fy: number) => page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  await page.getByTestId('editor-tool-platform').click();
  await tap(0.4, 0.4);
  await page.getByTestId('editor-object-starter:rubber-duck').click();
  await tap(0.4, 0.4);
  await tap(0.6, 0.5);
  await expect(page.getByTestId('editor-problems')).toContainText('cannot be reached');
  await page.getByTestId('btn-editor-undo').click();
  await page.getByTestId('editor-panel-objects').click();
  await page.getByTestId('btn-editor-scatter').click();
  await page.getByTestId('editor-panel-level').click();
  await page.getByTestId('editor-name').fill('Duck Hill');
  await page.getByTestId('editor-name').blur();
  await page.getByTestId('editor-goal').fill('20');
  await page.getByTestId('editor-goal').blur();
  await expect(page.getByTestId('editor-problems')).toContainText('Ready to play. 41 objects');
  await page.getByTestId('btn-editor-save').click();
  await expect(page.getByTestId('editor-title')).toHaveText('Duck Hill');

  await page.reload();
  await ready(page);
  const [levelId] = (await mods(page)).levels;
  expect(levelId).toMatch(/^local:level-/);
  await page.getByTestId('btn-single-player').click();
  await page.getByTestId(`mission-card-${levelId}`).click();
  await page.getByTestId('btn-launch-mission').click();
  await expect.poll(() => screen(page), { timeout: 60_000 }).toBe('playing');
  await expect(page.locator('#hud-level-name')).toHaveText('Duck Hill');
  await expect(page.locator('#hud-total-count')).toHaveText('41');
  // The duck stands on the platform it was put on.
  const duck = await page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((ok) => {
      const r = indexedDB.open('katamari-mods');
      r.onsuccess = () => ok(r.result);
    });
    const row = await new Promise<{ level: { placements: Array<{ objectId: string; position: number[] }> } }>((ok) => {
      const r = db.transaction('levels').objectStore('levels').get(id!);
      r.onsuccess = () => ok(r.result as never);
    });
    db.close();
    return row.level.placements[0]!;
  }, levelId);
  expect(duck.objectId).toBe('starter:rubber-duck');
  expect(duck.position[1]).toBeCloseTo(0.28);
  await finish(page);
  await page.getByTestId('btn-results-select').click();
  await page.getByTestId('btn-select-back').click();

  // Test play leads back to the editor.
  await page.getByTestId('btn-editor').click();
  await page.getByTestId('btn-editor-play').click();
  await expect.poll(() => screen(page), { timeout: 60_000 }).toBe('playing');
  await page.getByTestId('btn-pause').click();
  await page.getByTestId('btn-pause-editor').click();
  await expect(page.getByTestId('editor-title')).toHaveText('Duck Hill');

  // The exported pack installs again, under its own ID.
  await page.getByTestId('editor-panel-files').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('btn-editor-export-pack').click()]);
  expect(download.suggestedFilename()).toBe('duck-hill.tgz');
  const file = await download.path();
  await page.getByTestId('btn-editor-back').click();
  await page.getByTestId('btn-gallery').click();
  await page.getByTestId('gallery-file').setInputFiles(file);
  await expect(page.getByTestId('gallery-message')).toContainText('Duck Hill 1.0.0 is installed');
  expect(problems).toEqual([]);
});

test('customizer: look and ball survive a reload, and scores still count', async ({ page }) => {
  const problems = await openGame(page);
  await page.getByTestId('btn-customize').click();
  await page.getByTestId('custom-base-story:nebula-knight').click();
  await page.getByTestId('custom-color-torso').fill('#ff8800');
  await page.getByTestId('custom-headScale').fill('140');
  await page.getByTestId('custom-hat-crown').click();
  await page.getByTestId('custom-ball-starter:nova-star').click();
  await page.getByTestId('custom-name').fill('Sir Rolls');
  await page.getByTestId('btn-custom-save').click();
  await expect(page.getByTestId('custom-status')).toContainText('Sir Rolls is saved');

  await page.reload();
  await ready(page);
  const state = await mods(page);
  expect(state).toMatchObject({ skinId: 'starter:nova-star', characters: [state.characterId] });
  expect(state.characterId).toMatch(/^local:char-/);

  // Play a real run on a built-in level and hand in the score.
  await page.evaluate(() => window.__KATAMARI__!.startMission('story:sunbeam-study'));
  await page.keyboard.down('KeyW');
  // The server refuses runs under 3 seconds.
  await expect.poll(() => page.evaluate(() => window.__KATAMARI__!.getSnapshot().elapsedSec), { timeout: 60_000 }).toBeGreaterThan(4);
  await page.keyboard.up('KeyW');
  await finish(page);
  const sent = page.waitForRequest((r) => r.url().endsWith('/api/scores') && r.method() === 'POST');
  if (process.env.E2E_BASE_URL) await page.route('**/api/scores', (route) => route.fulfill({ status: 422, json: { ok: false, error: 'not sent by the test' } }));
  await page.getByTestId('btn-submit-score').click();
  const body = (await sent).postDataJSON() as { characterId: string; ghost?: { characterId: string } };
  expect(body.characterId).toBe('story:nebula-knight');
  expect(body.ghost?.characterId).toBe('story:nebula-knight');
  if (!process.env.E2E_BASE_URL) await expect(page.locator('#results-submit-status')).toContainText('Verified');
  expect(problems).toEqual([]);
});

test('realistic style loads its photos on first use and switches during a mission', async ({ page }) => {
  const photos: string[] = [];
  page.on('request', (r) => {
    if (/\/assets\/.*-(color|normal)-.*\.jpg/.test(r.url())) photos.push(r.url());
  });
  const problems = await openGame(page);
  await page.evaluate(() => window.__KATAMARI__!.startMission('story:clover-courtyard'));
  expect(photos).toEqual([]);
  await page.getByTestId('btn-pause').click();
  await page.getByTestId('btn-pause-options').click();
  await page.getByTestId('opt-visual-style').selectOption('realistic:photo');
  await expect.poll(async () => (await mods(page)).style).toBe('realistic:photo');
  expect(photos.length).toBeGreaterThan(15); // the smallest ones are inside the bundle
  await page.getByTestId('opt-visual-style').selectOption('low-poly');
  await expect.poll(async () => (await mods(page)).style).toBe('low-poly');
  await page.getByTestId('opt-visual-style').selectOption('realistic:photo');
  await expect.poll(async () => (await mods(page)).style).toBe('realistic:photo');
  await page.reload();
  await ready(page);
  await expect.poll(async () => (await mods(page)).style).toBe('realistic:photo');
  expect(problems).toEqual([]);
});

for (const size of SIZES) {
  test(`new screens fit ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await mockNpm(page, { [CARNIVAL]: Buffer.from('') });
    const problems = await openGame(page);
    const open = async (id: 'gallery' | 'editor' | 'customize') => {
      await page.evaluate((s) => window.__KATAMARI__!.openScreen(s), id);
      await page.waitForTimeout(400);
      // Nothing may stick out sideways, and header buttons must be inside the window.
      const cut = await page.locator(`#screen-${id}`).evaluate((root) =>
        [...root.querySelectorAll<HTMLElement>('.mod-header button, .mod-body > *, .editor-problems, .editor-map, .custom-save > *')]
          .filter((el) => el.offsetParent !== null)
          .map((el) => ({ el: el.dataset.testid ?? el.className, r: el.getBoundingClientRect() }))
          .filter(({ r }) => r.width > 0 && (r.left < -1 || r.right > window.innerWidth + 1))
          .map(({ el }) => el),
      );
      expect(cut, `${id} is cut off`).toEqual([]);
    };
    await open('gallery');
    await open('editor');
    expect((await page.getByTestId('editor-canvas').boundingBox())!.height).toBeGreaterThan(110);
    await open('customize');
    await page.evaluate(() => window.__KATAMARI__!.openScreen('gallery'));
    await page.getByTestId('btn-gallery-back').click();
    for (const id of ['btn-start-story', 'btn-gallery', 'btn-customize', 'btn-credits']) {
      await expect(page.getByTestId(id)).toBeInViewport({ ratio: 0.9 });
    }
    expect(problems).toEqual([]);
  });
}
