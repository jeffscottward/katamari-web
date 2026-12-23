import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { KatamariLevelDef, ObjectCost } from '@jeffscottward/katamari-schema';
import { PACK_LIMITS, validateLevel, validatePackFiles } from '@jeffscottward/katamari-schema';
import { readPackDirectory } from '@jeffscottward/katamari-schema/node';
import type { InstallEnv, InstalledPack } from '../src/index.js';
import {
  MemoryModStore,
  PackError,
  adoptRoom,
  applyRoom,
  characterPackFiles,
  createBlankLevel,
  draftProblems,
  findDependents,
  isNewerVersion,
  levelPackFiles,
  mayShare,
  parsePackSpec,
  preparePackInstall,
  readTgz,
  roomOf,
  searchPacks,
  simulateMaxDiameter,
  toPackId,
  writeTgz,
} from '../src/index.js';
import { fakeNpm, gltf, level, object, packFiles, packTgz } from './fixtures.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const env = (over: Partial<InstallEnv> = {}): InstallEnv => ({
  fetch: async () => {
    throw new Error('no network in this test');
  },
  builtIns: new Set(['@jeffscottward/katamari-pack-starter']),
  lookupBuiltIn: (id) =>
    id === 'starter:coin' ? ({ def: object(id), primitives: 1, vertices: 3 } as unknown as ObjectCost) : undefined,
  installed: [],
  savedLevels: [],
  blocked: new Set(),
  ...over,
});

const refusal = async (p: Promise<unknown>): Promise<PackError> => {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(PackError);
  return err as PackError;
};

describe('parsePackSpec', () => {
  it.each([
    ['katamari-pack-x', 'katamari-pack-x', 'latest'],
    [' @me/pack@1.2.3 ', '@me/pack', '1.2.3'],
    ['https://www.npmjs.com/package/@me/pack', '@me/pack', 'latest'],
    ['https://www.npmjs.com/package/@me/pack/v/2.0.0', '@me/pack', '2.0.0'],
    ['npm install @me/pack', '@me/pack', 'latest'],
  ])('reads %s', (input, name, version) => {
    expect(parsePackSpec(input)).toEqual({ name, version });
  });
  it.each(['', '../x', 'https://evil.example/x.tgz', 'a b', '@me', 'x@', 'x@1 2', '@me/../x', 'x/y', 'Ünï'])(
    'refuses %s',
    (input) => expect(parsePackSpec(input)).toBeNull(),
  );
  it('compares versions', () => {
    expect(isNewerVersion('1.10.0', '1.9.9')).toBe(true);
    expect(isNewerVersion('1.0.0', '1.0.0')).toBe(false);
    expect(isNewerVersion('1.0.0', '1.0.0-beta.1')).toBe(true);
    expect(isNewerVersion('1.0.0-beta.1', '1.0.0')).toBe(false);
    expect(isNewerVersion('', '1.0.0')).toBe(false);
  });
});

describe('tarballs', () => {
  it('reads back what it writes, long paths included, and drops code', async () => {
    const long = `models/${'deep/'.repeat(20)}thing.gltf`;
    const files = new Map([
      ['pack.json', new TextEncoder().encode('{}')],
      [long, new Uint8Array(1000).fill(7)],
      ['index.js', new TextEncoder().encode('alert(1)')],
    ]);
    const back = await readTgz(await writeTgz(files));
    expect([...back.keys()]).toEqual(['pack.json', long]);
    expect(back.get(long)).toEqual(files.get(long));
  });
  it('refuses damaged data and stops a small file that unpacks to a huge one', async () => {
    expect((await refusal(readTgz(new Uint8Array([1, 2, 3])))).message).toContain('not a valid npm package');
    const bomb = await writeTgz(new Map([['a.json', new Uint8Array(PACK_LIMITS.unpackedBytes + 1)]]));
    expect(bomb.length).toBeLessThan(200_000);
    expect((await refusal(readTgz(bomb))).message).toContain('larger than 40 MB');
  });
  it('writes the same bytes for the same files', async () => {
    expect(await packTgz()).toEqual(await packTgz());
  });
});

describe('preparePackInstall', () => {
  it('installs from npm and keeps only the files the game reads', async () => {
    const tgz = await packTgz({ change: (_f, set) => set('notes.json', { unused: true }) });
    const npm = await fakeNpm({ '@me/katamari-demo': await packTgz({ name: '@me/katamari-demo' }), 'katamari-pack-demo': tgz });
    const got = await preparePackInstall({ spec: 'katamari-pack-demo' }, env({ fetch: npm.fetch, now: () => 5 }));
    expect(got.stored).toMatchObject({ name: 'katamari-pack-demo', version: '1.0.0', source: 'npm', installedAt: 5 });
    expect(Object.keys(got.stored.files).sort()).toEqual(
      ['CREDITS.md', 'levels/l.json', 'models/a.gltf', 'objects/a.json', 'pack.json', 'package.json'].sort(),
    );
    expect(got.pack.levels[0]?.id).toBe('demo:l');
    expect((await preparePackInstall({ spec: '@me/katamari-demo' }, env({ fetch: npm.fetch }))).stored.name).toBe('@me/katamari-demo');
  });

  it('refuses a download that does not match the checksum', async () => {
    const npm = await fakeNpm({ 'katamari-pack-demo': await packTgz() }, true);
    const err = await refusal(preparePackInstall({ spec: 'katamari-pack-demo' }, env({ fetch: npm.fetch })));
    expect(err.issues[0]?.rule).toBe('integrity');
  });

  it('explains unknown names, no network, blocked and built-in packs without a download', async () => {
    const npm = await fakeNpm({});
    expect((await refusal(preparePackInstall({ spec: 'nope-pack' }, env({ fetch: npm.fetch })))).message).toContain('not on npm');
    expect((await refusal(preparePackInstall({ spec: 'some-pack' }, env()))).message).toContain('npm cannot be reached');
    npm.calls.length = 0;
    const blocked = env({ fetch: npm.fetch, blocked: new Set(['bad-pack']) });
    expect((await refusal(preparePackInstall({ spec: 'bad-pack' }, blocked))).message).toContain('blocked');
    expect((await refusal(preparePackInstall({ spec: '@jeffscottward/katamari-pack-starter' }, blocked))).message).toContain('already part');
    expect(npm.calls).toEqual([]);
  });

  it('refuses a tarball address outside the npm registry', async () => {
    const fetch = async () =>
      Response.json({ name: 'x-pack', version: '1.0.0', dist: { tarball: 'https://evil.example/x.tgz', integrity: 'sha512-AA==' } });
    expect((await refusal(preparePackInstall({ spec: 'x-pack' }, env({ fetch })))).message).toContain('not on the npm registry');
  });

  it('names missing packs, and accepts built-in objects', async () => {
    const needs = await packTgz({
      change: (_f, set) => set('levels/l.json', level('demo:l', ['other:x'], { packDependencies: ['katamari-pack-other'] })),
    });
    const err = await refusal(preparePackInstall({ tgz: needs }, env()));
    expect(err.needs).toEqual(['katamari-pack-other']);
    const usesStarter = await packTgz({
      change: (_f, set) =>
        set('levels/l.json', level('demo:l', ['starter:coin', 'demo:a'], { packDependencies: ['@jeffscottward/katamari-pack-starter'] })),
    });
    expect((await preparePackInstall({ tgz: usesStarter }, env())).pack.levels).toHaveLength(1);
  });

  it('refuses a level with objects nobody has', async () => {
    const tgz = await packTgz({ change: (_f, set) => set('levels/l.json', level('demo:l', ['ghost:thing'])) });
    expect((await refusal(preparePackInstall({ tgz }, env()))).issues[0]?.message).toContain('ghost:thing');
  });

  it('updates in place, but never breaks a saved level, takes another pack ID or changes the source', async () => {
    const old = await preparePackInstall({ tgz: await packTgz() }, env());
    const installed: InstalledPack[] = [old];
    const v2 = await packTgz({ version: '1.1.0' });
    expect((await preparePackInstall({ tgz: v2 }, env({ installed }))).stored.version).toBe('1.1.0');

    const without = await packTgz({
      version: '2.0.0',
      change: (_f, set) => {
        set('objects/a.json', object('demo:b'));
        set('levels/l.json', level('demo:l', ['demo:b']));
      },
    });
    const savedLevels = [level('local:mine', ['demo:a']) as KatamariLevelDef];
    expect((await refusal(preparePackInstall({ tgz: without }, env({ installed, savedLevels })))).message).toContain('old version stays');
    expect(findDependents(old, installed, savedLevels)).toEqual(['your level "Test level"']);

    const twin = await packTgz({ name: 'katamari-pack-twin' });
    expect((await refusal(preparePackInstall({ tgz: twin }, env({ installed })))).issues[0]?.rule).toBe('pack-id');

    const npm = await fakeNpm({ 'katamari-pack-demo': await packTgz() });
    expect((await refusal(preparePackInstall({ spec: 'katamari-pack-demo' }, env({ installed, fetch: npm.fetch })))).message).toContain('from a file');
  });

  it('keeps to 30 packs and 100 MB', async () => {
    const one = await preparePackInstall({ tgz: await packTgz() }, env());
    const others = (n: number, bytes = 1): InstalledPack[] =>
      Array.from({ length: n }, (_, i) => ({
        stored: { ...one.stored, name: `p${i}`, bytes },
        pack: { ...one.pack, manifest: { ...one.pack.manifest, id: `p${i}` } },
      }));
    const tgz = await packTgz();
    await preparePackInstall({ tgz }, env({ installed: others(PACK_LIMITS.installedPacks - 1) }));
    const full = env({ installed: others(PACK_LIMITS.installedPacks) });
    expect((await refusal(preparePackInstall({ tgz }, full))).message).toContain('Remove a pack first');
    const heavy = env({ installed: others(1, PACK_LIMITS.installedBytes) });
    expect((await refusal(preparePackInstall({ tgz }, heavy))).message).toContain('Remove a pack first');
  });

  it('refuses a package that is not a pack', async () => {
    const tgz = await writeTgz(new Map([['package.json', new TextEncoder().encode('{"name":"left-pad","version":"1.0.0"}')]]));
    expect((await refusal(preparePackInstall({ tgz }, env()))).message).toContain('not a Bundlebop pack');
  });

  it('accepts the carnival pack as it is published', async () => {
    const tgz = await writeTgz(readPackDirectory(path.join(REPO, 'packages/pack-carnival')));
    const got = await preparePackInstall({ tgz }, env());
    expect(got.pack.objects).toHaveLength(14);
    expect(draftProblems(got.pack.levels[0]!, (id) => {
      const def = got.pack.objects.find((o) => o.id === id);
      return def && { def, primitives: 1, vertices: 1 };
    })).toEqual([]);
  });
});

describe('search', () => {
  it('asks for the pack keyword and survives odd answers', async () => {
    let asked = '';
    const hits = await searchPacks(async (url) => {
      asked = url;
      return Response.json({ objects: [null, {}, { package: { name: 'a', version: '1.0.0', publisher: { username: 'u' } } }] });
    }, 'moon');
    expect(asked).toContain('keywords%3Akatamari-pack%20moon');
    expect(hits).toEqual([{ name: 'a', version: '1.0.0', description: '', publisher: 'u' }]);
  });
});

describe('level drafts', () => {
  const lookup = (id: string) => {
    const size = Number(id.split('-')[1]);
    return Number.isFinite(size) ? ({ def: object(id, size), primitives: 1, vertices: 3 } as unknown as ObjectCost) : undefined;
  };
  const withObjects = (ids: string[], target = 25) => {
    const l = createBlankLevel('Mine');
    return { ...l, targetDiameterCm: target, placements: ids.map((objectId, i) => ({ objectId, position: [i * 0.2, 0, 0] as [number, number, number] })) };
  };

  it('starts empty but complete: one object that fits makes it playable', () => {
    expect(draftProblems(createBlankLevel(), lookup)[0]?.message).toContain('at least one object');
    const ok = withObjects(['x:o-9', 'x:o-9', 'x:o-9', 'x:o-9']);
    expect(draftProblems(ok, lookup)).toEqual([]);
    expect(validateLevel(ok).valid).toBe(true);
  });
  it('knows that a small ball cannot pick up a big object', () => {
    const big = withObjects(['x:o-100', 'x:o-100'], 50);
    expect(simulateMaxDiameter(big, lookup)).toBeCloseTo(24);
    expect(draftProblems(big, lookup).at(-1)?.message).toContain('cannot be reached');
  });
  it('keeps everything inside when the room shrinks', () => {
    const l = applyRoom({ ...withObjects(['x:o-5']), placements: [{ objectId: 'x:o-5', position: [9, 0, -9] }] }, { ...roomOf(createBlankLevel()), widthM: 6, depthM: 8 });
    expect(l.placements[0]!.position[0]).toBeLessThan(l.bounds.maxX);
    expect(l.playerSpawn.position[2]).toBeLessThan(l.bounds.maxZ);
    expect(roomOf(l)).toMatchObject({ widthM: 6, depthM: 8 });
  });
});

describe('copies of finished levels', () => {
  const levels = ['level-living-room/levels/living-room', 'pack-story/levels/sunbeam-study', 'pack-story/levels/clover-courtyard', 'pack-story/levels/starlight-market', 'pack-carnival/levels/midway'];
  it.each(levels)('%s can be resized: one floor, four outer walls, nothing left standing inside', (file) => {
    const source = JSON.parse(fs.readFileSync(path.join(REPO, `packages/${file}.json`), 'utf8')) as KatamariLevelDef;
    const copy = adoptRoom(source);
    expect(roomOf(copy)).toMatchObject({ wallHeightM: source.bounds.wallHeight });
    const inner = (l: KatamariLevelDef) => l.surfaces.filter((s) => s.kind !== 'floor' && s.kind !== 'wall').map((s) => s.id);
    expect(inner(copy)).toEqual(source.surfaces.filter((s) => ['rug', 'platform', 'ramp'].includes(s.kind)).map((s) => s.id));
    const wide = applyRoom(copy, { ...roomOf(copy), widthM: 60, floorColor: '#123456' });
    expect(wide.surfaces.filter((s) => s.kind === 'floor').map((s) => s.color)).toEqual(['#123456']);
    expect(wide.surfaces.filter((s) => s.kind === 'wall')).toHaveLength(4);
    expect(wide.surfaces.filter((s) => s.kind === 'wall').every((s) => s.id.startsWith('room-wall-'))).toBe(true);
    expect(wide.bounds.maxX - wide.bounds.minX).toBeCloseTo(59.6);
    const tag = source.surfaces.find((s) => s.kind === 'floor')?.materialTag;
    expect(wide.surfaces[0]?.materialTag).toBe(tag);
    expect(validateLevel(wide).errors).toEqual([]);
  });
});

describe('export', () => {
  it('keeps the license and the name of the original author', () => {
    const alice = { ...createBlankLevel('Hill'), author: 'Alice', license: 'CC-BY-NC-4.0' };
    const files = levelPackFiles(alice, { title: 'Hill 2', author: 'Bob' }, () => undefined);
    const read = (p: string) => JSON.parse(new TextDecoder().decode(files.get(p))) as Record<string, string>;
    expect(read('package.json').license).toBe('CC-BY-NC-4.0');
    expect(read('pack.json').license).toBe('CC-BY-NC-4.0');
    expect(read('levels/level.json').author).toBe('Bob, after a level by Alice');
    expect(new TextDecoder().decode(files.get('CREDITS.md'))).toContain('Alice');
    expect(() => levelPackFiles({ ...alice, license: 'CC-BY-ND-4.0' }, { title: 'x', author: 'Bob' }, () => undefined)).toThrow(/does not clearly allow/);
    for (const license of ['all-rights-reserved', 'CC_BY_ND', 'personal use only', 'SEE LICENSE IN LICENSE.md', '']) expect(mayShare(license), license).toBe(false);
    for (const license of ['CC0-1.0', 'CC-BY-4.0', 'CC-BY-NC-SA-3.0', 'MIT']) expect(mayShare(license), license).toBe(true);
  });

  it('turns names into free pack IDs', () => {
    expect(toPackId('  Möon Räcer!! ')).toMatch(/^mo-?on-ra-?cer$/);
    expect(toPackId('Starter')).toBe('my-starter');
    expect(toPackId('日本')).toBe('pack-custom');
  });
  it('exports a level and a character that the gate accepts', async () => {
    const l = { ...createBlankLevel('Coin Run'), placements: [{ objectId: 'starter:coin', position: [0, 0, 0] as [number, number, number] }] };
    const files = levelPackFiles(l, { title: 'Coin Run', author: 'Me' }, () => '@jeffscottward/katamari-pack-starter');
    const got = await preparePackInstall({ tgz: await writeTgz(files) }, env());
    expect(got.stored.name).toBe('katamari-pack-coin-run');
    expect(got.pack.levels[0]).toMatchObject({ id: 'coin-run:level', packDependencies: ['@jeffscottward/katamari-pack-starter'] });

    const ch = characterPackFiles(
      { schemaVersion: '1.0.0', id: 'local:char-1', name: 'Bo', rigStyle: 'stiff', heightCm: 20, model: { gltf: 'models/x.gltf' }, basedOn: 'starter:cosmic-roller', customization: { headScale: 1.2 }, license: 'CC0-1.0', author: 'x' },
      gltf(),
      'Cosmic Roller, CC0-1.0',
      { title: 'Bo the Roller', author: 'Me' },
    );
    expect(validatePackFiles(ch).ok).toBe(true);
    expect(new TextDecoder().decode(ch.get('CREDITS.md'))).toContain('Cosmic Roller');
  });
});

describe('MemoryModStore', () => {
  it('stores copies', async () => {
    const store = new MemoryModStore();
    const l = createBlankLevel();
    await store.put('levels', { id: l.id, level: l, updatedAt: 1 });
    l.name = 'changed later';
    expect((await store.list('levels'))[0]?.level.name).toBe('My level');
    await store.delete('levels', l.id);
    expect(await store.list('levels')).toEqual([]);
  });
});

it('the fixture pack itself passes the gate', () => {
  expect(validatePackFiles(packFiles())).toMatchObject({ ok: true });
});
