import { createServer } from 'vite';
import { Refusal, type Command } from '../command.ts';
import { requireAllData } from '../data/check.ts';
import { developmentData, REPOSITORY } from '../data/folder.ts';
import { takeLock } from '../data/lock.ts';
import { updateDatabase } from '../data/update.ts';
import { untilStopped } from './start.ts';

export const dev: Command = {
  name: 'dev',
  summary: 'The app for development with data of its own, also as "npm run dev"',
  help: `Updates the database for development (.wrangler) and starts Vite.

  --port <number>     Otherwise PORT, or 5181`,
  options: { port: { type: 'string' } },
  async run({ option }) {
    const folder = developmentData();
    const release = takeLock(folder);
    if (!release) throw new Refusal('A development server is running in this folder already.');
    try {
      await requireAllData(folder);
      await updateDatabase(folder);
      const port = option('port');
      if (port) process.env.PORT = port;
      // Whatever the environment says: development never touches the user's data.
      process.env.HAOSTUDY_STATE = folder.state;
      const server = await createServer({ root: REPOSITORY });
      await server.listen();
      server.printUrls();
      server.bindCLIShortcuts({ print: true });
      await untilStopped();
      await server.close();
    } finally {
      release();
    }
  },
};
