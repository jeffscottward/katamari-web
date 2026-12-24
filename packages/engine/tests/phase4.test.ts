import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EMPTY_CONTROL_FRAME } from '@jeffscottward/katamari-controls';
import { LIVING_ROOM_LEVEL } from '@jeffscottward/katamari-level-living-room';
import { STARTER_BALL_SKINS, STARTER_PACK } from '@jeffscottward/katamari-pack-starter';
import { STORY_PACK } from '@jeffscottward/katamari-pack-story';
import type { KatamariMusicDef } from '@jeffscottward/katamari-schema';
import {
  ContentRegistry,
  KatamariSimulation,
  MusicPlayer,
  SoundEngine,
  applyCustomization,
  automapTileHeight,
  boxProjectedGeometry,
  buildBallSkin,
  customizableRegions,
  surfaceTopAt,
  tintVertexColors,
} from '../src/index.js';
import { chooseEdges } from '../src/render/antialias.js';

const pack = (id: string, objectId: string, sizeCm = 5) => ({
  manifest: { ...STARTER_PACK.manifest, id, entries: {} },
  objects: [{ ...STARTER_PACK.objects[0]!, id: objectId, sizeCm }],
  gltfAssets: { [STARTER_PACK.objects[0]!.model.gltf]: { asset: { version: '2.0' }, owner: id } },
});

describe('ContentRegistry packs', () => {
  it('adds a pack completely or not at all', () => {
    const reg = new ContentRegistry();
    const broken = pack('one', 'one:a');
    expect(() => reg.registerPack({ ...broken, objects: [...broken.objects, { ...broken.objects[0]!, id: 'one:b', sizeCm: -1 }] })).toThrow(/one:b/);
    expect(reg.getAllObjects()).toEqual([]);
    expect(reg.getPacks()).toEqual([]);
  });
  it('refuses an ID that another pack owns and keeps the first one', () => {
    const reg = new ContentRegistry();
    reg.registerPack(pack('one', 'one:a'));
    expect(() => reg.registerPack(pack('two', 'one:a', 9))).toThrow(/already belongs to pack "one"/);
    expect(reg.getObject('one:a')?.sizeCm).toBe(5);
  });
  it('replaces a pack in place and removes exactly what it brought', () => {
    const reg = new ContentRegistry();
    reg.registerPack(pack('one', 'one:a'));
    reg.registerPack(pack('two', 'two:a'));
    reg.registerPack(pack('one', 'one:b', 7));
    expect(reg.getObject('one:a')).toBeUndefined();
    expect(reg.getObject('one:b')?.sizeCm).toBe(7);
    expect(reg.unregisterPack('one')).toEqual(['one:b']);
    // Both packs use the same model path; each keeps its own file.
    expect(reg.resolveObjectGltf('two:a')).toMatchObject({ owner: 'two' });
    reg.registerPack(pack('one', 'one:a'));
    expect(reg.resolveObjectGltf('one:a')).toMatchObject({ owner: 'one' });
  });
});

describe('looks never change the physics', () => {
  it('gives the same run for every ball skin and character', () => {
    const run = (skinId: string, characterId: string) => {
      const reg = new ContentRegistry();
      reg.registerPack(STARTER_PACK);
      const base = reg.getCharacter('starter:cosmic-roller')!;
      reg.registerCharacter({ ...base, id: characterId, customization: { headScale: 1.6, bodyScale: 1.6, limbScale: 0.6 } }, {}, 'local');
      const skin = reg.getBallSkin(skinId)!;
      buildBallSkin(skin, null);
      const sim = new KatamariSimulation(LIVING_ROOM_LEVEL, reg);
      for (let i = 0; i < 900; i += 1) {
        sim.update(1 / 60, { ...EMPTY_CONTROL_FRAME, throttle: 1, turn: i > 400 ? 0.1 : 0, flip180Triggered: i === 600 });
      }
      return sim.getSnapshot();
    };
    const first = run(STARTER_BALL_SKINS[0]!.id, 'local:a');
    expect(first.collectedCount).toBeGreaterThan(3);
    STARTER_BALL_SKINS.slice(1).forEach((s, i) => expect(run(s.id, `local:${i}`)).toEqual(first));
  });
  it.each(STARTER_BALL_SKINS.map((s) => [s.id, s] as const))('%s fits a ball of radius 1', (_id, skin) => {
    const box = new THREE.Box3().setFromObject(buildBallSkin(skin, null));
    const size = box.getSize(new THREE.Vector3());
    for (const n of size.toArray()) {
      expect(n).toBeGreaterThan(1.3);
      expect(n).toBeLessThan(2.4);
    }
  });
});

describe('character customization', () => {
  const rig = () => {
    const mat = () => new THREE.MeshStandardMaterial({ color: '#ffffff' });
    const node = (name: string, parent: THREE.Object3D, y = 0) => {
      const o = new THREE.Group();
      o.name = name;
      o.position.y = y;
      o.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat()), new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), mat()));
      parent.add(o);
      return o;
    };
    const root = new THREE.Group();
    const hips = new THREE.Group();
    hips.name = 'Hips';
    hips.position.y = 1;
    root.add(hips);
    const torso = node('Torso', hips);
    node('Head', torso, 1);
    node('LeftArm', torso).position.x = -1;
    node('RightArm', torso).position.x = 1;
    node('LeftLeg', hips);
    node('RightLeg', hips);
    return root;
  };
  const colorOf = (root: THREE.Object3D, name: string, i: number) =>
    ((root.getObjectByName(name)!.children[i] as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHexString();

  it('changes one clone and leaves the shared template alone', () => {
    const template = rig();
    const model = template.clone(true);
    const free = applyCustomization(model, { colors: { torso: '#ff0000', arms: '#00ff00' }, bodyScale: 1.5, limbScale: 0.8, headScale: 1.2, accessory: 'crown' });
    expect(colorOf(model, 'Torso', 0)).toBe('ff0000');
    expect(colorOf(model, 'Torso', 1)).toBe('ffffff'); // only the largest part is painted
    expect(colorOf(model, 'RightArm', 0)).toBe('00ff00');
    expect(colorOf(template, 'Torso', 0)).toBe('ffffff');
    expect(model.getObjectByName('Hips')!.position.y).toBeCloseTo(0.8); // feet stay on the floor
    expect(model.getObjectByName('LeftArm')!.position.x).toBeCloseTo(-1.5);
    expect(model.getObjectByName('Head')!.scale.x).toBeCloseTo(1.2); // not multiplied by the body width
    expect(model.getObjectByName('Head')!.children).toHaveLength(3);
    expect(template.getObjectByName('Head')!.children).toHaveLength(2);
    free();
  });
  it('knows which parts a model has', () => {
    expect(customizableRegions(rig())).toEqual(['torso', 'head', 'arms', 'legs']);
    expect(customizableRegions(new THREE.Group())).toEqual([]);
  });
});

describe('automap', () => {
  it('shows a pond lower and a hill higher than the floor', () => {
    const height = (kind: 'floor' | 'hill' | 'pond', topY: number) => automapTileHeight({ kind, topY, color: '#ffffff' });
    expect(height('pond', -0.05)).toBeLessThan(height('floor', 0));
    expect(height('hill', 1)).toBeGreaterThan(height('floor', 0));
  });
});

describe('box projection', () => {
  it('gives each side of a box square tiles in metres', () => {
    const geo = boxProjectedGeometry(new THREE.BoxGeometry(4, 1, 2), 2, false);
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    const normal = geo.getAttribute('normal');
    for (let i = 0; i < pos.count; i += 1) {
      const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      const [u, v] = Math.abs(normal.getY(i)) > 0.5 ? [x, -z] : Math.abs(normal.getX(i)) > 0.5 ? [z, y] : [x, y];
      expect(uv.getX(i)).toBeCloseTo(u / 2);
      expect(uv.getY(i)).toBeCloseTo(v / 2);
    }
  });
});

it('a wall inside the room stops the ball; the outer walls change nothing', () => {
  const reg = new ContentRegistry();
  reg.registerPack(STARTER_PACK);
  const roll = (surfaces: typeof LIVING_ROOM_LEVEL.surfaces) => {
    const sim = new KatamariSimulation({ ...LIVING_ROOM_LEVEL, surfaces, placements: [LIVING_ROOM_LEVEL.placements.at(-1)!] }, reg);
    for (let i = 0; i < 240; i += 1) sim.update(1 / 60, { ...EMPTY_CONTROL_FRAME, throttle: 1 });
    return sim.position.z;
  };
  const floor = LIVING_ROOM_LEVEL.surfaces.filter((s) => s.kind === 'floor');
  const open = roll(floor);
  expect(roll(LIVING_ROOM_LEVEL.surfaces.filter((s) => s.kind === 'floor' || s.kind === 'wall'))).toBe(open);
  const wall = { id: 'w', kind: 'wall' as const, position: [0, 0.5, 1] as [number, number, number], size: [3, 1, 0.2] as [number, number, number], color: '#ffffff' };
  expect(open).toBeLessThan(0);
  expect(roll([...floor, wall])).toBeGreaterThan(1.1);
});

it('surfaceTopAt gives the height the simulation uses', () => {
  const s = LIVING_ROOM_LEVEL.surfaces;
  expect(surfaceTopAt(s, 4.1, 0).y).toBeCloseTo(0.28);
  expect(surfaceTopAt(s, 1.95, 0).y).toBeCloseTo(0.14); // middle of the ramp
  expect(surfaceTopAt(s, 11, 11).surface).toBeNull();
});

it('pack music joins the playlist and leaves with its pack', () => {
  const own = { id: 'own', title: 'Own', artist: 'A', url: '/own.mp3', license: 'CC0-1.0', licenseUrl: '', sourceUrl: '' };
  const player = new MusicPlayer(new SoundEngine(), { recorded: [own] });
  const song: KatamariMusicDef = { schemaVersion: '1.0.0', id: 'x:song', title: 'Song', artist: 'A', bpm: 100, stepDiv: 2, leadWave: 'sine', bassWave: 'sine', lead: [60], bass: [0], chords: [[60]], license: 'CC0-1.0', author: 'A' };
  player.setPackTracks([song]);
  player.selectTrack('x:song');
  expect(player.getCurrentTrack()).toMatchObject({ title: 'Song', source: 'pack' });
  player.setPackTracks([]);
  expect(player.getCurrentTrack()?.source).toBe('recorded');
  expect(player.getPlaylist().some((t) => t.id === 'x:song')).toBe(false);
});

describe('edge smoothing', () => {
  it('uses multisampling except on the driver path that then loses floors', () => {
    const linuxGl = 'ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 3080 Ti/PCIe/SSE2, OpenGL ES 3.2)';
    expect(chooseEdges(linuxGl, 1)).toEqual({ antialias: false, pixelRatio: 1.5 });
    expect(chooseEdges(linuxGl, 2)).toEqual({ antialias: false, pixelRatio: 2 });
    for (const other of [
      'ANGLE (NVIDIA, Vulkan 1.4 (NVIDIA GeForce RTX 3080 Ti), NVIDIA)',
      'ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 Ti Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Max, Unspecified Version)',
      'Mali-G78',
      '',
    ]) {
      expect(chooseEdges(other, 3), other).toEqual({ antialias: true, pixelRatio: 1.5 });
    }
  });
});

describe('photo styles on models with baked colors', () => {
  const tint = (value: number) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array([0.2, 0.4, 0.1]), 3));
    tintVertexColors(geo, new THREE.Color(1, 1, 1), new THREE.Color(0.5, 0.5, 0.5), value);
    return [...(geo.getAttribute('color').array as Float32Array)].map((v) => Number(v.toFixed(3)));
  };
  it('tint 0 leaves the photo as it is, 1 gives it the color of the part', () => {
    expect(tint(0)).toEqual([1, 1, 1]);
    expect(tint(1)).toEqual([0.4, 0.8, 0.2]);
    expect(tint(0.5)).toEqual([0.7, 0.9, 0.6]);
  });
});

describe('content of version 0.5', () => {
  it('keeps the IDs of the hidden relics, which saved levels, packs and progress use', () => {
    const relics = STORY_PACK.objects.filter((o) => o.easterEgg).map((o) => o.id).sort();
    expect(relics).toEqual(['story:egg-block-blade', 'story:egg-heart-cube', 'story:egg-mystery-block', 'story:egg-prism-gem', 'story:egg-tri-shard']);
  });
});
