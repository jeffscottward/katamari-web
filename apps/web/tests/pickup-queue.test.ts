import { describe, expect, it } from 'vitest';
import type { PickupInfo } from '../src/pickup-queue.js';
import { HOLD_MS, MIN_SHOW_MS, PickupQueue } from '../src/pickup-queue.js';

const item = (objectId: string, extra: Partial<PickupInfo> = {}): PickupInfo => ({
  objectId,
  name: objectId,
  sizeCm: 5,
  points: 1,
  count: 2,
  isNew: false,
  ...extra,
});

/** Runs frames of 16 ms and returns what the card showed, with the time of each change. */
function play(pushes: Array<[number, PickupInfo]>, untilMs: number) {
  const queue = new PickupQueue();
  const shown: Array<[number, string | null]> = [];
  for (let now = 0; now <= untilMs; now += 16) {
    while (pushes[0] && pushes[0][0] <= now) queue.push(pushes.shift()![1], now);
    if (queue.tick(now)) shown.push([now, queue.current?.objectId ?? null]);
  }
  return shown;
}

describe('pickup card queue', () => {
  it('shows a pickup at once and hides it after a while', () => {
    const shown = play([[0, item('jam')]], 6000);
    expect(shown.map(([, id]) => id)).toEqual(['jam', null]);
    expect(shown[1]![0]).toBeGreaterThanOrEqual(HOLD_MS);
    expect(shown[1]![0]).toBeLessThan(HOLD_MS + 20);
  });

  it('ten different pickups a second never flicker, and the last one is shown', () => {
    const shown = play(Array.from({ length: 30 }, (_, i) => [i * 100, item(`i${i}`)]), 9000);
    const changes = shown.filter(([, id]) => id !== null);
    for (let i = 1; i < changes.length; i += 1) expect(changes[i]![0] - changes[i - 1]![0]).toBeGreaterThanOrEqual(MIN_SHOW_MS);
    expect(changes.at(-1)![1]).toBe('i29');
    // The card is empty only after the last item.
    expect(shown.findIndex(([, id]) => id === null)).toBe(shown.length - 1);
  });

  it('gives every first find its turn before ordinary pickups', () => {
    const shown = play(
      [
        [0, item('a')],
        [10, item('new1', { isNew: true })],
        [20, item('b')],
        [30, item('new2', { isNew: true })],
        [40, item('c')],
      ],
      9000,
    );
    expect(shown.map(([, id]) => id)).toEqual(['a', 'new1', 'new2', 'c', null]);
  });

  it('more of the same updates the numbers without a new model, and keeps the "new" mark', () => {
    const queue = new PickupQueue();
    queue.push(item('a', { isNew: true, count: 1 }), 0);
    expect(queue.tick(0)).toBe(true);
    queue.push(item('a', { count: 2, sizeCm: 9 }), 2000);
    expect(queue.tick(2000)).toBe(false);
    expect(queue.current).toMatchObject({ count: 2, sizeCm: 9, isNew: true });
    expect(queue.tick(HOLD_MS + 100)).toBe(false);
    expect(queue.tick(2000 + HOLD_MS)).toBe(true);
    expect(queue.current).toBeNull();
  });

  it('joins a repeat with the first find that waits, and ends on the newest item', () => {
    const shown = play([[0, item('a')], [10, item('b', { isNew: true })], [20, item('b')], [30, item('a')]], 9000);
    expect(shown.map(([, id]) => id)).toEqual(['a', 'b', null]);
    const back = play([[0, item('a')], [10, item('b')], [20, item('a')]], 9000);
    expect(back.map(([, id]) => id)).toEqual(['a', null]);
  });

  it('lets at most three first finds wait, so the card stays close to the ball', () => {
    const finds = ['a', 'b', 'c', 'd', 'e', 'f'].map((id): [number, PickupInfo] => [0, item(id, { isNew: true })]);
    expect(play(finds, 9000).map(([, id]) => id)).toEqual(['d', 'e', 'f', null]);
  });

  it('is empty after clear', () => {
    const queue = new PickupQueue();
    queue.push(item('a'), 0);
    queue.push(item('b', { isNew: true }), 0);
    queue.clear();
    expect(queue.tick(10)).toBe(false);
    expect(queue.current).toBeNull();
  });
});
