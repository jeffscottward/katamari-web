import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EMPTY_CONTROL_FRAME } from '@jeffscottward/katamari-controls';
import type { ControlFrame } from '@jeffscottward/katamari-controls';
import { LIVING_ROOM_PACK } from '@jeffscottward/katamari-level-living-room';
import { STARTER_GLTF_ASSETS, STARTER_PACK } from '@jeffscottward/katamari-pack-starter';
import { STORY_LEVELS, STORY_PACK } from '@jeffscottward/katamari-pack-story';
import { DEFAULT_PICKUP_RATIO } from '@jeffscottward/katamari-schema';
import * as THREE from 'three';
import {
  CharacterAnimator,
  ContentRegistry,
  KatamariSimulation,
  MusicPlayer,
  SoundEngine,
  projectWorldToRadar,
} from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');

function makeRegistry(): ContentRegistry {
  const reg = new ContentRegistry();
  reg.registerPack(STARTER_PACK);
  reg.registerPack(LIVING_ROOM_PACK);
  reg.registerPack(STORY_PACK);
  return reg;
}

describe('Katamari Web Phase 2 — Story Packs, Power-Ups, Exploration, Easter Eggs, Grading & Audio', () => {
  it('resolves every cross-pack placement and verifies greedy volume ladders beat S-rank (1.45x target) on all levels', () => {
    const reg = makeRegistry();
    const levels = reg.getAllLevels();
    expect(levels.length).toBeGreaterThanOrEqual(4);

    for (const lvl of levels) {
      const sim = new KatamariSimulation(lvl, reg);
      const collectibles = sim.items
        .filter((it) => !it.def.powerUp)
        .sort((a, b) => a.sizeCm - b.sizeCm);

      let dia = lvl.startDiameterCm;
      let vol = (4 / 3) * Math.PI * Math.pow(dia / 2, 3);
      let stuckCount = 0;

      for (const item of collectibles) {
        const ratio = item.def.pickupRatioOverride ?? DEFAULT_PICKUP_RATIO;
        if (item.sizeCm <= dia * ratio) {
          const vf = item.def.volumeFactor ?? 0.72;
          vol += vf * (4 / 3) * Math.PI * Math.pow(item.sizeCm / 2, 3);
          dia = 2 * Math.cbrt((3 * vol) / (4 * Math.PI));
        } else {
          stuckCount += 1;
        }
      }

      expect(stuckCount, `Unreachable items in ${lvl.id}`).toBe(0);
      expect(dia, `${lvl.id} max achievable diameter`).toBeGreaterThanOrEqual(
        lvl.targetDiameterCm * 1.45,
      );
    }
  });

  it('keeps pack-starter cosmic-roller.gltf on disk synced with STARTER_GLTF_ASSETS and emits canonical rig nodes', () => {
    const diskPath = path.join(REPO_ROOT, 'packages/pack-starter/models/cosmic-roller.gltf');
    const diskDoc = JSON.parse(fs.readFileSync(diskPath, 'utf8')) as {
      nodes: Array<{ name: string }>;
    };
    const embeddedDoc = STARTER_GLTF_ASSETS['models/cosmic-roller.gltf'] as {
      nodes: Array<{ name: string }>;
    };
    expect(embeddedDoc).toEqual(diskDoc);

    const nodeNames = new Set(diskDoc.nodes.map((n) => n.name));
    for (const required of ['Root', 'Hips', 'Torso', 'Head', 'LeftArm', 'RightArm', 'LeftLeg', 'RightLeg']) {
      expect(nodeNames.has(required), `missing rig node ${required}`).toBe(true);
    }
  });

  it('tracks exploration fog-of-war monotonically and projects radar coordinates with correct handedness', () => {
    const reg = makeRegistry();
    const sim = new KatamariSimulation(STORY_LEVELS[0]!, reg);
    const startStats = sim.exploration.getStats();

    expect(startStats.exploredCount).toBeGreaterThan(0);
    expect(startStats.exploredRatio).toBeLessThan(0.5);
    // Far corner away from spawn must start unexplored!
    expect(sim.exploration.isPointExplored(-8.8, -8.8)).toBe(false);

    const driveForward: ControlFrame = {
      ...EMPTY_CONTROL_FRAME,
      throttle: 1,
      activeSource: 'keyboard',
    };
    for (let i = 0; i < 160; i++) {
      sim.stepFixed(driveForward);
    }

    const afterStats = sim.exploration.getStats();
    expect(afterStats.exploredCount).toBeGreaterThan(startStats.exploredCount);
    expect(afterStats.version).toBeGreaterThan(startStats.version);

    // Radar projection: at yaw = 0, forward (-Z) maps to radarY = -1 (up), right (+X) maps to radarX = +1
    const fwdProj = projectWorldToRadar(0, -1, 0);
    expect(fwdProj.radarX).toBeCloseTo(0, 5);
    expect(fwdProj.radarY).toBeCloseTo(-1, 5);
    const rightProj = projectWorldToRadar(1, 0, 0);
    expect(rightProj.radarX).toBeCloseTo(1, 5);
    expect(rightProj.radarY).toBeCloseTo(0, 5);

    sim.reset();
    expect(sim.exploration.getStats().exploredCount).toBe(startStats.exploredCount);
  });

  it('consumes power-ups (excluded from collectible total), activates magnet/size-surge/turbo, and expires cleanly', () => {
    const reg = makeRegistry();
    const sim = new KatamariSimulation(STORY_LEVELS[0]!, reg);

    const powerUpItem = sim.items.find((it) => it.def.powerUp?.kind === 'magnet');
    expect(powerUpItem).toBeDefined();
    const initialTotal = sim.getSnapshot().totalItems;
    expect(initialTotal).toBe(sim.items.filter((it) => !it.def.powerUp).length);

    // Place magnet power-up right at katamari position and tick once
    powerUpItem!.position = { ...sim.position };
    sim.stepFixed(EMPTY_CONTROL_FRAME);
    const events = sim.drainEvents();
    expect(powerUpItem!.state).toBe('consumed');
    expect(events.some((e) => e.type === 'powerUpStart' && e.powerUpKind === 'magnet')).toBe(true);
    expect(sim.getSnapshot().activePowerUps.some((p) => p.kind === 'magnet')).toBe(true);
    expect(sim.getSnapshot().collectedCount).toBe(0);

    // Place a pickable small coin 1.6m away; magnet should pull it inward and pick it up!
    const coin = sim.items.find((it) => it.objectId === 'starter:coin' && it.state === 'world')!;
    coin.position = { x: sim.position.x + 1.4, y: sim.position.y, z: sim.position.z };
    const startDist = Math.hypot(coin.position.x - sim.position.x, coin.position.z - sim.position.z);
    for (let i = 0; i < 40; i++) {
      sim.stepFixed(EMPTY_CONTROL_FRAME);
    }
    const endDist = Math.hypot(coin.position.x - sim.position.x, coin.position.z - sim.position.z);
    expect(coin.state === 'stuck' || endDist < startDist - 0.5).toBe(true);

    // Size-surge lets the ball take an object 1.2 times its own width, which it cannot take without it.
    const big = sim.items.find((it) => it.objectId === 'starter:donut' && it.state === 'world')!;
    big.sizeCm = sim.diameterCm * 1.2;
    big.radiusM = big.sizeCm / 200;
    big.position = { ...sim.position };
    sim.stepFixed(EMPTY_CONTROL_FRAME);
    expect(big.state).toBe('world');
    const bloom = sim.items.find((it) => it.def.powerUp?.kind === 'size-surge')!;
    bloom.position = { ...sim.position };
    sim.stepFixed(EMPTY_CONTROL_FRAME);
    big.position = { ...sim.position };
    sim.stepFixed(EMPTY_CONTROL_FRAME);
    expect(big.state).toBe('stuck');

    // Turbo power-up in Chapter 2 boosts speed without self-knockoff
    const sim2 = new KatamariSimulation(STORY_LEVELS[1]!, reg);
    const turbo = sim2.items.find((it) => it.def.powerUp?.kind === 'turbo')!;
    turbo.position = { ...sim2.position };
    sim2.stepFixed(EMPTY_CONTROL_FRAME);
    const turboEvs = sim2.drainEvents();
    expect(turbo.state).toBe('consumed');
    expect(turboEvs.some((e) => e.type === 'powerUpStart' && e.powerUpKind === 'turbo')).toBe(true);
    expect(sim2.getSnapshot().activePowerUps.some((p) => p.kind === 'turbo')).toBe(true);

    // Advance 9 seconds so 8s power-ups expire cleanly and emit powerUpEnd
    let sawEnd = false;
    for (let i = 0; i < 60 * 9; i++) {
      sim.stepFixed(EMPTY_CONTROL_FRAME);
      if (sim.drainEvents().some((e) => e.type === 'powerUpEnd')) sawEnd = true;
    }
    expect(sawEnd).toBe(true);
    expect(sim.getSnapshot().activePowerUps.length).toBe(0);
  });

  it('discovers easter eggs once, preserves discovery across knock-off & re-pickup, auto-ends on timer expiry, and logs SFX', () => {
    const reg = makeRegistry();
    const sim = new KatamariSimulation(STORY_LEVELS[0]!, reg);
    const sound = new SoundEngine();

    // Early finish before goal must return null
    expect(sim.finishMissionNow(false)).toBeNull();

    // Grow ball and collect an easter egg
    const egg = sim.items.find((it) => Boolean(it.def.easterEgg))!;
    // First pick up enough items to exceed targetDiameterCm * 1.26 (eligible for Easter-Egg S-rank!)
    const collectibles = sim.items
      .filter((it) => !it.def.powerUp && !it.def.easterEgg)
      .sort((a, b) => a.sizeCm - b.sizeCm);

    const allEvents = [];
    for (const item of collectibles) {
      if (sim.diameterCm >= sim.level.targetDiameterCm * 1.28) break;
      item.position = { ...sim.position };
      sim.stepFixed(EMPTY_CONTROL_FRAME);
      const evs = sim.drainEvents();
      sound.playEvents(evs);
      allEvents.push(...evs);
    }

    // Now collect the easter egg
    egg.position = { ...sim.position };
    sim.stepFixed(EMPTY_CONTROL_FRAME);
    const eggEvs = sim.drainEvents();
    sound.playEvents(eggEvs);
    expect(eggEvs.some((e) => e.type === 'easterEgg')).toBe(true);
    expect(sim.getSnapshot().easterEggsFoundCount).toBe(1);

    // Slam into room wall hard enough to knock off the most recent item (the easter egg!)
    sim.position.x = sim.level.bounds.minX + sim.compositeRadiusM + 0.01;
    sim.velocity.x = -12;
    sim.stepFixed(EMPTY_CONTROL_FRAME);
    const knockEvs = sim.drainEvents();
    expect(knockEvs.some((e) => e.type === 'knockoff')).toBe(true);
    // Discovery persists even after knock-off!
    expect(sim.getSnapshot().easterEggsFoundCount).toBe(1);
    expect(sim.getResultsSummary().easterEggsFound.length).toBe(1);

    // Re-collecting the knocked-off easter egg after cooldown must NOT duplicate discovery!
    egg.pickupCooldownSec = 0;
    egg.position = { ...sim.position };
    sim.stepFixed(EMPTY_CONTROL_FRAME);
    const rePickEvs = sim.drainEvents();
    expect(rePickEvs.some((e) => e.type === 'easterEgg')).toBe(false);
    expect(sim.getSnapshot().easterEggsFoundCount).toBe(1);

    // Finish mission early now that goal is met
    const summary = sim.finishMissionNow(false);
    expect(summary).not.toBeNull();
    const endEvs = sim.drainEvents();
    sound.playEvents(endEvs);

    expect(summary!.success).toBe(true);
    expect(summary!.grade).toBe('S');
    expect(summary!.easterEggsFound.length).toBe(1);
    expect(summary!.topItems.length).toBeGreaterThan(0);

    // Simulation must freeze once missionEnded === true
    const frozenElapsed = sim.elapsedSec;
    sim.stepFixed({ ...EMPTY_CONTROL_FRAME, throttle: 1, activeSource: 'keyboard' });
    expect(sim.elapsedSec).toBe(frozenElapsed);

    // Verify pre-mute SoundEngine audio log recorded key game events!
    sound.playUi('confirm');
    const log = sound.getAudioLog();
    expect(log.some((k) => k.startsWith('pickup:'))).toBe(true);
    expect(log.some((k) => k.startsWith('milestone:'))).toBe(true);
    expect(log).toContain('goalReached');
    expect(log).toContain('easter-egg');
    expect(log).toContain('missionComplete:win');
    expect(log).toContain('ui:confirm');

    // Timer expiry auto-ends a fresh mission with TRY_AGAIN when target not met
    const simTimeout = new KatamariSimulation(STORY_LEVELS[0]!, reg);
    simTimeout.elapsedSec = simTimeout.level.timeLimitSec - 0.01;
    simTimeout.stepFixed(EMPTY_CONTROL_FRAME);
    expect(simTimeout.missionEnded).toBe(true);
    expect(simTimeout.getResultsSummary().grade).toBe('TRY_AGAIN');
  });

  it('takes a relic back when an online room gives it to another player', () => {
    const sim = new KatamariSimulation(STORY_LEVELS[0]!, makeRegistry());
    const egg = sim.items.find((it) => Boolean(it.def.easterEgg))!;
    Reflect.get(sim, 'attachItem').call(sim, egg);
    expect(sim.getResultsSummary().easterEggsFound).toHaveLength(1);
    sim.revertRejectedItemClaim(egg.instanceId);
    expect(sim.getResultsSummary().easterEggsFound).toEqual([]);

    // Also when a hard hit knocked it off before the room answered.
    sim.reset();
    Reflect.get(sim, 'attachItem').call(sim, egg);
    egg.state = 'world';
    Reflect.get(sim, 'stuckOrder').splice(0);
    sim.revertRejectedItemClaim(egg.instanceId);
    expect(sim.getResultsSummary().easterEggsFound).toEqual([]);
  });

  it('animates hierarchical stiff/articulated rigs + fallback and manages MusicPlayer pause & local tracks safely', () => {
    const reg = makeRegistry();
    const sim = new KatamariSimulation(STORY_LEVELS[0]!, reg);
    const animator = new CharacterAnimator();
    const pivot = new THREE.Group();

    // Build canonical rig hierarchy
    const root = new THREE.Group();
    const hips = new THREE.Group();
    hips.name = 'Hips';
    hips.position.y = 0.06;
    const torso = new THREE.Group();
    torso.name = 'Torso';
    const head = new THREE.Group();
    head.name = 'Head';
    const leftArm = new THREE.Group();
    leftArm.name = 'LeftArm';
    const rightArm = new THREE.Group();
    rightArm.name = 'RightArm';
    const leftLeg = new THREE.Group();
    leftLeg.name = 'LeftLeg';
    const rightLeg = new THREE.Group();
    rightLeg.name = 'RightLeg';
    torso.add(head, leftArm, rightArm);
    hips.add(torso, leftLeg, rightLeg);
    root.add(hips);

    // Each walk adds its own movement to the plain stride.
    head.position.y = 0.1;
    const poses = ([undefined, 'swing', 'hop', 'lean', 'twist'] as const).map((walk) => {
      head.position.y = 0.1;
      animator.bind(root, 'stiff', walk);
      for (let i = 0; i < 4; i++) animator.update(pivot, { ...sim.getSnapshot(), speedMps: 2 }, 0.05);
      return { lean: torso.rotation.x, twist: torso.rotation.y, sway: Math.abs(torso.rotation.z), headY: head.position.y };
    });
    const [plain, swing, hop, lean, twist] = poses;
    expect(plain!.twist).toBe(0);
    expect(plain!.headY).toBe(0.1);
    expect(swing!.sway).toBeGreaterThan(plain!.sway * 2);
    expect(hop!.headY).toBeGreaterThan(0.11);
    expect(lean!.lean).toBeGreaterThan(plain!.lean + 0.2);
    expect(Math.abs(twist!.twist)).toBeGreaterThan(0.1);
    head.position.y = 0;

    animator.bind(root, 'stiff');
    expect(animator.hasHierarchicalRig()).toBe(true);
    const movingSnap = { ...sim.getSnapshot(), speedMps: 2.0 };
    animator.update(pivot, movingSnap, 0.25);
    expect(torso.rotation.x).toBeGreaterThan(0);

    // Fallback single-mesh character does not throw
    const simpleMesh = new THREE.Group();
    animator.bind(simpleMesh, 'articulated');
    expect(animator.hasHierarchicalRig()).toBe(false);
    animator.update(pivot, movingSnap, 0.25);

    // MusicPlayer desired playback state vs pause overlay + track cycling
    const sound = new SoundEngine();
    const music = new MusicPlayer(sound);
    expect(music.getPlaylist().length).toBe(4);
    music.setPlaying(true);
    expect(music.isPlaybackDesired()).toBe(true);
    music.setPausedForOverlay(true);
    expect(music.isPlaying()).toBe(false);
    expect(music.isPlaybackDesired()).toBe(true);
    const next = music.nextTrack();
    expect(next.id).toBe('clover-waltz');
    music.dispose();
  });
});
