# Katamari Web — Phase 1 Architecture & Design Plan

![Phase 1 Architecture Infographic](./assets/phase1-architecture.png)

## 1. Scope & Acceptance Criteria

Phase 1 (`game-katamari-1-core`) establishes the modular foundation for all four planned phases (core rolling → story/menus/maps/audio → multiplayer/ghosts/scores → npm mod packs/editor/customizer/realistic mode).

### Acceptance Checks
1. **Modular monorepo**: Separate npm workspace packages for `@katamari/schema`, `@katamari/controls`, `@katamari/engine`, `@katamari/pack-starter`, `@katamari/level-living-room`, and `@katamari/web`.
2. **Data-driven content**: Versioned JSON Schemas (Draft 2020-12) for objects, levels, characters, ball skins, and packs + `katamari-validate` CLI. Adding a new object via JSON + GLTF in a pack requires zero engine code changes.
3. **Core Katamari gameplay**: Rolling physics, size-gated pickup (`obj.size <= katamari.diameter * threshold`), stuck objects attached in katamari local space changing ball shape and composite collision bounds, cubic volume growth, hard-impact knock-off with re-collect cooldown, ramp/ledge climbing, and classic Katamari third-person camera.
4. **All platform controls**: Twin-stick tank Gamepad API, Keyboard (WASD/Arrows + twin-stick keys), and Mobile Dual Touch Sticks — all driving roll, turn, strafe, spin charge dash, and 180° hop-over-ball flip.
5. **Original IP & polish**: 100% original procedural GLTF 2.0 low-poly models (CC0-1.0) and original Web Audio procedural sound effects, Sunny Living Room level, bottom-corner version label (`v0.1.0`), GitHub Actions CI, and Cloudflare Workers Static Assets deploy config for `katamari.jeffscott.world`.
6. **Verification**: Unit tests, Playwright E2E tests (keyboard, emulated Gamepad API, touch), zero console errors, and headless Chrome screenshots across desktop (1440×900), tablet (1024×768), phone portrait (375×812), and phone landscape (812×375).

## 2. Package Boundaries (Built for Phases 1–4)

| Package | Responsibility | Zero-coupling boundary | Phase 2–4 extension points |
|---|---|---|---|
| `@katamari/schema` | Draft 2020-12 JSON Schemas (`v1`), TS types, Ajv validator, `katamari-validate` CLI | No Three.js, no DOM | Story missions, power-up tags, character rigs, ball skins, texture packs |
| `@katamari/controls` | Unified `ControlFrame` mapper for Gamepad, Keyboard, Touch + dash charge + 180° flip | Pure TS, mockable Gamepad/DOM adapters | Ghost input recording/playback (Phase 3), custom keybinds |
| `@katamari/pack-starter` | 28 original low-poly `.gltf` models (4 size tiers: 2.5 cm → 135 cm) + JSON definitions + default pusher & ball skin | Pure data + static GLTFs + `CREDITS.md` | Drop-in community npm packs (Phase 4) |
| `@katamari/level-living-room` | `level.json` defining Sunny Living Room geometry, climbable book-ramp & ledges, lighting, ~105 object placements | Pure JSON referencing object IDs | Level editor export target (Phase 4), story stage list (Phase 2) |
| `@katamari/engine` | `ContentRegistry`, headless `KatamariSimulation`, Three.js `KatamariScene`, `KatamariCamera`, Web Audio `SoundEngine` | Simulation is pure TS (runs in Node tests); renderer binds via clean snapshot/events | Multiplayer state sync & ghost balls (Phase 3), realistic material swap (Phase 4) |
| `@katamari/web` | Vite + TypeScript app, responsive arcade HUD, mobile dual-stick overlay, bottom-corner version badge, Cloudflare `wrangler.jsonc` | Thin UI shell over `@katamari/engine` | Splash/menus/minimap/3D pause map (Phase 2), asset browser (Phase 4) |

## 3. Core Gameplay Mechanics

### 3.1 Rolling, Turning & Twin-Stick Mapping
- Left stick `(lx, ly)` and right stick `(rx, ry)` compute:
  - `forward = (ly + ry) * 0.5`
  - `turn = (ly - ry) * 0.5` (plus smooth assist when single-stick/WASD turning)
  - `strafe = (lx + rx) * 0.5`
- Rolling quaternion updates each tick from horizontal displacement `Δp` on the ground plane:
  - `axis = normalize(up × Δp)`, `angle = |Δp| / effectiveRadius`
  - `q_new = quatFromAxisAngle(axis, angle) * q_old`

### 3.2 Size-Gated Pickup, Composite Shape & Growth
- Collectible condition: `obj.sizeCm <= katamari.diameterCm * (obj.pickupRatioOverride ?? 0.78)`.
- On pickup:
  - Compute local attachment offset `localPos = inv(q_katamari) * (objPos - katamariPos)` clamped to the katamari's current outer shell radius (`~0.86 * radius`) so objects embed firmly without floating.
  - Volume growth: `V_new = V_old + volumeFactor * (4/3 * π * (obj.sizeCm / 2)^3)` → `diameterCm = 2 * cbrt(3 * V_new / (4 * π))`.
  - **Shape modification**: Each stuck object contributes a local protrusion point `(localPos, localRadius)`. Each simulation step transforms top protrusions into world space to compute:
    1. **Lumpy rolling wobble** (vertical micro-lift & subtle roll-axis offset when big attached objects rotate underneath).
    2. **Composite bounding radius** used for pickup reach and hard-obstacle impact checks.

### 3.3 Hard-Impact Knock-Off & Climbing
- **Knock-off**: Hitting a room boundary wall or an unpickable (too-large) object with normal approach speed `>= knockOffThreshold` reflects velocity, triggers camera shake + bump SFX, and detaches 1–3 of the most recently attached objects with outward scatter velocity and a `1.5s` re-pickup cooldown, shrinking volume accordingly.
- **Climbing**: Room surfaces include `floor`, `ramp` (inclined plane with slope normal), and `platform` (elevated surface like the coffee table and veranda ledge). When rolling onto a ramp, ground elevation interpolates continuously along the slope. When contacting a step edge with `stepHeight <= effectiveRadius * 0.72`, the katamari smoothly climbs onto the platform; taller obstacles behave as solid walls.

### 3.4 Spin Charge Dash & 180° Hop-Over-Ball Flip
- **Spin Charge Dash**: Alternating left/right sticks in opposite directions (`ly * ry < -0.25` with sign flips) OR holding the dedicated Dash Charge input (`Shift` / Gamepad `RT` / Touch `DASH`) rapidly fills `dashCharge` `[0..1]`. Releasing above `0.35` (or hitting `1.0`) ignites a `1.4s` dash burst (`2.1x` max speed, `2.6x` acceleration, dynamic FOV kick, dust trail).
- **180° Quick Flip**: Pressing `L3+R3` (or `Y`/button 3) on Gamepad, `Q`/`Space` on Keyboard, or `180°` on Touch triggers a `0.28s` flip: the pusher hops in a parabolic arc over the ball while `facingYaw` and camera smoothly rotate by `π` radians.

## 4. Design Review Resolutions (Auto-Accepted)

Fresh-context Goldfish design review produced 9 `PROPOSE FIX` findings and 2 `NOTE`s; all 9 fixes are adopted directly into Phase 1 implementation:
1. **Fixed timestep & gravity**: Simulation uses a deterministic `1/60 s` fixed-step accumulator (clamping `dt <= 0.05 s`) with vertical velocity, gravity, and grounded transitions when rolling off elevated ledges.
2. **Quaternion & attachment fidelity**: Guard `|Δp| < 1e-6`, re-normalize `q_katamari` every step, use surface normal on ramps, and store both `localPos` and `localQuat` on pickup so stuck items preserve their exact world orientation.
3. **Knock-off guards**: Push ball out along contact normal on hard hit, enforce `0.4 s` knock-off cooldown, clamp ejected items inside room bounds outside composite radius, and floor katamari volume at `V_initial`.
4. **Manifest/Mesh split & self-contained GLTF**: All starter models are valid self-contained GLTF 2.0 `.gltf` files (embedded base64 binary buffer) so Vite hashing and npm packaging never break external `.bin` paths. `ContentRegistry` loads static JSON manifests identically in Node & Vite, delegating mesh loading to an injected `AssetResolver`.
5. **Control dead-zone & last-active-device arbitration**: Radial dead-zone rescaling (`0.15`–`0.95`), Gamepad Y inverted (`+1` = forward), and last-active-device priority so idle gamepad drift never overrides keyboard or touch.
6. **Charge vs tank-turn separation**: Wiggle-to-dash requires `>= 2` alternating opposite-stick sign flips within `0.45 s` (damping yaw while charging) so sustained tank turns never trigger accidental dash charge.
7. **Touch & keyboard ergonomics**: `touch-action: none` with `pointerId` tracking per stick/button; `preventDefault()` on `Space`/Arrow keys; non-conflicting single-hand WASD and twin-stick keyboard modes.
8. **Mod-ready Phase 2–4 schema hooks**: Objects support optional `volumeFactor`, `collisionBounds`, `sfxCategory`, and `pbrAsset` (Phase 4); levels support optional `objectives` (Phase 2), `multiplayerSpawns`, and `rngSeed` (Phase 3); elevated surfaces are solid step/ramp blocks in Phase 1 (optional underpass slabs in Phase 2).
9. **Minimal v1 schemas**: Character, ball-skin, and pack schemas ship in `v1.0.0` alongside object and level schemas.

## 5. Sandboxed Deployment Note
- Boat.dev sandbox does not hold `omarchy-rig` Cloudflare `wrangler` credentials.
- Phase 1 ships a complete, tested `apps/web/wrangler.jsonc` (Cloudflare Workers Static Assets free tier targeting `katamari.jeffscott.world`), `pnpm deploy:cf` script, and GitHub Actions CI.
- Live deployment from `omarchy-rig` is tracked via a linked follow-up card (`game-katamari-1-deploy`) filed on completion.
