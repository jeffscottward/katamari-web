import type { KatamariLevelDef, KatamariPackManifest } from '@jeffscottward/katamari-schema';
import packManifestJson from '../pack.json' with { type: 'json' };
import livingRoomJson from '../levels/living-room.json' with { type: 'json' };

export const LIVING_ROOM_PACK_MANIFEST = packManifestJson as KatamariPackManifest;
export const LIVING_ROOM_LEVEL = livingRoomJson as KatamariLevelDef;

export interface LevelPackBundle {
  manifest: KatamariPackManifest;
  levels: readonly KatamariLevelDef[];
}

export const LIVING_ROOM_PACK: LevelPackBundle = {
  manifest: LIVING_ROOM_PACK_MANIFEST,
  levels: [LIVING_ROOM_LEVEL],
};
