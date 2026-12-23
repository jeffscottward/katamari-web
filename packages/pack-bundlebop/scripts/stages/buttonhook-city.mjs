/**
 * Stage 1, Buttonhook City. X runs east, Z runs south, the street level is 0.
 * Plan: docs/design/img/buttonhook-city-plan.svg. Everything here is placed on purpose; `loose` is the only filler.
 */
const CREAM = '#fff4dc', WHITE = '#f7f4ea', GOLD = '#f4b32e', PINK = '#f58fb0', DUSK = '#7f9fd1', TOMATO = '#e8553d';
const PI = Math.PI;
const ADULT = 1.3, CHILD = 1.25, PET = 1.5;

export const zones = [
  { id: 'stitch-lane', name: 'Stitch Lane', rect: [-31, 18, 31, 26], fromCm: 30 },
  { id: 'duck-pond-park', name: 'Duck Pond Park', rect: [-13.8, -5.5, 12, 18], fromCm: 48 },
  { id: 'tailors-court', name: "Tailor's Court", rect: [-31, -5.5, -13.8, 18], fromCm: 68 },
  { id: 'market-row', name: 'Market Row', rect: [-31, -16, 3, -5.5], fromCm: 81 },
  { id: 'button-station', name: 'Button Station', rect: [-31, -27, 24, -16], fromCm: 116 },
  { id: 'depot-road', name: 'Depot Road', rect: [12, -5.5, 17, 18], fromCm: 156 },
  { id: 'goods-yard', name: 'Goods Yard', rect: [3, -16, 31, -5.5], fromCm: 116 },
  { id: 'school-terrace', name: 'School Terrace', rect: [17, -5.5, 31, 18], fromCm: 150 },
];

/** The way through the stage. The test program drives along these points. */
export const route = [
  [-28, 22], [-22, 21.3], [-16, 22.6], [-10, 21.4], [-4, 22.4], [0, 20], [0, 16.6], [6.6, 14.6], [7.6, 9], [4, 4.6], [-2, 3.9], [-9.4, 6.4],
  [-9.6, 13.4], [-3, 16], [4, 15.6], [7.6, 9.4], [8.8, 3.4], [9.2, -1], [6, -3.6], [2.4, -2], [0.6, 0.6], [-4.6, 0.6], [-8.6, -0.6], [-9.4, -3.6], [-9.6, -7.4],
  [-16, -8.5], [-23, -8.4], [-16, -8.6], [-6, -8.6], [1, -9], [6, -9.4], [4.6, -13], [4.6, -19.4], [12, -19.4], [20.2, -19.4], [20.4, -13.4],
  [26, -9.4], [21.5, -9.8], [21.5, -4], [21.4, 2], [21.6, 8], [21.4, 13], [21.5, 15.6], [21.5, 21], [12, 22], [2, 22], [-10, 22], [-24, 22],
];

const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const oval = (x, z, rx, rz, n = 28) => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * 2 * PI) * rx, z + Math.sin((i / n) * 2 * PI) * rz].map((v) => Number(v.toFixed(2))));
const rounded = (x0, z0, x1, z1, r) => [[x0 + r, z0], [x1 - r, z0], [x1 - r * 0.3, z0 + r * 0.3], [x1, z0 + r], [x1, z1 - r], [x1 - r * 0.3, z1 - r * 0.3], [x1 - r, z1], [x0 + r, z1], [x0 + r * 0.3, z1 - r * 0.3], [x0, z1 - r], [x0, z0 + r], [x0 + r * 0.3, z0 + r * 0.3]];
/** A strip of constant width along a line. */
const ribbon = (pts, w) => {
  const side = (s) => pts.map(([x, z], i) => {
    const [ax, az] = pts[Math.max(0, i - 1)], [bx, bz] = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(bx - ax, bz - az);
    return [x - ((bz - az) / l) * s, z + ((bx - ax) / l) * s].map((v) => Number(v.toFixed(2)));
  });
  return [...side(w / 2), ...side(-w / 2).reverse()];
};
const POND = { x: -1.5, z: 10, w: 15, d: 10.5, depth: 0.42 };
const HILL = { x: 6, z: -0.6, w: 11, d: 9.2, h: 1.7 };
const pondPath = Array.from({ length: 33 }, (_, i) => { const a = PI * 0.47 + (i / 32) * PI * 1.985; return [POND.x + Math.cos(a) * 8.45, POND.z + Math.sin(a) * 6.25]; });

// === Ground ===
const kerb = { widthM: 0.2, heightM: 0.09, color: '#d9d3c7' };
export const ground = [
  { texture: 'grass', color: '#a8c886', points: rect(-110, -110, 110, 110), layer: 0 },
  { texture: 'paving', color: '#d3cabb', points: rect(-46, -20.9, 46, 34), layer: 1 },
  { texture: 'gravel', color: '#b3a998', points: rect(-90, -26.8, 90, -20.9), layer: 1 },
  // Stitch Lane and Depot Road
  { texture: 'asphalt', color: '#8f8f94', points: [[-46, 19.6], [12.6, 19.6], [12.6, -5.4], [16.4, -5.4], [16.4, 19.6], [46, 19.6], [46, 24.4], [-46, 24.4]], layer: 2, border: kerb },
  { texture: 'brick', color: '#cfae9c', points: rect(-46, 24.75, 46, 26.1), layer: 2 },
  { texture: 'brick', color: '#cfae9c', points: rect(-46, 18.1, 12.2, 19.25), layer: 2 },
  // Tailor's Court
  { texture: 'paving', color: '#c9c3d0', points: rect(-31, 2.8, -17.4, 12.4), layer: 2, border: { widthM: 0.15, heightM: 0.05, color: '#e7e1d6' } },
  { texture: 'brick', color: '#c79f8b', points: rect(-17.2, -5.5, -14, 18.1), layer: 2 },
  { texture: 'grass', color: '#9cc277', points: rect(-31, 16.9, -17.6, 18), layer: 2 },
  { texture: 'grass', color: '#9cc277', points: rect(-31, -5.2, -17.6, 2.6), layer: 2 },
  // Park
  { texture: 'grass', color: '#9ac56f', points: rect(-13.7, -5.4, 11.9, 17.9), layer: 2 },
  { texture: 'dirt', color: '#d9c19b', points: ribbon(pondPath, 1.7), layer: 3 },
  { texture: 'dirt', color: '#d9c19b', points: ribbon([pondPath[31], pondPath[0], pondPath[1]], 1.7), layer: 3 },
  { texture: 'dirt', color: '#d9c19b', points: ribbon([[0, 18.2], [0, 17], [-0.4, 15.9]], 3.4), layer: 3 },
  { texture: 'dirt', color: '#d9c19b', points: ribbon([[-7.4, 5.2], [-8.6, 3.4], [-9.4, 0], [-9.6, -5.5]], 2.1), layer: 3 },
  { texture: 'sand', color: '#ead6a6', points: rounded(-13.1, -3.9, -4.4, 3.3, 1.6), layer: 4, border: { widthM: 0.16, heightM: 0.1, color: '#b98a5a' } },
  { texture: 'tiles', color: '#ee9d92', points: rect(7.9, 11.4, 10.9, 14), layer: 4 },
  { texture: 'tiles', color: '#9fc4dd', points: rect(8.2, 5.4, 10.8, 7.6), layer: 4 },
  { texture: 'tiles', color: '#f0d489', points: rect(-12.9, 13.6, -10.5, 16.2), layer: 4 },
  // Market Row and station square
  { texture: 'brick', color: '#dfbfa4', points: rect(-31, -12.1, 3, -5.6), layer: 2, border: { widthM: 0.12, heightM: 0.04, color: '#f0e8da' } },
  { texture: 'paving', color: '#eee2cd', points: rect(-31, -9.6, 3, -8.1), layer: 3 },
  { texture: 'tiles', color: '#d9d5cd', points: rect(3.1, -14.6, 20.4, -5.6), layer: 2 },
  { texture: 'paving', color: '#c78f76', points: oval(9.5, -9.6, 2.9, 2.9), layer: 3, border: { widthM: 0.2, heightM: 0.05, color: '#f0e8da' } },
  { texture: 'gravel', color: '#bfae92', points: rect(20.5, -20.8, 31.5, -5.6), layer: 2 },
  { texture: 'dirt', color: '#b9a688', points: rect(-31, -20.8, 2.4, -15.9), layer: 2 },
  { texture: 'planks', color: '#cdb8a0', points: rect(2.5, -20.95, 24, -18), y: 0.9, layer: 1 },
  // School Terrace
  { texture: 'dirt', color: '#dcc299', points: rect(17.2, -5.3, 31, 16.4), y: 1, layer: 1 },
  { texture: 'paving', color: '#d5cfc4', points: rect(24.1, -5.3, 31, 16.4), y: 1, layer: 2 },
  { texture: 'grass', color: '#9cc277', points: rect(17.2, 13.6, 19, 16.4), y: 1, layer: 2 },
  { texture: 'grass', color: '#9cc277', points: rect(24.4, 14.9, 31, 16.4), y: 1, layer: 3 },
];

const crossing = (x, z, along, n = 6, len = 3.4) => Array.from({ length: n }, (_, i) => ({ points: along === 'x' ? [[x + i * 0.62, z - len / 2], [x + i * 0.62, z + len / 2]] : [[x - len / 2, z + i * 0.62], [x + len / 2, z + i * 0.62]], widthM: 0.32, color: WHITE }));
const box = (x0, z0, x1, z1, color = WHITE, widthM = 0.07) => ({ points: rect(x0, z0, x1, z1), closed: true, widthM, color });
export const lines = [
  { points: [[-46, 20.05], [12.3, 20.05]], widthM: 0.12, color: WHITE }, { points: [[16.8, 20.05], [46, 20.05]], widthM: 0.12, color: WHITE },
  { points: [[-46, 23.95], [46, 23.95]], widthM: 0.12, color: WHITE }, { points: [[-46, 22], [46, 22]], widthM: 0.1, color: '#f2dfa0', dashM: 1.1 },
  { points: [[13, 19.2], [13, -5.4]], widthM: 0.1, color: WHITE }, { points: [[16, 19.2], [16, -5.4]], widthM: 0.1, color: WHITE },
  ...crossing(-1.55, 22, 'x'), ...crossing(14.5, 11.4, 'z', 6, 3), ...crossing(14.5, -4.6, 'z', 5, 3),
  // Hopscotch and chalk flowers at the start
  ...[0, 1, 2, 4, 5, 7].map((i) => box(-25 + i * 0.75, 21.1, -24.25 + i * 0.75, 21.85, GOLD)),
  ...[3, 6].flatMap((i) => [box(-25 + i * 0.75, 20.7, -24.25 + i * 0.75, 21.45, GOLD), box(-25 + i * 0.75, 21.45, -24.25 + i * 0.75, 22.2, GOLD)]),
  { points: oval(-26.6, 23.2, 0.5, 0.5, 14), closed: true, widthM: 0.08, color: PINK }, { points: oval(-26.6, 23.2, 0.2, 0.2, 8), closed: true, widthM: 0.08, color: CREAM },
  ...[0, 1, 2, 3, 4].map((i) => ({ points: oval(-26.6 + Math.cos(i * 1.257) * 0.75, 23.2 + Math.sin(i * 1.257) * 0.75, 0.22, 0.22, 9), closed: true, widthM: 0.06, color: PINK })),
  { points: [[-18.6, 20.8], [-18, 21.5], [-17.4, 20.8], [-16.8, 21.5], [-16.2, 20.8]], widthM: 0.08, color: DUSK },
  // Platform edge, yard and school
  { points: [[2.6, -20.45], [23.9, -20.45]], widthM: 0.16, color: GOLD },
  ...[0, 1, 2, 3].map((i) => ({ points: [[21.2 + i * 1.2, -6.6], [22.2 + i * 1.2, -7.6]], widthM: 0.16, color: GOLD })),
  ...[0, 0.55, 1.1].map((k) => ({ points: rounded(17.9 + k, -4.4 + k, 23.7 - k, 13 - k, 2.2 - k * 0.6), closed: true, widthM: 0.08, color: WHITE })),
  { points: oval(20.8, 4.2, 1.2, 1.2, 20), closed: true, widthM: 0.08, color: WHITE },
];

// === Buildings and other scenery. `solid` gives the footprint that stops the ball. ===
export const scenery = [];
export const surfaces = [];
let n = 0;
const solid = (x, z, w, d, h, { y = 0, kind = 'wall', color = '#c9b79c', id } = {}) => surfaces.push({ id: id ?? `block-${++n}`, kind, position: [x, y + h / 2, z], size: [w, h, d], color, hidden: true, ...(kind === 'platform' ? { climbable: true } : {}) });
const put = (model, x, z, rotationY = 0, y = 0, scale) => scenery.push({ model: `bundlebop:${model}`, position: [x, y, z], ...(rotationY ? { rotationY: Number(rotationY.toFixed(4)) } : {}), ...(scale ? { scale } : {}) });
/** Repeats a 2 m piece from a to b, and blocks the way there. A ball that is much larger than the fence rolls over it. */
const fence = (model, x0, z0, x1, z1, h, { y = 0, kind = 'platform' } = {}) => {
  const len = Math.hypot(x1 - x0, z1 - z0), count = Math.max(1, Math.round(len / 2)), alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  for (let i = 0; i < count; i++) { const t = (i + 0.5) / count; put(model, Number((x0 + (x1 - x0) * t).toFixed(3)), Number((z0 + (z1 - z0) * t).toFixed(3)), alongX ? 0 : PI / 2, y, [len / count / 2, 1, 1]); }
  solid((x0 + x1) / 2, (z0 + z1) / 2, alongX ? len : 0.24, alongX ? 0.24 : len, h, { y, kind, color: '#8fae7a' });
};
const HOUSES = { 'house-a': [5.4, 4.4], 'house-b': [5.4, 4.4], 'house-c': [4.6, 4.4], 'house-d': [5, 4.2] };

// South side of Stitch Lane, just behind the edge of the stage
['house-b', 'house-a', 'house-d', 'house-c', 'house-b', 'house-a', 'house-d', 'house-a', 'house-c'].forEach((m, i) => put(m, -27.5 + i * 6.9, 29.1, PI));
fence('block-wall', -31, 26.35, -9, 26.35, 1.2); fence('hedge', -9, 26.35, 5, 26.35, 1); fence('plank-fence', 5, 26.35, 17, 26.35, 0.95); fence('block-wall', 17, 26.35, 31, 26.35, 1.2);
for (let i = 0; i < 5; i++) { put('pole', -24 + i * 12, 25.7); solid(-24 + i * 12, 25.7, 0.3, 0.3, 7); if (i < 4) put('wires', -18 + i * 12, 25.7); }
// Tailor's Court: two houses on the lane, flats behind
for (const [m, x] of [['house-a', -28.1], ['house-b', -21.6]]) { put(m, x, 14.6); solid(x, 14.6, HOUSES[m][0], HOUSES[m][1], 5.1); }
solid(-24.85, 14.6, 1.2, 1, 1.2); put('hedge', -24.85, 14.6, 0, 0, [0.55, 1.2, 1.2]);
fence('plank-fence', -31, 18.1, -29.2, 18.1, 0.9, { kind: 'platform' }); fence('plank-fence', -27.8, 18.1, -22.6, 18.1, 0.9, { kind: 'platform' }); fence('plank-fence', -21.2, 18.1, -17.5, 18.1, 0.9, { kind: 'platform' });
fence('block-wall', -17.4, 12.4, -17.4, 18.1, 1.2); fence('block-wall', -17.4, -5.5, -17.4, 4, 1.2); solid(-18, 12.6, 1.4, 0.24, 1.2); put('block-wall', -18.1, 12.6, 0, 0, [0.7, 1, 1]);
put('flats', -25, 0); solid(-25, 0, 10.2, 5, 9); fence('block-wall', -31, -5.5, -17.4, -5.5, 1.2);
put('bike-shed', -28.2, 11.2, PI); put('laundry', -21.5, 6.4, 0.2); put('tree-round', -19.2, 0.4, 1); solid(-19.2, 0.4, 0.5, 0.5, 3);
// Park
fence('iron-fence', -13.8, 18, -2.7, 18, 1.35); fence('iron-fence', 2.7, 18, 12, 18, 1.35); fence('iron-fence', 12, -5.5, 12, 18, 1.35); fence('iron-fence', -13.8, -5.5, -13.8, 18, 1.35);
fence('iron-fence', -7.3, -5.5, 12, -5.5, 1.35); fence('iron-fence', -13.8, -5.5, -11.8, -5.5, 1.35);
for (const [cm, x, z, ry] of [[48, 3.5, 19.1, -PI / 4], [68, -13.6, 18.9, -PI / 4], [81, -6.6, -4.4, 0], [81, -13.7, -4.4, 0], [116, 1.9, -5.7, -PI / 2], [150, 18.2, -6.1, PI], [150, 18.2, 17.4, -PI / 4], [156, 12.2, 17.4, -PI / 4]]) put(`gate-sign-${cm}`, x, z, ry);
put('park-arch', 0, 18); for (const x of [-2.6, 2.6]) solid(x, 18, 0.55, 0.55, 3);
for (const x of [-11.8, -7.3]) { put('gate-pillar', x, -5.5, PI); solid(x, -5.5, 0.62, 0.62, 2.3); }
put('bandstand', HILL.x, HILL.z, 0, 1.44); solid(HILL.x, HILL.z, 3.3, 3.3, 0.5, { y: 1.26, kind: 'platform', id: 'bandstand', color: '#e8553d' });
[['tree-pink', -12.4, 11.5], ['tree-tall', 10.6, 16.2], ['tree-round', -12.4, 6], ['tree-pink', 11, 3.6], ['tree-tall', -3, -3.6], ['tree-round', 10.6, 9.4], ['tree-pink', -6.6, 16.6], ['tree-round', 1.2, -4.2]].forEach(([m, x, z], i) => { put(m, x, z, i * 1.3); solid(x, z, 0.5, 0.5, 3); });
// Market Row
[['shop-bakery', -28.2, 5.4], ['shop-yarn', -22.7, 5.4], ['shop-greens', -17.2, 5.4], ['shop-fish', -11.7, 5.4], ['shop-buttons', -5.9, 6], ['shop-tea', -0.4, 4.8]].forEach(([m, x, w]) => { put(m, x, -13.95); solid(x, -13.95, w + 0.1, 3.6, 5.2); });
put('market-arch', 3, -8.9); for (const z of [-11.8, -6]) solid(3, z, 0.4, 0.4, 4.6);
put('stall-roof', -20.4, -6.7, PI); solid(-20.4, -6.7, 2.4, 1.1, 0.8, { kind: 'platform', id: 'stall-west', color: '#c99a68' });
put('stall-roof', -4.6, -6.7, PI); solid(-4.6, -6.7, 2.4, 1.1, 0.8, { kind: 'platform', id: 'stall-east', color: '#c99a68' });
solid(2.7, -13.9, 1.3, 3.7, 1.2); put('block-wall', 2.6, -13, 0, 0, [0.62, 1, 1]);
// Station
put('station', 13, -16.3); solid(13, -16.3, 9.1, 3.4, 5); solid(7.6, -16.3, 2, 2, 8.5);
put('canopy', 9, -18.9, 0, 0.9); put('canopy', 15.2, -18.9, 0, 0.9);
solid(2.45, -16.3, 0.24, 3.6, 1.2); put('block-wall', 2.45, -16.3, PI / 2, 0, [1.8, 1, 1]);
fence('iron-fence', 6.4, -17.9, 6.6, -17.9, 1.2, { y: 0.9 });
for (let x = -42; x <= 42; x += 4) { put('track', x, -22.05); put('track', x, -25); }
put('signal', -26, -20.6, PI / 2); put('signal', 26.4, -20.7, -PI / 2);
put('train-flat', -9, -25); put('container', -9, -25, 0, 0.82, [0.85, 0.9, 0.95]); put('train-flat', -4.8, -25); solid(-6.9, -25, 8.1, 2, 2.6);
fence('hedge', -31, -26.9, 31, -26.9, 1);
// Goods Yard
put('shed', 28, -18.6); solid(28, -18.6, 6.1, 3.5, 4); put('container', 28.7, -13.6, PI / 2); solid(28.7, -13.6, 1.9, 4.1, 2.1, { kind: 'platform', color: '#4f86a6', id: 'container-low' });
put('crane', 29.6, -7.4, 2.5); solid(29.6, -7.4, 1.6, 1.6, 7);
fence('block-wall', 24.4, -5.5, 31, -5.5, 1.35);
// School Terrace
surfaces.push({ id: 'terrace', kind: 'platform', position: [24.1, 0.5, 5.5], size: [14.2, 1, 22], color: '#c5bba9', texture: 'blocks', climbable: true });
put('school', 28.6, 6, -PI / 2, 1); solid(28.6, 6, 4, 17, 7, { y: 1 });
for (const z of [4.6, 7.4]) solid(25, z, 0.3, 0.3, 3, { y: 1 });
fence('iron-fence', 17.2, -5.3, 17.2, 16.3, 1.35, { y: 1 }); fence('iron-fence', 17.2, 16.3, 18.9, 16.3, 1.35, { y: 1 }); fence('iron-fence', 24.1, 16.3, 31, 16.3, 1.35, { y: 1 });
fence('iron-fence', 17.2, -5.3, 18.9, -5.3, 1.35, { y: 1 }); fence('iron-fence', 24.1, -5.3, 31, -5.3, 1.35, { y: 1 });
for (const [x, z] of [[18.95, -5.3], [24.05, -5.3], [18.95, 16.3], [24.05, 16.3]]) { put('gate-pillar', x, z, z < 0 ? PI : 0, 1); solid(x, z, 0.6, 0.6, 2.3, { y: 1 }); }
put('steps', 21.5, 17.8, PI, 0, [1.44, 1, 1]); for (const x of [19.25, 23.75]) solid(x, 17.8, 0.25, 2.6, 1.2);
[['tree-pink', 18.2, 15], ['tree-round', 25.8, 15.6]].forEach(([m, x, z]) => { put(m, x, z, 2, 1); solid(x, z, 0.5, 0.5, 3, { y: 1 }); });
// Beyond the edge: more town, so the horizon is never empty
[['far-house', -37, 14, 1.6], ['far-house', -38, 3, 1.5], ['far-tower', -41, -8, 0], ['far-house', -37, -14, 1.7], ['far-house', 37, 13, -1.6], ['far-tower', 41, 2, 0], ['far-house', 37, -8, -1.5], ['far-house', 38, -16, -1.5], ['far-house', -26, -34, 0], ['far-house', -15, -36, 0.1], ['far-tower', -3, -39, 0], ['far-house', 7, -34, 0], ['far-house', 18, -36, -0.1], ['far-tower', 29, -40, 0], ['far-tower', -20, 44, 0], ['far-tower', 14, 46, 0]].forEach(([m, x, z, r]) => put(m, x, z, r));
[[-60, -50, 2], [-20, -66, 2.6], [25, -62, 2.2], [62, -45, 2.4], [70, 10, 2], [55, 60, 2.5], [0, 78, 2.6], [-58, 55, 2.3], [-74, 0, 2.2]].forEach(([x, z, s]) => put('hill-far', x, z, x, 0, s));
[[-34, 21, 'tree-round'], [34, 26, 'tree-tall'], [-34, -24, 'tree-tall'], [35, -24, 'tree-round'], [-12, -30, 'tree-round'], [1, -30.5, 'tree-tall'], [13, -30, 'tree-pink'], [24, -31, 'tree-round'], [-22, -30.5, 'tree-pink'], [33.5, 4, 'tree-tall'], [-33.5, 8, 'tree-pink']].forEach(([x, z, m]) => put(m, x, z, z));

surfaces.push(
  { id: 'pond', kind: 'pond', position: [POND.x, -POND.depth / 2, POND.z], size: [POND.w, POND.depth, POND.d], color: '#a99870', texture: 'dirt', hidden: true },
  { id: 'lookout', kind: 'hill', position: [HILL.x, HILL.h / 2, HILL.z], size: [HILL.w, HILL.h, HILL.d], color: '#8fbd66', texture: 'grass', hidden: true },
  { id: 'platform', kind: 'platform', position: [13.25, 0.45, -19.5], size: [21.5, 0.9, 3], color: '#b7aa98', texture: 'blocks', climbable: true },
  { id: 'platform-ramp', kind: 'ramp', position: [4.6, 0.45, -16.2], size: [3.4, 0.9, 3.6], color: '#c9c0b0', texture: 'paving', rampDirection: '-z', climbable: true },
  { id: 'platform-ramp-east', kind: 'ramp', position: [20.2, 0.45, -16.2], size: [3.6, 0.9, 3.6], color: '#c9c0b0', texture: 'paving', rampDirection: '-z', climbable: true },
  { id: 'school-ramp', kind: 'ramp', position: [21.5, 0.5, -7.4], size: [4.6, 1, 3.8], color: '#d2c7b4', texture: 'paving', rampDirection: '+z', climbable: true },
  { id: 'school-steps', kind: 'ramp', position: [21.5, 0.5, 17.8], size: [4.2, 1, 2.6], color: '#c4bdb0', rampDirection: '-z', climbable: true, hidden: true },
  { id: 'awning', kind: 'launcher', position: [-30, 0.06, -7], size: [1.7, 0.12, 1.7], color: PINK, launchSpeedMps: 8 },
  { id: 'trampoline', kind: 'launcher', position: [-5.6, 0.06, -4], size: [1.7, 0.12, 1.7], color: DUSK, launchSpeedMps: 7 },
);
const shuttle = { points: [[0, 0, 0], [37, 0, 0]], speedMps: 2, style: 'roll' };
surfaces.push(
  { id: 'loco', kind: 'wall', position: [-14.4, 1.15, -22.05], size: [3.6, 2.3, 1.7], color: TOMATO, model: 'bundlebop:train-loco', motion: shuttle },
  { id: 'tram', kind: 'platform', position: [-18.5, 0.41, -22.05], size: [3.9, 0.82, 1.9], color: '#b98d5f', climbable: true, model: 'bundlebop:train-flat', motion: shuttle },
  { id: 'tram-2', kind: 'platform', position: [-22.6, 0.41, -22.05], size: [3.9, 0.82, 1.9], color: '#b98d5f', climbable: true, model: 'bundlebop:train-flat', motion: shuttle },
);

// === Items ===
const P = (id) => `bundlebop:${id}`;
const list = (o) => (Array.isArray(o) ? o : [o]).map(P);
export const patterns = [];
const add = (zoneId, id, kind, objects, rest) => patterns.push({ id, zoneId, kind, objects: list(objects), ...rest });
const row = (zone, id, objects, from, to, count, rest) => add(zone, id, 'row', objects, { from, to, count, ...rest });
const ring = (zone, id, objects, center, radius, count, rest) => add(zone, id, 'ring', objects, { center, radius, count, ...rest });
const grid = (zone, id, objects, origin, cols, rows, stepX, stepZ, rest) => add(zone, id, 'grid', objects, { origin, cols, rows, stepX, stepZ, ...rest });
const spiral = (zone, id, objects, center, fromRadius, toRadius, turns, count, rest) => add(zone, id, 'spiral', objects, { center, fromRadius, toRadius, turns, count, ...rest });
const trail = (zone, id, objects, points, spacingM, rest) => add(zone, id, 'trail', objects, { points, spacingM, ...rest });
/** Members: [object, x, z, yaw, scale, motion, y] */
const scene = (zoneId, id, members) => patterns.push({ id, zoneId, kind: 'scene', members: members.map(([o, x, z, rotationY = 0, scale, motion, y]) => ({ objectId: P(o), x, z, rotationY, ...(scale ? { scale } : {}), ...(motion ? { motion } : {}), ...(y ? { y } : {}) })) });
const loop = (w, d, speedMps, phase = 0, style = 'walk') => ({ points: [[0, 0, 0], [w, 0, 0], [w, 0, d], [0, 0, d]], speedMps, phase, style });

// 1 Stitch Lane: small things in lines, then toys and garden things in front of the houses
trail('stitch-lane', 'lane-line-1', ['button', 'bottle-cap', 'chalk'], [[-26.8, 22], [-22, 21.3], [-20, 21.7]], 0.42, { scale: 2 });
trail('stitch-lane', 'lane-line-2', ['tin-can', 'apple', 'doughnut', 'jam-jar'], [[-19.6, 21.8], [-16, 22.6], [-13, 22]], 0.42);
trail('stitch-lane', 'lane-line-3', ['yarn', 'toy-block', 'milk-bottle', 'football'], [[-12.6, 21.9], [-10, 21.4], [-5.5, 22.2], [-3, 22], [-1.2, 21], [-0.3, 19.6]], 0.48);
row('stitch-lane', 'lane-blocks', ['toy-block', 'paint-tin'], [-10, 22.35], [-4.4, 23.3], 11); row('stitch-lane', 'lane-buckets', ['toy-bucket', 'football'], [-9.4, 20.5], [-3, 21.2], 11);
ring('stitch-lane', 'chalk-ring', ['chalk', 'strawberry'], [-26.6, 23.2], 1.15, 12, { face: 'along', scale: 1.7 });
row('stitch-lane', 'hopscotch-caps', 'bottle-cap', [-24.6, 20.95], [-19.4, 20.95], 8, { scale: 2 });
row('stitch-lane', 'milk-round-1', 'milk-bottle', [-30, 18.7], [-26.2, 18.7], 6); row('stitch-lane', 'milk-round-2', 'milk-bottle', [-23.6, 18.7], [-19.8, 18.7], 6); row('stitch-lane', 'milk-round-3', 'juice-bottle', [-12.6, 18.8], [-7.6, 18.8], 7);
row('stitch-lane', 'wall-cans', 'tin-can', [-30, 25.6], [-25, 25.6], 9); row('stitch-lane', 'wall-books', ['story-book', 'school-book'], [-22.8, 25.4], [-16.6, 25.4], 8, { yaw: 0.4 }); row('stitch-lane', 'hedge-mushrooms', 'mushroom', [-10.8, 25.8], [-2, 25.8], 12);
trail('stitch-lane', 'south-pegs', ['clothes-peg', 'thimble', 'acorn'], [[-24, 23.3], [-18, 23.6], [-12, 23.1], [-6, 23.6], [0, 23.2]], 0.62);
grid('stitch-lane', 'toy-grid', ['toy-car', 'toy-block', 'toy-car'], [-14.4, 20.5], 4, 3, 0.62, 0.5, { yaw: PI / 2 });
ring('stitch-lane', 'sandcastle', ['toy-bucket', 'toy-spade'], [-7.6, 23], 0.75, 8, { face: 'out' });
spiral('stitch-lane', 'yarn-spiral', ['yarn', 'jam-jar'], [-20.4, 22.7], 0.25, 1.05, 1.6, 11);
row('stitch-lane', 'kerb-pots', 'flowerpot', [-11.8, 19.1], [-4, 19.1], 8); row('stitch-lane', 'garden-gnomes', 'gnome', [-30, 17.5], [-18.6, 17.5], 7, { face: 'fixed' });
scene('stitch-lane', 'garden-gate', [['cat', -16.8, 25.2, 2.4, PET], ['pigeon', -15.9, 24.9, 1], ['pigeon', -15.3, 25.3, 4], ['pigeon', -14.8, 24.8, 2.2], ['watering-can', -28.6, 17.4, 0.5], ['watering-can', -22, 17.4, 2.2]]);
row('stitch-lane', 'park-planters', 'planter', [-2.05, 18.55], [2.05, 18.55], 7);
row('stitch-lane', 'alley-cones', 'traffic-cone', [-16.95, 18.5], [-14.2, 18.5], 6);
row('stitch-lane', 'depot-barriers', 'road-barrier', [12.92, 15.9], [16.2, 15.9], 3, { scale: 1.2 }); row('stitch-lane', 'depot-cones', 'traffic-cone', [12.4, 19.3], [16.6, 19.3], 7);
row('stitch-lane', 'parked-cars', ['small-car', 'blue-car'], [7, 25.2], [22, 25.2], 3, { yaw: PI / 2 }); row('stitch-lane', 'lamps', 'town-lamp', [-28, 19.2], [28, 19.2], 6);
row('stitch-lane', 'east-bins', 'wheelie-bin', [4, 19], [10.6, 19], 6); row('stitch-lane', 'east-bags', 'bin-bag', [4.4, 18.75], [11, 18.75], 6);
trail('stitch-lane', 'east-balls', ['football', 'apple', 'orange'], [[8, 21.6], [11, 21.4], [15, 22.6], [21, 21.6], [28, 22.6]], 0.7);
scene('stitch-lane', 'road-works', [['builder', 11.7, 20.6, 2.4, ADULT], ['builder', 17.6, 20.5, -2.2, ADULT], ['oil-drum', 11, 20.4], ['oil-drum', 18.4, 20.6], ['barrel', 19.2, 20.4]]);
row('stitch-lane', 'bus-queue', ['commuter', 'grandma', 'pupil-b', 'shopper'], [24, 19.1], [28.2, 19.1], 5, { scale: ADULT }); scene('stitch-lane', 'bus-sign', [['bus-stop', 23.2, 19, 0, 1.1], ['letter-box', 29.4, 19, 0], ['phone-box', 30.3, 19.1, 0]]);
scene('stitch-lane', 'lane-traffic', [
  ['cyclist', -29, 20.7, 0, ADULT, loop(58, 2.6, 2.6, 0.45, 'roll')], ['jogger', 4, 25.2, 0, ADULT, { points: [[0, 0, 0], [26, 0, 0]], speedMps: 1.7, style: 'walk' }],
  ['skate-cat', -12, 22.9, 0, 1, loop(9, 0.5, 1.4, 0.2, 'roll')], ['post-lady', -29.5, 24.9, 0, ADULT, { points: [[0, 0, 0], [14, 0, 0]], speedMps: 0.7, style: 'walk' }], ['delivery-van', 6, 21, 0, 1.5, loop(22, 2, 2, 0.6, 'roll')],
]);

// 2 Duck Pond Park: once around the water, up the hill, down to the playground
trail('duck-pond-park', 'pond-apples', ['apple', 'orange', 'strawberry'], [[0.4, 16.9], [4.8, 15.4], [6.9, 12.4], [7, 8.6], [5, 5.4]], 0.45);
row('duck-pond-park', 'gate-tulips-w', ['tulip-red', 'tulip-gold'], [-1.95, 17.2], [-3.4, 16.1], 6); row('duck-pond-park', 'gate-tulips-e', ['tulip-pink', 'tulip-gold'], [1.95, 17.2], [3.6, 16.6], 6);
ring('duck-pond-park', 'pond-tulips', ['tulip-red', 'tulip-red', 'tulip-gold', 'tulip-gold', 'tulip-pink', 'tulip-pink'], [POND.x, POND.z], [9.45, 7.05], 46, { startDeg: 105, sweepDeg: 318 });
row('duck-pond-park', 'duck-line', ['duck', 'duckling', 'duckling', 'duckling', 'duckling', 'duckling'], [2.6, 8.6], [-1.9, 9.4], 6, { yaw: PI / 2 });
ring('duck-pond-park', 'lily-ring', ['lily-pad', 'paper-boat'], [POND.x - 1.4, POND.z + 0.6], [2.9, 1.9], 12, { startDeg: 20 }); ring('duck-pond-park', 'frog-ring', 'frog', [POND.x, POND.z], [6.55, 4.6], 14, { face: 'in' });
trail('duck-pond-park', 'path-buns', ['bun', 'doughnut', 'teacup'], [[2.6, 4.2], [-2, 3.7], [-7.2, 5.4], [-9.7, 9.4], [-8.2, 13.8], [-3.6, 15.9]], 0.55);
scene('duck-pond-park', 'picnic-red', [['picnic-basket', 9.4, 12.7, 0.4], ['sandwich', 8.6, 12.1], ['sandwich', 10.3, 12.2], ['teacup', 8.6, 13.4], ['teacup', 10.2, 13.4], ['melon', 9.4, 13.6], ['bun', 9.0, 11.8], ['bun', 9.9, 11.8], ['grandma', 7.6, 12.7, PI / 2, ADULT], ['grandpa', 11.3, 12.7, -PI / 2, ADULT], ['toddler', 9.4, 10.9, 0, CHILD]]);
scene('duck-pond-park', 'picnic-blue', [['picnic-basket', 9.5, 6.5, 1.2], ['doughnut', 8.7, 6], ['doughnut', 10.3, 6], ['juice-bottle', 8.8, 7.1], ['juice-bottle', 10.2, 7.1], ['pumpkin', 9.5, 5.8], ['pupil-c', 7.8, 6.5, PI / 2, CHILD], ['pupil-d', 11.2, 6.5, -PI / 2, CHILD]]);
scene('duck-pond-park', 'picnic-gold', [['picnic-basket', -11.7, 14.9, 0.8], ['carrot', -12.4, 14.2], ['carrot', -11.1, 14.2], ['bread', -12.4, 15.6], ['cabbage', -11, 15.6], ['gardener', -12.9, 12.9, 1, ADULT]]);
spiral('duck-pond-park', 'hill-spiral', ['beach-ball', 'football', 'flowerpot'], [HILL.x, HILL.z], 4.3, 2.3, 1.3, 20, { startDeg: 100 });
ring('duck-pond-park', 'hill-shrubs', 'shrub', [HILL.x, HILL.z], [5.1, 4.2], 9, { startDeg: 150, sweepDeg: 230 });
scene('duck-pond-park', 'band', [['tuba-player', HILL.x, HILL.z - 0.7, 0, ADULT], ['tuba-player', HILL.x + 1, HILL.z - 0.2, -0.4, ADULT], ['tuba-player', HILL.x - 1, HILL.z - 0.2, 0.4, ADULT], ['trophy', HILL.x, HILL.z + 0.8]]);
row('duck-pond-park', 'path-stools', 'tea-stool', [0.6, 1.5], [-3.4, 1.1], 6);
grid('duck-pond-park', 'sand-toys', ['toy-bucket', 'toy-spade', 'beach-ball'], [-12.2, 1], 6, 3, 0.75, 0.7);
row('duck-pond-park', 'spring-ducks', 'spring-duck', [-12.5, -0.5], [-10.7, -0.5], 3); scene('duck-pond-park', 'playground', [['swing', -11.3, -2.6, 0], ['slide', -5.9, -2.3, PI / 2], ['pupil-a', -9, 0.3, 2, CHILD], ['pupil-b', -7.8, 0.6, -2, CHILD], ['toddler', -5.4, 1.6, -1, CHILD]]);
row('duck-pond-park', 'benches-e', 'park-bench', [11.3, 0.6], [11.3, 16], 5, { yaw: -PI / 2 }); row('duck-pond-park', 'benches-w', 'park-bench', [-13.2, 7.4], [-13.2, 10.6], 2, { yaw: PI / 2 });
row('duck-pond-park', 'fence-bins', 'wheelie-bin', [-6.4, -4.9], [-0.6, -4.9], 5); ring('duck-pond-park', 'goose-ring', 'goose', [-10.4, 4.6], 0.8, 5, { face: 'along', scale: 1.4 });
scene('duck-pond-park', 'park-walks', [
  ['dog-walker', -11.2, 5.3, 0, ADULT, { points: [[0, 0, 0], [0.8, 0, 6], [4.6, 0, 11.2], [0.8, 0, 6]], speedMps: 0.8, style: 'walk' }], ['jogger', -10.8, 16.9, 0, ADULT, { points: [[0, 0, 0], [7.6, 0, 0.1]], speedMps: 1.3, style: 'walk' }],
  ['kite-runner', 3.4, 16.9, 0, 1, { points: [[0, 0, 0], [6.4, 0, 0]], speedMps: 1.4, style: 'walk' }], ['goose-parade', -12.4, 9, 0, 1, { points: [[0, 0, 0], [0, 0, 1.8]], speedMps: 0.4, style: 'walk' }], ['paper-plane', -8, 4, 0, 1, loop(14, 10, 2.6, 0, 'fly'), 3.6],
]);
row('duck-pond-park', 'market-boards', 'a-board', [-11.2, -5], [-7.9, -5], 6, { scale: 0.92 });

// 3 Tailor's Court: behind the houses, a yard full of bicycles and washing
row('tailors-court', 'bike-row', ['bicycle', 'bicycle-teal'], [-30, 10.9], [-26.4, 10.9], 7, { yaw: 0 }); row('tailors-court', 'court-bins', 'wheelie-bin', [-30.2, 3.3], [-23, 3.3], 9); row('tailors-court', 'court-bags', 'bin-bag', [-30, 4.1], [-23.4, 4.1], 9);
ring('tailors-court', 'cat-circle', ['cat', 'black-cat'], [-26, 7.4], 1.3, 9, { face: 'in', scale: PET }); scene('tailors-court', 'cat-lunch', [['fish', -26, 7.4, 0.4], ['fish', -25.7, 7.7, 1.8], ['fish', -26.3, 7.1, 3]]);
grid('tailors-court', 'laundry-baskets', ['picnic-basket', 'lunch-crate'], [-22.8, 5.2], 4, 2, 0.8, 2.3); row('tailors-court', 'court-tyres', 'tyre', [-20.6, 10.2], [-18.4, 10.2], 4); row('tailors-court', 'court-chairs', 'school-chair', [-23.4, 11.6], [-19, 11.6], 6);
row('tailors-court', 'alley-pots', 'flowerpot', [-16.9, 3.4], [-16.9, 16.6], 13, { face: 'fixed' }); trail('tailors-court', 'alley-line', ['pumpkin', 'cabbage', 'melon'], [[-15.6, 16.8], [-15.3, 10], [-15.9, 4], [-15.5, -3.6]], 1);
scene('tailors-court', 'neighbours', [['shopper', -21.6, 7.8, 2, ADULT], ['shopkeeper', -20.6, 8.3, -2.2, ADULT], ['scooter', -19, 3.4, 0.6], ['toddler', -24, 9.4, 1, CHILD]]); row('tailors-court', 'alley-boards', 'a-board', [-16.95, -5.1], [-14.2, -5.1], 5, { scale: 0.92 });

// 4 Market Row: shop windows on the north side, stalls on the south side, fruit in rows by color
row('market-row', 'orange-row', 'orange', [-19.2, -11.3], [-15.2, -11.3], 10); row('market-row', 'melon-row', 'melon', [-19.2, -10.7], [-15.2, -10.7], 8); row('market-row', 'cabbage-row', 'cabbage', [-19.2, -10.1], [-15.2, -10.1], 8);
row('market-row', 'bread-row', 'bread', [-30.2, -11.2], [-26.2, -11.2], 8); row('market-row', 'bun-row', 'bun', [-30.2, -10.7], [-26.2, -10.7], 9); grid('market-row', 'yarn-grid', ['yarn', 'yarn', 'lantern'], [-24.8, -11.3], 6, 3, 0.75, 0.6);
grid('market-row', 'fish-grid', 'fish', [-13.6, -11.3], 6, 3, 0.7, 0.55, { yaw: 0.3 }); row('market-row', 'button-crates', 'lunch-crate', [-8.4, -11.2], [-3.4, -11.2], 9); row('market-row', 'tea-stools', 'tea-stool', [-2.4, -11.1], [1.8, -11.1], 6);
trail('market-row', 'market-line', ['pumpkin', 'lunch-crate', 'picnic-basket', 'lantern'], [[-9.6, -7.6], [-16, -8.8], [-22, -8.4], [-28, -8.8]], 0.9);
trail('market-row', 'market-line-east', ['suitcase', 'mail-sack', 'picnic-basket'], [[-8, -8.8], [-3, -8.6], [2, -9]], 0.95);
row('market-row', 'market-lanterns', 'lantern', [-28.4, -5.95], [-25.4, -5.95], 5); row('market-row', 'barrel-row', 'barrel', [-17.4, -6.3], [-12.6, -6.3], 6); row('market-row', 'crate-row', 'cargo-crate', [-2.2, -6.3], [2, -6.3], 5);
row('market-row', 'shop-boards', 'a-board', [-20.2, -9.95], [-1.6, -9.95], 5); scene('market-row', 'stall-west-goods', [['pumpkin', -21.2, -6.7], ['pumpkin', -20.7, -6.6], ['melon', -20.2, -6.75], ['melon', -19.7, -6.6]]); scene('market-row', 'stall-east-goods', [['bread', -5.4, -6.7], ['bread', -5, -6.6], ['doughnut', -4.5, -6.75], ['bun', -4.2, -6.6], ['bun', -3.8, -6.7]]);
scene('market-row', 'shopkeepers', [['baker', -28.2, -10.0, 0, ADULT], ['shopkeeper', -20.4, -5.95, PI, ADULT], ['shopkeeper', -4.6, -5.95, PI, ADULT], ['gardener', -17.2, -9.4, 0, ADULT], ['pie-waiter', -0.4, -10.2, 0.3, ADULT], ['vending-machine', -8.7, -11.7, 0], ['vending-machine', 2.2, -11.7, 0]]);
row('market-row', 'bakery-queue', ['shopper', 'commuter-2', 'grandpa', 'pupil-a', 'post-lady'], [-27.4, -10.25], [-21.6, -10.25], 6, { yaw: -PI / 2, scale: ADULT });
scene('market-row', 'market-walks', [['shopper', -13, -9.6, 0, ADULT, loop(9, 1, 0.8, 0.1)], ['commuter', -28, -8.6, 0, ADULT, loop(12, 1, 0.9, 0.5)], ['stilt-walker', -10, -9.6, 0, 1.1, loop(8, 1.6, 0.7, 0.3)], ['unicycle-juggler', -24, -8.6, 0, 1.1, loop(6, 1.2, 1.1, 0.2, 'roll')]]);
row('market-row', 'station-gates', 'ticket-gate', [2.5, -11.2], [2.5, -6.6], 6, { yaw: PI / 2 });

// 5 Button Station: across the square, up to the platform, onto the train
ring('goods-yard', 'square-planters', 'planter', [9.5, -9.6], 2.3, 10, { face: 'out' }); ring('goods-yard', 'square-pigeons', 'pigeon', [9.5, -9.6], 1.3, 9, { face: 'in' }); scene('goods-yard', 'square-middle', [['trophy', 9.5, -9.6, 0, 2.2]]);
trail('goods-yard', 'square-cases', ['suitcase', 'mail-sack', 'backpack'], [[4.4, -8.6], [5.6, -11], [4.7, -14], [4.6, -17.4]], 0.95); row('goods-yard', 'taxi-bikes', ['bicycle', 'bicycle-teal'], [13.2, -6.6], [18.2, -6.6], 6);
row('button-station', 'platform-line', ['commuter', 'commuter-2', 'commuter', 'shopper', 'commuter-2', 'teacher'], [7.4, -20], [18.8, -20], 10, { yaw: PI, scale: ADULT }); row('button-station', 'platform-cases', ['suitcase', 'backpack', 'suitcase', 'umbrella'], [7, -19.2], [19, -19.2], 15); row('button-station', 'platform-benches', 'park-bench', [8.2, -18.4], [17.8, -18.4], 5, { yaw: PI });
scene('button-station', 'guards', [['station-guard', 3.4, -19.6, 1.2, ADULT], ['station-guard', 23, -19.4, -1.2, ADULT], ['vending-machine', 6.7, -18.5, PI], ['vending-machine', 18.9, -18.5, PI]]);
scene('button-station', 'train-load', [['cargo-crate', -19.4, -22.05, 0.1], ['cargo-crate', -18.2, -22.05, -0.2], ['barrel', -23.6, -22.05], ['barrel', -22.8, -22.05], ['mail-sack', -21.8, -22.05]]);
row('button-station', 'track-drums', ['oil-drum', 'barrel'], [-29.4, -20], [-15, -20], 14); row('button-station', 'track-tyres', 'tyre', [-28, -18.6], [-2, -18.6], 16); grid('button-station', 'back-crates', ['cargo-crate', 'lunch-crate'], [-12, -17.6], 8, 2, 1.25, -1.6); row('button-station', 'back-bags', 'bin-bag', [-30, -16.6], [-14, -16.6], 14);
scene('button-station', 'back-lane', [['scooter', -27, -17.5, 1.2], ['black-cat', -24, -17.4, 2, PET], ['black-cat', -23.2, -17.6, 3, PET], ['builder', -1, -17.2, 1, ADULT]]);

// 6 Goods Yard
grid('goods-yard', 'barrel-grid', 'barrel', [22.6, -13], 4, 3, 1.15, 1.15); grid('goods-yard', 'drum-grid', 'oil-drum', [25, -8.6], 3, 2, 1.2, 1.2); row('goods-yard', 'crate-line', 'cargo-crate', [21.4, -14.8], [25.4, -14.8], 4); row('goods-yard', 'yard-tyres', 'tyre', [27.5, -10.2], [30.5, -10.2], 4); row('goods-yard', 'yard-cones', 'traffic-cone', [24.5, -6.2], [28.4, -6.2], 6);
scene('goods-yard', 'yard-crew', [['builder', 24, -10, 0.6, ADULT], ['builder', 26.8, -15.6, -0.6, ADULT], ['post-lady', 19.4, -12.4, 1, ADULT], ['delivery-van', 18.4, -9.6, 0, 1.6], ['commuter', 11, -13.6, 0.4, ADULT], ['commuter-2', 12.2, -13.4, -0.4, ADULT], ['phone-box', 17.2, -14, 0]]);
scene('goods-yard', 'square-walks', [['dog-walker', 6, -7, 0, ADULT, loop(8, -5, 0.8, 0.2)], ['windup-robot', 23, -11, 0, 1.6, loop(2.6, 1.6, 0.6, 0, 'hop')]]);
trail('depot-road', 'depot-line', ['football', 'traffic-cone', 'tyre'], [[14.5, -3.6], [14.2, 4], [14.8, 10], [14.5, 17]], 1.15); row('depot-road', 'depot-cars', ['blue-car', 'small-car'], [15.5, 1], [15.5, 11], 2, { yaw: 0 });
row('school-terrace', 'school-gates', 'school-gate', [20, -5.2], [23, -5.2], 3); row('school-terrace', 'school-gates-south', 'school-gate', [20, 16.25], [23, 16.25], 3);

// 7 School Terrace: a class in rows, sports day on the track
grid('school-terrace', 'assembly', ['pupil-a', 'pupil-b', 'pupil-c', 'pupil-d'], [19.4, 6.6], 4, 4, 0.95, 1, { yaw: PI / 2, scale: CHILD }); scene('school-terrace', 'teachers', [['teacher', 24, 8.2, -PI / 2, ADULT], ['coach', 21, 0.2, 0.4, ADULT], ['globe', 24, 9.4], ['trophy', 24, 7]]);
row('school-terrace', 'hurdles', 'hurdle', [18.9, -4], [18.9, 0.6], 4, { yaw: 0 }); row('school-terrace', 'track-balls', 'football', [23, -3.4], [23, 4], 10); ring('school-terrace', 'centre-balls', ['football', 'beach-ball'], [20.8, 4.2], 1.2, 9);
grid('school-terrace', 'desks', 'school-desk', [18.6, 12.2], 5, 2, 1.2, 1.5, { yaw: PI }); grid('school-terrace', 'desk-chairs', 'school-chair', [18.6, 12.9], 5, 2, 1.2, 1.5, { yaw: PI }); row('school-terrace', 'satchels', 'backpack', [25.9, -3.4], [25.9, 2.6], 9, { yaw: -PI / 2 }); row('school-terrace', 'satchels-2', 'backpack', [25.9, 9.6], [25.9, 13.8], 7, { yaw: -PI / 2 });
scene('school-terrace', 'pitch', [['goal', 18.3, 3.4, PI / 2], ['pupil-c', 20.4, -2.2, PI, CHILD], ['pupil-a', 21.8, -1.4, 2.6, CHILD], ['bicycle', 24.8, 14, 0.4], ['bicycle-teal', 25.6, 14, 0.4]]); trail('school-terrace', 'pencil-line', ['pencil', 'story-book', 'school-book'], [[21.5, -4], [22.4, 2], [22.6, 8], [21.6, 15]], 0.8);
scene('school-terrace', 'laps', [['jogger', 18.3, -4, 0, ADULT, loop(4.8, 9.6, 1.6, 0.3)]]);
// Things for the largest balls
scene('stitch-lane', 'street-trees', [['town-tree', -29.8, 25.4], ['town-tree', -4, 25.5], ['town-tree', 14.4, 25.5], ['town-tree', 30, 20]]);
scene('market-row', 'fruit-carts', [['fruit-cart', -23.8, -6.5, 0.1], ['fruit-cart', -7.9, -6.4, -0.1]]);

/** Small filler between the patterns: [zone, objects, count, x0, z0, x1, z1]. These items have no pattern. */
export const loose = [
  [['acorn', 'plum', 'crayon', 'strawberry'], 26, -29, 20.4, 10, 23.8], [['acorn', 'mushroom', 'plum'], 22, -13, -5, 11.4, 17.4], [['orange', 'tin-can', 'crayon'], 14, -30, -10, 2, -7], [['button', 'tin-can'], 10, 4, -14, 20, -6.4],
];

export const stage = {
  id: 'buttonhook-city', order: 1, name: 'Buttonhook City', seed: 101, bounds: { minX: -31, maxX: 31, minZ: -26.6, maxZ: 26 }, spawn: { position: [-28.4, 0, 22], yaw: -PI / 2 },
  start: 30, target: 240, time: 300, music: 'buttonhook-bustle', sky: '#8ec9ea',
  description: 'A whole town: a lane, a park with a duck pond, a market, a station and a school. Follow the lines of lost things and the gates open one by one.',
  briefing: ['The workshop needs a town, and this one is lying around in pieces.', 'Follow the buttons down Stitch Lane. The park gate opens at 48 cm.'],
  lighting: { ambientColor: '#ffffff', ambientIntensity: 1.75, sunColor: '#fff0d2', sunIntensity: 1.9, sunPosition: [14, 24, 13] },
};
