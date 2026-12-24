# Make a pack

A pack is a folder in [`packs/`](../packs) with a `pack.json` file and data files next to it. That is all: the build finds the folder and puts it into the
game. No code and no list has to be edited.

The quickest way is inside the game: the level editor and the customizer export a complete pack. How to turn that file into a folder and how to send it in
is in [CONTRIBUTING.md](../CONTRIBUTING.md). This page is for packs with your own models, textures or music.

A full example is [`packs/carnival`](../packs/carnival).

## 1. Files

```
packs/forest/          the folder has the name of the pack ID
  package.json
  pack.json
  CREDITS.md
  objects/acorn.json
  models/acorn.gltf
```

`package.json` holds the name other packs use to refer to this one. It is not published anywhere.

```json
{
  "name": "katamari-pack-forest",
  "version": "1.0.0",
  "private": true,
  "license": "CC0-1.0"
}
```

`pack.json` lists the content. Every list is optional.

```json
{
  "schemaVersion": "1.0.0",
  "id": "forest",
  "name": "Forest Floor",
  "version": "1.0.0",
  "packType": "objects",
  "entries": { "objects": ["objects/acorn.json"] },
  "license": "CC0-1.0",
  "author": "Your name",
  "creditsFile": "CREDITS.md"
}
```

`packType` is `objects`, `levels`, `characters`, `ball-skins`, `texture-packs`, `music` or `mixed`. The other lists in `entries` are `levels`, `characters`,
`ballSkins`, `texturePacks` and `music`.

**IDs:** every ID in your pack starts with your pack ID and a colon, for example `forest:acorn`. So content of two packs never collides.

## 2. Content

The exact rules are JSON Schema files in [`packages/schema/schemas/v1`](../packages/schema/schemas/v1). Editors such as VS Code can check your files with them.

### Object

```json
{
  "schemaVersion": "1.0.0",
  "id": "forest:acorn",
  "name": "Acorn",
  "category": "nature",
  "sizeCm": 4,
  "weightGrams": 8,
  "points": 15,
  "model": { "gltf": "models/acorn.gltf" },
  "sounds": { "pickup": "pickup_wood", "bump": "bump_wood", "sfxCategory": "wood" },
  "tags": ["tiny", "nature"],
  "license": "CC0-1.0",
  "author": "Your name"
}
```

- `sizeCm` decides when it can be picked up: the ball must be about 1.3 times as wide.
- `model.colliderExtents` is the width, height and depth of the model in metres. With it, the ball rolls on the real box of the object: a pole makes a long lump. Without it, the object is a sphere. `"collider": "sphere"` makes the edges of the box round, for fruit and balls.
- `sfxCategory` (`metal`, `wood`, `plastic`, `ceramic`, `soft`, `organic`, `glass`, `electronic`) sets the photo texture in the realistic style, and the sound of an item without one of its own.
- `pickup` is `pickup_` and one of the item sounds of the game, for example `pickup_cow`, `pickup_horn` or `pickup_food`. The list is in [sound.md](./design/sound.md#item-sounds).
- `powerUp` makes it a power-up: `{ "kind": "turbo", "durationSec": 7 }`. The kinds are `magnet`, `turbo` and `size-surge`. An optional `strength` from 0.5 to 2 makes the effect weaker or stronger.
- `easterEgg` makes it a hidden relic: `{ "nod": "what it refers to" }` plus the tag `easter-egg`.

### Character

`rigStyle` is `stiff` (steps like a toy) or `articulated` (smooth). Name the model's nodes `Hips`, `Torso`, `Head`, `LeftArm`, `RightArm`, `LeftLeg`, `RightLeg` and the
game animates them, and players can recolor them. Each part is its own mesh under its node; meshes bent by an armature (skinning) are not animated.
The model stands on y = 0, looks along +Z and is about 0.27 m tall, like the characters of the game. If yours has another size, set `model.scale`
(0.15 for a person of 1.8 m). A model without these names still works; it bobs as one piece.
`walk` adds an own movement while pushing: `swing` (body side to side), `hop` (the `Head` node hops), `lean` (far forward) or `twist` (body turns left and right).

### Ball skin

`shape` is `sphere`, `cube`, `dodecahedron`, `star`, or `custom` with a `model`. The model is scaled to the ball. The physics are the same for all.

### Texture pack

`materials` names your images. `surfaces` (floor, rug, platform, ramp, wall, decor, hill, pond), `materialTags` and `objects` (by `sfxCategory`) say where each one goes. `repeatM` is the
size of one tile in metres. `tint` 0 shows the image as it is; 1 colors it with the color of the object. Images must tile. See
[`photo.json`](../packages/pack-realistic/styles/photo.json).

### Music

Notes as MIDI numbers, 0 for a rest: `bpm`, `stepDiv` (steps per beat), `lead`, `bass`, and one chord for every four steps in `chords`. The game's synth plays it in a loop.
Audio files in packs are not supported yet. See [`calliope-caper.json`](../packs/carnival/music/calliope-caper.json).

### Level

See [make-levels.md](./make-levels.md). List the package names of the packs whose objects you use in `packDependencies`. The check tells you when one is missing.
Scenery models need no list: `"model": "forest:oak"` in a level is the file `models/oak.gltf` (or `.glb`) of the pack `forest`, with the same limits as other models.

## 3. Models

GLTF 2.0, `.gltf` or `.glb`. In Blender: File, Export, glTF 2.0, format **glTF Binary (.glb)**, compression **off**. One unit is one metre: a 4 cm acorn is 0.04 units.
Centre objects on their middle.

| Limit | Value |
|---|---|
| whole pack | 12 MB as download, 40 MB unpacked, 1,000 files |
| one model | 3 MB, 512 nodes, 256 primitives, 100,000 vertices to draw |
| one image | 1.5 MB, 1024x1024, PNG, JPEG or WebP |
| all images of a pack | 32 megapixels |
| one JSON file | 512 KB |
| one level | 1,500 objects, 400 surfaces, 600 scenery pieces, 300 pieces of ground, 20,000 pieces of painted line, 200 m, 60 minutes |

Buffers and images must be inside the model file. Links to other files or web addresses are refused, and so are Draco, Meshopt and KTX2 compression,
lights, shape keys, animations, skins and cameras: export the model without them. A file has one scene.

## 4. Check

```bash
pnpm validate:packs
```

This runs the same safety gate as the game, and the rules for packs in this repository: only data files next to `README.md` and `CREDITS.md`, one of the licenses CC0-1.0, CC-BY-4.0 or MIT, the folder
name is the pack ID, and every object has a name a player can read ("Jam Jar", not "object 3"): the game shows it at each pickup and in the collection. The build and the pull request run the same check.

Then look at it: `pnpm dev`, open the game, **Gallery**. After a change reload the page. Restart `pnpm dev` when you added a pack or changed its name.

For a pack outside this repository:

```bash
pnpm --filter @jeffscottward/katamari-schema exec tsx src/cli.ts /path/to/my-pack --with ../pack-starter
```

`--with` names the folder of a pack whose objects your levels use.

## 5. Later changes

Raise `version` in `pack.json` and `package.json`. Do not remove or rename objects, characters or balls: levels that players saved on their devices use them by ID.
