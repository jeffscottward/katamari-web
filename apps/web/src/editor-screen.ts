import { surfaceTopAt } from '@jeffscottward/katamari-engine';
import {
  LOCAL_PREFIX,
  adoptRoom,
  applyRoom,
  createBlankLevel,
  draftProblems,
  isRoomSurface,
  isStage,
  levelPackFiles,
  mayShare,
  newLocalId,
  roomOf,
  setSurfaceHeight,
  simulateMaxDiameter,
  writeTgz,
} from '@jeffscottward/katamari-mods';
import type { RoomStyle, StoredLevel } from '@jeffscottward/katamari-mods';
import type { KatamariLevelDef, LevelSurfaceDef, RampDirection } from '@jeffscottward/katamari-schema';
import { PACK_LIMITS, validateLevel } from '@jeffscottward/katamari-schema';
import { h, keepFocus, saveFile } from './dom.js';
import type { MapSelection, MapView } from './level-map.js';
import { drawLevelMap, fitLevel, isOnMap } from './level-map.js';
import { SaveConflictError } from './mods-service.js';
import { savePrefs } from './prefs.js';
import type { AppScreen, ScreenContext } from './screen-context.js';

type Tool = 'select' | 'object' | 'platform' | 'ramp' | 'rug' | 'wall' | 'spawn' | 'erase';
const TOOLS: ReadonlyArray<readonly [Tool, string]> = [
  ['select', 'Select'],
  ['object', 'Object'],
  ['platform', 'Platform'],
  ['ramp', 'Ramp'],
  ['rug', 'Rug'],
  ['wall', 'Wall'],
  ['spawn', 'Start'],
  ['erase', 'Erase'],
];
type Panel = 'objects' | 'selected' | 'level' | 'files';
const PANELS: ReadonlyArray<readonly [Panel, string]> = [
  ['objects', 'Objects'],
  ['selected', 'Selected'],
  ['level', 'Level'],
  ['files', 'Files'],
];
const RAMP_TURN: Record<RampDirection, RampDirection> = { '+x': '+z', '+z': '-x', '-x': '-z', '-z': '+x' };
const NEW_SURFACES: Record<'platform' | 'ramp' | 'rug' | 'wall', Omit<LevelSurfaceDef, 'id'>> = {
  platform: { kind: 'platform', position: [0, 0.14, 0], size: [3, 0.28, 3], color: '#b45309', climbable: true },
  ramp: { kind: 'ramp', position: [0, 0.14, 0], size: [2, 0.28, 2], color: '#f59e0b', climbable: true, rampDirection: '+x' },
  rug: { kind: 'rug', position: [0, 0.008, 0], size: [4, 0.016, 4], color: '#38bdf8' },
  wall: { kind: 'wall', position: [0, 0.75, 0], size: [3, 1.5, 0.3], color: '#94a3b8' },
};
const UNDO_STEPS = 50;
const DRAFT_KEY = 'katamari:editor-draft';

/** Reads a stored draft. Unlike a finished level it may have no objects yet. */
function readDraft(raw: string | null): { level: KatamariLevelDef; base: number | null } | null {
  try {
    const draft = JSON.parse(raw ?? 'null') as { level: KatamariLevelDef; base: number | null } | null;
    if (!draft) return null;
    const { level, base } = draft;
    const probe = { ...level, placements: level.placements.length > 0 ? level.placements : [{ objectId: 'any', position: [0, 0, 0] }] };
    return validateLevel(probe).valid ? { level, base } : null;
  } catch {
    return null;
  }
}

const snap = (n: number) => Math.round(n * 20) / 20;

export function createEditorScreen(root: HTMLElement, ctx: ScreenContext): AppScreen {
  const { game, mods, prefs } = ctx;
  let level: KatamariLevelDef = createBlankLevel();
  let saved = true;
  /** Revision of the stored level this one was opened from. Null when it was never saved. */
  let base: number | null = null;
  let saving: Promise<void> = Promise.resolve();
  let tool: Tool = 'select';
  let panel: Panel = 'objects';
  let objectId = 'starter:apple';
  let filter = '';
  let selected: MapSelection | null = null;
  let view: MapView = { x: 0, z: 0, scale: 20 };
  const undo: string[] = [];
  const redo: string[] = [];

  const canvas = h('canvas', { class: 'editor-canvas', 'data-testid': 'editor-canvas', 'aria-label': 'Level from above' });
  const toolbar = h('div', { class: 'mod-tabs editor-tools', role: 'toolbar', 'aria-label': 'Editor tools' });
  const zoom = h(
    'div',
    { class: 'editor-zoom' },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Zoom in', onclick: () => zoomBy(1.3) }, '+'),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Zoom out', onclick: () => zoomBy(1 / 1.3) }, '-'),
    h('button', { type: 'button', class: 'icon-btn', onclick: () => { fit(); draw(); } }, 'Fit'),
  );
  const map = h('div', { class: 'editor-map' }, canvas, zoom);
  const problems = h('div', { class: 'editor-problems', 'aria-live': 'polite', 'data-testid': 'editor-problems' });
  const tabBar = h('div', { class: 'mod-tabs' });
  const body = h('div', { class: 'mod-body' });
  const title = h('h2', { class: 'panel-title', 'data-testid': 'editor-title' });
  const undoBtn = h('button', { type: 'button', class: 'icon-btn', 'data-testid': 'btn-editor-undo', onclick: () => travel(undo, redo) }, 'Undo');
  const redoBtn = h('button', { type: 'button', class: 'icon-btn', onclick: () => travel(redo, undo) }, 'Redo');
  const playBtn = h('button', { type: 'button', class: 'icon-btn icon-btn-cyan', 'data-testid': 'btn-editor-play', onclick: () => void testPlay() }, 'Test play');
  const saveBtn = h('button', { type: 'button', class: 'icon-btn icon-btn-cyan', 'data-testid': 'btn-editor-save', onclick: () => void save() }, 'Save');
  root.replaceChildren(
    h(
      'div',
      { class: 'mod-shell editor-shell' },
      h(
        'header',
        { class: 'mod-header' },
        title,
        h(
          'div',
          { class: 'mod-actions' },
          undoBtn,
          redoBtn,
          playBtn,
          saveBtn,
          h('button', { type: 'button', class: 'icon-btn', 'data-testid': 'btn-editor-back', onclick: () => ctx.back() }, 'Back'),
        ),
      ),
      h(
        'div',
        { class: 'editor-main' },
        h('div', { class: 'editor-left' }, toolbar, map, problems),
        h('div', { class: 'editor-side' }, tabBar, body),
      ),
    ),
  );

  // ---- document -----------------------------------------------------------
  const keepDraft = () => {
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ level, base }));
    } catch {
      // Too large or blocked: Save still works.
    }
  };
  /** Call before a change. One drag is one step. */
  const remember = () => {
    undo.push(JSON.stringify(level));
    if (undo.length > UNDO_STEPS) undo.shift();
    redo.length = 0;
  };
  /** Call after a change. */
  const changed = (all = true) => {
    saved = false;
    // Things stand on whatever is below them now; only flying things keep their height.
    for (const p of level.placements) if (p.motion?.style !== 'fly') p.position[1] = groundAt(p.position[0], p.position[2]);
    level.playerSpawn.position[1] = groundAt(level.playerSpawn.position[0], level.playerSpawn.position[2]);
    const owners = level.placements.map((p) => mods.ownerOf(p.objectId));
    for (const s of [...(level.scenery ?? []), ...level.surfaces]) if (s.model) owners.push(mods.ownerOf(s.model, 'scenery'));
    if (level.musicTrackId) owners.push(mods.ownerOf(level.musicTrackId, 'music'));
    level.packDependencies = [...new Set(owners.filter((n): n is string => Boolean(n)))].sort();
    keepDraft();
    draw();
    if (all) render();
    else renderHead();
  };
  const edit = (action: () => void) => {
    remember();
    action();
    changed();
  };
  const groundAt = (x: number, z: number) => {
    const y = surfaceTopAt(level.surfaces, x, z).y;
    // Rugs are thin; objects stand on the floor there, as in the built-in levels.
    return y < 0.05 ? 0 : Math.round(y * 1000) / 1000;
  };
  const travel = (from: string[], to: string[]) => {
    const state = from.pop();
    if (state === undefined) return;
    to.push(JSON.stringify(level));
    // The ID stays: saving as a second level gives a new one, and undo must not go back to the first level.
    level = { ...(JSON.parse(state) as KatamariLevelDef), id: level.id };
    selected = null;
    changed();
  };
  const use = (next: KatamariLevelDef, isSaved: boolean, revision: number | null = null) => {
    level = next;
    saved = isSaved;
    base = revision;
    selected = null;
    undo.length = 0;
    redo.length = 0;
    fit();
    keepDraft();
    draw();
    render();
  };

  const openStored = (stored: StoredLevel) => {
    const state = mods.storedState(stored);
    use(structuredClone(stored.level), state.saved, state.base);
  };

  /** True when the open level is saved, untouched and empty, or the player agrees to drop it. */
  const mayReplace = () =>
    saved ||
    (undo.length === 0 && level.placements.length === 0 && level.surfaces.every(isRoomSurface)) ||
    window.confirm(`"${level.name}" has changes that are not saved. Open another level anyway?`);

  const place = (def: KatamariLevelDef['placements'][number]) => {
    if (level.placements.length >= PACK_LIMITS.levelPlacements) {
      ctx.toast(`A level can hold ${PACK_LIMITS.levelPlacements} objects.`, 'knockoff');
      return false;
    }
    level.placements.push(def);
    return true;
  };
  const clampX = (x: number, m = 0.1) => Math.max(level.bounds.minX + m, Math.min(level.bounds.maxX - m, x));
  const clampZ = (z: number, m = 0.1) => Math.max(level.bounds.minZ + m, Math.min(level.bounds.maxZ - m, z));

  // ---- map ----------------------------------------------------------------
  const size = () => ({ w: map.clientWidth, d: map.clientHeight });
  function fit(): void {
    const { w, d } = size();
    if (w > 0 && d > 0) view = fitLevel(level, w, d);
  }
  function draw(): void {
    const { w, d } = size();
    if (w === 0 || d === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(d * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(d * dpr);
    }
    const c = canvas.getContext('2d');
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawLevelMap(c, w, d, level, view, mods.lookup, selected, true);
  }
  function zoomBy(factor: number, atX?: number, atY?: number): void {
    const { w, d } = size();
    const next = Math.max(3, Math.min(160, view.scale * factor));
    const dx = (atX ?? w / 2) - w / 2;
    const dy = (atY ?? d / 2) - d / 2;
    view = {
      x: view.x + dx / view.scale - dx / next,
      z: view.z + dy / view.scale - dy / next,
      scale: next,
    };
    draw();
  }
  new ResizeObserver(() => {
    if (!root.classList.contains('active')) return;
    fit();
    draw();
  }).observe(map);

  const toWorld = (e: { clientX: number; clientY: number }) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: view.x + (e.clientX - r.left - r.width / 2) / view.scale,
      z: view.z + (e.clientY - r.top - r.height / 2) / view.scale,
    };
  };
  /** The thing under a point: objects first, then the start point, then surfaces from top to bottom. */
  const hit = (x: number, z: number): MapSelection | null => {
    const finger = 12 / view.scale;
    let best: MapSelection | null = null;
    let bestDistance = Infinity;
    level.placements.forEach((p, index) => {
      const cm = (mods.lookup(p.objectId)?.def?.sizeCm ?? 10) * (p.scaleMultiplier ?? 1);
      const distance = Math.hypot(p.position[0] - x, p.position[2] - z);
      if (distance <= Math.max(finger, cm / 200) && distance < bestDistance) {
        best = { kind: 'object', index };
        bestDistance = distance;
      }
    });
    if (best) return best;
    const [sx, , sz] = level.playerSpawn.position;
    if (Math.hypot(sx - x, sz - z) <= Math.max(finger, 0.4)) return { kind: 'spawn', index: 0 };
    for (let index = level.surfaces.length - 1; index >= 0; index -= 1) {
      const s = level.surfaces[index]!;
      if (isRoomSurface(s) || !isOnMap(s) || (isStage(level) && s.kind === 'floor')) continue;
      if (Math.abs(s.position[0] - x) <= s.size[0] / 2 && Math.abs(s.position[2] - z) <= s.size[2] / 2) {
        return { kind: 'surface', index };
      }
    }
    return null;
  };
  const positionOf = (sel: MapSelection): [number, number, number] =>
    sel.kind === 'object'
      ? level.placements[sel.index]!.position
      : sel.kind === 'surface'
        ? level.surfaces[sel.index]!.position
        : level.playerSpawn.position;

  type Drag = { mode: 'move'; dx: number; dz: number; started: boolean } | { mode: 'pan'; x: number; y: number };
  let drag: Drag | null = null;
  /** The first finger of this gesture already changed the level. */
  let gestureEdited = false;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0;

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic events in tests have no active pointer.
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      // Two fingers zoom. Take back what the first one did when it came down, and finish a move.
      if (gestureEdited) {
        const before = undo.pop();
        if (before !== undefined) level = JSON.parse(before) as KatamariLevelDef;
        selected = null;
        changed();
      } else if (drag?.mode === 'move' && drag.started) changed();
      gestureEdited = false;
      drag = null;
      pinch = 0;
      return;
    }
    if (pointers.size > 2) return;
    gestureEdited = false;
    const at = toWorld(e);
    const inside = at.x > level.bounds.minX && at.x < level.bounds.maxX && at.z > level.bounds.minZ && at.z < level.bounds.maxZ;

    if (tool === 'select' || !inside) {
      selected = tool === 'select' ? hit(at.x, at.z) : null;
      if (selected) {
        const p = positionOf(selected);
        drag = { mode: 'move', dx: p[0] - at.x, dz: p[2] - at.z, started: false };
        panel = 'selected';
      } else drag = { mode: 'pan', x: e.clientX, y: e.clientY };
      draw();
      render();
      return;
    }
    if (tool === 'erase') {
      const target = hit(at.x, at.z);
      if (target && target.kind !== 'spawn') {
        edit(() => erase(target));
        gestureEdited = true;
      }
      return;
    }
    const x = snap(clampX(at.x));
    const z = snap(clampZ(at.z));
    edit(() => {
      if (tool === 'spawn') {
        level.playerSpawn.position = [x, 0, z];
        selected = { kind: 'spawn', index: 0 };
      } else if (tool === 'object') {
        if (place({ objectId, position: [x, 0, z], rotationY: 0 })) selected = { kind: 'object', index: level.placements.length - 1 };
      } else if (tool !== 'select' && tool !== 'erase') {
        const base = structuredClone(NEW_SURFACES[tool]);
        const numbers = level.surfaces.map((s) => Number(/^part-(\d+)$/.exec(s.id)?.[1] ?? 0));
        level.surfaces.push({ ...base, id: `part-${Math.max(0, ...numbers) + 1}`, position: [x, base.position[1], z] });
        selected = { kind: 'surface', index: level.surfaces.length - 1 };
      }
    });
    gestureEdited = true;
    drag = { mode: 'move', dx: 0, dz: 0, started: true };
  });

  canvas.addEventListener('pointermove', (e) => {
    const last = pointers.get(e.pointerId);
    if (!last) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const r = canvas.getBoundingClientRect();
      if (pinch > 0) zoomBy(distance / pinch, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      pinch = distance;
      return;
    }
    if (drag?.mode === 'pan') {
      view = { ...view, x: view.x - (e.clientX - drag.x) / view.scale, z: view.z - (e.clientY - drag.y) / view.scale };
      drag = { mode: 'pan', x: e.clientX, y: e.clientY };
      draw();
    } else if (drag?.mode === 'move' && selected) {
      if (!drag.started) {
        if (Math.hypot(e.clientX - last.x, e.clientY - last.y) < 1) return;
        remember();
        drag.started = true;
      }
      const at = toWorld(e);
      const p = positionOf(selected);
      p[0] = snap(clampX(at.x + drag.dx));
      p[2] = snap(clampZ(at.z + drag.dz));
      saved = false;
      draw();
    }
  });
  const release = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    pinch = 0;
    if (drag?.mode === 'move' && drag.started) changed();
    drag = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
    },
    { passive: false },
  );
  window.addEventListener('keydown', (e) => {
    if (!root.classList.contains('active')) return;
    if ((e.target as HTMLElement | null)?.closest('input, select, textarea')) return;
    const command = e.ctrlKey || e.metaKey;
    if (command && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) travel(redo, undo);
      else travel(undo, redo);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected && selected.kind !== 'spawn') {
      e.preventDefault();
      const target = selected;
      edit(() => erase(target));
    }
  });

  const erase = (target: MapSelection) => {
    if (target.kind === 'object') level.placements.splice(target.index, 1);
    else if (target.kind === 'surface') level.surfaces.splice(target.index, 1);
    selected = null;
  };

  /** Adds 40 random objects, each small enough to be picked up by then, so the ball can always grow. */
  const scatter = () => {
    const pool = game.registry
      .getAllObjects()
      .filter((o) => !o.powerUp && !o.easterEgg)
      .sort((a, b) => a.sizeCm - b.sizeCm);
    edit(() => {
      for (let i = 0; i < 40; i += 1) {
        const reach = simulateMaxDiameter(level, mods.lookup) * 0.75;
        const fitting = pool.filter((o) => o.sizeCm <= reach);
        const options = fitting.length > 0 ? fitting : pool.slice(0, 1);
        // Favour the larger half: small things alone hardly make the ball grow.
        const def = options[Math.floor(Math.random() ** 0.6 * options.length)];
        if (!def) return;
        const margin = def.sizeCm / 200 + 0.3;
        const x = level.bounds.minX + margin + Math.random() * (level.bounds.maxX - level.bounds.minX - margin * 2);
        const z = level.bounds.minZ + margin + Math.random() * (level.bounds.maxZ - level.bounds.minZ - margin * 2);
        if (!place({ objectId: def.id, position: [snap(x), 0, snap(z)], rotationY: Math.round(Math.random() * 62) / 10 })) break;
      }
      selected = null;
    });
  };

  // ---- actions ------------------------------------------------------------
  const findProblems = () => draftProblems(level, mods.lookup);
  const testPlay = async () => {
    if (findProblems().length > 0) return;
    mods.registerDraft(structuredClone(level));
    await ctx.testPlay(level.id);
  };
  const saveNow = async () => {
    const sent = level;
    const text = JSON.stringify(level);
    try {
      const revision = await mods.saveLevel(level, base);
      // The player may have gone on, or opened another level, while this was written.
      if (level.id === sent.id) {
        base = revision;
        saved = JSON.stringify(level) === text;
        keepDraft();
      }
      const open = findProblems().length;
      ctx.toast(
        !mods.persistent
          ? 'Kept until you close the page: this browser blocks storage. Use Export to keep it.'
          : open > 0
            ? `Saved as a draft. ${open} thing${open > 1 ? 's' : ''} to fix before you can play it.`
            : `"${level.name}" is saved.`,
        'goal',
      );
    } catch (err) {
      if (err instanceof SaveConflictError && level.id === sent.id) {
        if (window.confirm(`${err.message} Save yours as a second level?`)) {
          level.id = newLocalId('level');
          level.name = `${level.name} (2)`;
          base = null;
          return saveNow();
        }
        ctx.toast(`${err.message} Yours is not saved.`, 'knockoff');
        return;
      }
      ctx.toast(`${err instanceof Error ? err.message : 'Not saved.'} Use Export JSON to keep your level.`, 'knockoff');
    }
    render();
  };
  /** One save after the other, so the second starts from the revision of the first. */
  const save = () => (saving = saving.then(saveNow));
  const slug = () => level.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'level';
  const exportPack = async () => {
    const files = levelPackFiles(level, { title: level.name, author: prefs.author || 'player', description: level.description }, mods.ownerOf);
    saveFile(`${slug()}.tgz`, await writeTgz(files), 'application/gzip');
  };
  const importJson = async (file: File) => {
    try {
      if (file.size > PACK_LIMITS.jsonBytes) throw new Error('The file is larger than 512 KB.');
      const res = validateLevel(JSON.parse(await file.text()));
      if (!res.valid || !res.data) throw new Error(res.errors.slice(0, 3).map((e) => `${e.path} ${e.message}`).join('; '));
      if (!mayReplace()) return;
      use(copyOf(res.data, res.data.name), false);
      ctx.toast(`"${level.name}" is open. Save it to keep it.`, 'goal');
    } catch (err) {
      ctx.toast(`This is not a level file: ${err instanceof Error ? err.message : 'unknown error'}`, 'knockoff');
    }
  };
  /** A level from the game or a pack as a new level of the player. Online spawns and story text do not apply. */
  const copyOf = (source: KatamariLevelDef, name: string): KatamariLevelDef => {
    const { story, multiplayerSpawns: _spawns, ...rest } = structuredClone(source);
    return adoptRoom({
      ...rest,
      id: newLocalId('level'),
      name: name.slice(0, 100),
      ...(story ? { musicTrackId: story.musicTrackId } : {}),
      objectives: [],
      tags: ['player-made'],
    });
  };

  // ---- panels -------------------------------------------------------------
  const number = (label: string, value: number, min: number, max: number, step: number, set: (n: number) => void, testid?: string) =>
    h(
      'label',
      { class: 'mod-field' },
      label,
      h('input', {
        type: 'number',
        class: 'mod-input',
        value: String(value),
        min,
        max,
        step,
        inputmode: 'decimal',
        'data-testid': testid,
        onchange: (e) => {
          const n = Number((e.target as HTMLInputElement).value);
          edit(() => set(Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : value));
        },
      }),
    );
  const color = (label: string, value: string, set: (c: string) => void) =>
    h(
      'label',
      { class: 'mod-field' },
      label,
      h('input', { type: 'color', value, onchange: (e) => edit(() => set((e.target as HTMLInputElement).value)) }),
    );
  const button = (label: string, run: () => unknown, testid?: string, accent = '') =>
    h('button', { type: 'button', class: `icon-btn ${accent}`, 'data-testid': testid, onclick: () => void run() }, label);

  const objectsPanel = (): Node[] => {
    const list = h('div', { class: 'mod-chips editor-objects' });
    const fill = () => {
      const text = filter.toLowerCase();
      list.replaceChildren(
        ...game.registry
          .getAllObjects()
          .filter((o) => `${o.name} ${o.category} ${o.tags.join(' ')}`.toLowerCase().includes(text))
          .sort((a, b) => a.sizeCm - b.sizeCm)
          .map((o) =>
            h(
              'button',
              {
                type: 'button',
                class: `mod-chip${o.id === objectId ? ' active' : ''}`,
                'data-testid': `editor-object-${o.id}`,
                onclick: () => {
                  objectId = o.id;
                  tool = 'object';
                  render();
                },
              },
              o.name,
              h('span', { class: 'mod-chip-note' }, `${o.sizeCm} cm`),
            ),
          ),
      );
    };
    fill();
    return [
      h('p', { class: 'mod-note' }, 'Pick an object, then tap the map.'),
      h(
        'div',
        { class: 'mod-form' },
        h('input', {
          type: 'search',
          class: 'mod-input',
          placeholder: 'Find an object',
          'aria-label': 'Find an object',
          value: filter,
          oninput: (e) => {
            filter = (e.target as HTMLInputElement).value;
            fill();
          },
        }),
        button('Scatter 40', scatter, 'btn-editor-scatter', 'icon-btn-cyan'),
      ),
      list,
    ];
  };

  const selectedPanel = (): Node[] => {
    const sel = selected;
    if (!sel) return [h('p', { class: 'mod-note' }, 'Choose Select and tap something on the map. Drag to move it.')];
    if (sel.kind === 'spawn') {
      return [
        h('h3', { class: 'section-label' }, 'Start point'),
        number('Direction (degrees)', Math.round((level.playerSpawn.yaw * 180) / Math.PI), -180, 180, 15, (n) => {
          level.playerSpawn.yaw = (n * Math.PI) / 180;
        }),
      ];
    }
    const again = () => {
      edit(() => {
        if (sel.kind === 'object') {
          const p = structuredClone(level.placements[sel.index]!);
          delete p.instanceId;
          p.position = [snap(clampX(p.position[0] + 0.5)), p.position[1], snap(clampZ(p.position[2] + 0.5))];
          if (place(p)) selected = { kind: 'object', index: level.placements.length - 1 };
        } else {
          const s = structuredClone(level.surfaces[sel.index]!);
          s.id = `part-${Date.now() % 1_000_000}`;
          s.position = [snap(clampX(s.position[0] + 0.5)), s.position[1], snap(clampZ(s.position[2] + 0.5))];
          level.surfaces.push(s);
          selected = { kind: 'surface', index: level.surfaces.length - 1 };
        }
      });
    };
    const actions = h('div', { class: 'mod-actions' }, button('Duplicate', again), button('Delete', () => edit(() => erase(sel)), 'btn-editor-delete', 'icon-btn-accent'));
    if (sel.kind === 'object') {
      const p = level.placements[sel.index]!;
      const def = mods.lookup(p.objectId)?.def;
      return [
        h('h3', { class: 'section-label' }, def?.name ?? `Unknown: ${p.objectId}`),
        h(
          'div',
          { class: 'mod-fields' },
          number('Turn (degrees)', Math.round(((p.rotationY ?? 0) * 180) / Math.PI), -360, 360, 15, (n) => {
            p.rotationY = Math.round(((n * Math.PI) / 180) * 1000) / 1000;
          }),
          number('Size (x)', p.scaleMultiplier ?? 1, 0.2, 10, 0.1, (n) => {
            p.scaleMultiplier = n;
          }),
        ),
        h('p', { class: 'mod-note' }, def ? `${(def.sizeCm * (p.scaleMultiplier ?? 1)).toFixed(1)} cm, ${def.points} points` : 'Install its pack again or delete it.'),
        actions,
      ];
    }
    const s = level.surfaces[sel.index]!;
    return [
      h('h3', { class: 'section-label' }, s.kind),
      h(
        'div',
        { class: 'mod-fields' },
        number('Width (m)', s.size[0], 0.2, 60, 0.1, (n) => (s.size[0] = n)),
        number('Depth (m)', s.size[2], 0.2, 60, 0.1, (n) => (s.size[2] = n)),
        s.kind === 'rug'
          ? h('span')
          : number(s.kind === 'pond' ? 'Deepest point (m)' : 'Height (m)', s.size[1], 0.05, 6, 0.05, (n) => setSurfaceHeight(s, n)),
        color('Color', s.color, (c) => (s.color = c)),
      ),
      h(
        'div',
        { class: 'mod-actions' },
        button('Turn 90 degrees', () =>
          edit(() => {
            s.size = [s.size[2], s.size[1], s.size[0]];
            if (s.rampDirection) s.rampDirection = RAMP_TURN[s.rampDirection];
          }),
        ),
      ),
      actions,
    ];
  };

  const levelPanel = (): Node[] => {
    const room = roomOf(level);
    const setRoom = (next: Partial<RoomStyle>) => {
      level = applyRoom(level, { ...roomOf(level), ...next });
      fit();
    };
    const roomFields = [
      number('Room width (m)', room.widthM, 4, 120, 1, (n) => setRoom({ widthM: n })),
      number('Room depth (m)', room.depthM, 4, 120, 1, (n) => setRoom({ depthM: n })),
      number('Wall height (m)', room.wallHeightM, 0.5, 30, 0.5, (n) => setRoom({ wallHeightM: n })),
      color('Floor', room.floorColor, (c) => setRoom({ floorColor: c })),
      color('Walls', room.wallColor, (c) => setRoom({ wallColor: c })),
    ];
    const stage = isStage(level);
    if (stage) for (const field of roomFields) field.querySelector('input')!.disabled = true;
    const text = (label: string, value: string, max: number, set: (v: string) => void, testid: string) =>
      h(
        'label',
        { class: 'mod-field mod-field-wide' },
        label,
        h('input', {
          type: 'text',
          class: 'mod-input',
          value,
          maxlength: max,
          'data-testid': testid,
          onchange: (e) => {
            const v = (e.target as HTMLInputElement).value.trim();
            if (v) edit(() => set(v));
          },
        }),
      );
    return [
      text('Name', level.name, 100, (v) => (level.name = v), 'editor-name'),
      text('Description', level.description, 500, (v) => (level.description = v), 'editor-description'),
      h(
        'div',
        { class: 'mod-fields' },
        number('Start size (cm)', level.startDiameterCm, 2, 5000, 1, (n) => (level.startDiameterCm = n)),
        number('Goal (cm)', level.targetDiameterCm, 3, 10000, 1, (n) => (level.targetDiameterCm = n), 'editor-goal'),
        number('Time (seconds)', level.timeLimitSec, 30, 3600, 10, (n) => (level.timeLimitSec = Math.round(n)), 'editor-time'),
        number('Growth (1 = normal)', level.growth ?? 1, 0.05, 1, 0.01, (n) => (n === 1 ? delete level.growth : (level.growth = n)), 'editor-growth'),
        ...roomFields,
        color('Sky', level.skyColor, (c) => (level.skyColor = c)),
      ),
      ...(stage ? [h('p', { class: 'mod-note', 'data-testid': 'editor-stage-note' }, 'This stage has its own ground and walls, so the size and the colors of its room are fixed.')] : []),
      h(
        'label',
        { class: 'mod-field mod-field-wide' },
        'Music',
        (() => {
          const select = h(
            'select',
            { class: 'mod-input', onchange: () => edit(() => (level.musicTrackId = select.value || undefined)) },
            h('option', { value: '' }, 'Keep what is playing'),
            ...game.music.getPlaylist().filter((t) => t.source !== 'local').map((t) => h('option', { value: t.id }, t.title)),
          );
          select.value = level.musicTrackId ?? '';
          return select;
        })(),
      ),
    ];
  };

  const filesPanel = (): Node[] => {
    const file = h('input', {
      type: 'file',
      accept: '.json,application/json',
      class: 'mod-file',
      'data-testid': 'editor-import',
      onchange: () => {
        const f = file.files?.[0];
        if (f) void importJson(f);
      },
    });
    const author = h('input', {
      type: 'text',
      class: 'mod-input',
      maxlength: 40,
      value: prefs.author,
      placeholder: 'Your name for the credits',
      onchange: () => {
        const before = prefs.author || 'player';
        prefs.author = author.value.trim();
        // A copy of someone else's level keeps their name.
        if (level.author === before || level.author === 'player') level.author = prefs.author || 'player';
        savePrefs(prefs);
      },
    });
    return [
      h(
        'div',
        { class: 'mod-actions' },
        button('New level', () => mayReplace() && use(createBlankLevel('My level', prefs.author || 'player'), false), 'btn-editor-new'),
        button('Export JSON', () => saveFile(`${slug()}.json`, JSON.stringify(level, null, 2), 'application/json'), 'btn-editor-export-json'),
        h('button', { type: 'button', class: 'icon-btn', 'data-testid': 'btn-editor-export-pack', disabled: findProblems().length > 0 || !mayShare(level.license), onclick: () => void exportPack() }, 'Export as pack (.tgz)'),
        h('label', { class: 'icon-btn mod-file-label' }, 'Import JSON', file),
      ),
      h('label', { class: 'mod-field mod-field-wide' }, 'Author', author),
      h('h3', { class: 'section-label' }, 'Your levels'),
      ...(mods.levels.length === 0 ? [h('p', { class: 'mod-note' }, 'Nothing saved yet.')] : []),
      ...mods.levels.map((l) =>
        h(
          'div',
          { class: 'editor-file' },
          h('span', {}, l.level.name),
          h(
            'div',
            { class: 'mod-actions' },
            button('Open', () => mayReplace() && openStored(l), `editor-open-${l.id}`),
            button('Copy', () => mayReplace() && use(copyOf(l.level, `${l.level.name} copy`), false)),
            button('Delete', () => void mods.deleteLevel(l.id).then(render, () => ctx.toast('Not deleted.', 'knockoff')), undefined, 'icon-btn-accent'),
          ),
        ),
      ),
    ];
  };

  function renderHead(): void {
    title.textContent = `${level.name}${saved ? '' : ' *'}`;
    undoBtn.disabled = undo.length === 0;
    redoBtn.disabled = redo.length === 0;
    const list = findProblems();
    playBtn.disabled = list.length > 0;
    problems.classList.toggle('ready', list.length === 0);
    problems.replaceChildren(
      ...(list.length === 0
        ? [h('p', {}, `Ready to play. ${level.placements.length} objects, up to about ${Math.floor(simulateMaxDiameter(level, mods.lookup))} cm.`)]
        : list.slice(0, 3).map((i) => h('p', {}, i.message))),
    );
  }

  const render = () => keepFocus(root, drawPanels);

  function drawPanels(): void {
    renderHead();
    toolbar.replaceChildren(
      ...TOOLS.map(([id, label]) =>
        h(
          'button',
          {
            type: 'button',
            class: `mod-tab${id === tool ? ' active' : ''}`,
            'aria-pressed': String(id === tool),
            'data-testid': `editor-tool-${id}`,
            onclick: () => {
              tool = id;
              if (id === 'object') panel = 'objects';
              render();
            },
          },
          label,
        ),
      ),
    );
    tabBar.replaceChildren(
      ...PANELS.map(([id, label]) =>
        h(
          'button',
          {
            type: 'button',
            class: `mod-tab${id === panel ? ' active' : ''}`,
            'data-testid': `editor-panel-${id}`,
            onclick: () => {
              panel = id;
              render();
            },
          },
          label,
        ),
      ),
    );
    const scroll = body.scrollTop;
    body.replaceChildren(...{ objects: objectsPanel, selected: selectedPanel, level: levelPanel, files: filesPanel }[panel]());
    body.scrollTop = scroll;
  }

  let opened = false;
  return {
    open: (id) => {
      if (!opened) {
        // Bring back what was open when the page was closed.
        const draft = readDraft(window.localStorage.getItem(DRAFT_KEY));
        if (draft) {
          const stored = mods.levels.some((l) => l.id === draft.level.id && JSON.stringify(l.level) === JSON.stringify(draft.level));
          use(draft.level, stored, draft.base);
        }
      }
      const own = id ? mods.levels.find((l) => l.id === id) : undefined;
      const other = id && !own ? game.registry.getLevel(id) : undefined;
      if (own && (level.id !== own.id || (saved && base !== mods.storedState(own).base))) {
        if (mayReplace()) openStored(own);
      } else if (other && !id?.startsWith(LOCAL_PREFIX) && mayReplace()) use(copyOf(other, `${other.name} copy`), false);
      opened = true;
      fit();
      draw();
      render();
    },
    close: () => {
      drag = null;
      pointers.clear();
    },
  };
}
