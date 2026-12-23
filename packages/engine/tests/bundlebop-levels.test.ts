import { EMPTY_CONTROL_FRAME } from '@jeffscottward/katamari-controls';
import { BUNDLEBOP_LEVELS, BUNDLEBOP_PACK } from '@jeffscottward/bundlebop-pack';
import { BUNDLEBOP_CHARACTER_IDS } from '@jeffscottward/bundlebop-pack/meta';
import { RESERVED_PACK_IDS, type KatamariLevelDef, type LevelSurfaceDef } from '@jeffscottward/katamari-schema';
import { describe, expect, it } from 'vitest';
import { ContentRegistry, KatamariSimulation, pathPoseAt, surfaceTopAt } from '../src/index.js';

const registry = new ContentRegistry();
registry.registerPack(BUNDLEBOP_PACK);

/** The set of a level with one far-away item, so that only the surfaces act on the ball. */
const empty = (level: KatamariLevelDef): KatamariLevelDef => ({
  ...level,
  placements: [{ objectId: 'bundlebop:button', position: [level.bounds.maxX - 0.3, 0, level.bounds.maxZ - 0.3] }],
});
const drop = (sim: KatamariSimulation, x: number, z: number, footY: number) => {
  sim.position = { x, y: footY + sim.coreRadiusM, z };
  sim.velocity = { x: 0, y: 0, z: 0 };
};
const top = (s: LevelSurfaceDef) => s.position[1] + s.size[1] / 2;
const YAW = { '-z': 0, '+z': Math.PI, '-x': Math.PI / 2, '+x': -Math.PI / 2 } as const;

const each = (kind: (s: LevelSurfaceDef) => boolean) =>
  BUNDLEBOP_LEVELS.flatMap((l) => l.surfaces.filter(kind).map((s) => [`${l.id} ${s.id}`, l, s] as const));

describe('Bundlebop pack', () => {
  it('cannot be replaced by an installed pack', () => {
    expect(RESERVED_PACK_IDS.has(BUNDLEBOP_PACK.manifest.id)).toBe(true);
  });

  it('gives the score server every crew member', () => {
    expect([...BUNDLEBOP_CHARACTER_IDS].sort()).toEqual(BUNDLEBOP_PACK.characters.map((c) => c.id).sort());
  });
});

describe('Bundlebop levels', () => {
  it.each(BUNDLEBOP_LEVELS.map((l) => [l.id, l] as const))('%s is dense and alive', (_id, level) => {
    expect(level.placements.length).toBeGreaterThanOrEqual(700);
    expect(new Set(level.placements.map((p) => p.objectId)).size).toBeGreaterThanOrEqual(30);
    expect(new Set(level.placements.filter((p) => p.motion).map((p) => p.objectId)).size).toBeGreaterThanOrEqual(10);
    expect(level.surfaces.filter((s) => s.kind === 'platform').length).toBeGreaterThanOrEqual(5);
  });

  it.each(BUNDLEBOP_LEVELS.map((l) => [l.id, l] as const))('%s: rolling straight ahead collects at once', (_id, level) => {
    const sim = new KatamariSimulation(level, registry);
    for (let i = 0; i < 300; i++) sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1 });
    expect(sim.getSnapshot().collectedCount).toBeGreaterThanOrEqual(6);
  });

  it.each(BUNDLEBOP_LEVELS.map((l) => [l.id, l] as const))('%s: movers stay on their surface', (_id, level) => {
    const still = level.surfaces.filter((s) => !s.motion);
    const floating: string[] = [];
    level.placements.forEach((p, i) => {
      if (!p.motion || p.motion.style === 'fly') return;
      const base = surfaceTopAt(still, p.position[0], p.position[2]).y;
      for (let t = 0; t < 60; t += 0.25) {
        const { offset } = pathPoseAt(p.motion, t);
        const gap = base - surfaceTopAt(still, p.position[0] + offset.x, p.position[2] + offset.z).y;
        if (Math.abs(gap) > 0.06) { floating.push(`item_${i} ${p.objectId} ${gap.toFixed(2)} m`); break; }
      }
    });
    expect(floating).toEqual([]);
  });

  it.each(BUNDLEBOP_LEVELS.map((l) => [l.id, l] as const))('%s: movers do not float after a platform has left', (_id, level) => {
    const sim = new KatamariSimulation(level, registry);
    const still = level.surfaces.filter((s) => !s.motion);
    for (let i = 0; i < 300; i++) sim.stepFixed(EMPTY_CONTROL_FRAME);
    const floating = sim.items
      .filter((i) => i.motion && i.motion.style !== 'fly' && i.state === 'world')
      .filter((i) => Math.abs(i.position.y - i.radiusM - surfaceTopAt(still, i.position.x, i.position.z).y) > 0.06)
      .map((i) => i.instanceId);
    expect(floating).toEqual([]);
  });

  it('the bridge in Picnic Park carries the ball over the water to the island', () => {
    const level = BUNDLEBOP_LEVELS.find((l) => l.id === 'bundlebop:picnic-park')!;
    const bridge = level.surfaces.find((s) => s.id === 'bridge')!;
    const sim = new KatamariSimulation(empty(level), registry);
    sim.placeBall(bridge.position[0], bridge.position[2] - bridge.size[2] / 2 - 0.8, Math.PI, 78);
    let wet = false;
    for (let i = 0; i < 150; i++) {
      sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1 });
      wet ||= sim.inWater;
      if (sim.position.z > -1.8) break;
    }
    expect(wet).toBe(false);
    expect(sim.position.z).toBeGreaterThan(-1.8);
  });

  it('rolling down a ramp does not bounce', () => {
    const level = BUNDLEBOP_LEVELS.find((l) => l.id === 'bundlebop:pillowfort-room')!;
    const ramp = level.surfaces.find((s) => s.id === 'ruler-ramp')!;
    const sim = new KatamariSimulation(empty(level), registry);
    drop(sim, ramp.position[0], ramp.position[2] - ramp.size[2] / 2 + 0.2, 2.5);
    sim.facingYaw = Math.PI;
    let bounces = 0;
    for (let i = 0; i < 300; i++) {
      sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1 });
      if (i > 20) bounces += sim.drainEvents().filter((e) => e.type === 'bounce').length;
    }
    expect(bounces).toBeLessThanOrEqual(1);
  });

  it.each(each((s) => s.kind === 'launcher'))('%s throws the ball at least 1.5 m up', (_id, level, pad) => {
    const sim = new KatamariSimulation(empty(level), registry);
    drop(sim, pad.position[0], pad.position[2], top(pad));
    let peak = 0;
    for (let i = 0; i < 90; i++) {
      sim.stepFixed(EMPTY_CONTROL_FRAME);
      peak = Math.max(peak, sim.position.y - sim.coreRadiusM - top(pad));
    }
    expect(peak).toBeGreaterThan(1.5);
  });

  it.each(each((s) => s.kind === 'ramp'))('%s carries the start ball to its upper end', (_id, level, ramp) => {
    const sim = new KatamariSimulation(empty(level), registry);
    const [x, y, z] = ramp.position;
    const [sx, sy, sz] = ramp.size;
    const dir = ramp.rampDirection!;
    const along = (dir[1] === 'x' ? sx : sz) / 2 - 0.1;
    const sign = dir[0] === '+' ? -1 : 1;
    drop(sim, dir[1] === 'x' ? x + sign * along : x, dir[1] === 'z' ? z + sign * along : z, y - sy / 2 + 0.05);
    sim.facingYaw = YAW[dir];
    let highest = 0;
    for (let i = 0; i < 300; i++) {
      sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1 });
      highest = Math.max(highest, sim.position.y - sim.coreRadiusM);
    }
    expect(highest).toBeGreaterThan(y + sy / 2 - 0.12);
  });

  it.each(each((s) => s.kind === 'ramp'))('%s cannot be entered through its side or its high end', (_id, level, ramp) => {
    const flat = level.surfaces.filter((s) => s.kind !== 'ramp' && !s.motion);
    const [x, y, z] = ramp.position;
    const alongX = ramp.rampDirection![1] === 'x';
    const uphill = ramp.rampDirection![0] === '+' ? 1 : -1;
    const [length, width] = alongX ? [ramp.size[0], ramp.size[2]] : [ramp.size[2], ramp.size[0]];
    const gap = 0.6;
    // Position along the ramp and across it, and the direction of the push.
    const starts = [
      ...[0.1, 0.3, 0.45].flatMap((t) => [1, -1].map((side) => ({ a: uphill * t * length, b: side * (width / 2 + gap), da: 0, db: -side }))),
      { a: uphill * (length / 2 + gap), b: 0, da: -uphill, db: 0 },
    ];
    for (const { a, b, da, db } of starts) {
      const [px, pz] = alongX ? [x + a, z + b] : [x + b, z + a];
      const [dx, dz] = alongX ? [da, db] : [db, da];
      const { minX, maxX, minZ, maxZ } = level.bounds;
      if (px < minX + 0.2 || px > maxX - 0.2 || pz < minZ + 0.2 || pz > maxZ - 0.2) continue;
      const foot = surfaceTopAt(flat, px, pz).y;
      const rampY = y - ramp.size[1] / 2 + (0.5 + Math.min(0.5, (a * uphill) / length)) * ramp.size[1];
      if (rampY < foot + 0.4) continue; // low enough to roll on, or reached from a platform
      const sim = new KatamariSimulation(empty(level), registry);
      drop(sim, px, pz, foot);
      sim.facingYaw = Math.atan2(-dx, -dz);
      for (let i = 0; i < 150; i++) {
        sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1 });
        expect(sim.position.y - sim.coreRadiusM, `from ${px.toFixed(1)}, ${pz.toFixed(1)}`).toBeLessThan(foot + 0.3);
      }
    }
  });

  it('a ball next to a ramp slides off its side without a jump', () => {
    const level = BUNDLEBOP_LEVELS.find((l) => l.id === 'bundlebop:pillowfort-room')!;
    const ramp = level.surfaces.find((s) => s.id === 'ruler-ramp')!;
    const sim = new KatamariSimulation(empty(level), registry);
    drop(sim, ramp.position[0] - ramp.size[0] / 2 - 0.03, ramp.position[2] + ramp.size[2] / 2, 0);
    for (let i = 0; i < 180; i++) {
      const before = { ...sim.position };
      const speed = Math.hypot(sim.velocity.x, sim.velocity.z);
      sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1 });
      expect(Math.abs(sim.position.x - before.x)).toBeLessThan(speed / 60 + 0.03);
    }
    expect(sim.position.y - sim.coreRadiusM).toBeLessThan(0.3);
  });

  it('an item that lies on a moving platform goes with it', () => {
    const city = BUNDLEBOP_LEVELS.find((l) => l.id === 'bundlebop:buttonhook-city')!;
    const tram = city.surfaces.find((s) => s.id === 'tram')!;
    const [x, , z] = tram.position;
    const sim = new KatamariSimulation({ ...city, placements: [
      { objectId: 'bundlebop:button', position: [x, 0, z] },
      { objectId: 'bundlebop:button', position: [x + 0.5, 0, z] },
    ] }, registry);
    const [lying, thrown] = sim.items;
    thrown!.velocity = { x: 0, y: 1.5, z: 0 };
    const offset = () => {
      const { offset: o } = pathPoseAt(tram.motion!, sim.getSnapshot().elapsedSec);
      return [lying!, thrown!].map((i) => [i.position.x - x - o.x, i.position.y - i.radiusM - top(tram) - o.y, i.position.z - z - o.z]);
    };
    for (let i = 0; i < 90; i++) sim.stepFixed(EMPTY_CONTROL_FRAME);
    const before = offset();
    expect(before[1]![1]).toBeCloseTo(0, 5);
    for (let i = 0; i < 600; i++) sim.stepFixed(EMPTY_CONTROL_FRAME);
    offset().flat().forEach((v, i) => expect(v).toBeCloseTo(before.flat()[i]!, 5));
  });

  it.each(each((s) => Boolean(s.motion)))('%s carries the ball', (_id, level, carrier) => {
    const sim = new KatamariSimulation(empty(level), registry);
    drop(sim, carrier.position[0], carrier.position[2], top(carrier));
    for (let i = 0; i < 120; i++) sim.stepFixed(EMPTY_CONTROL_FRAME);
    expect(sim.position.x - carrier.position[0]).toBeGreaterThan(1.2);
  });
});
