# Katamari Web — Phase 3 Architecture & Design Plan (EGM Resolved)

![Phase 3 Online Architecture Infographic](./assets/phase3-architecture.png)

## 1. Goal & Acceptance Checks

Phase 3 (`game-katamari-3-online`) turns Katamari Web (`v0.3.0`) into a live, community-oriented online rolling game on `https://katamari.jeffscott.world` while staying strictly on the **Cloudflare Workers Free Tier** ($0/month), storing **zero personal data** beyond a chosen nickname, and keeping all content packs modular.

### Acceptance Checks
1. **Transport Research & Measured Benchmark**:
   - Prototype and measure **three transport configurations** behind a shared `RoomTransport` contract across **4+ real Chromium clients**:
     1. **WebRTC P2P — Public WebTorrent Tracker Signaling** (pure torrent-style browser-as-server: 20-byte binary-string `info_hash`, `wss://tracker.openwebtorrent.com`, `wss://tracker.webtorrent.dev`, `wss://tracker.btorrent.xyz`, zero custom server signaling).
     2. **WebRTC P2P — Same-Origin Worker Signaling Relay** (browser-as-server `RTCDataChannel` gameplay mesh signaled via `/api/signal/:code`, signaling WS closed once mesh connects).
     3. **Cloudflare Durable Object Edge Room** (`RoomDurableObject`, SQLite-backed WebSocket Hibernation API at `wss://katamari.jeffscott.world/api/rooms/:code/ws`).
   - Record **Join time (p50/p95 ms)**, **Join success rate (%)**, **RTT latency (p50/p95 ms)**, and **Host-leave recovery time (ms)** in `docs/transport-benchmark.md` and Section 4 of this document.
   - Implement **coordinated room-wide fallback**: when P2P signaling/ICE fails after peer discovery (symmetric NAT, blocked UDP, tracker outage), the room escalates together onto Cloudflare Edge DO on the same room code with zero split-brain.
2. **Multiplayer Rooms (4+ Clients Live, Shared Collectibles, Host-Leave Resilience)**:
   - At least 4 browser clients join the same room on `https://katamari.jeffscott.world`, roll in the same level, see each other's color-coded balls + nameplates + minimap blips, and see collectibles vanish across all clients when claimed.
   - Live room standings ranked by diameter (`cm`) and points (`pts`).
   - When the room host disconnects mid-match, a remaining player automatically takes over as host without freezing or disconnecting the remaining clients.
3. **Global High Scores with Server-Side Anti-Cheat & Rate Limiting**:
   - `GET /api/scores?levelId=<id>&limit=25` returns ranked per-level scores from singleton SQLite-backed `LeaderboardDurableObject` (`idFromName('global')`).
   - `POST /api/scores` validates submissions against exact canonical level bounds (derived from metadata-only pack exports — zero GLTF bundle bloat in the Worker) and enforces in-memory per-IP rate limiting (`429`).
   - A real finished run appears on the live global leaderboard; forged scores (impossible diameter, impossible points, impossible item count, missing/fake/teleporting ghost) are rejected with HTTP `422` and structured failure reasons.
   - Zero PII stored: only sanitized nickname (`2..20` chars, no emails/HTML) and gameplay metrics; rate-limit keys use `CF-Connecting-IP` hashed with a daily in-memory random 256-bit pepper.
4. **Ghost Replays (Online & Offline After Download)**:
   - Runs record at `5 Hz` into compact 7-field `KatamariGhostReplay` JSON (`v1.0.0`, `~18–60 KB` for full 3–5 min runs, well under `128 KB` server cap) and auto-save locally in IndexedDB (`GhostOfflineStore`, capped at 50 entries with oldest-local LRU eviction).
   - Top leaderboard entries with ghosts can be downloaded (`GET /api/ghosts/:scoreId`, cached with `Cache-Control: public, max-age=3600, immutable`), saved to IndexedDB, and raced as a translucent glowing Ghost Ball with live `±cm` split delta HUD — verified **offline** (`context.setOffline(true)`) inside the loaded session.
5. **Quality, E2E & Live Deploy Gate**:
   - All checks green: `pnpm validate:packs`, `pnpm typecheck` (including `apps/web/tsconfig.worker.json`), `pnpm lint`, `pnpm test`, `pnpm build`, `pnpm test:e2e` (running against zero-dependency `scripts/local-online-server.mjs` in CI, plus local `wrangler dev --local` DO verification & benchmark).
   - Fresh-context diff review + EGM drift check before merge.
   - Deployed CI-green commit to `https://katamari.jeffscott.world`; verified live with desktop (`1440×900`) and phone (`375×812`) dark-mode screenshots of changed UI surfaces plus live 4-client room, forged-score rejection, and offline ghost tests.

## 2. Package Boundaries, Wrangler Config & TypeScript Isolation

| Package | Phase 3 Additions | Invariants |
|---|---|---|
| `@katamari/schema` | Additively export `MissionGrade = 'S' \| 'A' \| 'B' \| 'C' \| 'TRY_AGAIN'` from `src/types.ts`. | Zero breaking changes; zero DOM/Three.js deps. |
| `@katamari/pack-starter` & `@katamari/pack-story` | Add non-breaking `./meta` subpath export (`src/meta.ts`) exporting levels, object defs, and character IDs **without** `gltf-assets.json` (eliminating 1.04 MB dead geometry from Worker bundle). | Existing root exports unchanged; validated by `validate:packs` and Vitest. |
| `@katamari/net` *(new workspace package)* | `protocol.ts` (versioned room messages, fenced epoch/host election, `catalogHash`), `transport.ts` (`RoomTransport`, `DurableObjectTransport`, `WebRtcTorrentTransport`, `HybridAutoTransport`), `anti-cheat.ts` (`buildLevelScoreCatalog`, `computeMissionGrade`, `validateScoreSubmission`, `sanitizeNickname`), `ghost.ts` (`GhostRecorder`, `GhostPlayer`, `GhostOfflineStore`, `KatamariGhostReplay v1`). | Zero Three.js dependency; zero third-party runtime npm packages (native `WebSocket`, `RTCPeerConnection`, Web Crypto SHA-1); 100% unit-tested in headless Vitest. |
| `@katamari/engine` | `KatamariSimulation`: emit `instanceId` on `pickup`, `powerUpStart`, `knockoff`; add `setSpawnSlot(slot, total)` (with `sampleGround()` + `exploration.reset()`); add `markItemRemoteClaimed(instanceId)` and `revertRejectedItemClaim(instanceId)`. `KatamariSceneRenderer`: `syncRemotePlayers(remotes, dt)` + `syncGhostPlayer(ghost, dt)` reusing shared geometries with full `CanvasTexture`/material disposal on peer leave, `clearLevel()`, and `dispose()`. `KatamariGame`: thin passthrough methods + `loadMission(..., { spawnSlot })` + non-freezing multiplayer overlay mode. | Single-player physics identical; zero network imports in `@katamari/engine`; purely visual rival balls (no unauthoritative nudge jitter). |
| `apps/web/worker/` *(Cloudflare Worker + SQLite DO)* | `index.ts` (API router + `ASSETS` passthrough + Origin check), `room-do.ts` (`RoomDurableObject` with WebSocket Hibernation API, SQLite persistence for low-frequency room state, `ws.serializeAttachment()` for peer metadata, WebRTC signaling mode), `leaderboard-do.ts` (`LeaderboardDurableObject` singleton with SQLite `scores`/`ghosts` tables, Top-50 ghost eviction, in-memory IP-hash rate limits), `catalog.ts` (imports ONLY `./meta` + `@katamari/level-living-room`), `cf-types.d.ts` (zero-dependency ambient Workers + SQLite DO types). | Checked by dedicated `apps/web/tsconfig.worker.json` (`lib: ["ES2022"]`, no DOM collision, zero new external npm dependencies). |
| `@katamari/web` (`v0.3.0`) | Replace `#modal-multiplayer` with `#screen-multiplayer` (`ScreenId` adds `'multiplayer'`), add `#modal-leaderboard` (`ModalId`: `'none' \| 'options' \| 'credits' \| 'leaderboard'`), live multiplayer Standings HUD + Transport/Ping pill + Host-migration toast, non-freezing multiplayer pause overlay, rival/ghost blips on `CircularMinimap`, Results global submit + "Race My Ghost", Ghost Split Delta HUD, `?room=CODE` invite auto-join, `v0.3.0` badge, additive `window.__KATAMARI__` Phase 3 hooks. | Preserves all 15 Phase 1/2 `window.__KATAMARI__` methods; updates E2E `version-badge` regex to `^v0\.3\.\d+`. |

### `apps/web/wrangler.jsonc` Free-Tier Configuration
```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "katamari-web",
  "main": "./worker/index.ts",
  "compatibility_date": "2026-01-01",
  "assets": {
    "directory": "./dist",
    "binding": "ASSETS",
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api/*"]
  },
  "durable_objects": {
    "bindings": [
      { "name": "ROOMS", "class_name": "RoomDurableObject" },
      { "name": "LEADERBOARD", "class_name": "LeaderboardDurableObject" }
    ]
  },
  "migrations": [
    {
      "tag": "v1",
      "new_sqlite_classes": ["RoomDurableObject", "LeaderboardDurableObject"]
    }
  ],
  "routes": [
    { "pattern": "katamari.jeffscott.world", "custom_domain": true }
  ]
}
```
- **Local Dev, CI & Wrangler DO Runtime**:
  - `playwright.config.ts` launches `node scripts/local-online-server.mjs` (zero-dependency HTTP + RFC 6455 WS server sharing `@katamari/net` room state and anti-cheat validation for fast offline CI).
  - Real Cloudflare Worker + SQLite Durable Objects are verified locally via `npx wrangler dev --local` (and `scripts/benchmark-transports.mjs`) and live on `https://katamari.jeffscott.world`.
  - `apps/web/vite.config.ts` proxies `/api` (HTTP + WebSocket `ws: true`) to `http://127.0.0.1:8787` for `pnpm dev`.

## 3. Subsystem Contracts (EGM-Resolved)

### 3.1 Multiplayer Lifecycle, Wire Envelopes & Hibernation Safety
- **Room Code**: Validated strictly against `/^[A-Z0-9]{4,10}$/` before calling `env.ROOMS.idFromName(code)`.
- **Max Players**: 8 players per room; each assigned a unique `spawnSlot` (`0..7`) and color index from a fixed 8-color palette.
- **Spawn Elevation**: `setSpawnSlot(slot, total)` uses `level.multiplayerSpawns[slot]` when present, else circular spread `(radius = 0.55 m)` around `level.playerSpawn` clamped to `level.bounds`, computing `y = sampleGround(x, z, playerSpawn.y).groundY + coreRadiusM` and resetting `exploration` so fog starts cleanly at the player's actual spawn.
- **Match Lifecycle**: `lobby` → host triggers `start_match` → `playing` (`matchStartedAt`, `durationSec = level.timeLimitSec`) → `ended` (podium standings) → host may trigger `rematch` back to `playing`. Late joiners joining an in-progress `playing` room immediately receive `welcome` with `matchState: 'playing'`, `matchStartedAt`, and current `claimedItems`, spawning into the live match with the shared clock!
- **Multiplayer Pause**: Pressing `Esc`/`P` in a live multiplayer match opens a compact overlay/automap **without** freezing `simulation.update()`, network sync, or match countdown (clock derived from authoritative `matchStartedAt`).
- **Collectible Arbitration & Rollback**:
  - `SimulationEvent` carries `instanceId` on `pickup`, `powerUpStart`, and `knockoff`.
  - On local pickup/power-up, client sends `{ type: 'claim_item', instanceId, isPowerUp }`.
  - Authority (`RoomDurableObject` or Browser Host) checks `claimedItems[instanceId]`:
    - Unclaimed or already owned by same `peerId` (idempotent re-pickup after knock-off): records `claimedItems[instanceId] = peerId` and broadcasts `{ type: 'item_claimed', instanceId, collectorId: peerId, epoch, hostId }`.
    - Owned by another `peerId`: replies `{ type: 'item_rejected', instanceId, ownerId }`.
  - On `item_rejected`, losing client calls `simulation.revertRejectedItemClaim(instanceId)` (removing item from `stuckOrder`, rolling back `volumeCm3`/`diameterCm`/`points`/`goalReached`, setting `item.state = 'consumed'`) so phantom growth never leaks.
  - On `item_claimed` for another peer, clients call `simulation.markItemRemoteClaimed(instanceId)` (`item.state = 'consumed'`).
- **Hibernation & Free-Tier Guardrails (`RoomDurableObject`)**:
  - Uses `ctx.acceptWebSocket(server, [roleTag])` (`roleTag = 'room' | 'signal'`).
  - Stores per-peer `{ peerId, nickname, characterId, colorIndex, spawnSlot, joinedAt }` in `ws.serializeAttachment()` (`< 512 B`).
  - Persists low-frequency room state in DO SQLite (`kv` table): `meta` on join/leave/start/end, and all claims as ONE `claims` JSON row at most every 5 s (forced on start/end/leave) — **NEVER** per claim or on 15 Hz pose ticks. Claims accept only real level instance ids, a socket joins once, and `start_match` has a 10 s cooldown. Rehydrates on hibernation wake; if the host left while hibernated, the new host is announced with a new epoch.
  - Deletes all SQLite rows via `ctx.storage.deleteAll()` when the last room WebSocket disconnects.
  - Bounds-clamps relayed `state` pose (`x, z` inside `level.bounds`, `0 <= diameterCm <= maxDiameter`, `0 <= points <= maxPoints`), rejects frames `> 2 KB` or `> 25 msg/s` per socket, and validates `protocolVersion` + `catalogHash` on `join`.

### 3.2 WebRTC Browser-as-Server (Torrent P2P) & Coordinated Edge Fallback
- **Single `RTCDataChannel` per peer** (`ordered: true`, label `'katamari'`), keeping connection count and setup time minimal.
- **Offer Glare Resolution**: Lexical `peerId` order — lower `peerId` is impolite offerer, higher `peerId` is polite answerer. ICE gather wait capped at `<= 1200 ms` before sending SDP.
- **WebTorrent Tracker Wire Format**:
  - `info_hash`: 20-byte raw binary string (`String.fromCharCode(...sha1Bytes)`) from `SHA-1("katamari-web:v1:" + roomCode)`.
  - `peer_id`: 20-byte raw binary string (`"-KW0300-" + 12 random ASCII chars`).
  - Announces via `{ action: 'announce', info_hash, peer_id, numwant: 8, uploaded: 0, downloaded: 0, left: 1, offers: [...] }` to public WebTorrent trackers (`wss://tracker.openwebtorrent.com`, `wss://tracker.webtorrent.dev`, `wss://tracker.btorrent.xyz`).
  - Optional Worker signaling mode connects to `/api/signal/:code` (tagged `'signal'`), exchanges SDP/ICE (allowing up to `16 KB` SDP/escalation frames), and keeps the lightweight signaling channel available for late joiners and coordinated `escalate_to_edge` fallback until `disconnect()`.
- **Fenced Host Migration (Zero Split-Brain)**:
  - Every authority message carries `(epoch, hostId)`. Peers ignore messages with lower `(epoch DESC, hostId ASC)` rank.
  - Keepalive pings run every `1.0 s`; host timeout is `4.5 s` (tolerating browser background throttling).
  - On host disconnect/timeout, remaining peers deterministically promote `min(activePeerIds)` at `epoch + 1`, exchange `localClaimedIds`, merge deterministically (lowest `peerId` wins ties), and broadcast `host_changed` + `room_sync`.
- **Coordinated Fallback (`HybridAutoTransport`)**:
  - ICE fallback timer (`4500 ms`) starts ONLY on signaling failure or *after* a remote peer is discovered — never while waiting alone in an empty room!
  - If any peer fails ICE/P2P connect and escalates to `DurableObjectTransport`, it signals `escalate_to_edge` (via signaling channel / DO presence) so connected P2P peers migrate together onto `DurableObjectTransport` and merge `claimedItems`, preventing split-brain rooms.

### 3.3 Anti-Cheat, Rate Limits & SQLite Schema (`LeaderboardDurableObject`)
- **Singleton Key**: `env.LEADERBOARD.idFromName('global')` so per-IP rate limiting applies across all levels.
- **Leaderboard Scope**: Both single-player and multiplayer finished runs may submit (`mode: 'single' | 'multiplayer'`).
- **Exact Canonical Catalog (`@katamari/net/anti-cheat`)**:
  - Built from `@katamari/pack-starter/meta`, `@katamari/pack-story/meta`, and `@katamari/level-living-room` (zero GLTF JSON).
  - Computes per-level `maxCollectibles`, `totalPowerUpPoints`, `maxEasterEggs`, `sortedPointsDesc`, and `sortedVolumesDesc` using exact `sizeCm * scaleMultiplier` and `volumeFactor ?? 0.72` matching `KatamariSimulation`.
  - `maxDiameterForCount(k)` uses tight floating-point tolerance (`1.005` factor + `0.25 cm`).
- **Validation Rules (`POST /api/scores`, max body `140 KB` → `422` with `{ ok: false, code: 'SCORE_REJECTED', reasons }`)**:
  1. Valid `levelId`, known `characterId`, sanitized `nickname` (`2..20` printable chars, strips/rejects HTML & email patterns).
  2. `elapsedSec`: finite, `>= 3`, `<= level.timeLimitSec + 5`.
  3. `collectedCount`: integer `0 <= collectedCount <= maxCollectibles`.
  4. `easterEggsFoundCount`: integer `0 <= easterEggsFoundCount <= Math.min(maxEasterEggs, collectedCount)`.
  5. `points`: integer `0 <= points <= sumTopKPoints(collectedCount) + totalPowerUpPoints` (so `collectedCount === 0` permits up to `totalPowerUpPoints`).
  6. `finalDiameterCm`: finite, `>= level.startDiameterCm - 0.1`, `<= maxDiameterForCount(collectedCount)`.
  7. `grade`: recomputed server-side using shared `computeMissionGrade(finalDiameterCm, targetDiameterCm, easterEggsFoundCount)` (100% parity with `KatamariSimulation`).
  8. **Ghost Replay Proof**: Required whenever `collectedCount > 0`. Payload `<= 128 KB`; `frames.length >= Math.max(2, Math.floor(elapsedSec * 1.5))` and `<= Math.ceil((level.timeLimitSec + 5) * 10)`; strictly increasing `t` (`t[i] > t[i-1]`); `t[last] <= elapsedSec + 2.5`; `frames[0]` within `3.5 m` of spawn (or any `multiplayerSpawns`) and within `2.5 cm` of `startDiameterCm`; every `(x, z)` inside `level.bounds` + `1.5 m` margin; step speed `<= 2.65 * Math.pow(Math.max(d, 10) / 12, 0.34) * 2.75 + 2.5 m/s`; minimum XZ path travel `>= 0.5 m` when `collectedCount >= 5`; final frame diameter within `3.0 cm` of `finalDiameterCm`.
  9. **Rate & growth bounds (review R2)**: `collectedCount <= 8 * elapsedSec + 4`; `|t[last] - elapsedSec| <= 2.5 s`; `t[0] <= 0.6 s`; frame gaps `<= 2 s`; path `>= 0.2 m * collectedCount - 3 m`; per-frame volume gain `<=` the largest `ceil(dt * 20) + 2` item volumes pickable at `1.1 × previous diameter` (pickup ratio up to 1.0 with Mega Bloom). Validated against 700 real `KatamariSimulation` bot runs (0 rejected) while a 3 s max-score forge is rejected on every level. `easterEggsFoundCount <= maxEasterEggs` (not capped by `collectedCount`: a knocked-off egg stays found).
  - Limits of client-authoritative scoring: a careful forger who fakes a smooth, physically plausible ghost can still pass; the bounds stop obviously impossible runs without ever rejecting real play.
- **Rate Limits (`429 Too Many Requests` + `Retry-After`)**:
  - Tracked **in DO memory** (zero SQLite row-write burn!) keyed by `SHA-256(cfConnectingIp + ':' + dailyRandomPepper)`.
  - Limits: `3` writes per `15 s` burst, `12` writes per `5 min` window.
- **SQLite Schema & Ghost Pruning**:
  ```sql
  CREATE TABLE IF NOT EXISTS scores (
    id TEXT PRIMARY KEY,
    level_id TEXT NOT NULL,
    nickname TEXT NOT NULL,
    character_id TEXT NOT NULL,
    final_diameter_cm REAL NOT NULL,
    points INTEGER NOT NULL,
    collected_count INTEGER NOT NULL,
    easter_eggs_found INTEGER NOT NULL DEFAULT 0,
    elapsed_sec REAL NOT NULL,
    grade TEXT NOT NULL,
    mode TEXT NOT NULL,
    has_ghost INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_scores_rank
    ON scores (level_id, final_diameter_cm DESC, points DESC, elapsed_sec ASC);

  CREATE TABLE IF NOT EXISTS ghosts (
    score_id TEXT PRIMARY KEY,
    level_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  ```
  - On each insert with a ghost, an atomic query deletes any ghost blobs for `level_id` outside the **Top 50** ranked scores (bounding storage well inside Cloudflare Free Tier!).
  - `GET /api/ghosts/:scoreId` returns `Cache-Control: public, max-age=3600, immutable`.

### 3.4 Compact 7-Field Ghost Replay & Offline Storage (`@katamari/net/ghost`)
- **Tuple Format (`5 Hz` sampling, 7 numbers — ~36 bytes/frame → ~54 KB for a full 300 s run)**:
  `type GhostFrameTuple = [t, x, y, z, yaw, diameterCm, flags];`
  - `flags` bitmask: `1 = dashActive`, `2 = flipActive`, `4 = turboActive`, `8 = magnetActive`.
  - Rolling quaternion is reconstructed smoothly in `GhostPlayer.sample(tSec)` from XZ displacement (exact same math as `KatamariSimulation`), cutting payload size ~40%!
- **`GhostOfflineStore`**:
  - Uses IndexedDB (`db: 'katamari-web-ghosts'`, `store: 'ghosts'`, max 50 ghosts; oldest `source === 'local'` evicted first to preserve downloaded top-score ghosts) with silent in-memory fallback when IndexedDB is unavailable.
  - When offline (`GET /api/scores` fails), `#modal-leaderboard` displays an inline offline banner and automatically lists all saved IndexedDB ghosts so the player can race downloaded top-score ghosts with zero network access!

### 3.5 `window.__KATAMARI__` Phase 3 Extensions
Preserves all 15 Phase 1/2 methods (`version`, `getScreen`, `getSnapshot`, `getExplorationStats`, `getAutomapState`, `getAudioLog`, `getResultsSummary`, `startMission`, `selectCharacter`, `togglePause`, `orbitAutomap`, `finishMissionNow`, `reset`, `setTouchOverlayVisible`, `stepManual`) and adds:
- `openMultiplayer()`, `openLeaderboard()`
- `getMultiplayerState()` -> `{ connected, roomCode, peerId, hostId, isHost, transportMode, activeTransport, fallbackReason, rttMs, players, claimedCount, matchState }`
- `getGhostState()` -> `{ recordingFrames, activeGhostId, activeGhostNickname, ghostDiameterCm, deltaCm, offlineCount }`
- `listOfflineGhosts()` -> `Promise<KatamariGhostReplay[]>`
- `startGhostRace(ghostId)` -> `Promise<KatamariSnapshot>`
- `joinRoomDirect(opts)`, `startRoomMatchDirect()`, `leaveRoomDirect()`

## 4. Transport Comparison & Measured Benchmark

Measured with `scripts/benchmark-transports.mjs` across **4 real Chromium browser contexts** against local Cloudflare Wrangler SQLite Durable Objects and live public WebTorrent trackers (`docs/transport-benchmark.json`, full write-up in `docs/transport-benchmark.md`):

| Transport | 4-Peer Mesh Join | Join p50 / p95 | RTT p50 / p95 | Host-Leave Recovery | Fallback |
|---|---|---|---|---|---|
| **Cloudflare Edge DO** (SQLite Hibernation WS) | 100% (4/4) | 72.9 / 75.8 ms | 4 / 5 ms | 4 ms | — |
| **WebRTC P2P** (Browser-as-Server, Worker Signal) | 100% (4/4) | 33.0 / 34.5 ms | 1 / 1 ms | 7 ms | — |
| **WebRTC P2P** (Browser-as-Server, Public WebTorrent Trackers) | 100% (4/4) | 556.0 / 558.9 ms | 1 / 1 ms | 9 ms | — |
| **Hybrid Auto Fallback** (Simulated ICE Fail → Edge DO) | 100% (4/4) | 51.3 / 53.4 ms | 16 / 16 ms | 6 ms | Yes (`edge-do`) |

**Decision**: Default `Auto` mode uses **Cloudflare Edge DO** for 100% mobile/cellular NAT traversal and server-bounded standings on the Cloudflare Free Tier ($0/mo), while shipping **WebRTC Browser-as-Server (Torrent-Style P2P)** as a first-class selectable lobby mode backed by coordinated room-wide `escalate_to_edge` fallback whenever P2P signaling or ICE fails.

## 5. EGM Review Resolution Summary
Consolidated fresh-context Goldfish review (`egm-zoom-out`, `egm-design`, `egm-implementation-readiness`) identified 10 unique architectural blockers/majors (zero `ESCALATE` findings). All resolutions were auto-accepted into this specification before implementation:
1. Metadata-only `./meta` pack exports eliminate 1.04 MB GLTF JSON bloat from the Cloudflare Worker.
2. Separate `apps/web/tsconfig.worker.json` prevents DOM vs Workers type collisions and ensures full CI typecheck coverage.
3. Exact anti-cheat parity with `KatamariSimulation` (power-up points, Easter egg S-rank, `scaleMultiplier` + `0.72` volume factor) plus mandatory ghost-proof validation with spawn/speed/density checks closes forgery bypasses.
4. Compact 7-field `5 Hz` ghost tuple (displacement-derived spin) stays well under the `128 KB` cap on 300 s levels.
5. `RoomDurableObject` hibernation-safe SQLite + `serializeAttachment()` state, empty-room `deleteAll()`, per-socket rate/size caps, and in-memory IP-hash rate limits protect Cloudflare Free Tier limits.
6. Fenced `(epoch, hostId)` P2P host migration + `localClaimedIds` union merge + coordinated `escalate_to_edge` fallback eliminate split-brain rooms and empty-room false fallbacks.
7. `revertRejectedItemClaim()`, non-freezing multiplayer pause, explicit remote `CanvasTexture` disposal, and IndexedDB-only offline ghost LRU cap harden gameplay & memory hygiene.
