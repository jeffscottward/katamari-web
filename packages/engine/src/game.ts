import { KatamariControls } from '@jeffscottward/katamari-controls';
import type { UiActionFrame } from '@jeffscottward/katamari-controls';
import type { CharacterRegion } from '@jeffscottward/katamari-schema';
import type { ContentPackBundle } from './content/registry.js';
import { ContentRegistry } from './content/registry.js';
import { MusicPlayer, type RecordedTrack } from './audio/music-player.js';
import { SoundEngine } from './audio/sound-engine.js';
import type { AutomapViewState } from './render/automap-scene.js';
import type { ItemView } from './render/item-stage.js';
import type {
  GhostVisualState,
  RemotePlayerVisualState,
  ShowroomSubjects,
  ThumbnailKind,
} from './render/scene.js';
import { KatamariSceneRenderer } from './render/scene.js';
import type { ExplorationGrid } from './sim/exploration.js';
import type {
  KatamariSnapshot,
  MissionResultSummary,
  SimulationEvent,
} from './sim/simulation.js';
import { KatamariSimulation } from './sim/simulation.js';

export type GameMode = 'attract' | 'playing' | 'paused' | 'ended' | 'showroom';

export interface KatamariGameOptions {
  container: HTMLElement;
  packs: readonly ContentPackBundle[];
  levelId: string;
  characterId?: string;
  initialMode?: GameMode;
  onStateChange?: (snapshot: KatamariSnapshot, events: readonly SimulationEvent[]) => void;
  onUiActions?: (actions: UiActionFrame, dtSec: number) => void;
  /** Music of the game itself; the first track plays on the title screen. */
  soundtrack?: readonly RecordedTrack[];
  onAudioNotice?: (message: string) => void;
}

/**
 * High-level browser game host tying together modular packs, controls,
 * deterministic simulation, Three.js renderer + single-context 3D pause automap,
 * unified Web Audio SFX + recorded/local music player.
 */
export class KatamariGame {
  readonly registry = new ContentRegistry();
  readonly controls = new KatamariControls();
  readonly sound = new SoundEngine((objectId) => this.registry.getObject(objectId)?.sounds.pickup);
  readonly music: MusicPlayer;
  simulation: KatamariSimulation;
  readonly sceneRenderer: KatamariSceneRenderer;

  private readonly container: HTMLElement;
  private readonly onStateChange?: (
    snapshot: KatamariSnapshot,
    events: readonly SimulationEvent[],
  ) => void;
  private readonly onUiActions?: (actions: UiActionFrame, dtSec: number) => void;
  private mode: GameMode;
  private liveMultiplayer = false;
  private remotePlayers: readonly RemotePlayerVisualState[] = [];
  private ghostVisual: GhostVisualState | null = null;
  private activeCharacterId?: string;
  private rafId: number | null = null;
  private lastTimestampMs = 0;
  private resizeObserver: ResizeObserver | null = null;
  private unlockHandler: (() => void) | null = null;
  private visibilityHandler: (() => void) | null = null;
  private musicStarted = false;
  private disposed = false;
  private loadToken = 0;
  private isLoadingMission = false;
  /** Draws the level, but the clock and the ball wait: something still covers the start. */
  held = false;

  constructor(options: KatamariGameOptions) {
    this.container = options.container;
    this.onStateChange = options.onStateChange;
    this.onUiActions = options.onUiActions;
    this.mode = options.initialMode ?? 'playing';
    this.activeCharacterId = options.characterId;

    this.music = new MusicPlayer(this.sound, {
      recorded: options.soundtrack,
      onError: (msg) => options.onAudioNotice?.(msg),
    });

    for (const pack of options.packs) {
      this.registry.registerPack(pack);
    }

    this.music.setPackTracks(this.registry.getAllMusic());

    const level = this.registry.getLevel(options.levelId);
    if (!level) {
      throw new Error(`Level "${options.levelId}" not found in registered packs`);
    }

    this.simulation = new KatamariSimulation(level, this.registry);
    this.sceneRenderer = new KatamariSceneRenderer(this.container);
    this.controls.setGameplayEnabled(this.mode === 'playing');
  }

  async start(): Promise<void> {
    await this.sceneRenderer.loadLevel(
      this.simulation.level,
      this.simulation.items,
      this.registry,
      this.activeCharacterId,
    );
    if (this.disposed) return;

    this.controls.attachWindow(window);

    this.unlockHandler = () => {
      this.sound.unlock();
      // Browsers allow sound only after a tap, so the first one also starts the music.
      if (!this.musicStarted) {
        this.musicStarted = true;
        this.music.setPlaying(true);
      }
      this.music.unlock();
    };
    this.visibilityHandler = () => this.music.setPageHidden(document.hidden);
    document.addEventListener('visibilitychange', this.visibilityHandler);
    window.addEventListener('pointerdown', this.unlockHandler, { once: false, passive: true });
    window.addEventListener('keydown', this.unlockHandler, { once: false, passive: true });
    window.addEventListener('touchend', this.unlockHandler, { once: false, passive: true });

    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      this.sceneRenderer.resize(entry.contentRect.width, entry.contentRect.height);
    });
    this.resizeObserver.observe(this.container);

    // Render initial frame immediately
    const initialSnap = this.simulation.getSnapshot();
    if (this.mode === 'attract') {
      this.sceneRenderer.renderAttract(initialSnap, this.simulation.items, this.simulation.level, 1 / 60);
    } else {
      this.sceneRenderer.sync(initialSnap, this.simulation.items, [], this.simulation.level, 1 / 60);
    }
    this.onStateChange?.(initialSnap, []);

    this.lastTimestampMs = performance.now();
    const tick = (nowMs: number) => {
      if (this.disposed) return;
      const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimestampMs) / 1000));
      this.lastTimestampMs = nowMs;

      // Always poll gamepad menu/pause/orbit actions on every RAF tick
      const uiActions = this.controls.pollUiActions(dtSec);
      this.onUiActions?.(uiActions, dtSec);
      const itemAlone = this.sceneRenderer.isItemAlone();
      if (itemAlone) this.spinItem(uiActions.orbitX * 2.6 * dtSec);

      if (!this.isLoadingMission) {
        if (this.mode === 'playing' && !this.held) {
          const frame = this.controls.poll(dtSec);
          const events = this.simulation.update(dtSec, frame);
          const snap = this.simulation.getSnapshot();

          if (frame.dashCharging && !snap.dashActive) {
            this.sound.playDashChargeTick(snap.dashCharge, snap.elapsedSec);
          }
          this.sound.playEvents(events);
          this.sceneRenderer.syncRemotePlayers(this.remotePlayers, dtSec);
          this.sceneRenderer.syncGhostPlayer(this.ghostVisual, dtSec);
          this.sceneRenderer.sync(snap, this.simulation.items, events, this.simulation.level, dtSec);
          if (snap.missionEnded) {
            this.mode = 'ended';
            this.controls.setGameplayEnabled(false);
          }
          this.onStateChange?.(snap, events);
        } else if (this.mode === 'paused') {
          // In live multiplayer, pause overlay shows the 3D automap WITHOUT freezing simulation or room sync
          if (this.liveMultiplayer && !this.simulation.missionEnded) {
            const idleFrame = this.controls.poll(dtSec);
            const events = this.simulation.update(dtSec, {
              ...idleFrame,
              throttle: 0,
              turn: 0,
              strafe: 0,
              dashCharging: false,
              dashBurstTriggered: false,
              flip180Triggered: false,
            });
            this.sceneRenderer.syncRemotePlayers(this.remotePlayers, dtSec);
            this.sceneRenderer.syncGhostPlayer(this.ghostVisual, dtSec);
            const liveSnap = this.simulation.getSnapshot();
            this.onStateChange?.(liveSnap, events);
          }
          const wantsOrbit = Math.abs(uiActions.orbitX) > 0.01 || Math.abs(uiActions.orbitY) > 0.01 || uiActions.zoomDelta !== 0;
          if (wantsOrbit && !itemAlone) {
            this.sceneRenderer.automapScene.orbit(
              uiActions.orbitX * 2.1 * dtSec,
              uiActions.orbitY * 1.4 * dtSec,
              uiActions.zoomDelta * 1.2 * dtSec,
            );
          }
          const snap = this.simulation.getSnapshot();
          this.sceneRenderer.renderAutomap(
            this.simulation.level,
            snap,
            this.simulation.items,
            this.simulation.exploration,
            dtSec,
          );
        } else if (this.mode === 'attract') {
          const snap = this.simulation.getSnapshot();
          this.sceneRenderer.renderAttract(snap, this.simulation.items, this.simulation.level, dtSec);
        } else if (this.mode === 'showroom') {
          this.sceneRenderer.renderShowroom(dtSec);
        } else if (this.mode === 'ended' || this.mode === 'playing') {
          const snap = this.simulation.getSnapshot();
          this.sceneRenderer.sync(snap, this.simulation.items, [], this.simulation.level, dtSec);
        }
      }

      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  /** Loads any registered level/mission cleanly with race protection and optional character/mode. */
  async loadMission(
    levelId: string,
    opts?: {
      characterId?: string;
      mode?: GameMode;
      liveMultiplayer?: boolean;
      spawnSlot?: number;
      spawnTotal?: number;
    },
  ): Promise<KatamariSnapshot> {
    const level = this.registry.getLevel(levelId);
    if (!level) {
      throw new Error(`Level "${levelId}" not found in registered packs`);
    }
    // Throws for a level with unknown objects, before anything on screen changes.
    const nextSim = new KatamariSimulation(level, this.registry);
    const nextMode = opts?.mode ?? 'playing';
    // Before the models, so that a slow connection loads both at the same time.
    if (nextMode === 'playing') this.music.playFor(level.story?.musicTrackId ?? level.musicTrackId);
    const token = ++this.loadToken;
    this.isLoadingMission = true;
    this.controls.setGameplayEnabled(false);

    if (opts?.characterId) {
      this.activeCharacterId = opts.characterId;
    }

    if (typeof opts?.spawnSlot === 'number') {
      nextSim.setSpawnSlot(opts.spawnSlot, opts.spawnTotal ?? 4);
    }
    try {
      await this.sceneRenderer.loadLevel(level, nextSim.items, this.registry, this.activeCharacterId);
      if (token !== this.loadToken || this.disposed) {
        return this.simulation.getSnapshot();
      }
      this.simulation = nextSim;
      this.liveMultiplayer = Boolean(opts?.liveMultiplayer);
      this.remotePlayers = [];
      this.ghostVisual = null;
      this.sound.resetMissionState();
      this.sceneRenderer.clearFx();
      this.sceneRenderer.clearRemoteAndGhostVisuals();
      this.sceneRenderer.automapScene.resetView();
      this.sceneRenderer.automapScene.invalidate();
      this.controls.reset();
    } finally {
      if (token === this.loadToken) {
        this.isLoadingMission = false;
      }
    }

    this.setMode(nextMode);
    if (nextMode === 'playing') this.music.setPlaying(true);

    const snap = this.simulation.getSnapshot();
    if (nextMode === 'attract') {
      this.sceneRenderer.renderAttract(snap, this.simulation.items, this.simulation.level, 1 / 60);
    } else {
      this.sceneRenderer.sync(snap, this.simulation.items, [], this.simulation.level, 1 / 60);
    }
    this.onStateChange?.(snap, []);
    return snap;
  }

  async setCharacter(characterId: string): Promise<void> {
    this.activeCharacterId = characterId;
    await this.sceneRenderer.setCharacter(characterId, this.registry);
  }

  /** Adds or replaces a content pack while the game runs. Throws, and changes nothing, when it is not valid. */
  addPack(bundle: ContentPackBundle): void {
    this.registry.registerPack(bundle);
    this.sceneRenderer.evictScenery(bundle.manifest.id);
    const { objects = [], characters = [], ballSkins = [], texturePacks = [] } = bundle;
    this.packContentChanged([...objects, ...characters, ...ballSkins, ...texturePacks].map((d) => d.id));
  }

  removePack(packId: string): void {
    this.sceneRenderer.evictScenery(packId);
    this.packContentChanged(this.registry.unregisterPack(packId));
  }

  private packContentChanged(ids: string[]): void {
    this.sceneRenderer.evictModels(ids);
    this.music.setPackTracks(this.registry.getAllMusic());
    // What is on screen came from a pack that was replaced or is gone: load it again, or the default.
    const skin = this.sceneRenderer.getActiveBallSkinId();
    if (ids.includes(skin)) void this.setBallSkin(skin);
    const style = this.sceneRenderer.getVisualStyle();
    if (ids.includes(style)) void this.setVisualStyle(style);
  }

  setBallSkin(skinId: string): Promise<void> {
    return this.sceneRenderer.setBallSkin(skinId, this.registry);
  }

  /** `low-poly` or the ID of a registered texture pack. Returns materials that could not be loaded. */
  setVisualStyle(styleId: string): Promise<string[]> {
    return this.sceneRenderer.setVisualStyle(styleId, this.registry);
  }

  /** Shows a character and a ball on the customizer stage instead of the level. */
  showInShowroom(subjects: ShowroomSubjects): Promise<CharacterRegion[] | null> {
    if (this.mode !== 'showroom') this.setMode('showroom');
    return this.sceneRenderer.showInShowroom(subjects, this.registry);
  }

  renderThumbnail(kind: ThumbnailKind, id: string): Promise<string> {
    return this.sceneRenderer.renderThumbnail(kind, id, this.registry);
  }

  /** Shows one item, slowly turning, in a part of the screen; `null` ends it. See `ItemView`. */
  showItem(view: ItemView | null): void {
    this.sceneRenderer.showItem(view, this.registry);
  }

  spinItem(deltaRad: number): void {
    this.sceneRenderer.spinItem(deltaRad);
  }

  getMode(): GameMode {
    return this.mode;
  }

  setMode(mode: GameMode): void {
    if (this.mode === 'showroom' && mode !== 'showroom') this.sceneRenderer.leaveShowroom();
    const before = this.mode;
    this.mode = mode;
    this.controls.setGameplayEnabled(mode === 'playing');
    if (mode !== 'playing') {
      this.simulation.clearLatches();
    }
    this.music.setPausedForOverlay(mode === 'paused' && !this.liveMultiplayer);
    if (mode === 'attract' && (before === 'playing' || before === 'paused' || before === 'ended')) this.music.playFor();
    if (mode === 'paused') {
      this.sceneRenderer.automapScene.invalidate();
      const snap = this.simulation.getSnapshot();
      this.sceneRenderer.renderAutomap(
        this.simulation.level,
        snap,
        this.simulation.items,
        this.simulation.exploration,
        1 / 60,
      );
    }
  }

  finishMissionNow(forceEvenIfIncomplete = false): MissionResultSummary | null {
    const summary = this.simulation.finishMissionNow(forceEvenIfIncomplete);
    if (!summary) return null;
    const events = this.simulation.drainEvents();
    this.sound.playEvents(events);
    this.setMode('ended');
    const snap = this.simulation.getSnapshot();
    this.onStateChange?.(snap, events);
    return summary;
  }

  reset(): void {
    this.simulation.reset();
    this.sound.resetMissionState();
    this.sceneRenderer.clearFx();
    this.sceneRenderer.automapScene.invalidate();
    this.controls.reset();
    this.setMode('playing');
    const snap = this.simulation.getSnapshot();
    this.sceneRenderer.cameraController.reset();
    this.sceneRenderer.sync(snap, this.simulation.items, [], this.simulation.level, 1 / 60);
    this.onStateChange?.(snap, []);
  }

  setRemotePlayers(remotes: readonly RemotePlayerVisualState[]): void {
    this.remotePlayers = remotes;
  }

  setGhostVisual(ghost: GhostVisualState | null): void {
    this.ghostVisual = ghost;
  }

  setSpawnSlot(slotIndex: number, totalSlots = 4): void {
    this.simulation.setSpawnSlot(slotIndex, totalSlots);
  }

  markItemRemoteClaimed(instanceId: string): boolean {
    return this.simulation.markItemRemoteClaimed(instanceId);
  }

  revertRejectedItemClaim(instanceId: string): boolean {
    return this.simulation.revertRejectedItemClaim(instanceId);
  }

  getSnapshot(): KatamariSnapshot {
    return this.simulation.getSnapshot();
  }

  getExplorationGrid(): ExplorationGrid {
    return this.simulation.exploration;
  }

  getResultsSummary(): MissionResultSummary {
    return this.simulation.getResultsSummary();
  }

  getCameraYaw(): number {
    return this.sceneRenderer.cameraController.getYaw();
  }

  getAutomapState(): AutomapViewState {
    return this.sceneRenderer.getAutomapState(this.mode === 'paused');
  }

  orbitAutomap(deltaAzimuthRad: number, deltaElevationRad: number, deltaZoom = 0): void {
    this.sceneRenderer.automapScene.orbit(deltaAzimuthRad, deltaElevationRad, deltaZoom);
  }

  resetAutomapView(): void {
    this.sceneRenderer.automapScene.resetView();
  }

  destroy(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.unlockHandler) {
      window.removeEventListener('pointerdown', this.unlockHandler);
      window.removeEventListener('keydown', this.unlockHandler);
      window.removeEventListener('touchend', this.unlockHandler);
      this.unlockHandler = null;
    }
    if (this.visibilityHandler) document.removeEventListener('visibilitychange', this.visibilityHandler);
    this.resizeObserver?.disconnect();
    this.controls.detachWindow();
    this.music.dispose();
    this.sound.dispose();
    this.sceneRenderer.dispose();
  }
}
