import { createBuilder, preview } from 'vite';
import { tellStoppedApp } from '../backup/last-backup.ts';
import { Refusal, tell, type Command } from '../command.ts';
import { askWhoIsThere } from '../data/address.ts';
import { requireAllData } from '../data/check.ts';
import { REPOSITORY, userData, type DataFolder } from '../data/folder.ts';
import { takeLock } from '../data/lock.ts';
import { updateDatabase } from '../data/update.ts';
import { openInWindows } from '../windows/open.ts';

export const PORT = 5180;

export const start: Command = {
  name: 'start',
  summary: 'The app for daily use, also as "npm start"',
  help: `Copies the database if an update is waiting, builds the app, updates the database and serves the app until
Ctrl+C. When it is running already, nothing happens.

  --data <folder>     Where the data is. Otherwise HAOSTUDY_DATA, or ~/.haostudy
  --port <number>     Otherwise PORT, or ${PORT}
  --open              Shows it in the browser of Windows. For tools/windows/HaoStudy.cmd, in WSL`,
  options: { data: { type: 'string' }, port: { type: 'string' }, open: { type: 'boolean' } },
  async run({ option, has }) {
    const folder = userData(option('data'));
    const port = Number(option('port') ?? process.env.PORT ?? PORT);
    const address = `http://localhost:${port}`;
    const answer = await askWhoIsThere(address);
    const isHaoStudy = answer !== null && answer !== 'another program';
    const release = takeLock(folder);
    if (!release) {
      if (!isHaoStudy) {
        throw new Refusal(
          `The data in ${folder.path} is in use, but HaoStudy does not answer at ${address}. It is just starting, runs at another port, or another command is working with the data.`,
        );
      }
      if (has('open')) await openInWindows(address);
      return {
        isFine: true,
        text: `HaoStudy is running already: ${address}`,
        data: { address, isNew: false },
      };
    }
    try {
      if (answer) {
        throw new Refusal(
          `${isHaoStudy ? 'HaoStudy' : 'Another program'} is using ${address}, but not with the data in ${folder.path}. Stop it first.`,
        );
      }
      await serve(folder, port);
      tell(`\nHaoStudy is running: ${address}\nYour data is in ${folder.path}. Ctrl+C stops it.\n`);
      if (has('open')) void openInWindows(address);
      await untilStopped();
    } finally {
      release();
    }
  },
};

async function serve(folder: DataFolder, port: number): Promise<void> {
  // Also read by vite.config.ts, for the runtime of the server.
  process.env.HAOSTUDY_STATE = folder.state;
  process.env.PORT = String(port);
  const options = {
    root: REPOSITORY,
    // Anything but "production" makes a server that belongs to one computer.
    mode: 'desktop',
    build: { outDir: folder.app, emptyOutDir: true },
  };
  await requireAllData(folder);
  tell('Building the app …');
  // Both parts, the app and the server. Vite's simpler build() makes only the first.
  await (await createBuilder({ ...options, logLevel: 'error' })).buildApp();
  // Not before: when building fails, the version from yesterday can still use the data.
  await updateDatabase(folder);
  await tellStoppedApp(folder);
  await preview(options);
}

export const untilStopped = (): Promise<void> =>
  new Promise((resolve) => {
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
      process.once(signal, () => resolve());
  });
