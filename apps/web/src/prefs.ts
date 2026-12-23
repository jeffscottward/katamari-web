import { LOW_POLY } from '@jeffscottward/katamari-engine';

const KEY = 'katamari:prefs:v1';
export const DEFAULT_CHARACTER_ID = 'bundlebop:mopsy';
export const DEFAULT_SKIN_ID = 'bundlebop:quilt-ball';

export interface Prefs {
  characterId: string;
  skinId: string;
  /** "low-poly" or the ID of a texture pack. */
  style: string;
  /** Name put into exported levels and packs. */
  author: string;
}

const DEFAULTS: Prefs = {
  characterId: DEFAULT_CHARACTER_ID,
  skinId: DEFAULT_SKIN_ID,
  style: LOW_POLY,
  author: '',
};

export function loadPrefs(): Prefs {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Partial<Record<keyof Prefs, unknown>>;
    const out = { ...DEFAULTS };
    for (const key of Object.keys(DEFAULTS) as Array<keyof Prefs>) {
      const v = raw?.[key];
      if (typeof v === 'string' && v.length <= 80) out[key] = v;
    }
    return out;
  } catch {
    return { ...DEFAULTS };
  }
}

export function savePrefs(prefs: Prefs): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Storage is blocked: the choice lasts until the page is closed.
  }
}
