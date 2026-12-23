import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  validateBallSkin,
  validateCharacter,
  validateLevel,
  validateObject,
  validatePack,
} from '../src/validate.js';
import { validatePackDirectory } from '../src/node.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');

describe('@jeffscottward/katamari-schema validators', () => {
  it('validates a well-formed object definition', () => {
    const res = validateObject({
      schemaVersion: '1.0.0',
      id: 'mod:acorn',
      name: 'Golden Acorn',
      category: 'nature',
      sizeCm: 4.2,
      weightGrams: 7,
      points: 30,
      model: { gltf: 'models/acorn.gltf', collider: 'sphere' },
      sounds: { pickup: 'pickup_wood', bump: 'bump_wood', sfxCategory: 'wood' },
      tags: ['tiny', 'nature'],
      license: 'CC0-1.0',
      author: 'test',
    });
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it('rejects objects with invalid sizeCm or non-GLTF model extension', () => {
    const res = validateObject({
      schemaVersion: '1.0.0',
      id: 'mod:bad',
      name: 'Broken Item',
      category: 'test',
      sizeCm: -5,
      weightGrams: 10,
      points: 5,
      model: { gltf: 'models/bad.obj' },
      sounds: { pickup: 'a', bump: 'b' },
      tags: [],
      license: 'CC0-1.0',
      author: 'test',
    });
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThanOrEqual(2);
  });

  it('rejects levels where targetDiameterCm <= startDiameterCm or ramp lacks rampDirection', () => {
    const res = validateLevel({
      schemaVersion: '1.0.0',
      id: 'level:bad',
      name: 'Bad Level',
      description: 'Broken bounds & ramp',
      startDiameterCm: 50,
      targetDiameterCm: 20,
      timeLimitSec: 120,
      playerSpawn: { position: [0, 0, 0], yaw: 0 },
      bounds: { minX: -5, maxX: 5, minZ: -5, maxZ: 5, wallHeight: 3 },
      skyColor: '#bae6fd',
      lighting: {
        ambientColor: '#ffffff',
        ambientIntensity: 1,
        sunColor: '#ffffff',
        sunIntensity: 1,
        sunPosition: [5, 10, 5],
      },
      surfaces: [
        { id: 'r1', kind: 'ramp', position: [0, 0.2, 0], size: [2, 0.4, 2], color: '#ffffff' },
      ],
      placements: [{ objectId: 'starter:dice', position: [0, 0, 0] }],
      packDependencies: [],
      tags: ['test'],
      license: 'CC0-1.0',
      author: 'test',
    });
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.path.includes('targetDiameterCm'))).toBe(true);
    expect(res.errors.some((e) => e.path.includes('rampDirection'))).toBe(true);
  });

  it('validates character, ball-skin, and pack schemas', () => {
    expect(
      validateCharacter({
        schemaVersion: '1.0.0',
        id: 'mod:hero',
        name: 'Tiny Roller',
        rigStyle: 'stiff',
        heightCm: 24,
        model: { gltf: 'models/hero.gltf' },
        license: 'CC0-1.0',
        author: 'test',
      }).valid,
    ).toBe(true);

    expect(
      validateBallSkin({
        schemaVersion: '1.0.0',
        id: 'mod:star',
        name: 'Star Core',
        shape: 'star',
        primaryColor: '#22c55e',
        accentColor: '#facc15',
        license: 'CC0-1.0',
        author: 'test',
      }).valid,
    ).toBe(true);

    expect(
      validatePack({
        schemaVersion: '1.0.0',
        id: 'mod-pack',
        name: 'Mod Pack',
        version: '1.0.0',
        packType: 'objects',
        entries: { objects: ['objects/acorn.json'] },
        license: 'CC0-1.0',
        author: 'test',
        creditsFile: 'CREDITS.md',
      }).valid,
    ).toBe(true);
  });

  it('validates on-disk @jeffscottward/katamari-pack-starter and @jeffscottward/katamari-level-living-room directories including GLTF 2.0 files', () => {
    const starterReport = validatePackDirectory(path.join(REPO_ROOT, 'packages/pack-starter'), { builtIn: true });
    expect(starterReport.valid).toBe(true);
    expect(starterReport.counts.objects).toBeGreaterThanOrEqual(28);
    expect(starterReport.counts.characters).toBe(1);
    expect(starterReport.counts.ballSkins).toBe(5);

    const levelReport = validatePackDirectory(path.join(REPO_ROOT, 'packages/level-living-room'), { builtIn: true });
    expect(levelReport.valid).toBe(true);
    expect(levelReport.counts.levels).toBe(1);

    const storyReport = validatePackDirectory(path.join(REPO_ROOT, 'packages/pack-story'), { builtIn: true });
    expect(storyReport.valid).toBe(true);
    expect(storyReport.counts.objects).toBe(18);
    expect(storyReport.counts.characters).toBe(3);
    expect(storyReport.counts.levels).toBe(3);
  });

  it('enforces cross-field easterEgg tag requirement and validates powerUp schema', () => {
    const missingTag = validateObject({
      schemaVersion: '1.0.0',
      id: 'mod:secret',
      name: 'Secret Gem',
      category: 'easter-egg',
      sizeCm: 15,
      weightGrams: 100,
      points: 500,
      model: { gltf: 'models/secret.gltf' },
      sounds: { pickup: 'p', bump: 'b' },
      easterEgg: { nod: 'Retro nod' },
      tags: ['relic'],
      license: 'CC0-1.0',
      author: 'test',
    });
    expect(missingTag.valid).toBe(false);
    expect(missingTag.errors.some((e) => e.path === '/tags')).toBe(true);

    const validPowerUp = validateObject({
      schemaVersion: '1.0.0',
      id: 'mod:turbo',
      name: 'Hyper Bolt',
      category: 'power-up',
      sizeCm: 20,
      weightGrams: 80,
      points: 200,
      model: { gltf: 'models/turbo.gltf' },
      sounds: { pickup: 'p', bump: 'b' },
      powerUp: { kind: 'turbo', durationSec: 7, strength: 1.0 },
      tags: ['power-up'],
      license: 'CC0-1.0',
      author: 'test',
    });
    expect(validPowerUp.valid).toBe(true);
  });
});
