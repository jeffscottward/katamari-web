/** Scenery of Pillowfort Room: a child's room seen from the floor. Furniture is about five times larger than the ball at the start of its zone. */
import { kit } from '../lib/model-kit.mjs';
import { gateSign } from './scenery.mjs';

const INK = '#3a3a48', CREAM = '#f6edda', WHITE = '#fbf7ec', WOOD = '#c89a68', WOOD2 = '#b3834f', DARKWOOD = '#8a5f3c', TOMATO = '#d8604a', GOLD = '#e8b04a', TEAL = '#4c9c94', PINK = '#e8a5b4', PLUM = '#86658f', BLUE = '#6f93c4', LEAF = '#86b26a', STEEL = '#c3c9d6', SKIN = '#efc6a4';
const HALF = Math.PI / 2, TAU = Math.PI * 2;
const COVERS = [TOMATO, TEAL, GOLD, PLUM, BLUE, LEAF, PINK, '#c98a5a'];

/** Wall of the room, `w` metres wide and 13 m high, that faces +Z. Only its front is drawn. */
function wall(w, extra) {
  const k = kit(), front = { skip: 'kblr' };
  k.box(w, 13, 0.02, 0, 0, 0, '#f3ddd3', { skip: 'kblr' });
  for (let i = 0; i < w / 2; i++) k.box(0.9, 9.4, 0.02, -w / 2 + 1 + i * 2, 3.6, 0.015, '#eed0c6', front);
  k.box(w, 3.3, 0.06, 0, 0.0, 0, '#cfdccb', { skip: 'kblr' });
  for (let i = 0; i < w / 2; i++) k.box(0.05, 2.0, 0.03, -w / 2 + i * 2, 1.1, 0.045, '#b4c6b0', { skip: 'kbt' });
  k.box(w, 0.26, 0.24, 0, 3.2, 0.1, WHITE, { skip: 'k' }).box(w, 0.95, 0.26, 0, 0, 0.12, WHITE, { skip: 'kb' }).box(w, 0.08, 0.34, 0, 0.95, 0.14, WHITE, { skip: 'k' }).box(w, 0.5, 0.3, 0, 12.6, 0.12, WHITE, { skip: 'k' });
  extra?.(k);
  return k;
}
const poster = (k, x, y, w, h, back, fn) => k.at(x, y, 0.08, {}, () => { k.box(w + 0.24, h + 0.24, 0.05, 0, -0.12, 0, DARKWOOD, { skip: 'k' }).box(w, h, 0.03, 0, 0, 0.03, back, { skip: 'k' }); fn(k); });
const wallWindow = () => wall(40.7, (k) => {
  k.at(1, 4.2, 0.1, {}, () => {
    k.box(9.4, 7.2, 0.2, 0, -0.3, 0, WHITE, { skip: 'k' }).box(8.6, 6.4, 0.05, 0, 0.1, 0.1, '#bfe3f4', { skip: 'k' });
    // Hills, a cloud and the sun outside
    k.prism([[-4.3, 0], [4.3, 0], [4.3, 1.0], [2.2, 1.9], [0, 1.1]], 0.02, 0, 0.1, 0.14, '#9cc98a').prism([[-4.3, 0], [2, 0], [-0.6, 1.5], [-2.8, 1.9], [-4.3, 1.4]], 0.02, 0, 0.1, 0.15, '#83b873').cyl(0.7, 0.7, 0.02, 2.4, 4.9, 0.13, '#ffe58a', { n: 12, rx: HALF });
    for (const [x, y, r] of [[-2.4, 4.4, 0.6], [-1.7, 4.6, 0.75], [-1, 4.4, 0.55]]) k.cyl(r, r, 0.02, x, y, 0.13, '#ffffff', { n: 10, rx: HALF });
    k.box(0.2, 6.4, 0.16, 0, 0.1, 0.16, WHITE, { skip: 'k' }).box(8.6, 0.2, 0.16, 0, 3.4, 0.16, WHITE, { skip: 'k' }).box(10.2, 0.22, 1.0, 0, -0.4, 0.4, WHITE);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.box(0.5, 7.7, 0.3, s * (5.9 - i * 0.44), -0.8, 0.3 + (i % 2) * 0.12, i % 2 ? '#7f9fd1' : '#93b0dc', { skip: 'kb', tx: 0.86 });
    k.cyl(0.1, 0.1, 13, -6.5, 7.1, 0.5, DARKWOOD, { n: 7, rz: -HALF });
  });
  poster(k, -13.4, 9.4, 3.4, 2.4, '#46567d', () => { k.cyl(0.55, 0.55, 0.02, 0.6, 1.3, 0.05, GOLD, { n: 12, rx: HALF }).box(1.7, 0.1, 0.02, 0.6, 1.22, 0.075, CREAM, { rz: 0.3 }); for (const [x, y] of [[-1.2, 0.5], [-0.8, 1.8], [-0.2, 0.6], [1.4, 2.0]]) k.box(0.13, 0.13, 0.02, x, y, 0.06, WHITE, { rz: 0.78 }); });
  poster(k, 13.6, 6.0, 2.6, 3.4, '#f3d9a4', () => k.text('ABC', 0.5, 0, 2.5, 0.06, TOMATO).text('DEF', 0.5, 0, 1.6, 0.06, TEAL).text('GHI', 0.5, 0, 0.7, 0.06, PLUM));
});
const wallDoor = () => wall(40.7, (k) => {
  k.at(-10.5, 0, 0.12, {}, () => {
    k.box(6.2, 11.2, 0.2, 0, 0, 0, WHITE, { skip: 'kb' }).box(5.2, 10.6, 0.12, 0, 0, 0.06, '#c9a37c', { skip: 'kb', tex: 'planks' });
    for (const [y, h] of [[0.9, 3.6], [5.2, 4.4]]) for (const x of [-1.2, 1.2]) k.box(1.8, h, 0.08, x, y, 0.13, '#b88f66', { skip: 'k' }).box(1.4, h - 0.4, 0.08, x, y + 0.2, 0.17, '#c9a37c', { skip: 'k' });
    k.ball(0.26, 2.1, 5.0, 0.34, GOLD, { rings: 5, n: 9 }).box(2.7, 0.9, 0.1, 0, 7.5, 0.24, PINK).text('KEEP OUT', 0.26, 0, 7.8, 0.3, INK);
  });
  poster(k, 2, 6, 3.6, 2.6, '#f6f0dc', () => { k.prism([[-0.8, 0], [0.8, 0], [0.8, 0.9], [0, 1.6], [-0.8, 0.9]], 0.02, -0.4, 0.4, 0.05, TOMATO).box(0.4, 0.7, 0.02, -0.4, 0.4, 0.07, BLUE).cyl(0.3, 0.3, 0.02, 1.2, 2.0, 0.05, GOLD, { n: 9, rx: HALF }).box(3.4, 0.2, 0.02, 0, 0.2, 0.05, LEAF); });
  poster(k, 12.4, 5.6, 3, 4, '#d5e6ef', () => { for (let i = 0; i < 5; i++) k.box(0.9 - i * 0.12, 0.24, 0.02, 0, 0.5 + i * 0.6, 0.05, COVERS[i]); });
});
const wallSide = () => wall(36.7, (k) => {
  poster(k, -9, 6.6, 3.8, 2.8, '#fbf3df', () => { for (let i = 0; i < 7; i++) { const a = 0.24 + (i / 6) * 2.66; k.box(0.5, 0.2, 0.02, Math.cos(a) * 1.3, 0.5 + Math.sin(a) * 1.5, 0.05, COVERS[i % 5], { rz: a + HALF }); } });
  poster(k, 9, 6, 2.8, 3.6, '#5f7fae', () => { k.lathe([[0.3, 0], [0.42, 0.5], [0.36, 1.4], [0, 2.1]], 0, 0.8, 0.06, WHITE, { n: 8, s: [1, 1, 0.1] }).cyl(0.18, 0.18, 0.02, 0, 1.9, 0.11, TOMATO, { n: 9, rx: HALF }); });
  k.box(7, 0.2, 1, 0, 6.4, 0.5, WOOD).box(0.2, 0.6, 0.8, -3, 5.8, 0.4, DARKWOOD).box(0.2, 0.6, 0.8, 3, 5.8, 0.4, DARKWOOD);
  for (let i = 0; i < 8; i++) k.box(0.34, 1.1 + ((i * 3) % 4) * 0.12, 0.8, -2.8 + i * 0.4, 6.6, 0.5, COVERS[i]);
  k.ball(0.55, 1.6, 7.1, 0.55, BLUE, { rings: 6, n: 10 }).cyl(0.3, 0.4, 0.14, 1.6, 6.6, 0.55, DARKWOOD, { n: 9 });
});

/** Bed of 12 x 19.6 m. The ball rolls below it: the frame starts at 3 m. */
function bed() {
  const k = kit(), [w, d] = [12, 19.4];
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(0.8, 3.2, 0.8, x * (w / 2 - 0.5), 0, z * (d / 2 - 0.5), WOOD2).cyl(0.62, 0.5, 0.5, x * (w / 2 - 0.5), 0, z * (d / 2 - 0.5), DARKWOOD, { n: 8 });
  k.box(w, 1.0, d, 0, 3.0, 0, WOOD, { tex: 'planks' }).box(w - 0.6, 1.2, d - 0.8, 0, 4.0, 0, WHITE, { tx: 0.98, tz: 0.99 });
  for (let i = 0; i < 9; i++) k.box(w - 0.4, 0.12, 0.9, 0, 2.9, -8 + i * 2, WOOD2, { skip: 't' });
  // Head and foot
  for (const [z, h] of [[-d / 2 - 0.1, 8.6], [d / 2 + 0.1, 6.2]]) { k.box(w + 0.2, 0.5, 0.5, 0, h, z, WOOD2); for (const x of [-w / 2, w / 2]) k.box(0.6, h - 2.9, 0.6, x, 3, z, WOOD2).ball(0.5, x, h + 0.7, z, GOLD, { rings: 5, n: 8 }); for (let i = 0; i < 7; i++) k.cyl(0.2, 0.2, h - 4, -w / 2 + 1.5 + i * 1.5, 4, z, WOOD, { n: 6 }); }
  // Blanket with a sleeper below it
  k.box(w + 0.5, 0.5, 11.6, 0, 4.9, 3.6, '#7f9fd1', { tx: 0.97 }).box(w + 0.56, 1.7, 11.4, 0, 3.5, 3.6, '#7f9fd1', { skip: 'tb', tx: 0.995 }).box(w + 0.4, 0.3, 1.8, 0, 5.36, -1.6, WHITE, { tx: 0.97 });
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) if ((i + j) % 2 === 0) k.box(1.7, 0.03, 1.9, -4.6 + i * 1.85, 5.39, 0.6 + j * 2, [GOLD, PINK, CREAM][(i * 2 + j) % 3], { skip: 'b' });
  k.ball(1.5, 0.6, 5.3, 2.4, '#8daadb', { rings: 5, n: 9, sx: 1.2, sy: 0.8, sz: 2.6 }).box(7.4, 1.3, 3.4, 0, 5.0, -7.2, WHITE, { tx: 0.86, tz: 0.8 });
  k.ball(1.5, 0.4, 7.0, -6.6, SKIN, { rings: 6, n: 10, sy: 0.9 }).ball(1.56, 0.4, 7.25, -7.0, '#6a4630', { rings: 6, n: 10, sy: 0.9 }).box(0.5, 0.08, 0.1, -0.2, 7.0, -5.13, INK).box(0.5, 0.08, 0.1, 1.0, 7.0, -5.13, INK).ball(0.2, 0.4, 6.7, -5.05, '#e0a583', { rings: 4, n: 6 }).box(0.5, 0.1, 0.1, 0.4, 6.2, -5.2, TOMATO);
  return k.box(1.1, 1.1, 3.2, 3.0, 5.2, -4.2, '#f0d7e0', { rz: 0.1 }).ball(0.55, 3.0, 5.8, -2.4, SKIN, { rings: 5, n: 8 });
}
/** Desk of 8.2 x 9 m, 2.6 m high, closed to the floor. */
function desk() {
  const k = kit(), [w, d] = [8.2, 9];
  k.box(w, 0.32, d, 0, 2.28, 0, WOOD, { tex: 'planks' }).box(w - 0.5, 2.3, d - 0.5, 0, 0, 0, WOOD2, { tex: 'planks', skip: 'bt' });
  for (const x of [-2.05, 2.05]) for (const y of [0.24, 0.92, 1.6]) k.box(3.5, 0.6, 0.08, x, y, d / 2 - 0.23, '#d9ac7a', { skip: 'k' }).ball(0.12, x, y + 0.32, d / 2 - 0.12, GOLD, { rings: 4, n: 7 });
  for (const y of [0.24, 0.92, 1.6]) k.box(0.08, 0.6, 3.5, -w / 2 + 0.23, y, 2.1, '#d9ac7a').ball(0.12, -w / 2 + 0.12, y + 0.32, 2.1, GOLD, { rings: 4, n: 7 });
  return k;
}
function deskLamp() {
  const k = kit().cyl(0.85, 0.95, 0.24, 0, 0, 0, TOMATO, { n: 12 }).box(0.16, 2.6, 0.16, -0.1, 0.2, 0, STEEL, { rz: 0.35 }).ball(0.2, -1.0, 2.6, 0, TOMATO, { rings: 4, n: 7 }).box(0.16, 2.2, 0.16, -1.0, 2.6, 0, STEEL, { rz: -0.95 });
  return k.at(0.95, 3.7, 0, { rz: 0.5 }, () => k.cyl(0.3, 0.95, 0.95, 0, -0.5, 0, TOMATO, { n: 11 }).cyl(0.88, 0.9, 0.03, 0, -0.53, 0, '#fff2c0', { n: 11 }).cyl(0.18, 0.3, 0.2, 0, 0.45, 0, INK, { n: 8 }));
}
/** Shelves of 3 x 17.6 m along Z that open to -X. The lowest board is a street of its own at 0.55 m. */
function bookcase() {
  const k = kit(), [w, d, h] = [3, 17.6, 10.6];
  k.box(0.14, h, d, w / 2 - 0.07, 0, 0, '#a7c4bb', { skip: 'rb' }).box(w, 0.5, d, 0, 0, 0, TEAL, { skip: 'b' }).box(w, 0.06, d, 0, 0.49, 0, '#8dbdb2');
  // Wallpaper of the three shops: stripes, dots and small shelves with price cards
  for (let i = 0; i < 29; i++) { const z = -8.4 + i * 0.6, shop = z < -3 ? 0 : z < 3 ? 1 : 2; k.box(0.02, 3.2, 0.3, w / 2 - 0.16, 0.56, z, ['#e9c9bf', '#eedcb0', '#cdbfd8'][shop], { skip: 'rtb' }); if (i % 3 === 1) k.box(0.04, 0.5, 0.5, w / 2 - 0.2, 2.5 - (i % 2) * 0.7, z, [GOLD, TOMATO, TEAL][shop], { rx: 0.78 }); }
  for (const z of [-5.8, 0, 5.8]) k.box(0.5, 0.09, 4.4, w / 2 - 0.4, 1.75, z, WOOD);
  for (let i = 0; i < 18; i++) { const z = -7.6 + i * 0.9; if (Math.abs(Math.abs(z) - 2.9) < 0.75) continue; k.ball(0.2, w / 2 - 0.4, 2.04, z, COVERS[(i * 3) % 8], { rings: 4, n: 7 }).box(0.03, 0.16, 0.26, w / 2 - 0.66, 1.72, z, WHITE); }
  for (const y of [3.8, 6.1, 8.4]) k.box(w, 0.22, d, 0, y, 0, TEAL);
  k.box(w + 0.2, 0.3, d + 0.3, 0, h, 0, TEAL);
  for (const z of [-1, 1]) k.box(w, h, 0.24, 0, 0, z * (d / 2 - 0.12), TEAL);
  for (const z of [-3, 3]) k.box(w * 0.8, h - 4, 0.18, 0.2, 4, z, TEAL);
  for (const z of [-5.8, 0, 5.8]) k.box(0.12, 0.62, 3.6, -w / 2 - 0.02, 3.5, z, [TOMATO, GOLD, PLUM][Math.round(z / 5.8) + 1]).text(['TOYS', 'BEARS', 'BOOKS'][Math.round(z / 5.8) + 1], 0.38, -w / 2 - 0.09, 3.62, z, CREAM, { ry: -HALF });
  // Books and boxes on the upper boards
  let n = 0;
  for (const y of [4.02, 6.32]) for (let z = -8.2; z < 8.2; z += 0.52) { n += 1; if (n % 9 === 0 || Math.abs(Math.abs(z) - 3) < 0.35) continue; k.box(1.5, 1.2 + ((n * 7) % 5) * 0.14, 0.42, -0.35, y, z, COVERS[(n * 5) % 8], { skip: 'b', rx: n % 7 === 0 ? 0.16 : 0 }); }
  for (const z of [-6.4, -1.4, 4.4]) k.box(1.9, 1.3, 2.4, -0.1, 8.62, z, [PINK, BLUE, GOLD][Math.round((z + 6.4) / 5)]).box(2.0, 0.3, 2.5, -0.1, 9.9, z, WHITE);
  return k;
}

// === Toys that stay where they are ===
/** Oval track with sleepers. */
function toyRailway() {
  const k = kit(), [rx, rz] = [6.4, 4.3], n = 44;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, [x, z] = [Math.cos(a) * rx, Math.sin(a) * rz], yaw = Math.atan2(-Math.sin(a) * rx, Math.cos(a) * rz);
    const len = (Math.hypot(Math.sin(a) * rx, Math.cos(a) * rz) * TAU) / n;
    k.at(x, 0, z, { ry: yaw }, () => { k.box(0.86, 0.035, 0.24, 0, 0, 0, i % 2 ? WOOD2 : WOOD, { skip: 'b' }); for (const s of [-1, 1]) k.box(0.06, 0.06, len * 1.12, s * 0.26, 0.03, 0, BLUE, { skip: 'b' }); });
  }
  return k;
}
function toyStation() {
  const k = kit().box(3, 0.24, 1.3, 0, 0, 0, '#d9d2c4').box(2.1, 0.95, 0.8, 0, 0.24, -0.15, CREAM);
  for (const s of [-1, 1]) k.box(2.5, 0.08, 0.78, 0, 1.36, -0.15 + s * 0.28, TOMATO, { rx: s * 0.6 });
  k.prism([[-0.4, 0], [0.4, 0], [0, 0.38]], 2.08, 0, 1.18, -0.15, CREAM, { ry: HALF }).box(0.44, 0.66, 0.03, 0, 0.24, 0.26, TEAL).box(1.3, 0.24, 0.05, 0, 0.94, 0.27, INK).text('RUG END', 0.14, 0, 0.99, 0.3, WHITE);
  for (const x of [-0.7, 0.7]) k.box(0.36, 0.36, 0.03, x, 0.46, 0.26, BLUE).box(0.05, 0.36, 0.035, x, 0.46, 0.265, WHITE);
  return k.box(0.34, 1.0, 0.34, 1.25, 0.24, -0.2, WOOD).box(0.44, 0.34, 0.44, 1.25, 1.2, -0.2, TOMATO, { tx: 0.1, tz: 0.1 }).cyl(0.13, 0.13, 0.03, 1.25, 1.02, -0.02, WHITE, { n: 9, rx: HALF });
}
/** A wooden hill with a tunnel; the track runs through it along Z. */
function toyTunnel() {
  const k = kit(), n = 7;
  for (let i = 0; i < n; i++) { const a = (Math.PI * (i + 0.5)) / n; k.box(0.78, 0.5, 1.8, Math.cos(a) * 1.15, Math.sin(a) * 1.35 - 0.1, 0, i % 2 ? LEAF : '#74a35a', { rz: a - HALF, tex: 'grass' }); }
  for (const z of [-0.93, 0.93]) for (let i = 0; i < n; i++) { const a = (Math.PI * (i + 0.5)) / n; k.box(0.46, 0.2, 0.08, Math.cos(a) * 0.96, Math.sin(a) * 1.16 - 0.02, z, i % 2 ? CREAM : TOMATO, { rz: a - HALF }); }
  return k;
}
const BRICKS = [TOMATO, GOLD, TEAL, BLUE, PLUM, LEAF];
/** Buildings of blocks are paler than the toys in front of them. */
const PALE = { [TOMATO]: '#dd8f7e', [GOLD]: '#e6c587', [TEAL]: '#86b5ad', [BLUE]: '#97aecf', [PLUM]: '#a692ae', [LEAF]: '#a5c491' };
const pale = (c) => PALE[c] ?? c;
/** 2 m of wall made of toy bricks with studs. */
const brickWall = () => { const k = kit(); for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) { const x = -0.75 + i * 0.5 + (r % 2 ? 0 : 0); k.box(0.49, 0.29, 0.34, x, r * 0.3, 0, BRICKS[(i * 2 + r * 3) % 6]); if (r === 2) for (const dx of [-0.12, 0.12]) k.cyl(0.07, 0.07, 0.05, x + dx, 0.89, 0, BRICKS[(i * 2 + r * 3) % 6], { n: 7 }); } return k; };
const block = (k, w, h, d, x, y, z, c, tex) => k.box(w, h, d, x, y, z, pale(c), { tex });
const arch = (k, w, h, d, x, y, z, c) => { k.box(w * 0.24, h, d, x - w * 0.38, y, z, pale(c)).box(w * 0.24, h, d, x + w * 0.38, y, z, pale(c)).box(w, h * 0.34, d, x, y + h, z, pale(c)); return k; };
const tri = (k, w, h, d, x, y, z, c, ry = 0) => k.prism([[-w / 2, 0], [w / 2, 0], [0, h]], d, x, y, z, pale(c), { ry });
function blockTower() {
  const k = kit();
  block(k, 1.7, 0.8, 1.7, 0, 0, 0, TOMATO); arch(k, 1.6, 0.9, 1.5, 0, 0.8, 0, GOLD); block(k, 1.5, 0.45, 1.5, 0, 2.0, 0, TEAL);
  for (const x of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) k.cyl(0.18, 0.18, 0.95, x, 2.45, z, CREAM, { n: 8 });
  block(k, 1.5, 0.35, 1.5, 0, 3.4, 0, PLUM); tri(k, 1.4, 0.8, 1.2, 0, 3.75, 0, TOMATO);
  return k.at(0, 0.22, 0.852, {}, () => k.box(0.6, 0.5, 0.02, 0, -0.05, 0, CREAM, { skip: 'k' }).text('R', 0.34, 0, 0.04, 0.02, TOMATO));
}
function blockHouse(c1, c2, c3, letter) {
  const k = kit();
  block(k, 2.4, 1.0, 1.9, 0, 0, 0, c1); block(k, 2.0, 0.8, 1.6, 0, 1.0, 0, c2); tri(k, 2.5, 1.0, 1.8, 0, 1.8, 0, c3);
  for (const s of [-1, 1]) k.at(0, 0, 0, { ry: s > 0 ? 0 : Math.PI }, () => { k.box(0.5, 0.76, 0.05, -0.62, 0, 0.95, INK, { skip: 'k' }).box(0.7, 0.5, 0.04, 0.42, 0.3, 0.95, CREAM, { skip: 'k' }).box(0.05, 0.5, 0.05, 0.42, 0.3, 0.96, c3, { skip: 'k' }); for (const x of [-0.5, 0.5]) k.box(0.4, 0.4, 0.04, x, 1.2, 0.8, CREAM, { skip: 'k' }); k.cyl(0.2, 0.2, 0.05, 0, 2.05, 0.9, CREAM, { n: 9, rx: HALF }).text(letter, 0.22, 0, 1.94, 0.96, c1); });
  return k.box(0.34, 0.8, 0.34, 0.7, 2.2, 0, c1);
}
function blockCastle() {
  const k = kit();
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { k.cyl(0.52, 0.52, 2.3, x * 1.5, 0, z * 1.1, pale(z > 0 ? GOLD : PLUM), { n: 10 }).cyl(0.62, 0.62, 0.22, x * 1.5, 2.3, z * 1.1, CREAM, { n: 10 }).lathe([[0.62, 0], [0, 1.2]], x * 1.5, 2.52, z * 1.1, pale(TOMATO), { n: 10 }); }
  for (const z of [-1.1, 1.1]) arch(k, 2.1, 1.15, 0.5, 0, 0, z, TEAL);
  for (const x of [-1.5, 1.5]) { block(k, 0.5, 1.5, 1.5, x, 0, 0, BLUE); for (const z of [-0.36, 0.36]) k.box(0.04, 0.5, 0.34, x * 1.17, 0.66, z, CREAM).box(0.05, 0.36, 0.2, x * 1.18, 0.73, z, INK); k.prism([[-0.6, 0], [0.6, 0], [0, 0.6]], 0.44, x, 1.5, 0, pale(TOMATO), { ry: HALF }); }
  for (let i = 0; i < 5; i++) for (const z of [-1.1, 1.1]) block(k, 0.24, 0.24, 0.5, -0.86 + i * 0.43, 1.54, z, CREAM);
  return k;
}
const blockGate = () => { const k = kit(); for (const x of [-1.85, 1.85]) { block(k, 0.6, 0.7, 0.6, x, 0, 0, TOMATO); block(k, 0.6, 0.7, 0.6, x, 0.7, 0, GOLD); block(k, 0.6, 0.7, 0.6, x, 1.4, 0, BLUE); } block(k, 4.6, 0.5, 0.62, 0, 2.1, 0, TEAL); k.text('BLOCK CITY', 0.3, 0, 2.2, 0.32, CREAM).text('BLOCK CITY', 0.3, 0, 2.2, -0.32, CREAM, { ry: Math.PI }); tri(k, 1.4, 0.7, 0.6, 0, 2.6, 0, TOMATO); return k; };
/** 2 m of closed books that lie on their sides. */
const bookWall = () => { const k = kit(); [[TOMATO, 1.96, 0.02], [TEAL, 1.86, -0.03], [GOLD, 1.94, 0.03], [PLUM, 1.8, -0.02]].forEach(([c, w, a], i) => k.at(0, i * 0.24, 0, { ry: a }, () => k.box(w, 0.035, 0.62, 0, 0, 0, c).box(w - 0.06, 0.16, 0.56, 0, 0.035, 0, WHITE).box(w, 0.035, 0.62, 0, 0.195, 0, c).box(w, 0.23, 0.03, 0, 0, 0.31, c).box(w * 0.3, 0.08, 0.01, -w * 0.2, 0.08, 0.328, CREAM))); return k; };
/** 2 m of colored pencils. */
const pencilFence = () => { const k = kit(); for (let i = 0; i < 8; i++) { const c = BRICKS[(i * 5) % 6], h = 0.86 + ((i * 3) % 4) * 0.07, x = -0.875 + i * 0.25; k.cyl(0.105, 0.105, h, x, 0, 0, c, { n: 6 }).cyl(0.03, 0.105, 0.22, x, h, 0, '#e8cda4', { n: 6 }).cyl(0, 0.032, 0.07, x, h + 0.22, 0, c, { n: 6 }); } return k.box(2, 0.09, 0.05, 0, 0.3, 0.12, CREAM).box(2, 0.09, 0.05, 0, 0.3, -0.12, CREAM); };
/** 2 m of large cushions on their edges. */
const cushionWall = () => { const k = kit(); [[-0.5, PINK, 0.05], [0.5, BLUE, -0.05]].forEach(([x, c, a]) => k.at(x, 0, 0, { ry: a }, () => { k.box(0.98, 0.96, 0.24, 0, 0.05, 0, c); for (const s of [-1, 1]) k.box(0.94, 0.1, 0.92, 0, 0.53, s * 0.12, c, { rx: s * HALF, tx: 0.84, tz: 0.84 }).box(0.79, 0.05, 0.77, 0, 0.53, s * 0.22, c, { rx: s * HALF, tx: 0.6, tz: 0.6 }).ball(0.06, 0, 0.53, s * 0.27, CREAM, { rings: 3, n: 6 }); k.box(1.02, 0.07, 0.1, 0, 0.98, 0, CREAM).box(1.02, 0.07, 0.1, 0, 0, 0, CREAM); })); return k; };
/** Blanket roof on four broom handles, open to all sides, with flags. 6 x 5 m. */
function fortRoof() {
  const k = kit();
  for (const [x, z] of [[-2.9, -2.4], [2.9, -2.4], [-2.9, 2.4], [2.9, 2.4]]) k.cyl(0.1, 0.12, 3.6, x, 0, z, WOOD, { n: 7 }).ball(0.2, x, 3.7, z, GOLD, { rings: 4, n: 7 });
  k.cyl(0.1, 0.12, 5, 0, 0, -2.4, WOOD, { n: 7 }).cyl(0.1, 0.12, 5, 0, 0, 2.4, WOOD, { n: 7 });
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) k.box(0.55, 0.06, 5.4, s * (0.27 + i * 0.5), 4.86 - i * 0.245 - Math.sin((i / 6) * Math.PI) * 0.1, 0, i % 2 ? CREAM : PLUM, { rz: s * -0.45 });
  for (const s of [-1, 1]) k.box(0.05, 0.9, 5.4, s * 3.08, 2.75, 0, PLUM, { tex: 'grass' });
  return k.box(0.05, 1.1, 0.05, 0, 5, 2.4, INK).prism([[0, 0], [1.1, 0.26], [0, 0.54]], 0.03, 0, 5.5, 2.4, TOMATO);
}
/** Stack of large books with an open one on top as a ramp: 3 x 5.4 m along Z, from the floor (+Z) to 2.6 m (-Z). */
function bookRamp() {
  const k = kit(), [w, d, h] = [3, 5.4, 2.6];
  for (let i = 0; i < 6; i++) { const y = i * 0.4, z0 = -d / 2 + (d * (h - y - 0.42)) / h; const len = z0 + d / 2; if (len < 0.3) continue; k.box(w - 0.3 + (i % 2) * 0.16, 0.4, len, 0, y, -d / 2 + len / 2, COVERS[(i * 3) % 8]).box(w - 0.24 + (i % 2) * 0.16, 0.26, len - 0.12, 0, y + 0.07, -d / 2 + len / 2, WHITE, { skip: 'tbk' }); }
  const a = Math.atan2(h, d);
  k.at(0, h / 2 - 0.1, 0, { rx: a }, () => { k.box(w + 0.1, 0.07, Math.hypot(d, h), 0, 0, 0, TOMATO).box(w - 0.1, 0.03, Math.hypot(d, h) - 0.1, 0, 0.07, 0, WHITE); for (let i = 0; i < 9; i++) for (const x of [-0.75, 0.75]) k.box(1.1 - ((i * 3) % 4) * 0.1, 0.012, 0.07, x, 0.095, -2.4 + i * 0.6, '#b9b4c4', { skip: 'b' }); k.box(0.05, 0.02, Math.hypot(d, h) - 0.1, 0, 0.09, 0, '#d9d4c8'); });
  return k;
}
/** Landing beside the desk: four thick books, 3.2 x 3 m and 2.6 m high. */
const bookLanding = () => { const k = kit(); for (let i = 0; i < 5; i++) k.box(3.2, 0.06, 3, 0, i * 0.52, 0, COVERS[(i * 3 + 1) % 8]).box(3.1, 0.4, 2.9, 0, i * 0.52 + 0.06, 0, WHITE).box(3.2, 0.06, 3, 0, i * 0.52 + 0.46, 0, COVERS[(i * 3 + 1) % 8]).box(0.06, 0.52, 3, -1.6, i * 0.52, 0, COVERS[(i * 3 + 1) % 8]); return k; };
/** Ruler that leans on the desk: 2 x 5.4 m, rises to 2.6 m at -Z. */
function rulerRamp() {
  const k = kit(), a = Math.atan2(2.6, 5.4), len = Math.hypot(2.6, 5.4);
  return k.at(0, 1.22, 0, { rx: a }, () => { k.box(2, 0.09, len, 0, 0, 0, GOLD); for (let i = 0; i < 23; i++) k.box(i % 5 === 0 ? 0.8 : 0.45, 0.012, 0.05, 1 - (i % 5 === 0 ? 0.4 : 0.225), 0.09, -2.85 + i * 0.26, INK, { skip: 'b' }); for (let i = 0; i < 5; i++) k.at(-0.2, 0.1, -2.5 + i * 1.3, { rx: -HALF }, () => k.text(String([1, 2, 3, 4, 5][4 - i]), 0.4, 0, 0, 0.002, TOMATO)); }).box(0.3, 1.2, 0.3, 0, 0, -1.7, WOOD2);
}
/** A cat of 4 m, asleep, curled up with its head on its paws. The head looks to +Z. */
function sleepingCat() {
  const k = kit(), coat = '#e0a463', dark = '#b0692f';
  // Body in rings, so that the back is round and striped
  for (let i = 0; i < 9; i++) { const t = (i - 4) / 4, r = Math.sqrt(1 - t * t * 0.72); k.lathe([[1.12 * r, 0], [1.24 * r, 0.42], [1.02 * r, 0.95], [0.5 * r, 1.32 * (0.72 + 0.28 * r)]], -0.35 + t * 1.25, 0, -0.1, i % 2 ? dark : coat, { n: 12, s: [0.34, 1, 0.92] }); }
  k.ball(0.8, -1.1, 0.62, 0.1, coat, { rings: 6, n: 10, sy: 0.86, sz: 1.2 }).ball(0.72, 0.9, 0.6, 0.1, coat, { rings: 6, n: 10, sy: 0.9 });
  // Head
  k.box(1.24, 0.9, 1.0, 1.35, 0.24, 0.86, coat, { tx: 0.86, tz: 0.84 }).box(0.62, 0.36, 0.2, 1.35, 0.3, 1.36, CREAM, { tx: 0.86 }).box(0.16, 0.1, 0.08, 1.35, 0.6, 1.44, PINK);
  for (const s of [-1, 1]) {
    k.prism([[-0.26, 0], [0.26, 0], [0, 0.46]], 0.16, 1.35 + s * 0.36, 1.08, 0.8, coat).prism([[-0.15, 0], [0.15, 0], [0, 0.28]], 0.02, 1.35 + s * 0.36, 1.12, 0.89, PINK);
    k.box(0.3, 0.05, 0.05, 1.35 + s * 0.32, 0.74, 1.335, INK, { rz: s * -0.16 }).box(0.56, 0.025, 0.02, 1.35 + s * 0.6, 0.5, 1.4, WHITE, { rz: s * 0.12 }).box(0.56, 0.025, 0.02, 1.35 + s * 0.6, 0.42, 1.4, WHITE, { rz: s * -0.06 });
    k.box(0.4, 0.24, 1.1, 1.35 + s * 0.34, 0, 1.2, CREAM, { tx: 0.9, tz: 0.94 });
  }
  for (const x of [-0.2, 0, 0.2]) k.box(0.1, 0.04, 0.5, 1.35 + x, 1.13, 0.82, dark);
  // Tail around the front
  for (let i = 0; i < 9; i++) { const a = 2.9 - i * 0.24; k.box(0.44, 0.34, 0.4, Math.cos(a) * 1.75 - 0.2, 0, Math.sin(a) * 1.3 + 0.1, i > 6 ? CREAM : i % 2 ? dark : coat, { ry: HALF - a, tx: 0.8, tz: 0.9 }); }
  return k.box(1.1, 0.12, 0.7, 1.12, 0.3, 0.42, TOMATO, { ry: 0.1 }).ball(0.13, 1.5, 0.24, 1.0, GOLD, { rings: 4, n: 7 });
}
function deskChair() {
  const k = kit().cyl(1.35, 1.25, 0.3, 0, 2.0, 0, BLUE, { n: 12 }).cyl(0.16, 0.16, 1.7, 0, 0.35, 0, STEEL, { n: 8 }).box(2.0, 2.2, 0.3, 0, 3.2, 1.25, BLUE, { rx: 0.12, tx: 0.86 }).box(0.24, 1.3, 0.14, 0, 2.1, 1.3, STEEL);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; k.box(0.18, 0.14, 1.2, Math.sin(a) * 0.62, 0.3, Math.cos(a) * 0.62, STEEL, { ry: a }).ball(0.16, Math.sin(a) * 1.2, 0.16, Math.cos(a) * 1.2, INK, { rings: 4, n: 7 }); }
  return k;
}
/** Wooden planets on threads. They hang from the ceiling at 11 m. */
const mobile = () => { const k = kit().cyl(0.03, 0.03, 3, 0, 9.5, 0, INK, { n: 5 }).box(5, 0.09, 0.09, 0, 9.5, 0, WOOD).box(0.09, 0.09, 5, 0, 9.5, 0, WOOD); [[-2.4, 0, 1.6, TOMATO, 0.5], [2.4, 0, 2.3, BLUE, 0.6], [0, -2.4, 1.2, LEAF, 0.4], [0, 2.4, 2.0, PLUM, 0.45], [0, 0, 2.6, GOLD, 0.85]].forEach(([x, z, l, c, r]) => k.box(0.03, l, 0.03, x, 9.5 - l, z, INK).ball(r, x, 9.5 - l, z, c, { rings: 6, n: 10 })); return k.cyl(1.05, 1.05, 0.05, 2.4, 7.2, 0, CREAM, { n: 12, rz: 0.3 }); };
const paperBasket = () => { const k = kit().cyl(0.9, 0.7, 1.7, 0, 0, 0, PLUM, { n: 11 }).cyl(0.95, 0.95, 0.12, 0, 1.68, 0, CREAM, { n: 11 }); for (const [x, y, z] of [[0, 1.8, 0], [0.4, 1.75, 0.2], [-0.35, 1.78, 0.25], [0.05, 1.75, -0.4]]) k.ball(0.34, x, y, z, WHITE, { rings: 3, n: 6 }); return k; };

export const ROOM_SCENERY = [
  ['room-wall-window', wallWindow], ['room-wall-door', wallDoor], ['room-wall-side', wallSide], ['big-bed', bed], ['big-desk', desk], ['desk-lamp', deskLamp], ['bookcase', bookcase], ['desk-chair', deskChair], ['paper-basket', paperBasket], ['planet-mobile', mobile],
  ['toy-skateboard', () => { const k = kit().box(1.5, 0.05, 0.9, 0, 0.13, 0, TEAL).box(0.36, 0.05, 0.9, 0.9, 0.17, 0, TEAL, { rz: 0.35 }).box(0.36, 0.05, 0.9, -0.9, 0.17, 0, TEAL, { rz: -0.35 }).box(0.8, 0.012, 0.4, 0, 0.18, 0, GOLD).at(0, 0.196, 0.12, { rx: -HALF }, (q) => q.text('ZOOM', 0.24, 0, 0, 0, INK)); for (const x of [-0.6, 0.6]) for (const z of [-0.34, 0.34]) k.cyl(0.075, 0.075, 0.1, x, 0.075, z - 0.05, TOMATO, { n: 8, rx: HALF }); return k; }],
  ['toy-railway', toyRailway], ['toy-station', toyStation], ['toy-tunnel', toyTunnel],
  ['brick-wall', brickWall], ['book-wall', bookWall], ['pencil-fence', pencilFence], ['cushion-wall', cushionWall],
  ['block-tower', blockTower], ['block-house-a', () => blockHouse(TEAL, CREAM, TOMATO, 'A')], ['block-house-b', () => blockHouse(GOLD, PINK, BLUE, 'B')], ['block-house-c', () => blockHouse(PLUM, GOLD, TEAL, 'C')], ['block-castle', blockCastle], ['block-gate', blockGate],
  ['fort-roof', fortRoof], ['book-ramp', bookRamp], ['book-landing', bookLanding], ['ruler-ramp', rulerRamp], ['sleeping-cat', sleepingCat],
  ...[30, 38, 60, 72, 76, 96].map(gateSign),
];
