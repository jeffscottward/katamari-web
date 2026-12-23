export const PROTOCOL_VERSION = 1;
export const MAX_ROOM_PLAYERS = 8;
export const MAX_WS_FRAME_BYTES = 2048;

export const ROOM_PALETTE: readonly string[] = [
  '#22c55e', // Emerald
  '#22d3ee', // Cyan
  '#f43f5e', // Rose
  '#facc15', // Amber Gold
  '#a855f7', // Violet
  '#fb923c', // Tangerine
  '#38bdf8', // Sky
  '#ec4899', // Magenta
];

export type RoomTransportMode = 'auto' | 'edge-do' | 'webrtc-p2p';
export type ActiveTransportKind = 'edge-do' | 'webrtc-p2p-tracker' | 'webrtc-p2p-worker';
export type RoomMatchState = 'lobby' | 'playing' | 'ended';

export interface PlayerPose {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  facingYaw: number;
  diameterCm: number;
  compositeRadiusM: number;
  points: number;
  collectedCount: number;
  dashActive: boolean;
}

export interface RoomPlayerSummary {
  peerId: string;
  nickname: string;
  characterId: string;
  colorIndex: number;
  colorHex: string;
  spawnSlot: number;
  joinedAt: number;
  pose: PlayerPose;
}

export interface RoomStandingEntry {
  rank: number;
  peerId: string;
  nickname: string;
  characterId: string;
  colorHex: string;
  diameterCm: number;
  points: number;
  collectedCount: number;
}

export type ClientToRoomMessage =
  | {
      type: 'join';
      protocolVersion: number;
      catalogHash?: string;
      nickname: string;
      characterId: string;
      levelId: string;
      peerId?: string;
      localClaimedIds?: string[];
    }
  | {
      type: 'set_level';
      levelId: string;
    }
  | {
      type: 'start_match';
      levelId?: string;
      durationSec?: number;
    }
  | {
      type: 'rematch';
      levelId?: string;
      durationSec?: number;
    }
  | {
      type: 'state';
      pose: PlayerPose;
    }
  | {
      type: 'claim_item';
      instanceId: string;
      isPowerUp?: boolean;
    }
  | {
      type: 'finish_match';
    }
  | {
      type: 'escalate_to_edge';
      reason: string;
      claimedItems?: Record<string, string>;
    }
  | {
      type: 'ping';
      clientTs: number;
    }
  | {
      type: 'leave';
    };

export type RoomToClientMessage =
  | {
      type: 'welcome';
      protocolVersion: number;
      roomCode: string;
      peerId: string;
      hostId: string;
      epoch: number;
      levelId: string;
      matchState: RoomMatchState;
      matchStartedAt: number | null;
      matchDurationSec: number;
      players: RoomPlayerSummary[];
      claimedItems: Record<string, string>;
      activeTransport: ActiveTransportKind;
    }
  | {
      type: 'peer_joined';
      player: RoomPlayerSummary;
      hostId: string;
      epoch: number;
    }
  | {
      type: 'peer_left';
      peerId: string;
      hostId: string;
      epoch: number;
    }
  | {
      type: 'host_changed';
      hostId: string;
      epoch: number;
      reason: string;
    }
  | {
      type: 'level_changed';
      levelId: string;
      hostId: string;
      epoch: number;
    }
  | {
      type: 'match_started';
      levelId: string;
      startedAt: number;
      durationSec: number;
      hostId: string;
      epoch: number;
      players: RoomPlayerSummary[];
    }
  | {
      type: 'peer_state';
      peerId: string;
      pose: PlayerPose;
    }
  | {
      type: 'item_claimed';
      instanceId: string;
      collectorId: string;
      isPowerUp?: boolean;
      epoch: number;
      hostId: string;
    }
  | {
      type: 'item_rejected';
      instanceId: string;
      ownerId: string;
      epoch: number;
      hostId: string;
    }
  | {
      type: 'room_sync';
      levelId: string;
      matchState: RoomMatchState;
      matchStartedAt: number | null;
      matchDurationSec: number;
      hostId: string;
      epoch: number;
      claimedItems: Record<string, string>;
      players: RoomPlayerSummary[];
    }
  | {
      type: 'match_ended';
      standings: RoomStandingEntry[];
      hostId: string;
      epoch: number;
    }
  | {
      type: 'escalate_to_edge';
      reason: string;
      fromPeerId: string;
      claimedItems: Record<string, string>;
    }
  | {
      type: 'pong';
      clientTs: number;
      serverTs: number;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    };

export function normalizeRoomCode(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,10}$/.test(cleaned)) return null;
  return cleaned;
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)]!;
  }
  return out;
}

export function sanitizeNickname(raw: string): { ok: true; value: string } | { ok: false; reason: string } {
  const stripped = raw
    .replace(/[<>&"'`]/g, '')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (stripped.length < 2) {
    return { ok: false, reason: 'Nickname must be at least 2 characters.' };
  }
  if (stripped.length > 20) {
    return { ok: false, reason: 'Nickname must be 20 characters or fewer.' };
  }
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(stripped)) {
    return { ok: false, reason: 'Nickname cannot be an email address (zero-PII policy).' };
  }
  return { ok: true, value: stripped };
}

export function defaultPose(diameterCm = 12): PlayerPose {
  const r = Math.max(0.05, (diameterCm * 0.5) / 100);
  return {
    x: 0,
    y: r,
    z: 0,
    qx: 0,
    qy: 0,
    qz: 0,
    qw: 1,
    facingYaw: 0,
    diameterCm,
    compositeRadiusM: r,
    points: 0,
    collectedCount: 0,
    dashActive: false,
  };
}

export function compareAuthorityRank(
  aEpoch: number,
  aHostId: string,
  bEpoch: number,
  bHostId: string,
): number {
  if (aEpoch !== bEpoch) return aEpoch - bEpoch;
  if (aHostId === bHostId) return 0;
  // Lower lexical peerId wins ties
  return aHostId < bHostId ? 1 : -1;
}

export function computeStandings(players: readonly RoomPlayerSummary[]): RoomStandingEntry[] {
  const sorted = [...players].sort((a, b) => {
    if (b.pose.diameterCm !== a.pose.diameterCm) return b.pose.diameterCm - a.pose.diameterCm;
    if (b.pose.points !== a.pose.points) return b.pose.points - a.pose.points;
    if (b.pose.collectedCount !== a.pose.collectedCount) {
      return b.pose.collectedCount - a.pose.collectedCount;
    }
    return a.joinedAt - b.joinedAt;
  });
  return sorted.map((p, idx) => ({
    rank: idx + 1,
    peerId: p.peerId,
    nickname: p.nickname,
    characterId: p.characterId,
    colorHex: p.colorHex,
    diameterCm: Math.round(p.pose.diameterCm * 10) / 10,
    points: Math.round(p.pose.points),
    collectedCount: Math.round(p.pose.collectedCount),
  }));
}

export interface PersistedRoomMeta {
  roomCode: string;
  levelId: string;
  hostId: string;
  epoch: number;
  matchState: RoomMatchState;
  matchStartedAt: number | null;
  matchDurationSec: number;
}

export interface LevelClampBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxDiameterCm: number;
  maxPoints: number;
  maxCollectibles: number;
}

/**
 * Shared authoritative room state machine used by both Cloudflare RoomDurableObject
 * and the WebRTC Browser-as-Server Host so room semantics are identical across transports.
 */
export class AuthoritativeRoomState {
  roomCode: string;
  levelId: string;
  hostId = '';
  epoch = 1;
  matchState: RoomMatchState = 'lobby';
  matchStartedAt: number | null = null;
  matchDurationSec = 180;
  readonly players = new Map<string, RoomPlayerSummary>();
  readonly claimedItems = new Map<string, string>();

  constructor(roomCode: string, levelId = 'story:sunbeam-study', matchDurationSec = 180) {
    this.roomCode = roomCode;
    this.levelId = levelId;
    this.matchDurationSec = matchDurationSec;
  }

  exportMeta(): PersistedRoomMeta {
    return {
      roomCode: this.roomCode,
      levelId: this.levelId,
      hostId: this.hostId,
      epoch: this.epoch,
      matchState: this.matchState,
      matchStartedAt: this.matchStartedAt,
      matchDurationSec: this.matchDurationSec,
    };
  }

  hydrate(meta: PersistedRoomMeta, claimed: Record<string, string>, players: RoomPlayerSummary[]): void {
    this.roomCode = meta.roomCode;
    this.levelId = meta.levelId;
    this.hostId = meta.hostId;
    this.epoch = meta.epoch;
    this.matchState = meta.matchState;
    this.matchStartedAt = meta.matchStartedAt;
    this.matchDurationSec = meta.matchDurationSec;
    this.claimedItems.clear();
    for (const [k, v] of Object.entries(claimed)) {
      this.claimedItems.set(k, v);
    }
    this.players.clear();
    for (const p of players) {
      this.players.set(p.peerId, p);
    }
    this.ensureValidHost();
  }

  getClaimedRecord(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of this.claimedItems.entries()) {
      out[k] = v;
    }
    return out;
  }

  getPlayersList(): RoomPlayerSummary[] {
    return Array.from(this.players.values()).sort((a, b) => a.spawnSlot - b.spawnSlot);
  }

  private allocateSlot(): number {
    const used = new Set<number>();
    for (const p of this.players.values()) used.add(p.spawnSlot);
    for (let i = 0; i < MAX_ROOM_PLAYERS; i += 1) {
      if (!used.has(i)) return i;
    }
    return this.players.size % MAX_ROOM_PLAYERS;
  }

  addPlayer(opts: {
    peerId: string;
    nickname: string;
    characterId: string;
    nowMs?: number;
    startDiameterCm?: number;
  }): { ok: true; player: RoomPlayerSummary; hostChanged: boolean } | { ok: false; reason: string } {
    if (!this.players.has(opts.peerId) && this.players.size >= MAX_ROOM_PLAYERS) {
      return { ok: false, reason: `Room is full (max ${MAX_ROOM_PLAYERS} players).` };
    }
    const existing = this.players.get(opts.peerId);
    const slot = existing ? existing.spawnSlot : this.allocateSlot();
    const colorIndex = slot % ROOM_PALETTE.length;
    const player: RoomPlayerSummary = {
      peerId: opts.peerId,
      nickname: opts.nickname,
      characterId: opts.characterId,
      colorIndex,
      colorHex: ROOM_PALETTE[colorIndex]!,
      spawnSlot: slot,
      joinedAt: existing?.joinedAt ?? opts.nowMs ?? Date.now(),
      pose: existing?.pose ?? defaultPose(opts.startDiameterCm ?? 12),
    };
    this.players.set(opts.peerId, player);
    const prevHost = this.hostId;
    this.ensureValidHost();
    return { ok: true, player, hostChanged: prevHost !== this.hostId };
  }

  removePlayer(peerId: string): { removed: boolean; hostChanged: boolean; newHostId: string } {
    const removed = this.players.delete(peerId);
    if (!removed) {
      return { removed: false, hostChanged: false, newHostId: this.hostId };
    }
    const prevHost = this.hostId;
    this.ensureValidHost();
    const hostChanged = prevHost !== this.hostId && this.hostId.length > 0;
    if (hostChanged) {
      this.epoch += 1;
    }
    return { removed: true, hostChanged, newHostId: this.hostId };
  }

  ensureValidHost(preferLexical = false): void {
    if (this.hostId && this.players.has(this.hostId)) return;
    const list = Array.from(this.players.values());
    if (list.length === 0) {
      this.hostId = '';
      return;
    }
    if (preferLexical) {
      list.sort((a, b) => (a.peerId < b.peerId ? -1 : a.peerId > b.peerId ? 1 : 0));
    } else {
      list.sort((a, b) => a.joinedAt - b.joinedAt || (a.peerId < b.peerId ? -1 : 1));
    }
    this.hostId = list[0]!.peerId;
  }

  startMatch(levelId: string, durationSec: number, nowMs = Date.now(), startDiameterCm = 12): void {
    this.levelId = levelId;
    this.matchDurationSec = Math.max(30, Math.min(600, Math.round(durationSec)));
    this.matchState = 'playing';
    this.matchStartedAt = nowMs;
    this.claimedItems.clear();
    let idx = 0;
    for (const p of this.getPlayersList()) {
      p.spawnSlot = idx;
      p.pose = defaultPose(startDiameterCm);
      idx += 1;
    }
    this.epoch += 1;
  }

  endMatch(): RoomStandingEntry[] {
    this.matchState = 'ended';
    this.epoch += 1;
    return computeStandings(this.getPlayersList());
  }

  claimItem(peerId: string, instanceId: string): { accepted: boolean; ownerId: string } {
    const existing = this.claimedItems.get(instanceId);
    if (!existing || existing === peerId) {
      this.claimedItems.set(instanceId, peerId);
      return { accepted: true, ownerId: peerId };
    }
    return { accepted: false, ownerId: existing };
  }

  mergeClaims(incoming: Record<string, string>): void {
    for (const [instanceId, peerId] of Object.entries(incoming)) {
      const existing = this.claimedItems.get(instanceId);
      if (!existing || peerId < existing) {
        this.claimedItems.set(instanceId, peerId);
      }
    }
  }

  updatePose(peerId: string, pose: PlayerPose, clamp?: LevelClampBounds): PlayerPose | null {
    const player = this.players.get(peerId);
    if (!player) return null;
    const finite = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback);
    const x = finite(pose.x, player.pose.x);
    const y = finite(pose.y, player.pose.y);
    const z = finite(pose.z, player.pose.z);
    const clamped: PlayerPose = {
      x: clamp ? Math.max(clamp.minX - 1, Math.min(clamp.maxX + 1, x)) : x,
      y: Math.max(-2, Math.min(20, y)),
      z: clamp ? Math.max(clamp.minZ - 1, Math.min(clamp.maxZ + 1, z)) : z,
      qx: finite(pose.qx, 0),
      qy: finite(pose.qy, 0),
      qz: finite(pose.qz, 0),
      qw: finite(pose.qw, 1),
      facingYaw: finite(pose.facingYaw, 0),
      diameterCm: clamp
        ? Math.max(1, Math.min(clamp.maxDiameterCm, finite(pose.diameterCm, player.pose.diameterCm)))
        : Math.max(1, finite(pose.diameterCm, player.pose.diameterCm)),
      compositeRadiusM: Math.max(0.04, Math.min(6, finite(pose.compositeRadiusM, player.pose.compositeRadiusM))),
      points: clamp
        ? Math.max(0, Math.min(clamp.maxPoints, Math.round(finite(pose.points, player.pose.points))))
        : Math.max(0, Math.round(finite(pose.points, player.pose.points))),
      collectedCount: clamp
        ? Math.max(
            0,
            Math.min(clamp.maxCollectibles, Math.round(finite(pose.collectedCount, player.pose.collectedCount))),
          )
        : Math.max(0, Math.round(finite(pose.collectedCount, player.pose.collectedCount))),
      dashActive: Boolean(pose.dashActive),
    };
    player.pose = clamped;
    return clamped;
  }
}
