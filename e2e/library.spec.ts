import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const CI_SLOW = process.env.CI ? 4 : 1;

interface MockPad {
  __PAD__: number[];
}

let problems: string[] = [];
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
});
test.afterEach(() => expect(problems).toEqual([]));

async function open(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.__KATAMARI__?.getScreen), undefined, { timeout: 20_000 * CI_SLOW });
}

/** Rolls over the items in front of the start until the card shows one. Returns its name. */
async function pickUpSomething(page: Page): Promise<string> {
  await page.evaluate(() => window.__KATAMARI__!.startMission('story:sunbeam-study'));
  await page.keyboard.down('KeyW');
  await expect(page.getByTestId('pickup-card')).toBeVisible({ timeout: 30_000 * CI_SLOW });
  await page.keyboard.up('KeyW');
  return (await page.getByTestId('pickup-name').textContent())!;
}

const progress = (page: Page) => page.getByTestId('library-progress').textContent();

for (const [name, width, height] of [
  ['phone', 375, 812],
  ['phone on its side', 812, 375],
  ['desktop', 1440, 900],
] as const) {
  test(`${name}: a pickup shows its model, name and size, and covers no control and not the ball`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    await page.evaluate(() => window.__KATAMARI__!.setTouchOverlayVisible(true));
    const itemName = await pickUpSomething(page);
    expect(itemName.length).toBeGreaterThan(2);
    await expect(page.getByTestId('pickup-meta')).toHaveText(/^\d+\.\d cm · \+\d+ pts$/);
    expect(await page.evaluate(() => Reflect.get(window.__KATAMARI__!, 'getShownItemId')())).toBeTruthy();

    // Measured with the longest names and with everything the HUD can show, not only with this item.
    const covered = await page.evaluate(() => {
      const card = document.querySelector<HTMLElement>('#pickup-card')!;
      document.querySelector('#pickup-name')!.textContent = 'Starlight Arcade Cabinet';
      document.querySelector('#pickup-meta')!.textContent = '240.0 cm · +1000 pts';
      document.querySelector('#hud-powerups')!.innerHTML =
        '<span class="powerup-pill turbo">TURBO 8.0s</span><span class="powerup-pill magnet">MAGNET 8.0s</span>';
      document.querySelector('#hud-mp-standings')!.classList.add('visible');
      document.querySelector('#hud-toast')!.textContent = '⚡ Star Magnet activated!';
      document.querySelector('#hud-toast')!.classList.add('visible');
      const pop = document.createElement('div');
      pop.className = 'vfx-pop vfx-pop-milestone';
      pop.style.animation = 'none';
      pop.textContent = 'SIZE UP · 140 cm!';
      document.querySelector('#vfx-pop-layer')!.append(pop);
      card.classList.add('visible');
      const a = card.getBoundingClientRect();
      const hits = (b: { left: number; right: number; top: number; bottom: number }) =>
        b.right > b.left && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const [w, h] = [window.innerWidth, window.innerHeight];
      const ball = { left: w / 2 - h * 0.13, right: w / 2 + h * 0.13, top: h * 0.4, bottom: h * 0.75 };
      const others = '.size-card, .timer-pill, .utility-dock, #hud-powerups, #hud-mp-standings, #hud-toast, .vfx-pop, #minimap-wrap, .touch-stick, .touch-action-btn';
      return [
        ...[...document.querySelectorAll(others)].filter((el) => hits(el.getBoundingClientRect())).map((el) => el.id || el.className),
        ...(hits(ball) ? ['ball'] : []),
        ...(a.left < 0 || a.top < 0 ? ['screen edge'] : []),
      ];
    });
    expect(covered).toEqual([]);
  });
}

test('the collection opens from pause, keeps the mission, survives a reload, and hides what is not found', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page);
  await page.getByTestId('btn-library').click();
  await expect(page.getByTestId('library-progress')).toHaveText(/^0 of \d+ items found$/);
  await expect(page.locator('.library-card:not(.unknown)')).toHaveCount(0);
  await page.getByTestId('btn-library-back').click();
  await expect(page.getByTestId('screen-splash')).toBeVisible();

  const itemName = await pickUpSomething(page);
  await page.keyboard.press('KeyP');
  await expect(page.getByTestId('screen-pause')).toBeVisible();
  const before = await page.evaluate(() => window.__KATAMARI__!.getSnapshot());

  await page.getByTestId('btn-pause-library').click();
  const found = page.locator('.library-card:not(.unknown)', { hasText: itemName });
  await expect(found).toBeVisible();
  await expect(found.locator('.library-count')).toHaveText(/^×\d+$/);
  await found.click();
  await expect(page.getByTestId('library-detail')).toContainText('Found in Sunbeam Study');
  // Its picture is there, and the big model turns: nothing else moves in that box.
  await expect(found.locator('img')).toHaveAttribute('src', /^data:image\/png/, { timeout: 10_000 * CI_SLOW });
  const stage = (await page.getByTestId('library-stage').boundingBox())!;
  const first = await page.screenshot({ clip: stage });
  await page.waitForTimeout(400);
  expect((await page.screenshot({ clip: stage })).equals(first)).toBe(false);

  // Shapes only: no name in the text, for a screen reader or in the picture.
  const unknown = page.locator('.library-card.unknown').first();
  await expect(unknown).toHaveText('Not found yet');
  await expect(unknown.locator('img')).toHaveCSS('filter', /brightness\(0\)/);
  await expect(unknown.locator('img')).toHaveAttribute('alt', '');
  await unknown.click();
  await expect(page.getByTestId('library-detail')).toHaveText(/^Not found yetLook in /);

  // Escape goes back to pause, and the mission is as it was.
  const listed = await progress(page);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('btn-pause-library')).toBeFocused();
  expect(await page.evaluate(() => window.__KATAMARI__!.getScreen())).toBe('paused');
  const after = await page.evaluate(() => window.__KATAMARI__!.getSnapshot());
  expect(after).toEqual(before);
  await page.getByTestId('btn-resume').click();
  await page.waitForFunction((t) => window.__KATAMARI__!.getSnapshot().elapsedSec > t, before.elapsedSec);

  await page.reload();
  await page.waitForFunction(() => Boolean(window.__KATAMARI__?.getScreen), undefined, { timeout: 20_000 * CI_SLOW });
  await page.getByTestId('btn-library').click();
  await expect(page.locator('.library-card:not(.unknown)', { hasText: itemName })).toBeVisible();
  expect(Number.parseInt((await progress(page))!)).toBeGreaterThanOrEqual(Number.parseInt(listed!));
});

test('keyboard and gamepad move by row and column, and B goes back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(() => {
    const pressed: number[] = [];
    Object.assign(window, { __PAD__: pressed });
    const pad = () => ({
      connected: true,
      id: 'test pad',
      index: 0,
      mapping: 'standard',
      timestamp: performance.now(),
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), touched: false, value: pressed.includes(i) ? 1 : 0 })),
    });
    navigator.getGamepads = () => [pad() as unknown as Gamepad, null, null, null];
  });
  const press = async (button: number) => {
    const set = (b: number[]) =>
      page.evaluate((next) => new Promise<void>((done) => {
        (window as unknown as MockPad).__PAD__.splice(0, 9, ...next);
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done())));
      }), b);
    await set([button]);
    await set([]);
  };
  const focused = () =>
    page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLElement>('.library-card')];
      return { at: all.indexOf(document.activeElement as HTMLElement), perRow: all.filter((c) => c.offsetTop === all[0]!.offsetTop).length };
    });

  await open(page);
  await page.getByTestId('btn-library').click();
  await expect(page.locator('.library-card').first()).toBeFocused();
  const { perRow } = await focused();
  expect(perRow).toBeGreaterThan(3);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  expect((await focused()).at).toBe(perRow + 1);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByTestId('btn-library-back')).toBeFocused();

  const [B, DOWN, RIGHT] = [1, 13, 15];
  await press(DOWN);
  expect((await focused()).at).toBe(1);
  await press(DOWN);
  await press(RIGHT);
  const { at } = await focused();
  expect(at).toBe(perRow + 2);
  // The focused item is the one that is shown.
  await expect(page.locator('.library-card.active')).toHaveCount(1);
  await expect(page.locator('.library-card').nth(at)).toHaveClass(/active/);
  await press(B);
  await expect(page.getByTestId('screen-splash')).toBeVisible();
  await expect(page.getByTestId('btn-library')).toBeFocused();
});

test('the collection stays open while packs still load, and takes no picture after it is closed', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    const counter = { reads: 0 };
    Object.assign(window, { __READS__: counter });
    const { readPixels } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.readPixels = function (this: WebGL2RenderingContext, ...args: Parameters<typeof readPixels>) {
      counter.reads += 1;
      return readPixels.apply(this, args);
    } as typeof readPixels;
  });
  const reads = () => page.evaluate(() => (window as unknown as { __READS__: { reads: number } }).__READS__.reads);
  await page.route('**/assets/carnival-*.tgz', async (route) => {
    await new Promise((done) => setTimeout(done, 3000));
    await route.continue();
  });
  await page.goto('/');
  await page.getByTestId('btn-library').click();
  await expect(page.getByTestId('library-progress')).toBeVisible({ timeout: 10_000 * CI_SLOW });
  const early = Number((await progress(page))!.split(' ')[2]);
  await page.waitForFunction(() => Boolean(window.__KATAMARI__?.getScreen), undefined, { timeout: 20_000 * CI_SLOW });
  await expect(page.getByTestId('modal-library')).toBeVisible();
  expect(Number((await progress(page))!.split(' ')[2])).toBeGreaterThan(early);
  // The focus is still on an item, so arrow keys and gamepad go on from there.
  await expect(page.locator('.library-card:focus')).toHaveCount(1);
  expect(await reads()).toBeGreaterThan(0);

  await page.evaluate(() => window.__KATAMARI__!.startMission('story:sunbeam-study'));
  await expect(page.getByTestId('modal-library')).toBeHidden();
  await page.waitForTimeout(300);
  const before = await reads();
  await page.waitForTimeout(700);
  expect(await reads()).toBe(before);
});

test('a collection that does not load says so on the title screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route('**/assets/library-screen-*.js', (route) => route.abort());
  await open(page);
  await page.getByTestId('btn-library').click();
  await expect(page.getByTestId('hud-toast')).toBeVisible();
  await expect(page.getByTestId('hud-toast')).toHaveText(/did not load/);
  await expect(page.getByTestId('modal-library')).toBeHidden();
  problems = problems.filter((p) => !p.includes('net::ERR_FAILED'));
});

test('an online match goes on behind the collection, and its end shows the results', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await page.evaluate(() => window.__KATAMARI__!.joinRoomDirect({ nickname: 'Solo', levelId: 'story:sunbeam-study', transportMode: 'edge-do' }));
  await page.evaluate(() => window.__KATAMARI__!.startRoomMatchDirect());
  await page.waitForFunction(() => window.__KATAMARI__!.getScreen() === 'playing', undefined, { timeout: 15_000 * CI_SLOW });
  await page.keyboard.press('KeyP');
  await page.getByTestId('btn-pause-library').click();
  await expect(page.getByTestId('modal-library')).toBeVisible();
  const since = await page.evaluate(() => window.__KATAMARI__!.getSnapshot().elapsedSec);
  await page.waitForFunction((t) => window.__KATAMARI__!.getSnapshot().elapsedSec > t + 0.5, since);
  await page.evaluate(() => window.__KATAMARI__!.finishMissionNow(true));
  await expect(page.getByTestId('screen-results')).toBeVisible();
  await expect(page.getByTestId('modal-library')).toBeHidden();
});
