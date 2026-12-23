import type { KatamariCharacterDef, KatamariLevelDef, KatamariPackManifest } from '@jeffscottward/katamari-schema';
import { RESERVED_PACK_IDS } from '@jeffscottward/katamari-schema';
import { PACK_KEYWORD } from './npm-source.js';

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
  author: string;
  description?: string;
  version?: string;
}

const json = (v: unknown) => new TextEncoder().encode(`${JSON.stringify(v, null, 2)}\n`);
const text = (v: string) => new TextEncoder().encode(v);

function packFiles(
  id: string,
  info: ExportInfo,
  packType: KatamariPackManifest['packType'],
  entries: KatamariPackManifest['entries'],
  credits: string,
  content: Array<[string, Uint8Array]>,
): Map<string, Uint8Array> {
  const version = info.version ?? '1.0.0';
  const description = info.description ?? `${info.title}, a Katamari Web pack`;
  const manifest: KatamariPackManifest = {
    schemaVersion: '1.0.0',
    id,
    name: info.title,
    version,
    packType,
    description,
    entries,
    license: 'CC0-1.0',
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
        keywords: [PACK_KEYWORD],
        license: 'CC0-1.0',
        author: info.author,
      }),
    ],
    ['pack.json', json(manifest)],
    ['CREDITS.md', text(credits)],
    [
      'README.md',
      text(
        `# ${info.title}\n\nA content pack for [Katamari Web](https://katamari.jeffscott.world).\n\nPublish it with \`npm publish <this file>.tgz --access public\`. Then players find it in the game under Gallery.\n`,
      ),
    ],
    ...content,
  ]);
}

/** A player's level as a pack. `ownerOf` gives the npm name of the pack an object comes from. */
export function levelPackFiles(
  level: KatamariLevelDef,
  info: ExportInfo,
  ownerOf: (objectId: string) => string | undefined,
): Map<string, Uint8Array> {
  const id = toPackId(info.title);
  const deps = new Set(level.placements.map((p) => ownerOf(p.objectId)).filter((n): n is string => Boolean(n)));
  const out: KatamariLevelDef = { ...level, id: `${id}:level`, packDependencies: [...deps].sort(), author: info.author };
  return packFiles(
    id,
    info,
    'levels',
    { levels: ['levels/level.json'] },
    `# Credits\n\nLevel by ${info.author}. CC0-1.0.\n\nObjects come from: ${[...deps].join(', ') || 'none'}.\n`,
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
  const ext = def.model.gltf.endsWith('.glb') ? 'glb' : 'gltf';
  const out: KatamariCharacterDef = {
    ...def,
    id: `${id}:character`,
    model: { ...def.model, gltf: `models/character.${ext}` },
    author: info.author,
  };
  return packFiles(
    id,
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
