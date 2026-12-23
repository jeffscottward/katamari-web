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

  it('the seesaw in Picnic Park reaches the treehouse', () => {
    const level = BUNDLEBOP_LEVELS.find((l) => l.id === 'bundlebop:picnic-park')!;
    const deck = level.surfaces.find((s) => s.id === 'treehouse')!;
    const sim = new KatamariSimulation(empty(level), registry);
    drop(sim, 10, -5, 0);
    let landed = false;
    for (let i = 0; i < 240; i++) {
      sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1 });
      landed ||= sim.grounded && Math.abs(sim.position.y - sim.coreRadiusM - top(deck)) < 0.02;
    }
    expect(landed).toBe(true);
  });

  it('rolling down a ramp does not bounce', () => {
    const level = BUNDLEBOP_LEVELS.find((l) => l.id === 'bundlebop:pillowfort-room')!;
    const sim = new KatamariSimulation(empty(level), registry);
    drop(sim, 9.4, -6.2, 2.5);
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

  it.each(each((s) => Boolean(s.motion)))('%s carries the ball', (_id, level, carrier) => {
    const sim = new KatamariSimulation(empty(level), registry);
    drop(sim, carrier.position[0], carrier.position[2], top(carrier));
    for (let i = 0; i < 120; i++) sim.stepFixed(EMPTY_CONTROL_FRAME);
    expect(sim.position.x - carrier.position[0]).toBeGreaterThan(1.2);
  });
});
