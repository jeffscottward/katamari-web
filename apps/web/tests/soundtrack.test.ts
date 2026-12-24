import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SOUNDTRACK } from '../src/soundtrack.js';

const REPO = path.resolve(import.meta.dirname, '../../..');
const MUSIC = path.join(REPO, 'apps/web/src/music');
const credits = fs.readFileSync(path.join(MUSIC, 'CREDITS.md'), 'utf8');
const files = fs.readdirSync(MUSIC).filter((f) => f.endsWith('.mp3'));

describe('soundtrack', () => {
  it('every music file is in the game and has a row with title and source in the credits', () => {
    expect(SOUNDTRACK.length).toBeGreaterThanOrEqual(3);
    expect(SOUNDTRACK.map((t) => `${t.id}.mp3`).sort()).toEqual(files.sort());
    const rows = credits.split('\n').filter((line) => line.startsWith('| `'));
    expect(rows).toHaveLength(files.length);
    for (const track of SOUNDTRACK) {
      const row = rows.find((r) => r.startsWith(`| \`${track.id}.mp3\` | ${track.title} |`));
      expect(row, track.id).toContain(track.sourceUrl);
      expect(track.license, track.id).toMatch(/^CC (BY 4\.0|0 1\.0)$/);
      expect(credits).toContain(track.licenseUrl.replace(/\/$/, ''));
      expect(track.url).toContain(`${track.id}.mp3`);
    }
  });

  it('files stay small enough for a phone connection', () => {
    for (const file of files) expect(fs.statSync(path.join(MUSIC, file)).size, file).toBeLessThan(3.2e6);
  });

  it('every level names a track that exists, and no two levels of the game share one', () => {
    const levels = ['packages', 'packs'].flatMap((dir) =>
      fs.readdirSync(path.join(REPO, dir)).flatMap((name) => {
        const folder = path.join(REPO, dir, name, 'levels');
        return fs.existsSync(folder) ? fs.readdirSync(folder).map((f) => path.join(folder, f)) : [];
      }),
    );
    const named = levels.flatMap((file) => {
      const level = JSON.parse(fs.readFileSync(file, 'utf8')) as { id: string; musicTrackId?: string; story?: { musicTrackId?: string } };
      const track = level.story?.musicTrackId ?? level.musicTrackId;
      return track ? [{ level: level.id, track }] : [];
    });
    expect(named.length).toBeGreaterThanOrEqual(7);
    const known = SOUNDTRACK.map((t) => t.id);
    expect(named.filter((n) => !known.includes(n.track))).toEqual([]);
    expect(new Set(named.map((n) => n.track)).size).toBe(named.length);
  });
});
