const NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,63}$/;

/** Name and version from the package.json of a pack, or null when one is missing or not valid. */
export function readPackageJson(bytes: Uint8Array | undefined): { name: string; version: string } | null {
  if (!bytes) return null;
  try {
    const { name, version } = JSON.parse(new TextDecoder().decode(bytes)) as { name?: unknown; version?: unknown };
    if (typeof name !== 'string' || typeof version !== 'string') return null;
    return name.length <= 214 && NAME.test(name) && VERSION.test(version) ? { name, version } : null;
  } catch {
    return null;
  }
}
