# Pickup card and collection

- **Author:** jeffscottward
- **Status:** Proposed
- **Date:** 2026-12-23

![Before: a line of text at each pickup. After: a turning model with name and size, and a collection that stays on the device](../assets/pickup-library-before-after.png)

![A pickup goes to the corner card and to the collection, which is saved in batches](../assets/pickup-library-flow.png)

## Overview

When the ball picks something up, a card below the size gauge shows the item's own 3D model, slowly turning, with name, size and points. Every kind of
item ever collected is kept on the device. A screen named **Collection**, opened from the title screen and from the pause screen, shows all kinds of items:
found ones with picture, name, count and levels, the others as a shape without a name, and how many are found.

## The problem

A pickup was one line of text for two seconds. A player could not see what stuck to the ball, and nothing remained after a run except a grade. The levels
hold 107 kinds of items, and there was no reason to look for them.

## Goals

- At a pickup, the model, name and size are visible within one frame when the card is free, at desktop size and at 375 px width.
- Several pickups per second never flicker: each card stays at least 550 ms, and the card then shows the newest item. First finds take their turn first.
- The card covers no control, no other HUD part and not the ball, and paints no background. A soft white glow behind the model is allowed.
- The collection survives a reload, a pack that is missing for a while, two open tabs and damaged data.
- The collection works with touch, keyboard and gamepad. A paused mission stays as it was; an online match goes on.
- No measurable frame rate loss: at most 0.5 ms more in the median frame time on the test machine, no new frame above 50 ms, and no picture taken during play.

## Non-goals

- Level layout and the look of item models. Another change works on those.
- Accounts, sync between devices, rewards for a complete collection, search and filters.
- Counting pickups from before this version. They were never recorded.
- Secrecy. The Gallery is the catalog of packs and still shows every object. The shapes are an invitation, not a lock.

## What counts

| Case | Rule |
|---|---|
| kind of item | one object ID |
| total | kinds that stand in at least one level that is loaded now, and kinds the player already has |
| power-ups and relics | count like other items; a relic counts once although it sends two events |
| knocked off and rolled up again | once per run; a restart begins a new run |
| pickup that an online room gives to another player | taken back |
| test play from the level editor | shown on the card, not counted |
| item whose pack is missing | stays saved, is not shown and not in the total |

## User journeys

1. **Given** a running mission, **when** the ball picks up a jam jar, **then** the card shows a turning jam jar, "Jam Jar" and "12.0 cm · +12 pts", and "New!" if it is the
   first one ever, else how many the player has collected in all games ("×4").
2. **Given** a paused mission, **when** the player opens Collection, looks at an item and presses Escape, B or Back, **then** the pause screen is there with the same
   ball, clock and points.
3. **Given** a saved collection, **when** the page is loaded again, **then** Collection shows the same items and counts.

## Technical plan

### The card: a second small pass in the same canvas

`ItemStage` in the engine holds a small scene with fixed lights, a camera and the models of all items of the level. After the game is drawn, it sets a scissor
rectangle, clears only the depth there and draws the model over the game. That is one draw call for most items plus one for the glow. Nothing is loaded at a pickup:

- The models share the geometry that the level already has on the GPU. Materials are copies, because three.js stores the light setup per material, and one material in
  two scenes would be set up again twice in every frame.
- At the end of level loading, and after a change of the visual style, all models are drawn once into one pixel. `renderer.compile` alone is not enough: browsers finish
  a shader at its first draw. Measured in a 6 s roll in Buttonhook City: the card builds no shader during play.
- That measurement showed that the ring and dust effects of a pickup built their shaders again each time, because the last material was freed. They are reused now: 2 shaders
  in the same roll instead of 5.
- In the realistic style the card shows the photo look, as in the level.

The page measures an empty box (`#pickup-model`) and hands its rectangle to the engine. CSS therefore decides the place on each screen size. The page only changes
when the card changes.

`PickupQueue` decides what to show. It has no clock of its own: the time is an argument, so tests can run it.

### The collection: a layer, not a screen

Collection opens as a modal, like Options. `currentScreen` stays `splash` or `paused`, so the mission, an online match and an editor test play do not notice it.
While it is open, the engine draws only the selected item instead of the title backdrop or the pause map, and CSS hides the screens below. When an online match ends, the
modal closes and the results appear. Its code is loaded when it is first opened.

The grid reuses the pictures of the Gallery (`thumbs.ts`, moved out of `gallery-screen.ts`). They are made for cards that scroll into view, one per frame. A
shape is the same picture with a CSS filter.

### Stored data

`localStorage`, key `katamari:library:v1`:

```json
{ "items": { "bundlebop:jam-jar": { "count": 4, "stages": [{ "id": "bundlebop:buttonhook-city", "name": "Buttonhook City" }] } } }
```

`stages` lists up to 12 levels in the order in which the item was found there. The name is kept for levels that are gone later. The class keeps the changes since the last save and adds
them to what is stored at that moment, so two tabs do not erase each other's finds. It saves 0.8 s after the first unsaved pickup, when play stops, and when the page is hidden. If
saving fails, the finds stay in memory and the screen says so. Entries that cannot be read are left out one by one.

```text
simulation event -> updateHud -> ItemLibrary.collect -> (0.8 s) localStorage
                              -> PickupQueue -> PickupCard: text in the page, rectangle to the engine
                                             -> ItemStage: model in the canvas
Collection modal -> ItemLibrary.get, registry (all items and levels) -> grid, ItemStage (alone)
```

## Alternatives considered

- **A picture of each item instead of a model.** Taking one reads pixels back from the GPU and encodes a PNG, which stops the game for milliseconds, and it does not turn.
- **A second WebGL canvas for the card.** Phones allow few contexts, and every model would be on the GPU twice. The architecture has the rule "one WebGL context".
- **Collection as a tab of the Gallery.** The Gallery can remove packs and start levels, which must not happen over a paused mission, and authors need to see all objects.
- **Collection as a screen like the Gallery.** Those screens end the mission and return to the title.
- **IndexedDB.** It keeps more data and has transactions, but the whole collection is about 15 KB, and `localStorage` can be written while the page closes.

## Risks

| Risk | What limits it |
|---|---|
| frame time on weak phones | one small pass; measured on the rig, not on a real phone |
| a pack author renames an object ID | it counts as a new item; IDs are permanent, as for scores |
| a crash | loses at most 0.8 s of finds |
| rollback | the old version ignores the new key; no data changes |

---

## Detailed implementation plan

| File | Change |
|---|---|
| `packages/engine/src/render/item-stage.ts` (new) | `ItemView { objectId, rect, alone?, silhouette? }`; `ItemStage`: `add`, `getModel`, `warmUp`, `show`, `ready`, `spin`, `render`, `evict`, `dispose` |
| `packages/engine/src/render/scene.ts` | fills the stage in `loadLevel`, reuses effect materials, styles its models in `applyPhotoLook`, warms it up in `applyVisualStyle`, draws it in `sync`; `renderAttract` and `renderAutomap` draw it alone when asked; `showItem`, `spinItem`, `getShownItemId` |
| `packages/engine/src/game.ts`, `index.ts` | `showItem`, `spinItem`; the right stick turns the item; exports |
| `apps/web/src/pickup-queue.ts` (new) | `PickupInfo`, `PickupQueue`: `push(info, nowMs)`, `tick(nowMs)`, `clear()`, `current` |
| `apps/web/src/pickup-card.ts` (new) | `PickupCard`: writes the text and places the model |
| `apps/web/src/item-library.ts` (new) | `ItemLibrary`: `collect`, `revoke`, `startRun`, `get`, `save`, `isSaved`; `parseLibrary` |
| `apps/web/src/library-screen.ts` (new) | `createLibraryScreen(root, { game, mods, library, close })` returns `open`, `close`, `move(dir)` |
| `apps/web/src/thumbs.ts` (new), `gallery-screen.ts` | picture queue shared by both; one picture per frame |
| `apps/web/src/main.ts` | `recordPickup`, modal `library`, run start when the mission clock falls, saving; the pickup toast and the floating pickup text go away |
| `apps/web/index.html`, `style.css`, `mods.css` | card, buttons on title and pause, modal |
| `packages/schema/src/node.ts` | `isReadableItemName`; `checkRepoPacks` refuses placeholder names, so the build and CI do too |
| `scripts/capture-library.mjs` (new) | screenshots on a real GPU |
| `docs/play.md`, `architecture.md`, `make-packs.md` | the new screen, files and name rule |
| tests | `apps/web/tests/pickup-queue.test.ts`, `item-library.test.ts`, `packages/schema/tests/pack-rules.test.ts`, `e2e/library.spec.ts` |

### Verification

- `pnpm validate:packs`, `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:e2e`.
- `e2e/library.spec.ts`: the card at 375x812, 812x375 and 1440x900 against every HUD part with the longest names; the collection from pause, after a reload, with keyboard and gamepad.
- Frame times on a real GPU without a frame limit: the version before and this one in turn, four rounds of 12 s each in Buttonhook City at 1440x810.
- `node scripts/capture-library.mjs <url> <folder>`: screenshots at three sizes, also on the live site after the deploy.
