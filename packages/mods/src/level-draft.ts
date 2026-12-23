import type { GateIssue, KatamariLevelDef, LevelSurfaceDef, ObjectCost } from '@jeffscottward/katamari-schema';
import {
  DEFAULT_PICKUP_RATIO,
  DEFAULT_VOLUME_FACTOR,
  checkLevel,
  diameterFromVolumeCm3,
  sphereVolumeCm3,
  validateLevel,
} from '@jeffscottward/katamari-schema';

/** IDs of content the player made on this device. */
export const LOCAL_PREFIX = 'local:';

export function newLocalId(kind: 'level' | 'char'): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `${LOCAL_PREFIX}${kind}-${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export interface RoomStyle {
  widthM: number;
  depthM: number;
  wallHeightM: number;
  floorColor: string;
  wallColor: string;
}

const ROOM_IDS = new Set(['room-floor', 'room-wall-n', 'room-wall-s', 'room-wall-w', 'room-wall-e']);
export const isRoomSurface = (s: LevelSurfaceDef) => ROOM_IDS.has(s.id);

/** A level that paints its own ground. Its floor and walls belong to that picture, so the editor leaves them alone. */
export const isStage = (level: KatamariLevelDef) => level.ground !== undefined;

/** Changes the height of a surface. The edge of a pond and the foot of a hill stay where they are; the rest stands on the floor. */
export function setSurfaceHeight(s: LevelSurfaceDef, heightM: number): void {
  const [, y] = s.position;
  const old = s.size[1];
  const middle = s.kind === 'pond' ? y + (old - heightM) / 2 : s.kind === 'hill' ? y + (heightM - old) / 2 : heightM / 2;
  s.size[1] = heightM;
  s.position[1] = Math.round(middle * 1e6) / 1e6;
}

/** Rebuilds floor, outer walls and bounds around the same centre. Everything the player placed is kept and moved inside the new room. */
export function applyRoom(level: KatamariLevelDef, room: RoomStyle): KatamariLevelDef {
  if (isStage(level)) return level;
  const { widthM: w, depthM: d, wallHeightM: h } = room;
  const cx = (level.bounds.minX + level.bounds.maxX) / 2;
  const cz = (level.bounds.minZ + level.bounds.maxZ) / 2;
  const tagOf = (id: string) => level.surfaces.find((s) => s.id === id)?.materialTag;
  const tagged = (s: LevelSurfaceDef, tag: string | undefined) => (tag ? { ...s, materialTag: tag } : s);
  const wall = (id: string, x: number, z: number, sx: number, sz: number): LevelSurfaceDef =>
    tagged(
      { id, kind: 'wall', position: [cx + x, h / 2, cz + z], size: [sx, h, sz], color: room.wallColor },
      tagOf('room-wall-n'),
    );
  const shell: LevelSurfaceDef[] = [
    tagged(
      { id: 'room-floor', kind: 'floor', position: [cx, -0.1, cz], size: [w, 0.2, d], color: room.floorColor },
      tagOf('room-floor'),
    ),
    wall('room-wall-n', 0, -d / 2 + 0.1, w, 0.2),
    wall('room-wall-s', 0, d / 2 - 0.1, w, 0.2),
    wall('room-wall-w', -w / 2 + 0.1, 0, 0.2, d),
    wall('room-wall-e', w / 2 - 0.1, 0, 0.2, d),
  ];
  const bounds = {
    minX: cx - w / 2 + 0.2,
    maxX: cx + w / 2 - 0.2,
    minZ: cz - d / 2 + 0.2,
    maxZ: cz + d / 2 - 0.2,
    wallHeight: h,
  };
  const move = ([x, y, z]: [number, number, number]): [number, number, number] => [
    Math.max(bounds.minX + 0.2, Math.min(bounds.maxX - 0.2, x)),
    y,
    Math.max(bounds.minZ + 0.2, Math.min(bounds.maxZ - 0.2, z)),
  ];
  return {
    ...level,
    bounds,
    surfaces: [...shell, ...level.surfaces.filter((s) => !isRoomSurface(s)).map((s) => ({ ...s, position: move(s.position) }))],
    placements: level.placements.map((p) => ({ ...p, position: move(p.position) })),
    playerSpawn: { ...level.playerSpawn, position: move(level.playerSpawn.position) },
  };
}

export function roomOf(level: KatamariLevelDef): RoomStyle {
  return {
    widthM: Math.round((level.bounds.maxX - level.bounds.minX + 0.4) * 10) / 10,
    depthM: Math.round((level.bounds.maxZ - level.bounds.minZ + 0.4) * 10) / 10,
    wallHeightM: level.bounds.wallHeight,
    floorColor: level.surfaces.find((s) => s.kind === 'floor')?.color ?? '#d6a46c',
    wallColor: level.surfaces.find((s) => s.kind === 'wall')?.color ?? '#fef3c7',
  };
}

/**
 * Makes a level from elsewhere editable: its floor and outer walls become the room of the editor, so they
 * follow when the player changes the size. Pictures and windows on the outer walls are left out.
 * A stage keeps everything as it is. Its objects only forget the pattern they were placed with.
 */
export function adoptRoom(level: KatamariLevelDef): KatamariLevelDef {
  if (isStage(level)) {
    return { ...level, placements: level.placements.map(({ patternId: _pattern, ...p }) => p) };
  }
  const { minX, maxX, minZ, maxZ } = level.bounds;
  const atEdge = ({ position: [x, , z] }: LevelSurfaceDef) =>
    x < minX + 0.6 || x > maxX - 0.6 || z < minZ + 0.6 || z > maxZ - 0.6;
  const isShell = (s: LevelSurfaceDef) => s.kind === 'floor' || ((s.kind === 'wall' || s.kind === 'decor') && atEdge(s));
  const area = (s: LevelSurfaceDef) => s.size[0] * s.size[2];
  const floor = level.surfaces.filter((s) => s.kind === 'floor').sort((a, b) => area(b) - area(a))[0];
  const wall = level.surfaces.find((s) => s.kind === 'wall' && atEdge(s));
  const room = roomOf(level);
  return applyRoom(
    {
      ...level,
      surfaces: [
        // Only the material tags of these two are read; applyRoom replaces them.
        ...(floor ? [{ ...floor, id: 'room-floor' }] : []),
        ...(wall ? [{ ...wall, id: 'room-wall-n' }] : []),
        ...level.surfaces.filter((s) => !isShell(s)),
      ],
    },
    { ...room, wallColor: wall?.color ?? room.wallColor },
  );
}

export function createBlankLevel(name = 'My level', author = 'player'): KatamariLevelDef {
  return applyRoom(
    {
      schemaVersion: '1.0.0',
      id: newLocalId('level'),
      name,
      description: 'Made in the Bundlebop level editor.',
      startDiameterCm: 24,
      targetDiameterCm: 70,
      timeLimitSec: 180,
      playerSpawn: { position: [0, 0, 6], yaw: 0 },
      bounds: { minX: -1, maxX: 1, minZ: -1, maxZ: 1, wallHeight: 3 },
      skyColor: '#bae6fd',
      lighting: {
        ambientColor: '#fff7ed',
        ambientIntensity: 0.95,
        sunColor: '#fef3c7',
        sunIntensity: 1.6,
        sunPosition: [10, 18, 9],
      },
      surfaces: [],
      placements: [],
      packDependencies: [],
      tags: ['player-made'],
      license: 'CC0-1.0',
      author,
    },
    { widthM: 20, depthM: 20, wallHeightM: 3, floorColor: '#d6a46c', wallColor: '#fef3c7' },
  );
}

/** Largest ball the level allows when objects are picked up from small to large. */
export function simulateMaxDiameter(
  level: KatamariLevelDef,
  lookup: (objectId: string) => ObjectCost | undefined,
): number {
  const items = level.placements.flatMap((p) => {
    const def = lookup(p.objectId)?.def;
    if (!def || def.powerUp) return [];
    const sizeCm = def.sizeCm * (p.scaleMultiplier ?? 1);
    return [
      {
        needsCm: sizeCm / (def.pickupRatioOverride ?? DEFAULT_PICKUP_RATIO),
        volume: sphereVolumeCm3(sizeCm) * (def.volumeFactor ?? DEFAULT_VOLUME_FACTOR),
      },
    ];
  });
  items.sort((a, b) => a.needsCm - b.needsCm);
  let volume = sphereVolumeCm3(level.startDiameterCm);
  for (const item of items) {
    if (item.needsCm > diameterFromVolumeCm3(volume)) break;
    volume += item.volume;
  }
  return diameterFromVolumeCm3(volume);
}

/** Everything that stops a draft from being played, in plain words. An empty list means it is ready. */
export function draftProblems(
  level: KatamariLevelDef,
  lookup: (objectId: string) => ObjectCost | undefined,
): GateIssue[] {
  const bad = (message: string): GateIssue => ({ file: level.id, rule: 'level', message });
  if (level.placements.length === 0) return [bad('Add at least one object to roll up.')];
  if (level.targetDiameterCm <= level.startDiameterCm) return [bad('The goal must be larger than the start size.')];
  const schema = validateLevel(level);
  if (!schema.valid) return schema.errors.map((e) => bad(`${e.path}: ${e.message}`));
  const issues = checkLevel(level, lookup);
  const max = simulateMaxDiameter(level, lookup);
  if (max < level.targetDiameterCm) {
    issues.push(
      bad(`The goal of ${level.targetDiameterCm} cm cannot be reached: these objects allow about ${Math.floor(max)} cm.`),
    );
  }
  return issues;
}
