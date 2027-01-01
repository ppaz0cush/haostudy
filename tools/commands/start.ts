import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createBuilder, preview } from 'vite';
import { Refusal, tell, type Command } from '../command.ts';
import { REPOSITORY, dataFolderAt } from '../data/folder.ts';
import { takeLock } from '../data/lock.ts';
import { updateDatabase } from '../data/update.ts';
import { choosePort, findFreePort, isFree } from '../ports.ts';

export const start: Command = {
  name: 'start',
  summary: 'The app as it is on the website, with the data in a folder. Also as "npm start"',
  help: `For showing a version to somebody, or trying it out. Builds the app, serves it until Ctrl+C, and keeps everything in the folder.

  --data <folder>     Where the data is. A new folder begins with nothing
  --app <folder>      Where the built app is. It is only built when this folder does not exist, so a version stays as it
                      was, whatever happens to the code. Without it, every start builds the app
  --port <number>     Otherwise PORT, or else a free one`,
  options: { data: { type: 'string' }, app: { type: 'string' }, port: { type: 'string' } },
  async run({ option }) {
    const data = option('data');
    if (data === undefined) throw new Refusal('Name the folder with the data: --data <folder>');
    const folder = dataFolderAt(data);
    const port = choosePort(option('port'), await findFreePort());
    const release = takeLock(folder);
    if (!release) throw new Refusal(`HaoStudy is running already with the data in ${folder.path}.`);
    try {
      if (!(await isFree(port))) throw new Refusal(`Something else uses port ${port}.`);
      const chosen = option('app');
      const app = resolve(chosen ?? folder.app);
      const options = {
        root: REPOSITORY,
        // Anything but "production" makes a server that belongs to one computer.
        mode: 'desktop',
        build: { outDir: app, emptyOutDir: true },
      };
      // Read by vite.config.ts, for the runtime of the server.
      process.env.HAOSTUDY_STATE = folder.state;
      if (chosen === undefined || !existsSync(app)) {
        tell('Building the app …');
        // Both parts, the app and the server. Vite's simpler build() makes only the first.
        await (await createBuilder({ ...options, logLevel: 'error' })).buildApp();
      }
      await updateDatabase(folder);
      serveFrom(app);
      // Not "localhost": where that has two addresses, Node may listen at one and look for the app at the other.
      await preview({ ...options, preview: { host: '127.0.0.1', port, strictPort: true } });
      tell(
        `\nHaoStudy is running: http://localhost:${port}\nIts data is in ${folder.path}. Ctrl+C stops it.\n`,
      );
      await untilStopped();
    } finally {
      release();
    }
  },
};

/** Cloudflare's plugin notes here what was built last in this project, and would serve that, whichever folder is meant. */
function serveFrom(app: string): void {
  const note = join(REPOSITORY, '.wrangler/deploy/config.json');
  mkdirSync(dirname(note), { recursive: true });
  const configPath = join(app, 'haostudy/wrangler.json');
  writeFileSync(note, JSON.stringify({ configPath, auxiliaryWorkers: [] }));
}

export const untilStopped = (): Promise<void> =>
  new Promise((stop) => {
    // Not only the first: Ctrl+C can come from the terminal and once more from npm, and Node would end everything at once
    // when nobody listens any more.
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => stop());
  });
