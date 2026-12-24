import { VOICE_DELAY, itemSoundLength, type ItemSound } from './item-sounds.js';

interface Note {
  /** 1 is the pitch the recipe was written in. */
  pitch: number;
  volume: number;
}
export interface PickupPlan {
  pop: Note | null;
  voice: Note | null;
}

/** Steps of a major pentatonic scale over two octaves: any two of them sound well together. */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const COMBO_WINDOW_SEC = 1.1;
/** Two pops closer than this are heard as one louder pop. */
const POP_GAP_SEC = 0.06;
const VOICE_GAP_SEC = 0.09;
const SAME_VOICE_GAP_SEC = 0.35;
const MAX_VOICES = 3;
/** Materials leave one voice free, so that the cow is heard in a heap of cushions. */
const MAX_MATERIAL_VOICES = 2;
const MATERIALS: ReadonlySet<ItemSound> = new Set<ItemSound>(['metal', 'wood', 'glass', 'ceramic', 'plastic', 'cloth', 'paper', 'stone', 'plant', 'food']);

/**
 * Decides what is heard of each pickup, so that rolling through a crowd stays a melody and not a noise:
 * pops climb a scale while the player keeps collecting, and only a few item voices sound at once.
 */
export class PickupMix {
  private combo = 0;
  private lastPickup = -Infinity;
  private lastPop = -Infinity;
  private lastVoice = -Infinity;
  /** The last voice that was no material. */
  private lastSpeaker = -Infinity;
  private readonly lastOfSound = new Map<ItemSound, number>();
  private voiceEnds: number[] = [];

  reset(): void {
    this.combo = 0;
    this.lastPickup = this.lastPop = this.lastVoice = this.lastSpeaker = -Infinity;
    this.lastOfSound.clear();
    this.voiceEnds = [];
  }

  plan(now: number, sizeCm: number, sound: ItemSound): PickupPlan {
    // Large things sound lower: 5 cm is an octave above 5 m.
    const sizePitch = Math.min(1.25, Math.max(0.6, 1.15 * (Math.max(1, sizeCm) / 10) ** -0.15));

    let pop: Note | null = null;
    if (now - this.lastPop >= POP_GAP_SEC) {
      this.combo = now - this.lastPickup < COMBO_WINDOW_SEC ? Math.min(this.combo + 1, SCALE.length - 1) : 0;
      pop = { pitch: sizePitch * 2 ** (SCALE[this.combo]! / 12), volume: 0.8 };
      this.lastPop = now;
    }
    this.lastPickup = now;

    this.voiceEnds = this.voiceEnds.filter((end) => end > now);
    const material = MATERIALS.has(sound);
    const blocked =
      this.voiceEnds.length >= (material ? MAX_MATERIAL_VOICES : MAX_VOICES) ||
      now - (material ? this.lastVoice : this.lastSpeaker) < VOICE_GAP_SEC ||
      now - (this.lastOfSound.get(sound) ?? -Infinity) < SAME_VOICE_GAP_SEC;
    if (blocked) return { pop, voice: null };

    this.lastVoice = now;
    if (!material) this.lastSpeaker = now;
    this.lastOfSound.set(sound, now);
    this.voiceEnds.push(now + VOICE_DELAY + itemSoundLength(sound));
    // Recipes are written for a thing of 60 cm. Size changes a voice less than a pop: a tall man is still a man.
    const voicePitch = Math.min(1.2, Math.max(0.8, (Math.max(1, sizeCm) / 60) ** -0.08));
    // No two sheep are the same.
    const variation = 0.94 + Math.random() * 0.12;
    return { pop, voice: { pitch: voicePitch * variation, volume: 1 / Math.sqrt(this.voiceEnds.length) } };
  }
}
