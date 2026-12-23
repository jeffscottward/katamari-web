import type { KatamariCharacterDef, KatamariLevelDef, KatamariPackManifest } from '@jeffscottward/katamari-schema';
import { RESERVED_PACK_IDS } from '@jeffscottward/katamari-schema';

/** "My Cool Level!" -> "my-cool-level". Always a valid pack ID that is not reserved. */
export function toPackId(name: string): string {
  const slug = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/, '');
  if (slug.length < 2) return `pack-${slug || 'custom'}`;
  return RESERVED_PACK_IDS.has(slug) ? `my-${slug}` : slug;
}

export interface ExportInfo {
  title: string;
  /** Who exports. The author of the original stays named next to them. */
  author: string;
  description?: string;
  version?: string;
}

const json = (v: unknown) => new TextEncoder().encode(`${JSON.stringify(v, null, 2)}\n`);
const text = (v: string) => new TextEncoder().encode(v);

/** Licenses known to allow a changed copy. Anything else, also a license we cannot read, stays closed. */
const OPEN_LICENSE =
  /^(CC0-1\.0|CC-BY(-NC)?(-SA)?-\d\.\d|MIT(-0)?|Apache-2\.0|0BSD|BSD-[23]-Clause|ISC|Zlib|Unlicense|OFL-1\.1)$/i;

export function mayShare(license: string): boolean {
  return OPEN_LICENSE.test(license.trim());
}

function requireShareable(license: string): void {
  if (!mayShare(license)) throw new Error(`The original has the license "${license}", which does not clearly allow sharing changed copies.`);
}

function packFiles(
  id: string,
  license: string,
  info: ExportInfo,
  packType: KatamariPackManifest['packType'],
  entries: KatamariPackManifest['entries'],
  credits: string,
  content: Array<[string, Uint8Array]>,
): Map<string, Uint8Array> {
  const version = info.version ?? '1.0.0';
  const description = info.description ?? `${info.title}, a Bundlebop pack`;
  const manifest: KatamariPackManifest = {
    schemaVersion: '1.0.0',
    id,
    name: info.title,
    version,
    packType,
    description,
    entries,
    license,
    author: info.author,
    creditsFile: 'CREDITS.md',
  };
  return new Map([
    [
      'package.json',
      json({
        name: `katamari-pack-${id}`,
        version,
        description,
        private: true,
        license,
        author: info.author,
      }),
    ],
    ['pack.json', json(manifest)],
    ['CREDITS.md', text(credits)],
    [
      'README.md',
      text(
        `# ${info.title}\n\nA content pack for [Bundlebop](https://katamari.jeffscott.world).\n\nTo play it, open the .tgz file in the game: Gallery, My packs. To put it into the game for everyone, unpack it into\n\`packs/${id}\` and open a pull request. The steps are in\n[CONTRIBUTING.md](https://github.com/jeffscottward/katamari-web/blob/main/CONTRIBUTING.md).\n`,
      ),
    ],
    ...content,
  ]);
}

/** A player's level as a pack. `ownerOf` gives the package name of the pack an object comes from. */
export function levelPackFiles(
  level: KatamariLevelDef,
  info: ExportInfo,
  ownerOf: (id: string, kind?: 'object' | 'scenery') => string | undefined,
): Map<string, Uint8Array> {
  // Not the ID of a pack this level takes objects or scenery from: its models would be looked for in the new pack.
  const objects = level.placements.map((p) => p.objectId);
  const models = [...(level.scenery ?? []), ...level.surfaces].flatMap((s) => (s.model ? [s.model] : []));
  const wanted = toPackId(info.title);
  const id = [...objects, ...models].some((s) => s.startsWith(`${wanted}:`)) ? `my-${wanted}` : wanted;
  const deps = new Set([...objects.map((o) => ownerOf(o)), ...models.map((m) => ownerOf(m, 'scenery'))].filter((n): n is string => Boolean(n)));
  requireShareable(level.license);
  const original = level.author === 'player' || level.author === info.author ? '' : level.author;
  const out: KatamariLevelDef = {
    ...level,
    id: `${id}:level`,
    packDependencies: [...new Set([...level.packDependencies, ...deps])].sort(),
    author: original ? `${info.author}, after a level by ${original}` : info.author,
  };
  return packFiles(
    id,
    level.license,
    info,
    'levels',
    { levels: ['levels/level.json'] },
    `# Credits\n\nLevel by ${out.author}. License: ${level.license}.\n\nObjects come from: ${[...deps].join(', ') || 'none'}.\n`,
    [['levels/level.json', json(out)]],
  );
}

/** A customized character as a pack, with its own copy of the model and the credits of that model. */
export function characterPackFiles(
  def: KatamariCharacterDef,
  model: Uint8Array,
  modelCredits: string,
  info: ExportInfo,
): Map<string, Uint8Array> {
  const id = toPackId(info.title);
  requireShareable(def.license);
  const ext = def.model.gltf.endsWith('.glb') ? 'glb' : 'gltf';
  const out: KatamariCharacterDef = {
    ...def,
    id: `${id}:character`,
    model: { ...def.model, gltf: `models/character.${ext}` },
    author: def.author === info.author ? info.author : `${info.author}, model by ${def.author}`,
  };
  return packFiles(
    id,
    def.license,
    info,
    'characters',
    { characters: ['characters/character.json'] },
    `# Credits\n\nLook by ${info.author}. The model comes from another pack:\n\n${modelCredits}\n`,
    [
      ['characters/character.json', json(out)],
      [`models/character.${ext}`, model],
    ],
  );
}
