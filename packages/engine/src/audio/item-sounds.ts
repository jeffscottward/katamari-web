/**
 * What an item says when the ball picks it up. Every sound is a recipe: notes for the synth, no audio files.
 * An object names its sound in `sounds.pickup`, for example `pickup_cow`.
 */
import type { PickupPlan } from './pickup-mix.js';

/** A value over time: `[seconds from the start, value]`, joined by smooth ramps. */
type Curve = ReadonlyArray<readonly [number, number]>;

interface Layer {
  /** An oscillator shape, or `noise`. */
  source: OscillatorType | 'noise';
  /** Pitch in Hz. For noise: the middle of the band that is let through. */
  hz: Curve;
  gain: Curve;
  /** Resonances of a mouth or a body, in Hz. Each is one curve. */
  formants?: readonly Curve[];
  /** Sharpness of the formants, or of the noise band. */
  q?: number;
  /** Fast change of pitch: times per second, and the share of the pitch. */
  vibrato?: readonly [number, number];
  /** Fast change of loudness: times per second, and how deep (0 to 1). */
  flutter?: readonly [number, number];
}
export type Recipe = readonly Layer[];

/** Seconds between the pop of a pickup and the voice of the item. */
export const VOICE_DELAY = 0.05;

const hold = (value: number): Curve => [[0, value]];
/** A quick start and a smooth end. */
const hit = (at: number, peak: number, length: number): Curve => [
  [at, 0.0001],
  [at + 0.006, peak],
  [at + length, 0.0001],
];
/** Rises, stays, and falls: for voices. */
const breath = (at: number, peak: number, length: number): Curve => [
  [at, 0.0001],
  [at + length * 0.15, peak],
  [at + length * 0.7, peak * 0.8],
  [at + length, 0.0001],
];
/** Tones that ring together, as a struck body does: `[Hz, loudness, seconds]`. */
const struck = (at: number, tones: ReadonlyArray<readonly [number, number, number]>): Layer[] =>
  tones.map(([hz, peak, length]) => ({ source: 'sine', hz: hold(hz), gain: hit(at, peak, length) }));
const noise = (at: number, hz: number, q: number, peak: number, length: number): Layer => ({
  source: 'noise',
  hz: hold(hz),
  q,
  gain: hit(at, peak, length),
});

const chirp = (at: number, from: number, to: number): Layer => ({
  source: 'sine',
  hz: [[at, from], [at + 0.05, to], [at + 0.08, from * 1.1]],
  gain: hit(at, 0.16, 0.09),
});
const beep = (at: number, length: number): Layer[] =>
  [392, 494].map((hz) => ({ source: 'sawtooth', hz: hold(hz), gain: breath(at, 0.22, length), formants: [hold(900), hold(2100)], q: 1.2 }));

export const ITEM_SOUNDS = {
  // People and animals
  person: [
    {
      source: 'sawtooth',
      hz: [[0, 306], [0.104, 340], [0.231, 407], [0.393, 239]],
      gain: [[0, 0.0001], [0.062, 0.55], [0.291, 0.44], [0.416, 0.0001]],
      formants: [[[0, 462], [0.116, 1303], [0.393, 614]], [[0, 1427], [0.116, 2126], [0.393, 1354]], hold(3692)],
      q: 14,
      vibrato: [5.1, 0.017],
    },
  ],
  cat: [
    {
      source: 'sawtooth',
      hz: [[0, 496], [0.137, 620], [0.293, 532], [0.507, 450]],
      gain: [[0, 0.0001], [0.079, 0.5], [0.369, 0.4], [0.527, 0.0001]],
      formants: [[[0, 850], [0.156, 1887], [0.488, 996]], [[0, 1404], [0.156, 1846], [0.488, 1299]]],
      q: 7.7,
      vibrato: [3.1, 0.029],
    },
  ],
  dog: [
    {
      source: 'sawtooth',
      hz: [[0, 225], [0.042, 362], [0.126, 525], [0.238, 528]],
      gain: [[0, 0.0001], [0.017, 0.8], [0.126, 0.67], [0.253, 0.0001]],
      formants: [[[0, 1183], [0.07, 4954], [0.238, 629]], [[0, 2292], [0.07, 3156], [0.238, 1606]], [[0, 4350], [0.238, 3839]]],
      q: 10.5,
      flutter: [87.9, 1],
    },
    {
      source: 'noise',
      hz: [[0, 763], [0.07, 1142], [0.238, 968]],
      gain: [[0, 0.0001], [0.014, 1], [0.112, 1], [0.224, 0.0001]],
      q: 10.5,
    },
  ],
  cow: [
    {
      source: 'sawtooth',
      hz: [[0, 80], [0.225, 140], [0.586, 152], [0.857, 69]],
      gain: [[0, 0.0001], [0.133, 0.75], [0.619, 0.6], [0.884, 0.0001]],
      formants: [[[0, 164], [0.271, 368], [0.857, 278]], [[0, 757], [0.271, 652], [0.857, 455]]],
      q: 9.9,
      flutter: [26.8, 0.161],
    },
  ],
  sheep: [
    {
      source: 'sawtooth',
      hz: [[0, 144], [0.076, 222], [0.455, 206]],
      gain: [[0, 0.0001], [0.071, 0.55], [0.329, 0.44], [0.471, 0.0001]],
      formants: [hold(422), hold(1954), hold(1348)],
      q: 12.9,
      vibrato: [11.4, 0.171],
      flutter: [15.3, 0.717],
    },
  ],
  pig: [
    {
      source: 'sawtooth',
      hz: [[0, 50], [0.057, 52], [0.143, 36]],
      gain: [[0, 0.0001], [0.023, 0.2], [0.107, 0.16], [0.152, 0.0001]],
      formants: [hold(290), hold(6465), hold(2087)],
      q: 7.3,
      flutter: [131.9, 0.887],
    },
    {
      source: 'sawtooth',
      hz: [[0.19, 50], [0.247, 52], [0.333, 36]],
      gain: [[0.19, 0.0001], [0.213, 0.89], [0.297, 0.71], [0.343, 0.0001]],
      formants: [hold(290), hold(6465), hold(2087)],
      q: 7.3,
      flutter: [131.9, 0.887],
    },
  ],
  // Hooves: a trot is easier to know than a neigh from a synth.
  horse: [0, 0.14, 0.34, 0.48].flatMap((at, i) => [
    { source: 'sine' as const, hz: [[at, i % 2 ? 760 : 1020], [at + 0.05, i % 2 ? 640 : 860]] as Curve, gain: hit(at, 0.4, 0.07) },
    noise(at, i % 2 ? 1300 : 1700, 3, 0.7, 0.035),
  ]),
  goose: [
    {
      source: 'square',
      hz: [[0, 221], [0.049, 613], [0.14, 550]],
      gain: [[0, 0.0001], [0.016, 0.79], [0.084, 0.79], [0.14, 0.0001]],
      formants: [[[0, 522], [0.056, 847], [0.14, 675]], [[0, 2237], [0.14, 1325]], [[0, 1489], [0.14, 6246]]],
      q: 9.2,
      flutter: [178, 0.063],
    },
    {
      source: 'square',
      hz: [[0.4, 221], [0.449, 613], [0.54, 550]],
      gain: [[0.4, 0.0001], [0.416, 0.05], [0.484, 0.04], [0.54, 0.0001]],
      formants: [[[0.4, 522], [0.456, 847], [0.54, 675]], [[0.4, 2237], [0.54, 1325]], [[0.4, 1489], [0.54, 6246]]],
      q: 9.2,
      flutter: [178, 0.063],
    },
    {
      source: 'square',
      hz: [[0.8, 221], [0.849, 613], [0.94, 550]],
      gain: [[0.8, 0.0001], [0.816, 1], [0.884, 1], [0.94, 0.0001]],
      formants: [[[0.8, 522], [0.856, 847], [0.94, 675]], [[0.8, 2237], [0.94, 1325]], [[0.8, 1489], [0.94, 6246]]],
      q: 9.2,
      flutter: [178, 0.063],
    },
  ],
  duck: [
    {
      source: 'sawtooth',
      hz: [[0, 306], [0.073, 363], [0.247, 74]],
      gain: [[0, 0.0001], [0.039, 0.23], [0.183, 0.19], [0.262, 0.0001]],
      formants: [hold(2980), hold(9000)],
      q: 12.6,
      flutter: [140.9, 0.769],
    },
    {
      source: 'sawtooth',
      hz: [[0.291, 306], [0.364, 363], [0.538, 74]],
      gain: [[0.291, 0.0001], [0.33, 0.24], [0.474, 0.19], [0.553, 0.0001]],
      formants: [hold(2980), hold(9000)],
      q: 12.6,
      flutter: [140.9, 0.769],
    },
  ],
  hen: [
    {
      source: 'sawtooth',
      hz: [[0, 249], [0.03, 348], [0.086, 155]],
      gain: [[0, 0.0001], [0.014, 0.87], [0.052, 0.87], [0.086, 0.0001]],
      formants: [[[0, 505], [0.034, 851], [0.086, 406]], [[0, 9000], [0.086, 7250]], [[0, 1312], [0.086, 1688]]],
      q: 8.4,
      flutter: [57.7, 0.917],
    },
    {
      source: 'sawtooth',
      hz: [[0.517, 270], [0.547, 378], [0.604, 169]],
      gain: [[0.517, 0.0001], [0.531, 0.09], [0.569, 0.07], [0.604, 0.0001]],
      formants: [[[0.517, 505], [0.552, 851], [0.604, 406]], [[0.517, 9000], [0.604, 7250]], [[0.517, 1312], [0.604, 1688]]],
      q: 8.4,
      flutter: [57.7, 0.917],
    },
  ],
  bird: [
    {
      source: 'triangle',
      hz: [[0, 4651], [0.048, 3879], [0.077, 2129]],
      gain: [[0, 0.0001], [0.006, 0.13], [0.086, 0.0001]],
    },
    {
      source: 'triangle',
      hz: [[0.105, 5188], [0.153, 4276], [0.182, 2374]],
      gain: [[0.105, 0.0001], [0.111, 0.63], [0.191, 0.0001]],
    },
    {
      source: 'triangle',
      hz: [[0.211, 4472], [0.258, 3680], [0.287, 2047]],
      gain: [[0.211, 0.0001], [0.216, 0.63], [0.297, 0.0001]],
    },
  ],
  mouse: [chirp(0, 3300, 4700), chirp(0.09, 3500, 5100)],
  frog: [
    {
      source: 'sawtooth',
      hz: [[0, 63], [0.256, 94]],
      gain: [[0, 0.0001], [0.044, 0.8], [0.203, 0.64], [0.29, 0.0001]],
      formants: [[[0, 959], [0.256, 1216]], hold(1635)],
      q: 11.6,
      flutter: [78.6, 1],
    },
    {
      source: 'sawtooth',
      hz: [[0.341, 63], [0.597, 94]],
      gain: [[0.341, 0.0001], [0.385, 0.8], [0.544, 0.64], [0.631, 0.0001]],
      formants: [[[0.341, 959], [0.597, 1216]], hold(1635)],
      q: 11.6,
      flutter: [78.6, 1],
    },
  ],
  bug: [
    {
      source: 'sawtooth',
      hz: [[0, 278], [0.088, 447], [0.234, 276]],
      gain: [[0, 0.0001], [0.037, 0.35], [0.174, 0.28], [0.249, 0.0001]],
      formants: [hold(950), hold(1776)],
      q: 1,
      flutter: [28.6, 0.996],
    },
  ],

  // Things that move
  horn: [...beep(0, 0.12), ...beep(0.17, 0.2)],
  'bike-bell': [0, 0.13].flatMap((at) => struck(at, [[2093, 0.16, 0.42], [3420, 0.09, 0.3], [5530, 0.05, 0.2]])),
  siren: [{ source: 'square', hz: [[0, 620], [0.16, 930], [0.32, 620], [0.48, 930], [0.62, 640]], gain: breath(0, 0.13, 0.64) }],
  whistle: [0, 0.19].flatMap((at) => [587, 740, 880].map((hz) => ({ source: 'triangle' as const, hz: hold(hz), gain: breath(at, 0.11, at ? 0.34 : 0.15) }))),
  whoosh: [{ source: 'noise', hz: [[0, 350], [0.2, 2600], [0.42, 700]], q: 1.4, gain: breath(0, 0.5, 0.44) }],

  // Materials
  metal: struck(0, [[523, 0.16, 0.4], [1444, 0.13, 0.32], [2830, 0.08, 0.22], [4680, 0.04, 0.12]]),
  wood: [0, 0.075].flatMap((at) => [
    { source: 'sine' as const, hz: [[at, 460], [at + 0.05, 300]] as Curve, gain: hit(at, 0.42, 0.07) },
    noise(at, 1500, 2, 0.22, 0.025),
  ]),
  glass: struck(0, [[1760, 0.13, 0.45], [4100, 0.08, 0.35], [6900, 0.04, 0.2]]),
  ceramic: [...struck(0, [[930, 0.2, 0.13], [2340, 0.13, 0.1], [3710, 0.06, 0.07]]), noise(0, 3200, 1, 0.12, 0.02)],
  plastic: [{ source: 'square', hz: [[0, 700], [0.05, 390]], gain: hit(0, 0.2, 0.065), formants: [hold(850)], q: 2 }],
  cloth: [noise(0, 420, 0.8, 0.9, 0.13), noise(0.05, 900, 0.8, 0.25, 0.1)],
  paper: [0, 0.05, 0.12].map((at) => noise(at, 4300, 0.8, 0.26, 0.05)),
  stone: [{ source: 'sine', hz: [[0, 210], [0.08, 120]], gain: hit(0, 0.6, 0.11) }, noise(0, 900, 1.5, 0.35, 0.05)],

  // Families of things
  food: [0, 0.11].flatMap((at) => [noise(at, 1500, 1.4, 0.55, 0.05), noise(at + 0.022, 2900, 1.6, 0.35, 0.04)]),
  plant: [0, 0.07, 0.15].map((at, i) => noise(at, 3100 + i * 700, 1.1, 0.24, 0.085)),
  toy: [
    { source: 'sawtooth', hz: [[0, 700], [0.06, 1250], [0.12, 1150], [0.21, 780]], gain: breath(0, 0.3, 0.22), formants: [hold(1500), hold(3000)], q: 3 },
  ],
  ball: [{ source: 'triangle', hz: [[0, 170], [0.05, 330], [0.24, 210]], gain: hit(0, 0.5, 0.3), vibrato: [17, 0.13] }],
  drum: [{ source: 'sine', hz: [[0, 230], [0.12, 105]], gain: hit(0, 0.65, 0.2) }, noise(0, 2400, 0.8, 0.22, 0.09)],
  chime: [0, 1, 2].flatMap((i) => struck(i * 0.085, [[[1047, 1319, 1568][i]!, 0.18, 0.4], [[4186, 5274, 6272][i]!, 0.04, 0.12]])),
  strum: [196, 247, 294, 392].map((hz, i) => ({ source: 'triangle' as const, hz: hold(hz), gain: hit(i * 0.022, 0.19, 0.5) })),
  phone: [
    {
      source: 'triangle',
      hz: hold(421),
      gain: [[0, 0.0001], [0.035, 0.12], [0.161, 0.1], [0.23, 0.0001]],
      vibrato: [23.9, 0.055],
    },
    {
      source: 'triangle',
      hz: hold(421),
      gain: [[0.291, 0.0001], [0.325, 0.12], [0.452, 0.1], [0.521, 0.0001]],
      vibrato: [23.9, 0.055],
    },
  ],
  gadget: [784, 1175, 988].map((hz, i) => ({ source: 'square' as const, hz: hold(hz), gain: hit(i * 0.07, 0.11, 0.075) })),
  magic: [1319, 1568, 2093, 2637].map((hz, i) => ({ source: 'sine' as const, hz: hold(hz), gain: hit(i * 0.045, 0.12, 0.28) })),
} satisfies Record<string, Recipe>;

export type ItemSound = keyof typeof ITEM_SOUNDS;

/**
 * Makes all voices equally loud, a little louder than the pop. Measured: the loudest 0.05 s of each recipe, weighted like the ear
 * and without the bass that a phone speaker cannot play. Measure again after a change of a recipe.
 */
const LOUDNESS: Record<ItemSound, number> = {
  person: 1.3, cat: 0.55, dog: 0.88, cow: 1.52, sheep: 1.84, pig: 3.55, horse: 0.87, goose: 0.27,
  duck: 9.21, hen: 1.49, bird: 0.6, mouse: 1.66, frog: 2.25, bug: 0.78, horn: 0.7, 'bike-bell': 0.69,
  siren: 0.72, whistle: 0.79, whoosh: 0.74, metal: 0.81, wood: 1.47, glass: 0.86, ceramic: 1.06, plastic: 3.18,
  cloth: 2.02, paper: 3.38, stone: 2.68, food: 2.22, plant: 3.14, toy: 0.78, ball: 1.73, drum: 1.67,
  chime: 0.76, strum: 1.46, phone: 1.91, gadget: 2.37, magic: 1.08,
};

/** For objects without a sound of their own: community packs, and packs from before item sounds. */
const BY_MATERIAL: Record<string, ItemSound> = {
  soft: 'cloth',
  organic: 'plant',
  electronic: 'gadget',
};

export function isItemSound(name: string): name is ItemSound {
  return Object.hasOwn(ITEM_SOUNDS, name);
}

/** The sound for `sounds.pickup` (`pickup_cow`), or the one of the material when that name is not known. */
export function itemSoundFor(pickup: string | undefined, material = 'plastic'): ItemSound {
  const name = pickup?.replace(/^pickup_/, '') ?? '';
  if (isItemSound(name)) return name;
  if (isItemSound(material)) return material;
  return BY_MATERIAL[material] ?? 'plastic';
}

const RAMP_FLOOR = 0.0001;

function applyCurve(param: AudioParam, curve: Curve, start: number, scale: number): void {
  curve.forEach(([at, value], i) => {
    const v = Math.max(RAMP_FLOOR, value * scale);
    if (i === 0) param.setValueAtTime(v, start + at);
    else param.exponentialRampToValueAtTime(v, start + at);
  });
}

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let buffer = noiseBuffers.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    noiseBuffers.set(ctx, buffer);
  }
  return buffer;
}

/** Seconds from the start until the last layer is silent. */
export function itemSoundLength(sound: ItemSound): number {
  const recipe: Recipe = ITEM_SOUNDS[sound];
  return Math.max(...recipe.map((layer) => layer.gain[layer.gain.length - 1]![0]));
}

/** The pop of every pickup: a short note that ends in a rising bubble. */
const POP: Recipe = [
  { source: 'triangle', hz: [[0, 480], [0.05, 440]], gain: hit(0, 0.3, 0.075) },
  { source: 'sine', hz: [[0.035, 420], [0.115, 1010]], gain: hit(0.035, 0.34, 0.09) },
];

export function playPickupSounds(ctx: BaseAudioContext, dest: AudioNode, now: number, sound: ItemSound, plan: PickupPlan): void {
  if (plan.pop) playRecipe(ctx, dest, POP, now, plan.pop.pitch, plan.pop.volume);
  // After the pop, so that the ear gets "caught" first and then "what".
  if (plan.voice) playRecipe(ctx, dest, ITEM_SOUNDS[sound], now + VOICE_DELAY, plan.voice.pitch, plan.voice.volume * LOUDNESS[sound]);
}

/** Plays one recipe. `pitch` 2 is an octave higher. */
export function playRecipe(ctx: BaseAudioContext, dest: AudioNode, recipe: Recipe, start: number, pitch: number, volume: number): void {
  for (const layer of recipe) {
    const from = start + layer.gain[0]![0];
    const until = start + layer.gain[layer.gain.length - 1]![0] + 0.02;
    const envelope = ctx.createGain();
    applyCurve(envelope.gain, layer.gain, start, volume);
    envelope.connect(dest);

    /** Adds a fast wave on top of a value. */
    const wobble = (param: AudioParam, [rate, depth]: readonly [number, number], base: number) => {
      const lfo = ctx.createOscillator();
      const amount = ctx.createGain();
      lfo.frequency.value = rate;
      amount.gain.value = depth * base;
      lfo.connect(amount).connect(param);
      lfo.start(from);
      lfo.stop(until);
    };
    const filter = (hz: Curve, q: number) => {
      const node = ctx.createBiquadFilter();
      node.type = 'bandpass';
      node.Q.value = q;
      applyCurve(node.frequency, hz, start, Math.sqrt(pitch));
      return node;
    };

    let output: AudioNode = envelope;
    if (layer.flutter) {
      const tremolo = ctx.createGain();
      tremolo.gain.value = 1 - layer.flutter[1] / 2;
      wobble(tremolo.gain, layer.flutter, 0.5);
      tremolo.connect(envelope);
      output = tremolo;
    }

    if (layer.source === 'noise') {
      const source = ctx.createBufferSource();
      source.buffer = noiseBuffer(ctx);
      source.loop = true;
      source.connect(filter(layer.hz, layer.q ?? 1)).connect(output);
      source.start(from, Math.random() * 0.5);
      source.stop(until);
      continue;
    }
    const osc = ctx.createOscillator();
    osc.type = layer.source;
    applyCurve(osc.frequency, layer.hz, start, pitch);
    if (layer.vibrato) wobble(osc.frequency, layer.vibrato, layer.hz[0]![1] * pitch);
    if (layer.formants) for (const formant of layer.formants) osc.connect(filter(formant, layer.q ?? 1)).connect(output);
    else osc.connect(output);
    osc.start(from);
    osc.stop(until);
  }
}
