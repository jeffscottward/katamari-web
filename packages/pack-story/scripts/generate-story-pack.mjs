#!/usr/bin/env node
/**
 * Deterministic generator for @jeffscottward/katamari-pack-story:
 * Produces 100% original CC0-1.0 low-poly GLTF 2.0 assets:
 *  - 3 rigged characters (Prism Scout, Orbit Sprout, Nebula Knight)
 *  - 3 power-up artifacts (Star Magnet, Hyper Bolt, Mega Bloom)
 *  - 5 video-game nod easter eggs (Mystery Question Cube, Emerald Chaos Gem,
 *    Weighted Heart Cube, Voxel Relic Blade, Golden Tri-Shard)
 *  - 10 themed garden & night-market collectibles
 *  - 3 story campaign levels (Sunbeam Study, Clover Courtyard, Starlight Night Market)
 *  - pack.json, CREDITS.md, src/gltf-assets.json, src/index.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshBuilder, buildRiggedCharacterGltf } from '../../../scripts/lib/gltf-builder.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACK_ROOT = path.resolve(__dirname, '..');

for (const sub of ['objects', 'models', 'characters', 'levels', 'src']) {
  fs.mkdirSync(path.join(PACK_ROOT, sub), { recursive: true });
}

const CHARACTER_SPECS = [
  {
    id: 'prism-scout',
    name: 'Prism Scout',
    rigStyle: 'stiff',
    heightCm: 27,
    accentColor: '#22d3ee',
    bio: 'Diamond-crested sky surveyor who maps every unexplored tile in crisp cyan.',
    buildRig: () => ({
      hipY: 0.3,
      neckY: 0.48,
      shoulderX: 0.24,
      shoulderY: 0.34,
      hipX: 0.11,
      torso: new MeshBuilder()
        .addCylinder(0.2, 0.25, 0.46, 6, 0, 0.23, 0, '#e2e8f0', 0.45)
        .addBox(0.32, 0.12, 0.24, 0, 0.36, 0, '#0ea5e9', 0.4)
        .addCylinder(0.24, 0.24, 0.07, 6, 0, 0.08, 0, '#facc15', 0.3, 0.5),
      head: new MeshBuilder()
        .addOctahedron(0.24, 1.0, 0, 0.22, 0, '#22d3ee', 0.3, 0.2)
        .addBox(0.26, 0.11, 0.12, 0, 0.2, 0.18, '#0f172a', 0.2, 0.4)
        .addOctahedron(0.08, 1.4, 0, 0.5, 0, '#facc15', 0.25, 0.5),
      leftArm: new MeshBuilder()
        .addBox(0.1, 0.1, 0.36, 0, 0, 0.18, '#38bdf8', 0.5)
        .addBox(0.11, 0.11, 0.1, 0, 0, 0.36, '#f8fafc', 0.45),
      rightArm: new MeshBuilder()
        .addBox(0.1, 0.1, 0.36, 0, 0, 0.18, '#38bdf8', 0.5)
        .addBox(0.11, 0.11, 0.1, 0, 0, 0.36, '#f8fafc', 0.45),
      leftLeg: new MeshBuilder()
        .addBox(0.1, 0.28, 0.12, 0, -0.14, 0, '#0f172a', 0.6)
        .addBox(0.12, 0.07, 0.18, 0, -0.265, 0.03, '#22d3ee', 0.4),
      rightLeg: new MeshBuilder()
        .addBox(0.1, 0.28, 0.12, 0, -0.14, 0, '#0f172a', 0.6)
        .addBox(0.12, 0.07, 0.18, 0, -0.265, 0.03, '#22d3ee', 0.4),
    }),
  },
  {
    id: 'orbit-sprout',
    name: 'Orbit Sprout',
    rigStyle: 'stiff',
    heightCm: 25,
    accentColor: '#fb7185',
    bio: 'Cheerful twin-leaf botanical roller who loves courtyard clovers and shiny relics.',
    buildRig: () => ({
      hipY: 0.29,
      neckY: 0.46,
      shoulderX: 0.24,
      shoulderY: 0.33,
      hipX: 0.11,
      torso: new MeshBuilder()
        .addSphere(0.25, 6, 8, 0, 0.23, 0, '#facc15', 0.55)
        .addCylinder(0.23, 0.26, 0.26, 8, 0, 0.16, 0, '#fb7185', 0.6),
      head: new MeshBuilder()
        .addSphere(0.24, 6, 10, 0, 0.22, 0, '#fecdd3', 0.5)
        .addBox(0.06, 0.06, 0.04, -0.08, 0.23, 0.23, '#1e293b', 0.3)
        .addBox(0.06, 0.06, 0.04, 0.08, 0.23, 0.23, '#1e293b', 0.3)
        .addBox(0.24, 0.07, 0.11, -0.13, 0.48, 0, '#4ade80', 0.55, 0.02, 0, 0.45)
        .addBox(0.24, 0.07, 0.11, 0.13, 0.48, 0, '#22c55e', 0.55, 0.02, 0, -0.45),
      leftArm: new MeshBuilder()
        .addBox(0.1, 0.1, 0.34, 0, 0, 0.17, '#fda4af', 0.55)
        .addSphere(0.065, 5, 8, 0, 0, 0.35, '#fef08a', 0.5),
      rightArm: new MeshBuilder()
        .addBox(0.1, 0.1, 0.34, 0, 0, 0.17, '#fda4af', 0.55)
        .addSphere(0.065, 5, 8, 0, 0, 0.35, '#fef08a', 0.5),
      leftLeg: new MeshBuilder()
        .addBox(0.1, 0.27, 0.12, 0, -0.135, 0, '#9f1239', 0.65)
        .addBox(0.12, 0.07, 0.17, 0, -0.255, 0.03, '#facc15', 0.5),
      rightLeg: new MeshBuilder()
        .addBox(0.1, 0.27, 0.12, 0, -0.135, 0, '#9f1239', 0.65)
        .addBox(0.12, 0.07, 0.17, 0, -0.255, 0.03, '#facc15', 0.5),
    }),
  },
  {
    id: 'nebula-knight',
    name: 'Nebula Knight',
    rigStyle: 'articulated',
    heightCm: 28,
    accentColor: '#a78bfa',
    bio: 'Smooth-striding starlight paladin with horned helm and articulated armored joints.',
    buildRig: () => ({
      hipY: 0.31,
      neckY: 0.49,
      shoulderX: 0.26,
      shoulderY: 0.36,
      hipX: 0.12,
      torso: new MeshBuilder()
        .addBox(0.42, 0.46, 0.28, 0, 0.23, 0, '#4f46e5', 0.38, 0.45)
        .addBox(0.46, 0.09, 0.32, 0, 0.07, 0, '#f59e0b', 0.3, 0.6)
        .addBox(0.36, 0.42, 0.06, 0, 0.2, -0.17, '#7c3aed', 0.7),
      head: new MeshBuilder()
        .addBox(0.36, 0.34, 0.34, 0, 0.2, 0, '#6366f1', 0.35, 0.5)
        .addBox(0.28, 0.1, 0.08, 0, 0.2, 0.17, '#fbbf24', 0.2, 0.6)
        .addCylinder(0.02, 0.07, 0.26, 6, -0.19, 0.42, 0, '#f59e0b', 0.3, 0.6, 0.35)
        .addCylinder(0.02, 0.07, 0.26, 6, 0.19, 0.42, 0, '#f59e0b', 0.3, 0.6, -0.35),
      leftArm: new MeshBuilder()
        .addSphere(0.11, 5, 8, 0, 0.02, 0, '#f59e0b', 0.35, 0.55)
        .addBox(0.11, 0.11, 0.36, 0, 0, 0.19, '#818cf8', 0.4, 0.4),
      rightArm: new MeshBuilder()
        .addSphere(0.11, 5, 8, 0, 0.02, 0, '#f59e0b', 0.35, 0.55)
        .addBox(0.11, 0.11, 0.36, 0, 0, 0.19, '#818cf8', 0.4, 0.4),
      leftLeg: new MeshBuilder()
        .addBox(0.12, 0.29, 0.14, 0, -0.145, 0, '#312e81', 0.45, 0.4)
        .addBox(0.13, 0.08, 0.2, 0, -0.275, 0.03, '#f59e0b', 0.35, 0.55),
      rightLeg: new MeshBuilder()
        .addBox(0.12, 0.29, 0.14, 0, -0.145, 0, '#312e81', 0.45, 0.4)
        .addBox(0.13, 0.08, 0.2, 0, -0.275, 0.03, '#f59e0b', 0.35, 0.55),
    }),
  },
];

const OBJECT_SPECS = [
  // === 3 POWER-UPS ===
  {
    id: 'power-magnet',
    name: 'Star Magnet',
    category: 'power-up',
    sizeCm: 28,
    weightGrams: 120,
    points: 200,
    sfxCategory: 'electronic',
    powerUp: { kind: 'magnet', durationSec: 8, strength: 1.0 },
    tags: ['power-up', 'magnet', 'special'],
    build: () =>
      new MeshBuilder()
        .addBox(0.24, 0.72, 0.24, -0.34, 0.05, 0, '#ef4444', 0.3, 0.5)
        .addBox(0.24, 0.72, 0.24, 0.34, 0.05, 0, '#0ea5e9', 0.3, 0.5)
        .addBox(0.92, 0.24, 0.24, 0, -0.3, 0, '#f8fafc', 0.3, 0.55)
        .addBox(0.26, 0.18, 0.26, -0.34, 0.44, 0, '#e2e8f0', 0.25, 0.85)
        .addBox(0.26, 0.18, 0.26, 0.34, 0.44, 0, '#e2e8f0', 0.25, 0.85)
        .addTorus(0.68, 0.05, 14, 6, 0, 0, 0, '#22d3ee', 0.25, 0.3),
  },
  {
    id: 'power-turbo',
    name: 'Hyper Bolt',
    category: 'power-up',
    sizeCm: 28,
    weightGrams: 90,
    points: 200,
    sfxCategory: 'electronic',
    powerUp: { kind: 'turbo', durationSec: 7, strength: 1.0 },
    tags: ['power-up', 'turbo', 'special'],
    build: () =>
      new MeshBuilder()
        .addBox(0.32, 0.62, 0.18, -0.1, 0.24, 0, '#fbbf24', 0.25, 0.5, 0, -0.32)
        .addBox(0.56, 0.2, 0.2, 0, 0.02, 0, '#fde047', 0.25, 0.5)
        .addBox(0.3, 0.62, 0.18, 0.1, -0.24, 0, '#f59e0b', 0.25, 0.5, 0, -0.32)
        .addTorus(0.66, 0.05, 14, 6, 0, 0, 0, '#facc15', 0.25, 0.4),
  },
  {
    id: 'power-bloom',
    name: 'Mega Bloom',
    category: 'power-up',
    sizeCm: 28,
    weightGrams: 110,
    points: 200,
    sfxCategory: 'electronic',
    powerUp: { kind: 'size-surge', durationSec: 8, strength: 1.3 },
    tags: ['power-up', 'size-surge', 'special'],
    build: () =>
      new MeshBuilder()
        .addOctahedron(0.42, 1.35, 0, 0, 0, '#f43f5e', 0.22, 0.35)
        .addOctahedron(0.42, 0.55, 0, 0, 0, '#fb7185', 0.22, 0.35)
        .addTorus(0.64, 0.055, 14, 6, 0, 0, 0, '#f472b6', 0.25, 0.35),
  },

  // === 5 ORIGINAL CC0 VIDEO-GAME NOD EASTER EGGS ===
  {
    id: 'egg-mystery-block',
    name: 'Mystery Question Cube',
    category: 'easter-egg',
    sizeCm: 18,
    weightGrams: 640,
    points: 500,
    pickupRatioOverride: 0.92,
    sfxCategory: 'metal',
    easterEgg: {
      nod: 'Homage to classic coin-popping brick platformers',
      hint: 'A golden question cube waits near elevated shelves.',
    },
    tags: ['easter-egg', 'relic', 'golden'],
    build: () =>
      new MeshBuilder()
        .addBox(1.0, 1.0, 1.0, 0, 0, 0, '#f59e0b', 0.32, 0.35)
        .addBox(0.86, 0.86, 1.04, 0, 0, 0, '#fbbf24', 0.3, 0.35)
        .addBox(1.04, 0.86, 0.86, 0, 0, 0, '#fbbf24', 0.3, 0.35)
        // Geometric "?" relief on +Z and -Z faces
        .addBox(0.32, 0.1, 0.08, 0, 0.24, 0.53, '#fffbeb', 0.3)
        .addBox(0.1, 0.22, 0.08, 0.11, 0.14, 0.53, '#fffbeb', 0.3)
        .addBox(0.2, 0.1, 0.08, 0.03, 0.02, 0.53, '#fffbeb', 0.3)
        .addBox(0.11, 0.11, 0.08, 0, -0.22, 0.53, '#fffbeb', 0.3)
        .addBox(0.1, 0.1, 0.08, -0.34, 0.34, 0.53, '#92400e', 0.5)
        .addBox(0.1, 0.1, 0.08, 0.34, 0.34, 0.53, '#92400e', 0.5)
        .addBox(0.1, 0.1, 0.08, -0.34, -0.34, 0.53, '#92400e', 0.5)
        .addBox(0.1, 0.1, 0.08, 0.34, -0.34, 0.53, '#92400e', 0.5),
  },
  {
    id: 'egg-prism-gem',
    name: 'Emerald Chaos Gem',
    category: 'easter-egg',
    sizeCm: 16,
    weightGrams: 480,
    points: 500,
    pickupRatioOverride: 0.92,
    sfxCategory: 'glass',
    easterEgg: {
      nod: 'Homage to supersonic ring-chasing emerald quests',
      hint: 'Shimmers quietly beside the courtyard stone fountain.',
    },
    tags: ['easter-egg', 'relic', 'crystal'],
    build: () =>
      new MeshBuilder()
        .addOctahedron(0.62, 1.15, 0, 0.05, 0, '#10b981', 0.15, 0.35)
        .addCylinder(0.46, 0.62, 0.22, 8, 0, 0.25, 0, '#34d399', 0.15, 0.3)
        .addCylinder(0.05, 0.62, 0.58, 8, 0, -0.15, 0, '#059669', 0.15, 0.35),
  },
  {
    id: 'egg-heart-cube',
    name: 'Weighted Heart Cube',
    category: 'easter-egg',
    sizeCm: 20,
    weightGrams: 820,
    points: 550,
    pickupRatioOverride: 0.92,
    sfxCategory: 'metal',
    easterEgg: {
      nod: 'Homage to science-lab portal-puzzle companions',
      hint: 'Tucked in a quiet corner waiting to roll with a friend.',
    },
    tags: ['easter-egg', 'relic', 'puzzle'],
    build: () =>
      new MeshBuilder()
        .addBox(0.92, 0.92, 0.92, 0, 0, 0, '#cbd5e1', 0.4, 0.35)
        .addBox(1.04, 0.26, 1.04, 0, 0.36, 0, '#94a3b8', 0.35, 0.45)
        .addBox(1.04, 0.26, 1.04, 0, -0.36, 0, '#94a3b8', 0.35, 0.45)
        .addBox(0.32, 0.32, 0.98, 0, 0, 0, '#f472b6', 0.35, 0.1)
        .addBox(0.98, 0.32, 0.32, 0, 0, 0, '#f472b6', 0.35, 0.1)
        .addBox(0.22, 0.22, 1.02, 0, 0, 0, '#ec4899', 0.3, 0.1, 0, Math.PI / 4),
  },
  {
    id: 'egg-block-blade',
    name: 'Voxel Relic Blade',
    category: 'easter-egg',
    sizeCm: 24,
    weightGrams: 540,
    points: 600,
    pickupRatioOverride: 0.92,
    sfxCategory: 'electronic',
    easterEgg: {
      nod: 'Homage to infinite voxel-crafting sandbox adventures',
      hint: 'Stands proud near the night-market arcade stage.',
    },
    tags: ['easter-egg', 'relic', 'voxel'],
    build: () =>
      new MeshBuilder()
        // Diagonal stepped voxel blade
        .addBox(0.22, 0.22, 0.16, -0.34, -0.34, 0, '#78350f', 0.7)
        .addBox(0.22, 0.22, 0.16, -0.2, -0.2, 0, '#92400e', 0.7)
        .addBox(0.46, 0.16, 0.2, -0.1, -0.08, 0, '#0284c7', 0.35, 0.4, 0, -Math.PI / 4)
        .addBox(0.24, 0.24, 0.14, 0.04, 0.04, 0, '#22d3ee', 0.22, 0.45)
        .addBox(0.24, 0.24, 0.14, 0.2, 0.2, 0, '#38bdf8', 0.22, 0.45)
        .addBox(0.24, 0.24, 0.14, 0.36, 0.36, 0, '#67e8f9', 0.22, 0.45),
  },
  {
    id: 'egg-tri-shard',
    name: 'Golden Tri-Shard',
    category: 'easter-egg',
    sizeCm: 20,
    weightGrams: 700,
    points: 550,
    pickupRatioOverride: 0.92,
    sfxCategory: 'metal',
    easterEgg: {
      nod: 'Homage to timeless courage-wisdom-power kingdom quests',
      hint: 'Glistens atop the sunlit courtyard gazebo.',
    },
    tags: ['easter-egg', 'relic', 'golden'],
    build: () =>
      new MeshBuilder()
        .addCylinder(0.01, 0.38, 0.46, 3, 0, 0.26, 0, '#fbbf24', 0.22, 0.75)
        .addCylinder(0.01, 0.38, 0.46, 3, -0.28, -0.22, 0, '#f59e0b', 0.22, 0.75)
        .addCylinder(0.01, 0.38, 0.46, 3, 0.28, -0.22, 0, '#f59e0b', 0.22, 0.75),
  },

  // === 10 ORIGINAL THEMED COLLECTIBLES (GARDEN + NIGHT MARKET) ===
  {
    id: 'clover-tuft',
    name: 'Four-Leaf Clover',
    category: 'garden',
    sizeCm: 6.5,
    weightGrams: 5,
    points: 25,
    sfxCategory: 'organic',
    tags: ['tiny', 'garden', 'plant'],
    build: () =>
      new MeshBuilder()
        .addCylinder(0.05, 0.06, 0.48, 6, 0, -0.1, 0, '#15803d', 0.7)
        .addSphere(0.24, 5, 8, 0.2, 0.22, 0, '#22c55e', 0.55, 0.02, 0.4)
        .addSphere(0.24, 5, 8, -0.2, 0.22, 0, '#22c55e', 0.55, 0.02, 0.4)
        .addSphere(0.24, 5, 8, 0, 0.22, 0.2, '#4ade80', 0.55, 0.02, 0.4)
        .addSphere(0.24, 5, 8, 0, 0.22, -0.2, '#4ade80', 0.55, 0.02, 0.4),
  },
  {
    id: 'red-mushroom',
    name: 'Spotted Toadstool',
    category: 'garden',
    sizeCm: 14,
    weightGrams: 110,
    points: 60,
    sfxCategory: 'organic',
    tags: ['small', 'garden', 'organic'],
    build: () =>
      new MeshBuilder()
        .addCylinder(0.2, 0.26, 0.58, 10, 0, -0.18, 0, '#fef3c7', 0.75)
        .addSphere(0.56, 6, 10, 0, 0.22, 0, '#ef4444', 0.5, 0.02, 0.58)
        .addSphere(0.11, 5, 8, 0.26, 0.36, 0.2, '#f8fafc', 0.5)
        .addSphere(0.11, 5, 8, -0.28, 0.34, 0.14, '#f8fafc', 0.5)
        .addSphere(0.11, 5, 8, 0.05, 0.44, -0.22, '#f8fafc', 0.5),
  },
  {
    id: 'bento-box',
    name: 'Festival Bento',
    category: 'market',
    sizeCm: 22,
    weightGrams: 460,
    points: 110,
    sfxCategory: 'plastic',
    tags: ['small', 'market', 'food'],
    build: () =>
      new MeshBuilder()
        .addBox(1.1, 0.32, 0.82, 0, 0, 0, '#1e293b', 0.4)
        .addBox(1.02, 0.08, 0.74, 0, 0.16, 0, '#dc2626', 0.4)
        .addBox(0.38, 0.14, 0.56, -0.26, 0.22, 0, '#f8fafc', 0.8)
        .addSphere(0.16, 5, 8, 0.24, 0.22, -0.14, '#f97316', 0.55)
        .addSphere(0.16, 5, 8, 0.24, 0.22, 0.16, '#22c55e', 0.55),
  },
  {
    id: 'garden-gnome',
    name: 'Ceramic Gnome',
    category: 'garden',
    sizeCm: 36,
    weightGrams: 2200,
    points: 220,
    sfxCategory: 'ceramic',
    tags: ['medium', 'garden', 'ceramic'],
    build: () =>
      new MeshBuilder()
        .addCylinder(0.28, 0.34, 0.54, 10, 0, -0.22, 0, '#2563eb', 0.45)
        .addSphere(0.24, 6, 10, 0, 0.16, 0, '#fed7aa', 0.55)
        .addSphere(0.22, 5, 8, 0, 0.04, 0.16, '#f8fafc', 0.7)
        .addCylinder(0.02, 0.28, 0.54, 10, 0, 0.52, 0, '#dc2626', 0.45),
  },
  {
    id: 'paper-lantern',
    name: 'Glow Paper Lantern',
    category: 'market',
    sizeCm: 38,
    weightGrams: 320,
    points: 240,
    sfxCategory: 'soft',
    tags: ['medium', 'market', 'lighting'],
    build: () =>
      new MeshBuilder()
        .addSphere(0.52, 7, 10, 0, 0, 0, '#f43f5e', 0.55, 0.02, 1.15)
        .addCylinder(0.24, 0.24, 0.12, 10, 0, 0.58, 0, '#1e293b', 0.5)
        .addCylinder(0.24, 0.24, 0.12, 10, 0, -0.58, 0, '#1e293b', 0.5)
        .addTorus(0.51, 0.04, 12, 6, 0, 0.18, 0, '#fde047', 0.4)
        .addTorus(0.51, 0.04, 12, 6, 0, -0.18, 0, '#fde047', 0.4),
  },
  {
    id: 'watering-can',
    name: 'Copper Watering Can',
    category: 'garden',
    sizeCm: 44,
    weightGrams: 1400,
    points: 280,
    sfxCategory: 'metal',
    tags: ['medium', 'garden', 'metal'],
    build: () =>
      new MeshBuilder()
        .addCylinder(0.42, 0.46, 0.68, 12, 0, 0, 0, '#ea580c', 0.3, 0.65)
        .addCylinder(0.08, 0.14, 0.75, 8, 0.56, 0.14, 0, '#fb923c', 0.3, 0.65, -0.9)
        .addCylinder(0.18, 0.08, 0.14, 8, 0.88, 0.36, 0, '#facc15', 0.25, 0.75, -0.9)
        .addTorus(0.32, 0.06, 10, 6, -0.44, 0.06, 0, '#c2410c', 0.35, 0.6),
  },
  {
    id: 'stone-lantern',
    name: 'Garden Stone Lantern',
    category: 'garden',
    sizeCm: 78,
    weightGrams: 22000,
    points: 580,
    sfxCategory: 'ceramic',
    tags: ['large', 'garden', 'stone'],
    build: () =>
      new MeshBuilder()
        .addBox(0.74, 0.18, 0.74, 0, -0.58, 0, '#94a3b8', 0.85)
        .addCylinder(0.18, 0.24, 0.56, 8, 0, -0.22, 0, '#cbd5e1', 0.85)
        .addBox(0.54, 0.34, 0.54, 0, 0.2, 0, '#fef08a', 0.4)
        .addCylinder(0.1, 0.66, 0.34, 6, 0, 0.52, 0, '#64748b', 0.82),
  },
  {
    id: 'arcade-cabinet',
    name: 'Starlight Arcade Cab',
    category: 'market',
    sizeCm: 118,
    weightGrams: 48000,
    points: 1100,
    sfxCategory: 'electronic',
    tags: ['large', 'market', 'retro'],
    build: () =>
      new MeshBuilder()
        .addBox(0.78, 1.38, 0.72, 0, 0, 0, '#312e81', 0.45)
        .addBox(0.64, 0.48, 0.08, 0, 0.24, 0.35, '#22d3ee', 0.2, 0.25)
        .addBox(0.76, 0.14, 0.34, 0, -0.06, 0.46, '#ec4899', 0.4)
        .addBox(0.76, 0.2, 0.16, 0, 0.62, 0.36, '#facc15', 0.35)
        .addSphere(0.06, 5, 8, -0.18, 0.05, 0.54, '#f43f5e', 0.35),
  },
  {
    id: 'park-bench',
    name: 'Garden Park Bench',
    category: 'garden',
    sizeCm: 138,
    weightGrams: 34000,
    points: 1350,
    sfxCategory: 'wood',
    tags: ['large', 'garden', 'furniture'],
    build: () =>
      new MeshBuilder()
        .addBox(1.5, 0.1, 0.54, 0, -0.08, 0, '#b45309', 0.72)
        .addBox(1.5, 0.42, 0.1, 0, 0.24, -0.24, '#92400e', 0.72)
        .addBox(0.12, 0.52, 0.54, -0.62, -0.34, 0, '#1e293b', 0.45, 0.65)
        .addBox(0.12, 0.52, 0.54, 0.62, -0.34, 0, '#1e293b', 0.45, 0.65),
  },
  {
    id: 'market-cart',
    name: 'Night Market Cart',
    category: 'market',
    sizeCm: 152,
    weightGrams: 54000,
    points: 1600,
    sfxCategory: 'wood',
    tags: ['large', 'market', 'furniture'],
    build: () =>
      new MeshBuilder()
        .addBox(1.4, 0.62, 0.84, 0, -0.14, 0, '#b45309', 0.7)
        .addBox(1.54, 0.16, 1.0, 0, 0.68, 0, '#dc2626', 0.55)
        .addBox(0.1, 0.72, 0.1, -0.64, 0.3, -0.36, '#78350f', 0.75)
        .addBox(0.1, 0.72, 0.1, 0.64, 0.3, -0.36, '#78350f', 0.75)
        .addBox(0.1, 0.72, 0.1, -0.64, 0.3, 0.36, '#78350f', 0.75)
        .addBox(0.1, 0.72, 0.1, 0.64, 0.3, 0.36, '#78350f', 0.75)
        .addCylinder(0.24, 0.24, 0.1, 10, -0.5, -0.48, 0.44, '#1e293b', 0.5, 0.4, Math.PI / 2, Math.PI / 2)
        .addCylinder(0.24, 0.24, 0.1, 10, 0.5, -0.48, 0.44, '#1e293b', 0.5, 0.4, Math.PI / 2, Math.PI / 2),
  },
];

const gltfAssetMap = {};
const characterEntries = [];
const objectEntries = [];
const levelEntries = [];
const tsCharacterImports = [];
const tsObjectImports = [];
const tsLevelImports = [];

for (const ch of CHARACTER_SPECS) {
  const gltf = buildRiggedCharacterGltf(
    ch.id.replace(/-/g, '_'),
    ch.heightCm / 100,
    ch.buildRig(),
    '@jeffscottward/katamari-pack-story procedural rig generator',
  );
  const modelRel = `models/${ch.id}.gltf`;
  fs.writeFileSync(path.join(PACK_ROOT, modelRel), JSON.stringify(gltf));
  gltfAssetMap[modelRel] = gltf;

  const charJson = {
    schemaVersion: '1.0.0',
    id: `story:${ch.id}`,
    name: ch.name,
    rigStyle: ch.rigStyle,
    heightCm: ch.heightCm,
    model: { gltf: modelRel, scale: 1 },
    accentColor: ch.accentColor,
    bio: ch.bio,
    license: 'CC0-1.0',
    author: 'katamari-web contributors',
  };
  const charRel = `characters/${ch.id}.json`;
  fs.writeFileSync(path.join(PACK_ROOT, charRel), JSON.stringify(charJson, null, 2) + '\n');
  characterEntries.push(charRel);
  tsCharacterImports.push({ id: ch.id, rel: charRel });
}

for (const spec of OBJECT_SPECS) {
  const gltf = spec.build().toGltf(spec.id, spec.sizeCm / 100, true, '@jeffscottward/katamari-pack-story generator');
  const modelRel = `models/${spec.id}.gltf`;
  fs.writeFileSync(path.join(PACK_ROOT, modelRel), JSON.stringify(gltf));
  gltfAssetMap[modelRel] = gltf;

  const objJson = {
    schemaVersion: '1.0.0',
    id: `story:${spec.id}`,
    name: spec.name,
    category: spec.category,
    sizeCm: spec.sizeCm,
    weightGrams: spec.weightGrams,
    points: spec.points,
    ...(spec.pickupRatioOverride ? { pickupRatioOverride: spec.pickupRatioOverride } : {}),
    model: {
      gltf: modelRel,
      scale: 1,
      collider: spec.tags.includes('crystal') ? 'sphere' : 'box',
    },
    sounds: {
      pickup: `pickup_${spec.sfxCategory}`,
      bump: `bump_${spec.sfxCategory}`,
      drop: `drop_${spec.sfxCategory}`,
      sfxCategory: spec.sfxCategory,
    },
    ...(spec.powerUp ? { powerUp: spec.powerUp } : {}),
    ...(spec.easterEgg ? { easterEgg: spec.easterEgg } : {}),
    tags: spec.tags,
    license: 'CC0-1.0',
    author: 'katamari-web contributors',
  };
  const objRel = `objects/${spec.id}.json`;
  fs.writeFileSync(path.join(PACK_ROOT, objRel), JSON.stringify(objJson, null, 2) + '\n');
  objectEntries.push(objRel);
  tsObjectImports.push({ id: spec.id, rel: objRel });
}

// Helper to create neat circular or grid placement patterns without manual coordinate typos
function ring(objectId, cx, cz, y, radius, count, startAngle = 0) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = startAngle + (i / count) * Math.PI * 2;
    out.push({
      objectId,
      position: [Number((cx + Math.cos(a) * radius).toFixed(2)), y, Number((cz + Math.sin(a) * radius).toFixed(2))],
      rotationY: Number((a + 0.5).toFixed(2)),
    });
  }
  return out;
}

function line(objectId, x0, z0, x1, z1, y, count) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1);
    out.push({
      objectId,
      position: [Number((x0 + (x1 - x0) * t).toFixed(2)), y, Number((z0 + (z1 - z0) * t).toFixed(2))],
      rotationY: Number((i * 0.6).toFixed(2)),
    });
  }
  return out;
}

// === 3 STORY CAMPAIGN LEVELS ===
const LEVELS = [
  {
    file: 'sunbeam-study.json',
    varName: 'SUNBEAM_STUDY_LEVEL',
    data: {
      schemaVersion: '1.0.0',
      id: 'story:sunbeam-study',
      name: 'Sunbeam Study',
      description: 'Chapter 1: Roll up scattered desk treasures, crafts, and cozy furniture to kindle a warm morning star.',
      startDiameterCm: 12,
      targetDiameterCm: 55,
      timeLimitSec: 180,
      rngSeed: 101,
      playerSpawn: { position: [0, 0, 5.2], yaw: 0 },
      bounds: { minX: -9.5, maxX: 9.5, minZ: -9.5, maxZ: 9.5, wallHeight: 3.8 },
      skyColor: '#fef3c7',
      lighting: {
        ambientColor: '#fffbeb',
        ambientIntensity: 0.92,
        sunColor: '#fde68a',
        sunIntensity: 1.35,
        sunPosition: [8, 14, 7],
      },
      surfaces: [
        { id: 'study-floor', kind: 'floor', position: [0, -0.1, 0], size: [20, 0.2, 20], color: '#d6a46e' },
        { id: 'study-rug', kind: 'rug', position: [0, 0.008, 0.5], size: [6.8, 0.016, 6.2], color: '#38bdf8' },
        { id: 'study-rug-inner', kind: 'rug', position: [0, 0.014, 0.5], size: [5.2, 0.012, 4.6], color: '#fef08a' },
        { id: 'desk-platform', kind: 'platform', position: [4.8, 0.14, -2.0], size: [3.2, 0.28, 4.2], color: '#a16207', climbable: true },
        { id: 'desk-ramp', kind: 'ramp', position: [2.35, 0.14, -2.0], size: [1.7, 0.28, 1.8], color: '#ca8a04', rampDirection: '+x', climbable: true },
        { id: 'alcove-ledge', kind: 'platform', position: [-5.5, 0.1, -5.2], size: [4.2, 0.2, 3.6], color: '#b45309', climbable: true },
        { id: 'wall-n', kind: 'wall', position: [0, 1.9, -9.7], size: [19.8, 3.8, 0.4], color: '#fef9c3' },
        { id: 'wall-s', kind: 'wall', position: [0, 1.9, 9.7], size: [19.8, 3.8, 0.4], color: '#fef9c3' },
        { id: 'wall-w', kind: 'wall', position: [-9.7, 1.9, 0], size: [0.4, 3.8, 19.8], color: '#fde68a' },
        { id: 'wall-e', kind: 'wall', position: [9.7, 1.9, 0], size: [0.4, 3.8, 19.8], color: '#fde68a' },
      ],
      placements: [
        // Immediate runway right in front of spawn (0, 0, 5.2 -> -Z) so first 2s feel super rewarding!
        ...line('starter:coin', 0, 3.6, 0, 0.6, 0.02, 5),
        ...line('starter:dice', -0.9, 3.8, -0.9, 1.0, 0.02, 4),
        ...line('starter:candy', 0.9, 3.8, 0.9, 1.0, 0.02, 4),
        ...ring('starter:lego-brick', 0, 0.5, 0.02, 2.1, 6, 0.2),
        ...ring('starter:apple', 0, 0.5, 0.02, 3.1, 6, 0.5),
        ...ring('starter:donut', -2.8, 2.8, 0, 1.5, 4, 0),
        ...ring('starter:teacup', 2.8, 3.0, 0, 1.4, 4, 0.4),
        ...line('starter:pencil', -4.2, 4.5, -1.5, 4.5, 0, 4),
        ...ring('starter:rubber-duck', -4.5, 0.2, 0, 1.6, 4, 0.3),
        ...ring('starter:alarm-clock', 0.2, -3.5, 0, 2.0, 4, 0.2),
        ...line('starter:book', -3.0, -4.5, 1.6, -4.5, 0, 4),
        // Elevated desk platform & alcove
        ...line('starter:eraser', 4.6, -3.4, 4.6, -0.8, 0.28, 3),
        { objectId: 'starter:teapot', position: [5.4, 0.28, -2.0], rotationY: 0.5 },
        { objectId: 'starter:toaster', position: [5.4, 0.28, -0.8], rotationY: 1.1 },
        // Mid/large tier so player comfortably reaches 55 cm target AND 85+ cm S-rank!
        ...ring('starter:soccer-ball', -5.4, -1.8, 0, 1.5, 3, 0.2),
        ...ring('starter:potted-plant', 0, -6.8, 0, 2.2, 3, 0.3),
        { objectId: 'starter:lamp', position: [-6.8, 0, 3.2], rotationY: 0.4 },
        { objectId: 'starter:lamp', position: [6.8, 0, 3.4], rotationY: 1.2 },
        { objectId: 'starter:stool', position: [-6.6, 0, -1.4], rotationY: 0.2 },
        { objectId: 'starter:stool', position: [6.4, 0, 1.2], rotationY: 0.9 },
        { objectId: 'starter:stool', position: [-4.2, 0, 6.8], rotationY: 0.5 },
        { objectId: 'starter:stool', position: [4.2, 0, 6.8], rotationY: 1.4 },
        { objectId: 'starter:tv-retro', position: [0.5, 0, -7.8], rotationY: 0 },
        { objectId: 'starter:tv-retro', position: [-7.2, 0, -3.2], rotationY: 1.2 },
        { objectId: 'starter:tv-retro', position: [7.2, 0, -4.6], rotationY: -1.1 },
        { objectId: 'starter:chair', position: [-3.4, 0, -7.6], rotationY: 0.3 },
        { objectId: 'starter:chair', position: [4.2, 0, -7.4], rotationY: -0.4 },
        { objectId: 'starter:low-table', position: [-7.2, 0, 6.2], rotationY: 0.5 },
        // Power-ups
        { objectId: 'story:power-magnet', position: [0, 0.02, -0.9], rotationY: 0 },
        { objectId: 'story:power-bloom', position: [-4.0, 0, 2.8], rotationY: 0 },
        // Easter eggs!
        { objectId: 'story:egg-mystery-block', position: [5.2, 0.28, -3.4], rotationY: 0.4 },
        { objectId: 'story:egg-heart-cube', position: [-5.6, 0.2, -5.2], rotationY: 0.8 },
      ],
      objectives: [
        { kind: 'diameterCm', targetValue: 55, label: 'Grow your Katamari to 55 cm' },
        { kind: 'tagCount', tag: 'easter-egg', targetValue: 1, label: 'Bonus: Discover a hidden relic' },
      ],
      story: {
        chapter: 1,
        order: 1,
        musicTrackId: 'sunny-tatami',
        briefing: [
          'Grand Architect Nova: "Ah, my trusty Roller! Last night my compass slipped and knocked three constellations straight out of the sky!"',
          'Start small in the Sunbeam Study. Scoop up desk trinkets, snag glowing power-ups, and grow a bright 55 cm core!',
        ],
        successLine: 'Grand Architect Nova: "Magnificent luster! That study cluster shines like a brand-new dawn star!"',
        retryLine: 'Grand Architect Nova: "A bit cozy still! Charge your Spin Dash and scoop up the desk shelves next try."',
      },
      packDependencies: ['@jeffscottward/katamari-pack-starter'],
      tags: ['story', 'chapter-1', 'indoor'],
      license: 'CC0-1.0',
      author: 'katamari-web contributors',
    },
  },
  {
    file: 'clover-courtyard.json',
    varName: 'CLOVER_COURTYARD_LEVEL',
    data: {
      schemaVersion: '1.0.0',
      id: 'story:clover-courtyard',
      name: 'Clover Courtyard',
      description: 'Chapter 2: Roll across sunlit lawns, stepped garden terraces, and stone paths to weave a verdant 90 cm star.',
      startDiameterCm: 16,
      targetDiameterCm: 90,
      timeLimitSec: 210,
      rngSeed: 202,
      playerSpawn: { position: [0, 0, 8.2], yaw: 0 },
      bounds: { minX: -12.5, maxX: 12.5, minZ: -12.5, maxZ: 12.5, wallHeight: 4.0 },
      skyColor: '#bae6fd',
      lighting: {
        ambientColor: '#ecfeff',
        ambientIntensity: 0.9,
        sunColor: '#fef08a',
        sunIntensity: 1.45,
        sunPosition: [12, 18, 9],
      },
      surfaces: [
        { id: 'garden-grass', kind: 'floor', position: [0, -0.1, 0], size: [26, 0.2, 26], color: '#4ade80', materialTag: 'grass' },
        { id: 'stone-path-ns', kind: 'rug', position: [0, 0.01, 0], size: [3.2, 0.02, 22], color: '#cbd5e1', materialTag: 'stone-path' },
        { id: 'stone-path-ew', kind: 'rug', position: [0, 0.01, 0], size: [22, 0.02, 3.2], color: '#cbd5e1', materialTag: 'stone-path' },
        { id: 'gazebo-platform', kind: 'platform', position: [0, 0.16, -7.8], size: [6.4, 0.32, 4.4], color: '#e2e8f0', climbable: true, materialTag: 'stone' },
        { id: 'gazebo-ramp', kind: 'ramp', position: [0, 0.16, -4.6], size: [2.4, 0.32, 2.0], color: '#94a3b8', rampDirection: '-z', climbable: true, materialTag: 'stone' },
        { id: 'west-terrace', kind: 'platform', position: [-7.8, 0.12, 1.5], size: [4.2, 0.24, 5.4], color: '#a3e635', climbable: true, materialTag: 'grass' },
        { id: 'west-ramp', kind: 'ramp', position: [-4.8, 0.12, 1.5], size: [1.8, 0.24, 2.0], color: '#84cc16', rampDirection: '-x', climbable: true, materialTag: 'grass' },
        { id: 'hedge-n', kind: 'wall', position: [0, 1.8, -12.7], size: [25.8, 3.6, 0.4], color: '#15803d', materialTag: 'hedge' },
        { id: 'hedge-s', kind: 'wall', position: [0, 1.8, 12.7], size: [25.8, 3.6, 0.4], color: '#15803d', materialTag: 'hedge' },
        { id: 'hedge-w', kind: 'wall', position: [-12.7, 1.8, 0], size: [0.4, 3.6, 25.8], color: '#166534', materialTag: 'hedge' },
        { id: 'hedge-e', kind: 'wall', position: [12.7, 1.8, 0], size: [0.4, 3.6, 25.8], color: '#166534', materialTag: 'hedge' },
      ],
      placements: [
        // Starter path clovers & fruit right ahead of spawn
        ...line('story:clover-tuft', 0, 6.4, 0, 1.8, 0.02, 6),
        ...line('starter:apple', -1.2, 6.2, -1.2, 2.0, 0.02, 5),
        ...line('starter:rubber-duck', 1.2, 6.2, 1.2, 2.0, 0.02, 5),
        ...ring('story:red-mushroom', -5.0, 6.5, 0, 2.0, 5, 0.2),
        ...ring('story:red-mushroom', 5.2, 6.2, 0, 2.0, 5, 0.6),
        ...ring('starter:soda-can', 0, 0, 0.02, 2.5, 6, 0.3),
        ...ring('starter:soccer-ball', 5.8, -1.2, 0, 2.2, 4, 0.1),
        ...ring('story:garden-gnome', -5.4, -3.4, 0, 2.1, 4, 0.4),
        ...ring('starter:potted-plant', 6.4, 2.4, 0, 2.2, 4, 0.2),
        ...ring('story:watering-can', 5.4, -5.8, 0, 2.0, 4, 0.5),
        ...line('starter:traffic-cone', -9.2, -7.2, -4.6, -7.2, 0, 4),
        ...line('starter:stool', 4.8, -8.5, 9.4, -8.5, 0, 3),
        // Large garden pieces for 90 cm target & 145+ cm S-rank
        ...ring('story:stone-lantern', 0, 0, 0, 8.8, 4, 0.78),
        { objectId: 'story:park-bench', position: [-8.4, 0, 8.2], rotationY: 0.5 },
        { objectId: 'story:park-bench', position: [8.4, 0, 8.2], rotationY: -0.5 },
        { objectId: 'story:park-bench', position: [8.6, 0, -3.5], rotationY: 1.57 },
        { objectId: 'starter:low-table', position: [-8.0, 0.24, 1.5], rotationY: 0.2 },
        { objectId: 'starter:chair', position: [-6.8, 0.24, 2.6], rotationY: 0.9 },
        { objectId: 'starter:chair', position: [-9.0, 0.24, 0.2], rotationY: -0.6 },
        { objectId: 'starter:bookshelf', position: [9.8, 0, 3.2], rotationY: -1.57 },
        // Power-ups
        { objectId: 'story:power-turbo', position: [0, 0.02, 0], rotationY: 0 },
        { objectId: 'story:power-magnet', position: [-7.8, 0.24, 3.2], rotationY: 0 },
        { objectId: 'story:power-bloom', position: [6.4, 0, -2.5], rotationY: 0 },
        // Easter eggs
        { objectId: 'story:egg-tri-shard', position: [0, 0.32, -8.2], rotationY: 0 },
        { objectId: 'story:egg-prism-gem', position: [-8.4, 0.24, 0.0], rotationY: 0.6 },
      ],
      objectives: [
        { kind: 'diameterCm', targetValue: 90, label: 'Grow your Katamari to 90 cm' },
        { kind: 'tagCount', tag: 'easter-egg', targetValue: 1, label: 'Bonus: Uncover a courtyard relic' },
      ],
      story: {
        chapter: 2,
        order: 2,
        musicTrackId: 'clover-waltz',
        briefing: [
          'Grand Architect Nova: "Splendid warm-up! Now the Emerald Meadow constellation needs a lush 90 cm garden star."',
          'Climb the stone ramps to the gazebo, grab Hyper Bolt for extra climbing punch, and watch for shimmering relics!',
        ],
        successLine: 'Grand Architect Nova: "What a leafy marvel! Even the garden gnomes look proud orbiting up there!"',
        retryLine: 'Grand Architect Nova: "Almost blooming! Scoop the watering cans and stone lanterns once you pass 55 cm."',
      },
      packDependencies: ['@jeffscottward/katamari-pack-starter'],
      tags: ['story', 'chapter-2', 'outdoor'],
      license: 'CC0-1.0',
      author: 'katamari-web contributors',
    },
  },
  {
    file: 'starlight-market.json',
    varName: 'STARLIGHT_MARKET_LEVEL',
    data: {
      schemaVersion: '1.0.0',
      id: 'story:starlight-market',
      name: 'Starlight Night Market',
      description: 'Chapter 3: Sweep through glowing lantern stalls, festival bentos, and retro arcade cabinets to build a dazzling 130 cm star!',
      startDiameterCm: 20,
      targetDiameterCm: 130,
      timeLimitSec: 240,
      rngSeed: 303,
      playerSpawn: { position: [0, 0, 9.6], yaw: 0 },
      bounds: { minX: -14.0, maxX: 14.0, minZ: -14.0, maxZ: 14.0, wallHeight: 4.4 },
      skyColor: '#1e1b4b',
      lighting: {
        ambientColor: '#c7d2fe',
        ambientIntensity: 0.95,
        sunColor: '#fde68a',
        sunIntensity: 1.35,
        sunPosition: [-10, 16, 10],
      },
      surfaces: [
        { id: 'market-pavement', kind: 'floor', position: [0, -0.1, 0], size: [29, 0.2, 29], color: '#334155', materialTag: 'pavement' },
        { id: 'festival-carpet', kind: 'rug', position: [0, 0.01, 0.5], size: [4.2, 0.02, 23], color: '#be123c' },
        { id: 'festival-carpet-trim', kind: 'rug', position: [0, 0.015, 0.5], size: [3.2, 0.014, 22], color: '#f59e0b' },
        { id: 'arcade-stage', kind: 'platform', position: [0, 0.18, -9.2], size: [9.6, 0.36, 4.8], color: '#4338ca', climbable: true, materialTag: 'metal-deck' },
        { id: 'arcade-ramp', kind: 'ramp', position: [0, 0.18, -5.6], size: [2.8, 0.36, 2.4], color: '#6366f1', rampDirection: '-z', climbable: true, materialTag: 'metal-deck' },
        { id: 'east-stall-deck', kind: 'platform', position: [8.6, 0.14, 1.0], size: [4.4, 0.28, 6.2], color: '#7c2d12', climbable: true },
        { id: 'east-stall-ramp', kind: 'ramp', position: [5.5, 0.14, 1.0], size: [1.8, 0.28, 2.2], color: '#b45309', rampDirection: '+x', climbable: true },
        { id: 'wall-n', kind: 'wall', position: [0, 2.2, -14.2], size: [28.8, 4.4, 0.4], color: '#1e293b' },
        { id: 'wall-s', kind: 'wall', position: [0, 2.2, 14.2], size: [28.8, 4.4, 0.4], color: '#1e293b' },
        { id: 'wall-w', kind: 'wall', position: [-14.2, 2.2, 0], size: [0.4, 4.4, 28.8], color: '#0f172a' },
        { id: 'wall-e', kind: 'wall', position: [14.2, 2.2, 0], size: [0.4, 4.4, 28.8], color: '#0f172a' },
      ],
      placements: [
        // Immediate festival avenue treats
        ...line('starter:soda-can', 0, 7.8, 0, 2.6, 0.02, 6),
        ...line('starter:donut', -1.4, 7.6, -1.4, 2.8, 0.02, 5),
        ...line('starter:alarm-clock', 1.4, 7.6, 1.4, 2.8, 0.02, 5),
        ...ring('story:bento-box', -5.4, 5.6, 0, 2.0, 5, 0.1),
        ...ring('story:bento-box', 5.2, 6.2, 0, 2.0, 5, 0.5),
        ...ring('starter:toaster', -5.8, -0.5, 0, 2.2, 4, 0.2),
        ...ring('story:paper-lantern', 0, 0.2, 0.02, 3.0, 6, 0.3),
        ...ring('starter:traffic-cone', -6.8, -5.8, 0, 2.2, 4, 0.4),
        ...ring('starter:lamp', 6.8, -5.2, 0, 2.2, 4, 0.2),
        ...line('starter:stool', 8.4, -1.2, 8.4, 3.2, 0.28, 4),
        ...ring('starter:tv-retro', -8.8, 2.5, 0, 2.4, 4, 0.2),
        ...ring('story:stone-lantern', 9.2, 8.5, 0, 2.2, 3, 0.5),
        // Massive late-run market icons for 130 cm target & 210+ cm S-rank!
        { objectId: 'story:arcade-cabinet', position: [-3.0, 0.36, -9.4], rotationY: 0 },
        { objectId: 'story:arcade-cabinet', position: [0.0, 0.36, -9.4], rotationY: 0 },
        { objectId: 'story:arcade-cabinet', position: [3.0, 0.36, -9.4], rotationY: 0 },
        { objectId: 'story:market-cart', position: [-9.8, 0, -2.5], rotationY: 1.57 },
        { objectId: 'story:market-cart', position: [-9.8, 0, 7.5], rotationY: 1.2 },
        { objectId: 'story:market-cart', position: [9.8, 0, -9.0], rotationY: -0.6 },
        { objectId: 'story:market-cart', position: [9.8, 0, 8.2], rotationY: -1.1 },
        { objectId: 'story:park-bench', position: [-6.5, 0, 10.6], rotationY: 0 },
        { objectId: 'story:park-bench', position: [6.5, 0, 10.6], rotationY: 0 },
        { objectId: 'starter:bookshelf', position: [-10.8, 0, -9.6], rotationY: 0.4 },
        { objectId: 'starter:bookshelf', position: [10.8, 0, -2.6], rotationY: -1.57 },
        // Power-ups
        { objectId: 'story:power-magnet', position: [0, 0.02, 1.2], rotationY: 0 },
        { objectId: 'story:power-turbo', position: [-5.6, 0, 2.4], rotationY: 0 },
        { objectId: 'story:power-bloom', position: [8.4, 0.28, 1.0], rotationY: 0 },
        // Easter eggs
        { objectId: 'story:egg-block-blade', position: [0, 0.36, -7.8], rotationY: 0.2 },
        { objectId: 'story:egg-mystery-block', position: [8.6, 0.28, -1.6], rotationY: 0.5 },
      ],
      objectives: [
        { kind: 'diameterCm', targetValue: 130, label: 'Grow your Katamari to 130 cm' },
        { kind: 'tagCount', tag: 'easter-egg', targetValue: 1, label: 'Bonus: Claim a night-market relic' },
      ],
      story: {
        chapter: 3,
        order: 3,
        musicTrackId: 'neon-lantern',
        briefing: [
          'Grand Architect Nova: "One grand centerpiece left! The Starlight Night Market is bursting with glowing lanterns and arcade cabinets!"',
          'Roll to 130 cm to restore the Crown Nebula — use Mega Bloom to snatch big market carts ahead of schedule!',
        ],
        successLine: 'Grand Architect Nova: "All three constellations restored! The whole cosmos is dancing to your roll!"',
        retryLine: 'Grand Architect Nova: "The night market is still open! Chain Magnet and Mega Bloom to sweep the arcade stage!"',
      },
      packDependencies: ['@jeffscottward/katamari-pack-starter'],
      tags: ['story', 'chapter-3', 'night'],
      license: 'CC0-1.0',
      author: 'katamari-web contributors',
    },
  },
];

for (const lvl of LEVELS) {
  const rel = `levels/${lvl.file}`;
  fs.writeFileSync(path.join(PACK_ROOT, rel), JSON.stringify(lvl.data, null, 2) + '\n');
  levelEntries.push(rel);
  tsLevelImports.push({ varName: lvl.varName, rel });
}

const packJson = {
  schemaVersion: '1.0.0',
  id: 'pack-story',
  name: 'Katamari Story & Relics Pack',
  version: '0.4.0',
  packType: 'mixed',
  description: '3 original rigged characters, 3 power-ups, 5 video-game nod easter eggs, 10 garden/market objects, and 3 story levels (100% CC0-1.0).',
  entries: {
    objects: objectEntries,
    levels: levelEntries,
    characters: characterEntries,
  },
  license: 'CC0-1.0',
  author: 'katamari-web contributors',
  creditsFile: 'CREDITS.md',
};
fs.writeFileSync(path.join(PACK_ROOT, 'pack.json'), JSON.stringify(packJson, null, 2) + '\n');

fs.writeFileSync(path.join(PACK_ROOT, 'src/gltf-assets.json'), JSON.stringify(gltfAssetMap));

// Emit CREDITS.md covering every shipped asset + original Web Audio tracks
const creditsLines = [
  '# Credits & Licensing — @jeffscottward/katamari-pack-story',
  '',
  'Every 3D model, hierarchical character rig, power-up, easter-egg relic, level layout, and accompanying Web Audio music/SFX composition is **100% original work** created for `katamari-web` and dedicated under **CC0-1.0 Universal**.',
  'No copyrighted Bandai Namco assets, music, sound effects, models, or textures are included.',
  '',
  '## Rigged Characters (CC0-1.0)',
  ...CHARACTER_SPECS.map((c) => `- **${c.name}** (\`story:${c.id}\`, \`models/${c.id}.gltf\`) — Original hierarchical GLTF 2.0 low-poly rig (${c.rigStyle}) — CC0-1.0`),
  '',
  '## Power-Ups & Easter Eggs & Collectibles (CC0-1.0)',
  ...OBJECT_SPECS.map((o) => `- **${o.name}** (\`story:${o.id}\`, \`models/${o.id}.gltf\`) — Original GLTF 2.0 low-poly model (${o.category}) — CC0-1.0`),
  '',
  '## Story Levels (CC0-1.0)',
  ...LEVELS.map((l) => `- **${l.data.name}** (\`${l.data.id}\`, \`levels/${l.file}\`) — Original story mission layout & dialogue — CC0-1.0`),
  '',
  '## Original Procedural Music & SFX (CC0-1.0)',
  '- *Sunny Tatami Bounce*, *Clover Courtyard Waltz*, *Neon Lantern Funk*, *Constellation Parade* — Original Web Audio API procedural synthesizer compositions by `katamari-web contributors` — CC0-1.0.',
  '',
];
fs.writeFileSync(path.join(PACK_ROOT, 'CREDITS.md'), creditsLines.join('\n'));

// Emit src/index.ts
const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const tsLines = [
  `import type { KatamariCharacterDef, KatamariLevelDef, KatamariObjectDef, KatamariPackManifest } from '@jeffscottward/katamari-schema';`,
  `import packManifestJson from '../pack.json' with { type: 'json' };`,
  `import gltfAssetsJson from './gltf-assets.json' with { type: 'json' };`,
  ...tsCharacterImports.map((c) => `import ${camel(c.id)}Char from '../${c.rel}' with { type: 'json' };`),
  ...tsObjectImports.map((o) => `import ${camel(o.id)}Obj from '../${o.rel}' with { type: 'json' };`),
  ...tsLevelImports.map((l) => `import ${camel(l.varName.toLowerCase())}Json from '../${l.rel}' with { type: 'json' };`),
  '',
  'export const STORY_PACK_MANIFEST = packManifestJson as KatamariPackManifest;',
  '',
  'export const STORY_CHARACTERS: readonly KatamariCharacterDef[] = [',
  ...tsCharacterImports.map((c) => `  ${camel(c.id)}Char as KatamariCharacterDef,`),
  '];',
  '',
  'export const STORY_OBJECTS: readonly KatamariObjectDef[] = [',
  ...tsObjectImports.map((o) => `  ${camel(o.id)}Obj as KatamariObjectDef,`),
  '];',
  '',
  ...tsLevelImports.map(
    (l) => `export const ${l.varName} = ${camel(l.varName.toLowerCase())}Json as KatamariLevelDef;`,
  ),
  '',
  'export const STORY_LEVELS: readonly KatamariLevelDef[] = [',
  ...tsLevelImports.map((l) => `  ${l.varName},`),
  '];',
  '',
  'export const STORY_GLTF_ASSETS: Record<string, Record<string, unknown>> =',
  '  gltfAssetsJson as unknown as Record<string, Record<string, unknown>>;',
  '',
  'export interface StoryPackBundle {',
  '  manifest: KatamariPackManifest;',
  '  objects: readonly KatamariObjectDef[];',
  '  levels: readonly KatamariLevelDef[];',
  '  characters: readonly KatamariCharacterDef[];',
  '  gltfAssets: Record<string, Record<string, unknown>>;',
  '}',
  '',
  'export const STORY_PACK: StoryPackBundle = {',
  '  manifest: STORY_PACK_MANIFEST,',
  '  objects: STORY_OBJECTS,',
  '  levels: STORY_LEVELS,',
  '  characters: STORY_CHARACTERS,',
  '  gltfAssets: STORY_GLTF_ASSETS,',
  '};',
  '',
];
fs.writeFileSync(path.join(PACK_ROOT, 'src/index.ts'), tsLines.join('\n'));

console.log(
  `Generated @jeffscottward/katamari-pack-story: ${CHARACTER_SPECS.length} chars, ${OBJECT_SPECS.length} objects, ${LEVELS.length} levels.`,
);
