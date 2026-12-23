import { readImageInfo } from './image-rules.js';
import { PACK_LIMITS } from './limits.js';

/** Extensions a pack model may not even mention: the first needs a decoder, the second adds lights to the level. */
const REFUSED_GLTF_EXTENSIONS = ['KHR_draco_mesh_compression', 'KHR_lights_punctual'];

/** GLTF extensions a pack model may require. Each one is supported by the loader without extra decoders. */
export const ALLOWED_GLTF_EXTENSIONS: ReadonlySet<string> = new Set([
  'KHR_materials_unlit',
  'KHR_materials_emissive_strength',
  'KHR_materials_specular',
  'KHR_materials_ior',
  'KHR_materials_clearcoat',
  'KHR_materials_sheen',
  'KHR_materials_transmission',
  'KHR_materials_volume',
  'KHR_texture_transform',
  'KHR_mesh_quantization',
]);

export interface GltfReport {
  problems: Array<{ rule: string; message: string }>;
  /** Drawn primitives and vertices of one copy of the model (a mesh used twice counts twice). */
  primitives: number;
  vertices: number;
  pixels: number;
}

type Json = Record<string, unknown>;
const COMPONENT_BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

type Report = (rule: string, message: string) => void;

/**
 * The objects under a key. Anything that is not a real list of objects is a problem, never "empty": the
 * loader would index an object with number keys as if it were a list, and so draw what was not counted.
 */
function list(owner: Json, key: string, bad: Report): Json[] {
  const raw = owner[key];
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || !raw.every(isObj)) {
    bad('gltf-format', `"${key}" must be a list of objects`);
    return [];
  }
  return raw;
}

/** Same for a list of indexes. */
function indexes(owner: Json, key: string, below: number, bad: Report): number[] {
  const raw = owner[key];
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || !raw.every((n) => isCount(n) && n < below)) {
    bad('gltf-nodes', `"${key}" points to something that is not there`);
    return [];
  }
  return raw as number[];
}

function decodeDataUri(uri: unknown): Uint8Array | null {
  if (typeof uri !== 'string') return null;
  const m = /^data:[a-z0-9.+/-]*;base64,/i.exec(uri.slice(0, 80));
  if (!m) return null;
  try {
    const bin = atob(uri.slice(m[0].length));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function parseContainer(bytes: Uint8Array, isGlb: boolean): { doc: Json; bin: Uint8Array | null } | string {
  const parse = (part: Uint8Array): Json | null => {
    try {
      const doc: unknown = JSON.parse(new TextDecoder().decode(part));
      return isObj(doc) ? doc : null;
    } catch {
      return null;
    }
  };
  if (!isGlb) {
    const doc = parse(bytes);
    return doc ? { doc, bin: null } : 'the file is not valid JSON';
  }
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || v.getUint32(0, true) !== 0x46546c67 || v.getUint32(4, true) !== 2) {
    return 'the GLB header is missing or not version 2';
  }
  if (v.getUint32(8, true) !== bytes.length) return 'the GLB length does not match the file size';
  // Exactly one JSON part, then at most one binary part. Readers disagree about which of two JSON parts counts.
  const parts: Uint8Array[] = [];
  let at = 12;
  while (at < bytes.length) {
    if (at + 8 > bytes.length) return 'the GLB file is cut off';
    const size = v.getUint32(at, true);
    const type = v.getUint32(at + 4, true);
    if (at + 8 + size > bytes.length) return 'a GLB chunk is longer than the file';
    if (type !== [0x4e4f534a, 0x004e4942][parts.length]) return 'a GLB file must have one JSON part and at most one binary part';
    parts.push(bytes.subarray(at + 8, at + 8 + size));
    at += 8 + size;
  }
  const doc = parts[0] ? parse(parts[0]) : null;
  const bin = parts[1] ?? null;
  return doc ? { doc, bin } : 'the GLB JSON chunk is missing or not valid';
}

/** Checks one model without loading it: self-contained, bounded, no loops, no reads outside its buffers. */
export function inspectGltf(bytes: Uint8Array, isGlb: boolean): GltfReport {
  const report: GltfReport = { problems: [], primitives: 0, vertices: 0, pixels: 0 };
  const bad: Report = (rule, message) => {
    if (report.problems.length < 20) report.problems.push({ rule, message });
  };
  const parsed = parseContainer(bytes, isGlb);
  if (typeof parsed === 'string') {
    bad('gltf-format', parsed);
    return report;
  }
  const { doc, bin } = parsed;
  if (!isObj(doc.asset) || doc.asset.version !== '2.0') bad('gltf-format', 'asset.version must be "2.0"');

  for (const key of ['extensionsUsed', 'extensionsRequired']) {
    const names = doc[key] ?? [];
    if (!Array.isArray(names) || !names.every((n) => typeof n === 'string')) {
      bad('gltf-format', `"${key}" must be a list of names`);
      continue;
    }
    for (const name of names as string[]) {
      if (REFUSED_GLTF_EXTENSIONS.includes(name) || (key === 'extensionsRequired' && !ALLOWED_GLTF_EXTENSIONS.has(name))) {
        bad('gltf-extension', `extension "${name}" is not supported`);
      }
    }
  }

  const buffers = list(doc, 'buffers', bad).map((buf, i) => {
    const data = buf.uri === undefined && i === 0 ? bin : decodeDataUri(buf.uri);
    if (!data) {
      bad('gltf-external', `buffer ${i} must be embedded (data: URI or GLB), not a link`);
      return null;
    }
    if (!isCount(buf.byteLength) || buf.byteLength > data.length) {
      bad('gltf-buffer', `buffer ${i} is shorter than its byteLength`);
    }
    return data;
  });

  const views = list(doc, 'bufferViews', bad).map((bv, i) => {
    const data = isCount(bv.buffer) ? buffers[bv.buffer] : null;
    const offset = bv.byteOffset ?? 0;
    if (!data || !isCount(offset) || !isCount(bv.byteLength) || offset + bv.byteLength > data.length) {
      if (data !== null) bad('gltf-buffer', `bufferView ${i} is outside its buffer`);
      return null;
    }
    return { data, offset, length: bv.byteLength, stride: isCount(bv.byteStride) ? bv.byteStride : 0 };
  });

  const accessors = list(doc, 'accessors', bad);
  accessors.forEach((acc, i) => {
    const comp = COMPONENT_BYTES[acc.componentType as number];
    const size = TYPE_SIZE[acc.type as string];
    if (!comp || !size || !isCount(acc.count)) {
      bad('gltf-buffer', `accessor ${i} has a wrong type or count`);
      return;
    }
    if (acc.count > PACK_LIMITS.modelVertices * 6) bad('gltf-size', `accessor ${i} has too many elements`);
    if (acc.sparse !== undefined) bad('gltf-buffer', `accessor ${i} is sparse; sparse accessors are not supported`);
    if (acc.bufferView === undefined) return;
    const view = isCount(acc.bufferView) ? views[acc.bufferView] : null;
    if (!view) {
      bad('gltf-buffer', `accessor ${i} points to a missing bufferView`);
      return;
    }
    const offset = acc.byteOffset ?? 0;
    const item = comp * size;
    const need = acc.count === 0 ? 0 : (acc.count - 1) * (view.stride || item) + item;
    if (!isCount(offset) || offset + need > view.length) {
      bad('gltf-buffer', `accessor ${i} reads outside its bufferView`);
    } else if ((view.offset + offset) % comp !== 0 || view.stride % comp !== 0) {
      bad('gltf-buffer', `accessor ${i} is not aligned to its number type`);
    }
  });

  list(doc, 'images', bad).forEach((img, i) => {
    const view = isCount(img.bufferView) ? views[img.bufferView] : null;
    const data = view ? view.data.subarray(view.offset, view.offset + view.length) : decodeDataUri(img.uri);
    if (!data) {
      bad('gltf-external', `image ${i} must be embedded, not a link`);
      return;
    }
    const info = readImageInfo(data);
    if (!info) bad('image-format', `image ${i} is not a PNG, JPEG or WebP file`);
    else if (Math.max(info.width, info.height) > PACK_LIMITS.imageSide || info.width * info.height === 0) {
      bad('image-size', `image ${i} is ${info.width}x${info.height}; the limit is ${PACK_LIMITS.imageSide}x${PACK_LIMITS.imageSide}`);
    } else report.pixels += info.width * info.height;
  });

  const materialCount = list(doc, 'materials', bad).length;
  const textures = list(doc, 'textures', bad);
  const imageCount = list(doc, 'images', bad).length;
  textures.forEach((t, i) => {
    if (t.source !== undefined && (!isCount(t.source) || t.source >= imageCount)) bad('gltf-format', `texture ${i} uses a missing image`);
  });
  const checkTextureRefs = (value: unknown, at: string): void => {
    if (!isObj(value)) return;
    for (const [key, v] of Object.entries(value)) {
      if (!isObj(v)) continue;
      if (/texture$/i.test(key) && (!isCount(v.index) || v.index >= textures.length)) bad('gltf-format', `${at} uses a missing texture`);
      checkTextureRefs(v, at);
    }
  };
  list(doc, 'materials', bad).forEach((m, i) => checkTextureRefs(m, `material ${i}`));

  const meshes = list(doc, 'meshes', bad).map((mesh, mi) => {
    let vertices = 0;
    const prims = list(mesh, 'primitives', bad);
    for (const prim of prims) {
      const refs = isObj(prim.attributes) ? Object.values(prim.attributes) : [];
      if (prim.indices !== undefined) refs.push(prim.indices);
      if (refs.some((r) => !isCount(r) || r >= accessors.length)) bad('gltf-format', `mesh ${mi} uses missing data`);
      if (prim.material !== undefined && (!isCount(prim.material) || prim.material >= materialCount)) {
        bad('gltf-format', `mesh ${mi} uses a missing material`);
      }
      if (prim.targets !== undefined) bad('gltf-format', `mesh ${mi} has shape keys (morph targets); they are not supported`);
      const position = isObj(prim.attributes) ? prim.attributes.POSITION : undefined;
      const count = (i: unknown) => (isCount(i) && isCount(accessors[i]?.count) ? (accessors[i].count as number) : 0);
      if (count(position) === 0) bad('gltf-format', `mesh ${mi} has a primitive without positions`);
      // An index list can draw the same few points millions of times, so the longer of the two counts.
      vertices += Math.max(count(position), count(prim.indices));
    }
    return { primitives: prims.length, vertices };
  });
  if (meshes.length === 0) bad('gltf-format', 'the model has no mesh');

  const nodes = list(doc, 'nodes', bad);
  if (nodes.length > PACK_LIMITS.modelNodes) {
    bad('gltf-size', `${nodes.length} nodes; the limit is ${PACK_LIMITS.modelNodes}`);
    return report;
  }
  // GLTF nodes form trees: one parent at most, no loops.
  const parents = new Array<number>(nodes.length).fill(-1);
  nodes.forEach((node, i) => {
    for (const child of indexes(node, 'children', nodes.length, bad)) {
      if (parents[child] !== -1) bad('gltf-nodes', `node ${child} has two parents`);
      else parents[child] = i;
    }
  });
  nodes.forEach((node, i) => {
    let at = i;
    for (let steps = 0; at !== -1; steps += 1) {
      if (steps > nodes.length) {
        bad('gltf-nodes', `node ${i} is part of a loop`);
        break;
      }
      at = parents[at]!;
    }
    if (node.mesh !== undefined) {
      const mesh = isCount(node.mesh) ? meshes[node.mesh] : undefined;
      if (!mesh) bad('gltf-nodes', `node ${i} uses a missing mesh`);
      else {
        report.primitives += mesh.primitives;
        report.vertices += mesh.vertices;
      }
    }
  });
  const scene = list(doc, 'scenes', bad)[isCount(doc.scene) ? doc.scene : 0];
  if (!scene) bad('gltf-format', 'the file has no scene');
  else if (indexes(scene, 'nodes', nodes.length, bad).length === 0) bad('gltf-nodes', 'the scene is empty');
  if (report.primitives > PACK_LIMITS.modelPrimitives) {
    bad('gltf-size', `${report.primitives} primitives; the limit is ${PACK_LIMITS.modelPrimitives}`);
  }
  if (report.vertices > PACK_LIMITS.modelVertices) {
    bad('gltf-size', `${report.vertices} vertices to draw; the limit is ${PACK_LIMITS.modelVertices}`);
  }
  return report;
}
