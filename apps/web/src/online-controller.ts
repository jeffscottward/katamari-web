import type {
  GhostSamplePose,
  KatamariGhostReplay,
  PlayerPose,
  RoomMatchState,
  RoomPlayerSummary,
  RoomStandingEntry,
  RoomToClientMessage,
  RoomTransportMode,
  ScoreSubmissionInput,
  TransportStats,
} from '@jeffscottward/katamari-net';
import {
  GhostOfflineStore,
  GhostPlayer,
  GhostRecorder,
  HybridAutoTransport,
  computeStandings,
  generateRoomCode,
  normalizeRoomCode,
  sanitizeNickname,
} from '@jeffscottward/katamari-net';
import type { GhostVisualState, KatamariSnapshot, MissionResultSummary, RemotePlayerVisualState } from '@jeffscottward/katamari-engine';

const NICKNAME_KEY = 'katamari:nickname:v1';

export interface GlobalScoreEntry {
  rank: number;
  id: string;
  levelId: string;
  nickname: string;
  characterId: string;
  finalDiameterCm: number;
  points: number;
  collectedCount: number;
  easterEggsFoundCount: number;
  elapsedSec: number;
  grade: string;
  mode: string;
  hasGhost: boolean;
  createdAt: string;
}

export interface MultiplayerViewState {
  connected: boolean;
  roomCode: string;
  peerId: string;
  hostId: string;
  isHost: boolean;
  epoch: number;
  levelId: string;
  matchState: RoomMatchState;
  matchStartedAt: number | null;
  matchDurationSec: number;
  transportMode: RoomTransportMode;
  activeTransport: string;
  fallbackReason: string | null;
  rttMs: number | null;
  players: RoomPlayerSummary[];
  standings: RoomStandingEntry[];
  claimedCount: number;
}

export interface OnlineControllerCallbacks {
  onRoomUpdated: (state: MultiplayerViewState) => void;
  onMatchStarted: (msg: {
    levelId: string;
    spawnSlot: number;
    spawnTotal: number;
    startedAt: number;
    durationSec: number;
    claimedItems: Record<string, string>;
  }) => void;
  onMatchEnded: (standings: RoomStandingEntry[]) => void;
  onRemoteItemClaimed: (instanceId: string, collectorId: string) => void;
  onItemRejected: (instanceId: string) => void;
  onHostChanged: (newHostName: string, isLocalHost: boolean) => void;
  onNotice: (text: string, variant?: 'pickup' | 'knockoff' | 'goal') => void;
}

function defaultCosmicNickname(): string {
  const prefixes = ['Star', 'Nova', 'Orbit', 'Comet', 'Lunar', 'Prism', 'Cosmo'];
  const p = prefixes[Math.floor(Math.random() * prefixes.length)] ?? 'Nova';
  const n = Math.floor(10 + Math.random() * 89);
  return `${p}Roller${n}`;
}

export function loadSavedNickname(): string {
  try {
    const raw = window.localStorage.getItem(NICKNAME_KEY);
    if (raw) {
      const check = sanitizeNickname(raw);
      if (check.ok) return check.value;
    }
  } catch {
    // ignore storage errors
  }
  const gen = defaultCosmicNickname();
  saveNickname(gen);
  return gen;
}

export function saveNickname(name: string): string {
  const check = sanitizeNickname(name);
  const val = check.ok ? check.value : defaultCosmicNickname();
  try {
    window.localStorage.setItem(NICKNAME_KEY, val);
  } catch {
    // ignore
  }
  return val;
}

export class OnlineController {
  readonly ghostStore = new GhostOfflineStore();
  private readonly callbacks: OnlineControllerCallbacks;
  private transport: HybridAutoTransport | null = null;
  private transportMode: RoomTransportMode = 'auto';
  private transportStats: TransportStats = {
    mode: 'auto',
    activeTransport: 'edge-do',
    status: 'idle',
    rttMs: null,
    fallbackReason: null,
    connectedPeerCount: 0,
    joinDurationMs: null,
  };

  private connected = false;
  private roomCode = '';
  private peerId = '';
  private hostId = '';
  private epoch = 1;
  private levelId = 'story:sunbeam-study';
  private matchState: RoomMatchState = 'lobby';
  private matchStartedAt: number | null = null;
  private matchDurationSec = 180;
  private readonly players = new Map<string, RoomPlayerSummary>();
  private readonly claimedItems = new Map<string, string>();
  private lastPoseSentMs = 0;

  // Ghost recording & playback
  private recorder: GhostRecorder | null = null;
  private lastCompletedGhost: KatamariGhostReplay | null = null;
  private activeGhostPlayer: GhostPlayer | null = null;
  private lastGhostPose: GhostSamplePose | null = null;
  private cachedOfflineCount = 0;

  constructor(callbacks: OnlineControllerCallbacks) {
    this.callbacks = callbacks;
    void this.refreshOfflineCount();
  }

  async refreshOfflineCount(): Promise<number> {
    const list = await this.ghostStore.list();
    this.cachedOfflineCount = list.length;
    return this.cachedOfflineCount;
  }

  getWsBaseUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}`;
  }

  isInMultiplayerRoom(): boolean {
    return this.connected;
  }

  isInLiveMultiplayerMatch(): boolean {
    return this.connected && this.matchState === 'playing';
  }

  getMultiplayerState(): MultiplayerViewState {
    const list = Array.from(this.players.values()).sort((a, b) => a.spawnSlot - b.spawnSlot);
    return {
      connected: this.connected,
      roomCode: this.roomCode,
      peerId: this.peerId,
      hostId: this.hostId,
      isHost: this.connected && Boolean(this.peerId) && this.peerId === this.hostId,
      epoch: this.epoch,
      levelId: this.levelId,
      matchState: this.matchState,
      matchStartedAt: this.matchStartedAt,
      matchDurationSec: this.matchDurationSec,
      transportMode: this.transportMode,
      activeTransport: this.transportStats.activeTransport,
      fallbackReason: this.transportStats.fallbackReason,
      rttMs: this.transportStats.rttMs,
      players: list,
      standings: computeStandings(list),
      claimedCount: this.claimedItems.size,
    };
  }

  getRemoteVisuals(): RemotePlayerVisualState[] {
    if (!this.connected) return [];
    const out: RemotePlayerVisualState[] = [];
    for (const p of this.players.values()) {
      if (p.peerId === this.peerId) continue;
      out.push({
        peerId: p.peerId,
        nickname: p.nickname,
        colorHex: p.colorHex,
        x: p.pose.x,
        y: p.pose.y,
        z: p.pose.z,
        qx: p.pose.qx,
        qy: p.pose.qy,
        qz: p.pose.qz,
        qw: p.pose.qw,
        diameterCm: p.pose.diameterCm,
        compositeRadiusM: p.pose.compositeRadiusM,
        collectedCount: p.pose.collectedCount,
        dashActive: p.pose.dashActive,
      });
    }
    return out;
  }

  getLocalSpawnSlot(): { slot: number; total: number } {
    const me = this.players.get(this.peerId);
    return {
      slot: me?.spawnSlot ?? 0,
      total: Math.max(4, this.players.size),
    };
  }

  async joinRoom(opts: {
    roomCode?: string;
    nickname: string;
    characterId: string;
    levelId: string;
    transportMode: RoomTransportMode;
    p2pSignaling?: 'tracker' | 'worker';
    simulateP2pFailure?: boolean;
  }): Promise<MultiplayerViewState> {
    this.leaveRoom();
    const code = normalizeRoomCode(opts.roomCode ?? '') ?? generateRoomCode();
    const nick = saveNickname(opts.nickname);

    this.transportMode = opts.transportMode;
    this.roomCode = code;
    this.levelId = opts.levelId;
    this.matchState = 'lobby';
    this.players.clear();
    this.claimedItems.clear();

    const transport = new HybridAutoTransport(opts.transportMode);
    this.transport = transport;

    await transport.connect(
      {
        roomCode: code,
        nickname: nick,
        characterId: opts.characterId,
        levelId: opts.levelId,
        wsBaseUrl: this.getWsBaseUrl(),
        p2pSignaling: opts.p2pSignaling ?? 'worker',
        preferredPrimary: 'edge-do',
        simulateP2pFailure: opts.simulateP2pFailure,
      },
      {
        onMessage: (msg) => this.handleRoomMessage(msg),
        onStatus: (stats) => {
          const prevReason = this.transportStats.fallbackReason;
          this.transportStats = stats;
          if (stats.fallbackReason && stats.fallbackReason !== prevReason) {
            this.callbacks.onNotice(`P2P fallback active → Cloudflare Edge (${stats.fallbackReason})`, 'goal');
          }
          if (stats.status === 'disconnected' && this.connected) {
            this.connected = false;
          }
          this.callbacks.onRoomUpdated(this.getMultiplayerState());
        },
      },
    );

    this.connected = true;
    const state = this.getMultiplayerState();
    this.callbacks.onRoomUpdated(state);
    return state;
  }

  leaveRoom(): void {
    if (this.transport) {
      this.transport.disconnect();
      this.transport = null;
    }
    this.connected = false;
    this.roomCode = '';
    this.peerId = '';
    this.hostId = '';
    this.matchState = 'lobby';
    this.matchStartedAt = null;
    this.players.clear();
    this.claimedItems.clear();
    this.callbacks.onRoomUpdated(this.getMultiplayerState());
  }

  setRoomLevel(levelId: string): void {
    if (!this.connected) return;
    this.transport?.send({ type: 'set_level', levelId });
  }

  startRoomMatch(levelId: string, durationSec: number): void {
    if (!this.connected) return;
    this.transport?.send({ type: 'start_match', levelId, durationSec });
  }

  requestRematch(levelId: string, durationSec: number): void {
    if (!this.connected) return;
    this.transport?.send({ type: 'rematch', levelId, durationSec });
  }

  finishRoomMatch(): void {
    if (!this.connected) return;
    this.transport?.send({ type: 'finish_match' });
  }

  sendLocalPose(snap: KatamariSnapshot, nowMs = performance.now()): void {
    if (!this.connected || this.matchState !== 'playing') return;
    const interval = snap.speedMps > 0.05 ? 66 : 240;
    if (nowMs - this.lastPoseSentMs < interval) return;
    this.lastPoseSentMs = nowMs;

    const pose: PlayerPose = {
      x: Math.round(snap.position.x * 1000) / 1000,
      y: Math.round(snap.position.y * 1000) / 1000,
      z: Math.round(snap.position.z * 1000) / 1000,
      qx: Math.round(snap.quaternion.x * 1000) / 1000,
      qy: Math.round(snap.quaternion.y * 1000) / 1000,
      qz: Math.round(snap.quaternion.z * 1000) / 1000,
      qw: Math.round(snap.quaternion.w * 1000) / 1000,
      facingYaw: Math.round(snap.facingYaw * 1000) / 1000,
      diameterCm: Math.round(snap.diameterCm * 10) / 10,
      compositeRadiusM: Math.round(snap.compositeRadiusM * 1000) / 1000,
      points: Math.round(snap.points),
      collectedCount: snap.collectedCount,
      dashActive: snap.dashActive,
    };

    const me = this.players.get(this.peerId);
    if (me) me.pose = pose;

    this.transport?.send({ type: 'state', pose });
  }

  sendItemClaim(instanceId: string, isPowerUp = false): void {
    if (!this.connected || this.matchState !== 'playing') return;
    this.claimedItems.set(instanceId, this.peerId);
    this.transport?.send({ type: 'claim_item', instanceId, isPowerUp });
  }

  getAuthoritativeRemainingSec(): number | null {
    if (!this.connected || this.matchState !== 'playing' || !this.matchStartedAt) return null;
    const elapsed = (Date.now() - this.matchStartedAt) / 1000;
    return Math.max(0, this.matchDurationSec - elapsed);
  }

  private handleRoomMessage(msg: RoomToClientMessage): void {
    if (msg.type === 'welcome') {
      this.connected = true;
      this.roomCode = msg.roomCode;
      this.peerId = msg.peerId;
      this.hostId = msg.hostId;
      this.epoch = msg.epoch;
      this.levelId = msg.levelId;
      this.matchState = msg.matchState;
      this.matchStartedAt = msg.matchStartedAt;
      this.matchDurationSec = msg.matchDurationSec;
      this.players.clear();
      for (const p of msg.players) this.players.set(p.peerId, p);
      this.claimedItems.clear();
      for (const [k, v] of Object.entries(msg.claimedItems)) this.claimedItems.set(k, v);
      this.callbacks.onRoomUpdated(this.getMultiplayerState());

      // Late-join into an active match starts playing immediately!
      if (msg.matchState === 'playing') {
        const { slot, total } = this.getLocalSpawnSlot();
        this.callbacks.onMatchStarted({
          levelId: msg.levelId,
          spawnSlot: slot,
          spawnTotal: total,
          startedAt: msg.matchStartedAt ?? Date.now(),
          durationSec: msg.matchDurationSec,
          claimedItems: msg.claimedItems,
        });
      }
      return;
    }

    if (msg.type === 'peer_joined') {
      this.players.set(msg.player.peerId, msg.player);
      this.hostId = msg.hostId;
      this.epoch = msg.epoch;
      this.callbacks.onNotice(`${msg.player.nickname} joined room ${this.roomCode}`, 'pickup');
      this.callbacks.onRoomUpdated(this.getMultiplayerState());
      return;
    }

    if (msg.type === 'peer_left') {
      const leaving = this.players.get(msg.peerId);
      this.players.delete(msg.peerId);
      this.hostId = msg.hostId;
      this.epoch = msg.epoch;
      if (leaving) {
        this.callbacks.onNotice(`${leaving.nickname} left the room`, 'knockoff');
      }
      this.callbacks.onRoomUpdated(this.getMultiplayerState());
      return;
    }

    if (msg.type === 'host_changed') {
      this.hostId = msg.hostId;
      this.epoch = msg.epoch;
      const newHost = this.players.get(msg.hostId);
      const isMe = msg.hostId === this.peerId;
      const name = isMe ? 'You' : (newHost?.nickname ?? 'Another player');
      this.callbacks.onHostChanged(name, isMe);
      this.callbacks.onRoomUpdated(this.getMultiplayerState());
      return;
    }

    if (msg.type === 'level_changed') {
      this.levelId = msg.levelId;
      this.hostId = msg.hostId;
      this.epoch = msg.epoch;
      this.callbacks.onRoomUpdated(this.getMultiplayerState());
      return;
    }

    if (msg.type === 'match_started') {
      this.levelId = msg.levelId;
      this.matchState = 'playing';
      this.matchStartedAt = msg.startedAt;
      this.matchDurationSec = msg.durationSec;
      this.hostId = msg.hostId;
      this.epoch = msg.epoch;
      this.claimedItems.clear();
      this.players.clear();
      for (const p of msg.players) this.players.set(p.peerId, p);
      this.callbacks.onRoomUpdated(this.getMultiplayerState());
      const { slot, total } = this.getLocalSpawnSlot();
      this.callbacks.onMatchStarted({
        levelId: msg.levelId,
        spawnSlot: slot,
        spawnTotal: total,
        startedAt: msg.startedAt,
        durationSec: msg.durationSec,
        claimedItems: {},
      });
      return;
    }

    if (msg.type === 'peer_state') {
      const peer = this.players.get(msg.peerId);
      if (peer) {
        peer.pose = msg.pose;
        this.callbacks.onRoomUpdated(this.getMultiplayerState());
      }
      return;
    }

    if (msg.type === 'item_claimed') {
      this.claimedItems.set(msg.instanceId, msg.collectorId);
      if (msg.collectorId !== this.peerId) {
        this.callbacks.onRemoteItemClaimed(msg.instanceId, msg.collectorId);
      }
      return;
    }

    if (msg.type === 'item_rejected') {
      this.claimedItems.set(msg.instanceId, msg.ownerId);
      this.callbacks.onItemRejected(msg.instanceId);
      return;
    }

    if (msg.type === 'room_sync') {
      this.levelId = msg.levelId;
      this.matchState = msg.matchState;
      this.matchStartedAt = msg.matchStartedAt;
      this.matchDurationSec = msg.matchDurationSec;
      this.hostId = msg.hostId;
      this.epoch = msg.epoch;
      for (const p of msg.players) this.players.set(p.peerId, p);
      for (const [instId, ownerId] of Object.entries(msg.claimedItems)) {
        if (!this.claimedItems.has(instId)) {
          this.claimedItems.set(instId, ownerId);
          if (ownerId !== this.peerId) {
            this.callbacks.onRemoteItemClaimed(instId, ownerId);
          }
        }
      }
      this.callbacks.onRoomUpdated(this.getMultiplayerState());
      return;
    }

    if (msg.type === 'match_ended') {
      this.matchState = 'ended';
      this.hostId = msg.hostId;
      this.epoch = msg.epoch;
      this.callbacks.onMatchEnded(msg.standings);
      this.callbacks.onRoomUpdated(this.getMultiplayerState());
      return;
    }

    if (msg.type === 'error') {
      this.callbacks.onNotice(msg.message, 'knockoff');
    }
  }

  // ==========================================================================
  // Ghost Recording, Playback & Offline Vault
  // ==========================================================================
  beginRecording(levelId: string, timeLimitSec: number): void {
    this.recorder = new GhostRecorder(levelId, timeLimitSec);
    this.lastCompletedGhost = null;
  }

  tickGhost(snap: KatamariSnapshot, forceRecord = false): GhostVisualState | null {
    if (this.recorder && !snap.missionEnded) {
      this.recorder.record(
        {
          elapsedSec: snap.elapsedSec,
          x: snap.position.x,
          y: snap.position.y,
          z: snap.position.z,
          facingYaw: snap.facingYaw,
          diameterCm: snap.diameterCm,
          dashActive: snap.dashActive,
          flipActive: snap.flipActive,
          turboActive: snap.activePowerUps.some((p) => p.kind === 'turbo'),
          magnetActive: snap.activePowerUps.some((p) => p.kind === 'magnet'),
        },
        forceRecord,
      );
    }

    if (!this.activeGhostPlayer) {
      this.lastGhostPose = null;
      return null;
    }

    const sample = this.activeGhostPlayer.sample(snap.elapsedSec);
    this.lastGhostPose = sample;
    if (!sample.active) return null;
    return {
      active: true,
      nickname: sample.nickname,
      x: sample.x,
      y: sample.y,
      z: sample.z,
      qx: sample.qx,
      qy: sample.qy,
      qz: sample.qz,
      qw: sample.qw,
      diameterCm: sample.diameterCm,
      radiusM: sample.radiusM,
      dashActive: sample.dashActive,
    };
  }

  async finalizeRecording(
    summary: MissionResultSummary,
    lastSnap: KatamariSnapshot,
    nickname: string,
    characterId: string,
  ): Promise<KatamariGhostReplay | null> {
    if (!this.recorder) return null;
    this.recorder.record(
      {
        elapsedSec: Math.max(summary.elapsedSec, lastSnap.elapsedSec),
        x: lastSnap.position.x,
        y: lastSnap.position.y,
        z: lastSnap.position.z,
        facingYaw: lastSnap.facingYaw,
        diameterCm: summary.finalDiameterCm,
        dashActive: lastSnap.dashActive,
        flipActive: lastSnap.flipActive,
        turboActive: false,
        magnetActive: false,
      },
      true,
    );

    const replay = this.recorder.buildReplay({
      nickname: saveNickname(nickname),
      characterId,
      finalDiameterCm: summary.finalDiameterCm,
      points: summary.points,
      collectedCount: summary.collectedCount,
      easterEggsFoundCount: summary.easterEggsFound.length,
      elapsedSec: summary.elapsedSec,
      grade: summary.grade,
      source: 'local',
    });
    this.lastCompletedGhost = replay;
    await this.ghostStore.save(replay);
    await this.refreshOfflineCount();
    return replay;
  }

  getLastCompletedGhost(): KatamariGhostReplay | null {
    return this.lastCompletedGhost;
  }

  setActiveGhost(replay: KatamariGhostReplay | null): void {
    this.activeGhostPlayer = replay ? new GhostPlayer(replay) : null;
    this.lastGhostPose = null;
  }

  getActiveGhostReplay(): KatamariGhostReplay | null {
    return this.activeGhostPlayer?.replay ?? null;
  }

  getLastGhostPose(): GhostSamplePose | null {
    return this.lastGhostPose;
  }

  getGhostTelemetry(playerDiameterCm: number): {
    recordingFrames: number;
    activeGhostId: string | null;
    activeGhostNickname: string | null;
    ghostDiameterCm: number | null;
    deltaCm: number | null;
    offlineCount: number;
  } {
    const replay = this.activeGhostPlayer?.replay ?? null;
    const ghostDia = this.lastGhostPose?.diameterCm ?? null;
    return {
      recordingFrames: this.recorder?.getFrameCount() ?? 0,
      activeGhostId: replay?.id ?? null,
      activeGhostNickname: replay?.nickname ?? null,
      ghostDiameterCm: ghostDia !== null ? Math.round(ghostDia * 10) / 10 : null,
      deltaCm: ghostDia !== null ? Math.round((playerDiameterCm - ghostDia) * 10) / 10 : null,
      offlineCount: this.cachedOfflineCount,
    };
  }

  // ==========================================================================
  // Global Leaderboard & Ghost Download API
  // ==========================================================================
  async fetchGlobalScores(
    levelId: string,
    limit = 25,
  ): Promise<{ ok: true; scores: GlobalScoreEntry[] } | { ok: false; offline: boolean; error: string }> {
    try {
      const res = await fetch(
        `/api/scores?levelId=${encodeURIComponent(levelId)}&limit=${limit}`,
        { headers: { accept: 'application/json' } },
      );
      if (!res.ok) {
        return { ok: false, offline: false, error: `Leaderboard returned HTTP ${res.status}` };
      }
      const data = (await res.json()) as { ok: boolean; scores?: GlobalScoreEntry[]; error?: string };
      if (!data.ok || !Array.isArray(data.scores)) {
        return { ok: false, offline: false, error: data.error ?? 'Malformed leaderboard response' };
      }
      return { ok: true, scores: data.scores };
    } catch {
      return {
        ok: false,
        offline: true,
        error: 'Offline — showing saved local & downloaded ghosts below.',
      };
    }
  }

  async submitGlobalScore(
    input: ScoreSubmissionInput,
  ): Promise<
    | { ok: true; rank: number; score: GlobalScoreEntry }
    | { ok: false; status: number; error: string; reasons?: string[] }
  > {
    try {
      const res = await fetch('/api/scores', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as {
        ok: boolean;
        rank?: number;
        score?: GlobalScoreEntry;
        error?: string;
        reasons?: string[];
      };
      if (!res.ok || !data.ok || !data.score) {
        return {
          ok: false,
          status: res.status,
          error: data.error ?? `Submission failed (HTTP ${res.status})`,
          reasons: data.reasons,
        };
      }
      return { ok: true, rank: data.rank ?? 1, score: data.score };
    } catch {
      return {
        ok: false,
        status: 0,
        error: 'Offline — score saved locally as an offline ghost.',
      };
    }
  }

  async downloadAndCacheGhost(scoreId: string): Promise<KatamariGhostReplay> {
    // Serve from IndexedDB immediately if already downloaded (enables 100% offline racing!)
    const cached = await this.ghostStore.get(scoreId);
    if (cached) return cached;

    const res = await fetch(`/api/ghosts/${encodeURIComponent(scoreId)}`);
    if (!res.ok) {
      throw new Error(`Ghost download failed (HTTP ${res.status})`);
    }
    const replay = (await res.json()) as KatamariGhostReplay;
    const toStore: KatamariGhostReplay = { ...replay, id: scoreId, source: 'global' };
    await this.ghostStore.save(toStore);
    await this.refreshOfflineCount();
    return toStore;
  }
}
