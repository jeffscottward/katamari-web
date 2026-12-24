/** What the list needs to know about a music file. The sound itself is loaded only when the file is played. */
export interface StoredTrack {
  id: string;
  title: string;
  type: string;
  bytes: number;
  addedAt: number;
}

/** Keeps the player's own music files on this device. Nothing here talks to a server. */
export interface LocalTrackStore {
  list(): Promise<StoredTrack[]>;
  load(id: string): Promise<Blob | null>;
  save(track: StoredTrack, file: Blob): Promise<void>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}

const DB_NAME = 'katamari-music';
const TRACKS = 'tracks';
const SOUNDS = 'sounds';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(TRACKS, { keyPath: 'id' });
      req.result.createObjectStore(SOUNDS);
    };
    req.onsuccess = () => {
      // Another tab with a newer version of the game may need to upgrade the database.
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onerror = () => reject(req.error ?? new Error('IndexedDB did not open'));
  });
}

/** Runs one transaction and closes the database; `action` returns the request whose result is wanted, if any. */
async function run<T>(mode: IDBTransactionMode, action: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction([TRACKS, SOUNDS], mode);
      const req = action(tx);
      tx.oncomplete = () => resolve(req?.result);
      // A full disk is known only here; an error of a request always ends in an abort too.
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    });
  } finally {
    db.close();
  }
}

export const indexedDbTracks: LocalTrackStore = {
  async list() {
    const tracks = (await run<StoredTrack[]>('readonly', (tx) => tx.objectStore(TRACKS).getAll())) ?? [];
    return tracks.sort((a, b) => a.addedAt - b.addedAt);
  },
  async load(id) {
    const type = (await run<StoredTrack | undefined>('readonly', (tx) => tx.objectStore(TRACKS).get(id)))?.type;
    const data = await run<ArrayBuffer | undefined>('readonly', (tx) => tx.objectStore(SOUNDS).get(id));
    return data ? new Blob([data], { type }) : null;
  },
  async save(track, file) {
    // Plain bytes: Safari has lost stored Blob objects after a restart.
    const data = await file.arrayBuffer();
    // Otherwise a browser that is short of space may delete it. Nothing depends on the answer.
    void navigator.storage?.persist?.().catch(() => false);
    await run('readwrite', (tx) => {
      tx.objectStore(TRACKS).put(track);
      tx.objectStore(SOUNDS).put(data, track.id);
    });
  },
  async remove(id) {
    await run('readwrite', (tx) => {
      tx.objectStore(TRACKS).delete(id);
      tx.objectStore(SOUNDS).delete(id);
    });
  },
  async clear() {
    await run('readwrite', (tx) => {
      tx.objectStore(TRACKS).clear();
      tx.objectStore(SOUNDS).clear();
    });
  },
};
