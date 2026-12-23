import './style.css';
import type { UiActionFrame } from '@katamari/controls';
import { KatamariGame } from '@katamari/engine';
import type {
  AutomapViewState,
  ExplorationStats,
  KatamariSnapshot,
  MissionGrade,
  MissionResultSummary,
  SimulationEvent,
} from '@katamari/engine';
import { LIVING_ROOM_LEVEL, LIVING_ROOM_PACK } from '@katamari/level-living-room';
import { STARTER_PACK } from '@katamari/pack-starter';
import { STORY_LEVELS, STORY_PACK } from '@katamari/pack-story';
import type { KatamariLevelDef } from '@katamari/schema';
import { CircularMinimap } from './minimap.js';
import { bindDualTouchControls } from './touch-ui.js';
import { VfxOverlay } from './vfx-overlay.js';

declare const __APP_VERSION__: string;

export type ScreenId = 'splash' | 'select' | 'playing' | 'paused' | 'results';
type ModalId = 'none' | 'options' | 'credits' | 'multiplayer';

interface StoryProgressStore {
  bestGradeByLevel: Record<string, MissionGrade>;
  bestDiameterByLevel: Record<string, number>;
  discoveredEasterEggs: string[];
}

interface KatamariWindowHandle {
  version: string;
  getScreen: () => ScreenId;
  getSnapshot: () => KatamariSnapshot;
  getExplorationStats: () => ExplorationStats;
  getAutomapState: () => AutomapViewState;
  getAudioLog: () => readonly string[];
  getResultsSummary: () => MissionResultSummary;
  startMission: (levelId?: string, characterId?: string) => Promise<KatamariSnapshot>;
  selectCharacter: (characterId: string) => Promise<void>;
  togglePause: () => void;
  orbitAutomap: (dAz: number, dEl: number, dZoom?: number) => void;
  finishMissionNow: (force?: boolean) => MissionResultSummary | null;
  reset: () => void;
  setTouchOverlayVisible: (visible: boolean) => void;
  stepManual: (dtSec: number) => KatamariSnapshot;
}

declare global {
  interface Window {
    __KATAMARI__?: KatamariWindowHandle;
  }
}

const GAUGE_CIRCUMFERENCE = 2 * Math.PI * 36;
const PROGRESS_STORAGE_KEY = 'katamari:story:v1';
const GRADE_RANK: Record<MissionGrade, number> = {
  TRY_AGAIN: 0,
  C: 1,
  B: 2,
  A: 3,
  S: 4,
};

function mustEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required DOM element #${id}`);
  return el as T;
}

function formatClock(sec: number): string {
  const clamped = Math.max(0, Math.ceil(sec));
  const mins = Math.floor(clamped / 60);
  const rem = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadStoryProgress(): StoryProgressStore {
  const empty: StoryProgressStore = {
    bestGradeByLevel: {},
    bestDiameterByLevel: {},
    discoveredEasterEggs: [],
  };
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<StoryProgressStore>;
    return {
      bestGradeByLevel: parsed.bestGradeByLevel ?? {},
      bestDiameterByLevel: parsed.bestDiameterByLevel ?? {},
      discoveredEasterEggs: Array.isArray(parsed.discoveredEasterEggs)
        ? parsed.discoveredEasterEggs
        : [],
    };
  } catch {
    return empty;
  }
}

function saveStoryProgress(store: StoryProgressStore): void {
  try {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore restricted storage errors
  }
}

async function bootstrap(): Promise<void> {
  const appEl = mustEl<HTMLDivElement>('app');
  const viewport = mustEl<HTMLDivElement>('viewport');
  const versionBadgeEl = mustEl<HTMLDivElement>('version-badge');

  // Screens & Modals
  const screenSplash = mustEl<HTMLElement>('screen-splash');
  const screenSelect = mustEl<HTMLElement>('screen-select');
  const hudGameplay = mustEl<HTMLDivElement>('hud-gameplay');
  const screenPause = mustEl<HTMLElement>('screen-pause');
  const screenResults = mustEl<HTMLElement>('screen-results');
  const modalOptions = mustEl<HTMLElement>('modal-options');
  const modalCredits = mustEl<HTMLElement>('modal-credits');
  const modalMultiplayer = mustEl<HTMLElement>('modal-multiplayer');

  // Gameplay HUD elements
  const diameterEl = mustEl<HTMLSpanElement>('hud-diameter');
  const gaugeArcEl = document.getElementById('gauge-arc') as SVGCircleElement | null;
  const levelNameEl = mustEl<HTMLDivElement>('hud-level-name');
  const goalPillEl = mustEl<HTMLSpanElement>('hud-goal-pill');
  const collectedCountEl = mustEl<HTMLElement>('hud-collected-count');
  const totalCountEl = mustEl<HTMLSpanElement>('hud-total-count');
  const pointsValEl = mustEl<HTMLElement>('hud-points-val');
  const timerWrapEl = mustEl<HTMLDivElement>('hud-timer-wrap');
  const timerValEl = mustEl<HTMLSpanElement>('hud-timer');
  const dashFillEl = mustEl<HTMLDivElement>('hud-dash-fill');
  const dashStateEl = mustEl<HTMLSpanElement>('hud-dash-state');
  const inputPillEl = mustEl<HTMLSpanElement>('hud-input-pill');
  const powerUpsEl = mustEl<HTMLDivElement>('hud-powerups');
  const launchStarBtn = mustEl<HTMLButtonElement>('btn-launch-star');
  const toastEl = mustEl<HTMLDivElement>('hud-toast');
  const minimapWrap = mustEl<HTMLButtonElement>('minimap-wrap');
  const minimapCanvas = mustEl<HTMLCanvasElement>('minimap-canvas');
  const minimapBadgeEl = mustEl<HTMLSpanElement>('minimap-explored-badge');
  const touchOverlayEl = mustEl<HTMLDivElement>('touch-overlay');
  const touchToggleBtn = mustEl<HTMLButtonElement>('btn-touch-toggle');
  const muteBtn = mustEl<HTMLButtonElement>('btn-mute');
  const pauseBtn = mustEl<HTMLButtonElement>('btn-pause');
  const resetBtn = mustEl<HTMLButtonElement>('btn-reset');

  // Select / Briefing elements
  const missionListEl = mustEl<HTMLDivElement>('mission-list');
  const characterListEl = mustEl<HTMLDivElement>('character-list');
  const briefingTitleEl = mustEl<HTMLDivElement>('briefing-title');
  const briefingLinesEl = mustEl<HTMLDivElement>('briefing-lines');
  const briefingMetaEl = mustEl<HTMLDivElement>('briefing-meta');

  // Pause Automap elements
  const pauseAutomapSurface = mustEl<HTMLDivElement>('pause-automap-surface');
  const pauseExploredPctEl = mustEl<HTMLSpanElement>('pause-explored-pct');

  // Results elements
  const resultsGradeEl = mustEl<HTMLDivElement>('results-grade');
  const resultsKickerEl = mustEl<HTMLParagraphElement>('results-kicker');
  const resultsLevelNameEl = mustEl<HTMLHeadingElement>('results-level-name');
  const resultsNovaLineEl = mustEl<HTMLParagraphElement>('results-nova-line');
  const resultsStatsGridEl = mustEl<HTMLDivElement>('results-stats-grid');
  const resultsTopItemsEl = mustEl<HTMLUListElement>('results-top-items');
  const resultsEasterEggsEl = mustEl<HTMLUListElement>('results-easter-eggs');
  const nextMissionBtn = mustEl<HTMLButtonElement>('btn-next-mission');

  // Options / Music elements
  const optMuteBtn = mustEl<HTMLButtonElement>('opt-mute-btn');
  const optSfxSlider = mustEl<HTMLInputElement>('opt-sfx-slider');
  const optSfxVal = mustEl<HTMLElement>('opt-sfx-val');
  const optMusicSlider = mustEl<HTMLInputElement>('opt-music-slider');
  const optMusicVal = mustEl<HTMLElement>('opt-music-val');
  const trackSelectEl = mustEl<HTMLSelectElement>('opt-track-select');
  const musicPlayBtn = mustEl<HTMLButtonElement>('btn-music-play');
  const localMusicInput = mustEl<HTMLInputElement>('input-local-music');
  const optMinimapRotateBtn = mustEl<HTMLButtonElement>('opt-minimap-rotate');
  const optTouchToggleBtn = mustEl<HTMLButtonElement>('opt-touch-toggle');
  const creditsContentEl = mustEl<HTMLDivElement>('credits-content');

  const appVersion = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.2.0';
  versionBadgeEl.textContent = `v${appVersion}`;

  const minimap = new CircularMinimap(minimapCanvas);
  const vfx = new VfxOverlay(
    mustEl('vfx-pop-layer'),
    mustEl('vfx-speed-lines'),
    mustEl('vfx-confetti-layer'),
  );

  // Ordered roster: 3 Story Chapters + Sunny Living Room Free Roll
  const allMissions: KatamariLevelDef[] = [...STORY_LEVELS, LIVING_ROOM_LEVEL];
  const progress = loadStoryProgress();

  let currentScreen: ScreenId = 'splash';
  let activeModal: ModalId = 'none';
  let selectedLevelId: string = STORY_LEVELS[0]?.id ?? LIVING_ROOM_LEVEL.id;
  let selectedCharacterId = 'starter:cosmic-roller';
  let minimapRotateWithCamera = true;
  let userTouchOverlayPref: boolean | null = null;
  let toastTimer: number | null = null;

  const showToast = (text: string, variant: 'pickup' | 'knockoff' | 'goal' = 'pickup') => {
    toastEl.textContent = text;
    toastEl.className = `hud-toast visible ${variant === 'pickup' ? '' : variant}`;
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove('visible');
    }, 1900);
  };

  const computeAutoTouchVisible = () =>
    window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 900;

  const syncTouchOverlayVisibility = () => {
    const wantsTouch = userTouchOverlayPref ?? computeAutoTouchVisible();
    const visible = currentScreen === 'playing' && activeModal === 'none' && wantsTouch;
    touchOverlayEl.classList.toggle('visible', visible);
    touchToggleBtn.setAttribute('aria-pressed', String(wantsTouch));
    optTouchToggleBtn.textContent =
      userTouchOverlayPref === null ? 'Auto' : userTouchOverlayPref ? 'Always On' : 'Off';
  };

  const setTouchOverlayVisible = (visible: boolean) => {
    userTouchOverlayPref = visible;
    syncTouchOverlayVisibility();
  };

  const SOURCE_LABELS: Record<string, string> = {
    none: 'Keyboard',
    keyboard: 'Keyboard',
    gamepad: 'Gamepad',
    touch: 'Touch',
  };

  const POWERUP_LABELS: Record<string, string> = {
    magnet: 'MAGNET',
    turbo: 'TURBO',
    'size-surge': 'BLOOM',
  };

  // Forward declarations resolved once game is instantiated
  let handleResultsDisplay: (summary: MissionResultSummary) => void = () => {};

  const updateHud = (snap: KatamariSnapshot, events: readonly SimulationEvent[]) => {
    diameterEl.textContent = snap.diameterCm.toFixed(1);
    levelNameEl.textContent = snap.levelName;
    collectedCountEl.textContent = String(snap.collectedCount);
    totalCountEl.textContent = String(snap.totalItems);
    pointsValEl.textContent = String(snap.points);
    inputPillEl.textContent = SOURCE_LABELS[snap.activeControlSource] ?? 'Keyboard';

    // Countdown Timer + warning styling
    timerValEl.textContent = formatClock(snap.timeRemainingSec);
    timerWrapEl.classList.toggle('warn', snap.timeRemainingSec <= 30 && snap.timeRemainingSec > 10);
    timerWrapEl.classList.toggle('urgent', snap.timeRemainingSec <= 10);

    // Progress Gauge (dynamic per level startDiameterCm!)
    const progressFrac = Math.max(
      0,
      Math.min(
        1,
        (snap.diameterCm - snap.startDiameterCm) /
          Math.max(1, snap.targetDiameterCm - snap.startDiameterCm),
      ),
    );
    if (gaugeArcEl) {
      gaugeArcEl.style.strokeDashoffset = (GAUGE_CIRCUMFERENCE * (1 - progressFrac)).toFixed(2);
      gaugeArcEl.classList.toggle('goal-done', snap.goalReached);
    }
    goalPillEl.classList.toggle('goal-done', snap.goalReached);
    goalPillEl.textContent = snap.goalReached
      ? `Goal ${snap.targetDiameterCm} cm Clear!`
      : `Goal: ${snap.targetDiameterCm} cm`;

    // Launch Star early-completion button (visible only while goal is currently met!)
    launchStarBtn.classList.toggle('visible', snap.goalReached && !snap.missionEnded);

    // Active Power-Up timer pills
    if (snap.activePowerUps.length === 0) {
      if (powerUpsEl.childElementCount > 0) powerUpsEl.replaceChildren();
    } else {
      powerUpsEl.innerHTML = snap.activePowerUps
        .map(
          (p) =>
            `<span class="powerup-pill ${p.kind}" data-testid="powerup-${p.kind}">${POWERUP_LABELS[p.kind] ?? p.kind} ${p.remainingSec.toFixed(1)}s</span>`,
        )
        .join('');
    }

    // Dash meter & speed lines VFX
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

    const turboActive = snap.activePowerUps.some((p) => p.kind === 'turbo');
    vfx.setSpeedLinesActive(
      currentScreen === 'playing' && (snap.dashActive || turboActive),
      turboActive,
    );

    // Circular Minimap redraw + explored %
    const pct = Math.round(snap.exploredRatio * 100);
    minimapBadgeEl.textContent = `${pct}%`;
    pauseExploredPctEl.textContent = `Explored: ${pct}%`;
    if (currentScreen === 'playing') {
      minimap.render(
        snap,
        game.simulation.items,
        game.getExplorationGrid(),
        { rotateWithCamera: minimapRotateWithCamera, cameraYaw: game.getCameraYaw() },
      );
    }

    // Process kinetic VFX & toasts
    for (const ev of events) {
      if (ev.type === 'goalReached') {
        showToast(`Goal reached! ${snap.targetDiameterCm} cm — keep rolling or Launch Star!`, 'goal');
        vfx.spawnFloatingText('★ GOAL CLEAR! ★', 'milestone');
        vfx.spawnConfettiBurst(24);
      } else if (ev.type === 'easterEgg' && ev.objectName) {
        showToast(`★ Easter Egg Found: ${ev.objectName}!`, 'goal');
        vfx.spawnFloatingText(`★ ${ev.objectName}!`, 'easter-egg');
        vfx.spawnConfettiBurst(18);
      } else if (ev.type === 'powerUpStart' && ev.objectName) {
        showToast(`⚡ ${ev.objectName} activated!`, 'goal');
        vfx.spawnFloatingText(`⚡ ${ev.objectName}`, 'powerup');
      } else if (ev.type === 'milestone' && ev.milestoneCm) {
        vfx.spawnFloatingText(`SIZE UP · ${ev.milestoneCm} cm!`, 'milestone');
      } else if (ev.type === 'knockoff') {
        showToast(
          `Hard hit! Knocked off ${ev.count ?? 1} item${(ev.count ?? 1) > 1 ? 's' : ''}`,
          'knockoff',
        );
        vfx.spawnFloatingText(`-${ev.count ?? 1} KNOCK-OFF!`, 'knockoff');
      } else if (ev.type === 'pickup' && ev.objectName) {
        showToast(
          `+ ${ev.objectName} · ${(ev.sizeCm ?? 0).toFixed(1)} cm · +${ev.points ?? 0} pts`,
          'pickup',
        );
        if ((ev.points ?? 0) >= 85) {
          vfx.spawnFloatingText(`+${ev.points} ${ev.objectName}`, 'pickup');
        }
      } else if (ev.type === 'missionComplete') {
        handleResultsDisplay(game.getResultsSummary());
      }
    }
  };

  // Focus helper for Gamepad D-pad menu navigation
  const getFocusableButtons = (): HTMLElement[] => {
    let root: HTMLElement | null = null;
    if (activeModal === 'options') root = modalOptions;
    else if (activeModal === 'credits') root = modalCredits;
    else if (activeModal === 'multiplayer') root = modalMultiplayer;
    else if (currentScreen === 'splash') root = screenSplash;
    else if (currentScreen === 'select') root = screenSelect;
    else if (currentScreen === 'paused') root = screenPause;
    else if (currentScreen === 'results') root = screenResults;
    if (!root) return [];
    return Array.from(root.querySelectorAll<HTMLElement>('button:not([disabled]), select, input[type="range"]')).filter(
      (el) => el.offsetParent !== null,
    );
  };

  const handleUiActions = (ui: UiActionFrame) => {
    if (ui.pause) {
      if (activeModal !== 'none') {
        setModal('none');
      } else if (currentScreen === 'playing' || currentScreen === 'paused') {
        togglePause();
      }
      return;
    }

    if (ui.launchStar && currentScreen === 'playing' && activeModal === 'none') {
      const snap = game.getSnapshot();
      if (snap.goalReached && !snap.missionEnded) {
        game.sound.playUi('confirm');
        game.finishMissionNow(false);
      }
      return;
    }

    if (currentScreen === 'playing' && activeModal === 'none') return;

    if (ui.back) {
      game.sound.playUi('back');
      if (activeModal !== 'none') {
        setModal('none');
      } else if (currentScreen === 'paused') {
        togglePause();
      } else if (currentScreen === 'select' || currentScreen === 'results') {
        setScreen('splash');
      }
      return;
    }

    if (ui.left || ui.right) {
      const activeEl = document.activeElement;
      if (activeEl instanceof HTMLInputElement && activeEl.type === 'range') {
        const delta = ui.right ? 5 : -5;
        const nextVal = Math.max(0, Math.min(100, Number(activeEl.value) + delta));
        activeEl.value = String(nextVal);
        activeEl.dispatchEvent(new Event('input', { bubbles: true }));
        game.sound.playUi('click');
        return;
      }
      if (activeEl instanceof HTMLSelectElement && activeEl.options.length > 0) {
        const len = activeEl.options.length;
        activeEl.selectedIndex = (activeEl.selectedIndex + (ui.right ? 1 : -1) + len) % len;
        activeEl.dispatchEvent(new Event('change', { bubbles: true }));
        game.sound.playUi('click');
        return;
      }
    }

    if (ui.up || ui.down || ui.left || ui.right) {
      const items = getFocusableButtons();
      if (items.length === 0) return;
      const curIdx = items.indexOf(document.activeElement as HTMLElement);
      const step = ui.down || ui.right ? 1 : -1;
      const nextIdx = curIdx < 0 ? 0 : (curIdx + step + items.length) % items.length;
      items[nextIdx]?.focus();
      game.sound.playUi('click');
    }

    if (ui.confirm) {
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl && getFocusableButtons().includes(activeEl)) {
        activeEl.click();
      } else {
        getFocusableButtons()[0]?.click();
      }
    }
  };

  const game = new KatamariGame({
    container: viewport,
    packs: [STARTER_PACK, LIVING_ROOM_PACK, STORY_PACK],
    levelId: selectedLevelId,
    characterId: selectedCharacterId,
    initialMode: 'attract',
    onStateChange: updateHud,
    onUiActions: handleUiActions,
    onAudioNotice: (msg) => showToast(msg, 'knockoff'),
  });

  const setModal = (modal: ModalId) => {
    activeModal = modal;
    modalOptions.classList.toggle('active', modal === 'options');
    modalCredits.classList.toggle('active', modal === 'credits');
    modalMultiplayer.classList.toggle('active', modal === 'multiplayer');
    if (modal === 'options') {
      refreshAudioUi();
    }
    syncTouchOverlayVisibility();
  };

  const setScreen = (next: ScreenId) => {
    currentScreen = next;
    appEl.dataset.screen = next;
    screenSplash.classList.toggle('active', next === 'splash');
    screenSelect.classList.toggle('active', next === 'select');
    hudGameplay.classList.toggle('active', next === 'playing');
    screenPause.classList.toggle('active', next === 'paused');
    screenResults.classList.toggle('active', next === 'results');

    if (next === 'splash' || next === 'select') {
      vfx.clear();
      game.setMode('attract');
      if (next === 'select') renderSelectScreen();
    } else if (next === 'playing') {
      game.setMode('playing');
      const snap = game.getSnapshot();
      minimap.render(
        snap,
        game.simulation.items,
        game.getExplorationGrid(),
        { rotateWithCamera: minimapRotateWithCamera, cameraYaw: game.getCameraYaw() },
        performance.now(),
        true,
      );
    } else if (next === 'paused') {
      vfx.setSpeedLinesActive(false);
      game.setMode('paused');
    } else if (next === 'results') {
      vfx.setSpeedLinesActive(false);
      game.setMode('ended');
    }
    syncTouchOverlayVisibility();
  };

  const togglePause = () => {
    if (currentScreen === 'playing') {
      game.sound.playUi('pause');
      setScreen('paused');
    } else if (currentScreen === 'paused') {
      game.sound.playUi('confirm');
      setModal('none');
      setScreen('playing');
    }
  };

  const startMission = async (
    levelId = selectedLevelId,
    characterId = selectedCharacterId,
  ): Promise<KatamariSnapshot> => {
    selectedLevelId = levelId;
    selectedCharacterId = characterId;
    setModal('none');
    vfx.clear();
    const snap = await game.loadMission(levelId, { characterId, mode: 'playing' });
    setScreen('playing');
    updateHud(snap, []);
    showToast(`${snap.levelName} — Goal: ${snap.targetDiameterCm} cm!`, 'pickup');
    return snap;
  };

  handleResultsDisplay = (summary: MissionResultSummary) => {
    // Persist best grade, best size, and discovered easter eggs
    const prevGrade = progress.bestGradeByLevel[summary.levelId];
    if (!prevGrade || GRADE_RANK[summary.grade] > GRADE_RANK[prevGrade]) {
      progress.bestGradeByLevel[summary.levelId] = summary.grade;
    }
    const prevDia = progress.bestDiameterByLevel[summary.levelId] ?? 0;
    if (summary.finalDiameterCm > prevDia) {
      progress.bestDiameterByLevel[summary.levelId] = Number(summary.finalDiameterCm.toFixed(1));
    }
    for (const egg of summary.easterEggsFound) {
      if (!progress.discoveredEasterEggs.includes(egg.objectId)) {
        progress.discoveredEasterEggs.push(egg.objectId);
      }
    }
    saveStoryProgress(progress);

    const lvl = game.registry.getLevel(summary.levelId);
    resultsGradeEl.textContent = summary.grade === 'TRY_AGAIN' ? 'TRY AGAIN' : summary.grade;
    resultsGradeEl.classList.toggle('retry', !summary.success);
    resultsKickerEl.textContent = summary.success ? 'STAR LAUNCHED!' : 'TIME UP — ROLL AGAIN!';
    resultsLevelNameEl.textContent = summary.levelName;
    resultsNovaLineEl.textContent = summary.success
      ? (lvl?.story?.successLine ?? 'Grand Architect Nova: "A radiant cluster! Ready for the night sky!"')
      : (lvl?.story?.retryLine ?? 'Grand Architect Nova: "Almost big enough! Grab power-ups and try again!"');

    resultsStatsGridEl.innerHTML = [
      ['Final Size', `${summary.finalDiameterCm.toFixed(1)} cm`],
      ['Goal', `${summary.targetDiameterCm} cm`],
      ['Score', `${summary.points} pts`],
      ['Items Rolled', `${summary.collectedCount} / ${summary.totalItems}`],
      ['Map Explored', `${Math.round(summary.exploredRatio * 100)}%`],
      ['Power-Ups', `${summary.powerUpsUsed}`],
    ]
      .map(([k, v]) => `<div class="result-stat-box"><span>${k}</span><strong>${v}</strong></div>`)
      .join('');

    resultsTopItemsEl.innerHTML =
      summary.topItems.length > 0
        ? summary.topItems
            .map(
              (it) =>
                `<li><strong>${escapeHtml(it.name)}</strong> · ${it.sizeCm.toFixed(1)} cm (+${it.points})</li>`,
            )
            .join('')
        : '<li>No items rolled yet!</li>';

    resultsEasterEggsEl.innerHTML =
      summary.easterEggsFound.length > 0
        ? summary.easterEggsFound
            .map((e) => `<li>★ <strong>${escapeHtml(e.name)}</strong> — ${escapeHtml(e.nod)}</li>`)
            .join('')
        : '<li>None found this run — check ramps &amp; corners!</li>';

    const curIdx = allMissions.findIndex((m) => m.id === summary.levelId);
    const nextMission = curIdx >= 0 && curIdx + 1 < allMissions.length ? allMissions[curIdx + 1] : null;
    nextMissionBtn.style.display = nextMission ? 'inline-flex' : 'none';
    nextMissionBtn.dataset.nextLevelId = nextMission?.id ?? '';

    if (summary.success) {
      vfx.spawnConfettiBurst(34);
    }
    setScreen('results');
  };

  // Render Story / Mission & Character Select panel
  const renderSelectScreen = () => {
    missionListEl.innerHTML = allMissions
      .map((lvl) => {
        const chapterLabel = lvl.story ? `Chapter ${lvl.story.chapter}` : 'Free Roll';
        const rawGrade = progress.bestGradeByLevel[lvl.id];
        const bestGrade =
          typeof rawGrade === 'string' && Object.hasOwn(GRADE_RANK, rawGrade)
            ? (rawGrade as MissionGrade)
            : undefined;
        const gradeHtml = bestGrade
          ? `<span class="mission-grade-badge">Best: ${escapeHtml(bestGrade === 'TRY_AGAIN' ? 'Try' : bestGrade)}</span>`
          : '';
        const safeId = escapeHtml(lvl.id);
        return `
          <button type="button" class="mission-card ${lvl.id === selectedLevelId ? 'selected' : ''}" data-level-id="${safeId}" data-testid="mission-card-${safeId}">
            <div class="mission-card-top">
              <span class="mission-chapter-tag">${escapeHtml(chapterLabel)}</span>
              ${gradeHtml}
            </div>
            <div class="mission-card-name">${escapeHtml(lvl.name)}</div>
            <div class="mission-card-meta">Start ${lvl.startDiameterCm} cm → Goal ${lvl.targetDiameterCm} cm · ${formatClock(lvl.timeLimitSec)}</div>
          </button>`;
      })
      .join('');

    for (const btn of missionListEl.querySelectorAll<HTMLButtonElement>('.mission-card')) {
      btn.addEventListener('click', () => {
        const id = btn.dataset.levelId;
        if (!id) return;
        selectedLevelId = id;
        game.sound.playUi('click');
        renderSelectScreen();
      });
    }

    const activeLvl = allMissions.find((m) => m.id === selectedLevelId) ?? allMissions[0]!;
    briefingTitleEl.textContent = activeLvl.story
      ? `Chapter ${activeLvl.story.chapter}: ${activeLvl.name}`
      : `Free Roll: ${activeLvl.name}`;
    const lines = activeLvl.story?.briefing ?? [activeLvl.description];
    briefingLinesEl.innerHTML = lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
    briefingMetaEl.textContent = `Goal: ${activeLvl.targetDiameterCm} cm · Time Limit: ${formatClock(activeLvl.timeLimitSec)} · Found Relics: ${progress.discoveredEasterEggs.length}/5`;

    const chars = game.registry.getAllCharacters();
    characterListEl.innerHTML = chars
      .map((ch) => {
        const safeId = escapeHtml(ch.id);
        const safeColor = /^#[0-9a-fA-F]{6}$/.test(ch.accentColor ?? '') ? ch.accentColor : '#10b981';
        return `
        <button type="button" class="char-card ${ch.id === selectedCharacterId ? 'selected' : ''}" data-char-id="${safeId}" data-testid="char-card-${safeId}">
          <div class="char-card-head">
            <span class="char-swatch" style="background:${safeColor}"></span>
            <span>${escapeHtml(ch.name)}</span>
            <span class="char-rig-tag">${escapeHtml(ch.rigStyle)}</span>
          </div>
          <p class="char-bio">${escapeHtml(ch.bio ?? 'Original CC0 low-poly Katamari roller.')}</p>
        </button>`;
      })
      .join('');

    for (const btn of characterListEl.querySelectorAll<HTMLButtonElement>('.char-card')) {
      btn.addEventListener('click', () => {
        const id = btn.dataset.charId;
        if (!id) return;
        selectedCharacterId = id;
        game.sound.playUi('click');
        void game.setCharacter(id);
        renderSelectScreen();
      });
    }
  };

  // Populate Credits Modal dynamically from registered packs & tracks
  const renderCredits = () => {
    const packs = game.registry.getPacks();
    const chars = game.registry.getAllCharacters();
    const tracks = game.music.getPlaylist().filter((t) => t.source === 'procedural');
    creditsContentEl.innerHTML = `
      <div>
        <h4>IP &amp; Originality Guarantee</h4>
        <p>100% original low-poly GLTF 2.0 models, hierarchical rigs, story cast (Grand Architect Nova &amp; Rollers), levels, procedural SFX, and Web Audio music tracks under <strong>CC0-1.0 Universal</strong>. Zero copyrighted third-party assets.</p>
      </div>
      <div>
        <h4>Installed Modular Content Packs (${packs.length})</h4>
        <p>${packs.map((p) => `<code>${escapeHtml(p.id)}</code> v${escapeHtml(p.version)} (${escapeHtml(p.license)}, ${escapeHtml(p.creditsFile)})`).join(' · ')}</p>
      </div>
      <div>
        <h4>Playable Rigged Characters (${chars.length})</h4>
        <p>${chars.map((c) => `${escapeHtml(c.name)} (${escapeHtml(c.rigStyle)}, ${escapeHtml(c.license)})`).join(' · ')}</p>
      </div>
      <div>
        <h4>Original CC0 Synth Music Playlist (${tracks.length})</h4>
        <p>${tracks.map((t) => `${escapeHtml(t.title)} (${t.bpm ?? 120} BPM, ${escapeHtml(t.license)})`).join(' · ')}</p>
      </div>
    `;
  };

  // Sync Options & Music UI
  const refreshAudioUi = () => {
    const settings = game.sound.getSettings();
    const muteText = settings.muted ? 'Audio Off' : 'Audio On';
    muteBtn.textContent = muteText;
    muteBtn.setAttribute('aria-pressed', String(settings.muted));
    optMuteBtn.textContent = muteText;
    optSfxSlider.value = String(Math.round(settings.sfxVolume * 100));
    optSfxVal.textContent = `${Math.round(settings.sfxVolume * 100)}%`;
    optMusicSlider.value = String(Math.round(settings.musicVolume * 100));
    optMusicVal.textContent = `${Math.round(settings.musicVolume * 100)}%`;

    const tracks = game.music.getPlaylist();
    const cur = game.music.getCurrentTrack();
    const options = tracks.map((t) => {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.selected = t.id === cur.id;
      opt.textContent = `${t.source === 'local' ? '🎵 ' : ''}${t.title}`;
      return opt;
    });
    trackSelectEl.replaceChildren(...options);
    musicPlayBtn.textContent = game.music.isPlaybackDesired() ? 'Pause' : 'Play';
    optMinimapRotateBtn.textContent = minimapRotateWithCamera ? 'Rotate w/ Camera' : 'North Up';
  };

  // Bind Dual Touch Controls
  bindDualTouchControls(game.controls, {
    leftStick: mustEl('touch-stick-left'),
    leftKnob: mustEl('touch-knob-left'),
    rightStick: mustEl('touch-stick-right'),
    rightKnob: mustEl('touch-knob-right'),
    dashBtn: mustEl('touch-dash-btn'),
    flipBtn: mustEl('touch-flip-btn'),
  });

  // Splash buttons
  mustEl('btn-start-story').addEventListener('click', () => {
    game.sound.unlock();
    game.sound.playUi('confirm');
    selectedLevelId = STORY_LEVELS[0]?.id ?? LIVING_ROOM_LEVEL.id;
    setScreen('select');
  });
  mustEl('btn-single-player').addEventListener('click', () => {
    game.sound.unlock();
    game.sound.playUi('confirm');
    setScreen('select');
  });
  mustEl('btn-multiplayer').addEventListener('click', () => {
    game.sound.playUi('click');
    setModal('multiplayer');
  });
  mustEl('btn-options').addEventListener('click', () => {
    game.sound.playUi('click');
    setModal('options');
  });
  mustEl('btn-credits').addEventListener('click', () => {
    game.sound.playUi('click');
    renderCredits();
    setModal('credits');
  });

  // Select buttons
  mustEl('btn-select-back').addEventListener('click', () => {
    game.sound.playUi('back');
    setScreen('splash');
  });
  mustEl('btn-launch-mission').addEventListener('click', () => {
    game.sound.unlock();
    game.sound.playUi('confirm');
    void startMission(selectedLevelId, selectedCharacterId);
  });

  // Gameplay HUD buttons
  pauseBtn.addEventListener('click', () => togglePause());
  minimapWrap.addEventListener('click', () => togglePause());
  launchStarBtn.addEventListener('click', () => {
    game.sound.playUi('confirm');
    game.finishMissionNow(false);
  });
  touchToggleBtn.addEventListener('click', () => {
    const next = !(userTouchOverlayPref ?? computeAutoTouchVisible());
    setTouchOverlayVisible(next);
  });
  muteBtn.addEventListener('click', () => {
    const nextMuted = !game.sound.isMuted();
    game.sound.setMuted(nextMuted);
    game.music.syncMixerVolume();
    refreshAudioUi();
  });
  resetBtn.addEventListener('click', () => {
    game.sound.playUi('click');
    vfx.clear();
    game.reset();
    showToast('Mission reset — roll again!', 'pickup');
  });

  // Pause buttons
  mustEl('btn-resume').addEventListener('click', () => togglePause());
  mustEl('btn-automap-reset').addEventListener('click', () => {
    game.sound.playUi('click');
    game.resetAutomapView();
  });
  mustEl('btn-pause-restart').addEventListener('click', () => {
    game.sound.playUi('confirm');
    vfx.clear();
    game.reset();
    setScreen('playing');
  });
  mustEl('btn-pause-options').addEventListener('click', () => {
    game.sound.playUi('click');
    setModal('options');
  });
  mustEl('btn-pause-select').addEventListener('click', () => {
    game.sound.playUi('back');
    setScreen('select');
  });
  mustEl('btn-pause-splash').addEventListener('click', () => {
    game.sound.playUi('back');
    setScreen('splash');
  });

  // Interactive Pointer Drag & Wheel Zoom on Pause 3D Isometric Automap
  let dragPointerId: number | null = null;
  let lastDragX = 0;
  let lastDragY = 0;
  pauseAutomapSurface.addEventListener('pointerdown', (e) => {
    if (currentScreen !== 'paused') return;
    dragPointerId = e.pointerId;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
    try {
      pauseAutomapSurface.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events in tests
    }
  });
  pauseAutomapSurface.addEventListener('pointermove', (e) => {
    if (currentScreen !== 'paused' || e.pointerId !== dragPointerId) return;
    const dx = e.clientX - lastDragX;
    const dy = e.clientY - lastDragY;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
    game.orbitAutomap(-dx * 0.0085, dy * 0.0065, 0);
  });
  const endDrag = (e: PointerEvent) => {
    if (e.pointerId === dragPointerId) dragPointerId = null;
  };
  pauseAutomapSurface.addEventListener('pointerup', endDrag);
  pauseAutomapSurface.addEventListener('pointercancel', endDrag);
  pauseAutomapSurface.addEventListener(
    'wheel',
    (e) => {
      if (currentScreen !== 'paused') return;
      e.preventDefault();
      game.orbitAutomap(0, 0, e.deltaY < 0 ? 0.14 : -0.14);
    },
    { passive: false },
  );

  // Results buttons
  nextMissionBtn.addEventListener('click', () => {
    const nextId = nextMissionBtn.dataset.nextLevelId;
    if (!nextId) return;
    game.sound.playUi('confirm');
    selectedLevelId = nextId;
    setScreen('select');
  });
  mustEl('btn-replay-mission').addEventListener('click', () => {
    game.sound.playUi('confirm');
    void startMission(selectedLevelId, selectedCharacterId);
  });
  mustEl('btn-results-select').addEventListener('click', () => {
    game.sound.playUi('click');
    setScreen('select');
  });

  // Options & Music modal controls
  mustEl('btn-options-close').addEventListener('click', () => {
    game.sound.playUi('confirm');
    setModal('none');
  });
  mustEl('btn-credits-close').addEventListener('click', () => {
    game.sound.playUi('back');
    setModal('none');
  });
  mustEl('btn-mp-close').addEventListener('click', () => {
    game.sound.playUi('back');
    setModal('none');
  });

  optMuteBtn.addEventListener('click', () => {
    game.sound.setMuted(!game.sound.isMuted());
    game.music.syncMixerVolume();
    refreshAudioUi();
  });
  optSfxSlider.addEventListener('input', () => {
    game.sound.setSfxVolume(Number(optSfxSlider.value) / 100);
    refreshAudioUi();
  });
  optMusicSlider.addEventListener('input', () => {
    game.sound.setMusicVolume(Number(optMusicSlider.value) / 100);
    game.music.syncMixerVolume();
    refreshAudioUi();
  });
  mustEl('btn-music-prev').addEventListener('click', () => {
    game.sound.unlock();
    game.music.prevTrack();
    refreshAudioUi();
  });
  mustEl('btn-music-next').addEventListener('click', () => {
    game.sound.unlock();
    game.music.nextTrack();
    refreshAudioUi();
  });
  musicPlayBtn.addEventListener('click', () => {
    game.sound.unlock();
    game.music.setPlaying(!game.music.isPlaybackDesired());
    refreshAudioUi();
  });
  trackSelectEl.addEventListener('change', () => {
    game.sound.unlock();
    game.music.selectTrack(trackSelectEl.value, true);
    refreshAudioUi();
  });
  localMusicInput.addEventListener('change', () => {
    if (!localMusicInput.files || localMusicInput.files.length === 0) return;
    game.sound.unlock();
    const added = game.music.addLocalFiles(localMusicInput.files);
    refreshAudioUi();
    if (added.length > 0) {
      showToast(`Loaded ${added.length} local track${added.length > 1 ? 's' : ''} (on-device only)`, 'goal');
    }
    localMusicInput.value = '';
  });
  mustEl('btn-clear-local-music').addEventListener('click', () => {
    game.music.clearLocalTracks();
    refreshAudioUi();
  });
  optMinimapRotateBtn.addEventListener('click', () => {
    minimapRotateWithCamera = !minimapRotateWithCamera;
    refreshAudioUi();
  });
  optTouchToggleBtn.addEventListener('click', () => {
    const next = userTouchOverlayPref === null ? true : userTouchOverlayPref ? false : null;
    userTouchOverlayPref = next;
    syncTouchOverlayVisibility();
  });

  // Global keyboard shortcuts (Pause Esc/P, Automap arrows, Launch Star Enter)
  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement | null;
    const inInput =
      target !== null &&
      (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA');
    if (inInput) return;

    if (e.code === 'Escape') {
      if (activeModal !== 'none') {
        game.sound.playUi('back');
        setModal('none');
      } else if (currentScreen === 'playing' || currentScreen === 'paused') {
        togglePause();
      } else if (currentScreen === 'select') {
        game.sound.playUi('back');
        setScreen('splash');
      }
      return;
    }

    if (e.code === 'KeyP' && activeModal === 'none' && (currentScreen === 'playing' || currentScreen === 'paused')) {
      togglePause();
      return;
    }

    if (currentScreen === 'playing' && activeModal === 'none' && e.code === 'Enter') {
      const snap = game.getSnapshot();
      if (snap.goalReached && !snap.missionEnded) {
        game.sound.playUi('confirm');
        game.finishMissionNow(false);
      }
      return;
    }

    if (currentScreen === 'paused' && activeModal === 'none') {
      if (e.code === 'ArrowLeft') game.orbitAutomap(-0.18, 0, 0);
      else if (e.code === 'ArrowRight') game.orbitAutomap(0.18, 0, 0);
      else if (e.code === 'ArrowUp') game.orbitAutomap(0, 0.12, 0);
      else if (e.code === 'ArrowDown') game.orbitAutomap(0, -0.12, 0);
      else if (e.code === 'Equal' || e.code === 'NumpadAdd') game.orbitAutomap(0, 0, 0.16);
      else if (e.code === 'Minus' || e.code === 'NumpadSubtract') game.orbitAutomap(0, 0, -0.16);
    }
  });

  window.addEventListener('resize', syncTouchOverlayVisibility);
  window.addEventListener('beforeunload', () => {
    window.removeEventListener('resize', syncTouchOverlayVisibility);
    game.destroy();
  });

  await game.start();
  refreshAudioUi();
  renderSelectScreen();
  setScreen('splash');

  window.__KATAMARI__ = {
    version: appVersion,
    getScreen: () => currentScreen,
    getSnapshot: () => game.getSnapshot(),
    getExplorationStats: () => game.getExplorationGrid().getStats(),
    getAutomapState: () => game.getAutomapState(),
    getAudioLog: () => game.sound.getAudioLog(),
    getResultsSummary: () => game.getResultsSummary(),
    startMission,
    selectCharacter: async (charId: string) => {
      selectedCharacterId = charId;
      await game.setCharacter(charId);
    },
    togglePause,
    orbitAutomap: (dAz: number, dEl: number, dZoom = 0) => game.orbitAutomap(dAz, dEl, dZoom),
    finishMissionNow: (force = false) => game.finishMissionNow(force),
    reset: () => game.reset(),
    setTouchOverlayVisible,
    stepManual: (dtSec: number) => {
      const frame = game.controls.poll(dtSec);
      const events = game.simulation.update(dtSec, frame);
      const snap = game.simulation.getSnapshot();
      game.sound.playEvents(events);
      game.sceneRenderer.sync(snap, game.simulation.items, events, game.simulation.level, dtSec);
      updateHud(snap, events);
      return snap;
    },
  };
}

void bootstrap();
