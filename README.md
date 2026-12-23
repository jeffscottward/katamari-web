# Katamari Web

A modular, data-driven Three.js Katamari rolling-ball game built as an npm/pnpm workspace monorepo so every content pack (objects, levels, characters, ball skins) is a separately installable package defined in versioned JSON Schema + GLTF 2.0.

![Phase 1 Architecture](./docs/assets/phase1-architecture.png)

## Features (Phase 1 — Core Foundation)

- **Modular Monorepo Architecture**:
  - `@katamari/schema` — Draft 2020-12 JSON Schemas (`v1.0.0`) for objects, levels, characters, ball skins, and packs + Ajv validator + `katamari-validate` CLI.
  - `@katamari/controls` — Unified Katamari twin-stick tank controller mapping Gamepad API, Keyboard (single-hand WASD/Arrows & twin-stick differential), and Mobile Dual Touch Sticks, with Spin Charge Dash and 180° Hop-Over-Ball Flip.
  - `@katamari/pack-starter` — 30 original CC0-1.0 low-poly GLTF 2.0 models across 4 size tiers (`2.8 cm` → `128 cm`), plus original stiff-rig pusher character (`Cosmic Roller`) and faceted core ball skin.
  - `@katamari/level-living-room` — *Sunny Living Room* JSON level manifest with climbable book-ramp, raised table platform, veranda ledge, and 117 placed collectibles.
  - `@katamari/engine` — Pure Three.js renderer + deterministic `1/60 s` headless physics simulation (size-gated pickup, local-space object attachment & lumpy composite shape growth, high-speed knock-off with re-pickup cooldown, ramp/ledge climbing, Katamari dynamic zoom camera, original Web Audio procedural SFX).
  - `@katamari/web` — Responsive Vite web app with tactile size gauge HUD, dash meter, multi-touch dual sticks, bottom-corner version label, and Cloudflare Workers Static Assets config (`katamari.jeffscott.world`).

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
pnpm --filter @katamari/schema exec tsx src/cli.ts ./path/to/my-pack
```

Register your pack in `ContentRegistry.registerPack(myPackBundle)` or `ContentRegistry.registerObject(def, gltfAsset)` — no changes to `@katamari/engine` are needed.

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
