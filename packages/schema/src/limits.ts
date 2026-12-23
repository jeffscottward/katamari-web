const KB = 1024;
const MB = 1024 * KB;

/**
 * Limits of the pack safety gate. Raising one is safe. Installed packs are checked again at
 * every start, so lowering one can switch off packs that players already have.
 */
export const PACK_LIMITS = {
  downloadBytes: 12 * MB,
  unpackedBytes: 40 * MB,
  files: 1000,
  manifestBytes: 64 * KB,
  jsonBytes: 512 * KB,
  modelBytes: 3 * MB,
  imageBytes: 1.5 * MB,
  imageSide: 1024,
  packPixels: 32_000_000,
  modelNodes: 512,
  modelPrimitives: 256,
  modelVertices: 100_000,
  levelPlacements: 1500,
  levelSurfaces: 400,
  levelScenery: 600,
  levelGround: 300,
  /** Painted lines are cut into pieces: one for each dash, or each 0.7 m. */
  levelLinePieces: 20_000,
  /** Vertices counted for a scenery model whose pack is not at hand. */
  unknownSceneryVertices: 3_000,
  levelSideM: 200,
  levelTimeSec: 3600,
  levelPrimitives: 20_000,
  levelVertices: 3_000_000,
  installedPacks: 30,
  installedBytes: 100 * MB,
} as const;

/** ID prefixes and pack IDs that belong to the game or to the player's own content. */
export const RESERVED_PACK_IDS: ReadonlySet<string> = new Set([
  'bundlebop',
  'bundlebop-pack',
  'starter',
  'story',
  'level',
  'local',
  'realistic',
  'living-room',
  'level-living-room',
  'pack-starter',
  'pack-story',
]);
