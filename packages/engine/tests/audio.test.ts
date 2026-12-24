import fs from 'node:fs';
import path from 'node:path';
import { setImmediate as tasksDone } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KatamariMusicDef, KatamariObjectDef } from '@jeffscottward/katamari-schema';
import { ITEM_SOUNDS, isItemSound, itemSoundFor, itemSoundLength, type ItemSound } from '../src/audio/item-sounds.js';
import type { LocalTrackStore, StoredTrack } from '../src/audio/local-tracks.js';
import { MusicPlayer, type RecordedTrack } from '../src/audio/music-player.js';
import { PickupMix } from '../src/audio/pickup-mix.js';
import { SoundEngine } from '../src/audio/sound-engine.js';

const REPO = path.resolve(import.meta.dirname, '../../..');

function allObjects(): KatamariObjectDef[] {
  const packs = ['packages', 'packs'].flatMap((dir) => fs.readdirSync(path.join(REPO, dir)).map((name) => path.join(REPO, dir, name, 'objects')));
  return packs
    .filter((dir) => fs.existsSync(dir))
    .flatMap((dir) => fs.readdirSync(dir).map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as KatamariObjectDef));
}

describe('item sounds', () => {
  const objects = allObjects();
  const soundOf = (id: string) => {
    const def = objects.find((o) => o.id === id)!;
    return itemSoundFor(def.sounds.pickup, def.sounds.sfxCategory);
  };

  it('every item of every pack names a sound the game has', () => {
    expect(objects.length).toBeGreaterThan(350);
    // The names of materials (`pickup_soft`) are older than item sounds and stay valid.
    const materials = ['soft', 'organic', 'electronic'];
    const unknown = objects.filter((o) => {
      const name = o.sounds.pickup.replace('pickup_', '');
      return !isItemSound(name) && !materials.includes(name);
    });
    expect(unknown.map((o) => `${o.id}: ${o.sounds.pickup}`)).toEqual([]);
  });

  it('every person has a voice, every animal its own, and the families differ', () => {
    const people = objects.filter((o) => o.category === 'person');
    expect(people.length).toBeGreaterThan(30);
    expect(new Set(people.map((o) => soundOf(o.id)))).toEqual(new Set(['person']));

    const animals: Record<string, ItemSound> = { cow: 'cow', cat: 'cat', dog: 'dog', sheep: 'sheep', goose: 'goose', pigeon: 'bird', pig: 'pig', frog: 'frog' };
    for (const [id, sound] of Object.entries(animals)) expect(soundOf(`bundlebop:${id}`), id).toBe(sound);
    const mute = objects.filter((o) => o.category === 'animal' && ['cloth', 'plastic'].includes(soundOf(o.id)));
    expect(mute.map((o) => o.id)).toEqual([]);

    const families = {
      person: 'bundlebop:baker',
      animal: 'bundlebop:cow',
      vehicle: 'bundlebop:blue-car',
      metal: 'bundlebop:thimble',
      wood: 'bundlebop:bench',
      food: 'bundlebop:sandwich',
      toy: 'bundlebop:teddy',
      plant: 'bundlebop:round-tree',
    };
    const sounds = Object.values(families).map(soundOf);
    expect(new Set(sounds).size).toBe(sounds.length);
    expect(new Set(sounds.map((s) => JSON.stringify(ITEM_SOUNDS[s]))).size).toBe(sounds.length);
  });

  it('packs without item sounds fall back to the material', () => {
    expect(itemSoundFor('pickup_wood', 'metal')).toBe('wood');
    expect(itemSoundFor('p', 'soft')).toBe('cloth');
    expect(itemSoundFor('toString', 'glass')).toBe('glass');
    expect(itemSoundFor(undefined, 'something-new')).toBe('plastic');
  });

  it('recipes are short, start quiet, end quiet and stay in the audible range', () => {
    for (const [name, recipe] of Object.entries(ITEM_SOUNDS)) {
      expect(itemSoundLength(name as ItemSound), name).toBeLessThanOrEqual(1.1);
      for (const layer of recipe) {
        const times = layer.gain.map(([t]) => t);
        expect(times, name).toEqual([...times].sort((a, b) => a - b));
        expect(layer.gain[0]![1], name).toBeLessThan(0.001);
        expect(layer.gain.at(-1)![1], name).toBeLessThan(0.001);
        for (const [, hz] of layer.hz) expect(hz > 30 && hz < 9500, `${name} ${hz}`).toBe(true);
      }
    }
  });
});

describe('pickup mix', () => {
  it('pops climb while the player keeps collecting, stay at the top, and start again after a pause', () => {
    const mix = new PickupMix();
    const pitches = Array.from({ length: 14 }, (_, i) => mix.plan(i * 0.3, 10, 'wood').pop!.pitch);
    for (let i = 1; i < 11; i++) expect(pitches[i]).toBeGreaterThan(pitches[i - 1]!);
    expect(pitches[13]).toBe(pitches[11]);
    expect(mix.plan(20, 10, 'wood').pop!.pitch).toBe(pitches[0]);
  });

  it('large items pop lower than small ones', () => {
    const pitch = (sizeCm: number) => new PickupMix().plan(0, sizeCm, 'wood').pop!.pitch;
    expect(pitch(5)).toBeGreaterThan(pitch(50));
    expect(pitch(50)).toBeGreaterThan(pitch(300));
  });

  it('a crowd is not a wall of noise: 200 pickups in 2 seconds', () => {
    const mix = new PickupMix();
    const sounds: ItemSound[] = ['person', 'cow', 'wood', 'horn', 'metal'];
    const pops: number[] = [];
    const voices: Array<{ start: number; end: number; sound: ItemSound; volume: number }> = [];
    for (let i = 0; i < 200; i++) {
      const now = i * 0.01;
      const sound = sounds[i % sounds.length]!;
      const plan = mix.plan(now, 60, sound);
      if (plan.pop) pops.push(now);
      if (plan.voice) voices.push({ start: now, end: now + itemSoundLength(sound), sound, volume: plan.voice.volume });
    }
    expect(pops.length).toBeLessThanOrEqual(34);
    expect(pops.length).toBeGreaterThan(15);
    for (const v of voices) {
      const together = voices.filter((o) => o.start <= v.start && o.end > v.start);
      expect(together.length).toBeLessThanOrEqual(3);
      const material = (sound: ItemSound) => sound === 'wood' || sound === 'metal';
      if (material(v.sound)) expect(together.length).toBeLessThanOrEqual(2);
      const before = voices.filter((o) => o.start < v.start && (material(v.sound) || !material(o.sound)));
      for (const o of before) expect(v.start - o.start).toBeGreaterThan(0.089);
      expect(v.volume).toBeLessThanOrEqual(1);
      expect(voices.filter((o) => o !== v && o.sound === v.sound && Math.abs(o.start - v.start) < 0.34)).toEqual([]);
    }
    expect(voices.length).toBeGreaterThan(4);
  });

  it('a cow is heard in a heap of cushions', () => {
    const mix = new PickupMix();
    const materials: ItemSound[] = ['cloth', 'wood', 'metal', 'glass', 'paper'];
    for (let i = 0; i < 40; i++) mix.plan(i * 0.02, 20, materials[i % 5]!);
    expect(mix.plan(0.8, 20, 'cloth').voice).toBeNull();
    expect(mix.plan(0.8, 130, 'cow').voice).not.toBeNull();
  });

  it('the sound engine logs the sound of the item, also when it cannot play', () => {
    const sound = new SoundEngine((id) => (id === 'x:cow' ? 'pickup_cow' : undefined));
    const position = { x: 0, y: 0, z: 0 };
    sound.playEvents([
      { type: 'pickup', position, objectId: 'x:cow', sizeCm: 130, sfxCategory: 'soft' },
      { type: 'pickup', position, objectId: 'x:tin', sizeCm: 12, sfxCategory: 'metal' },
    ]);
    expect(sound.getAudioLog()).toEqual(['pickup:cow', 'pickup:metal']);
  });
});

/** Enough of a browser for the player: elements that remember what they play. */
class FakeAudio {
  static made: FakeAudio[] = [];
  src = '';
  paused = true;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onplay: (() => void) | null = null;
  onplaying: (() => void) | null = null;
  error: { code: number } | null = null;
  constructor() {
    FakeAudio.made.push(this);
  }
  play(): Promise<void> {
    this.paused = false;
    this.onplaying?.();
    return Promise.resolve();
  }
  pause(): void {
    this.paused = true;
  }
  removeAttribute(): void {
    this.src = '';
  }
}

class MemoryStore implements LocalTrackStore {
  tracks = new Map<string, { info: StoredTrack; file: Blob }>();
  full = false;
  list = async () => [...this.tracks.values()].map((t) => t.info);
  load = async (id: string) => this.tracks.get(id)?.file ?? null;
  save = async (info: StoredTrack, file: Blob) => {
    if (this.full) throw new Error('QuotaExceededError');
    this.tracks.set(info.id, { info, file });
  };
  remove = async (id: string) => void this.tracks.delete(id);
  clear = async () => this.tracks.clear();
}

describe('music player', () => {
  const node = { gain: { value: 0 }, connect: (next: unknown) => next };
  const context = { createGain: () => node, createMediaElementSource: () => node };
  const recorded = (id: string): RecordedTrack => ({
    id, title: id, artist: 'A', url: `/assets/${id}.mp3`, license: 'CC BY 4.0', licenseUrl: 'https://example.org/l', sourceUrl: 'https://example.org/s',
  });
  const RECORDED = [recorded('one'), recorded('two')];
  const file = (name: string, content = name) => new File([content], name, { type: 'audio/mpeg' });

  const SONG: KatamariMusicDef = { schemaVersion: '1.0.0', id: 'x:song', title: 'Song', artist: 'A', bpm: 100, stepDiv: 2, leadWave: 'sine', bassWave: 'sine', lead: [60], bass: [0], chords: [[60]], license: 'CC0-1.0', author: 'A' };

  const blobs = new Map<string, Blob>();
  let store: MemoryStore;
  let errors: string[];
  let fetched: string[];

  const createPlayer = (onError?: (player: MusicPlayer) => void): MusicPlayer => {
    const sound = new SoundEngine();
    vi.spyOn(sound, 'unlock').mockReturnValue(context as unknown as AudioContext);
    vi.spyOn(sound, 'getMusicGainNode').mockReturnValue(node as unknown as GainNode);
    const player: MusicPlayer = new MusicPlayer(sound, {
      recorded: RECORDED,
      store,
      onError: (m) => {
        errors.push(m);
        onError?.(player);
      },
    });
    return player;
  };
  /** What the speaker would play now. */
  const heard = async () => {
    const el = FakeAudio.made.at(-1);
    return el && !el.paused && el.src ? await blobs.get(el.src)!.text() : null;
  };
  const fail = (code: number) => {
    const el = FakeAudio.made.at(-1)!;
    el.error = { code };
    el.onerror!();
  };
  const eventually = (text: string | null) => vi.waitFor(async () => expect(await heard()).toBe(text));

  beforeEach(() => {
    store = new MemoryStore();
    errors = [];
    fetched = [];
    FakeAudio.made = [];
    let n = 0;
    vi.stubGlobal('Audio', FakeAudio);
    vi.stubGlobal('MediaError', { MEDIA_ERR_NETWORK: 2, MEDIA_ERR_DECODE: 3, MEDIA_ERR_SRC_NOT_SUPPORTED: 4 });
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url);
      return url.includes('missing') ? new Response('', { status: 404 }) : new Response(`sound of ${url}`);
    });
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      const url = `blob:${n++}`;
      blobs.set(url, blob as Blob);
      return url;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('plays the first recorded track after a tap, then the one that is chosen', async () => {
    const player = createPlayer();
    await player.ready;
    expect(fetched).toEqual([]);
    player.setPlaying(true);
    player.unlock();
    await eventually('sound of /assets/one.mp3');
    player.nextTrack();
    await eventually('sound of /assets/two.mp3');
    player.nextTrack();
    expect(player.getCurrentTrack()?.id).toBe('one');
    expect(errors).toEqual([]);
  });

  it('the last choice wins when tracks load slowly', async () => {
    const player = createPlayer();
    await player.ready;
    const answers = new Map<string, (r: Response) => void>();
    vi.stubGlobal('fetch', (url: string) => new Promise<Response>((resolve) => answers.set(url, resolve)));
    player.setPlaying(true);
    player.selectTrack('two');
    answers.get('/assets/two.mp3')!(new Response('second'));
    await eventually('second');
    answers.get('/assets/one.mp3')!({ ok: true, blob: async () => new Blob(['first']) } as Response);
    await tasksDone();
    expect(await heard()).toBe('second');
  });

  it('is silent while the game is paused or in the background', async () => {
    const player = createPlayer();
    await player.ready;
    player.setPlaying(true);
    await eventually('sound of /assets/one.mp3');
    player.setPausedForOverlay(true);
    expect(await heard()).toBeNull();
    expect(player.isPlaybackDesired()).toBe(true);
    player.setPageHidden(true);
    player.setPausedForOverlay(false);
    expect(await heard()).toBeNull();
    player.setPageHidden(false);
    expect(await heard()).toBe('sound of /assets/one.mp3');
  });

  it('remembers files of the player, plays them first after a reload, and forgets them on "clear"', async () => {
    const first = createPlayer();
    await first.ready;
    expect(first.addLocalFiles([file('My Song.mp3'), file('Other.ogg')]).map((t) => t.title)).toEqual(['My Song', 'Other']);
    await eventually('My Song.mp3');
    await first.settled();
    expect(store.tracks.size).toBe(2);

    const second = createPlayer();
    await second.ready;
    expect(second.getCurrentTrack()).toMatchObject({ title: 'My Song', source: 'local' });
    second.setPlaying(true);
    second.unlock();
    await eventually('My Song.mp3');
    expect(fetched).toEqual([]);

    // Adding a known file again does not make a second copy.
    second.addLocalFiles([file('My Song.mp3')]);
    await second.settled();
    expect(store.tracks.size).toBe(2);

    second.clearLocalTracks();
    await eventually('sound of /assets/one.mp3');
    await second.settled();
    expect(store.tracks.size).toBe(0);
    expect(errors).toEqual([]);

    const third = createPlayer();
    await third.ready;
    expect(third.getCurrentTrack()?.id).toBe('one');
  });

  it('files of the player follow each other and do not run into the tracks of the game', async () => {
    const player = createPlayer();
    await player.ready;
    player.addLocalFiles([file('a.mp3'), file('b.mp3')]);
    await eventually('a.mp3');
    FakeAudio.made.at(-1)!.onended!();
    await eventually('b.mp3');
    FakeAudio.made.at(-1)!.onended!();
    await eventually('a.mp3');
  });

  it('"clear" wins over a file that is still being saved, and over files still being read', async () => {
    const earlier = createPlayer();
    earlier.addLocalFiles([file('old.mp3')]);
    await earlier.settled();
    expect(store.tracks.size).toBe(1);

    const player = createPlayer(); // Its list is still being read
    player.addLocalFiles([file('a.mp3')]);
    player.clearLocalTracks();
    await player.settled();
    expect(store.tracks.size).toBe(0);
    expect(player.getPlaylist().some((t) => t.source === 'local')).toBe(false);
  });

  it('a passing fault does not delete a file of the player; a broken file is deleted', async () => {
    const player = createPlayer();
    await player.ready;
    player.addLocalFiles([file('a.mp3'), file('b.mp3')]);
    await eventually('a.mp3');
    fail(2);
    await eventually('b.mp3');
    await player.settled();
    expect(store.tracks.size).toBe(2);
    fail(4);
    await eventually('a.mp3');
    await player.settled();
    expect([...store.tracks.values()].map((t) => t.info.title)).toEqual(['a']);
  });

  it('files that cannot be read are each tried once, then the game plays its own music', async () => {
    const first = createPlayer();
    await first.ready;
    first.addLocalFiles([file('a.mp3'), file('b.mp3'), file('c.mp3')]);
    await first.settled();

    const load = vi.spyOn(store, 'load').mockRejectedValue(new Error('storage closed'));
    const second = createPlayer();
    await second.ready;
    second.setPlaying(true);
    await eventually('sound of /assets/one.mp3');
    expect(load).toHaveBeenCalledTimes(3);
    expect(errors).toHaveLength(3);
    expect(store.tracks.size).toBe(3);
  });

  it('plays the stored copy once a file is saved, and saves again what could not be saved', async () => {
    const player = createPlayer();
    await player.ready;
    store.full = true;
    const [added] = player.addLocalFiles([file('a.mp3')]);
    await player.settled();
    store.full = false;
    player.addLocalFiles([file('a.mp3')]);
    await player.settled();
    expect([...store.tracks.keys()]).toEqual([added!.id]);

    const load = vi.spyOn(store, 'load');
    player.selectTrack('two');
    await eventually('sound of /assets/two.mp3');
    player.selectTrack(added!.id);
    await eventually('a.mp3');
    expect(load).toHaveBeenCalledWith(added!.id);
  });

  it('a file that is added again is played from the new copy', async () => {
    const player = createPlayer();
    await player.ready;
    store.full = true;
    player.addLocalFiles([file('a.mp3', 'copy 1'), file('b.mp3', 'copy 1')]);
    await player.settled();
    player.addLocalFiles([file('b.mp3', 'copy 2')]);
    await eventually('copy 2');
  });

  it('files of the player are back when the pack with the current track leaves', async () => {
    const player = createPlayer();
    await player.ready;
    player.addLocalFiles([file('a.mp3')]);
    player.setPackTracks([SONG]);
    player.selectTrack('x:song');
    player.setPackTracks([]);
    expect(player.getCurrentTrack()?.title).toBe('a');
  });

  it('the playlist is already right when a message about a broken file comes', async () => {
    const seen: string[][] = [];
    const player = createPlayer((p) => seen.push(p.getPlaylist().map((t) => t.title)));
    await player.ready;
    player.addLocalFiles([file('a.mp3')]);
    await eventually('a.mp3');
    fail(4);
    expect(seen).toEqual([['one', 'two']]);
  });

  it('leaves out a file that is too large for a phone', async () => {
    const player = createPlayer();
    await player.ready;
    const huge = file('album.wav');
    Object.defineProperty(huge, 'size', { value: 200e6 });
    expect(player.addLocalFiles([huge])).toEqual([]);
    expect(errors).toEqual(['"album.wav" is larger than 150 MB and was left out.']);
  });

  it('a place gets its own track; an unknown one gets the title track; files of the player come first everywhere', async () => {
    const player = createPlayer();
    await player.ready;
    player.playFor('two');
    expect(player.getCurrentTrack()?.id).toBe('two');
    player.playFor('sunny-tatami');
    expect(player.getCurrentTrack()?.id).toBe('one');
    player.playFor('two');
    player.playFor();
    expect(player.getCurrentTrack()?.id).toBe('one');

    const [own] = player.addLocalFiles([file('a.mp3')]);
    player.playFor('two');
    expect(player.getCurrentTrack()?.id).toBe(own!.id);
    // Without them the track of the place is back.
    player.clearLocalTracks();
    expect(player.getCurrentTrack()?.id).toBe('two');
    const [again] = player.addLocalFiles([file('a.mp3')]);
    // A choice by hand lasts until the next place.
    player.selectTrack('two');
    expect(player.getCurrentTrack()?.id).toBe('two');
    player.playFor('one');
    expect(player.getCurrentTrack()?.id).toBe(again!.id);
  });

  it('the play button of a lock screen does not start music that the game stopped', async () => {
    const player = createPlayer();
    await player.ready;
    player.setPlaying(true);
    await eventually('sound of /assets/one.mp3');
    player.setPageHidden(true);
    const el = FakeAudio.made.at(-1)!;
    void el.play();
    el.onplay!();
    expect(await heard()).toBeNull();
  });

  it('says so when a file cannot be kept, played or loaded', async () => {
    const player = createPlayer();
    await player.ready;
    store.full = true;
    player.addLocalFiles([file('a.mp3')]);
    await eventually('a.mp3');
    await player.settled();
    expect(errors).toEqual(['"a" plays now, but this browser could not keep it for your next visit.']);

    fail(4);
    expect(errors[1]).toBe('"a" cannot be played by this browser, so it was taken off your list.');
    await eventually('sound of /assets/one.mp3');

    vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));
    player.selectTrack('two');
    await vi.waitFor(() => expect(errors).toHaveLength(3));
    expect(errors[2]).toBe('The music "two" could not be loaded. The game goes on without it.');
    // A tap does not ask the server again; choosing a track does.
    player.unlock();
    await tasksDone();
    expect(errors).toHaveLength(3);
  });

  it('keeps the tempo of a note track while a key is held', async () => {
    vi.useFakeTimers();
    try {
      let now = 0;
      const starts: number[] = [];
      const param = { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} };
      const ctx = {
        state: 'running',
        get currentTime() {
          return now;
        },
        createGain: () => ({ gain: param, connect() {} }),
        createOscillator: () => ({ type: '', frequency: param, connect() {}, start: (t: number) => starts.push(t), stop() {} }),
      } as unknown as AudioContext;
      vi.stubGlobal('window', globalThis);
      const sound = new SoundEngine();
      vi.spyOn(sound, 'unlock').mockReturnValue(ctx);
      vi.spyOn(sound, 'getAudioContext').mockReturnValue(ctx);
      vi.spyOn(sound, 'getMusicGainNode').mockReturnValue(node as unknown as GainNode);
      vi.stubGlobal('Audio', undefined);
      const player = new MusicPlayer(sound, { store: null });
      player.setPackTracks([{ ...SONG, lead: [60], bass: [0], chords: [[]] }]);
      player.setPlaying(true);
      for (let i = 0; i < 100; i++) {
        now += 0.03;
        vi.advanceTimersByTime(30);
        player.unlock();
      }
      // 100 beats per minute in halves: a note each 0.3 s for 3 s.
      expect(starts.length).toBeGreaterThanOrEqual(10);
      expect(starts.length).toBeLessThanOrEqual(12);
      player.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('plays note tracks of packs without the audio element', async () => {
    const player = createPlayer();
    await player.ready;
    player.setPlaying(true);
    await eventually('sound of /assets/one.mp3');
    player.setPackTracks([SONG]);
    player.selectTrack('x:song');
    expect(player.getCurrentTrack()?.source).toBe('pack');
    expect(await heard()).toBeNull();
    player.setPackTracks([]);
    expect(player.getCurrentTrack()?.id).toBe('one');
    expect(await heard()).toBe('sound of /assets/one.mp3');
  });
});
