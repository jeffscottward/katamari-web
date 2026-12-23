# Katamari Web: all modules in one public repository

![Before: packs came from the npm registry. After: packs are folders in this repository and arrive by pull request](./assets/modules-before-after.png)

Reviewed on 2026-12-23 by seven fresh readers (EGM); the accepted findings are part of this text. It replaces goals 1 and 7, the npm search, npm install,
update and block list of [phase 4](./architecture-phase4.md). The pack format, the ID prefix rule, the size limits and the storage of player content stay as
described there.

## 1. The problem

The game is built from **packs**. A pack is a folder of data (JSON files and GLTF models) with a `pack.json` that lists objects, levels, characters, ball
skins, texture sets and music. In version 0.4 four packs were compiled into the site. All others were published to the npm registry, and players
installed them from there inside the game.

The owner decided on 2026-12-23: only GitHub. People should be able to pull the code and contribute, and the packs are modules inside this one repository.
In version 0.4 that did not work:

- the repository was private, and had no root license and no contributor guide;
- a pack that was in the repository but not one of the four compiled ones reached players only through npm;
- adding a pack to the site meant editing TypeScript.

## 2. Goals

1. A new pack is **one new folder**. No other file changes, also not the lockfile. After the merge and the next deploy it is in the game for everyone.
2. The gallery lists every pack of the repository.
3. No npm publishing and no npm download remain, neither in the scripts nor in the game nor in its Content Security Policy. This includes the code packages:
   who wants the engine or the schema clones the repository.
4. A stranger can clone, install, test and build from the README alone, and runs the same checks as the pull request.

### Not goals

Unpublishing the ten packages that are on npm (a separate decision); a server that takes uploads; changes to the pack format; online rooms and global scores for
levels of contributed packs.

## 3. Design

### 3.1 Words

| Word | Meaning |
|---|---|
| core pack | a pack in `packages/` that `apps/web/src/main.ts` imports: starter, living room, story, realistic |
| module pack | a folder in `packs/`; today `packs/carnival` |
| pack file | a `.tgz` the player opened; it is stored in the browser |
| pack ID | `id` in `pack.json`, for example `carnival`. Every object, level, character and ball ID starts with it: `carnival:midway` |
| package name | `name` in `package.json`, for example `katamari-pack-forest`. Levels use it to list the packs they need |
| safety gate | `validatePackFiles` in `packages/schema`: format, size limits, allowed file types, no links to other places, no code |

### 3.2 Two folders

`packages/` holds code and the core packs and is a pnpm workspace. `packs/` is outside the workspace. That has three effects:

- a new pack changes no lockfile;
- pnpm never runs a script from a contributed `package.json`. Inside the workspace `pnpm build` would, also on the machine that deploys;
- the place says what a pack is, so no list of core packs is needed.

### 3.3 From folder to game

1. **Check.** `checkRepoPacks` in `packages/schema/src/node.ts` runs the gate on all packs. Module packs must also: contain only data files, `README.md` and the credits file; have the pack ID as folder
   name, so no ID can be there twice; have a package name nobody else has; and use CC0-1.0, CC-BY-4.0 or MIT. Then it checks all levels against the objects of all packs.
   `pnpm validate:packs` and the build call this one function.
2. **Build.** The Vite plugin `apps/web/vite-repo-modules.ts` writes each module pack as one file, `/assets/<id>-<hash>.tgz`, and gives the app the list `REPO_MODULES` with ID, package
   name, title and address. The hash changes with the content and `/assets/*` is cached for a year, so a browser downloads each version once.
3. **Start.** `ModsService` downloads these files, runs the gate and registers the content like that of a core pack. The player's own levels and pack files follow,
   because they may use objects of a module pack.
4. **Gallery.** The first tab, **Modules**, lists all packs with a picture, their content, author, license, a play button and a link to the folder on GitHub.

Module packs are always on. Nothing is stored, updated or removed, and there is no second copy that gets old.

### 3.4 Pack files stay

The level editor and the customizer export a `.tgz`, and the gallery opens such files. This is how a player gives a level to a friend. The tab **Installed** is now **My packs** and has
the file button. Unpacked into `packs/<id>`, an exported file is a complete contribution.

### 3.5 What players of version 0.4 keep

| Stored in the browser | What happens |
|---|---|
| carnival, installed from npm | not used while the module pack is there, and steps in when that does not load. IDs are the same, so own levels, the chosen character and the chosen ball still work |
| any other npm pack | stays and works like a pack file |
| a pack file with the name or ID of a module pack that was added later | kept but switched off, with the reason and a remove button |

### 3.6 When something goes wrong

| Failure | Result |
|---|---|
| a module pack does not load within 8 seconds or does not pass | the game starts without it. A short message points to the Modules tab, which shows the reason. A stored 0.4 copy is used if there is one. The player plays with the default character or ball; the saved choice does not change and is back at the next good start |
| an own level needs an object of that pack | it is listed as a draft until the pack is back; nothing is deleted |
| a pack file needs that pack | it is switched off with the reason until the pack is back |
| a new pack file uses the name or ID of a pack of the game | refused with a message that names the pack |
| a contributed pack breaks a rule | the pull request check and the build fail and name file and rule |
| a harmful or copied pack was merged | delete the folder, merge, deploy |
| the last start crashed while player content loaded | the player's packs and characters stay off once, as before. Module packs load: registering one draws nothing, a model is only drawn when it is used |

### 3.7 Cost

The carnival pack is 69 KB as a file. The title screen does not wait for it, but the saved character and room invitations wait for all module packs, at most 8 seconds. The download at each first start grows
with each contribution. Above about 3 MB for all packs, the next step is to load a pack when its level or character is first used; the list in `REPO_MODULES` is the place to add what
the gallery needs for that.

### 3.8 Trust

Content of the site reaches players only after a check, a review and a merge. Before, anyone could publish a pack to npm and players could install it unreviewed. The block list worked by npm name and is gone with it. Pack files are not
reviewed: the player chooses to open them, and they pass the same gate. The game never runs code from a pack.

Workflows of pull requests from forks get a read-only token and no secrets, and GitHub holds them back for a new contributor until a maintainer starts them. Deploys stay manual.

## 4. Alternatives

| Alternative | Why not |
|---|---|
| Keep npm for contributed packs | Each contributor needs an npm account and a publish step, each player an install step, and nobody reviews the content. The owner decided against it |
| Module packs inside `packages/` | One folder less to explain. But scripts of strangers would run in the build, and each pack would add a line to the lockfile |
| Keep the install button and download module packs on request | The start stays small. But content of the game would be hidden behind a click, and each stored copy needs version checks and updates |
| Compile all packs into the main script | No plugin. But the first download grows before anything is visible, and each pack needs a TypeScript entry file |
| Vite's `import.meta.glob`, as `realistic-pack.ts` uses for its photos | Fits one known pack. For all packs it means about 40 requests for each, and it goes around the gate |
| Load packs from GitHub at run time | New content without a deploy. But another outside address, rate limits, and a game that breaks when GitHub is down |
| One GitHub repository for each pack | Each needs its own checks, and the site build would have to fetch and pin all of them |

## 5. Making the repository public

Publishing cannot be taken back, so the order matters:

1. Scan all branches, all commits, pull request texts, workflow logs and every picture for secrets, private addresses, account data, video frames of the original
   game and Bandai Namco assets. A real finding stops the work.
2. Merge the license, the contributor guide and this change; scan again.
3. Set the repository to public, turn on secret scanning, and clone it without a login to prove that the README works.
4. Deploy the merged commit and run the browser tests against the live site.

To go back: `npx wrangler rollback`.

## 6. Tests

| Test | Proves |
|---|---|
| `packages/schema/tests/pack-rules.test.ts`, "packs of the repository" | a new folder is found; each rule names pack and reason |
| `packages/mods/tests/mods.test.ts` | names and IDs of the game are refused; the carnival pack survives packing |
| `e2e/phase4.spec.ts`, "every pack folder is in the game" | each folder has a card; carnival level, character and ball work without an install; no request leaves the site; no console error |
| same file, "a module that does not load" | the message, and that the saved choice comes back |
| same file, "the copy that version 0.4 stored" | the module wins, the old copy steps in when it does not load, other packs stay |
| by hand, in a clean clone | a new folder and nothing else puts a pack into the game; the README commands work without a login |
