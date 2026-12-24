import { EMPTY_CONTROL_FRAME } from '@jeffscottward/katamari-controls';
import type { KatamariLevelDef, KatamariObjectDef } from '@jeffscottward/katamari-schema';
import { MAX_PICKUP_RATIO } from '@jeffscottward/katamari-schema';
import { describe, expect, it } from 'vitest';
import type { ContentRegistry, Quat, Vec3 } from '../src/index.js';
import {
  BallShape,
  KatamariSimulation,
  LUMPS,
  quatFromAxisAngle,
  quatIdentity,
  quatInverse,
  rotateVecByQuat,
  softLump,
} from '../src/index.js';

const CORE = 0.2;

/** The same numbers in every run. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function direction(next: () => number): Vec3 {
  const y = next() * 2 - 1;
  const a = next() * Math.PI * 2;
  const r = Math.sqrt(1 - y * y);
  return { x: r * Math.cos(a), y, z: r * Math.sin(a) };
}

const turnOf = (next: () => number): Quat => quatFromAxisAngle(direction(next), next() * Math.PI);

const object = (id: string, size: [number, number, number], volumeFactor?: number): KatamariObjectDef =>
  ({
    id: `test:${id}`, name: id, category: 'test', sizeCm: Math.max(...size) * 100, weightGrams: 10, points: 5,
    model: { gltf: 'none', colliderExtents: size }, sounds: { pickup: 'pop', bump: 'thud', sfxCategory: 'wood' }, tags: [],
    ...(volumeFactor === undefined ? {} : { volumeFactor }),
  }) as unknown as KatamariObjectDef;

const OBJECTS = [
  object('pole', [0.38, 0.03, 0.03]),
  object('crate', [0.3, 0.3, 0.3]),
  object('plate', [0.36, 0.02, 0.36]),
  object('pebble', [0.05, 0.05, 0.05]),
];

function yard(placements: KatamariLevelDef['placements'] = [], walls: KatamariLevelDef['surfaces'] = []): KatamariSimulation {
  const level = {
    id: 'test:yard', name: 'Yard', startDiameterCm: 40, targetDiameterCm: 900, timeLimitSec: 900,
    playerSpawn: { position: [0, 0, 0], yaw: 0 },
    bounds: { minX: -60, maxX: 60, minZ: -60, maxZ: 60, wallHeight: 4 },
    surfaces: [{ id: 'floor', kind: 'floor', position: [0, -0.05, 0], size: [120, 0.1, 120], color: '#ffffff' }, ...walls],
    placements,
  } as unknown as KatamariLevelDef;
  return new KatamariSimulation(level, { getObject: (id: string) => OBJECTS.find((o) => o.id === id) } as unknown as ContentRegistry);
}

/** A ball that has rolled over one of each kind of awkward item. */
function lumpyBall(): KatamariSimulation {
  const sim = yard([
    { objectId: 'test:pole', position: [0, 0, -0.6] },
    { objectId: 'test:crate', position: [0, 0, -1.3] },
    { objectId: 'test:plate', position: [0, 0, -2] },
  ]);
  for (let i = 0; i < 90; i += 1) sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1 });
  expect(sim.getStuckItems()).toHaveLength(3);
  return sim;
}

describe('the shape of the ball', () => {
  it('a long item raises the ball on its side only', () => {
    const shape = new BallShape();
    shape.reset(CORE);
    // Lies across the front of the ball, along x.
    shape.add({ x: 0, y: 0, z: -CORE }, quatIdentity(), { x: 0.19, y: 0.015, z: 0.015 }, false, CORE);
    expect(shape.reach(0.7071, 0, -0.7071)).toBeGreaterThan(CORE * 1.2);
    expect(shape.reach(-0.7071, 0, -0.7071)).toBeGreaterThan(CORE * 1.2);
    for (const [x, y, z] of [[0, 0, 1], [0, 1, 0], [0, -1, 0], [0.6, 0, 0.8]] as const) expect(shape.reach(x, y, z)).toBeCloseTo(CORE, 6);
  });

  it('no lump is higher than the cap, on the screen and under the ball', () => {
    const next = random(7);
    for (let i = 0; i < 400; i += 1) {
      const shape = new BallShape();
      shape.reset(CORE);
      // Up to one and a half times the ball, the most that it can pick up with the size power-up.
      const most = CORE * MAX_PICKUP_RATIO;
      const half = { x: next() * most, y: next() * most, z: next() * most };
      const lump = shape.add(direction(next), turnOf(next), half, i % 2 === 0, CORE);
      for (let n = 0; n < 40; n += 1) {
        const d = direction(next);
        expect(shape.reach(d.x, d.y, d.z)).toBeLessThanOrEqual(CORE * (1 + LUMPS.cap) + 1e-9);
      }
      const corner = Math.sqrt(lump.distM ** 2 + 2 * lump.distM * lump.depthM + lump.cornerM ** 2);
      expect(corner, JSON.stringify(half)).toBeLessThanOrEqual(CORE * (1 + LUMPS.cap) + 1e-9);
      if (Math.max(half.x, half.y, half.z) < CORE / 2) expect(lump.fit).toBeGreaterThanOrEqual(LUMPS.minFit);
    }
  });

  it('keeps small lumps and flattens large ones without a jump', () => {
    expect(softLump(0.05)).toBeGreaterThan(0.045);
    expect(softLump(50)).toBeLessThanOrEqual(LUMPS.cap);
    for (let h = 0; h < 3; h += 0.05) {
      const rise = softLump(h + 0.05) - softLump(h);
      expect(rise).toBeGreaterThan(0);
      expect(rise).toBeLessThanOrEqual(0.05 + 1e-9);
    }
  });

  it('more small items lower the unevenness, and so does growth', () => {
    const next = random(3);
    const shape = new BallShape();
    shape.reset(CORE);
    shape.add({ x: 0, y: -CORE, z: 0 }, quatIdentity(), { x: 0.19, y: 0.015, z: 0.015 }, false, CORE);
    const spreads = [shape.unevenness().spread];
    for (let round = 0; round < 3; round += 1) {
      for (let i = 0; i < 40; i += 1) shape.add(direction(next), turnOf(next), { x: 0.015, y: 0.015, z: 0.015 }, false, CORE);
      spreads.push(shape.unevenness().spread);
    }
    expect(spreads[1]).toBeLessThan(spreads[0]! * 0.8);
    expect(spreads[3]).toBeLessThan(spreads[0]! * 0.6);
    const lump = shape.add({ x: 0, y: CORE, z: 0 }, quatIdentity(), { x: 0.05, y: 0.05, z: 0.05 }, false, CORE);
    shape.setCore(CORE * 1.5);
    // Also in metres an old lump gets lower.
    expect(lump.farM - CORE * 1.5).toBeLessThan(lump.heightM * 0.8);
    let last = spreads[3]!;
    for (const core of [CORE * 1.3, CORE * 1.8, CORE * 3]) {
      shape.setCore(core);
      const { spread } = shape.unevenness();
      expect(spread).toBeLessThan(last);
      last = spread;
    }
  });

  it('forgets an item that is knocked off', () => {
    const shape = new BallShape();
    shape.reset(CORE);
    const lump = shape.add({ x: 0, y: 1, z: 0 }, quatIdentity(), { x: 0.05, y: 0.05, z: 0.05 }, true, CORE);
    expect(shape.maxReachM).toBeGreaterThan(CORE * 1.2);
    shape.remove(lump);
    shape.setCore(CORE);
    expect(shape.maxReachM).toBe(CORE);
    expect(shape.reach(0, 1, 0)).toBe(CORE);
  });
});

describe('a lumpy ball', () => {
  it('stands on its lumps: the centre goes up and down and never below the core or above the cap', () => {
    const sim = lumpyBall();
    const lifts: number[] = [];
    for (let i = 0; i < 240; i += 1) {
      sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 0.6 });
      lifts.push(sim.lumpyLiftM / sim.coreRadiusM);
    }
    expect(Math.min(...lifts)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...lifts)).toBeLessThanOrEqual(LUMPS.cap + LUMPS.hop);
    expect(Math.max(...lifts) - Math.min(...lifts)).toBeGreaterThan(0.12);
  });

  it.each([
    ['full stick', { throttle: 1 }, 60],
    ['a third of the stick', { throttle: 0.3 }, 180],
    ['backward', { throttle: -0.7 }, 120],
    ['sideways', { strafe: 1 }, 120],
    ['while a dash is charging', { throttle: 1, dashCharging: true }, 180],
  ])('rolls from rest with %s, however it lies', (_name, input, steps) => {
    const next = random(11);
    const sim = lumpyBall();
    for (let i = 0; i < 100; i += 1) {
      sim.placeBall(0, 0, next() * Math.PI * 2, sim.diameterCm);
      sim.quaternion = turnOf(next);
      const begin = { ...sim.position };
      for (let n = 0; n < steps; n += 1) sim.stepFixed({ ...EMPTY_CONTROL_FRAME, ...input });
      const way = Math.hypot(sim.position.x - begin.x, sim.position.z - begin.z);
      // At least half a turn, so it got over every lump in its way.
      expect(way, JSON.stringify(sim.quaternion)).toBeGreaterThan(Math.PI * sim.coreRadiusM);
    }
  });

  it('feels its lumps: the speed goes up and down on a flat floor', () => {
    const swing = (sim: KatamariSimulation) => {
      sim.placeBall(0, 40, 0, sim.diameterCm);
      const speeds: number[] = [];
      for (let i = 0; i < 360; i += 1) {
        sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 0.7 });
        if (i > 120) speeds.push(Math.hypot(sim.velocity.x, sim.velocity.z));
      }
      return (Math.max(...speeds) - Math.min(...speeds)) / Math.max(...speeds);
    };
    expect(swing(yard())).toBeLessThan(0.01);
    expect(swing(lumpyBall())).toBeGreaterThan(0.06);
  });

  it('puts an item where the ball on the screen touched it, also while it stands on a lump', () => {
    const sim = lumpyBall();
    sim.lumpyLiftM = 0.08;
    const item = sim.getStuckItems()[0]!;
    // The same item again, on the floor in front of the ball.
    sim.revertRejectedItemClaim(item.instanceId);
    sim.quaternion = quatIdentity();
    Object.assign(item, { state: 'world', pickupCooldownSec: 0, position: { x: sim.position.x, y: item.radiusM, z: sim.position.z - sim.coreRadiusM } });
    const lift = sim.lumpyLiftM;
    sim.stepFixed(EMPTY_CONTROL_FRAME);
    expect(item.state).toBe('stuck');
    const dir = rotateVecByQuat(item.lump!.dir, sim.quaternion);
    const down = sim.position.y + lift - item.half!.y;
    expect(dir.y / Math.abs(dir.z)).toBeCloseTo(-down / (sim.position.z - item.position.z), 6);
  });

  it('loses only a little speed, and comes to rest without input', () => {
    const smooth = yard();
    const lumpy = lumpyBall();
    smooth.placeBall(0, 40, 0, lumpy.diameterCm);
    lumpy.placeBall(0, 40, 0, lumpy.diameterCm);
    for (let i = 0; i < 480; i += 1) for (const s of [smooth, lumpy]) s.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1 });
    const [a, b] = [40 - smooth.position.z, Math.hypot(lumpy.position.x, 40 - lumpy.position.z)];
    expect(b).toBeGreaterThan(a * 0.85);
    expect(b).toBeLessThanOrEqual(a);
    for (let i = 0; i < 360; i += 1) lumpy.stepFixed(EMPTY_CONTROL_FRAME);
    const rest = { ...lumpy.position };
    for (let i = 0; i < 120; i += 1) lumpy.stepFixed(EMPTY_CONTROL_FRAME);
    expect(Math.hypot(lumpy.position.x - rest.x, lumpy.position.z - rest.z)).toBeLessThan(0.01);
  });

  it('draws an item where the physics has it, and forgets it after a knock-off', () => {
    const sim = lumpyBall();
    for (const item of sim.getStuckItems()) {
      expect(Math.hypot(item.localPos.x, item.localPos.y, item.localPos.z)).toBeCloseTo(item.lump!.distM, 9);
    }
    // Into the wall at full speed.
    sim.placeBall(0, -58, 0, sim.diameterCm);
    for (let i = 0; i < 240 && sim.knockOffCount === 0; i += 1) {
      sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1, dashBurstTriggered: i === 0, dashBurstStrength: 1 });
    }
    expect(sim.knockOffCount).toBeGreaterThan(0);
    expect(sim.items.filter((i) => i.state === 'world').every((i) => i.lump === null)).toBe(true);
    // What is off the ball is off its shape too, and the ball is round again without items.
    expect(sim.shape.maxReachM).toBeLessThanOrEqual(Math.max(...sim.getStuckItems().map((i) => i.lump!.farM), sim.coreRadiusM));
    for (const item of [...sim.getStuckItems()]) sim.revertRejectedItemClaim(item.instanceId);
    expect(sim.shape.maxReachM).toBe(sim.coreRadiusM);
  });

  it('a lump pushes the ball off a wall by a part of its height', () => {
    const sim = lumpyBall();
    const stop = () => {
      sim.placeBall(0, -59, 0, sim.diameterCm);
      for (let i = 0; i < 180; i += 1) sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 0.5 });
      return (60 + sim.position.z) / sim.coreRadiusM - 1;
    };
    const gaps = Array.from({ length: 24 }, (_, i) => {
      sim.quaternion = quatFromAxisAngle({ x: 1, y: 0.3, z: 0 }, i);
      return stop();
    });
    expect(Math.min(...gaps)).toBeGreaterThan(-1e-6);
    expect(Math.max(...gaps)).toBeGreaterThan(0.05);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(LUMPS.cap * LUMPS.sides + 1e-6);
  });

  it('spins on the spot while a dash is charging', () => {
    const sim = lumpyBall();
    sim.placeBall(0, 0, 0, sim.diameterCm);
    let turned = 0;
    for (let i = 0; i < 60; i += 1) {
      const before = sim.quaternion;
      sim.stepFixed({ ...EMPTY_CONTROL_FRAME, dashCharging: true });
      if (Math.abs(before.x - sim.quaternion.x) + Math.abs(before.w - sim.quaternion.w) > 1e-3) turned += 1;
    }
    expect(turned).toBeGreaterThan(55);
    expect(Math.hypot(sim.position.x, sim.position.z)).toBeLessThan(0.01);
  });

  it('does not collect through a wall', () => {
    const collected = (wallM: number) => {
      const next = random(5);
      let count = 0;
      for (let i = 0; i < 20; i += 1) {
        const sim = yard(
          [
            { objectId: 'test:pole', position: [0, 0, -0.6] },
            { objectId: 'test:crate', position: [0, 0, -1.3] },
            { objectId: 'test:crate', position: [0, 0, -10.19], instanceId: 'behind' },
          ],
          wallM > 0 ? [{ id: 'fence', kind: 'wall', position: [0, wallM / 2, -10], size: [20, wallM, 0.05], color: '#ffffff' }] : [],
        );
        for (let n = 0; n < 60; n += 1) sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1 });
        sim.placeBall(0, -9.5, 0, sim.diameterCm);
        sim.quaternion = turnOf(next);
        for (let n = 0; n < 120; n += 1) sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 0.6 });
        if (sim.items.find((item) => item.instanceId === 'behind')!.state === 'stuck') count += 1;
      }
      return count;
    };
    expect(collected(0)).toBe(20);
    expect(collected(2)).toBe(0);
    // The ball never climbs a wall, also not a low one.
    expect(collected(0.2)).toBe(0);
  });

  it('rolls off a steep lump and not up on it', () => {
    const next = random(2);
    const sim = lumpyBall();
    let sunk = 0;
    for (let i = 0; i < 60; i += 1) {
      sim.placeBall(0, 0, 0, sim.diameterCm);
      sim.quaternion = turnOf(next);
      const height = () => {
        const d = rotateVecByQuat({ x: 0, y: -1, z: 0 }, quatInverse(sim.quaternion));
        return sim.shape.reach(d.x, d.y, d.z);
      };
      const begin = height();
      for (let n = 0; n < 180; n += 1) sim.stepFixed(EMPTY_CONTROL_FRAME);
      expect(height()).toBeLessThan(begin + sim.coreRadiusM * 0.05);
      if (height() < begin - sim.coreRadiusM * 0.02) sunk += 1;
    }
    expect(sunk).toBeGreaterThan(10);
  });
});
