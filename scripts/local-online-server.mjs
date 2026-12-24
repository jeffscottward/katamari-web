#!/usr/bin/env node
/**
 * Zero-dependency local & CI HTTP + RFC 6455 WebSocket server for Katamari Web Phase 3 E2E.
 * Mirrors apps/web/worker/ APIs using the exact shared @jeffscottward/katamari-net room state & anti-cheat validator.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIVING_ROOM_LEVEL } from '../packages/level-living-room/dist/index.js';
import {
  AuthoritativeRoomState,
  MAX_WS_FRAME_BYTES,
  PROTOCOL_VERSION,
  buildLevelScoreCatalog,
  normalizeRoomCode,
  sanitizeNickname,
  validateScoreSubmission,
} from '../packages/net/dist/index.js';
import { BUNDLEBOP_CHARACTER_IDS } from '../packages/pack-bundlebop/dist/meta.js';
import { STARTER_CHARACTERS, STARTER_OBJECTS } from '../packages/pack-starter/dist/meta.js';
import { STORY_CHARACTERS, STORY_LEVELS, STORY_OBJECTS } from '../packages/pack-story/dist/meta.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../apps/web/dist');
const PORT = Number(process.env.PORT ?? 4173);
const HOST = process.env.HOST ?? '127.0.0.1';

const CATALOG = buildLevelScoreCatalog(
  [...STORY_LEVELS, LIVING_ROOM_LEVEL],
  [...STARTER_OBJECTS, ...STORY_OBJECTS],
  [...BUNDLEBOP_CHARACTER_IDS, ...[...STARTER_CHARACTERS, ...STORY_CHARACTERS].map((c) => c.id)],
);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
  '.gltf': 'model/gltf+json',
  '.wasm': 'application/wasm',
};

// In-memory scores, ghosts, rooms, and signaling channels for deterministic CI/E2E runs
const scores = [];
const ghosts = new Map();
const rateBuckets = new Map();
const rooms = new Map(); // roomCode -> { state: AuthoritativeRoomState, sockets: Map<ws, peerId> }
const MATCH_START_COOLDOWN_MS = 10_000;

/** Mirrors RoomDurableObject.tryClaim: only real level instance ids; owner re-claims are no-ops. */
function tryClaim(entry, peerId, instanceId) {
  if (typeof instanceId !== 'string' || instanceId.length > 64) return 'invalid';
  const lvl = CATALOG.levels.get(entry.state.levelId);
  if (!lvl || !lvl.instanceIds.has(instanceId)) return 'invalid';
  const existing = entry.state.claimedItems.get(instanceId);
  if (existing === peerId) return 'duplicate';
  if (existing) return 'rejected';
  return entry.state.claimItem(peerId, instanceId).accepted ? 'accepted' : 'rejected';
}
const signalRooms = new Map(); // roomCode -> Map<ws, peerId>

function sendJson(res, status, body, extraHeaders = {}) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...extraHeaders,
  });
  res.end(text);
}

// Minimal RFC 6455 WebSocket frame encoder/decoder (text + ping/pong/close)
function encodeWsFrame(payloadBuf, opcode = 0x1) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x80 | opcode, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

function wsSendJson(socket, obj) {
  if (socket.destroyed || !socket.writable) return;
  try {
    socket.write(encodeWsFrame(Buffer.from(JSON.stringify(obj), 'utf8'), 0x1));
  } catch {
    // ignore broken pipe
  }
}

function attachWsDecoder(socket, onText, onClose) {
  let buf = Buffer.alloc(0);
  let closed = false;

  const finishClose = () => {
    if (closed) return;
    closed = true;
    onClose();
  };

  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const b0 = buf[0];
      const b1 = buf[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;
      if (payloadLen === 126) {
        if (buf.length < 4) return;
        payloadLen = buf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buf.length < 10) return;
        payloadLen = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }
      const maskOffset = offset;
      if (masked) offset += 4;
      if (buf.length < offset + payloadLen) return;

      const payload = Buffer.alloc(payloadLen);
      buf.copy(payload, 0, offset, offset + payloadLen);
      if (masked) {
        const mask = buf.subarray(maskOffset, maskOffset + 4);
        for (let i = 0; i < payloadLen; i += 1) {
          payload[i] ^= mask[i & 3];
        }
      }
      buf = buf.subarray(offset + payloadLen);

      if (opcode === 0x8) {
        // Close
        try {
          socket.write(encodeWsFrame(Buffer.alloc(0), 0x8));
          socket.end();
        } catch {
          // ignore
        }
        finishClose();
        return;
      }
      if (opcode === 0x9) {
        // Ping -> Pong
        try {
          socket.write(encodeWsFrame(payload, 0x0a));
        } catch {
          // ignore
        }
        continue;
      }
      if (opcode === 0x1 || opcode === 0x2) {
        onText(payload.toString('utf8'));
      }
    }
  });

  socket.on('close', finishClose);
  socket.on('end', finishClose);
  socket.on('error', finishClose);
}

function getOrCreateRoom(code) {
  let entry = rooms.get(code);
  if (!entry) {
    entry = {
      state: new AuthoritativeRoomState(code, 'story:sunbeam-study', 180),
      sockets: new Map(),
    };
    rooms.set(code, entry);
  }
  return entry;
}

function broadcastRoom(entry, msg, excludeSocket = null) {
  for (const sock of entry.sockets.keys()) {
    if (sock !== excludeSocket) wsSendJson(sock, msg);
  }
}

function checkRateLimit(ip) {
  const now = Date.now();
  const list = (rateBuckets.get(ip) ?? []).filter((ts) => now - ts < 5 * 60_000);
  const burst = list.filter((ts) => now - ts < 15_000);
  if (burst.length >= 20 || list.length >= 60) {
    rateBuckets.set(ip, list);
    return false;
  }
  list.push(now);
  rateBuckets.set(ip, list);
  return true;
}

/** The headers Cloudflare adds to every page (the `/*` block of `_headers`), so tests run under the same rules. */
const PAGE_HEADERS = (() => {
  const file = path.join(DIST_DIR, '_headers');
  const block = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\n\s*\n/)[0] : '';
  return Object.fromEntries(
    block
      .split('\n')
      .slice(1)
      .map((line) => /^\s+([\w-]+):\s*(.+)$/.exec(line))
      .filter(Boolean)
      .map(([, name, value]) => [name.toLowerCase(), value]),
  );
})();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? `${HOST}:${PORT}`}`);

  if (req.method === 'GET' && url.pathname === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      version: '0.5.0',
      catalogHash: CATALOG.catalogHash,
      runtime: 'local-node-ci',
    });
  }

  if (req.method === 'GET' && url.pathname === '/api/scores') {
    const levelId = url.searchParams.get('levelId') ?? 'story:sunbeam-study';
    if (!CATALOG.levels.has(levelId)) {
      return sendJson(res, 400, { ok: false, error: 'Unknown levelId.' });
    }
    const limit = Math.max(1, Math.min(50, Number(url.searchParams.get('limit') ?? 25) || 25));
    const sorted = scores
      .filter((s) => s.levelId === levelId)
      .sort(
        (a, b) =>
          b.finalDiameterCm - a.finalDiameterCm ||
          b.points - a.points ||
          a.elapsedSec - b.elapsedSec,
      )
      .slice(0, limit)
      .map((s, idx) => ({ ...s, rank: idx + 1 }));
    return sendJson(res, 200, { ok: true, levelId, scores: sorted });
  }

  if (req.method === 'POST' && url.pathname === '/api/scores') {
    const ip = req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress ?? 'local';
    if (!checkRateLimit(String(ip))) {
      return sendJson(res, 429, { ok: false, code: 'RATE_LIMITED', error: 'Rate limit exceeded.' }, { 'retry-after': '15' });
    }
    const chunks = [];
    let total = 0;
    for await (const ch of req) {
      total += ch.length;
      if (total > 140 * 1024) {
        return sendJson(res, 413, { ok: false, code: 'PAYLOAD_TOO_LARGE', error: 'Payload too large.' });
      }
      chunks.push(ch);
    }
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return sendJson(res, 400, { ok: false, code: 'INVALID_JSON', error: 'Invalid JSON.' });
    }
    const check = validateScoreSubmission(body, CATALOG);
    if (!check.ok) {
      return sendJson(res, 422, {
        ok: false,
        code: 'SCORE_REJECTED',
        error: check.reasons[0] ?? 'Score rejected.',
        reasons: check.reasons,
      });
    }
    const rec = check.record;
    const id = `sc_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
    const createdAt = new Date().toISOString();
    const row = {
      id,
      levelId: rec.levelId,
      nickname: rec.nickname,
      characterId: rec.characterId,
      finalDiameterCm: rec.finalDiameterCm,
      points: rec.points,
      collectedCount: rec.collectedCount,
      easterEggsFoundCount: rec.easterEggsFoundCount,
      elapsedSec: rec.elapsedSec,
      grade: rec.grade,
      mode: rec.mode,
      hasGhost: Boolean(rec.ghost),
      createdAt,
    };
    scores.push(row);
    if (rec.ghost) {
      ghosts.set(id, JSON.stringify({ ...rec.ghost, id, source: 'global' }));
    }
    const sorted = scores
      .filter((s) => s.levelId === rec.levelId)
      .sort(
        (a, b) =>
          b.finalDiameterCm - a.finalDiameterCm ||
          b.points - a.points ||
          a.elapsedSec - b.elapsedSec,
      );
    const rank = sorted.findIndex((s) => s.id === id) + 1;
    return sendJson(res, 201, { ok: true, rank, score: row });
  }

  if (req.method === 'GET' && url.pathname.startsWith('/api/ghosts/')) {
    const id = decodeURIComponent(url.pathname.slice('/api/ghosts/'.length));
    const json = ghosts.get(id);
    if (!json) return sendJson(res, 404, { ok: false, error: 'Ghost not found.' });
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=3600, immutable',
    });
    res.end(json);
    return;
  }

  // Serve static dist files + SPA fallback
  let relPath = decodeURIComponent(url.pathname);
  if (relPath === '/') relPath = '/index.html';
  const candidate = path.resolve(DIST_DIR, `.${relPath}`);
  const isFile = candidate.startsWith(DIST_DIR) && fs.existsSync(candidate) && fs.statSync(candidate).isFile();
  if (!isFile && relPath.startsWith('/assets/')) {
    res.writeHead(404, { 'cache-control': 'no-store', 'content-type': 'text/plain' });
    res.end('Not found');
    return;
  }
  const filePath = isFile ? candidate : path.join(DIST_DIR, 'index.html');
  const ext = path.extname(filePath);
  res.writeHead(200, { ...PAGE_HEADERS, 'content-type': MIME[ext] ?? 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? `${HOST}:${PORT}`}`);
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }

  const accept = crypto
    .createHash('sha1')
    .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest('base64');

  const roomMatch = /^\/api\/rooms\/([^/]+)\/ws$/.exec(url.pathname);
  const sigMatch = /^\/api\/signal\/([^/]+)$/.exec(url.pathname);
  if (!roomMatch && !sigMatch) {
    socket.destroy();
    return;
  }

  const rawCode = decodeURIComponent((roomMatch ?? sigMatch)[1]);
  const code = normalizeRoomCode(rawCode);
  if (!code) {
    socket.destroy();
    return;
  }

  socket.write(
    [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '',
      '',
    ].join('\r\n'),
  );

  if (sigMatch) {
    const peerId = (url.searchParams.get('peerId') ?? `sig_${crypto.randomBytes(4).toString('hex')}`).slice(0, 32);
    let peersMap = signalRooms.get(code);
    if (!peersMap) {
      peersMap = new Map();
      signalRooms.set(code, peersMap);
    }
    const existing = Array.from(peersMap.values());
    for (const sock of peersMap.keys()) {
      wsSendJson(sock, { type: 'peer_joined', peerId });
    }
    peersMap.set(socket, peerId);
    wsSendJson(socket, { type: 'peers', peers: existing });

    attachWsDecoder(
      socket,
      (raw) => {
        let msg;
        try {
          msg = JSON.parse(raw);
        } catch {
          return;
        }
        if (msg.type === 'escalate_to_edge') {
          for (const sock of peersMap.keys()) {
            if (sock !== socket) {
              wsSendJson(sock, {
                type: 'escalate_to_edge',
                from: peerId,
                reason: String(msg.reason ?? 'p2p-fallback'),
                claimedItems: msg.claimedItems ?? {},
              });
            }
          }
          return;
        }
        if (msg.to) {
          for (const [sock, pid] of peersMap.entries()) {
            if (pid === msg.to) {
              wsSendJson(sock, { ...msg, from: peerId });
              break;
            }
          }
        }
      },
      () => {
        peersMap.delete(socket);
        for (const sock of peersMap.keys()) {
          wsSendJson(sock, { type: 'peer_left', peerId });
        }
        if (peersMap.size === 0) signalRooms.delete(code);
      },
    );
    return;
  }

  // Authoritative Edge Room WebSocket
  const entry = getOrCreateRoom(code);
  const peerId = `p_${crypto.randomBytes(5).toString('hex')}`;
  entry.sockets.set(socket, peerId);

  const onDisconnect = () => {
    if (!entry.sockets.delete(socket)) return;
    const rem = entry.state.removePlayer(peerId);
    if (!rem.removed) return;
    broadcastRoom(entry, {
      type: 'peer_left',
      peerId,
      hostId: entry.state.hostId,
      epoch: entry.state.epoch,
    });
    if (rem.hostChanged && entry.state.hostId) {
      broadcastRoom(entry, {
        type: 'host_changed',
        hostId: entry.state.hostId,
        epoch: entry.state.epoch,
        reason: 'previous_host_left',
      });
    }
    if (entry.state.players.size === 0) rooms.delete(code);
  };

  attachWsDecoder(
    socket,
    (raw) => {
      if (raw.length > MAX_WS_FRAME_BYTES) return;
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (msg.type === 'ping') {
        wsSendJson(socket, { type: 'pong', clientTs: Number(msg.clientTs) || 0, serverTs: Date.now() });
        return;
      }
      if (msg.type === 'join') {
        // Mirrors RoomDurableObject: a socket joins once.
        if (entry.state.players.has(peerId)) return;
        const nickCheck = sanitizeNickname(String(msg.nickname ?? 'Roller'));
        const nickname = nickCheck.ok ? nickCheck.value : 'CosmicRoller';
        const characterId = CATALOG.characterIds.has(msg.characterId)
          ? msg.characterId
          : 'starter:cosmic-roller';
        if (entry.state.players.size === 0 && CATALOG.levels.has(msg.levelId)) {
          const lvl = CATALOG.levels.get(msg.levelId);
          entry.state.levelId = lvl.levelId;
          entry.state.matchDurationSec = lvl.timeLimitSec;
        }
        const lvl = CATALOG.levels.get(entry.state.levelId);
        const addRes = entry.state.addPlayer({
          peerId,
          nickname,
          characterId,
          startDiameterCm: lvl?.startDiameterCm ?? 12,
        });
        if (!addRes.ok) {
          wsSendJson(socket, { type: 'error', code: 'ROOM_FULL', message: addRes.reason });
          socket.end();
          return;
        }
        if (Array.isArray(msg.localClaimedIds)) {
          for (const id of msg.localClaimedIds.slice(0, lvl?.instanceIds.size ?? 0)) {
            tryClaim(entry, peerId, id);
          }
        }
        wsSendJson(socket, {
          type: 'welcome',
          protocolVersion: PROTOCOL_VERSION,
          roomCode: entry.state.roomCode,
          peerId,
          hostId: entry.state.hostId,
          epoch: entry.state.epoch,
          levelId: entry.state.levelId,
          matchState: entry.state.matchState,
          matchStartedAt: entry.state.matchStartedAt,
          matchDurationSec: entry.state.matchDurationSec,
          players: entry.state.getPlayersList(),
          claimedItems: entry.state.getClaimedRecord(),
          activeTransport: 'edge-do',
        });
        broadcastRoom(
          entry,
          {
            type: 'peer_joined',
            player: addRes.player,
            hostId: entry.state.hostId,
            epoch: entry.state.epoch,
          },
          socket,
        );
        return;
      }
      if (msg.type === 'set_level' && peerId === entry.state.hostId && CATALOG.levels.has(msg.levelId)) {
        const lvl = CATALOG.levels.get(msg.levelId);
        entry.state.levelId = lvl.levelId;
        entry.state.matchDurationSec = lvl.timeLimitSec;
        entry.state.epoch += 1;
        broadcastRoom(entry, {
          type: 'level_changed',
          levelId: entry.state.levelId,
          hostId: entry.state.hostId,
          epoch: entry.state.epoch,
        });
        return;
      }
      if ((msg.type === 'start_match' || msg.type === 'rematch') && peerId === entry.state.hostId) {
        const nowMs = Date.now();
        if (nowMs - (entry.lastMatchStartMs ?? 0) < MATCH_START_COOLDOWN_MS) {
          wsSendJson(socket, {
            type: 'error',
            code: 'RATE_LIMITED',
            message: 'Wait a few seconds before restarting the match.',
          });
          return;
        }
        entry.lastMatchStartMs = nowMs;
        const lvlId = CATALOG.levels.has(msg.levelId) ? msg.levelId : entry.state.levelId;
        const lvl = CATALOG.levels.get(lvlId);
        const parsedDur = Number(msg.durationSec);
        const duration =
          msg.durationSec !== undefined && Number.isFinite(parsedDur)
            ? parsedDur
            : (lvl?.timeLimitSec ?? 180);
        entry.state.startMatch(lvlId, duration, Date.now(), lvl?.startDiameterCm ?? 12);
        broadcastRoom(entry, {
          type: 'match_started',
          levelId: entry.state.levelId,
          startedAt: entry.state.matchStartedAt,
          durationSec: entry.state.matchDurationSec,
          hostId: entry.state.hostId,
          epoch: entry.state.epoch,
          players: entry.state.getPlayersList(),
        });
        return;
      }
      if (msg.type === 'state') {
        if (!entry.state.players.has(peerId)) return;
        const lvl = CATALOG.levels.get(entry.state.levelId);
        const clamped = entry.state.updatePose(peerId, msg.pose, lvl?.clamp);
        if (clamped) {
          broadcastRoom(entry, { type: 'peer_state', peerId, pose: clamped }, socket);
        }
        return;
      }
      if (msg.type === 'claim_item' && typeof msg.instanceId === 'string') {
        if (!entry.state.players.has(peerId)) return;
        const res = tryClaim(entry, peerId, msg.instanceId);
        if (res === 'duplicate' || res === 'invalid') return;
        if (res === 'accepted') {
          broadcastRoom(entry, {
            type: 'item_claimed',
            instanceId: msg.instanceId,
            collectorId: peerId,
            isPowerUp: Boolean(msg.isPowerUp),
            epoch: entry.state.epoch,
            hostId: entry.state.hostId,
          });
        } else {
          wsSendJson(socket, {
            type: 'item_rejected',
            instanceId: msg.instanceId,
            ownerId: entry.state.claimedItems.get(msg.instanceId) ?? '',
            epoch: entry.state.epoch,
            hostId: entry.state.hostId,
          });
        }
        return;
      }
      if (msg.type === 'finish_match' && entry.state.matchState === 'playing' && entry.state.players.has(peerId)) {
        const clockExpired =
          entry.state.matchStartedAt !== null &&
          Date.now() >= entry.state.matchStartedAt + (entry.state.matchDurationSec - 2) * 1000;
        if (peerId === entry.state.hostId || clockExpired) {
          const standings = entry.state.endMatch();
          broadcastRoom(entry, {
            type: 'match_ended',
            standings,
            hostId: entry.state.hostId,
            epoch: entry.state.epoch,
          });
        }
        return;
      }
      if (msg.type === 'leave') {
        onDisconnect();
      }
    },
    onDisconnect,
  );
});

server.listen(PORT, HOST, () => {
  console.log(`[katamari-local-online] Listening on http://${HOST}:${PORT} (dist: ${DIST_DIR})`);
});
