/** The people of Bundlebop: blocky figures with a face, hair, clothes, hands and shoes, and limbs that move. */
import { kit } from '../lib/model-kit.mjs';

const INK = '#2b2a3d', CREAM = '#fff4dc', TOMATO = '#e8553d', GOLD = '#f4b32e', TEAL = '#1f9e96', PLUM = '#7a4b8f', PINK = '#f58fb0', DUSK = '#7f9fd1', LEAF = '#5fae57', WOOD = '#b9824f';
const SKIN = { fair: ['#f3c9a5', '#e0a583', '#ee9c8a'], tan: ['#d99f6e', '#bd8050', '#d67d63'], brown: ['#9c6442', '#7d4c31', '#a9553f'], deep: ['#6f452f', '#573322', '#8a4236'] };

const HAIR = {
  crop: (k, c) => k.box(0.31, 0.09, 0.29, 0, 0.31, -0.01, c, { tx: 0.86, tz: 0.86 }).box(0.31, 0.2, 0.08, 0, 0.14, -0.11, c).box(0.04, 0.13, 0.17, -0.145, 0.2, -0.04, c).box(0.04, 0.13, 0.17, 0.145, 0.2, -0.04, c).box(0.29, 0.05, 0.03, 0, 0.285, 0.125, c),
  bob: (k, c) => HAIR.crop(k, c).box(0.05, 0.25, 0.2, -0.155, 0.06, -0.03, c).box(0.05, 0.25, 0.2, 0.155, 0.06, -0.03, c).box(0.32, 0.27, 0.07, 0, 0.04, -0.125, c).box(0.29, 0.05, 0.03, 0, 0.25, 0.13, c),
  bun: (k, c) => HAIR.crop(k, c).ball(0.09, 0, 0.42, -0.08, c, { rings: 4, n: 6 }),
  tails: (k, c) => HAIR.crop(k, c).box(0.08, 0.22, 0.08, -0.21, 0.03, -0.05, c, { tx: 0.7, rz: -0.25 }).box(0.08, 0.22, 0.08, 0.21, 0.03, -0.05, c, { tx: 0.7, rz: 0.25 }).box(0.06, 0.04, 0.09, -0.18, 0.24, -0.05, TOMATO).box(0.06, 0.04, 0.09, 0.18, 0.24, -0.05, TOMATO),
  long: (k, c) => HAIR.crop(k, c).box(0.33, 0.42, 0.08, 0, -0.12, -0.13, c, { tx: 0.95 }).box(0.05, 0.3, 0.14, -0.15, 0.0, -0.05, c).box(0.05, 0.3, 0.14, 0.15, 0.0, -0.05, c),
  curls: (k, c) => { for (const [x, y, z, r] of [[-0.11, 0.33, 0.04, 0.1], [0.11, 0.33, 0.04, 0.1], [0, 0.38, -0.03, 0.12], [-0.14, 0.24, -0.07, 0.1], [0.14, 0.24, -0.07, 0.1], [0, 0.25, -0.13, 0.13]]) k.ball(r, x, y, z, c, { rings: 4, n: 6 }); return k; },
  ring: (k, c) => k.box(0.31, 0.11, 0.1, 0, 0.1, -0.11, c).box(0.035, 0.1, 0.17, -0.148, 0.12, -0.04, c).box(0.035, 0.1, 0.17, 0.148, 0.12, -0.04, c),
};
const HAT = {
  cap: (k, c) => k.box(0.32, 0.1, 0.3, 0, 0.3, -0.01, c, { tx: 0.8, tz: 0.8 }).box(0.26, 0.025, 0.14, 0, 0.3, 0.2, c),
  chef: (k) => k.cyl(0.15, 0.15, 0.09, 0, 0.32, 0, CREAM, { n: 8 }).ball(0.19, 0, 0.47, 0, CREAM, { rings: 4, n: 7, sy: 0.7 }),
  helmet: (k, c) => k.ball(0.19, 0, 0.29, -0.01, c, { rings: 5, n: 8, sy: 0.85 }).box(0.36, 0.03, 0.38, 0, 0.27, 0.02, c).box(0.05, 0.05, 0.3, 0, 0.42, -0.01, CREAM),
  straw: (k, c, band) => k.cyl(0.3, 0.3, 0.025, 0, 0.31, 0, c, { n: 10 }).cyl(0.13, 0.17, 0.13, 0, 0.33, 0, c, { n: 10 }).cyl(0.175, 0.178, 0.04, 0, 0.335, 0, band ?? TOMATO, { n: 10 }),
  station: (k, c) => k.cyl(0.19, 0.165, 0.09, 0, 0.31, 0, c, { n: 8 }).box(0.24, 0.02, 0.1, 0, 0.31, 0.19, INK).box(0.06, 0.05, 0.02, 0, 0.33, 0.18, GOLD).cyl(0.168, 0.168, 0.03, 0, 0.3, 0, TOMATO, { n: 8 }),
  beret: (k, c) => k.cyl(0.13, 0.2, 0.07, 0.03, 0.33, 0, c, { n: 8, rz: -0.18 }).box(0.02, 0.05, 0.02, 0.05, 0.4, 0, c),
  scarf: (k, c) => k.box(0.32, 0.12, 0.31, 0, 0.27, -0.01, c, { tx: 0.8, tz: 0.8 }).box(0.33, 0.26, 0.09, 0, 0.05, -0.12, c).box(0.1, 0.07, 0.05, 0, -0.03, 0.1, c),
  top: (k, c, band) => k.cyl(0.24, 0.24, 0.025, 0, 0.31, 0, c, { n: 11 }).cyl(0.17, 0.155, 0.26, 0, 0.33, 0, c, { n: 11 }).cyl(0.162, 0.16, 0.05, 0, 0.335, 0, band ?? TOMATO, { n: 11 }),
  crown: (k, c) => { k.cyl(0.18, 0.17, 0.07, 0, 0.31, 0, c, { n: 10 }); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; k.box(0.08, 0.1, 0.03, Math.sin(a) * 0.165, 0.37, Math.cos(a) * 0.165, c, { ry: a, tx: 0.2 }).ball(0.022, Math.sin(a) * 0.165, 0.48, Math.cos(a) * 0.165, TOMATO, { rings: 3, n: 5 }); } return k; },
  veil: (k, c) => { HAT.straw(k, c, INK).box(0.42, 0.33, 0.02, 0, -0.03, -0.2, '#8d8a99', { tx: 1.1 }).box(0.42, 0.03, 0.02, 0, -0.03, 0.2, '#8d8a99').box(0.02, 0.03, 0.4, -0.2, -0.03, 0, '#8d8a99').box(0.02, 0.03, 0.4, 0.2, -0.03, 0, '#8d8a99'); for (const x of [-0.2, -0.12, 0.12, 0.2]) k.box(0.012, 0.33, 0.012, x, -0.03, 0.2, '#8d8a99'); return k; },
  pirate: (k, c) => k.prism([[-0.3, 0], [0.3, 0], [0.12, 0.2], [-0.12, 0.2]], 0.09, 0, 0.27, 0.12, c).prism([[-0.3, 0], [0.3, 0], [0.12, 0.17], [-0.12, 0.17]], 0.09, 0, 0.27, -0.13, c).box(0.3, 0.08, 0.26, 0, 0.29, 0, c).box(0.1, 0.08, 0.015, 0, 0.32, 0.17, CREAM).box(0.62, 0.025, 0.02, 0, 0.27, 0.168, GOLD),
  bearskin: (k, c) => k.lathe([[0.17, 0], [0.2, 0.14], [0.17, 0.32], [0.06, 0.4]], 0, 0.27, 0, c, { n: 9 }).box(0.3, 0.03, 0.02, 0, 0.28, 0.17, GOLD).ball(0.04, 0.12, 0.6, 0.1, TOMATO, { rings: 3, n: 5 }),
  wizard: (k, c) => k.cyl(0.31, 0.31, 0.025, 0, 0.3, 0, c, { n: 11 }).lathe([[0.18, 0], [0.11, 0.24], [0.03, 0.46]], 0, 0.32, 0, c, { n: 9, rz: 0.08 }).cyl(0.183, 0.186, 0.05, 0, 0.32, 0, GOLD, { n: 9 }).box(0.07, 0.07, 0.02, -0.02, 0.45, 0.135, GOLD, { rz: 0.78, rx: -0.3 }),
  space: (k, c) => { k.box(0.4, 0.38, 0.06, 0, 0, -0.17, c).box(0.06, 0.38, 0.32, -0.2, 0, 0, c).box(0.06, 0.38, 0.32, 0.2, 0, 0, c).box(0.44, 0.07, 0.4, 0, 0.36, -0.01, c, { tx: 0.8, tz: 0.8 }).box(0.38, 0.05, 0.05, 0, 0.31, 0.16, TOMATO); return k.box(0.02, 0.14, 0.02, 0.2, 0.42, -0.06, INK).ball(0.03, 0.2, 0.57, -0.06, TOMATO, { rings: 3, n: 5 }); },
  tiara: (k, c) => k.box(0.3, 0.035, 0.03, 0, 0.29, 0.13, c).prism([[-0.06, 0], [0.06, 0], [0, 0.09]], 0.02, 0, 0.32, 0.13, c),
  turnip: (k) => k.ball(0.14, 0, 0.41, 0, PINK, { rings: 4, n: 6 }).box(0.03, 0.14, 0.03, 0, 0.52, 0, LEAF, { rz: 0.3 }).box(0.03, 0.14, 0.03, 0, 0.52, 0, LEAF, { rz: -0.3 }),
};

/** One person, 1.6 m in design space. The file is scaled to the real size later. */
/** Brow angle and mouth. The look of a person decides which one it gets, so it stays the same in every build. */
const MOODS = [{ brow: 0, mouth: 'smile' }, { brow: 0.14, mouth: 'plain' }, { brow: -0.05, mouth: 'smile' }, { brow: 0, mouth: 'open' }, { brow: 0.08, mouth: 'smile' }];

export function person({ skin = 'fair', hair = 'crop', hairColor = '#33291f', hat, hatColor = TOMATO, width = 1, coat, coat2, sleeves = 'long', legs = 'trousers', legColor = '#4a5374', shoes = '#3a3138', eyes = 'open', lips, face, body, carryL, carryR, back, legLength = 1 }) {
  const k = kit();
  const [flesh, shade, blush] = SKIN[skin];
  const hipY = 0.72 * legLength;
  const up = hipY - 0.72;
  const [w, d] = [0.38 * width, 0.21 * (0.6 + width * 0.4)];
  const second = coat2 ?? coat;
  k.at(0, up, 0, {}, () => {
    k.box(w * 0.9, 0.12, d, 0, 0.7, 0, legs === 'skirt' ? legColor : legColor, { tx: 1.02 });
    k.box(w * 0.92, 0.42, d * 1.02, 0, 0.79, 0, coat, { tx: width > 1.15 ? 0.86 : 1.12, tz: 0.92 });
    k.box(0.11, 0.09, 0.11, 0, 1.2, 0, flesh);
    if (legs === 'skirt') k.box(w * 1.2, 0.34, d * 1.35, 0, 0.42, 0, legColor, { tx: 0.76, tz: 0.76 });
    body?.(k, { w, d, second, flesh });
    back?.(k);
  });
  const mood = MOODS[[...`${coat}${hair}${skin}`].reduce((sum, c) => sum + c.charCodeAt(0), 0) % MOODS.length];
  k.limb('Head', 0, 1.25 + up, 0, () => k.at(0, 1.25 + up, 0, {}, () => {
    k.box(0.235, 0.12, 0.225, 0, 0.01, 0, flesh, { tx: 1.18, tz: 1.12 });
    k.box(0.28, 0.2, 0.255, 0, 0.13, 0, flesh);
    k.box(0.03, 0.07, 0.06, -0.152, 0.13, 0, shade).box(0.03, 0.07, 0.06, 0.152, 0.13, 0, shade);
    k.box(0.045, 0.055, 0.04, 0, 0.12, 0.14, shade, { tx: 0.5, tz: 0.4 });
    for (const x of [-0.068, 0.068]) {
      if (eyes === 'open') k.box(0.034, 0.052, 0.012, x, 0.175, 0.129, INK).box(0.012, 0.016, 0.006, x + 0.008, 0.203, 0.137, '#ffffff');
      else k.box(0.05, 0.012, 0.012, x, 0.19, 0.129, INK);
      k.box(0.056, 0.012, 0.012, x, 0.246, 0.129, hairColor, { rz: Math.sign(x) * mood.brow });
      k.box(0.05, 0.03, 0.006, x * 1.45, 0.115, 0.129, blush);
    }
    if (mood.mouth === 'smile') for (const s of [-1, 1]) k.box(0.044, 0.014, 0.01, s * 0.018, 0.064, 0.126, lips ?? shade, { rz: s * 0.42 });
    else if (mood.mouth === 'open') k.box(0.036, 0.032, 0.01, 0, 0.052, 0.126, lips ?? shade);
    else k.box(0.06, 0.014, 0.01, 0, 0.065, 0.126, lips ?? shade);
    if (hair !== 'none') HAIR[hair](k, hairColor);
    if (hat) HAT[hat](k, hatColor);
    face?.(k);
  }));
  const shoulder = 1.17 + up;
  for (const [name, side, carry] of [['LeftArm', -1, carryL], ['RightArm', 1, carryR]]) {
    const x = side * (w * 0.5 + 0.055);
    k.limb(name, x, shoulder, 0, () => k.at(x, shoulder, 0, { rz: side * 0.1 }, () => {
      k.box(0.1, 0.27, 0.12, 0, -0.25, 0, sleeves === 'none' ? flesh : coat, { tx: 1.08, tz: 1.1 });
      k.box(0.082, 0.24, 0.095, 0, -0.47, 0.01, sleeves === 'long' ? coat : flesh, { tx: 1.1, tz: 1.1 });
      if (sleeves === 'long') k.box(0.09, 0.03, 0.102, 0, -0.475, 0.01, second);
      k.box(0.078, 0.1, 0.1, 0, -0.565, 0.015, flesh).box(0.03, 0.06, 0.035, -side * 0.045, -0.54, 0.05, flesh);
      carry?.(k);
    }));
  }
  for (const [name, side] of [['LeftLeg', -1], ['RightLeg', 1]]) {
    const x = side * w * 0.24;
    k.limb(name, x, hipY, 0, () => k.at(x, hipY, 0, { s: [1, legLength, 1] }, () => {
      const bare = legs !== 'trousers';
      k.box(0.13, 0.36, 0.15, 0, -0.36, 0, bare && legs === 'skirt' ? flesh : legColor, { tx: 1.12, tz: 1.12 });
      k.box(0.105, 0.3, 0.125, 0, -0.64, 0, bare ? flesh : legColor, { tx: 1.14, tz: 1.14 });
      if (bare) k.box(0.115, 0.1, 0.135, 0, -0.64, 0, CREAM);
      k.box(0.125, 0.075, 0.25, 0, -0.71, 0.045, shoes, { tz: 0.72, tx: 0.9 }).box(0.135, 0.022, 0.265, 0, -0.722, 0.045, INK);
    }));
  }
  return k;
}

// Clothes
export const buttons = (color, n = 3) => (k) => { for (let i = 0; i < n; i++) k.box(0.024, 0.024, 0.01, 0, 0.86 + i * 0.1, 0.11, color); };
export const suit = (tie, shirt = CREAM) => (k, { second }) => { k.box(0.12, 0.26, 0.012, 0, 0.94, 0.103, shirt, { tx: 1.4 }).box(0.036, 0.2, 0.012, 0, 0.97, 0.112, tie, { tx: 0.6 }).box(0.07, 0.24, 0.016, -0.09, 0.95, 0.108, second, { rz: -0.16 }).box(0.07, 0.24, 0.016, 0.09, 0.95, 0.108, second, { rz: 0.16 }).box(0.05, 0.02, 0.012, 0.12, 0.92, 0.112, CREAM); };
export const apron = (color, motif) => (k, { w }) => { k.box(w * 0.8, 0.5, 0.02, 0, 0.55, 0.13, color, { tx: 0.86 }).box(w * 0.55, 0.16, 0.02, 0, 1.0, 0.118, color).box(0.03, 0.16, 0.02, -w * 0.25, 1.1, 0.11, color).box(0.03, 0.16, 0.02, w * 0.25, 1.1, 0.11, color).box(0.14, 0.1, 0.015, 0, 0.72, 0.142, motif); };
export const stripes = (color) => (k, { w, d }) => { for (const y of [0.85, 0.96, 1.07]) k.box(w * 0.98 + (y - 0.79) * 0.1, 0.045, d * 1.04, 0, y, 0, color); };
export const bib = (color) => (k, { w }) => { k.box(w * 0.66, 0.24, 0.02, 0, 0.82, 0.112, color).box(0.045, 0.2, 0.02, -w * 0.28, 1.02, 0.108, color).box(0.045, 0.2, 0.02, w * 0.28, 1.02, 0.108, color).box(0.03, 0.03, 0.012, -w * 0.25, 1.02, 0.122, GOLD).box(0.03, 0.03, 0.012, w * 0.25, 1.02, 0.122, GOLD).box(0.12, 0.08, 0.012, 0, 0.88, 0.124, '#ffffff'); };
export const collar = (color, bow) => (k) => { k.box(0.26, 0.05, 0.24, 0, 1.17, 0, color, { tx: 0.7, tz: 0.8 }).box(0.05, 0.12, 0.012, -0.06, 1.06, 0.106, color, { rz: 0.5 }).box(0.05, 0.12, 0.012, 0.06, 1.06, 0.106, color, { rz: -0.5 }); if (bow) k.box(0.13, 0.06, 0.03, 0, 1.07, 0.115, bow).box(0.035, 0.05, 0.035, 0, 1.075, 0.118, INK); };
export const shawl = (color) => (k) => k.box(0.46, 0.14, 0.27, 0, 1.06, 0, color, { tx: 0.62, tz: 0.72 }).box(0.05, 0.05, 0.02, 0, 1.08, 0.13, GOLD);
export const vest = (color) => (k, { w }) => k.box(w * 1.02, 0.34, 0.235, 0, 0.84, 0, color, { tx: 1.08, tz: 0.94 }).box(w * 1.03, 0.035, 0.24, 0, 0.92, 0, CREAM).box(0.02, 0.32, 0.012, 0, 0.85, 0.12, INK);
export const backpack = (color) => (k) => k.box(0.28, 0.34, 0.13, 0, 0.84, -0.17, color, { tx: 0.9 }).box(0.2, 0.13, 0.04, 0, 0.86, -0.25, color).box(0.28, 0.04, 0.135, 0, 1.08, -0.17, CREAM).box(0.04, 0.36, 0.02, -0.12, 0.84, 0.105, color).box(0.04, 0.36, 0.02, 0.12, 0.84, 0.105, color);
// Things in the hand; the hand is at y = -0.56
const briefcase = (color) => (k) => k.box(0.08, 0.22, 0.32, 0, -0.84, 0.02, color).box(0.03, 0.05, 0.12, 0, -0.62, 0.02, INK).box(0.085, 0.03, 0.04, 0, -0.68, 0.18, GOLD);
export const basket = (k) => k.box(0.2, 0.15, 0.28, 0, -0.82, 0.04, WOOD, { tx: 1.2, tz: 1.2 }).box(0.02, 0.16, 0.02, 0, -0.68, -0.08, WOOD, { rx: 0.35 }).box(0.02, 0.16, 0.02, 0, -0.68, 0.16, WOOD, { rx: -0.35 }).ball(0.07, -0.03, -0.67, 0.0, TOMATO, { rings: 4, n: 6 }).ball(0.07, 0.03, -0.67, 0.1, GOLD, { rings: 4, n: 6 }).box(0.05, 0.2, 0.05, 0.05, -0.7, 0.14, '#e9c48c', { rx: 0.3 });
export const broom = (k) => k.box(0.03, 1.15, 0.03, 0, -1.02, 0.09, WOOD).box(0.22, 0.17, 0.08, 0, -1.14, 0.09, GOLD, { tx: 0.45, tz: 0.6 });
const tray = (k) => k.cyl(0.24, 0.2, 0.03, 0, -0.5, 0.26, '#cfd6e6', { n: 10 }).cyl(0.15, 0.13, 0.05, 0, -0.47, 0.26, WOOD, { n: 8 }).ball(0.13, 0, -0.42, 0.26, GOLD, { rings: 4, n: 8, sy: 0.6 });
export const flag = (color) => (k) => k.box(0.02, 0.5, 0.02, 0, -0.62, 0.08, WOOD).box(0.02, 0.18, 0.26, 0, -0.32, 0.2, color);
const whistle = (k) => k.box(0.05, 0.03, 0.05, 0, -0.52, 0.09, GOLD);

export const glasses = (color = INK) => (k) => { for (const x of [-0.068, 0.068]) k.box(0.085, 0.012, 0.012, x, 0.235, 0.14, color).box(0.085, 0.012, 0.012, x, 0.165, 0.14, color).box(0.012, 0.07, 0.012, x - 0.038, 0.17, 0.14, color).box(0.012, 0.07, 0.012, x + 0.038, 0.17, 0.14, color); k.box(0.05, 0.012, 0.012, 0, 0.215, 0.14, color); };
export const moustache = (color) => (k) => k.box(0.075, 0.035, 0.02, -0.038, 0.085, 0.13, color, { rz: 0.2 }).box(0.075, 0.035, 0.02, 0.038, 0.085, 0.13, color, { rz: -0.2 });
export const beard = (color) => (k) => { moustache(color)(k); k.box(0.24, 0.12, 0.06, 0, -0.05, 0.1, color, { tx: 1.05 }); };

/** [id, name, size in cm, points, sound, model, extra tags] */
export const PEOPLE = [
  ['baker', 'Baker', 110, 130, 'soft', () => person({ width: 1.2, coat: '#fbf3e4', coat2: '#e7d9c0', legColor: '#8b93ad', hat: 'chef', hair: 'ring', hairColor: '#7a5638', face: moustache('#7a5638'), body: apron('#ffffff', GOLD), carryR: (k) => k.box(0.06, 0.4, 0.06, 0, -0.76, 0.1, '#e2b36f', { rx: 0.5 }) })],
  ['gardener', 'Gardener', 110, 130, 'soft', () => person({ skin: 'brown', coat: '#e9dcb7', legs: 'trousers', legColor: '#5f86b5', shoes: LEAF, hat: 'straw', hatColor: '#e7cf8d', hair: 'crop', body: bib('#5f86b5'), carryR: broom })],
  ['tuba-player', 'Tuba Player', 115, 140, 'metal', () => person({ skin: 'tan', width: 1.15, coat: TOMATO, coat2: GOLD, legColor: INK, hat: 'station', hatColor: TOMATO, body: buttons(GOLD, 4) }).at(0.1, 0.8, 0.2, {}, (k) => k.lathe([[0.05, 0], [0.09, 0.3], [0.13, 0.5], [0.3, 0.72], [0.31, 0.76]], 0.12, 0.05, 0, GOLD, { n: 8, rz: -0.35 }).cyl(0.05, 0.05, 0.42, -0.14, 0, 0.02, GOLD, { n: 6 }).cyl(0.05, 0.05, 0.3, -0.02, -0.02, 0, GOLD, { n: 6, rz: 1.57 }))],
  ['shopper', 'Shopper', 108, 125, 'soft', () => person({ skin: 'tan', coat: PINK, legs: 'skirt', legColor: PLUM, hair: 'bun', hairColor: '#2d2630', lips: '#c44a4a', shoes: TOMATO, body: buttons(CREAM), carryR: basket })],
  ['shopkeeper', 'Shopkeeper', 112, 130, 'soft', () => person({ skin: 'fair', coat: '#cfe3d8', legs: 'skirt', legColor: '#39576f', hair: 'none', hat: 'scarf', hatColor: TEAL, lips: '#c44a4a', body: apron(TOMATO, CREAM) })],
  ['commuter', 'Commuter', 114, 135, 'soft', () => person({ coat: '#46506e', coat2: '#39415c', legColor: '#39415c', hair: 'crop', body: suit(TOMATO), carryR: briefcase('#8c5a35') })],
  ['commuter-2', 'Late Commuter', 112, 135, 'soft', () => person({ skin: 'deep', coat: '#b8865a', coat2: '#94673f', legs: 'skirt', legColor: '#3d4560', hair: 'long', hairColor: '#231c1c', lips: '#b1443f', body: suit(TEAL, '#e8eefb'), carryL: briefcase(PLUM) })],
  ['station-guard', 'Station Guard', 116, 150, 'soft', () => person({ skin: 'brown', width: 1.05, coat: '#2f5d8a', coat2: GOLD, legColor: '#27466a', hat: 'station', hatColor: '#2f5d8a', body: buttons(GOLD, 4), carryR: flag(LEAF) })],
  ['grandpa', 'Grandpa', 104, 120, 'soft', () => person({ width: 1.05, coat: '#a9764a', legColor: '#6b6f7d', hair: 'ring', hairColor: '#e8e8ea', eyes: 'closed', face: (k) => { beard('#e8e8ea')(k); glasses('#6b5a4a')(k); }, body: vest('#7d9a6a'), carryR: (k) => k.box(0.03, 0.66, 0.03, 0, -1.18, 0.1, '#6d4326').box(0.03, 0.03, 0.12, 0, -0.54, 0.07, '#6d4326') })],
  ['grandma', 'Grandma', 100, 120, 'soft', () => person({ skin: 'tan', coat: '#9d7fc0', legs: 'skirt', legColor: '#6b5a8c', hair: 'bun', hairColor: '#dcdce2', eyes: 'closed', face: glasses(TOMATO), body: shawl(PINK), carryL: basket })],
  ['builder', 'Road Builder', 116, 140, 'soft', () => person({ skin: 'tan', width: 1.2, coat: '#e07b32', legColor: '#5a6a86', hat: 'helmet', hatColor: GOLD, face: beard('#4a3527'), body: vest('#f2d13c'), carryR: (k) => k.box(0.035, 0.7, 0.035, 0, -0.9, 0.1, WOOD).box(0.16, 0.2, 0.03, 0, -1.08, 0.1, '#8f98ac', { tx: 0.9 }) })],
  ['post-lady', 'Post Lady', 112, 135, 'soft', () => person({ skin: 'brown', coat: '#d8553f', coat2: CREAM, legColor: '#3c4462', hair: 'curls', hairColor: '#2a2020', body: buttons(CREAM), back: (k) => k.box(0.12, 0.26, 0.34, 0.27, 0.66, 0, '#c99757').box(0.125, 0.1, 0.35, 0.275, 0.84, 0, '#a77840').box(0.05, 0.56, 0.02, 0, 0.8, 0.112, '#a77840', { rz: 0.6 }), carryL: (k) => k.box(0.02, 0.14, 0.2, 0, -0.66, 0.1, '#ffffff') })],
  ['teacher', 'Teacher', 116, 145, 'soft', () => person({ skin: 'fair', coat: '#6f8f6a', coat2: '#57724f', legColor: '#8b7a63', hair: 'crop', hairColor: '#8a5a34', face: glasses(), body: suit(GOLD), carryR: (k) => k.box(0.05, 0.3, 0.22, 0, -0.76, 0.06, TOMATO).box(0.052, 0.26, 0.2, 0.004, -0.74, 0.07, CREAM) })],
  ['coach', 'Coach', 114, 140, 'soft', () => person({ skin: 'deep', width: 1.12, coat: '#3f7fbf', coat2: CREAM, legs: 'shorts', legColor: '#2d4d7a', hat: 'cap', hatColor: TOMATO, body: (k, o) => { stripes(CREAM)(k, o); }, carryR: whistle })],
  ['pupil-a', 'Pupil Pim', 88, 90, 'soft', () => person({ legLength: 0.72, coat: '#f7f2e8', legs: 'shorts', legColor: '#34507a', hair: 'crop', body: collar('#34507a', TOMATO), back: backpack(TOMATO) })],
  ['pupil-b', 'Pupil Lotte', 88, 90, 'soft', () => person({ legLength: 0.72, skin: 'tan', coat: '#f7f2e8', legs: 'skirt', legColor: '#34507a', hair: 'tails', hairColor: '#7a4a2a', body: collar('#34507a', GOLD), back: backpack(PINK) })],
  ['pupil-c', 'Pupil Ayo', 88, 90, 'soft', () => person({ legLength: 0.72, skin: 'deep', coat: GOLD, legs: 'shorts', legColor: '#4c7a52', hair: 'curls', hairColor: '#241c1c', body: stripes(TOMATO), back: backpack(TEAL) })],
  ['pupil-d', 'Pupil Mei', 88, 90, 'soft', () => person({ legLength: 0.72, coat: TEAL, legs: 'trousers', legColor: '#e6ddc8', hair: 'bob', hairColor: '#241f28', body: bib('#e6ddc8') })],
  ['toddler', 'Toddler', 66, 70, 'soft', () => person({ legLength: 0.5, width: 1.05, coat: PINK, legColor: PINK, hair: 'none', hat: 'turnip', sleeves: 'long', body: buttons(CREAM, 2) })],
  ['jogger', 'Jogger', 112, 150, 'soft', () => person({ skin: 'brown', coat: '#4fc0b0', sleeves: 'none', legs: 'shorts', legColor: INK, shoes: TOMATO, hair: 'crop', face: (k) => k.box(0.31, 0.04, 0.285, 0, 0.255, 0, TOMATO), body: (k, { w, d }) => k.box(w * 1.0, 0.06, d * 1.05, 0, 0.94, 0, CREAM).text('7', 0.12, 0, 1.0, 0.116, CREAM) })],
];

/** People that ride, juggle or walk a dog. They replace the old cone figures under the same IDs. */
export const RIDERS = [
  ['skate-cat', 'Skateboard Cat', 48, 120, 'wood', () => quadruped({ coat: '#5b5670', dark: INK, length: 0.52, height: 0.2, neck: 0.08, headSize: 0.26, ears: 'up', extra: (k) => {
    k.box(0.3, 0.04, 0.86, 0, -0.05, 0, TEAL).box(0.3, 0.04, 0.16, 0, -0.03, 0.48, TEAL, { rx: -0.4 }).box(0.3, 0.04, 0.16, 0, -0.03, -0.48, TEAL, { rx: 0.4 }).box(0.2, 0.05, 0.03, 0, 0.27, 0.27, TOMATO);
    for (const x of [-0.12, 0.12]) for (const z of [-0.3, 0.3]) k.cyl(0.055, 0.055, 0.05, x - 0.025, -0.1, z, GOLD, { n: 8, rz: -Math.PI / 2 });
  } })],
  ['cyclist', 'Late Cyclist', 125, 200, 'metal', () => bicycle(kit(), TEAL).at(0, 0.36, -0.12, { rx: 0.18 }, (k) => rider(k, { coat: GOLD, legColor: '#4a5374', hat: 'helmet', hatColor: TOMATO }))],
  ['stilt-walker', 'Stilt Walker', 200, 300, 'wood', () => figureOn({ coat: PLUM, coat2: GOLD, legColor: GOLD, hat: 'straw', hatColor: INK, hair: 'curls', hairColor: TOMATO, body: stripes(GOLD) }, 1.1, (k) => { for (const [n, x] of [['LeftLegStilt', -0.09], ['RightLegStilt', 0.09]]) k.limb(n, x, 1.82, 0, () => k.box(0.07, 1.1, 0.07, x, 0, 0, WOOD).box(0.12, 0.05, 0.16, x, 1.06, 0.02, TOMATO)); })],
  ['unicycle-juggler', 'Unicycle Juggler', 135, 240, 'plastic', () => figureOn({ skin: 'tan', coat: TEAL, coat2: PINK, legColor: PINK, hair: 'tails', hairColor: '#7a3b25', body: stripes(CREAM) }, 0.34, (k) => { wheel(k, 0.27, 0, 0.27, 0); k.box(0.05, 0.3, 0.05, 0, 0.5, 0, INK); for (const [x, y, c] of [[-0.34, 1.9, TOMATO], [0, 2.25, GOLD], [0.34, 1.95, CREAM]]) k.ball(0.09, x, y, 0.2, c, { rings: 4, n: 7 }); })],
  ['dog-walker', 'Dog Walker', 115, 190, 'soft', () => { const k = person({ skin: 'deep', coat: DUSK, legColor: '#5a4a72', hat: 'beret', hatColor: PLUM, hair: 'crop', body: shawl(GOLD) }); return k.at(0.24, 0, 0.72, {}, () => dogBody(k, WOOD, '#6d4326', 0.72)).box(0.015, 0.015, 0.62, 0.26, 0.56, 0.36, INK, { rx: 0.12 }); }],
  ['kite-runner', 'Kite Runner', 150, 210, 'soft', () => { const k = person({ legLength: 0.8, skin: 'brown', coat: TOMATO, legs: 'shorts', legColor: TEAL, hair: 'curls', hairColor: '#2a2020' }); return k.box(0.012, 1.0, 0.012, 0.3, 0.9, 0.02, INK, { rz: -0.1 }).at(0.42, 1.9, 0.02, { rz: 0.35 }, () => k.prism([[0, -0.34], [0.22, 0.02], [0, 0.24], [-0.22, 0.02]], 0.03, 0, 0, 0, PINK).box(0.02, 0.56, 0.05, 0, -0.33, 0, CREAM).box(0.1, 0.05, 0.03, 0, -0.44, 0, GOLD).box(0.1, 0.05, 0.03, 0.03, -0.56, 0, TEAL)); }],
  ['pie-waiter', 'Pie Waiter', 112, 190, 'ceramic', () => person({ coat: INK, coat2: CREAM, legColor: INK, hair: 'crop', hairColor: '#5d3a22', face: moustache('#5d3a22'), body: suit(TOMATO), carryR: tray })],
];

function wheel(k, r, x, y, z, tyre = INK) {
  return k.at(x, y, z, { rz: Math.PI / 2 }, () => k.cyl(r, r, 0.05, 0, -0.025, 0, tyre, { n: 12 }).cyl(r * 0.8, r * 0.8, 0.054, 0, -0.027, 0, '#d8dce8', { n: 12 }).cyl(r * 0.16, r * 0.16, 0.09, 0, -0.045, 0, GOLD, { n: 6 }));
}
export function bicycle(k, color) {
  wheel(k, 0.3, 0, 0.3, -0.48);
  wheel(k, 0.3, 0, 0.3, 0.48);
  const bar = (len, y, z, rx) => k.box(0.04, len, 0.04, 0, y, z, color, { rx });
  bar(0.5, 0.3, -0.48, 1.35); bar(0.52, 0.3, -0.02, 0.62); bar(0.5, 0.32, 0.0, -0.32); bar(0.46, 0.76, -0.14, 1.52); bar(0.56, 0.3, 0.48, -0.22);
  return k.box(0.16, 0.05, 0.24, 0, 0.84, -0.17, INK, { tx: 0.8 }).box(0.44, 0.035, 0.035, 0, 0.88, 0.36, INK).box(0.08, 0.05, 0.05, -0.2, 0.88, 0.33, TOMATO).box(0.08, 0.05, 0.05, 0.2, 0.88, 0.33, TOMATO).box(0.26, 0.17, 0.2, 0, 0.66, 0.6, WOOD, { tx: 1.15 }).box(0.07, 0.07, 0.03, 0, 0.6, -0.8, TOMATO);
}
function figureOn(look, lift, base) {
  const top = person(look);
  const k = kit();
  base(k);
  return graft(k, top, lift, 1);
}
/** Puts all parts of one model into another one, moved up. */
function graft(k, top, lift, scale) {
  for (const [name, [x, y, z]] of top.limbs) if (name !== 'Body') k.limbs.set(name, [x * scale, y * scale + lift, z * scale]);
  for (const [key, p] of top.parts) k.parts.set(`top|${key}`, { ...p, positions: p.positions.map((v, i) => v * scale + (i % 3 === 1 ? lift : 0)) });
  return k;
}
/** A person on a bicycle: arms forward, legs on the pedals. */
function rider(k, look) {
  const top = person(look);
  const [px, py] = [0, 0.02];
  for (const [key, p] of top.parts) {
    const arm = p.limb.endsWith('Arm'), leg = p.limb.endsWith('Leg');
    const pivot = top.limbs.get(p.limb);
    const a = arm ? -1.0 : leg ? (p.limb === 'LeftLeg' ? -0.75 : -0.25) : 0;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const out = [];
    for (let i = 0; i < p.positions.length; i += 3) {
      let [x, y, z] = p.positions.slice(i, i + 3);
      if (a) { const [dy, dz] = [y - pivot[1], z - pivot[2]]; y = pivot[1] + dy * c - dz * s; z = pivot[2] + dy * s + dz * c; }
      out.push(x + px, y * 0.98 + py + 0.36 - 0.18 + 0.02, z - 0.14);
    }
    k.parts.set(`rider|${key}`, { ...p, limb: p.limb === 'Head' ? 'Head' : 'Body', positions: out });
  }
  const [hx, hy, hz] = top.limbs.get('Head');
  k.limbs.set('Head', [hx, hy + 0.2, hz - 0.14]);
  return k;
}

/** Dog that stands on the ground, one unit long. */
export function dogBody(k, coat, dark, s = 1) {
  return k.at(0, 0, 0, { s }, () => {
    k.box(0.22, 0.2, 0.62, 0, 0.24, 0, coat, { tx: 0.86 }).box(0.225, 0.08, 0.24, 0, 0.37, -0.1, dark, { tx: 0.8 });
    k.box(0.2, 0.2, 0.2, 0, 0.42, 0.36, coat, { tx: 0.86 }).box(0.11, 0.09, 0.14, 0, 0.43, 0.5, CREAM).box(0.05, 0.04, 0.03, 0, 0.5, 0.57, INK);
    for (const x of [-1, 1]) k.box(0.05, 0.17, 0.1, x * 0.11, 0.43, 0.33, dark, { rz: x * 0.15 }).box(0.028, 0.035, 0.012, x * 0.05, 0.53, 0.462, INK);
    k.box(0.21, 0.04, 0.05, 0, 0.42, 0.27, TOMATO).box(0.05, 0.24, 0.05, 0, 0.38, -0.32, dark, { rx: -0.7, tx: 0.5 });
    for (const [x, z] of [[-0.075, 0.23], [0.075, 0.23], [-0.075, -0.24], [0.075, -0.24]]) k.box(0.065, 0.25, 0.075, x, 0, z, coat).box(0.07, 0.05, 0.1, x, 0, z + 0.015, CREAM);
  });
}
/** Dog, cat or other animal with four legs that move. */
export function quadruped({ coat, dark, length = 0.6, height = 0.26, neck = 0.1, headSize = 0.22, muzzle = CREAM, ears = 'drop', tail = 'up', extra }) {
  const k = kit();
  k.box(0.24, 0.22, length, 0, height, 0, coat, { tx: 0.86, tz: 0.96 });
  const [hy, hz] = [height + neck + 0.06, length / 2 + 0.06];
  k.box(0.13, neck + 0.12, 0.13, 0, height + 0.08, length / 2 - 0.05, coat, { rx: 0.3 });
  k.limb('Head', 0, hy, hz - 0.05, () => {
    k.box(headSize, headSize * 0.9, headSize * 0.95, 0, hy, hz, coat, { tx: 0.88, tz: 0.9 });
    k.box(headSize * 0.55, headSize * 0.42, 0.1, 0, hy + 0.015, hz + headSize * 0.52, muzzle).box(headSize * 0.24, 0.035, 0.03, 0, hy + headSize * 0.36, hz + headSize * 0.7, INK);
    for (const x of [-1, 1]) {
      k.box(0.03, 0.04, 0.012, x * headSize * 0.27, hy + headSize * 0.5, hz + headSize * 0.475, INK);
      if (ears === 'drop') k.box(0.045, 0.16, 0.09, x * headSize * 0.53, hy + 0.03, hz - 0.02, dark, { rz: x * 0.15 });
      else k.prism([[-0.05, 0], [0.05, 0], [0, 0.1]], 0.03, x * headSize * 0.32, hy + headSize * 0.86, hz - 0.02, dark);
    }
  });
  if (tail === 'up') k.box(0.05, 0.3, 0.05, 0, height + 0.15, -length / 2, dark, { rx: -0.6, tx: 0.6 });
  else k.box(0.05, 0.2, 0.05, 0, height - 0.02, -length / 2 - 0.02, dark, { rx: 0.25 });
  for (const [name, x, z] of [['LeftLegFront', -0.08, 1], ['RightLegFront', 0.08, 1], ['RightLegBack', -0.08, -1], ['LeftLegBack', 0.08, -1]]) {
    const zz = z * (length / 2 - 0.07);
    k.limb(name, x, height + 0.04, zz, () => k.box(0.075, height + 0.04, 0.085, x, 0, zz, coat, { tx: 1.15 }).box(0.08, 0.05, 0.11, x, 0, zz + 0.015, dark));
  }
  extra?.(k, { hy, hz });
  return k;
}
/** Bird on two legs. */
export function bird({ body, wing, beak = GOLD, neck = 0.3, size = 1, legs = 0.14 }) {
  const k = kit();
  k.ball(0.2, 0, legs + 0.16, 0, body, { rings: 5, n: 8, sx: 0.85, sy: 0.85, sz: 1.35 }).box(0.16, 0.05, 0.16, 0, legs + 0.22, -0.28, body, { rx: 0.4 });
  for (const x of [-1, 1]) k.box(0.05, 0.18, 0.32, x * 0.15, legs + 0.09, -0.03, wing, { tx: 0.5, rz: x * 0.12 });
  k.limb('Head', 0, legs + 0.22, 0.17, () => {
    if (neck > 0.1) k.cyl(0.05, 0.08, neck, 0, legs + 0.2, 0.17, body, { n: 6 });
    const y = legs + 0.22 + neck;
    k.ball(0.095, 0, y + 0.02, 0.2, body, { rings: 4, n: 7 }).box(0.07, 0.04, 0.13, 0, y - 0.02, 0.32, beak, { tz: 0.8 });
    for (const x of [-1, 1]) k.box(0.02, 0.03, 0.03, x * 0.085, y + 0.03, 0.23, INK);
  });
  for (const [name, x] of [['LeftLeg', -0.07], ['RightLeg', 0.07]]) k.limb(name, x, legs + 0.05, 0, () => k.box(0.03, legs + 0.05, 0.03, x, 0, 0, beak).box(0.09, 0.02, 0.12, x, 0, 0.04, beak));
  void size;
  return k;
}
