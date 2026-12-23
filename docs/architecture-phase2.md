# Katamari Web — Phase 2 Architecture & Design Plan (EGM Resolved)

![Phase 2 Architecture Infographic](./assets/phase2-architecture.png)

## 1. Goal & Acceptance Checks

Phase 2 (`game-katamari-2-story`) transforms the Phase 1 rolling sandbox into a complete, original single-player Katamari game while keeping all content modular in npm-installable JSON Schema + GLTF 2.0 packs for Phases 3 and 4.

### Acceptance Checks
1. **End-to-end game flow**: A new player navigates **Splash → Story/Mission Select (with Grand Architect Nova briefing + character pick) → Mission Play → Star Results** using Keyboard, Gamepad, or Mobile Touch.
2. **HUD & Exploration Maps**:
   - HUD shows katamari size vs goal, countdown timer, active power-up timers, Launch Star CTA once goal is met, and a GTA-style circular corner minimap showing explored footprint, surfaces, and nearby color-coded blips.
   - Pause (`Esc`/`P`/Gamepad `Start`/HUD button) freezes simulation and switches the single WebGL canvas to an interactive rotatable isometric 3D automap rendering **explored areas only** (zero fog leakage).
3. **Characters, Power-Ups, Easter Eggs, VFX & Audio**:
   - 4 original CC0 low-poly characters built as multi-node hierarchical GLTF 2.0 rigs (`Root → Hips → { Torso → [Head, LeftArm, RightArm], LeftLeg, RightLeg }`) driven by `CharacterAnimator` (12 Hz quantized stiff mode + smooth articulated mode + graceful single-mesh fallback).
   - 3 original power-ups (`magnet`, `turbo`, `size-surge`) with GLTF 2.0 models, simulation modifiers, VFX auras, SFX, and HUD timers.
   - 5 original CC0 video-game nod easter eggs (`easter-egg` tag, golden sparkle, discovery chime, tracked in results & `localStorage`).
   - Material-aware original Web Audio SFX (12+ event types, deterministic pre-mute audio log), 4 original CC0 Web Audio procedural synth tracks, and a client-only local-file audio loader (`URL.createObjectURL`, never uploaded).
4. **Licensing, Quality & Live Verification**:
   - Every shipped asset has CC0-1.0 licensing and a `CREDITS.md` entry.
   - **Implementation Gate**: `pnpm validate:packs`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `pnpm test:e2e`, plus desktop (`1440×900`), tablet (`1024×768`), phone portrait (`375×812`), phone landscape (`812×375`) screenshots (with HUD non-overlap assertions) and a short gameplay showcase video.
   - **Deploy Gate**: Deploy CI-green merged commit to `https://katamari.jeffscott.world` via `wrangler` on `omarchy-rig` and verify live desktop + 375 px phone captures.

## 2. Package Boundaries & Backward-Compatible Schema v1.0.0 Extensions

Zero breaking changes to `@katamari/pack-starter` or `@katamari/level-living-room`. All schema additions are optional under `schemaVersion: "1.0.0"`.

| Package | Phase 2 Additions | Zero-Coupling Invariant |
|---|---|---|
| `scripts/lib/gltf-builder.mjs` | Extracted shared GLTF 2.0 embedded-buffer `MeshBuilder` + `toHierarchicalGltf()` emitting named joint nodes with proper pivots. | Pure Node build helper; zero runtime dependency. |
| `@katamari/schema` | Optional `powerUp` (`kind`, `durationSec` `[1..30]`, `strength?` `[0.5..2.0]`) and `easterEgg` (`nod`, `hint?`; cross-checked against `tags` containing `"easter-egg"`) on `object.schema.json`; optional `story` (`chapter`, `order`, `musicTrackId`, `briefing[]`, `successLine`, `retryLine`) on `level.schema.json`; optional `bio` on `character.schema.json`. Root `validate:packs` includes `../../packages/pack-story`. | Pure JSON Schema + Ajv + TS types; no Three.js, no DOM. |
| `@katamari/controls` | `setGameplayEnabled(enabled: boolean)` (suppresses `preventDefault` and latches held buttons on menu→play transitions) + `pollUiActions(dtSec)` (Gamepad D-pad/left-stick repeat nav, `A` confirm, `B` back, `X` launch star, `Start` pause, right-stick automap orbit & trigger zoom). | Pure TS, mockable Gamepad/DOM adapters. |
| `@katamari/pack-starter` | Upgrade `models/cosmic-roller.gltf` (and regenerated `src/gltf-assets.json`) to canonical hierarchical multi-node rig (`Root → Hips → { Torso → [Head, LeftArm, RightArm], LeftLeg, RightLeg }`). | Synced on-disk GLTF + embedded JSON, validated by unit test. |
| `@katamari/pack-story` *(new npm package)* | 3 original stiff-rig characters (`story:prism-scout`, `story:orbit-sprout`, `story:nebula-knight`), 3 power-up GLTF objects (`story:power-magnet`, `story:power-turbo`, `story:power-bloom`), 5 easter-egg GLTF objects (`story:egg-mystery-block`, `story:egg-prism-gem`, `story:egg-heart-cube`, `story:egg-block-blade`, `story:egg-tri-shard`), 10 original themed collectibles, and 3 story levels (`story:sunbeam-study`, `story:clover-courtyard`, `story:starlight-market`, ~55–75 placements each reusing `@katamari/pack-starter` objects) + `CREDITS.md` & `LICENSE`. | Validated by `katamari-validate`; cross-pack resolvability & S-rank volume solvability verified in Vitest. |
| `@katamari/engine` | `ExplorationGrid` (pure TS fog-of-war grid + pre-baked per-cell surface elevation/color), `CharacterAnimator` (hierarchical stiff/articulated solver + fallback), power-up physics & mission lifecycle/grading in `KatamariSimulation`, single-renderer Pause 3D Isometric Automap (`automapScene` + `OrthographicCamera` inside `KatamariSceneRenderer`), dynamic level bounds grid/shadow frustum, unified single-`AudioContext` `SoundEngine` (12+ events, material-aware, pre-mute `audioLog`) + `MusicPlayer` (4 procedural CC0 loops + safe local-file loader), and full `KatamariGame` lifecycle (`loadMission`, `setCharacter`, `setMode`, `finishMissionNow`). | Simulation, `ExplorationGrid`, and grading run headless in Vitest. |
| `@katamari/web` | 5-screen state machine (`splash` → `select` → `playing` ↔ `paused` → `results`) + 2 dismissible modals (`options`, `credits`) + Phase 3 multiplayer preview dialog; GTA-style circular minimap canvas; Pause 3D automap orbit controls; kinetic VFX popups, speed lines, confetti; `v0.2.0` bottom-corner version badge (from bumped `package.json`). | Thin UI shell driving `KatamariGame` public API. |

## 3. Subsystem Contracts (EGM-Resolved)

### 3.1 ExplorationGrid, Circular Minimap & Single-Renderer 3D Pause Automap
- **`ExplorationGrid`** (owned by `KatamariSimulation`, reset in `simulation.reset()`):
  - `cellSizeM = 0.8`, `cols = Math.ceil((maxX - minX) / cellSizeM)`, `rows = Math.ceil((maxZ - minZ) / cellSizeM)`.
  - Pre-bakes per-cell `{ topY, color, kind }` at cell centers `(minX + (c + 0.5) * cellSizeM, minZ + (r + 0.5) * cellSizeM)` using `sampleGround()` on level load.
  - Marks cells within `revealRadiusM = Math.max(2.8, compositeRadiusM * 4.5 + 1.8)` as explored (`Uint8Array` value `1`), incrementing `exploredVersion` only on newly explored cells.
  - Exposes `isPointExplored(x, z)`, `exploredCount`, `totalCells`, `exploredRatio`, `exploredVersion`. Only scalar stats go onto `KatamariSnapshot` (no 60fps array copies).
- **Circular Corner Minimap (2D Canvas)**:
  - Reads `ExplorationGrid` directly; draws explored cell footprint + surface color accents + compass `N` ring + player arrow.
  - Rotates using `cameraController.currentYaw` (or north-up toggle in Options): world delta `(dx, dz)` projects to `radarX = dx * cos(yaw) - dz * sin(yaw)` (`+X` right), `radarY = dx * sin(yaw) + dz * cos(yaw)` (`-Y` up = `-Z` forward).
  - Blips filtered strictly by `item.state === 'world' && exploration.isPointExplored(x, z)`: pickable (`#4ade80`), too big (`#94a3b8`), power-up (`#22d3ee` diamond), easter egg (`#facc15` star).
  - Mobile placement: bottom-center (`88px` on `375×812`, `80px` on `812×375`) clear of both virtual thumbsticks; desktop: bottom-left (`144px`).
- **Pause 3D Isometric Automap (Single `WebGLRenderer`)**:
  - Uses the **existing** `KatamariSceneRenderer.renderer` (1 WebGL context total, zero context churn) by rendering a dedicated `automapScene` + `THREE.OrthographicCamera` whenever `mode === 'paused'`.
  - Renders **strictly explored cells only** via per-cell `InstancedMesh` extruded holographic prisms (height `max(0.08, cell.topY + 0.12)`, tinted by surface kind) plus glowing explored perimeter wall strips, explored world-item pins, and a pulsing player katamari beacon. Unexplored cells are absent (dark void, zero fog leakage).
  - Interactive orbit (pointer drag, touch drag, Arrow keys, Gamepad right stick) adjusts `azimuthRad`, `elevationRad` (`0.42..1.28`), and `zoom` (`0.6..2.2`), plus Reset View button.

### 3.2 Hierarchical Stiff-Rig Characters (`CharacterAnimator`)
- Canonical GLTF 2.0 hierarchy: `Root` (feet at `y = 0`, facing `+Z` matching Phase 1 `rotation.y = Math.PI` wrapper) → `Hips` (hip pivot) → `{ Torso → [Head, LeftArm, RightArm], LeftLeg, RightLeg }`.
- Upper-body lean pitches `Torso` without moving `LeftLeg`/`RightLeg` hip pivots (feet stay planted).
- `CharacterAnimator` integrates `stridePhase += dt * strideFreq(speedMps)`, quantizing limb poses to `12 Hz` (`Math.floor(phase * 12) / 12`) in `'stiff'` mode while keeping root translation and the `0.28s` 180° flip smooth at 60fps.
- Pose precedence: `flip > victory (missionEnded && success, or 1.2s burst on goalReachedEver) > dash/turbo > dashCharge > roll > idle`.
- Graceful fallback to Phase 1 whole-model bob/waddle if a custom GLTF omits named rig nodes.

### 3.3 Power-Ups & Easter Eggs
- `WorldItemState.state` extended to `'world' | 'stuck' | 'consumed'`. Power-ups (`Boolean(def.powerUp)`) transition to `'consumed'` on touch, hide their mesh in `scene.ts`, and are excluded from `totalItems`/`collectedCount`/`stuckOrder`.
- Concurrent `activePowerUps: Map<PowerUpKind, ActivePowerUp>` on `KatamariSimulation`; re-pickup refreshes `remainingSec = Math.max(remainingSec, durationSec)`. Cleared on `reset()` and `missionEnded`.
- **Magnet**: Damped velocity attraction (`lerp(vel, dir * pullSpeed, 1 - exp(-8 * dt))`, cap `Math.max(4.5, ballSpeed + 2.5)`) on `'world'` non-power-up items with `pickupCooldownSec <= 0`, `sizeCm <= effectiveLimit`, `dist <= Math.max(2.5, compositeRadiusM * 5.2)`, `|dy| <= Math.max(0.85, compositeRadiusM * 2.5)`, clamped to level bounds and ground height.
- **Turbo**: Caps combined speed multiplier at `Math.min(2.45, baseMult + 0.35)`, boosts `knockOffThreshold` by `1.45x` to prevent self-knockoff on wall grazes, and applies `1.25x` step-climb tolerance via a single shared `getMaxStepClimbM(onRamp)` used by both `sampleGround()` and `resolvePlatformSteps()`.
- **Size Surge (`size-surge`)**: Effective pickup ratio `Math.max(baseRatio, Math.min(1.0, baseRatio * (strength ?? 1.28)))`.
- **Easter Eggs**: Tracked in `discoveredEasterEggIds: Set<string>` per mission (and persisted in `localStorage`); discovery emits `easterEgg` once per unique `objectId` per run and is never revoked on knock-off.

### 3.4 Story Campaign, Mission Lifecycle & Grading
- **3 Story Missions in `@katamari/pack-story`** (guided by original mentor **Grand Architect Nova**):
  1. Chapter 1: `story:sunbeam-study` — *Sunbeam Study* (`12 cm → 55 cm`, `180 s`, Track 1)
  2. Chapter 2: `story:clover-courtyard` — *Clover Courtyard* (`16 cm → 90 cm`, `210 s`, Track 2)
  3. Chapter 3: `story:starlight-market` — *Starlight Night Market* (`20 cm → 130 cm`, `240 s`, Track 3)
  - Plus untouched `level:living-room` (*Sunny Living Room*, `12 cm → 100 cm`, `300 s`) available in Free Roll / Mission Select.
- **Lifecycle**:
  - `KatamariGame` explicit `GameMode = 'attract' | 'playing' | 'paused' | 'ended'`.
  - Simulation ticks strictly when `mode === 'playing'` and `!missionEnded`. Pausing flushes controls, fixed-step accumulator, and one-shot latches; RAF keeps `lastTimestampMs` fresh so resuming has zero delta spike.
  - Split `goalReachedEver` (one-time fanfare) from `goalCurrentlyMet` (`diameterCm >= targetDiameterCm`, governs Launch Star CTA and pass/fail).
  - Mission ends when `timeRemainingSec <= 0` OR player activates **Launch Star!** (`finishMissionNow()`, valid when `goalCurrentlyMet && !missionEnded`).
- **Grade Scale** (`'S' | 'A' | 'B' | 'C' | 'TRY_AGAIN'`):
  - `< 1.00x` target → `TRY_AGAIN`
  - `>= 1.00x` → `C`, `>= 1.15x` → `B`, `>= 1.30x` → `A`, `>= 1.45x` (or `>= 1.25x` with `>= 1` Easter Egg found) → `S`.
- `simulation.getResultsSummary()` returns deterministic `MissionResultSummary` (`topItems` = top 5 stuck items by `sizeCm` desc, `easterEggsFound`, `exploredRatio`, `grade`, `nextMissionId`).

### 3.5 Unified Audio (`SoundEngine` + `MusicPlayer`)
- Single lazily-unlocked `AudioContext` owned by `SoundEngine` with `masterGain`, `sfxGain`, `musicGain`, persisted to `localStorage` (`katamari:audio:v1`, wrapped in `try/catch`).
- `SoundEngine` handles material-tuned `pickup` (using existing `ev.sfxCategory`), `bump`, `knockoff`, `dashCharge`, `dash`, `flip`, `powerUpStart`, `easterEgg`, `milestone` (high-water `+10 cm` steps), `timerWarning` (deduped once per integer second `10..1`), `goalReached`, `missionComplete`, `uiClick`, `uiConfirm`, `uiPause`.
- Bounded `audioLog` ring buffer (`max 128`) records every event key **before** checking mute/`ctx.state` for deterministic headless E2E checks.
- `MusicPlayer` drives 4 original CC0 procedural tracks through one shared lookahead step-sequencer (with `nextNoteTime` catch-up clamping after tab sleep) AND supports local audio files via `<input type="file" accept="audio/*" multiple>` + `URL.createObjectURL` + `HTMLAudioElement` (mutually exclusive with synth, safe error fallback, revoked cleanly on remove/dispose, never stored in `localStorage`).

### 3.6 Screen State Machine & Public API
- **5 Screens**: `splash` → `select` (Mission cards + Character roster + Nova briefing) → `playing` ↔ `paused` (3D isometric explored automap + compact controls) → `results`.
- **Modals**: `options` (reachable from `splash` or `paused` via `returnScreen` without unpausing), `credits` (full CC0 credits), `multiplayer` (Phase 3 preview dialog).
- **`KatamariGame` API**: `loadMission(levelId, characterId?, mode?)`, `setCharacter(characterId)`, `setMode(mode)`, `finishMissionNow()`, `getExplorationGrid()`, `getResultsSummary()`, `getAutomapState()`, `orbitAutomap(dAz, dEl, dZoom)`, `resetAutomapView()`.
- **`window.__KATAMARI__` Test Contract**: Preserves Phase 1 methods (`version`, `getSnapshot`, `reset`, `setTouchOverlayVisible`, `stepManual`) + adds `getScreen`, `startMission`, `togglePause`, `finishMissionNow`, `getExplorationStats`, `getAutomapState`, `getAudioLog`, `selectCharacter`, `getResultsSummary`.

## 4. EGM Review Resolution Summary
Consolidated fresh-context Goldfish review (`egm-zoom-out`, `egm-design`, `egm-implementation-readiness`) produced 13 consolidated actionable resolutions (zero ESCALATE findings); all PROPOSE FIX items and both major architecture improvements (single-renderer Pause 3D automap + per-cell instanced fog-of-war + `Root → Hips → Torso` rig + unified `AudioContext` + `KatamariControls` menu gating) were auto-accepted into this specification before implementation.
