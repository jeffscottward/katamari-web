import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

interface GameSnapshot {
  position: { x: number; y: number; z: number };
  facingYaw: number;
  diameterCm: number;
  collectedCount: number;
  points: number;
  speedMps: number;
  dashCharge: number;
  dashActive: boolean;
  flipActive: boolean;
  elapsedSec: number;
  activeControlSource: string;
}

async function waitForGameReady(page: Page): Promise<GameSnapshot> {
  await page.waitForFunction(() => Boolean(window.__KATAMARI__?.getSnapshot), undefined, { timeout: 20_000 });
  await page.waitForFunction(() => (window.__KATAMARI__?.getSnapshot().elapsedSec ?? 0) > 0.05, undefined, {
    timeout: 15_000,
  });
  return page.evaluate(() => window.__KATAMARI__!.getSnapshot() as GameSnapshot);
}

async function getSnap(page: Page): Promise<GameSnapshot> {
  return page.evaluate(() => window.__KATAMARI__!.getSnapshot() as GameSnapshot);
}

declare global {
  interface Window {
    __KATAMARI__?: {
      version: string;
      getSnapshot: () => GameSnapshot;
      reset: () => void;
      setTouchOverlayVisible: (visible: boolean) => void;
    };
    __SET_MOCK_GAMEPAD__?: (
      axes: [number, number, number, number],
      pressedIndices?: number[],
    ) => void;
  }
}

test.describe('Katamari Web E2E — controls, gameplay, and responsive viewports', () => {
  test('keyboard drives roll, size-gated pickup & growth, turn, dash charge, and 180 flip with zero console errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    page.on('pageerror', (err) => {
      errors.push(`pageerror: ${err.message}`);
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    const initial = await waitForGameReady(page);
    expect(initial.diameterCm).toBeCloseTo(12, 1);
    expect(initial.collectedCount).toBe(0);

    // Version label visible in bottom corner
    const versionBadge = page.getByTestId('version-badge');
    await expect(versionBadge).toBeVisible();
    await expect(versionBadge).toHaveText(/^v\d+\.\d+\.\d+/);

    // 1. Roll forward with W down the starter runway until >= 4 items collected & diameter grows
    await page.keyboard.down('KeyW');
    await page.waitForFunction(
      () => (window.__KATAMARI__?.getSnapshot().collectedCount ?? 0) >= 4, undefined, { timeout: 20_000 },
    );
    await page.keyboard.up('KeyW');

    const afterRoll = await getSnap(page);
    expect(afterRoll.position.z).toBeLessThan(initial.position.z - 0.8);
    expect(afterRoll.collectedCount).toBeGreaterThanOrEqual(4);
    expect(afterRoll.diameterCm).toBeGreaterThan(initial.diameterCm + 0.15);
    expect(afterRoll.activeControlSource).toBe('keyboard');

    // Verify HUD reflects grown diameter
    const hudDiaText = await page.getByTestId('hud-diameter').textContent();
    expect(Number(hudDiaText)).toBeGreaterThan(12.1);

    // Capture crisp desktop screenshot with stuck items on the katamari
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-1440x900.png') });

    // 2. Turn right with D
    const yawBeforeTurn = (await getSnap(page)).facingYaw;
    await page.keyboard.down('KeyD');
    await page.waitForFunction(
      (startYaw) => Math.abs((window.__KATAMARI__?.getSnapshot().facingYaw ?? startYaw) - startYaw) > 0.35,
      yawBeforeTurn,
      { timeout: 15_000 },
    );
    await page.keyboard.up('KeyD');
    expect(Math.abs((await getSnap(page)).facingYaw - yawBeforeTurn)).toBeGreaterThan(0.35);

    // 3. Spin Charge Dash with ShiftLeft hold + release
    await page.keyboard.down('ShiftLeft');
    await page.waitForFunction(
      () => (window.__KATAMARI__?.getSnapshot().dashCharge ?? 0) > 0.38, undefined, { timeout: 15_000 },
    );
    await page.keyboard.up('ShiftLeft');
    await page.waitForFunction(
      () => Boolean(window.__KATAMARI__?.getSnapshot().dashActive), undefined, { timeout: 10_000 },
    );
    expect((await getSnap(page)).dashActive).toBe(true);

    // 4. 180-degree hop-over-ball flip with KeyQ
    const yawBeforeFlip = (await getSnap(page)).facingYaw;
    await page.keyboard.press('KeyQ');
    await page.waitForFunction(
      (startYaw) => {
        const s = window.__KATAMARI__?.getSnapshot();
        return Boolean(s && !s.flipActive && Math.abs(s.facingYaw - startYaw - Math.PI) < 0.2);
      },
      yawBeforeFlip,
      { timeout: 15_000 },
    );
    expect(Math.abs((await getSnap(page)).facingYaw - yawBeforeFlip - Math.PI)).toBeLessThan(0.2);

    expect(errors).toEqual([]);
  });

  test('emulated Gamepad API drives twin-stick roll, turn, dash charge, and L3+R3 180 flip', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    page.on('pageerror', (err) => {
      errors.push(`pageerror: ${err.message}`);
    });

    await page.addInitScript(() => {
      let currentPad: {
        connected: boolean;
        id: string;
        index: number;
        mapping: string;
        timestamp: number;
        axes: number[];
        buttons: Array<{ pressed: boolean; touched: boolean; value: number }>;
      } | null = null;

      window.__SET_MOCK_GAMEPAD__ = (
        axes: [number, number, number, number],
        pressedIndices: number[] = [],
      ) => {
        currentPad = {
          connected: true,
          id: 'Mock Dual-Stick Gamepad',
          index: 0,
          mapping: 'standard',
          timestamp: performance.now(),
          axes: [...axes],
          buttons: Array.from({ length: 16 }, (_, i) => ({
            pressed: pressedIndices.includes(i),
            touched: pressedIndices.includes(i),
            value: pressedIndices.includes(i) ? 1 : 0,
          })),
        };
      };

      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: () => [currentPad, null, null, null],
      });
    });

    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto('/');
    const initial = await waitForGameReady(page);

    // 1. Both sticks forward (-1 raw Y = +1 forward) until >= 3 items collected
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, -1, 0, -1], []));
    await page.waitForFunction(
      () => (window.__KATAMARI__?.getSnapshot().collectedCount ?? 0) >= 3, undefined, { timeout: 20_000 },
    );
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, 0, 0, 0], []));

    const afterRoll = await getSnap(page);
    expect(afterRoll.activeControlSource).toBe('gamepad');
    expect(afterRoll.position.z).toBeLessThan(initial.position.z - 0.7);
    expect(afterRoll.collectedCount).toBeGreaterThanOrEqual(3);

    // Capture tablet screenshot
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'tablet-1024x768.png') });

    // 2. Twin-stick tank turn (left forward, right back)
    const yawBefore = (await getSnap(page)).facingYaw;
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, -1, 0, 1], []));
    await page.waitForFunction(
      (startYaw) => Math.abs((window.__KATAMARI__?.getSnapshot().facingYaw ?? startYaw) - startYaw) > 0.35,
      yawBefore,
      { timeout: 15_000 },
    );
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, 0, 0, 0], []));
    expect(Math.abs((await getSnap(page)).facingYaw - yawBefore)).toBeGreaterThan(0.35);

    // 3. Spin Charge Dash via RT (button 7) hold + release
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, 0, 0, 0], [7]));
    await page.waitForFunction(
      () => (window.__KATAMARI__?.getSnapshot().dashCharge ?? 0) > 0.38, undefined, { timeout: 15_000 },
    );
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, 0, 0, 0], []));
    await page.waitForFunction(
      () => Boolean(window.__KATAMARI__?.getSnapshot().dashActive), undefined, { timeout: 10_000 },
    );
    expect((await getSnap(page)).dashActive).toBe(true);

    // 4. 180 flip via classic L3 + R3 (buttons 10 & 11)
    const yawPreFlip = (await getSnap(page)).facingYaw;
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, 0, 0, 0], [10, 11]));
    await page.waitForFunction(
      () => Boolean(window.__KATAMARI__?.getSnapshot().flipActive), undefined, { timeout: 10_000 },
    );
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, 0, 0, 0], []));
    await page.waitForFunction(
      (startYaw) => {
        const s = window.__KATAMARI__?.getSnapshot();
        return Boolean(s && !s.flipActive && Math.abs(s.facingYaw - startYaw - Math.PI) < 0.2);
      },
      yawPreFlip,
      { timeout: 15_000 },
    );
    expect(Math.abs((await getSnap(page)).facingYaw - yawPreFlip - Math.PI)).toBeLessThan(0.2);

    expect(errors).toEqual([]);
  });

  test('touch dual sticks drive roll, turn, dash charge, and 180 flip on 375px phone (portrait & landscape)', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    page.on('pageerror', (err) => {
      errors.push(`pageerror: ${err.message}`);
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    const initial = await waitForGameReady(page);

    await expect(page.getByTestId('touch-overlay')).toBeVisible();
    await expect(page.getByTestId('touch-stick-left')).toBeVisible();
    await expect(page.getByTestId('touch-stick-right')).toBeVisible();
    await expect(page.getByTestId('touch-dash-btn')).toBeVisible();
    await expect(page.getByTestId('touch-flip-btn')).toBeVisible();
    await expect(page.getByTestId('version-badge')).toBeVisible();

    const setStickPointer = async (
      testId: string,
      pointerId: number,
      phase: 'down' | 'move' | 'up',
      dxNorm: number,
      dyNorm: number,
    ) => {
      await page.evaluate(
        ({ id, pid, evPhase, dx, dy }) => {
          const el = document.querySelector(`[data-testid="${id}"]`);
          if (!el) throw new Error(`Missing ${id}`);
          const rect = el.getBoundingClientRect();
          const cx = rect.left + rect.width * 0.5;
          const cy = rect.top + rect.height * 0.5;
          const r = rect.width * 0.36;
          const type =
            evPhase === 'down'
              ? 'pointerdown'
              : evPhase === 'move'
                ? 'pointermove'
                : 'pointerup';
          el.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              pointerId: pid,
              pointerType: 'touch',
              clientX: cx + dx * r,
              clientY: cy - dy * r,
            }),
          );
        },
        { id: testId, pid: pointerId, evPhase: phase, dx: dxNorm, dy: dyNorm },
      );
    };

    // 1. Push BOTH touch sticks forward simultaneously (in a single atomic tick so no single-stick yaw skew)
    await page.evaluate(() => {
      for (const [id, pid] of [['touch-stick-left', 1], ['touch-stick-right', 2]] as const) {
        const el = document.querySelector(`[data-testid="${id}"]`)!;
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        const r = rect.width * 0.36;
        el.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            pointerId: pid,
            pointerType: 'touch',
            clientX: cx,
            clientY: cy - r,
          }),
        );
      }
    });
    await page.waitForFunction(
      () => (window.__KATAMARI__?.getSnapshot().collectedCount ?? 0) >= 3, undefined, { timeout: 20_000 },
    );
    await setStickPointer('touch-stick-left', 1, 'up', 0, 0);
    await setStickPointer('touch-stick-right', 2, 'up', 0, 0);

    const afterRoll = await getSnap(page);
    expect(afterRoll.activeControlSource).toBe('touch');
    expect(afterRoll.position.z).toBeLessThan(initial.position.z - 0.7);
    expect(afterRoll.collectedCount).toBeGreaterThanOrEqual(3);

    // Capture 375px phone portrait screenshot
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phone-portrait-375x812.png') });

    // 2. Differential tank turn with dual touch sticks (left up, right down)
    const yawPreTurn = (await getSnap(page)).facingYaw;
    await setStickPointer('touch-stick-left', 3, 'down', 0, 1);
    await setStickPointer('touch-stick-right', 4, 'down', 0, -1);
    await page.waitForFunction(
      (startYaw) => Math.abs((window.__KATAMARI__?.getSnapshot().facingYaw ?? startYaw) - startYaw) > 0.35,
      yawPreTurn,
      { timeout: 15_000 },
    );
    await setStickPointer('touch-stick-left', 3, 'up', 0, 0);
    await setStickPointer('touch-stick-right', 4, 'up', 0, 0);
    expect(Math.abs((await getSnap(page)).facingYaw - yawPreTurn)).toBeGreaterThan(0.35);

    // 3. Touch DASH button hold + release
    await page.evaluate(() => {
      const btn = document.querySelector('[data-testid="touch-dash-btn"]')!;
      btn.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          pointerId: 5,
          pointerType: 'touch',
        }),
      );
    });
    await page.waitForFunction(
      () => (window.__KATAMARI__?.getSnapshot().dashCharge ?? 0) > 0.38, undefined, { timeout: 15_000 },
    );
    await page.evaluate(() => {
      const btn = document.querySelector('[data-testid="touch-dash-btn"]')!;
      btn.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          cancelable: true,
          pointerId: 5,
          pointerType: 'touch',
        }),
      );
    });
    await page.waitForFunction(
      () => Boolean(window.__KATAMARI__?.getSnapshot().dashActive), undefined, { timeout: 10_000 },
    );
    expect((await getSnap(page)).dashActive).toBe(true);

    // 4. Touch 180 flip button
    const yawPreFlip = (await getSnap(page)).facingYaw;
    await page.evaluate(() => {
      const btn = document.querySelector('[data-testid="touch-flip-btn"]')!;
      btn.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          pointerId: 6,
          pointerType: 'touch',
        }),
      );
    });
    await page.waitForFunction(
      (startYaw) => {
        const s = window.__KATAMARI__?.getSnapshot();
        return Boolean(s && !s.flipActive && Math.abs(s.facingYaw - startYaw - Math.PI) < 0.2);
      },
      yawPreFlip,
      { timeout: 15_000 },
    );
    expect(Math.abs((await getSnap(page)).facingYaw - yawPreFlip - Math.PI)).toBeLessThan(0.2);

    // 5. Switch to phone landscape (812 x 375) and capture screenshot
    await page.setViewportSize({ width: 812, height: 375 });
    await page.waitForTimeout(300);
    await expect(page.getByTestId('touch-stick-left')).toBeVisible();
    await expect(page.getByTestId('touch-stick-right')).toBeVisible();
    await expect(page.getByTestId('version-badge')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phone-landscape-812x375.png') });

    expect(errors).toEqual([]);
  });
});
