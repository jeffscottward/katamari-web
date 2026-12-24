# Bundlebop art bible

Bundlebop is an original game. Its name, cast, objects, levels and sounds are our own; the music is licensed ([sound.md](./design/sound.md)).
The only idea it shares with other rolling games is the mechanic: roll a ball, and smaller things stick to it.

## Studying other games

Before a stage is designed, look at how the best games of this kind build their places. This is required work, not optional.

| Study this | Never take this |
|---|---|
| Level of detail: how many parts a person, a house or a street has | Models, textures, sounds, frames or screenshots |
| How rows, rings and scenes of objects lead the player | A map, a street plan or the order of rooms |
| How height, water, fences and gates divide a stage | Names, characters, signs, logos |
| Camera height, density, color balance between ground and objects | Anything traced or measured from a picture |

Notes and pictures of other games stay out of this repository. The notes for a stage say which principle it uses.

## World idea

Everything is a toy made in a sewing workshop: folded card, felt, buttons and wooden blocks.
The Mending Crew rolls loose things into one big bundle so that the workshop can stitch them into new places.
Places are complete: a street has kerbs, lamps, poles, gardens and neighbours, and there is more town behind the edge.

## Shape language

- Hard facets. The ball is the only truly round shape in the world.
- One feature of each object is oversized, so that it reads at 20 px.
- Objects and scenery have the parts that a person would draw from memory: a bicycle has a basket and a bell, a house has sills, a gutter and a letter box.
- Flat color per part. No image textures. Ground, walls and roofs use the built-in patterns (asphalt, paving, brick, grass, dirt, sand, planks, blocks, tiles, gravel), which the shader draws from the position.
- Signs use the pixel letters of the model kit.

## Palette

| Use | Colors |
|---|---|
| Ground and walls | soft and warm: asphalt `#8f8f94`, paving `#d3cabb`, brick `#cfae9c`, lawn `#9ac56f`, walls `#efe3c8` |
| Items | tomato `#e8553d`, marigold `#f4b32e`, teal `#1f9e96`, plum `#7a4b8f`, blue `#3f7fbf` |
| Accents | cream `#fff4dc`, ink `#2b2a3d`, bubble pink `#f58fb0` |

Items are the brightest things in the picture. Scenery uses the same hues with less strength.

## People

People are blocky, but complete. Every person has a head with a jaw, ears, a nose, eyes with brows, cheeks and a mouth; hair or a hat; a neck; a torso with a collar, buttons, a tie or an apron; two arms with sleeves, hands and thumbs; two legs with socks or trousers; and shoes with soles.

- Head, arms and legs are own parts named `Head`, `LeftArm`, `RightArm`, `LeftLeg`, `RightLeg`, so that the game can move them.
- A job shows in three things: hat or hair, clothes, and what is in the hand.
- Vary build, age and skin color. Two neighbours never look the same.
- People stand still and look around, walk, run away with their arms up, and wave their limbs when they stick to the ball.

## Triangle budgets

Checked when the pack is generated. The largest model of each kind today is in brackets.

| Kind | Maximum triangles |
|---|---|
| Item below 20 cm | 320 (304) |
| Item from 20 to 160 cm | 500 (376) |
| Item above 160 cm, for example a car | 850 (812) |
| Animal | 400 (396) |
| Person | 800 (780) |
| Person with a vehicle, stilts or a dog | 1,000 (916) |
| House, shop, station, school | 2,400 (2,374) |
| Pusher character | 300 |
| Ball core with bumps | 900 |

A whole stage may draw 250,000 triangles in 250 calls in one picture, shadows included. Buttonhook City draws 220,000 in 217 at 1440 x 810 and 171,000 in 147 at 375 x 812.

## Placing objects

- Write rows, rings, grids, spirals, trails and scenes in the stage file. At least 80% of the items belong to one of them.
- A line points at the next thing to do. A ring marks a place worth a stop. A scene tells a small story: a queue at the bakery, cats around a fish.
- Size gates are rows of items that a small ball cannot pass and a larger ball picks up.
- Loose items fill gaps between patterns, never more than one in five.

## Ball

A round sphere, 20 x 14 segments, in cream and tomato quilt panels.
24 chunky four-hole-button pegs sit on it in a spiral, in teal and marigold.

## The Mending Crew (pushers)

| Name | Silhouette | Movement |
|---|---|---|
| Mopsy | A walking mop: a wide fringe over two boots, no visible neck | Fringe swings side to side |
| Kettle | A squat boiler with a spout nose and a rattling lid | Lid hops on each step |
| Twill | A tall folded kite with a long ribbon tail | Leans far forward, tail streams back |
| Bobbin | A thread spool on stubby legs with a needle antenna | Spool twists left and right with each step |

## Movers (at least 10 kinds)

Cyclist, delivery van, stilt walker, unicycle juggler, dog walker with dog, goose family,
skateboarding cat, wind-up robot, kite runner, jogger, shoppers, paper plane.
Each mover follows a closed path, and the player can roll it up when the ball is big enough.

## Levels

| Level | Size feel | Raised areas | Launcher | Moving set piece |
|---|---|---|---|---|
| Buttonhook City | A town with eight zones, from a lane to a school | Hill with a bandstand, station platform, school terrace, pond below the street | Awning mat, trampoline | Shuttle train that carries the ball |
| Picnic Park | A park with seven zones, from a lawn over a fair and a farm to a concert | Hill with three terraces, island, bridge | Trampoline, strongman pad | Park railway that carries the ball, carousel, bumper cars |
| Pillowfort Room | A child's room with seven zones, from the rug to a fort of cushions | Desk at 2.6 m, low shelf, castle court, cushion hill | Mattress springs | Skateboard that carries the ball, toy trains, a parade |

Each level has at least 300 placements and at least 10 mover kinds.
All three follow this guide. Their maps and routes are in [world-design.md](./design/world-design.md).

## Physics feel

- A landing returns 45% of the impact speed. Bounces below 0.6 m/s stop.
- A larger ball bounces less, down to 25%.
- A launcher sets upward speed directly, so its height is the same on every device.
- Water slows the ball to 70% of its top speed.
- The ball meets the real box of an object, not a sphere around it.

## Interface

[ui.md](./design/ui.md) describes the menus and the play display. The game version is visible on the title only. During play there are no panel backgrounds.
The name of a zone shows when the ball enters it.
