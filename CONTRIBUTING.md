# Contributing

New levels, objects, characters, balls, textures and music are welcome, and so are fixes. Content needs no programming: a pack is one folder of data
files, and the game finds it by itself.

## Set up

You need [Git](https://git-scm.com), [Node.js](https://nodejs.org) 22 or newer and pnpm 10 (`npm install --global pnpm@10`).

```bash
git clone https://github.com/jeffscottward/katamari-web.git   # or your fork
cd katamari-web
pnpm install
pnpm build
pnpm dev             # open http://localhost:5173
```

Online rooms and the leaderboard need the server part; everything else works with `pnpm dev`. To run both, use `pnpm build` and
`node scripts/local-online-server.mjs`, then open http://127.0.0.1:4173.

## Add a pack

### From the level editor or the customizer

1. Make your level or character in [the game](https://katamari.jeffscott.world) and choose **Export as pack**.
2. Unpack the file into a folder in `packs/`. The folder must have the name that `id` has in `pack.json`. For `coin-run.tgz`:

   ```bash
   mkdir packs/coin-run
   tar -xzf ~/Downloads/coin-run.tgz --strip-components=1 -C packs/coin-run
   ```

3. Run `pnpm validate:packs`. It names each file that needs a change.
4. Run `pnpm dev` and play it. Your level is in **Single Player & Missions**, your character in **Gallery**.
5. Open a pull request with this one folder.

### With your own models, textures or music

[Make a pack](./docs/make-packs.md) describes every file, and [`packs/carnival`](./packs/carnival) is a full example to copy from.
[Make a level](./docs/make-levels.md) has tips for levels that are fun to roll through.

## Change the code

[Architecture](./docs/architecture.md) shows how the parts fit together and which file to open for what. Add a test when you fix a bug or add a behavior.

## Before the pull request

```bash
pnpm validate:packs   # enough when you only added a pack
pnpm build && pnpm typecheck && pnpm lint && pnpm test
pnpm test:e2e         # browser tests; the first time: pnpm exec playwright install chromium
```

The same commands run on every pull request. The first pull request of a new contributor waits until a maintainer starts them.

## Rights

- Send only what you made yourself or what is free to share, and name every source in the `CREDITS.md` of the pack.
- Packs use CC0-1.0, CC-BY-4.0 or MIT. Code is under the [MIT license](./LICENSE). With a pull request you agree to publish your part under these terms.
- Nothing from other games: no models, textures, characters, names, music, sounds or video frames, also not from the Katamari Damacy games. A style is
  fine, a copy is not.

A maintainer looks at every pack before it goes in, and removes one when somebody shows that it breaks these rules.
