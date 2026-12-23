import { writeTgz } from '../src/index.js';

const enc = (v: unknown) => new TextEncoder().encode(typeof v === 'string' ? v : JSON.stringify(v));
const base = { schemaVersion: '1.0.0', license: 'CC0-1.0', author: 'tester' };

// Tests break the document in ways its type would forbid.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type LooseGltf = Record<string, any>;

/** One triangle: the smallest model the gate accepts. */
export function gltf(change: (doc: LooseGltf) => void = () => {}): Uint8Array {
  const doc = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    buffers: [
      {
        byteLength: 36,
        uri: `data:application/octet-stream;base64,${Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer).toString('base64')}`,
      },
    ],
  };
  change(doc);
  return enc(doc);
}

export const object = (id: string, sizeCm = 5, extra = {}) => ({
  ...base,
  id,
  name: id,
  category: 'test',
  sizeCm,
  weightGrams: 5,
  points: 10,
  model: { gltf: 'models/a.gltf' },
  sounds: { pickup: 'p', bump: 'b', sfxCategory: 'wood' },
  tags: [],
  ...extra,
});

export const level = (id: string, objectIds: string[], extra = {}) => ({
  ...base,
  id,
  name: 'Test level',
  description: 'd',
  startDiameterCm: 10,
  targetDiameterCm: 11,
  timeLimitSec: 60,
  playerSpawn: { position: [0, 0, 0] as [number, number, number], yaw: 0 },
  bounds: { minX: -5, maxX: 5, minZ: -5, maxZ: 5, wallHeight: 3 },
  skyColor: '#ffffff',
  lighting: {
    ambientColor: '#ffffff',
    ambientIntensity: 1,
    sunColor: '#ffffff',
    sunIntensity: 1,
    sunPosition: [1, 2, 3] as [number, number, number],
  },
  surfaces: [
    {
      id: 'f',
      kind: 'floor' as const,
      position: [0, 0, 0] as [number, number, number],
      size: [10, 1, 10] as [number, number, number],
      color: '#ffffff',
    },
  ],
  placements: objectIds.map((objectId, i) => ({
    objectId,
    position: [(i % 40) * 0.1, 0, 0] as [number, number, number],
  })),
  packDependencies: [] as string[],
  tags: [],
  ...extra,
});

export type Files = Map<string, Uint8Array>;

/** A valid pack with one object and one level. `change` breaks it. */
export function packFiles(opts: { id?: string; name?: string; version?: string; change?: (files: Files, set: (p: string, v: unknown) => void) => void } = {}): Files {
  const { id = 'demo', name = 'katamari-pack-demo', version = '1.0.0', change } = opts;
  const files: Files = new Map();
  const set = (p: string, v: unknown) => void files.set(p, v instanceof Uint8Array ? v : enc(v));
  set('package.json', { name, version });
  set('pack.json', {
    ...base,
    id,
    name: 'Demo',
    version,
    packType: 'mixed',
    entries: { objects: ['objects/a.json'], levels: ['levels/l.json'] },
    creditsFile: 'CREDITS.md',
  });
  set('CREDITS.md', 'me');
  set('objects/a.json', object(`${id}:a`));
  set('levels/l.json', level(`${id}:l`, [`${id}:a`, `${id}:a`, `${id}:a`]));
  set('models/a.gltf', gltf());
  change?.(files, set);
  return files;
}

export const packTgz = (opts: Parameters<typeof packFiles>[0] = {}) => writeTgz(packFiles(opts));

/** A stand-in for registry.npmjs.org that serves the given tarballs. */
export async function fakeNpm(packages: Record<string, Uint8Array>, tamper = false) {
  const calls: string[] = [];
  const fetch = async (url: string): Promise<Response> => {
    calls.push(url);
    const path = decodeURIComponent(url.replace('https://registry.npmjs.org/', ''));
    if (path.startsWith('tarball/')) {
      const tgz = packages[path.slice(8)]!;
      return new Response((tamper ? new Uint8Array([...tgz, 0]) : tgz) as BodyInit);
    }
    const name = path.slice(0, path.lastIndexOf('/'));
    const tgz = packages[name];
    if (!tgz) return new Response('{}', { status: 404 });
    const hash = Buffer.from(await crypto.subtle.digest('SHA-512', tgz as Uint8Array<ArrayBuffer>)).toString('base64');
    return Response.json({
      name,
      version: '1.0.0',
      dist: { tarball: `https://registry.npmjs.org/tarball/${name}`, integrity: `sha512-${hash}`, unpackedSize: 5000 },
    });
  };
  return { fetch, calls };
}
