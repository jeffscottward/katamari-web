import type { KatamariMusicDef } from '@jeffscottward/katamari-schema';
import { indexedDbTracks, type LocalTrackStore, type StoredTrack } from './local-tracks.js';
import type { SoundEngine } from './sound-engine.js';

export interface MusicTrackInfo {
  id: string;
  title: string;
  artist: string;
  source: 'recorded' | 'pack' | 'local';
  bpm?: number;
  license: string;
}

/** A track of the game itself: an audio file, and what its licence asks us to name. */
export interface RecordedTrack {
  id: string;
  title: string;
  artist: string;
  url: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
}

/** A track of a content pack: note data for the built-in synth. */
interface NoteTrack extends Pick<KatamariMusicDef, 'bpm' | 'stepDiv' | 'leadWave' | 'bassWave' | 'lead' | 'bass' | 'chords'> {
  info: MusicTrackInfo;
}

interface LocalTrack extends StoredTrack {
  /** Only until it is saved. After that it is read from the store when it is played: the original may be on a stick that is gone. */
  file?: Blob;
}

export interface MusicPlayerOptions {
  recorded?: readonly RecordedTrack[];
  /** Where the player's own files are kept. `null` keeps them only until the page closes. */
  store?: LocalTrackStore | null;
  onError?: (message: string) => void;
}

/** Decoding needs the whole file in memory, next to a 3D game, and phones close pages that take too much. */
const MAX_FILE_BYTES = 150e6;

/** Files are mastered louder than the synth, and the mixer amplifies everything for phone speakers. */
const FILE_GAIN = 0.45;

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** A moment of silence. iOS lets an element play later on its own only after it has played during a tap. */
function silentWav(): Blob {
  const wav = new DataView(new ArrayBuffer(844));
  const text = (at: number, value: string) => [...value].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  wav.setUint32(4, 836, true);
  text(8, 'WAVEfmt ');
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true); // PCM
  wav.setUint16(22, 1, true); // one channel
  wav.setUint32(24, 8000, true);
  wav.setUint32(28, 16000, true);
  wav.setUint16(32, 2, true);
  wav.setUint16(34, 16, true);
  text(36, 'data');
  wav.setUint32(40, 800, true);
  return new Blob([wav.buffer], { type: 'audio/wav' });
}

/**
 * Plays one track at a time: a recorded track of the game, a note track of a pack, or a file of the player.
 * Files go through the mixer of the SoundEngine, so volume and mute work on iOS too, where `audio.volume` does nothing.
 * They are always played from memory: the web host does not answer range requests, and Safari needs those to play a URL.
 */
export class MusicPlayer {
  private readonly sound: SoundEngine;
  private readonly recorded: readonly RecordedTrack[];
  private readonly store: LocalTrackStore | null;
  private readonly onError?: (message: string) => void;
  private packTracks: NoteTrack[] = [];
  private localTracks: LocalTrack[] = [];
  private currentTrackId = '';
  /** The track of the place where the player is, also while something else plays. */
  private placeTrackId = '';
  private playing = false;
  private pausedForOverlay = false;
  private pageHidden = false;

  // Note tracks
  private schedulerTimer: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;

  // Recorded and local tracks
  private audioEl: HTMLAudioElement | null = null;
  private objectUrl = '';
  /** The track whose sound is in the audio element. */
  private loadedTrackId = '';
  private loadingTrackId = '';
  /** Tracks that failed since the last one that played, so that they are not tried in a circle. */
  private readonly failedTrackIds = new Set<string>();

  private cleared = false;

  /** Resolves when the files the player added before are in the playlist. */
  readonly ready: Promise<void>;
  /** Store changes run one after the other, so that a file still being saved cannot come back after "clear". */
  private storeQueue: Promise<void>;

  constructor(sound: SoundEngine, options: MusicPlayerOptions = {}) {
    this.sound = sound;
    this.recorded = options.recorded ?? [];
    this.store = options.store !== undefined ? options.store : typeof indexedDB === 'undefined' ? null : indexedDbTracks;
    this.onError = options.onError;
    this.currentTrackId = this.recorded[0]?.id ?? '';
    this.ready = this.restoreLocalTracks();
    this.storeQueue = this.ready;
  }

  /** The player's own files play by default whenever there are some. */
  private async restoreLocalTracks(): Promise<void> {
    if (!this.store) return;
    try {
      const stored = await this.store.list();
      if (this.cleared) return;
      this.localTracks = [...stored, ...this.localTracks];
    } catch {
      return; // A private window, or storage is off: the player can still add files for this visit.
    }
    if (this.localTracks[0] && this.getCurrentTrack()?.source !== 'local') this.selectTrack(this.localTracks[0].id);
  }

  getPlaylist(): MusicTrackInfo[] {
    return [
      ...this.recorded.map(({ id, title, artist, license }): MusicTrackInfo => ({ id, title, artist, license, source: 'recorded' })),
      ...this.packTracks.map((t) => ({ ...t.info })),
      ...this.localTracks.map(({ id, title }): MusicTrackInfo => ({
        id,
        title,
        artist: 'Your file, on this device',
        source: 'local',
        license: 'Your own file',
      })),
    ];
  }

  getRecordedTracks(): readonly RecordedTrack[] {
    return this.recorded;
  }

  /** `null` only when the game has no music at all. */
  getCurrentTrack(): MusicTrackInfo | null {
    const list = this.getPlaylist();
    return list.find((t) => t.id === this.currentTrackId) ?? list[0] ?? null;
  }

  /** Replaces the tracks that come from content packs. When the current one is gone, the music of the place follows. */
  setPackTracks(tracks: readonly KatamariMusicDef[]): void {
    this.packTracks = tracks.map((t) => ({
      ...t,
      info: { id: t.id, title: t.title, artist: t.artist, source: 'pack', bpm: t.bpm, license: t.license },
    }));
    if (!this.getPlaylist().some((t) => t.id === this.currentTrackId)) this.playFor(this.placeTrackId);
  }

  isPlaying(): boolean {
    return this.playing && !this.pausedForOverlay;
  }

  /** True when playback is desired (independent of pause overlay suppression). */
  isPlaybackDesired(): boolean {
    return this.playing;
  }

  /** Adds files of the player, plays the first one, and keeps them on this device for the next visit. */
  addLocalFiles(files: FileList | readonly File[]): MusicTrackInfo[] {
    const all = Array.from(files);
    for (const file of all) {
      if (file.size > MAX_FILE_BYTES) this.onError?.(`"${file.name}" is larger than ${MAX_FILE_BYTES / 1e6} MB and was left out.`);
    }
    const added = all.filter((file) => file.size <= MAX_FILE_BYTES).map((file, i): LocalTrack => {
      const title = file.name.replace(/\.[^.]+$/, '') || file.name;
      const known = this.localTracks.find((t) => t.title === title && t.bytes === file.size);
      if (known) {
        if (known.file) {
          // It could not be saved yet, and the first copy may be on a stick that is gone.
          known.file = file;
          this.saveLocalTrack(known, file);
        }
        return known;
      }
      const now = Date.now();
      const track: LocalTrack = {
        id: `local:${now}_${i}_${Math.random().toString(36).slice(2, 7)}`,
        title,
        type: file.type,
        bytes: file.size,
        addedAt: now + i / 1000,
        file,
      };
      this.localTracks.push(track);
      this.saveLocalTrack(track, file);
      return track;
    });
    if (added[0]) this.selectTrack(added[0].id, true);
    const ids = new Set(added.map((t) => t.id));
    return this.getPlaylist().filter((t) => ids.has(t.id));
  }

  private saveLocalTrack(track: LocalTrack, file: File): void {
    const { id, title, type, bytes, addedAt } = track;
    this.changeStore(
      async (store) => {
        await store.save({ id, title, type, bytes, addedAt }, file);
        track.file = undefined;
      },
      `"${title}" plays now, but this browser could not keep it for your next visit.`,
    );
  }

  private changeStore(change: (store: LocalTrackStore) => Promise<void>, failure: string): void {
    const { store } = this;
    this.storeQueue = this.storeQueue.then(async () => {
      try {
        if (!store) throw new Error('no storage');
        await change(store);
      } catch {
        this.onError?.(failure);
      }
    });
  }

  /** Forgets every file of the player, here and in the storage of the browser. */
  clearLocalTracks(): void {
    const wasLocal = this.getCurrentTrack()?.source === 'local';
    this.localTracks = [];
    this.cleared = true;
    if (this.store) this.changeStore((store) => store.clear(), 'Your music files could not be removed from this browser. Try again.');
    if (wasLocal) {
      this.unloadFile();
      this.selectTrack(this.gameTrackId());
    }
  }

  /** Resolves when all changes to the stored files are written. */
  async settled(): Promise<void> {
    await this.storeQueue;
  }

  selectTrack(trackId: string, autoPlay = false): void {
    if (!this.getPlaylist().some((t) => t.id === trackId)) return;
    if (trackId !== this.currentTrackId) this.stepIndex = 0;
    this.currentTrackId = trackId;
    this.failedTrackIds.clear();
    if (autoPlay) this.playing = true;
    this.apply();
  }

  /** The track of the place, or the title track when the place has none or names one that is gone. */
  private gameTrackId(): string {
    const list = this.getPlaylist();
    return (list.find((t) => t.id === this.placeTrackId) ?? list[0])?.id ?? '';
  }

  /**
   * The music for a place in the game. Files of the player come first everywhere. A track the player chose by hand lasts until
   * the next place. A place without a track, or with one that is gone, gets the title track.
   */
  playFor(trackId = ''): void {
    this.placeTrackId = trackId;
    if (this.getCurrentTrack()?.source !== 'local') this.selectTrack(this.localTracks[0]?.id ?? this.gameTrackId());
  }

  nextTrack(): void {
    this.step(1);
  }

  prevTrack(): void {
    this.step(-1);
  }

  private step(by: number, list = this.getPlaylist()): void {
    const index = list.findIndex((t) => t.id === this.currentTrackId);
    const target = list[(index + by + list.length) % list.length];
    if (target) this.selectTrack(target.id);
  }

  setPlaying(play: boolean): void {
    this.playing = play;
    this.apply();
  }

  setPausedForOverlay(paused: boolean): void {
    this.pausedForOverlay = paused;
    this.apply();
  }

  /** Music stops while the game is in the background: a locked phone would keep playing it. */
  setPageHidden(hidden: boolean): void {
    this.pageHidden = hidden;
    this.apply();
  }

  /** Call during a tap or a key press: browsers let a page start sound only then. */
  unlock(): void {
    const el = this.audioElement();
    if (el && !this.loadedTrackId) {
      if (!this.objectUrl) {
        this.objectUrl = URL.createObjectURL(silentWav());
        el.src = this.objectUrl;
      }
      void el.play().catch(() => {});
    }
    this.apply();
  }

  private isAudible(): boolean {
    return this.isPlaying() && !this.pageHidden;
  }

  /** Makes what is heard match the state: which track, and whether music may play now. */
  private apply(): void {
    const audible = this.isAudible();
    const track = this.getCurrentTrack();
    if (!track || track.source === 'pack') {
      this.audioEl?.pause();
      if (track && audible) this.startSequencer();
      else this.stopSequencer();
      return;
    }
    this.stopSequencer();
    if (!audible) {
      this.audioEl?.pause();
    } else if (this.loadedTrackId === track.id) {
      // The browser refuses before the first tap; the next one calls this again.
      if (this.audioEl?.paused) void this.audioEl.play().catch(() => {});
    } else if (this.loadingTrackId !== track.id && !this.failedTrackIds.has(track.id)) {
      void this.loadFile(track);
    }
  }

  private async loadFile(track: MusicTrackInfo): Promise<void> {
    this.loadingTrackId = track.id;
    let file: Blob | null = null;
    let lost = false;
    try {
      file = await this.readFile(track);
      lost = !file && track.source === 'local';
    } catch {
      // No connection, or the storage did not answer: reported below
    }
    if (this.loadingTrackId !== track.id) return; // Another track was chosen meanwhile
    this.loadingTrackId = '';
    if (this.currentTrackId !== track.id) return;
    const el = this.audioElement();
    if (!file || !el) {
      if (el) this.fileFailed(track, 'could not be loaded', lost);
      return;
    }
    this.unloadFile();
    this.objectUrl = URL.createObjectURL(file);
    this.loadedTrackId = track.id;
    el.src = this.objectUrl;
    this.apply();
  }

  private async readFile(track: MusicTrackInfo): Promise<Blob | null> {
    const recorded = this.recorded.find((t) => t.id === track.id);
    if (recorded) {
      const res = await fetch(recorded.url);
      return res.ok ? await res.blob() : null;
    }
    const local = this.localTracks.find((t) => t.id === track.id);
    return local?.file ?? (await this.store?.load(track.id)) ?? null;
  }

  /** `forget`: the file itself is broken, so it would fail on every visit. */
  private fileFailed(track: MusicTrackInfo, reason: string, forget: boolean): void {
    this.unloadFile();
    this.failedTrackIds.add(track.id);
    if (track.source === 'recorded') {
      this.onError?.(`The music "${track.title}" ${reason}. The game goes on without it.`);
      return;
    }
    if (forget) {
      this.localTracks = this.localTracks.filter((t) => t.id !== track.id);
      this.changeStore((store) => store.remove(track.id), `"${track.title}" could not be removed from this browser.`);
    }
    this.currentTrackId = this.localTracks.find((t) => !this.failedTrackIds.has(t.id))?.id ?? this.gameTrackId();
    this.apply();
    this.onError?.(`"${track.title}" ${reason}${forget ? ', so it was taken off your list' : ''}.`);
  }

  private audioElement(): HTMLAudioElement | null {
    if (this.audioEl || typeof Audio === 'undefined') return this.audioEl;
    const ctx = this.sound.unlock();
    const mixer = this.sound.getMusicGainNode();
    if (!ctx || !mixer) return null;
    const el = new Audio();
    el.onended = () => {
      const track = this.getCurrentTrack();
      if (!track || this.loadedTrackId !== track.id) return;
      const own = this.getPlaylist().filter((t) => t.source === 'local');
      // The files of the player follow each other; a track of the game repeats.
      if (track.source === 'local' && own.length > 1) this.step(1, own);
      else void el.play().catch(() => {});
    };
    el.onerror = () => {
      const track = this.getCurrentTrack();
      if (!track || this.loadedTrackId !== track.id) return;
      const broken = el.error?.code === MediaError.MEDIA_ERR_DECODE || el.error?.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED;
      this.fileFailed(track, broken ? 'cannot be played by this browser' : 'stopped', broken);
    };
    // The lock screen of a phone has its own play button.
    el.onplay = () => {
      if (this.loadedTrackId && (!this.isAudible() || this.getCurrentTrack()?.source === 'pack')) el.pause();
    };
    el.onplaying = () => {
      if (this.loadedTrackId) this.failedTrackIds.clear();
    };
    const trim = ctx.createGain();
    trim.gain.value = FILE_GAIN;
    ctx.createMediaElementSource(el).connect(trim).connect(mixer);
    this.audioEl = el;
    return el;
  }

  private unloadFile(): void {
    this.loadedTrackId = '';
    if (!this.audioEl || !this.objectUrl) return;
    this.audioEl.pause();
    this.audioEl.removeAttribute('src');
    URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = '';
  }

  private startSequencer(): void {
    if (typeof window === 'undefined') return;
    const ctx = this.sound.unlock();
    if (!ctx) return;
    if (this.schedulerTimer !== null) return;
    this.nextStepTime = ctx.currentTime + 0.06;
    this.schedulerTimer = window.setInterval(() => {
      this.scheduleLookahead();
    }, 60);
  }

  private stopSequencer(): void {
    if (this.schedulerTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private scheduleLookahead(): void {
    const ctx = this.sound.getAudioContext();
    const musicGain = this.sound.getMusicGainNode();
    if (!ctx || !musicGain || ctx.state !== 'running') return;
    const settings = this.sound.getSettings();
    if (settings.muted || settings.musicVolume <= 0.001) return;

    const pattern = this.packTracks.find((t) => t.info.id === this.currentTrackId);
    if (!pattern) return;
    const stepDur = 60 / pattern.bpm / pattern.stepDiv;

    // Clamp catch-up drift after backgrounded tabs so oscillators never burst
    if (this.nextStepTime < ctx.currentTime - 0.25) {
      this.nextStepTime = ctx.currentTime + 0.05;
    }

    const lookaheadUntil = ctx.currentTime + 0.18;
    while (this.nextStepTime < lookaheadUntil) {
      this.scheduleStep(ctx, musicGain, pattern, this.stepIndex, this.nextStepTime, stepDur);
      this.stepIndex = (this.stepIndex + 1) % pattern.lead.length;
      this.nextStepTime += stepDur;
    }
  }

  private scheduleStep(
    ctx: AudioContext,
    dest: GainNode,
    pattern: NoteTrack,
    idx: number,
    time: number,
    stepDur: number,
  ): void {
    const leadNote = pattern.lead[idx] ?? 0;
    if (leadNote > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = pattern.leadWave;
      osc.frequency.setValueAtTime(midiToHz(leadNote), time);
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(0.085, time + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, time + stepDur * 0.9);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(time);
      osc.stop(time + stepDur * 0.94);
    }

    const bassNote = pattern.bass[idx % pattern.bass.length] ?? 0;
    if (bassNote > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = pattern.bassWave;
      osc.frequency.setValueAtTime(midiToHz(bassNote), time);
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(0.11, time + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, time + stepDur * 1.15);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(time);
      osc.stop(time + stepDur * 1.2);
    }

    // Soft chord pad on bar/half-bar accents
    if (idx % 4 === 0) {
      const chordIdx = Math.floor(idx / 4) % pattern.chords.length;
      const chord = pattern.chords[chordIdx] ?? [];
      for (const note of chord) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(midiToHz(note), time);
        gain.gain.setValueAtTime(0.001, time);
        gain.gain.linearRampToValueAtTime(0.032, time + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, time + stepDur * 3.4);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(time);
        osc.stop(time + stepDur * 3.5);
      }
    }
  }

  dispose(): void {
    this.playing = false;
    this.loadingTrackId = '';
    this.stopSequencer();
    this.unloadFile();
    this.audioEl = null;
  }
}
