# Make a level

Open **Level Editor** on the title screen. It works with a mouse and with one finger.

## In five minutes

1. Choose **Platform** or **Ramp** above the map and tap the map. Drag to move.
2. Under **Objects** pick something and tap the map, or tap **Scatter 40** to fill the room.
3. Choose **Start** and tap where the ball begins.
4. Under **Level** set the name, the goal size and the time.
5. When the bar under the map says **Ready to play**, tap **Test play**. Pause has **Back to editor**.
6. **Save**. The level is now in Single Player & Missions.

The bar tells you what is missing. A draft can be saved at any time, also when it is not ready.

## Tips

- **Growth:** the ball picks up everything up to its own width. Put many small things near the start, then larger steps. The bar shows the largest size the level allows.
- **Goal:** an S grade needs 145% of the goal, so keep the goal under two thirds of that largest size.
- **Heights:** things stand on the platform or ramp under them. A ramp's arrow points up. Put the high end against a platform of the same height.
- **Walls:** a wall inside the room always stops the ball. A platform stops it until the ball is large enough to climb on.
- **Room:** 20 m suits a ball from 12 to 60 cm. For a goal of 2 m use 40 m or more.
- **Undo** goes back 50 steps (`Ctrl+Z`). `Delete` removes the selected thing. Zoom with the wheel or two fingers.
- **Edit a copy** in Gallery, Levels opens any level of the game as a starting point. A stage with painted ground keeps its room: its size, floor and walls cannot be changed.

## Share it

**Files** has two exports:

- **Export JSON**: one file. Others open it with **Import JSON**.
- **Export as pack**: a `.tgz` that others open under Gallery, **My packs**. It is also the quickest way to put your level
  [into the game for everyone](../CONTRIBUTING.md#from-the-level-editor-or-the-customizer).

Own levels have no online rooms and no global leaderboard, because the server can only check scores of levels it knows. Ghosts of your own runs work.

## The file format

[`level.schema.json`](../packages/schema/schemas/v1/level.schema.json) is the full definition. All positions are `[x, y, z]` in metres, y is up, and yaw 0 looks along -z.

| Field | Meaning |
|---|---|
| `bounds` | inside of the room; the ball cannot leave it |
| `surfaces` | boxes given by centre and size. The ball rolls on `platform`, `ramp` and `rug`; a `ramp` rises in `rampDirection`, and its sides and high end stop the ball like a platform. A `launcher` throws the ball up. A `wall` whose centre is inside the bounds stops the ball. `decor` is only visible. The ball passes below a `wall` that hangs higher than the ball |
| `surfaces[].launchSpeedMps` | how fast a `launcher` throws the ball up, in metres per second |
| `surfaces[].motion`, `placements[].motion` | a closed path: `points` are offsets from its position in metres, `speedMps` the speed, `phase` (0 to 1) where it starts, `style` how the model moves on the way. Example: `{ "points": [[0, 0, 0], [6, 0, 0], [6, 0, 4]], "speedMps": 1.2, "style": "walk" }` |
| `surfaces[].materialTag` | what the realistic style shows here, for example `grass`, `walnut`, `stone-path` |
| `placements` | `objectId`, position (the object always rests on the surface under it, so y is ignored; only an object with `motion.style` `fly` keeps its y), `rotationY` in radians, `scaleMultiplier` |
| `playerSpawn`, `multiplayerSpawns` | start points |
| `growth` | optional, from 0.05 to 1: the share of each object's volume that the ball keeps. A lower number makes the ball grow more slowly |
| `story` | chapter number, briefing and closing lines |
| `musicTrackId` | track for levels without a story block |
| `packDependencies` | package names (`name` in `package.json`) of the packs whose objects are used |

## Stages: ground, scenery and zones

A stage is a level that draws its own ground and buildings. All of these fields are optional. The editor keeps them, but they are written in the JSON file.
Points on the ground are `[x, z]` in metres.

**`ground`**: painted polygons. `texture` is `plain`, `asphalt`, `paving`, `brick`, `grass`, `dirt`, `sand`, `planks`, `blocks`, `tiles` or `gravel`. A higher
`layer` covers a lower one, `y` is the height of the surface it lies on, and `border` adds a kerb. Up to 300 pieces. A level with `ground` counts as a stage in the editor.

```json
"ground": [
  { "texture": "grass", "color": "#a8c886", "points": [[-20, -20], [20, -20], [20, 20], [-20, 20]] },
  { "texture": "paving", "color": "#d9cfbd", "points": [[-3, -20], [3, -20], [3, 20], [-3, 20]], "layer": 1,
    "border": { "widthM": 0.2, "heightM": 0.05, "color": "#efe8d8" } }
]
```

**`lines`**: painted lines. `dashM` makes dashes of at least 5 cm, `closed` joins the last point to the first.

```json
"lines": [{ "points": [[0, -20], [0, 20]], "widthM": 0.12, "color": "#f7f4ea", "dashM": 1 }]
```

**`scenery`**: models that never stick to the ball. They are drawn with plain material colors and ground patterns; a model with image textures is refused. `forest:oak` is the file `models/oak.gltf` of the pack `forest`. The ball rolls through scenery, so put a
hidden `wall` or `platform` where it must stop. Up to 600 pieces, at most 120 m outside the room. `scale` is one number or `[x, y, z]`.

```json
"scenery": [{ "model": "forest:oak", "position": [6, 0, -4], "rotationY": 1.57, "scale": 1.2 }]
```

**`surfaces`: `hill` and `pond`** are ellipses inside their box. A hill rises from the bottom of its box. A pond is a hollow below the top of its box, so this one is
0.4 m deep with its edge at height 0.

```json
{ "id": "lookout", "kind": "hill", "position": [6, 0.8, 0], "size": [11, 1.6, 9], "color": "#8fbd66", "texture": "grass" },
{ "id": "pond", "kind": "pond", "position": [-6, -0.2, 0], "size": [12, 0.4, 8], "color": "#a99870", "texture": "dirt" }
```

**`surfaces[].hidden`, `model` and `texture`**: `hidden` is only for collisions, where scenery or ground shows the place. `model` draws a scenery model instead of a box,
also while it moves. `texture` is one of the ground patterns.

```json
{ "id": "house", "kind": "wall", "position": [9, 2, 9], "size": [5, 4, 5], "color": "#d9cfbd", "hidden": true },
{ "id": "cart", "kind": "platform", "position": [0, 0.3, 5], "size": [2, 0.6, 1], "color": "#b9824f", "model": "forest:cart" },
{ "id": "terrace", "kind": "platform", "position": [-9, 0.5, 9], "size": [6, 1, 6], "color": "#c5bba9", "texture": "blocks" }
```

**`zones`**: named parts of the stage. `rect` is `[minX, minZ, maxX, maxZ]`, `fromCm` the ball size at which the zone is meant to open.

```json
"zones": [{ "id": "orchard", "name": "Orchard", "rect": [-20, 0, 20, 20], "fromCm": 60 }]
```

**`route`**: the way through the stage.

```json
"route": [[0, 18], [0, 4], [12, -6]]
```

**`placements[].patternId`**: the name of the row, ring or scene an object was placed with. It changes nothing in the game.

```json
{ "objectId": "forest:acorn", "position": [2, 0, 3], "patternId": "acorn-row" }
```

The patterns themselves are not in the level file. They live in the stage source of the Bundlebop pack
([`scripts/stages`](../packages/pack-bundlebop/scripts/stages)) and are expanded with `expandPattern`
([`layout.ts`](../packages/schema/src/layout.ts)) when the pack is generated.
