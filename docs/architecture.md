# Architecture

How the code fits together, for people who want to change it. The design records of each phase have the reasons:
[core](./architecture-phase1.md), [story](./architecture-phase2.md), [online](./architecture-phase3.md), [mods](./architecture-phase4.md),
[modules in one repository](./architecture-modules.md).

## Layers

```mermaid
flowchart TD
  packs[packages/pack-* and packs/*: JSON + GLTF] --> schema
  schema[schema: types, validators, safety gate] --> mods[mods: .tgz files, storage]
  schema --> engine
  schema --> net[net: rooms, scores, ghosts]
  controls[controls: keyboard, gamepad, touch] --> engine[engine: simulation, renderer, audio]
  engine --> web[apps/web: screens]
  mods --> web
  net --> web
  net --> worker[apps/web/worker: rooms, leaderboard]
```

An arrow means "is used by". `schema` depends on nothing at run time. `mods` and `net` know nothing of Three.js or the page.

## Rules that hold everywhere

1. **Content is data.** A new object, level, character, skin, texture set or track needs no engine change. No pack content is ever run as code.
   The recorded music is the one exception: packs hold no audio files yet, so its list is `apps/web/src/soundtrack.ts`.
2. **One gate.** `validatePackFiles` in `schema` decides what a pack may contain. The build, `pnpm validate:packs`, the start of the game and the button for pack files all call it.
3. **The simulation is alone.** `KatamariSimulation` runs at fixed 1/60 s steps without a screen. It takes a level, a registry and input, and does not know the
   character, the ball skin or the visual style.
4. **One WebGL context.** Game, pause map, customizer stage, gallery pictures and the pickup card share one renderer.
5. **The server trusts nothing.** It checks each score and ghost against its own catalog of built-in levels.
6. **Pack text is text.** It reaches the page through `textContent` (`h` in `dom.ts`) or `escapeHtml`. The page allows no scripts from other origins and no `eval`.

## Where to look

| To change | Look at |
|---|---|
| what a file may contain | `packages/schema/schemas/v1/*.json`, then `pnpm generate:validators`, then `src/types.ts` |
| pack limits, reserved IDs | `packages/schema/src/limits.ts` |
| rolling, growth, power-ups | `packages/engine/src/sim/simulation.ts` |
| camera | `packages/engine/src/render/camera.ts` |
| looks of balls, characters, textures | `packages/engine/src/render/{ball-skin,character-style,surface-style}.ts` |
| sounds and music | `packages/engine/src/audio/`; the tracks: `apps/web/src/soundtrack.ts` ([design](./design/sound.md)) |
| controls | `packages/controls/src/controls.ts` |
| rooms and transports | `packages/net/src/transport.ts`, `apps/web/worker/room-do.ts` |
| score checks | `packages/net/src/anti-cheat.ts` |
| rules for packs in this repository | `checkRepoPacks` in `packages/schema/src/node.ts` |
| how `packs/*` get into the site | `apps/web/vite-repo-modules.ts` (build), `loadModules` in `apps/web/src/mods-service.ts` (start) |
| pack files of a player | `packages/mods/src/install.ts` (decides), `apps/web/src/mods-service.ts` (stores and registers) |
| pickup card | `apps/web/src/pickup-queue.ts` (what to show), `pickup-card.ts` (page), `packages/engine/src/render/item-stage.ts` (model); see [the design](./design/pickup-library.md) |
| collection | `apps/web/src/item-library.ts` (counts and saves), `library-screen.ts` (screen) |
| gallery, editor, customizer | `apps/web/src/*-screen.ts`; each is loaded when first opened. `thumbs.ts` makes the pictures of the gallery and the collection |
| title, play, pause and results screens | `apps/web/index.html`, `apps/web/src/main.ts` |

## Life of a pack in `packs/`

1. The build runs `checkRepoPacks`, stops when a pack breaks a rule, and writes each pack as `/assets/<id>-<hash>.tgz`.
2. At every start `ModsService` downloads these files, runs the gate again and registers the content next to that of the core packs. Nothing is stored.
3. When one does not load within 8 seconds, the game starts without it and the gallery says why.

The five core packs in `packages/` are different only in one point: `main.ts` imports them, so they are there before the first picture is drawn.

## Life of a pack file

1. `preparePackInstall` unpacks only data files, runs the gate and checks levels against the known objects. It changes nothing.
2. `ModsService` writes the files to IndexedDB and calls `game.addPack`. The registry takes the whole pack or nothing.
3. At the next start the gate runs again on the stored files. A pack that fails is listed as switched off with the reason.
4. A flag is set while mods load and cleared after 5 seconds or when the page closes. If it is still set at a start, the last one crashed, and the player's packs stay off once.

## Tests

| Command | Covers |
|---|---|
| `pnpm test` | schemas, every rule of the gate, pack files, the rules for `packs/`, simulation, looks, pickup card, saved collection, network protocol, score checks |
| `pnpm test:e2e` | the site in Chromium: controls, story, rooms with four clients, ghosts, modules, bad packs, editor, customizer, styles, pickup card, collection, four screen sizes |
| `E2E_BASE_URL=https://katamari.jeffscott.world pnpm test:e2e phase4` | the live site; tests never send a score there |

`window.__KATAMARI__` is the handle the browser tests use.
