import './style.css';
import { KatamariGame } from '@katamari/engine';
import type { KatamariSnapshot, SimulationEvent } from '@katamari/engine';
import { LIVING_ROOM_LEVEL, LIVING_ROOM_PACK } from '@katamari/level-living-room';
import { STARTER_PACK } from '@katamari/pack-starter';
import { bindDualTouchControls } from './touch-ui.js';

declare const __APP_VERSION__: string;

const GAUGE_CIRCUMFERENCE = 2 * Math.PI * 36;

interface KatamariWindowHandle {
  version: string;
  getSnapshot: () => KatamariSnapshot;
  reset: () => void;
  setTouchOverlayVisible: (visible: boolean) => void;
  stepManual: (dtSec: number) => KatamariSnapshot;
}

declare global {
  interface Window {
    __KATAMARI__?: KatamariWindowHandle;
  }
}

function mustEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required DOM element #${id}`);
  return el as T;
}

async function bootstrap(): Promise<void> {
  const viewport = mustEl<HTMLDivElement>('viewport');
  const diameterEl = mustEl<HTMLSpanElement>('hud-diameter');
  const gaugeArcEl = document.getElementById('gauge-arc') as SVGCircleElement | null;
  const levelNameEl = mustEl<HTMLDivElement>('hud-level-name');
  const goalPillEl = mustEl<HTMLSpanElement>('hud-goal-pill');
  const collectedCountEl = mustEl<HTMLElement>('hud-collected-count');
  const totalCountEl = mustEl<HTMLSpanElement>('hud-total-count');
  const pointsValEl = mustEl<HTMLElement>('hud-points-val');
  const dashFillEl = mustEl<HTMLDivElement>('hud-dash-fill');
  const dashStateEl = mustEl<HTMLSpanElement>('hud-dash-state');
  const inputPillEl = mustEl<HTMLSpanElement>('hud-input-pill');
  const toastEl = mustEl<HTMLDivElement>('hud-toast');
  const touchOverlayEl = mustEl<HTMLDivElement>('touch-overlay');
  const touchToggleBtn = mustEl<HTMLButtonElement>('btn-touch-toggle');
  const muteBtn = mustEl<HTMLButtonElement>('btn-mute');
  const resetBtn = mustEl<HTMLButtonElement>('btn-reset');
  const versionBadgeEl = mustEl<HTMLDivElement>('version-badge');

  const appVersion = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.1.0';
  versionBadgeEl.textContent = `v${appVersion}`;
  levelNameEl.textContent = LIVING_ROOM_LEVEL.name;
  goalPillEl.textContent = `Goal: ${LIVING_ROOM_LEVEL.targetDiameterCm} cm`;

  let toastTimer: number | null = null;
  const showToast = (text: string, variant: 'pickup' | 'knockoff' | 'goal' = 'pickup') => {
    toastEl.textContent = text;
    toastEl.className = `hud-toast visible ${variant === 'pickup' ? '' : variant}`;
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove('visible');
    }, 1800);
  };

  const setTouchOverlayVisible = (visible: boolean) => {
    touchOverlayEl.classList.toggle('visible', visible);
    touchToggleBtn.setAttribute('aria-pressed', String(visible));
  };

  const isTouchViewport =
    window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 900;
  setTouchOverlayVisible(isTouchViewport);

  const SOURCE_LABELS: Record<string, string> = {
    none: 'Keyboard',
    keyboard: 'Keyboard',
    gamepad: 'Gamepad',
    touch: 'Touch',
  };

  const updateHud = (snap: KatamariSnapshot, events: readonly SimulationEvent[]) => {
    diameterEl.textContent = snap.diameterCm.toFixed(1);
    collectedCountEl.textContent = String(snap.collectedCount);
    totalCountEl.textContent = String(snap.totalItems);
    pointsValEl.textContent = String(snap.points);
    inputPillEl.textContent = SOURCE_LABELS[snap.activeControlSource] ?? 'Keyboard';

    const progress = Math.max(
      0,
      Math.min(
        1,
        (snap.diameterCm - LIVING_ROOM_LEVEL.startDiameterCm) /
          Math.max(1, snap.targetDiameterCm - LIVING_ROOM_LEVEL.startDiameterCm),
      ),
    );
    if (gaugeArcEl) {
      gaugeArcEl.style.strokeDashoffset = (GAUGE_CIRCUMFERENCE * (1 - progress)).toFixed(2);
      gaugeArcEl.classList.toggle('goal-done', snap.goalReached);
    }
    goalPillEl.classList.toggle('goal-done', snap.goalReached);
    goalPillEl.textContent = snap.goalReached
      ? `Goal ${snap.targetDiameterCm} cm Clear!`
      : `Goal: ${snap.targetDiameterCm} cm`;

    const dashPct = snap.dashActive
      ? Math.min(100, (snap.dashTimeLeft / 1.4) * 100)
      : Math.min(100, snap.dashCharge * 100);
    dashFillEl.style.width = `${dashPct.toFixed(1)}%`;

    if (snap.dashActive) {
      dashStateEl.textContent = 'BOOST!';
      dashStateEl.className = 'dash-state-tag active';
    } else if (snap.dashCharge > 0.02) {
      dashStateEl.textContent = `${Math.round(snap.dashCharge * 100)}%`;
      dashStateEl.className = 'dash-state-tag charging';
    } else {
      dashStateEl.textContent = 'READY';
      dashStateEl.className = 'dash-state-tag';
    }

    for (const ev of events) {
      if (ev.type === 'goalReached') {
        showToast(`Goal reached! ${snap.targetDiameterCm} cm Katamari!`, 'goal');
      } else if (ev.type === 'knockoff') {
        showToast(`Hard hit! Knocked off ${ev.count ?? 1} item${(ev.count ?? 1) > 1 ? 's' : ''}`, 'knockoff');
      } else if (ev.type === 'pickup' && ev.objectName) {
        showToast(
          `+ ${ev.objectName} · ${(ev.sizeCm ?? 0).toFixed(1)} cm · +${ev.points ?? 0} pts`,
          'pickup',
        );
      }
    }
  };

  const game = new KatamariGame({
    container: viewport,
    packs: [STARTER_PACK, LIVING_ROOM_PACK],
    levelId: LIVING_ROOM_LEVEL.id,
    onStateChange: updateHud,
  });

  bindDualTouchControls(game.controls, {
    leftStick: mustEl('touch-stick-left'),
    leftKnob: mustEl('touch-knob-left'),
    rightStick: mustEl('touch-stick-right'),
    rightKnob: mustEl('touch-knob-right'),
    dashBtn: mustEl('touch-dash-btn'),
    flipBtn: mustEl('touch-flip-btn'),
  });

  touchToggleBtn.addEventListener('click', () => {
    const next = !touchOverlayEl.classList.contains('visible');
    setTouchOverlayVisible(next);
  });

  muteBtn.addEventListener('click', () => {
    const nextMuted = !game.sound.isMuted();
    game.sound.setMuted(nextMuted);
    muteBtn.textContent = nextMuted ? 'SFX Off' : 'SFX On';
    muteBtn.setAttribute('aria-pressed', String(nextMuted));
  });

  resetBtn.addEventListener('click', () => {
    game.reset();
    showToast('Level reset — roll again!', 'pickup');
  });

  await game.start();

  window.__KATAMARI__ = {
    version: appVersion,
    getSnapshot: () => game.getSnapshot(),
    reset: () => game.reset(),
    setTouchOverlayVisible,
    stepManual: (dtSec: number) => {
      const frame = game.controls.poll(dtSec);
      const events = game.simulation.update(dtSec, frame);
      const snap = game.simulation.getSnapshot();
      game.sceneRenderer.sync(snap, game.simulation.items, events, game.simulation.level, dtSec);
      updateHud(snap, events);
      return snap;
    },
  };
}

void bootstrap();
