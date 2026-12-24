import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_CONTROL_FRAME } from '@jeffscottward/katamari-controls';
import type { KatamariLevelDef, KatamariObjectDef } from '@jeffscottward/katamari-schema';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  ContentRegistry,
  KatamariSimulation,
  SoundEngine,
  modelBaseDrop,
  placeOnSurface,
  surfaceNormal,
  surfaceTopAt,
} from '../src/index.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
/** Our own levels. Contributed packs follow the rules of `pnpm validate:packs`; these stricter ones would surprise them. */
const PACKS = [...fs.readdirSync(path.join(REPO, 'packages')).map((name) => `packages/${name}`), 'packs/carnival'].map((dir) => path.join(REPO, dir));
const packFiles = (dir: string): string[] =>
  PACKS.flatMap((pack) => {
    const full = path.join(pack, dir);
    return fs.existsSync(full)
      ? fs.readdirSync(full).filter((f) => f.endsWith('.json')).map((f) => path.join(full, f))
      : [];
  });

const registry = new ContentRegistry();
const modelFiles = new Map<string, string>();
for (const file of packFiles('objects')) {
  const def = JSON.parse(fs.readFileSync(file, 'utf8')) as KatamariObjectDef;
  registry.registerObject(def, {}, 'test');
  modelFiles.set(def.id, path.join(path.dirname(file), '..', def.model.gltf));
}
const levels = packFiles('levels').map((f) => JSON.parse(fs.readFileSync(f, 'utf8')) as KatamariLevelDef);

async function loadModel(objectId: string): Promise<THREE.Object3D> {
  const gltf = await new GLTFLoader().parseAsync(fs.readFileSync(modelFiles.get(objectId)!, 'utf8'), '');
  return gltf.scene;
}

afterEach(() => vi.unstubAllGlobals());

describe('grounding', () => {
  // three.js reports loading progress with this browser class, which Node lacks.
  beforeEach(() => vi.stubGlobal('ProgressEvent', Event));

  it('every object has the box of its model, because the ball rolls on that box', async () => {
    for (const def of registry.getAllObjects()) {
      if (def.powerUp) continue;
      const size = new THREE.Box3().setFromObject(await loadModel(def.id), true).getSize(new THREE.Vector3());
      size.toArray().forEach((side, i) => {
        // The generator of Bundlebop makes nothing thinner than 1 cm.
        expect(def.model.colliderExtents?.[i], `${def.id} side ${i}`).toBeCloseTo(Math.max(side, def.id.startsWith('bundlebop:') ? 0.01 : 0), 2);
      });
    }
  });

  it.each(levels.map((l) => [l.id, l] as const))('%s: every object rests on its surface', async (_id, level) => {
    const sim = new KatamariSimulation(level, registry);
    expect(sim.items.length).toBeGreaterThan(50);
    for (const item of sim.items) {
      const model = await loadModel(item.objectId);
      model.scale.setScalar((item.def.model.scale ?? 1) * item.scaleMultiplier);
      placeOnSurface(model, item, level.surfaces, item.rotationY, modelBaseDrop(model, item.radiusM));
      model.updateMatrixWorld(true);

      // Lowest vertex, measured along the normal of the surface under the object.
      const { x, z } = item.position;
      // A mover rides on the ground, not on a platform that passes by.
      const top = surfaceTopAt(item.motion ? level.surfaces.filter((s) => !s.motion) : level.surfaces, x, z);
      const normal = surfaceNormal(top.surface, x, z);
      const origin = new THREE.Vector3(x, top.y, z);
      let gap = Infinity;
      model.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        const pos = (node.geometry as THREE.BufferGeometry).getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
          gap = Math.min(gap, v.sub(origin).dot(normal));
        }
      });
      // People stay upright on a slope, so one foot stands a little deeper than the other.
      const lean = item.def.category === 'person' ? Math.sqrt(1 - normal.y ** 2) * 0.2 * (item.sizeCm / 100) : 0;
      expect(Math.abs(gap), `${item.instanceId} (${item.objectId}) gap in metres`).toBeLessThan(0.002 + lean);
    }
  });
});

describe('pickup', () => {
  const rollInto = (objectId: string, sizeCm: number): string => {
    const base = levels.find((l) => l.id === 'level:living-room')!;
    const def = registry.getObject(objectId)!;
    const level: KatamariLevelDef = {
      ...base,
      surfaces: base.surfaces.filter((s) => s.kind === 'floor'),
      playerSpawn: { position: [0, 0, 2], yaw: 0 },
      placements: [{ objectId, position: [0, 0, 1], scaleMultiplier: sizeCm / def.sizeCm }],
    };
    const sim = new KatamariSimulation(level, registry);
    for (let i = 0; i < 240; i++) {
      sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1 }, 1 / 60);
      if (sim.drainEvents().some((e) => e.type === 'bump')) return 'bumped';
      if (sim.items[0]!.state === 'stuck') return 'stuck';
    }
    return 'missed';
  };
  const ids = [...modelFiles.keys()].filter((id) => !registry.getObject(id)!.powerUp);

  it.each(ids)('%s sticks on first contact at 98%% of the ball, not at 110%%', (id) => {
    expect(rollInto(id, 24 * 0.98)).toBe('stuck');
    expect(rollInto(id, 24 * 1.1)).not.toBe('stuck');
  });

  it.each(levels.map((l) => [l.id, l] as const))('%s starts at 20 cm or more, with an S rank in reach', (_id, level) => {
    expect(level.startDiameterCm).toBeGreaterThanOrEqual(20);
    const sim = new KatamariSimulation(level, registry);
    let cubed = level.startDiameterCm ** 3;
    for (const item of sim.items.filter((i) => !i.def.powerUp).sort((a, b) => a.sizeCm - b.sizeCm)) {
      if (item.sizeCm <= Math.cbrt(cubed)) cubed += (item.def.volumeFactor ?? 0.72) * (level.growth ?? 1) * item.sizeCm ** 3;
    }
    expect(Math.cbrt(cubed)).toBeGreaterThan(level.targetDiameterCm * 1.45);
  });
});

describe('iOS audio', () => {
  it('asks for the playback session and resumes an interrupted context', () => {
    const param = { setTargetAtTime: () => {} };
    const node = () => ({ gain: param, connect: () => {} });
    const resume = vi.fn(() => Promise.resolve());
    class FakeContext {
      state = 'interrupted';
      currentTime = 0;
      destination = {};
      resume = resume;
      createGain = node;
      createDynamicsCompressor = node;
      createAnalyser = node;
    }
    const audioSession = { type: 'auto' };
    vi.stubGlobal('window', { AudioContext: FakeContext });
    vi.stubGlobal('navigator', { audioSession });
    new SoundEngine().unlock();
    expect(audioSession.type).toBe('playback');
    expect(resume).toHaveBeenCalled();
  });
});
