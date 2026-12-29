import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { Refusal, type Command } from '../command.ts';
import { requireAllData } from '../data/check.ts';
import { developmentData, REPOSITORY } from '../data/folder.ts';
import { takeLock } from '../data/lock.ts';
import { updateDatabase } from '../data/update.ts';
import { chooseDevPort, DEV_PORT } from '../ports.ts';
import { untilStopped } from './start.ts';

export const dev: Command = {
  name: 'dev',
  summary: 'The app for development with data of its own, also as "npm run dev"',
  help: `Updates the database for development (.wrangler) and starts Vite, which says at which address.

  --port <number>     Otherwise PORT, or else ${DEV_PORT} or the next one that is free`,
  options: { port: { type: 'string' } },
  async run({ option }) {
    const folder = developmentData();
    /** Where it is, for whoever starts it a second time. */
    const note = join(folder.path, 'address');
    const forget = () => rmSync(note, { force: true });
    const release = takeLock(folder);
    if (!release) {
      const address = existsSync(note) ? `: ${readFileSync(note, 'utf8')}` : '.';
      throw new Refusal(`A development server is running in this folder already${address}`);
    }
    forget();
    // Vite ends the program by itself when somebody stops it from outside.
    process.once('exit', forget);
    try {
      const { port, strictPort } = await chooseDevPort(option('port'));
      await requireAllData(folder);
      await updateDatabase(folder);
      // Whatever the environment says: development never touches the user's data.
      process.env.HAOSTUDY_STATE = folder.state;
      const server = await createServer({
        root: REPOSITORY,
        server: { port, strictPort },
      });
      await server.listen();
      server.printUrls();
      writeFileSync(note, server.resolvedUrls!.local[0]!);
      server.bindCLIShortcuts({ print: true });
      await untilStopped();
      await server.close();
    } finally {
      release();
    }
  },
};
