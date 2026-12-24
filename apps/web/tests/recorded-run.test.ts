import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ContentRegistry, KatamariSimulation } from '@jeffscottward/katamari-engine';
import type { KatamariGhostReplay } from '@jeffscottward/katamari-net';
import { GhostPlayer, GhostRecorder, buildLevelScoreCatalog, validateScoreSubmission } from '@jeffscottward/katamari-net';
import type { KatamariLevelDef, KatamariObjectDef } from '@jeffscottward/katamari-schema';
import { driveRoute } from '../../../packages/engine/tests/drive.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = <T>(file: string) => JSON.parse(fs.readFileSync(file, 'utf8')) as T;
const objects = ['pack-starter', 'pack-story'].flatMap((pack) => {
  const dir = path.join(HERE, '../../../packages', pack, 'objects');
  return fs.readdirSync(dir).map((f) => read<KatamariObjectDef>(path.join(dir, f)));
});
const level = read<KatamariLevelDef>(path.join(HERE, '../../../packages/pack-story/levels/sunbeam-study.json'));
const catalog = buildLevelScoreCatalog([level], objects, ['starter:cosmic-roller']);

/** Plays a short run of the study with the test driver and records it like the game does. */
function playRun(): KatamariGhostReplay {
  const registry = new ContentRegistry();
  for (const def of objects) registry.registerObject(def, {}, 'test');
  const sim = new KatamariSimulation(level, registry);
  const recorder = new GhostRecorder(level.id, level.timeLimitSec);
  const step = sim.stepFixed.bind(sim);
  const record = (force: boolean) => {
    const s = sim.getSnapshot();
    const has = (kind: string) => s.activePowerUps.some((p) => p.kind === kind);
    recorder.record(
      { elapsedSec: s.elapsedSec, ...s.position, facingYaw: s.facingYaw, diameterCm: s.diameterCm, dashActive: s.dashActive,
        flipActive: s.flipActive, turboActive: has('turbo'), magnetActive: has('magnet') },
      force,
    );
  };
  sim.stepFixed = (control, dt) => {
    step(control, dt);
    record(false);
  };
  record(true);
  driveRoute(sim, { ...level, route: [[0, 0.6], [-0.9, 1], [-0.9, 3.8], [0.9, 3.8], [0.9, 1], [2.7, 2], [2.65, -1.1], [-0.1, -2.6], [-2.7, -1], [-2.6, 2.1]] }, { patience: 4 });
  const result = sim.finishMissionNow(true)!;
  record(true);
  return recorder.buildReplay({ nickname: 'Test Driver', characterId: 'starter:cosmic-roller', ...result });
}

function check(run: KatamariGhostReplay) {
  const { levelId, nickname, characterId, finalDiameterCm, points, collectedCount, easterEggsFoundCount, elapsedSec } = run;
  return validateScoreSubmission(
    { levelId, nickname, characterId, finalDiameterCm, points, collectedCount, easterEggsFoundCount, elapsedSec, mode: 'single', ghost: run },
    catalog,
  );
}

describe('recorded runs', () => {
  it('a run from before the lumpy ball still plays and still passes the score check', () => {
    const old = read<KatamariGhostReplay>(path.join(HERE, 'fixtures/run-0.9.0.json'));
    expect(check(old)).toMatchObject({ ok: true });
    const player = new GhostPlayer(old);
    const middle = old.frames[Math.floor(old.frames.length / 2)]!;
    expect(player.sample(middle[0])).toMatchObject({ active: true, x: middle[1], z: middle[3], diameterCm: middle[5] });
    expect(player.sample(old.elapsedSec + 5).finished).toBe(true);
  });

  it('a run with the lumpy ball passes the score check', () => {
    const run = playRun();
    expect(run.collectedCount).toBeGreaterThan(4);
    expect(check(run)).toMatchObject({ ok: true });
  });
});
