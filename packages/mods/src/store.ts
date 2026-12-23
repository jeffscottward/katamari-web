import type { KatamariCharacterDef, KatamariLevelDef } from '@jeffscottward/katamari-schema';

export interface StoredPack {
  /** npm package name; the key. */
  name: string;
  version: string;
  source: 'npm' | 'file';
  integrity: string;
  installedAt: number;
  bytes: number;
  files: Record<string, Uint8Array>;
}

export interface StoredLevel {
  id: string;
  level: KatamariLevelDef;
  updatedAt: number;
}

export interface StoredCharacter {
  id: string;
  def: KatamariCharacterDef;
  /** Its own copy of the model, so it still works when the pack of the original is removed. */
  model: Uint8Array;
  credits: string;
  updatedAt: number;
}

interface Tables {
  packs: StoredPack;
  levels: StoredLevel;
  characters: StoredCharacter;
}
export type TableName = keyof Tables;
const KEYS: { [K in TableName]: keyof Tables[K] & string } = { packs: 'name', levels: 'id', characters: 'id' };

/** The write failed. The caller still has the data and must tell the player it is not saved. */
export class StoreError extends Error {
  readonly full: boolean;
  constructor(full: boolean) {
    super(full ? 'The storage of this browser is full.' : 'This browser did not save the data.');
    this.name = 'StoreError';
    this.full = full;
  }
}

export interface ModStore {
  /** False when the browser blocks storage: content then lasts until the page is closed. */
  readonly persistent: boolean;
  list<K extends TableName>(table: K): Promise<Array<Tables[K]>>;
  put<K extends TableName>(table: K, value: Tables[K]): Promise<void>;
  delete(table: TableName, key: string): Promise<void>;
}

export class MemoryModStore implements ModStore {
  readonly persistent = false;
  private readonly tables: { [K in TableName]: Map<string, Tables[K]> } = {
    packs: new Map(),
    levels: new Map(),
    characters: new Map(),
  };

  async list<K extends TableName>(table: K): Promise<Array<Tables[K]>> {
    return [...this.tables[table].values()].map((v) => structuredClone(v));
  }

  async put<K extends TableName>(table: K, value: Tables[K]): Promise<void> {
    this.tables[table].set(String(value[KEYS[table]]), structuredClone(value));
  }

  async delete(table: TableName, key: string): Promise<void> {
    this.tables[table].delete(key);
  }
}

const DB_NAME = 'katamari-mods';

export class IndexedDbModStore implements ModStore {
  readonly persistent = true;
  private readonly db: IDBDatabase;

  private constructor(db: IDBDatabase) {
    this.db = db;
    // Another tab with a newer version of the game may need to upgrade the database.
    db.onversionchange = () => db.close();
  }

  static open(factory: IDBFactory): Promise<IndexedDbModStore> {
    return new Promise((resolve, reject) => {
      const req = factory.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        for (const [table, key] of Object.entries(KEYS)) {
          if (!req.result.objectStoreNames.contains(table)) req.result.createObjectStore(table, { keyPath: key });
        }
      };
      req.onsuccess = () => resolve(new IndexedDbModStore(req.result));
      req.onerror = () => reject(req.error ?? new Error('IndexedDB did not open'));
      req.onblocked = () => reject(new Error('IndexedDB is blocked by another tab'));
    });
  }

  list<K extends TableName>(table: K): Promise<Array<Tables[K]>> {
    return new Promise((resolve, reject) => {
      const req = this.db.transaction(table).objectStore(table).getAll();
      req.onsuccess = () => resolve(req.result as Array<Tables[K]>);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
    });
  }

  put<K extends TableName>(table: K, value: Tables[K]): Promise<void> {
    return this.write(table, (s) => s.put(value));
  }

  delete(table: TableName, key: string): Promise<void> {
    return this.write(table, (s) => s.delete(key));
  }

  private write(table: TableName, action: (s: IDBObjectStore) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const fail = (err: DOMException | null) => reject(new StoreError(err?.name === 'QuotaExceededError'));
      try {
        const tx = this.db.transaction(table, 'readwrite');
        tx.oncomplete = () => resolve();
        // Only here the reason is known; an error event comes earlier and always ends in an abort.
        tx.onabort = () => fail(tx.error);
        action(tx.objectStore(table));
      } catch (err) {
        fail(err as DOMException);
      }
    });
  }
}

/** Opens browser storage, or memory when the browser blocks it (private windows, strict settings). */
export async function openModStore(factory: IDBFactory | undefined = globalThis.indexedDB): Promise<ModStore> {
  if (!factory) return new MemoryModStore();
  try {
    return await IndexedDbModStore.open(factory);
  } catch {
    return new MemoryModStore();
  }
}
