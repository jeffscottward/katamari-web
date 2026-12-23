# World design: streets, people and item routes

![Plan of stage 1](./img/buttonhook-city-plan.svg)

## Summary

The levels of Bundlebop 0.6.0 are flat colored boxes with objects thrown at random positions. People are cones with a ball for a head.
This design replaces that with places: streets with houses, a park with a pond, a market, a railway and a school. Objects stand in rows, rings and scenes that lead the player from one place to the next. People get a head, hair, a face, arms, hands, legs, shoes and clothes, and they walk, look around and run away.

This change builds the tools and stage 1 (Buttonhook City). Stages 2 and 3 are planned here and built later with the same tools.

## Terms

| Term | Meaning |
|---|---|
| Ball | The thing the player rolls. Its size is a diameter in cm. An object sticks to it when the object is not larger than the ball. |
| Item | An object that can stick to the ball. |
| Scenery | A model that never sticks: houses, shops, walls, the railway. |
| Zone | A named part of a stage, for example "Market Row". |
| Route | The line through all zones that the stage is designed around. |
| Pattern | A group of items placed by a rule: a row, ring, grid, spiral, trail or scene. |
| Size gate | A gap closed by a row of items that is larger than a small ball and that a ball of the right size simply picks up. |
| Pack | A folder with models and JSON files that the game loads. |

## What we learned from the reference

We studied 8 gameplay videos of the rolling games that founded this genre (house, town, park, school and world stages). The study with links, timestamps and pictures is an internal report, because pictures of another game must not be in this public repository. We take principles from it, never models, names or maps.

| Principle seen | What it means for us |
|---|---|
| Objects of one kind stand in lines at equal distance along walls, steps and table edges | Patterns, not scatter. A line points at the next thing to do. |
| Small scenes tell a story: a picnic, a class in rows, a queue at a stall | Each zone has scenes made of matching items and people |
| The ground is never one flat color: asphalt with white edge lines, kerbs, paving, grass with a winding path, chalk drawings | Ground patterns and painted lines |
| Height is used all the time: kerbs, steps, terraces, round grassy hills, ponds below ground level | Real hills and ponds, terraces with ramps |
| Buildings fill the background at every height, with windows, shutters, awnings, signs, poles and wires | A set of detailed scenery models, also outside the playable area |
| People are blocky but complete: large flat-sided head, hair as a cap with a fringe, small dark eyes, cheeks, neck, wedge torso, long arms, box hands, wedge shoes | New people builder with the same level of detail and our own characters |
| Colors are soft: warm grey ground and cream walls. Items are the brightest things on screen | Muted scenery palette, saturated items |
| The camera sits low when the ball is small, so a 60 cm fence is a horizon | Keep our camera, but stop buildings from blocking it |

## Goals

1. Stage 1 has 7 named zones, 4 heights (pond -0.35 m, street 0 m, station and school about +1 m, hill +1.7 m), a pond and an item route from the start point.
2. At least 80% of the items of stage 1 belong to a pattern. A test computes every pattern again and compares the positions.
3. At least 10 different people, made of at least 12 visible parts each, with walk, idle, flee and "stuck on the ball" movement.
4. 60 frames per second (median) at 1440x810 and at 375x812 on the test computer.
5. Stages 2 and 3 can be built by writing data and models only, with no engine changes.

Not in scope: rebuilding stages 2 and 3, the pickup popup, new music, changes to the playable crew.

## Alternatives considered

| Option | Why not |
|---|---|
| Model each stage in Blender and load one large file | Fast to draw, but a stage would be 5 to 10 MB, nobody could edit it as text, and houses could not be reused in stages 2 and 3 |
| Let the engine expand patterns while the game loads | Smaller files, but multiplayer and replays identify an item by its position in the list. Expanding at build time keeps that list visible and fixed |
| Keep random placement and only add nicer models | This does not answer the main complaint: the layout does not lead anywhere |
| Real skeleton animation for people | One bone set per person is too slow for 60 people on a phone. Five rigid limbs moved in the vertex shader look the same for blocky figures |

## Stage 1: Buttonhook City

The map is 62 x 53 m. The route is a loop of about 170 m. A player who follows it passes every zone once in 60 to 90 s and has time for a second and third lap with a larger ball. The stage starts at 30 cm and the goal is 220 cm in 300 s.

| # | Zone | Opens at | Set pieces | Item patterns |
|---|---|---|---|---|
| 1 | Stitch Lane | start | Row houses with gardens, hopscotch chalk, washing line, parked car | Line of buttons down the middle of the road, chalk ring, milk bottles at each door, flowerpots along a wall |
| 2 | Duck Pond Park | 48 cm | Pond, lookout hill with a bandstand, playground, picnic | Duck line on the water, spiral of tulips up the hill, picnic ring, balls in a grid |
| 3 | Tailor's Court | 60 cm, optional | Flats, bicycle shed, laundry | Rows of bicycles and bins, cat circle |
| 4 | Market Row | 80 cm | Six shops with signs and awnings, stalls | Fruit in rows by color, crates in steps, a queue of shoppers |
| 5 | Button Station | 115 cm | Platform, canopy, clock tower, shuttle train that carries the ball | Commuters in line, suitcases, ticket gates |
| 6 | Goods Yard | 140 cm | Containers, crane, stacked barrels | Barrel grid, crate rows |
| 7 | School Terrace | 150 cm | School front, running track, goal posts | Class in rows, chairs and desks in a grid, hurdles in line |

Size gates stand at the park, the market, the station and the school. A gate is a row of items: planters (48 cm), traffic cones and bicycles (80 cm), ticket gates (115 cm), school gate panels (150 cm). The numbers come from a test drive by a simple program that steers the ball along the route. If the program does not reach the size of a gate before it arrives, the item counts change, not the gate.

![Plan of stage 2](./img/picnic-park-plan.svg)
![Plan of stage 3](./img/pillowfort-room-plan.svg)

## Risks

| Risk | Answer |
|---|---|
| More models and people cost frame time | Static scenery and ground are merged per 16 m square, equal items are drawn as instances, and the shadow map follows the ball. Measured before merge on the rig in both sizes. |
| A player gets stuck at a gate or in the pond | The pond has a sloped shore on every side. The drive test must pass every gate, and gates are items, so a bigger ball always opens them. |
| The look becomes a copy | Own map, own names, own signs and own characters. The reviewer compares pictures side by side for copied designs too. |
| Old levels break | Every new field is optional. Existing levels, installed packs and saved player levels load without changes. |
| Fleeing people differ between two online players | Item claims use the item ID, not the position. Stage 1 has no online mode today. |

## Detailed Implementation Plan

### Data format (packages/schema)

All fields are optional and new in the level file:

```ts
zones?:    { id, name, rect: [minX, minZ, maxX, maxZ], fromCm }[]
route?:    [x, z][]
patterns?: PatternDef[]           // see below
scenery?:  { model: 'pack:name', position, rotationY?, scale? }[]
ground?:   { pattern, color, points: [x, z][], y?, layer?, border?: { width, height, color } }[]
lines?:    { points: [x, z][], widthM, color, dashM?, closed? }[]
```

`placements[i].patternId` names the pattern an item comes from. A surface gets `hidden` (collision only), `model` (drawn as this scenery model, also while it moves) and `texture` (one of the ground patterns). Two new surface kinds: `hill` and `pond`. Both are ellipses inside their box. With `d` = distance from the centre (0) to the edge (1), the height is `h * (1 - d^2)^2`, so the slope is zero at the edge and the ball always gets out.

```ts
PatternDef = { id, zoneId, kind, objects: string[], face?, scale? } & (
  | { kind: 'row',    from, to, count }
  | { kind: 'ring',   center, radius, count, startDeg?, sweepDeg? }
  | { kind: 'grid',   origin, cols, rows, stepX, stepZ }
  | { kind: 'spiral', center, fromRadius, toRadius, turns, count }
  | { kind: 'trail',  points, spacingM }
  | { kind: 'scene',  members: { objectId, x, z, rotationY?, scale?, motion? }[] })
```

`expandPattern(pattern)` in `packages/schema/src/layout.ts` returns the placements. The pack generator and the test both use it. A model name `bundlebop:house-a` means file `models/house-a.gltf` in pack `bundlebop`. If a model is missing, hidden surfaces are drawn as plain boxes, so a level is never invisible.

### Engine (packages/engine)

1. `sim/simulation.ts`: height and slope of `hill` and `pond`; water slows the ball to 70%; box collision for items with `colliderExtents`; people that can be picked up run away when the ball is within 3 m plus its diameter, at 1.9 m/s, and never leave their height level or enter a wall.
2. `render/stage-set.ts`: turns `ground`, `lines` and `scenery` into merged meshes per 16 m square, with one material. The material draws the ground patterns (asphalt, paving, brick, grass, dirt, planks, blocks) in its shader from world coordinates.
3. `render/people.ts`: `mergeModel` bakes a limb number and pivot into each vertex when the model has nodes named Head, LeftArm, RightArm, LeftLeg and RightLeg. The shader swings the limbs.
4. `render/item-batches.ts`: items that do not move are drawn with one instanced mesh per object kind and get their own mesh when they are picked up.
5. `render/camera.ts`: the camera moves closer when a building stands between it and the ball.
6. Shadow map 2048, follows the ball, covers 14 m plus 9 ball diameters.

### Pack (packages/pack-bundlebop)

`scripts/lib/model-kit.mjs` is the new model builder (tapered boxes, turned profiles, roofs, pixel letters for signs). `scripts/people.mjs`, `scripts/scenery.mjs`, `scripts/town-objects.mjs` hold the models. `scripts/stages/buttonhook-city.mjs` holds the stage. `generate-pack.mjs` checks the triangle budgets and writes the pack.

### Order and checks

| Step | Check |
|---|---|
| 1. Schema, `expandPattern`, validators | Unit tests of each pattern kind, old packs still validate |
| 2. Hill, pond, box collision, flee | Unit tests: the ball leaves the pond on 16 directions, rolls over the hill, stops 5 cm from a lamp post |
| 3. Models | Triangle budgets, contact sheet reviewed by eye |
| 4. Stage 1 | Tests: share of authored items, no item in a wall, drive test through all gates to the goal |
| 5. Renderer | Pictures at 6 fixed views, frame times in both sizes, no console errors |
| 6. Release | CI green, reviewer without prior context, deploy, live check |

To go back: revert the merge commit and run `npx wrangler rollback` in `apps/web`.
