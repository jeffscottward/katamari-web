import { characterPackFiles, mayShare, newLocalId, writeTgz } from '@jeffscottward/katamari-mods';
import type { CharacterCustomization, CharacterRegion } from '@jeffscottward/katamari-schema';
import { CHARACTER_ACCESSORIES } from '@jeffscottward/katamari-schema';
import { h, keepFocus, saveFile } from './dom.js';
import { DEFAULT_CHARACTER_ID } from './prefs.js';
import type { AppScreen, ScreenContext } from './screen-context.js';

const REGIONS: ReadonlyArray<readonly [CharacterRegion, string, string]> = [
  ['torso', 'Body', '#10b981'],
  ['head', 'Head', '#fde68a'],
  ['arms', 'Arms', '#34d399'],
  ['legs', 'Legs', '#1e293b'],
];
const SCALES = [
  ['headScale', 'Head size', 'head'],
  ['bodyScale', 'Body width', 'torso'],
  ['limbScale', 'Arms and legs', 'legs'],
] as const;
const ACCESSORY_LABELS: Record<(typeof CHARACTER_ACCESSORIES)[number], string> = {
  none: 'None',
  'party-hat': 'Party hat',
  crown: 'Crown',
  'top-hat': 'Top hat',
  antenna: 'Antenna',
  flower: 'Flower',
  headphones: 'Headphones',
};

export function createCustomizerScreen(root: HTMLElement, ctx: ScreenContext): AppScreen {
  const { game, mods, prefs } = ctx;
  let baseId = DEFAULT_CHARACTER_ID;
  let editingId: string | null = null;
  /** Kept when a save fails, so trying again does not add a second character. */
  let newId = newLocalId('char');
  let look: CharacterCustomization = {};
  let regions: CharacterRegion[] = REGIONS.map(([r]) => r);

  const nameInput = h('input', { type: 'text', class: 'mod-input', maxlength: 40, 'aria-label': 'Character name', 'data-testid': 'custom-name' });
  const status = h('p', { class: 'mod-note', 'aria-live': 'polite', 'data-testid': 'custom-status' });
  const stage = h('div', { class: 'custom-stage', 'aria-label': 'Character preview. Drag to turn.' });
  const panel = h('div', { class: 'mod-body custom-controls' });
  root.replaceChildren(
    stage,
    h(
      'div',
      { class: 'custom-panel' },
      h(
        'header',
        { class: 'mod-header' },
        h('h2', { class: 'panel-title' }, 'Customize'),
        h('button', { type: 'button', class: 'icon-btn', 'data-testid': 'btn-custom-back', onclick: () => ctx.back() }, 'Back'),
      ),
      panel,
    ),
  );

  let dragX: number | null = null;
  stage.addEventListener('pointerdown', (e) => {
    dragX = e.clientX;
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (dragX === null) return;
    game.sceneRenderer.spinShowroom((e.clientX - dragX) * 0.012);
    dragX = e.clientX;
  });
  for (const type of ['pointerup', 'pointercancel']) stage.addEventListener(type, () => (dragX = null));

  /** Keeps the character in the free part of the screen, beside or above the panel. */
  const place = () => {
    const r = stage.getBoundingClientRect();
    if (r.width === 0) return;
    game.sceneRenderer.setShowroomShift(
      (r.left + r.width / 2) / window.innerWidth - 0.5,
      (r.top + r.height / 2) / window.innerHeight - 0.5,
    );
  };
  window.addEventListener('resize', place);

  const show = async () => {
    // Saving or loading may end after the player has left this screen.
    if (!root.classList.contains('active')) return;
    const found = await game.showInShowroom({ characterId: baseId, customization: look, skinId: prefs.skinId });
    if (found && found.join() !== regions.join()) {
      regions = found;
      render();
    }
  };
  const change = (next: Partial<CharacterCustomization>) => {
    look = { ...look, ...next };
    status.textContent = '';
    void show();
  };

  const load = (id: string) => {
    const own = mods.characters.find((c) => c.id === id);
    const def = own?.def ?? game.registry.getCharacter(id) ?? game.registry.getCharacter(DEFAULT_CHARACTER_ID)!;
    editingId = own ? def.id : null;
    newId = newLocalId('char');
    baseId = def.id;
    look = structuredClone(def.customization ?? {});
    nameInput.value = own ? def.name : `My ${def.name}`.slice(0, 40);
    status.textContent = '';
    render();
    void show();
  };

  const chip = (label: string, active: boolean, testid: string, run: () => void, color?: string, disabled = false) =>
    h(
      'button',
      { type: 'button', class: `mod-chip${active ? ' active' : ''}`, 'aria-pressed': String(active), 'data-testid': testid, disabled, onclick: run },
      color ? h('span', { class: 'char-swatch', style: `background:${color}` }) : null,
      label,
    );
  const group = (title: string, ...children: HTMLElement[]) =>
    h('fieldset', { class: 'mod-group' }, h('legend', {}, title), ...children);

  const save = async () => {
    const name = nameInput.value.trim() || 'My roller';
    try {
      const stored = await mods.saveCharacter(editingId ?? newId, baseId, name, look);
      editingId = stored.id;
      baseId = stored.id;
      await ctx.chooseCharacter(stored.id);
      render();
      status.textContent = mods.persistent ? `${name} is saved and in use.` : `${name} is in use. This browser blocks storage, so it is not saved.`;
      void show();
    } catch (err) {
      status.textContent = `Not saved: ${err instanceof Error ? err.message : 'unknown error'}`;
    }
  };

  const exportPack = async () => {
    const stored = mods.characters.find((c) => c.id === editingId);
    if (!stored) return;
    const files = characterPackFiles(stored.def, stored.model, stored.credits, {
      title: stored.def.name,
      author: prefs.author || 'player',
    });
    saveFile(`${stored.def.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.tgz`, await writeTgz(files), 'application/gzip');
  };

  const render = () => keepFocus(panel, draw);

  function draw(): void {
    const isOwn = (id: string) => mods.characters.some((c) => c.id === id);
    panel.replaceChildren(
      group(
        'Character',
        h(
          'div',
          { class: 'mod-chips' },
          ...game.registry.getAllCharacters().map((c) =>
            chip(c.name, c.id === baseId, `custom-base-${c.id}`, () => load(c.id), /^#[0-9a-f]{6}$/i.test(c.accentColor ?? '') ? c.accentColor : undefined),
          ),
        ),
      ),
      group(
        'Colors',
        h(
          'div',
          { class: 'mod-fields' },
          ...REGIONS.map(([region, label, fallback]) =>
            h(
              'label',
              { class: 'mod-field' },
              label,
              h('input', {
                type: 'color',
                value: look.colors?.[region] ?? fallback,
                disabled: !regions.includes(region),
                'data-testid': `custom-color-${region}`,
                oninput: (e) => change({ colors: { ...look.colors, [region]: (e.target as HTMLInputElement).value } }),
              }),
            ),
          ),
        ),
      ),
      group(
        'Shape',
        ...SCALES.map(([key, label, region]) =>
          h(
            'label',
            { class: 'mod-slider' },
            label,
            h('input', {
              type: 'range',
              min: 60,
              max: 160,
              step: 5,
              value: String(Math.round((look[key] ?? 1) * 100)),
              disabled: !regions.includes(region),
              'data-testid': `custom-${key}`,
              oninput: (e) => change({ [key]: Number((e.target as HTMLInputElement).value) / 100 }),
            }),
          ),
        ),
      ),
      group(
        'Hat',
        h(
          'div',
          { class: 'mod-chips' },
          ...CHARACTER_ACCESSORIES.map((a) =>
            chip(ACCESSORY_LABELS[a], (look.accessory ?? 'none') === a, `custom-hat-${a}`, () => {
              change({ accessory: a });
              render();
            }, undefined, !regions.includes('head')),
          ),
        ),
        h(
          'label',
          { class: 'mod-field' },
          'Hat color',
          h('input', {
            type: 'color',
            value: look.accessoryColor ?? '#f43f5e',
            disabled: !regions.includes('head'),
            'data-testid': 'custom-hat-color',
            oninput: (e) => change({ accessoryColor: (e.target as HTMLInputElement).value }),
          }),
        ),
      ),
      group(
        'Ball (same physics)',
        h(
          'div',
          { class: 'mod-chips' },
          ...game.registry.getAllBallSkins().map((s) =>
            chip(s.name, s.id === prefs.skinId, `custom-ball-${s.id}`, () => void ctx.chooseSkin(s.id).then(() => (render(), show())), s.primaryColor),
          ),
        ),
      ),
      h(
        'div',
        { class: 'custom-save' },
        nameInput,
        h('button', { type: 'button', class: 'menu-btn menu-btn-primary menu-btn-compact', 'data-testid': 'btn-custom-save', onclick: () => void save() }, isOwn(baseId) ? 'Save and use' : 'Save as new'),
        h('button', { type: 'button', class: 'icon-btn', onclick: () => { look = {}; render(); void show(); } }, 'Reset look'),
        editingId && mayShare(game.registry.getCharacter(editingId)?.license ?? '') ? h('button', { type: 'button', class: 'icon-btn', 'data-testid': 'btn-custom-export', onclick: () => void exportPack() }, 'Export pack (.tgz)') : null,
        editingId
          ? h(
              'button',
              {
                type: 'button',
                class: 'icon-btn icon-btn-accent',
                onclick: () => {
                  const id = editingId!;
                  void mods.deleteCharacter(id).then(async () => {
                    if (prefs.characterId === id) await ctx.chooseCharacter(DEFAULT_CHARACTER_ID);
                    load(DEFAULT_CHARACTER_ID);
                  });
                },
              },
              'Delete',
            )
          : null,
        status,
      ),
    );
  }

  return {
    open: (id) => {
      load(id ?? prefs.characterId);
      place();
    },
    close: () => {
      dragX = null;
    },
  };
}
