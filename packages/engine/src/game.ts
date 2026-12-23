import { KatamariControls } from '@katamari/controls';
import type { ContentPackBundle } from './content/registry.js';
import { ContentRegistry } from './content/registry.js';
import { SoundEngine } from './audio/sound-engine.js';
import { KatamariSceneRenderer } from './render/scene.js';
import type { KatamariSnapshot, SimulationEvent } from './sim/simulation.js';
import { KatamariSimulation } from './sim/simulation.js';

export interface KatamariGameOptions {
  container: HTMLElement;
  packs: readonly ContentPackBundle[];
  levelId: string;
  onStateChange?: (snapshot: KatamariSnapshot, events: readonly SimulationEvent[]) => void;
}

/**
 * High-level browser game host tying together modular packs, controls,
 * deterministic simulation, Three.js renderer, and original Web Audio SFX.
 */
export class KatamariGame {
  readonly registry = new ContentRegistry();
  readonly controls = new KatamariControls();
  readonly sound = new SoundEngine();
  readonly simulation: KatamariSimulation;
  readonly sceneRenderer: KatamariSceneRenderer;

  private readonly container: HTMLElement;
  private readonly onStateChange?: (
    snapshot: KatamariSnapshot,
    events: readonly SimulationEvent[],
  ) => void;
  private rafId: number | null = null;
  private lastTimestampMs = 0;
  private resizeObserver: ResizeObserver | null = null;
  private unlockHandler: (() => void) | null = null;
  private disposed = false;

  constructor(options: KatamariGameOptions) {
    this.container = options.container;
    this.onStateChange = options.onStateChange;

    for (const pack of options.packs) {
      this.registry.registerPack(pack);
    }

    const level = this.registry.getLevel(options.levelId);
    if (!level) {
      throw new Error(`Level "${options.levelId}" not found in registered packs`);
    }

    this.simulation = new KatamariSimulation(level, this.registry);
    this.sceneRenderer = new KatamariSceneRenderer(this.container);
  }

  async start(): Promise<void> {
    await this.sceneRenderer.loadLevel(
      this.simulation.level,
      this.simulation.items,
      this.registry,
    );

    this.controls.attachWindow(window);

    this.unlockHandler = () => {
      this.sound.unlock();
    };
    window.addEventListener('pointerdown', this.unlockHandler, { once: false, passive: true });
    window.addEventListener('keydown', this.unlockHandler, { once: false, passive: true });

    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      this.sceneRenderer.resize(entry.contentRect.width, entry.contentRect.height);
    });
    this.resizeObserver.observe(this.container);

    // Render initial frame immediately
    const initialSnap = this.simulation.getSnapshot();
    this.sceneRenderer.sync(initialSnap, this.simulation.items, [], this.simulation.level, 1 / 60);
    this.onStateChange?.(initialSnap, []);

    this.lastTimestampMs = performance.now();
    const tick = (nowMs: number) => {
      if (this.disposed) return;
      const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimestampMs) / 1000));
      this.lastTimestampMs = nowMs;

      const frame = this.controls.poll(dtSec);
      const events = this.simulation.update(dtSec, frame);
      const snap = this.simulation.getSnapshot();

      this.sound.playEvents(events);
      this.sceneRenderer.sync(snap, this.simulation.items, events, this.simulation.level, dtSec);
      this.onStateChange?.(snap, events);

      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  reset(): void {
    this.simulation.reset();
    this.controls.reset();
    const snap = this.simulation.getSnapshot();
    this.sceneRenderer.cameraController.reset();
    this.sceneRenderer.sync(snap, this.simulation.items, [], this.simulation.level, 1 / 60);
    this.onStateChange?.(snap, []);
  }

  getSnapshot(): KatamariSnapshot {
    return this.simulation.getSnapshot();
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
      this.unlockHandler = null;
    }
    this.resizeObserver?.disconnect();
    this.controls.detachWindow();
    this.sound.dispose();
    this.sceneRenderer.dispose();
  }
}
