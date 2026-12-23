import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { KatamariLevelDef, KatamariTexturePackDef, ObjectCost } from '../src/index.js';
import { GROUND_TEXTURES, PACK_LIMITS, addSceneryCosts, checkLevel, inspectGltf, isSafePackPath, readImageInfo, sceneryKey, validateMusic, validatePackFiles, validateTexturePack } from '../src/index.js';
import { checkRepoPacks, isReadableItemName, validateLevelsTogether } from '../src/node.js';
import type { Files, LooseGltf } from '../../mods/tests/fixtures.js';
import { gltf, level, object, packFiles } from '../../mods/tests/fixtures.js';

const SCHEMA_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** A GLB file from raw parts. */
function glb(parts: Array<[type: number, body: Uint8Array]>, version = 2): Uint8Array {
  const chunks = parts.map(([type, body]) => {
    const size = Math.ceil(body.length / 4) * 4;
    const chunk = new Uint8Array(8 + size).fill(type === 0x4e4f534a ? 32 : 0, 8);
    new DataView(chunk.buffer).setUint32(0, size, true);
    new DataView(chunk.buffer).setUint32(4, type, true);
    chunk.set(body, 8);
    return chunk;
  });
  const out = new Uint8Array(12 + chunks.reduce((n, c) => n + c.length, 0));
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x46546c67, true);
  v.setUint32(4, version, true);
  v.setUint32(8, out.length, true);
  let at = 12;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
const JSON_PART = 0x4e4f534a;
const BIN_PART = 0x004e4942;
const glbRules = (bytes: Uint8Array) => inspectGltf(bytes, true).problems.map((p) => p.rule);

/** A PNG header is enough: the gate reads the size and never decodes the picture. */
export function png(width: number, height: number): Uint8Array {
  const b = new Uint8Array(24);
  const v = new DataView(b.buffer);
  v.setUint32(0, 0x89504e47);
  v.setUint32(4, 0x0d0a1a0a);
  b.set(new TextEncoder().encode('IHDR'), 12);
  v.setUint32(16, width);
  v.setUint32(20, height);
  return b;
}
const dataUri = (b: Uint8Array) => `data:image/png;base64,${Buffer.from(b).toString('base64')}`;

type Change = (files: Files, set: (p: string, v: unknown) => void) => void;
const rules = (change: Change) => {
  const res = validatePackFiles(packFiles({ change }));
  return res.ok ? [] : res.issues.map((i) => i.rule);
};
/** Adds zeros as real data and returns the number of the new accessor. */
const addData = (d: LooseGltf, count: number, type: string, componentType: number, itemBytes: number): number => {
  const byteLength = count * itemBytes;
  d.buffers.push({ byteLength, uri: `data:application/octet-stream;base64,${Buffer.alloc(byteLength).toString('base64')}` });
  d.bufferViews.push({ buffer: d.buffers.length - 1, byteLength });
  return d.accessors.push({ bufferView: d.bufferViews.length - 1, componentType, count, type }) - 1;
};
const firstPart = (d: LooseGltf) => d.meshes[0].primitives[0];
const model =
  (change: (doc: LooseGltf) => void): Change =>
  (_f, set) =>
    set('models/a.gltf', gltf(change));

const scenery =
  (name: string): Change =>
  (_f, set) =>
    set('levels/l.json', level('demo:l', ['demo:a'], { scenery: [{ model: name, position: [0, 0, -9] }] }));

const withTextures = (count: number, side: number): Change => (_f, set) => {
  const materials: Record<string, unknown> = {};
  for (let i = 0; i < count; i += 1) {
    set(`tex/${i}.png`, png(side, side));
    materials[`m${i}`] = { map: `tex/${i}.png`, repeatM: 1, roughness: 1, metalness: 0, tint: 1 };
  }
  set('styles/s.json', { schemaVersion: '1.0.0', id: 'demo:s', name: 'S', materials, surfaces: { floor: 'm0' }, objects: {}, license: 'CC0-1.0', author: 't' });
  set('pack.json', { schemaVersion: '1.0.0', id: 'demo', name: 'D', version: '1.0.0', packType: 'texture-packs', entries: { texturePacks: ['styles/s.json'] }, license: 'CC0-1.0', author: 't', creditsFile: 'CREDITS.md' });
};

describe('safety gate: what a pack may contain', () => {
  it('accepts a normal pack and the largest allowed values', () => {
    expect(rules(() => {})).toEqual([]);
    expect(rules(withTextures(2, PACK_LIMITS.imageSide))).toEqual([]);
    expect(rules(model((d) => (d.nodes = [{ mesh: 0 }, ...Array.from({ length: PACK_LIMITS.modelNodes - 1 }, () => ({}))])))).toEqual([]);
    expect(rules(model((d) => (d.meshes[0].primitives = Array(PACK_LIMITS.modelPrimitives).fill(d.meshes[0].primitives[0]))))).toEqual([]);
  });

  const cases: Array<[string, string, Change]> = [
    ['a missing pack.json', 'missing-file', (f) => f.delete('pack.json')],
    ['broken JSON', 'json', (f) => f.set('objects/a.json', new TextEncoder().encode('{oops'))],
    ['a schema error', 'schema', (_f, set) => set('objects/a.json', object('demo:a', -1))],
    ['a listed file that is not there', 'missing-file', (f) => f.delete('levels/l.json')],
    ['a missing model', 'missing-file', (f) => f.delete('models/a.gltf')],
    ['missing scenery', 'missing-file', scenery('demo:tree')],
    ['a missing model of a surface', 'missing-file', (_f, set) => set('levels/l.json', level('demo:l', ['demo:a'], { surfaces: [{ ...level('x', []).surfaces[0], model: 'demo:tram' }] }))],
    ['scenery that is not a safe model', 'gltf-external', (f, set) => { scenery('demo:tree')(f, set); set('models/tree.gltf', gltf((d) => (d.buffers[0].uri = 'https://evil.example/a.bin'))); }],
    ['missing credits', 'missing-file', (f) => f.delete('CREDITS.md')],
    ['a foreign ID', 'id-prefix', (_f, set) => set('objects/a.json', object('starter:coin'))],
    ['one ID used twice', 'duplicate-id', (_f, set) => set('levels/l.json', level('demo:a', ['demo:a']))],
    ['a model path that leaves the pack', 'path', (_f, set) => set('objects/a.json', object('demo:a', 5, { model: { gltf: '../../secret.gltf' } }))],
    ['a model that is a web address', 'path', (_f, set) => set('objects/a.json', object('demo:a', 5, { model: { gltf: 'https://evil.example/a.gltf' } }))],
    ['too much JSON', 'file-size', (f) => f.set('objects/a.json', new Uint8Array(PACK_LIMITS.jsonBytes + 1).fill(32))],
    ['a model over 3 MB', 'file-size', (f) => f.set('models/a.gltf', new Uint8Array(PACK_LIMITS.modelBytes + 1))],
    ['too many files', 'pack-size', (f) => { for (let i = 0; i <= PACK_LIMITS.files; i += 1) f.set(`x/${i}.json`, new Uint8Array()); }],
    ['an image over the size limit', 'image-size', withTextures(1, PACK_LIMITS.imageSide + 1)],
    ['images that need too much memory', 'image-size', withTextures(31, PACK_LIMITS.imageSide)],
    ['a buffer that is a web address', 'gltf-external', model((d) => (d.buffers[0].uri = 'https://evil.example/a.bin'))],
    ['an image that is a web address', 'gltf-external', model((d) => (d.images = [{ uri: 'https://evil.example/pixel.png' }]))],
    ['an SVG image', 'image-format', model((d) => (d.images = [{ uri: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }]))],
    ['a huge embedded image', 'image-size', model((d) => (d.images = [{ uri: dataUri(png(20000, 20000)) }]))],
    ['an extension that needs a decoder', 'gltf-extension', model((d) => (d.extensionsRequired = ['KHR_draco_mesh_compression']))],
    ['GLTF 1.0', 'gltf-format', model((d) => (d.asset.version = '1.0'))],
    ['no mesh', 'gltf-format', model((d) => { d.meshes = []; d.nodes = [{}]; })],
    ['an accessor that reads past its buffer', 'gltf-buffer', model((d) => (d.accessors[0].count = 4))],
    ['a view that is outside its buffer', 'gltf-buffer', model((d) => (d.bufferViews[0].byteOffset = 8))],
    ['a negative offset', 'gltf-buffer', model((d) => (d.accessors[0].byteOffset = -4))],
    ['nodes in a loop', 'gltf-nodes', model((d) => (d.nodes = [{ mesh: 0, children: [1] }, { children: [2] }, { children: [1] }]))],
    ['a node that is its own child', 'gltf-nodes', model((d) => (d.nodes = [{ mesh: 0, children: [0] }]))],
    ['too many nodes', 'gltf-size', model((d) => (d.nodes = Array.from({ length: PACK_LIMITS.modelNodes + 1 }, () => ({}))))],
    ['too many primitives', 'gltf-size', model((d) => (d.meshes[0].primitives = Array(PACK_LIMITS.modelPrimitives + 1).fill(d.meshes[0].primitives[0])))],
    ['too many vertices', 'gltf-size', model((d) => { firstPart(d).attributes = { POSITION: addData(d, PACK_LIMITS.modelVertices + 1, 'VEC3', 5126, 12) }; })],
  ];
  // Files that one reader counts differently from the other. Each of these once passed the gate.
  const tricks: Array<[string, string, Change]> = [
    ['primitives as an object with a length', 'gltf-format', model((d) => (d.meshes[0].primitives = { length: 2000, 0: d.meshes[0].primitives[0] }))],
    ['nodes as an object', 'gltf-format', model((d) => (d.nodes = { 0: { mesh: 0 }, length: 1 }))],
    ['children as an object', 'gltf-nodes', model((d) => (d.nodes[0].children = { length: 1, 0: 0 }))],
    ['images as an object', 'gltf-format', model((d) => (d.images = { 0: { uri: 'https://evil.example/a.png' } }))],
    ['a long index list over few points', 'gltf-size', model((d) => { firstPart(d).indices = addData(d, PACK_LIMITS.modelVertices + 1, 'SCALAR', 5123, 2); })],
    ['many views of the same data', 'gltf-size', model((d) => { const i = addData(d, 90_000, 'VEC3', 5126, 12); for (let n = 0; n < 30; n += 1) d.accessors.push({ ...d.accessors[i] }); })],
    ['data without a bufferView', 'gltf-buffer', model((d) => { firstPart(d).attributes.NORMAL = d.accessors.push({ componentType: 5126, count: 3, type: 'VEC3' }) - 1; })],
    ['vertex data of different lengths', 'gltf-format', model((d) => { firstPart(d).attributes.NORMAL = addData(d, 4, 'VEC3', 5126, 12); })],
    ['unknown vertex data', 'gltf-format', model((d) => { firstPart(d).attributes._EXTRA = 0; })],
    ['animations', 'gltf-format', model((d) => (d.animations = []))],
    ['skins', 'gltf-format', model((d) => (d.nodes[0].skin = 0))],
    ['cameras', 'gltf-format', model((d) => (d.nodes[0].camera = 0))],
    ['a drawing mode that does not exist', 'gltf-format', model((d) => (firstPart(d).mode = 9))],
    ['two scenes', 'gltf-format', model((d) => (d.scenes = [{ nodes: [0] }, { nodes: [0] }]))],
    ['mixed data that ends too early', 'gltf-buffer', model((d) => { d.bufferViews[0].byteStride = 16; d.accessors[0].count = 2; d.bufferViews[0].byteLength = 28; })],
    ['an undeclared light', 'gltf-extension', model((d) => (d.nodes[0].extensions = { KHR_lights_punctual: { light: 0 } }))],
    ['undeclared copies', 'gltf-extension', model((d) => (d.nodes[0].extensions = { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: 0 } } }))],
    ['an image with two sources', 'gltf-format', model((d) => (d.images = [{ bufferView: '0', uri: dataUri(png(4, 4)) }]))],
    ['a texture without an image', 'gltf-format', model((d) => (d.textures = [{}]))],
    ['shader code in a texture channel', 'gltf-format', model((d) => { d.images = [{ uri: dataUri(png(4, 4)) }]; d.textures = [{ source: 0 }]; d.materials = [{ pbrMetallicRoughness: { baseColorTexture: { index: 0, extensions: { KHR_texture_transform: { texCoord: '0\nvoid evil(){}' } } } } }]; })],
    ['a texture channel that does not exist', 'gltf-format', model((d) => { d.images = [{ uri: dataUri(png(4, 4)) }]; d.textures = [{ source: 0 }]; d.materials = [{ normalTexture: { index: 0, texCoord: 7 } }]; })],
    ['text where a material needs a number', 'gltf-format', model((d) => (d.materials = [{ pbrMetallicRoughness: { metallicFactor: '1' } }]))],
    ['a texture that is null', 'gltf-format', model((d) => (d.materials = [{ normalTexture: null }]))],
    ['one image kept in memory many times', 'image-size', model((d) => { d.images = [{ uri: dataUri(png(PACK_LIMITS.imageSide, PACK_LIMITS.imageSide)) }]; d.samplers = Array(40).fill({}); d.textures = d.samplers.map((_: unknown, sampler: number) => ({ source: 0, sampler })); })],
    ['megabytes of notes', 'gltf-size', model((d) => (d.nodes[0].extras = { note: 'x'.repeat(70_000) }))],
    ['a type name that every object has', 'gltf-buffer', model((d) => (d.accessors[0].type = 'toString'))],
    ['shape keys', 'gltf-format', model((d) => (d.meshes[0].primitives[0].targets = [{ POSITION: 0 }]))],
    ['lights', 'gltf-extension', model((d) => (d.extensionsUsed = ['KHR_lights_punctual']))],
    ['Draco that is only mentioned', 'gltf-extension', model((d) => (d.extensionsUsed = ['KHR_draco_mesh_compression']))],
    ['an extension name that is not text', 'gltf-format', model((d) => (d.extensionsRequired = [{ toString: 1 }]))],
    ['no scene', 'gltf-format', model((d) => { delete d.scenes; delete d.scene; })],
    ['a scene with a missing node', 'gltf-nodes', model((d) => (d.scenes = [{ nodes: [7] }]))],
    ['a missing material', 'gltf-format', model((d) => (d.meshes[0].primitives[0].material = 3))],
    ['a missing texture', 'gltf-format', model((d) => (d.materials = [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }]))],
    ['numbers that are not aligned', 'gltf-buffer', model((d) => { d.accessors[0].byteOffset = 1; d.accessors[0].count = 2; })],
    ['a number that JSON reads as infinite', 'schema', (f) => void f.set('objects/a.json', new TextEncoder().encode(JSON.stringify(object('demo:a')).replace('"weightGrams":5', '"weightGrams":1e999')))],
  ];
  it.each([...cases, ...tricks])('refuses %s', (_name, rule, change) => {
    expect(rules(change)).toContain(rule);
  });

  it('accepts what modelling tools export: normals, UVs, mixed data, an image, a material extension', () => {
    const change = model((d) => {
      const part = firstPart(d);
      part.attributes.NORMAL = addData(d, 3, 'VEC3', 5126, 12);
      part.attributes.TEXCOORD_0 = addData(d, 3, 'VEC2', 5126, 8);
      // Position and normal in rows of 24 bytes.
      const row = addData(d, 6, 'VEC3', 5126, 12);
      Object.assign(d.bufferViews[row], { byteStride: 24 });
      d.accessors[row].count = 3;
      const second = d.accessors.push({ ...d.accessors[row], byteOffset: 12 }) - 1;
      d.meshes[0].primitives.push({ attributes: { POSITION: row, NORMAL: second }, mode: 4 });
      d.images = [{ uri: dataUri(png(PACK_LIMITS.imageSide, PACK_LIMITS.imageSide)) }];
      d.samplers = [{}];
      d.textures = [{ source: 0, sampler: 0 }];
      d.materials = [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } }, extensions: { KHR_materials_ior: { ior: 1.4 } }, extras: { extensions: 'a note', texture: { note: 'x' } } }];
      d.extensionsUsed = ['KHR_materials_ior'];
      part.material = 0;
    });
    expect(rules(change)).toEqual([]);
  });

  it('survives a file that is nested very deeply', () => {
    const deep = new TextDecoder().decode(gltf()).replace(/^\{/, `{"nodes2":${'['.repeat(5000)}${']'.repeat(5000)},`);
    expect(inspectGltf(new TextEncoder().encode(deep), false).problems[0]?.rule).toBe('gltf-format');
    const nested = `${'{"a":'.repeat(20_000)}1${'}'.repeat(20_000)}`;
    for (const key of ['materials', 'extras']) {
      const file = new TextDecoder().decode(gltf()).replace(/^\{/, `{"${key}":${key === 'extras' ? nested : `[${nested}]`},`);
      expect(() => inspectGltf(new TextEncoder().encode(file), false)).not.toThrow();
    }
  });

  it('checks the largest texture list in well under a second', () => {
    const file = gltf((d) => {
      d.images = Array.from({ length: 200 }, () => ({ uri: dataUri(png(4, 4)) }));
      d.samplers = Array(200).fill({});
      d.textures = Array.from({ length: 40_000 }, (_, i) => ({ source: i % 200, sampler: Math.floor(i / 200) }));
    });
    const start = performance.now();
    expect(inspectGltf(file, false)).toMatchObject({ problems: [], pixels: 40_000 * 16 });
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('reads a GLB with one JSON part and refuses any other layout', () => {
    const small = gltf();
    const big = gltf((d) => (d.nodes = Array.from({ length: 400 }, () => ({ mesh: 0 }))));
    expect(glbRules(glb([[JSON_PART, small]]))).toEqual([]);
    expect(glbRules(glb([[JSON_PART, small], [BIN_PART, new Uint8Array(4)]]))).toEqual([]);
    expect(glbRules(glb([[JSON_PART, small], [JSON_PART, big]]))).toEqual(['gltf-format']);
    expect(glbRules(glb([[BIN_PART, new Uint8Array(4)], [JSON_PART, small]]))).toEqual(['gltf-format']);
    expect(glbRules(glb([[JSON_PART, small], [BIN_PART, new Uint8Array(4)], [BIN_PART, new Uint8Array(4)]]))).toEqual(['gltf-format']);
    expect(glbRules(glb([[JSON_PART, small]], 1))).toEqual(['gltf-format']);
    expect(glbRules(glb([[JSON_PART, small]]).subarray(0, 40))).toEqual(['gltf-format']);
  });

  it('names the file and gives a reason in words', () => {
    const res = validatePackFiles(packFiles({ change: (f) => f.delete('models/a.gltf') }));
    expect(res).toEqual({
      ok: false,
      issues: [{ file: 'models/a.gltf', rule: 'missing-file', message: 'the model used by objects/a.json is not in the pack' }],
    });
  });

  it('reads the scenery of its own pack and leaves that of other packs alone', () => {
    const read = (change: Change) => {
      const res = validatePackFiles(packFiles({ change }));
      return res.ok ? [...res.pack.models.keys()] : res.issues;
    };
    expect(read((f, set) => { scenery('demo:tree')(f, set); set('models/tree.gltf', gltf()); })).toEqual(['models/a.gltf', 'models/tree.gltf']);
    expect(read((f, set) => { scenery('demo:tree')(f, set); set('models/tree.glb', glb([[JSON_PART, gltf()]])); })).toEqual(['models/a.gltf', 'models/tree.glb']);
    expect(read(scenery('other:tree'))).toEqual(['models/a.gltf']);
  });
  it('reserves the IDs of the game', () => {
    const files = packFiles({ id: 'starter' });
    expect(validatePackFiles(files)).toMatchObject({ ok: false, issues: [{ rule: 'reserved-id' }] });
    expect(validatePackFiles(files, { builtIn: true }).ok).toBe(true);
  });

  it('accepts only plain relative paths', () => {
    for (const p of ['a.json', 'models/a-b_c.1.gltf', 'a b.json']) expect(isSafePackPath(p)).toBe(true);
    for (const p of ['', '/a', '../a', 'a/../b', 'a//b', './a', 'a\\b', 'http://x/a', 'data:x', 'a?b', 'a#b', '%2e%2e/a']) {
      expect(isSafePackPath(p), p).toBe(false);
    }
  });
});

describe('level rules', () => {
  const lookup = () => ({ def: object('demo:a') as never, primitives: 20, vertices: 100 });
  const check = (extra: object, count = 1) =>
    checkLevel(level('demo:l', Array(count).fill('demo:a'), extra) as KatamariLevelDef, lookup).map((i) => i.rule);
  it('limits number, room, time and total drawing work', () => {
    expect(check({}, 1000)).toEqual([]);
    expect(check({}, 1001)).toEqual(['level-size']); // 1001 objects x 20 parts
    expect(check({}, PACK_LIMITS.levelPlacements + 1)).toEqual(['level-size']);
    expect(check({ timeLimitSec: 3601 })).toEqual(['level-size']);
    expect(check({ bounds: { minX: -101, maxX: 100, minZ: -5, maxZ: 5, wallHeight: 3 } })).toEqual(['level-size']);
  });
  it('keeps start point and objects inside the room', () => {
    expect(check({ playerSpawn: { position: [6, 0, 0], yaw: 0 } })).toEqual(['level-layout']);
    expect(check({ placements: [{ objectId: 'demo:a', position: [0, 1e9, 0] }] })).toEqual(['level-layout']);
    expect(check({ placements: [{ objectId: 'demo:a', instanceId: 'x', position: [0, 0, 0] }, { objectId: 'demo:a', instanceId: 'x', position: [1, 0, 0] }] })).toEqual(['level-layout']);
  });
});

describe('rules for stages', () => {
  const check = (extra: object) =>
    checkLevel(level('demo:l', [], extra) as KatamariLevelDef, () => undefined).map((i) => i.rule);
  const tree = (x: number) => ({ model: 'demo:tree', position: [x, 0, 0] });
  const lawn = { texture: 'grass', color: '#00ff00', points: [[0, 0], [1, 0], [0, 1]] };
  it('limits scenery and painted ground', () => {
    const { levelScenery, levelGround } = PACK_LIMITS;
    expect(check({ scenery: Array(levelScenery).fill(tree(0)), ground: Array(levelGround).fill(lawn) })).toEqual([]);
    expect(check({ scenery: Array(levelScenery + 1).fill(tree(0)) })).toEqual(['level-size']);
    expect(check({ ground: Array(levelGround + 1).fill(lawn) })).toEqual(['level-size']);
  });
  it('keeps zones and surfaces at the room, and scenery within 120 m of it', () => {
    const zone = (maxX: number) => ({ zones: [{ id: 'z', name: 'Z', rect: [-5, -5, maxX, 5] }] });
    const pond = (x: number) => ({ surfaces: [{ id: 'p', kind: 'pond', position: [x, -0.2, 0], size: [2, 0.4, 2], color: '#ffffff' }] });
    expect([check(zone(5)), check(pond(0)), check({ scenery: [tree(125)] })]).toEqual([[], [], []]);
    expect([check(zone(50)), check(pond(50)), check({ scenery: [tree(126)] })]).toEqual([['level-layout'], ['level-layout'], ['level-layout']]);
  });
});

describe('levels that use other packs', () => {
  const named = (packageName: string, files: Files) => {
    const res = validatePackFiles(files);
    if (!res.ok) throw new Error(JSON.stringify(res.issues));
    return { packageName, pack: res.pack };
  };
  const toys = named('toys', packFiles({ id: 'toys' }));
  const demo = (packDependencies: string[], uses = 'toys:a') => {
    const pack = named('demo', packFiles({}));
    pack.pack.levels = [level('demo:l', [uses], { packDependencies }) as KatamariLevelDef];
    return pack;
  };
  it('must list exactly the packs a player needs', () => {
    expect(validateLevelsTogether([demo(['toys'])], [toys])).toEqual([]);
    expect(validateLevelsTogether([demo([], 'demo:a')])).toEqual([]);
    expect(validateLevelsTogether([demo([])], [toys]).map((i) => i.message)).toEqual(['uses objects of "toys"; add it to packDependencies']);
    expect(validateLevelsTogether([demo(['toys', 'gone'])], [toys]).map((i) => i.message)).toEqual(['lists "gone", which is not one of the checked packs (add its folder with --with)']);
  });
});

describe('packs of the repository', () => {
  const dirs: string[] = [];
  afterEach(() => dirs.splice(0).forEach((d) => fs.rmSync(d, { recursive: true })));
  /** A repository with the core pack "toys" and one module pack; `change` edits the files of the module pack. */
  const repo = (change: (files: Files, set: (p: string, v: unknown) => void) => void = () => {}, folder = 'demo') => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'katamari-repo-'));
    dirs.push(root);
    const write = (dir: string, files: Files) => {
      for (const [rel, bytes] of files) {
        fs.mkdirSync(path.dirname(path.join(root, dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(root, dir, rel), bytes);
      }
    };
    write('packages/toys', packFiles({ id: 'toys', name: 'toys' }));
    write('packages/engine', new Map([['package.json', new Uint8Array()]]));
    write(`packs/${folder}`, packFiles({ change }));
    return checkRepoPacks(root);
  };
  const messages = (...args: Parameters<typeof repo>) => repo(...args).issues.map((i) => `${i.path}: ${i.message}`).join('\n');

  it('finds a new folder without a list to edit', () => {
    const { core, modules, issues } = repo();
    expect(issues).toEqual([]);
    expect(core.map((c) => c.pack?.id)).toEqual(['toys']);
    expect(modules.map((m) => [m.folder, m.packageName])).toEqual([['demo', 'katamari-pack-demo']]);
  });

  it.each<[string, (files: Files, set: (p: string, v: unknown) => void) => void]>([
    ['packs/demo: build.mjs: only data files', (f) => f.set('build.mjs', new Uint8Array())],
    ['packs/demo: src/a.json: only data files', (_f, set) => set('src/a.json', {})],
    ['packs/demo: .gitattributes: only data files', (f) => f.set('.gitattributes', new Uint8Array())],
    ['packs/demo: .vscode/tasks.json: only data files', (_f, set) => set('.vscode/tasks.json', {})],
    ['packs/demo: models/src/x.json: only data files', (_f, set) => set('models/src/x.json', {})],
    ['packs/demo: AGENTS.md: only data files', (f, set) => {
      set('AGENTS.md', 'x');
      set('pack.json', { ...JSON.parse(new TextDecoder().decode(f.get('pack.json'))), creditsFile: 'AGENTS.md' });
    }],
    ['packs/coin.tgz: only folders belong here', (_f, set) => set('../coin.tgz', 'x')],
    ['packs/demo: package.json: file not found', (f) => f.delete('package.json')],
    ['packs/demo: package.json: the name "toys" is taken', (_f, set) => set('package.json', { name: 'toys', version: '1.0.0' })],
    ['packs/demo: the license "CC-BY-NC-4.0" is not one of', (_f, set) => set('objects/a.json', object('demo:a', 5, { license: 'CC-BY-NC-4.0' }))],
    ['demo:l: uses objects of "toys"; add it', (_f, set) => set('levels/l.json', level('demo:l', ['toys:a', 'demo:a']))],
    ['packs/demo: pack.json: ', (f) => f.delete('pack.json')],
    ['demo:a: "Object 1" is no name', (_f, set) => set('objects/a.json', object('demo:a', 5, { name: 'Object 1' }))],
  ])('names the pack and the reason: %s', (message, change) => {
    expect(messages(change)).toContain(message);
  });

  it('knows a readable item name from a placeholder', () => {
    for (const name of ['Jam Jar', 'Wind-up Robot', 'Retro CRT TV', 'AA Battery', 'Öllampe', 'Die']) expect(isReadableItemName(name), name).toBe(true);
    for (const name of ['', ' ', 'x', '12', 'jam-jar', 'demo:a', 'jam_jar', 'Untitled', 'Object 3', 'test', 'TODO']) {
      expect(isReadableItemName(name), name).toBe(false);
    }
  });

  it('wants the pack ID as folder name, so an ID cannot be there twice', () => {
    expect(messages(undefined, 'other')).toContain('packs/other: the folder must have the name of the pack ID "demo"');
  });

  it('works without any module pack', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'katamari-repo-'));
    dirs.push(root);
    fs.mkdirSync(path.join(root, 'packages'));
    expect(checkRepoPacks(root)).toEqual({ core: [], modules: [], issues: [] });
  });

  it('accepts the packs that are here', () => {
    const { core, modules, issues } = checkRepoPacks(path.resolve(SCHEMA_ROOT, '../..'));
    expect(issues).toEqual([]);
    expect(core).toHaveLength(5);
    expect(modules.map((m) => m.folder)).toContain('carnival');
  });
});

describe('new formats', () => {
  it('a texture pack may only use materials it defines', () => {
    const tex = { schemaVersion: '1.0.0', id: 'demo:t', name: 'T', materials: { a: { map: 'a.png', repeatM: 1, roughness: 1, metalness: 0, tint: 0 } }, surfaces: { floor: 'a' }, objects: { wood: 'b' }, license: 'x', author: 'y' };
    expect(validateTexturePack(tex).errors[0]?.path).toBe('/objects/wood');
    expect(validateTexturePack({ ...tex, objects: { wood: 'a' } }).valid).toBe(true);
    expect(validateTexturePack({ ...tex, objects: {}, surfaces: { hill: 'a', pond: 'a' } }).valid).toBe(true);
  });
  it('the realistic style knows every ground pattern and scenery', () => {
    const style = JSON.parse(fs.readFileSync(path.join(SCHEMA_ROOT, '../pack-realistic/styles/photo.json'), 'utf8')) as KatamariTexturePackDef;
    expect(validateTexturePack(style).errors).toEqual([]);
    expect(Object.keys(style.materialTags!)).toEqual(expect.arrayContaining([...GROUND_TEXTURES, 'scenery']));
  });
  it('music is bounded note data', () => {
    const song = { schemaVersion: '1.0.0', id: 'demo:m', title: 'M', artist: 'A', bpm: 120, stepDiv: 2, leadWave: 'sine', bassWave: 'sine', lead: [60], bass: [0], chords: [[60]], license: 'x', author: 'y' };
    expect(validateMusic(song).valid).toBe(true);
    for (const bad of [{ bpm: 1000 }, { lead: [200] }, { lead: Array(257).fill(60) }, { leadWave: 'custom' }, { url: 'https://x' }]) {
      expect(validateMusic({ ...song, ...bad }).valid).toBe(false);
    }
  });
  it('reads image sizes from headers only', () => {
    expect(readImageInfo(png(3, 4))).toEqual({ mime: 'image/png', width: 3, height: 4 });
    expect(readImageInfo(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 5, 0, 6, 0, 0]))).toEqual({ mime: 'image/jpeg', width: 6, height: 5 });
    expect(readImageInfo(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull();
    // FF 01 has no length. A reader that skips one would find the small fake size behind it.
    expect(readImageInfo(new Uint8Array([0xff, 0xd8, 0xff, 0x01, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 5, 0, 6, 0, 0]))).toBeNull();
    expect(readImageInfo(new TextEncoder().encode('<svg></svg>'))).toBeNull();
  });
});

it('the generated validators match the schemas and need no eval', () => {
  execFileSync(process.execPath, ['scripts/generate-validators.mjs', '--check'], { cwd: SCHEMA_ROOT });
});

describe('stages that would be too heavy or look wrong', () => {
  const issues = (extra: object, vertices?: number) =>
    checkLevel(level('demo:l', ['demo:a'], extra) as KatamariLevelDef, (id) => (vertices !== undefined && id === 'models/demo:tree' ? { primitives: 1, vertices } : undefined))
      .filter((i) => i.rule !== 'level-objects')
      .map((i) => i.message)
      .join('; ');
  const tree = { model: 'demo:tree', position: [0, 0, 0] };

  it('counts the vertices of scenery', () => {
    expect(issues({ scenery: Array(600).fill(tree) }, 1_000)).toBe('');
    expect(issues({ scenery: Array(600).fill(tree) }, 100_000)).toContain('too heavy to draw');
    expect(issues({ scenery: [{ ...tree, scale: [1, 1e9, 1] }] }, 10)).toContain('scaled more than 50 times');
  });

  it('counts the file that the game draws when a small one has the same name', () => {
    const costs = new Map<string, ObjectCost>();
    const heavy = { primitives: 1, vertices: 100_000, pictured: true };
    addSceneryCosts(costs, 'demo', new Map([['models/tree.gltf', heavy], ['models/tree.glb', { primitives: 1, vertices: 3 }]]));
    expect(costs.get(sceneryKey('demo:tree'))).toEqual(heavy);
  });

  it('limits the pieces of painted lines', () => {
    const line = { points: [[0, 0], [5, 0]], widthM: 0.1, color: '#ffffff' };
    expect(issues({ lines: [line, { ...line, dashM: 0.5 }] })).toBe('');
    expect(issues({ lines: [{ ...line, dashM: 1e-9 }] })).toContain('painted lines');
    expect(issues({ lines: [{ ...line, widthM: 1e9 }] })).toContain('painted lines');
  });

  it('refuses ground whose edge runs through a pond', () => {
    const { surfaces } = level('demo:l', []) as KatamariLevelDef;
    const pond = { id: 'pond', kind: 'pond', position: [0, -0.2, 0], size: [2, 0.4, 2], color: '#8899aa' };
    const square = (x0: number, x1: number) => ({ texture: 'grass', color: '#88aa66', points: [[x0, -2], [x1, -2], [x1, 2], [x0, 2]] });
    expect(issues({ surfaces: [...surfaces, pond], ground: [square(-2, 2), square(1.1, 2)] })).toBe('');
    expect(issues({ surfaces: [...surfaces, pond], ground: [square(-2, 0.5)] })).toContain('would cover the water');
  });
});
