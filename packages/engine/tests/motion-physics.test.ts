import type { ControlFrame } from '@jeffscottward/katamari-controls';
import type {
  KatamariLevelDef,
  KatamariObjectDef,
  LevelPlacementDef,
  LevelSurfaceDef,
} from '@jeffscottward/katamari-schema';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { mergeModel } from '../src/render/merge-model.js';
import type { ContentRegistry } from '../src/content/registry.js';
import { pathPoseAt } from '../src/sim/motion.js';
import { bounceRestitution, KatamariSimulation } from '../src/sim/simulation.js';

const idle: ControlFrame = {
  throttle: 0,
  strafe: 0,
  turn: 0,
  flip180Triggered: false,
  dashCharging: false,
  dashCharge: 0,
  dashBurstTriggered: false,
  dashBurstStrength: 0,
  activeSource: 'none',
} as ControlFrame;

const pebble = {
  schemaVersion: '1.0.0',
  id: 'test:pebble',
  name: 'Pebble',
  category: 'test',
  sizeCm: 6,
  weightGrams: 10,
  points: 5,
  model: { gltf: 'models/none.gltf' },
  sounds: { pickup: 'pop', bump: 'thud', sfxCategory: 'wood' },
  tags: [],
  license: 'CC0-1.0',
  author: 'test',
} as KatamariObjectDef;

const registry = { getObject: () => pebble } as unknown as ContentRegistry;

function sim(surfaces: LevelSurfaceDef[], placements: LevelPlacementDef[] = []): KatamariSimulation {
  const level = {
    schemaVersion: '1.0.0',
    id: 'test:yard',
    name: 'Yard',
    description: '',
    startDiameterCm: 30,
    targetDiameterCm: 90,
    timeLimitSec: 300,
    playerSpawn: { position: [0, 0, 0], yaw: 0 },
    bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20, wallHeight: 4 },
    skyColor: '#ffffff',
    lighting: {},
    surfaces: [
      { id: 'floor', kind: 'floor', position: [0, -0.05, 0], size: [40, 0.1, 40], color: '#ffffff' },
      ...surfaces,
    ],
    placements,
    packDependencies: [],
    tags: [],
    license: 'CC0-1.0',
    author: 'test',
  } as unknown as KatamariLevelDef;
  return new KatamariSimulation(level, registry);
}

describe('falls and bounces', () => {
  it('bounces lower each time and then comes to rest', () => {
    const s = sim([]);
    s.position.y = 2.5;
    s.grounded = false;
    const peaks: number[] = [];
    let last = s.velocity.y;
    let bounces = 0;
    for (let i = 0; i < 600; i++) {
      s.stepFixed(idle);
      bounces += s.drainEvents().filter((e) => e.type === 'bounce').length;
      if (last > 0 && s.velocity.y <= 0) peaks.push(s.position.y);
      last = s.velocity.y;
    }
    expect(bounces).toBeGreaterThanOrEqual(2);
    expect(peaks[0]).toBeGreaterThan(s.coreRadiusM + 0.2);
    for (let i = 1; i < peaks.length; i++) expect(peaks[i]).toBeLessThan(peaks[i - 1]!);
    expect(s.grounded).toBe(true);
    expect(s.position.y).toBeCloseTo(s.coreRadiusM, 3);
  });

  it('returns less speed for a larger ball', () => {
    expect(bounceRestitution(20)).toBeCloseTo(0.45);
    expect(bounceRestitution(150)).toBeLessThan(bounceRestitution(60));
    expect(bounceRestitution(900)).toBe(0.25);
  });
});

describe('launchers and ramps', () => {
  it('a launcher throws the ball to the expected height', () => {
    const s = sim([
      { id: 'pad', kind: 'launcher', position: [0, 0.05, 0], size: [2, 0.1, 2], color: '#ffffff', launchSpeedMps: 8 },
    ]);
    let top = 0;
    let launched = false;
    for (let i = 0; i < 90; i++) {
      s.stepFixed(idle);
      launched ||= s.drainEvents().some((e) => e.type === 'launch');
      top = Math.max(top, s.position.y);
    }
    expect(launched).toBe(true);
    // v^2 / 2g = 2.2 m above the pad
    expect(top - s.coreRadiusM).toBeGreaterThan(1.9);
    expect(top - s.coreRadiusM).toBeLessThan(2.5);
  });

  it('the ball leaves the end of a ramp in the air', () => {
    const s = sim([
      { id: 'ramp', kind: 'ramp', position: [0, 0.6, -3], size: [3, 1.2, 4], color: '#ffffff', rampDirection: '-z' },
    ]);
    let air = 0;
    for (let i = 0; i < 300; i++) {
      s.stepFixed({ ...idle, throttle: 1 });
      if (s.position.z < -5) air = Math.max(air, s.position.y - s.coreRadiusM);
    }
    expect(air).toBeGreaterThan(1.2);
  });
});

describe('moving things', () => {
  const loop = { points: [[0, 0, 0], [4, 0, 0]] as [number, number, number][], speedMps: 1 };

  it('follows a closed path by mission time', () => {
    expect(pathPoseAt(loop, 0).offset.x).toBeCloseTo(0);
    expect(pathPoseAt(loop, 2).offset.x).toBeCloseTo(2);
    expect(pathPoseAt(loop, 6).offset.x).toBeCloseTo(2);
    expect(pathPoseAt(loop, 8).offset.x).toBeCloseTo(0);
  });

  it('a moving platform carries the ball', () => {
    const s = sim([
      { id: 'tram', kind: 'platform', position: [0, 0.05, 0], size: [2, 0.1, 2], color: '#ffffff', motion: loop },
    ]);
    for (let i = 0; i < 180; i++) s.stepFixed(idle);
    expect(s.position.x).toBeGreaterThan(2.5);
    expect(s.position.x).toBeLessThan(3.2);
  });

  it('a moving item can be rolled up and stays on the ball', () => {
    const s = sim([], [{ objectId: 'test:pebble', position: [-3, 0, 0], motion: loop }]);
    for (let i = 0; i < 240; i++) s.stepFixed(idle);
    expect(s.items[0]!.state).toBe('stuck');
    expect(s.items[0]!.motion).toBeNull();
  });
});

describe('merged models', () => {
  const part = (color: string, x: number, extra = {}) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color, ...extra }));
    mesh.position.x = x;
    return mesh;
  };

  it('keeps size, triangles and colors in one mesh', () => {
    const merged = mergeModel(new THREE.Group().add(part('#ff0000', 0), part('#0000ff', 2)))!;
    const mesh = merged.children[0] as THREE.Mesh;
    expect(merged.children).toHaveLength(1);
    expect(mesh.geometry.getAttribute('position').count).toBe(72);
    expect(new THREE.Box3().setFromObject(merged).getSize(new THREE.Vector3()).x).toBeCloseTo(3);
    const color = mesh.geometry.getAttribute('color');
    expect([color.getX(0), color.getZ(0), color.getX(71), color.getZ(71)]).toEqual([1, 0, 0, 1]);
  });

  it('leaves glass models alone', () => {
    expect(mergeModel(new THREE.Group().add(part('#ffffff', 0), part('#ffffff', 1, { transparent: true })))).toBeNull();
  });
});
