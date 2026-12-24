import './style.css';
import './mods.css';
import type { UiActionFrame } from '@jeffscottward/katamari-controls';
import { KatamariGame, LOW_POLY } from '@jeffscottward/katamari-engine';
import type {
  AutomapViewState,
  ExplorationStats,
  KatamariSnapshot,
  MissionGrade,
  MissionResultSummary,
  PhotoView,
  SimulationEvent,
} from '@jeffscottward/katamari-engine';
import { BUNDLEBOP_LEVELS, BUNDLEBOP_PACK } from '@jeffscottward/bundlebop-pack';
import { LIVING_ROOM_LEVEL, LIVING_ROOM_PACK } from '@jeffscottward/katamari-level-living-room';
import { STARTER_PACK } from '@jeffscottward/katamari-pack-starter';
import { STORY_LEVELS, STORY_PACK } from '@jeffscottward/katamari-pack-story';
import type { KatamariGhostReplay, RoomStandingEntry, RoomTransportMode } from '@jeffscottward/katamari-net';
import { normalizeRoomCode } from '@jeffscottward/katamari-net';
import type { KatamariLevelDef } from '@jeffscottward/katamari-schema';
import { REPO_MODULES } from 'virtual:repo-modules';
import { escapeHtml, h, icon, setIcon } from './dom.js';
import { ItemLibrary } from './item-library.js';
import { levelPicture } from './level-pictures.js';
import { fieldKeeps, moveFocus, reachable } from './menu-nav.js';
import type { MoveDirection } from './menu-nav.js';
import { CircularMinimap } from './minimap.js';
import type { BuiltInPack } from './mods-service.js';
import { ModsService } from './mods-service.js';
import type { MultiplayerViewState } from './online-controller.js';
import { OnlineController, loadSavedNickname, saveNickname } from './online-controller.js';
import { PickupCard } from './pickup-card.js';
import { DEFAULT_CHARACTER_ID, loadPrefs, savePrefs } from './prefs.js';
import { REALISTIC_PACK } from './realistic-pack.js';
import type { LibraryScreen } from './library-screen.js';
import { Roll } from './roll.js';
import type { AppScreen, ScreenContext } from './screen-context.js';
import { createThumbs } from './thumbs.js';
import { bindDualTouchControls } from './touch-ui.js';
import { SOUNDTRACK } from './soundtrack.js';
import { VfxOverlay } from './vfx-overlay.js';

declare const __APP_VERSION__: string;

/** Screens that are loaded when they are first opened. */
type ModScreenId = 'gallery' | 'editor' | 'customize';
export type ScreenId =
  | 'splash'
  | 'select'
  | 'multiplayer'
  | 'playing'
  | 'paused'
  | 'results'
  | ModScreenId;
type ModalId = 'none' | 'options' | 'credits' | 'leaderboard' | 'library';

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
  /** The item whose turning model is on screen, or null. */
  getShownItemId: () => string | null;
  /** Audio context state, loudest sample now playing (0 to 1), and whether music runs. */
  getAudioOutput: () => { state: string; peak: number; musicPlaying: boolean };
  startMission: (levelId?: string, characterId?: string) => Promise<KatamariSnapshot>;
  selectCharacter: (characterId: string) => Promise<void>;
  togglePause: () => void;
  orbitAutomap: (dAz: number, dEl: number, dZoom?: number) => void;
  finishMissionNow: (force?: boolean) => MissionResultSummary | null;
  reset: () => void;
  setTouchOverlayVisible: (visible: boolean) => void;
  stepManual: (dtSec: number) => KatamariSnapshot;
  /** For pictures and tests, only in levels without a score list: a fixed camera, and a ball of any size anywhere. */
  photoView: (view: PhotoView | null) => void;
  placeBall: (x: number, z: number, yaw: number, diameterCm: number) => void;
  /** Draw calls and triangles of the last picture, shadows included. */
  getRenderStats: () => { calls: number; triangles: number };
  // Phase 3 Online, Multiplayer, Leaderboard & Offline Ghost hooks
  openMultiplayer: () => void;
  openLeaderboard: () => Promise<void>;
  getMultiplayerState: () => MultiplayerViewState;
  getGhostState: () => {
    recordingFrames: number;
    activeGhostId: string | null;
    activeGhostNickname: string | null;
    ghostDiameterCm: number | null;
    deltaCm: number | null;
    offlineCount: number;
  };
  listOfflineGhosts: (levelId?: string) => Promise<KatamariGhostReplay[]>;
  startGhostRace: (ghostId: string) => Promise<KatamariSnapshot>;
  joinRoomDirect: (opts: {
    roomCode?: string;
    nickname: string;
    levelId?: string;
    transportMode?: RoomTransportMode;
    p2pSignaling?: 'tracker' | 'worker';
    simulateP2pFailure?: boolean;
  }) => Promise<MultiplayerViewState>;
  startRoomMatchDirect: () => void;
  leaveRoomDirect: () => void;
  // Phase 4 mods hooks
  openScreen: (screen: ModScreenId, id?: string) => Promise<void>;
  setVisualStyle: (styleId: string) => Promise<void>;
  getModsState: () => {
    modules: string[];
    failedModules: string[];
    packs: string[];
    broken: string[];
    levels: string[];
    characters: string[];
    persistent: boolean;
    safeMode: boolean;
    characterId: string;
    skinId: string;
    style: string;
  };
}

declare global {
  interface Window {
    __KATAMARI__?: KatamariWindowHandle;
  }
}

const GAUGE_CIRCUMFERENCE = 2 * Math.PI * 36;
/** The size counts up this long on the result screen; until then no key can press a button there. */
const COUNT_UP_MS = 900;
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

/** The server sends grades as text, so only the known ones are shown. */
const gradeName = (grade: string) => (Object.hasOwn(GRADE_RANK, grade) && grade !== 'TRY_AGAIN' ? grade : 'Try again');

function formatClock(sec: number): string {
  const clamped = Math.max(0, Math.ceil(sec));
  const mins = Math.floor(clamped / 60);
  const rem = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function safeColorHex(raw: unknown): string {
  return typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : '#22c55e';
}

function safeInt(raw: unknown, fallback = 0): number {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(n) : fallback;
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

function deviceStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null; // blocked by the browser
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
  const screenMultiplayer = mustEl<HTMLElement>('screen-multiplayer');
  const hudGameplay = mustEl<HTMLDivElement>('hud-gameplay');
  const screenPause = mustEl<HTMLElement>('screen-pause');
  const screenResults = mustEl<HTMLElement>('screen-results');
  const modalOptions = mustEl<HTMLElement>('modal-options');
  const modalCredits = mustEl<HTMLElement>('modal-credits');
  const modalLeaderboard = mustEl<HTMLElement>('modal-leaderboard');
  const modalLibrary = mustEl<HTMLElement>('modal-library');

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
  const ghostPillEl = mustEl<HTMLDivElement>('hud-ghost-pill');
  const mpStandingsEl = mustEl<HTMLElement>('hud-mp-standings');
  const mpHudRoomEl = mustEl<HTMLSpanElement>('hud-mp-room');
  const mpHudTransportEl = mustEl<HTMLSpanElement>('hud-mp-transport');
  const mpHudListEl = mustEl<HTMLOListElement>('hud-mp-list');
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
  const briefingPictureEl = mustEl<HTMLDivElement>('briefing-picture');
  const characterBioEl = mustEl<HTMLParagraphElement>('character-bio');
  const launchLineEl = mustEl<HTMLElement>('launch-line');
  const briefingTitleEl = mustEl<HTMLDivElement>('briefing-title');
  const briefingLinesEl = mustEl<HTMLDivElement>('briefing-lines');
  const briefingMetaEl = mustEl<HTMLDivElement>('briefing-meta');

  // Pause Automap elements
  const pauseAutomapSurface = mustEl<HTMLDivElement>('pause-automap-surface');
  const pauseExploredPctEl = mustEl<HTMLSpanElement>('pause-explored-pct');

  // Results elements
  const resultsGradeEl = mustEl<HTMLDivElement>('results-grade');
  const resultsSizeEl = mustEl<HTMLParagraphElement>('results-size');
  const resultsKickerEl = mustEl<HTMLParagraphElement>('results-kicker');
  const resultsLevelNameEl = mustEl<HTMLHeadingElement>('results-level-name');
  const resultsNovaLineEl = mustEl<HTMLParagraphElement>('results-nova-line');
  const resultsCard = screenResults.querySelector<HTMLElement>('.results-card')!;
  const resultsStatsGridEl = mustEl<HTMLDivElement>('results-stats-grid');
  const resultsTopItemsEl = mustEl<HTMLUListElement>('results-top-items');
  const resultsEasterEggsEl = mustEl<HTMLUListElement>('results-easter-eggs');
  const resultsMpPodiumEl = mustEl<HTMLDivElement>('results-mp-podium');
  const resultsNickInput = mustEl<HTMLInputElement>('input-results-nickname');
  const submitScoreBtn = mustEl<HTMLButtonElement>('btn-submit-score');
  const raceOwnGhostBtn = mustEl<HTMLButtonElement>('btn-race-own-ghost');
  const resultsSubmitStatusEl = mustEl<HTMLParagraphElement>('results-submit-status');
  const replayBtn = mustEl<HTMLButtonElement>('btn-replay-mission');
  const scoreFormEl = mustEl<HTMLDivElement>('results-score-form');
  const nextMissionBtn = mustEl<HTMLButtonElement>('btn-next-mission');

  // Multiplayer Lobby elements
  const mpNicknameInput = mustEl<HTMLInputElement>('mp-nickname');
  const mpLevelSelect = mustEl<HTMLSelectElement>('mp-level-select');
  const mpLevelPictureEl = mustEl<HTMLDivElement>('mp-level-picture');
  const mpTransportSelect = mustEl<HTMLSelectElement>('mp-transport-select');
  const mpRoomCodeInput = mustEl<HTMLInputElement>('mp-room-code-input');
  const mpStatusNoteEl = mustEl<HTMLParagraphElement>('mp-status-note');
  const mpActiveCodeEl = mustEl<HTMLElement>('mp-active-code');
  const mpCopyLinkBtn = mustEl<HTMLButtonElement>('btn-mp-copy-link');
  const mpTransportBadgeEl = mustEl<HTMLSpanElement>('mp-transport-badge');
  const mpPlayerListEl = mustEl<HTMLUListElement>('mp-player-list');
  const mpCreateBtn = mustEl<HTMLButtonElement>('btn-mp-create');
  const mpStartBtn = mustEl<HTMLButtonElement>('btn-mp-start');
  const mpLeaveBtn = mustEl<HTMLButtonElement>('btn-mp-leave');

  // Leaderboard & Offline Ghost modal elements
  const lbLevelTabsEl = mustEl<HTMLDivElement>('lb-level-tabs');
  const lbTabGlobalBtn = mustEl<HTMLButtonElement>('btn-lb-tab-global');
  const lbTabOfflineBtn = mustEl<HTMLButtonElement>('btn-lb-tab-offline');
  const lbOfflineCountEl = mustEl<HTMLSpanElement>('lb-offline-count');
  const lbBannerEl = mustEl<HTMLParagraphElement>('lb-banner');
  const lbTableWrapEl = mustEl<HTMLDivElement>('lb-table-wrap');

  // Options / Music elements
  const optMuteBtn = mustEl<HTMLButtonElement>('opt-mute-btn');
  const optSfxSlider = mustEl<HTMLInputElement>('opt-sfx-slider');
  const optSfxVal = mustEl<HTMLElement>('opt-sfx-val');
  const optMusicSlider = mustEl<HTMLInputElement>('opt-music-slider');
  const optMusicVal = mustEl<HTMLElement>('opt-music-val');
  const trackSelectEl = mustEl<HTMLSelectElement>('opt-track-select');
  const musicPlayBtn = mustEl<HTMLButtonElement>('btn-music-play');
  const localMusicInput = mustEl<HTMLInputElement>('input-local-music');
  const optStyleSelect = mustEl<HTMLSelectElement>('opt-visual-style');
  const pauseEditorBtn = mustEl<HTMLButtonElement>('btn-pause-editor');
  const resultsEditorBtn = mustEl<HTMLButtonElement>('btn-results-editor');
  const optMinimapRotateBtn = mustEl<HTMLButtonElement>('opt-minimap-rotate');
  const optTouchToggleBtn = mustEl<HTMLButtonElement>('opt-touch-toggle');
  const creditsContentEl = mustEl<HTMLDivElement>('credits-content');

  const appVersion = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.10.0';
  versionBadgeEl.textContent = `v${appVersion}`;

  const minimap = new CircularMinimap(minimapCanvas);
  const vfx = new VfxOverlay(
    mustEl('vfx-pop-layer'),
    mustEl('vfx-speed-lines'),
    mustEl('vfx-confetti-layer'),
  );

  // The levels the server knows: story chapters 4 to 6 and Sunny Living Room. Only these have online rooms and scores.
  const onlineMissions: readonly KatamariLevelDef[] = [...STORY_LEVELS, LIVING_ROOM_LEVEL];
  const builtInMissions: readonly KatamariLevelDef[] = [...BUNDLEBOP_LEVELS, ...onlineMissions];
  const isOnlineLevel = (levelId: string) => onlineMissions.some((m) => m.id === levelId);
  const prefs = loadPrefs();
  const progress = loadStoryProgress();
  const library = new ItemLibrary(deviceStorage());
  library.takeOver(progress.discoveredEasterEggs.filter((id) => typeof id === 'string'));

  let currentScreen: ScreenId = 'splash';
  let activeModal: ModalId = 'none';
  let selectedLevelId: string = BUNDLEBOP_LEVELS[0]?.id ?? LIVING_ROOM_LEVEL.id;
  let selectedCharacterId = prefs.characterId;
  const roll = new Roll(mustEl('roll'), mustEl('roll-title'), mustEl('roll-line'));
  /** What moved the focus last. Only keys and gamepads get a focus when a screen opens. */
  let lastInput: 'pointer' | 'keyboard' | 'gamepad' = 'pointer';
  let isStarting = false;
  /** The Roll covers the menu below it, which must not be used any more. */
  let isCovered = false;
  /** The control that opened the dialog; it gets the focus back. */
  let modalOpener: HTMLElement | null = null;
  let resultsShownAt = 0;
  /** Level that was started from the editor, or null. */
  let testPlayLevelId: string | null = null;
  /** Mission clock at the last frame; it falls when a new run starts. */
  let lastElapsedSec = 0;
  /** Counts screen changes, so a screen that loads late does not cover a newer one. */
  let navigation = 0;
  const openModScreens = new Map<ModScreenId, AppScreen>();
  let minimapRotateWithCamera = true;
  let userTouchOverlayPref: boolean | null = null;
  let toastTimer: number | null = null;
  /** The zone whose name was shown last. */
  let shownZoneId = '';
  let lastFinishedSummary: MissionResultSummary | null = null;
  let lastMpStandings: RoomStandingEntry[] | null = null;
  let lbSelectedLevelId: string = selectedLevelId;
  let lbActiveTab: 'global' | 'offline' = 'global';
  let currentNickname = loadSavedNickname();
  mpNicknameInput.value = currentNickname;
  resultsNickInput.value = currentNickname;

  mpLevelSelect.innerHTML = onlineMissions
    .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)} (${m.targetDiameterCm} cm)</option>`)
    .join('');
  mpLevelSelect.value = isOnlineLevel(selectedLevelId) ? selectedLevelId : onlineMissions[0]!.id;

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
      userTouchOverlayPref === null ? 'Automatic' : userTouchOverlayPref ? 'Always' : 'Never';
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
    magnet: 'Magnet',
    turbo: 'Turbo',
    'size-surge': 'Bloom',
  };

  // Forward declarations resolved once game & online controller are instantiated
  let handleResultsDisplay: (summary: MissionResultSummary) => void = () => {};
  let renderMultiplayerLobby: (state: MultiplayerViewState) => void = () => {};
  let launchMultiplayerMatch: (msg: {
    levelId: string;
    spawnSlot: number;
    spawnTotal: number;
    claimedItems: Record<string, string>;
  }) => Promise<void> = async () => {};

  const online = new OnlineController({
    onRoomUpdated: (st) => {
      renderMultiplayerLobby(st);
      if (currentScreen === 'playing' || currentScreen === 'paused') {
        renderMpHudStandings(st);
      }
    },
    onMatchStarted: (msg) => {
      void launchMultiplayerMatch(msg);
    },
    onMatchEnded: (standings) => {
      lastMpStandings = standings;
      if (currentScreen === 'playing' || currentScreen === 'paused') {
        // finishMissionNow(true) emits 'missionComplete' which calls handleResultsDisplay via updateHud;
        // call handleResultsDisplay directly only if simulation had already ended.
        const alreadyEnded = game.getSnapshot().missionEnded;
        const summary = game.finishMissionNow(true) ?? game.getResultsSummary();
        if (alreadyEnded) {
          handleResultsDisplay(summary);
        }
      }
    },
    onRemoteItemClaimed: (instanceId) => {
      game.markItemRemoteClaimed(instanceId);
    },
    onItemRejected: (instanceId) => {
      game.revertRejectedItemClaim(instanceId);
      library.revoke(instanceId);
    },
    onHostChanged: (newHostName, isLocalHost) => {
      showToast(
        isLocalHost
          ? 'The host left. You are the host now.'
          : `The host left. ${newHostName} is the host now.`,
        'goal',
      );
    },
    onNotice: (text, variant) => showToast(text, variant ?? 'pickup'),
  });

  const renderMpHudStandings = (st: MultiplayerViewState) => {
    const show = st.connected && st.matchState === 'playing' && currentScreen === 'playing';
    mpStandingsEl.classList.toggle('visible', show);
    if (!show) return;
    mpHudRoomEl.textContent = st.roomCode;
    const transportLabel = st.activeTransport === 'edge-do' ? 'Server' : 'Direct';
    mpHudTransportEl.textContent =
      st.rttMs !== null ? `${transportLabel} · ${st.rttMs} ms` : transportLabel;

    mpHudListEl.innerHTML = st.standings
      .slice(0, 6)
      .map((row) => {
        const isSelf = row.peerId === st.peerId;
        const safeDia = Number.isFinite(Number(row.diameterCm)) ? Number(row.diameterCm).toFixed(1) : '12.0';
        return `<li class="mp-hud-row ${isSelf ? 'is-self' : ''}">
          <span class="mp-dot" style="background:${safeColorHex(row.colorHex)}"></span>
          <span class="mp-hud-name">${safeInt(row.rank, 1)}. ${escapeHtml(String(row.nickname))}</span>
          <span class="mp-hud-size">${safeDia}cm</span>
        </li>`;
      })
      .join('');
  };

  /** Puts a pickup into the collection and on the corner card. Test plays from the editor are only shown. */
  const recordPickup = (ev: SimulationEvent, snap: KatamariSnapshot) => {
    if (!ev.instanceId || !ev.objectId || !ev.objectName) return;
    const isNew =
      testPlayLevelId === null && library.collect(ev.instanceId, ev.objectId, { id: snap.levelId, name: snap.levelName });
    // An online match goes on behind the pause screen; its pickups would be old news after it.
    if (currentScreen !== 'playing') return;
    pickupCard.push({
      objectId: ev.objectId,
      name: ev.objectName,
      sizeCm: ev.sizeCm ?? 0,
      points: ev.points ?? 0,
      count: library.get(ev.objectId)?.count ?? 0,
      isNew,
    });
  };

  const updateHud = (snap: KatamariSnapshot, events: readonly SimulationEvent[]) => {
    if (snap.elapsedSec < lastElapsedSec) {
      library.startRun();
      pickupCard.clear();
    }
    lastElapsedSec = snap.elapsedSec;
    diameterEl.textContent = snap.diameterCm.toFixed(1);
    levelNameEl.textContent = snap.levelName;
    collectedCountEl.textContent = String(snap.collectedCount);
    totalCountEl.textContent = String(snap.totalItems);
    pointsValEl.textContent = String(snap.points);
    inputPillEl.textContent = SOURCE_LABELS[snap.activeControlSource] ?? 'Keyboard';

    // Countdown Timer (synced with authoritative room clock during live multiplayer)
    const mpRem = online.getAuthoritativeRemainingSec();
    const displayRem = mpRem !== null ? mpRem : snap.timeRemainingSec;
    timerValEl.textContent = formatClock(displayRem);
    timerWrapEl.classList.toggle('warn', displayRem <= 30 && displayRem > 10);
    timerWrapEl.classList.toggle('urgent', displayRem <= 10);
    if (mpRem !== null && mpRem <= 0 && online.getMultiplayerState().isHost) {
      online.finishRoomMatch();
    }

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
      ? 'Goal reached!'
      : `Goal ${snap.targetDiameterCm} cm`;

    // Deliver Bundle button (visible only while goal is currently met!)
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
      dashStateEl.textContent = 'Go!';
      dashStateEl.className = 'dash-state-tag active';
    } else if (snap.dashCharge > 0.02) {
      dashStateEl.textContent = `${Math.round(snap.dashCharge * 100)}%`;
      dashStateEl.className = 'dash-state-tag charging';
    } else {
      dashStateEl.textContent = '';
      dashStateEl.className = 'dash-state-tag';
    }

    const turboActive = snap.activePowerUps.some((p) => p.kind === 'turbo');
    vfx.setSpeedLinesActive(
      currentScreen === 'playing' && (snap.dashActive || turboActive),
      turboActive,
    );

    // Sync multiplayer poses, item claims & ghost replay every frame
    if (online.isInLiveMultiplayerMatch()) {
      online.sendLocalPose(snap);
      const remotes = online.getRemoteVisuals();
      game.setRemotePlayers(remotes);
      renderMpHudStandings(online.getMultiplayerState());
    }

    const ghostVisual = online.tickGhost(snap);
    game.setGhostVisual(ghostVisual);
    if (ghostVisual && currentScreen === 'playing') {
      const delta = snap.diameterCm - ghostVisual.diameterCm;
      const sign = delta >= 0 ? '+' : '';
      const cls = delta >= 0 ? 'ghost-delta-pos' : 'ghost-delta-neg';
      const offlineBadge =
        typeof navigator !== 'undefined' && navigator.onLine === false
          ? '<span>offline</span>'
          : '';
      ghostPillEl.innerHTML = `${escapeHtml(ghostVisual.nickname)} <span class="${cls}">${sign}${delta.toFixed(1)} cm</span> ${offlineBadge}`;
      ghostPillEl.classList.add('visible');
    } else {
      ghostPillEl.classList.remove('visible');
    }

    // Circular Minimap redraw + explored % + Rival & Ghost beacons
    const pct = Math.round(snap.exploredRatio * 100);
    minimapBadgeEl.textContent = `${pct}%`;
    pauseExploredPctEl.textContent = `${pct}% explored`;
    if (currentScreen === 'playing') {
      const remoteBlips = online.isInLiveMultiplayerMatch()
        ? online.getRemoteVisuals().map((r) => ({ x: r.x, z: r.z, colorHex: r.colorHex }))
        : undefined;
      minimap.render(
        snap,
        game.simulation.items,
        game.getExplorationGrid(),
        {
          rotateWithCamera: minimapRotateWithCamera,
          cameraYaw: game.getCameraYaw(),
          remotes: remoteBlips,
          ghost: ghostVisual ? { x: ghostVisual.x, z: ghostVisual.z } : null,
        },
      );
    }

    const { x: ballX, z: ballZ } = snap.position;
    const zone = game.simulation.level.zones?.find(({ rect: [x0, z0, x1, z1] }) => ballX >= x0 && ballX < x1 && ballZ >= z0 && ballZ < z1);
    if (zone && zone.id !== shownZoneId) vfx.spawnFloatingText(zone.name, 'milestone');
    if (zone) shownZoneId = zone.id;

    // Process kinetic VFX, multiplayer item claims & toasts
    for (const ev of events) {
      if ((ev.type === 'pickup' || ev.type === 'powerUpStart') && ev.instanceId && online.isInLiveMultiplayerMatch()) {
        online.sendItemClaim(ev.instanceId, ev.type === 'powerUpStart');
      }
      if (ev.type === 'goalReached') {
        vfx.spawnFloatingText('Goal!', 'milestone');
        vfx.spawnConfettiBurst(24);
      } else if (ev.type === 'easterEgg' && ev.objectName) {
        showToast(`You found a secret: ${ev.objectName}!`, 'goal');
        vfx.spawnFloatingText(`${ev.objectName}!`, 'easter-egg');
        vfx.spawnConfettiBurst(18);
      } else if (ev.type === 'powerUpStart' && ev.objectName) {
        showToast(`${ev.objectName}!`, 'goal');
        vfx.spawnFloatingText(ev.objectName, 'powerup');
        recordPickup(ev, snap);
      } else if (ev.type === 'milestone' && ev.milestoneCm) {
        vfx.spawnFloatingText(`${ev.milestoneCm} cm!`, 'milestone');
      } else if (ev.type === 'knockoff') {
        showToast(
          `Ouch! ${ev.count ?? 1} thing${(ev.count ?? 1) > 1 ? 's' : ''} fell off.`,
          'knockoff',
        );
        vfx.spawnFloatingText(`-${ev.count ?? 1}`, 'knockoff');
      } else if (ev.type === 'pickup') {
        recordPickup(ev, snap);
      } else if (ev.type === 'missionComplete') {
        handleResultsDisplay(game.getResultsSummary());
      }
    }
    if (currentScreen === 'playing') pickupCard.update();
  };

  /** The dialog or screen that has the controls now, or null during play. */
  const currentRoot = (): HTMLElement | null => {
    if (activeModal !== 'none') return { options: modalOptions, credits: modalCredits, leaderboard: modalLeaderboard, library: modalLibrary }[activeModal];
    if (currentScreen === 'playing') return null;
    if (isModScreen(currentScreen)) return modScreenEls[currentScreen];
    return { splash: screenSplash, select: screenSelect, multiplayer: screenMultiplayer, paused: screenPause, results: screenResults }[currentScreen];
  };

  const mainControl = (root: HTMLElement): HTMLElement | undefined => {
    const all = reachable(root);
    return all.find((el) => 'main' in el.dataset) ?? all[0];
  };

  const useInput = (source: typeof lastInput) => {
    if (lastInput === source) return;
    lastInput = source;
    if (source === 'pointer') delete appEl.dataset.nav;
    else appEl.dataset.nav = 'keys';
  };

  /** Arrow keys and D-pad: moves the focus, or scrolls when there is only text on the way. */
  const step = (dir: MoveDirection): void => {
    const root = currentRoot();
    if (!root) return;
    if (moveFocus(root, dir, mainControl(root))) game.sound.playUi('click');
  };

  /** Escape and the B button. */
  const goBack = (): void => {
    if (isResultFresh()) return;
    if (activeModal === 'none' && (currentScreen === 'playing' || currentScreen === 'paused')) return togglePause();
    if (activeModal === 'none' && currentScreen === 'splash') return;
    game.sound.playUi('back');
    if (activeModal !== 'none') setModal('none');
    else setScreen(currentScreen === 'results' ? 'select' : 'splash');
  };

  /** A key or button held from play must not press something on the result screen the moment it opens. */
  const isResultFresh = () => currentScreen === 'results' && activeModal === 'none' && performance.now() - resultsShownAt < COUNT_UP_MS;

  const handleUiActions = (ui: UiActionFrame) => {
    if (isCovered) return;
    if (ui.pause || ui.confirm || ui.back || ui.up || ui.down || ui.left || ui.right) useInput('gamepad');
    if (ui.pause) {
      if (activeModal !== 'none') setModal('none');
      else if (currentScreen === 'playing' || currentScreen === 'paused') togglePause();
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

    const root = currentRoot();
    if (!root) return;
    if (ui.back) return goBack();

    const focused = document.activeElement;
    if (ui.left || ui.right) {
      if (focused instanceof HTMLInputElement && (focused.type === 'range' || focused.type === 'number')) {
        // A slider goes in 20 steps, so that the D-pad gets from one end to the other.
        const by = focused.type === 'range' ? Math.max(1, Math.round((Number(focused.max || 100) - Number(focused.min || 0)) / 20 / Number(focused.step || 1))) : 1;
        if (ui.right) focused.stepUp(by);
        else focused.stepDown(by);
        focused.dispatchEvent(new Event('input', { bubbles: true }));
        focused.dispatchEvent(new Event('change', { bubbles: true }));
        game.sound.playUi('click');
        return;
      }
      if (focused instanceof HTMLSelectElement && focused.options.length > 0) {
        const len = focused.options.length;
        focused.selectedIndex = (focused.selectedIndex + (ui.right ? 1 : -1) + len) % len;
        focused.dispatchEvent(new Event('change', { bubbles: true }));
        game.sound.playUi('click');
        return;
      }
    }

    const dir: MoveDirection | null = ui.up ? 'up' : ui.down ? 'down' : ui.left ? 'left' : ui.right ? 'right' : null;
    if (dir) {
      if (activeModal === 'library' && libraryScreen?.move(dir)) game.sound.playUi('click');
      else step(dir);
    }

    if (ui.confirm && !isResultFresh()) {
      if (focused instanceof HTMLElement && reachable(root).includes(focused)) focused.click();
      else mainControl(root)?.focus();
    }
  };

  const corePacks: readonly BuiltInPack[] = [
    { folder: 'packages/pack-bundlebop', packageName: '@jeffscottward/bundlebop-pack', bundle: BUNDLEBOP_PACK },
    { folder: 'packages/pack-starter', packageName: '@jeffscottward/katamari-pack-starter', bundle: STARTER_PACK },
    { folder: 'packages/level-living-room', packageName: '@jeffscottward/katamari-level-living-room', bundle: LIVING_ROOM_PACK },
    { folder: 'packages/pack-story', packageName: '@jeffscottward/katamari-pack-story', bundle: STORY_PACK },
    { folder: 'packages/pack-realistic', packageName: '@jeffscottward/katamari-pack-realistic', bundle: REALISTIC_PACK },
  ];
  const game = new KatamariGame({
    container: viewport,
    packs: corePacks.map((p) => p.bundle),
    levelId: selectedLevelId,
    // A saved character may come from a pack that is not loaded yet; it is chosen after the mods are ready.
    characterId: DEFAULT_CHARACTER_ID,
    initialMode: 'attract',
    onStateChange: updateHud,
    onUiActions: handleUiActions,
    soundtrack: SOUNDTRACK,
    onAudioNotice: (msg) => {
      showToast(msg, 'knockoff');
      refreshAudioUi(); // The file may have left the playlist
    },
  });

  const pickupCard = new PickupCard(game, {
    card: mustEl('pickup-card'),
    model: mustEl('pickup-model'),
    badge: mustEl('pickup-badge'),
    name: mustEl('pickup-name'),
    meta: mustEl('pickup-meta'),
  });

  const mods = new ModsService(game, corePacks, REPO_MODULES);
  const findThumbs = createThumbs(game, resultsTopItemsEl);
  const crewThumbs = createThumbs(game, characterListEl);

  /** The server only knows characters of the core packs. A customized one plays the same, so its original is reported. */
  const onlineCharacterId = (id: string): string => {
    const builtIn = (c: string | undefined): c is string => {
      const owner = c === undefined ? undefined : game.registry.getOwner('character', c);
      return corePacks.some((p) => p.bundle.manifest.id === owner);
    };
    if (builtIn(id)) return id;
    const base = game.registry.getCharacter(id)?.basedOn;
    return builtIn(base) ? base : DEFAULT_CHARACTER_ID;
  };

  /** Mission list: core levels, then the player's own, then those of module packs and added packs. */
  const allMissions = (): Array<{ level: KatamariLevelDef; tag: string }> => [
    ...builtInMissions.map((level, i) => ({ level, tag: level.story ? `Chapter ${i + 1}` : 'Free roll' })),
    ...mods.playableLevels().map((level) => ({ level, tag: 'Your level' })),
    ...mods.packLevels().map(({ level, packName }) => ({ level, tag: packName })),
  ];

  /** `remember: false` shows something without changing what the player has chosen. */
  const chooseCharacter = async (id: string, remember = true) => {
    // Set first, so a mission that starts meanwhile already uses it.
    selectedCharacterId = game.registry.getCharacter(id) ? id : DEFAULT_CHARACTER_ID;
    const wanted = selectedCharacterId;
    await game.setCharacter(wanted);
    if (selectedCharacterId !== wanted) return;
    // The renderer falls back to a built-in character when a model does not load.
    selectedCharacterId = game.sceneRenderer.getActiveCharacterId() ?? DEFAULT_CHARACTER_ID;
    if (!remember) return;
    prefs.characterId = selectedCharacterId;
    savePrefs(prefs);
  };
  const chooseSkin = async (id: string, remember = true) => {
    await game.setBallSkin(id);
    if (!remember) return;
    prefs.skinId = game.sceneRenderer.getActiveBallSkinId();
    savePrefs(prefs);
  };
  let styleCalls = 0;
  const chooseStyle = async (id: string) => {
    const call = ++styleCalls;
    const failed = await game.setVisualStyle(id);
    if (call !== styleCalls) return; // the player has chosen again meanwhile
    const shown = game.sceneRenderer.getVisualStyle();
    if (shown === id) {
      prefs.style = id;
      savePrefs(prefs);
    }
    if (id !== LOW_POLY && shown === LOW_POLY) {
      // The choice stays saved: the next start may be online again.
      showToast('The textures did not load. Check your connection and try again.', 'knockoff');
    } else if (failed.length > 0) showToast(`Some textures did not load: ${failed.slice(0, 3).join(', ')}`, 'knockoff');
    refreshStyleSelect();
  };
  const refreshStyleSelect = () => {
    optStyleSelect.replaceChildren(
      new Option('Low-poly', LOW_POLY),
      ...game.registry.getAllTexturePacks().map((t) => new Option(t.name, t.id)),
    );
    optStyleSelect.value = game.sceneRenderer.getVisualStyle();
  };
  mods.onChange(() => {
    crewThumbs.clear();
    findThumbs.clear();
    // The chosen character, ball or style may have been in a pack that was removed.
    // When packs are only left out for now, the choices stay saved.
    if (!mods.incomplete) {
      if (!game.registry.getCharacter(prefs.characterId)) void chooseCharacter(DEFAULT_CHARACTER_ID);
      if (!game.registry.getBallSkin(prefs.skinId)) void chooseSkin(prefs.skinId);
      if (prefs.style !== LOW_POLY && !game.registry.getTexturePack(prefs.style)) void chooseStyle(LOW_POLY);
    }
    if (selectedLevelId !== testPlayLevelId && !allMissions().some((m) => m.level.id === selectedLevelId)) selectedLevelId = builtInMissions[0]!.id;
    refreshStyleSelect();
  });

  const modScreenEls: Record<ModScreenId, HTMLElement> = {
    gallery: mustEl('screen-gallery'),
    editor: mustEl('screen-editor'),
    customize: mustEl('screen-customize'),
  };
  const isModScreen = (id: ScreenId): id is ModScreenId => id in modScreenEls;
  /** Starts a level behind the Roll. The mission clock waits until the Roll has left. */
  const playFromMenu = async (levelId: string, ghost: KatamariGhostReplay | null = null) => {
    if (isStarting) return;
    isStarting = true;
    isCovered = true;
    game.sound.unlock();
    game.sound.playUi('confirm');
    const level = game.registry.getLevel(levelId);
    try {
      await roll.cover(level?.name ?? '', ghost ? `Race ${ghost.nickname}: ${ghost.finalDiameterCm.toFixed(1)} cm` : level ? `Grow to ${level.targetDiameterCm} cm` : '');
      game.held = true;
      await startMission(levelId, selectedCharacterId, ghost);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'This level did not start. Try again.', 'knockoff');
    } finally {
      isCovered = false;
      // Not awaited: the level is there, and the caller may have something to add to it, such as the way back to the editor.
      void roll.reveal().then(() => {
        game.held = false;
        isStarting = false;
      });
    }
  };
  const screenContext: ScreenContext = {
    game,
    mods,
    prefs,
    toast: showToast,
    back: () => {
      game.sound.playUi('back');
      setScreen('splash');
    },
    playLevel: playFromMenu,
    testPlay: async (levelId) => {
      await playFromMenu(levelId);
      if (currentScreen === 'playing') setTestPlay(levelId);
    },
    openEditor: (id) => void openModScreen('editor', id),
    openCustomizer: (id) => void openModScreen('customize', id),
    chooseCharacter,
    chooseSkin,
    chooseStyle,
  };
  const loadModScreen = async (id: ModScreenId): Promise<AppScreen> => {
    const root = modScreenEls[id];
    if (id === 'gallery') return (await import('./gallery-screen.js')).createGalleryScreen(root, screenContext);
    if (id === 'editor') return (await import('./editor-screen.js')).createEditorScreen(root, screenContext);
    return (await import('./customizer-screen.js')).createCustomizerScreen(root, screenContext);
  };
  const modScreenLoads = new Map<ModScreenId, Promise<AppScreen>>();
  const openModScreen = async (id: ModScreenId, item?: string) => {
    const mine = ++navigation;
    let load = modScreenLoads.get(id);
    if (!load) {
      load = loadModScreen(id);
      modScreenLoads.set(id, load);
    }
    try {
      const screen = await load;
      openModScreens.set(id, screen);
      if (mine !== navigation) return; // the player went somewhere else while it loaded
      setScreen(id);
      screen.open(item);
    } catch (err) {
      modScreenLoads.delete(id);
      console.warn(err);
      if (mine === navigation) showToast('This screen did not load. Check your connection and try again.', 'knockoff');
    }
  };
  const setTestPlay = (levelId: string | null) => {
    if (testPlayLevelId !== null && levelId === null) {
      mods.dropDraft(testPlayLevelId);
      if (!allMissions().some((m) => m.level.id === selectedLevelId)) selectedLevelId = builtInMissions[0]!.id;
    }
    testPlayLevelId = levelId;
    pauseEditorBtn.hidden = levelId === null;
    resultsEditorBtn.hidden = levelId === null;
  };

  let libraryScreen: LibraryScreen | null = null;
  /** Opens over the title or the pause screen, so the mission below stays as it is. */
  const openLibrary = async () => {
    const mine = navigation;
    try {
      const { createLibraryScreen } = await import('./library-screen.js');
      libraryScreen ??= createLibraryScreen(modalLibrary, { game, mods, library, close: () => setModal('none') });
    } catch (err) {
      console.warn(err);
      showToast('The collection did not load. Check your connection and try again.', 'knockoff');
      return;
    }
    if (mine === navigation && activeModal === 'none') setModal('library');
  };

  const setModal = (modal: ModalId) => {
    const leftLibrary = activeModal === 'library' && modal !== 'library';
    const wasOpen = activeModal !== 'none';
    if (!wasOpen && modal !== 'none') modalOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    activeModal = modal;
    appEl.dataset.modal = modal;
    modalLibrary.classList.toggle('active', modal === 'library');
    if (leftLibrary) libraryScreen?.close();
    modalOptions.classList.toggle('active', modal === 'options');
    modalCredits.classList.toggle('active', modal === 'credits');
    modalLeaderboard.classList.toggle('active', modal === 'leaderboard');
    if (modal === 'options') {
      refreshAudioUi();
    } else if (modal === 'leaderboard') {
      void renderLeaderboardModal();
    } else if (modal === 'library') {
      libraryScreen?.open();
    }
    // The screen below a dialog can be seen, but not used.
    for (const el of [screenSplash, screenPause, screenResults, hudGameplay]) el.inert = modal !== 'none';
    if (modal !== 'none' && modal !== 'library' && lastInput !== 'pointer') mainControl(currentRoot()!)?.focus();
    if (modal === 'none' && wasOpen) {
      modalOpener?.focus();
      modalOpener = null;
    }
    syncTouchOverlayVisibility();
  };

  const setScreen = (next: ScreenId) => {
    let hasLeftMission = false;
    navigation += 1;
    // An online match can end or start while the collection is open.
    if (activeModal === 'library' && next !== currentScreen) setModal('none');
    if (next === 'splash' || next === 'select' || next === 'multiplayer' || isModScreen(next)) {
      setTestPlay(null);
      // Behind the menus the ball stands at the start again, where there is room around it.
      if (currentScreen === 'playing' || currentScreen === 'paused' || currentScreen === 'results') hasLeftMission = true;
    }
    if (isModScreen(currentScreen) && currentScreen !== next) openModScreens.get(currentScreen)?.close();
    if (currentScreen === 'playing' && next !== 'playing') {
      pickupCard.clear();
      toastEl.classList.remove('visible');
      library.save();
    }
    currentScreen = next;
    appEl.dataset.screen = next;
    screenSplash.classList.toggle('active', next === 'splash');
    screenSelect.classList.toggle('active', next === 'select');
    screenMultiplayer.classList.toggle('active', next === 'multiplayer');
    hudGameplay.classList.toggle('active', next === 'playing');
    screenPause.classList.toggle('active', next === 'paused');
    screenResults.classList.toggle('active', next === 'results');
    for (const [id, el] of Object.entries(modScreenEls)) el.classList.toggle('active', id === next);

    // In a match that still runs for the others, the size this player reached has to stay.
    if (hasLeftMission && !online.isInLiveMultiplayerMatch()) game.reset();
    if (isModScreen(next)) {
      vfx.clear();
      if (next !== 'customize') game.setMode('attract');
    } else if (next === 'splash' || next === 'select' || next === 'multiplayer') {
      vfx.clear();
      mpStandingsEl.classList.remove('visible');
      ghostPillEl.classList.remove('visible');
      game.setMode('attract');
      if (next === 'select') renderSelectScreen();
      if (next === 'multiplayer') renderMultiplayerLobby(online.getMultiplayerState());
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
    // On the pause screen the arrow keys turn the map until Tab goes to a button, so the keyboard gets no focus there.
    const root = currentRoot();
    if (root && lastInput !== 'pointer' && !(next === 'paused' && lastInput === 'keyboard')) mainControl(root)?.focus({ preventScroll: true });
    else if (document.activeElement instanceof HTMLElement && !root?.contains(document.activeElement)) document.activeElement.blur();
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
    ghostToRace: KatamariGhostReplay | null = null,
  ): Promise<KatamariSnapshot> => {
    if (online.isInMultiplayerRoom()) {
      online.leaveRoom();
    }
    lastMpStandings = null;
    if (levelId !== testPlayLevelId) setTestPlay(null);
    selectedLevelId = levelId;
    selectedCharacterId = characterId;
    shownZoneId = '';
    setModal('none');
    vfx.clear();
    const lvlDef = game.registry.getLevel(levelId);
    online.beginRecording(levelId, lvlDef?.timeLimitSec ?? 300);
    online.setActiveGhost(ghostToRace);
    const snap = await game.loadMission(levelId, {
      characterId,
      mode: 'playing',
      liveMultiplayer: false,
    });
    online.tickGhost(snap, true);
    setScreen('playing');
    updateHud(snap, []);
    if (ghostToRace) showToast(`Race the ghost of ${ghostToRace.nickname}!`);
    return snap;
  };

  launchMultiplayerMatch = async (msg: {
    levelId: string;
    spawnSlot: number;
    spawnTotal: number;
    claimedItems: Record<string, string>;
  }): Promise<void> => {
    selectedLevelId = msg.levelId;
    lastMpStandings = null;
    setModal('none');
    vfx.clear();
    const lvlDef = game.registry.getLevel(msg.levelId);
    online.beginRecording(msg.levelId, lvlDef?.timeLimitSec ?? 180);
    online.setActiveGhost(null);
    const snap = await game.loadMission(msg.levelId, {
      characterId: selectedCharacterId,
      mode: 'playing',
      liveMultiplayer: true,
      spawnSlot: msg.spawnSlot,
      spawnTotal: msg.spawnTotal,
    });
    for (const [instId, ownerId] of Object.entries(msg.claimedItems)) {
      if (ownerId !== online.getMultiplayerState().peerId) {
        game.markItemRemoteClaimed(instId);
      }
    }
    online.tickGhost(snap, true);
    setScreen('playing');
    updateHud(snap, []);
    showToast('Go! The biggest ball wins.', 'goal');
  };

  let mpPictureId = '';
  const showMpLevel = () => {
    const level = onlineMissions.find((m) => m.id === mpLevelSelect.value);
    if (!level || level.id === mpPictureId) return;
    mpPictureId = level.id;
    mpLevelPictureEl.replaceChildren(levelPicture(level, mods.lookup));
  };
  renderMultiplayerLobby = (st: MultiplayerViewState) => {
    screenMultiplayer.classList.toggle('in-room', st.connected);
    mpActiveCodeEl.textContent = st.connected ? st.roomCode : '—';
    showMpLevel();
    mpCopyLinkBtn.disabled = !st.connected;
    mpLeaveBtn.disabled = !st.connected;
    mpStartBtn.disabled = !st.connected || !st.isHost;
    // One main action at a time: first a room, then the match.
    for (const [btn, isMain] of [[mpCreateBtn, !st.connected], [mpStartBtn, st.connected]] as const) {
      btn.classList.toggle('menu-btn-primary', isMain);
      btn.toggleAttribute('data-main', isMain);
    }
    mpStartBtn.textContent = !st.connected
      ? 'Start'
      : st.isHost
        ? st.matchState === 'ended'
          ? 'Play again'
          : `Start (${st.players.length})`
        : 'Waiting for the host';

    if (st.connected) {
      mpLevelSelect.value = st.levelId;
      mpLevelSelect.disabled = !st.isHost;
      const modeName = st.activeTransport === 'edge-do' ? 'Server' : 'Direct';
      mpTransportBadgeEl.textContent =
        st.rttMs !== null ? `${modeName} · ${st.rttMs} ms` : modeName;
      mpStatusNoteEl.textContent = st.isHost
        ? `You are the host. Give the code ${st.roomCode} to your friends, then start.`
        : `You are in room ${st.roomCode}. The host starts the match.`;
      mpPlayerListEl.innerHTML = st.players
        .map((p) => {
          const isHost = p.peerId === st.hostId;
          const isMe = p.peerId === st.peerId;
          return `<li class="mp-player-row">
            <span class="mp-player-left">
              <span class="mp-dot" style="background:${safeColorHex(p.colorHex)}"></span>
              <span>${escapeHtml(String(p.nickname))}${isMe ? ' (You)' : ''}</span>
              ${isHost ? '<span class="mp-host-badge">Host</span>' : ''}
            </span>
            <span class="mp-hud-size">No. ${safeInt(p.spawnSlot, 0) + 1}</span>
          </li>`;
        })
        .join('');
    } else {
      mpLevelSelect.disabled = false;
      mpTransportBadgeEl.textContent = 'Not connected';
      mpPlayerListEl.innerHTML = '<li class="mp-empty-row">Nobody here yet.</li>';
    }
  };

  const renderLeaderboardModal = async () => {
    if (!isOnlineLevel(lbSelectedLevelId)) lbSelectedLevelId = onlineMissions[0]!.id;
    lbLevelTabsEl.innerHTML = onlineMissions
      .map(
        (m) =>
          `<button type="button" class="chip ${m.id === lbSelectedLevelId ? 'active' : ''}" aria-pressed="${m.id === lbSelectedLevelId}" data-lb-level="${escapeHtml(m.id)}" data-testid="lb-level-${escapeHtml(m.id)}">${escapeHtml(m.name)}</button>`,
      )
      .join('');
    for (const btn of lbLevelTabsEl.querySelectorAll<HTMLButtonElement>('[data-lb-level]')) {
      btn.addEventListener('click', (e) => {
        lbSelectedLevelId = btn.dataset.lbLevel ?? selectedLevelId;
        // The tabs are drawn again; a key press (detail 0) must not lose its place.
        const byKey = e.detail === 0;
        void renderLeaderboardModal();
        if (byKey) lbLevelTabsEl.querySelector<HTMLButtonElement>('.active')?.focus();
      });
    }

    const offlineGhosts = await online.ghostStore.list(lbSelectedLevelId);
    const allOfflineGhosts = await online.ghostStore.list();
    const cachedIds = new Set(allOfflineGhosts.map((g) => g.id));
    lbOfflineCountEl.textContent = String(allOfflineGhosts.length);

    for (const [btn, tab] of [[lbTabGlobalBtn, 'global'], [lbTabOfflineBtn, 'offline']] as const) {
      btn.classList.toggle('active', lbActiveTab === tab);
      btn.setAttribute('aria-pressed', String(lbActiveTab === tab));
    }

    const renderOfflineTable = (ghosts: KatamariGhostReplay[], bannerMsg?: string) => {
      lbBannerEl.textContent =
        bannerMsg ?? 'Your runs and saved ghosts. They also work without a connection.';
      if (ghosts.length === 0) {
        lbTableWrapEl.innerHTML =
          '<div class="lb-empty">No ghosts for this level yet. Finish a run, or save one from the list of all players.</div>';
        return;
      }
      lbTableWrapEl.innerHTML = `
        <table class="lb-table">
          <thead><tr><th>#</th><th>Name</th><th>Size</th><th>Points</th><th>Grade</th><th>From</th><th>Ghost</th></tr></thead>
          <tbody>
            ${ghosts
              .map(
                (g, i) => `<tr>
                  <td class="lb-rank">#${i + 1}</td>
                  <td>${escapeHtml(g.nickname)}</td>
                  <td><strong>${g.finalDiameterCm.toFixed(1)} cm</strong></td>
                  <td>${g.points}</td>
                  <td>${gradeName(g.grade)}</td>
                  <td>${escapeHtml(g.source === 'global' ? 'The list' : 'You')}</td>
                  <td class="lb-actions-cell">
                    <button type="button" class="icon-btn icon-btn-cyan" data-race-offline-ghost="${escapeHtml(g.id)}" data-testid="btn-race-offline-${i}">Race</button>
                  </td>
                </tr>`,
              )
              .join('')}
          </tbody>
        </table>`;

      for (const btn of lbTableWrapEl.querySelectorAll<HTMLButtonElement>('[data-race-offline-ghost]')) {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.raceOfflineGhost;
          if (!id) return;
          const replay = await online.ghostStore.get(id);
          if (replay) await playFromMenu(replay.levelId, replay);
        });
      }
    };

    if (lbActiveTab === 'offline') {
      renderOfflineTable(offlineGhosts);
      return;
    }

    lbBannerEl.textContent = 'Loading';
    lbTableWrapEl.innerHTML = '<div class="lb-empty">Loading the score list.</div>';
    const res = await online.fetchGlobalScores(lbSelectedLevelId, 25);
    if (!res.ok) {
      renderOfflineTable(offlineGhosts, res.error);
      return;
    }

    lbBannerEl.textContent = res.scores.length === 0 ? '' : 'The best runs of all players.';
    if (res.scores.length === 0) {
      lbTableWrapEl.innerHTML =
        '<div class="lb-empty">No scores yet. Finish a run to be the first.</div>';
      return;
    }

    lbTableWrapEl.innerHTML = `
      <table class="lb-table" data-testid="lb-global-table">
        <thead><tr><th>Rank</th><th>Name</th><th>Size</th><th>Points</th><th>Grade</th><th>Time</th><th>Ghost</th></tr></thead>
        <tbody>
          ${res.scores
            .map((row) => {
              const isCached = cachedIds.has(row.id);
              const ghostBtns = row.hasGhost
                ? `<button type="button" class="icon-btn icon-btn-cyan" data-race-global-ghost="${escapeHtml(row.id)}" data-testid="btn-race-global-${row.rank}">Race</button>
                   <button type="button" class="icon-btn" data-save-global-ghost="${escapeHtml(row.id)}">${isCached ? 'Saved ✓' : 'Save'}</button>`
                : '<span>—</span>';
              return `<tr>
                <td class="lb-rank">#${row.rank}</td>
                <td>${escapeHtml(row.nickname)}</td>
                <td><strong>${row.finalDiameterCm.toFixed(1)} cm</strong></td>
                <td>${row.points}</td>
                <td>${gradeName(row.grade)}</td>
                <td>${formatClock(row.elapsedSec)}</td>
                <td class="lb-actions-cell">${ghostBtns}</td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>`;

    for (const btn of lbTableWrapEl.querySelectorAll<HTMLButtonElement>('[data-race-global-ghost]')) {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.raceGlobalGhost;
        if (!id) return;
        btn.disabled = true;
        btn.textContent = 'Loading...';
        try {
          const replay = await online.downloadAndCacheGhost(id);
          await playFromMenu(replay.levelId, replay);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Failed to load ghost', 'knockoff');
          btn.disabled = false;
          btn.textContent = 'Race';
        }
      });
    }

    for (const btn of lbTableWrapEl.querySelectorAll<HTMLButtonElement>('[data-save-global-ghost]')) {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.saveGlobalGhost;
        if (!id) return;
        btn.disabled = true;
        try {
          await online.downloadAndCacheGhost(id);
          btn.textContent = 'Saved ✓';
          const count = (await online.ghostStore.list()).length;
          lbOfflineCountEl.textContent = String(count);
          showToast('Saved. You can race it without a connection.', 'goal');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Could not save ghost', 'knockoff');
          btn.disabled = false;
        }
      });
    }
  };

  /** The size of the bundle grows on the screen once more, then the stamp lands. */
  const countUp = (from: number, to: number, hasWon: boolean) => {
    const mine = resultsShownAt;
    const show = (cm: number) => resultsSizeEl.replaceChildren(cm.toFixed(1), h('small', {}, ' cm'));
    const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    show(isStill ? to : from);
    const tick = () => {
      if (currentScreen !== 'results' || mine !== resultsShownAt) return show(to);
      const t = Math.min(1, (performance.now() - mine) / COUNT_UP_MS);
      show(from + (to - from) * (1 - (1 - t) ** 3));
      if (t < 1) return void requestAnimationFrame(tick);
      // The stamp lands, and then the buttons rain.
      game.sound.playUi('confirm');
      if (hasWon) vfx.spawnConfettiBurst(40);
    };
    if (!isStill) requestAnimationFrame(tick);
  };

  handleResultsDisplay = (summary: MissionResultSummary) => {
    lastFinishedSummary = summary;
    const finalSnap = game.getSnapshot();
    // Test plays from the editor would push real ghosts out of the vault.
    if (testPlayLevelId === null) void online.finalizeRecording(summary, finalSnap, currentNickname, onlineCharacterId(selectedCharacterId));
    resultsNickInput.value = currentNickname;
    const ranked = isOnlineLevel(summary.levelId);
    resultsSubmitStatusEl.textContent = ranked
      ? 'Saved on this device. Send it to the score list to show it to everyone.'
      : `Saved on this device. The score list has these levels: ${onlineMissions.map((m) => m.name).join(', ')}.`;
    scoreFormEl.hidden = !ranked;
    resultsSubmitStatusEl.className = 'results-submit-status';
    submitScoreBtn.disabled = !ranked;

    if (lastMpStandings && lastMpStandings.length > 0) {
      resultsMpPodiumEl.classList.add('visible');
      resultsMpPodiumEl.innerHTML = `
        <h3 class="section-label">Who was biggest?</h3>
        <ul class="results-list">
          ${lastMpStandings
            .map(
              (s) =>
                `<li><strong>#${safeInt(s.rank, 1)} ${escapeHtml(String(s.nickname))}</strong> · ${(Number.isFinite(Number(s.diameterCm)) ? Number(s.diameterCm) : 12).toFixed(1)} cm · ${safeInt(s.points, 0)} pts (${safeInt(s.collectedCount, 0)} things)</li>`,
            )
            .join('')}
        </ul>`;
    } else {
      resultsMpPodiumEl.classList.remove('visible');
      resultsMpPodiumEl.replaceChildren();
    }
    // Persist best grade, best size, and discovered easter eggs
    const prevGrade = progress.bestGradeByLevel[summary.levelId];
    if (!prevGrade || GRADE_RANK[summary.grade] > GRADE_RANK[prevGrade]) {
      progress.bestGradeByLevel[summary.levelId] = summary.grade;
    }
    const prevDia = progress.bestDiameterByLevel[summary.levelId] ?? 0;
    if (summary.finalDiameterCm > prevDia) {
      progress.bestDiameterByLevel[summary.levelId] = Number(summary.finalDiameterCm.toFixed(1));
    }
    for (const egg of testPlayLevelId === null ? summary.easterEggsFound : []) {
      // The counter shows the five relics of the story; relics of packs only count in the run.
      if (egg.objectId.startsWith('story:') && !progress.discoveredEasterEggs.includes(egg.objectId)) {
        progress.discoveredEasterEggs.push(egg.objectId);
      }
    }
    saveStoryProgress(progress);

    const lvl = game.registry.getLevel(summary.levelId);
    resultsGradeEl.textContent = gradeName(summary.grade);
    resultsGradeEl.classList.toggle('retry', !summary.success);
    resultsKickerEl.textContent = summary.success ? 'Bundle delivered!' : `The goal was ${summary.targetDiameterCm} cm`;
    resultsCard.classList.toggle('cloth-marigold', summary.success);
    resultsCard.classList.toggle('cloth-plum', !summary.success);
    resultsLevelNameEl.textContent = summary.levelName;
    resultsNovaLineEl.textContent = summary.success
      ? (lvl?.story?.successLine ?? 'Selvedge: "Good bundle. The workshop can work with this."')
      : (lvl?.story?.retryLine ?? 'Selvedge: "Loose stitching. Roll it again."');

    resultsStatsGridEl.innerHTML = [
      ['Goal', `${summary.targetDiameterCm} cm`],
      ['Points', `${summary.points}`],
      ['Things', `${summary.collectedCount} of ${summary.totalItems}`],
      ['Time', formatClock(summary.elapsedSec)],
      ['Explored', `${Math.round(summary.exploredRatio * 100)}%`],
      ['Power-ups', `${summary.powerUpsUsed}`],
    ]
      .map(([k, v]) => `<div class="result-stat-box"><span>${k}</span><strong>${v}</strong></div>`)
      .join('');

    resultsTopItemsEl.replaceChildren(
      ...(summary.topItems.length > 0
        ? summary.topItems.map((it) => h('li', {}, findThumbs.thumb('object', it.objectId), h('strong', {}, it.name), `${it.sizeCm.toFixed(1)} cm`))
        : [h('li', { class: 'empty' }, 'Nothing stuck this time.')]),
    );

    resultsEasterEggsEl.innerHTML =
      summary.easterEggsFound.length > 0
        ? summary.easterEggsFound
            .map((e) => `<li><strong>${escapeHtml(e.name)}</strong>: ${escapeHtml(e.nod)}</li>`)
            .join('')
        : '<li>None this time. Look on roofs and in corners.</li>';

    const curIdx = builtInMissions.findIndex((m) => m.id === summary.levelId);
    const nextMission = curIdx >= 0 ? builtInMissions[curIdx + 1] : undefined;
    nextMissionBtn.hidden = !nextMission;
    nextMissionBtn.dataset.nextLevelId = nextMission?.id ?? '';
    const main = testPlayLevelId !== null ? resultsEditorBtn : summary.success && nextMission ? nextMissionBtn : replayBtn;
    for (const btn of [nextMissionBtn, replayBtn, resultsEditorBtn]) {
      btn.classList.toggle('menu-btn-primary', btn === main);
      btn.toggleAttribute('data-main', btn === main);
    }
    resultsShownAt = performance.now();
    countUp(finalSnap.startDiameterCm, summary.finalDiameterCm, summary.success);

    setScreen('results');
  };

  // The mission screen: the cards are drawn when it opens, a choice only changes what is there, so keys keep their place.
  let shownPictureId = '';
  const showChoice = () => {
    for (const [list, chosen] of [[missionListEl, selectedLevelId], [characterListEl, selectedCharacterId]] as const) {
      for (const card of list.querySelectorAll<HTMLElement>('button[data-id]')) {
        card.classList.toggle('selected', card.dataset.id === chosen);
        card.setAttribute('aria-pressed', String(card.dataset.id === chosen));
      }
    }
    const { level } = allMissions().find((m) => m.level.id === selectedLevelId) ?? allMissions()[0]!;
    if (shownPictureId !== level.id) briefingPictureEl.replaceChildren(levelPicture(level, mods.lookup));
    shownPictureId = level.id;
    briefingTitleEl.textContent = level.name;
    launchLineEl.textContent = level.name;
    briefingMetaEl.replaceChildren(
      ...[`Grow to ${level.targetDiameterCm} cm`, `${formatClock(level.timeLimitSec)} minutes`, `${progress.discoveredEasterEggs.length} of 5 secrets`].map((fact) =>
        h('span', { class: 'tag' }, fact),
      ),
    );
    briefingLinesEl.replaceChildren(...(level.story?.briefing ?? [level.description]).map((line) => h('p', {}, line)));
    characterBioEl.textContent = game.registry.getCharacter(selectedCharacterId)?.bio ?? '';
  };

  const renderSelectScreen = () => {
    // A level of the player may have changed under the same ID.
    shownPictureId = '';
    missionListEl.replaceChildren(
      ...allMissions().map(({ level, tag }) => {
        const grade = progress.bestGradeByLevel[level.id];
        const hasGrade = typeof grade === 'string' && Object.hasOwn(GRADE_RANK, grade) && grade !== 'TRY_AGAIN';
        return h(
          'button',
          {
            type: 'button',
            class: 'mission-card',
            'data-id': level.id,
            'data-testid': `mission-card-${level.id}`,
            onclick: () => {
              selectedLevelId = level.id;
              game.sound.playUi('click');
              showChoice();
            },
          },
          levelPicture(level, mods.lookup),
          h('span', { class: 'mission-chapter-tag' }, tag),
          hasGrade ? h('span', { class: 'mission-grade-badge', 'aria-label': `Best grade ${grade}` }, grade) : null,
          h('span', { class: 'mission-card-name' }, level.name),
          h('span', { class: 'mission-card-meta' }, `${level.targetDiameterCm} cm`),
          h('span', { class: 'chosen-mark' }, icon('check')),
        );
      }),
    );
    characterListEl.replaceChildren(
      ...game.registry.getAllCharacters().map((ch) =>
        h(
          'button',
          {
            type: 'button',
            class: 'char-card',
            'data-id': ch.id,
            'data-testid': `char-card-${ch.id}`,
            onclick: () => {
              game.sound.playUi('click');
              void chooseCharacter(ch.id).then(showChoice);
              showChoice();
            },
          },
          crewThumbs.thumb('character', ch.id),
          h('span', { class: 'char-card-name' }, ch.name),
          h('span', { class: 'chosen-mark' }, icon('check')),
        ),
      ),
    );
    showChoice();
  };

  // Populate Credits Modal dynamically from registered packs & tracks
  const renderCredits = () => {
    const packs = game.registry.getPacks();
    const chars = game.registry.getAllCharacters();
    const tracks = game.music.getRecordedTracks();
    const packTracks = game.music.getPlaylist().filter((t) => t.source === 'pack');
    creditsContentEl.innerHTML = `
      <div>
        <h3 class="section-label">Made for this game</h3>
        <p>Models, crew, levels, sounds and pictures are original and free for everyone (CC0 1.0). No assets of other games.</p>
      </div>
      <div>
        <h3 class="section-label">Letters</h3>
        <p>Mochiy Pop One by FONTDASU, and M PLUS Rounded 1c by Coji Morishita and the M+ Fonts Project. Both under the SIL Open Font License 1.1.</p>
      </div>
      <div>
        <h3 class="section-label">Photos</h3>
        <p>The realistic style uses CC0 textures from ambientCG.com.</p>
      </div>
      <div>
        <h3 class="section-label">Packs</h3>
        <p>${packs.map((p) => `${escapeHtml(p.name)} ${escapeHtml(p.version)} (${escapeHtml(p.license)})`).join(', ')}. The gallery names the author of every pack you add.</p>
      </div>
      <div>
        <h3 class="section-label">Crew</h3>
        <p>${chars.map((c) => `${escapeHtml(c.name)} (${escapeHtml(c.license)})`).join(', ')}</p>
      </div>
      <div>
        <h3 class="section-label">Music</h3>
        <ul data-testid="music-credits">
          ${tracks
            .map(
              (t) =>
                `<li>&ldquo;<a href="${escapeHtml(t.sourceUrl)}" target="_blank" rel="noopener">${escapeHtml(t.title)}</a>&rdquo; ${escapeHtml(t.artist)}, <a href="${escapeHtml(t.licenseUrl)}" target="_blank" rel="noopener">${escapeHtml(t.license)}</a></li>`,
            )
            .join('')}
          ${packTracks.map((t) => `<li>&ldquo;${escapeHtml(t.title)}&rdquo; ${escapeHtml(t.artist)}, ${escapeHtml(t.license)}</li>`).join('')}
        </ul>
        <p>Loudness and file size were changed, and long tracks were shortened.</p>
      </div>
    `;
  };

  // Sync Options & Music UI
  const refreshAudioUi = () => {
    const settings = game.sound.getSettings();
    setIcon(muteBtn, settings.muted ? 'silent' : 'sound', settings.muted ? 'Turn sound on' : 'Turn sound off');
    optMuteBtn.setAttribute('aria-checked', String(!settings.muted));
    optSfxSlider.value = String(Math.round(settings.sfxVolume * 100));
    optSfxVal.textContent = `${Math.round(settings.sfxVolume * 100)}%`;
    optMusicSlider.value = String(Math.round(settings.musicVolume * 100));
    optMusicVal.textContent = `${Math.round(settings.musicVolume * 100)}%`;

    const tracks = game.music.getPlaylist();
    const cur = game.music.getCurrentTrack();
    const options = tracks.map((t) => {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.selected = t.id === cur?.id;
      opt.textContent = `${t.title}${t.source === 'local' ? ' (yours)' : ''}`;
      return opt;
    });
    trackSelectEl.replaceChildren(...options);
    const isPlaying = game.music.isPlaybackDesired();
    setIcon(musicPlayBtn, isPlaying ? 'pause' : 'play', isPlaying ? 'Pause music' : 'Play music');
    optMinimapRotateBtn.textContent = minimapRotateWithCamera ? 'Turns with you' : 'North is up';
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
    // The next level without a grade; after the last one the first again.
    selectedLevelId = (builtInMissions.find((m) => (progress.bestGradeByLevel[m.id] ?? 'TRY_AGAIN') === 'TRY_AGAIN') ?? builtInMissions[0]!).id;
    setScreen('select');
  });
  mustEl('btn-multiplayer').addEventListener('click', () => {
    game.sound.unlock();
    game.sound.playUi('confirm');
    setScreen('multiplayer');
  });
  mustEl('btn-leaderboard').addEventListener('click', () => {
    game.sound.playUi('click');
    lbSelectedLevelId = selectedLevelId;
    lbActiveTab = 'global';
    setModal('leaderboard');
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

  mustEl('btn-gallery').addEventListener('click', () => {
    game.sound.playUi('click');
    void openModScreen('gallery');
  });
  for (const id of ['btn-library', 'btn-pause-library']) {
    mustEl(id).addEventListener('click', () => {
      game.sound.playUi('click');
      void openLibrary();
    });
  }
  mustEl('btn-editor').addEventListener('click', () => {
    game.sound.playUi('click');
    void openModScreen('editor');
  });
  for (const id of ['btn-customize', 'btn-select-customize']) {
    mustEl(id).addEventListener('click', () => {
      game.sound.playUi('click');
      void openModScreen('customize');
    });
  }
  for (const btn of [pauseEditorBtn, resultsEditorBtn]) {
    btn.addEventListener('click', () => {
      const levelId = testPlayLevelId;
      game.sound.playUi('back');
      void openModScreen('editor', levelId ?? undefined);
    });
  }
  optStyleSelect.addEventListener('change', () => void chooseStyle(optStyleSelect.value));

  // Select buttons
  mustEl('btn-select-back').addEventListener('click', () => {
    game.sound.playUi('back');
    setScreen('splash');
  });
  mustEl('btn-launch-mission').addEventListener('click', () => {
    void playFromMenu(selectedLevelId);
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
    refreshAudioUi();
  });
  resetBtn.addEventListener('click', () => {
    if (online.isInLiveMultiplayerMatch()) {
      showToast('A match with others cannot start again.', 'knockoff');
      return;
    }
    game.sound.playUi('click');
    vfx.clear();
    game.reset();
    showToast('From the start!', 'pickup');
  });

  // Pause buttons
  mustEl('btn-resume').addEventListener('click', () => togglePause());
  mustEl('btn-automap-reset').addEventListener('click', () => {
    game.sound.playUi('click');
    game.resetAutomapView();
  });
  mustEl('btn-pause-restart').addEventListener('click', () => {
    if (online.isInLiveMultiplayerMatch()) {
      showToast('A match with others cannot start again.', 'knockoff');
      return;
    }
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
    if (online.isInMultiplayerRoom()) online.leaveRoom();
    setScreen('select');
  });
  mustEl('btn-pause-splash').addEventListener('click', () => {
    game.sound.playUi('back');
    if (online.isInMultiplayerRoom()) online.leaveRoom();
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
  replayBtn.addEventListener('click', () => {
    void playFromMenu(selectedLevelId);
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
  // Multiplayer Lobby buttons
  mustEl('btn-mp-back').addEventListener('click', () => {
    game.sound.playUi('back');
    setScreen('splash');
  });
  mpNicknameInput.addEventListener('change', () => {
    currentNickname = saveNickname(mpNicknameInput.value);
    mpNicknameInput.value = currentNickname;
    resultsNickInput.value = currentNickname;
  });
  mpLevelSelect.addEventListener('change', () => {
    selectedLevelId = mpLevelSelect.value;
    showMpLevel();
    if (online.isInMultiplayerRoom() && online.getMultiplayerState().isHost) {
      online.setRoomLevel(selectedLevelId);
    }
  });
  const doJoinRoom = async (roomCode?: string) => {
    currentNickname = saveNickname(mpNicknameInput.value || currentNickname);
    mpNicknameInput.value = currentNickname;
    resultsNickInput.value = currentNickname;
    const mode = (mpTransportSelect.value as RoomTransportMode) || 'auto';
    mpStatusNoteEl.textContent = 'Connecting';
    try {
      const st = await online.joinRoom({
        roomCode,
        nickname: currentNickname,
        characterId: onlineCharacterId(selectedCharacterId),
        levelId: mpLevelSelect.value || onlineMissions[0]!.id,
        transportMode: mode,
      });
      mpRoomCodeInput.value = st.roomCode;
      renderMultiplayerLobby(st);
    } catch (err) {
      mpStatusNoteEl.textContent = err instanceof Error ? err.message : 'That did not work. Check the code and try again.';
    }
  };
  mpCreateBtn.addEventListener('click', () => {
    game.sound.unlock();
    game.sound.playUi('confirm');
    void doJoinRoom();
  });
  mustEl('btn-mp-join').addEventListener('click', () => {
    game.sound.unlock();
    game.sound.playUi('confirm');
    const code = normalizeRoomCode(mpRoomCodeInput.value);
    if (!code) {
      mpStatusNoteEl.textContent = 'A room code has 4 to 10 letters or numbers.';
      return;
    }
    void doJoinRoom(code);
  });
  mpCopyLinkBtn.addEventListener('click', async () => {
    const code = online.getMultiplayerState().roomCode;
    if (!code) return;
    const invite = `${window.location.origin}/?room=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(invite);
      showToast('Invite copied. Send it to a friend.', 'goal');
    } catch {
      mpStatusNoteEl.textContent = `Send this link: ${invite}`;
    }
  });
  mpStartBtn.addEventListener('click', () => {
    const lvlId = mpLevelSelect.value || selectedLevelId;
    const lvl = game.registry.getLevel(lvlId);
    game.sound.unlock();
    game.sound.playUi('confirm');
    if (online.getMultiplayerState().matchState === 'ended') {
      online.requestRematch(lvlId, lvl?.timeLimitSec ?? 180);
    } else {
      online.startRoomMatch(lvlId, lvl?.timeLimitSec ?? 180);
    }
  });
  mpLeaveBtn.addEventListener('click', () => {
    game.sound.playUi('back');
    online.leaveRoom();
    renderMultiplayerLobby(online.getMultiplayerState());
  });

  // Leaderboard Modal & Results Online Buttons
  mustEl('btn-lb-close').addEventListener('click', () => {
    game.sound.playUi('back');
    setModal('none');
  });
  lbTabGlobalBtn.addEventListener('click', () => {
    lbActiveTab = 'global';
    void renderLeaderboardModal();
  });
  lbTabOfflineBtn.addEventListener('click', () => {
    lbActiveTab = 'offline';
    void renderLeaderboardModal();
  });
  mustEl('btn-results-leaderboard').addEventListener('click', () => {
    lbSelectedLevelId = lastFinishedSummary?.levelId ?? selectedLevelId;
    lbActiveTab = 'global';
    setModal('leaderboard');
  });
  raceOwnGhostBtn.addEventListener('click', async () => {
    const ghost = online.getLastCompletedGhost();
    if (!ghost) {
      showToast('There is no ghost yet. Finish a run first.', 'knockoff');
      return;
    }
    await playFromMenu(ghost.levelId, ghost);
  });
  submitScoreBtn.addEventListener('click', async () => {
    if (!lastFinishedSummary) return;
    currentNickname = saveNickname(resultsNickInput.value || currentNickname);
    resultsNickInput.value = currentNickname;
    mpNicknameInput.value = currentNickname;
    submitScoreBtn.disabled = true;
    resultsSubmitStatusEl.textContent = 'Sending';
    resultsSubmitStatusEl.className = 'results-submit-status';

    const ghost = online.getLastCompletedGhost();
    if (ghost) {
      ghost.nickname = currentNickname;
      await online.ghostStore.save(ghost);
    }
    const res = await online.submitGlobalScore({
      levelId: lastFinishedSummary.levelId,
      nickname: currentNickname,
      characterId: onlineCharacterId(selectedCharacterId),
      finalDiameterCm: lastFinishedSummary.finalDiameterCm,
      points: lastFinishedSummary.points,
      collectedCount: lastFinishedSummary.collectedCount,
      easterEggsFoundCount: lastFinishedSummary.easterEggsFound.length,
      elapsedSec: lastFinishedSummary.elapsedSec,
      mode: lastMpStandings ? 'multiplayer' : 'single',
      ghost,
    });
    if (res.ok) {
      resultsSubmitStatusEl.textContent = `Sent! ${res.score.nickname} is number ${res.rank} with ${res.score.finalDiameterCm.toFixed(1)} cm.`;
      resultsSubmitStatusEl.className = 'results-submit-status success';
      showToast(`Number ${res.rank} on the score list!`, 'goal');
    } else {
      resultsSubmitStatusEl.textContent = `Not sent: ${res.error}`;
      resultsSubmitStatusEl.className = 'results-submit-status error';
      submitScoreBtn.disabled = false;
    }
  });

  optMuteBtn.addEventListener('click', () => {
    game.sound.setMuted(!game.sound.isMuted());
    refreshAudioUi();
  });
  optSfxSlider.addEventListener('input', () => {
    game.sound.setSfxVolume(Number(optSfxSlider.value) / 100);
    refreshAudioUi();
  });
  optMusicSlider.addEventListener('input', () => {
    game.sound.setMusicVolume(Number(optMusicSlider.value) / 100);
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
    const chosen = localMusicInput.files.length;
    const added = game.music.addLocalFiles(localMusicInput.files);
    refreshAudioUi();
    // When a file was left out, that message stays on the screen.
    if (added.length === chosen) showToast(chosen > 1 ? `${chosen} of your tracks added.` : 'Your track is added.', 'goal');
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

  window.addEventListener('pointerdown', () => useInput('pointer'), true);
  window.addEventListener('keydown', () => useInput('keyboard'), true);
  const ARROWS: Partial<Record<string, MoveDirection>> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
  window.addEventListener('keydown', (e) => {
    // The collection and the editor take some keys for themselves.
    if (e.defaultPrevented) return;
    if (isCovered) return e.preventDefault();
    const focused = document.activeElement;
    const inField = focused?.matches('input, select, textarea') ?? false;

    if (e.code === 'Escape') {
      if (e.repeat) return;
      // The first Escape leaves a text field, the next one the screen.
      if (focused instanceof HTMLInputElement && fieldKeeps(focused, 'left') && focused.type !== 'range') focused.blur();
      else goBack();
      return;
    }

    if ((e.code === 'Enter' || e.code === 'Space') && !inField && (e.repeat || isResultFresh())) {
      e.preventDefault();
      return;
    }

    const dir = ARROWS[e.code];
    if (dir && currentRoot()) {
      if (currentScreen === 'paused' && activeModal === 'none' && !reachable(screenPause).includes(focused as HTMLElement)) {
        game.orbitAutomap({ left: -0.18, right: 0.18, up: 0, down: 0 }[dir], { left: 0, right: 0, up: 0.12, down: -0.12 }[dir], 0);
        return;
      }
      if (fieldKeeps(focused, dir)) return;
      e.preventDefault();
      step(dir);
      return;
    }
    if (inField || activeModal !== 'none') return;

    if (e.code === 'KeyP' && (currentScreen === 'playing' || currentScreen === 'paused')) togglePause();
    else if (currentScreen === 'playing' && e.code === 'Enter') {
      const snap = game.getSnapshot();
      if (snap.goalReached && !snap.missionEnded) {
        // Without this the same key press would use the button that gets the focus on the result screen.
        e.preventDefault();
        game.sound.playUi('confirm');
        game.finishMissionNow(false);
      }
    } else if (currentScreen === 'paused') {
      if (e.code === 'Equal' || e.code === 'NumpadAdd') game.orbitAutomap(0, 0, 0.16);
      else if (e.code === 'Minus' || e.code === 'NumpadSubtract') game.orbitAutomap(0, 0, -0.16);
    }
  });

  // Phones end a page in the background without any other notice.
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && library.save());
  window.addEventListener('pagehide', () => library.save());
  window.addEventListener('resize', syncTouchOverlayVisibility);
  window.addEventListener('beforeunload', () => {
    window.removeEventListener('resize', syncTouchOverlayVisibility);
    online.leaveRoom();
    game.destroy();
  });

  await game.start();
  await mods.init();
  refreshStyleSelect();
  if (!mods.incomplete) {
    await chooseCharacter(prefs.characterId);
    if (prefs.skinId !== game.sceneRenderer.getActiveBallSkinId()) await chooseSkin(prefs.skinId);
    // Not awaited: the game starts in low-poly and changes when the photos have loaded.
    if (prefs.style !== LOW_POLY) void chooseStyle(prefs.style);
  } else {
    // Choices from packs that are there still work; the others come back when their pack does.
    await chooseCharacter(prefs.characterId, false);
    if (game.registry.getBallSkin(prefs.skinId)) await chooseSkin(prefs.skinId, false);
    if (game.registry.getTexturePack(prefs.style)) void chooseStyle(prefs.style);
    showToast(
      mods.safeMode
        ? 'The last start did not finish, so your packs are off this time. See Gallery, My packs.'
        : 'A part of the game did not load. See Gallery, Packs.',
      'knockoff',
    );
  }
  // Five seconds of drawn frames without a crash: the mods are fine.
  let stableMs = 0;
  let lastFrame = performance.now();
  const watchFrames = (now: number) => {
    stableMs += Math.min(250, now - lastFrame);
    lastFrame = now;
    if (stableMs < 5000) requestAnimationFrame(watchFrames);
    else mods.markStable();
  };
  requestAnimationFrame(watchFrames);
  refreshAudioUi();
  renderSelectScreen();

  // Deep-link invite support: ?room=CODE opens Multiplayer Lobby pre-filled!
  const urlRoomParam = new URLSearchParams(window.location.search).get('room');
  const inviteCode = urlRoomParam ? normalizeRoomCode(urlRoomParam) : null;
  if (inviteCode) {
    mpRoomCodeInput.value = inviteCode;
    setScreen('multiplayer');
    mpStatusNoteEl.textContent = `A friend invites you to room ${inviteCode}. Press Join.`;
  }
  // Without an invite nothing happens here: the menu already works while mods load, and the player may be in it.

  window.__KATAMARI__ = {
    version: appVersion,
    getScreen: () => currentScreen,
    getSnapshot: () => game.getSnapshot(),
    getExplorationStats: () => game.getExplorationGrid().getStats(),
    getAutomapState: () => game.getAutomapState(),
    getAudioLog: () => game.sound.getAudioLog(),
    getAudioOutput: () => ({
      state: game.sound.getAudioContext()?.state ?? 'none',
      peak: game.sound.getOutputPeak(),
      musicPlaying: game.music.isPlaying(),
    }),
    getResultsSummary: () => game.getResultsSummary(),
    getShownItemId: () => game.sceneRenderer.getShownItemId(),
    startMission,
    selectCharacter: chooseCharacter,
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
    photoView: (view) => {
      game.sceneRenderer.cameraController.photo = view;
    },
    placeBall: (x, z, yaw, diameterCm) => {
      if (isOnlineLevel(game.simulation.level.id)) throw new Error('This level has a score list.');
      game.simulation.placeBall(x, z, yaw, diameterCm);
      game.sceneRenderer.cameraController.reset();
    },
    getRenderStats: () => game.sceneRenderer.lastDraw,
    openMultiplayer: () => setScreen('multiplayer'),
    openLeaderboard: async () => {
      lbSelectedLevelId = selectedLevelId;
      lbActiveTab = 'global';
      setModal('leaderboard');
      await renderLeaderboardModal();
    },
    getMultiplayerState: () => online.getMultiplayerState(),
    getGhostState: () => online.getGhostTelemetry(game.getSnapshot().diameterCm),
    listOfflineGhosts: (levelId?: string) => online.ghostStore.list(levelId),
    startGhostRace: async (ghostId: string) => {
      const replay = await online.ghostStore.get(ghostId);
      if (!replay) throw new Error(`Offline ghost "${ghostId}" not found.`);
      return startMission(replay.levelId, selectedCharacterId, replay);
    },
    joinRoomDirect: (opts) =>
      online.joinRoom({
        roomCode: opts.roomCode,
        nickname: opts.nickname,
        characterId: onlineCharacterId(selectedCharacterId),
        levelId: opts.levelId ?? (isOnlineLevel(selectedLevelId) ? selectedLevelId : onlineMissions[0]!.id),
        transportMode: opts.transportMode ?? 'auto',
        p2pSignaling: opts.p2pSignaling,
        simulateP2pFailure: opts.simulateP2pFailure,
      }),
    startRoomMatchDirect: () => {
      const st = online.getMultiplayerState();
      const lvl = game.registry.getLevel(st.levelId);
      online.startRoomMatch(st.levelId, lvl?.timeLimitSec ?? 180);
    },
    leaveRoomDirect: () => online.leaveRoom(),
    openScreen: openModScreen,
    setVisualStyle: chooseStyle,
    getModsState: () => ({
      modules: mods.builtIns.map((b) => b.bundle.manifest.id),
      failedModules: mods.failedModules.map((f) => f.module.id),
      packs: mods.installed.map((p) => `${p.stored.name}@${p.stored.version}`),
      broken: mods.broken.map((b) => b.name),
      levels: mods.levels.map((l) => l.id),
      characters: mods.characters.map((c) => c.id),
      persistent: mods.persistent,
      safeMode: mods.safeMode,
      characterId: selectedCharacterId,
      skinId: game.sceneRenderer.getActiveBallSkinId(),
      style: game.sceneRenderer.getVisualStyle(),
    }),
  };
}

void bootstrap();
