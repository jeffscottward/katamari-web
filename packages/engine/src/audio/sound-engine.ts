import type { PowerUpKind, SfxCategory } from '@jeffscottward/katamari-schema';
import type { SimulationEvent } from '../sim/simulation.js';

export type UiSfxKind = 'click' | 'confirm' | 'pause' | 'back';

export interface AudioSettings {
  muted: boolean;
  sfxVolume: number;
  musicVolume: number;
}

const AUDIO_STORAGE_KEY = 'katamari:audio:v1';
const MAX_AUDIO_LOG = 128;
const MASTER_GAIN = 2.2;

/**
 * 100% original Web Audio API procedural sound synthesizer & mixer hub.
 * Owns the single shared AudioContext (masterGain -> sfxGain + musicGain)
 * used by both SFX and MusicPlayer, and logs every triggered sound event
 * before mute/context checks so headless tests stay deterministic.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private meter: AnalyserNode | null = null;

  private muted = false;
  private sfxVolume = 0.85;
  private musicVolume = 0.55;
  private comboStep = 0;
  private lastPickupTime = 0;
  private lastChargeTickSec = 0;
  private readonly audioLog: string[] = [];

  constructor() {
    this.loadPersistedSettings();
  }

  private loadPersistedSettings(): void {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(AUDIO_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<AudioSettings>;
      if (typeof parsed.muted === 'boolean') this.muted = parsed.muted;
      if (typeof parsed.sfxVolume === 'number' && Number.isFinite(parsed.sfxVolume)) {
        this.sfxVolume = Math.max(0, Math.min(1, parsed.sfxVolume));
      }
      if (typeof parsed.musicVolume === 'number' && Number.isFinite(parsed.musicVolume)) {
        this.musicVolume = Math.max(0, Math.min(1, parsed.musicVolume));
      }
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }

  private persistSettings(): void {
    if (typeof window === 'undefined') return;
    try {
      const payload: AudioSettings = {
        muted: this.muted,
        sfxVolume: this.sfxVolume,
        musicVolume: this.musicVolume,
      };
      window.localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota/privacy errors
    }
  }

  private syncGains(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.musicGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : MASTER_GAIN, now, 0.015);
    this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.015);
    this.musicGain.gain.setTargetAtTime(this.musicVolume, now, 0.015);
  }

  private recordEvent(key: string): void {
    this.audioLog.push(key);
    if (this.audioLog.length > MAX_AUDIO_LOG) {
      this.audioLog.shift();
    }
  }

  getAudioLog(): readonly string[] {
    return this.audioLog;
  }

  clearAudioLog(): void {
    this.audioLog.length = 0;
  }

  resetMissionState(): void {
    this.comboStep = 0;
    this.lastPickupTime = 0;
    this.lastChargeTickSec = 0;
  }

  unlock(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const winRecord = window as unknown as Record<string, unknown>;
    const AudioCtx =
      typeof window.AudioContext === 'function'
        ? window.AudioContext
        : typeof winRecord.webkitAudioContext === 'function'
          ? (winRecord.webkitAudioContext as typeof AudioContext)
          : undefined;
    if (!AudioCtx) return null;

    // iOS plays Web Audio in the "ambient" session, which the silent switch mutes. Ask for "playback".
    // TypeScript's DOM types do not have audioSession yet.
    const nav: Navigator & { audioSession?: { type: string } } = navigator;
    const session = nav.audioSession;
    if (session && session.type !== 'playback') {
      try {
        session.type = 'playback';
      } catch {
        // Older browsers without a writable session keep their default
      }
    }

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();
        this.sfxGain.connect(this.masterGain);
        this.musicGain.connect(this.masterGain);
        // Phone speakers need a loud mix; the compressor keeps stacked effects from clipping.
        const limiter = this.ctx.createDynamicsCompressor();
        this.meter = this.ctx.createAnalyser();
        this.meter.fftSize = 2048;
        this.masterGain.connect(limiter);
        limiter.connect(this.meter);
        this.meter.connect(this.ctx.destination);
        this.syncGains();
      } catch {
        this.ctx = null;
      }
    }
    // iOS also reports "interrupted" (after a call or an app switch), which needs a resume too.
    if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  getAudioContext(): AudioContext | null {
    return this.ctx;
  }

  /** Loudest sample now going to the speakers, 0 to 1. */
  getOutputPeak(): number {
    if (!this.meter) return 0;
    const samples = new Float32Array(this.meter.fftSize);
    this.meter.getFloatTimeDomainData(samples);
    return samples.reduce((peak, v) => Math.max(peak, Math.abs(v)), 0);
  }

  getMusicGainNode(): GainNode | null {
    return this.musicGain;
  }

  getSettings(): AudioSettings {
    return {
      muted: this.muted,
      sfxVolume: this.sfxVolume,
      musicVolume: this.musicVolume,
    };
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncGains();
    this.persistSettings();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    this.syncGains();
    this.persistSettings();
  }

  setMusicVolume(vol: number): void {
    this.musicVolume = Math.max(0, Math.min(1, vol));
    this.syncGains();
    this.persistSettings();
  }

  private canSynthesize(): boolean {
    return !this.muted && this.sfxVolume > 0.001 && this.ctx !== null && this.sfxGain !== null && this.ctx.state === 'running';
  }

  playUi(kind: UiSfxKind): void {
    this.recordEvent(`ui:${kind}`);
    if (!this.canSynthesize() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = kind === 'pause' ? 'triangle' : 'sine';

    if (kind === 'click') {
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + 0.045);
    } else if (kind === 'confirm') {
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(783.99, now + 0.055);
    } else if (kind === 'back') {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.08);
    } else {
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(659.25, now + 0.06);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playDashChargeTick(charge: number, elapsedSec: number): void {
    if (charge <= 0.15 || elapsedSec - this.lastChargeTickSec < 0.14) return;
    this.lastChargeTickSec = elapsedSec;
    this.recordEvent('dashCharge');
    if (!this.canSynthesize() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    const baseFreq = 190 + charge * 320;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.18, now + 0.07);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playEvents(events: readonly SimulationEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'pickup': {
          const cat = (ev.sfxCategory ?? 'plastic') as SfxCategory;
          this.recordEvent(`pickup:${cat}`);
          if (this.canSynthesize()) this.playPickup(ev.sizeCm ?? 5, cat);
          break;
        }
        case 'bump':
          this.recordEvent('bump');
          if (this.canSynthesize()) this.playBump(ev.intensity ?? 0.5);
          break;
        case 'bounce':
          this.recordEvent('bounce');
          if (this.canSynthesize()) this.playSpring(150, 90, 0.12, 0.1 + 0.16 * (ev.intensity ?? 0.5));
          break;
        case 'splash':
          this.recordEvent('splash');
          if (this.canSynthesize()) this.playSpring(620, 140, 0.22, 0.16);
          break;
        case 'launch':
          this.recordEvent('launch');
          if (this.canSynthesize()) this.playSpring(180, 720, 0.34, 0.2);
          break;
        case 'knockoff':
          this.recordEvent('knockoff');
          if (this.canSynthesize()) this.playKnockOff(ev.count ?? 1);
          break;
        case 'dash':
          this.recordEvent('dash');
          if (this.canSynthesize()) this.playDash(ev.intensity ?? 0.8);
          break;
        case 'flip':
          this.recordEvent('flip');
          if (this.canSynthesize()) this.playFlip();
          break;
        case 'powerUpStart':
          this.recordEvent(`powerup:${ev.powerUpKind ?? 'magnet'}`);
          if (this.canSynthesize()) this.playPowerUp(ev.powerUpKind ?? 'magnet');
          break;
        case 'easterEgg':
          this.recordEvent('easter-egg');
          if (this.canSynthesize()) this.playEasterEggFanfare();
          break;
        case 'milestone':
          this.recordEvent(`milestone:${ev.milestoneCm ?? 20}`);
          if (this.canSynthesize()) this.playMilestoneChord();
          break;
        case 'timerWarning':
          this.recordEvent(`timerWarning:${ev.secondsLeft ?? 1}`);
          if (this.canSynthesize()) this.playTimerWarning(ev.secondsLeft ?? 5);
          break;
        case 'goalReached':
          this.recordEvent('goalReached');
          if (this.canSynthesize()) this.playGoalFanfare();
          break;
        case 'missionComplete':
          this.recordEvent(ev.success ? 'missionComplete:win' : 'missionComplete:retry');
          if (this.canSynthesize()) this.playMissionComplete(Boolean(ev.success));
          break;
        default:
          break;
      }
    }
  }

  /** One gliding tone: falling for a landing, rising for a launch. */
  private playSpring(fromHz: number, toHz: number, lengthSec: number, volume: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(fromHz, now);
    osc.frequency.exponentialRampToValueAtTime(toHz, now + lengthSec);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + lengthSec);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + lengthSec + 0.02);
  }

  private playPickup(sizeCm: number, category: SfxCategory): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastPickupTime < 1.1) {
      this.comboStep = (this.comboStep + 1) % 8;
    } else {
      this.comboStep = 0;
    }
    this.lastPickupTime = now;

    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
    const sizeShift = Math.max(0.55, Math.min(1.2, 1.15 - Math.log10(Math.max(sizeCm, 2)) * 0.28));
    const freq = (pentatonic[this.comboStep] ?? 659.25) * sizeShift;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const waveByCat: Record<SfxCategory, OscillatorType> = {
      metal: 'sine',
      glass: 'sine',
      ceramic: 'triangle',
      electronic: 'square',
      wood: 'triangle',
      plastic: 'triangle',
      soft: 'sine',
      organic: 'triangle',
    };
    osc.type = waveByCat[category] ?? 'triangle';
    const pitchMult = category === 'metal' || category === 'glass' ? 1.35 : category === 'wood' ? 0.82 : 1.0;
    osc.frequency.setValueAtTime(freq * 0.85 * pitchMult, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.2 * pitchMult, now + 0.085);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(category === 'electronic' ? 0.09 : 0.14, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  private playBump(intensity: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.11);

    const vol = 0.08 + 0.14 * Math.min(1, intensity);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  private playKnockOff(count: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < Math.min(count, 3); i++) {
      const start = now + i * 0.045;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340 - i * 45, start);
      osc.frequency.exponentialRampToValueAtTime(120, start + 0.11);
      gain.gain.setValueAtTime(0.09, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.13);
    }
  }

  private playDash(intensity: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(540 + intensity * 180, now + 0.18);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  private playFlip(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(310, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.22);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  private playPowerUp(kind: PowerUpKind): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes =
      kind === 'magnet'
        ? [523.25, 659.25, 987.77]
        : kind === 'turbo'
          ? [587.33, 880, 1174.66]
          : [440, 659.25, 1046.5];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.13, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  private playEasterEggFanfare(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const seq = [587.33, 739.99, 880, 1174.66, 1479.98];
    seq.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + i * 0.065;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  private playMilestoneChord(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    for (const freq of [392.0, 493.88, 587.33]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.22);
      gain.gain.setValueAtTime(0.075, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.3);
    }
  }

  private playTimerWarning(secondsLeft: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(secondsLeft <= 3 ? 980 : 740, now);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  private playGoalFanfare(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const start = now + i * 0.08;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.13, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.46);
    });
  }

  private playMissionComplete(success: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes = success
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
      : [392.0, 349.23, 329.63, 261.63];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + i * 0.095;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.13, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.5);
    });
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.sfxGain = null;
      this.musicGain = null;
    }
  }
}
