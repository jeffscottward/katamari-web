/** Scenery of Picnic Park: the fair, the farm, the lake and the gardens. The origin is the middle of the ground plan. */
import { kit } from '../lib/model-kit.mjs';
import { door, gateSign, roof, windowPane } from './scenery.mjs';

const INK = '#3a3a48', CREAM = '#f3ead6', STONE = '#c9c2b4', DARKSTONE = '#a39c90', GLASS = '#8fb4c4', GLASSLIGHT = '#c5dde4', WOOD = '#b08254', DARKWOOD = '#7f5a3c', RAIL = '#8f98a8', LEAF = '#7fae5c', LEAF2 = '#6a9a4e', TOMATO = '#d8604a', GOLD = '#e8b04a', TEAL = '#4c9c94', PINK = '#e8a5b4', PLUM = '#86658f', BLUE = '#6f93c4';
const HALF = Math.PI / 2, TAU = Math.PI * 2;
const around = (n, fn, start = 0) => { for (let i = 0; i < n; i++) fn(start + (i / n) * TAU, i); };
/** Straight bar between two points in the X-Y plane. */
const strut = (k, x0, y0, x1, y1, z, w, color) => k.box(w, Math.hypot(x1 - x0, y1 - y0), w, x0, y0, z, color, { rz: -Math.atan2(x1 - x0, y1 - y0) });

function barn() {
  const k = kit(), [w, d] = [8, 6.4], red = '#b9523f';
  k.box(w, 3.6, d, 0, 0, 0, red, { skip: 'b', tex: 'planks' }).box(w + 0.08, 0.5, d + 0.08, 0, 0, 0, STONE, { tex: 'blocks' });
  // A roof with a knee, with its ridge along Z
  for (const f of [1, -1]) k.prism([[-w / 2, 0], [w / 2, 0], [w * 0.36, 1.7], [0, 2.7], [-w * 0.36, 1.7]], 0.1, 0, 3.6, f * (d / 2 - 0.05), red, { tex: 'planks' });
  for (const s of [-1, 1]) {
    k.box(0.14, 2.0, d + 0.9, s * w * 0.44, 3.5, 0, '#6f6a72', { rz: s * 0.56, tex: 'planks' }).box(0.14, 3.12, d + 0.9, s * w * 0.19, 5.18, 0, '#6f6a72', { rz: s * 1.23, tex: 'planks' });
    k.at(0, 0, 0, { ry: s > 0 ? 0 : Math.PI }, () => {
      k.box(3.3, 2.9, 0.1, 0, 0, d / 2, CREAM, { skip: 'k' });
      for (const x of [-0.78, 0.78]) { k.box(1.44, 2.66, 0.06, x, 0.06, d / 2 + 0.06, '#a8452f', { skip: 'k', tex: 'planks' }); k.box(0.12, 2.95, 0.05, x, 0.02, d / 2 + 0.11, CREAM, { rz: Math.sign(x) * 0.46 }); }
      k.box(1.3, 1.2, 0.1, 0, 4.0, d / 2, CREAM, { skip: 'k' }).box(1.06, 0.96, 0.06, 0, 4.12, d / 2 + 0.05, INK, { skip: 'k' }).box(0.12, 0.12, 1.1, 0, 5.5, d / 2 + 0.4, DARKWOOD);
      k.ball(0.32, 0, 4.24, d / 2 + 0.08, GOLD, { rings: 4, n: 7, sy: 0.6 });
    });
    for (const z of [-1.7, 1.7]) windowPane(k, 0.9, 0.8, (s * w) / 2, 1.5, z, { ry: s * HALF });
  }
  return k.box(0.9, 0.7, 0.9, 0, 6.2, 0, CREAM).box(1.2, 0.5, 1.2, 0, 6.9, 0, '#6f6a72', { tx: 0.1, tz: 0.1 }).box(0.04, 0.6, 0.04, 0, 7.4, 0, INK).box(0.02, 0.2, 0.6, 0, 7.85, 0, GOLD);
}
function windmill() {
  const k = kit().lathe([[2.0, 0], [1.9, 0.5], [1.25, 6]], 0, 0, 0, '#efe6d2', { n: 10 }).cyl(2.06, 2.1, 0.5, 0, 0, 0, STONE, { n: 10, tex: 'blocks' }).cyl(1.45, 1.4, 0.18, 0, 5.95, 0, DARKWOOD, { n: 10 }).lathe([[1.35, 0], [1.1, 0.8], [0.2, 1.5]], 0, 6.1, 0, '#a5614c', { n: 10 });
  door(k, 0, 0, 1.92, TEAL, { w: 1 });
  for (const [y, z] of [[2.9, 1.62], [4.5, 1.42]]) windowPane(k, 0.6, 0.7, 0, y, z);
  k.cyl(0.14, 0.14, 0.8, 0, 6.4, 1.1, DARKWOOD, { n: 7, rx: HALF });
  k.at(0, 6.4, 1.95, { rz: 0.35 }, () => around(4, (a) => k.at(0, 0, 0, { rz: a }, () => { k.box(0.12, 3.9, 0.1, 0, 0, 0, DARKWOOD).box(0.72, 2.9, 0.03, 0.44, 0.85, 0, '#f6efdf'); for (let i = 0; i < 6; i++) k.box(0.78, 0.05, 0.06, 0.42, 0.9 + i * 0.55, 0, DARKWOOD); })));
  return k.ball(0.24, 0, 6.4, 2.05, GOLD, { rings: 4, n: 7 });
}
function greenhouse() {
  const k = kit(), [w, d, h] = [5.4, 3, 2.1];
  k.box(w, 0.5, d, 0, 0, 0, '#c4886c', { tex: 'brick' }).box(w - 0.1, h - 0.5, d - 0.1, 0, 0.5, 0, GLASSLIGHT, { skip: 'bt' });
  k.prism([[-d / 2, 0], [d / 2, 0], [0, 1.0]], w - 0.1, 0, h, 0, GLASSLIGHT, { ry: HALF });
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 6; i++) k.box(0.07, h - 0.4, 0.07, -w / 2 + (w * i) / 6, 0.45, (s * d) / 2, CREAM).box(0.07, 0.07, 1.84, -w / 2 + (w * i) / 6, h + 0.47, s * 0.75, CREAM, { rx: s * 0.588 });
    k.box(w + 0.1, 0.08, 0.1, 0, h - 0.04, (s * d) / 2, CREAM).box(w, 0.06, 0.08, 0, 1.25, (s * d) / 2, CREAM);
    for (const z of [-0.75, 0.75]) k.box(0.07, h - 0.4, 0.07, (s * w) / 2, 0.45, z, CREAM);
  }
  door(k, w / 2 + 0.02, 0, 0, LEAF2, { w: 0.9, h: 1.95, ry: HALF });
  // Plants behind the glass
  for (let i = 0; i < 6; i++) k.ball(0.3, -2.1 + i * 0.84, 0.95, d / 2 - 0.12, i % 2 ? LEAF : LEAF2, { rings: 4, n: 6, sz: 0.45 }).ball(0.1, -2.1 + i * 0.84, 1.1, d / 2 + 0.03, [TOMATO, GOLD, PINK][i % 3], { rings: 3, n: 5 });
  return k.box(w + 0.1, 0.1, 0.12, 0, h + 0.96, 0, CREAM);
}
function gardenShed() {
  const k = kit().box(2.8, 2.1, 2.2, 0, 0, 0, '#9fb08a', { tex: 'planks', skip: 'b' });
  roof(k, 2.8, 2.2, 0.8, 2.1, '#7f6a5a', { over: 0.2, gable: '#9fb08a', tex: 'planks' });
  door(k, -0.5, 0, 1.1, WOOD, { w: 0.85, h: 1.85 });
  windowPane(k, 0.7, 0.6, 0.72, 1.05, 1.1, { box: true });
  for (const [x, c] of [[1.05, TOMATO], [1.22, GOLD]]) k.box(0.05, 1.7, 0.05, x, 0, 1.28, c, { rx: -0.1 });
  return k;
}
/** Round roof and floor. The horses are items that go around in between. */
function carousel() {
  const k = kit().cyl(3.5, 3.55, 0.1, 0, 0, 0, '#cfae86', { n: 16, tex: 'planks' }).cyl(3.6, 3.6, 0.06, 0, 0, 0, GOLD, { n: 16 });
  k.cyl(0.8, 0.8, 3.2, 0, 0.1, 0, CREAM, { n: 12 });
  around(12, (a, i) => k.box(0.3, 1.2, 0.05, Math.sin(a) * 0.78, 1.0, Math.cos(a) * 0.78, i % 2 ? GLASSLIGHT : [TOMATO, TEAL, GOLD][(i / 2) % 3], { ry: a }));
  k.cyl(0.95, 0.95, 0.14, 0, 0.3, 0, GOLD, { n: 12 }).cyl(0.95, 0.95, 0.14, 0, 2.5, 0, GOLD, { n: 12 });
  // Cone in stripes: one narrow roof plate for each segment
  around(16, (a, i) => k.at(0, 3.15, 0, { ry: a }, () => k.at(0, 0, 3.75, { rx: -1.14 }, () => k.prism([[-0.75, 0], [0.75, 0], [0.03, 4.1], [-0.03, 4.1]], 0.05, 0, 0, 0, i % 2 ? CREAM : TOMATO))));
  around(16, (a, i) => k.at(0, 0, 0, { ry: a }, () => k.box(1.5, 0.42, 0.06, 0, 2.78, 3.7, i % 2 ? GOLD : TEAL).ball(0.09, 0, 3.0, 3.76, '#fff2c0', { rings: 3, n: 5 })));
  return k.ball(0.22, 0, 5.0, 0, GOLD, { rings: 4, n: 7 }).box(0.04, 0.7, 0.04, 0, 5.1, 0, INK).prism([[0, 0], [0.7, 0.16], [0, 0.34]], 0.03, 0, 5.45, 0, TOMATO);
}
function ferrisWheel() {
  const k = kit(), r = 4.2, y = 5.4;
  for (const z of [-0.8, 0.8]) {
    for (const s of [-1, 1]) strut(k, s * 2.4, 0, 0, y, z * 1.3, 0.2, BLUE);
    k.box(5.4, 0.2, 0.3, 0, 0, z * 1.3, STONE);
    around(16, (a) => k.box(1.68, 0.1, 0.1, Math.sin(a) * r, y + Math.cos(a) * r - 0.05, z * 0.7, TOMATO, { rz: -a }));
    around(8, (a) => strut(k, 0, y, Math.sin(a) * r, y + Math.cos(a) * r, z * 0.7, 0.07, CREAM));
  }
  k.cyl(0.34, 0.34, 2.5, 0, y, -1.25, GOLD, { n: 10, rx: HALF });
  around(8, (a, i) => { const [x, yy] = [Math.sin(a) * r, y + Math.cos(a) * r]; k.box(0.06, 0.4, 0.06, x, yy - 0.4, 0, INK).box(1.0, 0.5, 0.86, x, yy - 1.3, 0, [GOLD, TEAL, PINK, PLUM][i % 4], { tx: 1.1, tz: 1.1 }).box(1.2, 0.09, 1.0, x, yy - 0.42, 0, [TOMATO, CREAM][i % 2]).box(0.05, 0.5, 0.05, x - 0.44, yy - 0.86, 0, INK).box(0.05, 0.5, 0.05, x + 0.44, yy - 0.86, 0, INK).box(1.16, 0.06, 1.0, x, yy - 0.84, 0, CREAM); });
  return k.box(3.2, 0.16, 2.6, 0, 0, 0, '#cfae86', { tex: 'planks' });
}
/** Tower with a slide that winds around it. */
function helterSkelter() {
  const k = kit();
  for (let i = 0; i < 6; i++) k.cyl(1.24 - i * 0.12, 1.36 - i * 0.12, 1.05, 0, i * 1.05, 0, i % 2 ? CREAM : TOMATO, { n: 10 });
  k.cyl(0.95, 0.95, 0.14, 0, 6.3, 0, GOLD, { n: 10 }).lathe([[1.0, 0], [0.5, 0.9], [0.05, 1.7]], 0, 7.4, 0, TEAL, { n: 10 }).ball(0.16, 0, 9.2, 0, GOLD, { rings: 4, n: 6 });
  around(6, (a) => k.box(0.07, 1.0, 0.07, Math.sin(a) * 0.72, 6.42, Math.cos(a) * 0.72, CREAM));
  for (let i = 0; i < 34; i++) { const t = i / 34, a = t * TAU * 2.4, r = 1.5 + (1 - t) * 0.28; k.at(Math.sin(a) * r, 0.35 + t * 5.7, Math.cos(a) * r, { ry: a, rz: 0.16 }, () => k.box(0.86, 0.07, 0.7, 0, 0, 0.12, GOLD).box(0.86, 0.26, 0.06, 0, 0, 0.47, BLUE)); }
  return door(k, 0, 0, 1.26, INK, { w: 0.8, h: 1.7 });
}
function tent(stripe, sign) {
  const k = kit(), n = 12, r = 2.6;
  around(n, (a, i) => { const c = i % 2 ? CREAM : stripe; k.at(0, 0, 0, { ry: a }, () => { k.box(1.4, 2.0, 0.06, 0, 0, r * 0.965, c); k.at(0, 2.0, r * 1.06, { rx: -0.92 }, () => k.prism([[-0.76, 0], [0.76, 0], [0.03, 3.38], [-0.03, 3.38]], 0.05, 0, 0, 0, c)); k.prism([[-0.7, 0.34], [0, 0], [0.7, 0.34]], 0.04, 0, 1.68, r * 1.05, i % 2 ? stripe : CREAM); }); });
  k.box(1.5, 1.7, 0.1, 0, 0, r * 0.97, INK).box(0.4, 1.8, 0.16, -0.72, 0, r * 0.99, stripe, { rz: -0.1 }).box(0.4, 1.8, 0.16, 0.72, 0, r * 0.99, stripe, { rz: 0.1 });
  if (sign) k.box(2.0, 0.5, 0.08, 0, 2.12, r * 1.12, GOLD).text(sign, 0.3, 0, 2.21, r * 1.12 + 0.05, INK);
  return k.cyl(0.05, 0.05, 1.0, 0, 3.9, 0, INK, { n: 5 }).prism([[0, 0], [0.8, 0.18], [0, 0.38]], 0.03, 0, 4.5, 0, stripe).ball(0.1, 0, 4.92, 0, GOLD, { rings: 3, n: 6 });
}
/** Stall with an open front, a striped roof and prizes on the back wall. */
function fairStall(sign, stripe, wall) {
  const k = kit().box(3.2, 0.95, 1.6, 0, 0, 0, wall, { tex: 'planks', skip: 'b' }).box(3.3, 0.08, 1.7, 0, 0.95, 0, CREAM).box(3.2, 1.7, 0.1, 0, 0.95, -0.75, wall, { tex: 'planks' }).box(2.2, 0.5, 0.05, 0, 1.6, -0.82, GOLD).text(sign, 0.28, 0, 1.71, -0.85, INK, { ry: Math.PI });
  for (const x of [-1.52, 1.52]) k.box(0.1, 1.75, 0.1, x, 0.95, 0.74, CREAM).box(0.08, 1.7, 1.5, x * 1.01, 0.95, 0, wall);
  for (let i = 0; i < 9; i++) k.box(0.4, 0.07, 2.2, -1.6 + i * 0.4, 2.72, 0.16, i % 2 ? CREAM : stripe, { rx: 0.17 }).prism([[-0.2, 0.2], [0, 0], [0.2, 0.2]], 0.04, -1.6 + i * 0.4, 2.36, 1.25, i % 2 ? CREAM : stripe);
  k.box(2.4, 0.52, 0.1, 0, 3.05, 0.5, GOLD).text(sign, 0.32, 0, 3.15, 0.56, INK);
  for (let i = 0; i < 5; i++) k.ball(0.2, -1.1 + i * 0.55, 1.62, -0.56, [PINK, GOLD, TEAL, TOMATO, PLUM][i], { rings: 4, n: 7 }).ball(0.13, -1.1 + i * 0.55, 1.94, -0.54, [PINK, GOLD, TEAL, TOMATO, PLUM][i], { rings: 4, n: 6 });
  return k;
}
/** Two posts and an arch over a way that runs along Z. */
function signArch(sign, color, half = 2.4, letters = 0.42, lift = 0) {
  const k = kit();
  // Large balls bring a high camera, so arches further on in the stage are higher.
  if (lift) for (const x of [-half, half]) k.cyl(0.2, 0.24, lift, x, 0, 0, STONE, { n: 8 });
  return k.at(0, lift, 0, {}, () => {
  for (const x of [-half, half]) { for (let i = 0; i < 5; i++) k.cyl(0.17, 0.17, 0.56, x, i * 0.56, 0, i % 2 ? CREAM : color, { n: 8 }); k.ball(0.26, x, 3.0, 0, GOLD, { rings: 5, n: 8 }).cyl(0.3, 0.32, 0.2, x, 0, 0, STONE, { n: 8 }); }
  k.box(half * 2 + 0.2, 0.84, 0.12, 0, 2.5, 0, color).box(half * 2 + 0.3, 0.08, 0.18, 0, 3.32, 0, GOLD).box(half * 2 + 0.3, 0.08, 0.18, 0, 2.46, 0, GOLD);
  for (let i = 0; i < 5; i++) k.ball(0.09, -half * 0.8 + i * half * 0.4, 3.46, 0, i % 2 ? CREAM : TOMATO, { rings: 3, n: 5 });
  k.text(sign, letters, 0, 2.92 - letters / 2, 0.07, CREAM).text(sign, letters, 0, 2.92 - letters / 2, -0.07, CREAM, { ry: Math.PI });
  });
}
/** 6 m of flags between two poles along X. */
function bunting() {
  const k = kit();
  for (const x of [-3, 3]) k.cyl(0.05, 0.07, 3.1, x, 0, 0, CREAM, { n: 6 }).ball(0.1, x, 3.14, 0, GOLD, { rings: 3, n: 6 });
  const sag = (t) => 2.95 - 0.6 * 4 * t * (1 - t);
  for (let i = 0; i < 12; i++) { const [a, b] = [i / 12, (i + 1) / 12], [xa, xb] = [-3 + a * 6, -3 + b * 6]; strut(k, xa, sag(a), xb, sag(b), 0, 0.03, INK); k.prism([[-0.17, 0.34], [0, 0], [0.17, 0.34]], 0.02, (xa + xb) / 2, (sag(a) + sag(b)) / 2 - 0.36, 0, [TOMATO, GOLD, TEAL, PINK][i % 4]); }
  return k;
}
function fountain() {
  const k = kit().lathe([[2.0, 0], [2.1, 0.12], [2.05, 0.5], [2.2, 0.56]], 0, 0, 0, STONE, { n: 14, tex: 'blocks' }).cyl(1.86, 1.86, 0.03, 0, 0.56, 0, '#6cc3e4', { n: 14 });
  k.lathe([[0.4, 0.5], [0.22, 0.9], [0.24, 1.4], [1.05, 1.72], [1.1, 1.8]], 0, 0, 0, STONE, { n: 10 }).cyl(0.96, 0.96, 0.03, 0, 1.79, 0, '#6cc3e4', { n: 10 }).lathe([[0.2, 1.8], [0.13, 2.2], [0.5, 2.44], [0.52, 2.5]], 0, 0, 0, STONE, { n: 9 });
  around(8, (a) => { k.box(0.05, 1.3, 0.05, Math.sin(a) * 1.16, 0.56, Math.cos(a) * 1.16, '#cdeaf5', { ry: a, rx: 0.1 }).box(0.04, 0.8, 0.04, Math.sin(a) * 0.55, 1.75, Math.cos(a) * 0.55, '#cdeaf5', { ry: a, rx: 0.12 }); });
  return k.cyl(0.02, 0.09, 0.7, 0, 2.46, 0, '#cdeaf5', { n: 6 }).ball(0.12, 0, 3.16, 0, '#e6f6fb', { rings: 3, n: 6 });
}
function willow() {
  const k = kit().lathe([[0.34, 0], [0.2, 0.5], [0.17, 2.3]], 0, 0, 0, '#8a6b4a', { n: 7, rz: 0.06 }).ball(1.2, -0.1, 2.9, 0, LEAF2, { rings: 5, n: 9, sy: 0.7, tex: 'grass' });
  around(13, (a, i) => k.box(0.42, 1.5 + (i % 3) * 0.32, 0.12, Math.sin(a) * 1.22 - 0.1, 1.42 - (i % 3) * 0.26, Math.cos(a) * 1.22, i % 2 ? LEAF : '#8fbf66', { ry: a, rx: -0.1, tx: 1.3, tex: 'grass' }));
  return k;
}
function boathouse() {
  const k = kit().box(4.6, 2.5, 3.4, 0, 0, 0, '#dfe6e2', { tex: 'planks', skip: 'b' }).box(4.66, 0.4, 3.46, 0, 0, 0, STONE, { tex: 'blocks' });
  roof(k, 4.6, 3.4, 1.4, 2.5, '#4f7f94', { gable: '#dfe6e2', over: 0.4, tex: 'planks' });
  k.box(2.0, 2.1, 0.1, -0.9, 0, 1.7, CREAM, { skip: 'k' }).box(1.76, 1.96, 0.05, -0.9, 0, 1.74, INK, { skip: 'k' }).box(2.6, 0.56, 0.08, 0, 2.62, 2.06, TOMATO).text('BOATS', 0.34, 0, 2.73, 2.11, CREAM);
  windowPane(k, 0.9, 0.8, 1.35, 1.1, 1.7, { box: true });
  for (const [x, c] of [[1.9, TOMATO], [2.1, CREAM]]) k.box(0.06, 2.1, 0.06, x, 0, 1.9, WOOD, { rx: -0.1 }).box(0.18, 0.4, 0.05, x, 1.7, 1.72, c, { rx: -0.1 });
  return windowPane(k, 0.9, 0.8, 2.3, 1.1, 0, { ry: HALF });
}
/** Plank deck of 2 x 6 m along Z, with posts and a rope rail. Its top is at 0.15 m. */
function bridge() {
  const k = kit();
  for (let i = 0; i < 20; i++) k.box(2, 0.07, 0.27, 0, 0.08, -2.85 + i * 0.3, i % 3 ? '#bf9364' : '#b08254');
  for (const x of [-1.02, 1.02]) { k.box(0.1, 0.14, 6, x, -0.02, 0, DARKWOOD); for (let i = 0; i < 5; i++) k.box(0.13, 1.5, 0.13, x, -0.7, -2.8 + i * 1.4, DARKWOOD).box(0.17, 0.06, 0.17, x, 0.8, -2.8 + i * 1.4, CREAM); for (let i = 0; i < 4; i++) k.box(0.05, 0.05, 1.44, x, 0.62, -2.1 + i * 1.4, CREAM); }
  return k;
}
/** Track of 4 m along X. */
const miniTrack = () => { const k = kit(); for (let i = 0; i < 8; i++) k.box(0.2, 0.05, 1.3, -1.75 + i * 0.5, 0.01, 0, '#7c6450'); for (const z of [-0.4, 0.4]) k.box(4, 0.07, 0.07, 0, 0.05, z, '#9aa3b2'); return k; };
const axle = (k, x) => { for (const z of [-0.4, 0.4]) k.cyl(0.19, 0.19, 0.1, x, 0.24, z - 0.05, INK, { n: 9, rx: HALF }).cyl(0.08, 0.08, 0.13, x, 0.24, z - 0.065, GOLD, { n: 6, rx: HALF }); return k; };
const parkLoco = () => { const k = kit(); for (const x of [-0.8, -0.1, 0.7]) axle(k, x); k.box(2.3, 0.2, 1.05, 0, 0.34, 0, '#8f3f35').cyl(0.4, 0.4, 1.3, 1.05, 0.94, 0, LEAF2, { n: 10, rz: HALF }).cyl(0.42, 0.42, 0.08, 0.35, 0.94, 0, GOLD, { n: 10, rz: HALF }).cyl(0.42, 0.42, 0.08, 1.02, 0.94, 0, GOLD, { n: 10, rz: HALF }).box(0.9, 0.95, 1.05, -0.66, 0.54, 0, LEAF2).box(1.08, 0.1, 1.24, -0.66, 1.62, 0, TOMATO); for (const [x, z] of [[-1.05, -0.45], [-0.27, -0.45], [-1.05, 0.45], [-0.27, 0.45]]) k.box(0.07, 0.24, 0.07, x, 1.42, z, CREAM); return k.lathe([[0.1, 0], [0.1, 0.36], [0.19, 0.5], [0.16, 0.54]], 0.8, 1.28, 0, INK, { n: 8 }).ball(0.14, 0.3, 1.34, 0, GOLD, { rings: 4, n: 7 }).ball(0.11, 1.12, 0.98, 0, '#fff2c0', { rings: 4, n: 6 }).box(0.16, 0.2, 1.0, 1.2, 0.24, 0, TOMATO, { tx: 0.3 }); };
const parkWagon = () => { const k = kit(); axle(k, -0.75); axle(k, 0.75); return k.box(2.4, 0.14, 1.3, 0, 0.36, 0, '#8f3f35').box(2.4, 0.05, 1.3, 0, 0.5, 0, '#c99a68', { tex: 'planks' }).box(2.42, 0.05, 0.06, 0, 0.52, 0.64, GOLD).box(2.42, 0.05, 0.06, 0, 0.52, -0.64, GOLD).box(0.24, 0.07, 0.08, 1.3, 0.34, 0, INK); };
function halt() {
  const k = kit();
  for (const x of [-1.7, 1.7]) k.box(0.13, 2.3, 0.13, x, 0, 0.6, CREAM).box(0.13, 2.6, 0.13, x, 0, -0.7, CREAM);
  k.box(3.6, 1.5, 0.08, 0, 0.6, -0.7, TEAL, { tex: 'planks' }).box(4.2, 0.1, 2.2, 0, 2.46, 0, TOMATO, { rx: 0.12, tex: 'planks' }).box(2.6, 0.44, 0.08, 0, 2.02, 0.68, CREAM).text('PUFF HALT', 0.24, 0, 2.12, 0.73, INK);
  return k.box(3, 0.07, 0.42, 0, 0.46, -0.44, WOOD).box(0.08, 0.46, 0.36, -1.2, 0, -0.44, INK).box(0.08, 0.46, 0.36, 1.2, 0, -0.44, INK);
}
const railFence = () => { const k = kit(); for (const x of [-0.95, 0]) k.box(0.13, 1.1, 0.13, x, 0, 0, '#a5835d', { tx: 0.9 }); for (const y of [0.34, 0.76]) k.box(2, 0.13, 0.06, 0, y, 0.06, '#bb9870'); return k; };
const balustrade = () => { const k = kit().box(2, 0.14, 0.3, 0, 0, 0, STONE).box(2.02, 0.12, 0.34, 0, 0.72, 0, STONE); for (let i = 0; i < 6; i++) k.lathe([[0.07, 0], [0.11, 0.16], [0.05, 0.4], [0.08, 0.58]], -0.83 + i * 0.333, 0.14, 0, CREAM, { n: 6 }); return k.box(0.3, 0.95, 0.36, -1, 0, 0, DARKSTONE); };
const rosePergola = () => { const k = kit(); return k.at(0, 0, 0, { s: [1, 1.5, 1] }, () => { for (const x of [-1.9, 1.9]) for (const z of [-0.5, 0.5]) k.box(0.13, 2.7, 0.13, x, 0, z, CREAM); for (const z of [-0.5, 0.5]) k.box(4.5, 0.13, 0.1, 0, 2.7, z, CREAM); for (let i = 0; i < 9; i++) k.box(0.08, 0.1, 1.5, -2 + i * 0.5, 2.83, 0, CREAM); for (let i = 0; i < 16; i++) { const side = i < 5 ? -1 : i < 10 ? 1 : 0; const x = side ? side * 1.9 : -1.9 + (i - 10) * 0.76, y = side ? 0.4 + (i % 5) * 0.52 : 2.95; k.ball(0.27, x, y, (i % 2 ? 0.42 : -0.42), i % 2 ? LEAF : LEAF2, { rings: 3, n: 6 }).ball(0.1, x + 0.12, y + 0.14, i % 2 ? 0.66 : -0.66, i % 3 ? '#e2818f' : CREAM, { rings: 3, n: 5 }); } }); };
const reeds = () => { const k = kit(); for (let i = 0; i < 11; i++) { const a = i * 2.4, r = 0.1 + (i % 4) * 0.13; k.box(0.05, 0.9 + (i % 3) * 0.25, 0.03, Math.sin(a) * r, -0.3, Math.cos(a) * r, i % 2 ? LEAF : LEAF2, { rz: (i % 3 - 1) * 0.12, tx: 0.3 }); if (i % 3 === 0) k.cyl(0.05, 0.05, 0.24, Math.sin(a) * r, 0.6 + (i % 2) * 0.2, Math.cos(a) * r, DARKWOOD, { n: 6 }); } return k; };
const silo = () => { const k = kit().cyl(1.3, 1.3, 6.2, 0, 0, 0, '#cfd6d8', { n: 12 }).lathe([[1.38, 0], [1.0, 0.7], [0.1, 1.1]], 0, 6.2, 0, TOMATO, { n: 12 }); for (let i = 0; i < 6; i++) k.cyl(1.33, 1.33, 0.09, 0, 0.5 + i * 1.05, 0, RAIL, { n: 12 }); for (let i = 0; i < 12; i++) k.box(0.4, 0.05, 0.06, 0, 0.5 + i * 0.48, 1.36, INK); return k.box(0.05, 6, 0.05, -0.2, 0.2, 1.36, INK).box(0.05, 6, 0.05, 0.2, 0.2, 1.36, INK); };
const farmhouse = () => { const k = kit(), [w, d] = [6.4, 4.4]; k.box(w, 2.7, d, 0, 0, 0, '#f0e6d0', { skip: 'b' }).box(w + 0.05, 0.4, d + 0.05, 0, 0, 0, STONE, { tex: 'blocks' }); roof(k, w, d, 2.2, 2.7, '#a5614c', { gable: '#f0e6d0' }); door(k, 0, 0, d / 2, LEAF2); for (const x of [-2, 2]) windowPane(k, 1.1, 1.0, x, 1.05, d / 2, { shutters: LEAF2, box: true }); for (const s of [-1, 1]) windowPane(k, 0.9, 0.9, (s * w) / 2, 1.1, 0, { ry: s * HALF }); return k.box(0.6, 1.4, 0.6, 1.8, 3.9, -0.6, '#b07a60', { tex: 'brick' }); };
/** Garden bed of 3 x 1 m made of boards. */
const parkTable = () => kit().box(3, 0.24, 0.07, 0, 0, 0.5, WOOD).box(3, 0.24, 0.07, 0, 0, -0.5, WOOD).box(0.07, 0.24, 1.07, -1.5, 0, 0, WOOD).box(0.07, 0.24, 1.07, 1.5, 0, 0, WOOD).box(2.94, 0.14, 0.96, 0, 0, 0, '#7a573d');
const wallStep = () => kit().box(2, 1, 0.3, 0, 0, 0, '#c2b9a8', { tex: 'blocks' });

export const PARK_SCENERY = [
  ['barn', barn], ['windmill', windmill], ['silo', silo], ['farmhouse', farmhouse], ['rail-fence', railFence],
  ['greenhouse', greenhouse], ['garden-shed', gardenShed], ['board-bed', parkTable],
  ['carousel', carousel], ['ferris-wheel', ferrisWheel], ['helter-skelter', helterSkelter], ['tent-red', () => tent(TOMATO, 'MAGIC')], ['tent-blue', () => tent(BLUE, 'STARS')], ['tent-gold', () => tent(GOLD)],
  ['stall-toss', () => fairStall('RING TOSS', TEAL, '#d9a18f')], ['stall-sweets', () => fairStall('SWEETS', PINK, '#b9c7a0')], ['stall-prizes', () => fairStall('PRIZES', TOMATO, '#9fb6c9')],
  ['picnic-arch', () => signArch('PICNIC PARK', LEAF2, 2.6, 0.38)], ['fair-arch', () => signArch('FUN FAIR', TOMATO, 2.4, 0.46, 1.7)], ['farm-arch', () => signArch('HAYLOFT FARM', '#a8452f', 2.5, 0.34, 2.4)], ['bunting', bunting],
  ['fountain', fountain], ['rose-pergola', rosePergola], ['balustrade', balustrade], ['terrace-wall', wallStep],
  ['willow', willow], ['boathouse', boathouse], ['bridge', bridge], ['reeds', reeds],
  ['mini-track', miniTrack], ['park-loco', parkLoco], ['park-wagon', parkWagon], ['halt', halt],
  ...[50, 78, 112, 124, 140, 172].map(gateSign),
];
