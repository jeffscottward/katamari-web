# World design: streets, people and item routes

![Stage 1 before and after](./img/stage1-before-after.jpg)

## Summary

The levels of Bundlebop 0.6 were flat colored boxes with objects at random positions, and people were cones with a ball for a head.
This design replaces that with places. Stage 1 becomes a town with a lane, a park with a pond, a market, a station and a school. Objects stand in rows, rings and scenes that lead from one place to the next. People get a face, hair, clothes, hands and shoes, and they walk, look around and run away.

Version 0.8 built the tools and stage 1 (Buttonhook City). Version 0.9 built stages 2 (Picnic Park) and 3 (Pillowfort Room) with the same tools.

## Problem

The owner compared the game with the classics of the genre and found four faults: people have no detail, levels are basic shapes, items lie around at random, and nothing invites the player to follow a path. For a player this means that every direction is equally good, so there is no reason to go anywhere.

## How it works today

- A **pack** is a folder with models and JSON files. The script `packages/pack-bundlebop/scripts/generate-pack.mjs` writes the pack of the game.
- A **level** file lists `surfaces` (floor, rug, platform, ramp, wall, launcher) and `placements` (objects with a position).
- The **simulation** (`packages/engine/src/sim`) moves the ball over the surfaces and decides what sticks. An object sticks when it is not larger than the ball.
- The **renderer** (`packages/engine/src/render`) draws surfaces as boxes and each placement as its model.

## Terms

| Term | Meaning |
|---|---|
| Ball size | Diameter in cm |
| Item | An object that can stick to the ball |
| Scenery | A model that never sticks: houses, trees, the railway |
| Zone | A named part of a stage, for example Market Row |
| Route | The line through the zones that the stage is designed around |
| Pattern | Items placed by one rule: row, ring, grid, spiral, trail or scene |
| Scene | A pattern that lists its places one by one, for example a picnic |
| Size gate | A row of items with gaps that are too narrow for a small ball. A ball of the right size picks the row up |
| Drive test | A test program that steers the ball along the route |

## What we learned from the reference

We studied eight gameplay videos of the games that founded this genre: house, town, park, school and world stages. The study with links, timestamps and pictures is an internal report, because pictures of another game must not be in this public repository. We take principles, never models, names or maps.

| Principle seen | What it means for us |
|---|---|
| Objects of one kind stand at equal distance along walls, steps and edges | Patterns instead of scatter |
| Small scenes tell a story: a picnic, a class in rows, a queue | Each zone has scenes of matching items and people |
| The ground is never one flat color: road lines, kerbs, paving, winding paths, chalk drawings | Ground patterns and painted lines |
| Height is used all the time: steps, terraces, round hills, ponds below the street | Hills, ponds and terraces with ramps |
| Buildings fill the background, with windows, awnings, signs, poles and wires | Detailed scenery, also outside the playable area |
| People are blocky but complete, down to thumbs and shoe soles | A people builder with the same number of parts and our own characters |
| Ground and walls are soft and warm. Items are the brightest things | Muted scenery, strong item colors |
| The camera is low, so a fence is a horizon and roofs are in view | A lower camera in stages with scenery |

## Goals and non-goals

| Goal | Check |
|---|---|
| Stage 1 has at least 4 named zones, 2 heights and a pond | `stage-city.test.ts`, "laid out on purpose" |
| At least 80% of the items stand where a pattern puts them, and at least 60% come from rows, rings, grids, spirals or trails | The test computes every pattern again and compares positions |
| A ball below a gate size cannot roll into the zone behind it from any side | A search over the whole map at 90% and at 104% of each gate size. Jumps, falls from high places and rides on a train are tested one by one in `stage-edge.test.ts` |
| A player who follows the items meets every gate with an open way | Drive test: at least 5% above the gate size on arrival |
| At least 10 kinds of people with at least 12 colored parts each and five moving limbs | Test of the model files, and pictures |
| 60 frames per second (median) at 1440 x 810 and 375 x 812 | `scripts/capture-levels.mjs` on the test computer (NVIDIA RTX 3080 Ti, Chrome) |

Stages 2 and 3 pass the same checks in `stage-park-room.test.ts`. They needed data, models and two small rules: the level field `growth`, and a wall that hangs lets the ball pass below it. The horses of the carousel are items on a round path, so the format did not need a turning surface.

Not in scope: the pickup card, new music, changes to the crew that pushes the ball. No real phone is measured; a 375 pixel window tests the layout, not the speed of a phone.

## Alternatives considered

| Option | Why not |
|---|---|
| Model each stage in a 3D editor and load one file | Nobody could edit it as text, and houses could not be shared between stages |
| Store patterns in the level and expand them while the game loads | Three more places would need the expansion: the pack checks, the level editor and the score server read placements directly. After the first edit in the editor the stored pattern would be wrong. So patterns stay in the stage source, and the level file keeps only the name of the pattern |
| Keep random placement and add nicer models | It does not answer the main fault: the layout does not lead anywhere |
| Skeletons for people | Five stiff limbs moved in the vertex shader look the same for blocky figures and need no bone data |

## Stage 1: Buttonhook City

![Plan of stage 1](./img/buttonhook-city-plan.svg)

The map is 62 x 53 m. The route is 293 m long and ends where it began. The stage starts at 30 cm; the goal is 240 cm in 300 s.
A closed gate is not a dead end: the lane holds enough to open the park, and so on. The first lap opens the gates one after the other, and the second and third lap collect what was too large before.

| Zone | Opens at | Closed by | Drive test arrives with | after |
|---|---|---|---|---|
| Stitch Lane | start | | 30 cm | 0 s |
| Duck Pond Park | 48 cm | flower planters | 57 cm | 9 s |
| Tailor's Court (side trip) | 68 cm | traffic cones | | |
| Market Row | 81 cm | shop boards | 101 cm | 33 s |
| Goods Yard and square | 116 cm | ticket gates | 142 cm | 47 s |
| Button Station | 116 cm | ramps from the square | 147 cm | 50 s |
| School Terrace | 150 cm | school gates, north and south | 198 cm | 61 s |
| Depot Road (short cut) | 156 cm | road barriers | | |

The drive test never misses the line, so a person needs longer; the goal is reached on its second lap, after 107 s.
A round sign beside each gate shows the size that opens it. Gate sizes are fixed. When the drive test arrives too small, the stage needs more items before that gate.

| Zone | Set pieces | Item patterns |
|---|---|---|
| Stitch Lane | Row houses, chalk hopscotch, poles and wires, bus stop | Three lines that grow from buttons to footballs, milk bottles at each gate, flowerpots on the kerb |
| Duck Pond Park | Pond, hill with a bandstand, playground, three picnics | Ducks in line, ring of tulips around the path, spiral of balls up the hill |
| Tailor's Court | Flats, bicycle shed, laundry | Bicycles in a row, cats in a ring around lunch |
| Market Row | Six shops, two stalls, arch with lanterns | Fruit in rows by color, bakery queue, fish in a grid |
| Button Station | Clock tower, platform, shuttle train that carries the ball | Travelers and suitcases in line, crates on the wagons |
| Goods Yard | Shed, crane, container | Barrel grid, drum grid, ring of planters |
| School Terrace | School front, running track, goal | Class in rows, desks and chairs in a grid, hurdles |
| Depot Road | Crossing, parked cars | Line of cones, tyres and balls |

The stage has 1,295 items of 126 kinds. 94% belong to one of 130 patterns.

## Stage 2: Picnic Park

![Plan of stage 2](./img/picnic-park-plan.svg)

![Stages 2 and 3 before and after](./img/stage2-3-before-after.jpg)

The map is 68 x 56 m. The stage starts at 30 cm; the goal is 250 cm in 330 s. The first plan had six zones; the rose garden came in between the farm and the hill, so that the way up starts at a quiet place.

| Zone | Opens at | Closed by | Drive test arrives with | after |
|---|---|---|---|---|
| Gingham Lawn | start | | 30 cm | 0 s |
| Allotments | 50 cm | cool boxes | 58 cm | 15 s |
| Boating Lake | 78 cm | beehives | 97 cm | 36 s |
| Fun Fair | 112 cm | turnstiles | 125 cm | 62 s |
| Hayloft Farm | 140 cm | hay bales | 157 cm | 83 s |
| Rose Garden | 156 cm | road barriers | 180 cm | 97 s |
| Bandstand Hill | 156 cm | ramp from the garden | 194 cm | 103 s |

| Zone | Set pieces | Item patterns |
|---|---|---|
| Gingham Lawn | Entrance arch, three checked cloths, croquet, sports day | Four lines that grow from ladybirds to melons along the path, daisies on both edges |
| Allotments | Ten earth beds, greenhouse, shed, bee yard | One crop in each bed, scarecrows at the ends, sunflowers at the hill gate |
| Boating Lake | Island with a willow, bridge, boathouse, park railway | Tulips, frogs and water lilies in rings, lanterns on the bridge, a treasure chest on the island |
| Fun Fair | Carousel with horses that go around, bumper cars, helter-skelter, big wheel, tents, stalls | Balloons in rows and around the carousel, queues, sweets along the way |
| Hayloft Farm | Barn, silo, windmill, farmhouse, paddock | Pumpkin field in a grid, sheep, cows and ponies in rows, pigs in a ring |
| Rose Garden | Fountain, four rose beds, rose arch, cherry trees | Roses in rings, clipped trees in rows |
| Bandstand Hill | Three terraces with balustrades, a way that winds up, a concert | Chairs in a grid in front of the band, tulips and roses along the walls |

Two more gates are short cuts for later laps: from the lawn to the fair at 124 cm, and from the allotments to the hill at 172 cm.

The stage has 1,457 items; 94% belong to one of 152 patterns. Eleven people live only here, for example a beekeeper, a boat captain, a showman and a clown.

## Stage 3: Pillowfort Room

![Plan of stage 3](./img/pillowfort-room-plan.svg)

A child's room of 40 x 36 m, seen from the floor. The stage starts at 20 cm, because earlier levels with a smaller ball were hard to see; the goal is 150 cm in 300 s. The plan started at 12 cm, so all gates moved up. Crayon Crossing is new: it joins the bed, the desk, the shelf and the fort.

| Zone | Opens at | Closed by | Drive test arrives with | after |
|---|---|---|---|---|
| Rug Railway | start | | 20 cm | 0 s |
| Block City | 30 cm | dominoes | 33 cm | 24 s |
| Under the Bed | 38 cm | slippers | 49 cm | 39 s |
| Crayon Crossing | 48 cm | pencil pots | 71 cm | 51 s |
| Homework Desk | 60 cm | books | 82 cm | 66 s |
| Shelf Street | 76 cm | dinosaurs | 100 cm | 90 s |
| Pillow Fort | 96 cm | cushions | 121 cm | 103 s |

| Zone | Set pieces | Item patterns |
|---|---|---|
| Rug Railway | Round rug, oval track with two trains, station, tunnel | Marbles, sweets and rubbers in a line around the track, chess pieces in two ranks |
| Block City | Castle, ten houses of blocks, play mat with roads | Toy cars along the road, a class of peg dolls in the court |
| Under the Bed | The bed with a sleeping child, 3 m above the floor | Socks in pairs along the wall, dust bunnies around a party of monsters |
| Crayon Crossing | Two drawings, a sleeping cat | Crayons along the paper, teddies in a story circle |
| Homework Desk, +2.6 m | Stairs of books, ruler, lamp, chair | Pencil pots around the mat, books in a row |
| Shelf Street, +0.55 m | Bookcase with three shops | Toys, bears and books on the shelf, drums along the fence |
| Pillow Fort, +2.1 m | Hill of cushions below a roof of blankets | Rings of cushions and bears, a feast at the top |

The stage has 1,416 items; 94% belong to one of 121 patterns. Two more gates are short cuts: from the rug to the crossing at 72 cm, and from the rug to the shelf at 76 cm. The people of this stage are toys: a tin drummer, a dancer, a moon explorer, a knight, a pirate, a paper queen, a wizard and a ranger.

## Risks and mitigations

| Risk | Answer |
|---|---|
| Frame time | Scenery is merged per 16 m square, equal items share a draw call, shadows follow the ball. Stage 1 needs 217 draw calls; its processor time per frame is below that of the old stage |
| The look becomes a copy | Own map, names, signs and characters. The reviewer compares pictures for copied designs too |
| Old levels break | Every new field is optional. Old levels keep their camera, light and objects. New people replace the old ones under the same IDs in all three levels |
| Levels from players and other packs | The pack check inspects scenery models like item models, limits the number of scenery and ground pieces, and accepts only `pack:name` as a model name |
| A copy of a stage in the level editor | The editor keeps scenery and ground, and locks the room size |
| Going back to an older version | Copies of stages that players saved are refused by a version that does not know their fields: copies of stage 1 by 0.6, copies of stages 2 and 3 (field `growth`) by 0.8. Nothing is deleted; they work again after the next update |
| Ten people and vans of 0.7 now add less to the ball | A level that a player built from them needs a lower goal when that goal is now out of reach. The editor says so and keeps the level. With the old weight, stage 1 would reach its goal in 80 s and the ball would outgrow the town |
| Download size | 1.72 MB, compressed, for all three stages; 1.02 MB in version 0.8, 0.55 MB before. Models load with the game, so there is no wait before a stage |
| Old records | Best size and grade of all three stages stay, although the goals are now 240, 250 and 150 cm instead of 170 cm |

## Detailed Implementation Plan

### Files

| Path | Change |
|---|---|
| `packages/schema/src/types.ts`, `schemas/v1/level.schema.json`, `src/generated/validators.ts` | New level fields |
| `packages/schema/src/layout.ts` | New: pattern types and `expandPattern` |
| `packages/schema/src/pack-rules.ts`, `limits.ts` | Checks and limits for scenery and ground |
| `packages/engine/src/sim/terrain.ts` | New: heights and slopes of ramps, hills and ponds; box distance |
| `packages/engine/src/sim/simulation.ts` | Water, box collision, people that run away |
| `packages/engine/src/render/stage-set.ts`, `stage-material.ts` | New: ground, lines, scenery, water, sky |
| `packages/engine/src/render/people.ts`, `merge-model.ts` | New: limbs in the vertex shader |
| `packages/engine/src/render/item-batches.ts` | New: one draw call per kind of still item |
| `packages/engine/src/render/scene.ts`, `camera.ts`, `placement.ts`, `surface-style.ts` | Use of the above |
| `packages/engine/src/render/automap-scene.ts`, `apps/web/src/minimap.ts`, `level-map.ts` | Hills, ponds and ground on the maps |
| `apps/web/src/editor-screen.ts`, `packages/mods/src/level-draft.ts` | Copies of stages |
| `packages/pack-bundlebop/scripts/lib/model-kit.mjs` | New: model builder |
| `packages/pack-bundlebop/scripts/models/*.mjs` | New: people, town objects, scenery |
| `packages/pack-bundlebop/scripts/lib/stage-kit.mjs` | Helpers that every stage source uses |
| `packages/pack-bundlebop/scripts/stages/*.mjs` | New: one source for each stage |
| `packages/engine/tests/stage-city.test.ts`, `stage-park-room.test.ts`, `stage-edge.test.ts`, `drive.ts`, `reach.ts` | New tests |

### Level format

All fields are optional. `docs/make-levels.md` explains each with an example.

| Field | Content |
|---|---|
| `zones[]` | `id`, `name`, `rect` (minX, minZ, maxX, maxZ), `fromCm`: the size it is designed for. The game shows the name on entry; the size is a label, only gates hold the ball back |
| `route[]` | Points of the route, for tests and maps |
| `scenery[]` | `model` as `pack:name`, `position`, `rotationY`, `scale`. `bundlebop:house-a` is `models/house-a.gltf` of the pack `bundlebop` |
| `ground[]` | `texture`, `color`, outline `points`, height `y`, `layer`, `border` (kerb) |
| `lines[]` | `points`, `widthM`, `color`, `dashM`, `closed` |
| `placements[].patternId` | Name of the pattern |
| `growth` | Share of the volume of each object that the ball keeps, from 0.05 to 1. Stage 2 uses 0.42 and stage 3 uses 0.24, so that the ball does not outgrow the gates |
| `surfaces[].hidden` | Collision only. When a scenery model is missing, the hidden surfaces are drawn as boxes, so a level is never invisible |
| `surfaces[].model` | Drawn as this scenery model, also while it moves |
| `surfaces[].texture` | Ground pattern of a visible surface |

Surface kinds `hill` and `pond` are ellipses inside their box. With `d` from 0 in the middle to 1 at the edge, the height is `size[1] * (1 - d^2)^2`, added for a hill and taken away from the top for a pond. The steepest slope of the pond in stage 1 is 7 degrees and that of the hill 30 degrees; the steepest ramp of the pack has 31 degrees. A test rolls three ball sizes out of the pond in 16 directions. A pond replaces the floor; platforms above it still count. Items rest on the water 5 cm below the edge, and the ball rolls on the bed at 70% of its top speed.

### Patterns

`expandPattern` returns placements in a fixed order, objects are used in turn, positions are rounded to 1 mm, and the front of an object is +Z.

| Kind | Fields | Spacing |
|---|---|---|
| `row` | `from`, `to`, `count` | equal, both ends used |
| `ring` | `center`, `radius` (one number or x and z), `count`, `startDeg`, `sweepDeg` | equal angles, 0 degrees is +X |
| `grid` | `origin`, `cols`, `rows`, `stepX`, `stepZ` | row by row |
| `spiral` | `center`, `fromRadius`, `toRadius`, `turns`, `count` | equal angles |
| `trail` | `points`, `spacingM` | equal distance along the line |
| `scene` | `members` with object, place, turn, size and movement | as listed |

`face` turns the objects `in`, `out` or `along` the line; `fixed` uses `yaw`.

### Simulation

- `model.colliderExtents` is the full width, height and depth in metres before `scaleMultiplier`. The box turns with the object. Blocking and picking up use the same box. Objects without it stay spheres, so objects of other packs behave as before. While an object is on the ball, the same box is a lump that the ball rolls on ([ball.md](./ball.md)).
- An object with the tag `flees` runs when it could be picked up and the ball is closer than 3 m, and stops at 6 m. It runs straight away at 1.9 m/s, tries 40 and 80 degrees to each side when something is in the way, and stands still when nothing is free. It never changes its height by more than 6 cm, never enters water or a wall, and does not go back to its old path.

### Rendering

- One material draws all ground patterns from the position. The photo style replaces it per pattern through `materialTags`.
- A model part named `Head`, `LeftArm`, `RightArm`, `LeftLeg` or `RightLeg` turns around the origin of its node. The movements are idle, walk, flee and stuck.
- An item leaves its shared draw call when it moves, sticks or is taken, and then has its own mesh.
- The camera comes closer when a building of more than 1.2 m height stands between it and the ball. With a wall right behind the ball it looks down.
- The shadow map has 2048 pixels and covers 13 m plus 16 ball radii around the ball.

### Order

| Step | State after it |
|---|---|
| 1. Format, terrain, patterns | Old levels play as before, tests of the new parts pass |
| 2. Renderer and models | A stage can be drawn |
| 3. Stage 1 with tests | The drive test reaches the goal |
| 4. Maps, editor, pack checks, documents | All tests pass |
| 5. Review, CI, deploy | Live, checked with pictures and frame times |
| 6. Stages 2 and 3 with tests | Their drive tests reach the goal, nothing blocks the first lap |

To go back: revert the merge commit and run `npx wrangler rollback` in `apps/web`.
