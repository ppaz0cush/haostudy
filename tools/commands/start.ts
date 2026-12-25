import { createBuilder, preview } from 'vite';
import { Refusal, tell, type Command } from '../command.ts';
import { requireAllData } from '../data/check.ts';
import { REPOSITORY, userData, type DataFolder } from '../data/folder.ts';
import { takeLock } from '../data/lock.ts';
import { updateDatabase } from '../data/update.ts';

const PORT = 5180;

export const start: Command = {
  name: 'start',
  summary: 'The app for daily use, also as "npm start"',
  help: `Copies the database if an update is waiting, builds the app, updates the database and serves the app until
Ctrl+C. When it is running already, nothing happens.

  --data <folder>     Where the data is. Otherwise HAOSTUDY_DATA, or ~/.haostudy
  --port <number>     Otherwise PORT, or ${PORT}`,
  options: { data: { type: 'string' }, port: { type: 'string' } },
  async run({ option }) {
    const folder = userData(option('data'));
    const port = Number(option('port') ?? process.env.PORT ?? PORT);
    const address = `http://localhost:${port}`;
    const answer = await whoAnswers(address);
    const release = takeLock(folder);
    if (!release) {
      if (answer !== 'HaoStudy') {
        throw new Refusal(
          `The data in ${folder.path} is in use, but HaoStudy does not answer at ${address}. It is just starting, runs at another port, or another command is working with the data.`,
        );
      }
      return {
        isFine: true,
        text: `HaoStudy is running already: ${address}`,
        data: { address, isNew: false },
      };
    }
    try {
      if (answer) {
        throw new Refusal(
          `${answer} is using ${address}, but not with the data in ${folder.path}. Stop it first.`,
        );
      }
      await serve(folder, port);
      tell(`\nHaoStudy is running: ${address}\nYour data is in ${folder.path}. Ctrl+C stops it.\n`);
      await untilStopped();
    } finally {
      release();
    }
  },
};

async function whoAnswers(address: string): Promise<'HaoStudy' | 'Another program' | null> {
  try {
    const response = await fetch(`${address}/api/v1/health`, { signal: AbortSignal.timeout(5000) });
    const health = (await response.json().catch(() => null)) as { dataVersion?: number } | null;
    return health?.dataVersion ? 'HaoStudy' : 'Another program';
  } catch {
    return null;
  }
}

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
  await preview(options);
}

export const untilStopped = (): Promise<void> =>
  new Promise((resolve) => {
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
      process.once(signal, () => resolve());
  });
