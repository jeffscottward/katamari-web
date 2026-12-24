import type { KatamariLevelDef, ObjectCost } from '@jeffscottward/katamari-schema';
import { h } from './dom.js';
import { drawLevelMap, fitLevel } from './level-map.js';

/** Photos of the stages, taken in the game. The file name is the level ID with `_` for `:`. */
const PHOTOS = import.meta.glob<string>('./level-pictures/*.webp', { eager: true, query: '?url', import: 'default' });

/** The photo of a level. Levels of players and of new packs have none; they show their map from above. */
export function levelPicture(level: KatamariLevelDef, lookup: (objectId: string) => ObjectCost | undefined): HTMLElement {
  const photo = PHOTOS[`./level-pictures/${level.id.replace(':', '_')}.webp`];
  if (photo) return h('img', { class: 'level-picture', src: photo, alt: '', width: 480, height: 300, decoding: 'async' });
  const canvas = h('canvas', { class: 'level-picture', width: 480, height: 300 });
  const c = canvas.getContext('2d');
  if (c) drawLevelMap(c, 480, 300, level, fitLevel(level, 480, 300), lookup);
  return canvas;
}
