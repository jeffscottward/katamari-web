import fs from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { packFiles, packTgz } from '../packages/mods/tests/fixtures.js';

declare global {
  interface Window {
    /** Set by `oneTabInFront`. */
    __setTabBehind?: (behind: boolean) => void;
  }
}

const CARNIVAL = '@jeffscottward/katamari-pack-carnival';
const SIZES = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 812, height: 375 },
  { width: 375, height: 812 },
];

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

/** Adds a pack file in the gallery, which must be open. */
async function addFile(page: Page, tgz: Uint8Array): Promise<void> {
  await page.getByTestId('gallery-tab-installed').click();
  await page.getByTestId('gallery-file').setInputFiles({ name: 'x.tgz', mimeType: 'application/gzip', buffer: Buffer.from(tgz) });
}

const mods = (page: Page) => page.evaluate(() => window.__KATAMARI__!.getModsState());
const screen = (page: Page) => page.evaluate(() => window.__KATAMARI__!.getScreen());

/** Rolls to the goal with the simulation's own clock, so the test does not depend on the frame rate. */
async function finish(page: Page): Promise<void> {
  await page.evaluate(() => window.__KATAMARI__!.finishMissionNow(true));
  await expect(page.getByTestId('screen-results')).toHaveClass(/active/);
}

test.describe('packs', () => {
  test('every pack folder is in the game and in the gallery, and nothing has to be installed', async ({ page }) => {
    const outside: string[] = [];
    page.on('request', (r) => {
      const { protocol, origin } = new URL(r.url());
      if (protocol.startsWith('http') && origin !== new URL(page.url()).origin && page.url() !== 'about:blank') outside.push(r.url());
    });
    const problems = await openGame(page);
    expect(fs.readFileSync('apps/web/public/_headers', 'utf8')).not.toContain('npm');
    const folders = fs.readdirSync('packs', { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
    expect(folders).toContain('carnival');
    const state = await mods(page);
    expect(state.modules).toEqual(['bundlebop', 'pack-starter', 'level-living-room', 'pack-story', 'realistic', ...folders]);
    expect(state).toMatchObject({ failedModules: [], packs: [], broken: [] });

    await page.getByTestId('btn-gallery').click();
    await expect(page.getByTestId('gallery-body').locator('article')).toHaveCount(5 + folders.length);
    for (const folder of folders) {
      const { name } = JSON.parse(fs.readFileSync(`packs/${folder}/pack.json`, 'utf8')) as { name: string };
      const { name: packageName } = JSON.parse(fs.readFileSync(`packs/${folder}/package.json`, 'utf8')) as { name: string };
      const card = page.getByTestId(`card-${packageName}`);
      await expect(card.getByRole('heading')).toHaveText(name);
      await expect(card.getByRole('link', { name: 'Files' })).toHaveAttribute('href', new RegExp(`/tree/main/packs/${folder}$`));
    }
    await page.getByTestId('gallery-tab-characters').click();
    await page.getByTestId('use-carnival:ringmaster-rolo').click();
    await page.getByTestId('gallery-tab-balls').click();
    await page.getByTestId('use-carnival:gumball-machine').click();
    await expect.poll(async () => (await mods(page)).skinId).toBe('carnival:gumball-machine');

    await page.reload();
    await ready(page);
    expect(await mods(page)).toMatchObject({ characterId: 'carnival:ringmaster-rolo', skinId: 'carnival:gumball-machine' });
    await page.getByTestId('btn-start-story').click();
    await page.getByTestId('mission-card-carnival:midway').click();
    await expect(page.locator('#briefing-title')).toContainText('Moonlit Midway');
    await page.getByTestId('btn-launch-mission').click();
    await expect.poll(() => screen(page), { timeout: 60_000 }).toBe('playing');
    await page.keyboard.down('KeyW');
    await expect.poll(() => page.evaluate(() => window.__KATAMARI__!.getSnapshot().collectedCount), { timeout: 40_000 }).toBeGreaterThan(1);
    await page.keyboard.up('KeyW');
    await finish(page);
    await expect(page.getByTestId('btn-submit-score')).toBeDisabled();
    await expect(page.locator('#results-submit-status')).toContainText('The score list has these levels: ');
    expect(outside.filter((url) => !url.includes('cloudflareinsights.com'))).toEqual([]);
    expect(problems).toEqual([]);
  });

  test('a module that does not load is named, and choices from it stay saved', async ({ page }) => {
    await openGame(page);
    await page.evaluate(() => window.__KATAMARI__!.selectCharacter('carnival:ringmaster-rolo'));
    await page.route(/carnival.*\.tgz/, (route) => route.abort());
    await page.reload();
    await ready(page);
    expect(await mods(page)).toMatchObject({ failedModules: ['carnival'], characterId: 'bundlebop:mopsy' });
    await page.getByTestId('btn-gallery').click();
    await expect(page.getByTestId(`card-${CARNIVAL}`)).toContainText('could not be downloaded');
    await page.unroute(/carnival.*\.tgz/);
    await page.reload();
    await ready(page);
    expect(await mods(page)).toMatchObject({ failedModules: [], characterId: 'carnival:ringmaster-rolo' });
  });

  test('the copy that version 0.4 stored from npm is only used when the module does not load', async ({ page }) => {
    await openGame(page);
    await page.getByTestId('btn-gallery').click();
    await addFile(page, await packTgz());
    await expect(page.getByTestId('gallery-message')).toContainText('is added');
    // Rows as 0.4 wrote them: the pack of another author, and an old carnival with only one object.
    const old = Object.fromEntries(packFiles({ id: 'carnival', name: CARNIVAL }));
    await page.evaluate(
      async ({ name, files }) => {
        const db = await new Promise<IDBDatabase>((ok) => (indexedDB.open('katamari-mods').onsuccess = (e) => ok((e.target as IDBOpenDBRequest).result)));
        const store = db.transaction('packs', 'readwrite').objectStore('packs');
        const [row] = await new Promise<object[]>((ok) => (store.getAll().onsuccess = (e) => ok((e.target as IDBRequest).result)));
        await new Promise((ok) => (store.put({ ...row, source: 'npm', integrity: 'x' }).onsuccess = ok));
        const bytes = Object.fromEntries(files.map(([p, list]) => [p, new Uint8Array(list)]));
        await new Promise((ok) => (store.put({ ...row, name, source: 'npm', integrity: 'x', files: bytes }).onsuccess = ok));
        db.close();
      },
      { name: CARNIVAL, files: Object.entries(old).map(([p, bytes]) => [p, [...bytes]] as const) },
    );
    await page.reload();
    await ready(page);
    expect(await mods(page)).toMatchObject({ packs: ['katamari-pack-demo@1.0.0'], broken: [], failedModules: [] });

    await page.route(/carnival.*\.tgz/, (route) => route.abort());
    await page.reload();
    await ready(page);
    const state = await mods(page);
    expect(state).toMatchObject({ failedModules: ['carnival'], broken: [] });
    expect([...state.packs].sort()).toEqual([`${CARNIVAL}@1.0.0`, 'katamari-pack-demo@1.0.0']);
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
      'taken-id': await packTgz({ name: 'taken-id', id: 'carnival' }),
      'taken-name': await packTgz({ name: CARNIVAL }),
      'not-a-pack': Buffer.from('hello'),
    };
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
      'taken-id': ['pack.json', `already used by ${CARNIVAL}`],
      'taken-name': ['already part of the game'],
      'not-a-pack': ['not a valid pack'],
    };
    for (const [name, texts] of Object.entries(expected)) {
      await addFile(page, bad[name as keyof typeof bad]);
      for (const text of texts) await expect(page.getByTestId('gallery-message')).toContainText(text);
    }
    expect((await mods(page)).packs).toEqual([]);
    await page.reload();
    await ready(page);
    expect(await mods(page)).toMatchObject({ packs: [], broken: [] });
    expect(outside).toBe(0);
    expect(problems).toEqual([]);
  });

  test('pack text is shown as text', async ({ page }) => {
    const problems = await openGame(page);
    await page.getByTestId('btn-gallery').click();
    const evil = '<img src=x onerror="window.__hacked=1">';
    const tgz = await packTgz({
      change: (f, set) => {
        const edit = (p: string, over: object) => set(p, { ...JSON.parse(new TextDecoder().decode(f.get(p))), ...over });
        edit('pack.json', { name: evil, description: evil });
        edit('levels/l.json', { name: evil, description: evil });
        edit('objects/a.json', { name: evil });
      },
    });
    await addFile(page, tgz);
    await expect(page.getByTestId('gallery-message')).toContainText('is added');
    for (const tab of ['installed', 'levels', 'objects']) await page.getByTestId(`gallery-tab-${tab}`).click();
    await page.getByTestId('btn-gallery-back').click();
    await page.getByTestId('btn-start-story').click();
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
  await page.getByTestId('editor-goal').fill('26');
  await page.getByTestId('editor-goal').blur();
  await expect(page.getByTestId('editor-problems')).toContainText('Ready to play. 41 objects');
  // The largest size that the editor promises follows the growth of the level.
  const promised = async () => Number(/about (\d+) cm/.exec((await page.getByTestId('editor-problems').textContent()) ?? '')?.[1]);
  const normal = await promised();
  await page.getByTestId('editor-growth').fill('0.05');
  await page.getByTestId('editor-growth').blur();
  await expect.poll(promised).toBeLessThan(normal);
  await page.getByTestId('editor-growth').fill('1');
  await page.getByTestId('editor-growth').blur();
  await expect.poll(promised).toBe(normal);
  await page.getByTestId('btn-editor-save').click();
  await expect(page.getByTestId('editor-title')).toHaveText('Duck Hill');

  await page.reload();
  await ready(page);
  const [levelId] = (await mods(page)).levels;
  expect(levelId).toMatch(/^local:level-/);
  await page.getByTestId('btn-start-story').click();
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
  await addFile(page, fs.readFileSync(file));
  await expect(page.getByTestId('gallery-message')).toContainText('Duck Hill 1.0.0 is added');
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
  await page.evaluate(() => window.__KATAMARI__!.startMission('story:starlight-market'));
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
  if (!process.env.E2E_BASE_URL) await expect(page.locator('#results-submit-status')).toContainText('Sent!');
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

test('after a crash mods stay off once and the bad pack can be removed', async ({ page, context }) => {
  await openGame(page);
  await page.getByTestId('btn-gallery').click();
  await addFile(page, await packTgz());
  await expect(page.getByTestId('gallery-message')).toContainText('is added');

  // A second tab is not a crash: the first one is alive while both load.
  const second = await context.newPage();
  await second.goto('/');
  await ready(second);
  expect(await mods(second)).toMatchObject({ safeMode: false, packs: ['katamari-pack-demo@1.0.0'] });
  await second.close();

  // The chosen ball comes from this pack or the game; safe mode must not forget choices.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => localStorage.getItem(k)?.includes('"skinId"'))!;
    const prefs = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...prefs, characterId: 'demo:left-out' }));
  });
  // The flag of a tab that no longer exists.
  await page.evaluate(() => localStorage.setItem('katamari:mods-loading:gone', '1'));
  await page.reload();
  await ready(page);
  expect(await mods(page)).toMatchObject({ safeMode: true, packs: [], broken: ['katamari-pack-demo'] });
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).toContain('demo:left-out');
  await page.getByTestId('btn-gallery').click();
  await page.getByTestId('gallery-tab-installed').click();
  await page.getByTestId('card-katamari-pack-demo').getByText('Remove').click();
  await expect(page.getByTestId('gallery-body')).toContainText('You have not added a pack yet');
  await page.reload();
  await ready(page);
  expect(await mods(page)).toMatchObject({ safeMode: false, packs: [], broken: [] });
});

/**
 * A browser gives no animation frames to a tab in the background. Headless Chrome gives them to every tab, so
 * on a CPU renderer the tab behind takes most of the time of the tab in use. Returns a function that brings
 * one tab to the front; the game in the other tabs then draws nothing, but their scripts still run.
 */
async function oneTabInFront(context: BrowserContext): Promise<(front: Page) => Promise<void>> {
  await context.addInitScript(() => {
    const request = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    const waiting = new Map<number, FrameRequestCallback>();
    let behind = false;
    window.requestAnimationFrame = (callback) => {
      const id = request((now) => {
        if (behind) waiting.set(id, callback);
        else callback(now);
      });
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      waiting.delete(id);
      cancel(id);
    };
    const flush = (now: number) => {
      if (behind) return;
      for (const [id, callback] of [...waiting]) if (waiting.delete(id)) callback(now);
    };
    window.__setTabBehind = (value) => {
      behind = value;
      if (!behind) request(flush);
    };
  });
  return async (front) => {
    for (const p of context.pages()) if (p !== front) await p.evaluate(() => window.__setTabBehind?.(true));
    await front.evaluate(() => window.__setTabBehind?.(false));
  };
}

test('two tabs do not overwrite each other', async ({ page, context }) => {
  const toFront = await oneTabInFront(context);
  const other = await context.newPage();
  await openGame(page);
  await toFront(other);
  await openGame(other);
  // Tab two would continue the open draft of tab one, so it starts a level of its own.
  other.on('dialog', (d) => void d.accept());
  const make = async (p: Page, name: string) => {
    await p.getByTestId('btn-editor').click();
    await p.getByTestId('editor-panel-files').click();
    await p.getByTestId('btn-editor-new').click();
    await p.getByTestId('editor-panel-objects').click();
    await p.getByTestId('btn-editor-scatter').click();
    await p.getByTestId('editor-panel-level').click();
    await p.getByTestId('editor-name').fill(name);
    await p.getByTestId('editor-name').blur();
    await p.getByTestId('btn-editor-save').click();
    await expect(p.getByTestId('editor-title')).toHaveText(name);
  };
  await toFront(page);
  await make(page, 'From tab one');
  await toFront(other);
  await make(other, 'From tab two');
  expect((await mods(other)).levels).toHaveLength(2);

  // Tab two opens the level of tab one; tab one saves again; then tab two must not win silently.
  const [first] = (await mods(page)).levels;
  await other.getByTestId('editor-panel-files').click();
  await other.getByTestId(`editor-open-${first}`).click();
  await toFront(page);
  await page.getByTestId('editor-name').fill('Newer');
  await page.getByTestId('editor-name').blur();
  await page.getByTestId('btn-editor-save').click();
  await expect(page.getByTestId('editor-title')).toHaveText('Newer');
  // The accepted dialog says: changed in another tab, save yours as a second level.
  await toFront(other);
  await other.getByTestId('editor-panel-level').click();
  await other.getByTestId('editor-name').fill('Older');
  await other.getByTestId('editor-name').blur();
  await other.getByTestId('btn-editor-save').click();
  await expect(other.getByTestId('editor-title')).toHaveText('Older (2)');
  expect((await mods(other)).levels).toHaveLength(3);
  // Two quick saves in one tab are not a conflict.
  await other.getByTestId('btn-editor-save').dblclick();
  await expect(other.getByTestId('editor-title')).toHaveText('Older (2)');
  expect((await mods(other)).levels).toHaveLength(3);
});

test('a new player starts with the quilt ball and the Mending Crew', async ({ page }) => {
  await openGame(page);
  await expect.poll(() => mods(page)).toMatchObject({ characterId: 'bundlebop:mopsy', skinId: 'bundlebop:quilt-ball' });
});

test('a character whose model does not load falls back instead of stopping the game', async ({ page }) => {
  await openGame(page);
  await page.getByTestId('btn-customize').click();
  await page.getByTestId('btn-custom-save').click();
  await expect(page.getByTestId('custom-status')).toContainText('is saved');
  // Damage the stored model in a way only the loader notices.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok) => (indexedDB.open('katamari-mods').onsuccess = (e) => ok((e.target as IDBOpenDBRequest).result)));
    const store = db.transaction('characters', 'readwrite').objectStore('characters');
    const row = await new Promise<{ model: Uint8Array }>((ok) => (store.getAll().onsuccess = (e) => ok((e.target as IDBRequest).result[0])));
    const doc = JSON.parse(new TextDecoder().decode(row.model));
    doc.animations = [{ channels: [{ sampler: 9, target: { node: 0, path: 'rotation' } }], samplers: [] }];
    row.model = new TextEncoder().encode(JSON.stringify(doc));
    await new Promise((ok) => (store.put(row).onsuccess = ok));
    db.close();
  });
  await page.reload();
  await ready(page);
  expect((await mods(page)).characterId).toBe('bundlebop:mopsy');
  await page.evaluate(() => window.__KATAMARI__!.startMission('story:sunbeam-study'));
  expect(await screen(page)).toBe('playing');
});

test('editor: a draft without objects survives a reload, and copies resize', async ({ page }) => {
  await openGame(page);
  await page.getByTestId('btn-editor').click();
  await page.getByTestId('editor-tool-platform').click();
  const box = (await page.getByTestId('editor-canvas').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 3);
  await expect(page.getByTestId('editor-title')).toHaveText('My level *');
  await page.reload();
  await ready(page);
  await page.getByTestId('btn-editor').click();
  await expect(page.getByTestId('editor-title')).toHaveText('My level *');
  // Unsaved work is only replaced after a yes.
  page.once('dialog', (d) => void d.dismiss());
  await page.getByTestId('btn-editor-back').click();
  await page.getByTestId('btn-gallery').click();
  await page.getByTestId('gallery-tab-levels').click();
  await page.getByTestId('edit-story:sunbeam-study').click();
  await expect(page.getByTestId('editor-title')).toHaveText('My level *');
  await page.getByTestId('btn-editor-back').click();
  await page.getByTestId('btn-gallery').click();
  page.once('dialog', (d) => void d.accept());
  await page.getByTestId('edit-story:sunbeam-study').click();
  await expect(page.getByTestId('editor-title')).toHaveText('Sunbeam Study copy *');
  await expect(page.getByTestId('editor-problems')).toContainText('Ready to play');
  // Leaving a field by pressing another button does what the button says, at the first click.
  await page.getByTestId('editor-panel-level').click();
  await page.getByTestId('editor-name').fill('Renamed');
  await page.getByTestId('editor-panel-files').click();
  await expect(page.getByTestId('btn-editor-new')).toBeVisible();
  await expect(page.getByTestId('editor-title')).toHaveText('Renamed *');
});

test('editor: paper planes keep flying in a copy of Buttonhook City', async ({ page }) => {
  await openGame(page);
  await page.getByTestId('btn-gallery').click();
  await page.getByTestId('gallery-tab-levels').click();
  await page.getByTestId('edit-bundlebop:buttonhook-city').click();
  await expect(page.getByTestId('editor-problems')).toContainText('Ready to play');
  await page.getByTestId('editor-panel-level').click();
  await page.getByTestId('editor-goal').fill('150');
  await page.getByTestId('editor-goal').blur();
  await expect(page.getByTestId('editor-title')).toHaveText('Buttonhook City copy *');
  const heights = await page.evaluate(() => {
    const { level } = JSON.parse(localStorage.getItem('katamari:editor-draft')!) as { level: { targetDiameterCm: number; placements: Array<{ position: number[]; motion?: { style?: string } }> } };
    return { goal: level.targetDiameterCm, y: level.placements.filter((p) => p.motion?.style === 'fly').map((p) => p.position[1]!) };
  });
  expect(heights.goal).toBe(150);
  expect(heights.y.length).toBeGreaterThan(0);
  expect(Math.min(...heights.y)).toBeGreaterThan(1);
});

for (const size of [...SIZES, { width: 320, height: 568 }]) {
  test(`mission select fits ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    const problems = await openGame(page);
    // The grade is a stamp on the corner of a card.
    await page.evaluate(() => localStorage.setItem('katamari:story:v1', JSON.stringify({ bestGradeByLevel: { 'bundlebop:buttonhook-city': 'A' } })));
    await page.reload();
    await ready(page);
    await page.getByTestId('btn-start-story').click();
    await expect(page.locator('.mission-grade-badge')).toHaveCount(1);

    const { cut, sides, badge } = await page.locator('.select-shell').evaluate((shell) => {
      const box = shell.getBoundingClientRect();
      const style = getComputedStyle(shell);
      const left = box.left + shell.clientLeft + parseFloat(style.paddingLeft);
      const right = box.left + shell.clientLeft + shell.clientWidth - parseFloat(style.paddingRight);
      return {
        cut: [...shell.querySelectorAll<HTMLElement>('*')]
          .map((el) => ({ el: el.dataset.testid ?? (el.getAttribute('class') || el.tagName), r: el.getBoundingClientRect() }))
          .filter(({ r }) => r.width > 0 && (r.left < left - 1 || r.right > right + 1))
          .map(({ el }) => el),
        sides: [box.left, window.innerWidth - box.right],
        badge: getComputedStyle(document.querySelector('.version-badge')!).display,
      };
    });
    expect(cut, 'cut off by the panel').toEqual([]);
    expect(Math.abs(sides[0]! - sides[1]!)).toBeLessThanOrEqual(1);
    expect(badge, 'the version shows on the title only').toBe('none');
    // Players name their own levels and characters: one long word breaks and stays in its card.
    const spilled = await page.locator('.select-shell').evaluate((shell) => {
      for (const name of ['.mission-card-name', '.briefing-title', '.char-card-name'])
        shell.querySelector(name)!.textContent = 'W'.repeat(40);
      // The thread and the check mark lie over the edge of a card on purpose, so the names themselves are measured.
      return [shell.querySelector('.sheet-body')!, ...shell.querySelectorAll('.mission-card-name, .briefing-title, .char-card-name')]
        .filter((el) => el.scrollWidth > el.clientWidth || el.getBoundingClientRect().right > el.parentElement!.getBoundingClientRect().right)
        .map((el) => el.className);
    });
    expect(spilled, 'text sticks out').toEqual([]);
    await expect(page.getByTestId('btn-launch-mission')).toBeInViewport({ ratio: 1 });
    expect(problems).toEqual([]);
  });
}

test('the keyboard keeps its place when it selects a mission or a character', async ({ page }) => {
  await openGame(page);
  await page.getByTestId('btn-start-story').click();
  for (const list of ['mission-list', 'character-list']) {
    const card = page.getByTestId(list).getByRole('button').nth(1);
    await card.focus();
    await page.keyboard.press('Enter');
    await expect(card).toHaveClass(/selected/);
    await expect(card).toBeFocused();
  }
});

test.describe('mission select on a touch screen', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test('only the selected mission and character stand out', async ({ page }) => {
    await openGame(page);
    await page.getByTestId('btn-start-story').tap();
    for (const list of ['mission-list', 'character-list']) {
      const cards = page.getByTestId(list).getByRole('button');
      const borders = () => cards.evaluateAll((els) => els.map((el) => getComputedStyle(el).borderColor));
      await cards.nth(1).tap();
      // A phone keeps :hover where the finger was last.
      await cards.nth(2).hover();
      await page.waitForTimeout(300);
      const [plain, selected, touched, ...rest] = await borders();
      expect(selected).toBe('rgb(244, 179, 46)');
      expect(new Set([plain, touched, ...rest])).toEqual(new Set([plain]));
      expect(plain).not.toBe(selected);
      expect(await cards.evaluateAll((els) => els.map((el) => el.getAttribute('aria-pressed')).indexOf('true'))).toBe(1);
      await expect(page.getByTestId(list).locator('[aria-pressed="true"]')).toHaveCount(1);
    }
  });
});

for (const size of SIZES) {
  test(`new screens fit ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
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
