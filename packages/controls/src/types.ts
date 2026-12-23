export type InputSource = 'none' | 'keyboard' | 'gamepad' | 'touch';

export interface Stick2D {
  x: number;
  y: number;
}

export interface ControlFrame {
  /** Left virtual/physical stick in [-1, 1], +y = forward */
  leftStick: Stick2D;
  /** Right virtual/physical stick in [-1, 1], +y = forward */
  rightStick: Stick2D;
  /** Forward/back drive in [-1, 1] */
  throttle: number;
  /** Yaw turn rate in [-1, 1] (+1 = right/clockwise, -1 = left/CCW) */
  turn: number;
  /** Lateral crab-strafe in [-1, 1] (+1 = right) */
  strafe: number;
  /** True while actively charging spin dash */
  dashCharging: boolean;
  /** Spin dash charge level [0, 1] */
  dashCharge: number;
  /** Edge-triggered true on the tick a dash burst fires */
  dashBurstTriggered: boolean;
  /** Strength of the dash burst [0, 1] when dashBurstTriggered is true */
  dashBurstStrength: number;
  /** Edge-triggered true on the tick a 180-degree hop-over-ball flip fires */
  flip180Triggered: boolean;
  /** Which platform device produced this frame */
  activeSource: InputSource;
}

export interface GamepadLike {
  connected: boolean;
  axes: readonly number[];
  buttons: ReadonlyArray<{ pressed: boolean; value?: number }>;
}

export interface ControlsConfig {
  innerDeadzone?: number;
  outerDeadzone?: number;
  dashChargeRate?: number;
  dashDecayRate?: number;
  dashReleaseThreshold?: number;
  wiggleWindowSec?: number;
  wiggleMinFlips?: number;
}

export interface UiActionFrame {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  confirm: boolean;
  back: boolean;
  pause: boolean;
  launchStar: boolean;
  /** Continuous right-stick azimuth/elevation orbit for 3D pause automap */
  orbitX: number;
  orbitY: number;
  /** Continuous bumper/trigger zoom delta (-1..1) for 3D pause automap */
  zoomDelta: number;
  activeSource: InputSource;
}

export const EMPTY_CONTROL_FRAME: ControlFrame = {
  leftStick: { x: 0, y: 0 },
  rightStick: { x: 0, y: 0 },
  throttle: 0,
  turn: 0,
  strafe: 0,
  dashCharging: false,
  dashCharge: 0,
  dashBurstTriggered: false,
  dashBurstStrength: 0,
  flip180Triggered: false,
  activeSource: 'none',
};

export const EMPTY_UI_ACTION_FRAME: UiActionFrame = {
  up: false,
  down: false,
  left: false,
  right: false,
  confirm: false,
  back: false,
  pause: false,
  launchStar: false,
  orbitX: 0,
  orbitY: 0,
  zoomDelta: 0,
  activeSource: 'none',
};
