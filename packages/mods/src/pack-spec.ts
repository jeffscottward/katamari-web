/** An npm package name with an exact version or a tag ("latest" when nothing is given). */
export interface PackSpec {
  name: string;
  version: string;
}

const NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,63}$/;

/** Reads what a player types: `name`, `@scope/name`, `name@1.2.3` or an npmjs.com package link. */
export function parsePackSpec(input: string): PackSpec | null {
  let text = input.trim();
  const link = /^https:\/\/(?:www\.)?npmjs\.com\/package\/([^?#]+)/.exec(text);
  if (link) text = link[1]!.replace(/\/$/, '').replace('/v/', '@');
  text = text.replace(/^npm (?:i|install) /, '');
  const at = text.indexOf('@', 1);
  const name = at > 0 ? text.slice(0, at) : text;
  const version = at > 0 ? text.slice(at + 1) : 'latest';
  if (name.length > 214 || !NAME.test(name) || !VERSION.test(version)) return null;
  return { name, version };
}

const semver = (v: string) => /^(\d+)\.(\d+)\.(\d+)(-.+)?$/.exec(v);

/** True when `a` is a later release than `b`. A pre-release counts as older than its release. */
export function isNewerVersion(a: string, b: string): boolean {
  const x = semver(a);
  const y = semver(b);
  if (!x || !y) return false;
  for (let i = 1; i <= 3; i += 1) {
    const d = Number(x[i]) - Number(y[i]);
    if (d !== 0) return d > 0;
  }
  return !x[4] && Boolean(y[4]);
}
