import { BUNDLEBOP_CHARACTER_IDS } from '@jeffscottward/bundlebop-pack/meta';
import { LIVING_ROOM_LEVEL } from '@jeffscottward/katamari-level-living-room';
import { buildLevelScoreCatalog } from '@jeffscottward/katamari-net';
import { STARTER_CHARACTERS, STARTER_OBJECTS } from '@jeffscottward/katamari-pack-starter/meta';
import { STORY_CHARACTERS, STORY_LEVELS, STORY_OBJECTS } from '@jeffscottward/katamari-pack-story/meta';

/**
 * Lightweight Worker level catalog imported strictly from metadata-only pack exports
 * (zero embedded GLTF JSON, keeping the Cloudflare Free Tier bundle tiny and fast).
 */
export const WORKER_CATALOG = buildLevelScoreCatalog(
  [...STORY_LEVELS, LIVING_ROOM_LEVEL],
  [...STARTER_OBJECTS, ...STORY_OBJECTS],
  [...BUNDLEBOP_CHARACTER_IDS, ...[...STARTER_CHARACTERS, ...STORY_CHARACTERS].map((c) => c.id)],
);
