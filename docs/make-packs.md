# Make a pack

A pack is an npm package with a `pack.json` file and data files next to it. No code is needed, and code in a pack is ignored.

The quickest way is inside the game: the level editor and the customizer have an export to `.tgz`. That file is a complete npm package; go to
[Publish](#publish). The rest of this page is for packs with your own models, textures or music.

A full example is [`packages/pack-carnival`](../packages/pack-carnival).

## 1. Files

```
my-pack/
  package.json
  pack.json
  CREDITS.md
  objects/acorn.json
  models/acorn.gltf
```

`package.json` needs a name, a version and the keyword `katamari-pack`. The keyword puts the pack in the in-game gallery.

```json
{
  "name": "katamari-pack-forest",
  "version": "1.0.0",
  "description": "Things from the forest floor",
  "keywords": ["katamari-pack"],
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
- `sfxCategory` (`metal`, `wood`, `plastic`, `ceramic`, `soft`, `organic`, `glass`, `electronic`) sets the sound and the photo texture in the realistic style.
- `powerUp` makes it a power-up: `{ "kind": "turbo", "durationSec": 7 }`. The kinds are `magnet`, `turbo` and `size-surge`. An optional `strength` from 0.5 to 2 makes the effect weaker or stronger.
- `easterEgg` makes it a hidden relic: `{ "nod": "what it refers to" }` plus the tag `easter-egg`.

### Character

`rigStyle` is `stiff` (steps like a toy) or `articulated` (smooth). Name the model's nodes `Hips`, `Torso`, `Head`, `LeftArm`, `RightArm`, `LeftLeg`, `RightLeg` and the
game animates them, and players can recolor them. Each part is its own mesh under its node; meshes bent by an armature (skinning) are not animated.
The model stands on y = 0, looks along +Z and is about 0.27 m tall, like the characters of the game. If yours has another size, set `model.scale`
(0.15 for a person of 1.8 m). A model without these names still works; it bobs as one piece.

### Ball skin

`shape` is `sphere`, `cube`, `dodecahedron`, `star`, or `custom` with a `model`. The model is scaled to the ball. The physics are the same for all.

### Texture pack

`materials` names your images. `surfaces` (floor, rug, platform, ramp, wall, decor), `materialTags` and `objects` (by `sfxCategory`) say where each one goes. `repeatM` is the
size of one tile in metres. `tint` 0 shows the image as it is; 1 colors it with the color of the object. Images must tile. See
[`photo.json`](../packages/pack-realistic/styles/photo.json).

### Music

Notes as MIDI numbers, 0 for a rest: `bpm`, `stepDiv` (steps per beat), `lead`, `bass`, and one chord for every four steps in `chords`. The game's synth plays it in a loop.
Audio files are not supported yet. See [`calliope-caper.json`](../packages/pack-carnival/music/calliope-caper.json).

### Level

See [make-levels.md](./make-levels.md). List the npm names of packs whose objects you use in `packDependencies`. The game's own packs are always there; for others the player
is asked to install them first.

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
| one level | 1,500 objects, 400 surfaces, 200 m, 60 minutes |

Buffers and images must be inside the model file. Links to other files or web addresses are refused, and so are Draco, Meshopt and KTX2 compression,
lights, shape keys, animations, skins and cameras: export the model without them. A file has one scene.

## 4. Check

```bash
npx --package @jeffscottward/katamari-schema katamari-validate ./my-pack
```

This is the same check the game runs. When your levels use objects of another pack, also the game's own ones, get that pack and name its folder with `--with`:

```bash
npm install @jeffscottward/katamari-schema @jeffscottward/katamari-pack-starter
npx katamari-validate ./my-pack --with node_modules/@jeffscottward/katamari-pack-starter
```

Then try it: `npm pack` makes a `.tgz`, and Gallery, **Install a .tgz file** installs it on your device only. The game also loads every model once during
the install and refuses the pack when one cannot be shown.

## Publish

```bash
npm login
npm publish --access public                # in the pack folder
npm publish ./my-level.tgz --access public # or a file exported from the game
```

Exported files use the name `katamari-pack-<title>`. If npm says the name is taken, change `name` in `package.json`; a scope of your own (`@you/...`) is always free.
npm search can take a while to list a new package. Until then, players can type the name in the gallery.

For a new version raise `version` in both files. Do not remove objects that people may use in their levels: the game then keeps the old version for them.

**Rights:** publish only what you made or may share, and name your sources in `CREDITS.md`. An exported copy of a level or character keeps the license and the
name of the original author. The export is off unless the license is a known open one (CC0, CC BY, CC BY-SA, CC BY-NC, MIT and similar). Packs with content of other games are blocked.
