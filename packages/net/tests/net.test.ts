import { describe, expect, it } from 'vitest';
import { LIVING_ROOM_LEVEL } from '@jeffscottward/katamari-level-living-room';
import { STARTER_CHARACTERS, STARTER_OBJECTS } from '@jeffscottward/katamari-pack-starter/meta';
import { STORY_CHARACTERS, STORY_LEVELS, STORY_OBJECTS } from '@jeffscottward/katamari-pack-story/meta';
import {
  AuthoritativeRoomState,
  GhostOfflineStore,
  GhostPlayer,
  GhostRecorder,
  buildLevelScoreCatalog,
  compareAuthorityRank,
  computeMissionGrade,
  computeStandings,
  defaultPose,
  normalizeRoomCode,
  sanitizeNickname,
  validateScoreSubmission,
} from '../src/index.js';

const CATALOG = buildLevelScoreCatalog(
  [...STORY_LEVELS, LIVING_ROOM_LEVEL],
  [...STARTER_OBJECTS, ...STORY_OBJECTS],
  [...STARTER_CHARACTERS, ...STORY_CHARACTERS].map((c) => c.id),
);

function buildValidGhost(levelId: string, startDiameterCm: number, finalDiameterCm: number, elapsedSec: number) {
  const bounds = CATALOG.levels.get(levelId)!;
  const [sx, _sy, sz] = bounds.spawns[0]!;
  const rec = new GhostRecorder(levelId, 300);
  const steps = Math.max(4, Math.ceil(elapsedSec * 5));
  for (let i = 0; i <= steps; i += 1) {
    const frac = i / steps;
    const t = frac * elapsedSec;
    rec.record(
      {
        elapsedSec: t,
        x: sx + frac * 2.2,
        y: 0.1,
        z: sz - frac * 2.4,
        facingYaw: 0.4,
        diameterCm: startDiameterCm + (finalDiameterCm - startDiameterCm) * frac,
        dashActive: i === Math.floor(steps / 2),
        flipActive: false,
        turboActive: false,
        magnetActive: false,
      },
      i === 0 || i === steps,
    );
  }
  return rec.buildReplay({
    nickname: 'StarRoller',
    characterId: 'starter:cosmic-roller',
    finalDiameterCm,
    points: 250,
    collectedCount: 6,
    easterEggsFoundCount: 0,
    elapsedSec,
    grade: computeMissionGrade(finalDiameterCm, 55, 0),
  });
}

describe('@jeffscottward/katamari-net — Protocol, Anti-Cheat & Offline Ghosts', () => {
  it('sanitizes nicknames strictly and enforces zero-PII email rejection', () => {
    expect(sanitizeNickname('  Nova_Roller 99  ')).toEqual({ ok: true, value: 'Nova_Roller 99' });
    expect(sanitizeNickname('<script>x</script>').ok).toBe(true);
    expect(sanitizeNickname('a').ok).toBe(false);
    expect(sanitizeNickname('user@example.com').ok).toBe(false);
    expect(normalizeRoomCode('nova42')).toBe('NOVA42');
    expect(normalizeRoomCode('bad code!')).toBeNull();
  });

  it('handles 4+ multiplayer joins, first-claim arbitration, and zero-freeze host migration', () => {
    const room = new AuthoritativeRoomState('NOVA42', 'story:sunbeam-study', 180);
    for (let i = 1; i <= 5; i += 1) {
      const res = room.addPlayer({
        peerId: `peer_${i}`,
        nickname: `Roller${i}`,
        characterId: 'starter:cosmic-roller',
        nowMs: 1000 + i * 10,
      });
      expect(res.ok).toBe(true);
    }
    expect(room.hostId).toBe('peer_1');
    expect(room.getPlayersList()).toHaveLength(5);

    room.startMatch('story:sunbeam-study', 180, 5000);
    expect(room.matchState).toBe('playing');

    // First-claim wins; second peer rejected; same peer re-claim idempotent
    expect(room.claimItem('peer_2', 'item_0')).toEqual({ accepted: true, ownerId: 'peer_2' });
    expect(room.claimItem('peer_3', 'item_0')).toEqual({ accepted: false, ownerId: 'peer_2' });
    expect(room.claimItem('peer_2', 'item_0')).toEqual({ accepted: true, ownerId: 'peer_2' });

    // Host leaves -> peer_2 becomes host with epoch bumped, match stays playing!
    const rem = room.removePlayer('peer_1');
    expect(rem.hostChanged).toBe(true);
    expect(rem.newHostId).toBe('peer_2');
    expect(room.matchState).toBe('playing');
    expect(room.getPlayersList()).toHaveLength(4);
    expect(compareAuthorityRank(room.epoch, room.hostId, room.epoch - 1, 'peer_1')).toBeGreaterThan(0);

    // Standings rank by diameterCm desc then points desc
    room.updatePose('peer_3', { ...defaultPose(24.5), points: 420, collectedCount: 8 });
    room.updatePose('peer_2', { ...defaultPose(18.2), points: 600, collectedCount: 5 });
    const standings = computeStandings(room.getPlayersList());
    expect(standings[0]!.peerId).toBe('peer_3');
    expect(standings[1]!.peerId).toBe('peer_2');
  });

  it('accepts valid runs (including power-up points & Easter egg S-rank) and rejects forged scores', () => {
    const levelBounds = CATALOG.levels.get('story:sunbeam-study')!;
    expect(levelBounds).toBeDefined();
    expect(levelBounds.totalPowerUpPoints).toBeGreaterThan(0);

    // 1. Valid run with ghost proof
    const ghost = buildValidGhost('story:sunbeam-study', 24, 30, 18);
    const okRes = validateScoreSubmission(
      {
        levelId: 'story:sunbeam-study',
        nickname: 'CosmicAce',
        characterId: 'story:prism-scout',
        finalDiameterCm: 30,
        points: 250,
        collectedCount: 6,
        easterEggsFoundCount: 0,
        elapsedSec: 18,
        mode: 'single',
        ghost,
      },
      CATALOG,
    );
    expect(okRes.ok).toBe(true);

    // 2. Valid run with 0 collectibles + power-up points only (no false 422!)
    const powerOnly = validateScoreSubmission(
      {
        levelId: 'story:sunbeam-study',
        nickname: 'PowerRunner',
        characterId: 'starter:cosmic-roller',
        finalDiameterCm: 24,
        points: 200,
        collectedCount: 0,
        easterEggsFoundCount: 0,
        elapsedSec: 10,
        mode: 'single',
        ghost: null,
      },
      CATALOG,
    );
    expect(powerOnly.ok).toBe(true);

    // 3. Easter Egg S-rank parity (1.26x target with 1 Easter egg => S)
    expect(computeMissionGrade(55 * 1.26, 55, 1)).toBe('S');
    expect(computeMissionGrade(55 * 1.26, 55, 0)).toBe('B');

    // 4. Forged huge diameter -> REJECTED
    const forgedBig = validateScoreSubmission(
      {
        levelId: 'story:sunbeam-study',
        nickname: 'Hacker99',
        characterId: 'starter:cosmic-roller',
        finalDiameterCm: 999.9,
        points: 999999,
        collectedCount: 5,
        elapsedSec: 15,
        ghost,
      },
      CATALOG,
    );
    expect(forgedBig.ok).toBe(false);

    // 5. Forged score without ghost proof -> REJECTED
    const forgedNoGhost = validateScoreSubmission(
      {
        levelId: 'story:sunbeam-study',
        nickname: 'NoGhostCheater',
        characterId: 'starter:cosmic-roller',
        finalDiameterCm: 30,
        points: 250,
        collectedCount: 6,
        elapsedSec: 18,
        ghost: null,
      },
      CATALOG,
    );
    expect(forgedNoGhost.ok).toBe(false);

    // 6. Forged teleporting ghost -> REJECTED
    const badGhost = buildValidGhost('story:sunbeam-study', 24, 30, 18);
    badGhost.frames[5]![1] = 8.9; // huge teleport in 0.2s (~40 m/s)
    const forgedTeleport = validateScoreSubmission(
      {
        levelId: 'story:sunbeam-study',
        nickname: 'Teleporter',
        characterId: 'starter:cosmic-roller',
        finalDiameterCm: 30,
        points: 250,
        collectedCount: 6,
        elapsedSec: 18,
        ghost: badGhost,
      },
      CATALOG,
    );
    expect(forgedTeleport.ok).toBe(false);

    // 7. Null JSON body & unknown characterId -> REJECTED cleanly (never throws TypeError)
    const forgedNull = validateScoreSubmission(null as unknown as Parameters<typeof validateScoreSubmission>[0], CATALOG);
    expect(forgedNull.ok).toBe(false);
    const forgedChar = validateScoreSubmission(
      {
        levelId: 'story:sunbeam-study',
        nickname: 'BadChar',
        characterId: 'unknown:hacker-rig',
        finalDiameterCm: 24,
        points: 0,
        collectedCount: 0,
        elapsedSec: 10,
        ghost: null,
      },
      CATALOG,
    );
    expect(forgedChar.ok).toBe(false);
  });

  it('rejects a max-score forge with a short fake ghost on every level (review R2 #1)', () => {
    const characterId = [...CATALOG.characterIds][0]!;
    for (const [levelId, b] of CATALOG.levels) {
      const sp = b.spawns[0]!;
      const forgedDia = b.maxPossibleDiameterCm - 0.3;
      // (a) diameter jumps to max on the last frame of a 3 s run
      const jumpFrames: Array<[number, number, number, number, number, number, number]> = [];
      for (let i = 0; i < 6; i += 1) {
        jumpFrames.push([i * 0.5, sp[0] + i * 0.15, sp[1], sp[2], 0, i === 5 ? forgedDia : b.startDiameterCm, 0]);
      }
      // (b) diameter grows smoothly at 10 Hz over a short, nearly stationary 6 s run
      const smoothFrames: Array<[number, number, number, number, number, number, number]> = [];
      for (let i = 0; i <= 60; i += 1) {
        const frac = i / 60;
        smoothFrames.push([
          i * 0.1,
          sp[0] + frac * 0.75,
          sp[1],
          sp[2],
          0,
          b.startDiameterCm + (forgedDia - b.startDiameterCm) * frac,
          0,
        ]);
      }
      for (const [frames, elapsedSec] of [
        [jumpFrames, 3],
        [smoothFrames, 6],
      ] as const) {
        const res = validateScoreSubmission(
          {
            levelId,
            nickname: 'Forger',
            characterId,
            finalDiameterCm: forgedDia,
            points: b.maxPoints,
            collectedCount: b.maxCollectibles,
            easterEggsFoundCount: b.maxEasterEggs,
            elapsedSec,
            ghost: {
              ...buildValidGhost(levelId, b.startDiameterCm, forgedDia, elapsedSec),
              frames: frames.map((f) => [...f]),
            } as Parameters<typeof validateScoreSubmission>[0]['ghost'],
          },
          CATALOG,
        );
        expect(res.ok, `${levelId} forge accepted`).toBe(false);
      }
    }
  });

  it('accepts a real run whose Easter egg was knocked off again (eggs found > items held)', () => {
    const levelId = [...CATALOG.levels.values()].find((b) => b.maxEasterEggs > 0)!.levelId;
    const b = CATALOG.levels.get(levelId)!;
    const ghost = buildValidGhost(levelId, b.startDiameterCm, b.startDiameterCm, 36);
    const res = validateScoreSubmission(
      {
        levelId,
        nickname: 'EggDropper',
        characterId: 'starter:cosmic-roller',
        finalDiameterCm: b.startDiameterCm,
        points: 0,
        collectedCount: 0,
        easterEggsFoundCount: 1,
        elapsedSec: 36,
        ghost,
      },
      CATALOG,
    );
    expect(res.ok, res.ok ? '' : res.reasons.join(' | ')).toBe(true);
  });

  it('rejects ghosts whose timeline does not match elapsedSec (late first frame / truncated track)', () => {
    const ghost = buildValidGhost('story:sunbeam-study', 12, 22.5, 18);
    const shifted = { ...ghost, frames: ghost.frames.map((f) => [f[0] + 1, ...f.slice(1)] as typeof f) };
    const base = {
      levelId: 'story:sunbeam-study',
      nickname: 'Shifty',
      characterId: 'starter:cosmic-roller',
      finalDiameterCm: 22.5,
      points: 250,
      collectedCount: 6,
      elapsedSec: 18,
    };
    expect(validateScoreSubmission({ ...base, ghost: shifted }, CATALOG).ok).toBe(false);
    expect(validateScoreSubmission({ ...base, elapsedSec: 40, ghost }, CATALOG).ok).toBe(false);
  });

  it('records compact 5 Hz ghosts under 128 KB for 300s runs, interpolates spin, and stores offline with LRU', async () => {
    const rec = new GhostRecorder('level:living-room', 300);
    for (let t = 0; t <= 300; t += 0.2) {
      rec.record({
        elapsedSec: t,
        x: Math.sin(t * 0.1) * 3,
        y: 0.2,
        z: Math.cos(t * 0.1) * 3,
        facingYaw: t * 0.1,
        diameterCm: 12 + (t / 300) * 80,
        dashActive: false,
        flipActive: false,
        turboActive: false,
        magnetActive: false,
      });
    }
    const replay = rec.buildReplay({
      nickname: 'MarathonBall',
      characterId: 'starter:cosmic-roller',
      finalDiameterCm: 92,
      points: 1800,
      collectedCount: 40,
      elapsedSec: 300,
      grade: 'C',
    });
    const bytes = JSON.stringify(replay).length;
    expect(bytes).toBeLessThan(128 * 1024);

    const player = new GhostPlayer(replay);
    const p0 = player.sample(0);
    const pMid = player.sample(150.1);
    const pEnd = player.sample(305);
    expect(p0.active).toBe(true);
    expect(pMid.diameterCm).toBeGreaterThan(45);
    expect(pEnd.finished).toBe(true);
    // Quaternion must be normalized and rotated after rolling
    const qLen = Math.hypot(pMid.qx, pMid.qy, pMid.qz, pMid.qw);
    expect(qLen).toBeCloseTo(1, 4);

    // Offline store works cleanly (in-memory fallback in Node)
    const store = new GhostOfflineStore();
    await store.save(replay);
    const loaded = await store.get(replay.id);
    expect(loaded?.nickname).toBe('MarathonBall');
    const list = await store.list('level:living-room');
    expect(list).toHaveLength(1);
  });

  it('the score check follows the growth of a level', () => {
    const volume = (growth?: number) => {
      const level = { ...LIVING_ROOM_LEVEL, ...(growth === undefined ? {} : { growth }) };
      const catalog = buildLevelScoreCatalog([level], STARTER_OBJECTS, []);
      return { sum: catalog.levels.get(level.id)!.sortedVolumesDesc.reduce((a, b) => a + b, 0), hash: catalog.catalogHash };
    };
    expect(volume(0.5).sum).toBeCloseTo(volume().sum / 2, 3);
    expect(volume(1).sum).toBeCloseTo(volume().sum, 3);
    expect(volume(0.5).hash).not.toBe(volume().hash);
  });
});
