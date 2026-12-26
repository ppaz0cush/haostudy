import { createServer } from 'vite';
import { Refusal, type Command } from '../command.ts';
import { requireAllData } from '../data/check.ts';
import { developmentData, REPOSITORY } from '../data/folder.ts';
import { takeLock } from '../data/lock.ts';
import { updateDatabase } from '../data/update.ts';
import { choosePort, DEV_PORT, isFree } from '../ports.ts';
import { untilStopped } from './start.ts';

export const dev: Command = {
  name: 'dev',
  summary: 'The app for development with data of its own, also as "npm run dev"',
  help: `Updates the database for development (.wrangler) and starts Vite.

  --port <number>     Otherwise PORT, or ${DEV_PORT}`,
  options: { port: { type: 'string' } },
  async run({ option }) {
    const port = choosePort(option('port'), DEV_PORT);
    const folder = developmentData();
    const release = takeLock(folder);
    if (!release) throw new Refusal('A development server is running in this folder already.');
    try {
      if (!(await isFree(port))) {
        throw new Refusal(
          `Something else is using port ${port}. Choose another one: PORT=5191 npm run dev`,
        );
      }
      await requireAllData(folder);
      await updateDatabase(folder);
      // Whatever the environment says: development never touches the user's data.
      process.env.HAOSTUDY_STATE = folder.state;
      const server = await createServer({
        root: REPOSITORY,
        server: { port, strictPort: true },
      });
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
