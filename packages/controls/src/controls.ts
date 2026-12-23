import { applyRadialDeadzone, clamp, computeTwinStickTank } from './math.js';
import type {
  ControlFrame,
  ControlsConfig,
  GamepadLike,
  InputSource,
  Stick2D,
  UiActionFrame,
} from './types.js';
import { EMPTY_CONTROL_FRAME, EMPTY_UI_ACTION_FRAME } from './types.js';

interface DeviceReading {
  left: Stick2D;
  right: Stick2D;
  throttle: number;
  turn: number;
  strafe: number;
  dashHeld: boolean;
  flipPressed: boolean;
  active: boolean;
  /** True when the reading uses authentic twin-stick differential for wiggle-to-dash */
  supportsWiggle: boolean;
}

const PREVENT_DEFAULT_CODES: Record<string, true> = {
  ArrowUp: true,
  ArrowDown: true,
  ArrowLeft: true,
  ArrowRight: true,
  Space: true,
};

export class KatamariControls {
  private readonly innerDeadzone: number;
  private readonly outerDeadzone: number;
  private readonly dashChargeRate: number;
  private readonly dashDecayRate: number;
  private readonly dashReleaseThreshold: number;
  private readonly wiggleWindowSec: number;
  private readonly wiggleMinFlips: number;

  // Keyboard state
  private readonly pressedKeys = new Set<string>();
  private keyDownHandler: ((e: KeyboardEvent) => void) | null = null;
  private keyUpHandler: ((e: KeyboardEvent) => void) | null = null;
  private blurHandler: (() => void) | null = null;
  private boundTarget: Window | null = null;

  // Touch state
  private touchLeft: Stick2D = { x: 0, y: 0 };
  private touchRight: Stick2D = { x: 0, y: 0 };
  private touchDashHeld = false;
  private touchFlipQueued = false;

  // Gamepad provider
  private gamepadProvider: () => ReadonlyArray<GamepadLike | null>;

  // Gameplay gating & menu button latches
  private gameplayEnabled = true;
  private waitReleaseGamepadDash = false;
  private waitReleaseKeyboardFlip = false;

  // Edge detection & arbitration
  private lastSource: InputSource = 'none';
  private lastKeyboardFlipHeld = false;
  private keyboardFlipQueued = false;
  private lastGamepadFlipHeld = false;

  // UI/Menu Gamepad edge & repeat state
  private lastUiConfirm = false;
  private lastUiBack = false;
  private lastUiPause = false;
  private lastUiLaunchStar = false;
  private lastUiDir: 'none' | 'up' | 'down' | 'left' | 'right' = 'none';
  private uiRepeatTimer = 0;

  // Spin Charge Dash state
  private dashCharge = 0;
  private wasDashCharging = false;
  private lastWiggleSign = 0;
  private wiggleFlipTimestamps: number[] = [];
  private elapsedSec = 0;

  constructor(
    config: ControlsConfig = {},
    gamepadProvider?: () => ReadonlyArray<GamepadLike | null>,
  ) {
    this.innerDeadzone = config.innerDeadzone ?? 0.15;
    this.outerDeadzone = config.outerDeadzone ?? 0.95;
    this.dashChargeRate = config.dashChargeRate ?? 1.25;
    this.dashDecayRate = config.dashDecayRate ?? 1.8;
    this.dashReleaseThreshold = config.dashReleaseThreshold ?? 0.32;
    this.wiggleWindowSec = config.wiggleWindowSec ?? 0.45;
    this.wiggleMinFlips = config.wiggleMinFlips ?? 2;

    this.gamepadProvider =
      gamepadProvider ??
      (() => {
        if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
          return Array.from(navigator.getGamepads());
        }
        return [];
      });
  }

  /** Attach keyboard listeners to a browser window. */
  attachWindow(win: Window): void {
    this.detachWindow();
    this.boundTarget = win;
    this.keyDownHandler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inFormControl =
        target !== null &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (this.gameplayEnabled && !inFormControl) {
        if (PREVENT_DEFAULT_CODES[e.code]) {
          e.preventDefault();
        }
        if (!e.repeat && (e.code === 'KeyQ' || e.code === 'Space' || e.code === 'KeyF')) {
          this.keyboardFlipQueued = true;
        }
      }
      this.pressedKeys.add(e.code);
    };
    this.keyUpHandler = (e: KeyboardEvent) => {
      this.pressedKeys.delete(e.code);
    };
    this.blurHandler = () => {
      this.pressedKeys.clear();
    };
    win.addEventListener('keydown', this.keyDownHandler, { passive: false });
    win.addEventListener('keyup', this.keyUpHandler);
    win.addEventListener('blur', this.blurHandler);
  }

  detachWindow(): void {
    if (!this.boundTarget) return;
    if (this.keyDownHandler) this.boundTarget.removeEventListener('keydown', this.keyDownHandler);
    if (this.keyUpHandler) this.boundTarget.removeEventListener('keyup', this.keyUpHandler);
    if (this.blurHandler) this.boundTarget.removeEventListener('blur', this.blurHandler);
    this.boundTarget = null;
    this.pressedKeys.clear();
  }

  /** Programmatic key injection for headless tests. */
  setKey(code: string, down: boolean): void {
    if (down) {
      if (!this.pressedKeys.has(code) && (code === 'KeyQ' || code === 'Space' || code === 'KeyF')) {
        this.keyboardFlipQueued = true;
      }
      this.pressedKeys.add(code);
    } else {
      this.pressedKeys.delete(code);
    }
  }

  /** Touch virtual sticks in [-1, 1], +y = forward. */
  setTouchSticks(left: Stick2D, right: Stick2D): void {
    this.touchLeft = applyRadialDeadzone(left.x, left.y, this.innerDeadzone, this.outerDeadzone);
    this.touchRight = applyRadialDeadzone(right.x, right.y, this.innerDeadzone, this.outerDeadzone);
  }

  setTouchLeftStick(stick: Stick2D): void {
    this.touchLeft = applyRadialDeadzone(stick.x, stick.y, this.innerDeadzone, this.outerDeadzone);
  }

  setTouchRightStick(stick: Stick2D): void {
    this.touchRight = applyRadialDeadzone(stick.x, stick.y, this.innerDeadzone, this.outerDeadzone);
  }

  setTouchDashHeld(held: boolean): void {
    this.touchDashHeld = held;
  }

  triggerTouchFlip(): void {
    this.touchFlipQueued = true;
  }

  setGamepadProvider(provider: () => ReadonlyArray<GamepadLike | null>): void {
    this.gamepadProvider = provider;
  }

  /**
   * Enable or disable gameplay input capture.
   * When false (menus/pause/results), Arrow/Space preventDefault is suppressed and poll() returns empty frames.
   * Re-enabling latches currently held confirm/flip keys until released so menu presses never bleed into gameplay.
   */
  setGameplayEnabled(enabled: boolean): void {
    if (this.gameplayEnabled === enabled) return;
    const heldFlipKeys = ['Space', 'KeyQ', 'KeyF'].filter((code) => this.pressedKeys.has(code));
    this.gameplayEnabled = enabled;
    this.reset();
    if (enabled) {
      const pad = this.getActiveGamepad();
      if (pad && Boolean(pad.buttons[0]?.pressed)) {
        this.waitReleaseGamepadDash = true;
      }
      if (heldFlipKeys.length > 0) {
        for (const code of heldFlipKeys) {
          this.pressedKeys.add(code);
        }
        this.waitReleaseKeyboardFlip = true;
      }
    }
  }

  isGameplayEnabled(): boolean {
    return this.gameplayEnabled;
  }

  private getActiveGamepad(): GamepadLike | null {
    const pads = this.gamepadProvider();
    for (const candidate of pads) {
      if (candidate && candidate.connected) {
        return candidate;
      }
    }
    return null;
  }

  reset(): void {
    this.pressedKeys.clear();
    this.touchLeft = { x: 0, y: 0 };
    this.touchRight = { x: 0, y: 0 };
    this.touchDashHeld = false;
    this.touchFlipQueued = false;
    this.dashCharge = 0;
    this.wasDashCharging = false;
    this.lastWiggleSign = 0;
    this.wiggleFlipTimestamps = [];
    this.lastKeyboardFlipHeld = false;
    this.keyboardFlipQueued = false;
    this.lastGamepadFlipHeld = false;
    this.lastSource = 'none';
  }

  private readKeyboard(): DeviceReading {
    const k = this.pressedKeys;
    const w = k.has('KeyW');
    const s = k.has('KeyS');
    const a = k.has('KeyA');
    const d = k.has('KeyD');
    const up = k.has('ArrowUp') || k.has('KeyI');
    const down = k.has('ArrowDown') || k.has('KeyK');
    const leftArr = k.has('ArrowLeft') || k.has('KeyJ');
    const rightArr = k.has('ArrowRight') || k.has('KeyL');

    const leftClusterActive = w || s || a || d;
    const rightClusterActive = up || down || leftArr || rightArr;
    const dashHeld = k.has('ShiftLeft') || k.has('ShiftRight');
    const rawFlipHeld = k.has('KeyQ') || k.has('Space') || k.has('KeyF');
    if (this.waitReleaseKeyboardFlip) {
      if (!rawFlipHeld) {
        this.waitReleaseKeyboardFlip = false;
      }
    }
    const flipHeld = this.waitReleaseKeyboardFlip ? false : rawFlipHeld;
    const flipPressed = !this.waitReleaseKeyboardFlip && (this.keyboardFlipQueued || (flipHeld && !this.lastKeyboardFlipHeld));
    this.keyboardFlipQueued = false;
    this.lastKeyboardFlipHeld = flipHeld;

    let left: Stick2D = { x: 0, y: 0 };
    let right: Stick2D = { x: 0, y: 0 };
    let throttle = 0;
    let turn = 0;
    let strafe = 0;
    let supportsWiggle = false;

    if (leftClusterActive && rightClusterActive) {
      // Authentic twin-stick tank keyboard mode (WASD = left stick, Arrows/IJKL = right stick)
      left = { x: (d ? 1 : 0) - (a ? 1 : 0), y: (w ? 1 : 0) - (s ? 1 : 0) };
      right = { x: (rightArr ? 1 : 0) - (leftArr ? 1 : 0), y: (up ? 1 : 0) - (down ? 1 : 0) };
      const tank = computeTwinStickTank(left, right);
      throttle = tank.throttle;
      turn = tank.turn;
      strafe = tank.strafe;
      supportsWiggle = true;
    } else if (leftClusterActive || rightClusterActive) {
      // Intuitive single-hand arcade mode (WASD OR Arrows alone)
      const fwd = (w || up ? 1 : 0) - (s || down ? 1 : 0);
      const steer = (d || rightArr ? 1 : 0) - (a || leftArr ? 1 : 0);
      throttle = fwd;
      turn = steer;
      strafe = 0;
      left = { x: 0, y: clamp(fwd + steer * 0.7, -1, 1) };
      right = { x: 0, y: clamp(fwd - steer * 0.7, -1, 1) };
    }

    const active = leftClusterActive || rightClusterActive || dashHeld || flipHeld || flipPressed;
    return { left, right, throttle, turn, strafe, dashHeld, flipPressed, active, supportsWiggle };
  }

  private readGamepad(): DeviceReading {
    const pad = this.getActiveGamepad();
    if (!pad) {
      this.lastGamepadFlipHeld = false;
      return {
        left: { x: 0, y: 0 },
        right: { x: 0, y: 0 },
        throttle: 0,
        turn: 0,
        strafe: 0,
        dashHeld: false,
        flipPressed: false,
        active: false,
        supportsWiggle: true,
      };
    }

    const ax0 = pad.axes[0] ?? 0;
    const ax1 = -(pad.axes[1] ?? 0); // Invert Y so pushing stick up = +1 forward
    const ax2 = pad.axes[2] ?? 0;
    const ax3 = -(pad.axes[3] ?? 0);

    const left = applyRadialDeadzone(ax0, ax1, this.innerDeadzone, this.outerDeadzone);
    const right = applyRadialDeadzone(ax2, ax3, this.innerDeadzone, this.outerDeadzone);
    const tank = computeTwinStickTank(left, right);

    const btn = (idx: number): boolean => Boolean(pad.buttons[idx]?.pressed);
    const btnVal = (idx: number): number => pad.buttons[idx]?.value ?? (btn(idx) ? 1 : 0);

    // Latch A/Cross (0) release after menu -> gameplay transition
    if (this.waitReleaseGamepadDash && !btn(0)) {
      this.waitReleaseGamepadDash = false;
    }
    const aDash = this.waitReleaseGamepadDash ? false : btn(0);
    // Dash hold: RT (7), LT (6), or A/Cross (0)
    const dashHeld = btnVal(7) > 0.35 || btnVal(6) > 0.35 || aDash;
    // 180 flip: classic Katamari L3+R3 (10+11) OR Y/Triangle (3)
    const flipHeld = (btn(10) && btn(11)) || btn(3);
    const flipPressed = flipHeld && !this.lastGamepadFlipHeld;
    this.lastGamepadFlipHeld = flipHeld;

    const active =
      Math.hypot(left.x, left.y) > 0 ||
      Math.hypot(right.x, right.y) > 0 ||
      dashHeld ||
      flipHeld;

    return {
      left,
      right,
      throttle: tank.throttle,
      turn: tank.turn,
      strafe: tank.strafe,
      dashHeld,
      flipPressed,
      active,
      supportsWiggle: true,
    };
  }

  private readTouch(): DeviceReading {
    const tank = computeTwinStickTank(this.touchLeft, this.touchRight);
    const flipPressed = this.touchFlipQueued;
    this.touchFlipQueued = false;

    const active =
      Math.hypot(this.touchLeft.x, this.touchLeft.y) > 0 ||
      Math.hypot(this.touchRight.x, this.touchRight.y) > 0 ||
      this.touchDashHeld ||
      flipPressed;

    return {
      left: { ...this.touchLeft },
      right: { ...this.touchRight },
      throttle: tank.throttle,
      turn: tank.turn,
      strafe: tank.strafe,
      dashHeld: this.touchDashHeld,
      flipPressed,
      active,
      supportsWiggle: true,
    };
  }

  /**
   * Poll edge-triggered menu/pause actions and 3D automap orbit from Gamepad.
   * Safe to call on every RAF tick across all screens without disturbing gameplay input.
   */
  pollUiActions(dtSec: number): UiActionFrame {
    const dt = clamp(dtSec, 0, 0.05);
    const pad = this.getActiveGamepad();
    if (!pad) {
      this.lastUiConfirm = false;
      this.lastUiBack = false;
      this.lastUiPause = false;
      this.lastUiLaunchStar = false;
      this.lastUiDir = 'none';
      this.uiRepeatTimer = 0;
      return EMPTY_UI_ACTION_FRAME;
    }

    const btn = (idx: number): boolean => Boolean(pad.buttons[idx]?.pressed);
    const btnVal = (idx: number): number => pad.buttons[idx]?.value ?? (btn(idx) ? 1 : 0);

    const confirmNow = btn(0);
    const backNow = btn(1);
    const launchNow = btn(2);
    const pauseNow = btn(9);

    const confirm = confirmNow && !this.lastUiConfirm;
    const back = backNow && !this.lastUiBack;
    const launchStar = launchNow && !this.lastUiLaunchStar;
    const pause = pauseNow && !this.lastUiPause;

    this.lastUiConfirm = confirmNow;
    this.lastUiBack = backNow;
    this.lastUiLaunchStar = launchNow;
    this.lastUiPause = pauseNow;

    const ax0 = pad.axes[0] ?? 0;
    const ax1 = -(pad.axes[1] ?? 0);
    const left = applyRadialDeadzone(ax0, ax1, 0.32, this.outerDeadzone);
    const ax2 = pad.axes[2] ?? 0;
    const ax3 = -(pad.axes[3] ?? 0);
    const right = applyRadialDeadzone(ax2, ax3, this.innerDeadzone, this.outerDeadzone);

    let dir: 'none' | 'up' | 'down' | 'left' | 'right' = 'none';
    if (btn(12) || left.y > 0.5) dir = 'up';
    else if (btn(13) || left.y < -0.5) dir = 'down';
    else if (btn(14) || left.x < -0.5) dir = 'left';
    else if (btn(15) || left.x > 0.5) dir = 'right';

    let firedDir: 'none' | 'up' | 'down' | 'left' | 'right' = 'none';
    if (dir === 'none') {
      this.lastUiDir = 'none';
      this.uiRepeatTimer = 0;
    } else if (dir !== this.lastUiDir) {
      this.lastUiDir = dir;
      this.uiRepeatTimer = 0.32;
      firedDir = dir;
    } else {
      this.uiRepeatTimer -= dt;
      if (this.uiRepeatTimer <= 0) {
        this.uiRepeatTimer = 0.14;
        firedDir = dir;
      }
    }

    const zoomIn = btn(5) || btnVal(7) > 0.35 ? 1 : 0;
    const zoomOut = btn(4) || btnVal(6) > 0.35 ? 1 : 0;
    const zoomDelta = zoomIn - zoomOut;
    const anyActive =
      confirm ||
      back ||
      pause ||
      launchStar ||
      firedDir !== 'none' ||
      Math.hypot(right.x, right.y) > 0 ||
      zoomDelta !== 0;

    return {
      up: firedDir === 'up',
      down: firedDir === 'down',
      left: firedDir === 'left',
      right: firedDir === 'right',
      confirm,
      back,
      pause,
      launchStar,
      orbitX: right.x,
      orbitY: right.y,
      zoomDelta,
      activeSource: anyActive ? 'gamepad' : 'none',
    };
  }

  /**
   * Poll all input platforms and produce a unified ControlFrame for fixed-step simulation.
   */
  poll(dtSec: number): ControlFrame {
    const dt = clamp(dtSec, 0, 0.05);
    this.elapsedSec += dt;

    if (!this.gameplayEnabled) {
      return EMPTY_CONTROL_FRAME;
    }

    const kb = this.readKeyboard();
    const gp = this.readGamepad();
    const tc = this.readTouch();

    // Last-active-device arbitration (touch > gamepad > keyboard when simultaneously active on first touch)
    let chosen: DeviceReading = kb;
    let source: InputSource = 'none';

    const activeSources: Array<{ source: InputSource; reading: DeviceReading }> = [];
    if (tc.active) activeSources.push({ source: 'touch', reading: tc });
    if (gp.active) activeSources.push({ source: 'gamepad', reading: gp });
    if (kb.active) activeSources.push({ source: 'keyboard', reading: kb });

    if (activeSources.length === 1 && activeSources[0]) {
      source = activeSources[0].source;
      chosen = activeSources[0].reading;
      this.lastSource = source;
    } else if (activeSources.length > 1) {
      // Prefer whichever newly changed or keep lastSource if still active
      const stillCurrent = activeSources.find((s) => s.source === this.lastSource);
      const selected = stillCurrent ?? activeSources[0]!;
      source = selected.source;
      // Never drop a one-shot 180 flip pressed on another simultaneously active input device
      const anyFlipPressed = activeSources.some((s) => s.reading.flipPressed);
      chosen = anyFlipPressed
        ? { ...selected.reading, flipPressed: true }
        : selected.reading;
      this.lastSource = source;
    } else {
      source = this.lastSource;
      chosen = {
        left: { x: 0, y: 0 },
        right: { x: 0, y: 0 },
        throttle: 0,
        turn: 0,
        strafe: 0,
        dashHeld: false,
        flipPressed: false,
        active: false,
        supportsWiggle: false,
      };
    }

    // Detect alternating stick wiggle for authentic Katamari spin-charge dash
    let wiggleCharging = false;
    if (chosen.supportsWiggle) {
      const opposite = chosen.left.y * chosen.right.y < -0.25;
      if (opposite) {
        const sign = chosen.left.y > chosen.right.y ? 1 : -1;
        if (this.lastWiggleSign !== 0 && sign !== this.lastWiggleSign) {
          this.wiggleFlipTimestamps.push(this.elapsedSec);
        }
        this.lastWiggleSign = sign;
      }
      // Prune stale flips outside window
      this.wiggleFlipTimestamps = this.wiggleFlipTimestamps.filter(
        (t) => this.elapsedSec - t <= this.wiggleWindowSec,
      );
      if (this.wiggleFlipTimestamps.length >= this.wiggleMinFlips) {
        wiggleCharging = true;
      }
    } else {
      this.wiggleFlipTimestamps = [];
      this.lastWiggleSign = 0;
    }

    const dashCharging = chosen.dashHeld || wiggleCharging;
    let dashBurstTriggered = false;
    let dashBurstStrength = 0;

    if (dashCharging) {
      this.dashCharge = clamp(this.dashCharge + this.dashChargeRate * dt, 0, 1);
      if (this.dashCharge >= 1) {
        dashBurstTriggered = true;
        dashBurstStrength = 1;
        this.dashCharge = 0;
        this.wiggleFlipTimestamps = [];
      }
    } else {
      if (this.wasDashCharging && this.dashCharge >= this.dashReleaseThreshold) {
        dashBurstTriggered = true;
        dashBurstStrength = this.dashCharge;
        this.dashCharge = 0;
      } else {
        this.dashCharge = Math.max(0, this.dashCharge - this.dashDecayRate * dt);
      }
    }
    this.wasDashCharging = dashCharging && !dashBurstTriggered;

    // Damp yaw turn while wiggle-charging so alternating sticks spin-charge instead of jittering
    const finalTurn = wiggleCharging ? chosen.turn * 0.25 : chosen.turn;

    return {
      leftStick: chosen.left,
      rightStick: chosen.right,
      throttle: chosen.throttle,
      turn: finalTurn,
      strafe: chosen.strafe,
      dashCharging,
      dashCharge: this.dashCharge,
      dashBurstTriggered,
      dashBurstStrength,
      flip180Triggered: chosen.flipPressed,
      activeSource: source,
    };
  }
}
