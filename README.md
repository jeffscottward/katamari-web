# Katamari Web

A rolling-ball game for the browser, made of parts anyone can replace. Every object, level, character, ball, texture set and music track is
a data file in an npm package. Play it at **[katamari.jeffscott.world](https://katamari.jeffscott.world)** on a phone, tablet or computer.

![Packs from npm go through a safety gate into the in-game gallery](./docs/assets/phase4-architecture.png)

| I want to | Read |
|---|---|
| play: controls, modes, gallery, saving | [docs/play.md](./docs/play.md) |
| make and publish a pack | [docs/make-packs.md](./docs/make-packs.md) |
| make a level | [docs/make-levels.md](./docs/make-levels.md) |
| understand or change the code | [docs/architecture.md](./docs/architecture.md) |
| see what may come next | [docs/v2-roadmap.md](./docs/v2-roadmap.md) |

## What is in the game

- Three story chapters, a free-roll level, power-ups, hidden relics, grades, a circular minimap and a 3D map of explored areas on the pause screen.
- Online rooms for up to 8 players, a global leaderboard that checks scores, and ghost races that also work offline.
- A gallery that installs packs from npm without a terminal, a level editor for mouse and touch, a character and ball customizer, and a realistic
  style with photo textures.
- Keyboard, twin-stick gamepad and touch controls.

## Packages

| Package | What it is |
|---|---|
| [`@jeffscottward/katamari-schema`](./packages/schema) | JSON Schemas, types, the pack safety gate and the `katamari-validate` command |
| [`@jeffscottward/katamari-mods`](./packages/mods) | installs, stores and exports packs, in the browser or in Node |
| [`@jeffscottward/katamari-engine`](./packages/engine) | simulation without a screen, Three.js renderer, audio |
| [`@jeffscottward/katamari-controls`](./packages/controls) | keyboard, gamepad and touch input |
| [`@jeffscottward/katamari-net`](./packages/net) | rooms, score checks and ghosts |
| [`@jeffscottward/katamari-pack-starter`](./packages/pack-starter) | 30 objects, one character, five balls |
| [`@jeffscottward/katamari-pack-story`](./packages/pack-story) | three chapters, 18 objects, three characters |
| [`@jeffscottward/katamari-level-living-room`](./packages/level-living-room) | the free-roll level |
| [`@jeffscottward/katamari-pack-realistic`](./packages/pack-realistic) | CC0 photo textures |
| [`@jeffscottward/katamari-pack-carnival`](./packages/pack-carnival) | an example pack that is not part of the game build |

`apps/web` is the site and the Cloudflare Worker.

## Development

Needs Node 22 and pnpm 10.

```bash
pnpm install
pnpm build           # all packages and the site
pnpm dev             # http://localhost:5173
pnpm validate:packs  # the safety gate, on every pack in this repository
pnpm typecheck && pnpm lint && pnpm test
pnpm test:e2e        # browser tests against a local server
```

## Release

1. Merge to `main` and wait until CI is green on that commit.
2. `pnpm deploy:cf` builds and deploys the site to Cloudflare (`npx wrangler rollback` undoes it).
3. `npm login`, then `pnpm publish:npm` publishes package versions that are not on npm yet (`node scripts/publish-packages.mjs --dry-run` only checks).

To refuse a harmful community pack, add its npm name to `apps/web/public/blocked-packs.json` and deploy.

## License

Code is MIT. Content packs are CC0-1.0; each pack has a `CREDITS.md`. All models, levels, sounds and music are original work, and the photos of the
realistic style are CC0 textures from [ambientCG](https://ambientcg.com). This is a fan-made homage: it contains no assets of the Katamari Damacy
games and is not connected to Bandai Namco.
