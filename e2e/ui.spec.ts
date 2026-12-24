import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Every screen and dialog of docs/design/ui.md: nothing sticks out, keys and gamepad reach everything, no errors. */
const CI_SLOW = process.env.CI ? 4 : 1;
const CITY = 'bundlebop:buttonhook-city';

let problems: string[] = [];
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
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
});
test.afterEach(() => expect(problems).toEqual([]));

const open = async (page: Page) => {
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.__KATAMARI__?.getScreen), undefined, { timeout: 20_000 * CI_SLOW });
};
const click = (page: Page, id: string) => page.locator(`[data-testid="${id}"]`).evaluate((el: HTMLElement) => el.click());
const finish = async (page: Page, isWon: boolean) => {
  await page.evaluate(async ([id, won]) => {
    const game = window.__KATAMARI__!;
    const { position } = await game.startMission(id as string);
    if (won) (Reflect.get(game, 'placeBall') as (x: number, z: number, yaw: number, cm: number) => void)(position.x, position.z, 0, 245);
  }, [CITY, isWon] as const);
  if (isWon) {
    await page.keyboard.down('KeyW');
    await expect(page.getByTestId('btn-launch-star')).toBeVisible({ timeout: 30_000 * CI_SLOW });
    await page.keyboard.up('KeyW');
  }
  await page.evaluate((won) => window.__KATAMARI__!.finishMissionNow(!won), isWon);
};
const openScreen = (id: string) => (page: Page) => page.evaluate((s) => (Reflect.get(window.__KATAMARI__!, 'openScreen') as (s: string) => Promise<void>)(s), id);
const toTitle = async (page: Page) => {
  await page.keyboard.press('Escape');
  await openScreen('gallery')(page);
  await click(page, 'btn-gallery-back');
};
const pause = async (page: Page) => {
  await page.evaluate((id) => window.__KATAMARI__!.startMission(id), CITY);
  await page.evaluate(() => window.__KATAMARI__!.togglePause());
};

/** Name, how to get there from the title, and the element that has the controls. */
const SCREENS: ReadonlyArray<readonly [string, (page: Page) => Promise<unknown>, string]> = [
  ['title', async () => undefined, '#screen-splash'],
  ['missions', (p) => click(p, 'btn-start-story'), '#screen-select'],
  ['multiplayer', (p) => click(p, 'btn-multiplayer'), '#screen-multiplayer'],
  ['scores', (p) => click(p, 'btn-leaderboard'), '#modal-leaderboard'],
  ['options', (p) => click(p, 'btn-options'), '#modal-options'],
  ['credits', (p) => click(p, 'btn-credits'), '#modal-credits'],
  ['collection', (p) => click(p, 'btn-library'), '#modal-library'],
  ['gallery', openScreen('gallery'), '#screen-gallery'],
  ['editor', openScreen('editor'), '#screen-editor'],
  ['customizer', openScreen('customize'), '#screen-customize'],
  ['pause', pause, '#screen-pause'],
  ['results after a goal', (p) => finish(p, true), '#screen-results'],
  ['results after a miss', (p) => finish(p, false), '#screen-results'],
];

for (const [width, height] of [[375, 812], [320, 568], [812, 375], [1440, 900]] as const) {
  test(`no screen sticks out sideways at ${width}x${height}`, async ({ page }) => {
    test.setTimeout(150_000 * CI_SLOW);
    await page.setViewportSize({ width, height });
    await open(page);
    for (const [name, go, root] of SCREENS) {
      await test.step(name, async () => {
        await toTitle(page);
        await go(page);
        await expect(page.locator(root)).toBeVisible();
        // The parts are measured where they come to rest.
        await page.evaluate(() => document.getAnimations().forEach((a) => a.effect?.getComputedTiming().iterations !== Infinity && a.finish()));
        const { wide, small } = await page.locator(root).evaluate((el) => {
          const shown = [...el.querySelectorAll<HTMLElement>('*')].filter((x) => x.checkVisibility({ visibilityProperty: true }) && !x.closest('[aria-hidden="true"], svg'));
          // What lies in a row that scrolls sideways (the tabs) is out of sight on purpose; the row itself counts.
          const inStrip = (x: HTMLElement) => x.parentElement?.closest('.mod-tabs') !== null;
          const id = (x: HTMLElement) => x.dataset.testid ?? `${x.tagName}.${x.className}`;
          return {
            wide: [
              ...(document.documentElement.scrollWidth > innerWidth ? ['page'] : []),
              ...shown.filter((x) => !inStrip(x)).filter((x) => { const b = x.getBoundingClientRect(); return b.width > 0 && (b.left < -1 || b.right > innerWidth + 1); }).map(id),
              ...shown.filter((x) => x.matches('.sheet-body') && x.scrollWidth > x.clientWidth).map((x) => `${id(x)} scrolls sideways`),
            ],
            small: shown.filter((x) => x.matches('button, select, a.icon-btn, input:not(.mod-file)')).filter((x) => x.offsetHeight < 48 || x.offsetWidth < 48).map(id),
          };
        });
        expect(wide, `${name}: sticks out`).toEqual([]);
        expect(small, `${name}: too small for a finger`).toEqual([]);
      });
    }
  });
}

for (const input of ['keyboard', 'gamepad'] as const) {
  for (const [name, go, root] of SCREENS) {
    // Both use the same rule, and a gamepad is read once per picture. Without a graphics card three screens are enough.
    if (input === 'gamepad' && !process.env.GPU && !['title', 'options', 'pause'].includes(name)) continue;
    test(`${input}: every control of ${name} is reached`, async ({ page }) => {
      test.setTimeout(120_000 * CI_SLOW);
      await page.setViewportSize({ width: 480, height: 600 });
      await open(page);
      await go(page);
      await expect(page.locator(root)).toBeVisible();
      await page.waitForTimeout(400 * CI_SLOW);
      if (input === 'keyboard' && name === 'pause') await page.keyboard.press('Tab');
      // The collection and the object list have hundreds of cards of one kind. Six of each are enough.
      await page.locator(root).evaluate((el) => {
        for (const list of el.querySelectorAll('.library-grid, .editor-objects')) for (const extra of [...list.children].slice(6)) extra.remove();
      });
      const missed = await page.locator(root).evaluate(async (el, isPad) => {
        const frame = () => new Promise(requestAnimationFrame);
        const pad = (window as unknown as { __PAD__: number[] }).__PAD__;
        const buttons = { up: 12, down: 13, left: 14, right: 15 };
        const codes = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
        const press = async (dir: keyof typeof buttons) => {
          if (isPad) {
            pad.push(buttons[dir]);
            await frame();
            await frame();
            pad.length = 0;
            await frame();
            await frame();
          } else (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { code: codes[dir], bubbles: true, cancelable: true }));
        };
        const controls = () =>
          [...el.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], select:not(:disabled), input:not(:disabled)')].filter((x) => x.checkVisibility({ visibilityProperty: true }));
        const found = new Set<HTMLElement>();
        await press('down');
        const queue = [document.activeElement as HTMLElement];
        while (queue.length > 0) {
          const from = queue.pop()!;
          if (found.has(from) || !el.contains(from)) continue;
          found.add(from);
          // Left and right change the value of these.
          const dirs = from.matches('select, input:not([type="color"]):not([type="file"])') ? (['down', 'up'] as const) : (['down', 'up', 'left', 'right'] as const);
          for (const dir of dirs) {
            from.focus();
            // A long text scrolls first, so one press may not be enough.
            for (let i = 0; i < 12 && document.activeElement === from; i += 1) await press(dir);
            const to = document.activeElement as HTMLElement;
            if (!found.has(to)) queue.push(to);
          }
        }
        return controls().filter((x) => !found.has(x)).map((x) => x.dataset.testid ?? x.textContent);
      }, input === 'gamepad');
      expect(missed).toEqual([]);
    });
  }
}

test('keyboard only: from the title into a level, to the result, and back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('btn-start-story')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('btn-launch-mission')).toBeFocused();
  await page.keyboard.press('Enter');
  // The ball rolls over the screen with the name of the level, and the clock waits for it.
  await expect(page.locator('#roll-title')).toHaveText('Buttonhook City');
  await expect(page.getByTestId('hud-gameplay')).toBeVisible({ timeout: 15_000 * CI_SLOW });
  if (await page.locator('#roll').isVisible()) expect((await page.evaluate(() => window.__KATAMARI__!.getSnapshot())).elapsedSec).toBe(0);
  await expect(page.locator('#roll')).toBeHidden();
  await page.waitForFunction(() => window.__KATAMARI__!.getSnapshot().elapsedSec > 0);

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('screen-pause')).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('hud-gameplay')).toBeVisible();

  await page.evaluate(() => window.__KATAMARI__!.finishMissionNow(true));
  await expect(page.getByTestId('btn-replay-mission')).toBeFocused();
  // A key still held from play presses nothing while the size counts up.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.locator('#roll')).not.toHaveAttribute('data-roll');
  expect(await page.evaluate(() => window.__KATAMARI__!.getScreen())).toBe('results');
  await page.waitForTimeout(1000);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('screen-select')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('screen-splash')).toBeVisible();
});

test('keys pressed while the Roll covers the menu change nothing', async ({ page }) => {
  await open(page);
  await click(page, 'btn-start-story');
  // In one step, because a level can load faster than the test can ask.
  const after = await page.evaluate(() => {
    document.getElementById('btn-launch-mission')!.click();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, cancelable: true }));
    return { covered: document.getElementById('roll')!.dataset.roll, screen: window.__KATAMARI__!.getScreen() };
  });
  expect(after).toEqual({ covered: 'in', screen: 'select' });
  await expect(page.getByTestId('hud-gameplay')).toBeVisible({ timeout: 15_000 * CI_SLOW });
  await expect(page.locator('#roll')).toBeHidden();
  expect(await page.evaluate(() => window.__KATAMARI__!.getScreen())).toBe('playing');
});

test('a missing file is no page that a browser keeps, and other addresses open the game', async ({ request }) => {
  const missing = await request.get('/assets/index-gone.css');
  expect(missing.status()).toBe(404);
  expect(missing.headers()['cache-control']).toBe('no-store');
  const page = await request.get('/some/old/address');
  expect(page.status()).toBe(200);
  expect(await page.text()).toContain('id="screen-splash"');
  const style = /\/assets\/index-[^"]+\.css/.exec(await page.text())![0];
  expect((await request.get(style)).headers()['content-type']).toContain('text/css');
});

test('a dialog gives the focus back and locks the screen below', async ({ page }) => {
  await open(page);
  await page.keyboard.press('ArrowDown');
  await page.getByTestId('btn-options').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('btn-options-close')).toBeFocused();
  expect(await page.locator('#screen-splash').evaluate((el: HTMLElement) => el.inert)).toBe(true);
  // Escape works from a slider too.
  await page.getByTestId('opt-sfx-slider').focus();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('modal-options')).toBeHidden();
  await expect(page.getByTestId('btn-options')).toBeFocused();
});

test('reduce motion: no ball rolls, and the result stands still at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await finish(page, true);
  await expect(page.getByTestId('results-size')).toHaveText(/^2[3-9]\d\.\d cm$/, { timeout: 300 });

  // Looked at in the same moment as the click, because the plain cloth is gone after it.
  const roll = await page.locator('#roll').evaluate((el) => {
    document.getElementById('btn-replay-mission')!.click();
    return { covers: el.dataset.roll, ball: getComputedStyle(el.querySelector('.roll-ball')!).display };
  });
  expect(roll).toEqual({ covers: 'in', ball: 'none' });
});
