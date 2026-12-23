import type { KatamariGame } from '@jeffscottward/katamari-engine';
import type { ModsService } from './mods-service.js';
import type { Prefs } from './prefs.js';

/** What the gallery, customizer and editor screens may ask of the app. */
export interface ScreenContext {
  game: KatamariGame;
  mods: ModsService;
  prefs: Prefs;
  toast: (text: string, variant?: 'pickup' | 'knockoff' | 'goal') => void;
  /** Leaves the screen and returns to the splash screen. */
  back: () => void;
  playLevel: (levelId: string) => Promise<void>;
  /** Starts a level from the editor; pause and results then offer a way back. */
  testPlay: (levelId: string) => Promise<void>;
  openEditor: (levelId?: string) => void;
  openCustomizer: (characterId?: string) => void;
  chooseCharacter: (id: string) => Promise<void>;
  chooseSkin: (id: string) => Promise<void>;
  chooseStyle: (id: string) => Promise<void>;
}

export interface AppScreen {
  open: (id?: string) => void;
  close: () => void;
}
