import { readImageInfo } from './image-rules.js';
import { PACK_LIMITS } from './limits.js';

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
  'KHR_lights_punctual',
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

function list(doc: Json, key: string): Json[] {
  const raw = doc[key];
  return Array.isArray(raw) ? raw.map((x) => (isObj(x) ? x : {})) : [];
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
  if (bytes.length < 20 || v.getUint32(0, true) !== 0x46546c67) return 'the GLB header is missing';
  if (v.getUint32(8, true) !== bytes.length) return 'the GLB length does not match the file size';
  let at = 12;
  let doc: Json | null = null;
  let bin: Uint8Array | null = null;
  while (at + 8 <= bytes.length) {
    const size = v.getUint32(at, true);
    const type = v.getUint32(at + 4, true);
    if (at + 8 + size > bytes.length) return 'a GLB chunk is longer than the file';
    const part = bytes.subarray(at + 8, at + 8 + size);
    if (type === 0x4e4f534a && !doc) doc = parse(part);
    else if (type === 0x004e4942 && !bin) bin = part;
    at += 8 + size;
  }
  return doc ? { doc, bin } : 'the GLB JSON chunk is missing or not valid';
}

/** Checks one model without loading it: self-contained, bounded, no loops, no reads outside its buffers. */
export function inspectGltf(bytes: Uint8Array, isGlb: boolean): GltfReport {
  const report: GltfReport = { problems: [], primitives: 0, vertices: 0, pixels: 0 };
  const bad = (rule: string, message: string) => {
    if (report.problems.length < 20) report.problems.push({ rule, message });
  };
  const parsed = parseContainer(bytes, isGlb);
  if (typeof parsed === 'string') {
    bad('gltf-format', parsed);
    return report;
  }
  const { doc, bin } = parsed;
  if (!isObj(doc.asset) || doc.asset.version !== '2.0') bad('gltf-format', 'asset.version must be "2.0"');

  for (const ext of Array.isArray(doc.extensionsRequired) ? doc.extensionsRequired : []) {
    if (typeof ext !== 'string' || !ALLOWED_GLTF_EXTENSIONS.has(ext)) {
      bad('gltf-extension', `required extension "${String(ext)}" is not supported`);
    }
  }

  const buffers = list(doc, 'buffers').map((buf, i) => {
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

  const views = list(doc, 'bufferViews').map((bv, i) => {
    const data = isCount(bv.buffer) ? buffers[bv.buffer] : null;
    const offset = bv.byteOffset ?? 0;
    if (!data || !isCount(offset) || !isCount(bv.byteLength) || offset + bv.byteLength > data.length) {
      if (data !== null) bad('gltf-buffer', `bufferView ${i} is outside its buffer`);
      return null;
    }
    return { data, offset, length: bv.byteLength, stride: isCount(bv.byteStride) ? bv.byteStride : 0 };
  });

  const accessors = list(doc, 'accessors');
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
    }
  });

  list(doc, 'images').forEach((img, i) => {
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

  const meshes = list(doc, 'meshes').map((mesh, mi) => {
    let vertices = 0;
    const prims = list(mesh, 'primitives');
    for (const prim of prims) {
      const position = isObj(prim.attributes) ? prim.attributes.POSITION : undefined;
      const acc = isCount(position) ? accessors[position] : undefined;
      if (!acc || !isCount(acc.count)) bad('gltf-format', `mesh ${mi} has a primitive without positions`);
      else vertices += acc.count;
    }
    return { primitives: prims.length, vertices };
  });
  if (meshes.length === 0) bad('gltf-format', 'the model has no mesh');

  const nodes = list(doc, 'nodes');
  if (nodes.length > PACK_LIMITS.modelNodes) {
    bad('gltf-size', `${nodes.length} nodes; the limit is ${PACK_LIMITS.modelNodes}`);
    return report;
  }
  // GLTF nodes form trees: one parent at most, no loops.
  const parents = new Array<number>(nodes.length).fill(-1);
  nodes.forEach((node, i) => {
    for (const child of Array.isArray(node.children) ? node.children : []) {
      if (!isCount(child) || child >= nodes.length) bad('gltf-nodes', `node ${i} has a missing child`);
      else if (parents[child] !== -1) bad('gltf-nodes', `node ${child} has two parents`);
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
  if (report.primitives > PACK_LIMITS.modelPrimitives) {
    bad('gltf-size', `${report.primitives} primitives; the limit is ${PACK_LIMITS.modelPrimitives}`);
  }
  if (report.vertices > PACK_LIMITS.modelVertices) {
    bad('gltf-size', `${report.vertices} vertices; the limit is ${PACK_LIMITS.modelVertices}`);
  }
  return report;
}
