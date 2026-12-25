import { loadTypeScript } from './typescript.ts';

// The tools use the code of the app and the server, which Node cannot run on its own.
const { runTool } = await loadTypeScript<{ runTool: (words: string[]) => Promise<number> }>(
  'tools/program.ts',
);
const code = await runTool(process.argv.slice(2));
// A program that reads slowly would otherwise get only the beginning of a long answer. One like "head" stops reading.
await new Promise((resolve) => process.stdout.once('error', resolve).write('', resolve));
// Whatever is still open, such as an idle connection, must not keep a finished command alive.
process.exit(code);
