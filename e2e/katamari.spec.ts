import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

/** CI runners render WebGL on CPU (SwiftShader), so 4 clients in one browser run several times slower. */
const CI_SLOW = process.env.CI ? 4 : 1;

/** True when the suite runs against a deployed site, whose score list real players see. */
const ON_LIVE_SITE = !['127.0.0.1', 'localhost'].includes(new URL(process.env.E2E_BASE_URL ?? 'http://127.0.0.1').hostname);

const APP_VERSION = (JSON.parse(fs.readFileSync('apps/web/package.json', 'utf8')) as { version: string }).version;
const SCREENSHOT_DIR =
  process.env.UPDATE_SCREENSHOTS === '1' || process.env.CI === 'true'
    ? path.resolve(process.cwd(), 'docs/screenshots')
    : path.resolve(process.cwd(), 'test-results/screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

interface GameSnapshot {
  levelId: string;
  position: { x: number; y: number; z: number };
  facingYaw: number;
  diameterCm: number;
  collectedCount: number;
  totalItems: number;
  points: number;
  speedMps: number;
  dashCharge: number;
  dashActive: boolean;
  flipActive: boolean;
  goalReached: boolean;
  missionEnded: boolean;
  elapsedSec: number;
  timeRemainingSec: number;
  activeControlSource: string;
  exploredCount: number;
  exploredTotal: number;
  exploredRatio: number;
}

interface AutomapState {
  active: boolean;
  azimuthRad: number;
  elevationRad: number;
  zoom: number;
  renderedFloorTiles: number;
  totalCells: number;
  exploredRatio: number;
  visibleItemPins: number;
}

declare global {
  interface Window {
    __KATAMARI__?: {
      version: string;
      getScreen: () => string;
      getSnapshot: () => GameSnapshot;
      getExplorationStats: () => { exploredCount: number; totalCells: number; exploredRatio: number; version: number };
      getAutomapState: () => AutomapState;
      getAudioLog: () => readonly string[];
      getAudioOutput: () => { state: string; peak: number; musicPlaying: boolean };
      startMission: (levelId?: string, characterId?: string) => Promise<GameSnapshot>;
      selectCharacter: (id: string) => Promise<void>;
      togglePause: () => void;
      orbitAutomap: (dAz: number, dEl: number, dZoom?: number) => void;
      finishMissionNow: (force?: boolean) => { success: boolean; grade: string } | null;
      reset: () => void;
      setTouchOverlayVisible: (visible: boolean) => void;
      openMultiplayer: () => void;
      openLeaderboard: () => Promise<void>;
      getMultiplayerState: () => {
        connected: boolean;
        roomCode: string;
        peerId: string;
        hostId: string;
        isHost: boolean;
        activeTransport: string;
        fallbackReason: string | null;
        players: Array<{ peerId: string; nickname: string }>;
        claimedCount: number;
        matchState: string;
      };
      getGhostState: () => {
        recordingFrames: number;
        activeGhostId: string | null;
        activeGhostNickname: string | null;
        ghostDiameterCm: number | null;
        deltaCm: number | null;
      };
      listOfflineGhosts: (levelId?: string) => Promise<Array<{ id: string; nickname: string; levelId: string }>>;
      startGhostRace: (ghostId: string) => Promise<GameSnapshot>;
      joinRoomDirect: (opts: {
        roomCode?: string;
        nickname: string;
        levelId?: string;
        transportMode?: 'auto' | 'edge-do' | 'webrtc-p2p';
        p2pSignaling?: 'tracker' | 'worker';
        simulateP2pFailure?: boolean;
      }) => Promise<unknown>;
      startRoomMatchDirect: () => void;
      leaveRoomDirect: () => void;
    };
    __SET_MOCK_GAMEPAD__?: (
      axes: [number, number, number, number],
      pressedIndices?: number[],
    ) => void;
  }
}

async function waitForAppReady(page: Page): Promise<void> {
  await page.waitForFunction(() => Boolean(window.__KATAMARI__?.getScreen), undefined, {
    timeout: 20_000 * CI_SLOW,
  });
}

async function getSnap(page: Page): Promise<GameSnapshot> {
  return page.evaluate(() => window.__KATAMARI__!.getSnapshot());
}

async function assertNoOverlap(a: Locator, b: Locator, label: string): Promise<void> {
  const boxA = await a.boundingBox();
  const boxB = await b.boundingBox();
  expect(boxA, `${label}: missing box A`).not.toBeNull();
  expect(boxB, `${label}: missing box B`).not.toBeNull();
  if (!boxA || !boxB) return;
  const separated =
    boxA.x + boxA.width <= boxB.x + 1 ||
    boxB.x + boxB.width <= boxA.x + 1 ||
    boxA.y + boxA.height <= boxB.y + 1 ||
    boxB.y + boxB.height <= boxA.y + 1;
  expect(separated, `${label} overlap: A=${JSON.stringify(boxA)} B=${JSON.stringify(boxB)}`).toBe(true);
}

test.describe('Katamari Web Phase 2 E2E — Story, Menus, Maps, Controls, Audio & Mobile', () => {
  test('full player journey: Splash -> Story Select -> Character Pick -> Keyboard Play -> Minimap -> Pause 3D Explored Automap -> Results -> Options/Local Music/Credits', async ({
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
    await waitForAppReady(page);

    // 1. Splash Screen + version badge
    await expect(page.getByTestId('screen-splash')).toBeVisible();
    await expect(page.getByTestId('version-badge')).toHaveText(`v${APP_VERSION}`);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase2-splash-desktop.png') });

    // Check Options and Credits modals from Splash
    await page.getByTestId('btn-options').click();
    await expect(page.getByTestId('modal-options')).toBeVisible();
    const initialTrackCount = await page.getByTestId('opt-track-select').locator('option').count();
    // The tracks of the game and those of the module packs. Files of the player: sound.spec.ts.
    const packTracks = fs.readdirSync('packs', { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).flatMap((p) => (JSON.parse(fs.readFileSync(`packs/${p}/pack.json`, 'utf8')) as { entries: { music?: string[] } }).entries.music ?? []);
    expect(initialTrackCount).toBe(8 + packTracks.length);

    await page.getByTestId('btn-options-close').click();

    await page.getByTestId('btn-credits').click();
    await expect(page.getByTestId('modal-credits')).toBeVisible();
    await expect(page.getByTestId('credits-content')).toContainText('CC0-1.0');
    await page.getByTestId('btn-credits-close').click();

    // 2. Story Mode Select + Selvedge briefing + Character Pick
    await page.getByTestId('btn-start-story').click();
    await expect(page.getByTestId('screen-select')).toBeVisible();
    await expect(page.getByTestId('nova-briefing')).toContainText('The workshop needs a town');
    await page.getByTestId('char-card-story:prism-scout').click();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase2-story-select-desktop.png') });

    // Launch Chapter 1: Buttonhook City
    await page.getByTestId('btn-launch-mission').click();
    await expect(page.getByTestId('hud-gameplay')).toBeVisible();
    await expect(page.getByTestId('hud-timer')).toBeVisible();
    await expect(page.getByTestId('hud-minimap')).toBeVisible();

    const startSnap = await getSnap(page);
    expect(startSnap.levelId).toBe('bundlebop:buttonhook-city');
    expect(startSnap.exploredRatio).toBeGreaterThan(0);
    expect(startSnap.exploredRatio).toBeLessThan(0.5);

    // 3. Roll forward briefly so exploration expands & collectibles attach
    await page.keyboard.down('KeyW');
    await page.waitForFunction(
      () => (window.__KATAMARI__?.getSnapshot().collectedCount ?? 0) >= 3,
      undefined,
      { timeout: 25_000 },
    );
    await page.keyboard.up('KeyW');

    const afterRoll = await getSnap(page);
    // Stitch Lane runs along X.
    expect(afterRoll.position.x).toBeGreaterThan(startSnap.position.x + 0.6);
    expect(afterRoll.collectedCount).toBeGreaterThanOrEqual(3);
    expect(afterRoll.diameterCm).toBeGreaterThan(startSnap.diameterCm + 0.1);
    expect(afterRoll.exploredCount).toBeGreaterThan(startSnap.exploredCount);
    expect(afterRoll.activeControlSource).toBe('keyboard');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-1440x900.png') });

    // 4. Pause & verify Rotatable Isometric 3D Automap renders ONLY explored cells and rotates!
    await page.keyboard.press('KeyP');
    await expect(page.getByTestId('screen-pause')).toBeVisible();
    const mapBefore = await page.evaluate(() => window.__KATAMARI__!.getAutomapState());
    expect(mapBefore.active).toBe(true);
    expect(mapBefore.renderedFloorTiles).toBeGreaterThan(0);
    expect(mapBefore.renderedFloorTiles).toBeLessThan(mapBefore.totalCells);

    await page.keyboard.press('ArrowRight');
    const mapAfterOrbit = await page.evaluate(() => window.__KATAMARI__!.getAutomapState());
    expect(mapAfterOrbit.azimuthRad).not.toBeCloseTo(mapBefore.azimuthRad, 3);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase2-pause-3d-map-desktop.png') });

    // Verify timer stayed frozen during pause
    const elapsedAtPause = (await getSnap(page)).elapsedSec;
    await page.waitForTimeout(250);
    expect((await getSnap(page)).elapsedSec).toBeCloseTo(elapsedAtPause, 4);

    // Resume & finish mission to verify Level Results Screen + Audio Log
    await page.getByTestId('btn-resume').click();
    await expect(page.getByTestId('hud-gameplay')).toBeVisible();

    await page.evaluate(() => window.__KATAMARI__!.finishMissionNow(true));
    await expect(page.getByTestId('screen-results')).toBeVisible();
    await expect(page.getByTestId('results-grade')).toBeVisible();
    await expect(page.getByTestId('results-top-items')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase2-results-desktop.png') });

    const audioLog = await page.evaluate(() => window.__KATAMARI__!.getAudioLog());
    expect(audioLog).toContain('ui:confirm');
    expect(audioLog).toContain('ui:pause');
    expect(audioLog.some((k) => k.startsWith('pickup:'))).toBe(true);
    expect(errors).toEqual([]);
  });

  test('keyboard drives turn, Spin Charge Dash, and 180 hop-over-ball flip with audio events', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    page.on('pageerror', (err) => {
      errors.push(`pageerror: ${err.message}`);
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await waitForAppReady(page);
    await page.evaluate(() => window.__KATAMARI__!.startMission('story:sunbeam-study', 'starter:cosmic-roller'));

    // Turn right with D
    const yawBeforeTurn = (await getSnap(page)).facingYaw;
    await page.keyboard.down('KeyD');
    await page.waitForFunction(
      (startYaw) => Math.abs((window.__KATAMARI__?.getSnapshot().facingYaw ?? startYaw) - startYaw) > 0.35,
      yawBeforeTurn,
      { timeout: 20_000 },
    );
    await page.keyboard.up('KeyD');

    // Spin Charge Dash with ShiftLeft
    await page.keyboard.down('ShiftLeft');
    await page.waitForFunction(
      () => (window.__KATAMARI__?.getSnapshot().dashCharge ?? 0) > 0.38,
      undefined,
      { timeout: 20_000 },
    );
    await page.keyboard.up('ShiftLeft');
    await page.waitForFunction(() => Boolean(window.__KATAMARI__?.getSnapshot().dashActive), undefined, {
      timeout: 15_000,
    });

    // 180 flip with KeyQ
    const yawBeforeFlip = (await getSnap(page)).facingYaw;
    await page.keyboard.press('KeyQ');
    await page.waitForFunction(
      (startYaw) => {
        const s = window.__KATAMARI__?.getSnapshot();
        return Boolean(s && !s.flipActive && Math.abs(s.facingYaw - startYaw - Math.PI) < 0.22);
      },
      yawBeforeFlip,
      { timeout: 20_000 },
    );

    const audioLog = await page.evaluate(() => window.__KATAMARI__!.getAudioLog());
    expect(audioLog).toContain('dash');
    expect(audioLog).toContain('flip');
    expect(errors).toEqual([]);
  });

  test('emulated Gamepad API drives twin-stick roll, turn, dash, L3+R3 180 flip, Start pause & right-stick 3D automap orbit on tablet', async ({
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
    await waitForAppReady(page);
    await page.evaluate(() => window.__KATAMARI__!.startMission('story:clover-courtyard', 'story:orbit-sprout'));

    const initial = await getSnap(page);

    // 1. Both sticks forward (-1 raw Y = +1 forward)
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, -1, 0, -1], []));
    await page.waitForFunction(
      () => (window.__KATAMARI__?.getSnapshot().collectedCount ?? 0) >= 3,
      undefined,
      { timeout: 20_000 },
    );
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, 0, 0, 0], []));

    const afterRoll = await getSnap(page);
    expect(afterRoll.activeControlSource).toBe('gamepad');
    expect(afterRoll.position.z).toBeLessThan(initial.position.z - 0.7);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'tablet-1024x768.png') });

    // 2. Twin-stick tank turn
    const yawBefore = (await getSnap(page)).facingYaw;
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, -1, 0, 1], []));
    await page.waitForFunction(
      (startYaw) => Math.abs((window.__KATAMARI__?.getSnapshot().facingYaw ?? startYaw) - startYaw) > 0.35,
      yawBefore,
      { timeout: 15_000 },
    );
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, 0, 0, 0], []));

    // 3. Spin Charge Dash via RT (btn 7)
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, 0, 0, 0], [7]));
    await page.waitForFunction(
      () => (window.__KATAMARI__?.getSnapshot().dashCharge ?? 0) > 0.38,
      undefined,
      { timeout: 15_000 },
    );
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, 0, 0, 0], []));
    await page.waitForFunction(() => Boolean(window.__KATAMARI__?.getSnapshot().dashActive), undefined, {
      timeout: 10_000,
    });

    // 4. L3 + R3 (10 & 11) 180 flip
    const yawPreFlip = (await getSnap(page)).facingYaw;
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, 0, 0, 0], [10, 11]));
    await page.waitForFunction(() => Boolean(window.__KATAMARI__?.getSnapshot().flipActive), undefined, {
      timeout: 10_000,
    });
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, 0, 0, 0], []));
    await page.waitForFunction(
      (startYaw) => {
        const s = window.__KATAMARI__?.getSnapshot();
        return Boolean(s && !s.flipActive && Math.abs(s.facingYaw - startYaw - Math.PI) < 0.22);
      },
      yawPreFlip,
      { timeout: 15_000 },
    );

    // 5. Gamepad Start (btn 9) opens Pause 3D Automap, right stick orbits it!
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, 0, 0, 0], [9]));
    await expect(page.getByTestId('screen-pause')).toBeVisible();
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, 0, 0, 0], []));

    const azBefore = (await page.evaluate(() => window.__KATAMARI__!.getAutomapState())).azimuthRad;
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, 0, 0.9, 0], []));
    await page.waitForFunction(
      (startAz) => Math.abs((window.__KATAMARI__?.getAutomapState().azimuthRad ?? startAz) - startAz) > 0.15,
      azBefore,
      { timeout: 10_000 },
    );
    await page.evaluate(() => window.__SET_MOCK_GAMEPAD__?.([0, 0, 0, 0], []));

    expect(errors).toEqual([]);
  });

  test('touch dual sticks, minimap, pause map & zero HUD overlap on 375x812 phone portrait and 812x375 landscape', async ({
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
    await waitForAppReady(page);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase2-splash-phone-375.png') });

    // Start Chapter 3 Starlight Night Market via Story Select on 375px phone!
    await page.getByTestId('btn-start-story').click();
    await page.getByTestId('mission-card-story:starlight-market').click();
    await page.getByTestId('char-card-story:nebula-knight').click();
    await page.getByTestId('btn-launch-mission').click();
    await expect(page.getByTestId('hud-gameplay')).toBeVisible();

    await expect(page.getByTestId('touch-overlay')).toBeVisible();
    await expect(page.getByTestId('hud-minimap')).toBeVisible();
    // The version shows in menus only.
    await expect(page.getByTestId('version-badge')).toBeHidden();

    // Verify ZERO HUD overlap on 375x812 portrait
    await assertNoOverlap(page.getByTestId('touch-stick-left'), page.getByTestId('hud-minimap'), '375 portrait left-stick vs minimap');
    await assertNoOverlap(page.getByTestId('touch-stick-right'), page.getByTestId('hud-minimap'), '375 portrait right-stick vs minimap');

    const initial = await getSnap(page);

    // Push both touch sticks forward simultaneously
    await page.evaluate(() => {
      for (const [id, pid] of [
        ['touch-stick-left', 1],
        ['touch-stick-right', 2],
      ] as const) {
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
      () => (window.__KATAMARI__?.getSnapshot().collectedCount ?? 0) >= 3,
      undefined,
      { timeout: 20_000 },
    );
    await page.evaluate(() => {
      for (const [id, pid] of [
        ['touch-stick-left', 1],
        ['touch-stick-right', 2],
      ] as const) {
        const el = document.querySelector(`[data-testid="${id}"]`)!;
        el.dispatchEvent(
          new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: pid, pointerType: 'touch' }),
        );
      }
    });

    const afterTouch = await getSnap(page);
    expect(afterTouch.activeControlSource).toBe('touch');
    expect(afterTouch.position.z).toBeLessThan(initial.position.z - 0.6);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phone-portrait-375x812.png') });

    // Open Pause 3D Automap by tapping minimap on 375px phone
    await page.getByTestId('hud-minimap').click();
    await expect(page.getByTestId('screen-pause')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase2-pause-phone-375.png') });
    await page.getByTestId('btn-resume').click();

    // Switch to Phone Landscape (812x375) and assert zero overlap!
    await page.setViewportSize({ width: 812, height: 375 });
    await page.waitForTimeout(200);
    await assertNoOverlap(page.getByTestId('touch-stick-left'), page.getByTestId('hud-minimap'), '812 landscape left-stick vs minimap');
    await assertNoOverlap(page.getByTestId('touch-stick-right'), page.getByTestId('hud-minimap'), '812 landscape right-stick vs minimap');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phone-landscape-812x375.png') });

    expect(errors).toEqual([]);
  });

  test('Phase 3 Multiplayer: 4 clients join one room, see shared pickups, host leaves without freezing others, and P2P ICE failure falls back cleanly to Edge DO', async ({
    browser,
  }) => {
    test.setTimeout(90_000 * CI_SLOW);
    const roomCode = `E2E${Math.floor(1000 + Math.random() * 8999)}`;
    const contexts = [];
    const pages: Page[] = [];

    try {
      for (let i = 0; i < 4; i += 1) {
        const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const p = await ctx.newPage();
        contexts.push(ctx);
        pages.push(p);
        await p.goto('/');
        await waitForAppReady(p);
      }

      // Open Multiplayer Lobby UI on Client 1 & join all 4 clients to the same room
      await pages[0]!.getByTestId('btn-multiplayer').click();
      await expect(pages[0]!.getByTestId('screen-multiplayer')).toBeVisible();

      for (let i = 0; i < 4; i += 1) {
        await pages[i]!.evaluate(
          ({ code, nick }) =>
            window.__KATAMARI__!.joinRoomDirect({
              roomCode: code,
              nickname: nick,
              levelId: 'story:sunbeam-study',
              transportMode: 'edge-do',
            }),
          { code: roomCode, nick: `RollerP${i + 1}` },
        );
      }

      // Wait until all 4 clients see all 4 players in the room
      for (const p of pages) {
        await p.waitForFunction(
          () => (window.__KATAMARI__?.getMultiplayerState().players.length ?? 0) === 4,
          undefined,
          { timeout: 15_000 * CI_SLOW },
        );
      }
      await pages[0]!.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase3-multiplayer-lobby-desktop.png') });

      // Host starts match for everyone
      const hostStateBefore = await pages[0]!.evaluate(() => window.__KATAMARI__!.getMultiplayerState());
      expect(hostStateBefore.isHost).toBe(true);
      await pages[0]!.getByTestId('btn-mp-start').click();

      for (const p of pages) {
        await expect(p.getByTestId('hud-gameplay')).toBeVisible({ timeout: 15_000 * CI_SLOW });
        await expect(p.getByTestId('hud-mp-standings')).toBeVisible({ timeout: 15_000 * CI_SLOW });
      }

      // Client 1 rolls forward & collects items -> Clients 2..4 see claimedCount rise!
      await pages[0]!.keyboard.down('KeyW');
      await pages[0]!.waitForFunction(
        () => (window.__KATAMARI__?.getSnapshot().collectedCount ?? 0) >= 2,
        undefined,
        { timeout: 20_000 * CI_SLOW },
      );
      await pages[0]!.keyboard.up('KeyW');

      for (let i = 1; i < 4; i += 1) {
        await pages[i]!.waitForFunction(
          () => (window.__KATAMARI__?.getMultiplayerState().claimedCount ?? 0) >= 2,
          undefined,
          { timeout: 10_000 * CI_SLOW },
        );
      }
      await pages[1]!.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase3-multiplayer-live-desktop.png') });

      // Host leaves abruptly -> remaining 3 clients migrate host without freezing!
      const oldHostId = hostStateBefore.hostId;
      await pages[0]!.evaluate(() => window.__KATAMARI__!.leaveRoomDirect());

      await pages[1]!.waitForFunction(
        (prevHost) => {
          const st = window.__KATAMARI__?.getMultiplayerState();
          return Boolean(st && st.connected && st.hostId && st.hostId !== prevHost && st.players.length === 3);
        },
        oldHostId,
        { timeout: 10_000 * CI_SLOW },
      );

      // Verify Client 2 is NOT frozen and continues rolling & growing after host left!
      const beforeMove = await getSnap(pages[1]!);
      await pages[1]!.keyboard.down('KeyW');
      await pages[1]!.waitForFunction(
        (prevElapsed) => (window.__KATAMARI__?.getSnapshot().elapsedSec ?? 0) > prevElapsed + 0.5,
        beforeMove.elapsedSec,
        { timeout: 10_000 * CI_SLOW },
      );
      await pages[1]!.keyboard.up('KeyW');
      const afterMove = await getSnap(pages[1]!);
      expect(Math.hypot(afterMove.position.x - beforeMove.position.x, afterMove.position.z - beforeMove.position.z)).toBeGreaterThan(0.25);

      // A player who has finished and looks at the menu keeps the size he reached until the match is over.
      const reached = await pages[3]!.evaluate(() => {
        window.__KATAMARI__!.finishMissionNow(true);
        const { diameterCm } = window.__KATAMARI__!.getSnapshot();
        document.getElementById('btn-results-select')!.click();
        return { diameterCm, now: window.__KATAMARI__!.getSnapshot().diameterCm, elapsedSec: window.__KATAMARI__!.getSnapshot().elapsedSec };
      });
      expect(reached.now).toBe(reached.diameterCm);
      expect(reached.elapsedSec).toBeGreaterThan(0);

      // Verify automatic fallback when WebRTC P2P ICE fails
      const fbCode = `FBK${Math.floor(100 + Math.random() * 899)}`;
      await pages[2]!.evaluate(
        (code) =>
          window.__KATAMARI__!.joinRoomDirect({
            roomCode: code,
            nickname: 'FallbackHero',
            levelId: 'story:sunbeam-study',
            transportMode: 'webrtc-p2p',
            simulateP2pFailure: true,
          }),
        fbCode,
      );
      const fbState = await pages[2]!.evaluate(() => window.__KATAMARI__!.getMultiplayerState());
      expect(fbState.connected).toBe(true);
      expect(fbState.activeTransport).toBe('edge-do');
      expect(fbState.fallbackReason).toBeTruthy();
    } finally {
      for (const ctx of contexts) {
        await ctx.close();
      }
    }
  });

  test('Phase 3 Leaderboard Anti-Cheat & Offline Ghost Replay (including context.setOffline(true)) + 375px phone views', async ({
    page,
    context,
  }) => {
    test.skip(ON_LIVE_SITE, 'This test sends a real score, which would stay on the public score list.');
    test.setTimeout(90_000 * CI_SLOW);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await waitForAppReady(page);

    // 1. Play a real run (>= 3.5s, collect >= 3 items) so anti-cheat accepts it with ghost proof
    await page.evaluate(() => window.__KATAMARI__!.startMission('story:sunbeam-study', 'bundlebop:mopsy'));
    await expect(page.getByTestId('hud-gameplay')).toBeVisible();

    await page.keyboard.down('KeyW');
    await page.waitForFunction(
      () => {
        const s = window.__KATAMARI__?.getSnapshot();
        return Boolean(s && s.elapsedSec >= 3.5 && s.collectedCount >= 3);
      },
      undefined,
      { timeout: 25_000 * CI_SLOW },
    );
    await page.keyboard.up('KeyW');

    // Finish mission & submit real score to Global Leaderboard
    await page.evaluate(() => window.__KATAMARI__!.finishMissionNow(true));
    await expect(page.getByTestId('screen-results')).toBeVisible();
    await page.getByTestId('input-results-nickname').fill('CosmicE2E');
    await page.getByTestId('btn-submit-score').click();
    await expect(page.getByTestId('results-submit-status')).toContainText('Sent!', { timeout: 10_000 * CI_SLOW });

    // 2. Verify obviously forged scores are REJECTED by server-side anti-cheat (HTTP 422)
    const forgedRes = await page.evaluate(async () => {
      const r1 = await fetch('/api/scores', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          levelId: 'story:sunbeam-study',
          nickname: 'Cheater999',
          characterId: 'starter:cosmic-roller',
          finalDiameterCm: 999.9,
          points: 999999,
          collectedCount: 5,
          elapsedSec: 12,
          ghost: null,
        }),
      });
      const b1 = await r1.json();
      return { status: r1.status, code: b1.code };
    });
    expect(forgedRes.status).toBe(422);
    expect(forgedRes.code).toBe('SCORE_REJECTED');

    // 3. Open Global Leaderboard, verify CosmicE2E appears, save ghost offline
    await page.getByTestId('btn-results-leaderboard').click();
    await expect(page.getByTestId('modal-leaderboard')).toBeVisible();
    await expect(page.getByTestId('lb-global-table')).toContainText('CosmicE2E', { timeout: 10_000 * CI_SLOW });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase3-leaderboard-desktop.png') });

    // Save global top ghost to IndexedDB
    const saveBtn = page.locator('[data-save-global-ghost]').first();
    if (await saveBtn.isVisible()) {
      await saveBtn.click();
      await expect(saveBtn).toHaveText('Saved ✓', { timeout: 10_000 * CI_SLOW });
    }

    // 4. Go 100% OFFLINE and replay the saved ghost alongside the live player!
    await context.setOffline(true);
    await page.getByTestId('btn-lb-tab-offline').click();
    await expect(page.getByTestId('btn-race-offline-0')).toBeVisible({ timeout: 10_000 * CI_SLOW });
    await page.getByTestId('btn-race-offline-0').click();
    await expect(page.getByTestId('hud-gameplay')).toBeVisible();

    await page.keyboard.down('KeyW');
    await page.waitForTimeout(900);
    await page.keyboard.up('KeyW');

    const ghostState = await page.evaluate(() => window.__KATAMARI__!.getGhostState());
    expect(ghostState.activeGhostNickname).toBe('CosmicE2E');
    expect(ghostState.ghostDiameterCm).not.toBeNull();
    await expect(page.getByTestId('hud-ghost-pill')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase3-ghost-race-offline-desktop.png') });

    // Restore online state and capture 375x812 phone views of changed Phase 3 UI surfaces
    await context.setOffline(false);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    await waitForAppReady(page);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase3-splash-phone-375.png') });

    await page.getByTestId('btn-multiplayer').click();
    await expect(page.getByTestId('screen-multiplayer')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase3-multiplayer-phone-375.png') });

    await page.getByTestId('btn-mp-back').click();
    await page.getByTestId('btn-leaderboard').click();
    await expect(page.getByTestId('modal-leaderboard')).toBeVisible();
    await expect(page.getByTestId('lb-global-table')).toContainText('CosmicE2E', { timeout: 10_000 * CI_SLOW });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase3-leaderboard-phone-375.png') });
  });
});
