import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

test('phone: one tap starts sound, pickups are audible, and no HUD panel covers the game', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(e.message));
  // Chrome has no navigator.audioSession, so stand in for the one iOS Safari provides.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true });
  });

  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.__KATAMARI__?.getScreen), undefined, { timeout: 60_000 });
  expect(await page.evaluate(() => window.__KATAMARI__!.getAudioOutput().state)).toBe('none');

  const peak = () => page.evaluate(() => window.__KATAMARI__!.getAudioOutput().peak);
  const audible = { timeout: 30_000, intervals: [40] };

  await page.touchscreen.tap(187, 20);
  await expect.poll(() => page.evaluate(() => window.__KATAMARI__!.getAudioOutput().state)).toBe('running');
  expect(await page.evaluate(() => Reflect.get(navigator, 'audioSession'))).toEqual({ type: 'playback' });
  expect(await page.evaluate(() => window.__KATAMARI__!.getAudioOutput().musicPlaying)).toBe(true);
  await expect.poll(peak, audible).toBeGreaterThan(0.02);

  // Effects alone: music volume 0, then roll over the items in front of the start.
  await page.evaluate(() => window.__KATAMARI__!.startMission('story:sunbeam-study'));
  await page.evaluate(() => {
    const slider = document.querySelector<HTMLInputElement>('#opt-music-slider');
    if (!slider) throw new Error('music volume slider not found');
    slider.value = '0';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(600);
  await page.keyboard.down('KeyW');
  await expect
    .poll(() => page.evaluate(() => window.__KATAMARI__!.getAudioLog().some((e) => e.startsWith('pickup:'))), {
      timeout: 30_000,
    })
    .toBe(true);
  await expect.poll(peak, audible).toBeGreaterThan(0.02);
  await page.keyboard.up('KeyW');

  // Show the multiplayer standings and a power-up too: they are hidden in a normal single-player start.
  await page.evaluate(() => {
    document.querySelector('#hud-mp-standings')!.classList.add('visible');
    document.querySelector('.mp-hud-list')!.innerHTML = '<div class="mp-hud-row is-self">1. Player 24.0 cm</div>';
    document.querySelector('#hud-powerups')!.innerHTML = '<span class="powerup-pill turbo">Turbo 8 s</span>';
  });
  // No element of the gameplay HUD paints a dark area behind its text.
  const panels = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#hud-gameplay *')]
      .filter((el) => {
        const box = el.getBoundingClientRect();
        const bg = getComputedStyle(el);
        const alpha = Number(/rgba\(.*, ([\d.]+)\)/.exec(bg.backgroundColor)?.[1] ?? 1);
        const paints = bg.backgroundImage !== 'none' || alpha > 0.15;
        return paints && box.width * box.height > 2500;
      })
      .map((el) => el.id || el.className),
  );
  expect(panels).toEqual([]);
  expect(problems).toEqual([]);
});
