import type {
  ClientToRoomMessage,
  PersistedRoomMeta,
  RoomPlayerSummary,
  RoomToClientMessage,
} from '@jeffscottward/katamari-net';
import {
  AuthoritativeRoomState,
  MAX_WS_FRAME_BYTES,
  PROTOCOL_VERSION,
  defaultPose,
  sanitizeNickname,
} from '@jeffscottward/katamari-net';
import { WORKER_CATALOG } from './catalog.js';

interface RoomSocketAttachment {
  role: 'room';
  roomCode: string;
  joined: boolean;
  peerId: string;
  nickname: string;
  characterId: string;
  colorIndex: number;
  colorHex: string;
  spawnSlot: number;
  joinedAt: number;
}

interface SignalSocketAttachment {
  role: 'signal';
  peerId: string;
}

type SocketAttachment = RoomSocketAttachment | SignalSocketAttachment;

const MAX_MSG_PER_SEC = 25;
const MAX_SIGNAL_OR_JOIN_BYTES = 16 * 1024;
/** Minimum gap between host start_match/rematch commands (bounds SQLite writes per room). */
const MATCH_START_COOLDOWN_MS = 10_000;
const SIGNAL_PEER_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
/**
 * Claims live in memory and are saved as ONE kv row at most every 5 s (plus on match end,
 * restart and disconnect), so SQLite writes never scale with the number of claims.
 */
const CLAIMS_PERSIST_INTERVAL_MS = 5_000;

export class RoomDurableObject {
  private readonly ctx: CfDurableObjectState;
  private room: AuthoritativeRoomState | null = null;
  private initializedSchema = false;
  private readonly socketRateMap = new WeakMap<WebSocket, { sec: number; count: number }>();
  private lastMatchStartMs = 0;
  private claimsDirty = false;
  private lastClaimsPersistMs = 0;

  constructor(ctx: CfDurableObjectState, _env: KatamariWorkerEnv) {
    this.ctx = ctx;
  }

  private ensureSchema(): void {
    if (this.initializedSchema) return;
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS kv (
        k TEXT PRIMARY KEY,
        v TEXT NOT NULL
      );
    `);
    this.initializedSchema = true;
  }

  private loadOrCreateRoom(fallbackRoomCode: string): AuthoritativeRoomState {
    this.ensureSchema();
    if (this.room) return this.room;

    const metaRows = this.ctx.storage.sql
      .exec<{ v: string }>(`SELECT v FROM kv WHERE k = 'meta'`)
      .toArray();
    const claimRows = this.ctx.storage.sql
      .exec<{ v: string }>(`SELECT v FROM kv WHERE k = 'claims'`)
      .toArray();

    const claimed: Record<string, string> = {};
    if (claimRows.length > 0) {
      try {
        const parsed = JSON.parse(claimRows[0]!.v) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
            if (typeof v === 'string') claimed[k] = v;
          }
        }
      } catch {
        // corrupt row: start with no claims
      }
    }

    let parsedMeta: PersistedRoomMeta | null = null;
    if (metaRows.length > 0) {
      try {
        parsedMeta = JSON.parse(metaRows[0]!.v) as PersistedRoomMeta;
      } catch {
        parsedMeta = null;
      }
    }

    const effectiveCode = parsedMeta?.roomCode || fallbackRoomCode;
    const effectiveLevelId = parsedMeta?.levelId || 'story:sunbeam-study';
    const lvl = WORKER_CATALOG.levels.get(effectiveLevelId);
    const state = new AuthoritativeRoomState(
      effectiveCode,
      effectiveLevelId,
      parsedMeta?.matchDurationSec ?? lvl?.timeLimitSec ?? 180,
    );

    // Rehydrate ONLY joined live sockets from Hibernation WebSocket attachments
    const players: RoomPlayerSummary[] = [];
    for (const ws of this.ctx.getWebSockets('room')) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (!att || att.role !== 'room' || !att.joined || !att.peerId) continue;
      players.push({
        peerId: att.peerId,
        nickname: att.nickname,
        characterId: att.characterId,
        colorIndex: att.colorIndex,
        colorHex: att.colorHex,
        spawnSlot: att.spawnSlot,
        joinedAt: att.joinedAt,
        pose: defaultPose(lvl?.startDiameterCm ?? 12),
      });
    }

    let hostChangedOnHydrate = false;
    if (parsedMeta) {
      state.hydrate(parsedMeta, claimed, players);
      // The host's socket closed while the DO hibernated: hydrate() elected a new host from the
      // live sockets. Fence it with a new epoch and tell everyone, or the lobby stays hostless.
      if (parsedMeta.hostId && state.hostId && state.hostId !== parsedMeta.hostId) {
        state.epoch += 1;
        hostChangedOnHydrate = true;
      }
    } else {
      for (const p of players) state.players.set(p.peerId, p);
      state.ensureValidHost();
    }

    this.room = state;
    if (hostChangedOnHydrate) {
      this.persistMeta(state);
      this.broadcastRoom({
        type: 'host_changed',
        hostId: state.hostId,
        epoch: state.epoch,
        reason: 'previous_host_left',
      });
    }
    return state;
  }

  private persistMeta(room: AuthoritativeRoomState): void {
    this.ensureSchema();
    this.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO kv (k, v) VALUES ('meta', ?)`,
      JSON.stringify(room.exportMeta()),
    );
  }

  /** Writes the in-memory claims as one kv row when dirty and the throttle allows (or forced). */
  private flushClaims(room: AuthoritativeRoomState, force = false): void {
    if (!this.claimsDirty) return;
    const now = Date.now();
    if (!force && now - this.lastClaimsPersistMs < CLAIMS_PERSIST_INTERVAL_MS) return;
    this.ensureSchema();
    this.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO kv (k, v) VALUES ('claims', ?)`,
      JSON.stringify(room.getClaimedRecord()),
    );
    this.claimsDirty = false;
    this.lastClaimsPersistMs = now;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const upgrade = request.headers.get('Upgrade');
    if (upgrade?.toLowerCase() !== 'websocket') {
      return new Response(JSON.stringify({ ok: false, error: 'WebSocket upgrade required.' }), {
        status: 426,
        headers: { 'content-type': 'application/json' },
      });
    }

    const roomCode = url.searchParams.get('roomCode') ?? 'ROOM';
    const mode = url.searchParams.get('mode') === 'signal' ? 'signal' : 'room';

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    if (mode === 'signal') {
      const requested = url.searchParams.get('peerId');
      const peerId = requested ?? `sig_${crypto.randomUUID().slice(0, 8)}`;
      const duplicate = this.ctx.getWebSockets('signal').some((ws) => {
        const a = ws.deserializeAttachment() as SocketAttachment | null;
        return a?.role === 'signal' && a.peerId === peerId;
      });
      if (!SIGNAL_PEER_ID_RE.test(peerId) || duplicate) {
        return new Response(
          JSON.stringify({ ok: false, error: duplicate ? 'peerId already in use.' : 'Invalid peerId.' }),
          { status: duplicate ? 409 : 400, headers: { 'content-type': 'application/json' } },
        );
      }
      this.ctx.acceptWebSocket(server, ['signal']);
      server.serializeAttachment({ role: 'signal', peerId } satisfies SignalSocketAttachment);

      const existingPeers: string[] = [];
      for (const ws of this.ctx.getWebSockets('signal')) {
        if (ws === server) continue;
        const att = ws.deserializeAttachment() as SocketAttachment | null;
        if (att && att.role === 'signal' && att.peerId) {
          existingPeers.push(att.peerId);
          this.safeSend(ws, { type: 'peer_joined', peerId });
        }
      }
      this.safeSend(server, { type: 'peers', peers: existingPeers });
    } else {
      this.loadOrCreateRoom(roomCode);
      const peerId = `p_${crypto.randomUUID().slice(0, 10)}`;
      this.ctx.acceptWebSocket(server, ['room']);
      server.serializeAttachment({
        role: 'room',
        roomCode,
        joined: false,
        peerId,
        nickname: '',
        characterId: 'starter:cosmic-roller',
        colorIndex: 0,
        colorHex: '#22c55e',
        spawnSlot: 0,
        joinedAt: Date.now(),
      } satisfies RoomSocketAttachment);
    }

    return new Response(null, { status: 101, webSocket: client } as CfResponseInit);
  }

  async webSocketMessage(ws: CfWebSocket, message: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att) return;

    // Enforce hard byte cap BEFORE decoding ArrayBuffer; allow 16 KB for SDP signaling & join payloads
    const byteLen = typeof message === 'string' ? new TextEncoder().encode(message).byteLength : message.byteLength;
    const initialMax = att.role === 'signal' || !att.joined ? MAX_SIGNAL_OR_JOIN_BYTES : MAX_WS_FRAME_BYTES;
    if (byteLen > initialMax) {
      this.safeSend(ws, {
        type: 'error',
        code: 'FRAME_TOO_LARGE',
        message: `Message exceeds ${Math.round(initialMax / 1024)} KB limit.`,
      });
      return;
    }

    // Per-socket rate guard (<= 25 msg/s)
    const nowSec = Math.floor(Date.now() / 1000);
    const rate = this.socketRateMap.get(ws);
    if (rate && rate.sec === nowSec) {
      rate.count += 1;
      if (rate.count > MAX_MSG_PER_SEC) return;
    } else {
      this.socketRateMap.set(ws, { sec: nowSec, count: 1 });
    }

    const raw = typeof message === 'string' ? message : new TextDecoder().decode(message);
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    if (att.role === 'signal') {
      this.handleSignalMessage(ws, att, parsed);
      return;
    }

    const msg = parsed as unknown as ClientToRoomMessage;
    if (msg.type !== 'join' && byteLen > MAX_WS_FRAME_BYTES) {
      this.safeSend(ws, { type: 'error', code: 'FRAME_TOO_LARGE', message: 'Message exceeds 2 KB limit.' });
      return;
    }

    const room = this.loadOrCreateRoom(att.roomCode || 'ROOM');
    this.flushClaims(room);

    if (msg.type === 'ping') {
      this.safeSend(ws, {
        type: 'pong',
        clientTs: Number(msg.clientTs) || 0,
        serverTs: Date.now(),
      } satisfies RoomToClientMessage);
      return;
    }

    if (msg.type === 'join') {
      // A socket joins once; re-sent joins would replay up to 16 KB of claims as SQLite writes.
      if (att.joined) return;
      if (msg.protocolVersion !== PROTOCOL_VERSION) {
        this.safeSend(ws, {
          type: 'error',
          code: 'PROTOCOL_MISMATCH',
          message: `Protocol version mismatch (expected v${PROTOCOL_VERSION}). Reload the page.`,
        } satisfies RoomToClientMessage);
        ws.close(1008, 'protocol_mismatch');
        return;
      }
      if (msg.catalogHash && msg.catalogHash !== WORKER_CATALOG.catalogHash) {
        this.safeSend(ws, {
          type: 'error',
          code: 'CATALOG_MISMATCH',
          message: 'Client content catalog differs from server. Reload to sync.',
        } satisfies RoomToClientMessage);
        ws.close(1008, 'catalog_mismatch');
        return;
      }
      const nickCheck = sanitizeNickname(String(msg.nickname ?? 'Roller'));
      const nickname = nickCheck.ok ? nickCheck.value : 'CosmicRoller';
      const characterId = WORKER_CATALOG.characterIds.has(msg.characterId)
        ? msg.characterId
        : 'starter:cosmic-roller';

      if (room.players.size === 0 && WORKER_CATALOG.levels.has(msg.levelId)) {
        const lvl = WORKER_CATALOG.levels.get(msg.levelId)!;
        room.levelId = lvl.levelId;
        room.matchDurationSec = lvl.timeLimitSec;
      }

      const lvl = WORKER_CATALOG.levels.get(room.levelId);
      const addRes = room.addPlayer({
        peerId: att.peerId,
        nickname,
        characterId,
        startDiameterCm: lvl?.startDiameterCm ?? 12,
      });

      if (!addRes.ok) {
        this.safeSend(ws, {
          type: 'error',
          code: 'ROOM_FULL',
          message: addRes.reason,
        } satisfies RoomToClientMessage);
        ws.close(1008, 'room_full');
        return;
      }

      // Merge any carried-over claims from P2P escalation (only real instance ids of this level)
      if (Array.isArray(msg.localClaimedIds)) {
        const validIds = lvl?.instanceIds;
        const carried = msg.localClaimedIds.slice(0, validIds?.size ?? 0);
        for (const instId of carried) {
          this.tryClaim(room, att.peerId, instId);
        }
      }

      ws.serializeAttachment({
        role: 'room',
        roomCode: room.roomCode,
        joined: true,
        peerId: att.peerId,
        nickname: addRes.player.nickname,
        characterId: addRes.player.characterId,
        colorIndex: addRes.player.colorIndex,
        colorHex: addRes.player.colorHex,
        spawnSlot: addRes.player.spawnSlot,
        joinedAt: addRes.player.joinedAt,
      } satisfies RoomSocketAttachment);

      this.persistMeta(room);

      const welcome: RoomToClientMessage = {
        type: 'welcome',
        protocolVersion: PROTOCOL_VERSION,
        roomCode: room.roomCode,
        peerId: att.peerId,
        hostId: room.hostId,
        epoch: room.epoch,
        levelId: room.levelId,
        matchState: room.matchState,
        matchStartedAt: room.matchStartedAt,
        matchDurationSec: room.matchDurationSec,
        players: room.getPlayersList(),
        claimedItems: room.getClaimedRecord(),
        activeTransport: 'edge-do',
      };
      this.safeSend(ws, welcome);

      this.broadcastRoom(
        {
          type: 'peer_joined',
          player: addRes.player,
          hostId: room.hostId,
          epoch: room.epoch,
        },
        ws,
      );
      return;
    }

    if (msg.type === 'set_level' && att.peerId === room.hostId) {
      const lvl = WORKER_CATALOG.levels.get(msg.levelId);
      if (!lvl) return;
      room.levelId = lvl.levelId;
      room.matchDurationSec = lvl.timeLimitSec;
      room.epoch += 1;
      this.persistMeta(room);
      this.broadcastRoom({
        type: 'level_changed',
        levelId: room.levelId,
        hostId: room.hostId,
        epoch: room.epoch,
      });
      return;
    }

    if ((msg.type === 'start_match' || msg.type === 'rematch') && att.peerId === room.hostId) {
      const nowMs = Date.now();
      if (nowMs - this.lastMatchStartMs < MATCH_START_COOLDOWN_MS) {
        this.safeSend(ws, {
          type: 'error',
          code: 'RATE_LIMITED',
          message: 'Wait a few seconds before restarting the match.',
        });
        return;
      }
      this.lastMatchStartMs = nowMs;
      const targetLevelId =
        msg.levelId && WORKER_CATALOG.levels.has(msg.levelId) ? msg.levelId : room.levelId;
      const lvl = WORKER_CATALOG.levels.get(targetLevelId);
      const parsedDur = Number(msg.durationSec);
      const duration =
        msg.durationSec !== undefined && Number.isFinite(parsedDur)
          ? parsedDur
          : (lvl?.timeLimitSec ?? 180);
      room.startMatch(targetLevelId, duration, Date.now(), lvl?.startDiameterCm ?? 12);
      this.claimsDirty = true;
      this.flushClaims(room, true);
      this.persistMeta(room);

      // Update attachments with refreshed spawn slots
      for (const sock of this.ctx.getWebSockets('room')) {
        const sAtt = sock.deserializeAttachment() as RoomSocketAttachment | null;
        if (!sAtt || sAtt.role !== 'room') continue;
        const p = room.players.get(sAtt.peerId);
        if (p) {
          sock.serializeAttachment({ ...sAtt, spawnSlot: p.spawnSlot } satisfies RoomSocketAttachment);
        }
      }

      this.broadcastRoom({
        type: 'match_started',
        levelId: room.levelId,
        startedAt: room.matchStartedAt ?? Date.now(),
        durationSec: room.matchDurationSec,
        hostId: room.hostId,
        epoch: room.epoch,
        players: room.getPlayersList(),
      });
      return;
    }

    if (msg.type === 'state') {
      if (!att.joined || !room.players.has(att.peerId)) return;
      // NEVER write 15 Hz pose ticks to SQLite (protects Free Tier 100k writes/day cap!)
      const lvl = WORKER_CATALOG.levels.get(room.levelId);
      const clamped = room.updatePose(att.peerId, msg.pose, lvl?.clamp);
      if (!clamped) return;
      this.broadcastRoom(
        {
          type: 'peer_state',
          peerId: att.peerId,
          pose: clamped,
        },
        ws,
      );
      return;
    }

    if (msg.type === 'claim_item' && typeof msg.instanceId === 'string' && msg.instanceId.length <= 64) {
      if (!att.joined || !room.players.has(att.peerId)) return;
      const res = this.tryClaim(room, att.peerId, msg.instanceId);
      if (res === 'duplicate' || res === 'invalid') return;
      if (res === 'accepted') {
        this.broadcastRoom({
          type: 'item_claimed',
          instanceId: msg.instanceId,
          collectorId: att.peerId,
          isPowerUp: Boolean(msg.isPowerUp),
          epoch: room.epoch,
          hostId: room.hostId,
        });
      } else {
        this.safeSend(ws, {
          type: 'item_rejected',
          instanceId: msg.instanceId,
          ownerId: room.claimedItems.get(msg.instanceId) ?? '',
          epoch: room.epoch,
          hostId: room.hostId,
        } satisfies RoomToClientMessage);
      }
      return;
    }

    if (msg.type === 'finish_match') {
      if (!att.joined || !room.players.has(att.peerId)) return;
      const clockExpired =
        room.matchStartedAt !== null &&
        Date.now() >= room.matchStartedAt + (room.matchDurationSec - 2) * 1000;
      if (room.matchState === 'playing' && (att.peerId === room.hostId || clockExpired)) {
        const standings = room.endMatch();
        this.flushClaims(room, true);
        this.persistMeta(room);
        this.broadcastRoom({
          type: 'match_ended',
          standings,
          hostId: room.hostId,
          epoch: room.epoch,
        });
      }
      return;
    }

    if (msg.type === 'leave') {
      ws.serializeAttachment({ ...att, joined: false } satisfies RoomSocketAttachment);
      await this.handleDisconnect(ws);
      try {
        ws.close(1000, 'left');
      } catch {
        // ignore
      }
    }
  }

  async webSocketClose(ws: CfWebSocket): Promise<void> {
    await this.handleDisconnect(ws);
  }

  async webSocketError(ws: CfWebSocket): Promise<void> {
    await this.handleDisconnect(ws);
  }

  private handleSignalMessage(
    sender: CfWebSocket,
    att: SignalSocketAttachment,
    msg: Record<string, unknown>,
  ): void {
    const type = String(msg.type ?? '');
    if (type === 'escalate_to_edge') {
      for (const sock of this.ctx.getWebSockets('signal')) {
        if (sock === sender) continue;
        this.safeSend(sock, {
          type: 'escalate_to_edge',
          from: att.peerId,
          reason: String(msg.reason ?? 'p2p-fallback'),
          claimedItems: msg.claimedItems ?? {},
        });
      }
      return;
    }

    if (type === 'offer' || type === 'answer' || type === 'ice') {
      const targetId = typeof msg.to === 'string' ? msg.to : '';
      if (!targetId) return;
      for (const sock of this.ctx.getWebSockets('signal')) {
        const targetAtt = sock.deserializeAttachment() as SocketAttachment | null;
        if (targetAtt && targetAtt.role === 'signal' && targetAtt.peerId === targetId) {
          this.safeSend(sock, {
            ...msg,
            from: att.peerId,
          });
          break;
        }
      }
    }
  }

  private async handleDisconnect(ws: CfWebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att) return;

    if (att.role === 'signal') {
      for (const sock of this.ctx.getWebSockets('signal')) {
        if (sock === ws) continue;
        this.safeSend(sock, { type: 'peer_left', peerId: att.peerId });
      }
      return;
    }

    const room = this.loadOrCreateRoom(att.roomCode || 'ROOM');
    const rem = room.removePlayer(att.peerId);
    // After hibernation the closing socket may already be missing from the rebuilt player list
    // (loadOrCreateRoom then announced the new host). Still tell the others this peer left.
    if (!rem.removed && !att.joined) return;

    this.broadcastRoom(
      {
        type: 'peer_left',
        peerId: att.peerId,
        hostId: room.hostId,
        epoch: room.epoch,
      },
      ws,
    );

    if (rem.hostChanged && room.hostId) {
      this.broadcastRoom(
        {
          type: 'host_changed',
          hostId: room.hostId,
          epoch: room.epoch,
          reason: 'previous_host_left',
        },
        ws,
      );
    }

    // Reclaim SQLite storage immediately when room empties (zero storage creep on Free Tier!)
    if (room.players.size === 0) {
      this.room = null;
      this.claimsDirty = false;
      await this.ctx.storage.deleteAll();
      this.initializedSchema = false;
    } else {
      this.flushClaims(room, true);
      this.persistMeta(room);
    }
  }

  /**
   * Claims an item for a peer with bounded SQLite writes: only real instance ids of the room's
   * level are accepted, and a re-claim by the current owner is neither written nor broadcast.
   */
  private tryClaim(
    room: AuthoritativeRoomState,
    peerId: string,
    instanceId: unknown,
  ): 'accepted' | 'duplicate' | 'rejected' | 'invalid' {
    if (typeof instanceId !== 'string' || instanceId.length > 64) return 'invalid';
    const lvl = WORKER_CATALOG.levels.get(room.levelId);
    if (!lvl || !lvl.instanceIds.has(instanceId)) return 'invalid';
    const existing = room.claimedItems.get(instanceId);
    if (existing === peerId) return 'duplicate';
    if (existing) return 'rejected';
    const c = room.claimItem(peerId, instanceId);
    if (!c.accepted) return 'rejected';
    this.claimsDirty = true;
    return 'accepted';
  }

  private broadcastRoom(msg: RoomToClientMessage, exclude?: CfWebSocket): void {
    const payload = JSON.stringify(msg);
    for (const sock of this.ctx.getWebSockets('room')) {
      if (exclude && sock === exclude) continue;
      try {
        sock.send(payload);
      } catch {
        // ignore broken socket
      }
    }
  }

  private safeSend(ws: CfWebSocket, msg: unknown): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // ignore broken socket
    }
  }
}
