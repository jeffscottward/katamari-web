/** Things that never stick: houses, shops, the station, the school, walls, poles and the train. The origin is the middle of the ground plan. */
import { kit } from '../lib/model-kit.mjs';

const INK = '#3a3a48', CREAM = '#f3ead6', STONE = '#b9b4ab', DARKSTONE = '#8f8b86', GLASS = '#6f93ad', GLASSLIGHT = '#a9c8d6', WOOD = '#a8784c', RAIL = '#8f98a8', LEAF = '#7fae5c', LEAF2 = '#6a9a4e', TOMATO = '#d8604a', GOLD = '#e8b04a', TEAL = '#4c9c94', PINK = '#e8a5b4', PLUM = '#86658f';

/** Window in a wall that faces +Z: frame, glass with a light corner, sill. */
export function windowPane(k, w, h, x, y, z, { frame = CREAM, bars = 2, shutters, box, ry = 0 } = {}) {
  return k.at(x, y, z, { ry }, () => {
    k.box(w + 0.14, h + 0.14, 0.06, 0, -0.07, 0, frame, { skip: 'k' }).box(w, h, 0.02, 0, 0, 0.035, GLASS, { skip: 'k' });
    k.prism([[-w / 2, h * 0.5], [-w * 0.05, h], [-w / 2, h]], 0.004, 0, 0, 0.05, GLASSLIGHT);
    for (let i = 1; i < bars; i++) k.box(0.05, h, 0.03, -w / 2 + (w * i) / bars, 0, 0.045, frame, { skip: 'k' });
    k.box(w, 0.05, 0.03, 0, h * 0.52, 0.045, frame, { skip: 'k' }).box(w + 0.26, 0.07, 0.16, 0, -0.14, 0.06, STONE);
    if (shutters) for (const s of [-1, 1]) { k.box(w * 0.42, h + 0.08, 0.05, s * (w * 0.72 + 0.06), -0.04, 0.02, shutters, { skip: 'k' }); for (let i = 1; i < 5; i++) k.box(w * 0.34, 0.025, 0.02, s * (w * 0.72 + 0.06), (h * i) / 5, 0.045, CREAM, { skip: 'k' }); }
    if (box) { k.box(w + 0.1, 0.16, 0.2, 0, -0.26, 0.15, WOOD); for (let i = 0; i < 5; i++) k.ball(0.08, -w / 2 + (w * (i + 0.5)) / 5, -0.05, 0.15, [TOMATO, GOLD, PINK][i % 3], { rings: 3, n: 5 }); }
  });
}
export function door(k, x, y, z, color, { w = 0.95, h = 2.05, ry = 0, step = true } = {}) {
  return k.at(x, y, z, { ry }, () => {
    k.box(w + 0.2, h + 0.12, 0.08, 0, 0, 0, CREAM, { skip: 'k' }).box(w, h, 0.05, 0, 0, 0.03, color, { skip: 'k' });
    k.box(w * 0.62, h * 0.3, 0.02, 0, h * 0.58, 0.06, GLASS, { skip: 'k' }).box(w * 0.62, h * 0.34, 0.02, 0, h * 0.12, 0.06, INK, { skip: 'k' }).box(w * 0.54, h * 0.3, 0.025, 0, h * 0.14, 0.062, color, { skip: 'k' });
    k.ball(0.045, w * 0.38, h * 0.48, 0.09, GOLD, { rings: 3, n: 6 });
    if (step) k.box(w + 0.5, 0.14, 0.5, 0, 0, 0.25, STONE);
  });
}
/** Saddle roof over w x d with its ridge along X, standing on y. */
export function roof(k, w, d, h, y, color, { over = 0.35, gable = CREAM, ridge = DARKSTONE, tex = 'brick' } = {}) {
  const half = d / 2 + over, slope = Math.hypot(half, h), a = Math.atan2(h, half);
  k.prism([[-d / 2, 0], [d / 2, 0], [0, h * 0.94]], w * 0.985, 0, y, 0, gable, { ry: Math.PI / 2 });
  for (const s of [-1, 1]) k.box(w + over * 2, 0.12, slope, 0, y + h / 2 - 0.06, (s * half) / 2, color, { rx: s * a, tex });
  return k.box(w + over * 2 + 0.1, 0.12, 0.22, 0, y + h - 0.03, 0, ridge);
}
/** Four-sided roof. */
const hip = (k, w, d, h, y, color, over = 0.35) => k.box(w + over * 2, h, d + over * 2, 0, y, 0, color, { tx: 0.42, tz: 0.12, tex: 'brick' }).box(w + over * 2 + 0.08, 0.1, d + over * 2 + 0.08, 0, y - 0.06, 0, CREAM);
const chimney = (k, x, y, z) => k.box(0.45, 1.1, 0.45, x, y, z, '#b07a60', { tex: 'brick' }).box(0.55, 0.12, 0.55, x, y + 1.05, z, STONE).cyl(0.11, 0.13, 0.25, x, y + 1.15, z, INK, { n: 6 });
const gutter = (k, w, y, z) => k.box(w, 0.1, 0.12, 0, y, z, RAIL).box(0.08, y, 0.08, w / 2 - 0.12, 0, z - 0.06, RAIL);

function house({ w = 5.4, d = 4.4, wall = CREAM, base = STONE, roofColor = '#a5614c', style = 'gable', doorColor = TEAL, shutters = TEAL, floors = 2, wallTex, balcony, lean, porch }) {
  const k = kit();
  const h = floors * 2.55;
  k.box(w, 0.5, d, 0, 0, 0, base, { tex: 'blocks' }).box(w - 0.06, h - 0.5, d - 0.06, 0, 0.5, 0, wall, { skip: 'b', tex: wallTex });
  if (floors > 1) k.box(w + 0.03, 0.14, d + 0.03, 0, 2.6, 0, base);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(0.16, h - 0.5, 0.16, x * (w / 2 - 0.06), 0.5, z * (d / 2 - 0.06), CREAM);
  door(k, -w * 0.24, 0.02, d / 2, doorColor);
  windowPane(k, 1.3, 1.05, w * 0.21, 1.0, d / 2, { shutters: w > 5 ? undefined : shutters, bars: 3, box: true });
  if (floors > 1) for (const x of [-w * 0.24, w * 0.22]) windowPane(k, 0.95, 1.05, x, 3.35, d / 2, { shutters });
  for (const s of [-1, 1]) { windowPane(k, 0.8, 0.95, (s * w) / 2, 1.1, -d * 0.1, { ry: (s * Math.PI) / 2 }); if (floors > 1) windowPane(k, 0.8, 0.95, (s * w) / 2, 3.45, -d * 0.1, { ry: (s * Math.PI) / 2 }); }
  windowPane(k, 1.1, 0.95, 0, 1.1, -d / 2, { ry: Math.PI });
  if (porch) k.at(-w * 0.24, 2.3, d / 2 + 0.42, {}, () => k.box(1.6, 0.1, 1.0, 0, 0.1, 0, roofColor, { rx: 0.28, tex: 'brick' })).box(0.09, 2.3, 0.09, -w * 0.24 - 0.65, 0, d / 2 + 0.8, CREAM).box(0.09, 2.3, 0.09, -w * 0.24 + 0.65, 0, d / 2 + 0.8, CREAM);
  if (balcony) { k.box(w * 0.5, 0.12, 0.9, w * 0.22, 2.75, d / 2 + 0.42, base); for (let i = 0; i <= 8; i++) k.box(0.05, 0.75, 0.05, w * 0.22 - w * 0.25 + (w * 0.5 * i) / 8, 2.87, d / 2 + 0.84, CREAM); k.box(w * 0.5, 0.07, 0.08, w * 0.22, 3.6, d / 2 + 0.84, CREAM); }
  if (lean) k.at(w / 2 + 0.95, 0, -0.2, {}, () => { k.box(1.9, 2.0, 3.0, 0, 0, 0, '#b8a58c', { tex: 'planks' }).box(2.2, 0.1, 3.4, 0, 2.05, 0, roofColor, { rz: -0.14 }).box(1.4, 1.65, 0.05, 0, 0, 1.52, '#d9d4c8', { skip: 'k' }); for (let i = 0; i < 6; i++) k.box(1.4, 0.03, 0.03, 0, 0.25 + i * 0.25, 1.55, DARKSTONE, { skip: 'k' }); });
  if (style === 'gable') roof(k, w, d, 1.9, h, roofColor, { gable: wall }); else if (style === 'hip') hip(k, w, d, 1.5, h, roofColor);
  else { k.box(w + 0.2, 0.35, d + 0.2, 0, h, 0, base).box(w - 0.3, 0.3, d - 0.3, 0, h + 0.1, 0, DARKSTONE); }
  chimney(k, w * 0.3, h + 0.5, -d * 0.16);
  gutter(k, w + 0.5, h - 0.08, d / 2 + 0.3);
  k.box(0.3, 0.4, 0.14, -w * 0.24 + 0.85, 1.0, d / 2 + 0.08, TOMATO).box(0.2, 0.03, 0.02, -w * 0.24 + 0.85, 1.25, d / 2 + 0.16, INK);
  return k;
}
const HOUSES = [
  ['house-a', () => house({ wall: '#efe3c8', roofColor: '#a5614c', doorColor: '#4c7f8c', shutters: '#4c7f8c', porch: true })],
  ['house-b', () => house({ wall: '#dfe5d8', roofColor: '#5f6f86', style: 'hip', doorColor: '#b0584a', shutters: '#b0584a', balcony: true })],
  ['house-c', () => house({ w: 4.6, wall: '#e9c9b4', roofColor: '#7d5a49', doorColor: '#5d7f58', shutters: '#5d7f58', wallTex: 'planks', lean: true })],
  ['house-d', () => house({ w: 5, d: 4.2, wall: '#d8dbe6', roofColor: '#8a5d6b', style: 'gable', doorColor: '#d9a13c', shutters: '#86658f', floors: 1, porch: true })],
];

function flats() {
  const k = kit(), [w, d] = [10, 5];
  k.box(w, 0.6, d, 0, 0, 0, STONE, { tex: 'blocks' }).box(w - 0.05, 8.4, d - 0.05, 0, 0.6, 0, '#d9c7b8', { skip: 'b' });
  for (let f = 0; f < 3; f++) {
    const y = 0.7 + f * 2.8;
    k.box(w + 0.1, 0.18, d + 1.9, 0, y - 0.12, 0, CREAM);
    for (let i = 0; i < 4; i++) {
      const x = -w / 2 + 1.25 + i * 2.5;
      windowPane(k, 0.9, 1.1, x - 0.5, y + 0.9, d / 2, {});
      door(k, x + 0.55, y + 0.06, d / 2, [TEAL, TOMATO, GOLD, PLUM][(i + f) % 4], { w: 0.75, h: 1.95, step: false });
      if ((i + f) % 3 === 0) k.box(1.1, 0.6, 0.03, x, y + 0.95, d / 2 + 0.86, [PINK, GLASSLIGHT, GOLD][(i + f) % 3], { skip: '' });
    }
    if (f) { k.box(w, 0.75, 0.08, 0, y + 0.06, d / 2 + 0.92, '#c7b3a4').box(w, 0.07, 0.14, 0, y + 0.8, d / 2 + 0.92, RAIL); }
    for (const x of [-w / 2 + 0.05, 0, w / 2 - 0.05]) k.box(0.14, 2.8, 0.14, x, y - 0.1, d / 2 + 0.88, CREAM);
    for (const s of [-1, 1]) windowPane(k, 1, 1, (s * w) / 2, y + 0.9, 0, { ry: (s * Math.PI) / 2 });
  }
  k.box(w + 0.5, 0.25, d + 2.2, 0, 9.0, 0, '#8d6f63').box(1.6, 1.5, 1.6, -3, 9.25, -0.6, '#cfd6d8').box(1.7, 0.12, 1.7, -3, 10.7, -0.6, RAIL);
  for (const x of [-1, 0.2, 1.4]) k.box(0.04, 1.3, 0.04, x + 2, 9.2, 0, INK).box(0.8, 0.04, 0.04, x + 2, 10.4, 0, INK).box(0.5, 0.04, 0.04, x + 2, 10.15, 0, INK);
  return k;
}

/** Shop with a glass front, a striped awning and a sign. */
function shop({ sign, wall, trim, stripe, w = 5.4, d = 3.6, h = 5.2, roofline = 'flat', emblem }) {
  const k = kit();
  k.box(w, h, d, 0, 0, 0, wall, { skip: 'b' }).box(w + 0.02, 0.45, d + 0.02, 0, 0, 0, DARKSTONE, { tex: 'blocks' });
  const f = d / 2;
  k.box(w * 0.94, 2.05, 0.1, 0, 0.5, f, trim, { skip: 'k' }).box(w * 0.52, 1.65, 0.05, -w * 0.18, 0.68, f + 0.05, GLASS, { skip: 'k' });
  k.prism([[-w * 0.42, 1.6], [-w * 0.2, 2.33], [-w * 0.42, 2.33]], 0.01, 0, 0, f + 0.09, GLASSLIGHT);
  for (const x of [-w * 0.36, -w * 0.18, 0]) k.box(0.06, 1.65, 0.05, x, 0.68, f + 0.08, trim, { skip: 'k' });
  k.box(w * 0.56, 0.12, 0.45, -w * 0.18, 0.58, f + 0.2, WOOD);
  door(k, w * 0.28, 0.02, f + 0.05, trim, { w: 1, h: 2.1 });
  const n = 9, aw = w * 0.98 / n;
  for (let i = 0; i < n; i++) {
    const x = -w * 0.49 + aw * (i + 0.5), c = i % 2 ? CREAM : stripe;
    k.box(aw, 0.06, 1.35, x, 2.62, f + 0.58, c, { rx: 0.42 }).prism([[-aw / 2, 0], [0, -0.16], [aw / 2, 0], [aw / 2, 0.12], [-aw / 2, 0.12]], 0.05, x, 2.4, f + 1.2, c);
  }
  k.box(w * 0.94, 0.72, 0.14, 0, 3.02, f + 0.03, trim, { skip: 'k' }).text(sign, 0.42, emblem ? 0.35 : 0, 3.17, f + 0.12, CREAM);
  if (emblem) k.at(-w * 0.36, 3.38, f + 0.16, {}, emblem);
  for (const x of [-w * 0.28, w * 0.02, w * 0.3]) windowPane(k, 0.75, 0.85, x, 4.0, f, { frame: CREAM });
  // The back faces the railway: a yard door, windows, a drain pipe and a fan.
  k.at(0, 0, 0, { ry: Math.PI }, () => {
    door(k, -w * 0.3, 0.02, f + 0.01, trim, { w: 0.9, h: 2.05 });
    windowPane(k, 0.9, 0.8, w * 0.12, 1.3, f, { frame: CREAM });
    for (const x of [-w * 0.28, w * 0.1]) windowPane(k, 0.7, 0.85, x, 3.6, f, { frame: CREAM });
    k.box(w + 0.01, 0.12, 0.06, 0, 3.0, f, trim, { skip: 'k' }).cyl(0.06, 0.06, h - 0.5, w * 0.42, 0.45, f + 0.08, DARKSTONE, { n: 6 });
    k.box(0.55, 0.55, 0.14, w * 0.29, 2.15, f + 0.05, '#cfd6d8', { skip: 'k' }).cyl(0.19, 0.19, 0.03, w * 0.29, 2.42, f + 0.125, INK, { n: 8, rx: Math.PI / 2 });
  });
  if (roofline === 'flat') k.box(w + 0.2, 0.3, d + 0.2, 0, h - 0.1, 0, trim).box(w - 0.4, 0.22, d - 0.4, 0, h, 0, DARKSTONE);
  else if (roofline === 'gable') roof(k, w, d, 1.5, h, trim, { over: 0.2, gable: wall });
  else k.box(w * 0.98, 0.9, 0.3, 0, h - 0.1, f - 0.15, wall, { tx: 0.6 }).box(w + 0.1, 0.16, d + 0.1, 0, h - 0.1, 0, trim).box(w * 0.62, 0.12, 0.4, 0, h + 0.78, f - 0.15, trim);
  k.box(0.9, 0.55, 0.45, w * 0.34, h + 0.1, -0.5, '#cfd6d8').cyl(0.2, 0.2, 0.04, w * 0.34, h + 0.36, -0.27, INK, { n: 8, rx: Math.PI / 2 });
  return k;
}
const SHOPS = [
  ['shop-bakery', () => shop({ sign: 'BUNS', wall: '#f0dcc0', trim: '#a5614c', stripe: TOMATO, roofline: 'step', emblem: (k) => k.ball(0.26, 0, 0, 0, '#e2b36f', { rings: 4, n: 7, sy: 0.7 }) })],
  ['shop-yarn', () => shop({ sign: 'YARN', wall: '#e4d3e2', trim: PLUM, stripe: PINK, roofline: 'gable', emblem: (k) => k.ball(0.25, 0, 0, 0, PINK, { rings: 5, n: 8 }) })],
  ['shop-greens', () => shop({ sign: 'GREENS', wall: '#d9e3c8', trim: '#4f7d52', stripe: LEAF, roofline: 'flat' })],
  ['shop-fish', () => shop({ sign: 'FISH', wall: '#cfe0e6', trim: '#3f6f8f', stripe: '#6fa6c8', roofline: 'step', emblem: (k) => k.ball(0.22, 0, 0, 0, CREAM, { rings: 4, n: 7, sx: 1.5, sy: 0.75, sz: 0.5 }).prism([[0.3, 0], [0.52, -0.17], [0.52, 0.17]], 0.1, 0, 0, 0, CREAM) })],
  ['shop-buttons', () => shop({ sign: 'BUTTONS', wall: '#f2e6cf', trim: '#b98a2f', stripe: GOLD, w: 6, roofline: 'gable' })],
  ['shop-tea', () => shop({ sign: 'TEA', wall: '#e9d3c5', trim: '#4c7f7a', stripe: TEAL, w: 4.8, roofline: 'flat', emblem: (k) => k.cyl(0.24, 0.14, 0.26, 0, -0.14, 0, CREAM, { n: 8 }).box(0.06, 0.16, 0.06, 0.27, -0.06, 0, CREAM) })],
];

function station() {
  const k = kit(), [w, d] = [9, 3.4];
  k.box(w, 3.6, d, 0, 0, 0, '#c98d74', { skip: 'b', tex: 'brick' }).box(w + 0.06, 0.5, d + 0.06, 0, 0, 0, STONE, { tex: 'blocks' });
  roof(k, w, d, 1.5, 3.6, '#54667d', { gable: '#c98d74', over: 0.5 });
  for (const f of [1, -1]) k.at(0, 0, 0, { ry: f > 0 ? 0 : Math.PI }, () => {
    for (const x of [-3.4, -2, 2, 3.4]) windowPane(k, 0.9, 1.5, x, 1.1, d / 2, { frame: CREAM });
    k.box(2.3, 2.7, 0.12, 0, 0, d / 2, CREAM, { skip: 'k' });
    door(k, -0.52, 0, d / 2 + 0.08, '#3f6f8f', { w: 0.95, h: 2.2, step: false }); door(k, 0.52, 0, d / 2 + 0.08, '#3f6f8f', { w: 0.95, h: 2.2, step: false });
    k.box(5.6, 0.66, 0.12, 0, 2.86, d / 2 + 0.04, '#3f6f8f', { skip: 'k' }).text('BUTTON STATION', 0.31, 0, 3.03, d / 2 + 0.115, CREAM);
  });
  // Clock tower
  k.at(-5.4, 0, 0, {}, () => {
    k.box(1.9, 7, 1.9, 0, 0, 0, '#c98d74', { skip: 'b', tex: 'brick' }).box(2.1, 0.5, 2.1, 0, 0, 0, STONE, { tex: 'blocks' }).box(2.15, 0.2, 2.15, 0, 5.0, 0, CREAM).box(2.2, 0.25, 2.2, 0, 6.95, 0, CREAM).box(2.4, 1.6, 2.4, 0, 7.2, 0, '#54667d', { tx: 0.08, tz: 0.08, tex: 'brick' }).ball(0.16, 0, 8.9, 0, GOLD);
    for (let i = 0; i < 4; i++) k.at(0, 6.05, 0, { ry: (i * Math.PI) / 2 }, () => k.cyl(0.68, 0.68, 0.08, 0, 0, 0.93, INK, { n: 12, rx: Math.PI / 2 }).cyl(0.6, 0.6, 0.1, 0, 0, 0.94, '#fffaf0', { n: 12, rx: Math.PI / 2 }).box(0.07, 0.42, 0.03, 0, 0, 1.05, INK).box(0.07, 0.3, 0.03, 0, 0, 1.05, INK, { rz: -1.9 }));
  });
  return k;
}
/** 6 m of platform roof; the platform is not part of it. */
function canopy() {
  const k = kit();
  for (const x of [-2.4, 2.4]) { k.box(0.18, 2.9, 0.18, x, 0, 0, '#3f6f8f').box(0.34, 0.25, 0.34, x, 0, 0, STONE); for (const s of [-1, 1]) k.box(0.1, 0.9, 0.1, x, 2.15, s * 0.05, '#3f6f8f', { rx: s * 0.8 }); }
  for (const s of [-1, 1]) k.box(6.1, 0.09, 1.55, 0, 2.98, s * 0.72, '#5b7f99', { rx: s * -0.13, tex: 'planks' });
  return k.box(6.1, 0.2, 0.08, 0, 2.95, 1.48, CREAM).box(6.1, 0.2, 0.08, 0, 2.95, -1.48, CREAM).box(1.8, 0.42, 0.08, 0, 2.35, 0, '#fffaf0').text('BUTTON', 0.22, 0, 2.46, 0.05, INK).text('BUTTON', 0.22, 0, 2.46, -0.05, INK, { ry: Math.PI }).box(0.03, 0.25, 0.03, -0.7, 2.75, 0, INK).box(0.03, 0.25, 0.03, 0.7, 2.75, 0, INK);
}
function school() {
  const k = kit(), [w, d] = [17, 4];
  k.box(w, 6.6, d, 0, 0, 0, '#eadfca', { skip: 'b' }).box(w + 0.06, 0.6, d + 0.06, 0, 0, 0, STONE, { tex: 'blocks' }).box(w + 0.06, 0.2, d + 0.06, 0, 3.3, 0, '#c26b57');
  for (let f = 0; f < 2; f++) for (let i = 0; i < 6; i++) { const x = -w / 2 + 1.5 + i * 2.8; if (f === 0 && (i === 2 || i === 3)) continue; windowPane(k, 1.9, 1.5, x, 1.15 + f * 3.1, d / 2, { bars: 4 }); }
  k.box(5, 7.4, 0.9, 0, 0, d / 2, '#e2d2b8', { skip: 'kb' }).box(5.2, 0.25, 1.1, 0, 7.4, d / 2, '#c26b57').box(3.2, 0.16, 1.7, 0, 3.05, d / 2 + 1, '#c26b57');
  for (const x of [-1.4, 1.4]) k.box(0.22, 3.05, 0.22, x, 0, d / 2 + 1.6, CREAM);
  door(k, -0.62, 0, d / 2 + 0.45, '#4c7f8c', { w: 1.1, h: 2.4, step: false }); door(k, 0.62, 0, d / 2 + 0.45, '#4c7f8c', { w: 1.1, h: 2.4, step: false });
  k.box(3.6, 0.7, 0.08, 0, 3.6, d / 2 + 0.46, '#4c7f8c', { skip: 'k' }).text('SCHOOL', 0.42, 0, 3.74, d / 2 + 0.52, CREAM);
  k.cyl(0.82, 0.82, 0.08, 0, 5.9, d / 2 + 0.44, INK, { n: 12, rx: Math.PI / 2 }).cyl(0.72, 0.72, 0.1, 0, 5.9, d / 2 + 0.46, '#fffaf0', { n: 12, rx: Math.PI / 2 }).box(0.08, 0.5, 0.03, 0, 5.9, d / 2 + 0.58, INK).box(0.08, 0.34, 0.03, 0, 5.9, d / 2 + 0.58, INK, { rz: 1.2 });
  hip(k, w, d, 1.3, 6.65, '#8a5046');
  return k.box(0.9, 1.0, 0.9, 5.5, 7.4, 0, CREAM).box(1.2, 0.5, 1.2, 5.5, 8.4, 0, '#8a5046', { tx: 0.1, tz: 0.1 }).cyl(0.12, 0.26, 0.32, 5.5, 7.75, 0.5, GOLD, { n: 7 });
}
/** Open round pavilion for the hill. */
function bandstand() {
  const k = kit();
  k.cyl(2.0, 2.05, 0.28, 0, 0, 0, STONE, { n: 8 }).cyl(1.9, 1.9, 0.04, 0, 0.28, 0, WOOD, { n: 8, tex: 'planks' });
  for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * Math.PI * 2, [x, z] = [Math.sin(a) * 1.75, Math.cos(a) * 1.75]; k.box(0.12, 2.1, 0.12, x, 0.3, z, CREAM); if (i % 4 !== 1) k.at(Math.sin(a + Math.PI / 8) * 1.65, 0.3, Math.cos(a + Math.PI / 8) * 1.65, { ry: a + Math.PI / 8 }, () => k.box(1.3, 0.06, 0.06, 0, 0.62, 0, TOMATO).box(1.3, 0.05, 0.05, 0, 0.3, 0, CREAM)); }
  return k.cyl(0.25, 2.3, 1.0, 0, 2.4, 0, TOMATO, { n: 8 }).cyl(2.36, 2.36, 0.1, 0, 2.34, 0, CREAM, { n: 8 }).cyl(0.03, 0.28, 0.45, 0, 3.4, 0, CREAM, { n: 8 }).ball(0.13, 0, 3.95, 0, GOLD, { rings: 4, n: 6 });
}

function tree({ trunk = 1.6, crowns, leaf = LEAF, leaf2 = LEAF2 }) {
  const k = kit();
  k.lathe([[0.24, 0], [0.15, 0.4], [0.12, trunk + 0.5]], 0, 0, 0, '#8a6444', { n: 7 }).box(0.09, 0.8, 0.09, 0.12, trunk - 0.35, 0, '#8a6444', { rz: -0.7 }).box(0.08, 0.7, 0.08, -0.1, trunk - 0.25, 0.05, '#8a6444', { rz: 0.75 });
  crowns.forEach(([x, y, z, r], i) => k.ball(r, x, y, z, i % 2 ? leaf : leaf2, { rings: 5, n: 8, sy: 0.86, tex: 'grass' }));
  return k;
}
const pole = () => kit().cyl(0.09, 0.13, 7.2, 0, 0, 0, '#a39d92', { n: 7 }).box(1.7, 0.1, 0.1, 0, 6.6, 0, DARKSTONE).box(1.3, 0.1, 0.1, 0, 6.1, 0, DARKSTONE).cyl(0.18, 0.18, 0.6, 0.3, 5.3, 0, '#c9cdd3', { n: 8 }).box(0.32, 0.45, 0.2, 0, 1.5, 0.16, '#c9cdd3').box(0.05, 0.12, 0.05, -0.75, 6.7, 0, CREAM).box(0.05, 0.12, 0.05, 0.75, 6.7, 0, CREAM).box(0.28, 0.5, 0.02, 0, 2.1, 0.13, GOLD).box(0.9, 0.05, 0.05, 0.42, 4.9, 0, DARKSTONE).cyl(0.09, 0.2, 0.14, 0.86, 4.78, 0, '#fff2c0', { n: 8 });
/** 12 m of wires between two poles along X. */
const wires = () => { const k = kit(); for (const [z, y] of [[-0.75, 6.8], [0.75, 6.8], [-0.55, 6.2], [0.55, 6.2]]) for (let i = 0; i < 6; i++) { const [a, b] = [i / 6, (i + 1) / 6], s = (t) => y - 0.55 * 4 * t * (1 - t); k.box(12 / 6 / Math.cos(Math.atan2((s(b) - s(a)) * 1, 2)) , 0.022, 0.022, -6 + 12 * (a + b) / 2, (s(a) + s(b)) / 2, z, INK, { rz: Math.atan2(s(b) - s(a), 2) }); } return k; };

/** The size that opens a gate, on a post beside it. */
export const gateSign = (cm) => [`gate-sign-${cm}`, () => { const k = kit().cyl(0.05, 0.06, 1.5, 0, 0, 0, INK, { n: 6 }).cyl(0.52, 0.52, 0.08, 0, 1.85, -0.04, CREAM, { n: 16, rx: Math.PI / 2 }).cyl(0.45, 0.45, 0.1, 0, 1.85, -0.05, TOMATO, { n: 16, rx: Math.PI / 2 }); for (const ry of [0, Math.PI]) k.at(0, 0, 0, { ry }, () => k.text(String(cm), cm > 99 ? 0.24 : 0.32, 0, 1.79, 0.07, CREAM).text('CM', 0.13, 0, 1.55, 0.07, CREAM)); return k; }];

const SETS = [
  ['flats', flats],
  ['station', station],
  ['canopy', canopy],
  ['school', school],
  ['bandstand', bandstand],
  ['tree-round', () => tree({ crowns: [[0, 2.9, 0, 1.25], [0.7, 2.4, 0.3, 0.85], [-0.7, 2.5, -0.2, 0.9], [0.1, 3.6, -0.2, 0.8]] })],
  ['tree-tall', () => tree({ trunk: 2.2, crowns: [[0, 3.4, 0, 1.15], [0.2, 4.5, 0.1, 0.95], [-0.5, 2.9, 0.3, 0.75], [0, 5.3, 0, 0.6]] })],
  ['tree-pink', () => tree({ crowns: [[0, 2.8, 0, 1.2], [0.8, 2.5, -0.2, 0.8], [-0.75, 2.6, 0.2, 0.85], [0, 3.5, 0.2, 0.75]], leaf: '#f0bccb', leaf2: '#e9a3b7' })],
  ['hedge', () => kit().box(2, 0.95, 0.7, 0, 0.1, 0, LEAF2, { tex: 'grass', tx: 0.97, tz: 0.84 }).box(2.02, 0.14, 0.78, 0, 0, 0, '#7a6550')],
  ['block-wall', () => kit().box(2, 1.15, 0.2, 0, 0, 0, '#bdb6ab', { tex: 'blocks' }).box(2.02, 0.1, 0.3, 0, 1.15, 0, '#9d978d').box(0.32, 1.3, 0.32, -0.9, 0, 0, '#aaa399', { tex: 'blocks' })],
  ['plank-fence', () => { const k = kit(); for (let i = 0; i < 8; i++) k.prism([[-0.1, 0], [0.1, 0], [0.1, 0.82], [0, 0.94], [-0.1, 0.82]], 0.04, -0.875 + i * 0.25, 0.04, 0, i % 2 ? '#f4ecdb' : '#e8dec9'); return k.box(2, 0.08, 0.05, 0, 0.26, -0.04, CREAM).box(2, 0.08, 0.05, 0, 0.66, -0.04, CREAM); }],
  ['iron-fence', () => { const k = kit(); for (let i = 0; i < 9; i++) k.box(0.04, 1.3, 0.04, -0.89 + i * 0.222, 0.1, 0, '#4b6a5a'); return k.box(2, 0.06, 0.05, 0, 0.24, 0, '#4b6a5a').box(2, 0.06, 0.05, 0, 1.24, 0, '#4b6a5a').box(2, 0.14, 0.2, 0, 0, 0, STONE); }],
  ['gate-pillar', () => kit().box(0.6, 2.0, 0.6, 0, 0, 0, '#c9a58c', { tex: 'brick' }).box(0.76, 0.16, 0.76, 0, 2.0, 0, CREAM).ball(0.24, 0, 2.36, 0, CREAM, { rings: 5, n: 8 }).box(0.44, 0.3, 0.02, 0, 1.3, 0.31, '#4c7f8c')],
  ['park-arch', () => { const k = kit(); for (const x of [-2.6, 2.6]) k.box(0.5, 2.7, 0.5, x, 0, 0, '#c9a58c', { tex: 'brick' }).box(0.62, 0.12, 0.62, x, 2.7, 0, CREAM).ball(0.2, x, 2.98, 0, LEAF, { rings: 4, n: 7 }); for (let i = 0; i < 8; i++) { const a = Math.PI * (i + 0.5) / 8; k.box(1.15, 0.16, 0.14, -Math.cos(a) * 2.6, 2.75 + Math.sin(a) * 0.85, 0, TEAL, { rz: Math.atan2(Math.cos(a) * 0.85, Math.sin(a) * 2.6) }); } return k.box(3.2, 0.6, 0.12, 0, 2.85, 0, TEAL).text('DUCK POND PARK', 0.18, 0, 3.06, 0.07, CREAM).text('DUCK POND PARK', 0.18, 0, 3.06, -0.07, CREAM, { ry: Math.PI }); }],
  ...[48, 68, 81, 116, 150, 156].map(gateSign),
  ['market-arch', () => { const k = kit(); for (const z of [-2.9, 2.9]) k.cyl(0.16, 0.2, 4.6, 0, 0, z, '#b0584a', { n: 8 }).cyl(0.3, 0.34, 0.4, 0, 0, z, STONE, { n: 8 }).ball(0.24, 0, 4.7, z, GOLD, { rings: 4, n: 8 }); k.box(0.16, 0.9, 6.2, 0, 3.7, 0, '#b0584a').box(0.2, 0.1, 6.4, 0, 4.6, 0, GOLD).box(0.2, 0.1, 6.4, 0, 3.65, 0, GOLD).text('MARKET ROW', 0.44, 0.09, 3.93, 0, CREAM, { ry: Math.PI / 2 }).text('MARKET ROW', 0.44, -0.09, 3.93, 0, CREAM, { ry: -Math.PI / 2 }); for (let i = 0; i < 7; i++) k.lathe([[0.1, 0], [0.17, 0.12], [0.17, 0.26], [0.1, 0.38]], 0, 3.2, -2.4 + i * 0.8, i % 2 ? '#fff2c0' : TOMATO, { n: 7 }); return k; }],
  ['pole', pole],
  ['wires', wires],
  ['steps', () => { const k = kit(); for (let i = 0; i < 6; i++) k.box(3, (i + 1) / 6, 0.44, 0, 0, 1.1 - i * 0.44, i % 2 ? '#c4bdb0' : '#b5aea2'); return k.box(0.2, 1.25, 2.7, -1.6, 0, 0, '#a59e92').box(0.2, 1.25, 2.7, 1.6, 0, 0, '#a59e92'); }],
  ['track', () => { const k = kit(); for (let i = 0; i < 8; i++) k.box(0.26, 0.07, 2.1, -1.75 + i * 0.5, 0.02, 0, '#7c6450'); for (const z of [-0.65, 0.65]) k.box(4, 0.1, 0.09, 0, 0.09, z, '#9aa3b2'); return k; }],
  ['signal', () => kit().cyl(0.07, 0.1, 3.2, 0, 0, 0, INK, { n: 6 }).box(0.4, 0.95, 0.22, 0, 2.5, 0.05, INK).ball(0.11, 0, 3.2, 0.17, TOMATO, { rings: 4, n: 7 }).ball(0.11, 0, 2.95, 0.17, GOLD, { rings: 4, n: 7 }).ball(0.11, 0, 2.7, 0.17, LEAF, { rings: 4, n: 7 }).box(0.4, 0.5, 0.35, 0, 0, 0, STONE)],
  ['container', () => { const k = kit().box(4, 1.9, 1.8, 0, 0.1, 0, '#4f86a6'); for (let i = 0; i < 10; i++) for (const s of [-1, 1]) k.box(0.16, 1.7, 0.05, -1.8 + i * 0.4, 0.2, s * 0.91, '#437592'); return k.box(4.05, 0.12, 1.86, 0, 0, 0, INK).box(4.05, 0.1, 1.86, 0, 1.98, 0, '#437592').text('SEW + CO', 0.5, 0, 0.85, 0.945, CREAM).text('SEW + CO', 0.5, 0, 0.85, -0.945, CREAM, { ry: Math.PI }); }],
  ['shed', () => { const k = kit().box(6, 3.2, 3.4, 0, 0, 0, '#b8a58c', { tex: 'planks', skip: 'b' }); roof(k, 6, 3.4, 1.1, 3.2, '#7f5b52', { gable: '#b8a58c' }); for (const x of [-1.6, 1.6]) { k.box(2.2, 2.5, 0.06, x, 0, 1.72, '#d9d4c8', { skip: 'k' }); for (let i = 0; i < 9; i++) k.box(2.2, 0.03, 0.03, x, 0.25 + i * 0.26, 1.76, DARKSTONE, { skip: 'k' }); } return k.box(3, 0.5, 0.06, 0, 2.62, 1.76, TOMATO).text('GOODS', 0.32, 0, 2.71, 1.8, CREAM); }],
  ['crane', () => { const k = kit().box(1.6, 0.4, 1.6, 0, 0, 0, STONE); for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) k.box(0.12, 6, 0.12, x, 0.4, z, GOLD); for (let i = 0; i < 5; i++) for (const s of [-1, 1]) k.box(0.07, 1.4, 0.07, 0, 0.5 + i * 1.15, s * 0.4, GOLD, { rz: i % 2 ? 0.6 : -0.6 }); return k.box(1.1, 1, 1.1, 0, 6.3, 0, '#d8604a').box(0.9, 0.5, 0.05, 0, 6.55, 0.56, GLASS).box(5.5, 0.22, 0.22, 2.2, 7.2, 0, GOLD).box(1.2, 0.7, 0.7, -1.3, 6.8, 0, STONE).box(0.04, 2.2, 0.04, 4.4, 5, 0, INK).box(0.3, 0.3, 0.3, 4.4, 4.8, 0, INK); }],
  ['bike-shed', () => { const k = kit(); for (const x of [-2, 0, 2]) k.box(0.09, 1.9, 0.09, x, 0, -0.7, RAIL).box(0.09, 0.09, 1.8, x, 1.95, 0, RAIL, { rx: -0.16 }); k.box(4.5, 0.06, 2.1, 0, 2.03, 0, '#7fb0b8', { rx: -0.16 }); for (let i = 0; i < 7; i++) k.box(0.05, 0.5, 0.05, -1.8 + i * 0.6, 0, 0, RAIL); return k.box(4, 0.05, 0.05, 0, 0.48, 0, RAIL); }],
  ['laundry', () => { const k = kit(); for (const x of [-1.8, 1.8]) k.box(0.08, 2, 0.08, x, 0, 0, RAIL).box(0.08, 0.08, 1, x, 1.95, 0, RAIL); for (const z of [-0.4, 0.4]) k.box(3.6, 0.02, 0.02, 0, 1.98, z, INK); const cloth = [[-1.3, TOMATO, 0.7], [-0.5, CREAM, 0.95], [0.35, '#7f9fd1', 0.75], [1.2, GOLD, 0.6]]; cloth.forEach(([x, c, h], i) => k.box(0.62, h, 0.03, x, 1.98 - h, i % 2 ? 0.4 : -0.4, c, { tx: 0.92 })); return k; }],
  ['stall-roof', () => { const k = kit(); for (const [x, z] of [[-1.1, -0.6], [1.1, -0.6], [-1.1, 0.6], [1.1, 0.6]]) k.box(0.07, 2.2, 0.07, x, 0, z, CREAM); for (let i = 0; i < 8; i++) for (const s of [-1, 1]) k.box(0.31, 0.05, 0.95, -1.085 + i * 0.31, 2.28, s * 0.42, i % 2 ? CREAM : TOMATO, { rx: s * 0.42 }); return k.box(2.3, 0.75, 1.0, 0, 0, 0, WOOD, { tex: 'planks' }).box(2.4, 0.06, 1.12, 0, 0.75, 0, '#c99a68'); }],
  ['hill-far', () => kit().lathe([[14, -1], [12, 2.2], [8.5, 4.6], [4, 6.2], [0, 6.8]], 0, 0, 0, '#8db56e', { n: 14, tex: 'grass' })],
  ['far-house', () => { const k = kit().box(5, 4, 4, 0, 0, 0, '#e4d8c2', { skip: 'b' }); roof(k, 5, 4, 1.8, 4, '#a8705c', { gable: '#e4d8c2' }); for (const x of [-1.3, 1.3]) for (const y of [0.9, 2.6]) k.box(0.8, 0.9, 0.05, x, y, 2, GLASS, { skip: 'k' }); return k; }],
  ['far-tower', () => { const k = kit().box(6, 15, 6, 0, 0, 0, '#d9c8b6', { skip: 'b' }).box(6.3, 0.5, 6.3, 0, 15, 0, '#a89f96').box(1.6, 1.3, 1.6, 1.2, 15.5, -1, '#cfd6d8').box(6.1, 2.2, 6.1, 0, 0, 0, '#b98f7c', { tex: 'brick', skip: 'b' }); for (let y = 0; y < 5; y++) for (const ry of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) k.at(0, 3 + y * 2.4, 0, { ry }, () => { for (let i = 0; i < 4; i++) k.box(0.9, 1.15, 0.05, -2.1 + i * 1.4, 0, 3, GLASS, { skip: 'kb' }).box(1.1, 0.1, 0.12, -2.1 + i * 1.4, -0.1, 3.02, CREAM, { skip: 'k' }); k.box(6.12, 0.12, 0.1, 0, 1.75, 3, '#c0ad9a', { skip: 'k' }); }); return k; }],
];

const bogie = (k, x) => { for (const z of [-0.62, 0.62]) for (const dx of [-0.45, 0.45]) k.cyl(0.24, 0.24, 0.12, x + dx, 0.24, z - 0.06, INK, { n: 10, rx: Math.PI / 2 }).cyl(0.1, 0.1, 0.16, x + dx, 0.24, z - 0.08, GOLD, { n: 6, rx: Math.PI / 2 }); return k.box(1.3, 0.16, 1.1, x, 0.26, 0, INK); };
/** The shuttle train drives along X. */
const TRAIN = [
  ['train-loco', () => { const k = kit(); bogie(k, -0.95); bogie(k, 0.95); k.box(3.4, 0.24, 1.7, 0, 0.44, 0, '#8f3f35').box(1.5, 1.5, 1.56, -0.8, 0.68, 0, TOMATO).box(1.75, 0.14, 1.8, -0.8, 2.18, 0, '#54667d'); k.cyl(0.58, 0.58, 1.9, 1.55, 1.25, 0, TEAL, { n: 10, rz: Math.PI / 2 }).cyl(0.6, 0.6, 0.12, 0.6, 1.25, 0, GOLD, { n: 10, rz: Math.PI / 2 }).cyl(0.6, 0.6, 0.12, 1.5, 1.25, 0, GOLD, { n: 10, rz: Math.PI / 2 }); k.lathe([[0.13, 0], [0.13, 0.5], [0.25, 0.7], [0.22, 0.75]], 1.15, 1.75, 0, INK, { n: 8 }).ball(0.2, 0.45, 1.85, 0, GOLD, { rings: 4, n: 8 }); for (const s of [-1, 1]) k.at(-0.8, 1.25, 0, { ry: s > 0 ? 0 : Math.PI }, () => k.box(0.95, 0.62, 0.03, 0, 0, 0.79, GLASS).box(0.05, 0.62, 0.05, 0, 0, 0.79, CREAM)); return k.ball(0.15, 1.72, 1.3, 0, '#fff2c0', { rings: 4, n: 7 }).box(0.2, 0.25, 1.5, 1.78, 0.3, 0, INK, { tx: 0.4 }); }],
  ['train-flat', () => { const k = kit(); bogie(k, -1.05); bogie(k, 1.05); return k.box(3.8, 0.2, 1.9, 0, 0.5, 0, '#6e5a49').box(3.8, 0.12, 1.9, 0, 0.7, 0, '#b98d5f', { tex: 'planks' }).box(3.84, 0.08, 0.08, 0, 0.76, 0.95, GOLD).box(3.84, 0.08, 0.08, 0, 0.76, -0.95, GOLD).box(0.3, 0.1, 0.1, 2.05, 0.4, 0, INK).box(0.3, 0.1, 0.1, -2.05, 0.4, 0, INK); }],
];

export const SCENERY = [...HOUSES, ...SHOPS, ...SETS, ...TRAIN];
