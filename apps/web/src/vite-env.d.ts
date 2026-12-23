/// <reference types="vite/client" />

/** Made by vite-repo-modules.ts: every pack folder in packs/. */
declare module 'virtual:repo-modules' {
  // An import statement would turn this file into a module, and the declaration would have no effect.
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  export const REPO_MODULES: ReadonlyArray<import('./mods-service.js').RepoModule>;
}
