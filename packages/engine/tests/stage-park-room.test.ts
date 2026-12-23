import fs from 'node:fs';
import { EMPTY_CONTROL_FRAME } from '@jeffscottward/katamari-controls';
import { BUNDLEBOP_LEVELS, BUNDLEBOP_PACK } from '@jeffscottward/bundlebop-pack';
import { expandPattern, type KatamariLevelDef, type LevelPatternDef, type Vec2Tuple } from '@jeffscottward/katamari-schema';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ContentRegistry, KatamariSimulation, surfaceTopAt } from '../src/index.js';
import { driveRoute, type DriveStop } from './drive.js';
import { reachable } from './reach.js';
import { insidePolygon } from '../src/sim/terrain.js';

// The searches and drives take a few seconds each on a slow test computer.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const registry = new ContentRegistry();
registry.registerPack(BUNDLEBOP_PACK);

interface Expected {
  id: string;
  /** Heights in metres that items stand on. */
  heights: number[];
  /** The zones in the order of the route. */
  order: string[];
  /** A point behind each gate. */
  behind: Record<string, Vec2Tuple>;
  /** People that live only in this stage. */
  people: string[];
}
const STAGES: Expected[] = [
  {
    id: 'picnic-park',
    heights: [0, 1, 2, 3],
    order: ['gingham-lawn', 'allotments', 'boating-lake', 'fun-fair', 'hayloft-farm', 'rose-garden', 'bandstand-hill'],
    behind: { allotments: [-22, 4], 'boating-lake': [-9.6, -4], 'fun-fair': [2, 15], 'hayloft-farm': [25.8, 9.4], 'rose-garden': [16.4, -18.6], 'bandstand-hill': [-14, -16] },
    people: ['beekeeper', 'farmer', 'boatman', 'ice-cream-seller', 'showman', 'balloon-seller', 'painter', 'bird-watcher', 'picnic-dad', 'clown'],
  },
  {
    id: 'pillowfort-room',
    heights: [0, 0.3, 0.55, 2.6],
    order: ['rug-railway', 'block-city', 'under-the-bed', 'crayon-crossing', 'homework-desk', 'shelf-street', 'pillow-fort'],
    behind: { 'block-city': [-9, 11], 'under-the-bed': [-13, 1.6], 'crayon-crossing': [-4, 1], 'homework-desk': [9.8, -4], 'shelf-street': [14, 1.4], 'pillow-fort': [1, -4] },
    people: ['tin-drummer', 'ballerina', 'astronaut', 'knight', 'pirate', 'queen-doll', 'wizard', 'ranger'],
  },
];

describe.each(STAGES)('$id is laid out on purpose', ({ id, heights, order, behind, people }) => {
  const level = BUNDLEBOP_LEVELS.find((l) => l.id === `bundlebop:${id}`)!;
  const layout = JSON.parse(fs.readFileSync(new URL(`../../pack-bundlebop/layouts/${id}.json`, import.meta.url), 'utf8')) as { patterns: LevelPatternDef[] };
  const zone = (name: string) => level.zones!.find((z) => z.id === name)!;
  const inZone = (name: string, x: number, z: number) => {
    const [x0, z0, x1, z1] = zone(name).rect;
    return x >= x0 && x < x1 && z >= z0 && z < z1;
  };
  const still = level.surfaces.filter((s) => !s.motion);

  it('has at least four named zones and items on several heights', () => {
    expect(level.zones!.length).toBeGreaterThanOrEqual(4);
    expect(new Set(level.zones!.map((z) => z.name)).size).toBe(level.zones!.length);
    const found = level.placements.map((p) => surfaceTopAt(still, p.position[0], p.position[2]).y);
    for (const h of heights) expect(found.filter((y) => Math.abs(y - h) < 0.02).length, `items at ${h} m`).toBeGreaterThanOrEqual(10);
  });

  it('at least 80% of the items stand where a pattern puts them', () => {
    const expected = new Map(layout.patterns.map((p) => [p.id, { kind: p.kind, items: expandPattern(p) }]));
    const seen = new Map<string, number>();
    let repeated = 0;
    for (const item of level.placements) {
      if (item.patternId === undefined) continue;
      const { kind, items } = expected.get(item.patternId)!;
      const index = seen.get(item.patternId) ?? 0;
      seen.set(item.patternId, index + 1);
      expect(item.objectId).toBe(items[index]!.objectId);
      expect(Math.hypot(item.position[0] - items[index]!.position[0], item.position[2] - items[index]!.position[2])).toBeLessThan(0.001);
      if (kind !== 'scene') repeated += 1;
    }
    for (const [name, { items }] of expected) expect(seen.get(name), name).toBe(items.length);
    const authored = [...seen.values()].reduce((sum, n) => sum + n, 0);
    expect(authored / level.placements.length).toBeGreaterThanOrEqual(0.8);
    expect(repeated / level.placements.length).toBeGreaterThanOrEqual(0.6);
  });

  it('every pattern lies in the zone it is named for', () => {
    const outside = layout.patterns.filter((p) => {
      const [x0, z0, x1, z1] = zone(p.zoneId).rect;
      return expandPattern(p).some(({ position: [x, , z] }) => x < x0 - 1 || x > x1 + 1 || z < z0 - 1 || z > z1 + 1);
    });
    expect(outside.map((p) => p.id)).toEqual([]);
  });

  it('no item stands in a building or in a fence', () => {
    const thin = still.filter((s) => s.position[1] - s.size[1] / 2 < 2.6 && (s.kind === 'wall' || (s.kind === 'platform' && Math.min(s.size[0], s.size[2]) < 0.5)));
    const inside = level.placements.filter((p) => !p.motion && thin.some((s) =>
      Math.abs(p.position[0] - s.position[0]) < s.size[0] / 2 && Math.abs(p.position[2] - s.position[2]) < s.size[2] / 2));
    expect(inside.map((p) => p.instanceId)).toEqual([]);
  });

  it('painted ground on a height lies on something', () => {
    const hanging: string[] = [];
    for (const g of level.ground!.filter((piece) => (piece.y ?? 0) > 0.01)) {
      const xs = g.points.map((p) => p[0]);
      const zs = g.points.map((p) => p[1]);
      for (let x = Math.min(...xs) + 0.1; x < Math.max(...xs); x += 0.4) {
        for (let z = Math.min(...zs) + 0.1; z < Math.max(...zs); z += 0.4) {
          if (!insidePolygon(g.points, x, z)) continue;
          const gap = g.y! - surfaceTopAt(still.filter((s) => s.kind !== 'ramp'), x, z).y;
          if (gap > 0.05) hanging.push(`${g.texture} at ${x.toFixed(1)}, ${z.toFixed(1)}: ${gap.toFixed(2)} m`);
        }
      }
    }
    expect(hanging).toEqual([]);
  });

  it('has people of its own', () => {
    const elsewhere = new Set(BUNDLEBOP_LEVELS.filter((l) => l !== level).flatMap((l) => l.placements.map((p) => p.objectId)));
    const here = new Set(level.placements.map((p) => p.objectId));
    for (const person of people) {
      expect(here.has(`bundlebop:${person}`), person).toBe(true);
      expect(registry.getObject(`bundlebop:${person}`)!.category).toBe('person');
    }
    expect(people.filter((p) => !elsewhere.has(`bundlebop:${p}`)).length).toBeGreaterThanOrEqual(5);
  });

  it('a ball of the start size stays in the first zone', () => {
    const reach = reachable(level, registry, level.startDiameterCm);
    const [x, z] = level.route![1]!;
    expect(reach(x, z)).toBe(true);
    for (const [name, [bx, bz]] of Object.entries(behind)) expect(reach(bx, bz), name).toBe(false);
  });

  it.each(Object.entries(behind))('%s is closed below its size and open above it', (name, [x, z]) => {
    const { fromCm } = zone(name);
    expect(inZone(name, x, z)).toBe(true);
    expect(reachable(level, registry, fromCm! * 0.9)(x, z), 'below').toBe(false);
    expect(reachable(level, registry, fromCm! * 1.04)(x, z), 'above').toBe(true);
  });

  describe('the route', () => {
    let sim: KatamariSimulation;
    let stops: DriveStop[];
    let lap: DriveStop[];
    beforeAll(() => {
      sim = new KatamariSimulation(level as KatamariLevelDef, registry);
      stops = driveRoute(sim, level, { laps: 3 });
      lap = stops.slice(0, level.route!.length);
    });

    it('leads through every zone in order and is free all the way', () => {
      const visited: string[] = [];
      for (const s of lap) for (const z of level.zones!) if (s.reached && inZone(z.id, ...s.point) && !visited.includes(z.id)) visited.push(z.id);
      expect(visited).toEqual(order);
      expect(lap.filter((s) => !s.reached).map((s) => s.point.join())).toEqual([]);
    });

    it('gives enough to grow: each gate is reached with at least 5% to spare', () => {
      for (const name of order.slice(1)) {
        const first = lap.find((s) => s.reached && inZone(name, ...s.point))!;
        expect(first.diameterCm, name).toBeGreaterThan(zone(name).fromCm! * 1.05);
      }
    });

    it('reaches the goal in time, but not before the last zone', () => {
      expect(sim.goalReachedEver).toBe(true);
      const last = lap.find((s) => inZone(order.at(-1)!, ...s.point))!;
      expect(last.diameterCm).toBeLessThan(level.targetDiameterCm);
    });
  });
});

describe('A wall that hangs', () => {
  const room = BUNDLEBOP_LEVELS.find((l) => l.id === 'bundlebop:pillowfort-room')!;
  const frame = room.surfaces.find((s) => s.id === 'bed-frame')!;
  const cross = (bottom: number, diameterCm: number) => {
    const bed = { ...frame, position: [0, bottom + frame.size[1] / 2, 0] as [number, number, number], size: [4, frame.size[1], 4] as [number, number, number] };
    const level: KatamariLevelDef = { ...room, surfaces: [room.surfaces[0]!, bed], placements: [{ objectId: 'bundlebop:button', position: [19, 0, 17] }] };
    const sim = new KatamariSimulation(level, registry);
    sim.placeBall(0, 6, 0, diameterCm);
    for (let i = 0; i < 400; i += 1) sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1 });
    return sim.position.z;
  };

  it('lets a ball pass below it, and stops one that is too high', () => {
    expect(cross(3, 150)).toBeLessThan(-3);
    expect(cross(1, 150)).toBeGreaterThan(2);
  });
});
