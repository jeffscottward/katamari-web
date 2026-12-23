# Katamari Web

A modular, data-driven Three.js Katamari rolling-ball game built as an npm/pnpm workspace monorepo so every content pack (objects, levels, characters, ball skins) is a separately installable package defined in versioned JSON Schema + GLTF 2.0.

![Phase 3 Online Architecture](./docs/assets/phase3-architecture.png)

## Features (Phase 3 — Multiplayer Arena, Global High Scores & Offline Ghosts, `v0.3.0`)

- **Hybrid Online Multiplayer (`@jeffscottward/katamari-net` + Cloudflare SQLite Durable Objects)**:
  - Up to **8 players** share a room by 6-character code or `?room=CODE` invite link, see color-coded rival Katamari balls + floating nameplates + circular minimap blips, compete for shared collectibles (first-claim wins with authoritative rollback), and track live standings.
  - Supports **Cloudflare Edge DO (SQLite WebSocket Hibernation)**, **WebRTC P2P Browser-as-Server (Torrent-Style)** (public WebTorrent trackers or Worker signaling), and **automatic coordinated P2P → Edge fallback** on NAT/ICE failure.
  - **Zero-Freeze Host Migration**: If the room host leaves mid-match, another player automatically assumes host authority in `< 10 ms` without freezing or disconnecting anyone.
  - Full 4-client measured transport comparison in [`docs/transport-benchmark.md`](./docs/transport-benchmark.md) and architecture spec in [`docs/architecture-phase3.md`](./docs/architecture-phase3.md).
- **Global High Scores with Server-Side Anti-Cheat & Rate Limits**:
  - Backed by singleton SQLite `LeaderboardDurableObject` on the **Cloudflare Workers Free Tier** ($0/mo) with zero PII stored (sanitized nickname only).
  - Canonical level-catalog bounds validation (volume conservation, power-up points, Easter-egg S-rank parity, mandatory ghost-replay speed/spawn/bounds proof → HTTP `422` on forged scores) and daily-peppered IP-hash burst/window rate limits (`429`).
- **Offline-Ready Ghost Replays**:
  - Every run records at `5 Hz` into compact 7-field JSON (`~18–55 KB`) and saves automatically to the browser's IndexedDB **Offline Ghost Vault**.
  - Download any top global leaderboard ghost once and race side-by-side against its translucent glowing Ghost Ball with a live `±cm` split delta HUD — even **100% offline**.

## Features (Phase 2 — Story, Menus, Maps, Characters, Power-Ups & Audio)

- **Splash Screen & Story Campaign (`@jeffscottward/katamari-pack-story`)**:
  - Live orbiting 3D splash screen (`Start Story Mode`, `Single Player & Missions`, `Multiplayer · Phase 3`, `Options & Music`, `Credits`, bottom-corner `v0.2.0` badge).
  - Original mentor **Grand Architect Nova** and **3 Story Chapters** (*Sunbeam Study*, *Clover Courtyard*, *Starlight Night Market*) plus *Sunny Living Room* Free Roll, mission results with `S/A/B/C/TRY AGAIN` grading, top pickups, explored %, and easter-egg tracking.
- **Rigged Low-Poly Characters**:
  - 4 playable original CC0 hierarchical GLTF 2.0 character rigs (`Cosmic Roller`, `Prism Scout`, `Orbit Sprout`, `Nebula Knight`) with 12 Hz quantized stiff mode and smooth articulated mode.
- **HUD, Circular Minimap & Pause 3D Explored Automap**:
  - Size gauge vs goal, countdown timer, active power-up timers, Launch Star early-finish CTA, and GTA-style circular corner minimap driven by a shared `ExplorationGrid` fog-of-war tracker.
  - Pause (`Esc`/`P`/Gamepad `Start`/Minimap tap) switches the single WebGL canvas to a rotatable isometric 3D automap rendering **explored areas only**.
- **Power-Ups, Easter Eggs, VFX & Original Audio**:
  - 3 original power-ups (`Star Magnet`, `Hyper Bolt`, `Mega Bloom`) and 5 original CC0 video-game nod easter eggs (`Mystery Question Cube`, `Emerald Chaos Gem`, `Weighted Heart Cube`, `Voxel Relic Blade`, `Golden Tri-Shard`).
  - Material-aware Web Audio SFX, 4 original CC0 procedural Web Audio synth tracks (*Sunny Tatami Bounce*, *Clover Courtyard Waltz*, *Neon Lantern Funk*, *Constellation Parade*), and a privacy-safe client-only local music file loader (`URL.createObjectURL`, never leaves your device).

## Features (Phase 1 — Core Foundation)

- **Modular Monorepo Architecture**:
  - `@jeffscottward/katamari-schema` — Draft 2020-12 JSON Schemas (`v1.0.0`) for objects, levels, characters, ball skins, and packs + Ajv validator + `katamari-validate` CLI.
  - `@jeffscottward/katamari-controls` — Unified Katamari twin-stick tank controller mapping Gamepad API, Keyboard (single-hand WASD/Arrows & twin-stick differential), and Mobile Dual Touch Sticks, with Spin Charge Dash and 180° Hop-Over-Ball Flip.
  - `@jeffscottward/katamari-pack-starter` — 30 original CC0-1.0 low-poly GLTF 2.0 models across 4 size tiers (`2.8 cm` → `128 cm`), plus original stiff-rig pusher character (`Cosmic Roller`) and faceted core ball skin.
  - `@jeffscottward/katamari-level-living-room` — *Sunny Living Room* JSON level manifest with climbable book-ramp, raised table platform, veranda ledge, and 117 placed collectibles.
  - `@jeffscottward/katamari-engine` — Pure Three.js renderer + deterministic `1/60 s` headless physics simulation (size-gated pickup, local-space object attachment & lumpy composite shape growth, high-speed knock-off with re-pickup cooldown, ramp/ledge climbing, Katamari dynamic zoom camera, original Web Audio procedural SFX).
  - `@jeffscottward/katamari-web` — Responsive Vite web app with tactile size gauge HUD, dash meter, multi-touch dual sticks, bottom-corner version label, and Cloudflare Workers Static Assets config (`katamari.jeffscott.world`).

## Controls

| Action | Keyboard | Gamepad (Twin-Stick Tank) | Mobile Touch |
|---|---|---|---|
| Roll Forward / Back | `W`/`S` or `↑`/`↓` | Left + Right sticks forward/back | Left + Right virtual sticks |
| Turn / Pivot | `A`/`D`, `←`/`→`, or `W`+`↓` twin-stick | Differential Left/Right sticks | Differential Left/Right sticks |
| Crab Strafe | `A`+`←` / `D`+`→` | Both sticks left or right | Both sticks left or right |
| Spin Charge Dash | Hold `Shift` + release | Rapidly alternate L/R sticks or hold `RT`/`LT`/`A` | Hold `DASH` + release (or wiggle sticks) |
| 180° Hop-Over-Ball Flip | `Q`, `Space`, or `F` | `L3 + R3` or `Y`/`Triangle` | Tap `180°` |

## Adding a Custom Object Pack (Zero Engine Code Changes)

Every collectible is defined strictly by a validated JSON file + a self-contained GLTF 2.0 (`.gltf`/`.glb`) model:

```bash
# Validate any pack directory (schemas + GLTF 2.0 integrity + credits file)
pnpm validate:packs
# Or directly via the schema CLI:
pnpm --filter @jeffscottward/katamari-schema exec tsx src/cli.ts ./path/to/my-pack
```

Register your pack in `ContentRegistry.registerPack(myPackBundle)` or `ContentRegistry.registerObject(def, gltfAsset)` — no changes to `@jeffscottward/katamari-engine` are needed.

## Development & Verification

```bash
pnpm install
pnpm dev             # Start local dev server (http://localhost:5173)
pnpm validate:packs  # Validate all content packs against JSON Schema v1
pnpm typecheck       # Strict TypeScript check across all 6 workspace packages
pnpm lint            # ESLint (--max-warnings 0)
pnpm test            # Vitest unit & physics integration tests
pnpm build           # Build all workspace packages + Vite production bundle
pnpm test:e2e        # Playwright browser E2E (Keyboard, Gamepad API, Touch, 4 viewports)
pnpm deploy:cf       # Deploy apps/web/dist to Cloudflare (katamari.jeffscott.world)
```

## IP & Asset Licensing

All models, level layouts, and procedural Web Audio SFX in this repository are **100% original CC0-1.0 works**. No copyrighted Bandai Namco assets, music, textures, or models are included. See `CREDITS.md` and `LICENSE` inside each pack.
