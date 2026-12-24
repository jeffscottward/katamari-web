/**
 * Shared deterministic GLTF 2.0 embedded-buffer geometry & hierarchical rig builder.
 * 100% original CC0-1.0 tooling for @katamari content packs.
 */

export function hexToRgba(hex, alpha = 1) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return [toLin(r), toLin(g), toLin(b), alpha];
}

/**
 * `collider` and `colliderExtents` of a model that is `sizeCm` long: the box around all its parts, and 'sphere' when no
 * corner stands far out of the round shape inside that box. The ball rolls softly over round items and hard over edges.
 */
export function colliderOf(builder, sizeCm) {
  const lists = [...builder.parts.values()].map((part) => part.positions);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const list of lists) for (let i = 0; i < list.length; i += 1) {
    lo[i % 3] = Math.min(lo[i % 3], list[i]);
    hi[i % 3] = Math.max(hi[i % 3], list[i]);
  }
  let far = 0;
  for (const list of lists) for (let i = 0; i < list.length; i += 3) {
    far = Math.max(far, Math.hypot(...[0, 1, 2].map((k) => (2 * list[i + k] - lo[k] - hi[k]) / (hi[k] - lo[k]))));
  }
  const size = hi.map((v, i) => v - lo[i]);
  const scale = sizeCm / 100 / Math.max(...size);
  return { collider: far < 1.25 ? 'sphere' : 'box', colliderExtents: size.map((v) => Number((v * scale).toFixed(3))) };
}

export class MeshBuilder {
  constructor() {
    this.parts = [];
  }

  addBox(
    sx,
    sy,
    sz,
    ox = 0,
    oy = 0,
    oz = 0,
    color = '#ffffff',
    roughness = 0.72,
    metallic = 0.05,
    rotY = 0,
    rotZ = 0,
  ) {
    const hx = sx / 2;
    const hy = sy / 2;
    const hz = sz / 2;
    const faces = [
      [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]],
      [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]],
      [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]],
      [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]],
      [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]],
      [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]],
    ];
    const tris = [];
    for (const [a, b, c, d] of faces) {
      tris.push([a, b, c], [a, c, d]);
    }
    this._pushTransformed(tris, ox, oy, oz, rotY, rotZ, color, roughness, metallic);
    return this;
  }

  addCylinder(
    rTop,
    rBot,
    height,
    segs = 10,
    ox = 0,
    oy = 0,
    oz = 0,
    color = '#ffffff',
    roughness = 0.7,
    metallic = 0.05,
    rotZ = 0,
    rotY = 0,
  ) {
    const hy = height / 2;
    const tris = [];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const ct0 = Math.cos(a0);
      const st0 = Math.sin(a0);
      const ct1 = Math.cos(a1);
      const st1 = Math.sin(a1);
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

  addSphere(
    radius,
    rings = 6,
    segs = 10,
    ox = 0,
    oy = 0,
    oz = 0,
    color = '#ffffff',
    roughness = 0.65,
    metallic = 0.05,
    scaleY = 1,
  ) {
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

  addTorus(
    majorR,
    minorR,
    majorSegs = 12,
    minorSegs = 7,
    ox = 0,
    oy = 0,
    oz = 0,
    color = '#ffffff',
    roughness = 0.6,
    metallic = 0.05,
  ) {
    const tris = [];
    const grid = [];
    for (let i = 0; i < majorSegs; i++) {
      const u = (i / majorSegs) * Math.PI * 2;
      const cu = Math.cos(u);
      const su = Math.sin(u);
      const ring = [];
      for (let j = 0; j < minorSegs; j++) {
        const v = (j / minorSegs) * Math.PI * 2;
        const cv = Math.cos(v);
        const sv = Math.sin(v);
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

  addOctahedron(
    radius,
    heightScale = 1.35,
    ox = 0,
    oy = 0,
    oz = 0,
    color = '#10b981',
    roughness = 0.2,
    metallic = 0.25,
  ) {
    const top = [0, radius * heightScale, 0];
    const bot = [0, -radius * heightScale, 0];
    const ring = [
      [radius, 0, 0],
      [0, 0, radius],
      [-radius, 0, 0],
      [0, 0, -radius],
    ];
    const tris = [];
    for (let i = 0; i < 4; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % 4];
      tris.push([a, top, b], [b, bot, a]);
    }
    this._pushTransformed(tris, ox, oy, oz, 0, 0, color, roughness, metallic);
    return this;
  }

  _pushTransformed(tris, ox, oy, oz, rotY, rotZ, color, roughness, metallic) {
    const cz = Math.cos(rotZ);
    const sz = Math.sin(rotZ);
    const cy = Math.cos(rotY);
    const sy = Math.sin(rotY);
    const xf = ([x, y, z]) => {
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
      const a = xf(a0);
      const b = xf(b0);
      const c = xf(c0);
      const ux = b[0] - a[0];
      const uy = b[1] - a[1];
      const uz = b[2] - a[2];
      const vx = c[0] - a[0];
      const vy = c[1] - a[1];
      const vz = c[2] - a[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz);
      if (len < 1e-8) continue;
      nx /= len;
      ny /= len;
      nz /= len;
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
  toGltf(name, targetSizeM, centerY = true, generator = '@jeffscottward/katamari-gltf-builder') {
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (const part of this.parts) {
      for (let i = 0; i < part.positions.length; i += 3) {
        const x = part.positions[i];
        const y = part.positions[i + 1];
        const z = part.positions[i + 2];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
    }
    const maxDim = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-4);
    const scale = targetSizeM / maxDim;
    const cx = (minX + maxX) / 2;
    const cy = centerY ? (minY + maxY) / 2 : minY;
    const cz = (minZ + maxZ) / 2;

    const ctx = createGltfPackContext();
    const meshIdx = appendMeshParts(ctx, name, this.parts, scale, cx, cy, cz);

    return finalizeGltf(
      ctx,
      name,
      [{ name, mesh: meshIdx }],
      [0],
      generator,
    );
  }
}

function createGltfPackContext() {
  return {
    bufferChunks: [],
    byteOffset: 0,
    bufferViews: [],
    accessors: [],
    materials: [],
    meshes: [],
  };
}

function appendMeshParts(ctx, name, parts, scale, ox = 0, oy = 0, oz = 0) {
  const primitives = [];
  for (let pIdx = 0; pIdx < parts.length; pIdx++) {
    const part = parts[pIdx];
    const posArr = new Float32Array(part.positions.length);
    const pMin = [Infinity, Infinity, Infinity];
    const pMax = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < part.positions.length; i += 3) {
      const x = (part.positions[i] - ox) * scale;
      const y = (part.positions[i + 1] - oy) * scale;
      const z = (part.positions[i + 2] - oz) * scale;
      posArr[i] = x;
      posArr[i + 1] = y;
      posArr[i + 2] = z;
      if (x < pMin[0]) pMin[0] = x;
      if (x > pMax[0]) pMax[0] = x;
      if (y < pMin[1]) pMin[1] = y;
      if (y > pMax[1]) pMax[1] = y;
      if (z < pMin[2]) pMin[2] = z;
      if (z > pMax[2]) pMax[2] = z;
    }
    const normArr = new Float32Array(part.normals);
    const count = posArr.length / 3;

    const posBuf = Buffer.from(posArr.buffer);
    const posViewIdx = ctx.bufferViews.length;
    ctx.bufferViews.push({
      buffer: 0,
      byteOffset: ctx.byteOffset,
      byteLength: posBuf.byteLength,
      target: 34962,
    });
    ctx.bufferChunks.push(posBuf);
    ctx.byteOffset += posBuf.byteLength;

    const normBuf = Buffer.from(normArr.buffer);
    const normViewIdx = ctx.bufferViews.length;
    ctx.bufferViews.push({
      buffer: 0,
      byteOffset: ctx.byteOffset,
      byteLength: normBuf.byteLength,
      target: 34962,
    });
    ctx.bufferChunks.push(normBuf);
    ctx.byteOffset += normBuf.byteLength;

    const posAccIdx = ctx.accessors.length;
    ctx.accessors.push({
      bufferView: posViewIdx,
      componentType: 5126,
      count,
      type: 'VEC3',
      min: pMin,
      max: pMax,
    });

    const normAccIdx = ctx.accessors.length;
    ctx.accessors.push({
      bufferView: normViewIdx,
      componentType: 5126,
      count,
      type: 'VEC3',
    });

    const matIdx = ctx.materials.length;
    ctx.materials.push({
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
  const meshIdx = ctx.meshes.length;
  ctx.meshes.push({ name: `${name}_mesh`, primitives });
  return meshIdx;
}

function finalizeGltf(ctx, name, nodes, rootNodeIndices, generator) {
  const totalBuf = Buffer.concat(ctx.bufferChunks);
  return {
    asset: {
      version: '2.0',
      generator,
      copyright: 'CC0-1.0 Original Work by katamari-web contributors',
    },
    scene: 0,
    scenes: [{ name: `${name}_scene`, nodes: rootNodeIndices }],
    nodes,
    meshes: ctx.meshes,
    materials: ctx.materials,
    accessors: ctx.accessors,
    bufferViews: ctx.bufferViews,
    buffers: [
      {
        byteLength: totalBuf.byteLength,
        uri: `data:application/octet-stream;base64,${totalBuf.toString('base64')}`,
      },
    ],
  };
}

/**
 * Emits a canonical hierarchical multi-node GLTF 2.0 character rig:
 *   Root (feet at y = 0, facing +Z)
 *    └─ Hips (pivot at hip height)
 *        ├─ Torso (upper body leans independently of legs!)
 *        │   ├─ Head (pivot at neck)
 *        │   ├─ LeftArm (pivot at left shoulder)
 *        │   └─ RightArm (pivot at right shoulder)
 *        ├─ LeftLeg (pivot at left hip, extends downward)
 *        └─ RightLeg (pivot at right hip, extends downward)
 */
export function buildRiggedCharacterGltf(name, targetHeightM, spec, generator = '@jeffscottward/katamari-gltf-builder') {
  // Normalized design space has total height ~1.25 units, feet at y = 0, hip at y = 0.30
  const scale = targetHeightM / 1.25;
  const ctx = createGltfPackContext();

  const torsoMesh = appendMeshParts(ctx, `${name}_Torso`, spec.torso.parts, scale);
  const headMesh = appendMeshParts(ctx, `${name}_Head`, spec.head.parts, scale);
  const leftArmMesh = appendMeshParts(ctx, `${name}_LeftArm`, spec.leftArm.parts, scale);
  const rightArmMesh = appendMeshParts(ctx, `${name}_RightArm`, spec.rightArm.parts, scale);
  const leftLegMesh = appendMeshParts(ctx, `${name}_LeftLeg`, spec.leftLeg.parts, scale);
  const rightLegMesh = appendMeshParts(ctx, `${name}_RightLeg`, spec.rightLeg.parts, scale);

  const hipY = (spec.hipY ?? 0.30) * scale;
  const neckY = (spec.neckY ?? 0.44) * scale;
  const shoulderX = (spec.shoulderX ?? 0.25) * scale;
  const shoulderY = (spec.shoulderY ?? 0.34) * scale;
  const hipX = (spec.hipX ?? 0.11) * scale;

  const nodes = [
    // 0: Root
    { name: 'Root', children: [1] },
    // 1: Hips
    { name: 'Hips', translation: [0, hipY, 0], children: [2, 6, 7] },
    // 2: Torso
    { name: 'Torso', mesh: torsoMesh, children: [3, 4, 5] },
    // 3: Head
    { name: 'Head', translation: [0, neckY, 0], mesh: headMesh },
    // 4: LeftArm
    { name: 'LeftArm', translation: [-shoulderX, shoulderY, 0], mesh: leftArmMesh },
    // 5: RightArm
    { name: 'RightArm', translation: [shoulderX, shoulderY, 0], mesh: rightArmMesh },
    // 6: LeftLeg
    { name: 'LeftLeg', translation: [-hipX, 0, 0], mesh: leftLegMesh },
    // 7: RightLeg
    { name: 'RightLeg', translation: [hipX, 0, 0], mesh: rightLegMesh },
  ];

  return finalizeGltf(ctx, name, nodes, [0], generator);
}
