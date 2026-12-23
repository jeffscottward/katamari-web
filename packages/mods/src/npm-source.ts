import { PACK_LIMITS } from '@jeffscottward/katamari-schema';
import { PackError } from './errors.js';
import type { PackSpec } from './pack-spec.js';
import { readCapped } from './tar.js';

export const NPM_REGISTRY = 'https://registry.npmjs.org';
/** npm keyword that puts a package in the in-game gallery. */
export const PACK_KEYWORD = 'katamari-pack';

export type FetchLike = (url: string) => Promise<Response>;

export interface NpmSearchHit {
  name: string;
  version: string;
  description: string;
  publisher: string;
}

export interface NpmDownload {
  name: string;
  version: string;
  integrity: string;
  tgz: Uint8Array;
}

const offline = () => new PackError('npm cannot be reached. Check your connection and try again.');

async function getJson(fetchFn: FetchLike, url: string, missing: string): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetchFn(url);
  } catch {
    throw offline();
  }
  if (res.status === 404) throw new PackError(missing);
  if (!res.ok || !res.body) throw new PackError(`npm answered with error ${res.status}. Try again later.`);
  try {
    const bytes = await readCapped(res.body, 4 * 1048576, 'npm answer');
    return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
  } catch (err) {
    if (err instanceof PackError) throw err;
    throw new PackError('npm sent an answer that cannot be read.');
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export async function searchPacks(fetchFn: FetchLike, text = ''): Promise<NpmSearchHit[]> {
  const query = encodeURIComponent(`keywords:${PACK_KEYWORD} ${text}`.trim());
  const body = await getJson(fetchFn, `${NPM_REGISTRY}/-/v1/search?text=${query}&size=40`, 'npm search is not available.');
  const hits = Array.isArray(body.objects) ? body.objects : [];
  return hits.flatMap((hit: { package?: Record<string, unknown> } | null) => {
    const p = hit?.package;
    if (!p || !str(p.name)) return [];
    const publisher = p.publisher as { username?: unknown } | undefined;
    return [
      {
        name: str(p.name),
        version: str(p.version),
        description: str(p.description).slice(0, 300),
        publisher: str(publisher?.username),
      },
    ];
  });
}

const metaUrl = (spec: PackSpec) =>
  `${NPM_REGISTRY}/${spec.name.replace('/', '%2f')}/${encodeURIComponent(spec.version)}`;

export async function latestVersion(fetchFn: FetchLike, name: string): Promise<string> {
  const meta = await getJson(fetchFn, metaUrl({ name, version: 'latest' }), `"${name}" is not on npm.`);
  return str(meta.version);
}

async function sha512Base64(bytes: Uint8Array): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-512', bytes as Uint8Array<ArrayBuffer>));
  return btoa(String.fromCharCode(...hash));
}

/** Downloads one published version and proves that the bytes are the ones npm lists for it. */
export async function downloadPack(fetchFn: FetchLike, spec: PackSpec): Promise<NpmDownload> {
  const label = spec.version === 'latest' ? spec.name : `${spec.name}@${spec.version}`;
  const meta = await getJson(fetchFn, metaUrl(spec), `"${label}" is not on npm.`);
  const dist = (meta.dist ?? {}) as Record<string, unknown>;
  const integrity = str(dist.integrity);
  const tarball = str(dist.tarball);
  if (str(meta.name) !== spec.name || !str(meta.version)) throw new PackError('npm sent data for a different package.');
  if (!tarball.startsWith(`${NPM_REGISTRY}/`)) {
    throw new PackError('The package file is not on the npm registry, so it was not downloaded.');
  }
  const expected = /(?:^|\s)sha512-([A-Za-z0-9+/=]+)/.exec(integrity)?.[1];
  if (!expected) throw new PackError('npm lists no SHA-512 checksum for this package, so it was not installed.');
  if (typeof dist.unpackedSize === 'number' && dist.unpackedSize > PACK_LIMITS.unpackedBytes) {
    throw new PackError(`The package is larger than ${PACK_LIMITS.unpackedBytes / 1048576} MB.`);
  }

  let tgz: Uint8Array;
  try {
    const res = await fetchFn(tarball);
    if (!res.ok || !res.body) throw new PackError(`The package download failed with error ${res.status}.`);
    tgz = await readCapped(res.body, PACK_LIMITS.downloadBytes, 'download');
  } catch (err) {
    throw err instanceof PackError ? err : offline();
  }
  if ((await sha512Base64(tgz)) !== expected) {
    throw new PackError('The download does not match the checksum on npm, so it was not installed.', [
      { file: 'package', rule: 'integrity', message: 'SHA-512 does not match' },
    ]);
  }
  return { name: spec.name, version: str(meta.version), integrity, tgz };
}
