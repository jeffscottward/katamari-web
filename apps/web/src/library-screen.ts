import type { KatamariGame } from '@jeffscottward/katamari-engine';
import type { KatamariObjectDef } from '@jeffscottward/katamari-schema';
import { h, keepFocus } from './dom.js';
import type { ItemLibrary, Stage } from './item-library.js';
import type { ModsService } from './mods-service.js';
import { createThumbs } from './thumbs.js';

export type MoveDirection = 'left' | 'right' | 'up' | 'down';

export interface LibraryScreen {
  open: () => void;
  close: () => void;
  /** Moves the focus for a gamepad direction. False leaves the move to the app. */
  move: (dir: MoveDirection) => boolean;
}

interface LibraryContext {
  game: KatamariGame;
  mods: ModsService;
  library: ItemLibrary;
  close: () => void;
}

/** The collection: every kind of item in the levels, found ones with picture and name, the others as shapes. */
export function createLibraryScreen(root: HTMLElement, { game, mods, library, close }: LibraryContext): LibraryScreen {
  let selectedId = '';
  let open = false;

  const progress = h('p', { class: 'library-progress', 'data-testid': 'library-progress' });
  const bar = h('progress', { class: 'library-bar', 'aria-hidden': 'true' });
  const grid = h('div', { class: 'library-grid', 'data-testid': 'library-grid', role: 'group', 'aria-label': 'Items' });
  const { thumb, clear: clearThumbs } = createThumbs(game, grid);
  /** Empty: the game draws the turning model here, on the canvas behind the page. */
  const stage = h('div', { class: 'library-stage', 'data-testid': 'library-stage' });
  const detail = h('div', { class: 'library-detail', 'aria-live': 'polite', 'data-testid': 'library-detail' });
  const backButton = h('button', { type: 'button', class: 'icon-btn', 'data-testid': 'btn-library-back', onclick: close }, 'Back');
  root.replaceChildren(
    h('div', { class: 'library-show' }, stage, detail),
    h(
      'div',
      { class: 'library-panel' },
      h('header', { class: 'mod-header' }, h('h2', { class: 'panel-title' }, 'Collection'), backButton),
      progress,
      bar,
      grid,
    ),
  );

  /** Items that stand in a level, and those the player already has. Small ones first, like the way the ball grows. */
  const listItems = () => {
    const levels = new Map<string, Stage[]>();
    for (const { id, name, placements } of game.registry.getAllLevels()) {
      for (const objectId of new Set(placements.map((p) => p.objectId))) {
        levels.set(objectId, [...(levels.get(objectId) ?? []), { id, name }]);
      }
    }
    const items = game.registry
      .getAllObjects()
      .filter((o) => levels.has(o.id) || library.get(o.id))
      .sort((a, b) => a.sizeCm - b.sizeCm || a.name.localeCompare(b.name));
    return { items, levels };
  };
  let { items, levels } = listItems();

  const cards = () => [...grid.querySelectorAll<HTMLButtonElement>('.library-card')];

  const place = () => {
    if (!open || !selectedId) return;
    const { x, y, width, height } = stage.getBoundingClientRect();
    game.showItem({ objectId: selectedId, rect: { x, y, width, height }, alone: true, silhouette: !library.get(selectedId) });
  };
  new ResizeObserver(place).observe(stage);

  const select = (id: string) => {
    selectedId = id;
    for (const card of cards()) {
      const isSelected = card.dataset.id === id;
      card.classList.toggle('active', isSelected);
      card.setAttribute('aria-pressed', String(isSelected));
      card.tabIndex = isSelected ? 0 : -1;
    }
    const def = items.find((o) => o.id === id);
    const found = library.get(id);
    if (def) detail.replaceChildren(...describe(def, found?.stages ?? levels.get(id) ?? [], found?.count ?? 0));
    place();
  };

  const describe = (def: KatamariObjectDef, stages: Stage[], count: number): Array<Node | string> => {
    // A level that was renamed shows its new name; one that is gone keeps the old one.
    const names = stages.map((s) => game.registry.getLevel(s.id)?.name ?? s.name);
    if (count === 0) {
      return [h('h3', {}, 'Not found yet'), h('p', {}, `Look in ${names[0]}${names.length > 1 ? ` and ${names.length - 1} more` : ''}.`)];
    }
    return [
      h('h3', {}, def.name),
      h('p', {}, `${def.sizeCm} cm · collected ${count === 1 ? 'once' : `${count} times`}`),
      names.length > 0 ? h('p', {}, `Found in ${names.join(', ')}`) : '',
    ];
  };

  const draw = () => {
    ({ items, levels } = listItems());
    const foundCount = items.filter((o) => library.get(o.id)).length;
    progress.textContent = `${foundCount} of ${items.length} items found${library.isSaved ? '' : '. This browser blocks storage, so they last until you close the page.'}`;
    bar.max = Math.max(1, items.length);
    bar.value = foundCount;
    grid.replaceChildren(
      ...items.map((o) => {
        const found = library.get(o.id);
        return h(
          'button',
          {
            type: 'button',
            class: `library-card${found ? '' : ' unknown'}`,
            'data-id': o.id,
            'data-testid': `library-${o.id}`,
            onclick: () => select(o.id),
            onfocus: () => selectedId !== o.id && select(o.id),
          },
          thumb('object', o.id),
          h('span', { class: 'library-name' }, found ? o.name : 'Not found yet'),
          found ? h('span', { class: 'library-count' }, `×${found.count}`) : null,
        );
      }),
    );
    const wanted = items.find((o) => o.id === selectedId) ?? items.find((o) => library.get(o.id)) ?? items[0];
    if (wanted) select(wanted.id);
  };

  /** Arrow keys and gamepad: by row and column inside the grid. False leaves the move to the caller. */
  const move = (dir: MoveDirection): boolean => {
    const all = cards();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) {
      if (dir !== 'down') return false;
      all.find((c) => c.dataset.id === selectedId)?.focus();
      return true;
    }
    const top = all[0]!.offsetTop;
    const perRow = Math.max(1, all.filter((c) => c.offsetTop === top).length);
    const to = at + { left: -1, right: 1, up: -perRow, down: perRow }[dir];
    if (to < 0) backButton.focus();
    else all[Math.min(to, all.length - 1)]?.focus();
    return true;
  };
  root.addEventListener('keydown', (e) => {
    const dir = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.code] as MoveDirection | undefined;
    if (dir && move(dir)) e.preventDefault();
  });

  let dragX: number | null = null;
  stage.addEventListener('pointerdown', (e) => {
    dragX = e.clientX;
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (dragX === null) return;
    game.spinItem((e.clientX - dragX) * 0.012);
    dragX = e.clientX;
  });
  for (const type of ['pointerup', 'pointercancel'] as const) stage.addEventListener(type, () => (dragX = null));

  mods.onChange(() => {
    clearThumbs();
    if (open) keepFocus(root, draw);
  });

  return {
    open: () => {
      open = true;
      draw();
      cards()
        .find((c) => c.dataset.id === selectedId)
        ?.focus();
    },
    close: () => {
      open = false;
      game.showItem(null);
    },
    move,
  };
}
