import type { SimulationEvent } from '../sim/simulation.js';

/**
 * 100% original Web Audio API procedural sound synthesizer.
 * Gracefully degrades to a no-op in headless/muted environments.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private comboStep = 0;
  private lastPickupTime = 0;

  unlock(): void {
    if (this.muted || typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  playEvents(events: readonly SimulationEvent[]): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    for (const ev of events) {
      switch (ev.type) {
        case 'pickup':
          this.playPickup(ev.sizeCm ?? 5);
          break;
        case 'bump':
          this.playBump(ev.intensity ?? 0.5);
          break;
        case 'knockoff':
          this.playKnockOff(ev.count ?? 1);
          break;
        case 'dash':
          this.playDash(ev.intensity ?? 0.8);
          break;
        case 'flip':
          this.playFlip();
          break;
        case 'goalReached':
          this.playGoalFanfare();
          break;
      }
    }
  }

  private playPickup(sizeCm: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastPickupTime < 1.1) {
      this.comboStep = (this.comboStep + 1) % 8;
    } else {
      this.comboStep = 0;
    }
    this.lastPickupTime = now;

    // Bright original C-major pentatonic arcade chime, pitched lower for bigger items
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
    const sizeShift = Math.max(0.55, Math.min(1.2, 1.15 - Math.log10(Math.max(sizeCm, 2)) * 0.28));
    const freq = (pentatonic[this.comboStep] ?? 659.25) * sizeShift;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 0.85, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + 0.085);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  private playBump(intensity: number): void {
    if (!this.ctx) return;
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
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  private playKnockOff(count: number): void {
    if (!this.ctx) return;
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
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.13);
    }
  }

  private playDash(intensity: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(540 + intensity * 180, now + 0.18);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  private playFlip(): void {
    if (!this.ctx) return;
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
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  private playGoalFanfare(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, i) => {
      if (!this.ctx) return;
      const start = now + i * 0.08;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.12, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.46);
    });
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
