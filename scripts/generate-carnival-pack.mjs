#!/usr/bin/env node
/** Generates every data file of the carnival pack: original CC0-1.0 low-poly models, level, skins and music. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshBuilder, buildRiggedCharacterGltf, colliderOf } from './lib/gltf-builder.mjs';
import { pickupSound } from './lib/item-sounds.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../packs/carnival');
const GENERATOR = '@jeffscottward/katamari-pack-carnival generator';
const BASE = { license: 'CC0-1.0', author: 'katamari-web contributors' };
const RED = '#ef4444';
const CREAM = '#fef3c7';
const GOLD = '#facc15';
const BLUE = '#3b82f6';
const PINK = '#f9a8d4';
const WOOD = '#92400e';

const entries = { objects: [], levels: [], characters: [], ballSkins: [], music: [] };
const write = (rel, data, pretty = true) => {
  const file = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, pretty ? `${JSON.stringify(data, null, 2)}\n` : JSON.stringify(data));
};
const m = () => new MeshBuilder();
const stripes = (b, y, h, r0, r1, colors) => {
  const n = colors.length;
  colors.forEach((c, i) => {
    const a = r0 + ((r1 - r0) * i) / n;
    const t = r0 + ((r1 - r0) * (i + 1)) / n;
    b.addCylinder(t, a, h / n, 12, 0, y + (h / n) * (i + 0.5), 0, c, 0.6);
  });
  return b;
};

// id, name, size (cm), grams, points, sound, tags, model
const OBJECTS = [
  ['popcorn-kernel', 'Popcorn Kernel', 3, 1, 10, 'soft', ['tiny', 'food'], () =>
    m().addSphere(0.5, 4, 6, 0, 0, 0, CREAM).addSphere(0.36, 4, 6, 0.38, 0.2, 0.1, '#fffbeb').addSphere(0.34, 4, 6, -0.3, 0.26, 0.2, '#fde68a')],
  ['ticket', 'Ride Ticket', 4, 2, 15, 'soft', ['tiny', 'paper'], () =>
    m().addBox(1, 0.06, 0.5, 0, 0, 0, '#fb923c').addBox(0.6, 0.08, 0.3, 0, 0, 0, CREAM).addCylinder(0.08, 0.08, 0.09, 8, 0.38, 0, 0, RED)],
  ['candy-apple', 'Candy Apple', 9, 180, 45, 'organic', ['small', 'food'], () =>
    m().addSphere(0.5, 7, 10, 0, 0, 0, '#dc2626', 0.15).addCylinder(0.05, 0.05, 0.8, 6, 0, 0.7, 0, CREAM)],
  ['peanut-bag', 'Peanut Bag', 12, 250, 55, 'soft', ['small', 'food'], () => {
    const b = m();
    for (let i = 0; i < 5; i += 1) b.addBox(0.14, 0.9, 0.5, -0.28 + i * 0.14, 0, 0, i % 2 ? CREAM : RED);
    return b.addSphere(0.13, 4, 6, -0.15, 0.5, 0, '#d97706').addSphere(0.13, 4, 6, 0.12, 0.52, 0.06, '#b45309');
  }],
  ['ring-bottle', 'Ring-Toss Bottle', 16, 420, 70, 'glass', ['small', 'game'], () =>
    m().addCylinder(0.24, 0.26, 0.7, 10, 0, 0, 0, '#10b981', 0.2).addCylinder(0.09, 0.22, 0.24, 10, 0, 0.47, 0, '#10b981', 0.2).addCylinder(0.1, 0.1, 0.2, 8, 0, 0.68, 0, '#34d399', 0.2).addTorus(0.2, 0.045, 12, 6, 0, 0.56, 0, RED)],
  ['juggling-pin', 'Juggling Pin', 20, 240, 80, 'plastic', ['medium', 'game'], () =>
    m().addCylinder(0.07, 0.05, 0.5, 8, 0, -0.35, 0, CREAM).addCylinder(0.2, 0.07, 0.4, 10, 0, 0.1, 0, BLUE).addCylinder(0.2, 0.2, 0.12, 10, 0, 0.36, 0, GOLD).addCylinder(0.06, 0.2, 0.26, 10, 0, 0.55, 0, RED)],
  ['cotton-candy', 'Cotton Candy', 24, 60, 90, 'soft', ['medium', 'food'], () =>
    m().addCylinder(0.13, 0.02, 0.7, 8, 0, -0.4, 0, CREAM).addSphere(0.36, 5, 8, 0, 0.22, 0, PINK).addSphere(0.27, 5, 8, 0.2, 0.4, 0.05, '#fbcfe8').addSphere(0.25, 5, 8, -0.18, 0.44, -0.05, '#93c5fd')],
  ['toy-drum', 'Parade Drum', 26, 900, 110, 'wood', ['medium', 'music'], () => {
    const b = m().addCylinder(0.45, 0.45, 0.5, 14, 0, 0, 0, RED).addCylinder(0.48, 0.48, 0.08, 14, 0, 0.26, 0, GOLD).addCylinder(0.48, 0.48, 0.08, 14, 0, -0.26, 0, GOLD).addCylinder(0.42, 0.42, 0.04, 14, 0, 0.31, 0, CREAM);
    return b.addBox(0.6, 0.04, 0.04, 0.05, 0.36, 0.1, WOOD, 0.7, 0, 0.5).addBox(0.6, 0.04, 0.04, -0.05, 0.4, -0.05, WOOD, 0.7, 0, -0.4);
  }],
  ['balloon', 'Runaway Balloon', 30, 30, 120, 'plastic', ['medium', 'toy'], () =>
    m().addSphere(0.42, 8, 12, 0, 0.3, 0, '#a855f7', 0.2, 0.05, 1.15).addCylinder(0.02, 0.07, 0.08, 6, 0, -0.2, 0, '#7e22ce').addCylinder(0.012, 0.012, 0.5, 4, 0, -0.48, 0, CREAM)],
  ['prize-bear', 'Prize Bear', 38, 650, 150, 'soft', ['large', 'toy'], () =>
    m().addSphere(0.3, 6, 9, 0, -0.18, 0, '#b45309').addSphere(0.23, 6, 9, 0, 0.24, 0, '#b45309').addSphere(0.085, 4, 7, -0.17, 0.42, 0, '#92400e').addSphere(0.085, 4, 7, 0.17, 0.42, 0, '#92400e').addSphere(0.1, 4, 7, 0, 0.2, 0.18, '#fcd34d').addSphere(0.12, 4, 7, -0.28, -0.05, 0.08, '#b45309').addSphere(0.12, 4, 7, 0.28, -0.05, 0.08, '#b45309').addSphere(0.13, 4, 7, -0.16, -0.42, 0.14, '#92400e').addSphere(0.13, 4, 7, 0.16, -0.42, 0.14, '#92400e').addBox(0.26, 0.1, 0.08, 0, 0.05, 0.22, RED)],
  ['strongman-bell', 'Strongman Bell', 48, 5200, 210, 'metal', ['large', 'game'], () =>
    m().addBox(0.8, 0.1, 0.5, 0, -0.45, 0, WOOD).addBox(0.12, 0.9, 0.1, 0, 0, -0.15, '#1e40af').addCylinder(0.05, 0.24, 0.3, 12, 0, 0.42, 0.02, GOLD, 0.25, 0.7).addCylinder(0.14, 0.14, 0.05, 10, 0, -0.37, 0.12, RED)],
  ['popcorn-cart', 'Popcorn Cart', 95, 42000, 420, 'metal', ['huge', 'food'], () => {
    const b = m().addBox(0.9, 0.36, 0.55, 0, -0.12, 0, RED).addBox(0.92, 0.05, 0.57, 0, 0.08, 0, GOLD).addBox(0.78, 0.36, 0.45, 0, 0.27, 0, '#fef9c3', 0.2).addBox(1, 0.08, 0.66, 0, 0.5, 0, RED).addBox(0.8, 0.08, 0.5, 0, 0.58, 0, CREAM);
    for (const x of [-0.36, 0.36]) for (const z of [-0.2, 0.2]) b.addBox(0.05, 0.42, 0.05, x, 0.27, z, GOLD);
    return b.addSphere(0.2, 6, 8, -0.28, -0.38, 0.26, '#1f2937').addSphere(0.2, 6, 8, 0.28, -0.38, 0.26, '#1f2937').addBox(0.1, 0.24, 0.1, 0, -0.4, -0.2, WOOD);
  }],
  ['carousel-horse', 'Carousel Horse', 110, 38000, 480, 'wood', ['huge', 'ride'], () => {
    const b = m().addBox(0.72, 0.3, 0.28, 0, 0, 0, CREAM).addBox(0.2, 0.42, 0.2, 0.36, 0.26, 0, CREAM, 0.6, 0, 0, -0.35).addBox(0.34, 0.17, 0.17, 0.55, 0.46, 0, CREAM, 0.6, 0, 0, -0.25).addBox(0.1, 0.4, 0.08, 0.27, 0.36, 0, PINK, 0.6, 0, 0, -0.35).addBox(0.26, 0.07, 0.32, -0.03, 0.18, 0, RED).addBox(0.3, 0.09, 0.09, -0.48, 0, 0, PINK, 0.6, 0, 0, 0.7);
    for (const [x, tilt] of [[0.28, 0.5], [-0.28, -0.35]]) for (const z of [-0.09, 0.09]) b.addBox(0.1, 0.36, 0.09, x, -0.3, z, CREAM, 0.6, 0, 0, tilt);
    return b.addCylinder(0.035, 0.035, 1.5, 8, 0, 0.1, 0, GOLD, 0.25, 0.7).addCylinder(0.35, 0.4, 0.07, 14, 0, -0.62, 0, BLUE);
  }],
  ['striped-tent', 'Striped Tent', 180, 90000, 900, 'soft', ['huge', 'building'], () => {
    const b = m();
    const n = 12;
    for (let i = 0; i < n; i += 1) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      b.addBox(0.27, 0.5, 0.06, Math.sin(a) * 0.48, -0.2, Math.cos(a) * 0.48, i % 2 ? CREAM : RED, 0.75, 0, a);
    }
    stripes(b, 0.05, 0.45, 0.56, 0.02, [RED, CREAM, RED, CREAM, RED]);
    return b.addCylinder(0.012, 0.012, 0.2, 5, 0, 0.6, 0, WOOD).addBox(0.16, 0.09, 0.02, 0.08, 0.65, 0, GOLD);
  }],
];
for (const [id, name, sizeCm, weightGrams, points, sfx, tags, build] of OBJECTS) {
  const gltf = `models/${id}.gltf`;
  const shape = build();
  const model = shape.toGltf(id, sizeCm / 100, true, GENERATOR);
  write(gltf, model, false);
  const { min, max } = model.accessors.find((a) => a.type === 'VEC3' && a.min);
  const rel = `objects/${id}.json`;
  write(rel, {
    schemaVersion: '1.0.0',
    id: `carnival:${id}`,
    name,
    category: 'carnival',
    sizeCm,
    weightGrams,
    points,
    model: { gltf, scale: 1, collider: colliderOf(shape), colliderExtents: min.map((low, i) => Number((max[i] - low).toFixed(3))) },
    sounds: { pickup: pickupSound(id, 'carnival', sfx), bump: `bump_${sfx}`, drop: `drop_${sfx}`, sfxCategory: sfx },
    tags,
    ...BASE,
  });
  entries.objects.push(rel);
}

const glove = () => m().addBox(0.11, 0.11, 0.34, 0, 0, 0.17, '#dc2626', 0.6).addSphere(0.075, 5, 8, 0, 0, 0.37, '#f8fafc', 0.5);
const boot = () => m().addBox(0.12, 0.28, 0.13, 0, -0.14, 0, '#f8fafc', 0.6).addBox(0.13, 0.12, 0.2, 0, -0.24, 0.03, '#111827', 0.3);
write(
  'models/ringmaster-rolo.gltf',
  buildRiggedCharacterGltf(
    'ringmaster_rolo',
    0.27,
    {
      hipY: 0.3,
      neckY: 0.47,
      shoulderX: 0.25,
      shoulderY: 0.34,
      hipX: 0.11,
      torso: m().addCylinder(0.2, 0.27, 0.46, 10, 0, 0.23, 0, '#dc2626', 0.6).addBox(0.12, 0.34, 0.04, 0, 0.26, 0.21, '#f8fafc').addBox(0.18, 0.08, 0.06, 0, 0.42, 0.21, '#111827').addBox(0.3, 0.26, 0.06, 0, 0, -0.22, '#991b1b'),
      head: m().addSphere(0.22, 7, 10, 0, 0.18, 0, '#fcd9b6', 0.55).addBox(0.26, 0.05, 0.05, 0, 0.12, 0.21, '#451a03').addBox(0.045, 0.06, 0.03, -0.08, 0.22, 0.2, '#111827').addBox(0.045, 0.06, 0.03, 0.08, 0.22, 0.2, '#111827').addCylinder(0.29, 0.29, 0.04, 12, 0, 0.36, 0, '#111827').addCylinder(0.2, 0.18, 0.26, 12, 0, 0.5, 0, '#111827').addCylinder(0.185, 0.185, 0.06, 12, 0, 0.42, 0, GOLD),
      leftArm: glove(),
      rightArm: glove(),
      leftLeg: boot(),
      rightLeg: boot(),
    },
    GENERATOR,
  ),
  false,
);
write('characters/ringmaster-rolo.json', {
  schemaVersion: '1.0.0',
  id: 'carnival:ringmaster-rolo',
  name: 'Ringmaster Rolo',
  rigStyle: 'stiff',
  heightCm: 27,
  model: { gltf: 'models/ringmaster-rolo.gltf', scale: 1 },
  accentColor: '#dc2626',
  bio: 'Runs the only show in town where the audience rolls away with the tent.',
  ...BASE,
});
entries.characters.push('characters/ringmaster-rolo.json');

// Ball skin with its own model: a gumball machine globe.
const gum = m().addSphere(0.9, 10, 14, 0, 0, 0, '#bae6fd', 0.1, 0.1);
const gumColors = [RED, GOLD, BLUE, '#22c55e', '#a855f7', '#fb923c'];
for (let i = 0; i < 26; i += 1) {
  const y = 1 - (2 * (i + 0.5)) / 26;
  const r = Math.sqrt(1 - y * y);
  const a = i * 2.39996;
  gum.addSphere(0.17, 4, 7, Math.cos(a) * r * 0.86, y * 0.86, Math.sin(a) * r * 0.86, gumColors[i % 6], 0.25);
}
write('models/gumball-machine.gltf', gum.toGltf('gumball_machine', 2, true, GENERATOR), false);
const skins = [
  { id: 'gumball-machine', name: 'Gumball Globe', shape: 'custom', primaryColor: '#bae6fd', accentColor: '#ef4444', model: { gltf: 'models/gumball-machine.gltf' } },
  { id: 'big-top', name: 'Big Top', shape: 'sphere', primaryColor: '#ef4444', accentColor: '#fef3c7' },
];
for (const { id, ...skin } of skins) {
  write(`ball-skins/${id}.json`, { schemaVersion: '1.0.0', id: `carnival:${id}`, ...skin, ...BASE });
  entries.ballSkins.push(`ball-skins/${id}.json`);
}

write('music/calliope-caper.json', {
  schemaVersion: '1.0.0',
  id: 'carnival:calliope-caper',
  title: 'Calliope Caper',
  artist: 'Bundlebop workshop synth',
  bpm: 138,
  stepDiv: 2,
  leadWave: 'square',
  bassWave: 'triangle',
  lead: [79, 78, 79, 83, 79, 0, 74, 76, 77, 0, 81, 79, 0, 76, 0, 0, 77, 76, 77, 81, 77, 0, 72, 74, 76, 79, 84, 83, 81, 79, 77, 74],
  bass: [48, 0, 60, 0, 43, 0, 59, 0, 50, 0, 62, 0, 43, 0, 59, 0, 53, 0, 65, 0, 48, 0, 60, 0, 43, 0, 59, 0, 48, 0, 43, 0],
  chords: [[60, 64, 67], [59, 62, 67], [62, 65, 69], [59, 62, 67], [60, 65, 69], [60, 64, 67], [59, 65, 67], [60, 64, 67]],
  ...BASE,
});
entries.music.push('music/calliope-caper.json');

const round = (n) => Number(n.toFixed(2));
const at = (id, x, z, y = 0, rotationY = 0) => ({ objectId: `carnival:${id}`, position: [round(x), y, round(z)], rotationY: round(rotationY) });
const ring = (id, cx, cz, r, n, y = 0, start = 0) =>
  Array.from({ length: n }, (_, i) => {
    const a = start + (i / n) * Math.PI * 2;
    return at(id, cx + Math.cos(a) * r, cz + Math.sin(a) * r, y, a);
  });
const line = (id, x0, z0, x1, z1, n, y = 0) =>
  Array.from({ length: n }, (_, i) => at(id, x0 + ((x1 - x0) * i) / (n - 1), z0 + ((z1 - z0) * i) / (n - 1), y, i * 0.7));
const wall = (id, x, z, sx, sz) => ({ id, kind: 'wall', position: [x, 1.8, z], size: [sx, 3.6, sz], color: '#312e81' });

write('levels/midway.json', {
  schemaVersion: '1.0.0',
  id: 'carnival:midway',
  name: 'Moonlit Midway',
  description: 'The carnival closed for the night and nobody locked up. Start with popcorn, leave with the tent.',
  startDiameterCm: 20,
  targetDiameterCm: 110,
  timeLimitSec: 240,
  playerSpawn: { position: [0, 0, 10.5], yaw: 0 },
  bounds: { minX: -13.8, maxX: 13.8, minZ: -13.8, maxZ: 13.8, wallHeight: 3.6 },
  skyColor: '#1e1b4b',
  lighting: { ambientColor: '#c7d2fe', ambientIntensity: 1.05, sunColor: '#fde68a', sunIntensity: 1.7, sunPosition: [-9, 16, 8] },
  surfaces: [
    { id: 'ground', kind: 'floor', position: [0, -0.1, 0], size: [28, 0.2, 28], color: '#4d7c0f', materialTag: 'grass' },
    { id: 'midway', kind: 'rug', position: [0, 0.01, 2], size: [3.4, 0.02, 21], color: '#fca5a5', materialTag: 'carpet' },
    { id: 'crossing', kind: 'rug', position: [0, 0.014, -2], size: [22, 0.02, 3.2], color: '#fde68a', materialTag: 'carpet' },
    { id: 'stage', kind: 'platform', position: [8.6, 0.16, 4.6], size: [5.4, 0.32, 5.4], color: '#b45309', climbable: true, materialTag: 'walnut' },
    { id: 'stage-ramp', kind: 'ramp', position: [4.9, 0.16, 4.6], size: [2, 0.32, 2.4], color: '#f59e0b', rampDirection: '+x', climbable: true, materialTag: 'walnut' },
    { id: 'carousel', kind: 'platform', position: [-8.4, 0.12, -7.8], size: [6, 0.24, 6], color: '#7c3aed', climbable: true, materialTag: 'metal-deck' },
    { id: 'carousel-ramp', kind: 'ramp', position: [-8.4, 0.12, -3.9], size: [2.6, 0.24, 1.8], color: '#a78bfa', rampDirection: '-z', climbable: true, materialTag: 'metal-deck' },
    wall('wall-n', 0, -14, 28, 0.4),
    wall('wall-s', 0, 14, 28, 0.4),
    wall('wall-w', -14, 0, 0.4, 28),
    wall('wall-e', 14, 0, 0.4, 28),
  ],
  placements: [
    ...line('popcorn-kernel', 0, 9.4, 0, 5, 9, 0.02),
    ...line('ticket', -0.8, 9, -0.8, 4.5, 6, 0.02),
    ...line('ticket', 0.8, 9, 0.8, 4.5, 6, 0.02),
    ...ring('popcorn-kernel', 0, 2, 1, 7, 0.02),
    ...ring('candy-apple', 0, 2, 2.1, 8),
    ...ring('peanut-bag', -4.4, 6.5, 1.5, 6),
    ...ring('candy-apple', -4.4, 6.5, 0.7, 4),
    ...line('ring-bottle', 6.8, 3.2, 10.6, 3.2, 5, 0.32),
    ...line('ring-bottle', 6.8, 4.4, 10.6, 4.4, 5, 0.32),
    ...line('juggling-pin', 6.8, 6.2, 10.6, 6.2, 4, 0.32),
    ...ring('peanut-bag', 3.4, -2, 1.1, 5),
    ...ring('juggling-pin', -3.8, 0.2, 1.4, 5),
    ...ring('cotton-candy', 0, -5.6, 1.7, 6),
    ...ring('toy-drum', 5.6, -6, 1.5, 5),
    ...ring('balloon', -9.6, 2.8, 1.7, 6),
    ...ring('prize-bear', 9.8, -4.4, 1.5, 5),
    ...line('prize-bear', -3.4, 11.6, -9.4, 11.6, 4),
    ...ring('strongman-bell', 0, -9.8, 2, 4),
    ...line('strongman-bell', 4.5, 10.8, 9.5, 10.8, 3),
    at('popcorn-cart', 4.2, 0.8, 0, 0.4),
    at('popcorn-cart', -10.8, 7.2, 0, 1.4),
    at('popcorn-cart', 11.2, -0.6, 0, -1.2),
    ...ring('carousel-horse', -8.4, -8.2, 1.8, 4, 0.24),
    at('striped-tent', 9.6, -10.2, 0, 0.3),
    at('striped-tent', 3.6, -11.4, 0, 0.8),
    at('striped-tent', -11.6, 11.2, 0, 0.1),
  ],
  objectives: [{ kind: 'diameterCm', targetValue: 110, label: 'Roll up a 110 cm bundle' }],
  musicTrackId: 'onion-capers',
  packDependencies: [],
  tags: ['carnival', 'outdoor', 'night'],
  ...BASE,
});
entries.levels.push('levels/midway.json');

write('pack.json', {
  schemaVersion: '1.0.0',
  id: 'carnival',
  name: 'Moonlit Carnival',
  version: '0.4.1',
  packType: 'mixed',
  description: 'A night carnival level with 14 objects, Ringmaster Rolo, two ball skins and a music track.',
  entries,
  ...BASE,
  creditsFile: 'CREDITS.md',
});
fs.writeFileSync(
  path.join(ROOT, 'CREDITS.md'),
  '# Credits\n\nAll models, the level, the character, the ball skins and the note data of "Calliope Caper" are original work by the katamari-web contributors, released under CC0-1.0. They are generated by `scripts/generate-carnival-pack.mjs`.\n',
);
console.log(`carnival: ${Object.entries(entries).map(([k, v]) => `${v.length} ${k}`).join(', ')}`);
