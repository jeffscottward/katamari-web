import fs from 'node:fs';
import { EMPTY_CONTROL_FRAME } from '@jeffscottward/katamari-controls';
import { BUNDLEBOP_LEVELS, BUNDLEBOP_PACK } from '@jeffscottward/bundlebop-pack';
import { expandPattern, type KatamariLevelDef, type LevelPatternDef } from '@jeffscottward/katamari-schema';
import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { KatamariCameraController } from '../src/render/camera.js';
import { ContentRegistry, KatamariSimulation, boxToPoint, rampTopAt, roundTopAt, surfaceTopAt } from '../src/index.js';
import { driveRoute } from './drive.js';

const registry = new ContentRegistry();
registry.registerPack(BUNDLEBOP_PACK);
const city = BUNDLEBOP_LEVELS.find((l) => l.id === 'bundlebop:buttonhook-city')!;
const layout = JSON.parse(
  fs.readFileSync(new URL('../../pack-bundlebop/layouts/buttonhook-city.json', import.meta.url), 'utf8'),
) as { patterns: LevelPatternDef[] };
const zone = (id: string) => city.zones!.find((z) => z.id === id)!;
const inZone = (id: string, x: number, z: number) => {
  const [x0, z0, x1, z1] = zone(id).rect;
  return x >= x0 && x < x1 && z >= z0 && z < z1;
};
const only = (placements: KatamariLevelDef['placements']): KatamariLevelDef => ({ ...city, placements });
const FAR = { objectId: 'bundlebop:button', position: [30, 0, -26] as [number, number, number] };

describe('Buttonhook City is laid out on purpose', () => {
  it('has named zones, several heights and a pond', () => {
    expect(city.zones!.length).toBeGreaterThanOrEqual(4);
    expect(new Set(city.zones!.map((z) => z.name)).size).toBe(city.zones!.length);
    const heights = new Set(city.placements.map((p) => Math.round(surfaceTopAt(city.surfaces, p.position[0], p.position[2]).y * 2) / 2));
    expect([...heights].filter((h) => h >= 1).length).toBeGreaterThanOrEqual(2);
    expect(city.surfaces.some((s) => s.kind === 'pond')).toBe(true);
    expect(city.surfaces.some((s) => s.kind === 'hill')).toBe(true);
  });

  it('at least 80% of the items stand where a pattern puts them', () => {
    const byId = new Map(layout.patterns.map((p) => [p.id, { pattern: p, items: expandPattern(p) }]));
    const seen = new Map<string, number>();
    let authored = 0;
    let repeated = 0;
    for (const item of city.placements) {
      if (item.patternId === undefined) continue;
      const { pattern, items } = byId.get(item.patternId)!;
      const index = seen.get(item.patternId) ?? 0;
      seen.set(item.patternId, index + 1);
      const expected = items[index]!;
      expect(item.objectId).toBe(expected.objectId);
      expect(Math.hypot(item.position[0] - expected.position[0], item.position[2] - expected.position[2])).toBeLessThan(0.001);
      authored += 1;
      if (pattern.kind !== 'scene') repeated += 1;
    }
    for (const [id, { items }] of byId) expect(seen.get(id), id).toBe(items.length);
    expect(authored / city.placements.length).toBeGreaterThanOrEqual(0.8);
    // Scenes are free lists of places. Most items must come from a line, ring, grid or spiral.
    expect(repeated / city.placements.length).toBeGreaterThanOrEqual(0.6);
  });

  it('every pattern lies in the zone it is named for', () => {
    const outside = layout.patterns.filter((p) => {
      const items = expandPattern(p);
      const near = ([x0, z0, x1, z1]: readonly number[], x: number, z: number) => x >= x0! - 5 && x <= x1! + 5 && z >= z0! - 5 && z <= z1! + 5;
      return items.some((i) => !near(zone(p.zoneId).rect, i.position[0], i.position[2]));
    });
    expect(outside.map((p) => p.id)).toEqual([]);
  });

  it('no item stands in a building or in a fence', () => {
    const solid = city.surfaces.filter((s) => !s.motion && (s.kind === 'wall' || (s.kind === 'platform' && s.size[0] * s.size[2] < 10)));
    const inside = city.placements.filter((p) => !p.motion && solid.some((s) =>
      Math.abs(p.position[0] - s.position[0]) < s.size[0] / 2 && Math.abs(p.position[2] - s.position[2]) < s.size[2] / 2 &&
      s.position[1] - s.size[1] / 2 < 1.1 && !/stall|bandstand|container/.test(s.id)));
    expect(inside.map((p) => p.instanceId)).toEqual([]);
  });
});

/** Ground that a ball of one size can reach from the start, on a grid. Items that it cannot pick up are in its way. */
function reachable(diameterCm: number): (x: number, z: number) => boolean {
  const STEP = 0.1;
  const { minX, maxX, minZ, maxZ } = city.bounds;
  const r = diameterCm / 200;
  const cols = Math.ceil((maxX - minX) / STEP);
  const rows = Math.ceil((maxZ - minZ) / STEP);
  const height = new Float32Array(cols * rows);
  const blocked = new Uint8Array(cols * rows);
  const still = city.surfaces.filter((s) => !s.motion);
  const paint = (x: number, z: number, reach: number, hit: (px: number, pz: number) => boolean) => {
    for (let c = Math.max(0, Math.floor((x - reach - minX) / STEP)); c <= Math.min(cols - 1, Math.ceil((x + reach - minX) / STEP)); c += 1) {
      for (let q = Math.max(0, Math.floor((z - reach - minZ) / STEP)); q <= Math.min(rows - 1, Math.ceil((z + reach - minZ) / STEP)); q += 1) {
        if (hit(minX + c * STEP, minZ + q * STEP)) blocked[q * cols + c] = 1;
      }
    }
  };
  // The edge of the level stops the side of the ball.
  for (let q = 0; q < rows; q += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (Math.min(c, cols - 1 - c) * STEP < r || Math.min(q, rows - 1 - q) * STEP < r) blocked[q * cols + c] = 1;
    }
  }
  for (let q = 0; q < rows; q += 1) for (let c = 0; c < cols; c += 1) height[q * cols + c] = surfaceTopAt(still, minX + c * STEP, minZ + q * STEP).y;
  for (const s of still) {
    if (s.kind !== 'wall') continue;
    const [w, , d] = s.size;
    paint(s.position[0], s.position[2], Math.max(w, d) / 2 + r, (x, z) => Math.abs(x - s.position[0]) < w / 2 + r && Math.abs(z - s.position[2]) < d / 2 + r);
  }
  const sim = new KatamariSimulation(city, registry);
  for (const item of sim.items) {
    if (item.motion || item.sizeCm <= diameterCm || !item.half) continue;
    const foot = item.position.y - item.radiusM;
    paint(item.position.x, item.position.z, item.radiusM * 1.5 + r, (x, z) => {
      const point = { x, y: foot + r, z };
      const center = { x: item.position.x, y: foot + item.half!.y, z: item.position.z };
      return boxToPoint(center, item.half!, item.rotationY, point).dist < r;
    });
  }
  const step = Math.max(r * 0.92, 0.08) + 0.05;
  // The ball stops with its side at a fence or a deck, unless it is high enough to roll onto it.
  for (const s of still) {
    if (s.kind !== 'platform') continue;
    const [w, h, d] = s.size;
    const top = s.position[1] + h / 2;
    paint(s.position[0], s.position[2], Math.max(w, d) / 2 + r, (x, z) => {
      const c = Math.round((x - minX) / STEP);
      const q = Math.round((z - minZ) / STEP);
      return Math.abs(x - s.position[0]) < w / 2 + r && Math.abs(z - s.position[2]) < d / 2 + r && height[q * cols + c]! + step < top;
    });
  }
  const seen = new Uint8Array(cols * rows);
  const cell = (x: number, z: number) => Math.round((z - minZ) / STEP) * cols + Math.round((x - minX) / STEP);
  const queue = [cell(city.playerSpawn.position[0], city.playerSpawn.position[2])];
  seen[queue[0]!] = 1;
  while (queue.length > 0) {
    const at = queue.pop()!;
    for (const next of [at % cols > 0 ? at - 1 : -1, at % cols < cols - 1 ? at + 1 : -1, at - cols, at + cols]) {
      if (next < 0 || next >= seen.length || seen[next] || blocked[next] || height[next]! - height[at]! > step) continue;
      seen[next] = 1;
      queue.push(next);
    }
  }
  return (x, z) => seen[cell(x, z)] === 1;
}

describe('Size gates of Buttonhook City', () => {
  // A point behind each gate, and the size that opens it.
  const places = {
    'duck-pond-park': [6.6, 14.6],
    'tailors-court': [-22, 9.4],
    'market-row': [-9.6, -8.4],
    'goods-yard': [6, -10.6],
    'button-station': [4.6, -19.2],
    'school-terrace': [21.4, 8],
    'depot-road': [14.5, 8],
  } as const;

  it('a ball of the start size stays in the lane', () => {
    const reach = reachable(city.startDiameterCm);
    expect(reach(-4, 22)).toBe(true);
    for (const [id, [x, z]] of Object.entries(places)) expect(reach(x, z), id).toBe(false);
  });

  it.each(Object.entries(places))('%s is closed below its size and open above it', (id, [x, z]) => {
    const { fromCm } = zone(id);
    expect(inZone(id, x, z)).toBe(true);
    expect(reachable(fromCm! * 0.9)(x, z), 'below').toBe(false);
    expect(reachable(fromCm! * 1.04)(x, z), 'above').toBe(true);
  });
});

describe('The route through Buttonhook City', () => {
  const sim = new KatamariSimulation(city, registry);
  const visited: string[] = [];
  const stops = driveRoute(sim, city, { laps: 3 });
  for (const s of stops) for (const z of city.zones!) if (s.reached && inZone(z.id, ...s.point) && !visited.includes(z.id)) visited.push(z.id);
  const lap = stops.slice(0, city.route!.length);

  it('leads through every zone in order, and each gate is open on arrival', () => {
    expect(visited).toEqual(['stitch-lane', 'duck-pond-park', 'market-row', 'goods-yard', 'button-station', 'school-terrace']);
    expect(lap.filter((s) => !s.reached).length).toBeLessThanOrEqual(2);
  });

  it('gives enough to grow: each gate is reached with at least 5% to spare', () => {
    for (const id of ['duck-pond-park', 'market-row', 'goods-yard', 'school-terrace']) {
      const first = lap.find((s) => s.reached && inZone(id, ...s.point))!;
      expect(first.diameterCm, id).toBeGreaterThan(zone(id).fromCm! * 1.05);
    }
  });

  it('reaches the goal in time, but not on the first lap', () => {
    expect(sim.goalReachedEver).toBe(true);
    expect(lap.at(-1)!.diameterCm).toBeLessThan(city.targetDiameterCm);
  });
});

describe('Hills, water and boxes', () => {
  const pond = city.surfaces.find((s) => s.kind === 'pond')!;
  const hill = city.surfaces.find((s) => s.kind === 'hill')!;

  it('a pond is a hollow and a hill is a rise, both flat at the edge', () => {
    expect(roundTopAt(pond, pond.position[0], pond.position[2])).toBeCloseTo(-pond.size[1], 5);
    expect(roundTopAt(pond, pond.position[0] + pond.size[0] / 2, pond.position[2])).toBeCloseTo(0, 5);
    expect(roundTopAt(hill, hill.position[0], hill.position[2])).toBeCloseTo(hill.size[1], 5);
    expect(roundTopAt(hill, hill.position[0] + hill.size[0], hill.position[2])).toBeCloseTo(0, 5);
  });

  it.each([30, 90, 240])('a %i cm ball gets out of the pond in every direction', (size) => {
    for (let i = 0; i < 16; i += 1) {
      const sim = new KatamariSimulation(only([FAR]), registry);
      sim.placeBall(pond.position[0], pond.position[2], (i / 16) * Math.PI * 2, size);
      sim.position.y = -pond.size[1] + sim.coreRadiusM;
      let wet = false;
      for (let k = 0; k < 420; k += 1) {
        sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1 });
        wet ||= sim.inWater;
        if (Math.hypot((sim.position.x - pond.position[0]) / pond.size[0], (sim.position.z - pond.position[2]) / pond.size[2]) > 0.5) break;
      }
      expect(wet).toBe(true);
      expect(sim.position.y - sim.coreRadiusM, `direction ${i}`).toBeGreaterThan(-0.02);
    }
  });

  it('a splash is reported once when the ball enters the water', () => {
    const sim = new KatamariSimulation(only([FAR]), registry);
    sim.placeBall(pond.position[0] + pond.size[0] / 2 + 0.6, pond.position[2], Math.PI / 2, 40);
    let splashes = 0;
    for (let k = 0; k < 90; k += 1) {
      sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1 });
      splashes += sim.drainEvents().filter((e) => e.type === 'splash').length;
    }
    expect(splashes).toBe(1);
  });

  it('things float on the pond', () => {
    const sim = new KatamariSimulation(city, registry);
    const duck = sim.items.find((i) => i.instanceId === 'duck-line-0')!;
    expect(duck.position.y - duck.radiusM).toBeGreaterThan(-0.1);
  });

  it('the ball stops at the post of a street lamp, not at an invisible ball around it', () => {
    const sim = new KatamariSimulation(only([{ objectId: 'bundlebop:street-lamp', position: [-10, 0, 22] }]), registry);
    sim.placeBall(-14, 22, -Math.PI / 2, 30);
    const half = sim.items[0]!.half!.x;
    let nearest = Infinity;
    for (let k = 0; k < 240; k += 1) {
      sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 0.6 });
      nearest = Math.min(nearest, sim.items[0]!.position.x - sim.position.x - half - sim.compositeRadiusM);
    }
    expect(nearest).toBeGreaterThan(-0.03);
    expect(nearest).toBeLessThan(0.05);
  });

  it('a turned box is met where it is drawn', () => {
    const half = { x: 1, y: 0.5, z: 0.1 };
    const zero = { x: 0, y: 0, z: 0 };
    expect(boxToPoint(zero, half, 0, { x: 0, y: 0, z: 1 }).dist).toBeCloseTo(0.9, 5);
    expect(boxToPoint(zero, half, Math.PI / 2, { x: 0, y: 0, z: 1.5 }).dist).toBeCloseTo(0.5, 5);
    expect(boxToPoint(zero, half, 0, { x: 0.5, y: 0, z: 0.05 }).dist).toBeLessThan(0);
  });
});

describe('People', () => {
  const people = BUNDLEBOP_PACK.objects.filter((o) => o.category === 'person');
  const run = (x: number, z: number, ballX: number, ballZ: number, size: number, frames = 90) => {
    const sim = new KatamariSimulation(only([{ objectId: 'bundlebop:baker', position: [x, 0, z] }]), registry);
    sim.placeBall(ballX, ballZ, 0, size);
    let fled = false;
    for (let k = 0; k < frames; k += 1) {
      sim.stepFixed(EMPTY_CONTROL_FRAME);
      fled ||= sim.items[0]!.fleeing;
    }
    return { sim, item: sim.items[0]!, fled };
  };

  it('there are many kinds, and each has a head, two arms and two legs that can move', () => {
    expect(people.length).toBeGreaterThanOrEqual(10);
    for (const person of people) {
      const model = BUNDLEBOP_PACK.gltfAssets[person.model.gltf] as { nodes: Array<{ name: string }>; meshes: Array<{ primitives: unknown[] }> };
      const names = model.nodes.map((n) => n.name);
      for (const limb of ['Body', 'Head', 'LeftArm', 'RightArm', 'LeftLeg', 'RightLeg']) expect(names, person.id).toContain(limb);
      expect(model.meshes.reduce((n, m) => n + m.primitives.length, 0), person.id).toBeGreaterThanOrEqual(12);
    }
  });

  it('they run from a ball that can take them, and ignore a small one', () => {
    const { item, fled } = run(-10, 22, -12.4, 22, 200);
    expect(fled).toBe(true);
    expect(item.position.x).toBeGreaterThan(-9);
    const calm = run(-10, 22, -11, 22, 40);
    expect(calm.fled).toBe(false);
    expect(calm.item.position.x).toBe(-10);
  });

  it('a wall or an edge stops them', () => {
    const { item } = run(-28.1, 17.4, -28.1, 20.4, 200, 400);
    const house = city.surfaces.find((s) => s.kind === 'wall' && Math.abs(s.position[0] + 28.1) < 0.01 && Math.abs(s.position[2] - 14.6) < 0.01)!;
    const [w, , d] = house.size;
    const inHouse = Math.abs(item.position.x - house.position[0]) < w / 2 && Math.abs(item.position.z - house.position[2]) < d / 2;
    expect(inHouse).toBe(false);
    const onPlatform = run(12, -20, 12, -17.9 - 0.9, 170, 300).item;
    expect(onPlatform.position.y - onPlatform.radiusM).toBeCloseTo(0.9, 2);
    expect(rampTopAt(city.surfaces.find((s) => s.id === 'school-ramp')!, 21.5, -9.3)).toBeCloseTo(0, 1);
  });
});

describe('walls hold', () => {
  const solid = city.surfaces.filter((s) => s.kind === 'wall' && !s.motion);
  const wallAt = (x: number, y: number, z: number) =>
    solid.find((s) => [x, y, z].every((v, i) => Math.abs(v - s.position[i]!) < s.size[i]! / 2 - 0.01));

  it('people who run from the ball never enter a wall', () => {
    const people = city.placements.filter((p) => registry.getObject(p.objectId)!.tags.includes('flees'));
    const sim = new KatamariSimulation(only(people), registry);
    let ran = 0;
    // The ball appears beside each person in turn, on all four sides.
    for (const target of sim.items) {
      for (let side = 0; side < 4; side += 1) {
        if (target.state !== 'world') break;
        const a = (side * Math.PI) / 2;
        const before = { ...target.position };
        sim.placeBall(target.position.x + Math.cos(a) * 1.6, target.position.z + Math.sin(a) * 1.6, 0, 150);
        for (let i = 0; i < 40; i += 1) {
          sim.stepFixed(EMPTY_CONTROL_FRAME);
          if (target.state !== 'world') break;
          if (!target.fleeing) continue;
          const { x, y, z } = target.position;
          expect(wallAt(x, y, z)?.id, `${target.objectId} at ${x.toFixed(2)}, ${z.toFixed(2)}`).toBeUndefined();
        }
        if (Math.hypot(target.position.x - before.x, target.position.z - before.z) > 0.3) ran += 1;
      }
    }
    expect(ran).toBeGreaterThan(40);
  });

  it('the camera stays out of the houses when the ball touches a wall', () => {
    const camera = new KatamariCameraController(16 / 9);
    camera.setBlockers(city.surfaces);
    const sim = new KatamariSimulation(only([FAR]), registry);
    const houses = solid.filter((s) => s.hidden && s.size[1] > 2 && s.size[0] > 3 && s.size[2] > 3);
    const { minX, maxX, minZ, maxZ } = city.bounds;
    let checked = 0;
    for (const h of houses) {
      for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const x = h.position[0] + nx * (h.size[0] / 2 + 0.16);
        const z = h.position[2] + nz * (h.size[2] / 2 + 0.16);
        if (x < minX + 1 || x > maxX - 1 || z < minZ + 1 || z > maxZ - 1) continue;
        // Houses in a row touch each other.
        if (wallAt(x, 0.15, z)) continue;
        // Looking away from the wall puts the camera behind the ball, where the house is.
        sim.placeBall(x, z, Math.atan2(-nx, -nz), 30);
        camera.reset();
        for (let i = 0; i < 90; i += 1) camera.update(sim.getSnapshot(), city.bounds, 1 / 60);
        const at: THREE.Vector3 = camera.camera.position;
        expect(wallAt(at.x, at.y, at.z)?.id, `camera at ${at.x.toFixed(2)}, ${at.y.toFixed(2)}, ${at.z.toFixed(2)}`).toBeUndefined();
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(8);
  });
});
