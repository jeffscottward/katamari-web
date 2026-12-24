import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** One second of a 440 Hz tone as a WAV file: a stand-in for a song of the player. */
function toneFile(): Buffer {
  const rate = 8000;
  const wav = Buffer.alloc(44 + rate * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + rate * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(rate * 2, 40);
  for (let i = 0; i < rate; i++) wav.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 20_000), 44 + i * 2);
  return wav;
}

async function open(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.__KATAMARI__?.getScreen), undefined, { timeout: 60_000 });
}
const firstTap = (page: Page) => page.mouse.click(400, 8);
const peak = (page: Page) => page.evaluate(() => window.__KATAMARI__!.getAudioOutput().peak);
const heard = (page: Page) => expect.poll(() => peak(page), { timeout: 30_000, intervals: [40] }).toBeGreaterThan(0.02);
const currentTrack = (page: Page) => page.getByTestId('opt-track-select').locator('option:checked');

test('recorded music plays after a tap, follows the level, and is credited', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(e.message));
  // The size of each sound the page plays tells which file it is.
  await page.addInitScript(() => {
    const sizes = new Map<string, number>();
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob: Blob) => {
      const url = create(blob);
      sizes.set(url, blob.size);
      return url;
    };
    const played: number[] = [];
    Object.defineProperty(window, 'playedSizes', { value: played });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      played.push(sizes.get(this.src) ?? 0);
      return play.call(this);
    };
  });
  const music: string[] = [];
  page.on('response', (r) => {
    if (r.url().includes('.mp3')) music.push(`${r.status()} ${new URL(r.url()).pathname.split('/').pop()!.replace(/-[^-]+\.mp3$/, '')}`);
  });

  await open(page);
  expect(music).toEqual([]);
  await firstTap(page);
  await heard(page);
  expect(music).toEqual(['200 zazie']);

  await page.evaluate(() => window.__KATAMARI__!.startMission('bundlebop:buttonhook-city'));
  await expect.poll(() => music).toEqual(['200 zazie', '200 quirky-dog']);
  await expect
    .poll(() => page.evaluate(() => (Reflect.get(window, 'playedSizes') as number[]).at(-1)))
    .toBe(fs.statSync('apps/web/src/music/quirky-dog.mp3').size);
  await heard(page);

  await open(page);
  await page.getByTestId('btn-credits').click();
  const credits = page.getByTestId('music-credits').locator('li');
  await expect(credits.filter({ hasText: 'Kevin MacLeod' }).filter({ hasText: 'CC BY 4.0' })).toHaveCount(8);
  await expect(credits.first().getByRole('link').first()).toHaveAttribute('href', /^https:\/\/incompetech\.com\//);
  expect(problems).toEqual([]);
});

test('a file of the player is kept on the device, plays after a reload, is never sent, and can be cleared', async ({ page }) => {
  const tone = toneFile();
  const sent: string[] = [];
  page.on('request', (r) => {
    const bytes = r.postDataBuffer()?.length ?? 0;
    // The host of the live site counts page views with a note of less than 2 kB; the tone has 16 kB.
    if (new URL(r.url()).pathname === '/cdn-cgi/rum' && bytes < 2000) return;
    if (r.method() !== 'GET' || bytes > 0) sent.push(`${r.method()} ${r.url()} ${bytes}`);
  });

  await open(page);
  await firstTap(page);
  await page.getByTestId('btn-options').click();
  await page.getByTestId('input-local-music').setInputFiles({ name: 'My tone.wav', mimeType: 'audio/wav', buffer: tone });
  await expect(currentTrack(page)).toHaveText(/My tone/);
  await heard(page);

  // The file is written in the background; wait for it, as a player does before he leaves.
  const kept = () =>
    page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const req = indexedDB.open('katamari-music');
          req.onsuccess = () => {
            const count = req.result.transaction('sounds').objectStore('sounds').count();
            count.onsuccess = () => {
              req.result.close();
              resolve(count.result);
            };
          };
        }),
    );
  await expect.poll(kept).toBe(1);

  const reloadedMusic: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('.mp3')) reloadedMusic.push(r.url());
  });
  await open(page);
  await firstTap(page);
  await heard(page);
  await page.getByTestId('btn-options').click();
  await expect(currentTrack(page)).toHaveText(/My tone/);
  // It keeps playing in a level, too; no track of the game was even loaded.
  await page.getByTestId('btn-options-close').click();
  await page.evaluate(() => window.__KATAMARI__!.startMission('story:sunbeam-study'));
  await heard(page);
  expect(reloadedMusic).toEqual([]);
  expect(sent).toEqual([]);

  await open(page);
  await page.getByTestId('btn-options').click();
  await page.getByTestId('btn-clear-local-music').click();
  await expect(currentTrack(page)).toHaveText('Zazie');
  await expect.poll(kept).toBe(0);
  await open(page);
  await page.getByTestId('btn-options').click();
  await expect(page.getByTestId('opt-track-select')).not.toContainText('My tone');
});
