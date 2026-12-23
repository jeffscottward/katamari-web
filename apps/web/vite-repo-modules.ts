import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeTgz } from '@jeffscottward/katamari-mods';
import { checkRepoPacks, readPackDirectory } from '@jeffscottward/katamari-schema/node';
import type { Plugin } from 'vite';

const ID = 'virtual:repo-modules';
const REPO = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Puts every folder of packs/ into the game: each becomes one .tgz file on the address of the game, and
 * `virtual:repo-modules` exports the list as REPO_MODULES. A pack that breaks a rule stops the build.
 */
export function repoModules(): Plugin {
  let building = false;
  return {
    name: 'repo-modules',
    configResolved: (config) => void (building = config.command === 'build'),
    resolveId: (id) => (id === ID ? `\0${ID}` : undefined),
    async load(id) {
      if (id !== `\0${ID}`) return undefined;
      const { modules, issues } = checkRepoPacks(REPO);
      if (issues.length > 0) this.error(issues.map((i) => `${i.path}: ${i.message}`).join('\n'));
      const rows: string[] = [];
      for (const { folder, dir, packageName, pack } of modules) {
        let url = JSON.stringify(`/modules/${folder}.tgz`);
        if (building) {
          const source = await writeTgz(readPackDirectory(dir));
          url = `import.meta.ROLLUP_FILE_URL_${this.emitFile({ type: 'asset', name: `${folder}.tgz`, source })}`;
        }
        rows.push(`{"id":${JSON.stringify(folder)},"packageName":${JSON.stringify(packageName)},"title":${JSON.stringify(pack.manifest.name)},"url":${url}}`);
      }
      return `export const REPO_MODULES = [${rows.join(',')}];`;
    },
    configureServer(server) {
      server.middlewares.use('/modules', (req, res, next) => {
        // basename: a request can never leave packs/.
        const folder = path.basename(req.url?.split('?')[0] ?? '', '.tgz');
        const pack = checkRepoPacks(REPO).modules.find((m) => m.folder === folder);
        if (!pack) return next();
        writeTgz(readPackDirectory(pack.dir)).then((tgz) => {
          res.setHeader('Content-Type', 'application/gzip');
          res.end(tgz);
        }, next);
      });
    },
  };
}
