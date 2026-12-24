# The ball: a rolling shape made of the collected items

![Before and after: a ball that glides, and a ball that climbs over the items on it](./img/ball-before-after.jpg)

![How one item becomes one lump: it sticks, its height is softened, the wrapped outline rolls](./img/ball-shape.jpg)

![Up and down of the ball centre before and after, and one crate that sinks in while the ball grows](./img/ball-numbers.jpg)

Version 0.10. All numbers are in one object, `LUMPS` in [`packages/engine/src/sim/lumps.ts`](../../packages/engine/src/sim/lumps.ts).

## Problem

The player rolls a ball, and items that are smaller than the ball stick to it. In version 0.9 the ball looked lumpy but rolled like a marble:

- The items only moved the picture of the ball up, by at most 22% of its radius. Speed, direction and turning ignored them.
- That movement used only the last 24 items and treated each one as a sphere. A long item had no long side.
- The lower part of a large item went through the floor.

The owner asked that the shape of the items changes how the ball rolls, with forgiveness, on a "smoothing type of curve", never so lumpy that the ball cannot turn, and that the player has to "deal with that until you get more items".

## Terms

| Term | Meaning |
|---|---|
| Core | The sphere with the size that the player sees (`diameterCm`). Its radius is `coreRadiusM`. |
| Lump | The part of a stuck item that stands out of the core. |
| Hull | The tightest convex shape around the core and all items on it. |
| Reach | Distance from the ball centre to the plane that touches the hull from one direction. |
| Smooth centre | `position`: the centre of a smooth ball of the same size on the same ground. Ramps, launch pads and falls use it. |
| Lift | `lumpyLiftM`: how much higher the ball really is, because it stands on a lump. The ball is drawn at the smooth centre plus the lift. |
| Body radius | `compositeRadiusM`: core plus 75% of the highest lump. One steady number for pickups, stairs, camera and pusher. |
| Drive | The acceleration that the player gives. The normal drive is the drive at full stick without a dash. |
| Tick | One step of the simulation, 1/60 of a second. |

### What the reference videos show

Studied at 8 frames per second. The videos stay outside the repository.

1. Items keep the rotation that they had when they were touched, and most of each item stays outside. Boxes of a third of the ball width stand out by about a third of the ball radius.
2. The ball stands on its items. The centre rises when a box comes under it and drops behind it. A pole across the ball lifts it twice per turn.
3. Corners sink a little into the ground.
4. A ball with six boxes still rolls about one turn per second without a stop.
5. More items make the ball more even, because they fill the space between the old ones.

## Goals and non-goals

| # | Check | Limit | Result |
|---|---|---|---|
| 1 | A long item raises the reach on its side only | Over 20% at its ends, 0 on the other sides | `ball-shape.test.ts` |
| 2 | No lump passes the cap, in the picture and in the physics | 50% of the core radius, 400 random items up to 1.5 times the ball | `ball-shape.test.ts` |
| 3 | The ball rolls from rest, however it lies | Half a turn or more from 100 random positions each: full stick (1 s), 70% back (2 s), sideways (2 s), 30% stick and charging a dash (3 s) | `ball-shape.test.ts` |
| 4 | More small items lower the unevenness (spread of the reach over 200 directions) | At least 20% lower after 40 items, 40% lower after 120 | `ball-shape.test.ts` |
| 5 | The player feels the lumps on a flat floor | Speed swings by more than 6% (smooth ball: under 1%) | `ball-shape.test.ts` |
| 6 | Levels stay playable | All route, gate, ramp and launch pad tests | `pnpm test` |
| 7 | A recorded run from version 0.9 plays and passes the score check | Stored recording | `recorded-run.test.ts` |
| 8 | 60 frames per second median on the live site, 1440 and 375 px wide | Headless Chrome with a real GPU; this does not show the speed of a real phone | Pull request |

Non-goals: sound, menus, new items, items that push each other on the ball, exact mesh collision. Balls of other players and ghosts stay simple spheres, because their messages hold only a place and a size.

## How it works

### One number per direction

On a floor only the outermost points of a ball can touch. So the simulation does not need the mesh of an item, only the reach of the hull in a direction. In the direction of the ground, the reach **is** the height of the ball centre.

Forgiveness is part of this shape:

- The hull covers the gaps between items, so the ball never falls into a hole.
- The physics rounds the edges of the item boxes, so sharp corners sink a little into the ground, as in the reference. An object with the collider `sphere` is fully round.

### How high an item stands out

1. The item goes where the drawn ball touched it and keeps its rotation.
2. 30% of its depth sinks into the core. The distance of its farthest corner from the core surface is its real height.
3. The soft cap gives the final height. Up to 25% of the core radius nothing changes. Above that, the curve bends and never passes 50%: a real height of 50% becomes 41%, 100% becomes 49%.
4. The item moves inward until its farthest corner is at the final height. So the picture obeys the cap too.
5. An item that is so wide that it would then vanish in the core gets smaller, until 20% of its depth is outside or it has 60% of its size. A crate shrinks from about 55% of the ball width. A pole may sink deeper in the middle, because its ends stand out. The item has its real size again when it is knocked off.

### How the ball gets round again

- A lump keeps its height in metres, less a little for growth: (core at pickup / core now) to the power 0.7. A lump of 40% is 20% when the ball is 1.5 times as large, and 12% at double size.
- Items move outward with the surface of the core, so old items stay in view.
- New items fill the space between lumps.

### Rolling

| Effect | Rule |
|---|---|
| Turning | Turn angle = distance rolled / reach towards the ground. The ball turns slower on a lump. |
| Rise | The centre follows the reach. Per tick it rises by at most the distance rolled plus 4% of the core radius, so an item that sticks below the ball does not jerk it up. |
| Drop and hop | Behind a lump the centre falls with twice the gravity. The largest hop is 6% of the core radius. |
| Blur | A 20 cm ball at full speed turns almost five times per second, and its lumps would shake the picture. Near 26 radians per second and above, the ball rides closer to the mean height of its lumps. |
| Speed | A lump is a small hill: it slows the ball on the way up and speeds it up on the way down. |
| Always rollable | The pull of a lump is at most 35% of the drive that the player gives. So at least 65% of the drive is left at any stick position, also in a dash charge. |
| Steering | Across the direction of travel the ball gets 25% of the pull. A lump on one side bends the path; it does not take over. |
| Rest | Without input, a ball on a steep lump rolls off it, usually by less than half a radius, and stops. While a dash charges without the stick, the ball spins on the spot. |
| In the air | The lift moves slowly to the height at which the ball will land. |

The slope of a lump is measured between two points 0.2 radians to each side. This rounds the sharp point between two lumps, where the ball would otherwise tremble.

### What touches what

| Contact | Uses | Why |
|---|---|---|
| Ramps, stairs, launch pads, falls | Smooth centre and core; body radius for the height of a stair | A launch pad throws a lumpy ball as high as a smooth one, and no level needs a change |
| Walls and items that are too big | Core plus 35% of the reach above it, on that side | A lump pushes the ball off the wall, but a lumpy ball fits through every gate. A lump can go into a wall by up to a third of the core radius |
| Pickups | Body radius, or the reach on that side when it is larger | Collecting is as generous as before, and a long item sweeps up what it passes. The reach goes a little further than the drawn item, but not through a wall or a high block |
| Camera, pusher, map | Body radius for distances, smooth centre as target | The camera does not bounce |

A rejected online pickup and a knock-off remove the lump at once; the ball then drops with the rule for drops.

### Recorded runs and scores

A recorded run (ghost) is a list of places, sizes and flags, five per second. It holds no inputs, so nothing is simulated again and old recordings play as before. The score check on the server tests speed, growth and pickup rate. Its speed limit still fits, because the pull of a lump is added before the speed limit of the ball.

Old scores stay on the lists. The simple test driver of the repository needs about the same time as before. It played both versions with the same settings:

| Level | Version 0.9 | Version 0.10 |
|---|---|---|
| Picnic Park | 146 s, 249 cm | 144 s, 247 cm |
| Pillowfort Room | 113 s, 152 cm | 112 s, 158 cm |
| Buttonhook City | 124 s, 226 cm; it got stuck and missed 5 points | 66 s, 229 cm |

The levels with score lists (the story chapters and Sunny Living Room) have no route. There the driver rolled six times around a square of 2.4 m from the middle to each side. The mean speed was 99 to 101% of the old one.

### Real boxes for more objects

`model.colliderExtents` gives the box of an object. 59 objects of the older packs had none, so a pencil would have made a round lump. They now have the box of their model; a test compares all boxes with the models. This box also blocks the ball and decides when it touches the item, as described in [world-design.md](./world-design.md). An object of another pack without the field stays a sphere.

`model.collider` is now used: `sphere` marks round objects. The generators of our four packs set it (`colliderOf`) when no corner of the model stands far out of the round shape in its box.

## Alternatives considered

| Option | Why not |
|---|---|
| A physics engine with the mesh of each item | Hundreds of bodies on a phone, no limit on lumps, and all levels would need new tuning |
| A table of radii for fixed directions | A thin pole needs hundreds of samples, and the drawn item does not match the smoothed table |
| A stronger bounce of the picture | The ball would still roll like a marble |
| Hide items that the ball has grown over | With the sinking rule, none is ever fully covered in our levels |

## Risks and mitigations

| Risk | Answer |
|---|---|
| Motion sickness | The camera follows the smooth centre, fast lumps blur into a mean height |
| A lumpy ball gets caught | Only 35% of a lump counts at the sides. The driver finished all three routes from 12 start angles each, 36 of 36 runs, without a missed point |
| Computing time with many items | Lumps are sorted by height, and a query stops at the first lump that cannot matter. Items in the world that are far away are skipped before the exact box test. A tick with 400 to 500 items takes 0.12 to 0.17 ms on the test computer, against 0.18 to 0.25 ms before |
| Drawing time with many items | Unchanged: each stuck item has its own mesh, as before |
| Forged scores | The same checks as before, and check 7 |
| The owner wants a different feel | Change `LUMPS`, then run the route tests |

## Detailed Implementation Plan

### Files

| File | Change |
|---|---|
| `packages/engine/src/sim/lumps.ts`, `sim/index.ts` | New: `LUMPS`, `softLump`, and `BallShape` with `reset`, `add`, `remove`, `setCore`, `reach`, `maxReachM` and `unevenness` |
| `packages/engine/src/sim/simulation.ts` | `BallShape` replaces `updateCompositeShape`. New: `pullOffLump`, `standOnShape`, `reachToward`, `softSide`, `sideReach`, `isWallBetween`, `resizeShape`, `dropLump`, `WorldItemState.lump` |
| `packages/engine/src/render/scene.ts` | A stuck item is drawn at `lump.fit` of its size and gets there in some frames |
| Objects of `pack-starter`, `pack-story` and `carnival` | `colliderExtents`: width, height and depth of the model in metres before `scaleMultiplier`, 3 decimals. Not for power-ups, which never stick |
| Objects of all our packs, `scripts/lib/gltf-builder.mjs` and the four pack generators | `collider: "sphere"` for round models (`colliderOf`) |
| `packages/engine/tests/ball-shape.test.ts` | New: checks 1 to 5, rest, knock-off, walls, dash charge, pickup on a lump and at a wall. Ten deliberate errors in the code each made a test fail |
| `apps/web/tests/recorded-run.test.ts`, `fixtures/run-0.9.0.json` | New: check 7, with a run recorded by version 0.9 |
| `packages/engine/tests/drive.ts` | The driver slows down in tight turns, where it circled around a point for ever, and waits 12 instead of 9 seconds. Without this it misses single points of the route in Pillowfort Room, for example (-13, 6.8), where it rubs along the corner of a wall |

### Formulas

`u` is the direction from the ball centre to the item, in the frame of the ball; `c` the distance of the item centre; `h1..h3` the half sides of the box as vectors; `e = |h1.u| + |h2.u| + |h3.u|` the half depth; `k` the half diagonal; `core` the radius of the core before the item adds its volume. For a round object `e = sqrt((h1.u)² + (h2.u)² + (h3.u)²)` and `k` is its largest half side.

- Farthest corner: `far(c) = sqrt(c² + 2ce + k²)`. Solved for the centre: `c = sqrt(far² - k² + e²) - e`, at least 0.
- Height at pickup: `height = core * soft(far(core + e * (1 - 2 * embed)) / core - 1)`.
- Soft cap with `half = cap / 2`: `soft(s) = s` up to `half`, then `half + half * (1 - exp((half - s) / half))`.
- Size on the ball: the largest `fit` between `minFit` and 1 for which `c + e >= core * (1 - poleSink * slim) + 2e * show * (1 - slim)`, with `e` and `k` times `fit`, and `slim = 1 - second longest side / longest side`. An item larger than the ball may shrink further, so that it stays under the cap.
- After growth: `far = core + min(cap * core, height * min(1, coreAtPickup / core)^settle)`.
- Reach in a unit direction `d`: the largest of `core` and, per item, `c (u.d) + edges * (|h1.d| + |h2.d| + |h3.d|) + (1 - edges) * sqrt((h1.d)² + (h2.d)² + (h3.d)²)`. `edges` is 0 for a round object.
- Slope along an axis: (reach 0.2 rad ahead - reach 0.2 rad behind) / (2 * 0.2 * core), around the direction to the ground.
- Pull against the slope: `min(pullLimit * given drive, pull * slope * normal drive)`. Without input the limit uses the normal drive, and slopes below `restSlope` do nothing.
- Blur: lump under the ball = `mean + (real - mean) / (1 + (turn rate / blurRate)^4)`, where `mean` follows the real value with a time constant of 0.2 s.

### Order in one tick

1. Input and drive. `pullOffLump` changes the velocity, then the speed limit applies.
2. Move, stairs and walls (`sideReach`), then the ground height and its normal.
3. Turn the ball.
4. Items: touch, stick (`BallShape.add`, then `resizeShape`), bump, knock off (`dropLump`, then `resizeShape`).
5. `standOnShape` sets the body radius, which moves a quarter of the way to its new value per tick, and the lift.

### Release

Pull request, green CI, merge, `pnpm deploy:cf`, check of the live site. To undo: `npx wrangler rollback` in `apps/web`, then revert the merge.
