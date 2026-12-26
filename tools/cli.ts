import { fileURLToPath } from 'node:url';
import { Refusal } from './command.ts';
import { areLibrariesInstalled } from './libraries.ts';
import { runWithVersionInUse, startFinished } from './versions/start.ts';

/** Those that open the user's data when no other is named. Not “migrations”, which tries those of the project on a copy. */
const USE_DATA = new Set(
  'health integrity stats backup restore clean-files password create-key'.split(' '),
);
const NAMES_DATA = /^(--data|--from|--help)(=|$)|^-h$/;

const words = process.argv.slice(2);
const [name = '', ...rest] = words;
const meansUser = !rest.some((word) => NAMES_DATA.test(word));

try {
  if (meansUser && name === 'start') process.exit(await startFinished(rest));
  const code = meansUser && USE_DATA.has(name) ? await runWithVersionInUse(words) : null;
  if (code !== null) process.exit(code);
} catch (error) {
  console.error(error instanceof Refusal ? error.message : error);
  process.exit(2);
}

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
const code = await runTool(words);
// A program that reads slowly would otherwise get only the beginning of a long answer. One like "head" stops reading.
await new Promise((resolve) => process.stdout.once('error', resolve).write('', resolve));
// Whatever is still open, such as an idle connection, must not keep a finished command alive.
process.exit(code);
