import type { ThumbnailKind } from '@jeffscottward/katamari-engine';
import { LOW_POLY } from '@jeffscottward/katamari-engine';
import { PackError } from '@jeffscottward/katamari-mods';
import type { KatamariLevelDef, KatamariTexturePackDef } from '@jeffscottward/katamari-schema';
import { h, keepFocus } from './dom.js';
import { drawLevelMap, fitLevel } from './level-map.js';
import type { BuiltInPack } from './mods-service.js';
import type { AppScreen, ScreenContext } from './screen-context.js';

type Tab = 'modules' | 'characters' | 'balls' | 'objects' | 'levels' | 'textures' | 'music' | 'installed';
const TABS: ReadonlyArray<readonly [Tab, string]> = [
  ['modules', 'Modules'],
  ['characters', 'Characters'],
  ['balls', 'Balls'],
  ['objects', 'Objects'],
  ['levels', 'Levels'],
  ['textures', 'Textures'],
  ['music', 'Music'],
  ['installed', 'My packs'],
];

const REPO = 'https://github.com/jeffscottward/katamari-web';

export function createGalleryScreen(root: HTMLElement, ctx: ScreenContext): AppScreen {
  const { game, mods, prefs } = ctx;
  let tab: Tab = 'modules';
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
    say(err.message, 'error', [err.issues.length > 0 ? list : null]);
  };

  const install = async (tgz: Uint8Array, label: string) => {
    if (working) return;
    working = label;
    say(`Checking ${label}...`);
    render();
    try {
      const { pack, stored } = await mods.install(tgz);
      const level = pack.levels[0];
      say(
        `${pack.manifest.name} ${stored.version} is added.${mods.persistent ? '' : ' This browser blocks storage, so it lasts until you close the page.'}`,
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
  const link = (label: string, url: string, main = false) =>
    h('a', { class: `icon-btn${main ? ' icon-btn-cyan' : ''}`, href: url, target: '_blank', rel: 'noopener' }, label);
  const card = (o: {
    id: string;
    title: string;
    lines: string[];
    picture?: HTMLElement;
    badge?: string;
    actions?: Action[];
    link?: HTMLElement;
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
        o.link || (o.actions && o.actions.length > 0)
          ? h(
              'div',
              { class: 'mod-actions' },
              ...(o.actions ?? []).map((a) =>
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
              o.link,
            )
          : null,
      ),
    );
  const grid = (cards: HTMLElement[], empty: string) =>
    cards.length > 0 ? h('div', { class: 'mod-grid' }, ...cards) : h('p', { class: 'mod-empty' }, empty);

  const levelPicture = (level: KatamariLevelDef) => {
    const canvas = h('canvas', { class: 'mod-thumb', width: 192, height: 192 });
    const c = canvas.getContext('2d');
    if (c) drawLevelMap(c, 192, 192, level, fitLevel(level, 192, 192), mods.lookup);
    return canvas;
  };

  const swatches = (style: KatamariTexturePackDef) => {
    const strip = h('div', { class: 'mod-swatches' });
    for (const m of Object.values(style.materials).slice(0, 4)) {
      const url = game.registry.resolveTextureUrl(style.id, m.map);
      if (url) strip.append(h('img', { src: url, alt: '', loading: 'lazy' }));
    }
    return strip;
  };

  type PackContent = Pick<BuiltInPack['bundle'], 'objects' | 'levels' | 'characters' | 'ballSkins' | 'texturePacks' | 'music'>;
  const countContent = (pack: PackContent) =>
    (
      [
        ['level', pack.levels],
        ['object', pack.objects],
        ['character', pack.characters],
        ['ball', pack.ballSkins],
        ['texture set', pack.texturePacks],
        ['track', pack.music],
      ] as const
    )
      .flatMap(([label, list]) => (list?.length ? [`${list.length} ${label}${list.length > 1 ? 's' : ''}`] : []))
      .join(', ');
  const packPicture = ({ levels, characters, objects, texturePacks }: PackContent) => {
    if (characters?.[0]) return thumb('character', characters[0].id);
    if (levels?.[0]) return levelPicture(levels[0]);
    if (objects?.[0]) return thumb('object', objects[0].id);
    return texturePacks?.[0] ? swatches(texturePacks[0]) : undefined;
  };
  const playActions = (levels: readonly KatamariLevelDef[] = []): Action[] =>
    levels.slice(0, 3).map((l) => ({ label: `Play ${l.name}`, main: true, run: () => void ctx.playLevel(l.id) }));

  const renderModules = (): Node[] => [
    h('p', { class: 'mod-note' }, 'Every pack of the game is a folder in one open repository. Add yours with a pull request.'),
    h(
      'div',
      { class: 'mod-forms' },
      link('Add your own pack', `${REPO}/blob/main/CONTRIBUTING.md`, true),
      link('Code on GitHub', REPO),
    ),
    grid(
      [
        ...mods.failedModules.map(({ module, error }) =>
          card({
            id: module.packageName,
            title: module.title,
            badge: 'Not loaded',
            lines: [error.message, ...error.issues.slice(0, 3).map((i) => `${i.file}: ${i.message}`), 'Reload the page to try again.'],
            link: link('Files', `${REPO}/tree/main/packs/${module.id}`),
          }),
        ),
        ...mods.builtIns.map(({ folder, packageName, bundle }) =>
          card({
            id: packageName,
            title: bundle.manifest.name,
            picture: packPicture(bundle),
            lines: [bundle.manifest.description ?? '', countContent(bundle), `${bundle.manifest.license}, by ${bundle.manifest.author}`],
            actions: playActions(bundle.levels),
            link: link('Files', `${REPO}/tree/main/${folder}`),
          }),
        ),
      ],
      '',
    ),
  ];

  const fileButton = () => {
    const file = h('input', {
      type: 'file',
      accept: '.tgz,application/gzip',
      class: 'mod-file',
      'data-testid': 'gallery-file',
      disabled: Boolean(working),
      onchange: () => {
        const f = file.files?.[0];
        if (f) void f.arrayBuffer().then((b) => install(new Uint8Array(b), f.name));
      },
    });
    return h('label', { class: 'icon-btn icon-btn-cyan mod-file-label' }, 'Open a pack file (.tgz)', file);
  };

  const renderers: Record<Tab, () => Node[]> = {
    modules: renderModules,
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
            ...game.registry.getAllTexturePacks().map((t) =>
              card({
                id: t.id,
                title: t.name,
                picture: swatches(t),
                lines: [t.description ?? '', `${Object.keys(t.materials).length} materials, ${t.license}`],
                active: prefs.style === t.id,
                badge: prefs.style === t.id ? 'In use' : undefined,
                actions: [{ label: 'Use', main: true, testid: `use-${t.id}`, run: use(t.id) }],
              }),
            ),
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
      h('div', { class: 'mod-forms' }, fileButton()),
      h('p', { class: 'mod-note' }, 'Packs from a friend or from the level editor. They stay on this device. The game checks every file and never runs code from a pack.'),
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
              actions: [{ label: 'Remove', run: () => void remove(b.name) }],
            }),
          ),
          ...mods.installed.map(({ stored, pack }) => {
            const { manifest } = pack;
            return card({
              id: stored.name,
              title: manifest.name,
              badge: stored.version,
              lines: [
                manifest.description ?? '',
                countContent(pack),
                `${stored.name}, ${manifest.license}, by ${manifest.author}, ${(stored.bytes / 1048576).toFixed(1)} MB`,
              ],
              actions: [
                ...playActions(pack.levels),
                { label: 'Remove', testid: `remove-${stored.name}`, run: () => void remove(stored.name) },
              ],
            });
          }),
        ],
        'You have not added a pack yet.',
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
    },
    close: () => undefined,
  };
}
