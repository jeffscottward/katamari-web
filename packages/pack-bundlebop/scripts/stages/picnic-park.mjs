/**
 * Stage 2, Picnic Park. X runs east, Z runs south, the lawn is at height 0.
 * Plan: docs/design/img/picnic-park-plan.svg. Lawn, vegetable beds, a lake with an island, a fair, a farm, a rose garden
 * and a hill with three terraces. Everything here is placed on purpose; `loose` is the only filler.
 */
import { createStage, loop, oval, paintedBox as box, rect, ribbon, rounded } from '../lib/stage-kit.mjs';

const WHITE = '#f7f4ea', GOLD = '#f4b32e', PINK = '#f58fb0', TOMATO = '#e8553d', TEAL = '#1f9e96';
const PI = Math.PI;
const ADULT = 1.3, CHILD = 1.25;

export const zones = [
  { id: 'gingham-lawn', name: 'Gingham Lawn', rect: [-34, 8, -12, 28], fromCm: 30 },
  { id: 'allotments', name: 'Allotments', rect: [-34, -14, -12, 8], fromCm: 50 },
  { id: 'boating-lake', name: 'Boating Lake', rect: [-12, -14, 18, 12], fromCm: 78 },
  { id: 'fun-fair', name: 'Fun Fair', rect: [-12, 12, 34, 28], fromCm: 112 },
  { id: 'hayloft-farm', name: 'Hayloft Farm', rect: [18, -28, 34, 12], fromCm: 140 },
  { id: 'rose-garden', name: 'Rose Garden', rect: [6, -28, 18, -14], fromCm: 156 },
  { id: 'bandstand-hill', name: 'Bandstand Hill', rect: [-34, -28, 6, -14], fromCm: 156 },
];

/** The way through the stage. The test program drives along these points. */
export const route = [
  [-30, 24.4], [-25.5, 24], [-20, 25], [-15.6, 23], [-15, 18.4], [-19, 15.8], [-24, 17.6], [-29, 18.6], [-31, 15], [-28, 11.2], [-22, 10.4], [-22, 6.6],
  [-27, 6.4], [-32.4, 5], [-32.4, -3], [-31.6, -8.6], [-27, -9], [-22, -8.6], [-22, -2], [-21, 4], [-14.4, 4.6], [-13.7, -1], [-13.8, -4], [-10, -4],
  [-9.4, -8.6], [-3, -10.2], [3, -9.8], [3, -6], [3, -1], [3, -6], [3, -9.6], [10, -9.4], [15.4, -7.2], [16.4, 0], [13.6, 6], [9.4, 8.4], [2, 10], [2, 14.4],
  [-3.6, 17.4], [-8.4, 20.4], [-6.4, 24.4], [0, 25.4], [6, 23.6], [8, 18.6], [14, 17.2], [19.4, 19], [20, 24], [25, 22.6], [29.6, 20.6], [26.4, 15.6], [26, 9.6],
  [21.4, 6], [21, 0], [21.4, -6], [25.6, -9.2], [31, -7], [25.4, -9.4], [21, -13], [20.6, -19], [15.8, -18.6], [15.6, -24.4], [10, -25.6], [8, -21], [8.4, -16.4],
  [4.4, -16.1], [-4, -16.1], [-14, -16.1], [-22, -16.1], [-30, -16.4], [-30.4, -20.4], [-22, -20.4], [-14, -20.4], [-5, -20.6], [-4.4, -25], [-12, -25], [-17.4, -25],
  [-17.4, -20.4], [-17.8, -16], [-19, -12], [-22, -6], [-22, 6], [-22.4, 11], [-22.8, 15], [-18, 19.6], [-14, 20], [-10, 20], [-1, 17], [10, 18], [26, 20], [25.6, 9.4], [21.6, 5], [21.4, -7], [28, -8.4], [21.4, -8.4], [21.4, 4],
];

const LAKE = { x: 3, z: -0.5, w: 22, d: 15, depth: 0.6 };
const ISLAND = { x: 3, z: -0.2, w: 7.4, d: 6.4, h: 1.15 };
const lakePath = Array.from({ length: 33 }, (_, i) => { const a = (i / 32) * PI * 1.99; return [LAKE.x + Math.cos(a) * 12.65, LAKE.z + Math.sin(a) * 9.2]; });

// === Ground ===
const kerb = { widthM: 0.16, heightM: 0.05, color: '#f3ecdc' };
const beds = [];
for (const z of [3.4, 1.2, -1, -3.2, -5.4]) { beds.push([-27.8, z], [-17.6, z]); }
export const ground = [
  { texture: 'grass', color: '#a9cf85', points: rect(-110, -110, 110, 110), layer: 0 },
  // Lawn: mown stripes, paths and three picnic cloths
  ...[0, 1, 2, 3].map((i) => ({ texture: 'grass', color: '#b6da90', points: rect(-34 + i * 5.5, 8, -31.25 + i * 5.5, 28), layer: 1 })),
  { texture: 'sand', color: '#ead7ae', points: ribbon([[-34, 24.6], [-27, 24], [-20, 25.2], [-15.2, 23.4], [-14.4, 18.4], [-19, 15.4], [-24, 17.4], [-29.4, 18.8], [-31.4, 15], [-28.6, 11], [-22, 10.6], [-22, 7.6]], 2.3), layer: 2, border: kerb },
  { texture: 'tiles', color: '#fbf4ea', points: rect(-26.4, 19.4, -21.4, 22.6), layer: 4 }, { texture: 'tiles', color: '#fbf4ea', points: rect(-27.4, 12.7, -22.8, 15.7), layer: 4 }, { texture: 'tiles', color: '#fbf4ea', points: rect(-19.6, 18.2, -16.4, 22), layer: 4 },
  // Allotments: earth beds between straw paths
  { texture: 'dirt', color: '#d8c39a', points: rect(-34, -13.9, -12.2, 7.9), layer: 1 },
  { texture: 'grass', color: '#9fc67c', points: rect(-33.8, -13.8, -23.8, -10.2), layer: 2 },
  ...beds.map(([x, z]) => ({ texture: 'dirt', color: '#8f6a4b', points: rect(x - 3.3, z - 0.62, x + 3.3, z + 0.62), layer: 2, border: { widthM: 0.12, heightM: 0.13, color: '#b9905f' } })),
  { texture: 'brick', color: '#d6a78c', points: rect(-23.4, -9.8, -20.9, 7.9), layer: 3 },
  // Lake: a path of pale slabs all around it
  { texture: 'grass', color: '#9cc873', points: rect(-11.9, -13.9, 17.9, 11.9), layer: 1 },
  { texture: 'paving', color: '#e6dac4', points: ribbon(lakePath, 2.7), layer: 2, border: kerb }, { texture: 'paving', color: '#e6dac4', points: ribbon([lakePath[31], lakePath[32], lakePath[0], lakePath[1]], 2.7), layer: 2 },
  { texture: 'gravel', color: '#c1b49c', points: rect(-11.9, -13.6, 17.9, -11.7), layer: 3 },
  { texture: 'paving', color: '#e6dac4', points: rect(0.4, 8.6, 3.8, 12.2), layer: 3 }, { texture: 'paving', color: '#e6dac4', points: rect(-12.2, -5.7, -8.6, -2.3), layer: 3 },
  // Fair: coral slabs with pale edges, a rink and a carpet of planks
  { texture: 'paving', color: '#e9b7a2', points: rect(-11.9, 12.1, 33.9, 27.9), layer: 1 },
  { texture: 'paving', color: '#f6e9d3', points: ribbon([[2, 12], [2, 15], [-4, 17.4], [-8.6, 20.4], [-6.6, 24.6], [0, 25.6], [6.4, 23.8], [8.2, 18.6], [14, 17], [19.6, 19], [20.2, 24.2], [25, 22.8], [31, 20.6], [26.4, 15.6], [26, 11.8]], 2.5), layer: 2, border: { widthM: 0.14, heightM: 0.03, color: '#c98873' } },
  { texture: 'tiles', color: '#b8c6dc', points: rounded(-3.8, 18.6, 4, 23.4, 1), layer: 4, border: { widthM: 0.22, heightM: 0.2, color: '#d8604a' } },
  { texture: 'planks', color: '#d9bd95', points: oval(14, 22, 4.2, 4.2, 24), layer: 4, border: { widthM: 0.16, heightM: 0.06, color: '#e8b04a' } },
  // Farm: yard, meadow, field
  { texture: 'dirt', color: '#d9bf92', points: rect(18.1, -27.9, 33.9, 11.9), layer: 1 },
  { texture: 'grass', color: '#a5cb7c', points: rect(26.4, -6, 33.9, 5.4), layer: 2 }, { texture: 'dirt', color: '#97704e', points: rect(22.8, 0.6, 26, 5.4), layer: 2, border: { widthM: 0.12, heightM: 0.05, color: '#b9905f' } },
  { texture: 'gravel', color: '#cbb58f', points: ribbon([[26, 12], [25.6, 8.6], [21.4, 6], [21, -6], [21.2, -19], [18, -19]], 2.4), layer: 3 }, { texture: 'gravel', color: '#cbb58f', points: ribbon([[21.2, -8.8], [32, -8.4]], 2.2), layer: 3 },
  // Rose garden: a round place with four beds
  { texture: 'grass', color: '#93bf72', points: rect(-0.9, -27.9, 17.9, -14.1), layer: 1 },
  { texture: 'gravel', color: '#ecdfc6', points: rounded(6.6, -27, 17.4, -14.8, 2), layer: 2, border: kerb },
  ...[[8.6, -25.2], [15.4, -25.2], [8.6, -16.8], [15.4, -16.8]].map(([x, z]) => ({ texture: 'dirt', color: '#8f6a4b', points: oval(x + (x < 12 ? 1 : -1), z + (z < -21 ? 0.9 : -0.9), 1.15, 0.95, 16), layer: 3, border: { widthM: 0.14, heightM: 0.08, color: '#7fae5c' } })),
  { texture: 'tiles', color: '#e2b6a4', points: oval(12, -21, 3.1, 3.1, 24), layer: 3, border: kerb },
  { texture: 'gravel', color: '#ecdfc6', points: rect(2.6, -18.2, 7, -14.2), layer: 3 },
  // Terraces
  { texture: 'grass', color: '#9ccb74', points: rect(-27, -18.1, -1.1, -14.1), y: 1, layer: 1 }, { texture: 'sand', color: '#ead7ae', points: rect(-23.4, -17.1, -1, -15.1), y: 1, layer: 2 },
  { texture: 'grass', color: '#a9d480', points: [[-33.9, -27.9], [-5.1, -27.9], [-5.1, -18.3], [-27.1, -18.3], [-27.1, -14.1], [-33.9, -14.1]], y: 2, layer: 1 }, { texture: 'sand', color: '#ead7ae', points: [[-31.4, -15.4], [-27, -15.4], [-27, -17.4], [-29.4, -17.4], [-29.4, -19.4], [-12, -19.4], [-12, -21.4], [-31.4, -21.4]], y: 2, layer: 2 },
  { texture: 'grass', color: '#b6dd8c', points: [[-26, -27.9], [-1.1, -27.9], [-1.1, -18.3], [-8.4, -18.3], [-8.4, -22.7], [-26, -22.7]], y: 3, layer: 1 }, { texture: 'paving', color: '#ece0cb', points: rounded(-25.4, -27.6, -14, -23.1, 0.8), y: 3, layer: 2 },
];

/** Checked cloth: crossing stripes, darker where they meet. */
const gingham = (x0, z0, x1, z1, light, dark, w = 0.4) => {
  const out = [], [nx, nz] = [Math.floor((x1 - x0) / (2 * w)), Math.floor((z1 - z0) / (2 * w))];
  // Each square is painted once. Two layers at one height would flicker.
  for (let i = 0; i < nz; i++) { const z = z0 + w * (2 * i + 1.5); out.push({ points: [[x0, z], [x1, z]], widthM: w, color: light, dashM: w }); }
  for (let i = 0; i < nx; i++) { const x = x0 + w * (2 * i + 1.5); out.push({ points: [[x, z0], [x, z1]], widthM: w, color: light, dashM: w }, { points: [[x, z0 + w], [x, z1]], widthM: w, color: dark, dashM: w }); }
  return out;
};
export const lines = [
  // Start of the sports day on the lawn, a target for the flying discs
  ...[0, 1, 2].map((i) => ({ points: oval(-17.6, 12.2, 0.5 + i * 0.55, 0.5 + i * 0.55, 18), closed: true, widthM: 0.09, color: [TOMATO, WHITE, TEAL][i] })),
  ...[24.9, 25.9, 26.9].map((z) => ({ points: [[-27, z + 0.6], [-16, z + 0.6]], widthM: 0.07, color: WHITE })),
  // Fair: a star, queue lines
  ...[0, 1, 2, 3, 4].map((i) => ({ points: [[2 + Math.sin(i * 2.513) * 1.2, 15.4 - Math.cos(i * 2.513) * 1.2], [2 + Math.sin((i + 1) * 2.513) * 1.2, 15.4 - Math.cos((i + 1) * 2.513) * 1.2]], widthM: 0.1, color: GOLD })),
  { points: oval(14, 22, 4.55, 4.55, 30), closed: true, widthM: 0.1, color: WHITE }, box(-3.5, 18.9, 3.7, 23.1, WHITE, 0.09), { points: [[-3.4, 21], [3.6, 21]], widthM: 0.09, color: GOLD, dashM: 0.5 },
  ...[0, 1, 2, 3].map((i) => ({ points: [[23.6 + i * 0.7, 24.2], [23.6 + i * 0.7, 25.6]], widthM: 0.08, color: WHITE })),
  // Concert place
  { points: oval(-21, -25.4, 2.35, 2.35, 26), closed: true, widthM: 0.09, color: GOLD },
];

// === Buildings and other scenery. `solid` gives the footprint that stops the ball. ===
const stageKit = createStage();
export const { scenery, surfaces, patterns } = stageKit;
const { solid, put, fence, row, ring, grid, spiral, trail, scene } = stageKit;
const sign = (cm, x, z, ry, y = 0) => put(`gate-sign-${cm}`, x, z, ry, y);
const tree = (m, x, z, y = 0) => { put(m, x, z, x + z, y); solid(x, z, 0.5, 0.5, 3, { y }); };

// Around the park: hedges, then trees and hills
fence('hedge', -34, 28.3, 34, 28.3, 1); fence('hedge', -34.3, -14, -34.3, 28, 1); fence('hedge', 34.3, -28, 34.3, 28, 1); fence('hedge', -1, -28.3, 34, -28.3, 1); fence('balustrade', -34, -28.2, -1, -28.2, 0.9, { y: 2 });
// Between the zones
// A ball that jumps off a trampoline does not clear the hedges of the lawn and of the fair.
fence('hedge', -34, 8, -24.1, 8, 1, { kind: 'wall' }); fence('hedge', -19.9, 8, -12, 8, 1, { kind: 'wall' });
fence('hedge', -12, 8, -12, 17.9, 1, { kind: 'wall' }); fence('hedge', -12, 22.1, -12, 28, 1, { kind: 'wall' }); fence('hedge', -12, -2.1, -12, 8, 1);
fence('plank-fence', -12, 12, -0.3, 12, 0.95); fence('plank-fence', 4.3, 12, 18, 12, 0.95); fence('plank-fence', 18, 12, 23.7, 12, 0.95, { kind: 'wall' }); fence('plank-fence', 28.3, 12, 34, 12, 0.95, { kind: 'wall' });
// Higher where the park train passes, or a ball could climb over from a wagon.
const high = { stretch: 1.6 };
fence('hedge', -12, -14, -12, -5.9, 1.6, high); fence('hedge', 18, -14, 18, -8, 1.6, high); fence('hedge', 18, -8, 18, 12, 1); fence('hedge', 18, -28, 18, -21.2, 1); fence('hedge', 18, -16.8, 18, -14, 1); fence('hedge', -1, -14, 18, -14, 1.6, high);
// The size signs stand at least 1 m beside the way, or the camera of a large ball looks at their back.
sign(50, -25.2, 8.6, 0); sign(50, -18.8, 7.4, PI); sign(78, -12.7, -7.1, -PI / 2); sign(78, -11.4, -0.9, PI / 2); sign(112, -1.6, 11.3, PI); sign(140, 29.7, 12.7, 0); sign(140, 22.4, 11.3, PI); sign(156, 18.7, -15.6, PI / 2); sign(172, -22.4, -9.2, 0); sign(124, -12.8, 23.4, -PI / 2); sign(124, -11.3, 23, PI / 2);

// Lawn
put('picnic-arch', -32.6, 24.4, PI / 2); for (const z of [21.8, 27]) solid(-32.6, z, 0.4, 0.4, 3);
tree('tree-round', -21.6, 19); tree('tree-pink', -13.6, 26.4); tree('tree-tall', -32.6, 21); tree('tree-round', -32.6, 9.6); tree('tree-pink', -13.8, 14.4); tree('tree-round', -25.4, 26.9); tree('tree-tall', -13.7, 9.8);
put('bunting', -28, 27.3); put('bunting', -20, 27.3); put('bunting', -29, 8.7); put('bunting', -16, 8.8);
// Allotments
put('greenhouse', -30.6, -12); solid(-30.6, -12, 5.6, 3.1, 3); put('garden-shed', -14.1, -12.2, -0.1); solid(-14.1, -12.2, 2.9, 2.3, 2.8);
for (const z of [-5.4, 3.4]) { put('pole', -33.6, z); solid(-33.6, z, 0.3, 0.3, 7); }
tree('tree-round', -25.8, -11.8);
// Lake
put('bridge', 3, -5, 0); solid(3, -5.05, 2, 6.3, 0.15, { kind: 'platform', id: 'bridge', color: '#bf9364' });
put('willow', 1.7, 0.7, 0.4, 0.42); solid(1.7, 0.7, 0.6, 0.6, 3);
put('boathouse', 13.6, 9.6, PI); solid(13.6, 9.6, 4.6, 3.4, 4); put('halt', 11, -10.9); solid(11, -11.6, 3.6, 0.2, 2);
for (let x = -9.9; x <= 17; x += 4) put('mini-track', x, -12.65);
[[-7.6, -2.6], [-7.2, 1.8], [-5, 4], [12.8, -3.4], [13.2, 2.4], [9.6, 5], [6.8, -6.4]].forEach(([x, z], i) => put('reeds', x, z, i, -0.05));
tree('willow', -10.6, 9.6); tree('tree-round', -10.8, 5.2); tree('tree-pink', 16.8, 9.8); tree('tree-tall', -10.9, -10.2); tree('tree-round', 17, -10.2); tree('tree-pink', -5, 10.8); tree('tree-round', 8.6, 11.1);
// Fair
put('fair-arch', 2, 12.1); for (const x of [-0.4, 4.4]) solid(x, 12.1, 0.42, 0.42, 3);
put('tent-red', -8.8, 14.9); solid(-8.8, 14.9, 4.9, 4.9, 4); put('tent-gold', 8.6, 14.3); solid(8.6, 14.3, 4.9, 4.2, 4); put('tent-blue', 20.6, 14.6); solid(20.6, 14.6, 4.9, 4.7, 4);
put('helter-skelter', -10, 25.8, PI * 0.8); solid(-10, 25.8, 2.8, 2.8, 8);
put('carousel', 14, 22, 0); solid(14, 22, 1.7, 1.7, 5); solid(14, 22, 5.6, 5.6, 0.1, { kind: 'platform', id: 'carousel-floor', color: '#cfae86' });
put('ferris-wheel', 29, 26.1); solid(29, 26.1, 5.4, 2.7, 9);
for (const [m, x] of [['stall-sweets', -4.6], ['stall-toss', 7.4], ['stall-prizes', 19.6]]) { put(m, x, 27.05, PI); solid(x, 27.05, 3.2, 1.6, 3.2); }
[[-3.2, 13], [16.6, 13.4], [31, 13.4]].forEach(([x, z]) => put('bunting', x, z));
for (const [x, z] of [[-6.2, 13], [-0.2, 13], [13.6, 13.4], [19.6, 13.4], [28, 13.4], [34, 13.4]]) solid(x, z, 0.16, 0.16, 3);
// Farm
put('farm-arch', 26, 11.9); for (const x of [23.5, 28.5]) solid(x, 11.9, 0.42, 0.42, 3);
put('barn', 28.6, -22.6); solid(28.6, -22.6, 8.1, 6.5, 6.4); put('silo', 22.4, -25.8); solid(22.4, -25.8, 2.6, 2.6, 7); put('windmill', 31, 8.6, -PI / 2); solid(31, 8.6, 3.6, 3.6, 7);
put('farmhouse', 30.6, -13.4); solid(30.6, -13.4, 6.4, 4.4, 5);
fence('rail-fence', 26.3, 5.5, 33.9, 5.5, 0.95); fence('rail-fence', 26.3, -2, 26.3, 5.5, 0.95); fence('rail-fence', 26.3, -6.1, 26.3, -5, 0.95); fence('rail-fence', 26.3, -6.1, 33.9, -6.1, 0.95);
tree('tree-round', 19.4, 10.2); tree('tree-tall', 19.4, -11); tree('tree-pink', 33, -26.8);
// Rose garden
put('fountain', 12, -21); solid(12, -21, 3.4, 3.4, 3); put('rose-pergola', 5, -16.2, PI / 2); for (const z of [-18.1, -14.3]) solid(5, z, 1.1, 0.24, 3);
[['tree-pink', 2, -25.6], ['tree-pink', 5.1, -21.4], ['tree-pink', 0.4, -21]].forEach(([m, x, z]) => tree(m, x, z));
// The orchard below the top terrace is open to the south, so that a ball that falls down there gets out
fence('hedge', -0.9, -19, 1.2, -19, 1); fence('hedge', 5.2, -19, 6, -19, 1); fence('hedge', 6, -28, 6, -19, 1);
// Hill: a way that winds up over three terraces
const terrace = (id, x0, z0, x1, z1, top, color) => surfaces.push({ id, kind: 'platform', position: [(x0 + x1) / 2, top / 2, (z0 + z1) / 2], size: [x1 - x0, top, z1 - z0], color, texture: 'blocks', climbable: true });
// The upper terraces end 2 cm further in, so that no two walls lie in one plane.
terrace('terrace-1', -34, -28, -1, -14, 1, '#c9bfae'); terrace('terrace-2-west', -33.98, -27.98, -27, -14.02, 2, '#c2b7a5'); terrace('terrace-2', -33.98, -27.98, -5, -18.2, 2, '#c2b7a5'); terrace('terrace-3', -26, -27.96, -1.02, -22.6, 3, '#bbb09d'); terrace('terrace-3-east', -8.4, -27.96, -1.02, -18.18, 3, '#bbb09d');
const slope = (id, x, z, w, d, y0, y1, rampDirection, extra) => surfaces.push({ id, kind: 'ramp', position: [x, (y0 + y1) / 2, z], size: [w, y1 - y0, d], color: '#ddcba6', texture: 'sand', rampDirection, climbable: true, ...extra });
slope('hill-ramp-1', 0.8, -16.1, 3.6, 4, 0, 1, '-x'); slope('hill-ramp-2', -25.2, -16.1, 3.6, 4, 1, 2, '-x'); slope('hill-ramp-3', -10.2, -20.4, 3.6, 4.2, 2, 3, '+x');
slope('hill-ramp-allotments', -19, -12.2, 4.2, 3.6, 0, 1, '-z');
fence('hedge', -21.3, -14, -21.3, -9.9, 1); fence('hedge', -16.7, -14, -16.7, -9.9, 1);
fence('balustrade', -16.9, -14.15, -1, -14.15, 0.85, { y: 1 }); fence('balustrade', -27, -14.15, -21.1, -14.15, 0.85, { y: 1 }); fence('balustrade', -34, -14.15, -27, -14.15, 0.85, { y: 2 });
fence('balustrade', -23, -18.35, -19.6, -18.35, 0.85, { y: 2 }); fence('balustrade', -15.4, -18.35, -8.6, -18.35, 0.85, { y: 2 }); fence('balustrade', -26, -22.75, -19.4, -22.75, 0.85, { y: 3 }); fence('balustrade', -15.4, -22.75, -8.6, -22.75, 0.85, { y: 3 }); fence('balustrade', -8.4, -18.35, -1, -18.35, 0.85, { y: 3 });
put('bandstand', -21, -25.4, 0, 3); solid(-21, -25.4, 3.3, 3.3, 0.32, { y: 3, kind: 'platform', id: 'bandstand', color: '#e8553d' });
[['tree-round', -32.6, -26.6, 2], ['tree-tall', -32.8, -23.6, 2], ['tree-pink', -2.4, -26.6, 3], ['tree-round', -2.4, -19.6, 3], ['tree-pink', -33, -15.4, 2]].forEach(([m, x, z, y]) => tree(m, x, z, y));
// Beyond the edge
[[-60, -50, 2.2], [-20, -66, 2.8], [25, -62, 2.4], [62, -45, 2.4], [72, 10, 2.1], [55, 60, 2.6], [0, 78, 2.7], [-58, 55, 2.4], [-76, 0, 2.3]].forEach(([x, z, s]) => put('hill-far', x, z, x, 0, s));
[[-39, 20], [-40, 12], [-38.6, 4], [-40, -4], [-39, -11], [-38, 31], [-28, 33], [-19, 32], [-9, 33.6], [1, 32], [11, 33.4], [22, 32.4], [33, 33], [39, 24], [40, 14], [38.6, 5], [40, -5], [39, -16], [40, -26], [31, -33], [20, -32.4], [9, -34], [-3, -33]].forEach(([x, z], i) => put(['tree-round', 'tree-tall', 'tree-pink', 'tree-round'][i % 4], x, z, i, 0, 1.25));
[[44, -36, -0.8], [-46, 36, 2.4], [46, 36, -2.4]].forEach(([x, z, r]) => put('far-house', x, z, r));

surfaces.push(
  { id: 'lake', kind: 'pond', position: [LAKE.x, -LAKE.depth / 2, LAKE.z], size: [LAKE.w, LAKE.depth, LAKE.d], color: '#a99870', texture: 'dirt', hidden: true },
  { id: 'island', kind: 'hill', position: [ISLAND.x, -LAKE.depth + ISLAND.h / 2, ISLAND.z], size: [ISLAND.w, ISLAND.h, ISLAND.d], color: '#8fbd66', texture: 'grass', hidden: true },
  { id: 'trampoline', kind: 'launcher', position: [-17.6, 0.06, 26.6], size: [1.8, 0.12, 1.8], color: PINK, launchSpeedMps: 7.5 },
  { id: 'strongman-pad', kind: 'launcher', position: [23, 0.06, 26.6], size: [1.8, 0.12, 1.8], color: GOLD, launchSpeedMps: 9 },
);
const shuttle = { points: [[0, 0, 0], [18.6, 0, 0]], speedMps: 1.7, style: 'roll' };
surfaces.push(
  { id: 'park-loco', kind: 'wall', position: [-4.3, 0.85, -12.65], size: [2.5, 1.7, 1.2], color: TEAL, model: 'bundlebop:park-loco', motion: shuttle },
  { id: 'park-wagon-1', kind: 'platform', position: [-7, 0.27, -12.65], size: [2.4, 0.54, 1.3], color: '#c99a68', climbable: true, model: 'bundlebop:park-wagon', motion: shuttle },
  { id: 'park-wagon-2', kind: 'platform', position: [-9.7, 0.27, -12.65], size: [2.4, 0.54, 1.3], color: '#c99a68', climbable: true, model: 'bundlebop:park-wagon', motion: shuttle },
);

lines.push(...gingham(-26.4, 19.4, -21.4, 22.6, '#ee9a8c', '#dd5f4d'), ...gingham(-27.4, 12.7, -22.8, 15.7, '#a9bfe2', '#6d8fc9'), ...gingham(-19.6, 18.2, -16.4, 22, '#f2cf7d', '#e2a838'));

// === Items ===
// 1 Gingham Lawn: a line from the arch to the hedge, three picnics, croquet and a sports day
trail('gingham-lawn', 'lawn-line-1', ['ladybird', 'button', 'strawberry'], [[-29.4, 24.4], [-25.5, 24], [-22, 24.6]], 0.42, { scale: 1.8 });
trail('gingham-lawn', 'lawn-line-2', ['cupcake', 'lemon', 'egg', 'orange'], [[-21.6, 24.8], [-19, 25], [-15.6, 23], [-15, 19]], 0.42, { scale: 1.35 });
trail('gingham-lawn', 'lawn-line-3', ['honey-jar', 'apple', 'cheese', 'juice-bottle'], [[-15.4, 18], [-19, 15.8], [-24, 17.6], [-28.4, 18.6]], 0.5, { scale: 1.2 });
trail('gingham-lawn', 'lawn-line-4', ['football', 'thermos', 'melon-slice', 'frisbee'], [[-29.8, 18], [-31, 15], [-28.4, 11.4], [-23.6, 10.4]], 0.6);
row('gingham-lawn', 'path-daisies-n', 'daisy', [-30.6, 22.7], [-22, 23.1], 20, { scale: 1.2 }); row('gingham-lawn', 'path-daisies-s', 'daisy', [-30.6, 25.9], [-26.6, 25.7], 10, { scale: 1.2 });
scene('gingham-lawn', 'picnic-red', [['picnic-basket', -23.9, 21, 0.4], ['sandwich', -25.4, 20.3], ['sandwich', -25.4, 21], ['sandwich', -25.4, 21.7], ['cupcake', -24.8, 20], ['cupcake', -24.8, 22], ['teacup', -22.4, 20.3], ['teacup', -22.4, 21], ['teacup', -22.4, 21.7], ['melon', -23, 22], ['thermos', -23, 20], ['picnic-dad', -26.9, 21, PI / 2, ADULT], ['grandma', -20.9, 21.6, -PI / 2, ADULT], ['toddler', -24, 18.9, 0, CHILD], ['pupil-b', -22.7, 18.8, 0, CHILD]]);
scene('gingham-lawn', 'picnic-blue', [['cool-box', -25.2, 14.2, 0.2], ['ice-lolly', -26.4, 13.4], ['ice-lolly', -26.4, 14.2], ['ice-lolly', -26.4, 15], ['juice-bottle', -24, 13.4], ['juice-bottle', -24, 14.2], ['juice-bottle', -24, 15], ['cheese', -25.7, 13.2], ['cheese', -24.7, 15.2], ['pupil-a', -27.9, 13.6, PI / 2, CHILD], ['pupil-d', -27.9, 14.9, PI / 2, CHILD], ['pupil-c', -22.2, 14.2, -PI / 2, CHILD]]);
scene('gingham-lawn', 'picnic-gold', [['picnic-basket', -18, 20.1, 1.2], ['bread', -18.8, 19], ['bread', -17.2, 19], ['tomato', -18.4, 18.7], ['tomato', -17.6, 18.7], ['egg', -18.8, 21.2], ['egg', -18.4, 21.4], ['egg', -18, 21.2], ['honey-jar', -17.2, 21.3], ['sun-hat', -17, 20.4], ['grandpa', -20.1, 20.2, PI / 2, ADULT]]);
grid('gingham-lawn', 'croquet-hoops', 'hoop', [-30.4, 11.9], 2, 3, 1.3, -0.9, { yaw: 0 }); row('gingham-lawn', 'croquet-balls', ['orange', 'plum', 'lemon'], [-31, 12.7], [-28.6, 12.7], 6); row('gingham-lawn', 'croquet-mallets', 'mallet', [-33, 12.6], [-33, 15.4], 4, { yaw: PI / 2 });
ring('gingham-lawn', 'target-discs', 'frisbee', [-17.6, 12.2], 1.05, 7); row('gingham-lawn', 'shuttlecocks', 'shuttlecock', [-20.6, 14.6], [-20.6, 12.4], 5, { scale: 1.6 });
row('gingham-lawn', 'egg-race-1', 'egg', [-26.6, 25], [-22, 25.7], 9, { scale: 1.4 }); row('gingham-lawn', 'potato-race', 'potato', [-22.4, 27.2], [-19.2, 27.2], 8, { scale: 1.3 }); row('gingham-lawn', 'sack-race', 'mail-sack', [-23.6, 26.4], [-19.4, 26.4], 6);
row('gingham-lawn', 'hedge-pinwheels', 'pinwheel', [-33, 9], [-25.6, 9], 11); row('gingham-lawn', 'hedge-flamingos', 'flamingo', [-18.8, 9.2], [-14.6, 9.2], 6, { yaw: PI / 2 });
ring('gingham-lawn', 'tree-mushrooms', 'mushroom', [-21.6, 19], 0.85, 9, { startDeg: 200, sweepDeg: 300 }); ring('gingham-lawn', 'tree-acorns', ['acorn', 'plum'], [-13.8, 14.4], 0.9, 10, { scale: 1.5 });
spiral('gingham-lawn', 'ant-spiral', ['ladybird', 'strawberry'], [-28.9, 16.5], 0.2, 1.1, 1.8, 16, { scale: 1.6 });
row('gingham-lawn', 'gate-cool-boxes', 'cool-box', [-23.75, 8.05], [-20.25, 8.05], 7, { scale: 0.99 });
row('gingham-lawn', 'lawn-turnstiles', 'turnstile', [-12, 18.35], [-12, 21.65], 5, { yaw: PI / 2, scale: 1.1 });
row('gingham-lawn', 'lawn-benches', 'park-bench', [-28.4, 20.4], [-30.8, 20.8], 2, { yaw: PI }); row('gingham-lawn', 'lawn-deck-chairs', 'deck-chair', [-32.9, 17], [-32.9, 19.6], 3, { yaw: PI / 2 });
scene('gingham-lawn', 'lawn-walks', [['kite-runner', -20, 17, 0, 1, loop(4.4, -0.8, 1.4)], ['puppy', -31, 22, 0, 1.1, loop(7, 0.4, 1.7, 0.2)], ['dog-walker', -30, 26.8, 0, ADULT, { points: [[0, 0, 0], [3.4, 0, 0]], speedMps: 0.7, style: 'walk' }], ['butterfly', -27, 20.4, 0, 1.4, loop(9, 4, 1.2, 0.1, 'fly'), 0.9], ['butterfly', -19, 11, 0, 1.4, loop(-9, 6, 1.1, 0.6, 'fly'), 0.8], ['paper-plane', -30, 12, 0, 1, loop(15, 12, 2.6, 0, 'fly'), 3.4]]);
scene('gingham-lawn', 'park-painter', [['painter', -15.6, 11.8, -PI / 2, ADULT], ['sun-hat', -14.8, 12.6], ['paint-tin', -14.9, 11.1], ['paint-tin', -15.4, 10.8]]);

// 2 Allotments: one crop in each bed, bees, water and a crowd of scarecrows
const crop = (id, objects, x, z, count, rest) => row('allotments', id, objects, [x - 2.9, z], [x + 2.9, z], count, rest);
crop('bed-carrots', 'carrot', -27.8, 3.4, 13, { scale: 1.5 }); crop('bed-cabbages', 'cabbage', -17.6, 3.4, 11, { scale: 1.2 }); crop('bed-tomatoes', 'tomato', -27.8, 1.2, 14, { scale: 1.8 }); crop('bed-turnips', 'turnip', -17.6, 1.2, 12, { scale: 1.3 });
crop('bed-corn', 'corn-stalk', -27.8, -1, 9); crop('bed-pumpkins', 'pumpkin', -17.6, -1, 9, { scale: 1.2 }); crop('bed-beans', 'bean-poles', -27.8, -3.2, 7); crop('bed-sunflowers', 'sunflower', -17.6, -3.2, 8, { scale: 0.9 }); crop('bed-potatoes', 'potato', -27.8, -5.4, 14, { scale: 1.9 }); crop('bed-tulips', ['tulip-red', 'tulip-gold', 'tulip-pink'], -17.6, -5.4, 13);
trail('allotments', 'plot-line-1', ['turnip', 'milk-bottle', 'corn-cob', 'trowel'], [[-24, 6.5], [-28, 6.5], [-32.4, 5.4], [-32.4, 0]], 0.6, { scale: 1.25 });
trail('allotments', 'plot-line-2', ['watering-can', 'hen', 'lunch-crate'], [[-32.4, -1], [-32.4, -5], [-31.4, -8.7], [-27, -9], [-23.4, -8.6]], 0.85, { scale: 1.1 });
trail('allotments', 'plot-line-3', ['pumpkin', 'melon', 'cabbage', 'sun-hat'], [[-22.2, -7.6], [-22.2, 3.2]], 0.75, { scale: 1.15 }); trail('allotments', 'plot-line-4', ['bread', 'flowerpot', 'watering-can'], [[-21, 5], [-14.6, 4.8], [-13.7, 1], [-13.7, -2.6]], 0.75, { scale: 1.1 });
row('allotments', 'gate-beehives', 'beehive', [-12, -5.45], [-12, -2.55], 5, { yaw: -PI / 2 });
scene('allotments', 'bee-yard', [['beehive', -15.2, -7.4, 0], ['beehive', -14, -7.4, 0], ['beekeeper', -16.4, -7.6, PI / 2, ADULT], ['honey-jar', -15.4, -6.5, 0, 1.3], ['honey-jar', -14.9, -6.5, 0, 1.3], ['honey-jar', -14.4, -6.5, 0, 1.3], ['honey-jar', -13.9, -6.5, 0, 1.3]]);
row('allotments', 'greenhouse-pots', 'flowerpot', [-33, -10.05], [-28.2, -10.05], 9); row('allotments', 'rain-barrels', 'water-butt', [-27.2, -13.3], [-27.2, -11], 3); row('allotments', 'gnome-guard', 'gnome', [-23.6, 7.3], [-33, 7.3], 11, { yaw: PI });
row('allotments', 'churns', 'milk-churn', [-18.8, 7.2], [-13, 7.2], 8); row('allotments', 'wheelbarrows', 'wheelbarrow', [-24.6, -7.4], [-29.6, -7.4], 3, { yaw: 0.6 }); row('allotments', 'gate-sunflowers', 'sunflower', [-20.85, -10], [-17.15, -10], 5);
ring('allotments', 'chick-ring', 'chick', [-24.6, -10.6], 0.75, 9, { face: 'along', scale: 1.4 }); scene('allotments', 'hen-lunch', [['hen', -24.6, -10.6, 1, 1.1], ['corn-cob', -24.9, -10.3], ['corn-cob', -24.3, -10.9]]);
scene('allotments', 'growers', [['gardener', -24.2, 2.3, PI / 2, ADULT], ['farmer', -20.7, -2.1, -PI / 2, ADULT], ['scarecrow', -31.8, 2.3, PI / 2], ['scarecrow', -31.8, -2.1, PI / 2], ['scarecrow', -13.4, 2.3, -PI / 2], ['grandpa', -23.9, -4.3, PI / 2, ADULT], ['wheelbarrow', -15, 6, 1.2], ['snail', -30, 4.4, 1, 1.6], ['snail', -26, 4.4, 1, 1.6], ['snail', -19, 4.4, 1, 1.6]]);
scene('allotments', 'plot-walks', [['goose-parade', -23.2, 5, 0, 1, { points: [[0, 0, 0], [0, 0, -12]], speedMps: 0.7, style: 'walk' }], ['butterfly', -30, -4, 0, 1.4, loop(12, 7, 1.2, 0.3, 'fly'), 1.1], ['butterfly', -16, -2, 0, 1.4, loop(-10, 5, 1, 0.8, 'fly'), 1.2]]);

// 3 Boating Lake: once around the water, over the bridge to the island
const shore = (r, a) => [LAKE.x + Math.cos(a) * (11 + r), LAKE.z + Math.sin(a) * (7.5 + r)];
const arc = (r, a0, a1, n = 9) => Array.from({ length: n }, (_, i) => shore(r, a0 + ((a1 - a0) * i) / (n - 1)));
trail('boating-lake', 'lake-line-n', ['lantern', 'duck', 'picnic-basket', 'sun-hat'], arc(1.9, PI * 1.12, PI * 1.47), 0.95, { scale: 1.25 });
trail('boating-lake', 'lake-line-ne', ['thermos', 'candy-floss', 'watering-can', 'football'], arc(1.9, PI * 1.54, PI * 1.94), 0.9, { scale: 1.3 });
trail('boating-lake', 'lake-line-se', ['life-ring', 'suitcase', 'mail-sack'], arc(1.9, PI * 0.02, PI * 0.4), 1.1, { scale: 1.05 }); trail('boating-lake', 'lake-line-sw', ['football', 'beach-ball', 'pumpkin'], arc(1.9, PI * 0.6, PI * 0.97), 0.95, { scale: 1.2 });
ring('boating-lake', 'shore-tulips', ['tulip-gold', 'tulip-gold', 'tulip-pink', 'tulip-pink', 'daisy', 'daisy'], [LAKE.x, LAKE.z], [11.5, 8], 60, { startDeg: 285, sweepDeg: 330, scale: 1.2 });
ring('boating-lake', 'lily-ring', ['lily-pad', 'lily-pad', 'paper-boat'], [LAKE.x, LAKE.z], [7.6, 5.2], 26, { startDeg: 290, sweepDeg: 320, scale: 1.3 }); ring('boating-lake', 'frog-ring', 'frog', [LAKE.x, LAKE.z], [9.9, 6.7], 18, { startDeg: 290, sweepDeg: 320, face: 'in', scale: 1.7 });
row('boating-lake', 'bridge-lanterns', 'lantern', [3, -7.6], [3, -2.8], 7); ring('boating-lake', 'island-gnomes', 'gnome', [3, -0.2], [1.85, 1.6], 7, { face: 'out', startDeg: 185, sweepDeg: 280 }); scene('boating-lake', 'island-treasure', [['toy-chest', 3.7, 0.7, 0.3], ['scout', 4.6, -0.4, -1.4, CHILD], ['flamingo', 2.4, -1.2, 0.6], ['flamingo', 3.3, -0.7, 2]]);
row('boating-lake', 'swan-row', 'swan-boat', [8.1, 1.4], [8.1, -1.6], 2, { yaw: 2.9 }); row('boating-lake', 'row-boats', 'rowing-boat', [-2.5, 0.6], [-2.1, -2.3], 2, { yaw: 0.2 });
row('boating-lake', 'shore-deck-chairs', 'deck-chair', [-3.6, 11.1], [-0.9, 11.1], 3, { yaw: PI }); row('boating-lake', 'shore-deck-chairs-e', 'deck-chair', [17, -6], [17, 4.6], 7, { yaw: -PI / 2 }); row('boating-lake', 'shore-benches', 'park-bench', [-11.2, -0.4], [-11.2, 3.4], 3, { yaw: PI / 2 });
row('boating-lake', 'halt-cases', ['suitcase', 'backpack', 'picnic-basket'], [7, -11.2], [15.4, -11.2], 10); row('boating-lake', 'halt-queue', ['shopper', 'pupil-c', 'grandma', 'commuter-2'], [9.4, -9.4], [12.6, -9.4], 4, { yaw: PI, scale: ADULT });
scene('boating-lake', 'wagon-load', [['hay-bale', -7, -12.65, 0, 0.7], ['milk-churn', -10.2, -12.65], ['milk-churn', -9.5, -12.65], ['barrel', -8.95, -12.65, 0, 0.8]]);
row('boating-lake', 'hedge-urns', 'urn', [-9.4, -13.5], [17, -13.5], 12);
scene('boating-lake', 'boat-hire', [['boatman', 11.2, 7.4, PI, ADULT], ['life-ring', 12.4, 7.4], ['life-ring', 13.2, 7.4], ['life-ring', 14, 7.4], ['fish', 11.7, 6.6, 1], ['ice-cream-seller', -8.4, 9.4, 2.4, ADULT], ['bird-watcher', -7.8, -8.6, 2.2, ADULT], ['painter', 14.4, -9.6, 0.4, ADULT]]);
row('boating-lake', 'gate-turnstiles', 'turnstile', [0.35, 12], [3.65, 12], 5);
scene('boating-lake', 'lake-walks', [['jogger', -9.6, 7.6, 0, ADULT, loop(2, -6, 1.6, 0.4)], ['cyclist', 5, 9.1, 0, ADULT, { points: [[0, 0, 0], [3.6, 0, 0], [3.6, 0, 1], [0, 0, 1]], speedMps: 1.6, style: 'roll' }], ['dog-walker', 6, -9.6, 0, ADULT, loop(-10, 0.6, 0.8, 0.2)], ['goose', -5, -3.6, 0, 1.4, loop(3.4, 1.2, 0.5)], ['duck', 7.4, -3.4, 0, 1.2, loop(2.6, 1.4, 0.4)], ['duckling', 6.9, -3.4, 0, 1.4, loop(2.6, 1.4, 0.4, 0.94)], ['duckling', 6.4, -3.4, 0, 1.4, loop(2.6, 1.4, 0.4, 0.88)]]);

// 4 Fun Fair: from the arch past the big tents to the rink, the carousel and the wheel
trail('fun-fair', 'fair-line-1', ['popcorn', 'candy-floss', 'toffee-apple'], [[1.4, 14.2], [-3.6, 17.2], [-8.2, 20.2], [-6.6, 24.2]], 0.8, { scale: 1.6 }); trail('fun-fair', 'fair-line-2', ['suitcase', 'traffic-cone', 'mail-sack'], [[-5, 25], [0, 25.4], [5.6, 24]], 1.15);
trail('fun-fair', 'fair-line-3', ['cargo-crate', 'barrel', 'ring-toss'], [[7.4, 21.6], [8, 18.6], [13.6, 17.2], [19, 18.6]], 1.5); trail('fun-fair', 'fair-line-4', ['urn', 'ring-toss', 'oil-drum'], [[20, 20.6], [20.4, 23.6], [25, 22.6], [30.4, 20.8]], 1.6);
const circle = Array.from({ length: 20 }, (_, i) => [2.35 * (Math.cos((i / 20) * 2 * PI) - 1), 0, 2.35 * Math.sin((i / 20) * 2 * PI)]);
scene('fun-fair', 'carousel-ride', Array.from({ length: 7 }, (_, i) => [['carousel-horse', 'carousel-horse-gold', 'carousel-horse-plum'][i % 3], 16.35, 22, 0, 1, { points: circle, speedMps: 1.5, phase: Number((i / 7).toFixed(3)), style: 'roll' }]));
scene('fun-fair', 'bumper-rink', [['bumper-car', -2.4, 19.6, 0, 1, loop(4.6, 2.6, 1.7, 0, 'roll')], ['bumper-car', -2.4, 19.6, 0, 1, loop(4.6, 2.6, 1.7, 0.36, 'roll')], ['bumper-car', -2.4, 19.6, 0, 1, loop(4.6, 2.6, 1.7, 0.7, 'roll')], ['clown', 0.2, 21, 0, ADULT]]);
row('fun-fair', 'balloon-row-w', ['balloon-red', 'balloon-gold', 'balloon-teal'], [-11.4, 18.2], [-11.4, 23.4], 9, { scale: 1.15 }); row('fun-fair', 'balloon-row-s', ['balloon-gold', 'balloon-teal', 'balloon-red'], [9.8, 27.2], [17, 27.2], 12, { scale: 1.15 }); ring('fun-fair', 'carousel-balloons', ['balloon-red', 'balloon-gold', 'balloon-teal'], [14, 22], 4.5, 14, { startDeg: 310, sweepDeg: 220 });
grid('fun-fair', 'prize-teddies', ['teddy', 'bunny-plush'], [17.9, 25.4], 5, 1, 0.85, 0.7, { yaw: PI, scale: 1.2 }); grid('fun-fair', 'toss-bottles', 'milk-bottle', [6.2, 25.7], 6, 2, 0.45, 0.4, { scale: 1.6 }); row('fun-fair', 'sweets-apples', ['toffee-apple', 'cupcake'], [-6, 25.8], [-3.2, 25.8], 8, { scale: 1.7 });
row('fun-fair', 'ticket-queue', ['pupil-a', 'shopper', 'pupil-c', 'grandpa', 'pupil-d', 'commuter'], [23.4, 24.9], [27, 24.5], 6, { yaw: PI / 2, scale: ADULT }); row('fun-fair', 'tent-queue', ['toddler', 'pupil-b', 'shopkeeper', 'pupil-a'], [-9.6, 18.2], [-6.4, 18.2], 5, { yaw: PI, scale: ADULT });
row('fun-fair', 'fence-tables', 'picnic-table', [12.6, 13.4], [16.4, 13.4], 2, { yaw: 0 }); row('fun-fair', 'fence-bins', 'wheelie-bin', [-5.4, 12.7], [-1.4, 12.7], 5); row('fun-fair', 'fence-cones', 'traffic-cone', [29.2, 14.4], [33.2, 14.4], 6); row('fun-fair', 'east-bumpers', 'bumper-car', [32.6, 16.6], [32.6, 18.2], 2, { yaw: -PI / 2 });
scene('fun-fair', 'fair-carts', [['popcorn-cart', 5.4, 19.8, -0.5], ['popcorn-cart', 23.6, 19.2, 2.8], ['fruit-cart', -4.4, 14.6, 0.3], ['vending-machine', 17.2, 14.6, 0], ['ice-cream-seller', 4.6, 21.4, -1.4, ADULT], ['balloon-seller', 5.2, 15.4, -0.6, 1.1], ['showman', -1, 13.8, 0.6, ADULT], ['showman', 19, 20.9, -1.2, ADULT], ['tuba-player', 12.2, 15.8, 0.2, ADULT], ['clown', 29, 18.6, -0.8, ADULT], ['phone-box', 33, 27, -PI / 2]]);
row('fun-fair', 'fair-lamps', 'town-lamp', [-7.6, 27.2], [23.4, 15.2], 2); row('fun-fair', 'gate-hay-bales', 'hay-bale', [24.4, 12], [27.6, 12], 3, { scale: 0.99 });
scene('fun-fair', 'fair-walks', [['stilt-walker', 22, 16.6 + 2, 0, 1, loop(6, 1.4, 0.8)], ['unicycle-juggler', 9, 19.4, 0, 1, { points: [[0, 0, 0], [0, 0, 5]], speedMps: 1, style: 'roll' }], ['pie-waiter', -9.6, 19, 0, ADULT, loop(3, 3.4, 0.8)], ['balloon-seller', 21.6, 25, 0, 1.1, { points: [[0, 0, 0], [0, 0, -5]], speedMps: 0.6, style: 'walk' }]]);

// 5 Hayloft Farm: bales, a pumpkin field, a paddock and the yard in front of the barn
trail('hayloft-farm', 'farm-line-1', ['cargo-crate', 'milk-churn', 'wheat-sheaf', 'barrel'], [[25.6, 9.6], [21.6, 6.2], [21, 0], [21.2, -7]], 1.5, { scale: 1.1 }); trail('hayloft-farm', 'farm-line-2', ['wheat-sheaf', 'water-butt', 'oil-drum'], [[23, -8.8], [28, -8.4], [32.6, -8.2]], 1.5, { scale: 1.1 });
trail('hayloft-farm', 'farm-line-3', ['hay-bale', 'wheelbarrow'], [[21.2, -11], [21, -16.4]], 1.8);
grid('hayloft-farm', 'pumpkin-field', 'pumpkin', [23.2, 1.1], 4, 5, 0.8, 0.95, { scale: 1.5 }); row('hayloft-farm', 'corn-row', 'corn-stalk', [18.8, 8.4], [18.8, -9.6], 15); row('hayloft-farm', 'arch-sunflowers', 'sunflower', [19.4, 11.2], [23, 11.2], 4);
grid('hayloft-farm', 'sheep-flock', 'sheep', [28, 1.4], 4, 3, 1.3, 1.3, { yaw: PI / 2, scale: 1.4 }); row('hayloft-farm', 'cow-row', 'cow', [28.2, -1.4], [32.4, -1.4], 3, { yaw: 0, scale: 1.1 }); row('hayloft-farm', 'pony-row', 'pony', [28.4, -4.4], [32.4, -4.4], 3, { yaw: PI });
row('hayloft-farm', 'yard-crates', ['lunch-crate', 'watering-can', 'turnip'], [22.9, -10.6], [26.6, -10.9], 7, { scale: 1.5 }); grid('hayloft-farm', 'yard-eggs', 'egg', [28.4, 11.1], 6, 2, 0.5, 0.4, { scale: 2.2 }); ring('hayloft-farm', 'silo-sheaves', 'wheat-sheaf', [22.4, -25.8], 1.95, 4, { startDeg: 60, sweepDeg: 62 }); ring('hayloft-farm', 'pig-ring', 'pig', [24.4, -12.6], 1.2, 6, { face: 'in' }); scene('hayloft-farm', 'pig-lunch', [['turnip', 24.4, -12.6, 0, 1.4], ['corn-cob', 24.1, -12.2, 1, 1.3], ['corn-cob', 24.8, -12.9, 2, 1.3]]);
row('hayloft-farm', 'barn-bales', 'hay-bale', [24.8, -18.4], [32, -18.4], 5); row('hayloft-farm', 'barn-rolls', 'hay-roll', [20, -23.6], [20, -27], 3); row('hayloft-farm', 'hen-row', 'hen', [27.4, -10.6], [33, -10.6], 8, { scale: 1.3 }); row('hayloft-farm', 'silo-churns', 'milk-churn', [24.2, -24], [24.2, -27.4], 5, { scale: 1.1 });
scene('hayloft-farm', 'farm-yard', [['tractor', 24.6, -15.6, 1.9], ['farmer', 22.6, -14.6, 0.6, ADULT], ['farmer', 26.4, 8, 2.6, ADULT], ['scarecrow', 24.4, 6.3, 0], ['baker', 27, -11.6, 0.4, ADULT], ['wheelbarrow', 28.4, 9.8, 2], ['fruit-stall', 27.9, 7.2, 0]]);
scene('hayloft-farm', 'farm-walks', [['goose-parade', 22, -10.2, 0, 1.2, loop(8, 1, 0.7)], ['puppy', 22.4, -2, 0, 1.2, loop(3, 1.6, 1.6)], ['delivery-van', 20.4, 4, 0, 1, { points: [[0, 0, 0], [0, 0, -9]], speedMps: 1.4, style: 'roll' }]]);
row('hayloft-farm', 'garden-barriers', 'road-barrier', [18, -20.35], [18, -17.65], 3, { yaw: PI / 2, scale: 1.2 });

// 6 Rose Garden: rings around the fountain
ring('rose-garden', 'fountain-roses', ['rose-red', 'rose-white'], [12, -21], 2.75, 18, { scale: 1.2 }); row('rose-garden', 'topiary-row', ['topiary-ball', 'urn'], [6.95, -25.8], [6.95, -19.8], 6);
for (const [i, x, z] of [[1, 9.6, -24.3], [2, 14.4, -24.3], [3, 9.6, -17.7], [4, 14.4, -17.7]]) ring('rose-garden', `rose-bed-${i}`, i % 2 ? 'rose-red' : 'rose-white', [x, z], [0.75, 0.6], 6);
row('rose-garden', 'swirl-row-n', 'topiary-swirl', [7.4, -27.3], [16.6, -27.3], 6); row('rose-garden', 'swirl-row-s', 'topiary-swirl', [8.8, -14.75], [16.6, -14.75], 5); row('rose-garden', 'garden-chairs', 'garden-chair', [17, -25.4], [17, -22], 4, { yaw: -PI / 2 });
trail('rose-garden', 'garden-line', ['sundial', 'planter', 'garden-chair'], [[16.6, -18.6], [16.8, -21]], 1.2, { scale: 1.2 });
scene('rose-garden', 'garden-guests', [['queen-doll', 7.4, -21, PI / 2, 2.6], ['gardener', 10.4, -15.8, 2.4, ADULT], ['bird-watcher', 14.2, -26.2, 3, ADULT], ['sundial', 7.4, -15.4], ['commuter', 8.2, -22.8, 1.2, ADULT], ['butterfly', 9, -24, 0, 1.6, loop(6, 6, 1.2, 0.4, 'fly'), 1.4]]);

// 7 Bandstand Hill: up over three terraces to the concert
trail('bandstand-hill', 'hill-foot-line', ['planter', 'suitcase', 'urn'], [[5.4, -16.3], [2.6, -16.1], [-1.6, -16.1]], 1.3, { scale: 1.25 }); trail('bandstand-hill', 'terrace-1-line', ['park-bench', 'planter', 'urn', 'planter'], [[-3, -16.1], [-21.4, -16.1]], 1.55, { scale: 1.2 }); row('bandstand-hill', 'terrace-1-tulips', ['tulip-red', 'tulip-gold', 'tulip-pink'], [-26, -14.6], [-2, -14.6], 40, { scale: 1.2 }); row('bandstand-hill', 'terrace-1-topiary', 'topiary-ball', [-21.6, -17.7], [-2, -17.7], 11);
trail('bandstand-hill', 'terrace-2-line', ['suitcase', 'deck-chair', 'picnic-basket', 'cargo-crate'], [[-29.8, -16.4], [-30.4, -20.4], [-13, -20.4]], 1.45, { scale: 1.2 }); row('bandstand-hill', 'terrace-2-roses', ['rose-red', 'rose-white'], [-26, -22.1], [-9, -22.1], 18, { scale: 1.2 }); row('bandstand-hill', 'terrace-2-swirls', 'topiary-swirl', [-33.3, -19], [-33.3, -16.6], 3);
grid('bandstand-hill', 'concert-chairs', 'garden-chair', [-17.6, -26.9], 6, 4, 1, 1.05, { yaw: -PI / 2, scale: 1.1 }); row('bandstand-hill', 'concert-crowd', ['shopper', 'grandpa', 'commuter-2', 'teacher', 'pupil-b', 'baker'], [-11, -26.8], [-11, -23.6], 4, { yaw: -PI / 2, scale: ADULT });
scene('bandstand-hill', 'band', [['tuba-player', -21.6, -25.9, PI / 2, ADULT], ['tuba-player', -21.6, -25, PI / 2, ADULT], ['tuba-player', -20.8, -26.3, PI / 2, ADULT], ['showman', -20.2, -25.4, -PI / 2, ADULT], ['trophy', -20.9, -24.6, 0, 1.6], ['toy-drum', -22.3, -24.1, 0, 1.6], ['guitar', -22.2, -26.6, PI / 2]]);
ring('bandstand-hill', 'band-urns', 'urn', [-21, -25.4], 2.45, 7, { startDeg: 85, sweepDeg: 215 }); row('bandstand-hill', 'summit-pinwheels', 'pinwheel', [-24.6, -23.2], [-20, -23.2], 8, { scale: 1.6 });
scene('bandstand-hill', 'summit-picnic', [['picnic-table', -4.4, -21.6, 0.3], ['picnic-table', -6.6, -26.4, 1.2], ['picnic-dad', -5.9, -22.4, 1, ADULT], ['scout', -3, -22.6, -1, ADULT], ['scout', -3.2, -24.4, -1.2, ADULT], ['cool-box', -5, -24, 0.4, 1.2], ['kite-runner', -7, -24.4, 0, 1, loop(-3, 1, 0.9)]]);
row('bandstand-hill', 'foot-lamps', 'town-lamp', [5.8, -18.6], [3.2, -14.6], 2); scene('bandstand-hill', 'hill-walks', [['jogger', -4, -15.4, 0, ADULT, { points: [[0, 0, 0], [-15, 0, 0]], speedMps: 1.5, style: 'walk' }], ['post-lady', -29.6, -19.2, 0, ADULT, { points: [[0, 0, 0], [14, 0, 0]], speedMps: 0.8, style: 'walk' }]]);
ring('bandstand-hill', 'blossom-mushrooms', 'mushroom', [2, -25.6], 1.1, 10, { scale: 2 }); row('bandstand-hill', 'orchard-crates', 'lunch-crate', [-0.4, -23.6], [2.6, -23.6], 5, { scale: 1.4 }); row('bandstand-hill', 'orchard-wheelbarrows', 'wheelbarrow', [4.6, -27], [4.6, -25], 2);

// Things for the largest balls
scene('gingham-lawn', 'lawn-trees', [['town-tree', -30.4, 27.2], ['town-tree', -20, 10.8], ['town-tree', -27.6, 9.8]]); scene('boating-lake', 'lake-trees', [['town-tree', -10.6, -7.6], ['town-tree', 16.8, 7.4], ['town-tree', -9, 10.8]]);
scene('fun-fair', 'car-park', [['small-car', 32.7, 24.6, 0], ['blue-car', 32.7, 20.8, 0]]); scene('bandstand-hill', 'garden-trees', [['town-tree', 4.6, -23.2], ['town-tree', -0.2, -27]]); scene('bandstand-hill', 'hill-trees', [['town-tree', -32.4, -21.4], ['town-tree', -9.6, -27]]);

/** Small filler between the patterns: [zone, objects, count, x0, z0, x1, z1]. These items have no pattern. */
export const loose = [
  [['ladybird', 'strawberry', 'acorn', 'button'], 34, -33, 9.4, -13, 27], [['snail', 'plum', 'potato'], 16, -33, -9.6, -13, 7], [['ladybird', 'mushroom', 'apple'], 16, -11, -11, 17, 11], [['orange', 'popcorn', 'football'], 14, -11, 13, 33, 26],
];

export const stage = {
  id: 'picnic-park', order: 2, name: 'Picnic Park', seed: 202, bounds: { minX: -34, maxX: 34, minZ: -28, maxZ: 28 }, spawn: { position: [-31.4, 0, 24.4], yaw: -PI / 2 },
  start: 30, target: 250, time: 330, growth: 0.42, music: 'gingham-hill', sky: '#9ad3ee',
  description: 'Lawn, vegetable beds, a lake with an island, a fair, a farm and a hill with three terraces. The band plays at the top.',
  briefing: ['Picnic day. Everything worth having is on the grass.', 'Follow the path around the lawn. The garden gate opens at 50 cm.'],
  lighting: { ambientColor: '#ffffff', ambientIntensity: 1.75, sunColor: '#fff3d6', sunIntensity: 1.95, sunPosition: [14, 24, 13] },
};

