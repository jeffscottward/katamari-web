import { inspectGltf } from './gltf-rules.js';
import type { ImageMime } from './image-rules.js';
import { readImageInfo } from './image-rules.js';
import { PACK_LIMITS, RESERVED_PACK_IDS } from './limits.js';
import type {
  KatamariBallSkinDef,
  KatamariCharacterDef,
  KatamariLevelDef,
  LevelSurfaceDef,
  KatamariMusicDef,
  KatamariObjectDef,
  KatamariPackManifest,
  KatamariTexturePackDef,
  ValidationResult,
} from './types.js';
import {
  validateBallSkin,
  validateCharacter,
  validateLevel,
  validateMusic,
  validateObject,
  validatePack,
  validateTexturePack,
} from './validate.js';

/** One reason a pack was refused: which file, which rule, and what is wrong in plain words. */
export interface GateIssue {
  file: string;
  rule: string;
  message: string;
}

export interface PackModel {
  bytes: Uint8Array;
  primitives: number;
  vertices: number;
  /** The model has image textures. */
  pictured?: boolean;
}

export interface ValidPack {
  manifest: KatamariPackManifest;
  objects: KatamariObjectDef[];
  levels: KatamariLevelDef[];
  characters: KatamariCharacterDef[];
  ballSkins: KatamariBallSkinDef[];
  texturePacks: KatamariTexturePackDef[];
  music: KatamariMusicDef[];
  models: Map<string, PackModel>;
  images: Map<string, { bytes: Uint8Array; mime: ImageMime }>;
}

export type PackResult = { ok: true; pack: ValidPack } | { ok: false; issues: GateIssue[] };

/** What a level needs to know about an object to be checked. */
export interface ObjectCost {
  /** Missing for a scenery model, which is looked up by its `sceneryKey`. */
  def?: KatamariObjectDef;
  primitives: number;
  vertices: number;
  pictured?: boolean;
}

const MAX_ISSUES = 25;
const NO_COST = { primitives: 0, vertices: 0 };
/** How far outside the room scenery may stand, in metres. */
const SCENERY_MARGIN_M = 120;

/** A path inside the pack: relative, forward slashes, no step up, no URL. */
export function isSafePackPath(p: string): boolean {
  if (p.length === 0 || p.length > 200 || p.startsWith('/') || /[\\:?#%\0]/.test(p)) return false;
  return p.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

/** Whether the edge of a piece of ground runs through a pond. Ground around the whole pond gets a hole and is fine. */
function crossesPond(points: readonly (readonly [number, number])[], pond: LevelSurfaceDef): boolean {
  // In these coordinates the shore is a circle with radius 1.
  const at = points.map(([x, z]) => [(x - pond.position[0]) / (pond.size[0] / 2), (z - pond.position[2]) / (pond.size[2] / 2)] as const);
  return at.some(([bx, bz], i) => {
    const [ax, az] = at[(i + at.length - 1) % at.length]!;
    const [dx, dz] = [bx - ax, bz - az];
    const t = Math.max(0, Math.min(1, -(ax * dx + az * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(ax + dx * t, az + dz * t) < 0.999;
  });
}

/** Level rules that JSON Schema cannot express. `lookup` returns undefined for an unknown object. */
export function checkLevel(
  level: KatamariLevelDef,
  lookup: (objectId: string) => ObjectCost | undefined,
  file = level.id,
): GateIssue[] {
  const issues: GateIssue[] = [];
  const bad = (rule: string, message: string) => issues.push({ file, rule, message });
  const L = PACK_LIMITS;
  const { minX, maxX, minZ, maxZ, wallHeight } = level.bounds;
  if (level.placements.length > L.levelPlacements) {
    bad('level-size', `${level.placements.length} objects; the limit is ${L.levelPlacements}`);
    return issues;
  }
  if (level.surfaces.length > L.levelSurfaces) {
    bad('level-size', `${level.surfaces.length} surfaces; the limit is ${L.levelSurfaces}`);
  }
  if ((level.scenery?.length ?? 0) > L.levelScenery) {
    bad('level-size', `${level.scenery!.length} scenery pieces; the limit is ${L.levelScenery}`);
  }
  if ((level.ground?.length ?? 0) > L.levelGround) {
    bad('level-size', `${level.ground!.length} pieces of ground; the limit is ${L.levelGround}`);
  }
  if (maxX - minX > L.levelSideM || maxZ - minZ > L.levelSideM || wallHeight > 100) {
    bad('level-size', `the room is larger than ${L.levelSideM} m`);
  }
  if ([minX, maxX, minZ, maxZ].some((n) => Math.abs(n) > 1000)) bad('level-size', 'the room is too far from the origin');
  if (level.timeLimitSec > L.levelTimeSec) bad('level-size', `the time limit is longer than ${L.levelTimeSec / 60} minutes`);
  if (level.targetDiameterCm > 20_000) bad('level-size', 'the goal is larger than 200 m');

  const inside = ([x, y, z]: readonly number[], margin: number) =>
    x! >= minX - margin && x! <= maxX + margin && z! >= minZ - margin && z! <= maxZ + margin && Math.abs(y!) <= 100;
  if (!inside(level.playerSpawn.position, 0)) bad('level-layout', 'the start point is outside the room');
  for (const s of level.surfaces) {
    if (!inside(s.position, 5) || s.size.some((n) => n > L.levelSideM + 10)) {
      bad('level-layout', `surface "${s.id}" is outside the room or too large`);
      break;
    }
  }

  for (const { id, rect } of level.zones ?? []) {
    if (!inside([rect[0], 0, rect[1]], 5) || !inside([rect[2], 0, rect[3]], 5)) {
      bad('level-layout', `zone "${id}" is outside the room`);
      break;
    }
  }
  const lost = (level.scenery ?? []).find((s) => !inside(s.position, SCENERY_MARGIN_M));
  if (lost) bad('level-layout', `scenery "${lost.model}" stands more than ${SCENERY_MARGIN_M} m outside the room`);

  if ((level.scenery ?? []).some((s) => Math.max(...[s.scale ?? 1].flat()) > 50)) {
    bad('level-layout', 'a scenery piece is scaled more than 50 times');
  }
  const linePieces = (level.lines ?? []).reduce((sum, line) => {
    const points = line.closed ? [...line.points, line.points[0]!] : line.points;
    return points.reduce((n, p, i) => {
      const [x, z] = points[i - 1] ?? p;
      // A solid line reaches past its corners by a part of its width.
      const reach = line.dashM ? 0 : line.widthM * 0.8;
      return n + Math.ceil((Math.hypot(p[0] - x, p[1] - z) + reach) / Math.max(1e-6, line.dashM ?? 0.7)) + 1;
    }, sum);
  }, 0);
  if (linePieces > L.levelLinePieces) bad('level-size', `the painted lines have ${linePieces} pieces; the limit is ${L.levelLinePieces}`);
  for (const pond of level.surfaces.filter((s) => s.kind === 'pond')) {
    if ((level.ground ?? []).some((g) => Math.abs(g.y ?? 0) <= 0.01 && crossesPond(g.points, pond))) {
      bad('level-layout', `pond "${pond.id}" crosses the edge of a piece of ground, which would cover the water`);
    }
  }

  const pathInside = (origin: readonly number[], motion: { points: readonly (readonly number[])[] } | undefined) =>
    !motion || motion.points.every((p) => inside(p.map((n, i) => n + origin[i]!), 0.5));
  if (![...level.surfaces, ...level.placements].every((s) => pathInside(s.position, s.motion))) {
    bad('level-layout', 'a motion path leaves the room');
  }

  const unknown = new Set<string>();
  const pictured = new Set<string>();
  const instanceIds = new Set<string>();
  let outside = 0;
  let primitives = 0;
  let vertices = 0;
  level.placements.forEach((p, i) => {
    if (!inside(p.position, 0.5)) outside += 1;
    const instance = p.instanceId ?? `item_${i}`;
    if (instanceIds.has(instance)) bad('level-layout', `instanceId "${instance}" is used twice`);
    instanceIds.add(instance);
    if ((p.scaleMultiplier ?? 1) > 50) bad('level-layout', `object ${i} is scaled more than 50 times`);
    const cost = lookup(p.objectId);
    if (!cost) {
      unknown.add(p.objectId);
      return;
    }
    primitives += cost.primitives;
    vertices += cost.vertices;
  });
  // Scenery is joined into a few large parts, so only its size counts.
  for (const { model } of [...(level.scenery ?? []), ...level.surfaces]) {
    if (!model) continue;
    const cost = lookup(sceneryKey(model));
    vertices += cost?.vertices ?? L.unknownSceneryVertices;
    if (cost?.pictured) pictured.add(model);
  }
  if (pictured.size > 0) {
    bad('scenery-picture', `scenery is drawn with plain colors and ground patterns; these models have image textures: ${[...pictured].slice(0, 5).join(', ')}`);
  }
  if (unknown.size > 0) bad('level-objects', `unknown objects: ${[...unknown].slice(0, 5).join(', ')}`);
  if (outside > 0) bad('level-layout', `${outside} objects are outside the room`);
  if (primitives > L.levelPrimitives || vertices > L.levelVertices) {
    bad('level-size', `too heavy to draw: ${primitives} parts and ${vertices} points in total`);
  }
  return issues.slice(0, MAX_ISSUES);
}

/**
 * The safety gate. It takes the files of a pack (path to bytes) and returns either a checked pack or
 * the reasons it was refused. It only reads data: nothing in a pack is run.
 * The same function serves the `katamari-validate` CLI and the in-game installer.
 */
export function validatePackFiles(
  files: ReadonlyMap<string, Uint8Array>,
  opts: { builtIn?: boolean } = {},
): PackResult {
  const issues: GateIssue[] = [];
  const bad = (file: string, rule: string, message: string) => {
    if (issues.length < MAX_ISSUES) issues.push({ file, rule, message });
  };
  const refuse = (): PackResult => ({ ok: false, issues });
  const L = PACK_LIMITS;

  if (files.size > L.files) {
    bad('pack', 'pack-size', `${files.size} files; the limit is ${L.files}`);
    return refuse();
  }

  const readJson = (file: string, limit: number): unknown => {
    if (!isSafePackPath(file)) {
      bad(file, 'path', 'the path must be relative and stay inside the pack');
      return undefined;
    }
    const bytes = files.get(file);
    if (!bytes) {
      bad(file, 'missing-file', 'the file is listed but not in the pack');
      return undefined;
    }
    if (bytes.length > limit) {
      bad(file, 'file-size', `${Math.ceil(bytes.length / 1024)} KB; the limit is ${limit / 1024} KB`);
      return undefined;
    }
    try {
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown;
    } catch {
      bad(file, 'json', 'the file is not valid JSON');
      return undefined;
    }
  };

  const manifestRaw = readJson('pack.json', L.manifestBytes);
  if (manifestRaw === undefined) return refuse();
  const manifestRes = validatePack(manifestRaw);
  if (!manifestRes.valid || !manifestRes.data) {
    for (const e of manifestRes.errors) bad('pack.json', 'schema', `${e.path}: ${e.message}`);
    return refuse();
  }
  const manifest = manifestRes.data;
  if (!opts.builtIn && RESERVED_PACK_IDS.has(manifest.id)) {
    bad('pack.json', 'reserved-id', `the pack ID "${manifest.id}" is reserved by the game`);
  }
  if (!isSafePackPath(manifest.creditsFile) || !files.has(manifest.creditsFile)) {
    bad(manifest.creditsFile, 'missing-file', 'the credits file is not in the pack');
  }

  const pack: ValidPack = {
    manifest,
    objects: [],
    levels: [],
    characters: [],
    ballSkins: [],
    texturePacks: [],
    music: [],
    models: new Map(),
    images: new Map(),
  };
  const ids = new Set<string>();
  let pixels = 0;

  const readEntries = <T extends { id: string }>(
    paths: string[] | undefined,
    validate: (d: unknown) => ValidationResult<T>,
    out: T[],
    onItem?: (item: T, file: string) => void,
  ) => {
    for (const file of paths ?? []) {
      const raw = readJson(file, L.jsonBytes);
      if (raw === undefined) continue;
      const res = validate(raw);
      if (!res.valid || !res.data) {
        for (const e of res.errors) bad(file, 'schema', `${e.path}: ${e.message}`);
        continue;
      }
      const item = res.data;
      if (ids.has(item.id)) bad(file, 'duplicate-id', `the ID "${item.id}" is used twice`);
      ids.add(item.id);
      if (!opts.builtIn && !item.id.startsWith(`${manifest.id}:`)) {
        bad(file, 'id-prefix', `the ID "${item.id}" must start with "${manifest.id}:"`);
      }
      out.push(item);
      onItem?.(item, file);
    }
  };

  const readModel = (path: string, usedBy: string) => {
    if (pack.models.has(path)) return;
    if (!isSafePackPath(path)) {
      bad(usedBy, 'path', `model path "${path}" must be relative and stay inside the pack`);
      return;
    }
    const bytes = files.get(path);
    if (!bytes) {
      bad(path, 'missing-file', `the model used by ${usedBy} is not in the pack`);
      return;
    }
    if (bytes.length > L.modelBytes) {
      bad(path, 'file-size', `${(bytes.length / 1048576).toFixed(1)} MB; the limit for a model is 3 MB`);
      return;
    }
    const report = inspectGltf(bytes, path.endsWith('.glb'));
    for (const p of report.problems) bad(path, p.rule, p.message);
    pixels += report.pixels;
    pack.models.set(path, { bytes, primitives: report.primitives, vertices: report.vertices, pictured: report.pixels > 0 });
  };

  const readImage = (path: string, usedBy: string) => {
    if (pack.images.has(path)) return;
    if (!isSafePackPath(path)) {
      bad(usedBy, 'path', `image path "${path}" must be relative and stay inside the pack`);
      return;
    }
    const bytes = files.get(path);
    if (!bytes) {
      bad(path, 'missing-file', `the image used by ${usedBy} is not in the pack`);
      return;
    }
    if (bytes.length > L.imageBytes) {
      bad(path, 'file-size', `${(bytes.length / 1048576).toFixed(1)} MB; the limit for an image is 1.5 MB`);
      return;
    }
    const info = readImageInfo(bytes);
    if (!info) {
      bad(path, 'image-format', 'the file is not a PNG, JPEG or WebP image');
      return;
    }
    if (Math.max(info.width, info.height) > L.imageSide || info.width * info.height === 0) {
      bad(path, 'image-size', `${info.width}x${info.height}; the limit is ${L.imageSide}x${L.imageSide}`);
      return;
    }
    pixels += info.width * info.height;
    pack.images.set(path, { bytes, mime: info.mime });
  };

  const { entries } = manifest;
  readEntries(entries.objects, validateObject, pack.objects, (o, f) => readModel(o.model.gltf, f));
  readEntries(entries.levels, validateLevel, pack.levels, (l, f) => {
    for (const { model } of [...(l.scenery ?? []), ...l.surfaces]) {
      // Models of other packs come from those packs.
      if (!model?.startsWith(`${manifest.id}:`)) continue;
      const path = `models/${model.slice(manifest.id.length + 1)}`;
      readModel(!files.has(`${path}.gltf`) && files.has(`${path}.glb`) ? `${path}.glb` : `${path}.gltf`, f);
    }
  });
  readEntries(entries.characters, validateCharacter, pack.characters, (c, f) => readModel(c.model.gltf, f));
  readEntries(entries.ballSkins, validateBallSkin, pack.ballSkins, (s, f) => {
    if (s.model) readModel(s.model.gltf, f);
    else if (s.shape === 'custom') bad(f, 'schema', 'a skin with shape "custom" needs a model');
  });
  readEntries(entries.texturePacks, validateTexturePack, pack.texturePacks, (t, f) => {
    for (const m of Object.values(t.materials)) {
      readImage(m.map, f);
      if (m.normalMap) readImage(m.normalMap, f);
    }
  });
  readEntries(entries.music, validateMusic, pack.music);

  if (pixels > L.packPixels) {
    bad('pack', 'image-size', `the images need ${Math.round(pixels / 1e6)} megapixels; the limit is ${L.packPixels / 1e6}`);
  }
  if (ids.size === 0 && issues.length === 0) bad('pack.json', 'empty', 'the pack has no content');
  return issues.length > 0 ? refuse() : { ok: true, pack };
}

/** The name under which a lookup knows a scenery model. Object IDs have no slash, so the two never meet. */
export const sceneryKey = (model: string): string => `models/${model}`;

/** Adds the models of one pack to a lookup. Of two files with one name the game draws the `.gltf`, so that one counts. */
export function addSceneryCosts(
  map: Map<string, ObjectCost>,
  packId: string,
  models: ReadonlyMap<string, Omit<ObjectCost, 'def'>>,
): void {
  for (const type of ['.glb', '.gltf']) {
    for (const [path, { primitives, vertices, pictured }] of models) {
      if (!path.startsWith('models/') || !path.endsWith(type)) continue;
      map.set(sceneryKey(`${packId}:${path.slice(7, -type.length)}`), { primitives, vertices, pictured });
    }
  }
}

/** Looks up the objects and the scenery models of checked packs, for `checkLevel`. */
export function objectLookup(packs: Iterable<ValidPack>): (id: string) => ObjectCost | undefined {
  const map = new Map<string, ObjectCost>();
  for (const pack of packs) {
    for (const def of pack.objects) map.set(def.id, { def, ...(pack.models.get(def.model.gltf) ?? NO_COST) });
    addSceneryCosts(map, pack.manifest.id, pack.models);
  }
  return (id) => map.get(id);
}
