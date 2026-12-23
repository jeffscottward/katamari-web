import type {
  ActiveTransportKind,
  ClientToRoomMessage,
  PlayerPose,
  RoomMatchState,
  RoomPlayerSummary,
  RoomToClientMessage,
  RoomTransportMode,
} from './protocol.js';
import {
  AuthoritativeRoomState,
  PROTOCOL_VERSION,
  compareAuthorityRank,
  defaultPose,
  normalizeRoomCode,
  sanitizeNickname,
} from './protocol.js';

export const DEFAULT_WEBTORRENT_TRACKERS: readonly string[] = [
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.webtorrent.dev',
  'wss://tracker.btorrent.xyz',
];

export const DEFAULT_ICE_SERVERS: readonly RTCIceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
];

export type TransportConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'falling_back'
  | 'disconnected'
  | 'error';

export interface TransportStats {
  mode: RoomTransportMode;
  activeTransport: ActiveTransportKind;
  status: TransportConnectionStatus;
  rttMs: number | null;
  fallbackReason: string | null;
  connectedPeerCount: number;
  joinDurationMs: number | null;
}

export interface RoomConnectOptions {
  roomCode: string;
  nickname: string;
  characterId: string;
  levelId: string;
  catalogHash?: string;
  wsBaseUrl: string; // e.g. wss://katamari.jeffscott.world or ws://127.0.0.1:4173
  p2pSignaling?: 'tracker' | 'worker';
  trackerUrls?: readonly string[];
  iceServers?: readonly RTCIceServer[];
  fallbackTimeoutMs?: number;
  simulateP2pFailure?: boolean;
  localClaimedIds?: string[];
  preferredPrimary?: 'edge-do' | 'webrtc-p2p';
}

export interface RoomTransportHandlers {
  onMessage: (msg: RoomToClientMessage) => void;
  onStatus?: (stats: TransportStats) => void;
}

export interface RoomTransport {
  connect(opts: RoomConnectOptions, handlers: RoomTransportHandlers): Promise<void>;
  send(msg: ClientToRoomMessage): void;
  disconnect(): void;
  getStats(): TransportStats;
}

function makePeerId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let rand = '';
  for (let i = 0; i < 12; i += 1) {
    rand += chars[Math.floor(Math.random() * chars.length)]!;
  }
  return `-KW0300-${rand}`;
}

async function computeInfoHashBinaryString(roomCode: string): Promise<string> {
  const data = new TextEncoder().encode(`katamari-web:v1:${roomCode}`);
  const digest = await crypto.subtle.digest('SHA-1', data);
  const bytes = new Uint8Array(digest);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[i]!);
  }
  return out;
}

function waitForIceGatherComplete(pc: RTCPeerConnection, maxWaitMs = 1200): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', onState);
      resolve();
    };
    const onState = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    const timer = setTimeout(finish, maxWaitMs);
    pc.addEventListener('icegatheringstatechange', onState);
  });
}

// ============================================================================
// TRANSPORT B: Cloudflare Durable Object Edge WebSocket
// ============================================================================
export class DurableObjectTransport implements RoomTransport {
  private ws: WebSocket | null = null;
  private handlers: RoomTransportHandlers | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private connectStartedAt = 0;
  private stats: TransportStats = {
    mode: 'edge-do',
    activeTransport: 'edge-do',
    status: 'idle',
    rttMs: null,
    fallbackReason: null,
    connectedPeerCount: 0,
    joinDurationMs: null,
  };

  async connect(opts: RoomConnectOptions, handlers: RoomTransportHandlers): Promise<void> {
    this.disconnect();
    this.handlers = handlers;
    const code = normalizeRoomCode(opts.roomCode);
    if (!code) throw new Error('Invalid room code.');
    const nick = sanitizeNickname(opts.nickname);
    if (!nick.ok) throw new Error(nick.reason);

    this.connectStartedAt = performance.now();
    this.updateStatus('connecting');

    const base = opts.wsBaseUrl.replace(/\/+$/, '');
    const url = `${base}/api/rooms/${encodeURIComponent(code)}/ws`;

    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(url);
      this.ws = ws;

      const openTimeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.updateStatus('error');
          try {
            ws.close();
          } catch {
            // ignore
          }
          reject(new Error('Timed out connecting to Edge room WebSocket.'));
        }
      }, 10_000);

      ws.addEventListener('open', () => {
        const joinMsg: ClientToRoomMessage = {
          type: 'join',
          protocolVersion: PROTOCOL_VERSION,
          catalogHash: opts.catalogHash,
          nickname: nick.value,
          characterId: opts.characterId,
          levelId: opts.levelId,
          localClaimedIds: opts.localClaimedIds,
        };
        ws.send(JSON.stringify(joinMsg));
        this.startPingLoop();
      });

      ws.addEventListener('message', (ev) => {
        if (typeof ev.data !== 'string') return;
        let msg: RoomToClientMessage;
        try {
          msg = JSON.parse(ev.data) as RoomToClientMessage;
        } catch {
          return;
        }

        if (msg.type === 'welcome') {
          this.stats.joinDurationMs = Math.round(performance.now() - this.connectStartedAt);
          this.stats.connectedPeerCount = Math.max(0, msg.players.length - 1);
          this.updateStatus('connected');
          if (!settled) {
            settled = true;
            clearTimeout(openTimeout);
            resolve();
          }
        } else if (msg.type === 'peer_joined') {
          this.stats.connectedPeerCount += 1;
          this.handlers?.onStatus?.({ ...this.stats });
        } else if (msg.type === 'peer_left') {
          this.stats.connectedPeerCount = Math.max(0, this.stats.connectedPeerCount - 1);
          this.handlers?.onStatus?.({ ...this.stats });
        } else if (msg.type === 'pong') {
          this.stats.rttMs = Math.max(1, Math.round(performance.now() - msg.clientTs));
          this.handlers?.onStatus?.({ ...this.stats });
        } else if (msg.type === 'error' && !settled) {
          settled = true;
          clearTimeout(openTimeout);
          this.updateStatus('error');
          reject(new Error(msg.message));
        }

        this.handlers?.onMessage(msg);
      });

      ws.addEventListener('error', () => {
        if (!settled) {
          settled = true;
          clearTimeout(openTimeout);
          this.updateStatus('error');
          reject(new Error('Edge room WebSocket connection error.'));
        }
      });

      ws.addEventListener('close', () => {
        this.stopPingLoop();
        if (this.stats.status !== 'disconnected') {
          this.updateStatus('disconnected');
        }
        if (!settled) {
          settled = true;
          clearTimeout(openTimeout);
          reject(new Error('Edge room WebSocket closed before welcome.'));
        }
      });
    });
  }

  send(msg: ClientToRoomMessage): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(msg));
    } catch {
      // ignore closed socket race
    }
  }

  disconnect(): void {
    this.stopPingLoop();
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'leave' } satisfies ClientToRoomMessage));
        }
        this.ws.close(1000, 'client_leave');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.updateStatus('disconnected');
  }

  getStats(): TransportStats {
    return { ...this.stats };
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.send({ type: 'ping', clientTs: performance.now() });
    this.pingTimer = setInterval(() => {
      this.send({ type: 'ping', clientTs: performance.now() });
    }, 3000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private updateStatus(status: TransportConnectionStatus): void {
    this.stats.status = status;
    this.handlers?.onStatus?.({ ...this.stats });
  }
}

// ============================================================================
// TRANSPORT A: WebRTC Browser-as-Server (Torrent Tracker or Worker Signaling)
// ============================================================================

type P2pWireEnvelope =
  | {
      kind: 'hello';
      peerId: string;
      nickname: string;
      characterId: string;
      epoch: number;
      hostId: string;
      matchState: RoomMatchState;
      localClaimedIds: string[];
    }
  | { kind: 'client'; fromPeerId: string; payload: ClientToRoomMessage }
  | { kind: 'room'; fromPeerId: string; payload: RoomToClientMessage }
  | { kind: 'heartbeat'; fromPeerId: string; epoch: number; hostId: string; ts: number }
  | { kind: 'claim_digest'; fromPeerId: string; localClaimedIds: string[] };

const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function sanitizeRemotePlayer(raw: unknown): RoomPlayerSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<RoomPlayerSummary>;
  if (typeof p.peerId !== 'string' || p.peerId.length === 0 || p.peerId.length > 64) return null;
  const nick = sanitizeNickname(String(p.nickname ?? 'Roller'));
  const colorHex =
    typeof p.colorHex === 'string' && SAFE_HEX_COLOR_RE.test(p.colorHex) ? p.colorHex : '#22c55e';
  const spawnSlot =
    typeof p.spawnSlot === 'number' && Number.isFinite(p.spawnSlot)
      ? Math.max(0, Math.min(7, Math.floor(p.spawnSlot)))
      : 0;
  const colorIndex =
    typeof p.colorIndex === 'number' && Number.isFinite(p.colorIndex)
      ? Math.max(0, Math.min(7, Math.floor(p.colorIndex)))
      : spawnSlot;
  const joinedAt =
    typeof p.joinedAt === 'number' && Number.isFinite(p.joinedAt) ? p.joinedAt : Date.now();
  const basePose = defaultPose(12);
  const rp = (p.pose && typeof p.pose === 'object' ? p.pose : {}) as Partial<PlayerPose>;
  const num = (v: unknown, fb: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
  return {
    peerId: p.peerId,
    nickname: nick.ok ? nick.value : 'Roller',
    characterId: typeof p.characterId === 'string' ? p.characterId.slice(0, 64) : 'starter:cosmic-roller',
    colorIndex,
    colorHex,
    spawnSlot,
    joinedAt,
    pose: {
      x: num(rp.x, basePose.x),
      y: num(rp.y, basePose.y),
      z: num(rp.z, basePose.z),
      qx: num(rp.qx, basePose.qx),
      qy: num(rp.qy, basePose.qy),
      qz: num(rp.qz, basePose.qz),
      qw: num(rp.qw, basePose.qw),
      facingYaw: num(rp.facingYaw, basePose.facingYaw),
      diameterCm: Math.max(1, num(rp.diameterCm, basePose.diameterCm)),
      compositeRadiusM: Math.max(0.04, num(rp.compositeRadiusM, basePose.compositeRadiusM)),
      points: Math.max(0, Math.round(num(rp.points, 0))),
      collectedCount: Math.max(0, Math.round(num(rp.collectedCount, 0))),
      dashActive: Boolean(rp.dashActive),
    },
  };
}

interface WorkerSignalMessage {
  type: 'peers' | 'peer_joined' | 'peer_left' | 'offer' | 'answer' | 'ice' | 'escalate_to_edge';
  peerId?: string;
  peers?: string[];
  from?: string;
  to?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  reason?: string;
  claimedItems?: Record<string, string>;
}

interface PendingTrackerOffer {
  offerId: string;
  pc: RTCPeerConnection;
  dc: RTCDataChannel;
  createdAt: number;
}

interface ActivePeerLink {
  remotePeerId: string;
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  open: boolean;
  lastSeenMs: number;
}

export class WebRtcTorrentTransport implements RoomTransport {
  private opts: RoomConnectOptions | null = null;
  private handlers: RoomTransportHandlers | null = null;
  private localPeerId = makePeerId();
  private roomState = new AuthoritativeRoomState('ROOM');
  private readonly peers = new Map<string, ActivePeerLink>();
  private readonly pendingOffers = new Map<string, PendingTrackerOffer>();
  private readonly trackerSockets: WebSocket[] = [];
  private signalWs: WebSocket | null = null;
  private readonly localClaimedIds = new Set<string>();
  private lastHostSeenMs = 0;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private trackerAnnounceTimer: ReturnType<typeof setInterval> | null = null;
  private iceFailureCallback: ((reason: string) => void) | null = null;
  private peerDiscoveredAtMs: number | null = null;
  private iceFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private infoHashBinary = '';
  private disposed = false;
  private stats: TransportStats = {
    mode: 'webrtc-p2p',
    activeTransport: 'webrtc-p2p-worker',
    status: 'idle',
    rttMs: null,
    fallbackReason: null,
    connectedPeerCount: 0,
    joinDurationMs: null,
  };

  setOnFallbackNeeded(cb: ((reason: string) => void) | null): void {
    this.iceFailureCallback = cb;
  }

  getLocalClaimedRecord(): Record<string, string> {
    const out = this.roomState.getClaimedRecord();
    for (const id of this.localClaimedIds) {
      if (!out[id]) out[id] = this.localPeerId;
    }
    return out;
  }

  async connect(opts: RoomConnectOptions, handlers: RoomTransportHandlers): Promise<void> {
    this.disconnect();
    this.disposed = false;
    this.opts = opts;
    this.handlers = handlers;
    this.localPeerId = makePeerId();

    const code = normalizeRoomCode(opts.roomCode);
    if (!code) throw new Error('Invalid room code.');
    const nick = sanitizeNickname(opts.nickname);
    if (!nick.ok) throw new Error(nick.reason);

    const signalingMode = opts.p2pSignaling ?? 'worker';
    this.stats = {
      mode: 'webrtc-p2p',
      activeTransport: signalingMode === 'tracker' ? 'webrtc-p2p-tracker' : 'webrtc-p2p-worker',
      status: 'connecting',
      rttMs: null,
      fallbackReason: null,
      connectedPeerCount: 0,
      joinDurationMs: null,
    };
    this.handlers.onStatus?.({ ...this.stats });

    const connectStart = performance.now();
    this.roomState = new AuthoritativeRoomState(code, opts.levelId, 180);
    this.roomState.addPlayer({
      peerId: this.localPeerId,
      nickname: nick.value,
      characterId: opts.characterId,
    });
    this.roomState.ensureValidHost(true);
    this.lastHostSeenMs = performance.now();

    if (opts.localClaimedIds) {
      for (const id of opts.localClaimedIds) {
        this.localClaimedIds.add(id);
        this.roomState.claimItem(this.localPeerId, id);
      }
    }

    if (opts.simulateP2pFailure || typeof RTCPeerConnection === 'undefined') {
      this.stats.status = 'error';
      this.handlers.onStatus?.({ ...this.stats });
      throw new Error(opts.simulateP2pFailure ? 'Simulated WebRTC ICE/NAT failure' : 'WebRTC unavailable');
    }

    if (signalingMode === 'tracker') {
      this.infoHashBinary = await computeInfoHashBinaryString(code);
      await this.connectWebTorrentTrackers(opts.trackerUrls ?? DEFAULT_WEBTORRENT_TRACKERS);
    } else {
      await this.connectWorkerSignal(opts.wsBaseUrl, code);
    }

    this.stats.joinDurationMs = Math.round(performance.now() - connectStart);
    this.stats.status = 'connected';
    this.handlers.onStatus?.({ ...this.stats });

    // Emit initial welcome so UI enters the room immediately (Browser becomes Host if alone)
    this.handlers.onMessage({
      type: 'welcome',
      protocolVersion: PROTOCOL_VERSION,
      roomCode: code,
      peerId: this.localPeerId,
      hostId: this.roomState.hostId,
      epoch: this.roomState.epoch,
      levelId: this.roomState.levelId,
      matchState: this.roomState.matchState,
      matchStartedAt: this.roomState.matchStartedAt,
      matchDurationSec: this.roomState.matchDurationSec,
      players: this.roomState.getPlayersList(),
      claimedItems: this.roomState.getClaimedRecord(),
      activeTransport: this.stats.activeTransport,
    });

    this.startHeartbeatLoop();
  }

  send(msg: ClientToRoomMessage): void {
    if (this.disposed) return;

    if (msg.type === 'claim_item') {
      this.localClaimedIds.add(msg.instanceId);
    }

    if (msg.type === 'escalate_to_edge') {
      if (this.signalWs && this.signalWs.readyState === WebSocket.OPEN) {
        this.signalWs.send(
          JSON.stringify({
            type: 'escalate_to_edge',
            reason: msg.reason,
            claimedItems: msg.claimedItems ?? this.getLocalClaimedRecord(),
          }),
        );
      }
      this.broadcastP2p({
        kind: 'room',
        fromPeerId: this.localPeerId,
        payload: {
          type: 'escalate_to_edge',
          reason: msg.reason,
          fromPeerId: this.localPeerId,
          claimedItems: msg.claimedItems ?? this.getLocalClaimedRecord(),
        },
      });
      return;
    }

    if (msg.type === 'state') {
      this.roomState.updatePose(this.localPeerId, msg.pose);
      this.broadcastP2p({
        kind: 'room',
        fromPeerId: this.localPeerId,
        payload: { type: 'peer_state', peerId: this.localPeerId, pose: msg.pose },
      });
      return;
    }

    if (msg.type === 'ping') {
      if (this.isHost()) {
        this.handlers?.onMessage({ type: 'pong', clientTs: msg.clientTs, serverTs: Date.now() });
      } else {
        this.sendToPeer(this.roomState.hostId, {
          kind: 'client',
          fromPeerId: this.localPeerId,
          payload: msg,
        });
      }
      return;
    }

    // Authoritative commands execute on the Browser Host
    if (this.isHost()) {
      this.handleHostCommand(this.localPeerId, msg);
    } else {
      this.sendToPeer(this.roomState.hostId, {
        kind: 'client',
        fromPeerId: this.localPeerId,
        payload: msg,
      });
    }
  }

  disconnect(opts?: { silent?: boolean }): void {
    this.disposed = true;
    this.peerDiscoveredAtMs = null;
    this.localClaimedIds.clear();
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.trackerAnnounceTimer !== null) {
      clearInterval(this.trackerAnnounceTimer);
      this.trackerAnnounceTimer = null;
    }
    if (this.iceFallbackTimer !== null) {
      clearTimeout(this.iceFallbackTimer);
      this.iceFallbackTimer = null;
    }

    // Notify peers politely before closing channels so host migration fires in <50ms!
    for (const link of this.peers.values()) {
      if (!opts?.silent && link.dc && link.dc.readyState === 'open') {
        try {
          link.dc.send(
            JSON.stringify({
              kind: 'client',
              fromPeerId: this.localPeerId,
              payload: { type: 'leave' },
            } satisfies P2pWireEnvelope),
          );
        } catch {
          // ignore
        }
      }
      try {
        link.dc?.close();
        link.pc.close();
      } catch {
        // ignore
      }
    }
    this.peers.clear();

    for (const p of this.pendingOffers.values()) {
      try {
        p.dc.close();
        p.pc.close();
      } catch {
        // ignore
      }
    }
    this.pendingOffers.clear();

    for (const ws of this.trackerSockets) {
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
    this.trackerSockets.length = 0;

    if (this.signalWs) {
      try {
        this.signalWs.close();
      } catch {
        // ignore
      }
      this.signalWs = null;
    }

    this.stats.status = 'disconnected';
    this.stats.connectedPeerCount = 0;
    this.handlers?.onStatus?.({ ...this.stats });
  }

  getStats(): TransportStats {
    return { ...this.stats };
  }

  private isHost(): boolean {
    return this.roomState.hostId === this.localPeerId;
  }

  // --------------------------------------------------------------------------
  // Signaling Mode 1: Same-Origin Worker Signaling Relay (/api/signal/:code)
  // --------------------------------------------------------------------------
  private connectWorkerSignal(wsBaseUrl: string, roomCode: string): Promise<void> {
    const base = wsBaseUrl.replace(/\/+$/, '');
    const url = `${base}/api/signal/${encodeURIComponent(roomCode)}?peerId=${encodeURIComponent(this.localPeerId)}`;
    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(url);
      this.signalWs = ws;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            ws.close();
          } catch {
            // ignore
          }
          reject(new Error('Worker P2P signaling WebSocket timed out.'));
        }
      }, 6000);

      ws.addEventListener('open', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve();
        }
      });

      ws.addEventListener('message', (ev) => {
        if (typeof ev.data !== 'string' || this.disposed) return;
        let msg: WorkerSignalMessage;
        try {
          msg = JSON.parse(ev.data) as WorkerSignalMessage;
        } catch {
          return;
        }
        void this.handleWorkerSignalMessage(msg);
      });

      ws.addEventListener('error', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error('Worker P2P signaling WebSocket error.'));
        }
      });
    });
  }

  private async handleWorkerSignalMessage(msg: WorkerSignalMessage): Promise<void> {
    if (msg.type === 'escalate_to_edge') {
      this.handlers?.onMessage({
        type: 'escalate_to_edge',
        reason: msg.reason ?? 'peer-ice-fallback',
        fromPeerId: msg.from ?? 'peer',
        claimedItems: msg.claimedItems ?? {},
      });
      this.iceFailureCallback?.(msg.reason ?? 'peer-ice-fallback');
      return;
    }

    if (msg.type === 'peers' && Array.isArray(msg.peers)) {
      for (const remoteId of msg.peers) {
        if (remoteId && remoteId !== this.localPeerId) {
          this.notePeerDiscovered();
          // Lexical glare rule: lower peerId creates the offer
          if (this.localPeerId < remoteId) {
            await this.initiateWorkerOffer(remoteId);
          }
        }
      }
      return;
    }

    if (msg.type === 'peer_joined' && msg.peerId && msg.peerId !== this.localPeerId) {
      this.notePeerDiscovered();
      if (this.localPeerId < msg.peerId) {
        await this.initiateWorkerOffer(msg.peerId);
      }
      return;
    }

    if (msg.type === 'peer_left' && msg.peerId) {
      this.handlePeerDisconnected(msg.peerId);
      return;
    }

    if (msg.type === 'offer' && msg.from && msg.sdp) {
      this.notePeerDiscovered();
      const link = this.createPeerConnection(msg.from, false);
      try {
        await link.pc.setRemoteDescription(msg.sdp);
        const answer = await link.pc.createAnswer();
        await link.pc.setLocalDescription(answer);
        await waitForIceGatherComplete(link.pc, 1200);
        this.sendSignal({
          type: 'answer',
          to: msg.from,
          sdp: link.pc.localDescription ?? answer,
        });
      } catch {
        this.handlePeerDisconnected(msg.from);
      }
      return;
    }

    if (msg.type === 'answer' && msg.from && msg.sdp) {
      const link = this.peers.get(msg.from);
      if (link && link.pc.signalingState === 'have-local-offer') {
        try {
          await link.pc.setRemoteDescription(msg.sdp);
        } catch {
          this.handlePeerDisconnected(msg.from);
        }
      }
      return;
    }

    if (msg.type === 'ice' && msg.from && msg.candidate) {
      const link = this.peers.get(msg.from);
      if (link) {
        try {
          await link.pc.addIceCandidate(msg.candidate);
        } catch {
          // ignore late ICE candidate
        }
      }
    }
  }

  private async initiateWorkerOffer(remotePeerId: string): Promise<void> {
    if (this.peers.has(remotePeerId)) return;
    const link = this.createPeerConnection(remotePeerId, true);
    try {
      const offer = await link.pc.createOffer();
      await link.pc.setLocalDescription(offer);
      await waitForIceGatherComplete(link.pc, 1200);
      this.sendSignal({
        type: 'offer',
        to: remotePeerId,
        sdp: link.pc.localDescription ?? offer,
      });
    } catch {
      this.handlePeerDisconnected(remotePeerId);
    }
  }

  private sendSignal(payload: Record<string, unknown>): void {
    if (!this.signalWs || this.signalWs.readyState !== WebSocket.OPEN) return;
    try {
      this.signalWs.send(JSON.stringify(payload));
    } catch {
      // ignore
    }
  }

  // --------------------------------------------------------------------------
  // Signaling Mode 2: Pure Public WebTorrent Tracker WebSocket Signaling
  // --------------------------------------------------------------------------
  private async connectWebTorrentTrackers(trackerUrls: readonly string[]): Promise<void> {
    let connectedCount = 0;
    const attempts = trackerUrls.map(
      (url) =>
        new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve();
          };
          let ws: WebSocket;
          try {
            ws = new WebSocket(url);
          } catch {
            finish();
            return;
          }
          const timer = setTimeout(() => {
            try {
              ws.close();
            } catch {
              // ignore
            }
            finish();
          }, 3500);

          ws.addEventListener('open', () => {
            connectedCount += 1;
            this.trackerSockets.push(ws);
            void this.announceToTracker(ws);
            finish();
          });
          ws.addEventListener('message', (ev) => {
            if (typeof ev.data !== 'string' || this.disposed) return;
            void this.handleTrackerMessage(ws, ev.data);
          });
          ws.addEventListener('error', () => finish());
          ws.addEventListener('close', () => finish());
        }),
    );

    await Promise.all(attempts);
    if (connectedCount === 0) {
      throw new Error('All public WebTorrent trackers were unreachable.');
    }

    this.trackerAnnounceTimer = setInterval(() => {
      for (const ws of this.trackerSockets) {
        if (ws.readyState === WebSocket.OPEN) {
          void this.announceToTracker(ws);
        }
      }
    }, 15_000);
  }

  private async announceToTracker(ws: WebSocket): Promise<void> {
    if (this.disposed || ws.readyState !== WebSocket.OPEN) return;
    // Evict stale unanswered offers (> 45s) so late joiners always receive fresh offers and PCs never leak
    const nowMs = Date.now();
    for (const [offerId, pending] of this.pendingOffers.entries()) {
      if (nowMs - pending.createdAt > 45_000) {
        try {
          pending.dc.close();
          pending.pc.close();
        } catch {
          // ignore
        }
        this.pendingOffers.delete(offerId);
      }
    }

    const offers: Array<{ offer_id: string; offer: RTCSessionDescriptionInit }> = [];

    // Prepare 3 fresh pre-gathered WebRTC offers for incoming peers
    for (let i = 0; i < 3; i += 1) {
      if (this.pendingOffers.size >= 6) break;
      const offerId = `${this.localPeerId.slice(-6)}_${Date.now().toString(36)}_${i}`;
      const pc = new RTCPeerConnection({ iceServers: [...(this.opts?.iceServers ?? DEFAULT_ICE_SERVERS)] });
      const dc = pc.createDataChannel('katamari', { ordered: true });
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await waitForIceGatherComplete(pc, 1200);
        if (pc.localDescription) {
          this.pendingOffers.set(offerId, { offerId, pc, dc, createdAt: Date.now() });
          offers.push({ offer_id: offerId, offer: pc.localDescription });
        } else {
          pc.close();
        }
      } catch {
        pc.close();
      }
    }

    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify({
        action: 'announce',
        info_hash: this.infoHashBinary,
        peer_id: this.localPeerId,
        numwant: 8,
        uploaded: 0,
        downloaded: 0,
        left: 1,
        offers,
      }),
    );
  }

  private async handleTrackerMessage(ws: WebSocket, raw: string): Promise<void> {
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    const remotePeerId = typeof data.peer_id === 'string' ? data.peer_id : null;
    if (!remotePeerId || remotePeerId === this.localPeerId) return;

    // Incoming offer from another browser on the tracker
    if (data.offer && typeof data.offer === 'object' && typeof data.offer_id === 'string') {
      if (this.peers.has(remotePeerId)) return;
      this.notePeerDiscovered();
      const link = this.createPeerConnection(remotePeerId, false);
      try {
        await link.pc.setRemoteDescription(data.offer as RTCSessionDescriptionInit);
        const answer = await link.pc.createAnswer();
        await link.pc.setLocalDescription(answer);
        await waitForIceGatherComplete(link.pc, 1200);
        if (ws.readyState === WebSocket.OPEN && link.pc.localDescription) {
          ws.send(
            JSON.stringify({
              action: 'announce',
              info_hash: this.infoHashBinary,
              peer_id: this.localPeerId,
              to_peer_id: remotePeerId,
              offer_id: data.offer_id,
              answer: link.pc.localDescription,
            }),
          );
        }
      } catch {
        this.handlePeerDisconnected(remotePeerId);
      }
      return;
    }

    // Incoming answer matching one of our pending offers
    if (data.answer && typeof data.answer === 'object' && typeof data.offer_id === 'string') {
      const pending = this.pendingOffers.get(data.offer_id);
      if (!pending) return;
      this.pendingOffers.delete(data.offer_id);
      if (this.peers.has(remotePeerId)) {
        pending.pc.close();
        return;
      }
      this.notePeerDiscovered();
      const link: ActivePeerLink = {
        remotePeerId,
        pc: pending.pc,
        dc: pending.dc,
        open: false,
        lastSeenMs: performance.now(),
      };
      this.peers.set(remotePeerId, link);
      this.bindPeerEvents(link);
      this.bindDataChannel(link, pending.dc);
      try {
        await pending.pc.setRemoteDescription(data.answer as RTCSessionDescriptionInit);
      } catch {
        this.handlePeerDisconnected(remotePeerId);
      }
    }
  }

  // --------------------------------------------------------------------------
  // Shared PeerConnection, DataChannel & Fenced Host Migration
  // --------------------------------------------------------------------------
  private createPeerConnection(remotePeerId: string, initiator: boolean): ActivePeerLink {
    const existing = this.peers.get(remotePeerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({
      iceServers: [...(this.opts?.iceServers ?? DEFAULT_ICE_SERVERS)],
    });
    const link: ActivePeerLink = {
      remotePeerId,
      pc,
      dc: null,
      open: false,
      lastSeenMs: performance.now(),
    };
    this.peers.set(remotePeerId, link);
    this.bindPeerEvents(link);

    if (initiator) {
      const dc = pc.createDataChannel('katamari', { ordered: true });
      link.dc = dc;
      this.bindDataChannel(link, dc);
    } else {
      pc.addEventListener('datachannel', (ev) => {
        link.dc = ev.channel;
        this.bindDataChannel(link, ev.channel);
      });
    }

    return link;
  }

  private bindPeerEvents(link: ActivePeerLink): void {
    link.pc.addEventListener('icecandidate', (ev) => {
      if (ev.candidate && this.signalWs && this.signalWs.readyState === WebSocket.OPEN) {
        this.sendSignal({
          type: 'ice',
          to: link.remotePeerId,
          candidate: ev.candidate.toJSON(),
        });
      }
    });

    link.pc.addEventListener('connectionstatechange', () => {
      const st = link.pc.connectionState;
      if (st === 'failed' || st === 'disconnected' || st === 'closed') {
        if (!link.open && st === 'failed') {
          this.iceFailureCallback?.('ice-failed');
        }
        this.handlePeerDisconnected(link.remotePeerId);
      }
    });
  }

  private bindDataChannel(link: ActivePeerLink, dc: RTCDataChannel): void {
    dc.addEventListener('open', () => {
      if (this.disposed) return;
      link.open = true;
      link.lastSeenMs = performance.now();
      this.clearIceFallbackTimer();
      this.updateConnectedCount();

      const nick = sanitizeNickname(this.opts?.nickname ?? 'Roller');
      const hello: P2pWireEnvelope = {
        kind: 'hello',
        peerId: this.localPeerId,
        nickname: nick.ok ? nick.value : 'Roller',
        characterId: this.opts?.characterId ?? 'starter:cosmic-roller',
        epoch: this.roomState.epoch,
        hostId: this.roomState.hostId,
        matchState: this.roomState.matchState,
        localClaimedIds: Array.from(this.localClaimedIds),
      };
      this.sendEnvelope(link, hello);
    });

    dc.addEventListener('message', (ev) => {
      if (typeof ev.data !== 'string' || this.disposed) return;
      link.lastSeenMs = performance.now();
      let env: P2pWireEnvelope;
      try {
        env = JSON.parse(ev.data) as P2pWireEnvelope;
      } catch {
        return;
      }
      this.handleP2pEnvelope(link, env);
    });

    dc.addEventListener('close', () => {
      this.handlePeerDisconnected(link.remotePeerId);
    });
  }

  private handleP2pEnvelope(link: ActivePeerLink, env: P2pWireEnvelope): void {
    if (env.kind === 'hello') {
      const nickCheck = sanitizeNickname(String(env.nickname ?? 'Roller'));
      const addRes = this.roomState.addPlayer({
        peerId: env.peerId,
        nickname: nickCheck.ok ? nickCheck.value : 'Roller',
        characterId: typeof env.characterId === 'string' ? env.characterId.slice(0, 64) : 'starter:cosmic-roller',
      });
      // Reconcile claimed items deterministically
      if (Array.isArray(env.localClaimedIds) && env.localClaimedIds.length > 0) {
        const rec: Record<string, string> = {};
        for (const id of env.localClaimedIds) {
          if (typeof id === 'string' && id.length <= 64) rec[id] = env.peerId;
        }
        this.roomState.mergeClaims(rec);
      }

      // Converge epoch without non-host drift; active 'playing' host is never preempted by a 'lobby' late joiner
      const remoteEpoch =
        typeof env.epoch === 'number' && Number.isFinite(env.epoch) ? Math.max(1, Math.floor(env.epoch)) : 1;
      const convergedEpoch = Math.max(this.roomState.epoch, remoteEpoch);
      const prevHost = this.roomState.hostId;
      const keepActivePlayingHost =
        this.roomState.matchState === 'playing' && env.matchState === 'lobby';
      const yieldToRemotePlayingHost =
        this.roomState.matchState === 'lobby' &&
        env.matchState === 'playing' &&
        typeof env.hostId === 'string' &&
        env.hostId.length > 0;

      if (yieldToRemotePlayingHost) {
        this.roomState.hostId = env.hostId;
        this.roomState.epoch = convergedEpoch;
      } else if (!keepActivePlayingHost) {
        this.roomState.hostId = '';
        this.roomState.ensureValidHost(true);
        this.roomState.epoch = convergedEpoch;
      } else {
        this.roomState.epoch = convergedEpoch;
      }

      if (prevHost !== this.roomState.hostId) {
        this.handlers?.onMessage({
          type: 'host_changed',
          hostId: this.roomState.hostId,
          epoch: this.roomState.epoch,
          reason: 'peer_mesh_reconcile',
        });
      }

      if (addRes.ok) {
        this.handlers?.onMessage({
          type: 'peer_joined',
          player: addRes.player,
          hostId: this.roomState.hostId,
          epoch: this.roomState.epoch,
        });
      }

      // Only the winning Browser Host bumps epoch once and sends authoritative room_sync
      if (this.isHost()) {
        if (prevHost !== this.roomState.hostId) {
          this.roomState.epoch += 1;
        }
        this.sendEnvelope(link, {
          kind: 'room',
          fromPeerId: this.localPeerId,
          payload: this.buildRoomSyncMessage(),
        });
      }
      return;
    }

    if (env.kind === 'heartbeat') {
      if (env.fromPeerId === this.roomState.hostId) {
        this.lastHostSeenMs = performance.now();
      }
      return;
    }

    if (env.kind === 'claim_digest') {
      const rec: Record<string, string> = {};
      for (const id of env.localClaimedIds) rec[id] = env.fromPeerId;
      this.roomState.mergeClaims(rec);
      if (this.isHost()) {
        this.broadcastP2p({
          kind: 'room',
          fromPeerId: this.localPeerId,
          payload: this.buildRoomSyncMessage(),
        });
      }
      return;
    }

    if (env.kind === 'client') {
      if (env.payload.type === 'leave') {
        this.handlePeerDisconnected(env.fromPeerId);
        return;
      }
      if (env.payload.type === 'ping') {
        this.sendEnvelope(link, {
          kind: 'room',
          fromPeerId: this.localPeerId,
          payload: { type: 'pong', clientTs: env.payload.clientTs, serverTs: Date.now() },
        });
        return;
      }
      if (this.isHost()) {
        this.handleHostCommand(env.fromPeerId, env.payload);
      }
      return;
    }

    if (env.kind === 'room') {
      const payload = env.payload;
      if (payload.type === 'pong') {
        this.stats.rttMs = Math.max(1, Math.round(performance.now() - payload.clientTs));
        this.handlers?.onStatus?.({ ...this.stats });
        this.handlers?.onMessage(payload);
        return;
      }
      if (payload.type === 'peer_state') {
        this.roomState.updatePose(payload.peerId, payload.pose);
        this.handlers?.onMessage(payload);
        return;
      }
      if (payload.type === 'escalate_to_edge') {
        this.roomState.mergeClaims(payload.claimedItems);
        this.handlers?.onMessage(payload);
        this.iceFailureCallback?.(payload.reason);
        return;
      }

      // Fencing check on authoritative room events
      if ('epoch' in payload && 'hostId' in payload) {
        const cmp = compareAuthorityRank(
          payload.epoch,
          payload.hostId,
          this.roomState.epoch,
          this.roomState.hostId,
        );
        if (cmp < 0) return; // Ignore stale authority message
        this.roomState.epoch = payload.epoch;
        this.roomState.hostId = payload.hostId;
        this.lastHostSeenMs = performance.now();
      }

      let sanitizedPayload: RoomToClientMessage = payload;
      if (payload.type === 'room_sync') {
        const safePlayers = Array.isArray(payload.players)
          ? payload.players.map(sanitizeRemotePlayer).filter((p): p is RoomPlayerSummary => p !== null)
          : [];
        this.roomState.levelId = String(payload.levelId);
        this.roomState.matchState = payload.matchState;
        this.roomState.matchStartedAt =
          typeof payload.matchStartedAt === 'number' && Number.isFinite(payload.matchStartedAt)
            ? payload.matchStartedAt
            : null;
        this.roomState.matchDurationSec =
          typeof payload.matchDurationSec === 'number' && Number.isFinite(payload.matchDurationSec)
            ? payload.matchDurationSec
            : 180;
        if (payload.claimedItems && typeof payload.claimedItems === 'object') {
          this.roomState.mergeClaims(payload.claimedItems);
        }
        for (const p of safePlayers) {
          this.roomState.players.set(p.peerId, p);
        }
        sanitizedPayload = { ...payload, players: safePlayers };
      } else if (payload.type === 'match_started') {
        const safePlayers = Array.isArray(payload.players)
          ? payload.players.map(sanitizeRemotePlayer).filter((p): p is RoomPlayerSummary => p !== null)
          : [];
        this.roomState.levelId = String(payload.levelId);
        this.roomState.matchState = 'playing';
        this.roomState.matchStartedAt =
          typeof payload.startedAt === 'number' && Number.isFinite(payload.startedAt)
            ? payload.startedAt
            : Date.now();
        this.roomState.matchDurationSec =
          typeof payload.durationSec === 'number' && Number.isFinite(payload.durationSec)
            ? payload.durationSec
            : 180;
        this.roomState.claimedItems.clear();
        this.localClaimedIds.clear();
        for (const p of safePlayers) {
          this.roomState.players.set(p.peerId, p);
        }
        sanitizedPayload = { ...payload, players: safePlayers };
      } else if (payload.type === 'item_claimed') {
        this.roomState.claimedItems.set(String(payload.instanceId), String(payload.collectorId));
      } else if (payload.type === 'match_ended') {
        this.roomState.matchState = 'ended';
        const safeStandings = Array.isArray(payload.standings)
          ? payload.standings.map((s, idx) => {
              const nick = sanitizeNickname(String(s.nickname ?? 'Roller'));
              const colorHex =
                typeof s.colorHex === 'string' && SAFE_HEX_COLOR_RE.test(s.colorHex)
                  ? s.colorHex
                  : '#22c55e';
              return {
                rank: typeof s.rank === 'number' && Number.isFinite(s.rank) ? Math.floor(s.rank) : idx + 1,
                peerId: typeof s.peerId === 'string' ? s.peerId.slice(0, 64) : `p_${idx}`,
                nickname: nick.ok ? nick.value : 'Roller',
                characterId:
                  typeof s.characterId === 'string' ? s.characterId.slice(0, 64) : 'starter:cosmic-roller',
                colorHex,
                diameterCm:
                  typeof s.diameterCm === 'number' && Number.isFinite(s.diameterCm) ? s.diameterCm : 12,
                points: typeof s.points === 'number' && Number.isFinite(s.points) ? Math.round(s.points) : 0,
                collectedCount:
                  typeof s.collectedCount === 'number' && Number.isFinite(s.collectedCount)
                    ? Math.round(s.collectedCount)
                    : 0,
              };
            })
          : [];
        sanitizedPayload = { ...payload, standings: safeStandings };
      } else if (payload.type === 'level_changed') {
        this.roomState.levelId = String(payload.levelId);
      }

      this.handlers?.onMessage(sanitizedPayload);
    }
  }

  private handleHostCommand(fromPeerId: string, msg: ClientToRoomMessage): void {
    if (msg.type === 'set_level' && fromPeerId === this.roomState.hostId) {
      this.roomState.levelId = msg.levelId;
      this.roomState.epoch += 1;
      const out: RoomToClientMessage = {
        type: 'level_changed',
        levelId: msg.levelId,
        hostId: this.roomState.hostId,
        epoch: this.roomState.epoch,
      };
      this.emitAndBroadcast(out);
      return;
    }

    if ((msg.type === 'start_match' || msg.type === 'rematch') && fromPeerId === this.roomState.hostId) {
      const levelId = msg.levelId ?? this.roomState.levelId;
      const parsedDur = Number(msg.durationSec);
      const durationSec =
        msg.durationSec !== undefined && Number.isFinite(parsedDur)
          ? parsedDur
          : this.roomState.matchDurationSec;
      this.localClaimedIds.clear();
      this.roomState.startMatch(levelId, durationSec, Date.now());
      const out: RoomToClientMessage = {
        type: 'match_started',
        levelId: this.roomState.levelId,
        startedAt: this.roomState.matchStartedAt ?? Date.now(),
        durationSec: this.roomState.matchDurationSec,
        hostId: this.roomState.hostId,
        epoch: this.roomState.epoch,
        players: this.roomState.getPlayersList(),
      };
      this.emitAndBroadcast(out);
      return;
    }

    if (msg.type === 'claim_item') {
      const res = this.roomState.claimItem(fromPeerId, msg.instanceId);
      if (res.accepted) {
        const out: RoomToClientMessage = {
          type: 'item_claimed',
          instanceId: msg.instanceId,
          collectorId: fromPeerId,
          isPowerUp: msg.isPowerUp,
          epoch: this.roomState.epoch,
          hostId: this.roomState.hostId,
        };
        this.emitAndBroadcast(out);
      } else {
        const rej: RoomToClientMessage = {
          type: 'item_rejected',
          instanceId: msg.instanceId,
          ownerId: res.ownerId,
          epoch: this.roomState.epoch,
          hostId: this.roomState.hostId,
        };
        if (fromPeerId === this.localPeerId) {
          this.handlers?.onMessage(rej);
        } else {
          this.sendToPeer(fromPeerId, { kind: 'room', fromPeerId: this.localPeerId, payload: rej });
        }
      }
      return;
    }

    if (msg.type === 'finish_match') {
      const clockExpired =
        this.roomState.matchStartedAt !== null &&
        Date.now() >= this.roomState.matchStartedAt + (this.roomState.matchDurationSec - 2) * 1000;
      if (
        this.roomState.matchState === 'playing' &&
        (fromPeerId === this.roomState.hostId || clockExpired)
      ) {
        const standings = this.roomState.endMatch();
        const out: RoomToClientMessage = {
          type: 'match_ended',
          standings,
          hostId: this.roomState.hostId,
          epoch: this.roomState.epoch,
        };
        this.emitAndBroadcast(out);
      }
    }
  }

  private handlePeerDisconnected(remotePeerId: string): void {
    const link = this.peers.get(remotePeerId);
    if (link) {
      this.peers.delete(remotePeerId);
      try {
        link.dc?.close();
        link.pc.close();
      } catch {
        // ignore
      }
    }
    this.updateConnectedCount();

    const wasHost = this.roomState.hostId === remotePeerId;
    const rem = this.roomState.removePlayer(remotePeerId);
    if (!rem.removed) return;

    // Enforce deterministic lexical host election on P2P disconnect
    if (wasHost) {
      this.roomState.hostId = '';
      this.roomState.ensureValidHost(true);
      this.roomState.epoch += 1;
      this.lastHostSeenMs = performance.now();
    }

    this.handlers?.onMessage({
      type: 'peer_left',
      peerId: remotePeerId,
      hostId: this.roomState.hostId,
      epoch: this.roomState.epoch,
    });

    if (wasHost && this.roomState.hostId) {
      this.handlers?.onMessage({
        type: 'host_changed',
        hostId: this.roomState.hostId,
        epoch: this.roomState.epoch,
        reason: 'previous_host_left',
      });
      if (this.isHost()) {
        // New Browser Host broadcasts authoritative room_sync immediately
        this.broadcastP2p({
          kind: 'room',
          fromPeerId: this.localPeerId,
          payload: this.buildRoomSyncMessage(),
        });
      } else {
        // Non-hosts send their local claimed digest to the newly elected host
        this.sendToPeer(this.roomState.hostId, {
          kind: 'claim_digest',
          fromPeerId: this.localPeerId,
          localClaimedIds: Array.from(this.localClaimedIds),
        });
      }
    }
  }

  private buildRoomSyncMessage(): RoomToClientMessage {
    return {
      type: 'room_sync',
      levelId: this.roomState.levelId,
      matchState: this.roomState.matchState,
      matchStartedAt: this.roomState.matchStartedAt,
      matchDurationSec: this.roomState.matchDurationSec,
      hostId: this.roomState.hostId,
      epoch: this.roomState.epoch,
      claimedItems: this.roomState.getClaimedRecord(),
      players: this.roomState.getPlayersList(),
    };
  }

  private emitAndBroadcast(msg: RoomToClientMessage): void {
    this.handlers?.onMessage(msg);
    this.broadcastP2p({ kind: 'room', fromPeerId: this.localPeerId, payload: msg });
  }

  private broadcastP2p(env: P2pWireEnvelope): void {
    const raw = JSON.stringify(env);
    for (const link of this.peers.values()) {
      if (link.dc && link.dc.readyState === 'open') {
        try {
          link.dc.send(raw);
        } catch {
          // ignore
        }
      }
    }
  }

  private sendToPeer(peerId: string, env: P2pWireEnvelope): void {
    const link = this.peers.get(peerId);
    if (!link) return;
    this.sendEnvelope(link, env);
  }

  private sendEnvelope(link: ActivePeerLink, env: P2pWireEnvelope): void {
    if (!link.dc || link.dc.readyState !== 'open') return;
    try {
      link.dc.send(JSON.stringify(env));
    } catch {
      // ignore
    }
  }

  private notePeerDiscovered(): void {
    if (this.peerDiscoveredAtMs !== null) return;
    this.peerDiscoveredAtMs = performance.now();
    const timeoutMs = this.opts?.fallbackTimeoutMs ?? 4500;
    this.iceFallbackTimer = setTimeout(() => {
      if (this.disposed) return;
      const openCount = this.countOpenPeers();
      if (openCount === 0) {
        this.iceFailureCallback?.('p2p-ice-timeout');
      }
    }, timeoutMs);
  }

  private clearIceFallbackTimer(): void {
    if (this.iceFallbackTimer !== null) {
      clearTimeout(this.iceFallbackTimer);
      this.iceFallbackTimer = null;
    }
  }

  private countOpenPeers(): number {
    let n = 0;
    for (const link of this.peers.values()) {
      if (link.open) n += 1;
    }
    return n;
  }

  private updateConnectedCount(): void {
    this.stats.connectedPeerCount = this.countOpenPeers();
    this.handlers?.onStatus?.({ ...this.stats });
  }

  private startHeartbeatLoop(): void {
    if (this.heartbeatTimer !== null) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      if (this.disposed) return;
      const now = performance.now();
      if (this.isHost()) {
        this.lastHostSeenMs = now;
        this.broadcastP2p({
          kind: 'heartbeat',
          fromPeerId: this.localPeerId,
          epoch: this.roomState.epoch,
          hostId: this.roomState.hostId,
          ts: Date.now(),
        });
      } else if (this.roomState.hostId) {
        this.send({ type: 'ping', clientTs: now });
        if (now - this.lastHostSeenMs > 4500) {
          this.handlePeerDisconnected(this.roomState.hostId);
        }
      }
    }, 1000);
  }
}

// ============================================================================
// HYBRID AUTO TRANSPORT (Coordinated Room-Wide Fallback, Zero Split-Brain)
// ============================================================================
export class HybridAutoTransport implements RoomTransport {
  private active: RoomTransport | null = null;
  private mode: RoomTransportMode;
  private opts: RoomConnectOptions | null = null;
  private handlers: RoomTransportHandlers | null = null;
  private fallbackReason: string | null = null;
  private escalating = false;
  private disposed = false;

  constructor(mode: RoomTransportMode = 'auto') {
    this.mode = mode;
  }

  async connect(opts: RoomConnectOptions, handlers: RoomTransportHandlers): Promise<void> {
    this.disconnect();
    this.disposed = false;
    this.opts = opts;
    this.handlers = handlers;
    this.fallbackReason = null;
    this.escalating = false;

    const useEdgeDirect =
      this.mode === 'edge-do' ||
      (this.mode === 'auto' && opts.preferredPrimary === 'edge-do');

    if (useEdgeDirect) {
      const edge = new DurableObjectTransport();
      this.active = edge;
      await edge.connect(opts, {
        onMessage: handlers.onMessage,
        onStatus: (st) =>
          handlers.onStatus?.({ ...st, mode: this.mode, fallbackReason: this.fallbackReason }),
      });
      return;
    }

    // Try WebRTC P2P Browser-as-Server first; fall back seamlessly to Cloudflare Edge DO on failure
    const p2p = new WebRtcTorrentTransport();
    this.active = p2p;
    const triggerBackgroundEscalation = (reason: string, claims: Record<string, string>) => {
      void this.escalateToEdge(reason, claims).catch(() => {
        this.escalating = false;
        this.handlers?.onStatus?.({
          mode: this.mode,
          activeTransport: 'edge-do',
          status: 'error',
          rttMs: null,
          fallbackReason: reason,
          connectedPeerCount: 0,
          joinDurationMs: null,
        });
      });
    };

    p2p.setOnFallbackNeeded((reason) => {
      triggerBackgroundEscalation(reason, p2p.getLocalClaimedRecord());
    });

    try {
      await p2p.connect(opts, {
        onMessage: (msg) => {
          if (msg.type === 'escalate_to_edge') {
            triggerBackgroundEscalation(msg.reason, {
              ...p2p.getLocalClaimedRecord(),
              ...msg.claimedItems,
            });
            return;
          }
          handlers.onMessage(msg);
        },
        onStatus: (st) =>
          handlers.onStatus?.({ ...st, mode: this.mode, fallbackReason: this.fallbackReason }),
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'p2p-connect-failed';
      await this.escalateToEdge(reason, p2p.getLocalClaimedRecord());
    }
  }

  private async escalateToEdge(
    reason: string,
    claimedItems: Record<string, string>,
  ): Promise<void> {
    if (this.escalating || this.disposed || !this.opts || !this.handlers) return;
    this.escalating = true;
    this.fallbackReason = reason;

    // Signal remaining P2P peers and allow 100ms for SCTP flush before tearing down without 'leave'
    if (this.active instanceof WebRtcTorrentTransport) {
      const prevP2p = this.active;
      prevP2p.setOnFallbackNeeded(null);
      prevP2p.send({
        type: 'escalate_to_edge',
        reason,
        claimedItems,
      });
      await new Promise((r) => setTimeout(r, 100));
      prevP2p.disconnect({ silent: true });
    }

    if (this.disposed || !this.opts || !this.handlers) {
      this.escalating = false;
      return;
    }

    this.handlers.onStatus?.({
      mode: this.mode,
      activeTransport: 'edge-do',
      status: 'falling_back',
      rttMs: null,
      fallbackReason: reason,
      connectedPeerCount: 0,
      joinDurationMs: null,
    });

    const edge = new DurableObjectTransport();
    this.active = edge;
    try {
      await edge.connect(
        {
          ...this.opts,
          localClaimedIds: Object.keys(claimedItems),
        },
        {
          onMessage: this.handlers.onMessage,
          onStatus: (st) =>
            this.handlers?.onStatus?.({
              ...st,
              mode: this.mode,
              fallbackReason: this.fallbackReason,
            }),
        },
      );
      if (this.disposed) {
        edge.disconnect();
      }
    } finally {
      this.escalating = false;
    }
  }

  send(msg: ClientToRoomMessage): void {
    this.active?.send(msg);
  }

  disconnect(): void {
    this.disposed = true;
    this.active?.disconnect();
    this.active = null;
  }

  getStats(): TransportStats {
    if (!this.active) {
      return {
        mode: this.mode,
        activeTransport: 'edge-do',
        status: 'idle',
        rttMs: null,
        fallbackReason: this.fallbackReason,
        connectedPeerCount: 0,
        joinDurationMs: null,
      };
    }
    return {
      ...this.active.getStats(),
      mode: this.mode,
      fallbackReason: this.fallbackReason,
    };
  }
}

export type { PlayerPose, RoomMatchState, RoomPlayerSummary };
export { defaultPose };
