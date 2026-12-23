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
- **Edit a copy** in Gallery, Levels opens any level of the game as a starting point.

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
| `surfaces` | boxes given by centre and size. The ball rolls on `platform`, `ramp` and `rug`; a `ramp` rises in `rampDirection`, and its sides and high end stop the ball like a platform. A `launcher` throws the ball up. A `wall` whose centre is inside the bounds stops the ball. `decor` is only visible |
| `surfaces[].launchSpeedMps` | how fast a `launcher` throws the ball up, in metres per second |
| `surfaces[].motion`, `placements[].motion` | a closed path: `points` are offsets from its position in metres, `speedMps` the speed, `phase` (0 to 1) where it starts, `style` how the model moves on the way. Example: `{ "points": [[0, 0, 0], [6, 0, 0], [6, 0, 4]], "speedMps": 1.2, "style": "walk" }` |
| `surfaces[].materialTag` | what the realistic style shows here, for example `grass`, `walnut`, `stone-path` |
| `placements` | `objectId`, position (the object always rests on the surface under it, so y is ignored; only an object with `motion.style` `fly` keeps its y), `rotationY` in radians, `scaleMultiplier` |
| `playerSpawn`, `multiplayerSpawns` | start points |
| `story` | chapter number, briefing and closing lines |
| `musicTrackId` | track for levels without a story block |
| `packDependencies` | package names (`name` in `package.json`) of the packs whose objects are used |
