import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { KatamariLevelDef, ObjectCost } from '@jeffscottward/katamari-schema';
import { PACK_LIMITS, objectLookup, validateLevel, validatePackFiles } from '@jeffscottward/katamari-schema';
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
  isStage,
  levelPackFiles,
  mayShare,
  packsThatFit,
  preparePackInstall,
  readTgz,
  roomOf,
  setSurfaceHeight,
  simulateMaxDiameter,
  toPackId,
  writeTgz,
} from '../src/index.js';
import { drawLevelMap, fitLevel } from '../../../apps/web/src/level-map.js';
import { gltf, level, object, packFiles, packTgz } from './fixtures.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const env = (over: Partial<InstallEnv> = {}): InstallEnv => ({
  builtIns: new Map([
    ['@jeffscottward/katamari-pack-starter', 'pack-starter'],
    ['@jeffscottward/katamari-pack-carnival', 'carnival'],
  ]),
  lookupBuiltIn: (id) =>
    id === 'starter:coin' ? ({ def: object(id), primitives: 1, vertices: 3 } as unknown as ObjectCost) : undefined,
  installed: [],
  savedLevels: [],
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
    expect((await refusal(readTgz(new Uint8Array([1, 2, 3])))).message).toContain('not a valid pack');
    const bomb = await writeTgz(new Map([['a.json', new Uint8Array(PACK_LIMITS.unpackedBytes + 1)]]));
    expect(bomb.length).toBeLessThan(200_000);
    expect((await refusal(readTgz(bomb))).message).toContain('larger than 40 MB');
  });
  it('writes the same bytes for the same files', async () => {
    expect(await packTgz()).toEqual(await packTgz());
  });
});

describe('preparePackInstall', () => {
  it('keeps only the files the game reads', async () => {
    const tgz = await packTgz({ name: '@me/katamari-demo', change: (_f, set) => set('notes.json', { unused: true }) });
    const got = await preparePackInstall(tgz, env({ now: () => 5 }));
    expect(got.stored).toMatchObject({ name: '@me/katamari-demo', version: '1.0.0', installedAt: 5 });
    expect(Object.keys(got.stored.files).sort()).toEqual(
      ['CREDITS.md', 'levels/l.json', 'models/a.gltf', 'objects/a.json', 'pack.json', 'package.json'].sort(),
    );
    expect(got.pack.levels[0]?.id).toBe('demo:l');
  });

  it('keeps the models of scenery and surfaces', async () => {
    const tgz = await packTgz({
      change: (_f, set) => {
        const l = level('demo:l', ['demo:a']);
        set('levels/l.json', { ...l, scenery: [{ model: 'demo:tree', position: [0, 0, -9] }], surfaces: [{ ...l.surfaces[0], model: 'demo:tram' }] });
        for (const name of ['tree', 'tram', 'unused']) set(`models/${name}.gltf`, gltf());
      },
    });
    const { stored } = await preparePackInstall(tgz, env());
    expect(Object.keys(stored.files).filter((f) => f.startsWith('models/')).sort()).toEqual(['models/a.gltf', 'models/tram.gltf', 'models/tree.gltf']);
  });

  it.each([{ name: '../x' }, { name: 'Ünï' }, { name: 'x/y' }, { version: '1 2' }, { version: '' }])('refuses the package.json %o', async (over) => {
    expect((await refusal(preparePackInstall(await packTgz(over), env()))).message).toContain('valid name and version');
  });

  it('refuses the name and the pack ID of a pack of the game', async () => {
    const sameName = await packTgz({ name: '@jeffscottward/katamari-pack-carnival' });
    expect((await refusal(preparePackInstall(sameName, env()))).message).toContain('already part of the game');
    const sameId = await refusal(preparePackInstall(await packTgz({ id: 'carnival' }), env()));
    expect(sameId.issues[0]).toMatchObject({ rule: 'pack-id', message: expect.stringContaining('katamari-pack-carnival') });
  });

  it('names missing packs, and accepts built-in objects', async () => {
    const needs = await packTgz({
      change: (_f, set) => set('levels/l.json', level('demo:l', ['other:x'], { packDependencies: ['katamari-pack-other'] })),
    });
    const err = await refusal(preparePackInstall(needs, env()));
    expect(err.message).toContain('needs katamari-pack-other');
    const usesStarter = await packTgz({
      change: (_f, set) =>
        set('levels/l.json', level('demo:l', ['starter:coin', 'demo:a'], { packDependencies: ['@jeffscottward/katamari-pack-starter'] })),
    });
    expect((await preparePackInstall(usesStarter, env())).pack.levels).toHaveLength(1);
  });

  it('refuses a level with objects nobody has', async () => {
    const tgz = await packTgz({ change: (_f, set) => set('levels/l.json', level('demo:l', ['ghost:thing'])) });
    expect((await refusal(preparePackInstall(tgz, env()))).issues[0]?.message).toContain('ghost:thing');
  });

  it('updates in place, but never breaks a saved level, or takes another pack ID', async () => {
    const old = await preparePackInstall(await packTgz(), env());
    const installed: InstalledPack[] = [old];
    const v2 = await packTgz({ version: '1.1.0' });
    expect((await preparePackInstall(v2, env({ installed }))).stored.version).toBe('1.1.0');

    const without = await packTgz({
      version: '2.0.0',
      change: (_f, set) => {
        set('objects/a.json', object('demo:b'));
        set('levels/l.json', level('demo:l', ['demo:b']));
      },
    });
    const savedLevels = [level('local:mine', ['demo:a']) as KatamariLevelDef];
    expect((await refusal(preparePackInstall(without, env({ installed, savedLevels })))).message).toContain('old version stays');
    expect(findDependents(old, installed, savedLevels)).toEqual(['your level "Test level"']);

    // The same for a level that only takes scenery from the pack.
    const parkLevel = level('local:park', [], { scenery: [{ model: 'demo:a', position: [0, 0, 0] }] }) as KatamariLevelDef;
    expect(findDependents(old, installed, [parkLevel])).toHaveLength(1);
    const noModel = await packTgz({
      version: '3.0.0',
      change: (f, set) => {
        set('models/z.gltf', JSON.parse(new TextDecoder().decode(f.get('models/a.gltf'))));
        set('objects/a.json', { ...object('demo:a'), model: { ...object('demo:a').model, gltf: 'models/z.gltf' } });
        f.delete('models/a.gltf');
      },
    });
    expect((await refusal(preparePackInstall(noModel, env({ installed, savedLevels: [parkLevel] })))).message).toContain('old version stays');

    const twin = await packTgz({ name: 'katamari-pack-twin' });
    expect((await refusal(preparePackInstall(twin, env({ installed })))).issues[0]?.rule).toBe('pack-id');
  });

  it('keeps to 30 packs and 100 MB', async () => {
    const one = await preparePackInstall(await packTgz(), env());
    const others = (n: number, bytes = 1): InstalledPack[] =>
      Array.from({ length: n }, (_, i) => ({
        stored: { ...one.stored, name: `p${i}`, bytes },
        pack: { ...one.pack, manifest: { ...one.pack.manifest, id: `p${i}` } },
      }));
    const tgz = await packTgz();
    await preparePackInstall(tgz, env({ installed: others(PACK_LIMITS.installedPacks - 1) }));
    const full = env({ installed: others(PACK_LIMITS.installedPacks) });
    expect((await refusal(preparePackInstall(tgz, full))).message).toContain('Remove a pack first');
    const heavy = env({ installed: others(1, PACK_LIMITS.installedBytes) });
    expect((await refusal(preparePackInstall(tgz, heavy))).message).toContain('Remove a pack first');
  });

  it('refuses a package that is not a pack', async () => {
    const tgz = await writeTgz(new Map([['package.json', new TextEncoder().encode('{"name":"left-pad","version":"1.0.0"}')]]));
    expect((await refusal(preparePackInstall(tgz, env()))).message).toContain('not a Bundlebop pack');
  });

  it('reads the carnival pack as the build packs it', async () => {
    const files = readPackDirectory(path.join(REPO, 'packs/carnival'));
    expect(await readTgz(await writeTgz(files))).toEqual(files);
    const got = await preparePackInstall(await writeTgz(files), env({ builtIns: new Map() }));
    expect(got.pack.objects).toHaveLength(14);
    expect(draftProblems(got.pack.levels[0]!, (id) => {
      const def = got.pack.objects.find((o) => o.id === id);
      return def && { def, primitives: 1, vertices: 1 };
    })).toEqual([]);
  });
});

describe('packsThatFit', () => {
  const pack = (id: string, uses: string) => {
    const res = validatePackFiles(packFiles({ id, name: id, change: (_f, set) => set('levels/l.json', level(`${id}:l`, [uses, uses, uses])) }));
    if (!res.ok) throw new Error(JSON.stringify(res.issues));
    return { name: id, pack: res.pack };
  };
  it('also refuses a pack that needs a refused one, and keeps the rest', () => {
    // aa uses bb, bb uses cc, and cc uses a pack that did not load.
    const { fit, refused } = packsThatFit([pack('aa', 'bb:a'), pack('bb', 'cc:a'), pack('cc', 'gone:a'), pack('dd', 'dd:a')], () => undefined);
    expect(fit.map((p) => p.name)).toEqual(['dd']);
    expect(refused.map((r) => r.item.name)).toEqual(['cc', 'bb', 'aa']);
    expect(refused[0]!.error.issues[0]?.message).toContain('gone:a');
  });
  it('lets packs use objects of each other', () => {
    expect(packsThatFit([pack('aa', 'bb:a'), pack('bb', 'aa:a')], () => undefined).fit).toHaveLength(2);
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
  const levels = ['level-living-room/levels/living-room', 'pack-story/levels/sunbeam-study', 'pack-story/levels/clover-courtyard', 'pack-story/levels/starlight-market', '../packs/carnival/levels/midway'];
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

describe('stages', () => {
  const surface = (id: string, kind: string, y: number, height: number, extra = {}) => ({ id, kind, position: [0, y, 0], size: [4, height, 2], color: '#111111', ...extra });
  const stage = (id = 'demo:l') =>
    ({
      ...level(id, []),
      surfaces: [surface('ground', 'floor', -0.1, 0.2), surface('house', 'wall', 1, 2, { hidden: true }), surface('pond', 'pond', -0.2, 0.4, { hidden: true }), surface('hill', 'hill', 1, 2)],
      zones: [{ id: 'z', name: 'Z', rect: [-5, -5, 5, 5] }],
      route: [[0, 0], [1, 1]],
      scenery: [{ model: 'demo:tree', position: [1, 0, 1] }, { model: 'demo:tree', position: [40, 0, 0] }],
      ground: [{ texture: 'grass', color: '#00ff00', points: [[-5, -5], [5, -5], [5, 5]] }],
      lines: [{ points: [[0, 0], [1, 0]], widthM: 0.1, color: '#ffffff' }],
      placements: [{ objectId: 'demo:a', position: [0, 0, 3], patternId: 'row-1' }],
    }) as unknown as KatamariLevelDef;

  it('a copy keeps everything but the names of the patterns, and its room stays', () => {
    const source = stage();
    const copy = adoptRoom(source);
    expect(copy).toEqual({ ...source, placements: [{ objectId: 'demo:a', position: [0, 0, 3] }] });
    expect(source.placements[0]!.patternId).toBe('row-1');
    expect(applyRoom(copy, { ...roomOf(copy), widthM: 60, floorColor: '#123456' })).toBe(copy);
    expect([isStage(copy), isStage(createBlankLevel())]).toEqual([true, false]);
  });

  it('a copy of Buttonhook City can be played and exported', async () => {
    const res = validatePackFiles(readPackDirectory(path.join(REPO, 'packages/pack-bundlebop')), { builtIn: true });
    if (!res.ok) throw new Error(JSON.stringify(res.issues));
    const lookup = objectLookup([res.pack]);
    const source = res.pack.levels.find((l) => l.id.endsWith('buttonhook-city'))!;
    const copy = { ...adoptRoom(source), id: 'local:level-1', objectives: [] };
    expect(draftProblems(copy, lookup)).toEqual([]);
    const owner = '@jeffscottward/katamari-pack-bundlebop';
    const files = levelPackFiles(copy, { title: 'My City', author: 'Me' }, () => owner);
    const got = await preparePackInstall(await writeTgz(files), env({ builtIns: new Map([[owner, 'bundlebop']]), lookupBuiltIn: lookup }));
    expect(got.pack.levels[0]!.scenery).toEqual(source.scenery);
  });

  it('an exported copy never takes the ID of the pack its scenery comes from', () => {
    const files = levelPackFiles(adoptRoom(stage()), { title: 'Demo', author: 'Me' }, () => 'katamari-pack-demo');
    const res = validatePackFiles(files);
    expect(res.ok && res.pack.manifest.id).toBe('my-demo');
  });

  it('a new height never lifts a pond above its edge, or a hill off its foot', () => {
    const [, wall, pond, hill] = stage().surfaces;
    for (const s of [wall!, pond!, hill!]) setSurfaceHeight(s, 1.5);
    expect(pond!.position[1] + pond!.size[1] / 2).toBeCloseTo(0);
    expect(hill!.position[1] - hill!.size[1] / 2).toBeCloseTo(0);
    expect([wall, pond, hill].map((s) => s!.size[1])).toEqual([1.5, 1.5, 1.5]);
    expect(wall!.position[1]).toBe(0.75);
  });

  it('the map shows ground, round hills and ponds, and scenery in the room, but no hidden walls', () => {
    const drawn: string[] = [];
    let shape = '';
    const ctx = new Proxy({ fillStyle: '' } as Record<string, unknown>, {
      get: (state, key: string) =>
        key === 'fillStyle'
          ? state[key]
          : () => {
              if (key === 'beginPath') shape = '';
              else if (key === 'lineTo' || key === 'ellipse') shape = key;
              else if (key === 'fillRect') drawn.push(`rect ${String(state.fillStyle)}`);
              else if (key === 'fill' && shape) drawn.push(`${shape} ${String(state.fillStyle)}`);
            },
    });
    const l = stage();
    drawLevelMap(ctx as unknown as CanvasRenderingContext2D, 200, 200, l, fitLevel(l, 200, 200), () => undefined);
    expect(drawn).toEqual([
      'rect #e4cf9f',
      'rect #111111',
      'lineTo #00ff00',
      'ellipse #4aa8d8',
      'ellipse #111111',
      'rect rgba(15, 23, 42, 0.7)',
      'lineTo #c93820',
    ]);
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
    const got = await preparePackInstall(await writeTgz(files), env());
    expect(got.stored.name).toBe('katamari-pack-coin-run');
    // CONTRIBUTING.md: the folder in packs/ has the name of the pack ID.
    expect(new TextDecoder().decode(files.get('README.md'))).toContain(`packs/${got.pack.manifest.id}`);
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
