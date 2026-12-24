# Bundlebop

A rolling-ball game for the browser, made of parts anyone can replace. Every object, level, character, ball and texture set is
a data file in this repository. Play it at **[katamari.jeffscott.world](https://katamari.jeffscott.world)** on a phone, tablet or computer.

![Anyone adds a folder; checks and a review; one public repository; all modules are in the game](./docs/assets/modules-before-after.png)

| I want to | Read |
|---|---|
| play: controls, modes, gallery, saving | [docs/play.md](./docs/play.md) |
| **add my own level, object or character to the game** | [CONTRIBUTING.md](./CONTRIBUTING.md) |
| make a pack with my own models | [docs/make-packs.md](./docs/make-packs.md) |
| make a level | [docs/make-levels.md](./docs/make-levels.md) |
| match the look of the game | [docs/art-bible.md](./docs/art-bible.md) |
| understand or change the code | [docs/architecture.md](./docs/architecture.md) |
| know how it sounds, and why | [docs/design/sound.md](./docs/design/sound.md) |
| see what may come next | [docs/v2-roadmap.md](./docs/v2-roadmap.md) |

## What is in the game

- Six story chapters, a free-roll level, with people, animals and vehicles that move, ramps, launch pads and platforms that carry the ball.
- A ball that rolls on the shape of its items: a long one makes it bump, more items make it round again ([how](./docs/design/ball.md)).
- Power-ups, hidden relics, grades, a circular minimap and a 3D map of explored areas on the pause screen.
- Online rooms for up to 8 players, a global leaderboard that checks scores, and ghost races that also work offline.
- A gallery of all packs, a level editor for mouse and touch, a character and ball customizer, and a realistic
  style with photo textures.
- Keyboard, twin-stick gamepad and touch controls.

## Modules

Content packs. A new folder in `packs/` is in the game without any other change.

| Folder | What it is |
|---|---|
| [`packages/pack-bundlebop`](./packages/pack-bundlebop) | the first three chapters (city, park, kids room), the Mending Crew, the quilt ball, 301 objects, 45 people, 101 scenery models |
| [`packages/pack-starter`](./packages/pack-starter) | 30 objects, one character, five balls |
| [`packages/pack-story`](./packages/pack-story) | chapters four to six, 18 objects, three characters |
| [`packages/level-living-room`](./packages/level-living-room) | the free-roll level |
| [`packages/pack-realistic`](./packages/pack-realistic) | CC0 photo textures |
| [`packs/carnival`](./packs/carnival) | a night level, 14 objects, a character, two balls, a music track |

The first five are core packs: the site compiles them in, so the title screen and the story start at once.

Code, as packages of one pnpm workspace. None of them is published to a registry.

| Folder | What it is |
|---|---|
| [`packages/schema`](./packages/schema) | JSON Schemas, types and the safety gate every pack must pass |
| [`packages/mods`](./packages/mods) | reads, checks, stores and exports packs |
| [`packages/engine`](./packages/engine) | simulation without a screen, Three.js renderer, audio |
| [`packages/controls`](./packages/controls) | keyboard, gamepad and touch input |
| [`packages/net`](./packages/net) | rooms, score checks and ghosts |
| [`apps/web`](./apps/web) | the site and the Cloudflare Worker |

## Run it yourself

Needs Node.js 22 or newer and pnpm 10 (`npm install --global pnpm@10`).

```bash
git clone https://github.com/jeffscottward/katamari-web.git
cd katamari-web
pnpm install
pnpm build           # all packages and the site
pnpm dev             # http://localhost:5173
```

```bash
pnpm validate:packs  # the checks for content
pnpm typecheck && pnpm lint && pnpm test
pnpm test:e2e        # browser tests; the first time: pnpm exec playwright install chromium
```

## Deploy

For maintainers: merge to `main`, wait until CI is green on that commit, then `pnpm deploy:cf` builds and deploys the site to Cloudflare
(`npx wrangler rollback` in `apps/web` undoes it). To take a pack out of the game, delete its folder and deploy.

## License

Code is under the [MIT license](./LICENSE). The content packs in this repository are CC0-1.0 unless their `pack.json` names another license; each pack has a `CREDITS.md`. All models, levels and sounds are original work. The music is by
Kevin MacLeod under CC BY 4.0 ([credits](./apps/web/src/music/CREDITS.md)), and the photos of the realistic style are CC0 textures from [ambientCG](https://ambientcg.com). The two fonts of the interface are under the [SIL Open Font License](./apps/web/src/fonts). Bundlebop is an original game with its own name, cast,
objects and levels; see the [art bible](./docs/art-bible.md). It is not connected to any other game or company.
