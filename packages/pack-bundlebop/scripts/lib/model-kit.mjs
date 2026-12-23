/** Builds low-poly models from tapered boxes, turned shapes and pixel letters. All sizes are metres, Y is up, the front is +Z. */
import { hexToRgba } from '../../../../scripts/lib/gltf-builder.mjs';

const mul = (a, b) => {
  const r = new Array(12).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) r[i * 4 + j] = a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + (j === 3 ? a[i * 4 + 3] : 0);
  return r;
};
const apply = (m, [x, y, z]) => [0, 4, 8].map((i) => m[i] * x + m[i + 1] * y + m[i + 2] * z + m[i + 3]);
/** Move, then turn around Y, X and Z, then scale. */
const pose = (x, y, z, { rx = 0, ry = 0, rz = 0, s = 1 } = {}) => {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)];
  const [a, b, c] = Array.isArray(s) ? s : [s, s, s];
  return [
    (cy * cz + sy * sx * sz) * a, (-cy * sz + sy * sx * cz) * b, sy * cx * c, x,
    cx * sz * a, cx * cz * b, -sx * c, y,
    (-sy * cz + cy * sx * sz) * a, (sy * sz + cy * sx * cz) * b, cy * cx * c, z,
  ];
};

const FONT = {
  A: '01110100011111110001 10001', B: '11110100011111010001 11110', C: '01111100001000010000 01111', D: '11110100011000110001 11110', E: '11111100001111010000 11111',
  F: '11111100001111010000 10000', G: '01111100001001110001 01111', H: '10001100011111110001 10001', I: '11111001000010000100 11111', J: '00111000010000110001 01110',
  K: '10001100101110010010 10001', L: '10000100001000010000 11111', M: '10001110111010110001 10001', N: '10001110011010110011 10001', O: '01110100011000110001 01110',
  P: '11110100011111010000 10000', Q: '01110100011010110010 01101', R: '11110100011111010010 10001', S: '01111100000111000001 11110', T: '11111001000010000100 00100',
  U: '10001100011000110001 01110', V: '10001100011000101010 00100', W: '10001100011010111011 10001', X: '10001010100010001010 10001', Y: '10001010100010000100 00100',
  Z: '11111000100010001000 11111', 0: '01110100111010111001 01110', 1: '00100011000010000100 01110', 2: '11110000010111010000 11111', 3: '11110000010111000001 11110',
  4: '10010100101111100010 00010', 6: '01110100001111010001 01110', 7: '11111000100010001000 01000', 9: '01111100010111100001 01110', 8: '01110100010111010001 01110',
  5: '11111100001111000001 11110', '&': '01100100100110110010 01101', '+': '00000001000111000100 00000', ' ': '00000000000000000000 00000',
};

export class Kit {
  parts = new Map();
  limbs = new Map([['Body', [0, 0, 0]]]);
  #matrix = pose(0, 0, 0);
  #limb = 'Body';

  /** Runs `fn` with everything moved and turned. */
  at(x, y, z, turn, fn) {
    const before = this.#matrix;
    this.#matrix = mul(before, pose(x, y, z, turn));
    fn(this);
    this.#matrix = before;
    return this;
  }

  /** Everything in `fn` belongs to a limb that turns around (x, y, z). Names: Head, LeftArm, RightArm, LeftLeg, RightLeg, with any suffix. */
  limb(name, x, y, z, fn) {
    this.limbs.set(name, apply(this.#matrix, [x, y, z]));
    this.#limb = name;
    fn(this);
    this.#limb = 'Body';
    return this;
  }

  #push(triangles, color, tex, x, y, z, turn) {
    const m = mul(this.#matrix, pose(x, y, z, turn));
    const key = `${this.#limb}|${color}|${tex ?? ''}`;
    if (!this.parts.has(key)) this.parts.set(key, { limb: this.#limb, color, tex, positions: [] });
    const out = this.parts.get(key).positions;
    for (const t of triangles) {
      const [a, b, c] = t.map((p) => apply(m, p));
      const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
      if (Math.hypot(...n) < 1e-9) continue;
      out.push(...a, ...b, ...c);
    }
    return this;
  }

  /** Box that stands on (x, y, z). `tx` and `tz` scale its top, `skip` leaves out faces: t b l r f k (back). */
  box(w, h, d, x, y, z, color, { tx = 1, tz = 1, skip = '', tex, ...turn } = {}) {
    const [a, b, c, e] = [w / 2, d / 2, (w / 2) * tx, (d / 2) * tz];
    const lo = [[-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b]];
    const hi = [[-c, h, -e], [c, h, -e], [c, h, e], [-c, h, e]];
    const faces = { t: [hi[3], hi[2], hi[1], hi[0]], b: [lo[0], lo[1], lo[2], lo[3]], f: [lo[3], lo[2], hi[2], hi[3]], k: [lo[1], lo[0], hi[0], hi[1]], r: [lo[2], lo[1], hi[1], hi[2]], l: [lo[0], lo[3], hi[3], hi[0]] };
    const tris = Object.entries(faces).filter(([k]) => !skip.includes(k)).flatMap(([, [p, q, r, s]]) => [[p, q, r], [p, r, s]]);
    return this.#push(tris, color, tex, x, y, z, turn);
  }

  /** Turned shape: `profile` is a list of [radius, height] from bottom to top. */
  lathe(profile, x, y, z, color, { n = 8, tex, ...turn } = {}) {
    const ring = ([r, h]) => Array.from({ length: n }, (_, i) => { const a = ((i + 0.5) / n) * Math.PI * 2; return [Math.sin(a) * r, h, Math.cos(a) * r]; });
    const tris = [];
    const cap = (p, up) => { if (p[0] < 1e-6) return; const r = ring(p); for (let i = 1; i < n - 1; i++) tris.push(up ? [r[0], r[i], r[i + 1]] : [r[0], r[i + 1], r[i]]); };
    cap(profile[0], false);
    cap(profile.at(-1), true);
    for (let k = 1; k < profile.length; k++) {
      const [lo, hi] = [ring(profile[k - 1]), ring(profile[k])];
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; tris.push([lo[i], lo[j], hi[j]], [lo[i], hi[j], hi[i]]); }
    }
    return this.#push(tris, color, tex, x, y, z, turn);
  }

  cyl(top, bottom, h, x, y, z, color, options) { return this.lathe([[bottom, 0], [top, h]], x, y, z, color, options); }

  /** Coarse ball around (x, y, z). */
  ball(r, x, y, z, color, { rings = 5, n = 8, sx = 1, sy = 1, sz = 1, ...turn } = {}) {
    const profile = Array.from({ length: rings + 1 }, (_, i) => { const a = (i / rings) * Math.PI; return [i === 0 || i === rings ? 0 : Math.sin(a) * r, -Math.cos(a) * r]; });
    return this.lathe(profile, x, y, z, color, { n, ...turn, s: [sx, sy, sz] });
  }

  /** Flat outline [x, y] (counter-clockwise, convex) pulled out along Z, centred on z. */
  prism(outline, depth, x, y, z, color, { tex, ...turn } = {}) {
    const [f, k] = [depth / 2, -depth / 2].map((zz) => outline.map(([px, py]) => [px, py, zz]));
    const tris = [];
    for (let i = 1; i < outline.length - 1; i++) tris.push([f[0], f[i], f[i + 1]], [k[0], k[i + 1], k[i]]);
    outline.forEach((_, i) => { const j = (i + 1) % outline.length; tris.push([f[i], k[i], k[j]], [f[i], k[j], f[j]]); });
    return this.#push(tris, color, tex, x, y, z, turn);
  }

  /** Pixel letters of height `h`, centred on x, standing on y, facing +Z. */
  text(string, h, x, y, z, color, turn = {}) {
    const px = h / 5;
    const width = (string.length * 6 - 1) * px;
    const tris = [];
    [...string.toUpperCase()].forEach((ch, i) => {
      const bits = (FONT[ch] ?? FONT[' ']).replace(' ', '');
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 5; col++) {
          if (bits[row * 5 + col] !== '1') continue;
          let end = col;
          while (end < 4 && bits[row * 5 + end + 1] === '1') end++;
          const [x0, x1, y0, y1] = [(i * 6 + col) * px - width / 2, (i * 6 + end + 1) * px - width / 2, (4 - row) * px, (5 - row) * px];
          tris.push([[x0, y0, 0], [x1, y0, 0], [x1, y1, 0]], [[x0, y0, 0], [x1, y1, 0], [x0, y1, 0]]);
          col = end;
        }
      }
    });
    return this.#push(tris, color, undefined, x, y, z, turn);
  }

  get triangles() { let n = 0; for (const p of this.parts.values()) n += p.positions.length / 9; return n; }

  bounds() {
    const [lo, hi] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const p of this.parts.values()) p.positions.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
    return { lo, hi, size: hi.map((v, i) => v - lo[i]) };
  }

  /** GLTF file. With `sizeM` the longest side gets that length and the middle moves to the origin, as items need it. */
  toGltf(name, sizeM, generator = 'bundlebop generator') {
    const { lo, hi, size } = this.bounds();
    const scale = sizeM ? sizeM / Math.max(...size) : 1;
    // Fractions of two leave the end of each number empty, which halves the packed size of the files.
    const grid = !sizeM ? 512 : sizeM < 0.4 ? 8192 : 2048;
    const middle = sizeM ? lo.map((v, i) => (v + hi[i]) / 2) : [0, 0, 0];
    const chunks = [], bufferViews = [], accessors = [], materials = [], meshes = [], nodes = [{ name, children: [] }];
    let byteOffset = 0;
    for (const [limb, pivot] of this.limbs) {
      const own = [...this.parts.values()].filter((p) => p.limb === limb && p.positions.length);
      if (!own.length) continue;
      const primitives = own.map((p) => {
        const data = Float32Array.from(p.positions, (v, i) => Math.round((v - pivot[i % 3]) * scale * grid) / grid);
        const [min, max] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
        data.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3], v); max[i % 3] = Math.max(max[i % 3], v); });
        const buffer = Buffer.from(data.buffer);
        bufferViews.push({ buffer: 0, byteOffset, byteLength: buffer.length, target: 34962 });
        byteOffset += buffer.length;
        chunks.push(buffer);
        accessors.push({ bufferView: bufferViews.length - 1, componentType: 5126, count: data.length / 3, type: 'VEC3', min, max });
        const material = p.tex ? `tex:${p.tex}:${p.color}` : p.color;
        let index = materials.findIndex((m) => m.name === material);
        if (index < 0) index = materials.push({ name: material, pbrMetallicRoughness: { baseColorFactor: hexToRgba(p.color), metallicFactor: 0, roughnessFactor: 0.88 } }) - 1;
        return { attributes: { POSITION: accessors.length - 1 }, material: index, mode: 4 };
      });
      meshes.push({ name: `${name}_${limb}`, primitives });
      nodes[0].children.push(nodes.length);
      nodes.push({ name: limb, mesh: meshes.length - 1, translation: pivot.map((v, i) => (v - middle[i]) * scale) });
    }
    const all = Buffer.concat(chunks);
    return {
      asset: { version: '2.0', generator, copyright: 'CC0-1.0 Original work by the Bundlebop contributors' },
      scene: 0, scenes: [{ nodes: [0] }], nodes, meshes, materials, accessors, bufferViews,
      buffers: [{ byteLength: all.length, uri: `data:application/octet-stream;base64,${all.toString('base64')}` }],
    };
  }
}
export const kit = () => new Kit();
