import { describe, expect, it } from 'vitest';
import type { Box } from '../src/menu-nav.js';
import { nextControl } from '../src/menu-nav.js';

const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, right: left + width, bottom: top + height });

describe('nextControl', () => {
  // Three cards in a row, two rows, and a wide button below, like the mission screen.
  const grid = [0, 1, 2, 3, 4, 5].map((i) => box((i % 3) * 110, Math.floor(i / 3) * 110, 100, 100));
  const all = [...grid, box(0, 230, 320, 60)];

  it('goes to the neighbor in a grid', () => {
    expect(nextControl(all, 1, 'left')).toBe(0);
    expect(nextControl(all, 1, 'right')).toBe(2);
    expect(nextControl(all, 1, 'down')).toBe(4);
    expect(nextControl(all, 4, 'up')).toBe(1);
  });

  it('counts a wide control below as straight ahead, from every column', () => {
    for (const at of [3, 4, 5]) expect(nextControl(all, at, 'down')).toBe(6);
  });

  it('stays in the row for left and right, and has an end', () => {
    expect(nextControl(all, 2, 'right')).toBe(-1);
    expect(nextControl(all, 3, 'left')).toBe(-1);
    expect(nextControl(all, 6, 'right')).toBe(-1);
    expect(nextControl(all, 6, 'down')).toBe(-1);
  });

  it('prefers the control right below to a nearer one at the side', () => {
    const rows = [box(0, 0, 100, 40), box(200, 50, 100, 40), box(0, 120, 100, 40)];
    expect(nextControl(rows, 0, 'down')).toBe(2);
  });

  it('has no answer for a lone or unknown control', () => {
    expect(nextControl([box(0, 0, 10, 10)], 0, 'down')).toBe(-1);
    expect(nextControl(all, -1, 'down')).toBe(-1);
    expect(nextControl([], 0, 'up')).toBe(-1);
  });
});
