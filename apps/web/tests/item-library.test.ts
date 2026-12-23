import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibraryStorage } from '../src/item-library.js';
import { ItemLibrary, LIBRARY_KEY, parseLibrary } from '../src/item-library.js';

const CITY = { id: 'b:city', name: 'City' };
const PARK = { id: 'b:park', name: 'Park' };

function memoryStorage(start: Record<string, string> = {}) {
  const data = new Map(Object.entries(start));
  return {
    data,
    full: false,
    getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) {
      if (this.full) throw new DOMException('full', 'QuotaExceededError');
      data.set(key, value);
    },
  };
}
const saved = (storage: LibraryStorage) => Object.fromEntries(parseLibrary(storage.getItem(LIBRARY_KEY)));

describe('item library', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('counts, remembers the levels in order, and is there after a reload', () => {
    const storage = memoryStorage();
    const library = new ItemLibrary(storage);
    expect(library.collect('i1', 'b:jam', CITY)).toBe(true);
    expect(library.collect('i2', 'b:jam', CITY)).toBe(false);
    library.startRun();
    expect(library.collect('i1', 'b:jam', PARK)).toBe(false);
    expect(library.get('b:jam')).toEqual({ count: 3, stages: [CITY, PARK] });
    expect(storage.data.size).toBe(0); // no write during a pickup
    vi.advanceTimersByTime(1000);
    expect(new ItemLibrary(storage).get('b:jam')).toEqual({ count: 3, stages: [CITY, PARK] });
  });

  it('an item that was knocked off and rolled up again counts once per run', () => {
    const library = new ItemLibrary(memoryStorage());
    library.collect('i1', 'b:jam', CITY);
    library.collect('i1', 'b:jam', CITY);
    expect(library.get('b:jam')?.count).toBe(1);
  });

  it('takes back a pickup that the online room gave to another player', () => {
    const storage = memoryStorage();
    const library = new ItemLibrary(storage);
    library.collect('i1', 'b:jam', CITY);
    library.save();
    library.revoke('i1');
    library.revoke('i1');
    library.revoke('never');
    expect(library.get('b:jam')).toBeUndefined();
    library.save();
    expect(saved(storage)).toEqual({});
    expect(library.collect('i1', 'b:jam', CITY)).toBe(true);
  });

  it('takes the level back only with the last item found there', () => {
    const storage = memoryStorage();
    const library = new ItemLibrary(storage);
    library.collect('i1', 'b:jam', CITY);
    library.startRun();
    library.collect('i1', 'b:jam', PARK);
    library.collect('i2', 'b:jam', PARK);
    library.save();
    library.revoke('i1');
    expect(library.get('b:jam')).toEqual({ count: 2, stages: [CITY, PARK] });
    library.revoke('i2');
    library.save();
    expect(saved(storage)).toEqual({ 'b:jam': { count: 1, stages: [CITY] } });
    // A level that was known before this run stays.
    library.startRun();
    library.collect('i1', 'b:jam', CITY);
    library.revoke('i1');
    expect(library.get('b:jam')).toEqual({ count: 1, stages: [CITY] });
  });

  it('takes over relics from before there was a collection, only at the first start', () => {
    const storage = memoryStorage();
    const first = new ItemLibrary(storage);
    first.takeOver(['s:egg']);
    expect(first.get('s:egg')).toEqual({ count: 1, stages: [] });
    expect(saved(storage)['s:egg']).toEqual({ count: 1, stages: [] });
    new ItemLibrary(storage).takeOver(['s:egg', 's:later']);
    expect(Object.keys(saved(storage))).toEqual(['s:egg']);

    // Also when there was nothing to take over: a relic of a test play must not come in later.
    const empty = memoryStorage();
    new ItemLibrary(empty).takeOver([]);
    const next = new ItemLibrary(empty);
    next.takeOver(['s:egg']);
    expect(next.get('s:egg')).toBeUndefined();
  });

  it('two open tabs keep the finds of both', () => {
    const storage = memoryStorage();
    const [a, b] = [new ItemLibrary(storage), new ItemLibrary(storage)];
    a.collect('i1', 'b:jam', CITY);
    b.collect('i1', 'b:jam', CITY);
    b.collect('i2', 'b:boot', PARK);
    a.save();
    b.save();
    expect(saved(storage)).toEqual({ 'b:jam': { count: 2, stages: [CITY] }, 'b:boot': { count: 1, stages: [PARK] } });
  });

  it('keeps finds when storage is full, says so, and saves them later', () => {
    const storage = memoryStorage();
    const library = new ItemLibrary(storage);
    storage.full = true;
    library.collect('i1', 'b:jam', CITY);
    library.save();
    expect(library.isSaved).toBe(false);
    expect(library.get('b:jam')?.count).toBe(1);
    storage.full = false;
    library.collect('i2', 'b:jam', CITY);
    library.save();
    expect(library.isSaved).toBe(true);
    expect(saved(storage)['b:jam']?.count).toBe(2);
  });

  it('works without storage', () => {
    const library = new ItemLibrary(null);
    library.collect('i1', 'b:jam', CITY);
    library.save();
    expect(library.isSaved).toBe(false);
    expect(library.get('b:jam')?.count).toBe(1);
  });

  it('reads damaged data without losing the good entries', () => {
    const good = { count: 2, stages: [CITY, { id: 7 }, null] };
    const items = { 'b:jam': good, a: null, b: { count: -1 }, c: { count: 'x', stages: [] }, d: { count: 1.5 }, e: { count: 1 } };
    expect(Object.fromEntries(parseLibrary(JSON.stringify({ items })))).toEqual({
      'b:jam': { count: 2, stages: [CITY] },
      e: { count: 1, stages: [] },
    });
    for (const raw of [null, '', '{', '7', 'null', '[]', '{"items":7}']) expect(parseLibrary(raw).size).toBe(0);
  });
});
