import { fileURLToPath } from 'node:url';
import { areLibrariesInstalled } from './libraries.ts';

if (!areLibrariesInstalled(fileURLToPath(new URL('..', import.meta.url)))) {
  console.error(
    'The libraries in the folder “node_modules” are missing, or belong to another version of HaoStudy. This installs the right ones:\n\n  npm ci\n',
  );
  process.exit(2);
}
// Not before, because it needs the libraries.
const { loadTypeScript } = await import('./typescript.ts');
// The tools use the code of the app and the server, which Node cannot run on its own.
const { runTool } = await loadTypeScript<{ runTool: (words: string[]) => Promise<number> }>(
  'tools/program.ts',
);
const code = await runTool(process.argv.slice(2));
// A program that reads slowly would otherwise get only the beginning of a long answer. One like "head" stops reading.
await new Promise((resolve) => process.stdout.once('error', resolve).write('', resolve));
// Whatever is still open, such as an idle connection, must not keep a finished command alive.
process.exit(code);
