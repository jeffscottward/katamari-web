import type { KatamariControls, Stick2D } from '@jeffscottward/katamari-controls';

interface TouchStickBinding {
  el: HTMLElement;
  knob: HTMLElement;
  onChange: (stick: Stick2D) => void;
}

/**
 * Multi-touch pointerId-tracked dual virtual sticks + DASH & 180 buttons.
 * Uses Pointer Events with touch-action: none so both thumbs & buttons work
 * simultaneously on phones, tablets, and automated Playwright touch tests.
 */
export function bindDualTouchControls(
  controls: KatamariControls,
  elements: {
    leftStick: HTMLElement;
    leftKnob: HTMLElement;
    rightStick: HTMLElement;
    rightKnob: HTMLElement;
    dashBtn: HTMLElement;
    flipBtn: HTMLElement;
  },
): () => void {
  const cleanups: Array<() => void> = [];

  const bindStick = ({ el, knob, onChange }: TouchStickBinding) => {
    let activePointerId: number | null = null;

    const updateFromClient = (clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const maxR = Math.max(rect.width * 0.36, 16);
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      const clampedDist = Math.min(dist, maxR);
      const nx = dist > 1e-4 ? (dx / dist) * (clampedDist / maxR) : 0;
      const ny = dist > 1e-4 ? -(dy / dist) * (clampedDist / maxR) : 0; // +y = forward (up)
      knob.style.transform = `translate(${(nx * maxR).toFixed(1)}px, ${(-ny * maxR).toFixed(1)}px)`;
      onChange({ x: nx, y: ny });
    };

    const resetStick = () => {
      activePointerId = null;
      knob.style.transform = 'translate(0px, 0px)';
      onChange({ x: 0, y: 0 });
    };

    const onDown = (e: PointerEvent) => {
      if (activePointerId !== null) return;
      e.preventDefault();
      activePointerId = e.pointerId;
      if (typeof el.setPointerCapture === 'function') {
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic events in tests may not have an active capture pointer
        }
      }
      updateFromClient(e.clientX, e.clientY);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== activePointerId) return;
      e.preventDefault();
      updateFromClient(e.clientX, e.clientY);
    };

    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== activePointerId) return;
      e.preventDefault();
      resetStick();
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('lostpointercapture', onUp);

    cleanups.push(() => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('lostpointercapture', onUp);
    });
  };

  bindStick({
    el: elements.leftStick,
    knob: elements.leftKnob,
    onChange: (stick) => controls.setTouchLeftStick(stick),
  });

  bindStick({
    el: elements.rightStick,
    knob: elements.rightKnob,
    onChange: (stick) => controls.setTouchRightStick(stick),
  });

  // Dash hold button
  let dashPointerId: number | null = null;
  const onDashDown = (e: PointerEvent) => {
    if (dashPointerId !== null) return;
    e.preventDefault();
    dashPointerId = e.pointerId;
    if (typeof elements.dashBtn.setPointerCapture === 'function') {
      try {
        elements.dashBtn.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic events in tests may not have an active capture pointer
      }
    }
    elements.dashBtn.classList.add('pressed');
    controls.setTouchDashHeld(true);
  };
  const onDashUp = (e: PointerEvent) => {
    if (dashPointerId !== null && e.pointerId !== dashPointerId) return;
    dashPointerId = null;
    elements.dashBtn.classList.remove('pressed');
    controls.setTouchDashHeld(false);
  };

  elements.dashBtn.addEventListener('pointerdown', onDashDown);
  elements.dashBtn.addEventListener('pointerup', onDashUp);
  elements.dashBtn.addEventListener('pointercancel', onDashUp);
  elements.dashBtn.addEventListener('lostpointercapture', onDashUp);

  cleanups.push(() => {
    elements.dashBtn.removeEventListener('pointerdown', onDashDown);
    elements.dashBtn.removeEventListener('pointerup', onDashUp);
    elements.dashBtn.removeEventListener('pointercancel', onDashUp);
    elements.dashBtn.removeEventListener('lostpointercapture', onDashUp);
  });

  // 180 Flip trigger button
  const onFlipDown = (e: PointerEvent) => {
    e.preventDefault();
    controls.triggerTouchFlip();
  };
  elements.flipBtn.addEventListener('pointerdown', onFlipDown);
  cleanups.push(() => {
    elements.flipBtn.removeEventListener('pointerdown', onFlipDown);
  });

  return () => {
    for (const fn of cleanups) fn();
  };
}
