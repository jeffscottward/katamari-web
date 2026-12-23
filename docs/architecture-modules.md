# Katamari Web: all modules in one public repository

![Before: packs came from the npm registry. After: packs are folders in this repository and arrive by pull request](./assets/modules-before-after.png)

Status: design for version 0.5. It replaces the npm parts of [phase 4](./architecture-phase4.md); the rest of that document still holds.

## 1. The problem

The game is built from **packs**. A pack is a folder of data (JSON files and GLTF models) with a `pack.json` that lists objects, levels, characters, ball
skins, texture sets and music. Four packs are compiled into the site today. All others were meant to be published to the npm registry, and players
installed them from there inside the game.

The owner decided on 2026-12-23: no npm. People should be able to pull the code from GitHub and contribute, and the packs are modules inside this one
repository. npm is a channel for developer tools, not for game content.

Today that does not work:

- the repository is private, and has no root license and no contributor guide;
- a pack that is in the repository but not one of the four fixed ones (for example `packages/pack-carnival`) reaches players only through npm;
- adding a pack to the site means editing TypeScript in `apps/web/src/main.ts`.

## 2. Goals

1. A new pack is **one new folder** under `packages/`. No other file changes. After the merge and the next deploy it is in the game for everyone.
2. The gallery lists every pack of the repository.
3. No npm publishing and no npm download remain, neither in the scripts nor in the game nor in its Content Security Policy.
4. A stranger can clone, install, test and build from the README alone, and gets the same checks locally as in the pull request.

**Not goals:** unpublishing the ten packages that are on npm; a server that takes uploads; changes to the pack format; rankings for levels of
contributed packs.

## 3. Design

### Words used below

| Word | Meaning |
|---|---|
| core pack | one of the four packs that are compiled into the site: `pack-starter`, `level-living-room`, `pack-story`, `pack-realistic` |
| module pack | any other folder in `packages/` that has a `pack.json`; today `pack-carnival` |
| file pack | a pack the player opened from a `.tgz` file on their device |
| safety gate | `validatePackFiles` in `packages/schema`: format, size limits, allowed file types, no links to other places, no code |

### From folder to game

1. **Build.** A small Vite plugin, `apps/web/vite-repo-modules.ts`, looks for module packs. It runs the safety gate on each and stops the build when one fails.
   It writes each as one compressed file to `/assets/<folder>-<hash>.tgz` and gives the app a list of `{ folder, name, title, url }`.
   The hash changes with the content, so browsers never keep an old copy.
2. **Start.** `ModsService` downloads these files from the game's own address, unpacks them, runs the same gate and registers the content like that of a core
   pack. This happens before the player's saved levels and file packs load, because those may use objects of a module pack.
3. **Gallery.** The first tab, **Modules**, lists all core and module packs with a picture, what is in them, author, license and a link to the folder on
   GitHub. The other tabs already show everything that is registered.

Module packs are always on. There is no install button for them, so there is nothing to store, update or remove, and no second copy that gets old.

### File packs stay

The level editor and the customizer export a `.tgz`, and the gallery opens such files. This is how a player shares a level with a friend and how a
contributor tries a pack. It never used npm. The tab is renamed from **Installed** to **My packs** and gets the file button.

An exported file is also the start of a contribution: unpacked into `packages/<folder>`, it is a valid module pack.

### What players of version 0.4 keep

Version 0.4 stored npm packs in the browser. After the update:

| Stored pack | What happens |
|---|---|
| has the name of a module pack (carnival) | the stored copy is deleted at the next start; the pack of the game takes its place, with the same IDs, so own levels, the chosen character and the chosen ball still work |
| any other npm pack | stays and works like a file pack; it has no update button any more |

### When something goes wrong

| Failure | Result |
|---|---|
| a module pack does not download (offline, 15 s limit) or does not pass | the game starts without it. The Modules tab shows the pack with the reason and "Reload the page to try again". The player's choice of a character or ball from that pack stays saved for the next start |
| a file pack uses the name or the pack ID of a core or module pack | refused with a message that names the pack |
| a contributed pack is broken | the check on the pull request fails; the build would fail as well |
| the last start crashed while a player's own packs loaded | own packs stay off once, as before. Core and module packs load, because they were tested |

### Cost

The carnival pack is 70 KB compressed, and the title screen does not wait for it. All module packs load at every start, so this grows with each contribution. When their
sum passes 3 MB the build prints a warning; the next step would then be to load a pack when its level or character is first used.

### Trust

Before, anyone could publish a pack and players could install it unreviewed. Now content reaches players only after a review and a merge. The block list
(`blocked-packs.json`) could only stop packs by npm name; without npm it has no use and is removed. File packs still pass the safety gate, and the game never runs
code from a pack.

Workflows of pull requests from forks get a read-only token and no secrets. Deploys stay manual.

## 4. Alternatives

| Alternative | Why not |
|---|---|
| Keep the install button and download module packs from the game's own address on request | Smaller change, and the start stays small. But content that is part of the game would be hidden behind a click, and each stored copy needs version checks and updates. Worth it again when packs are many (see Cost) |
| Compile all packs into the main script | No plugin. But the first download grows with each pack before anything is visible, and each pack needs a TypeScript entry file as the core packs have |
| Vite's `import.meta.glob` on all pack files | No plugin. But about 40 small requests for one pack, and it goes around the safety gate |
| Load packs from GitHub at run time | New content without a deploy. But a new outside address in the Content Security Policy, rate limits, and a game that breaks when GitHub is down |
| One GitHub repository per pack | The owner asked for one repository |

## 5. Making the repository public

Order matters, because publishing cannot be taken back:

1. Scan all branches, all commits, pull request texts, workflow logs and every picture for secrets, private addresses, account data, video frames
   of the original game and Bandai Namco assets. A real finding stops the work and is reported.
2. Merge the license, the contributor guide and this change.
3. Set the repository to public and clone it without a login to prove that the README works.

## Detailed Implementation Plan

Each step is one commit and leaves `pnpm build && pnpm typecheck && pnpm lint && pnpm test` green.

### Step 1: no publishing

- `scripts/publish-packages.mjs`: delete. `package.json`: remove the script `publish:npm`; change the description to "Modular Three.js rolling-ball game; every pack is a module in this repository".
- `packages/*/package.json` (10 files): add `"private": true`, remove `publishConfig` and `files`. Names stay: levels refer to packs by these names.

### Step 2: module packs in the build

- `packages/schema/src/node.ts`: add

  ```ts
  /** Compiled into the site; apps/web/src/main.ts imports them. Every other pack folder is a module pack. */
  export const CORE_PACK_FOLDERS: ReadonlySet<string>; // the four folders of section 3
  export interface RepoPack { folder: string; dir: string; core: boolean }
  /** Folders in `packagesDir` with a pack.json, sorted by name. */
  export function listRepoPacks(packagesDir: string): RepoPack[];
  ```

- `packages/schema/src/cli.ts`: add `--repo <packages-dir>`. It checks every folder of `listRepoPacks` (core ones with the `builtIn` option, others without), then
  `validateLevelsTogether` on all of them. New errors: two packs with the same pack ID, two packs with the same package name, a pack without a `package.json` name.
- `package.json`: `validate:packs` becomes `pnpm --filter @jeffscottward/katamari-schema exec tsx src/cli.ts --repo ..`.
- `apps/web/vite-repo-modules.ts` (new): Vite plugin for the virtual module `virtual:repo-modules`, which exports `REPO_MODULES: ReadonlyArray<{ folder; name; title; url }>`.
  In a build: `validatePackDirectory`, then `writeTgz(readPackDirectory(dir))`, then `emitFile`, and the URL through `import.meta.ROLLUP_FILE_URL_<ref>`. In `pnpm dev`: the
  files are served at `/modules/<folder>.tgz` and built again on each request. Types in `apps/web/src/vite-env.d.ts`.
- `apps/web/package.json`: no dependency on module packs, so that one new folder is enough.

### Step 3: the game uses them

- `packages/mods/src/npm-source.ts`: delete. `pack-spec.ts`: replace by `isPackageName(name)` and `isVersion(version)`.
- `packages/mods/src/install.ts`: `preparePackInstall(tgz: Uint8Array, env)`. `InstallEnv` loses `fetch` and `blocked`; `builtIns` becomes `ReadonlyMap<package name, pack ID>`.
  A file pack with a name or pack ID from this map is refused.
- `packages/mods/src/errors.ts`: remove `needs`. `store.ts`: remove `source` and `integrity` from `StoredPack`; old rows may still have them and are read as they are.
- `packages/mods/src/export-pack.ts`: the exported `package.json` gets `"private": true` and no keyword; the exported README explains how to share the file and how to contribute it.
- `apps/web/src/mods-service.ts`: `constructor(game, core, modules)`; `load()` first loads the modules in parallel, each with a 15 s limit, and registers those that pass; then
  deletes stored packs with a module's name; then continues as today. New: `builtInPacks()`, `failedModules`, `moduleLevels()`. Gone: `blocked`, `refreshBlocked`, npm install.
- `apps/web/src/main.ts`: pass `REPO_MODULES`; the mission list shows levels of module packs after the core ones; a choice from a failed module falls back without being overwritten.
- `apps/web/src/gallery-screen.ts`: tabs **Modules** and **My packs** as in section 3; search box, npm name field, update buttons and the fixed pack list are removed.
- `apps/web/public/_headers`: remove `https://registry.npmjs.org`. `apps/web/public/blocked-packs.json`: delete.

### Step 4: contributors

- `LICENSE`: MIT, for the code. Content packs keep CC0-1.0 in their own `LICENSE`.
- `CONTRIBUTING.md`: set up, add a pack (from the editor or by hand), checks, rights, review. `.github/pull_request_template.md`: short checklist with the rights question.
- `README.md`, `docs/*.md`: no npm; the contributor path; the v2 list.
- `.github/workflows/ci.yml`: `permissions: contents: read`; `validate:packs` before the build, so a pack error shows first.

### Tests

| Test | Proves |
|---|---|
| `packages/schema/tests`: `listRepoPacks` finds every pack folder and marks the core ones; `--repo` fails on a doubled ID | discovery |
| `packages/mods/tests`: name and ID of a built-in pack are refused; an exported file unpacked into a folder passes `validatePackDirectory` | file packs, contribution path |
| `e2e/phase4.spec.ts`: every folder of `listRepoPacks` has a card in the Modules tab without an error; the carnival level plays with its character and ball without any install | goals 1 and 2 |
| same file: a stored 0.4 copy of carnival is gone after a start and the chosen character stays | players of 0.4 |
| same file: the module file is blocked: the game starts, the card says why, the choice stays saved | failure table |
| same file: no request leaves for `registry.npmjs.org`; the page has no console error | goal 3 |
| manual: a scratch pack folder is added in a clean clone; nothing else is edited; it is in the game | goal 1 |
| manual: anonymous clone, README commands | goal 4 |

### Rollout

Merge after green CI, make the repository public, deploy with `pnpm deploy:cf` from the merged commit, run the browser tests against the live site.
To go back: `npx wrangler rollback`. A browser that opened the new version has lost only the stored carnival copy; version 0.4 offers it again from npm.
