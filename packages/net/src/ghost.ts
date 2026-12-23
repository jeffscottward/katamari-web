import type { MissionGrade, SchemaVersion } from '@jeffscottward/katamari-schema';

/**
 * Compact 7-field ghost frame tuple sampled at 5 Hz:
 * [tSec, x, y, z, yawRad, diameterCm, flagsBitmask]
 * flags: 1 = dashActive, 2 = flipActive, 4 = turboActive, 8 = magnetActive
 */
export type GhostFrameTuple = [number, number, number, number, number, number, number];

export const GHOST_FLAG_DASH = 1;
export const GHOST_FLAG_FLIP = 2;
export const GHOST_FLAG_TURBO = 4;
export const GHOST_FLAG_MAGNET = 8;

export const GHOST_SAMPLE_INTERVAL_SEC = 0.2; // 5 Hz -> ~36 B/frame -> <= 58 KB for a full 300s run
export const MAX_GHOST_PAYLOAD_BYTES = 128 * 1024;
export const MAX_OFFLINE_GHOSTS = 50;

export type GhostSourceKind = 'local' | 'global' | 'imported';

export interface KatamariGhostReplay {
  schemaVersion: SchemaVersion;
  id: string;
  levelId: string;
  nickname: string;
  characterId: string;
  finalDiameterCm: number;
  points: number;
  collectedCount: number;
  easterEggsFoundCount: number;
  elapsedSec: number;
  grade: MissionGrade;
  recordedAt: string;
  source: GhostSourceKind;
  frames: GhostFrameTuple[];
}

export interface GhostSamplePose {
  active: boolean;
  finished: boolean;
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  diameterCm: number;
  radiusM: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  dashActive: boolean;
  flipActive: boolean;
  turboActive: boolean;
  magnetActive: boolean;
  nickname: string;
  characterId: string;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export interface GhostRecordTickInput {
  elapsedSec: number;
  x: number;
  y: number;
  z: number;
  facingYaw: number;
  diameterCm: number;
  dashActive: boolean;
  flipActive: boolean;
  turboActive: boolean;
  magnetActive: boolean;
}

export class GhostRecorder {
  private readonly levelId: string;
  private readonly maxFrames: number;
  private readonly frames: GhostFrameTuple[] = [];
  private lastSampleT = -1;

  constructor(levelId: string, timeLimitSec = 300) {
    this.levelId = levelId;
    this.maxFrames = Math.max(30, Math.ceil((timeLimitSec + 5) * 10));
  }

  reset(): void {
    this.frames.length = 0;
    this.lastSampleT = -1;
  }

  getFrameCount(): number {
    return this.frames.length;
  }

  record(input: GhostRecordTickInput, force = false): void {
    const t = round2(Math.max(0, input.elapsedSec));
    if (!force && this.lastSampleT >= 0 && t - this.lastSampleT < GHOST_SAMPLE_INTERVAL_SEC - 1e-4) {
      return;
    }
    if (this.frames.length >= this.maxFrames) return;
    if (this.frames.length > 0 && t <= this.frames[this.frames.length - 1]![0]) {
      if (!force) return;
      // Ensure strictly increasing timestamp on forced final frame
      const bumpedT = round2(this.frames[this.frames.length - 1]![0] + 0.01);
      this.pushTuple(bumpedT, input);
      return;
    }
    this.pushTuple(t, input);
  }

  private pushTuple(t: number, input: GhostRecordTickInput): void {
    let flags = 0;
    if (input.dashActive) flags |= GHOST_FLAG_DASH;
    if (input.flipActive) flags |= GHOST_FLAG_FLIP;
    if (input.turboActive) flags |= GHOST_FLAG_TURBO;
    if (input.magnetActive) flags |= GHOST_FLAG_MAGNET;

    this.frames.push([
      t,
      round3(input.x),
      round3(input.y),
      round3(input.z),
      round3(input.facingYaw),
      round1(input.diameterCm),
      flags,
    ]);
    this.lastSampleT = t;
  }

  buildReplay(meta: {
    id?: string;
    nickname: string;
    characterId: string;
    finalDiameterCm: number;
    points: number;
    collectedCount: number;
    easterEggsFoundCount?: number;
    elapsedSec: number;
    grade: MissionGrade;
    source?: GhostSourceKind;
  }): KatamariGhostReplay {
    const id =
      meta.id ??
      `ghost_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    return {
      schemaVersion: '1.0.0',
      id,
      levelId: this.levelId,
      nickname: meta.nickname,
      characterId: meta.characterId,
      finalDiameterCm: round1(meta.finalDiameterCm),
      points: Math.round(meta.points),
      collectedCount: Math.round(meta.collectedCount),
      easterEggsFoundCount: Math.round(meta.easterEggsFoundCount ?? 0),
      elapsedSec: round2(meta.elapsedSec),
      grade: meta.grade,
      recordedAt: new Date().toISOString(),
      source: meta.source ?? 'local',
      frames: this.frames.map((f) => [...f] as GhostFrameTuple),
    };
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function quatMultiply(
  a: [number, number, number, number],
  b: [number, number, number, number],
): [number, number, number, number] {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

function quatNormalize(q: [number, number, number, number]): [number, number, number, number] {
  const len = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / len, q[1] / len, q[2] / len, q[3] / len];
}

function quatFromAxisAngle(
  ax: number,
  ay: number,
  az: number,
  angle: number,
): [number, number, number, number] {
  const len = Math.hypot(ax, ay, az);
  if (len < 1e-6 || Math.abs(angle) < 1e-6) return [0, 0, 0, 1];
  const half = angle * 0.5;
  const s = Math.sin(half) / len;
  return [ax * s, ay * s, az * s, Math.cos(half)];
}

/**
 * Interpolates a compact 5 Hz ghost replay smoothly at 60 fps and reconstructs
 * rolling quaternion spin from XZ displacement (matching KatamariSimulation).
 */
export class GhostPlayer {
  readonly replay: KatamariGhostReplay;
  private cursor = 0;
  private prevX: number;
  private prevZ: number;
  private quat: [number, number, number, number] = [0, 0, 0, 1];

  constructor(replay: KatamariGhostReplay) {
    this.replay = replay;
    const first = replay.frames[0];
    this.prevX = first ? first[1] : 0;
    this.prevZ = first ? first[3] : 0;
  }

  reset(): void {
    this.cursor = 0;
    const first = this.replay.frames[0];
    this.prevX = first ? first[1] : 0;
    this.prevZ = first ? first[3] : 0;
    this.quat = [0, 0, 0, 1];
  }

  sample(tSec: number): GhostSamplePose {
    const frames = this.replay.frames;
    if (frames.length === 0) {
      return {
        active: false,
        finished: true,
        t: tSec,
        x: 0,
        y: 0.06,
        z: 0,
        yaw: 0,
        diameterCm: this.replay.finalDiameterCm,
        radiusM: Math.max(0.06, (this.replay.finalDiameterCm * 0.5) / 100),
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        dashActive: false,
        flipActive: false,
        turboActive: false,
        magnetActive: false,
        nickname: this.replay.nickname,
        characterId: this.replay.characterId,
      };
    }

    if (tSec < frames[0]![0]) {
      this.cursor = 0;
    } else if (this.cursor > 0 && frames[this.cursor]![0] > tSec) {
      this.cursor = 0;
    }

    while (this.cursor < frames.length - 2 && frames[this.cursor + 1]![0] <= tSec) {
      this.cursor += 1;
    }

    const a = frames[this.cursor]!;
    const b = frames[Math.min(this.cursor + 1, frames.length - 1)]!;
    const lastFrame = frames[frames.length - 1]!;
    const finished = tSec >= lastFrame[0];

    let x: number;
    let y: number;
    let z: number;
    let yaw: number;
    let diameterCm: number;
    let flags: number;

    if (finished || a === b || b[0] <= a[0]) {
      x = b[1];
      y = b[2];
      z = b[3];
      yaw = b[4];
      diameterCm = b[5];
      flags = b[6];
    } else {
      const alpha = Math.max(0, Math.min(1, (tSec - a[0]) / (b[0] - a[0])));
      x = a[1] + (b[1] - a[1]) * alpha;
      y = a[2] + (b[2] - a[2]) * alpha;
      z = a[3] + (b[3] - a[3]) * alpha;
      yaw = lerpAngle(a[4], b[4], alpha);
      diameterCm = a[5] + (b[5] - a[5]) * alpha;
      flags = alpha < 0.5 ? a[6] : b[6];
    }

    const radiusM = Math.max(0.06, (diameterCm * 0.5) / 100);
    const dx = x - this.prevX;
    const dz = z - this.prevZ;
    const dist = Math.hypot(dx, dz);
    if (dist > 1e-5 && dist < 5) {
      // axis = (0,1,0) x (dx, 0, dz) = (dz, 0, -dx)
      const angle = dist / radiusM;
      const dq = quatFromAxisAngle(dz, 0, -dx, angle);
      this.quat = quatNormalize(quatMultiply(dq, this.quat));
    }
    this.prevX = x;
    this.prevZ = z;

    return {
      active: true,
      finished,
      t: tSec,
      x,
      y,
      z,
      yaw,
      diameterCm,
      radiusM,
      qx: this.quat[0],
      qy: this.quat[1],
      qz: this.quat[2],
      qw: this.quat[3],
      dashActive: (flags & GHOST_FLAG_DASH) !== 0,
      flipActive: (flags & GHOST_FLAG_FLIP) !== 0,
      turboActive: (flags & GHOST_FLAG_TURBO) !== 0,
      magnetActive: (flags & GHOST_FLAG_MAGNET) !== 0,
      nickname: this.replay.nickname,
      characterId: this.replay.characterId,
    };
  }
}

const IDB_NAME = 'katamari-web-ghosts';
const IDB_VERSION = 1;
const IDB_STORE = 'ghosts';

/**
 * Offline-first IndexedDB ghost vault (capped at 50 ghosts with oldest-local LRU eviction,
 * preserving downloaded global ghosts) with silent in-memory fallback when IndexedDB is unavailable.
 */
export class GhostOfflineStore {
  private readonly memory = new Map<string, KatamariGhostReplay>();
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  private openDb(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;
    if (typeof indexedDB === 'undefined') {
      this.dbPromise = Promise.resolve(null);
      return this.dbPromise;
    }
    this.dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            const store = db.createObjectStore(IDB_STORE, { keyPath: 'id' });
            store.createIndex('levelId', 'levelId', { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  async save(replay: KatamariGhostReplay): Promise<void> {
    this.memory.set(replay.id, replay);
    const db = await this.openDb();
    if (!db) {
      this.pruneMemory();
      return;
    }
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(replay);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    await this.pruneIdb(db);
  }

  async get(id: string): Promise<KatamariGhostReplay | null> {
    const db = await this.openDb();
    if (!db) return this.memory.get(id) ?? null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(id);
        req.onsuccess = () => {
          const val = (req.result as KatamariGhostReplay | undefined) ?? this.memory.get(id) ?? null;
          resolve(val);
        };
        req.onerror = () => resolve(this.memory.get(id) ?? null);
      } catch {
        resolve(this.memory.get(id) ?? null);
      }
    });
  }

  async list(levelId?: string): Promise<KatamariGhostReplay[]> {
    const db = await this.openDb();
    let all: KatamariGhostReplay[];
    if (!db) {
      all = Array.from(this.memory.values());
    } else {
      all = await new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readonly');
          const req = tx.objectStore(IDB_STORE).getAll();
          req.onsuccess = () => resolve((req.result as KatamariGhostReplay[]) ?? []);
          req.onerror = () => resolve(Array.from(this.memory.values()));
        } catch {
          resolve(Array.from(this.memory.values()));
        }
      });
    }
    const filtered = levelId ? all.filter((g) => g.levelId === levelId) : all;
    return filtered.sort((a, b) => {
      if (b.finalDiameterCm !== a.finalDiameterCm) return b.finalDiameterCm - a.finalDiameterCm;
      if (a.source !== b.source) return a.source === 'global' ? -1 : 1;
      return b.recordedAt.localeCompare(a.recordedAt);
    });
  }

  async remove(id: string): Promise<void> {
    this.memory.delete(id);
    const db = await this.openDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  private pruneMemory(): void {
    if (this.memory.size <= MAX_OFFLINE_GHOSTS) return;
    const sorted = Array.from(this.memory.values()).sort((a, b) => {
      // Evict oldest local ghosts first to preserve downloaded global top-score ghosts
      const aPri = a.source === 'local' ? 0 : 1;
      const bPri = b.source === 'local' ? 0 : 1;
      if (aPri !== bPri) return aPri - bPri;
      return a.recordedAt.localeCompare(b.recordedAt);
    });
    const toDrop = sorted.length - MAX_OFFLINE_GHOSTS;
    for (let i = 0; i < toDrop; i += 1) {
      this.memory.delete(sorted[i]!.id);
    }
  }

  private async pruneIdb(db: IDBDatabase): Promise<void> {
    const all = await this.list();
    if (all.length <= MAX_OFFLINE_GHOSTS) return;
    const ordered = [...all].sort((a, b) => {
      const aPri = a.source === 'local' ? 0 : 1;
      const bPri = b.source === 'local' ? 0 : 1;
      if (aPri !== bPri) return aPri - bPri;
      return a.recordedAt.localeCompare(b.recordedAt);
    });
    const dropIds = ordered.slice(0, ordered.length - MAX_OFFLINE_GHOSTS).map((g) => g.id);
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        for (const id of dropIds) {
          store.delete(id);
          this.memory.delete(id);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}
