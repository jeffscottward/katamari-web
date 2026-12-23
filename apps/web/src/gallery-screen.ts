import type { ThumbnailKind } from '@jeffscottward/katamari-engine';
import { LOW_POLY } from '@jeffscottward/katamari-engine';
import type { InstallSource, NpmSearchHit } from '@jeffscottward/katamari-mods';
import { PackError, isNewerVersion, searchPacks } from '@jeffscottward/katamari-mods';
import type { KatamariLevelDef } from '@jeffscottward/katamari-schema';
import { h, keepFocus } from './dom.js';
import { drawLevelMap, fitLevel } from './level-map.js';
import type { AppScreen, ScreenContext } from './screen-context.js';

type Tab = 'browse' | 'characters' | 'balls' | 'objects' | 'levels' | 'textures' | 'music' | 'installed';
const TABS: ReadonlyArray<readonly [Tab, string]> = [
  ['browse', 'Browse npm'],
  ['characters', 'Characters'],
  ['balls', 'Balls'],
  ['objects', 'Objects'],
  ['levels', 'Levels'],
  ['textures', 'Textures'],
  ['music', 'Music'],
  ['installed', 'Installed'],
];

const SCOPE = '@jeffscottward/katamari-';
/** Shown even when npm search is slow to list a new package or is not reachable. */
const FIRST_PARTY: ReadonlyArray<NpmSearchHit & { title: string }> = [
  ['pack-carnival', 'Moonlit Carnival', 'A night level, 14 objects, Ringmaster Rolo, 2 balls and a music track.'],
  ['pack-realistic', 'Realistic mode', 'CC0 photo textures for every surface and object.'],
  ['pack-story', 'Story chapters', 'The three story chapters, 18 objects and 3 characters.'],
  ['pack-starter', 'Starter pack', '30 household objects, Cosmic Roller and 5 balls.'],
  ['level-living-room', 'Sunny Living Room', 'The free-roll level.'],
].map(([name, title, description]) => ({
  name: SCOPE + name!,
  title: title!,
  description: description!,
  version: '',
  publisher: 'jeffscottward',
}));

export function createGalleryScreen(root: HTMLElement, ctx: ScreenContext): AppScreen {
  const { game, mods, prefs } = ctx;
  let tab: Tab = 'browse';
  let openCount = 0;
  let hits: ReadonlyArray<NpmSearchHit & { title?: string }> = FIRST_PARTY;
  let npmNote = '';
  let searchText = '';
  /** What stands in the two fields, so that drawing the tab again does not empty them. */
  let typedSearch = '';
  let typedName = '';
  let working = '';
  const thumbs = new Map<string, Promise<string>>();
  let thumbQueue: Promise<unknown> = Promise.resolve();

  const tabBar = h('div', { class: 'mod-tabs', role: 'tablist', 'aria-label': 'Gallery sections' });
  const messages = h('div', { class: 'mod-messages', 'aria-live': 'polite', 'data-testid': 'gallery-message' });
  const body = h('div', { class: 'mod-body', 'data-testid': 'gallery-body' });
  root.replaceChildren(
    h(
      'div',
      { class: 'mod-shell' },
      h(
        'header',
        { class: 'mod-header' },
        h('h2', { class: 'panel-title' }, 'Gallery'),
        h('button', { type: 'button', class: 'icon-btn', 'data-testid': 'btn-gallery-back', onclick: () => ctx.back() }, 'Back'),
      ),
      tabBar,
      messages,
      body,
    ),
  );

  const say = (text: string, kind: 'ok' | 'error' | 'info' = 'info', extra: Array<Node | null> = []) => {
    messages.replaceChildren(
      ...(text ? [h('div', { class: `mod-message ${kind}` }, h('p', {}, text), ...extra)] : []),
    );
  };

  const sayError = (err: unknown) => {
    if (!(err instanceof PackError)) {
      say(err instanceof Error ? err.message : 'Something went wrong.', 'error');
      return;
    }
    const list = h('ul', { 'data-testid': 'gallery-issues' });
    for (const i of err.issues.slice(0, 8)) list.append(h('li', {}, h('code', {}, i.file), ` ${i.message}`));
    if (err.issues.length > 8) list.append(h('li', {}, `and ${err.issues.length - 8} more`));
    const needs = err.needs.map((name) =>
      h('button', { type: 'button', class: 'icon-btn icon-btn-cyan', onclick: () => void install({ spec: name }, name) }, `Install ${name}`),
    );
    say(err.message, 'error', [err.issues.length > 0 ? list : null, ...needs]);
  };

  const install = async (source: InstallSource, label: string) => {
    if (working) return;
    working = label;
    say(`Installing ${label}...`);
    render();
    try {
      const { pack, stored } = await mods.install(source);
      const level = pack.levels[0];
      say(
        `${pack.manifest.name} ${stored.version} is installed.${mods.persistent ? '' : ' This browser blocks storage, so it lasts until you close the page.'}`,
        'ok',
        [
          level
            ? h('button', { type: 'button', class: 'icon-btn icon-btn-cyan', 'data-testid': 'btn-play-installed', onclick: () => void ctx.playLevel(level.id) }, `Play ${level.name}`)
            : null,
        ],
      );
    } catch (err) {
      sayError(err);
    } finally {
      working = '';
      render();
    }
  };

  const remove = async (name: string) => {
    try {
      await mods.remove(name);
      say(`${name} is removed.`, 'ok');
    } catch (err) {
      sayError(err);
    }
    render();
  };

  const runSearch = async () => {
    const mine = ++openCount;
    npmNote = 'Searching npm...';
    render();
    try {
      const found = await searchPacks((url) => fetch(url, { credentials: 'omit' }), searchText);
      if (mine !== openCount) return;
      const text = searchText.toLowerCase();
      const own = FIRST_PARTY.filter((p) => `${p.name} ${p.title} ${p.description}`.toLowerCase().includes(text));
      const versions = new Map(found.map((f) => [f.name, f.version]));
      const names = new Set(own.map((p) => p.name));
      hits = [
        ...own.map((p) => ({ ...p, version: versions.get(p.name) ?? '' })),
        ...found.filter((f) => !names.has(f.name)),
      ];
      npmNote = hits.length === 0 ? 'No packs match this search.' : '';
    } catch (err) {
      if (mine !== openCount) return;
      npmNote = `${err instanceof Error ? err.message : 'npm search failed.'} Installed packs and .tgz files still work.`;
    }
    if (tab === 'browse') render();
  };

  const sameItem = (kind: string, id: string) =>
    [...body.querySelectorAll<HTMLImageElement>('img.mod-thumb')].filter((el) => el.dataset.kind === kind && el.dataset.id === id);

  /** One picture at a time, only for cards that scroll into view. */
  const watcher = new IntersectionObserver((seen) => {
    for (const entry of seen) {
      if (!entry.isIntersecting) continue;
      const img = entry.target as HTMLImageElement;
      watcher.unobserve(img);
      const { kind, id } = img.dataset as { kind: ThumbnailKind; id: string };
      const key = `${kind}|${id}`;
      let picture = thumbs.get(key);
      if (!picture) {
        const job = thumbQueue.then(() => (sameItem(kind, id).length > 0 ? game.renderThumbnail(kind, id) : ''));
        picture = job.catch(() => '');
        thumbQueue = picture;
        thumbs.set(key, picture);
      }
      void picture.then((url) => {
        if (!url) thumbs.delete(key);
        // The cards may have been drawn again meanwhile.
        else for (const el of [img, ...sameItem(kind, id)]) el.src = url;
      });
    }
  });
  const thumb = (kind: ThumbnailKind, id: string) => {
    const img = h('img', { class: 'mod-thumb', alt: '', 'data-kind': kind, 'data-id': id, width: 96, height: 96 });
    watcher.observe(img);
    return img;
  };

  const packNameOf = (packId: string | undefined) =>
    packId === 'local' ? 'Made by you' : (game.registry.getPacks().find((p) => p.id === packId)?.name ?? '');

  interface Action {
    label: string;
    run: () => void;
    main?: boolean;
    testid?: string;
    disabled?: boolean;
  }
  const card = (o: {
    id: string;
    title: string;
    lines: string[];
    picture?: HTMLElement;
    badge?: string;
    actions?: Action[];
    active?: boolean;
  }) =>
    h(
      'article',
      { class: `mod-card${o.active ? ' active' : ''}`, 'data-testid': `card-${o.id}` },
      o.picture,
      h(
        'div',
        { class: 'mod-card-copy' },
        h('h3', {}, o.title, o.badge ? h('span', { class: 'mod-badge' }, o.badge) : null),
        ...o.lines.filter(Boolean).map((l) => h('p', {}, l)),
        o.actions && o.actions.length > 0
          ? h(
              'div',
              { class: 'mod-actions' },
              ...o.actions.map((a) =>
                h(
                  'button',
                  {
                    type: 'button',
                    class: `icon-btn${a.main ? ' icon-btn-cyan' : ''}`,
                    'data-testid': a.testid,
                    disabled: a.disabled ?? false,
                    onclick: a.run,
                  },
                  a.label,
                ),
              ),
            )
          : null,
      ),
    );
  const grid = (cards: HTMLElement[], empty: string) =>
    cards.length > 0 ? h('div', { class: 'mod-grid' }, ...cards) : h('p', { class: 'mod-empty' }, empty);

  const renderBrowse = (): Node[] => {
    const search = h('input', {
      type: 'search',
      class: 'mod-input',
      placeholder: 'Search packs',
      'aria-label': 'Search packs on npm',
      value: typedSearch,
      'data-testid': 'gallery-search',
      oninput: () => (typedSearch = search.value),
    });
    const searchForm = h(
      'form',
      {
        class: 'mod-form',
        onsubmit: (e) => {
          e.preventDefault();
          searchText = search.value.trim();
          void runSearch();
        },
      },
      search,
      h('button', { type: 'submit', class: 'icon-btn' }, 'Search'),
    );
    const name = h('input', {
      type: 'text',
      class: 'mod-input',
      placeholder: 'npm name, for example @scope/pack',
      'aria-label': 'npm package name',
      autocapitalize: 'off',
      autocomplete: 'off',
      spellcheck: 'false',
      value: typedName,
      'data-testid': 'gallery-npm-name',
      oninput: () => (typedName = name.value),
    });
    const nameForm = h(
      'form',
      {
        class: 'mod-form',
        onsubmit: (e) => {
          e.preventDefault();
          if (name.value.trim()) void install({ spec: name.value }, name.value.trim());
        },
      },
      name,
      h('button', { type: 'submit', class: 'icon-btn icon-btn-cyan', 'data-testid': 'btn-install-name', disabled: Boolean(working) }, 'Install'),
    );
    const file = h('input', {
      type: 'file',
      accept: '.tgz,application/gzip',
      class: 'mod-file',
      'data-testid': 'gallery-file',
      onchange: () => {
        const f = file.files?.[0];
        if (f) void f.arrayBuffer().then((b) => install({ tgz: new Uint8Array(b) }, f.name));
      },
    });
    const cards = hits.filter((hit) => !mods.blocked.has(hit.name)).map((hit) => {
      const installed = mods.installed.find((p) => p.stored.name === hit.name);
      const builtIn = mods.isBuiltIn(hit.name);
      const update = installed?.stored.source === 'npm' && isNewerVersion(hit.version, installed.stored.version);
      const own = hit.publisher === 'jeffscottward' && hit.name.startsWith(SCOPE);
      const actions: Action[] = builtIn
        ? []
        : installed && !update
          ? [{ label: 'Remove', run: () => void remove(hit.name), testid: `remove-${hit.name}` }]
          : [
              {
                label: working === hit.name ? 'Installing...' : update ? `Update to ${hit.version}` : 'Install',
                main: true,
                run: () => void install({ spec: hit.name }, hit.name),
                testid: `install-${hit.name}`,
                disabled: Boolean(working),
              },
            ];
      return card({
        id: hit.name,
        title: hit.title ?? hit.name,
        badge: builtIn ? 'Built in' : own ? 'By the game' : 'Community, unreviewed',
        lines: [installed ? `Installed: ${installed.stored.version}` : '', hit.description, `${hit.name}${hit.version ? ` ${hit.version}` : ''}${hit.publisher ? `, by ${hit.publisher}` : ''}`],
        actions,
      });
    });
    return [
      h('div', { class: 'mod-forms' }, searchForm, nameForm, h('label', { class: 'icon-btn mod-file-label' }, 'Install a .tgz file', file)),
      npmNote ? h('p', { class: 'mod-note', 'data-testid': 'gallery-npm-note' }, npmNote) : h('span'),
      grid(cards, ''),
      h('p', { class: 'mod-note' }, 'Packs hold only data. The game checks every file and never runs code from a pack.'),
    ];
  };

  const levelPicture = (level: KatamariLevelDef) => {
    const canvas = h('canvas', { class: 'mod-thumb', width: 192, height: 192 });
    const c = canvas.getContext('2d');
    if (c) drawLevelMap(c, 192, 192, level, fitLevel(level, 192, 192), mods.lookup);
    return canvas;
  };

  const renderers: Record<Tab, () => Node[]> = {
    browse: renderBrowse,
    characters: () => [
      h('div', { class: 'mod-forms' }, h('button', { type: 'button', class: 'icon-btn icon-btn-cyan', 'data-testid': 'btn-open-customizer', onclick: () => ctx.openCustomizer() }, 'Customize a character')),
      grid(
        game.registry.getAllCharacters().map((c) =>
          card({
            id: c.id,
            title: c.name,
            picture: thumb('character', c.id),
            lines: [c.bio ?? '', packNameOf(game.registry.getOwner('character', c.id))],
            active: c.id === prefs.characterId,
            badge: c.id === prefs.characterId ? 'In use' : undefined,
            actions: [
              { label: 'Use', main: true, testid: `use-${c.id}`, run: () => void ctx.chooseCharacter(c.id).then(render) },
              { label: 'Customize', run: () => ctx.openCustomizer(c.id) },
            ],
          }),
        ),
        '',
      ),
    ],
    balls: () => [
      grid(
        game.registry.getAllBallSkins().map((s) =>
          card({
            id: s.id,
            title: s.name,
            picture: thumb('ballSkin', s.id),
            lines: [`Shape: ${s.shape}. Rolls like every other ball.`, packNameOf(game.registry.getOwner('ballSkin', s.id))],
            active: s.id === prefs.skinId,
            badge: s.id === prefs.skinId ? 'In use' : undefined,
            actions: [{ label: 'Use', main: true, testid: `use-${s.id}`, run: () => void ctx.chooseSkin(s.id).then(render) }],
          }),
        ),
        '',
      ),
    ],
    objects: () => [
      grid(
        game.registry
          .getAllObjects()
          .sort((a, b) => a.sizeCm - b.sizeCm)
          .map((o) =>
            card({
              id: o.id,
              title: o.name,
              picture: thumb('object', o.id),
              lines: [`${o.sizeCm} cm, ${o.weightGrams} g, ${o.points} points`, packNameOf(game.registry.getOwner('object', o.id))],
              badge: o.powerUp ? 'Power-up' : o.easterEgg ? 'Easter egg' : undefined,
            }),
          ),
        '',
      ),
    ],
    levels: () => {
      const own = new Set(mods.levels.map((l) => l.id));
      const levels = [
        ...mods.levels.map((l) => l.level),
        ...game.registry.getAllLevels().filter((l) => game.registry.getOwner('level', l.id) !== 'local'),
      ];
      return [
        h('div', { class: 'mod-forms' }, h('button', { type: 'button', class: 'icon-btn icon-btn-cyan', 'data-testid': 'btn-open-editor', onclick: () => ctx.openEditor() }, 'Make a new level')),
        grid(
          levels.map((l) =>
            card({
              id: l.id,
              title: l.name,
              picture: levelPicture(l),
              badge: own.has(l.id) ? (mods.isPlayable(l) ? 'Yours' : 'Your draft') : undefined,
              lines: [l.description, `${l.startDiameterCm} cm to ${l.targetDiameterCm} cm in ${Math.round(l.timeLimitSec / 60)} min, ${l.placements.length} objects`],
              actions: [
                { label: 'Play', main: true, testid: `play-${l.id}`, disabled: own.has(l.id) && !mods.isPlayable(l), run: () => void ctx.playLevel(l.id) },
                { label: own.has(l.id) ? 'Edit' : 'Edit a copy', testid: `edit-${l.id}`, run: () => ctx.openEditor(l.id) },
              ],
            }),
          ),
          '',
        ),
      ];
    },
    textures: () => {
      const use = (id: string) => () => void ctx.chooseStyle(id).then(render);
      return [
        grid(
          [
            card({
              id: LOW_POLY,
              title: 'Low-poly',
              lines: ['Flat colors, no textures. The normal look of the game.'],
              active: prefs.style === LOW_POLY,
              badge: prefs.style === LOW_POLY ? 'In use' : undefined,
              actions: [{ label: 'Use', main: true, testid: `use-${LOW_POLY}`, run: use(LOW_POLY) }],
            }),
            ...game.registry.getAllTexturePacks().map((t) => {
              const strip = h('div', { class: 'mod-swatches' });
              for (const m of Object.values(t.materials).slice(0, 4)) {
                const url = game.registry.resolveTextureUrl(t.id, m.map);
                if (url) strip.append(h('img', { src: url, alt: '', loading: 'lazy' }));
              }
              return card({
                id: t.id,
                title: t.name,
                picture: strip,
                lines: [t.description ?? '', `${Object.keys(t.materials).length} materials, ${t.license}`],
                active: prefs.style === t.id,
                badge: prefs.style === t.id ? 'In use' : undefined,
                actions: [{ label: 'Use', main: true, testid: `use-${t.id}`, run: use(t.id) }],
              });
            }),
          ],
          '',
        ),
      ];
    },
    music: () => [
      grid(
        game.music.getPlaylist().map((t) => {
          const current = game.music.isPlaying() && game.music.getCurrentTrack().id === t.id;
          return card({
            id: t.id,
            title: t.title,
            lines: [t.artist, [t.bpm ? `${t.bpm} BPM` : '', t.license].filter(Boolean).join(', ')],
            active: current,
            badge: current ? 'Playing' : undefined,
            actions: [
              {
                label: current ? 'Stop' : 'Play',
                main: !current,
                testid: `track-${t.id}`,
                run: () => {
                  game.sound.unlock();
                  if (current) game.music.setPlaying(false);
                  else game.music.selectTrack(t.id, true);
                  render();
                },
              },
            ],
          });
        }),
        '',
      ),
    ],
    installed: () => [
      mods.safeMode
        ? h(
            'div',
            { class: 'mod-message error' },
            h('p', {}, 'The last start did not finish, so your packs and characters were left out this time.'),
            h('button', { type: 'button', class: 'icon-btn', onclick: () => window.location.reload() }, 'Turn them on again'),
          )
        : h('span'),
      grid(
        [
          ...mods.leftOutCharacters.map((c) =>
            card({
              id: c.id,
              title: c.def.name,
              badge: 'Switched off',
              lines: ['Your character, left out because the last start did not finish.'],
              actions: [{ label: 'Delete', run: () => void mods.deleteCharacter(c.id).then(render, sayError) }],
            }),
          ),
          ...mods.broken.map((b) =>
            card({
              id: b.name,
              title: b.name,
              badge: 'Switched off',
              lines: [b.error.message, ...b.error.issues.slice(0, 3).map((i) => `${i.file}: ${i.message}`)],
              actions: [
                ...(b.source === 'npm' ? [{ label: 'Update', main: true, run: () => void install({ spec: b.name }, b.name) }] : []),
                { label: 'Remove', run: () => void remove(b.name) },
              ],
            }),
          ),
          ...mods.installed.map(({ stored, pack }) => {
            const { manifest } = pack;
            const counts = (
              [
                ['levels', pack.levels],
                ['objects', pack.objects],
                ['characters', pack.characters],
                ['balls', pack.ballSkins],
                ['texture packs', pack.texturePacks],
                ['tracks', pack.music],
              ] as const
            )
              .filter(([, list]) => list.length > 0)
              .map(([label, list]) => `${list.length} ${label}`)
              .join(', ');
            return card({
              id: stored.name,
              title: manifest.name,
              badge: stored.version,
              lines: [
                manifest.description ?? '',
                counts,
                `${stored.name}, ${manifest.license}, by ${manifest.author}${stored.name.startsWith(SCOPE) && stored.source === 'npm' ? '' : ' (community, unreviewed)'}, ${(stored.bytes / 1048576).toFixed(1)} MB${stored.source === 'file' ? ', from a file' : ''}`,
              ],
              actions: [
                ...pack.levels.slice(0, 3).map((l) => ({ label: `Play ${l.name}`, main: true, run: () => void ctx.playLevel(l.id) })),
                ...(stored.source === 'npm' ? [{ label: 'Update', run: () => void install({ spec: stored.name }, stored.name), disabled: Boolean(working) }] : []),
                { label: 'Remove', testid: `remove-${stored.name}`, run: () => void remove(stored.name) },
              ],
            });
          }),
        ],
        'No packs installed yet. Open Browse npm to find some.',
      ),
    ],
  };

  function render(): void {
    if (root.classList.contains('active')) keepFocus(root, draw);
  }

  function draw(): void {
    const scroll = body.scrollTop;
    tabBar.replaceChildren(
      ...TABS.map(([id, label]) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            class: `mod-tab${id === tab ? ' active' : ''}`,
            'aria-selected': String(id === tab),
            'data-testid': `gallery-tab-${id}`,
            onclick: () => {
              tab = id;
              say('');
              render();
              body.scrollTop = 0;
            },
          },
          id === 'installed' && mods.installed.length > 0 ? `${label} (${mods.installed.length})` : label,
        ),
      ),
    );
    body.replaceChildren(...renderers[tab]());
    body.scrollTop = scroll;
  }

  mods.onChange(() => {
    // Pictures may show content that was updated or removed.
    thumbs.clear();
    render();
  });

  return {
    open: (id) => {
      if (id && TABS.some(([t]) => t === id)) tab = id as Tab;
      say('');
      render();
      void mods.refreshBlocked().then(() => {
        if (tab === 'browse') render();
      });
      void runSearch();
    },
    close: () => {
      openCount += 1;
    },
  };
}
