import { describe, expect, it } from 'vitest';
import { EMPTY_CONTROL_FRAME } from '@jeffscottward/katamari-controls';
import type { ControlFrame } from '@jeffscottward/katamari-controls';
import type { KatamariLevelDef, KatamariObjectDef } from '@jeffscottward/katamari-schema';
import { LIVING_ROOM_LEVEL, LIVING_ROOM_PACK } from '@jeffscottward/katamari-level-living-room';
import { STARTER_PACK } from '@jeffscottward/katamari-pack-starter';
import { ContentRegistry, FIXED_TIMESTEP_SEC, KatamariSimulation } from '../src/index.js';

function makeControl(overrides: Partial<ControlFrame> = {}): ControlFrame {
  return {
    ...EMPTY_CONTROL_FRAME,
    activeSource: 'keyboard',
    ...overrides,
  };
}

function createStarterRegistry(): ContentRegistry {
  const reg = new ContentRegistry();
  reg.registerPack(STARTER_PACK);
  reg.registerPack(LIVING_ROOM_PACK);
  return reg;
}

describe('@jeffscottward/katamari-engine simulation & modular packs', () => {
  it('picks up only objects small enough, grows diameter, and modifies composite shape', () => {
    const reg = createStarterRegistry();
    const level: KatamariLevelDef = {
      ...LIVING_ROOM_LEVEL,
      id: 'level:test-pickup',
      startDiameterCm: 12,
      playerSpawn: { position: [0, 0, 2.0], yaw: 0 },
      placements: [
        // Small enough (<= 12 * 0.78 = 9.36 cm)
        { instanceId: 'tiny_1', objectId: 'starter:dice', position: [0, 0, 1.4] },
        { instanceId: 'tiny_2', objectId: 'starter:lego-brick', position: [0, 0, 1.0] },
        { instanceId: 'tiny_3', objectId: 'starter:battery', position: [0, 0, 0.5] },
        // Too big (88 cm chair > 12 * 0.78)
        { instanceId: 'big_chair', objectId: 'starter:chair', position: [0, 0, -1.2] },
      ],
    };

    const sim = new KatamariSimulation(level, reg);
    const startDia = sim.getSnapshot().diameterCm;

    // Roll forward toward items
    for (let i = 0; i < 120; i++) {
      sim.stepFixed(makeControl({ throttle: 1 }), FIXED_TIMESTEP_SEC);
    }

    const snap = sim.getSnapshot();
    expect(snap.collectedCount).toBe(3);
    expect(snap.diameterCm).toBeGreaterThan(startDia);
    expect(snap.compositeRadiusM).toBeGreaterThanOrEqual(snap.coreRadiusM);
    // Chair must remain uncollected in the world
    const chair = sim.items.find((it) => it.instanceId === 'big_chair');
    expect(chair?.state).toBe('world');
  });

  it('loads a brand-new custom object via JSON + GLTF with zero engine code changes', () => {
    const reg = createStarterRegistry();
    const customObj: KatamariObjectDef = {
      schemaVersion: '1.0.0',
      id: 'community:golden-acorn',
      name: 'Golden Acorn',
      category: 'nature',
      sizeCm: 5.5,
      weightGrams: 14,
      points: 77,
      model: { gltf: 'models/golden-acorn.gltf', collider: 'sphere' },
      sounds: { pickup: 'pickup_wood', bump: 'bump_wood', sfxCategory: 'wood' },
      tags: ['tiny', 'community'],
      license: 'CC0-1.0',
      author: 'community-modder',
    };
    const minimalGltf = {
      asset: { version: '2.0' },
      meshes: [{ primitives: [] }],
    };

    // Register solely via data — zero engine code changes
    reg.registerObject(customObj, minimalGltf, 'community-pack');
    expect(reg.resolveObjectGltf('community:golden-acorn')).toEqual(minimalGltf);

    const customLevel: KatamariLevelDef = {
      ...LIVING_ROOM_LEVEL,
      id: 'level:test-mod',
      startDiameterCm: 12,
      playerSpawn: { position: [0, 0, 1.0], yaw: 0 },
      placements: [
        { instanceId: 'acorn_1', objectId: 'community:golden-acorn', position: [0, 0, 0.4] },
      ],
    };

    const sim = new KatamariSimulation(customLevel, reg);
    for (let i = 0; i < 60; i++) {
      sim.stepFixed(makeControl({ throttle: 1 }), FIXED_TIMESTEP_SEC);
    }

    const snap = sim.getSnapshot();
    expect(snap.collectedCount).toBe(1);
    expect(snap.points).toBe(77);
    expect(snap.lastCollectedName).toBe('Golden Acorn');
  });

  it('knocks off attached items on high-speed hard impact with a wall or huge obstacle', () => {
    const reg = createStarterRegistry();
    const level: KatamariLevelDef = {
      ...LIVING_ROOM_LEVEL,
      id: 'level:test-knockoff',
      startDiameterCm: 12,
      bounds: { minX: -4, maxX: 4, minZ: -4, maxZ: 4, wallHeight: 4 },
      playerSpawn: { position: [0, 0, 2.0], yaw: 0 },
      placements: [
        { instanceId: 'a1', objectId: 'starter:dice', position: [0, 0, 1.4] },
        { instanceId: 'a2', objectId: 'starter:coin', position: [0, 0, 1.0] },
        { instanceId: 'a3', objectId: 'starter:candy', position: [0, 0, 0.6] },
        { instanceId: 'a4', objectId: 'starter:eraser', position: [0, 0, 0.2] },
      ],
    };

    const sim = new KatamariSimulation(level, reg);

    // Collect all 4 items
    for (let i = 0; i < 90; i++) {
      sim.stepFixed(makeControl({ throttle: 1 }), FIXED_TIMESTEP_SEC);
    }
    const beforeHit = sim.getSnapshot();
    expect(beforeHit.collectedCount).toBe(4);
    sim.drainEvents();

    // Trigger spin dash straight into north wall (z = -4)
    sim.stepFixed(
      makeControl({ throttle: 1, dashBurstTriggered: true, dashBurstStrength: 1 }),
      FIXED_TIMESTEP_SEC,
    );
    let sawKnockoff = false;
    for (let i = 0; i < 120; i++) {
      sim.stepFixed(makeControl({ throttle: 1 }), FIXED_TIMESTEP_SEC);
      const evs = sim.drainEvents();
      if (evs.some((e) => e.type === 'knockoff')) {
        sawKnockoff = true;
        break;
      }
    }

    const afterHit = sim.getSnapshot();
    expect(sawKnockoff).toBe(true);
    expect(afterHit.knockOffCount).toBeGreaterThanOrEqual(1);
    expect(afterHit.collectedCount).toBeLessThan(4);
    expect(afterHit.diameterCm).toBeLessThan(beforeHit.diameterCm);
    expect(afterHit.diameterCm).toBeGreaterThanOrEqual(level.startDiameterCm - 0.01);
  });

  it('climbs up the living room ramp onto the elevated table platform and drops cleanly with gravity', () => {
    const reg = createStarterRegistry();
    const sim = new KatamariSimulation(LIVING_ROOM_LEVEL, reg);

    // Position right at base of table ramp (x = 0.8, z = 0) facing +X (yaw = -PI/2)
    sim.position.x = 0.85;
    sim.position.z = 0.0;
    sim.facingYaw = -Math.PI / 2;

    for (let i = 0; i < 85; i++) {
      sim.stepFixed(makeControl({ throttle: 1 }), FIXED_TIMESTEP_SEC);
    }

    const onTable = sim.getSnapshot();
    // Should have climbed onto the table platform (x in [2.8, 5.4], ground y = 0.28)
    expect(onTable.position.x).toBeGreaterThan(2.8);
    expect(onTable.position.x).toBeLessThan(5.4);
    expect(onTable.position.y).toBeGreaterThan(0.28);

    // Keep rolling off the far east edge (x > 5.4) and verify gravity brings it back to floor
    for (let i = 0; i < 140; i++) {
      sim.stepFixed(makeControl({ throttle: 1 }), FIXED_TIMESTEP_SEC);
    }
    const backOnFloor = sim.getSnapshot();
    expect(backOnFloor.position.x).toBeGreaterThan(5.6);
    expect(backOnFloor.position.y).toBeLessThan(0.25);
    expect(backOnFloor.grounded).toBe(true);
  });

  it('executes Spin Charge Dash speed boost and 180-degree hop-over-ball flip', () => {
    const reg = createStarterRegistry();
    const sim = new KatamariSimulation(LIVING_ROOM_LEVEL, reg);

    // Normal cruise speed
    for (let i = 0; i < 90; i++) {
      sim.stepFixed(makeControl({ throttle: 1 }), FIXED_TIMESTEP_SEC);
    }
    const normalSpeed = sim.getSnapshot().speedMps;

    // Trigger dash burst
    sim.stepFixed(
      makeControl({ throttle: 1, dashBurstTriggered: true, dashBurstStrength: 1 }),
      FIXED_TIMESTEP_SEC,
    );
    for (let i = 0; i < 20; i++) {
      sim.stepFixed(makeControl({ throttle: 1 }), FIXED_TIMESTEP_SEC);
    }
    const dashSpeed = sim.getSnapshot().speedMps;
    expect(dashSpeed).toBeGreaterThan(normalSpeed * 1.45);
    expect(sim.getSnapshot().dashActive).toBe(true);

    // Trigger 180-degree hop-over-ball flip
    const yawBefore = sim.getSnapshot().facingYaw;
    sim.stepFixed(makeControl({ flip180Triggered: true }), FIXED_TIMESTEP_SEC);
    expect(sim.getSnapshot().flipActive).toBe(true);
    for (let i = 0; i < 25; i++) {
      sim.stepFixed(makeControl(), FIXED_TIMESTEP_SEC);
    }
    const yawAfter = sim.getSnapshot().facingYaw;
    expect(Math.abs(yawAfter - yawBefore - Math.PI)).toBeLessThan(0.05);
    expect(sim.getSnapshot().flipActive).toBe(false);
  });

  it('latches one-shot flip and dash triggers across >60Hz sub-step frames without dropping input', () => {
    const reg = createStarterRegistry();
    const sim = new KatamariSimulation(LIVING_ROOM_LEVEL, reg);

    // Frame 1 at 120Hz (dt = 1/120 < 1/60): accumulator has 0 fixed steps, trigger arrives here
    const events1 = sim.update(
      1 / 120,
      makeControl({ flip180Triggered: true, dashBurstTriggered: true, dashBurstStrength: 0.9 }),
    );
    expect(events1.length).toBe(0);
    expect(sim.getSnapshot().flipActive).toBe(false);

    // Frame 2 at 120Hz: control no longer has one-shot flags, but fixed step now runs and consumes latched triggers
    const events2 = sim.update(1 / 120 + 0.001, makeControl({ throttle: 1 }));
    expect(events2.some((e) => e.type === 'flip')).toBe(true);
    expect(events2.some((e) => e.type === 'dash')).toBe(true);
    expect(sim.getSnapshot().flipActive).toBe(true);
    expect(sim.getSnapshot().dashActive).toBe(true);
  });
});
