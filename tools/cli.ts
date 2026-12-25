import { loadTypeScript } from './typescript.ts';

// The tools use the code of the app and the server, which Node cannot run on its own.
const { runTool } = await loadTypeScript<{ runTool: (words: string[]) => Promise<number> }>(
  'tools/program.ts',
);
// Whatever is still open, such as an idle connection, must not keep a finished command alive.
process.exit(await runTool(process.argv.slice(2)));
