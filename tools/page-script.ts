import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'vite';
import { ALIAS } from './typescript.ts';

const FOLDER = fileURLToPath(new URL('../src/page-script', import.meta.url));
const NAME = 'virtual:page-script';

/**
 * What the script uses of the browser. It gets all of it as parameters: a page can have a `const Text` or a `class Storage` of its own, and from then on, everybody on the page would get that.
 * `tests/build/page-script.test.ts` says what is missing.
 */
const USED =
  'window document fetch setTimeout clearTimeout setInterval clearInterval Object Array String Number Boolean JSON Math Date Map Set WeakMap WeakSet RegExp Promise Error TypeError Proxy Reflect Storage URL TextEncoder AbortSignal MutationObserver Event Text Element HTMLInputElement HTMLSelectElement HTMLTextAreaElement'.split(
    ' ',
  );

/** The script for private pages of Render, as a text that the server can write into a page: one line, so that the lines of the page keep their numbers. */
export async function buildPageScript(): Promise<string> {
  const built = await build({
    configFile: false,
    logLevel: 'error',
    resolve: { alias: ALIAS },
    build: {
      write: false,
      minify: true,
      target: 'es2022',
      lib: { entry: `${FOLDER}/index.ts`, formats: ['iife'], name: 'page' },
    },
  });
  const [result] = built as { output: { code: string }[] }[];
  // Only within a text can there be a new line by now.
  const inner = result!.output[0]!.code.trim().replaceAll('\n', String.raw`\n`);
  const code = `(function(${USED.join()}){${inner}})(${USED.join()})`;
  // Either would end the script in the middle of the page.
  if (/<\/script|<!--/i.test(code))
    throw new Error('The script for private pages cannot stand in HTML');
  return code;
}

/** Lets the server import it. */
export function pageScriptPlugin(): Plugin {
  let script: Promise<string> | undefined;
  return {
    name: 'haostudy:page-script',
    resolveId: (id) => (id === NAME ? `\0${NAME}` : null),
    async load(id) {
      if (id !== `\0${NAME}`) return null;
      for (const file of readdirSync(FOLDER)) this.addWatchFile(`${FOLDER}/${file}`);
      if (this.environment.mode === 'dev') script = undefined;
      script ??= buildPageScript();
      return `export default ${JSON.stringify(await script)};`;
    },
  };
}
