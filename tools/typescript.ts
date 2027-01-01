import { fileURLToPath } from 'node:url';
import { runnerImport, type Plugin } from 'vite';
import { parse as parseYaml } from 'yaml';

/** The app's own names for its folders. `tsconfig.app.json` has the same. */
export const ALIAS = { '@': fileURLToPath(new URL('../src', import.meta.url)) };

/** The example content is authored as YAML and shipped as plain JSON, so no parser reaches the browser. */
export function yamlPlugin(): Plugin {
  return {
    name: 'haostudy:yaml',
    enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('.yaml')) return null;
      return { code: `export default ${JSON.stringify(parseYaml(code))}`, map: null };
    },
  };
}

/**
 * Runs code of the app or the server in Node, for tools and tests, exactly as it is built otherwise. The path is
 * relative to the repository. Modules are not shared between two calls.
 */
export async function loadTypeScript<T>(path: string): Promise<T> {
  const { module } = await runnerImport<T>(fileURLToPath(new URL(`../${path}`, import.meta.url)), {
    configFile: false,
    logLevel: 'error',
    plugins: [yamlPlugin()],
    resolve: { alias: ALIAS },
  });
  return module;
}
