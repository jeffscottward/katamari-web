import { PACK_LIMITS } from '@jeffscottward/katamari-schema';
import { PackError } from './errors.js';

const BLOCK = 512;
/** Data files only. Everything else in a package, JavaScript included, is dropped without being read. */
const KEEP = /(\.(json|gltf|glb|png|jpe?g|webp|md)|(^|\/)LICENSE)$/i;

const tooBig = (what: string, bytes: number) =>
  new PackError(`The ${what} is larger than ${bytes / 1048576} MB.`, [
    { file: 'package', rule: 'pack-size', message: `the ${what} is larger than ${bytes / 1048576} MB` },
  ]);

/** Reads a stream and stops as soon as it is longer than `limit`. */
export async function readCapped(
  stream: ReadableStream<Uint8Array>,
  limit: number,
  what: string,
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      throw tooBig(what, limit);
    }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function asStream(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new Blob([bytes as Uint8Array<ArrayBuffer>]).stream() as ReadableStream<Uint8Array>;
}

function damaged(detail: string): PackError {
  return new PackError('This file is not a valid npm package (.tgz).', [
    { file: 'package', rule: 'archive', message: detail },
  ]);
}

/** Unpacks an npm tarball in memory. The first folder ("package/") is removed from each path. */
export async function readTgz(tgz: Uint8Array): Promise<Map<string, Uint8Array>> {
  if (tgz.length > PACK_LIMITS.downloadBytes) throw tooBig('download', PACK_LIMITS.downloadBytes);
  let tar: Uint8Array;
  try {
    const unzipped = asStream(tgz).pipeThrough(
      new DecompressionStream('gzip') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>,
    );
    tar = await readCapped(unzipped, PACK_LIMITS.unpackedBytes, 'unpacked pack');
  } catch (err) {
    if (err instanceof PackError) throw err;
    throw damaged('the gzip data is damaged');
  }

  const text = new TextDecoder();
  const field = (at: number, len: number) => text.decode(tar.subarray(at, at + len)).split('\0', 1)[0]!;
  const files = new Map<string, Uint8Array>();
  let longName: string | null = null;
  let entries = 0;
  for (let at = 0; at + BLOCK <= tar.length; ) {
    if (tar[at] === 0) break;
    const size = parseInt(field(at + 124, 12).trim() || '0', 8);
    const type = String.fromCharCode(tar[at + 156]!);
    const start = at + BLOCK;
    if (!Number.isInteger(size) || size < 0 || start + size > tar.length) throw damaged('an entry is cut off');
    const body = tar.subarray(start, start + size);
    if (type === 'x') {
      // pax header: "<length> path=<name>\n"
      longName = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(text.decode(body))?.[1] ?? longName;
    } else if (type === 'L') {
      longName = text.decode(body).split('\0', 1)[0]!;
    } else {
      const prefix = field(at + 257, 5) === 'ustar' ? field(at + 345, 155) : '';
      const full = longName ?? (prefix ? `${prefix}/${field(at, 100)}` : field(at, 100));
      longName = null;
      entries += 1;
      if (entries > PACK_LIMITS.files * 3) throw damaged('too many files');
      const path = full.replace(/^\.\//, '').split('/').slice(1).join('/');
      if ((type === '0' || type === '\0') && path && KEEP.test(path)) {
        if (files.size >= PACK_LIMITS.files) {
          throw new PackError(`The pack has more than ${PACK_LIMITS.files} data files.`, [
            { file: 'package', rule: 'pack-size', message: `more than ${PACK_LIMITS.files} data files` },
          ]);
        }
        files.set(path, body.slice());
      }
    }
    at = start + Math.ceil(size / BLOCK) * BLOCK;
  }
  if (files.size === 0) throw damaged('no data files found');
  return files;
}

function header(path: string, size: number): Uint8Array {
  const h = new Uint8Array(BLOCK);
  const put = (at: number, s: string) => h.set(new TextEncoder().encode(s), at);
  const octal = (n: number, len: number) => `${n.toString(8).padStart(len - 1, '0')}\0`;
  let name = path;
  if (name.length > 100) {
    const cut = path.lastIndexOf('/', 155);
    if (cut < 0 || path.length - cut - 1 > 100) throw new Error(`Path too long for a tar file: ${path}`);
    name = path.slice(cut + 1);
    put(345, path.slice(0, cut));
  }
  put(0, name);
  put(100, octal(0o644, 8));
  put(108, octal(0, 8));
  put(116, octal(0, 8));
  put(124, octal(size, 12));
  put(136, octal(499162500, 12)); // the fixed 1985 date npm uses, so equal content gives equal files
  put(148, '        ');
  put(156, '0');
  put(257, 'ustar\0');
  put(263, '00');
  put(148, `${h.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0')}\0 `);
  return h;
}

/** Packs files the way `npm pack` does, so the result can be given to `npm publish <file>.tgz`. */
export async function writeTgz(files: ReadonlyMap<string, Uint8Array>): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  for (const [path, bytes] of files) {
    parts.push(header(`package/${path}`, bytes.length), bytes);
    const rest = bytes.length % BLOCK;
    if (rest) parts.push(new Uint8Array(BLOCK - rest));
  }
  parts.push(new Uint8Array(BLOCK * 2));
  const zipped = (new Blob(parts as Uint8Array<ArrayBuffer>[]).stream() as ReadableStream<Uint8Array>).pipeThrough(
    new CompressionStream('gzip') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>,
  );
  return new Uint8Array(await new Response(zipped as unknown as BodyInit).arrayBuffer());
}
