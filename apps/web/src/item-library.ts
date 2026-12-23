/** What the player has collected so far, kept on this device. */

export interface Stage {
  id: string;
  name: string;
}

export interface LibraryEntry {
  count: number;
  /** Stages where it was collected, in the order they were found. Names are kept for levels that are gone later. */
  stages: Stage[];
}

interface Change {
  objectId: string;
  stage: Stage;
  by: 1 | -1;
}

type Entries = Map<string, LibraryEntry>;
export type LibraryStorage = Pick<Storage, 'getItem' | 'setItem'>;

export const LIBRARY_KEY = 'katamari:library:v1';
const MAX_STAGES = 12;
const SAVE_DELAY_MS = 800;

/** Reads saved entries. Damaged ones are left out, so one bad value never costs the player the rest. */
export function parseLibrary(raw: string | null): Entries {
  const entries: Entries = new Map();
  let items: unknown;
  try {
    items = (JSON.parse(raw ?? 'null') as { items?: unknown } | null)?.items;
  } catch {
    return entries;
  }
  if (typeof items !== 'object' || items === null) return entries;
  for (const [id, value] of Object.entries(items)) {
    const { count, stages } = (value ?? {}) as { count?: unknown; stages?: unknown };
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1) continue;
    const known = (Array.isArray(stages) ? stages : []).filter(
      (s: Partial<Stage> | null): s is Stage => typeof s?.id === 'string' && typeof s.name === 'string',
    );
    entries.set(id, { count, stages: known.slice(0, MAX_STAGES).map(({ id: stageId, name }) => ({ id: stageId, name })) });
  }
  return entries;
}

function apply(entries: Entries, { objectId, stage, by }: Change): void {
  const old = entries.get(objectId);
  const count = (old?.count ?? 0) + by;
  if (count < 1) {
    entries.delete(objectId);
    return;
  }
  const stages = old?.stages ?? [];
  const isKnown = stages.some((s) => s.id === stage.id) || stages.length >= MAX_STAGES;
  entries.set(objectId, { count, stages: isKnown ? stages : [...stages, stage] });
}

export class ItemLibrary {
  private entries: Entries;
  /** Changes since the last save. They are added to what is stored then, so two open tabs keep each other's finds. */
  private unsaved: Change[] = [];
  /** Items of this run by instance: one that was knocked off and rolled up again counts once. */
  private readonly run = new Map<string, Change>();
  private failed = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly storage: LibraryStorage | null) {
    this.entries = this.read() ?? new Map();
  }

  private read(): Entries | null {
    try {
      return this.storage ? parseLibrary(this.storage.getItem(LIBRARY_KEY)) : null;
    } catch {
      this.failed = true;
      return null;
    }
  }

  /** False when the browser refused to save, for example in a private window. */
  get isSaved(): boolean {
    return this.storage !== null && !this.failed;
  }

  get(objectId: string): LibraryEntry | undefined {
    return this.entries.get(objectId);
  }

  startRun(): void {
    this.run.clear();
  }

  /** Counts an item once per run. Returns true for the first one of its kind ever. */
  collect(instanceId: string, objectId: string, stage: Stage): boolean {
    if (this.run.has(instanceId)) return false;
    const isNew = !this.entries.has(objectId);
    const change: Change = { objectId, stage, by: 1 };
    this.run.set(instanceId, change);
    this.add(change);
    return isNew;
  }

  /** Takes an item back that another player got first in an online room. */
  revoke(instanceId: string): void {
    const change = this.run.get(instanceId);
    if (!change) return;
    this.run.delete(instanceId);
    this.add({ ...change, by: -1 });
  }

  private add(change: Change): void {
    apply(this.entries, change);
    this.unsaved.push(change);
    this.timer ??= setTimeout(() => this.save(), SAVE_DELAY_MS);
  }

  /** Writes now. Call it when the page may go away. When the browser blocks storage, the finds last until then. */
  save(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.unsaved.length === 0) return;
    const merged = this.read();
    if (!merged) return;
    for (const change of this.unsaved) apply(merged, change);
    try {
      this.storage?.setItem(LIBRARY_KEY, JSON.stringify({ items: Object.fromEntries(merged) }));
      this.failed = false;
    } catch {
      this.failed = true; // stays in `unsaved` for the next try
      return;
    }
    this.entries = merged;
    this.unsaved = [];
  }
}
