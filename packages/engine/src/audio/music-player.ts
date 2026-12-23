import type { KatamariMusicDef } from '@jeffscottward/katamari-schema';
import type { SoundEngine } from './sound-engine.js';

export interface MusicTrackInfo {
  id: string;
  title: string;
  artist: string;
  source: 'procedural' | 'pack' | 'local';
  bpm?: number;
  license: string;
}

interface ProceduralTrackPattern {
  info: MusicTrackInfo;
  bpm: number;
  stepDiv: number; // steps per beat (2 = eighth, 4 = sixteenth)
  leadWave: OscillatorType;
  bassWave: OscillatorType;
  /** MIDI notes (0 = rest) */
  lead: readonly number[];
  bass: readonly number[];
  chords: readonly (readonly number[])[];
}

interface LocalTrackEntry {
  info: MusicTrackInfo;
  blobUrl: string;
}

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * 4 100% original CC0-1.0 procedural Shibuya/lounge/arcade synth loops.
 * No copyrighted melodies or external audio files are used.
 */
const PROCEDURAL_TRACKS: readonly ProceduralTrackPattern[] = [
  {
    info: {
      id: 'sunny-tatami',
      title: 'Sunny Tatami Bounce',
      artist: 'Katamari Web Synth (Original)',
      source: 'procedural',
      bpm: 124,
      license: 'CC0-1.0',
    },
    bpm: 124,
    stepDiv: 2,
    leadWave: 'triangle',
    bassWave: 'sine',
    lead: [72, 0, 76, 79, 81, 0, 79, 76, 74, 0, 77, 81, 79, 0, 76, 72],
    bass: [48, 0, 55, 0, 53, 0, 55, 0, 50, 0, 55, 0, 48, 52, 55, 0],
    chords: [
      [60, 64, 67],
      [65, 69, 72],
      [62, 65, 69],
      [67, 71, 74],
    ],
  },
  {
    info: {
      id: 'clover-waltz',
      title: 'Clover Courtyard Waltz',
      artist: 'Katamari Web Synth (Original)',
      source: 'procedural',
      bpm: 112,
      license: 'CC0-1.0',
    },
    bpm: 112,
    stepDiv: 2,
    leadWave: 'sine',
    bassWave: 'triangle',
    lead: [74, 78, 81, 0, 79, 78, 76, 79, 83, 0, 81, 76],
    bass: [50, 0, 57, 57, 0, 57, 45, 0, 52, 52, 0, 55],
    chords: [
      [62, 66, 69],
      [67, 71, 74],
      [57, 61, 64],
    ],
  },
  {
    info: {
      id: 'neon-lantern',
      title: 'Neon Lantern Funk',
      artist: 'Katamari Web Synth (Original)',
      source: 'procedural',
      bpm: 128,
      license: 'CC0-1.0',
    },
    bpm: 128,
    stepDiv: 2,
    leadWave: 'square',
    bassWave: 'sawtooth',
    lead: [69, 0, 72, 76, 0, 79, 76, 72, 74, 0, 76, 79, 81, 0, 79, 76],
    bass: [45, 45, 0, 48, 50, 0, 52, 0, 43, 43, 0, 47, 48, 0, 52, 55],
    chords: [
      [57, 60, 64],
      [62, 65, 69],
      [55, 59, 62],
      [60, 64, 67],
    ],
  },
  {
    info: {
      id: 'constellation-parade',
      title: 'Constellation Parade',
      artist: 'Katamari Web Synth (Original)',
      source: 'procedural',
      bpm: 134,
      license: 'CC0-1.0',
    },
    bpm: 134,
    stepDiv: 2,
    leadWave: 'triangle',
    bassWave: 'triangle',
    lead: [76, 79, 84, 0, 83, 79, 81, 0, 77, 81, 86, 0, 84, 79, 76, 0],
    bass: [48, 0, 52, 55, 57, 0, 52, 0, 53, 0, 57, 60, 55, 0, 59, 55],
    chords: [
      [60, 64, 67],
      [57, 60, 64],
      [65, 69, 72],
      [67, 71, 74],
    ],
  },
];

/**
 * Dual-mode music player sharing SoundEngine's single AudioContext:
 * 1) Plays 4 original CC0 procedural Web Audio loops via lookahead scheduling.
 * 2) Plays user-selected local audio files strictly in-browser via URL.createObjectURL
 *    (files never leave the device and are never uploaded or persisted).
 */
export class MusicPlayer {
  private readonly sound: SoundEngine;
  private readonly localTracks: LocalTrackEntry[] = [];
  private packTracks: ProceduralTrackPattern[] = [];
  private currentTrackId: string = PROCEDURAL_TRACKS[0]!.info.id;
  private playing = false;
  private pausedForOverlay = false;

  // Procedural lookahead sequencer state
  private schedulerTimer: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;

  // Local HTMLAudioElement playback (mutually exclusive with synth)
  private audioEl: HTMLAudioElement | null = null;
  private onErrorCb?: (message: string) => void;
  private onTrackChangeCb?: (track: MusicTrackInfo) => void;

  constructor(
    sound: SoundEngine,
    opts?: {
      onError?: (message: string) => void;
      onTrackChange?: (track: MusicTrackInfo) => void;
    },
  ) {
    this.sound = sound;
    this.onErrorCb = opts?.onError;
    this.onTrackChangeCb = opts?.onTrackChange;
  }

  getPlaylist(): MusicTrackInfo[] {
    return [
      ...this.synthTracks().map((t) => ({ ...t.info })),
      ...this.localTracks.map((l) => ({ ...l.info })),
    ];
  }

  getCurrentTrack(): MusicTrackInfo {
    const local = this.localTracks.find((t) => t.info.id === this.currentTrackId);
    if (local) return { ...local.info };
    return { ...this.currentPattern().info };
  }

  private synthTracks(): readonly ProceduralTrackPattern[] {
    return [...PROCEDURAL_TRACKS, ...this.packTracks];
  }

  private currentPattern(): ProceduralTrackPattern {
    return this.synthTracks().find((t) => t.info.id === this.currentTrackId) ?? PROCEDURAL_TRACKS[0]!;
  }

  /** Replaces the tracks that come from content packs. A track that is gone stops; the first built-in one follows. */
  setPackTracks(tracks: readonly KatamariMusicDef[]): void {
    this.packTracks = tracks.map((t) => ({
      info: { id: t.id, title: t.title, artist: t.artist, source: 'pack', bpm: t.bpm, license: t.license },
      bpm: t.bpm,
      stepDiv: t.stepDiv,
      leadWave: t.leadWave,
      bassWave: t.bassWave,
      lead: t.lead,
      bass: t.bass,
      chords: t.chords,
    }));
    if (!this.getPlaylist().some((t) => t.id === this.currentTrackId)) {
      this.selectTrack(PROCEDURAL_TRACKS[0]!.info.id);
    }
  }

  isPlaying(): boolean {
    return this.playing && !this.pausedForOverlay;
  }

  /** True when playback is desired (independent of pause overlay suppression). */
  isPlaybackDesired(): boolean {
    return this.playing;
  }

  addLocalFiles(files: FileList | readonly File[]): MusicTrackInfo[] {
    const added: MusicTrackInfo[] = [];
    const list = Array.from(files);
    for (const file of list) {
      if (!file) continue;
      const blobUrl = URL.createObjectURL(file);
      const id = `local:${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const cleanName = file.name.replace(/\.[^.]+$/, '') || file.name;
      const info: MusicTrackInfo = {
        id,
        title: cleanName,
        artist: 'Local File (On Device)',
        source: 'local',
        license: 'User Local File',
      };
      this.localTracks.push({ info, blobUrl });
      added.push({ ...info });
    }
    if (added.length > 0 && added[0]) {
      this.selectTrack(added[0].id, true);
    }
    return added;
  }

  removeLocalTrack(trackId: string): void {
    const idx = this.localTracks.findIndex((t) => t.info.id === trackId);
    if (idx < 0) return;
    const [removed] = this.localTracks.splice(idx, 1);
    if (this.currentTrackId === trackId) {
      this.stopLocalAudioElement();
      this.currentTrackId = PROCEDURAL_TRACKS[0]!.info.id;
      this.onTrackChangeCb?.(this.getCurrentTrack());
      if (this.playing && !this.pausedForOverlay) {
        this.startCurrentSource();
      }
    }
    if (removed) {
      URL.revokeObjectURL(removed.blobUrl);
    }
  }

  clearLocalTracks(): void {
    this.stopLocalAudioElement();
    for (const entry of this.localTracks) {
      URL.revokeObjectURL(entry.blobUrl);
    }
    this.localTracks.length = 0;
    if (this.currentTrackId.startsWith('local:')) {
      this.currentTrackId = PROCEDURAL_TRACKS[0]!.info.id;
      this.onTrackChangeCb?.(this.getCurrentTrack());
      if (this.playing && !this.pausedForOverlay) {
        this.startCurrentSource();
      }
    }
  }

  selectTrack(trackId: string, autoPlay = false): void {
    const exists =
      this.synthTracks().some((t) => t.info.id === trackId) ||
      this.localTracks.some((t) => t.info.id === trackId);
    if (!exists) return;
    this.currentTrackId = trackId;
    this.stepIndex = 0;
    this.onTrackChangeCb?.(this.getCurrentTrack());
    if (autoPlay) {
      this.playing = true;
    }
    if (this.playing && !this.pausedForOverlay) {
      this.startCurrentSource();
    }
  }

  nextTrack(): MusicTrackInfo {
    const list = this.getPlaylist();
    const idx = list.findIndex((t) => t.id === this.currentTrackId);
    const next = list[(idx + 1) % list.length] ?? list[0]!;
    this.selectTrack(next.id, this.playing);
    return next;
  }

  prevTrack(): MusicTrackInfo {
    const list = this.getPlaylist();
    const idx = list.findIndex((t) => t.id === this.currentTrackId);
    const prev = list[(idx - 1 + list.length) % list.length] ?? list[0]!;
    this.selectTrack(prev.id, this.playing);
    return prev;
  }

  setPlaying(play: boolean): void {
    this.playing = play;
    if (!play) {
      this.stopProcedural();
      this.pauseLocalAudioElement();
    } else if (!this.pausedForOverlay) {
      this.startCurrentSource();
    }
  }

  setPausedForOverlay(paused: boolean): void {
    this.pausedForOverlay = paused;
    if (paused) {
      this.stopProcedural();
      this.pauseLocalAudioElement();
    } else if (this.playing) {
      this.startCurrentSource();
    }
  }

  syncMixerVolume(): void {
    if (!this.audioEl) return;
    const settings = this.sound.getSettings();
    this.audioEl.muted = settings.muted;
    this.audioEl.volume = settings.musicVolume;
  }

  private startCurrentSource(): void {
    const local = this.localTracks.find((t) => t.info.id === this.currentTrackId);
    if (local) {
      this.stopProcedural();
      this.playLocalTrack(local);
    } else {
      this.pauseLocalAudioElement();
      this.startProcedural();
    }
  }

  private playLocalTrack(entry: LocalTrackEntry): void {
    if (typeof Audio === 'undefined') return;
    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.loop = false;
      this.audioEl.onended = () => {
        if (this.playing && !this.pausedForOverlay) {
          this.nextTrack();
        }
      };
      this.audioEl.onerror = () => {
        if (!this.audioEl?.getAttribute('src')) return;
        const activeTitle = this.getCurrentTrack().title;
        this.onErrorCb?.(`Could not play local audio "${activeTitle}"; falling back to synth.`);
        this.selectTrack(PROCEDURAL_TRACKS[0]!.info.id, this.playing);
      };
    }
    this.syncMixerVolume();
    if (this.audioEl.src !== entry.blobUrl) {
      this.audioEl.src = entry.blobUrl;
    }
    void this.audioEl.play().catch(() => {
      // Autoplay blocked until next user gesture; stay ready without crashing
    });
  }

  private pauseLocalAudioElement(): void {
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
    }
  }

  private stopLocalAudioElement(): void {
    if (!this.audioEl) return;
    this.audioEl.pause();
    this.audioEl.removeAttribute('src');
    this.audioEl.load();
  }

  private startProcedural(): void {
    if (typeof window === 'undefined') return;
    const ctx = this.sound.unlock();
    if (!ctx) return;
    this.nextStepTime = ctx.currentTime + 0.06;
    if (this.schedulerTimer !== null) return;
    this.schedulerTimer = window.setInterval(() => {
      this.scheduleLookahead();
    }, 60);
  }

  private stopProcedural(): void {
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

    const pattern = this.currentPattern();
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
    pattern: ProceduralTrackPattern,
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
    this.stopProcedural();
    if (this.audioEl) {
      this.audioEl.onended = null;
      this.audioEl.onerror = null;
    }
    this.stopLocalAudioElement();
    for (const entry of this.localTracks) {
      URL.revokeObjectURL(entry.blobUrl);
    }
    this.localTracks.length = 0;
    this.audioEl = null;
  }
}
