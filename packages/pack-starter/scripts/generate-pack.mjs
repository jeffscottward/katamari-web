#!/usr/bin/env node
/**
 * Deterministic generator for @jeffscottward/katamari-pack-starter:
 * Produces 100% original CC0 low-poly GLTF 2.0 (.gltf with embedded base64 buffers)
 * plus validated JSON manifests for 28 objects (4 size tiers), 1 character, and 1 ball skin.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRiggedCharacterGltf, colliderOf } from '../../../scripts/lib/gltf-builder.mjs';
import { pickupSound } from '../../../scripts/lib/item-sounds.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACK_ROOT = path.resolve(__dirname, '..');

function hexToRgba(hex, alpha = 1) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  // Convert sRGB to linear for glTF 2.0 baseColorFactor
  const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return [toLin(r), toLin(g), toLin(b), alpha];
}

class MeshBuilder {
  constructor() {
    this.parts = [];
  }

  addBox(sx, sy, sz, ox = 0, oy = 0, oz = 0, color = '#ffffff', roughness = 0.72, metallic = 0.05, rotY = 0, rotZ = 0) {
    const hx = sx / 2;
    const hy = sy / 2;
    const hz = sz / 2;
    const faces = [
      // +X
      [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]],
      // -X
      [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]],
      // +Y
      [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]],
      // -Y
      [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]],
      // +Z
      [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]],
      // -Z
      [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]],
    ];
    const tris = [];
    for (const [a, b, c, d] of faces) {
      tris.push([a, b, c], [a, c, d]);
    }
    this._pushTransformed(tris, ox, oy, oz, rotY, rotZ, color, roughness, metallic);
    return this;
  }

  addCylinder(rTop, rBot, height, segs = 10, ox = 0, oy = 0, oz = 0, color = '#ffffff', roughness = 0.7, metallic = 0.05, rotZ = 0, rotY = 0) {
    const hy = height / 2;
    const tris = [];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const ct0 = Math.cos(a0), st0 = Math.sin(a0);
      const ct1 = Math.cos(a1), st1 = Math.sin(a1);
      const b0 = [rBot * ct0, -hy, rBot * st0];
      const b1 = [rBot * ct1, -hy, rBot * st1];
      const t0 = [rTop * ct0, hy, rTop * st0];
      const t1 = [rTop * ct1, hy, rTop * st1];
      if (rBot > 1e-5 && rTop > 1e-5) {
        tris.push([b0, t0, t1], [b0, t1, b1]);
      } else if (rBot > 1e-5) {
        tris.push([b0, [0, hy, 0], b1]);
      } else if (rTop > 1e-5) {
        tris.push([[0, -hy, 0], t0, t1]);
      }
      if (rTop > 1e-5) tris.push([[0, hy, 0], t1, t0]);
      if (rBot > 1e-5) tris.push([[0, -hy, 0], b0, b1]);
    }
    this._pushTransformed(tris, ox, oy, oz, rotY, rotZ, color, roughness, metallic);
    return this;
  }

  addSphere(radius, rings = 6, segs = 10, ox = 0, oy = 0, oz = 0, color = '#ffffff', roughness = 0.65, metallic = 0.05, scaleY = 1) {
    const tris = [];
    const ringPts = [];
    for (let r = 0; r <= rings; r++) {
      const phi = (r / rings) * Math.PI;
      const y = Math.cos(phi) * radius * scaleY;
      const ringR = Math.sin(phi) * radius;
      const pts = [];
      for (let s = 0; s < segs; s++) {
        const th = (s / segs) * Math.PI * 2;
        pts.push([Math.cos(th) * ringR, y, Math.sin(th) * ringR]);
      }
      ringPts.push(pts);
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const sNext = (s + 1) % segs;
        const p00 = ringPts[r][s];
        const p01 = ringPts[r][sNext];
        const p10 = ringPts[r + 1][s];
        const p11 = ringPts[r + 1][sNext];
        if (r > 0) tris.push([p00, p01, p11]);
        if (r < rings - 1) tris.push([p00, p11, p10]);
      }
    }
    this._pushTransformed(tris, ox, oy, oz, 0, 0, color, roughness, metallic);
    return this;
  }

  addTorus(majorR, minorR, majorSegs = 12, minorSegs = 7, ox = 0, oy = 0, oz = 0, color = '#ffffff', roughness = 0.6, metallic = 0.05) {
    const tris = [];
    const grid = [];
    for (let i = 0; i < majorSegs; i++) {
      const u = (i / majorSegs) * Math.PI * 2;
      const cu = Math.cos(u), su = Math.sin(u);
      const ring = [];
      for (let j = 0; j < minorSegs; j++) {
        const v = (j / minorSegs) * Math.PI * 2;
        const cv = Math.cos(v), sv = Math.sin(v);
        const rr = majorR + minorR * cv;
        ring.push([rr * cu, minorR * sv, rr * su]);
      }
      grid.push(ring);
    }
    for (let i = 0; i < majorSegs; i++) {
      const iN = (i + 1) % majorSegs;
      for (let j = 0; j < minorSegs; j++) {
        const jN = (j + 1) % minorSegs;
        const p00 = grid[i][j];
        const p10 = grid[iN][j];
        const p11 = grid[iN][jN];
        const p01 = grid[i][jN];
        tris.push([p00, p10, p11], [p00, p11, p01]);
      }
    }
    this._pushTransformed(tris, ox, oy, oz, 0, 0, color, roughness, metallic);
    return this;
  }

  _pushTransformed(tris, ox, oy, oz, rotY, rotZ, color, roughness, metallic) {
    const cz = Math.cos(rotZ), sz = Math.sin(rotZ);
    const cy = Math.cos(rotY), sy = Math.sin(rotY);
    const xf = ([x, y, z]) => {
      // rotZ then rotY then translate
      const x1 = x * cz - y * sz;
      const y1 = x * sz + y * cz;
      const z1 = z;
      const x2 = x1 * cy + z1 * sy;
      const y2 = y1;
      const z2 = -x1 * sy + z1 * cy;
      return [x2 + ox, y2 + oy, z2 + oz];
    };
    const positions = [];
    const normals = [];
    for (const [a0, b0, c0] of tris) {
      const a = xf(a0), b = xf(b0), c = xf(c0);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz);
      if (len < 1e-8) continue;
      nx /= len; ny /= len; nz /= len;
      positions.push(...a, ...b, ...c);
      normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    }
    if (positions.length === 0) return;
    this.parts.push({ positions, normals, color, roughness, metallic });
  }

  /**
   * Scales & centers the mesh so its max bounding dimension equals `targetSizeM`
   * and its bottom rests cleanly at y = 0 (or centered at y = 0 if centerY = true).
   */
  toGltf(name, targetSizeM, centerY = true) {
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const part of this.parts) {
      for (let i = 0; i < part.positions.length; i += 3) {
        const x = part.positions[i], y = part.positions[i + 1], z = part.positions[i + 2];
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
    }
    const dimX = maxX - minX;
    const dimY = maxY - minY;
    const dimZ = maxZ - minZ;
    const maxDim = Math.max(dimX, dimY, dimZ, 1e-4);
    const scale = targetSizeM / maxDim;
    const cx = (minX + maxX) / 2;
    const cy = centerY ? (minY + maxY) / 2 : minY;
    const cz = (minZ + maxZ) / 2;

    const bufferChunks = [];
    let byteOffset = 0;
    const bufferViews = [];
    const accessors = [];
    const materials = [];
    const primitives = [];

    for (let pIdx = 0; pIdx < this.parts.length; pIdx++) {
      const part = this.parts[pIdx];
      const posArr = new Float32Array(part.positions.length);
      let pMin = [Infinity, Infinity, Infinity];
      let pMax = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < part.positions.length; i += 3) {
        const x = (part.positions[i] - cx) * scale;
        const y = (part.positions[i + 1] - cy) * scale;
        const z = (part.positions[i + 2] - cz) * scale;
        posArr[i] = x; posArr[i + 1] = y; posArr[i + 2] = z;
        if (x < pMin[0]) pMin[0] = x; if (x > pMax[0]) pMax[0] = x;
        if (y < pMin[1]) pMin[1] = y; if (y > pMax[1]) pMax[1] = y;
        if (z < pMin[2]) pMin[2] = z; if (z > pMax[2]) pMax[2] = z;
      }
      const normArr = new Float32Array(part.normals);
      const count = posArr.length / 3;

      const posBuf = Buffer.from(posArr.buffer);
      const posViewIdx = bufferViews.length;
      bufferViews.push({
        buffer: 0,
        byteOffset,
        byteLength: posBuf.byteLength,
        target: 34962,
      });
      bufferChunks.push(posBuf);
      byteOffset += posBuf.byteLength;

      const normBuf = Buffer.from(normArr.buffer);
      const normViewIdx = bufferViews.length;
      bufferViews.push({
        buffer: 0,
        byteOffset,
        byteLength: normBuf.byteLength,
        target: 34962,
      });
      bufferChunks.push(normBuf);
      byteOffset += normBuf.byteLength;

      const posAccIdx = accessors.length;
      accessors.push({
        bufferView: posViewIdx,
        componentType: 5126,
        count,
        type: 'VEC3',
        min: pMin,
        max: pMax,
      });

      const normAccIdx = accessors.length;
      accessors.push({
        bufferView: normViewIdx,
        componentType: 5126,
        count,
        type: 'VEC3',
      });

      const matIdx = materials.length;
      materials.push({
        name: `${name}_mat_${pIdx}`,
        pbrMetallicRoughness: {
          baseColorFactor: hexToRgba(part.color),
          metallicFactor: part.metallic,
          roughnessFactor: part.roughness,
        },
        doubleSided: false,
      });

      primitives.push({
        attributes: {
          POSITION: posAccIdx,
          NORMAL: normAccIdx,
        },
        material: matIdx,
        mode: 4,
      });
    }

    const totalBuf = Buffer.concat(bufferChunks);
    const gltf = {
      asset: {
        version: '2.0',
        generator: '@jeffscottward/katamari-pack-starter procedural low-poly generator',
        copyright: 'CC0-1.0 Original Work by katamari-web contributors',
      },
      scene: 0,
      scenes: [{ name: `${name}_scene`, nodes: [0] }],
      nodes: [{ name, mesh: 0 }],
      meshes: [{ name: `${name}_mesh`, primitives }],
      materials,
      accessors,
      bufferViews,
      buffers: [
        {
          byteLength: totalBuf.byteLength,
          uri: `data:application/octet-stream;base64,${totalBuf.toString('base64')}`,
        },
      ],
    };
    return gltf;
  }
}

const OBJECT_SPECS = [
  // TIER 1: Tiny (2.5 - 9 cm) — pickable right from 12 cm start!
  {
    id: 'thumbtack',
    name: 'Thumbtack',
    category: 'stationery',
    sizeCm: 2.8,
    weightGrams: 2,
    points: 10,
    sfxCategory: 'plastic',
    tags: ['tiny', 'desk', 'stationery'],
    build: () =>
      new MeshBuilder()
        .addCylinder(0.45, 0.55, 0.25, 10, 0, 0.25, 0, '#ef4444', 0.45)
        .addCylinder(0.28, 0.28, 0.28, 10, 0, 0.48, 0, '#f87171', 0.45)
        .addCylinder(0.06, 0.01, 0.5, 8, 0, -0.1, 0, '#cbd5e1', 0.3, 0.8),
  },
  {
    id: 'paperclip',
    name: 'Paperclip',
    category: 'stationery',
    sizeCm: 3.5,
    weightGrams: 1.5,
    points: 10,
    sfxCategory: 'metal',
    tags: ['tiny', 'desk', 'metal'],
    build: () =>
      new MeshBuilder()
        .addBox(0.12, 0.08, 1.0, -0.22, 0, 0, '#94a3b8', 0.25, 0.85)
        .addBox(0.12, 0.08, 0.9, 0.22, 0, 0.05, '#cbd5e1', 0.25, 0.85)
        .addBox(0.48, 0.08, 0.12, 0, 0, 0.5, '#cbd5e1', 0.25, 0.85)
        .addBox(0.36, 0.08, 0.12, -0.04, 0, -0.46, '#94a3b8', 0.25, 0.85)
        .addBox(0.1, 0.08, 0.6, 0.08, 0, -0.12, '#e2e8f0', 0.25, 0.85),
  },
  {
    id: 'dice',
    name: 'Lucky Die',
    category: 'toys',
    sizeCm: 3.2,
    weightGrams: 6,
    points: 15,
    sfxCategory: 'plastic',
    tags: ['tiny', 'game', 'toy'],
    build: () =>
      new MeshBuilder()
        .addBox(1, 1, 1, 0, 0, 0, '#fffbeb', 0.4)
        .addBox(0.22, 0.05, 0.22, 0, 0.51, 0, '#dc2626', 0.4)
        .addBox(0.16, 0.16, 0.05, -0.24, 0.24, 0.51, '#1e293b', 0.5)
        .addBox(0.16, 0.16, 0.05, 0.24, -0.24, 0.51, '#1e293b', 0.5)
        .addBox(0.05, 0.16, 0.16, 0.51, 0.22, -0.22, '#1e293b', 0.5)
        .addBox(0.05, 0.16, 0.16, 0.51, 0, 0, '#1e293b', 0.5)
        .addBox(0.05, 0.16, 0.16, 0.51, -0.22, 0.22, '#1e293b', 0.5),
  },
  {
    id: 'coin',
    name: 'Gold Coin',
    category: 'household',
    sizeCm: 3.4,
    weightGrams: 8,
    points: 20,
    sfxCategory: 'metal',
    tags: ['tiny', 'shiny', 'metal'],
    build: () =>
      new MeshBuilder()
        .addCylinder(0.6, 0.6, 0.14, 12, 0, 0, 0, '#f59e0b', 0.25, 0.85)
        .addCylinder(0.42, 0.42, 0.17, 12, 0, 0, 0, '#fcd34d', 0.2, 0.9),
  },
  {
    id: 'button',
    name: 'Craft Button',
    category: 'household',
    sizeCm: 3.8,
    weightGrams: 3,
    points: 12,
    sfxCategory: 'plastic',
    tags: ['tiny', 'craft'],
    build: () =>
      new MeshBuilder()
        .addCylinder(0.6, 0.6, 0.16, 12, 0, 0, 0, '#38bdf8', 0.45)
        .addCylinder(0.45, 0.45, 0.19, 12, 0, 0, 0, '#7dd3fc', 0.45)
        .addBox(0.09, 0.22, 0.09, -0.14, 0, -0.14, '#0c4a6e', 0.6)
        .addBox(0.09, 0.22, 0.09, 0.14, 0, 0.14, '#0c4a6e', 0.6),
  },
  {
    id: 'marble',
    name: 'Glass Marble',
    category: 'toys',
    sizeCm: 3.6,
    weightGrams: 10,
    points: 15,
    sfxCategory: 'glass',
    tags: ['tiny', 'toy', 'round'],
    build: () =>
      new MeshBuilder()
        .addSphere(0.55, 6, 10, 0, 0, 0, '#10b981', 0.18, 0.1)
        .addTorus(0.42, 0.09, 10, 6, 0, 0, 0, '#6ee7b7', 0.2),
  },
  {
    id: 'candy',
    name: 'Wrapped Candy',
    category: 'food',
    sizeCm: 4.5,
    weightGrams: 8,
    points: 18,
    sfxCategory: 'soft',
    tags: ['tiny', 'sweet', 'food'],
    build: () =>
      new MeshBuilder()
        .addSphere(0.45, 6, 10, 0, 0, 0, '#f43f5e', 0.45, 0.05, 0.72)
        .addCylinder(0.28, 0.06, 0.42, 7, 0.56, 0, 0, '#fda4af', 0.5, 0.05, Math.PI / 2)
        .addCylinder(0.06, 0.28, 0.42, 7, -0.56, 0, 0, '#fda4af', 0.5, 0.05, Math.PI / 2),
  },
  {
    id: 'eraser',
    name: 'Block Eraser',
    category: 'stationery',
    sizeCm: 5.5,
    weightGrams: 18,
    points: 20,
    sfxCategory: 'soft',
    tags: ['tiny', 'desk', 'stationery'],
    build: () =>
      new MeshBuilder()
        .addBox(1.1, 0.36, 0.56, 0, 0, 0, '#f8fafc', 0.85)
        .addBox(0.68, 0.39, 0.59, 0.1, 0, 0, '#2563eb', 0.65)
        .addBox(0.2, 0.39, 0.59, -0.35, 0, 0, '#fb7185', 0.75),
  },
  {
    id: 'lego-brick',
    name: 'Snap Brick',
    category: 'toys',
    sizeCm: 5.2,
    weightGrams: 12,
    points: 22,
    sfxCategory: 'plastic',
    tags: ['tiny', 'toy', 'colorful'],
    build: () =>
      new MeshBuilder()
        .addBox(1.2, 0.52, 0.65, 0, 0, 0, '#facc15', 0.38)
        .addCylinder(0.13, 0.13, 0.16, 8, -0.36, 0.32, -0.16, '#fde047', 0.38)
        .addCylinder(0.13, 0.13, 0.16, 8, 0.36, 0.32, -0.16, '#fde047', 0.38)
        .addCylinder(0.13, 0.13, 0.16, 8, -0.36, 0.32, 0.16, '#fde047', 0.38)
        .addCylinder(0.13, 0.13, 0.16, 8, 0.36, 0.32, 0.16, '#fde047', 0.38)
        .addCylinder(0.13, 0.13, 0.16, 8, 0, 0.32, -0.16, '#fde047', 0.38)
        .addCylinder(0.13, 0.13, 0.16, 8, 0, 0.32, 0.16, '#fde047', 0.38),
  },
  {
    id: 'battery',
    name: 'AA Battery',
    category: 'electronics',
    sizeCm: 6.5,
    weightGrams: 24,
    points: 25,
    sfxCategory: 'metal',
    tags: ['tiny', 'electronics'],
    build: () =>
      new MeshBuilder()
        .addCylinder(0.32, 0.32, 0.85, 10, 0, -0.15, 0, '#1e293b', 0.4, 0.5)
        .addCylinder(0.325, 0.325, 0.38, 10, 0, 0.45, 0, '#d97706', 0.3, 0.75)
        .addCylinder(0.14, 0.14, 0.14, 8, 0, 0.7, 0, '#e2e8f0', 0.25, 0.85),
  },

  // TIER 2: Small (9 - 23 cm)
  {
    id: 'apple',
    name: 'Crisp Apple',
    category: 'food',
    sizeCm: 9.2,
    weightGrams: 180,
    points: 40,
    sfxCategory: 'organic',
    tags: ['small', 'food', 'fruit'],
    build: () =>
      new MeshBuilder()
        .addSphere(0.58, 7, 10, 0, 0, 0, '#e11d48', 0.42, 0.05, 0.92)
        .addCylinder(0.05, 0.06, 0.3, 6, 0, 0.62, 0, '#78350f', 0.8)
        .addBox(0.32, 0.07, 0.18, 0.18, 0.66, 0, '#22c55e', 0.6, 0.02, 0.2, 0.35),
  },
  {
    id: 'donut',
    name: 'Berry Donut',
    category: 'food',
    sizeCm: 11.5,
    weightGrams: 95,
    points: 50,
    sfxCategory: 'soft',
    tags: ['small', 'food', 'sweet'],
    build: () =>
      new MeshBuilder()
        .addTorus(0.55, 0.24, 12, 8, 0, -0.02, 0, '#d97706', 0.75)
        .addTorus(0.55, 0.2, 12, 7, 0, 0.08, 0, '#ec4899', 0.42)
        .addBox(0.14, 0.06, 0.06, 0.55, 0.28, 0, '#fde047', 0.4)
        .addBox(0.14, 0.06, 0.06, -0.45, 0.28, 0.3, '#38bdf8', 0.4, 0.05, 0.6)
        .addBox(0.14, 0.06, 0.06, 0.1, 0.28, -0.55, '#a78bfa', 0.4, 0.05, 1.1),
  },
  {
    id: 'teacup',
    name: 'Matcha Mug',
    category: 'kitchen',
    sizeCm: 11.0,
    weightGrams: 240,
    points: 55,
    sfxCategory: 'ceramic',
    tags: ['small', 'kitchen', 'ceramic'],
    build: () =>
      new MeshBuilder()
        .addCylinder(0.46, 0.4, 0.85, 12, 0, 0, 0, '#fef3c7', 0.35)
        .addCylinder(0.41, 0.41, 0.06, 12, 0, 0.38, 0, '#65a30d', 0.3)
        .addBox(0.32, 0.1, 0.12, 0.55, 0.18, 0, '#fde68a', 0.35)
        .addBox(0.32, 0.1, 0.12, 0.55, -0.18, 0, '#fde68a', 0.35)
        .addBox(0.1, 0.44, 0.12, 0.68, 0, 0, '#fde68a', 0.35),
  },
  {
    id: 'rubber-duck',
    name: 'Bath Duck',
    category: 'toys',
    sizeCm: 12.5,
    weightGrams: 85,
    points: 65,
    sfxCategory: 'soft',
    tags: ['small', 'toy', 'cute'],
    build: () =>
      new MeshBuilder()
        .addSphere(0.55, 6, 10, -0.1, -0.15, 0, '#facc15', 0.45, 0.02, 0.72)
        .addSphere(0.34, 6, 10, 0.34, 0.35, 0, '#facc15', 0.45)
        .addBox(0.32, 0.12, 0.22, 0.68, 0.3, 0, '#f97316', 0.5)
        .addBox(0.28, 0.22, 0.18, -0.62, 0.08, 0, '#eab308', 0.45, 0.02, 0, 0.4),
  },
  {
    id: 'soda-can',
    name: 'Fizzy Soda',
    category: 'food',
    sizeCm: 13.0,
    weightGrams: 350,
    points: 60,
    sfxCategory: 'metal',
    tags: ['small', 'drink', 'metal'],
    build: () =>
      new MeshBuilder()
        .addCylinder(0.36, 0.36, 1.05, 12, 0, 0, 0, '#0ea5e9', 0.32, 0.65)
        .addCylinder(0.37, 0.37, 0.28, 12, 0, 0.05, 0, '#f8fafc', 0.4, 0.3)
        .addCylinder(0.33, 0.36, 0.1, 12, 0, 0.57, 0, '#cbd5e1', 0.25, 0.85)
        .addCylinder(0.36, 0.32, 0.08, 12, 0, -0.56, 0, '#cbd5e1', 0.25, 0.85),
  },
  {
    id: 'pencil',
    name: 'Hex Pencil',
    category: 'stationery',
    sizeCm: 14.5,
    weightGrams: 12,
    points: 45,
    sfxCategory: 'wood',
    tags: ['small', 'desk', 'stationery'],
    build: () =>
      new MeshBuilder()
        .addCylinder(0.11, 0.11, 1.4, 6, 0, 0, 0, '#eab308', 0.6, 0.05, Math.PI / 2)
        .addCylinder(0.115, 0.115, 0.16, 8, -0.76, 0, 0, '#cbd5e1', 0.3, 0.8, Math.PI / 2)
        .addCylinder(0.11, 0.11, 0.18, 8, -0.92, 0, 0, '#fb7185', 0.8, 0.02, Math.PI / 2)
        .addCylinder(0.01, 0.11, 0.32, 6, 0.86, 0, 0, '#fde68a', 0.75, 0.02, -Math.PI / 2),
  },
  {
    id: 'alarm-clock',
    name: 'Twin-Bell Clock',
    category: 'household',
    sizeCm: 16.5,
    weightGrams: 420,
    points: 85,
    sfxCategory: 'metal',
    tags: ['small', 'bedroom', 'retro'],
    build: () =>
      new MeshBuilder()
        .addCylinder(0.55, 0.55, 0.35, 12, 0, 0, 0, '#f43f5e', 0.45, 0.2, Math.PI / 2, Math.PI / 2)
        .addCylinder(0.46, 0.46, 0.39, 12, 0, 0, 0, '#fffbeb', 0.4, 0.05, Math.PI / 2, Math.PI / 2)
        .addSphere(0.22, 5, 8, -0.4, 0.52, 0, '#fbbf24', 0.25, 0.8)
        .addSphere(0.22, 5, 8, 0.4, 0.52, 0, '#fbbf24', 0.25, 0.8)
        .addCylinder(0.08, 0.08, 0.24, 6, -0.32, -0.52, 0, '#fbbf24', 0.3, 0.7, 0.3)
        .addCylinder(0.08, 0.08, 0.24, 6, 0.32, -0.52, 0, '#fbbf24', 0.3, 0.7, -0.3),
  },
  {
    id: 'book',
    name: 'Hardcover Book',
    category: 'household',
    sizeCm: 21.5,
    weightGrams: 540,
    points: 100,
    sfxCategory: 'wood',
    tags: ['small', 'living-room', 'study'],
    build: () =>
      new MeshBuilder()
        .addBox(0.92, 0.24, 1.25, 0, 0, 0, '#1d4ed8', 0.65)
        .addBox(0.84, 0.19, 1.17, 0.05, 0, 0, '#fef9c3', 0.85)
        .addBox(0.12, 0.25, 1.26, -0.44, 0, 0, '#1e3a8a', 0.6)
        .addBox(0.55, 0.02, 0.22, 0.04, 0.125, 0.15, '#fbbf24', 0.4, 0.4),
  },

  // TIER 3: Medium (24 - 56 cm)
  {
    id: 'teapot',
    name: 'Cozy Teapot',
    category: 'kitchen',
    sizeCm: 24.0,
    weightGrams: 780,
    points: 130,
    sfxCategory: 'ceramic',
    tags: ['medium', 'kitchen', 'ceramic'],
    build: () =>
      new MeshBuilder()
        .addSphere(0.55, 7, 10, 0, 0, 0, '#0284c7', 0.35, 0.05, 0.85)
        .addSphere(0.15, 5, 8, 0, 0.56, 0, '#f8fafc', 0.35)
        .addCylinder(0.09, 0.16, 0.55, 8, 0.62, 0.14, 0, '#0284c7', 0.35, 0.05, -0.8)
        .addTorus(0.28, 0.07, 10, 6, -0.56, 0.05, 0, '#38bdf8', 0.35),
  },
  {
    id: 'soccer-ball',
    name: 'Soccer Ball',
    category: 'sports',
    sizeCm: 26.0,
    weightGrams: 430,
    points: 145,
    sfxCategory: 'soft',
    tags: ['medium', 'sport', 'round'],
    build: () =>
      new MeshBuilder()
        .addSphere(0.6, 7, 10, 0, 0, 0, '#f8fafc', 0.55)
        .addBox(0.32, 0.32, 0.32, 0, 0.48, 0, '#1e293b', 0.6)
        .addBox(0.32, 0.32, 0.32, 0, -0.48, 0, '#1e293b', 0.6)
        .addBox(0.32, 0.32, 0.32, 0.48, 0, 0, '#1e293b', 0.6)
        .addBox(0.32, 0.32, 0.32, -0.48, 0, 0, '#1e293b', 0.6),
  },
  {
    id: 'shoe',
    name: 'High-Top Sneaker',
    category: 'clothing',
    sizeCm: 28.5,
    weightGrams: 480,
    points: 160,
    sfxCategory: 'soft',
    tags: ['medium', 'clothing', 'entryway'],
    build: () =>
      new MeshBuilder()
        .addBox(1.15, 0.18, 0.48, 0, -0.22, 0, '#f8fafc', 0.7)
        .addBox(0.85, 0.38, 0.44, -0.1, 0.05, 0, '#2563eb', 0.65)
        .addBox(0.38, 0.22, 0.44, 0.38, -0.02, 0, '#f8fafc', 0.55)
        .addBox(0.42, 0.25, 0.42, -0.32, 0.3, 0, '#1d4ed8', 0.65),
  },
  {
    id: 'toaster',
    name: 'Pop Toaster',
    category: 'kitchen',
    sizeCm: 31.0,
    weightGrams: 1600,
    points: 190,
    sfxCategory: 'metal',
    tags: ['medium', 'kitchen', 'appliance'],
    build: () =>
      new MeshBuilder()
        .addBox(1.1, 0.72, 0.66, 0, 0, 0, '#e2e8f0', 0.22, 0.85)
        .addBox(1.16, 0.1, 0.7, 0, -0.38, 0, '#334155', 0.6)
        .addBox(0.75, 0.24, 0.14, 0, 0.44, -0.14, '#d97706', 0.85)
        .addBox(0.75, 0.24, 0.14, 0, 0.44, 0.14, '#d97706', 0.85)
        .addBox(0.14, 0.12, 0.12, 0.6, 0.1, 0, '#ef4444', 0.4),
  },
  {
    id: 'potted-plant',
    name: 'Sunny Fern',
    category: 'decor',
    sizeCm: 38.0,
    weightGrams: 2400,
    points: 240,
    sfxCategory: 'ceramic',
    tags: ['medium', 'living-room', 'plant'],
    build: () =>
      new MeshBuilder()
        .addCylinder(0.46, 0.32, 0.64, 10, 0, -0.32, 0, '#c2410c', 0.78)
        .addCylinder(0.42, 0.42, 0.08, 10, 0, 0.02, 0, '#451a03', 0.95)
        .addBox(0.18, 0.72, 0.22, 0, 0.42, 0, '#16a34a', 0.65, 0.02, 0, 0.1)
        .addBox(0.52, 0.18, 0.26, 0.32, 0.45, 0.1, '#22c55e', 0.65, 0.02, 0.4, 0.45)
        .addBox(0.52, 0.18, 0.26, -0.32, 0.48, -0.1, '#15803d', 0.65, 0.02, -0.4, -0.45)
        .addBox(0.26, 0.18, 0.52, 0, 0.52, 0.3, '#4ade80', 0.65, 0.02, 0.1, 0.15),
  },
  {
    id: 'traffic-cone',
    name: 'Safety Cone',
    category: 'street',
    sizeCm: 44.0,
    weightGrams: 1800,
    points: 270,
    sfxCategory: 'plastic',
    tags: ['medium', 'street', 'bright'],
    build: () =>
      new MeshBuilder()
        .addBox(0.92, 0.1, 0.92, 0, -0.58, 0, '#f97316', 0.55)
        .addCylinder(0.08, 0.36, 1.16, 10, 0, 0.04, 0, '#f97316', 0.5)
        .addCylinder(0.19, 0.25, 0.22, 10, 0, 0.16, 0, '#f8fafc', 0.4),
  },
  {
    id: 'lamp',
    name: 'Table Lamp',
    category: 'furniture',
    sizeCm: 48.0,
    weightGrams: 2200,
    points: 310,
    sfxCategory: 'wood',
    tags: ['medium', 'living-room', 'lighting'],
    build: () =>
      new MeshBuilder()
        .addCylinder(0.34, 0.38, 0.14, 10, 0, -0.62, 0, '#78350f', 0.65)
        .addCylinder(0.09, 0.12, 0.72, 8, 0, -0.2, 0, '#b45309', 0.6)
        .addCylinder(0.32, 0.55, 0.6, 12, 0, 0.38, 0, '#fef08a', 0.55),
  },
  {
    id: 'stool',
    name: 'Wood Stool',
    category: 'furniture',
    sizeCm: 54.0,
    weightGrams: 3400,
    points: 360,
    sfxCategory: 'wood',
    tags: ['medium', 'living-room', 'furniture'],
    build: () =>
      new MeshBuilder()
        .addCylinder(0.55, 0.55, 0.14, 12, 0, 0.48, 0, '#d97706', 0.7)
        .addCylinder(0.07, 0.07, 0.98, 6, -0.32, -0.05, -0.32, '#92400e', 0.75)
        .addCylinder(0.07, 0.07, 0.98, 6, 0.32, -0.05, -0.32, '#92400e', 0.75)
        .addCylinder(0.07, 0.07, 0.98, 6, -0.32, -0.05, 0.32, '#92400e', 0.75)
        .addCylinder(0.07, 0.07, 0.98, 6, 0.32, -0.05, 0.32, '#92400e', 0.75),
  },

  // TIER 4: Large (68 - 135 cm) — massive late-run furniture pickups!
  {
    id: 'tv-retro',
    name: 'Retro CRT TV',
    category: 'electronics',
    sizeCm: 72.0,
    weightGrams: 18500,
    points: 520,
    sfxCategory: 'electronic',
    tags: ['large', 'living-room', 'retro'],
    build: () =>
      new MeshBuilder()
        .addBox(1.15, 0.9, 0.82, 0, 0, 0, '#14b8a6', 0.55)
        .addBox(0.76, 0.62, 0.08, -0.1, 0.02, 0.41, '#0f172a', 0.2, 0.3)
        .addCylinder(0.07, 0.07, 0.08, 8, 0.42, 0.18, 0.42, '#f8fafc', 0.4, 0.4, Math.PI / 2, Math.PI / 2)
        .addCylinder(0.07, 0.07, 0.08, 8, 0.42, -0.04, 0.42, '#fbbf24', 0.4, 0.4, Math.PI / 2, Math.PI / 2)
        .addCylinder(0.025, 0.025, 0.62, 6, -0.2, 0.72, 0, '#94a3b8', 0.3, 0.85, 0.45)
        .addCylinder(0.025, 0.025, 0.62, 6, 0.2, 0.72, 0, '#94a3b8', 0.3, 0.85, -0.45),
  },
  {
    id: 'chair',
    name: 'Dining Chair',
    category: 'furniture',
    sizeCm: 88.0,
    weightGrams: 7500,
    points: 680,
    sfxCategory: 'wood',
    tags: ['large', 'living-room', 'furniture'],
    build: () =>
      new MeshBuilder()
        .addBox(0.84, 0.1, 0.84, 0, 0, 0, '#ea580c', 0.7)
        .addBox(0.84, 0.86, 0.1, 0, 0.48, -0.37, '#c2410c', 0.72)
        .addBox(0.1, 0.72, 0.1, -0.35, -0.4, -0.35, '#9a3412', 0.75)
        .addBox(0.1, 0.72, 0.1, 0.35, -0.4, -0.35, '#9a3412', 0.75)
        .addBox(0.1, 0.72, 0.1, -0.35, -0.4, 0.35, '#9a3412', 0.75)
        .addBox(0.1, 0.72, 0.1, 0.35, -0.4, 0.35, '#9a3412', 0.75),
  },
  {
    id: 'low-table',
    name: 'Chabudai Table',
    category: 'furniture',
    sizeCm: 108.0,
    weightGrams: 16000,
    points: 900,
    sfxCategory: 'wood',
    tags: ['large', 'living-room', 'furniture'],
    build: () =>
      new MeshBuilder()
        .addBox(1.5, 0.12, 1.0, 0, 0.34, 0, '#92400e', 0.65)
        .addBox(0.12, 0.62, 0.12, -0.62, 0, -0.38, '#78350f', 0.72)
        .addBox(0.12, 0.62, 0.12, 0.62, 0, -0.38, '#78350f', 0.72)
        .addBox(0.12, 0.62, 0.12, -0.62, 0, 0.38, '#78350f', 0.72)
        .addBox(0.12, 0.62, 0.12, 0.62, 0, 0.38, '#78350f', 0.72),
  },
  {
    id: 'bookshelf',
    name: 'Compact Bookshelf',
    category: 'furniture',
    sizeCm: 128.0,
    weightGrams: 26000,
    points: 1250,
    sfxCategory: 'wood',
    tags: ['large', 'living-room', 'furniture'],
    build: () =>
      new MeshBuilder()
        .addBox(1.1, 1.4, 0.42, 0, 0, 0, '#78350f', 0.75)
        .addBox(0.96, 0.08, 0.44, 0, 0.24, 0.02, '#b45309', 0.7)
        .addBox(0.96, 0.08, 0.44, 0, -0.24, 0.02, '#b45309', 0.7)
        .addBox(0.16, 0.34, 0.34, -0.3, 0.45, 0.04, '#ef4444', 0.6)
        .addBox(0.14, 0.38, 0.34, -0.1, 0.47, 0.04, '#3b82f6', 0.6)
        .addBox(0.18, 0.32, 0.34, 0.12, 0.44, 0.04, '#10b981', 0.6)
        .addBox(0.16, 0.36, 0.34, 0.34, 0.46, 0.04, '#f59e0b', 0.6),
  },
];

// Ensure directories exist
for (const sub of ['objects', 'models', 'characters', 'ball-skins', 'src']) {
  fs.mkdirSync(path.join(PACK_ROOT, sub), { recursive: true });
}

const objectEntries = [];
const objectTsImports = [];

for (const spec of OBJECT_SPECS) {
  const shape = spec.build();
  const gltf = shape.toGltf(spec.id, spec.sizeCm / 100, true);
  const modelRel = `models/${spec.id}.gltf`;
  fs.writeFileSync(path.join(PACK_ROOT, modelRel), JSON.stringify(gltf));

  const objJson = {
    schemaVersion: '1.0.0',
    id: `starter:${spec.id}`,
    name: spec.name,
    category: spec.category,
    sizeCm: spec.sizeCm,
    weightGrams: spec.weightGrams,
    points: spec.points,
    model: {
      gltf: modelRel,
      scale: 1,
      ...colliderOf(shape, spec.sizeCm),
    },
    sounds: {
      pickup: pickupSound(spec.id, spec.category, spec.sfxCategory),
      bump: `bump_${spec.sfxCategory}`,
      drop: `drop_${spec.sfxCategory}`,
      sfxCategory: spec.sfxCategory,
    },
    tags: spec.tags,
    license: 'CC0-1.0',
    author: 'katamari-web contributors',
  };

  const objRel = `objects/${spec.id}.json`;
  fs.writeFileSync(path.join(PACK_ROOT, objRel), JSON.stringify(objJson, null, 2) + '\n');
  objectEntries.push(objRel);
  objectTsImports.push({ id: spec.id, objRel, modelRel });
}

// Original hierarchical low-poly stiff-rig pusher character: Cosmic Roller
const pusherGltf = buildRiggedCharacterGltf(
  'cosmic_roller',
  0.26,
  {
    hipY: 0.3,
    neckY: 0.48,
    shoulderX: 0.25,
    shoulderY: 0.34,
    hipX: 0.11,
    torso: new MeshBuilder()
      .addCylinder(0.21, 0.27, 0.46, 8, 0, 0.23, 0, '#10b981', 0.6)
      .addCylinder(0.25, 0.25, 0.08, 8, 0, 0.1, 0, '#fbbf24', 0.35, 0.4)
      .addTorus(0.19, 0.055, 10, 6, 0, 0.44, 0, '#f43f5e', 0.7),
    head: new MeshBuilder()
      .addSphere(0.22, 6, 10, 0, 0.2, 0, '#fde68a', 0.55)
      .addCylinder(0.24, 0.23, 0.15, 10, 0, 0.35, 0, '#0ea5e9', 0.45)
      .addBox(0.3, 0.05, 0.22, 0, 0.31, 0.2, '#38bdf8', 0.45)
      .addCylinder(0.03, 0.03, 0.14, 6, 0, 0.47, 0, '#facc15', 0.3, 0.4)
      .addSphere(0.06, 5, 8, 0, 0.56, 0, '#f43f5e', 0.4),
    leftArm: new MeshBuilder()
      .addBox(0.11, 0.11, 0.36, 0, 0, 0.18, '#34d399', 0.6)
      .addSphere(0.065, 5, 8, 0, 0, 0.37, '#fde68a', 0.55),
    rightArm: new MeshBuilder()
      .addBox(0.11, 0.11, 0.36, 0, 0, 0.18, '#34d399', 0.6)
      .addSphere(0.065, 5, 8, 0, 0, 0.37, '#fde68a', 0.55),
    leftLeg: new MeshBuilder()
      .addBox(0.11, 0.28, 0.13, 0, -0.14, 0, '#1e293b', 0.7)
      .addBox(0.12, 0.07, 0.18, 0, -0.265, 0.03, '#f43f5e', 0.55),
    rightLeg: new MeshBuilder()
      .addBox(0.11, 0.28, 0.13, 0, -0.14, 0, '#1e293b', 0.7)
      .addBox(0.12, 0.07, 0.18, 0, -0.265, 0.03, '#f43f5e', 0.55),
  },
  '@jeffscottward/katamari-pack-starter procedural rig generator',
);

fs.writeFileSync(path.join(PACK_ROOT, 'models/cosmic-roller.gltf'), JSON.stringify(pusherGltf));

const characterJson = {
  schemaVersion: '1.0.0',
  id: 'starter:cosmic-roller',
  name: 'Cosmic Roller',
  rigStyle: 'stiff',
  heightCm: 26,
  model: {
    gltf: 'models/cosmic-roller.gltf',
    scale: 1,
  },
  accentColor: '#10b981',
  bio: 'Dependable visor-capped rookie apprentice of the Mending Workshop. Stiff stride, big heart.',
  license: 'CC0-1.0',
  author: 'katamari-web contributors',
};
fs.writeFileSync(
  path.join(PACK_ROOT, 'characters/cosmic-roller.json'),
  JSON.stringify(characterJson, null, 2) + '\n',
);

const BALL_SKINS = [
  ['classic-core', 'Classic Faceted Core', 'dodecahedron', '#22c55e', '#facc15'],
  ['smooth-orb', 'Smooth Orb', 'sphere', '#38bdf8', '#f8fafc'],
  ['dice-cube', 'Dice Cube', 'cube', '#f8fafc', '#f43f5e'],
  ['nova-star', 'Nova Star', 'star', '#facc15', '#fb7185'],
  ['night-core', 'Night Core', 'dodecahedron', '#312e81', '#a78bfa'],
].map(([file, name, shape, primaryColor, accentColor]) => {
  const rel = `ball-skins/${file}.json`;
  const skin = {
    schemaVersion: '1.0.0',
    id: `starter:${file}`,
    name,
    shape,
    primaryColor,
    accentColor,
    license: 'CC0-1.0',
    author: 'katamari-web contributors',
  };
  fs.writeFileSync(path.join(PACK_ROOT, rel), JSON.stringify(skin, null, 2) + '\n');
  return { rel, varName: `${file.replace(/-([a-z])/g, (_, c) => c.toUpperCase())}SkinJson` };
});

const packJson = {
  schemaVersion: '1.0.0',
  id: 'pack-starter',
  name: 'Starter Pack',
  version: '0.4.1',
  packType: 'mixed',
  description: 'Original CC0 low-poly household objects in 4 size tiers, the Cosmic Roller character and 5 ball skins.',
  entries: {
    objects: objectEntries,
    characters: ['characters/cosmic-roller.json'],
    ballSkins: BALL_SKINS.map((k) => k.rel),
  },
  license: 'CC0-1.0',
  author: 'katamari-web contributors',
  creditsFile: 'CREDITS.md',
};
fs.writeFileSync(path.join(PACK_ROOT, 'pack.json'), JSON.stringify(packJson, null, 2) + '\n');

// Emit GLTF JSON module mirroring the exact models/*.gltf files on disk for zero-config browser + Node resolution
const gltfAssetMap = {
  'models/cosmic-roller.gltf': pusherGltf,
};
for (const item of objectTsImports) {
  gltfAssetMap[item.modelRel] = JSON.parse(fs.readFileSync(path.join(PACK_ROOT, item.modelRel), 'utf8'));
}
fs.writeFileSync(
  path.join(PACK_ROOT, 'src/gltf-assets.json'),
  JSON.stringify(gltfAssetMap),
);

const lines = [
  "import type { KatamariBallSkinDef, KatamariCharacterDef, KatamariObjectDef, KatamariPackManifest } from '@jeffscottward/katamari-schema';",
  "import packManifestJson from '../pack.json' with { type: 'json' };",
  "import cosmicRollerCharJson from '../characters/cosmic-roller.json' with { type: 'json' };",
  ...BALL_SKINS.map((k) => `import ${k.varName} from '../${k.rel}' with { type: 'json' };`),
  "import gltfAssetsJson from './gltf-assets.json' with { type: 'json' };",
];

for (const item of objectTsImports) {
  const varName = item.id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  lines.push(`import ${varName}Obj from '../${item.objRel}' with { type: 'json' };`);
}

lines.push('');
lines.push('export const STARTER_PACK_MANIFEST = packManifestJson as KatamariPackManifest;');
lines.push('');
lines.push('export const STARTER_OBJECTS: readonly KatamariObjectDef[] = [');
for (const item of objectTsImports) {
  const varName = item.id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  lines.push(`  ${varName}Obj as KatamariObjectDef,`);
}
lines.push('];');
lines.push('');
lines.push('export const STARTER_CHARACTERS: readonly KatamariCharacterDef[] = [');
lines.push('  cosmicRollerCharJson as KatamariCharacterDef,');
lines.push('];');
lines.push('');
lines.push('export const STARTER_BALL_SKINS: readonly KatamariBallSkinDef[] = [');
for (const k of BALL_SKINS) lines.push(`  ${k.varName} as KatamariBallSkinDef,`);
lines.push('];');
lines.push('');
lines.push('export const STARTER_GLTF_ASSETS: Record<string, Record<string, unknown>> = gltfAssetsJson as unknown as Record<string, Record<string, unknown>>;');
lines.push('');
lines.push('export interface StarterPackBundle {');
lines.push('  manifest: KatamariPackManifest;');
lines.push('  objects: readonly KatamariObjectDef[];');
lines.push('  characters: readonly KatamariCharacterDef[];');
lines.push('  ballSkins: readonly KatamariBallSkinDef[];');
lines.push('  gltfAssets: Record<string, Record<string, unknown>>;');
lines.push('}');
lines.push('');
lines.push('export const STARTER_PACK: StarterPackBundle = {');
lines.push('  manifest: STARTER_PACK_MANIFEST,');
lines.push('  objects: STARTER_OBJECTS,');
lines.push('  characters: STARTER_CHARACTERS,');
lines.push('  ballSkins: STARTER_BALL_SKINS,');
lines.push('  gltfAssets: STARTER_GLTF_ASSETS,');
lines.push('};');
lines.push('');

fs.writeFileSync(path.join(PACK_ROOT, 'src/index.ts'), lines.join('\n'));

console.log(`Generated @jeffscottward/katamari-pack-starter: ${OBJECT_SPECS.length} objects, 1 character, ${BALL_SKINS.length} ball skins.`);
