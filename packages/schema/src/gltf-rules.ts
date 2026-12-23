import { readImageInfo } from './image-rules.js';
import { PACK_LIMITS } from './limits.js';

/**
 * GLTF extensions a pack model may use. The loader reads an extension also when the file does not declare it, so
 * every other name is refused wherever it stands: some need decoders, others add lights or thousands of copies.
 */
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

/** What a file, a node and a drawn part may contain. The loader reads more, but nobody would count or limit it. */
const KNOWN_KEYS = {
  file: 'asset scene scenes nodes meshes materials textures images samplers accessors bufferViews buffers extensionsUsed extensionsRequired extensions extras',
  node: 'name mesh children matrix translation rotation scale extensions extras',
  mesh: 'name primitives extensions extras',
  primitive: 'attributes indices material mode extensions extras',
};
const ATTRIBUTE = /^(POSITION|NORMAL|TANGENT|TEXCOORD_[0-3]|COLOR_0)$/;
/** All vertex data and indexes of one model, as the graphics card stores it. */
const ACCESSOR_BYTES = 24 * 1048576;
/** Notes of the author (`extras`) in one model. */
const EXTRAS_BYTES = 64 * 1024;
const ALPHA_MODES: readonly unknown[] = ['OPAQUE', 'MASK', 'BLEND'];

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
  try {
    return inspect(bytes, isGlb);
  } catch {
    // For example nested so deeply that even JSON functions give up.
    return { problems: [{ rule: 'gltf-format', message: 'the file cannot be read' }], primitives: 0, vertices: 0, pixels: 0 };
  }
}

function inspect(bytes: Uint8Array, isGlb: boolean): GltfReport {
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

  const known = (kind: keyof typeof KNOWN_KEYS, owner: Json) => {
    for (const key of Object.keys(owner)) {
      if (!KNOWN_KEYS[kind].split(' ').includes(key)) {
        bad('gltf-format', `"${key.slice(0, 40)}" is not supported in a ${kind}; export the model without it`);
      }
    }
  };
  known('file', doc);
  const allowed = (name: string) => {
    if (!ALLOWED_GLTF_EXTENSIONS.has(name)) bad('gltf-extension', `extension "${name.slice(0, 60)}" is not supported`);
  };
  for (const key of ['extensionsUsed', 'extensionsRequired']) {
    const names = doc[key] ?? [];
    if (Array.isArray(names) && names.every((n) => typeof n === 'string')) names.forEach(allowed);
    else bad('gltf-format', `"${key}" must be a list of names`);
  }
  // Not recursive, so a deeply nested file cannot overflow the stack.
  const open: unknown[] = [doc];
  let extrasBytes = 0;
  while (open.length > 0) {
    const value = open.pop();
    if (Array.isArray(value)) for (const v of value) open.push(v);
    if (!isObj(value)) continue;
    for (const [key, v] of Object.entries(value)) {
      if (key === 'extras') {
        extrasBytes += JSON.stringify(v).length;
        continue;
      }
      if (key === 'extensions') {
        if (isObj(v)) Object.keys(v).forEach(allowed);
        else bad('gltf-format', '"extensions" must be an object');
      }
      open.push(v);
    }
  }
  if (extrasBytes > EXTRAS_BYTES) bad('gltf-size', `more than ${EXTRAS_BYTES / 1024} KB of "extras"`);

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
      bad('gltf-buffer', `bufferView ${i} is outside its buffer`);
      return null;
    }
    const stride = bv.byteStride ?? 0;
    if (!isCount(stride) || stride > 252) {
      bad('gltf-buffer', `bufferView ${i} has a wrong byteStride`);
      return null;
    }
    return { data, offset, length: bv.byteLength, stride };
  });

  const accessors = list(doc, 'accessors', bad);
  let accessorBytes = 0;
  accessors.forEach((acc, i) => {
    const comp = COMPONENT_BYTES[acc.componentType as number];
    const size = TYPE_SIZE[acc.type as string];
    // A name such as "constructor" finds a function here, not a size.
    if (typeof comp !== 'number' || typeof size !== 'number' || !isCount(acc.count) || acc.count === 0) {
      bad('gltf-buffer', `accessor ${i} has a wrong type or count`);
      return;
    }
    if (acc.sparse !== undefined) bad('gltf-buffer', `accessor ${i} is sparse; sparse accessors are not supported`);
    // Without a bufferView the loader would make up zeros, so a tiny file could fill the memory.
    const view = isCount(acc.bufferView) ? views[acc.bufferView] : null;
    if (!view) {
      bad('gltf-buffer', `accessor ${i} points to a missing bufferView`);
      return;
    }
    const offset = acc.byteOffset ?? 0;
    const item = comp * size;
    const mixed = view.stride !== 0 && view.stride !== item;
    accessorBytes += acc.count * (mixed ? view.stride : item);
    if (!isCount(offset)) bad('gltf-buffer', `accessor ${i} has a wrong byteOffset`);
    else if ((view.offset + offset) % comp !== 0 || view.stride % comp !== 0) {
      bad('gltf-buffer', `accessor ${i} is not aligned to its number type`);
    } else {
      // For mixed data the loader reads whole rows, also the last one.
      const end = mixed
        ? (Math.floor(offset / view.stride) + acc.count) * view.stride
        : offset + acc.count * item;
      if (end > view.length || (mixed && (offset % view.stride) + item > view.stride)) {
        bad('gltf-buffer', `accessor ${i} reads outside its bufferView`);
      }
    }
  });
  if (accessorBytes > ACCESSOR_BYTES) {
    bad('gltf-size', `${Math.ceil(accessorBytes / 1048576)} MB of vertex data; the limit is ${ACCESSOR_BYTES / 1048576} MB`);
  }

  const imagePixels: number[] = [];
  list(doc, 'images', bad).forEach((img, i) => {
    let data: Uint8Array | null = null;
    if (img.bufferView === undefined) data = decodeDataUri(img.uri);
    else {
      const view = isCount(img.bufferView) ? views[img.bufferView] : null;
      if (img.uri !== undefined || !view) {
        bad('gltf-format', `image ${i} must have either one bufferView or one data: URI`);
        return;
      }
      data = view.data.subarray(view.offset, view.offset + view.length);
    }
    if (!data) {
      bad('gltf-external', `image ${i} must be embedded, not a link`);
      return;
    }
    const info = readImageInfo(data);
    if (!info) bad('image-format', `image ${i} is not a PNG, JPEG or WebP file`);
    else if (Math.max(info.width, info.height) > PACK_LIMITS.imageSide || info.width * info.height === 0) {
      bad('image-size', `image ${i} is ${info.width}x${info.height}; the limit is ${PACK_LIMITS.imageSide}x${PACK_LIMITS.imageSide}`);
    } else {
      imagePixels[i] = info.width * info.height;
      report.pixels += imagePixels[i];
    }
  });

  const materialCount = list(doc, 'materials', bad).length;
  const textures = list(doc, 'textures', bad);
  const imageCount = list(doc, 'images', bad).length;
  const samplerCount = list(doc, 'samplers', bad).length;
  // The graphics card holds one copy of an image for each sampler it is used with.
  const uploads = new Set<string>();
  const usedImages = new Set<number>();
  textures.forEach((t, i) => {
    if (!isCount(t.source) || t.source >= imageCount) {
      bad('gltf-format', `texture ${i} uses a missing image`);
      return;
    }
    if (t.sampler !== undefined && (!isCount(t.sampler) || t.sampler >= samplerCount)) {
      bad('gltf-format', `texture ${i} uses a missing sampler`);
    }
    const upload = `${t.source}/${String(t.sampler)}`;
    if (!uploads.has(upload) && usedImages.has(t.source)) report.pixels += imagePixels[t.source] ?? 0;
    uploads.add(upload);
    usedImages.add(t.source);
  });
  // Material values end up in shader code. So only numbers, switches and references may pass, never free text.
  list(doc, 'materials', bad).forEach((material, i) => {
    const todo: Json[] = [material];
    const wrong = (key: string) => bad('gltf-format', `material ${i} has a wrong value for "${key.slice(0, 40)}"`);
    while (todo.length > 0) {
      for (const [key, v] of Object.entries(todo.pop()!)) {
        if (key === 'extras') continue;
        if (/texture$/i.test(key)) {
          if (!isObj(v) || !isCount(v.index) || v.index >= textures.length) bad('gltf-format', `material ${i} uses a missing texture`);
          else todo.push(v);
        } else if (key === 'name') {
          if (typeof v !== 'string') wrong(key);
        } else if (key === 'alphaMode') {
          if (!ALPHA_MODES.includes(v)) wrong(key);
        } else if (key === 'texCoord') {
          if (!isCount(v) || v > 3) wrong(key);
        } else if (isObj(v)) todo.push(v);
        else if (Array.isArray(v)) {
          if (v.length > 4 || !v.every((n) => Number.isFinite(n))) wrong(key);
        } else if (typeof v !== 'boolean' && !Number.isFinite(v)) wrong(key);
      }
    }
  });

  const meshes = list(doc, 'meshes', bad).map((mesh, mi) => {
    let vertices = 0;
    known('mesh', mesh);
    const prims = list(mesh, 'primitives', bad);
    for (const prim of prims) {
      known('primitive', prim);
      const attributes = isObj(prim.attributes) ? prim.attributes : {};
      const refs = Object.values(attributes);
      if (prim.indices !== undefined) refs.push(prim.indices);
      if (refs.some((r) => !isCount(r) || r >= accessors.length)) bad('gltf-format', `mesh ${mi} uses missing data`);
      if (prim.material !== undefined && (!isCount(prim.material) || prim.material >= materialCount)) {
        bad('gltf-format', `mesh ${mi} uses a missing material`);
      }
      if (prim.mode !== undefined && (!isCount(prim.mode) || prim.mode > 6)) bad('gltf-format', `mesh ${mi} has a wrong mode`);
      const count = (i: unknown) => (isCount(i) && isCount(accessors[i]?.count) ? (accessors[i].count as number) : 0);
      const points = count(attributes.POSITION);
      if (points === 0) bad('gltf-format', `mesh ${mi} has a primitive without positions`);
      for (const [name, ref] of Object.entries(attributes)) {
        if (!ATTRIBUTE.test(name)) bad('gltf-format', `mesh ${mi} has the vertex data "${name.slice(0, 40)}", which is not supported`);
        else if (count(ref) !== points) bad('gltf-format', `mesh ${mi} has vertex data of different lengths`);
      }
      // An index list can draw the same few points millions of times, so the longer of the two counts.
      vertices += Math.max(points, count(prim.indices));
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
    known('node', node);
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
  // The loader builds every scene of the file, so there may be only one.
  const scenes = list(doc, 'scenes', bad);
  const scene = scenes[0];
  if (scenes.length > 1 || (doc.scene ?? 0) !== 0) bad('gltf-format', 'the file must have exactly one scene');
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
