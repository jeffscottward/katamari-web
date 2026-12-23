# Katamari Web Phase 4: npm packs, gallery, editor, customizer, realistic mode

![Phase 4 infographic: npm pack through the safety gate into the game](./assets/phase4-architecture.png)

> The npm parts of this document (publishing, search, install, block list) were replaced on 2026-12-23 by
> [modules in one repository](./architecture-modules.md). It stays as the record of phase 4.

Author: Jeff Scott Ward (drafted by an agent for tracker card `game-katamari-4-mods`). Version target: `v0.4.0`.
Review: EGM consolidated review, 2026-12-23; all accepted findings are applied below.

## 1. The problem

Every object, level and character is already a JSON + GLTF file, and the engine needs no change for new content. But the app's
pack list in `apps/web/src/main.ts` is fixed: new content needs an edit, a build and a deploy. The packages are not on npm.
There is one ball look, four fixed characters, one low-poly visual style, and a level can only be made by editing JSON by hand.

### Current system in short

- A **pack** is a folder with `pack.json` that lists JSON files: **objects** (things to roll up: size, weight, points, model),
  **levels**, **characters** and **ball skins**. Models are GLTF files.
- A **level** (also shown as a "mission") has room bounds, **surfaces** (boxes and ramps; `kind` is floor, rug, platform, ramp, wall or
  decor; optional `materialTag` such as `walnut`) and **placements** (an `objectId` at a position). A level with a `story` block is a chapter.
- An object's `sounds.sfxCategory` (metal, wood, plastic, ceramic, soft, organic, glass, electronic) picks its sounds.
- At start the app hands bundled packs to the engine's `ContentRegistry`; `KatamariGame.loadMission(levelId)` plays one.
- The site is static files on a Cloudflare Worker. The Worker also runs rooms and the leaderboard and checks scores against a
  catalog of built-in levels and characters. See [Phase 3](./architecture-phase3.md).

## 2. Goals

1. A player installs a pack from npm inside the game, with no terminal, and plays it.
2. A pack that breaks any rule in 5.4 is refused with a message that names the file and the rule. The game never loads
   JavaScript from a pack.
3. A player makes a level in the browser, saves it, reloads the page and plays it. Phone and desktop.
4. A player changes the character (colors, proportions, hat) and the ball look. The simulation does not change.
5. A realistic mode replaces flat colors with CC0 photo textures and can be switched during a mission.
6. The gallery covers characters, ball skins, objects, levels, texture packs and music (owner request).
7. First-party packages are on npm under the owner's user scope, and third parties can publish with the same format.
8. Docs: `docs/play.md`, `docs/make-packs.md`, `docs/make-levels.md`, `docs/architecture.md`, `docs/v2-roadmap.md`.

## 3. Non-goals

- Custom or installed **levels** in online rooms or on the global leaderboard: the server only knows built-in levels. The UI says so.
- Audio files or scripts in packs. Music is note data (JSON) that the game's synth plays.
- A review or rating service, accounts, or our own registry.
- Showing other players' skins in multiplayer (needs a room protocol change; `docs/v2-roadmap.md`).

## 4. Acceptance checks

1. `@jeffscottward/katamari-pack-carnival` is not bundled. From the live gallery it installs from npm, its level plays to
   the results screen, and after a reload it is still installed.
2. A malformed pack (bad schema, external URL in a GLTF, missing file, oversize file, foreign ID prefix) is refused; the gallery
   shows file and reason; nothing is stored or registered.
3. A level made in the editor is saved, the page is reloaded, the level is in the mission list and plays.
4. A customized character and a chosen ball skin show in play and survive a reload. A run on a built-in level with them
   is accepted by the leaderboard. The same input gives the same simulation snapshots with every skin and character.
5. Realistic mode can be switched on and off during a mission; its textures load only on first use.
6. Checks 1 to 5 pass at 1440x900 and 375x812; every new screen has no clipped controls at 1024x768 and 812x375 too.
7. `pnpm build`, `validate:packs`, `typecheck`, `lint`, `test` and `test:e2e` pass; CI is green on the deployed commit; checks 1 to 5 pass live.
8. All public packages in 5.2 resolve on npm at `0.4.0`, and the five docs exist and are linked from the README.

## 5. Proposed architecture

### 5.1 Data flow

```mermaid
flowchart LR
  npm[(npm registry)] -->|tarball + integrity| gate
  file[.tgz file on device] --> gate[safety gate]
  gate -->|refused: file + rule| ui[gallery message]
  gate -->|valid| reg[ContentRegistry]
  gate -->|valid| idb[(IndexedDB)]
  idb -->|start| reg
  editor[level editor] -->|test play, save| check[level check] --> reg
  editor -->|save draft| idb
  custom[customizer] -->|save| reg
  custom -->|save| idb
  reg --> game[game]
```

Save registers at once, so a saved level or character is usable without a reload. When IndexedDB is blocked the registry
still gets it for the session and the UI says "not saved on this device".

### 5.2 Packages

Publishing a scoped package needs control of that scope. The owner does not control `@katamari`, so every workspace package moves
from `@katamari/<x>` to `@jeffscottward/katamari-<x>`.

| Package | State | Role | License | On npm | In the app bundle |
|---|---|---|---|---|---|
| `schema` | renamed | JSON Schemas, validators, pack rules, `katamari-validate` CLI | MIT | yes | yes |
| `controls`, `engine`, `net` | renamed | input, renderer + simulation, online | MIT | yes | yes |
| `mods` | new | npm source, `.tgz` read and write, install, storage | MIT | yes | yes |
| `pack-starter`, `pack-story`, `level-living-room` | renamed | built-in content | CC0-1.0 | yes | yes |
| `pack-realistic` | new | CC0 photo textures | CC0-1.0 | yes | addresses only; images load when first shown |
| `pack-carnival` | new | example pack | CC0-1.0 | yes | **no** |
| `web` | renamed | the site | none | no (private) | is the app |

Code packages are public because the owner asked that every part can be installed with npm.

### 5.3 Pack format changes

All changes are optional additions; existing 1.0.0 files stay valid.

| Change | Fields |
|---|---|
| `pack.entries.texturePacks`, `pack.entries.music` | lists of `.json` paths; `packType` adds `texture-packs`, `music` |
| `texture-pack.schema.json` | `id, name, license, author`; `materials{name: {map, normalMap?, repeatM, roughness, metalness, tint}}`; `surfaces{kind: name}`; `materialTags{tag: name}`; `objects{sfxCategory: name}`; `sources[{name,url,license}]` |
| `music.schema.json` | `id, title, artist, license, author, bpm` 40-240, `stepDiv` 1-4, `leadWave` and `bassWave` (`sine, triangle, square, sawtooth`), `lead[]`, `bass[]` (MIDI 0-127, 0 = rest, max 256), `chords[][]` (max 64 of max 6 notes) |
| `character.customization` | `colors{torso,head,arms,legs}`, `headScale, bodyScale, limbScale` 0.6-1.6, `accessory` (`none, party-hat, crown, top-hat, antenna, flower, headphones`), `accessoryColor` |
| `level.musicTrackId` | optional; `story.musicTrackId` stays first |

`repeatM` is the size in metres that one texture tile covers on surfaces (objects scale it to their size). `tint` 0 shows the photo color, 1 multiplies it by the model's
color. The ball skin schema exists and does not change.

**Dependencies.** A level's `packDependencies` holds npm names. The three story levels and their generator hold bare IDs today and
are converted; self-references are dropped. Built-in packs are listed in a constant map (npm name to pack ID): they always count as
installed and are never fetched. When another one is missing, the install is refused with "Needs `<npm name>`" and an Install button for that pack.
Automatic dependency installs are in `docs/v2-roadmap.md`.

**IDs.** In any pack that is not built in, every content ID starts with `<pack id>:`. The prefixes `starter`, `story`, `level`, `living-room`, `realistic`, `pack-starter`,
`pack-story` and `local` are reserved. A pack ID that a different npm name already owns is refused. The player's own content uses `local:`. Export rewrites it to the new pack ID.

### 5.4 Safety gate

One pure function, `validatePackFiles(files)`, lives in `schema`. The CLI fills `files` from a folder; the game fills it from a
tarball. So a pack that passes `katamari-validate` is not refused later for a format reason.

Install from npm:
1. `parsePackSpec` accepts `name` or `@scope/name` with an optional exact version or tag.
2. `GET https://registry.npmjs.org/<name>/<version or latest>` gives version, tarball URL, `integrity` (SHA-512) and sizes. Too big: refuse now.
   The tarball URL must be on `registry.npmjs.org`.
3. The tarball is streamed with a byte cap and its SHA-512 is compared with `integrity`. This proves the file is the one npm lists; it does not prove that the author is honest.
4. It is unpacked with a second byte cap. Only `.json, .gltf, .glb, .png, .jpg, .jpeg, .webp, .md` and `LICENSE` files are kept; JavaScript is dropped unread.
5. `validatePackFiles` runs, then `checkLevel` for each level against the objects of the pack and of installed packs.
6. The game loads each model once with the real loader.
7. Only when everything passes, the pack is stored and registered. Tabs take turns (Web Locks) and first read what other tabs have stored.

| Rule | Requirement |
|---|---|
| Download / unpacked / files | at most 12 MB / 40 MB / 1,000 |
| `pack.json` / other JSON / model / image | at most 64 KB / 512 KB / 3 MB / 1.5 MB |
| Paths | relative; no `..`, backslash, scheme or leading `/` |
| Schema and IDs | every entry valid; IDs unique; prefix rule (5.3) |
| GLTF format | version 2.0, at least one mesh, valid JSON or GLB container |
| GLTF buffers and images | embedded only; images PNG, JPEG or WebP by header |
| GLTF extensions required | `KHR_materials_unlit, _emissive_strength, _specular, _ior, _clearcoat, _sheen, _transmission, _volume`, `KHR_texture_transform, KHR_mesh_quantization`; any other extension is refused, also when it is not declared |
| GLTF size | at most 512 nodes, 256 primitives, 100,000 vertices to draw (the longer of positions and indexes); no node cycles; accessors aligned and inside their buffers; no shape keys, skins, animations, cameras or lights; only known keys and extensions, declared or not; 24 MB of vertex data; a GLB has one JSON part |
| Images | at most 1024x1024; at most 32 megapixels decoded per pack |
| Levels | at most 1,500 placements, 400 surfaces, 200 m per side, 60 min; every object known; at most 20,000 primitives and 3 million vertices in total |
| Installed | at most 30 packs, 100 MB |

Installing a name that is already installed from the same source replaces it in one step (Update), if every dependent level still
resolves. A file cannot replace an npm install or a built-in pack. Registry changes evict cached models of that pack.
The gate runs again on every stored pack at start, so newer rules apply. A pack that
fails then is listed as broken with Update (npm) and Remove.

Other protection: `/blocked-packs.json` on our site lists refused npm names and is checked at search, install and start. Community packs
carry an "unreviewed" label. All pack text is written with `textContent` or `escapeHtml`. The page has a strict
Content-Security-Policy without `'unsafe-eval'`; for that, the Ajv validators are generated as plain code at build time.
The only script from another address is Cloudflare Web Analytics, which Cloudflare adds to the live page.
A "loading mods" flag is set before saved mods are applied. It is cleared after 5 seconds of rendered frames on any screen, or when the page is
hidden or closed. Each tab has its own flag and holds a lock while it lives. A flag without a living tab means that start crashed: the game starts with mods off and says so.

### 5.5 Storage

IndexedDB `katamari-mods` v1: `packs` (key npm name), `levels` (key level ID), `characters` (key character ID). `localStorage`
`katamari:prefs:v1` holds the chosen character, skin and visual style. The first save asks for persistent storage. Drafts can always be saved,
also with problems; problems only block play and pack export. On a full disk the draft stays open and the editor offers Export.

### 5.6 Gallery

Tabs: Browse npm, Characters, Balls, Objects, Levels, Textures, Music, Installed. Browse shows a first-party list from a constant in the
app plus `GET https://registry.npmjs.org/-/v1/search?text=keywords:katamari-pack&size=40`, a name field and a file button. Built-in packs show
"Built in". Packs that are not installed show a text card (no model is loaded). Installed content shows a 3D thumbnail drawn by the game's own
renderer into a render target, so there is no second WebGL context. Actions: Use, Play, Edit a copy, Update, Remove. Remove
is refused with names when another pack or a saved level needs the pack; saved characters do not block it because each one stores its own copy of the model.

### 5.7 Level editor

A top-down 2D canvas for mouse and one finger. Tools: object, platform, ramp, rug, wall, start point, select, erase. Selected things
can be moved, rotated (surfaces in 90 degree steps), resized, duplicated and deleted. Settings: name, description, room
size, start size, goal, time, colors, music. Undo keeps 50 steps. Scatter adds random objects. Problems are shown in words on each change,
including "goal cannot be reached", found by rolling up reachable objects from small to large with the default pickup ratio.
Actions: Test play (returns to the editor), Save, Open, Copy, Delete, Export JSON, Export pack (`.tgz`), Import JSON. A copy keeps the license and names the
original author; opening another level asks first when changes are not saved. Heights come from the surface under the
point, with the same function the simulation uses. The simulation now treats a wall inside the room as solid; walls on the room's edge change nothing.

### 5.8 Character and ball

The customizer uses the game's own canvas as a showroom with the panel beside it. Colors go to the largest material of the node (`Torso`, `Head`, both arms, both legs);
each control is off when the model lacks its node. Materials are cloned first. `bodyScale` scales `Torso` in width and depth and is divided out of its
children; `limbScale` scales legs and arms and lifts the hips by the same amount. Accessories are built-in low-poly meshes on `Head`.

A run, ghost or room with a custom or installed character is sent as `starter:cosmic-roller`, or as the built-in character it is based on.

Ball skins build the core from `shape` and two colors, or a GLTF scaled to radius 1. The simulation has no skin or character input.

### 5.9 Realistic mode

Visual style is `low-poly` or a texture pack ID. "Realistic" is the built-in pack `realistic`; its images are downloaded when it is first used (the gallery's Textures tab shows four of them); Use on any installed texture
pack selects that one. Models have no UV coordinates, and their triangles are flat, so the engine computes box-projected UVs per triangle once, in object space:
one texture read, standard materials, and the texture sticks to rolling objects. Surfaces pick a material by `materialTag`, then `kind`; objects by `sfxCategory`.
Normals are smoothed at shallow angles and a neutral room environment adds reflections. Switching swaps materials and geometry in place.

### 5.10 Failure handling

| Failure | Result |
|---|---|
| npm down or offline | Browse says so; installed content and file install still work |
| Pack removed while its level is loaded | the mission keeps running; the list falls back to chapter 1 |
| Texture fails to load | that material stays low-poly; one notice |
| Removed pack owned the current music or style | first built-in track; low-poly |

## 6. Alternatives considered

- **Load the packages' JavaScript from a CDN.** Runs third-party code in the page. Rejected.
- **Fetch single files from jsDelivr.** Fewer bytes, but a second source to trust, no npm integrity check, a listing delay after publish, and
  `.tgz` support would still need its own path. Rejected.
- **Proxy npm through our Worker.** Could serve cached files in an outage, but spends free-tier requests and makes us a host of third-party files. Rejected.
- **New npm organisation `@katamari`.** Needs an extra account step by the owner. Rejected.
- **3D level editor.** Move and rotate handles need more precise input than one finger gives on a 375 px screen. Rejected for v0.4.0; in `docs/v2-roadmap.md`.
- **A second photo-real model per object.** Doubles the content work; this phase keeps one model for both styles. Rejected.
- **Triplanar shader.** Hides projection seams but reads each texture three times and patches Three.js shader code. Rejected; flat triangles do not need it.

## 7. Risks

| Risk | Type | Mitigation | What remains |
|---|---|---|---|
| Hostile pack content | security | gate, no JavaScript, CSP, text escaping, blocklist | offensive names or models show until blocked |
| A pack crashes the GPU or tab | security, scale | size limits, mods-off start | one crash |
| Storage cleared by the browser | data loss | persistent storage request, export | the browser may refuse |
| npm sign-in is a human step | schedule | everything else ships first | checks 1 and 8 stay open on the card until the sign-in |
| Realistic mode is slow on old phones | scale | one texture read, 512 px textures, low-poly is the default | phone frame time is not measured in this phase |

## Detailed Implementation Plan

Each step ends with `pnpm build`, `typecheck`, `lint`, `test` (and `validate:packs` from step 5). C = create, M = modify.

| # | Files | Change |
|---|---|---|
| 1 | M every `package.json`, `pnpm-lock.yaml`, imports in `packages/*/{src,tests,scripts}`, `apps/web/{src,worker}`, `scripts/**`, `e2e/**`, `README.md`; M `packages/level-living-room/levels/living-room.json`, `packages/pack-story/{levels/*.json,scripts/generate-story-pack.mjs}`; C `LICENSE` in code packages | Scope rename, version 0.4.0, `license`, `files`, `keywords`, `publishConfig.access`; remove `private` from `net` and `pack-story`; npm names in `packDependencies` |
| 2 | C `packages/schema/schemas/v1/{texture-pack,music}.schema.json`, `scripts/generate-validators.mjs`, `src/generated/validators.ts`, `src/{pack-rules,gltf-rules,image-rules,growth}.ts`; M `schemas/v1/{pack,character,level}.schema.json`, `src/{types,validate,node,cli,index}.ts`, `tests/schema.test.ts`, `packages/net/src/anti-cheat.ts` | New formats, gate, generated validators (a test fails when they are stale), shared sphere-volume helpers |
| 3 | C `packages/mods/{package.json,tsconfig.json,LICENSE}`, `src/{errors,pack-spec,npm-source,tar,install,store,level-draft,export-pack,index}.ts`, `tests/*.test.ts` | Contracts below |
| 4 | M `packages/engine/src/{content/registry,audio/music-player,render/scene,render/character-animator,sim/simulation,game,index}.ts`; C `src/render/{ball-skin,character-style,surface-style,showroom}.ts`, `tests/phase4.test.ts` | Contracts below |
| 5 | M `packages/pack-starter/{pack.json,src/index.ts,scripts/generate-pack.mjs}`, `package.json` (`validate:packs`); C `packages/pack-starter/ball-skins/*.json`, `packages/pack-carnival/**`, `packages/pack-realistic/**` | Content tables below |
| 6 | C `apps/web/src/{mods-service,prefs,gallery-screen,customizer-screen,editor-screen,dom}.ts`, `src/mods.css`, `public/{_headers,blocked-packs.json}`; M `src/main.ts`, `index.html`, `package.json` | Screens, splash and options entries, mission list with installed and own levels, guards for local levels, online character ID rule |
| 7 | M `apps/web/worker/index.ts` (version in `/api/health`), `scripts/local-online-server.mjs` (sends the headers of `dist/_headers`); C `scripts/publish-packages.mjs` | `pnpm pack`, fail if a packed `package.json` still has `workspace:`, publish in dependency order, skip versions on npm, stop on the first error, `--dry-run` |
| 8 | C `e2e/phase4.spec.ts`; M `e2e/katamari.spec.ts` (version check) | Install from a mocked registry, bad packs, `.tgz`, editor save and reload, customizer, skins, realistic switch, four sizes, no CSP violations |
| 9 | M `README.md`; C the five docs | Goal 8 |
| 10 | none | PR, CI, merge, `wrangler deploy` of the merged commit. The owner signs in to npm; `scripts/publish-packages.mjs`; then checks 1 to 5 live. No sign-in: deploy anyway, keep checks 1 and 8 open |

### Contracts

```ts
// schema
interface GateIssue { file: string; rule: string; message: string }
interface ValidPack { manifest; objects; levels; characters; ballSkins; texturePacks; music;
  models: Map<path, { bytes: Uint8Array; primitives: number; vertices: number }>; images: Map<path, { bytes: Uint8Array; mime: string }> }
validatePackFiles(files: ReadonlyMap<string, Uint8Array>, opts: { builtIn?: boolean }): { ok: true; pack: ValidPack } | { ok: false; issues: GateIssue[] }
checkLevel(level, lookupObject): GateIssue[]   // used by the CLI, the installer and the editor
// mods (depends on schema only)
parsePackSpec(text): { name: string; version: string } | null
interface StoredPack { name; version; source: 'npm' | 'file'; integrity; installedAt; bytes; files: Record<string, Uint8Array> }
interface ModStore { persistent: boolean; list(table); put(table, value); delete(table, key) }   // tables: packs, levels, characters
preparePackInstall(input: { spec } | { tgz }, env: { fetch; builtIns; lookupBuiltIn; installed; savedLevels; blocked }): Promise<{ stored; pack }>  // throws PackError { issues, needs: string[] }
simulateMaxDiameter(level, lookupObject): number
readTgz(bytes): Promise<Map<string, Uint8Array>>; writeTgz(files): Promise<Uint8Array>
// engine
ContentPackBundle += texturePacks?, music?, imageUrls?   // registerPack: check all, then commit; owner map for every ID and model path
registry.unregisterPack(packId); getAllBallSkins(); resolveBallSkinGltf(id); getAllTexturePacks(); getTexturePack(id); getAllMusic()
game.addPack(bundle); game.removePack(packId); game.setBallSkin(id); game.setVisualStyle('low-poly' | texturePackId)
game.showInShowroom({ characterId, customization, skinId }); game.renderThumbnail(kind, id)
renderer.evictModels(ids)   // after unregisterPack and after a character is saved again
```

### Content

Starter skins: `starter:smooth-orb` (sphere, #38bdf8, #f8fafc), `starter:dice-cube` (cube, #f8fafc, #f43f5e), `starter:nova-star` (star, #facc15, #fb7185),
`starter:night-core` (dodecahedron, #312e81, #a78bfa).

Carnival (pack ID `carnival`): objects ticket 4 cm, popcorn-kernel 3, candy-apple 9, peanut-bag 12, juggling-pin 20, toy-drum 26, ring-bottle 16, balloon 30, prize-bear 38,
cotton-candy 24, strongman-bell 48, popcorn-cart 95, carousel-horse 110, striped-tent 180; level `carnival:midway` (28 x 28 m, start 10 cm, goal 90 cm, 240 s);
character `carnival:ringmaster-rolo`; skin `carnival:gumball-machine` (GLTF) and `carnival:big-top` (sphere, #ef4444, #fef3c7); track `carnival:calliope-caper` (138 bpm).

Realistic (pack ID `realistic`), ambientCG assets at 512 px with color and normal map: floor WoodFloor051, wood Wood049, metal Metal032, fabric Fabric030, carpet
Carpet012, plaster PaintedPlaster017, ground Ground037, grass Grass004, paving PavingStones070, plastic Plastic010, stone Marble012, paper Paper001.
Surfaces: floor floor, rug carpet, platform wood, ramp wood, wall plaster, decor plastic. Objects: metal metal, wood wood, plastic and electronic plastic, ceramic
and glass stone, soft fabric, organic paper. Material tags are mapped from the tags that built-in levels use.

### Tests

Gate: one case over the limit for each rule, and one at the limit where the two are easy to mix up; files that readers count differently; a hash mismatch; a tarball with `..`; a missing dependency leaves store and registry unchanged; two reloads without playing keep mods on. Registry: a
failed `registerPack` changes nothing; unregister then reinstall. Simulation: equal snapshots across skins and characters. Mutation check: remove the hash, path and ID
prefix rules one at a time; the suite must fail each time.

Rollback: `npx wrangler rollback` returns the site to Phase 3. Phase 4 adds no server data. npm versions are immutable; a bad pack version is
deprecated, a patch version is published and players get it with Update.
