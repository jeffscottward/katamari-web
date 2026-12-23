# Pickup card and collection

- **Author:** jeffscottward
- **Status:** Implemented
- **Date:** 2026-12-23

![Before: a line of text at each pickup. After: a turning model with name and size, and a collection that stays on the device](../assets/pickup-library-before-after.png)

![A pickup goes to the corner card and to the collection, which is saved in batches](../assets/pickup-library-flow.png)

## Overview

Bundlebop is a browser game: a ball rolls through levels, and items stick to it. Levels and items come from packs. ([How to play](../play.md) explains power-ups, relics,
online rooms and the level editor.) When the ball picks something up, a card below the size gauge shows the item's own 3D model, slowly turning, with name, size and points. It replaces
the text line and the floating text of a pickup; messages about goals, relics, power-ups and knock-offs stay. Each kind of item that counts is saved in this browser. A screen named **Collection**, opened from the title screen and from the pause screen, shows all kinds of items:
found ones with picture, name, count and levels, the others as a shape without a name, and how many are found.

## The problem

A pickup was one line of text for 1.9 seconds, with no picture of the item. After a run the game kept the best grade, the best size and the story relics, but no
record of the other items. 107 kinds of items stand in the levels of the game (counted in the level files on 2026-12-23).

## Goals

- At a pickup, the model, name and size are visible within one frame when the card is free, at desktop size and at 375 px width.
- Several pickups per second do not flicker. Each card stays at least 550 ms and goes away 2.6 s after it appeared or its count changed. When it is free, the oldest waiting first find comes
  next, else the newest pickup; the pickups between are only recorded. At most three first finds wait; of more, the oldest are only recorded. So the card is never more than about 2 s behind the ball. Pickups of an online match behind the pause screen are recorded, not shown.
- The card covers no control, no other HUD part and not the ball, and paints no background. A soft white glow behind the model is allowed.
- The collection survives a reload, a pack that is missing for a while and two open tabs. Damaged entries are dropped, readable ones are kept.
- The collection works with touch, keyboard and gamepad. A paused mission stays as it was; an online match goes on.
- At most 0.5 ms more in the median frame time on the test machine (Linux, real GPU, headless Chrome), no new frame above 50 ms while rolling, and no picture taken
  while the player steers the ball.
- Every item has a name a player can read, because the game now shows it at each pickup. `pnpm validate:packs` and the build refuse others in the packs of this
  repository. Packs that a player adds from a file are not refused.

## Non-goals

- Level layout and the look of item models. Another change works on those.
- Accounts, sync between devices, rewards for a complete collection, search and filters.
- Counting pickups from before this version. Only story relics were saved; those are taken over at the first start of this version, with count 1 and no level.
- Secrecy. The Gallery is the catalog of packs and still shows every object.

## What counts

| Case | Rule |
|---|---|
| kind of item | one object ID |
| total | kinds from loaded packs that stand in at least one level, or that the player already has. "Found" uses the same set |
| power-ups and relics | count like other items; a relic counts once although it sends two events |
| knocked off and rolled up again | once per run; a restart begins a new run |
| online pickup that the room refuses, because another player was first | shown and counted at once, and taken back when the refusal arrives, also after saving: the count falls by one, at zero the item is unknown again. A level stays in the list when others of the kind were collected |
| test play from the level editor | shown on the card, not counted |
| item whose pack is missing | stays saved, is not shown and not in the total |

## User journeys

1. **Given** a running mission, **when** the ball picks up a jam jar, **then** the card shows a turning jam jar, "Jam Jar" and "12.0 cm · +12 pts", and "New!" if it is the
   first one ever, else how many the player has collected in all games ("×4", from the second on).
2. **Given** a paused mission, **when** the player opens Collection, looks at an item and presses Escape, B or Back, **then** the pause screen is there with the same
   ball, clock and points.
3. **Given** a saved collection, **when** the page is loaded again, **then** Collection shows the same items and counts.

## Technical plan

### The card: a second small pass in the same canvas

`ItemStage` in the engine holds a small scene with fixed lights, a camera and the models of the items of all levels played since the start (a model adds only its materials; the geometry stays loaded anyway). After the game is drawn, it sets a scissor
rectangle, clears only the depth there and draws the model over the game. That is one draw call for most items plus one for the glow. Nothing is loaded at a pickup:

- The models share the geometry that the level already has on the GPU. Materials are copies, because three.js stores the light setup per material, and one material in
  two scenes would be set up again twice in every frame.
- All card models are drawn once into one pixel at the end of level loading and after a change of the visual style, so a pickup builds no shader.
- In the realistic style the card shows the photo look, as in the level.

The page measures an empty box (`#pickup-model`) when the card or the window size changes and hands its rectangle to the engine. CSS therefore decides the place on
each screen size.

`PickupQueue` decides what to show. It has no clock of its own: the time is an argument, so tests can run it.

### The collection: a layer, not a screen

Collection opens as a modal, like Options. `currentScreen` stays `splash` or `paused`, so the mission, an online match and an editor test play do not notice it.
While it is open, the engine draws only the model of the selected item, as a flat shape when it is not found, instead of the title backdrop or the pause map, and CSS hides the
screens below. An item of another level is loaded when it is selected, by the loader and cache that levels and the Gallery use; until then its place is empty. If its model does not load, the place stays
empty and the text is still there. When an online match ends, the
modal closes and the results appear. Its code is loaded when it is first opened; when the player has gone on meanwhile, it does not open, and when it fails, a message says so and the next try loads again.

The grid reuses the pictures of the Gallery (`thumbs.ts`, moved out of `gallery-screen.ts`). They are made for cards that scroll into view. The Gallery made them one after the other; now there is also one frame between two. In an online match this can
cost single frames while the player looks at the collection, not at the ball. A
shape is the same picture with a CSS filter.

### Stored data

`localStorage`, key `katamari:library:v1`:

```json
{ "items": { "bundlebop:jam-jar": { "count": 4, "stages": [{ "id": "bundlebop:buttonhook-city", "name": "Buttonhook City" }] } } }
```

`stages` lists up to 12 levels in the order in which the item was found there. The name is kept for levels that are gone later. The class keeps the changes since the last save and adds
them to what is stored at that moment, so two tabs do not erase each other's finds. (Two tabs that save in the same millisecond could; that is accepted.) It saves 0.8 s after the first unsaved pickup, when play stops, and when the page is hidden. If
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
- **The existing `Showroom`.** It is a stage for characters in the customizer: a game mode of its own, the whole canvas, an opaque background, a floor and a fixed camera distance.
  Every part would need a switch.
- **IndexedDB.** It keeps more data and has transactions, but all 107 items take about 15 KB with one level each and at most about 95 KB with 12, and `localStorage` can be written while the page closes.

## Risks

| Risk | What limits it |
|---|---|
| frame time on weak phones | accepted: one small pass, measured only on the test machine, not on a real phone |
| names from packs or from edited storage | shown only as text nodes, never as HTML; type checked when read |
| storage blocked or full | finds last until the page closes, and the screen says so |
| a pack author renames an object ID | it counts as a new item; IDs are permanent, as for scores |
| a crash | loses at most 0.8 s of finds when saving works |
| the player clears the browser data | the collection is gone, like all saved progress |
| rollback | the old version ignores the new key; no data changes |

---

## Detailed implementation plan

Order, each step with its check: (1) name rule and its tests, (2) queue and stored data with unit tests, (3) `ItemStage` and engine calls, typecheck, (4) card, checked with
screenshots, (5) collection, browser tests, (6) frame times, docs.

| File | Change |
|---|---|
| `packages/engine/src/render/item-stage.ts` (new) | `ItemView { objectId, rect, alone?, silhouette? }`. `rect` is in CSS pixels from the top left corner of the canvas; `alone` draws no game behind the item; `silhouette` draws one flat color. `ItemStage`: `add`, `getModel`, `warmUp`, `show`, `ready`, `spin`, `render`, `evict`, `dispose` |
| `packages/engine/src/render/scene.ts` | `loadLevel` fills the stage; `applyPhotoLook` (new, taken out of `applyVisualStyle`) styles its models; `applyVisualStyle` warms it up in both styles; `sync` draws it; `renderAttract` and `renderAutomap` draw it alone when asked; `evictModels` drops its models before their geometry is freed; new `showItem`, `spinItem`, `isItemAlone`, `getShownItemId`. Effects: materials of ended rings and puffs are reused and freed only in `dispose`. Freeing the last one dropped its shader, and the next pickup built it again (5 shader builds in a 6 s roll before, 2 now) |
| `packages/engine/src/sim/simulation.ts` | the power-up event has a size; a refused pickup also takes its relic back |
| `packages/engine/src/game.ts`, `packages/engine/src/index.ts` | `showItem`, `spinItem`; the right stick turns the item; exports |
| `apps/web/src/pickup-queue.ts` (new) | `PickupInfo`, `PickupQueue`: `push(info, nowMs)`, `tick(nowMs)`, `clear()`, `current` |
| `apps/web/src/pickup-card.ts` (new) | `PickupCard`: writes the text and places the model |
| `apps/web/src/item-library.ts` (new) | `ItemLibrary`: `collect(instanceId, objectId, stage)` returns true for the first of a kind, `revoke(instanceId)`, `startRun()`, `takeOver(objectIds)`, `get(objectId)`, `save()`, `isSaved`; `parseLibrary(raw)` |
| `apps/web/src/library-screen.ts` (new) | `createLibraryScreen(root, { game, mods, library, close })` returns `open`, `close`, `move(dir)` |
| `apps/web/src/thumbs.ts` (new), `apps/web/src/gallery-screen.ts` | picture queue shared by both; one picture per frame |
| `apps/web/src/main.ts` | `recordPickup` for `pickup` and `powerUpStart` events (`easterEgg` comes in addition to `pickup` and is not counted); the toast and the floating text of the `pickup` event go away; `library.startRun()` when `snap.elapsedSec` is lower than in the last update; `onItemRejected` calls `revoke`; modal `library` in `ModalId`, `setModal`, `getFocusableButtons` and `handleUiActions`; `setScreen` closes it; the end of the start no longer opens the title again, because the player may be in a menu; saving; test plays no longer save story relics; test handle `getShownItemId` |
| `apps/web/index.html`, `apps/web/src/style.css`, `apps/web/src/mods.css` | card, buttons on title and pause, modal; the message line moves out of the HUD, because in the menus nobody could see it; floating texts make room for the card |
| `packages/schema/src/node.ts` | `isReadableItemName`: two letters in a row, no `_`, `:` or `/`, not an ID like `jam-jar`, not a word like "Object 3", "Untitled" or "test". `checkRepoPacks` refuses others in `packages/` and `packs/`. All 107 names pass |
| `scripts/capture-library.mjs` (new) | screenshots on a real GPU |
| `docs/play.md`, `architecture.md`, `make-packs.md` | the new screen, files and name rule |
| tests | `apps/web/tests/pickup-queue.test.ts`, `item-library.test.ts`, `packages/schema/tests/pack-rules.test.ts`, `packages/engine/tests/phase2.test.ts`, `e2e/library.spec.ts`, `e2e/playability.spec.ts` |

### Verification

- Unit tests: 550 ms minimum in a burst of 30, order of first finds, more of the same, hiding; once per run, undo before and after saving, two tabs, full and blocked storage, damaged data, relics.
- `pnpm validate:packs`, `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:e2e`.
- `e2e/library.spec.ts`: the card at 375x812, 812x375 and 1440x900 against the HUD parts, messages and floating text, with the longest names; the collection from pause, after a reload, with keyboard and gamepad.
- Frame times on a real GPU without a frame limit: the version before and this one in turn, four rounds of 12 s each in Buttonhook City at 1440x810.
  Result on 2026-12-23 (GeForce RTX 3080 Ti, Chrome): median 4.8 ms before and 5.0 ms after, 95th percentile 10.0 and 9.8 ms, no frame above 50 ms in either.
- `node scripts/capture-library.mjs <url> <folder>`: screenshots at three sizes, also on the live site after the deploy.
