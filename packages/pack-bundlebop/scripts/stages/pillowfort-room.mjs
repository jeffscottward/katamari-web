/**
 * Stage 3, Pillowfort Room: a child's room seen from the floor. X runs east, Z runs south, the floor is at height 0.
 * Plan: docs/design/img/pillowfort-room-plan.svg. A railway on the rug, a city of blocks, the space below the bed, drawings on
 * the floor, a desk at 2.6 m, a shelf like a street and a fort of cushions. `loose` is the only filler.
 */
import { createStage, loop, oval, rect, rounded } from '../lib/stage-kit.mjs';

const CREAM = '#fff4dc', WHITE = '#fbfaf5', GOLD = '#f4b32e', PINK = '#f58fb0', TOMATO = '#e8553d', TEAL = '#1f9e96', BLUE = '#3f7fbf', PLUM = '#7a4b8f', LEAF = '#5fae57', INK = '#4a4a63';
const PI = Math.PI;

export const zones = [
  { id: 'rug-railway', name: 'Rug Railway', rect: [-7, 4.4, 12, 18], fromCm: 20 },
  { id: 'block-city', name: 'Block City', rect: [-20, 4.4, -7, 18], fromCm: 30 },
  { id: 'under-the-bed', name: 'Under the Bed', rect: [-20, -18, -6.5, 4.4], fromCm: 38 },
  { id: 'crayon-crossing', name: 'Crayon Crossing', rect: [-6.5, -2.6, 12, 4.4], fromCm: 48 },
  { id: 'homework-desk', name: 'Homework Desk', rect: [8, -18, 20, -2.6], fromCm: 60 },
  { id: 'shelf-street', name: 'Shelf Street', rect: [12, -2.6, 20, 18], fromCm: 76 },
  { id: 'pillow-fort', name: 'Pillow Fort', rect: [-6.5, -18, 8, -2.6], fromCm: 96 },
];

/** The way through the stage. The test program drives along these points. */
export const route = [
  [-4.8, 16.8], [-1, 16.6], [3, 17], [7, 16.6], [10.2, 15], [10.7, 11.4], [10, 7.6], [7, 5.6], [3, 5.5], [-1.6, 5.8], [-4.9, 7.6], [-5.5, 11], [-7, 11],
  [-9, 11.2], [-9, 14.8], [-13.4, 15.2], [-17, 14.8], [-17, 11.3], [-17, 7.4], [-13.4, 7.4], [-9.4, 7.4], [-13, 6.8], [-13, 4.2],
  [-13, 1.4], [-16.6, -1.6], [-17.2, -7.6], [-15.6, -13.6], [-12.4, -15.6], [-9.6, -12.4], [-10, -7], [-12.6, -3.4], [-9.6, -1.6], [-8.4, -1], [-5.8, -1],
  [-3.4, 1.2], [0.6, 2.8], [3.4, 0], [6.4, -0.6], [9.8, -0.4], [9.8, -3.6], [9.8, -7.4], [9.8, -11.4], [13, -11.2], [18.4, -11.4], [18.6, -15], [15, -16.4], [12.8, -14.2], [15, -12.8], [17.4, -10.4], [17.4, -6], [15.6, -3.8], [12, -3.6], [9.8, -3.6], [9.8, 0.2],
  [12, 1], [14, 1.4], [14, 6.4], [13.8, 12], [14, 15.2], [16.4, 15.2], [18.5, 14.8], [18.5, 7.6], [18.5, 0.4], [16, 0.2], [13.6, 0.6], [11.6, 1],
  [6, 0], [1, 0.2], [1, -3.8], [5.4, -5], [6.5, -10.6], [4.6, -16.2], [-1.6, -16.6], [-4.4, -12.4], [-4.2, -6.4], [-0.6, -6], [0.7, -11], [0.7, -5], [1, 0.2], [3, 2.6], [3, 6], [9, 6.2], [10.9, 11], [10.4, 15], [14, 15], [14.2, 4], [13.4, 1], [6, 0], [-3, 1], [-5.8, -1], [-10, -2],
];

const TRACK = { x: 2.5, z: 11.2, rx: 6.4, rz: 4.3 };
const FORT = { x: 0.7, z: -11.2, w: 13, d: 11.6, h: 2.1 };
const HILL = { x: 2.5, z: 10.4, w: 7, d: 4.4, h: 0.85 };

// === Ground ===
export const ground = [
  { texture: 'planks', color: '#d9b283', points: rect(-20.6, -18.6, 20.6, 18.6), layer: 0 },
  // Round rug with three colors
  { texture: 'grass', color: '#f1e2c4', points: oval(2.5, 11.2, 9.2, 6.55, 40), layer: 1 }, { texture: 'grass', color: '#7f9fd1', points: oval(2.5, 11.2, 8.8, 6.2, 40), layer: 2 }, { texture: 'grass', color: '#f0c9b4', points: oval(2.5, 11.2, 5.4, 3.35, 36), layer: 3 },
  // Play mat of the block city
  { texture: 'plain', color: '#a8cf94', points: rounded(-19.8, 4.8, -7.4, 17.8, 0.8), layer: 1, border: { widthM: 0.1, heightM: 0.03, color: '#e8b04a' } },
  { texture: 'plain', color: '#7d8190', points: rounded(-18, 6.3, -8, 16.2, 1), layer: 2 }, { texture: 'plain', color: '#b9d8a8', points: rect(-16.2, 8.5, -9.8, 14), layer: 3 },
  { texture: 'plain', color: '#7d8190', points: rect(-14, 4.6, -12, 8.6), layer: 2 }, { texture: 'plain', color: '#7d8190', points: rect(-9, 10.1, -7.2, 12.3), layer: 2 },
  // A lost blanket below the bed
  { texture: 'grass', color: '#b8a6cf', points: rounded(-17.8, -12.4, -10, -5, 1.2), layer: 1, border: { widthM: 0.22, heightM: 0.05, color: '#efe4ee' } },
  // Two large sheets of paper
  { texture: 'plain', color: '#fdfaf1', points: [[-5.4, -1.4], [2.2, -1.9], [2.6, 3.4], [-5, 3.8]], layer: 1 }, { texture: 'plain', color: '#f8f3e2', points: [[2.9, -1.7], [10.8, -1.3], [10.6, 2.9], [2.7, 3.5]], layer: 2 },
  // Runner in front of the shelf
  { texture: 'grass', color: '#7fc1b4', points: rect(12.7, -1.9, 15.3, 17.4), layer: 1, border: { widthM: 0.2, heightM: 0.03, color: '#f1e2c4' } },
  // Desk: writing mat and sheets
  { texture: 'plain', color: '#4f8a80', points: rounded(12.6, -16.6, 18.8, -11.6, 0.4), y: 2.6, layer: 1 }, { texture: 'plain', color: '#fdfaf1', points: [[13.4, -15.6], [16, -15.9], [16.3, -12.4], [13.7, -12.2]], y: 2.6, layer: 2 },
  // Quilt around the fort
  { texture: 'grass', color: '#efc3cd', points: rounded(-6, -17.6, 7.5, -3.6, 1.4), layer: 1, border: { widthM: 0.24, heightM: 0.05, color: '#fbf4ea' } },
];

const line = (points, color, widthM = 0.1, rest = {}) => ({ points, color, widthM, ...rest });
const flower = (x, z, r, color) => [...[0, 1, 2, 3, 4].map((i) => line(oval(x + Math.cos(i * 1.257) * r, z + Math.sin(i * 1.257) * r, r * 0.52, r * 0.52, 9), color, 0.07, { closed: true })), line(oval(x, z, r * 0.42, r * 0.42, 9), GOLD, 0.09, { closed: true }), line([[x, z + r * 1.4], [x + 0.1, z + r * 2.8]], LEAF, 0.08)];
export const lines = [
  // Ring and dashes on the rug
  line(oval(2.5, 11.2, 8.3, 5.7, 44), CREAM, 0.14, { closed: true }), line(oval(2.5, 11.2, 4.9, 2.85, 34), TOMATO, 0.1, { closed: true, dashM: 0.4 }),
  // Fringe of the rug
  ...Array.from({ length: 56 }, (_, i) => { const a = (i / 56) * 2 * PI; return line([[2.5 + Math.cos(a) * 9.2, 11.2 + Math.sin(a) * 6.55], [2.5 + Math.cos(a) * 9.62, 11.2 + Math.sin(a) * 6.95]], '#e3cfa6', 0.09); }),
  // Roads of the play mat
  line(rounded(-17.1, 7.2, -8.9, 15.3, 0.6), WHITE, 0.07, { closed: true, dashM: 0.45 }), line([[-13, 5], [-13, 6.6]], WHITE, 0.07, { dashM: 0.4 }),
  ...[0, 1, 2, 3, 4].map((i) => line([[-9.4 + i * 0.32, 13.1], [-9.4 + i * 0.32, 13.9]], WHITE, 0.16)), ...[0, 1, 2, 3, 4].map((i) => line([[-17.7 + i * 0.32, 9.2], [-17.7 + i * 0.32, 10]], WHITE, 0.16)),
  // Drawing 1: a house with smoke, the sun and flowers
  line([[-4.2, 3], [-4.2, 1.2], [-3.1, 0.1], [-2, 1.2], [-2, 3], [-4.2, 3]], TOMATO), line([[-4.4, 1.2], [-1.8, 1.2]], TOMATO), line(rect(-3.4, 2, -2.8, 3), BLUE, 0.08, { closed: true }), line([[-2.5, 0.4], [-2.5, -0.2], [-2.2, -0.5], [-2.5, -0.8]], PLUM, 0.08),
  line(oval(1.2, -0.7, 0.55, 0.55, 14), GOLD, 0.12, { closed: true }), ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => line([[1.2 + Math.cos(i * 0.785) * 0.72, -0.7 + Math.sin(i * 0.785) * 0.72], [1.2 + Math.cos(i * 0.785) * 1.02, -0.7 + Math.sin(i * 0.785) * 1.02]], GOLD, 0.09)),
  ...flower(-0.8, 1.5, 0.3, PINK), ...flower(0.2, 1.7, 0.26, PLUM), ...flower(1.2, 1.5, 0.3, TOMATO), line([[-5, 3.3], [-2, 3.2], [0.6, 3.3], [2.2, 3.1]], LEAF, 0.14),
  // Drawing 2: a road to a boat on waves, and a rainbow
  ...[TOMATO, GOLD, LEAF, BLUE, PLUM].map((c, i) => line(Array.from({ length: 13 }, (_, k) => { const a = PI + (k / 12) * PI, r = 1.9 - i * 0.2; return [6.4 + Math.cos(a) * r, 1.3 + Math.sin(a) * r].map((v) => Number(v.toFixed(2))); }), c, 0.13)),
  line([[3.3, 2.6], [3.8, 2.3], [4.3, 2.6], [4.8, 2.3], [5.3, 2.6], [5.8, 2.3], [6.3, 2.6], [6.8, 2.3]], BLUE, 0.1), line([[3.7, 1.9], [4, 2.2], [5, 2.2], [5.3, 1.9], [3.7, 1.9]], TOMATO, 0.09), line([[4.5, 1.9], [4.5, 0.9], [5.1, 1.6], [4.5, 1.6]], INK, 0.08),
  // Sums on the desk
  ...[0, 1, 2, 3].map((i) => line([[13.9 + i * 0.08, -15.2 + i * 0.7], [15.7 + i * 0.08, -15.4 + i * 0.7]], '#9fb4d8', 0.05)),
  // Stitches of the quilt
  line(rounded(-5.4, -17, 6.9, -4.2, 1.2), PLUM, 0.09, { closed: true, dashM: 0.35 }),
];

// === Buildings and other scenery. `solid` gives the footprint that stops the ball. ===
const stageKit = createStage();
export const { scenery, surfaces, patterns } = stageKit;
const { solid, put, fence, row, ring, grid, spiral, trail, scene } = stageKit;
const sign = (cm, x, z, ry) => put(`gate-sign-${cm}`, x, z, ry, 0, 0.62);

// The room
put('room-wall-window', 0, -18.3); put('room-wall-door', 0, 18.3, PI); put('room-wall-side', -20.3, 0, PI / 2); put('room-wall-side', 20.3, 0, -PI / 2); put('planet-mobile', 2.5, 9.6);
// Between the zones
fence('brick-wall', -7, 4.4, -7, 9.5, 0.9); fence('brick-wall', -7, 12.5, -7, 18, 0.9);
fence('book-wall', -20, 4.4, -14.6, 4.4, 0.96); fence('book-wall', -11.4, 4.4, -6.6, 4.4, 0.96); fence('pencil-fence', -6.5, 4.4, 1.4, 4.4, 0.95); fence('pencil-fence', 4.6, 4.4, 12, 4.4, 0.95);
fence('book-wall', -6.5, -18, -6.5, -2.5, 0.96); fence('book-wall', -6.5, 0.6, -6.5, 4.3, 0.96);
fence('cushion-wall', -6.3, -2.6, -1, -2.6, 1); fence('cushion-wall', 3, -2.6, 8, -2.6, 1); fence('cushion-wall', 8, -4.6, 8, -2.7, 1);
// Beside the book stairs the cushions are piled higher than the desk, so that no ball falls into the fort before its gate
for (const y of [0, 1.04, 2.08, 3.12]) for (let i = 0; i < 7; i++) put('cushion-wall', 8, -17.04 + i * 1.9, PI / 2, y, [0.95, 1, 1]);
solid(8, -11.3, 0.3, 13.4, 4.2, { id: 'cushion-pile' });
 fence('book-wall', 11.4, -2.6, 20, -2.6, 0.96);
fence('pencil-fence', 12, -2.4, 12, -0.6, 0.95); fence('pencil-fence', 12, 2.6, 12, 13.4, 0.95); fence('pencil-fence', 12, 16.6, 12, 18, 0.95);
// The size signs stand at least 1 m beside the way, or the camera of a large ball looks at their back.
sign(30, -6.6, 8.5, PI / 2); sign(38, -15.6, 4.9, 0); sign(38, -10.4, 3.9, PI); sign(48, -7, 2.9, -PI / 2); sign(48, -6, 1.9, PI / 2); sign(60, 7.4, -2.1, 0); sign(72, 0.4, 4.9, 0); sign(72, 5.6, 3.9, PI); sign(76, 11.6, 3.7, -PI / 2); sign(76, 11.6, 12.6, -PI / 2); sign(76, 12.5, 17.4, PI / 2); sign(96, -2, -2.1, 0);
// Rug
put('toy-railway', TRACK.x, TRACK.z, 0, 0.02); put('toy-station', 2.4, 13.5); solid(2.4, 13.5, 3, 1.3, 1.6);
put('toy-tunnel', TRACK.x + TRACK.rx, TRACK.z, 0, 0, 0.8); for (const s of [-1, 1]) solid(TRACK.x + TRACK.rx + s * 0.96, TRACK.z, 0.42, 1.5, 1.25);
// Block city
surfaces.push({ id: 'castle-court', kind: 'platform', position: [-13.6, 0.15, 11.2], size: [5.6, 0.3, 5], color: '#e8cf9a', texture: 'planks', climbable: true });
put('block-castle', -13.8, 11, 0, 0.3); solid(-13.8, 11, 4.2, 3.4, 3, { y: 0.3 });
put('block-gate', -7, 11, PI / 2); for (const z of [9.15, 12.85]) solid(-7, z, 0.62, 0.62, 2.1);
for (const [m, x, z, ry, w, d] of [['block-house-a', -19, 8, PI / 2, 1.9, 2.4], ['block-tower', -19, 11.2, PI / 2, 1.7, 1.7], ['block-house-b', -19, 14.4, PI / 2, 1.9, 2.4], ['block-tower', -19, 17, PI * 0.75, 2, 2], ['block-tower', -19.2, 5.6, PI / 4, 1.7, 2.2], ['block-house-c', -15.6, 17, PI, 2.4, 1.9], ['block-tower', -12.4, 17, PI, 1.7, 1.7], ['block-house-a', -9.4, 17, PI, 2.4, 1.9], ['block-house-b', -17.2, 5.5, 0, 2.4, 1.6], ['block-house-c', -9.4, 5.5, 0, 2.4, 1.6]]) { put(m, x, z, ry); solid(x, z, w, d, 2.8); }
// Bed: the frame hangs 3 m over the floor, so the ball and the camera pass below it
const BED = { x: -13.4, z: -7.8 };
put('big-bed', BED.x, BED.z); solid(BED.x, BED.z, 12, 19.4, 2.4, { y: 3, id: 'bed-frame', color: '#c89a68' });
for (const x of [-5.5, 5.5]) for (const z of [-9.2, 9.2]) solid(BED.x + x, BED.z + z, 0.9, 0.9, 3);
// Floor drawings and the cat
put('sleeping-cat', 10, 2.95, PI); solid(10.05, 2.95, 3.6, 2.3, 1.5);
// Desk with book stairs and a ruler
put('big-desk', 15.6, -13.6); solid(15.6, -13.6, 8.2, 9, 2.6, { kind: 'platform', id: 'desk', color: '#c89a68' });
put('book-landing', 9.85, -11.5); put('book-landing', 9.85, -14.5, PI); put('book-landing', 9.85, -16.7, 0, -0.01); solid(9.85, -14.1, 3.3, 8.2, 2.6, { kind: 'platform', id: 'book-landing', color: '#4c9c94' });
surfaces.push({ id: 'book-ramp', kind: 'ramp', position: [9.8, 1.3, -7.3], size: [3, 2.6, 5.4], color: CREAM, rampDirection: '-z', climbable: true, hidden: true }, { id: 'ruler-ramp', kind: 'ramp', position: [17.4, 1.3, -6.4], size: [2, 2.6, 5.4], color: GOLD, rampDirection: '-z', climbable: true, hidden: true });
put('book-ramp', 9.8, -7.3); put('ruler-ramp', 17.4, -6.4);
put('desk-lamp', 18.6, -17, PI, 2.6); solid(18.6, -17, 1.5, 1.5, 1.6, { y: 2.6 }); put('desk-chair', 14.65, -7.9, PI); solid(14.65, -8.1, 1.9, 2, 4); put('paper-basket', 12.9, -8.1); solid(12.9, -8.1, 1.6, 1.6, 1.8, { kind: 'platform', id: 'paper-basket' });
// Shelf: its lowest board is a street of its own
put('bookcase', 18.5, 7.7); solid(18.4, 7.7, 3.1, 17.2, 0.55, { kind: 'platform', id: 'low-shelf', color: '#4c9c94' }); for (const z of [-1, 16.4]) solid(18.5, z, 3, 0.26, 3.6);
solid(18.5, 7.7, 3, 17.6, 6.8, { y: 3.8, id: 'upper-shelves' });
for (const [id, z] of [['shelf-ramp-south', 15], ['shelf-ramp-north', 0.4]]) surfaces.push({ id, kind: 'ramp', position: [16, 0.275, z], size: [1.7, 0.55, 2.4], color: '#e8b04a', texture: 'planks', rampDirection: '+x', climbable: true });
// Fort
put('fort-roof', FORT.x, FORT.z, 0, 0.8); for (const x of [-2.9, 2.9]) for (const z of [-2.4, 2.4]) solid(FORT.x + x, FORT.z + z, 0.24, 0.24, 4);

surfaces.push(
  { id: 'toy-hill', kind: 'hill', position: [HILL.x, HILL.h / 2, HILL.z], size: [HILL.w, HILL.h, HILL.d], color: '#93c47a', texture: 'grass', hidden: true },
  { id: 'cushion-hill', kind: 'hill', position: [FORT.x, FORT.h / 2, FORT.z], size: [FORT.w, FORT.h, FORT.d], color: '#8d7bb8', texture: 'grass', hidden: true },
  { id: 'spring-west', kind: 'launcher', position: [-5, 0.06, -15.8], size: [1.7, 0.12, 1.7], color: PINK, launchSpeedMps: 7.5 },
  { id: 'spring-east', kind: 'launcher', position: [6.5, 0.06, -15.8], size: [1.7, 0.12, 1.7], color: GOLD, launchSpeedMps: 7.5 },
  { id: 'skateboard', kind: 'platform', position: [-3.8, 0.09, -1.9], size: [2, 0.18, 0.9], color: TEAL, climbable: true, model: 'bundlebop:toy-skateboard', motion: { points: [[0, 0, 0], [3, 0, 0]], speedMps: 1.1, style: 'roll' } },
);

// === Items ===
// 1 Rug Railway: once around the track, smallest things first
trail('rug-railway', 'rug-line-1', ['marble-blue', 'coin', 'marble-red', 'button'], [[-4.4, 16.8], [-1, 16.6], [3, 17]], 0.3, { scale: 1.9 });
trail('rug-railway', 'rug-line-2', ['draughts-piece', 'jigsaw-piece', 'marble-green', 'wrapped-sweet'], [[3.3, 17], [7, 16.6], [10.2, 15], [10.7, 11.4]], 0.33, { scale: 1.6 });
trail('rug-railway', 'rug-line-3', ['dice', 'gold-star', 'push-pin', 'crayon'], [[10.7, 11.1], [10, 7.6], [7, 5.6], [3.4, 5.5]], 0.36, { scale: 1.5 });
trail('rug-railway', 'rug-line-4', ['eraser', 'sharpener', 'biscuit', 'toy-key', 'chess-pawn'], [[3, 5.5], [-1.6, 5.8], [-4.9, 7.6], [-5.5, 10.2]], 0.38, { scale: 1.25 });
ring('rug-railway', 'track-studs', ['marble-red', 'marble-blue', 'marble-green', 'coin'], [TRACK.x, TRACK.z], [7.3, 5.1], 70, { startDeg: 11, sweepDeg: 338, scale: 1.6 });
ring('rug-railway', 'hill-foot-sweets', ['wrapped-sweet', 'gold-star'], [HILL.x, HILL.z], [3.5, 2.25], 26, { startDeg: 150, sweepDeg: 240, scale: 1.4 }); spiral('rug-railway', 'hill-spiral', ['jigsaw-piece', 'draughts-piece'], [HILL.x, HILL.z], 2.7, 0.5, 2, 26, { scale: 1.4 }); scene('rug-railway', 'hill-top', [['toy-rocket', HILL.x, HILL.z, 0.4, 0.8]]);
row('rug-railway', 'station-pegs', ['peg-doll', 'peg-doll-teal'], [1, 14.45], [3.8, 14.45], 9, { yaw: 0 }); row('rug-railway', 'platform-cases', ['eraser', 'dice', 'sharpener'], [0.6, 14.8], [4.4, 14.8], 13);
row('rug-railway', 'wall-coins', 'coin', [-6.4, 16], [-6.4, 13], 12); row('rug-railway', 'wall-pins', ['push-pin', 'paperclip'], [-6.5, 9], [-6.5, 5], 14); row('rug-railway', 'fence-crayons', 'crayon', [-5.8, 4.95], [0.4, 4.95], 18, { yaw: 0.3 }); row('rug-railway', 'fence-crayons-e', ['crayon', 'chalk'], [5.6, 4.95], [11.4, 4.95], 17, { yaw: 0.3 });
row('rug-railway', 'chess-front', 'chess-pawn', [11.3, 6], [11.3, 10], 10, { yaw: -PI / 2 }); row('rug-railway', 'chess-back', 'chess-knight', [11.65, 6.4], [11.65, 9.6], 7, { yaw: -PI / 2 });
grid('rug-railway', 'draughts-board', 'draughts-piece', [8.2, 17], 6, 3, 0.3, 0.3); grid('rug-railway', 'jigsaw-corner', 'jigsaw-piece', [-5.8, 16.4], 3, 5, 0.3, 0.32); grid('rug-railway', 'button-box', ['button', 'coin'], [-3.2, 17.4], 8, 2, 0.28, 0.24);
row('rug-railway', 'gate-dominoes', 'domino', [-7, 9.65], [-7, 12.35], 10, { yaw: PI / 2, scale: 1.45 }); row('rug-railway', 'domino-run', 'domino', [-1.4, 7.9], [-4.6, 10.4], 13, { face: 'along' });
row('rug-railway', 'ring-towers', 'stacking-rings', [1.65, 4.4], [4.35, 4.4], 7, { scale: 1.2 }); scene('rug-railway', 'sweet-spill', [['mug', -4.8, 12.8, 1], ...Array.from({ length: 9 }, (_, i) => ['wrapped-sweet', -4.5 + (i % 3) * 0.26, 13.2 + Math.floor(i / 3) * 0.26, i])]);
row('rug-railway', 'rug-ducks', ['rubber-duck', 'snow-globe'], [-3.6, 14.9], [-1, 16], 5); scene('rug-railway', 'rug-friends', [['teddy', -0.8, 8.9, 0.6], ['bunny-plush', 0, 8.3, 0.3], ['abc-block-a', -2.2, 12.2, 0.2], ['abc-block-b', -1.9, 12.6, -0.1], ['abc-block-c', -1.6, 12.2, 0.3], ['tin-drummer', 5, 13.6, 0.4], ['ranger', 5.6, 13.3, -0.3]]);
const oval3 = Array.from({ length: 36 }, (_, i) => { const a = (i / 36) * 2 * PI; return [Number((TRACK.rx * (Math.cos(a) - 1)).toFixed(3)), 0, Number((TRACK.rz * Math.sin(a)).toFixed(3))]; });
scene('rug-railway', 'trains', [0, 0.5].map((phase) => ['toy-train', TRACK.x + TRACK.rx, TRACK.z, 0, 1, { points: oval3, speedMps: 1.5, phase, style: 'roll' }]));
scene('rug-railway', 'rug-walks', [['windup-robot', 6, 15.8, 0, 0.8, loop(-5, 0.3, 0.5, 0, 'hop')], ['toy-plane', -4, 6, 0, 1, loop(13, 10, 2.4, 0, 'fly'), 2.2], ['mouse', 11, 16.6, 0, 1, { points: [[0, 0, 0], [-0.2, 0, -4]], speedMps: 0.9, style: 'walk' }]]);

// 2 Block City: around the castle, with a class of peg dolls in the court
trail('block-city', 'mat-line-1', ['toy-car', 'chess-pawn', 'dice'], [[-8.4, 11.2], [-9, 12], [-9, 14.8], [-13.4, 15.2], [-16.6, 14.9]], 0.38, { face: 'along', scale: 1.1 });
trail('block-city', 'mat-line-2', ['toy-car', 'spinning-top', 'jam-jar'], [[-17, 14.4], [-17, 7.8]], 0.42, { face: 'along', scale: 1.15 }); trail('block-city', 'mat-line-3', ['sticky-tape', 'glue-stick', 'paint-tin', 'toy-block'], [[-16.6, 7.4], [-9.4, 7.4]], 0.45, { scale: 1.1 });
trail('block-city', 'mat-line-4', ['toy-block', 'yarn'], [[-9, 8], [-9, 10]], 0.45, { scale: 1.2 }); trail('block-city', 'mat-line-5', ['toy-block', 'abc-block-a', 'abc-block-b'], [[-13, 6.6], [-13, 5.2]], 0.42, { scale: 1.05 });
grid('block-city', 'court-pegs', ['peg-doll', 'peg-doll-teal'], [-15.9, 13.05], 9, 2, 0.55, 0.36, { yaw: PI }); row('block-city', 'court-guard', 'domino', [-16, 9], [-11.2, 9], 13, { yaw: 0 }); row('block-city', 'court-west', 'chess-pawn', [-16.2, 9.4], [-16.2, 12.6], 9, { yaw: -PI / 2 }); row('block-city', 'court-east', 'chess-knight', [-11.1, 9.4], [-11.1, 12.6], 8, { yaw: PI / 2 });
scene('block-city', 'castle-people', [['knight', -14.6, 13.5, 0.3], ['queen-doll', -13.8, 13.55, 0], ['wizard', -13, 13.5, -0.3]]);
row('block-city', 'street-west', ['peg-doll', 'toy-car'], [-17.8, 15.8], [-17.8, 6.8], 16, { yaw: PI / 2 }); row('block-city', 'street-south', ['abc-block-a', 'abc-block-b', 'abc-block-c'], [-17.6, 15.85], [-8.4, 15.85], 14, { yaw: PI }); row('block-city', 'street-north', ['toy-block', 'paint-tin'], [-15.6, 6.4], [-13.9, 6.4], 5); row('block-city', 'street-north-e', ['toy-block', 'paint-tin'], [-12.1, 6.4], [-8.2, 6.4], 9);
row('block-city', 'wall-marbles', ['marble-red', 'marble-blue'], [-7.6, 13], [-7.6, 17.4], 13, { scale: 1.6 }); row('block-city', 'wall-sweets', 'wrapped-sweet', [-7.6, 9.2], [-7.6, 6.4], 9, { scale: 1.5 });
scene('block-city', 'traffic', [['fire-engine', -17.5, 6.8, 0, 0.8, loop(9, 8.9, 1.5, 0.1, 'roll')], ['dump-truck', -17.5, 6.8, 0, 0.8, loop(9, 8.9, 1.5, 0.6, 'roll')], ['mouse', -11, 14.4, 0, 1, { points: [[0, 0, 0], [-4, 0, 0.1]], speedMps: 0.8, style: 'walk' }], ['toy-helicopter', -18, 7, 0, 1, loop(9, 9, 1.8, 0.3, 'fly'), 3.6]]);
row('block-city', 'gate-slippers', 'slipper', [-14.4, 4.4], [-11.6, 4.4], 9, { scale: 1.27 }); scene('block-city', 'street-people', [['ranger', -8.4, 15.2, -2.2], ['astronaut', -18.2, 12.8, PI / 2], ['pirate', -8.3, 8.4, -PI / 2]]);

// 3 Under the Bed: socks in pairs, dust bunnies, a party of monsters
trail('under-the-bed', 'bed-line-1', ['sock', 'toy-block', 'sock-teal', 'story-book'], [[-13, 3.4], [-13, 1.6], [-16.4, -1.4], [-17.2, -7.4]], 0.52, { face: 'along' }); trail('under-the-bed', 'bed-line-2', ['abc-block-c', 'mug', 'night-light', 'rubber-duck'], [[-17, -8.2], [-15.6, -13.6], [-12.4, -15.6]], 0.55, { scale: 1.1 });
trail('under-the-bed', 'bed-line-3', ['slipper', 'comic', 'playing-card', 'calculator'], [[-12, -15.4], [-9.6, -12.4], [-10, -7.2]], 0.55, { scale: 1.05 }); trail('under-the-bed', 'bed-line-4', ['trainer', 'football', 'alarm-clock'], [[-10.4, -6.6], [-12.4, -3.6], [-9.6, -1.6], [-7.4, -1]], 0.62);
ring('under-the-bed', 'dust-ring', 'dust-bunny', [-14, -8.6], [2.6, 2.2], 14, { face: 'in', scale: 1.3 }); scene('under-the-bed', 'monster-party', [['bed-monster', -14.9, -9.2, PI / 2 - 0.4], ['bed-monster', -13.1, -9.2, -PI / 2 + 0.4], ['bed-monster', -14, -7.5, PI], ['cupcake', -14, -8.7, 0, 1.6], ['biscuit', -14.4, -8.4, 0, 1.5], ['biscuit', -13.6, -8.4, 1, 1.5], ['mug', -14.4, -9.1], ['mug', -13.6, -9.1]]);
row('under-the-bed', 'sock-wall-w', ['sock', 'sock', 'sock-teal', 'sock-teal'], [-19.5, 3.4], [-19.5, -14], 28, { yaw: PI / 2 }); row('under-the-bed', 'book-wall-n', ['fairy-book', 'atlas', 'school-book', 'story-book'], [-18.6, -17.6], [-9.4, -17.6], 14, { yaw: 0 }); row('under-the-bed', 'boxes', 'storage-box', [-7.5, -15.6], [-7.5, -5.9], 8, { yaw: -PI / 2 });
grid('under-the-bed', 'card-house', 'playing-card', [-17.8, -4.2], 3, 4, 0.36, 0.42, { scale: 1.15 }); row('under-the-bed', 'marble-row', ['marble-red', 'marble-green', 'marble-blue'], [-16.2, -4], [-9.2, -4.4], 24, { scale: 2 }); row('under-the-bed', 'shoe-row', 'trainer', [-18.6, 3.7], [-15, 3.7], 9, { yaw: PI }); row('under-the-bed', 'slipper-row', 'slipper', [-10.8, 3.7], [-7.4, 3.7], 9, { yaw: PI });
spiral('under-the-bed', 'yarn-spiral', ['yarn', 'spinning-top'], [-11.4, 0.4], 0.3, 1.5, 1.7, 14, { scale: 1.4 }); scene('under-the-bed', 'lost-things', [['toy-phone', -18.4, -1, 1], ['skittle', -18.2, -10.6, 0.3], ['skittle', -18.6, -11.2, 0], ['skittle', -18, -11.4, 0], ['guitar', -18.6, -14.8, 1], ['backpack', -16.6, -16.4, 0.4], ['tin-drummer', -11.2, -11.4, 1.2], ['dino-green', -16.4, 1.6, 2.2], ['teddy-grey', -9, -16, -0.6]]);
scene('under-the-bed', 'bed-walks', [['mouse', -18.8, -13, 0, 1.2, { points: [[0, 0, 0], [0, 0, 13.6]], speedMps: 1.4, phase: 0.1, style: 'walk' }], ['mouse', -18.8, -13, 0, 1.2, { points: [[0, 0, 0], [0, 0, 13.6]], speedMps: 1.4, phase: 0.13, style: 'walk' }], ['mouse', -18.8, -13, 0, 1.2, { points: [[0, 0, 0], [0, 0, 13.6]], speedMps: 1.4, phase: 0.16, style: 'walk' }], ['windup-robot', -12.4, -13, 0, 1, loop(-3, 1, 0.5, 0, 'hop')], ['black-cat', -9.4, -9.4, 0, 1.4, loop(-0.6, 5, 0.7)]]);
row('under-the-bed', 'gate-pencil-pots', 'pencil-pot', [-6.5, -2.3], [-6.5, 0.4], 9, { scale: 1.27 });

// 4 Crayon Crossing: crayons along the drawings, books in rows
trail('crayon-crossing', 'cross-line-1', ['pencil-pot', 'scissors', 'trainer', 'alarm-clock'], [[-5.6, -0.9], [-3.4, 1.2], [0.6, 2.8], [3.2, 0.2]], 0.72, { scale: 1.05 }); trail('crayon-crossing', 'cross-line-2', ['toy-bucket', 'comic', 'toy-plane', 'yarn'], [[3.8, -0.1], [6.4, -0.6], [9.4, -0.4]], 0.66, { scale: 1.15 });
row('crayon-crossing', 'crayon-row-1', ['crayon', 'pencil'], [-5.2, -1.1], [1.8, -1.5], 20, { yaw: 0.4, scale: 2.2 }); row('crayon-crossing', 'crayon-row-2', ['crayon', 'chalk'], [-4.8, 3.95], [0.8, 3.95], 17, { yaw: 0.2, scale: 2.4 }); row('crayon-crossing', 'glue-row', ['glue-stick', 'sticky-tape', 'paint-tin'], [3.6, 3.7], [6.6, 3.7], 9, { scale: 1.4 });
row('crayon-crossing', 'fort-books', ['fairy-book', 'atlas'], [3.4, -2.05], [7.4, -2.05], 8, { yaw: 0 }); row('crayon-crossing', 'gate-atlases', ['atlas', 'fairy-book'], [8.5, -2.6], [11.1, -2.6], 5, { scale: 1.3 }); row('crayon-crossing', 'gate-dinos', 'dino-green', [12, -0.2], [12, 2.2], 4, { yaw: 0, scale: 1.15 }); row('crayon-crossing', 'gate-cushions', ['cushion', 'cushion-teal'], [-0.45, -2.6], [2.45, -2.6], 4, { scale: 1.17 });
ring('crayon-crossing', 'story-circle', ['teddy', 'bunny-plush', 'tin-drummer', 'ballerina', 'pirate', 'astronaut'], [0.4, 0.8], 1.05, 7, { face: 'in' }); scene('crayon-crossing', 'story-book', [['story-book', 0.4, 0.8, 0.3, 1.4], ['ranger', -4.6, 2.2, 1], ['wizard', 5.4, 2.7, PI], ['ruler', -2.4, -0.3, 1.2], ['ruler', 7.4, 0.5, 0.4], ['xylophone', -5, 1.7, 0.8]]);
row('crayon-crossing', 'cat-yarn', 'yarn', [7.4, 1.9], [7.4, 3.3], 4, { scale: 2 }); scene('crayon-crossing', 'cross-walks', [['tin-drummer', -5, 3, 0, 1, { points: [[0, 0, 0], [8, 0, 0]], speedMps: 0.6, phase: 0, style: 'walk' }], ['tin-drummer', -5, 3, 0, 1, { points: [[0, 0, 0], [8, 0, 0]], speedMps: 0.6, phase: 0.05, style: 'walk' }], ['tin-drummer', -5, 3, 0, 1, { points: [[0, 0, 0], [8, 0, 0]], speedMps: 0.6, phase: 0.1, style: 'walk' }], ['skate-cat', 3, -1.4, 0, 1, loop(5, 0.6, 1.4, 0.2, 'roll')]]);

// 5 Homework Desk: up the books, around the mat, down the ruler
trail('homework-desk', 'desk-line-1', ['calculator', 'mug', 'alarm-clock', 'snow-globe'], [[11.9, -11.2], [18.2, -11.3], [18.6, -14.8]], 0.8, { scale: 1.3 }); trail('homework-desk', 'desk-line-2', ['scissors', 'pencil-pot', 'school-book', 'globe'], [[18, -15.6], [15, -16.4], [12.6, -14.4]], 0.85, { scale: 1.15 });
row('homework-desk', 'desk-pencils', ['pencil', 'crayon', 'glue-stick'], [13.6, -13.1], [16, -13.2], 9, { yaw: 0.2, scale: 2 }); row('homework-desk', 'desk-books', ['atlas', 'fairy-book', 'atlas'], [12, -17.6], [16.8, -17.6], 10); row('homework-desk', 'desk-stacks', 'book-stack', [11.95, -16.6], [11.95, -13.2], 4); grid('homework-desk', 'desk-clips', ['paperclip', 'push-pin', 'coin', 'eraser'], [13.7, -15.4], 6, 3, 0.34, 0.5, { scale: 2.4 });
row('homework-desk', 'desk-edge', ['snow-globe', 'rubber-duck', 'mug'], [12.6, -9.7], [16, -9.7], 8, { yaw: 0, scale: 1.2 }); row('homework-desk', 'desk-east', ['night-light', 'toy-plane'], [19.3, -15.4], [19.3, -10], 8, { yaw: -PI / 2, scale: 1.1 }); scene('homework-desk', 'desk-people', [['astronaut', 14.2, -11.9, 0.6, 1.1], ['toy-rocket', 17.4, -13.6, 0.3], ['astronaut', 16.6, -13.2, 1, 1.1], ['ballerina', 13, -15.2, 0.4, 1.1], ['globe', 17.2, -15.2, 0]]);
row('homework-desk', 'stair-books', ['book-stack', 'story-book'], [8.7, -12.7], [11, -12.7], 5); row('homework-desk', 'stair-globes', ['globe', 'pencil-pot'], [8.8, -16.9], [11, -16.9], 4); grid('homework-desk', 'stair-paint', ['paint-tin', 'glue-stick', 'sticky-tape'], [9, -15.6], 4, 3, 0.62, 0.62, { scale: 1.7 }); row('homework-desk', 'nook-balls', 'football', [11.8, -6.9], [11.8, -4], 6, { scale: 1.2 }); row('homework-desk', 'nook-bags', 'backpack', [12.8, -4.9], [15.4, -4.9], 4, { yaw: 0, scale: 1.1 }); ring('homework-desk', 'chair-ring', ['sock', 'comic', 'sock-teal'], [14.65, -8.1], 1.75, 6, { startDeg: 20, sweepDeg: 140, scale: 1.2 });
trail('homework-desk', 'nook-line', ['yarn', 'football', 'toy-bucket'], [[16.6, -3.3], [12.6, -3.4]], 0.75, { scale: 1.3 }); scene('homework-desk', 'desk-walks', [['windup-robot', 13.2, -10.5, 0, 1.1, { points: [[0, 0, 0], [3.4, 0, 0]], speedMps: 0.6, style: 'hop' }], ['toy-train', 12.4, -16.9, 0, 0.6, loop(5, 4.6, 1.2, 0, 'roll')]]);

// 6 Shelf Street: toys in shop windows, a parade in the street
trail('shelf-street', 'shelf-line-1', ['toy-drum', 'dump-truck', 'xylophone', 'picnic-basket'], [[13.4, 1.4], [14, 6.4], [13.8, 12], [14.2, 14.6]], 1.05, { face: 'along', scale: 1.1 });
trail('shelf-street', 'shelf-line-2', ['abacus', 'fire-engine', 'skittle', 'teddy'], [[18, 14.2], [18.2, 1.6]], 0.95, { yaw: -PI / 2, scale: 1.05 });
row('shelf-street', 'shop-toys', ['toy-rocket', 'dino-long', 'dump-truck'], [19.4, -0.2], [19.4, 4.4], 6, { yaw: -PI / 2 }); row('shelf-street', 'shop-bears', ['teddy', 'teddy-grey', 'bunny-plush'], [19.4, 5.2], [19.4, 10.4], 9, { yaw: -PI / 2, scale: 1.15 }); row('shelf-street', 'shop-books', ['book-stack', 'fairy-book', 'atlas'], [19.4, 11.2], [19.4, 15.8], 9, { yaw: -PI / 2, scale: 1.1 });
row('shelf-street', 'shelf-front', ['skittle', 'stacking-rings'], [17.15, 2.2], [17.15, 13.2], 16); row('shelf-street', 'fence-drums', 'toy-drum', [12.55, 3.2], [12.55, 12.8], 14, { scale: 1.05 });
grid('shelf-street', 'dino-park', ['dino-green', 'dino-long'], [15.4, 3.4], 1, 6, 1, 1.4, { yaw: PI, scale: 1.05 }); row('shelf-street', 'street-houses', 'doll-house', [14, 17.4], [16.4, 17.4], 2, { yaw: PI, scale: 0.7 }); row('shelf-street', 'gate-dinos-south', 'dino-green', [12, 13.8], [12, 16.2], 4, { yaw: 0, scale: 1.15 });
scene('shelf-street', 'shop-people', [['queen-doll', 15.9, 12.6, -PI / 2, 1.3], ['wizard', 15.9, 11.9, -PI / 2, 1.3], ['knight', 15.8, 2.4, -PI / 2, 1.3], ['pirate', 15.8, 8.8, -PI / 2, 1.3], ['ballerina', 15.8, 9.5, -PI / 2, 1.3]]);
scene('shelf-street', 'street-walks', [0, 0.03, 0.06, 0.09].map((phase, i) => [['knight', 'tin-drummer', 'ballerina', 'tin-drummer'][i], 14.7, 1.8, 0, 1.2, { points: [[0, 0, 0], [0, 0, 11.4]], speedMps: 0.8, phase, style: 'walk' }]).concat([['toy-plane', 13, 1, 0, 1.2, loop(2.6, 14, 2.2, 0, 'fly'), 2.6]]));

// 7 Pillow Fort: rings of cushions up to the roof of blankets
trail('pillow-fort', 'fort-line-1', ['toy-rocket', 'storage-box', 'skittle'], [[2.4, -4.2], [5.4, -5], [6.5, -10.4], [5, -15]], 1.35); trail('pillow-fort', 'fort-line-2', ['cushion', 'toy-drum', 'skittle'], [[3.4, -16.6], [-2.6, -16.6]], 1.4); trail('pillow-fort', 'fort-line-3', ['cushion-teal', 'storage-box', 'teddy'], [[-4.6, -13.4], [-4.6, -6.4], [-2, -5]], 1.35);
ring('pillow-fort', 'cushion-ring', ['cushion', 'cushion-teal'], [FORT.x, FORT.z], [4.6, 4.05], 20, { face: 'out', startDeg: 104, sweepDeg: 334, scale: 1.22 }); ring('pillow-fort', 'bear-ring', ['teddy', 'bunny-plush', 'teddy-grey'], [FORT.x, FORT.z], [3.5, 3], 18, { face: 'in', startDeg: 110, sweepDeg: 322, scale: 1.5 });
row('pillow-fort', 'fort-beanbags', 'beanbag', [-5.75, -9.8], [-5.75, -11.6], 2); row('pillow-fort', 'fort-chests', 'toy-chest', [-3, -17.55], [4.4, -17.55], 4); row('pillow-fort', 'east-guitars', 'guitar', [7.3, -10], [7.3, -5], 5, { yaw: -PI / 2 }); row('pillow-fort', 'west-boxes', 'storage-box', [-5.8, -8], [-5.8, -4], 4, { yaw: PI / 2 });
ring('pillow-fort', 'fort-council', ['queen-doll', 'knight', 'wizard', 'pirate', 'astronaut', 'ballerina', 'ranger'], [FORT.x, FORT.z], 1.5, 7, { face: 'in', scale: 1.6 }); scene('pillow-fort', 'fort-feast', [['teddy', FORT.x, FORT.z - 0.1, 0, 2.2], ['mug', FORT.x - 0.7, FORT.z + 0.6, 0, 1.5], ['mug', FORT.x + 0.7, FORT.z + 0.6, 0, 1.5], ['cupcake', FORT.x, FORT.z + 0.9, 0, 2.4], ['rocking-horse', 6.9, -13.2, -0.5], ['rocking-horse', -3.6, -4.5, 0.9], ['doll-house', 5.4, -3.9, PI + 0.3, 0.8]]);
row('pillow-fort', 'night-lights', 'night-light', [-3.8, -3.6], [-1.6, -3.6], 4, { scale: 1.6 }); scene('pillow-fort', 'fort-walks', [['toy-helicopter', -4, -15, 0, 1.3, loop(9, 8, 1.8, 0, 'fly'), 3.4], ['skate-cat', -2.8, -4.4, 0, 1.2, { points: [[0, 0, 0], [3.4, 0, 0]], speedMps: 1.3, style: 'roll' }]]);

// Things for the largest balls: letter blocks as high as a person
scene('rug-railway', 'giant-blocks-rug', [['abc-block-a', -0.6, 13.3, 0.2, 5.6], ['abc-block-c', 6.8, 12.7, -0.3, 5.6]]); scene('shelf-street', 'giant-blocks-street', [['abc-block-b', 13.1, -1.65, 0.1, 5.6], ['abc-block-a', 14.75, -1.65, -0.1, 5.6]]);
scene('under-the-bed', 'giant-blocks-bed', [['abc-block-b', -7.32, -4.7, 0, 5.4], ['abc-block-a', -17.4, -14.8, 0.2, 5.4]]);

/** Small filler between the patterns: [zone, objects, count, x0, z0, x1, z1]. These items have no pattern. */
export const loose = [
  [['marble-red', 'coin', 'paperclip', 'button'], 34, -6, 5.2, 11, 17.4], [['paperclip', 'dice', 'coin'], 14, -17.8, 6.4, -8.2, 16], [['dust-bunny', 'coin', 'wrapped-sweet'], 18, -18.8, -16, -8, 3], [['eraser', 'coin', 'sharpener'], 12, -5.4, -1.8, 10.6, 3.4],
];

export const stage = {
  id: 'pillowfort-room', order: 3, name: 'Pillowfort Room', seed: 303, bounds: { minX: -20, maxX: 20, minZ: -18, maxZ: 18 }, spawn: { position: [-5.4, 0, 16.9], yaw: -PI / 2 },
  start: 20, target: 150, time: 300, growth: 0.24, music: 'under-the-blanket', sky: '#f6e3d8',
  description: 'A child\'s room after bedtime: a railway on the rug, a city of blocks, a dark place below the bed, a desk to climb and a fort of cushions.',
  briefing: ['Bedtime was an hour ago. The floor is still busy.', 'You start small: follow the marbles around the rug. The block gate opens at 30 cm.'],
  lighting: { ambientColor: '#fff6ea', ambientIntensity: 1.85, sunColor: '#ffe9c4', sunIntensity: 1.75, sunPosition: [5, 30, 8] },
};
