import type { ContentPackBundle } from '@jeffscottward/katamari-engine';
import manifest from '@jeffscottward/katamari-pack-realistic/pack.json' with { type: 'json' };
import photo from '@jeffscottward/katamari-pack-realistic/styles/photo.json' with { type: 'json' };
import type { KatamariPackManifest, KatamariTexturePackDef } from '@jeffscottward/katamari-schema';

// Only the addresses are part of the bundle. The browser loads the images when the style is first used.
const urls = import.meta.glob('../../../packages/pack-realistic/textures/*.jpg', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export const REALISTIC_STYLE_ID = photo.id;

export const REALISTIC_PACK: ContentPackBundle = {
  manifest: manifest as KatamariPackManifest,
  texturePacks: [photo as KatamariTexturePackDef],
  imageUrls: Object.fromEntries(Object.entries(urls).map(([p, url]) => [`textures/${p.split('/').pop()!}`, url])),
};
