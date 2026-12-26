import { appendFileSync, renameSync, statSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';
import { createBuilder, createLogger, preview, type Logger } from 'vite';
import { tellStoppedApp } from '../backup/last-backup.ts';
import { Refusal, tell, type Command } from '../command.ts';
import { askWhoIsThere } from '../data/address.ts';
import { requireAllData } from '../data/check.ts';
import { REPOSITORY, userData, type DataFolder } from '../data/folder.ts';
import { takeLock } from '../data/lock.ts';
import { updateDatabase } from '../data/update.ts';
import { APP_PORT, choosePort, isFree } from '../ports.ts';
import { openInWindows } from '../windows/open.ts';

export const start: Command = {
  name: 'start',
  summary: 'The app for daily use, also as "npm start"',
  help: `Copies the database if an update is waiting, builds the app, updates the database and serves the app until
Ctrl+C. When it is running already, nothing happens.

  --data <folder>     Where the data is. Otherwise HAOSTUDY_DATA, or ~/.haostudy
  --port <number>     Otherwise PORT, or ${APP_PORT}
  --open              Shows it in the browser of Windows. For tools/windows/HaoStudy.cmd, in WSL`,
  options: { data: { type: 'string' }, port: { type: 'string' }, open: { type: 'boolean' } },
  async run({ option, has }) {
    const folder = userData(option('data'));
    const port = choosePort(option('port'), APP_PORT);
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
      if (!(await isFree(port))) {
        throw new Refusal(
          isHaoStudy
            ? `HaoStudy is using ${address}, but not with the data in ${folder.path}. Stop it first.`
            : `Another program is using ${address}. Stop it first.`,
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
  // Not "localhost": where that has two addresses, Node may listen at one and look for the app at the other.
  await preview({
    ...options,
    preview: { host: '127.0.0.1', port, strictPort: true },
    customLogger: createLog(folder.errors),
  });
}

const LARGE = 1024 * 1024;

/** The window with the messages is closed by the time that somebody looks for the reason, so they are in a file as well. */
function createLog(file: string): Logger {
  if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > LARGE) renameSync(file, `${file}.1`);
  const logger = createLogger();
  for (const level of ['warn', 'error'] as const) {
    const show = logger[level];
    logger[level] = (message, options) => {
      const line = `${new Date().toISOString()} ${stripVTControlCharacters(message)}\n`;
      show(message, options);
      // At once, because the last message before a crash is the one that matters.
      try {
        appendFileSync(file, line);
      } catch {
        // A full disk is no reason to stop the app.
      }
    };
  }
  return logger;
}

export const untilStopped = (): Promise<void> =>
  new Promise((resolve) => {
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
      process.once(signal, () => resolve());
  });
