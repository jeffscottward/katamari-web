import { describe, expect, it } from 'vitest';
import { applyRadialDeadzone, computeTwinStickTank, KatamariControls } from '../src/index.js';
import type { GamepadLike } from '../src/index.js';

function makeGamepad(
  axes: [number, number, number, number],
  pressedIndices: number[] = [],
): GamepadLike {
  const buttons = Array.from({ length: 16 }, (_, i) => ({
    pressed: pressedIndices.includes(i),
    value: pressedIndices.includes(i) ? 1 : 0,
  }));
  return { connected: true, axes, buttons };
}

describe('@jeffscottward/katamari-controls', () => {
  it('applies radial dead-zone rescaling and suppresses stick drift', () => {
    expect(applyRadialDeadzone(0.08, -0.09)).toEqual({ x: 0, y: 0 });
    const full = applyRadialDeadzone(0, 1);
    expect(full.y).toBeCloseTo(1, 4);
    const mid = applyRadialDeadzone(0, 0.55);
    expect(mid.y).toBeGreaterThan(0.4);
    expect(mid.y).toBeLessThan(0.6);
  });

  it('computes classic twin-stick tank kinematics (roll, pivot turn, crab strafe)', () => {
    expect(computeTwinStickTank({ x: 0, y: 1 }, { x: 0, y: 1 })).toEqual({
      throttle: 1,
      turn: 0,
      strafe: 0,
    });
    expect(computeTwinStickTank({ x: 0, y: 1 }, { x: 0, y: -1 })).toEqual({
      throttle: 0,
      turn: 1,
      strafe: 0,
    });
    expect(computeTwinStickTank({ x: -1, y: 0 }, { x: -1, y: 0 })).toEqual({
      throttle: 0,
      turn: 0,
      strafe: -1,
    });
  });

  it('drives roll, turn, dash charge + release burst, and 180 flip via keyboard', () => {
    const controls = new KatamariControls();

    // Forward roll
    controls.setKey('KeyW', true);
    let frame = controls.poll(1 / 60);
    expect(frame.activeSource).toBe('keyboard');
    expect(frame.throttle).toBe(1);
    expect(frame.turn).toBe(0);

    // Twin-stick differential spin turn (W left stick up, ArrowDown right stick down)
    controls.setKey('ArrowDown', true);
    frame = controls.poll(1 / 60);
    expect(frame.throttle).toBe(0);
    expect(frame.turn).toBe(1);
    controls.setKey('ArrowDown', false);
    controls.setKey('KeyW', false);

    // Hold Shift to charge dash, then release to fire burst
    controls.setKey('ShiftLeft', true);
    for (let i = 0; i < 24; i++) {
      frame = controls.poll(1 / 60);
    }
    expect(frame.dashCharging).toBe(true);
    expect(frame.dashCharge).toBeGreaterThan(0.35);

    controls.setKey('ShiftLeft', false);
    frame = controls.poll(1 / 60);
    expect(frame.dashBurstTriggered).toBe(true);
    expect(frame.dashBurstStrength).toBeGreaterThan(0.35);

    // 180 flip edge-triggered on KeyQ
    controls.setKey('KeyQ', true);
    frame = controls.poll(1 / 60);
    expect(frame.flip180Triggered).toBe(true);
    // Holding Q does not re-trigger every frame
    frame = controls.poll(1 / 60);
    expect(frame.flip180Triggered).toBe(false);
    controls.setKey('KeyQ', false);
  });

  it('drives roll, turn, wiggle dash charge, and L3+R3 180 flip via Gamepad API without steady turns triggering dash', () => {
    let activePad: GamepadLike | null = makeGamepad([0, -1, 0, -1]); // Both sticks up (-1 raw Y = +1 forward)
    const controls = new KatamariControls({}, () => [activePad]);

    let frame = controls.poll(1 / 60);
    expect(frame.activeSource).toBe('gamepad');
    expect(frame.throttle).toBeCloseTo(1, 3);
    expect(frame.turn).toBeCloseTo(0, 3);

    // Steady tank turn (L up, R down) must turn WITHOUT charging dash
    activePad = makeGamepad([0, -1, 0, 1]);
    for (let i = 0; i < 15; i++) {
      frame = controls.poll(1 / 60);
    }
    expect(frame.turn).toBeCloseTo(1, 2);
    expect(frame.dashCharging).toBe(false);
    expect(frame.dashCharge).toBe(0);

    // Rapid alternating opposite sticks (>= 2 flips within 0.45s) charges spin dash!
    const wiggleSequence: Array<[number, number, number, number]> = [
      [0, -1, 0, 1],
      [0, 1, 0, -1],
      [0, -1, 0, 1],
      [0, 1, 0, -1],
    ];
    for (const axes of wiggleSequence) {
      activePad = makeGamepad(axes);
      for (let k = 0; k < 4; k++) {
        frame = controls.poll(1 / 60);
      }
    }
    expect(frame.dashCharging).toBe(true);
    expect(frame.dashCharge).toBeGreaterThan(0);

    // Classic L3 + R3 (buttons 10 & 11) triggers 180 flip
    activePad = makeGamepad([0, 0, 0, 0], [10, 11]);
    frame = controls.poll(1 / 60);
    expect(frame.flip180Triggered).toBe(true);
  });

  it('drives roll, turn, dash, and 180 flip via dual touch sticks', () => {
    const controls = new KatamariControls();
    controls.setTouchSticks({ x: 0, y: 1 }, { x: 0, y: 1 });
    let frame = controls.poll(1 / 60);
    expect(frame.activeSource).toBe('touch');
    expect(frame.throttle).toBeCloseTo(1, 3);

    // Tank turn right
    controls.setTouchSticks({ x: 0, y: 1 }, { x: 0, y: -1 });
    frame = controls.poll(1 / 60);
    expect(frame.turn).toBeCloseTo(1, 3);

    // Touch dash charge & release
    controls.setTouchDashHeld(true);
    for (let i = 0; i < 25; i++) {
      frame = controls.poll(1 / 60);
    }
    expect(frame.dashCharge).toBeGreaterThan(0.35);
    controls.setTouchDashHeld(false);
    frame = controls.poll(1 / 60);
    expect(frame.dashBurstTriggered).toBe(true);

    // Touch 180 flip
    controls.triggerTouchFlip();
    frame = controls.poll(1 / 60);
    expect(frame.flip180Triggered).toBe(true);
  });

  it('gates gameplay input while menus are open, latches held Gamepad A on resume, and polls UI actions', () => {
    let activePad: GamepadLike | null = makeGamepad([0, 0, 0.8, -0.5], [0, 9]);
    const controls = new KatamariControls({}, () => [activePad]);

    controls.setGameplayEnabled(false);
    expect(controls.isGameplayEnabled()).toBe(false);

    // Gameplay poll returns empty frame while menus are active
    const gatedFrame = controls.poll(1 / 60);
    expect(gatedFrame.dashCharging).toBe(false);
    expect(gatedFrame.activeSource).toBe('none');

    // UI action poll sees edge-triggered confirm (A), pause (Start), and continuous right-stick orbit
    const ui1 = controls.pollUiActions(1 / 60);
    expect(ui1.confirm).toBe(true);
    expect(ui1.pause).toBe(true);
    expect(ui1.orbitX).toBeGreaterThan(0.5);
    expect(ui1.orbitY).toBeGreaterThan(0.2);

    // Holding A + Start on next tick does NOT re-trigger edge events
    const ui2 = controls.pollUiActions(1 / 60);
    expect(ui2.confirm).toBe(false);
    expect(ui2.pause).toBe(false);

    // Re-enabling gameplay while A (btn 0) is still held must latch until released (no instant dash!)
    controls.setGameplayEnabled(true);
    const resumeHeld = controls.poll(1 / 60);
    expect(resumeHeld.dashCharging).toBe(false);

    // Release A, then press A again -> now dash charges normally
    activePad = makeGamepad([0, 0, 0, 0], []);
    controls.poll(1 / 60);
    activePad = makeGamepad([0, 0, 0, 0], [0]);
    const resumeFresh = controls.poll(1 / 60);
    expect(resumeFresh.dashCharging).toBe(true);

    // Keyboard flip latch: Space held during menu -> gameplay resume must NOT clear latch on frame 1 or fire on repeat
    controls.setGameplayEnabled(false);
    controls.setKey('Space', true);
    controls.setGameplayEnabled(true);
    // Frame 1 immediately after resume (before OS repeat): latch stays active, no flip
    expect(controls.poll(1 / 60).flip180Triggered).toBe(false);
    // Subsequent OS key-repeat while still physically held: still no flip
    controls.setKey('Space', true);
    expect(controls.poll(1 / 60).flip180Triggered).toBe(false);
    // Only after physical key release + fresh press does 180 flip fire
    controls.setKey('Space', false);
    controls.poll(1 / 60);
    controls.setKey('Space', true);
    expect(controls.poll(1 / 60).flip180Triggered).toBe(true);
  });
});
