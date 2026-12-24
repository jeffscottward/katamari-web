import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../src/', import.meta.url);
const css = fs.readFileSync(new URL('style.css', root), 'utf8');

const color = (name: string): number[] => {
  const hex = new RegExp(`--${name}: #([0-9a-f]{6});`).exec(css)?.[1];
  if (!hex) throw new Error(`--${name} is not in style.css`);
  return [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
};
const mix = (over: number[], under: number[], share: number) => over.map((c, i) => c * share + under[i]! * (1 - share));
const light = (rgb: number[]) => {
  const [r, g, b] = rgb.map((c) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: number[], b: number[]) => {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
};

describe('colors of the interface', () => {
  it.each(['tomato', 'teal', 'blue', 'plum'])('cream text reads on %s', (cloth) => {
    expect(contrast(color('cream'), color(cloth))).toBeGreaterThanOrEqual(4.5);
  });
  it.each(['cream', 'linen', 'marigold', 'pink'])('ink text reads on %s', (cloth) => {
    expect(contrast(color('ink'), color(cloth))).toBeGreaterThanOrEqual(4.5);
  });
  it.each(['cream', 'linen'])('quiet text reads on %s', (cloth) => {
    const share = Number(/--ink-soft: rgba\(43, 42, 61, ([\d.]+)\)/.exec(css)![1]);
    expect(contrast(mix(color('ink'), color(cloth), share), color(cloth))).toBeGreaterThanOrEqual(4.5);
  });
});

it('fonts stay below 90 KB and level pictures below 250 KB', () => {
  const size = (folder: string, end: string) =>
    fs.readdirSync(new URL(folder, root)).filter((f) => f.endsWith(end)).reduce((sum, f) => sum + fs.statSync(new URL(folder + f, root)).size, 0);
  expect(size('fonts/', '.woff2')).toBeLessThan(90_000);
  expect(size('level-pictures/', '.webp')).toBeLessThan(250_000);
});
