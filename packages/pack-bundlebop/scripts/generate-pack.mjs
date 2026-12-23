#!/usr/bin/env node
/** Generates every data file of the Bundlebop pack. All models, levels, characters and tunes are original (CC0-1.0). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshBuilder, buildRiggedCharacterGltf } from '../../../scripts/lib/gltf-builder.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GENERATOR = 'bundlebop generator';
const BASE = { license: 'CC0-1.0', author: 'Bundlebop contributors' };
const MINT = '#a8dcc0', OAT = '#f0dfbf', DUSK = '#7f9fd1', TOMATO = '#e8553d', GOLD = '#f4b32e';
const TEAL = '#1f9e96', PLUM = '#7a4b8f', CREAM = '#fff4dc', INK = '#2b2a3d', PINK = '#f58fb0', WOOD = '#b9824f', LEAF = '#5fae57';

const entries = { objects: [], levels: [], characters: [], ballSkins: [], music: [] };
const write = (rel, data, pretty = true) => {
  const file = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, pretty ? `${JSON.stringify(data, null, 2)}\n` : JSON.stringify(data));
};
const triangles = (b) => b.parts.reduce((n, p) => n + p.positions.length / 9, 0);

/** Short helpers: B box, C cylinder or cone, S coarse ball, O octahedron. */
class Toy extends MeshBuilder {
  B(sx, sy, sz, x, y, z, color, rotZ = 0, rotY = 0) { return this.addBox(sx, sy, sz, x, y, z, color, 0.85, 0, rotY, rotZ); }
  C(top, bottom, h, x, y, z, color, segs = 6, rotZ = 0, rotY = 0) { return this.addCylinder(top, bottom, h, segs, x, y, z, color, 0.85, 0, rotZ, rotY); }
  S(r, x, y, z, color, stretch = 1) { return this.addSphere(r, 4, 6, x, y, z, color, 0.85, 0, stretch); }
  O(r, x, y, z, color, stretch = 1) { return this.addOctahedron(r, stretch, x, y, z, color, 0.85, 0); }
  /** Wheel that rolls along Z. */
  W(r, x, y, z, color = INK) { return this.C(r, r, 0.12, x, y, z, color, 8, Math.PI / 2); }
}
const t = () => new Toy();

/** Card-toy person: cone coat, coarse head, one oversized hat. Faces +Z. */
const person = (b, y, coat, hat, skin = '#d99a6c') =>
  b.C(0.09, 0.22, 0.5, 0, y + 0.25, 0, coat).S(0.15, 0, y + 0.62, 0, skin).C(0.05, 0.22, 0.16, 0, y + 0.79, 0, hat)
    .B(0.5, 0.08, 0.1, 0, y + 0.38, 0.08, coat);
const beast = (b, body, face, { h = 0.3, len = 0.6, neck = 0.12 } = {}) => {
  b.B(0.28, 0.26, len, 0, h, 0, body).B(0.24, 0.24, 0.24, 0, h + neck + 0.1, len * 0.55, face);
  for (const x of [-0.09, 0.09]) for (const z of [-len * 0.35, len * 0.35]) b.B(0.08, h, 0.08, x, h / 2, z, INK);
  return b;
};
const wheels = (b, r, x, z) => { for (const sx of [-x, x]) for (const sz of [-z, z]) b.W(r, sx, r, sz); return b; };

// id, name, size cm, points, sound, model
const OBJECTS = [
  ['button', 'Coat Button', 6, 5, 'plastic', () => t().C(0.5, 0.5, 0.16, 0, 0, 0, TEAL, 8).B(0.5, 0.05, 0.08, 0, 0.1, 0, CREAM)],
  ['thimble', 'Thimble', 7, 6, 'metal', () => t().C(0.3, 0.42, 0.7, 0, 0, 0, DUSK, 8).C(0.46, 0.46, 0.1, 0, -0.34, 0, CREAM, 8)],
  ['acorn', 'Acorn', 7, 6, 'wood', () => t().S(0.32, 0, 0, 0, WOOD, 1.2).C(0.1, 0.4, 0.2, 0, 0.26, 0, '#7d5230')],
  ['crayon', 'Stub Crayon', 9, 8, 'plastic', () => t().C(0.14, 0.14, 0.8, 0, 0, 0, TOMATO).C(0.02, 0.12, 0.24, 0, 0.52, 0, TOMATO)],
  ['plum', 'Plum', 9, 8, 'organic', () => t().S(0.45, 0, 0, 0, PLUM).B(0.06, 0.24, 0.06, 0, 0.5, 0, LEAF)],
  ['jam-jar', 'Jam Jar', 12, 12, 'glass', () => t().C(0.34, 0.34, 0.6, 0, 0, 0, TOMATO, 8).C(0.37, 0.37, 0.16, 0, 0.38, 0, CREAM, 8)],
  ['yarn', 'Yarn Ball', 13, 12, 'soft', () => t().S(0.45, 0, 0, 0, PINK).C(0.47, 0.47, 0.1, 0, 0, 0, PLUM, 8, 0.6)],
  ['snail', 'Garden Snail', 13, 16, 'organic', () => t().B(0.2, 0.12, 0.8, 0, 0.06, 0, OAT).S(0.26, 0, 0.32, -0.06, GOLD).B(0.04, 0.24, 0.04, -0.06, 0.24, 0.36, INK).B(0.04, 0.24, 0.04, 0.06, 0.24, 0.36, INK)],
  ['sandwich', 'Triangle Sandwich', 14, 14, 'soft', () => t().C(0.5, 0.5, 0.12, 0, -0.12, 0, OAT, 3).C(0.54, 0.54, 0.1, 0, 0, 0, LEAF, 3).C(0.5, 0.5, 0.12, 0, 0.12, 0, OAT, 3)],
  ['paint-tin', 'Paint Tin', 18, 18, 'metal', () => t().C(0.36, 0.36, 0.6, 0, 0, 0, CREAM).C(0.37, 0.37, 0.22, 0, 0, 0, TEAL).C(0.32, 0.32, 0.04, 0, 0.32, 0, GOLD)],
  ['toy-block', 'Wooden Block', 18, 18, 'wood', () => t().B(0.8, 0.8, 0.8, 0, 0, 0, GOLD).B(0.4, 0.4, 0.84, 0, 0, 0, TOMATO).B(0.84, 0.4, 0.4, 0, 0, 0, TEAL)],
  ['pigeon', 'Fat Pigeon', 20, 24, 'soft', () => t().S(0.32, 0, 0.32, 0, DUSK).S(0.16, 0, 0.66, 0.2, '#5d7db5').C(0, 0.06, 0.16, 0, 0.64, 0.38, GOLD, 4).B(0.24, 0.06, 0.34, 0, 0.36, -0.36, '#5d7db5')],
  ['boot', 'Lost Boot', 22, 22, 'soft', () => t().C(0.2, 0.18, 0.6, 0, 0.3, -0.1, GOLD).B(0.32, 0.22, 0.66, 0, 0.06, 0.1, GOLD).B(0.36, 0.08, 0.7, 0, -0.08, 0.1, INK)],
  ['radio', 'Pocket Radio', 24, 26, 'electronic', () => t().B(0.9, 0.55, 0.26, 0, 0, 0, TOMATO).C(0.18, 0.18, 0.06, -0.22, 0, 0.14, CREAM, 8).B(0.26, 0.1, 0.06, 0.22, 0.12, 0.14, INK).B(0.03, 0.5, 0.03, 0.36, 0.48, 0, INK, -0.3)],
  ['cat', 'Loaf Cat', 28, 34, 'soft', () => t().B(0.4, 0.34, 0.7, 0, 0.17, 0, GOLD).B(0.34, 0.28, 0.26, 0, 0.44, 0.34, GOLD).C(0, 0.09, 0.16, -0.11, 0.65, 0.34, TOMATO, 4).C(0, 0.09, 0.16, 0.11, 0.65, 0.34, TOMATO, 4).B(0.08, 0.4, 0.08, 0, 0.42, -0.34, GOLD)],
  ['flowerpot', 'Tulip Pot', 30, 30, 'ceramic', () => t().C(0.26, 0.18, 0.34, 0, 0, 0, TOMATO).C(0.03, 0.03, 0.5, 0, 0.4, 0, LEAF, 4).O(0.17, 0, 0.72, 0, PINK, 1.3).B(0.36, 0.05, 0.1, 0, 0.36, 0, LEAF, 0.5)],
  ['lunch-crate', 'Fruit Crate', 36, 38, 'wood', () => t().B(0.9, 0.36, 0.6, 0, 0, 0, WOOD).S(0.17, -0.25, 0.22, 0, TOMATO).S(0.17, 0.05, 0.22, 0.1, GOLD).S(0.17, 0.28, 0.22, -0.08, LEAF)],
  ['dog', 'Sausage Dog', 38, 46, 'soft', () => beast(t(), WOOD, '#8d5a34', { h: 0.18, len: 0.95 }).B(0.3, 0.2, 0.08, 0, 0.42, 0.44, '#6d4326')],
  ['goose', 'Bossy Goose', 42, 50, 'soft', () => t().S(0.3, 0, 0.36, 0, CREAM).C(0.07, 0.1, 0.5, 0, 0.74, 0.24, CREAM).S(0.12, 0, 1, 0.26, CREAM).B(0.09, 0.07, 0.2, 0, 0.98, 0.42, GOLD).B(0.08, 0.2, 0.08, -0.1, 0.06, 0, GOLD).B(0.08, 0.2, 0.08, 0.1, 0.06, 0, GOLD)],
  ['hydrant', 'Water Post', 50, 52, 'metal', () => t().C(0.2, 0.24, 0.7, 0, 0, 0, TEAL).S(0.2, 0, 0.38, 0, GOLD).C(0.08, 0.08, 0.6, 0, 0.1, 0, GOLD, 6, Math.PI / 2)],
  ['stool', 'Milking Stool', 52, 54, 'wood', () => t().C(0.42, 0.42, 0.12, 0, 0.3, 0, TOMATO, 8).B(0.08, 0.6, 0.08, -0.22, 0, 0.14, WOOD, 0.15).B(0.08, 0.6, 0.08, 0.22, 0, 0.14, WOOD, -0.15).B(0.08, 0.6, 0.08, 0, 0, -0.24, WOOD)],
  ['sheep', 'Card Sheep', 62, 70, 'soft', () => beast(t(), CREAM, INK, { h: 0.34, len: 0.6 }).S(0.32, 0, 0.42, -0.04, CREAM)],
  ['bin', 'Swing Bin', 70, 72, 'metal', () => t().C(0.3, 0.24, 0.8, 0, 0, 0, DUSK, 8).C(0.04, 0.32, 0.2, 0, 0.5, 0, INK, 8)],
  ['bench', 'Slat Bench', 100, 100, 'wood', () => t().B(1, 0.08, 0.34, 0, 0.1, 0, WOOD).B(1, 0.3, 0.06, 0, 0.36, -0.16, WOOD).B(0.08, 0.34, 0.32, -0.38, -0.08, 0, INK).B(0.08, 0.34, 0.32, 0.38, -0.08, 0, INK)],
  ['baker', 'Baker', 110, 130, 'soft', () => person(t(), 0, CREAM, CREAM).S(0.17, 0, 0.94, 0, CREAM)],
  ['gardener', 'Gardener', 110, 130, 'soft', () => person(t(), 0, LEAF, OAT, '#8a5a3c').B(0.05, 0.8, 0.05, 0.28, 0.4, 0.1, WOOD)],
  ['tuba-player', 'Tuba Player', 115, 140, 'metal', () => person(t(), 0, TOMATO, INK).C(0.3, 0.06, 0.5, 0.2, 0.72, 0.12, GOLD, 8, -0.4)],
  ['cow', 'Patchwork Cow', 130, 160, 'soft', () => beast(t(), CREAM, PINK, { h: 0.36, len: 0.8 }).B(0.3, 0.14, 0.3, 0, 0.45, -0.1, PLUM).C(0, 0.04, 0.16, -0.12, 0.76, 0.44, GOLD, 4).C(0, 0.04, 0.16, 0.12, 0.76, 0.44, GOLD, 4)],
  ['post-box', 'Parcel Box', 120, 125, 'metal', () => t().B(0.5, 0.8, 0.42, 0, 0, 0, PLUM).C(0.21, 0.21, 0.5, 0, 0.4, 0, PLUM, 8, Math.PI / 2).B(0.34, 0.06, 0.04, 0, 0.22, 0.22, CREAM)],
  ['fruit-stall', 'Fruit Stall', 190, 230, 'wood', () => t().B(1, 0.36, 0.5, 0, 0, 0, WOOD).B(0.05, 0.6, 0.05, -0.46, 0.46, 0, CREAM).B(0.05, 0.6, 0.05, 0.46, 0.46, 0, CREAM).B(0.36, 0.08, 0.7, -0.36, 0.8, 0, TOMATO).B(0.36, 0.08, 0.7, 0, 0.8, 0, CREAM).B(0.36, 0.08, 0.7, 0.36, 0.8, 0, TOMATO).O(0.15, -0.25, 0.26, 0, GOLD).O(0.15, 0.05, 0.26, 0, LEAF).O(0.15, 0.32, 0.26, 0, PINK)],
  ['round-tree', 'Pom-pom Tree', 220, 240, 'wood', () => t().C(0.07, 0.1, 0.6, 0, 0, 0, WOOD).S(0.36, 0, 0.55, 0, LEAF).S(0.22, 0.2, 0.82, 0.05, '#7cc46b')],
  ['cone-tree', 'Paper Pine', 240, 250, 'wood', () => t().C(0.06, 0.08, 0.3, 0, 0, 0, WOOD).C(0.08, 0.36, 0.44, 0, 0.34, 0, TEAL).C(0, 0.27, 0.44, 0, 0.7, 0, '#2fb3a4')],
  ['street-lamp', 'Tulip Lamp', 230, 220, 'metal', () => t().C(0.03, 0.05, 1.2, 0, 0, 0, INK).C(0.16, 0.05, 0.2, 0, 0.68, 0, GOLD).C(0.12, 0.14, 0.06, 0, -0.6, 0, INK)],
];
const GOOSLING = (b, x, z, s) => b.S(0.12 * s, x, 0.14 * s, z, s > 1.4 ? CREAM : GOLD).S(0.07 * s, x, 0.32 * s, z + 0.08 * s, s > 1.4 ? CREAM : GOLD).C(0, 0.04 * s, 0.1 * s, x, 0.31 * s, z + 0.17 * s, TOMATO, 4);
const MOVERS = [
  ['cyclist', 'Late Cyclist', 125, 200, 'metal', () => person(t().W(0.22, 0, 0.22, -0.34).W(0.22, 0, 0.22, 0.34).B(0.06, 0.07, 0.66, 0, 0.36, 0, TEAL).B(0.4, 0.05, 0.05, 0, 0.6, 0.32, INK), 0.4, GOLD, TOMATO)],
  ['delivery-van', 'Parcel Van', 210, 340, 'metal', () => wheels(t().B(0.56, 0.52, 0.8, 0, 0.44, -0.12, GOLD).B(0.54, 0.32, 0.3, 0, 0.32, 0.42, TOMATO).B(0.46, 0.18, 0.04, 0, 0.56, 0.3, DUSK).B(0.3, 0.3, 0.3, 0, 0.84, -0.2, WOOD), 0.13, 0.27, 0.34)],
  ['stilt-walker', 'Stilt Walker', 200, 300, 'wood', () => person(t().B(0.07, 0.9, 0.07, -0.12, 0.45, 0.08, WOOD).B(0.07, 0.9, 0.07, 0.12, 0.45, -0.08, WOOD), 0.86, PLUM, GOLD)],
  ['unicycle-juggler', 'Unicycle Juggler', 135, 240, 'plastic', () => person(t().W(0.26, 0, 0.26, 0).B(0.05, 0.3, 0.05, 0, 0.5, 0, INK), 0.56, TEAL, PINK).S(0.08, -0.3, 1.2, 0.1, TOMATO).S(0.08, 0, 1.62, 0.1, GOLD).S(0.08, 0.3, 1.2, 0.1, CREAM)],
  ['dog-walker', 'Dog Walker', 115, 190, 'soft', () => person(t(), 0, DUSK, PLUM).B(0.14, 0.14, 0.4, 0.1, 0.16, 0.6, WOOD).B(0.14, 0.14, 0.14, 0.1, 0.3, 0.82, WOOD).B(0.02, 0.02, 0.5, 0.14, 0.32, 0.36, INK)],
  ['goose-parade', 'Goose Parade', 80, 170, 'soft', () => { const b = t(); GOOSLING(b, 0, 0.5, 2); for (let i = 0; i < 2; i++) GOOSLING(b, i % 2 ? 0.08 : -0.08, 0.05 - i * 0.3, 1); return b; }],
  ['skate-cat', 'Skateboard Cat', 48, 120, 'wood', () => wheels(t().B(0.26, 0.05, 0.9, 0, 0.14, 0, TEAL), 0.07, 0.1, 0.3).B(0.24, 0.4, 0.24, 0, 0.36, 0, INK).B(0.26, 0.24, 0.24, 0, 0.66, 0.04, INK).C(0, 0.07, 0.14, -0.08, 0.84, 0.04, PINK, 4).C(0, 0.07, 0.14, 0.08, 0.84, 0.04, PINK, 4)],
  ['windup-robot', 'Wind-up Robot', 44, 110, 'electronic', () => t().B(0.5, 0.5, 0.36, 0, 0.42, 0, DUSK).B(0.4, 0.28, 0.32, 0, 0.84, 0, CREAM).B(0.28, 0.08, 0.04, 0, 0.86, 0.17, TOMATO).B(0.16, 0.2, 0.26, -0.14, 0.1, 0.04, INK).B(0.16, 0.2, 0.26, 0.14, 0.1, 0.04, INK).B(0.3, 0.12, 0.05, 0, 0.45, -0.28, GOLD)],
  ['kite-runner', 'Kite Runner', 150, 210, 'soft', () => person(t(), 0, TOMATO, TEAL, '#8a5a3c').B(0.02, 0.8, 0.02, 0.26, 0.8, 0, INK).O(0.24, 0.26, 1.36, -0.02, PINK, 1.3)],
  ['toy-train', 'Tin Train', 90, 220, 'metal', () => t().C(0.17, 0.17, 0.46, 0, 0.3, 0.3, TEAL, 8, 0, 0).B(0.32, 0.4, 0.3, 0, 0.32, 0, TOMATO).C(0.1, 0.06, 0.2, 0, 0.62, 0.32, GOLD).B(0.3, 0.24, 0.4, 0, 0.24, -0.42, GOLD).B(0.3, 0.24, 0.4, 0, 0.24, -0.88, PLUM).B(0.34, 0.1, 1.6, 0, 0.07, -0.3, INK)],
  ['paper-plane', 'Paper Plane', 46, 130, 'soft', () => t().B(0.5, 0.03, 0.7, -0.24, 0.06, 0, CREAM, 0.2).B(0.5, 0.03, 0.7, 0.24, 0.06, 0, CREAM, -0.2).B(0.04, 0.24, 0.9, 0, -0.04, 0, DUSK)],
  ['pie-waiter', 'Pie Waiter', 112, 190, 'ceramic', () => person(t(), 0, INK, CREAM).B(0.05, 0.4, 0.05, 0.24, 0.6, 0.1, INK).C(0.26, 0.2, 0.08, 0.24, 0.84, 0.1, WOOD, 8).S(0.16, 0.24, 0.9, 0.1, GOLD, 0.6)],
];
const SIZE = {};
const addObject = (kind, budget) => ([id, name, sizeCm, points, sfx, build]) => {
  const b = build();
  const max = budget(sizeCm);
  if (triangles(b) > max) throw new Error(`${id}: ${triangles(b)} triangles, budget ${max}`);
  SIZE[id] = sizeCm;
  const gltf = `models/${id}.gltf`;
  write(gltf, b.toGltf(id, sizeCm / 100, true, GENERATOR), false);
  write(`objects/${id}.json`, {
    schemaVersion: '1.0.0', id: `bundlebop:${id}`, name, category: kind, sizeCm,
    weightGrams: Math.max(1, Math.round(sizeCm ** 2.4 / 6)), points,
    model: { gltf, scale: 1, collider: 'box' },
    sounds: { pickup: `pickup_${sfx}`, bump: `bump_${sfx}`, drop: `drop_${sfx}`, sfxCategory: sfx },
    tags: [kind], ...BASE,
  });
  entries.objects.push(`objects/${id}.json`);
};
OBJECTS.forEach(addObject('prop', (sizeCm) => (sizeCm < 20 ? 80 : 150)));
MOVERS.forEach(addObject('mover', () => 300));

// === The Mending Crew ===
const limb = (color, end) => ({
  arm: () => t().B(0.09, 0.09, 0.3, 0, 0, 0.15, color).B(0.13, 0.13, 0.12, 0, 0, 0.33, end),
  leg: () => t().B(0.1, 0.24, 0.1, 0, -0.12, 0, color).B(0.16, 0.1, 0.24, 0, -0.25, 0.04, end),
});
const fringe = () => { const b = t(); for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; b.B(0.2, 0.52, 0.07, Math.sin(a) * 0.27, 0.2, Math.cos(a) * 0.27, i % 2 ? CREAM : PINK, 0, a); } return b; };
const eyes = (b, y, z, gap = 0.08) => b.B(0.06, 0.09, 0.03, -gap, y, z, INK).B(0.06, 0.09, 0.03, gap, y, z, INK);
const CREW = [
  ['mopsy', 'Mopsy', PINK, 26, 'A walking mop who tidies the world by rolling all of it into one place.', limb(PLUM, GOLD),
    () => fringe(), () => eyes(t().C(0.1, 0.3, 0.2, 0, 0.06, 0, PINK, 8), 0.03, 0.28).C(0.04, 0.04, 0.42, 0, 0.36, 0, WOOD).S(0.08, 0, 0.6, 0, TEAL), 'swing'],
  ['kettle', 'Kettle', TEAL, 25, 'A small boiler with a big temper. The lid jumps when the bundle grows.', limb(INK, TOMATO),
    () => eyes(t().C(0.24, 0.32, 0.44, 0, 0.22, 0, TEAL, 8).C(0.33, 0.33, 0.06, 0, 0.06, 0, GOLD, 8).C(0.22, 0.24, 0.16, 0, 0.56, 0, TEAL, 8), 0.58, 0.23, 0.12).B(0.09, 0.09, 0.26, 0, 0.52, 0.32, GOLD),
    // Only the lid is the head, so it can hop on its own.
    () => t().C(0.06, 0.27, 0.12, 0, 0.24, 0, TOMATO, 8).S(0.07, 0, 0.34, 0, CREAM), 'hop'],
  ['twill', 'Twill', GOLD, 30, 'A folded kite who is always in a hurry and never quite on the ground.', limb(TEAL, INK),
    () => t().O(0.26, 0, 0.24, 0, GOLD, 1.25).B(0.1, 0.1, 0.3, 0, 0.1, -0.3, TOMATO).B(0.1, 0.1, 0.3, 0.06, 0.06, -0.56, CREAM).B(0.1, 0.1, 0.3, -0.04, 0.02, -0.82, TOMATO),
    () => eyes(t().O(0.24, 0, 0.18, 0, TOMATO, 1.5), 0.18, 0.2, 0.06), 'lean'],
  ['bobbin', 'Bobbin', PLUM, 24, 'A thread spool who keeps the crew together and counts everything twice.', limb(WOOD, INK),
    () => t().C(0.3, 0.3, 0.08, 0, 0.04, 0, WOOD, 8).C(0.23, 0.23, 0.36, 0, 0.24, 0, PLUM, 8).C(0.3, 0.3, 0.08, 0, 0.44, 0, WOOD, 8),
    () => eyes(t().S(0.17, 0, 0.12, 0, OAT), 0.14, 0.16, 0.07).B(0.03, 0.44, 0.03, 0.05, 0.42, 0, DUSK, -0.25), 'twist'],
];
for (const [id, name, accentColor, heightCm, bio, l, torso, head, walk] of CREW) {
  const rig = { hipY: 0.3, neckY: 0.5, shoulderX: 0.27, shoulderY: 0.3, hipX: 0.11, torso: torso(), head: head(), leftArm: l.arm(), rightArm: l.arm(), leftLeg: l.leg(), rightLeg: l.leg() };
  const total = ['torso', 'head', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'].reduce((n, k) => n + triangles(rig[k]), 0);
  if (total > 300) throw new Error(`${id}: ${total} triangles, budget 300`);
  write(`models/${id}.gltf`, buildRiggedCharacterGltf(id, heightCm / 100, rig, GENERATOR), false);
  write(`characters/${id}.json`, { schemaVersion: '1.0.0', id: `bundlebop:${id}`, name, rigStyle: 'stiff', walk, heightCm, model: { gltf: `models/${id}.gltf`, scale: 1 }, accentColor, bio, ...BASE });
  entries.characters.push(`characters/${id}.json`);
}

// === Quilted ball: a round core in panels, with button pegs in a spiral ===
const ball = t();
ball.addSphere(0.9, 14, 20, 0, 0, 0, CREAM, 0.9, 0);
const core = ball.parts.pop();
const panels = { [CREAM]: { positions: [], normals: [] }, [TOMATO]: { positions: [], normals: [] } };
for (let i = 0; i < core.positions.length; i += 9) {
  const [x, y, z] = [0, 1, 2].map((k) => (core.positions[i + k] + core.positions[i + 3 + k] + core.positions[i + 6 + k]) / 3);
  const odd = (Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * 5) + (y > 0 ? 1 : 0)) % 2;
  const p = panels[odd ? TOMATO : CREAM];
  p.positions.push(...core.positions.slice(i, i + 9));
  p.normals.push(...core.normals.slice(i, i + 9));
}
for (const [color, p] of Object.entries(panels)) ball.parts.push({ ...p, color, roughness: 0.9, metallic: 0 });
for (let i = 0; i < 24; i++) {
  const y = 1 - (2 * (i + 0.5)) / 24, r = Math.sqrt(1 - y * y), a = i * 2.39996;
  ball.O(0.17, Math.cos(a) * r * 0.9, y * 0.9, Math.sin(a) * r * 0.9, i % 2 ? TEAL : GOLD, 1);
}
if (triangles(ball) > 900) throw new Error(`ball: ${triangles(ball)} triangles`);
write('models/quilt-ball.gltf', ball.toGltf('quilt_ball', 2, true, GENERATOR), false);
write('ball-skins/quilt-ball.json', { schemaVersion: '1.0.0', id: 'bundlebop:quilt-ball', name: 'Quilt Bundle', shape: 'custom', primaryColor: CREAM, accentColor: TOMATO, model: { gltf: 'models/quilt-ball.gltf' }, ...BASE });
entries.ballSkins.push('ball-skins/quilt-ball.json');

// === Tunes, composed as chord walks from a seed ===
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
const tune = (id, title, bpm, seed, leadWave, chords) => {
  const rand = rng(seed);
  const lead = [], bass = [];
  chords.forEach((c) => {
    for (let s = 0; s < 4; s++) {
      lead.push(s === 0 || rand() < 0.62 ? c[Math.floor(rand() * 3)] + 12 + (rand() < 0.2 ? 2 : 0) : 0);
      bass.push(s === 0 ? c[0] - 12 : s === 2 ? c[2] - 12 : 0);
    }
  });
  write(`music/${id}.json`, { schemaVersion: '1.0.0', id: `bundlebop:${id}`, title, artist: 'Bundlebop workshop synth', bpm, stepDiv: 2, leadWave, bassWave: 'triangle', lead, bass, chords, ...BASE });
  entries.music.push(`music/${id}.json`);
};
tune('buttonhook-bustle', 'Buttonhook Bustle', 132, 11, 'square', [[62, 66, 69], [67, 71, 74], [64, 67, 71], [57, 61, 64], [62, 66, 69], [59, 62, 66], [67, 71, 74], [57, 61, 64]]);
tune('gingham-hill', 'Gingham Hill', 108, 29, 'triangle', [[65, 69, 72], [62, 65, 69], [58, 62, 65], [60, 64, 67], [65, 69, 72], [57, 60, 64], [58, 62, 65], [60, 64, 67]]);
tune('under-the-blanket', 'Under the Blanket', 120, 47, 'sine', [[60, 64, 67], [57, 60, 64], [62, 65, 69], [67, 71, 74], [64, 67, 71], [57, 60, 64], [65, 69, 72], [67, 71, 74]]);

// === Levels ===
const r2 = (n) => Number(n.toFixed(2));
const box = (kind, id, x, z, sx, sz, top, color, extra = {}) => ({ id, kind, position: [x, r2(top / 2), z], size: [sx, top, sz], color, ...extra });
const deck = (id, x, z, sx, sz, top, color, extra) => box('platform', id, x, z, sx, sz, top, color, { climbable: true, ...extra });
/** Wedge from height y0 to y1. */
const ramp = (id, x, z, sx, sz, y0, y1, dir, color) => ({ id, kind: 'ramp', position: [x, r2((y0 + y1) / 2), z], size: [sx, r2(y1 - y0), sz], color, rampDirection: dir, climbable: true });
const pad = (id, x, z, size, speed, color = PINK) => box('launcher', id, x, z, size, size, 0.12, color, { launchSpeedMps: speed });
const rect = (w, d) => [[0, 0, 0], [w, 0, 0], [w, 0, d], [0, 0, d]];
const topAt = (surfaces, x, z) => {
  let best = { y: 0, kind: 'floor' };
  for (const s of surfaces) {
    if (!['rug', 'platform', 'ramp', 'launcher'].includes(s.kind)) continue;
    if (Math.abs(x - s.position[0]) > s.size[0] / 2 || Math.abs(z - s.position[2]) > s.size[2] / 2) continue;
    const y = s.position[1] + s.size[1] / 2;
    if (y >= best.y) best = { y, kind: s.motion ? 'carrier' : s.kind };
  }
  return best;
};

function level({ id, name, description, seed, half, colors, surfaces, movers, landmarks, mix, count, music, briefing, order, sky, light }) {
  const rand = rng(seed);
  const wall = (n, x, z, sx, sz) => ({ id: n, kind: 'wall', position: [x, 1.2, z], size: [sx, 2.4, sz], color: colors.wall });
  const all = [
    { id: 'ground', kind: 'floor', position: [0, -0.1, 0], size: [half * 2, 0.2, half * 2], color: colors.floor },
    ...surfaces,
    wall('wall-n', 0, -half - 0.2, half * 2, 0.4), wall('wall-s', 0, half + 0.2, half * 2, 0.4),
    wall('wall-w', -half - 0.2, 0, 0.4, half * 2), wall('wall-e', half + 0.2, 0, 0.4, half * 2),
  ];
  const placements = [], used = [{ x: 0, z: half - 3, r: 1 }];
  const put = (objectId, x, z, extra = {}) => placements.push({ objectId: `bundlebop:${objectId}`, position: [r2(x), r2(extra.y ?? topAt(all, x, z).y), r2(z)], rotationY: r2(rand() * 6.28), ...(extra.motion ? { motion: extra.motion } : {}) });
  for (const [obj, x, z] of landmarks) { put(obj, x, z); used.push({ x, z, r: SIZE[obj] / 200 }); }
  for (const [obj, x, z, points, speedMps, style, y = 0] of movers) put(obj, x, z, { y, motion: { points, speedMps, phase: r2(rand()), style } });
  const trail = ['button', 'plum', 'acorn', 'crayon', 'thimble', 'yarn', 'jam-jar', 'sandwich'];
  for (let i = 0; i < 60; i++) {
    const arm = i % 5, step = 1.3 + Math.floor(i / 5) * 0.42;
    const a = -Math.PI / 2 + (arm - 2) * 0.5 + (arm === 2 ? 0 : Math.sin(step * 1.4) * 0.16);
    const x = Math.cos(a) * step, z = half - 3 + Math.sin(a) * step, obj = trail[(arm * 3 + Math.floor(i / 5)) % trail.length], r = SIZE[obj] / 200;
    if (['ramp', 'launcher', 'carrier'].includes(topAt(all, x, z).kind) || used.some((u) => u.r < 1 && Math.hypot(u.x - x, u.z - z) < u.r + r)) continue;
    put(obj, x, z);
    used.push({ x, z, r });
  }
  const kinds = mix.flatMap(([obj, weight]) => Array(weight).fill(obj));
  for (let tries = 0; placements.length < count && tries < 60000; tries++) {
    const obj = kinds[Math.floor(rand() * kinds.length)];
    const r = SIZE[obj] / 200;
    const x = (rand() * 2 - 1) * (half - r - 0.3), z = (rand() * 2 - 1) * (half - r - 0.3);
    if (['ramp', 'launcher', 'carrier'].includes(topAt(all, x, z).kind)) continue;
    // Nothing larger than the start ball stands in the first 9 m of the start lane.
    if (r > 0.14 && Math.abs(x) < r + 0.5 && z < half - 2 && z > half - 12) continue;
    if (used.some((u) => Math.hypot(u.x - x, u.z - z) < u.r + r + 0.06)) continue;
    // The whole footprint must stand on one height.
    const y = topAt(all, x, z).y;
    if ([[r, 0], [-r, 0], [0, r], [0, -r]].some(([dx, dz]) => topAt(all, x + dx, z + dz).y !== y)) continue;
    put(obj, x, z);
    used.push({ x, z, r });
  }
  if (placements.length < count) throw new Error(`${id}: only ${placements.length} of ${count} placements fit`);
  if (new Set(movers.map((m) => m[0])).size < 10) throw new Error(`${id}: fewer than 10 mover kinds`);
  write(`levels/${id}.json`, {
    schemaVersion: '1.0.0', id: `bundlebop:${id}`, name, description, startDiameterCm: 30, targetDiameterCm: 170, timeLimitSec: 300,
    playerSpawn: { position: [0, 0, half - 3], yaw: 0 }, bounds: { minX: -half, maxX: half, minZ: -half, maxZ: half, wallHeight: 2.4 },
    skyColor: sky, lighting: { ambientColor: '#ffffff', ambientIntensity: 1.5, sunColor: light, sunIntensity: 1.8, sunPosition: [10, 20, 12] },
    surfaces: all, placements, objectives: [{ kind: 'diameterCm', targetValue: 170, label: 'Roll a 170 cm bundle' }],
    story: { chapter: order, order, musicTrackId: `bundlebop:${music}`, briefing, successLine: 'Good bundle. The workshop can work with this.', retryLine: 'Loose stitching. Roll it again.' },
    packDependencies: [], tags: ['bundlebop'], ...BASE,
  });
  entries.levels.push(`levels/${id}.json`);
  console.log(`${id}: ${placements.length} placements, ${movers.length} movers, ${surfaces.length} set surfaces`);
}
const small = [['button', 9], ['thimble', 7], ['acorn', 6], ['crayon', 7], ['plum', 6], ['jam-jar', 7], ['yarn', 7], ['snail', 5], ['sandwich', 6]];
const medium = [['paint-tin', 6], ['toy-block', 6], ['pigeon', 6], ['boot', 5], ['radio', 4], ['cat', 5], ['flowerpot', 5], ['lunch-crate', 4], ['dog', 4], ['goose', 4]];

level({
  id: 'buttonhook-city', order: 1, name: 'Buttonhook City', seed: 101, half: 16, count: 760, music: 'buttonhook-bustle', sky: '#bfe3ee', light: '#fff1d0',
  description: 'Stacked roofs, crowded stalls and a tram that never stops. Take the plank ramps up and the awning back down.',
  briefing: ['The workshop needs a city, and this one is lying around in pieces.', 'Start in the market. Ride the tram, then climb the roofs.'],
  colors: { floor: '#d9cfc0', wall: DUSK },
  surfaces: [
    box('rug', 'main-street', 0, 0, 3.6, 32, 0.02, '#8d93a8'), box('rug', 'cross-street', 0, 2, 32, 3.2, 0.03, '#8d93a8'),
    deck('roof-low', -9, -4, 6, 5, 1, TOMATO), ramp('plank-a', -9, 0, 2.4, 3, 0, 1, '-z', WOOD),
    deck('roof-mid', -9, -10.5, 6, 5, 2, GOLD), ramp('plank-b', -9, -7.25, 2.2, 1.5, 1, 2, '-z', WOOD),
    deck('roof-high', -2.6, -12.5, 4, 5, 2.8, TEAL), ramp('plank-c', -5.3, -12, 1.4, 2.2, 2, 2.8, '+x', WOOD),
    deck('arcade', 9, -8, 7, 6, 1.4, PLUM), ramp('arcade-ramp', 9, -3.4, 2.6, 3.2, 0, 1.4, '-z', WOOD),
    deck('plaza', 10, 10, 7, 6, 0.5, OAT), ramp('plaza-ramp', 5.4, 10, 2.2, 3, 0, 0.5, '+x', WOOD),
    pad('awning', 4, -13.5, 2, 8.5), pad('awning-2', -14, 6, 1.8, 7.5),
    deck('tram', -13, 2, 2.6, 1.8, 0.22, CREAM, { motion: { points: [[0, 0, 0], [26, 0, 0]], speedMps: 1.6, style: 'roll' } }),
  ],
  movers: [
    ['cyclist', -1.2, -9, rect(2.4, 22), 2.6, 'roll'], ['cyclist', -14, 1.7, rect(28, 1.7), 2.9, 'roll'],
    ['delivery-van', -1, -8.4, rect(2, 17.4), 2.2, 'roll'], ['delivery-van', 3.4, -4.2, rect(2, 5), 1.4, 'roll'],
    ['stilt-walker', -13, 8, rect(6, 5), 0.8, 'walk'], ['unicycle-juggler', 3, 5, rect(3, 3), 1.3, 'roll'], ['dog-walker', -6, 5, rect(4, 3), 0.9, 'walk'],
    ['pie-waiter', 8, 8.4, rect(3, 2.6), 0.9, 'walk', 0.5], ['skate-cat', -4, 8, rect(3, 5), 1.9, 'roll'], ['windup-robot', 6.5, -9.8, rect(4, 3), 0.6, 'hop', 1.4],
    ['goose-parade', -12, 13, rect(9, 1.5), 0.7, 'walk'], ['kite-runner', 4, 13.6, rect(9, 1), 1.7, 'walk'], ['paper-plane', -10, -8, rect(18, 14), 2.8, 'fly', 3.4],
    ['toy-train', -11, -5.4, rect(3.6, 2.4), 0.9, 'roll', 1],
  ],
  landmarks: [['fruit-stall', -4, 4.6], ['fruit-stall', 4.4, 4.8], ['fruit-stall', 7.4, 5.6], ['street-lamp', -2.4, 7], ['street-lamp', 2.4, -2], ['street-lamp', -2.4, -6], ['post-box', 2.8, 8], ['tuba-player', 11.6, 11.6], ['round-tree', 13.8, 4.6], ['round-tree', -14, 13.6]],
  mix: [...small, ...medium, ['hydrant', 3], ['stool', 3], ['bin', 3], ['bench', 2], ['baker', 3], ['post-box', 1], ['tuba-player', 1]],
});
level({
  id: 'picnic-park', order: 2, name: 'Picnic Park', seed: 202, half: 17, count: 780, music: 'gingham-hill', sky: '#cfeefa', light: '#fff6da',
  description: 'A terraced hill, a treehouse deck and a pond ferry. Everybody brought lunch and nobody is watching it.',
  briefing: ['Picnic day. Everything worth having is on the grass.', 'Roll up the hill, then use the seesaw to reach the treehouse.'],
  colors: { floor: MINT, wall: LEAF },
  surfaces: [
    box('rug', 'path-ns', 0, 3, 2.4, 28, 0.02, OAT), box('rug', 'path-ew', 0, 4, 34, 2.2, 0.03, OAT), box('rug', 'pond', 9.5, 10.5, 11, 7, 0.02, DUSK), box('rug', 'gingham', -8, 11, 5, 4, 0.04, TOMATO),
    deck('hill-1', -8, -8, 14, 13, 0.7, '#8fce9f'), deck('hill-2', -8.6, -9, 9.5, 9, 1.4, '#7cc28e'), deck('hill-3', -9, -9.6, 5, 5, 2.1, '#69b57c'),
    ramp('hill-ramp-1', -6, 0, 3, 3, 0, 0.7, '-z', WOOD), ramp('hill-ramp-2', -6, -3.5, 2.6, 2, 0.7, 1.4, '-z', WOOD), ramp('hill-ramp-3', -9, -6.1, 2.2, 2, 1.4, 2.1, '-z', WOOD),
    deck('treehouse', 10, -11, 6, 5, 2.4, WOOD), pad('seesaw', 10, -6.6, 2, 9, GOLD), ramp('treehouse-ramp', 5, -11, 4, 2.2, 0, 2.4, '+x', '#d5a06b'),
    deck('bandstand', 8, -1.4, 4.4, 4, 0.5, PINK), ramp('bandstand-ramp', 4.8, -1.4, 2, 2.4, 0, 0.5, '+x', WOOD), pad('seesaw-2', -14.6, 7.6, 1.8, 7.5, GOLD),
    deck('ferry', 6, 10.5, 2.4, 2.2, 0.2, CREAM, { motion: { points: [[0, 0, 0], [7, 0, 0]], speedMps: 0.9, style: 'roll' } }),
  ],
  movers: [
    ['goose-parade', 5, 8, rect(9, 5), 0.8, 'walk'], ['goose-parade', -13, 9, rect(3, 5), 0.7, 'walk'], ['dog-walker', -14, 3.2, rect(28, 1.6), 1, 'walk'], ['cyclist', -0.6, -9, rect(1.6, 22), 2.7, 'roll'],
    ['kite-runner', -14.4, -4, rect(1.2, 1.6), 1.2, 'walk', 0.7], ['unicycle-juggler', 6.8, -2.4, rect(2.4, 2), 1.1, 'roll', 0.5], ['stilt-walker', 2.4, 6, rect(2, 8), 0.8, 'walk'],
    ['skate-cat', -4, 6, rect(2, 7), 1.8, 'roll'], ['paper-plane', -12, -10, rect(22, 16), 2.6, 'fly', 3.2], ['windup-robot', -9.6, 9.8, rect(3, 2.4), 0.6, 'hop', 0.04],
    ['pie-waiter', -5, 13.4, rect(3.5, 1.4), 0.9, 'walk'], ['toy-train', 8.2, -12.6, rect(3.4, 3), 0.8, 'roll', 2.4], ['delivery-van', 13.8, -5, rect(1.6, 8), 1.3, 'roll'],
  ],
  landmarks: [['round-tree', -3, 2], ['round-tree', 3.4, 2], ['round-tree', 15, 2], ['cone-tree', -9, -9.6], ['cone-tree', 2.6, -14.8], ['cone-tree', 15, -15], ['round-tree', -15, 14.8], ['tuba-player', 8, -1.4], ['fruit-stall', 2.8, 14.6], ['cow', -13.4, -5]],
  mix: [...small, ...medium, ['goose', 3], ['stool', 2], ['sheep', 4], ['bench', 2], ['gardener', 3], ['cow', 2], ['flowerpot', 5]],
});
level({
  id: 'pillowfort-room', order: 3, name: 'Pillowfort Room', seed: 303, half: 14, count: 700, music: 'under-the-blanket', sky: '#f7dfe6', light: '#ffe9c4',
  description: 'Bed, desk and shelves, seen from the carpet. Book stairs go up, mattress springs go further up.',
  briefing: ['Bedtime was an hour ago. The floor is still busy.', 'Climb the books to the bed. The mattress does the rest.'],
  colors: { floor: '#e6c79c', wall: '#f3b9c6' },
  surfaces: [
    box('rug', 'round-rug', 0, 3, 9, 8, 0.03, DUSK), box('rug', 'rug-patch', 0, 3, 5, 4.4, 0.05, CREAM),
    deck('book-1', -4, -5, 2.6, 3, 0.4, TOMATO), deck('book-2', -6.2, -5, 2.4, 3, 0.8, TEAL), deck('bed', -10.4, -7.4, 6.4, 12, 1.2, CREAM), ramp('book-ramp', -2, -5, 1.6, 2.6, 0, 0.4, '+x', GOLD), ramp('book-ramp-2', -4.4, -8.6, 5.2, 2, 0, 1.2, '-x', GOLD),
    deck('pillow', -10.4, -12, 5, 2.4, 1.8, PINK), pad('spring-bed', 1.6, -11.6, 2, 8.6, PLUM),
    deck('desk', 9.4, -9.4, 7, 6, 2.6, WOOD), ramp('ruler-ramp', 9.4, -3.6, 2, 5.8, 0, 2.6, '-z', GOLD), deck('shelf', 12, 6, 3.4, 9, 1.4, TEAL), ramp('shelf-ramp', 8.7, 8, 3.2, 2.2, 0, 1.4, '+x', GOLD),
    deck('fort', -9.6, 9.4, 6, 5, 0.7, PLUM), ramp('fort-ramp', -5.4, 9.4, 2.6, 2.8, 0, 0.7, '-x', GOLD), pad('spring-fort', -12.4, 3.4, 1.8, 7.4, PLUM),
    deck('tea-tray', -3, -1.6, 2.2, 2, 0.18, GOLD, { motion: { points: [[0, 0, 0], [9, 0, 0]], speedMps: 1.1, style: 'roll' } }),
  ],
  movers: [
    ['toy-train', -4, -0.2, rect(8, 6.6), 1.4, 'roll', 0.03], ['toy-train', 7, -11.4, rect(4.6, 3.6), 1, 'roll', 2.6], ['windup-robot', -2, 8.4, rect(4, 3), 0.7, 'hop'], ['windup-robot', -12, 8, rect(4, 2.6), 0.6, 'hop', 0.7],
    ['skate-cat', 5.6, -2, rect(1.4, 9), 1.8, 'roll'], ['paper-plane', -9, -9, rect(17, 16), 2.6, 'fly', 3], ['cyclist', -11, 13, rect(20, 0.6), 1.8, 'roll'], ['unicycle-juggler', 1, 1.6, rect(2.4, 3), 1.2, 'roll', 0.05],
    ['goose-parade', -12, -10, rect(3.4, 6), 0.7, 'walk', 1.2], ['stilt-walker', 4, 10.6, rect(3, 1.6), 0.7, 'walk'], ['delivery-van', -6.4, 1.4, rect(1.4, 5), 1.2, 'roll'], ['kite-runner', -1.8, -9.4, rect(2.6, 3), 1.2, 'walk'], ['pie-waiter', 11, 3, rect(1.6, 6), 0.8, 'walk', 1.4],
  ],
  landmarks: [['cow', -10, 9.6], ['street-lamp', 12.4, -7.4], ['stool', 6.6, 5.4], ['fruit-stall', 3.4, -6.6], ['tuba-player', -8.6, -6]],
  mix: [...small, ['crayon', 6], ['toy-block', 12], ...medium, ['yarn', 5], ['stool', 2], ['sheep', 3], ['cow', 1], ['baker', 1], ['radio', 3]],
});

write('pack.json', { schemaVersion: '1.0.0', id: 'bundlebop', name: 'Bundlebop', version: '0.6.0', packType: 'mixed', description: `The Mending Crew, the Quilt Bundle, ${entries.objects.length} low-poly objects, three dense levels and three tunes.`, entries, ...BASE, creditsFile: 'CREDITS.md' });

// === src/index.ts and the bundled models ===
const TYPES = { objects: 'KatamariObjectDef', levels: 'KatamariLevelDef', characters: 'KatamariCharacterDef', ballSkins: 'KatamariBallSkinDef', music: 'KatamariMusicDef' };
const models = Object.fromEntries(fs.readdirSync(path.join(ROOT, 'models')).sort().map((f) => [`models/${f}`, JSON.parse(fs.readFileSync(path.join(ROOT, 'models', f), 'utf8'))]));
write('src/gltf-assets.json', models, false);
const imports = [], lists = [];
for (const [kind, files] of Object.entries(entries)) {
  const names = files.map((f, i) => { imports.push(`import ${kind}${i} from '../${f}' with { type: 'json' };`); return `${kind}${i}`; });
  lists.push(`const ${kind} = [${names.join(', ')}] as unknown as readonly ${TYPES[kind]}[];`);
}
fs.writeFileSync(path.join(ROOT, 'src/index.ts'), `// Generated by scripts/generate-pack.mjs. Do not edit.
import type { KatamariPackManifest, ${Object.values(TYPES).join(', ')} } from '@jeffscottward/katamari-schema';
import manifest from '../pack.json' with { type: 'json' };
import gltfAssets from './gltf-assets.json' with { type: 'json' };
${imports.join('\n')}

${lists.join('\n')}

export const BUNDLEBOP_LEVELS = levels;
export const BUNDLEBOP_PACK = {
  manifest: manifest as KatamariPackManifest,
  objects,
  levels,
  characters,
  ballSkins,
  music,
  gltfAssets: gltfAssets as unknown as Record<string, Record<string, unknown>>,
};
`);
fs.writeFileSync(path.join(ROOT, 'CREDITS.md'), '# Credits\n\nAll models, characters, levels and tunes in this pack are original work, released under CC0-1.0.\nThey are generated by `scripts/generate-pack.mjs`.\n');
fs.writeFileSync(path.join(ROOT, 'src/meta.ts'), `// Generated by scripts/generate-pack.mjs. Do not edit.
/** Character IDs without models, for the score server. */
export const BUNDLEBOP_CHARACTER_IDS: readonly string[] = ${JSON.stringify(CREW.map(([id]) => `bundlebop:${id}`))};
`);
console.log(Object.entries(entries).map(([k, v]) => `${v.length} ${k}`).join(', '));
