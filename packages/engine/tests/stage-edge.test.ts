import { EMPTY_CONTROL_FRAME } from '@jeffscottward/katamari-controls';
import { BUNDLEBOP_LEVELS, BUNDLEBOP_PACK } from '@jeffscottward/bundlebop-pack';
import {
  DEFAULT_VOLUME_FACTOR,
  diameterFromVolumeCm3,
  sphereVolumeCm3,
  validateLevel,
  type KatamariLevelDef,
  type LevelSurfaceDef,
  type ObjectCost,
  type Vec2Tuple,
} from '@jeffscottward/katamari-schema';
import { describe, expect, it, vi } from 'vitest';
import { simulateMaxDiameter } from '../../mods/src/level-draft.js';
import { ContentRegistry, KatamariSimulation, pathPoseAt, surfaceTopAt } from '../src/index.js';
import { reachable } from './reach.js';

vi.setConfig({ testTimeout: 60_000 });

const registry = new ContentRegistry();
registry.registerPack(BUNDLEBOP_PACK);
const stage = (id: string) => BUNDLEBOP_LEVELS.find((l) => l.id === `bundlebop:${id}`)! as KatamariLevelDef;
const PARK = stage('picnic-park');
const ROOM = stage('pillowfort-room');
const CITY = stage('buttonhook-city');
const NEW_STAGES = [
  { id: 'picnic-park', level: PARK },
  { id: 'pillowfort-room', level: ROOM },
];

const roll = (sim: KatamariSimulation, yaw: number, seconds: number, each?: () => boolean | void) => {
  sim.facingYaw = yaw;
  for (let i = 0; i < seconds * 60; i += 1) {
    sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1 });
    if (each?.()) return;
  }
};
/** Yaw 0 faces -Z. */
const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);
const EIGHT = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);
const FAR_BUTTON = (level: KatamariLevelDef): KatamariLevelDef['placements'] => [
  { objectId: 'bundlebop:button', position: [level.bounds.maxX - 0.3, 0, level.bounds.maxZ - 0.3] },
];

describe('Level field growth', () => {
  const BUTTON = registry.getObject('bundlebop:button')!;
  const buttonVolume = (growth: number) => sphereVolumeCm3(BUTTON.sizeCm * 2) * (BUTTON.volumeFactor ?? DEFAULT_VOLUME_FACTOR) * growth;
  /** Big buttons in a row in front of the ball, in an empty room of 20 m. */
  const flat = (growth?: number, count = 1): KatamariLevelDef => {
    const { growth: _own, zones: _zones, route: _route, ground: _ground, ...rest } = ROOM;
    return {
      ...rest,
      ...(growth === undefined ? {} : { growth }),
      bounds: { ...ROOM.bounds, minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
      playerSpawn: { position: [0, 0, 0], yaw: 0 },
      surfaces: [ROOM.surfaces.find((s) => s.kind === 'floor')!],
      placements: Array.from({ length: count }, (_, i) => ({ objectId: BUTTON.id, position: [0, 0, -1 - i * 0.5] as [number, number, number], scaleMultiplier: 2 })),
    };
  };
  const collectAll = (level: KatamariLevelDef) => {
    const sim = new KatamariSimulation(level, registry);
    roll(sim, 0, 5, () => sim.getStuckItems().length === level.placements.length);
    expect(sim.getStuckItems().length).toBe(level.placements.length);
    return sim;
  };
  const gain = (sim: KatamariSimulation) => sphereVolumeCm3(sim.diameterCm) - sphereVolumeCm3(sim.level.startDiameterCm);

  it('is 1 when it is absent, and 0.5 gives half of the volume of a pickup', () => {
    const absent = gain(collectAll(flat()));
    expect(absent).toBeCloseTo(buttonVolume(1), 6);
    expect(gain(collectAll(flat(1)))).toBe(absent);
    expect(gain(collectAll(flat(0.5))) / absent).toBeCloseTo(0.5, 8);
  });

  it.each([[0, false], [0.04, false], [0.05, true], [1, true], [1.01, false]])('schema: %s is valid: %s', (growth, valid) => {
    expect(validateLevel(flat()).valid).toBe(true);
    const result = validateLevel(flat(growth));
    expect(result.valid).toBe(valid);
    if (!result.valid) expect(result.errors.map((e) => e.path).join()).toContain('growth');
  });

  it.each([undefined, 0.42, 0.05])('a knocked-off item takes away the volume that it added (growth %s)', (growth) => {
    const sim = collectAll(flat(growth, 6));
    expect(gain(sim)).toBeCloseTo(6 * buttonVolume(growth ?? 1), 5);
    sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1, dashBurstTriggered: true, dashBurstStrength: 1 });
    roll(sim, 0, 5, () => sim.knockOffCount > 0);
    expect(sim.knockOffCount).toBeGreaterThan(0);
    expect(sim.getStuckItems().length).toBe(6 - sim.knockOffCount);
    expect(gain(sim)).toBeCloseTo((6 - sim.knockOffCount) * buttonVolume(growth ?? 1), 5);
  });

  it('simulateMaxDiameter follows it', () => {
    const lookup = (id: string) => ({ def: registry.getObject(id)! }) as ObjectCost;
    for (const growth of [undefined, 1, 0.5, 0.05]) {
      const level = flat(growth, 6);
      const expected = diameterFromVolumeCm3(sphereVolumeCm3(level.startDiameterCm) + 6 * buttonVolume(growth ?? 1));
      expect(simulateMaxDiameter(level, lookup)).toBeCloseTo(expected, 6);
      expect(simulateMaxDiameter(level, lookup)).toBeCloseTo(collectAll(level).diameterCm, 6);
    }
  });
});

describe('A wall that hangs', () => {
  const GAP = 1.5;
  /** Rolls a ball at a wall 4 m deep, and returns how far it came. */
  const cross = (bottom: number, diameterCm: number, deck = 0) => {
    const wall: LevelSurfaceDef = { id: 'beam', kind: 'wall', position: [0, bottom + 1, 0], size: [4, 2, 4], color: '#ffffff' };
    const floor: LevelSurfaceDef = { id: 'deck', kind: 'platform', position: [0, deck / 2, 0], size: [16, deck, 20], color: '#ffffff' };
    const level: KatamariLevelDef = { ...ROOM, surfaces: [ROOM.surfaces.find((s) => s.kind === 'floor')!, ...(deck ? [floor] : []), wall], placements: FAR_BUTTON(ROOM) };
    const sim = new KatamariSimulation(level, registry);
    sim.placeBall(0, 6, 0, diameterCm);
    roll(sim, 0, 5);
    return sim.position.z;
  };

  it.each([0, 1])('lets a ball below it that is exactly as high as the gap, but no higher one (floor at %s m)', (deck) => {
    expect(cross(deck + GAP, 149, deck), 'just below').toBeLessThan(-3);
    expect(cross(deck + GAP, 150, deck), 'exact').toBeLessThan(-3);
    expect(cross(deck + GAP, 151, deck), 'just above').toBeGreaterThan(2.7);
  });

  it.each([0, 1])('stops every ball when it stands (floor at %s m)', (deck) => {
    for (const cm of [10, 30, 150, 250]) expect(cross(deck, cm, deck), `${cm} cm`).toBeGreaterThan(2);
  });
});

describe.each([
  { id: 'buttonhook-city', level: CITY, hanging: [] as string[] },
  { id: 'picnic-park', level: PARK, hanging: [] },
  { id: 'pillowfort-room', level: ROOM, hanging: ['bed-frame', 'upper-shelves'] },
])('Walls of $id', ({ level, hanging }) => {
  const still = level.surfaces.filter((s) => !s.motion);
  const { minX, maxX, minZ, maxZ } = level.bounds;
  const walls = level.surfaces.filter((s) => s.kind === 'wall' && s.position[0] > minX && s.position[0] < maxX && s.position[2] > minZ && s.position[2] < maxZ);
  const stands = (s: LevelSurfaceDef) => s.position[1] - s.size[1] / 2 <= surfaceTopAt(still, s.position[0], s.position[2]).y + 0.01;

  it('all stand on the ground or on a platform, except the ones that hang on purpose', () => {
    expect(walls.length).toBeGreaterThan(5);
    expect(walls.filter((s) => !stands(s)).map((s) => s.id)).toEqual(hanging);
  });

  it.each([level.startDiameterCm, level.targetDiameterCm])('the ones that stand stop a ball of %s cm from every side', (cm) => {
    const r = cm / 200;
    // Without the trains and trams: they push the ball about, and their place depends on the time.
    const sim = new KatamariSimulation({ ...level, surfaces: still, timeLimitSec: 1e6, placements: FAR_BUTTON(level) }, registry);
    const through: string[] = [];
    let tries = 0;
    for (const s of walls.filter((w) => !w.motion && stands(w))) {
      const [cx, , cz] = s.position;
      const [hx, hz] = [s.size[0] / 2, s.size[2] / 2];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const [x, z] = [cx + dx * (hx + r + 0.4), cz + dz * (hz + r + 0.4)];
        if (x < minX + r || x > maxX - r || z < minZ + r || z > maxZ - r) continue;
        // Another building stands right beside this one, so no ball comes from here.
        if (walls.some((w) => w !== s && Math.abs(x - w.position[0]) < w.size[0] / 2 + r && Math.abs(z - w.position[2]) < w.size[2] / 2 + r)) continue;
        tries += 1;
        sim.placeBall(x, z, 0, cm);
        roll(sim, yawTo(-dx, -dz), 1.2, () => {
          if (Math.abs(sim.position.x - cx) >= hx || Math.abs(sim.position.z - cz) >= hz) return false;
          through.push(`${s.id} from ${dx},${dz}`);
          return true;
        });
      }
    }
    expect(tries).toBeGreaterThan(20);
    expect(through).toEqual([]);
  });
});

/** Farthest that a ball gets from here in one of 8 directions; stops looking at 1.5 m. */
const freeWay = (level: KatamariLevelDef, x: number, z: number, cm: number) => {
  let best = 0;
  const sim = new KatamariSimulation(level, registry);
  for (const yaw of EIGHT) {
    sim.reset();
    sim.placeBall(x, z, yaw, cm);
    // Settle first: being pushed out of an obstacle is not rolling.
    for (let i = 0; i < 10; i += 1) sim.stepFixed(EMPTY_CONTROL_FRAME);
    const from = { ...sim.position };
    roll(sim, yaw, 3, () => {
      best = Math.max(best, Math.hypot(sim.position.x - from.x, sim.position.z - from.z));
      return best >= 1.5;
    });
    if (best >= 1.5) break;
  }
  return best;
};

describe.each(NEW_STAGES)('A ball in the middle of the zones of $id', ({ level }) => {
  it.each(level.zones!.flatMap((z) => [1, 1.3].map((k) => ({ zone: z.id, k }))))('$zone, $k x its size: is not stuck', ({ zone, k }) => {
    const { rect: [x0, z0, x1, z1], fromCm } = level.zones!.find((z) => z.id === zone)!;
    // The route comes through some zones more than once: every pass has a middle.
    const passes: Vec2Tuple[][] = [];
    let open = false;
    for (const p of level.route!) {
      const inside = p[0] >= x0 && p[0] < x1 && p[1] >= z0 && p[1] < z1;
      if (inside && !open) passes.push([]);
      if (inside) passes.at(-1)!.push(p);
      open = inside;
    }
    expect(passes.length).toBeGreaterThan(0);
    for (const pass of passes) {
      const [x, z] = pass[Math.floor(pass.length / 2)]!;
      expect(freeWay(level, x, z, fromCm! * k), `from ${x},${z}`).toBeGreaterThanOrEqual(1.5);
    }
  });
});

describe('A ball that falls off a high place', () => {
  it.each([
    // The sizes are the ones that a ball has there; the starts are points of the route, or lie beside it.
    { name: 'desk, front, over the paper basket', level: ROOM, from: [12.6, -10.2], dir: [0, 1], cm: 80 },
    { name: 'top terrace, east side', level: PARK, from: [-4.4, -25], dir: [1, 0], cm: 170 },
    { name: 'lowest terrace, over the rail', level: PARK, from: [-6, -16.2], dir: [0, 1], cm: 230 },
  ] as Array<{ name: string; level: KatamariLevelDef; from: Vec2Tuple; dir: Vec2Tuple; cm: number }>)('$name: lands on the ground and can go on', ({ level, from, dir, cm }) => {
    const sim = new KatamariSimulation(level, registry);
    sim.placeBall(from[0], from[1], yawTo(...dir), cm);
    const top = sim.position.y - sim.coreRadiusM;
    expect(top).toBeGreaterThan(0.9);
    // The cushion hill, 0.25 m high where the ball comes down, is ground too.
    const down = () => sim.grounded && sim.position.y - sim.coreRadiusM < 0.4;
    roll(sim, sim.facingYaw, 4, down);
    for (let i = 0; i < 120 && !down(); i += 1) sim.stepFixed(EMPTY_CONTROL_FRAME);
    expect(down(), `on the ground at ${JSON.stringify(sim.position)}`).toBe(true);
    // Away from what stopped it.
    for (let i = 0; i < 30; i += 1) sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: -1 });
    const { x, z } = sim.position;
    const at = `${x.toFixed(2)},${z.toFixed(2)} with ${sim.diameterCm.toFixed(1)} cm`;
    const rest: KatamariLevelDef = { ...level, placements: level.placements.filter((_, i) => sim.items[i]!.state === 'world') };
    expect.soft(freeWay(rest, x, z, sim.diameterCm), `metres it can roll from ${at}`).toBeGreaterThanOrEqual(1.5);
    // Free floor is not enough, it can be a pit: the ball must get back to the first zone.
    const back = reachable({ ...rest, playerSpawn: { position: [x, 0, z], yaw: 0 } }, registry, sim.diameterCm);
    const [hx, hz] = level.route![1]!;
    expect.soft(back(hx, hz), `way out from ${at}`).toBe(true);
  });
});

describe('The pile of cushions beside the book stairs', () => {
  it.each([[12.8, -14.2, 80], [9.8, -11.4, 62], [9.8, -11.4, 90], [9.8, -16, 140]] as const)('keeps a ball that rolls west from %f, %f with %i cm on the desk', (x, z, cm) => {
    const sim = new KatamariSimulation(ROOM, registry);
    sim.placeBall(x, z, yawTo(-1, 0), cm);
    roll(sim, sim.facingYaw, 6, () => false);
    expect(sim.position.x).toBeGreaterThan(8);
    expect(sim.position.y - sim.coreRadiusM).toBeGreaterThan(2.5);
  });
});

describe('Corners that a ball enters only by flying', () => {
  // Each point was a pocket once: a ball that fell in there could not roll away.
  it.each([
    [ROOM, 18.3, -1.8, [78, 90, 104, 120]],
    [ROOM, 7.3, -12.3, [97, 101, 107]],
    [ROOM, 3.1, -17.4, [96, 100, 104]],
    [ROOM, 19.5, -8.6, [80, 98, 110]],
    [PARK, 3.9, -26.2, [158, 165, 187]],
  ] as Array<[KatamariLevelDef, number, number, number[]]>)('case %#', (level, x, z, sizes) => {
    for (const cm of sizes) expect(freeWay(level, x, z, cm), `${level.id} ${x}, ${z} with ${cm} cm`).toBeGreaterThanOrEqual(1.5);
  });
});

describe('Gates of Picnic Park hold a ball that does not roll on the ground', () => {
  const empty: KatamariLevelDef = { ...PARK, placements: FAR_BUTTON(PARK) };

  it.each([95, 110, 130, 150])('a %i cm ball on a wagon of the train does not climb over a hedge', (cm) => {
    const wagon = PARK.surfaces.find((s) => s.id === 'park-wagon-1')!;
    const [first] = wagon.motion!.points;
    expect(first).toEqual([0, 0, 0]);
    for (let wait = 0; wait <= 20; wait += 2) {
      const sim = new KatamariSimulation(empty, registry);
      while (sim.elapsedSec < wait) sim.stepFixed(EMPTY_CONTROL_FRAME);
      const { offset } = pathPoseAt(wagon.motion!, sim.elapsedSec);
      const x = wagon.position[0] + offset.x;
      if (x < -1) continue; // West of the garden the terrace is behind the hedge.
      sim.placeBall(x, wagon.position[2], 0, cm);
      sim.position.y = wagon.position[1] + wagon.size[1] / 2 + sim.coreRadiusM;
      roll(sim, 0, 3);
      expect(sim.position.z, `after ${wait} s, at x ${x.toFixed(1)}`).toBeGreaterThan(-14);
    }
  });

  it.each([35, 60, 110])('a %i cm ball that dashes off the trampoline stays on the lawn', (cm) => {
    const pad = PARK.surfaces.find((s) => s.id === 'trampoline')!;
    for (const vz of [-6, -2, 0]) {
      const sim = new KatamariSimulation(empty, registry);
      sim.placeBall(pad.position[0], pad.position[2], yawTo(1, 0), cm);
      for (let i = 0; i < 10 && sim.velocity.y < 1; i += 1) sim.stepFixed(EMPTY_CONTROL_FRAME);
      expect(sim.velocity.y).toBeGreaterThan(1);
      sim.velocity = { x: 13, y: sim.velocity.y, z: vz };
      roll(sim, sim.facingYaw, 3);
      expect(sim.position.x).toBeLessThan(-12);
    }
  });
});

describe.each(NEW_STAGES)('Moving items of $id', ({ level }) => {
  it('never enter a wall that stands on the ground', () => {
    const moving = level.placements.filter((p) => p.motion);
    expect(moving.length).toBeGreaterThan(20);
    const sim = new KatamariSimulation({ ...level, placements: moving }, registry);
    // A tiny ball in a corner: nothing runs from it and nothing is picked up.
    sim.placeBall(level.bounds.maxX - 0.05, level.bounds.minZ + 0.05, 0, 1);
    const walls = level.surfaces.filter((s) => s.kind === 'wall' && s.position[1] - s.size[1] / 2 < 0.05);
    const hits = new Map<string, string>();
    for (let i = 0; i < 60 * 60; i += 1) {
      sim.stepFixed(EMPTY_CONTROL_FRAME);
      if (i % 3) continue;
      const boxes = walls.map((s) => {
        const o = s.motion ? pathPoseAt(s.motion, sim.elapsedSec).offset : { x: 0, y: 0, z: 0 };
        return { id: s.id, x: s.position[0] + o.x, z: s.position[2] + o.z, top: s.position[1] + o.y + s.size[1] / 2, hx: s.size[0] / 2, hz: s.size[2] / 2 };
      });
      for (const [n, item] of sim.items.entries()) {
        const foot = item.position.y - item.radiusM;
        const half = item.half ?? { x: item.radiusM, z: item.radiusM };
        const [c, s] = [Math.abs(Math.cos(item.rotationY)), Math.abs(Math.sin(item.rotationY))];
        for (const b of boxes) {
          const [dx, dz] = [item.position.x - b.x, item.position.z - b.z];
          // Two boxes overlap when no side of the wall and no side of the item lies between them.
          const deep = Math.min(
            b.hx + half.x * c + half.z * s - Math.abs(dx),
            b.hz + half.x * s + half.z * c - Math.abs(dz),
            half.x + b.hx * c + b.hz * s - Math.abs(dx * Math.cos(item.rotationY) - dz * Math.sin(item.rotationY)),
            half.z + b.hx * s + b.hz * c - Math.abs(dx * Math.sin(item.rotationY) + dz * Math.cos(item.rotationY)),
          );
          const key = `${item.objectId} #${n} in ${b.id}`;
          if (foot < b.top && deep > 0.01 && deep > Number(hits.get(key)?.split(' ')[0] ?? 0)) {
            hits.set(key, `${deep.toFixed(2)} m at ${sim.elapsedSec.toFixed(1)} s, ${item.position.x.toFixed(2)},${item.position.z.toFixed(2)}`);
          }
        }
      }
    }
    expect(Object.fromEntries(hits)).toEqual({});
  });
});
