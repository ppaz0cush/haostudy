import { appendFileSync, existsSync, renameSync, statSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';
import { createBuilder, createLogger, preview, type Logger, type Plugin } from 'vite';
import { tellStoppedApp } from '../backup/last-backup.ts';
import { Refusal, tell, type Command } from '../command.ts';
import { createDailyBackup } from '../computer/daily-backup.ts';
import { computerPlugin } from '../computer/plugin.ts';
import { askWhoIsThere } from '../data/address.ts';
import { requireAllData } from '../data/check.ts';
import { REPOSITORY, dataFolderAt, type DataFolder } from '../data/folder.ts';
import { takeLock } from '../data/lock.ts';
import { updateDatabase } from '../data/update.ts';
import { APP_PORT, choosePort, isFree, usualPort } from '../ports.ts';
import { IS_RUNNING } from '../versions/run-tool.ts';
import { createUpdater } from '../versions/update.ts';
import { openInWindows } from '../windows/open.ts';

export const start: Command = {
  name: 'start',
  summary: 'The app for daily use, also as "npm start"',
  help: `Serves the app until Ctrl+C. When it is running already, nothing happens. The user's data is only opened by what is
committed on the branch “main”, whatever the project looks like (tools/versions). For trying something out, name another
folder: then the project is used exactly as it is now.

  --data <folder>     Data to try something out with. Otherwise that of the user, in HAOSTUDY_DATA or ~/.haostudy
  --port <number>     Otherwise PORT, or else ${APP_PORT} for the data of the user and a free one for any other
  --open              Shows it in the browser of Windows. For tools/windows/HaoStudy.cmd, in WSL
  --update            Uses the newest finished version. Otherwise the app offers it in Settings, Updates

What tools/versions uses. Other versions call it as well, so it has to stay as it is:
  --app <folder>      Where the app is built. It is only built when this folder does not exist
  --trial             Stops as soon as everything has worked`,
  options: {
    data: { type: 'string' },
    port: { type: 'string' },
    open: { type: 'boolean' },
    update: { type: 'boolean' },
    app: { type: 'string' },
    trial: { type: 'boolean' },
  },
  async run({ option, has }) {
    const data = option('data');
    // tools/cli.ts does not even come here without it.
    if (data === undefined) throw new Refusal('Name the folder with the data: --data <folder>');
    const folder = dataFolderAt(data);
    const port = choosePort(option('port'), await usualPort(folder.path));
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
    const daily = createDailyBackup(folder);
    try {
      if (!(await isFree(port))) {
        throw new Refusal(
          isHaoStudy
            ? `HaoStudy is using ${address}, but not with the data in ${folder.path}. Stop it first.`
            : `Another program is using ${address}. Stop it first.`,
        );
      }
      const updater = has('trial') ? null : createUpdater(folder.path);
      await serve(folder, port, computerPlugin(daily, updater), option('app'));
      if (has('trial')) {
        await requireAnswer(address);
        return { isFine: true, text: 'Everything has worked.', data: {} };
      }
      tell(`\nHaoStudy is running: ${address}\nYour data is in ${folder.path}. Ctrl+C stops it.\n`);
      if (has('open')) void openInWindows(address);
      daily.start();
      // Whoever has started a version waits for this before it gives up the one from before.
      process.send?.(IS_RUNNING);
      await Promise.race([untilStopped(), ...(updater ? [updater.isChanged] : [])]);
    } finally {
      await daily.stop();
      release();
    }
  },
};

async function serve(
  folder: DataFolder,
  port: number,
  plugin: Plugin,
  finished?: string,
): Promise<void> {
  // Also read by vite.config.ts, for the runtime of the server.
  process.env.HAOSTUDY_STATE = folder.state;
  const options = {
    root: REPOSITORY,
    // Anything but "production" makes a server that belongs to one computer.
    mode: 'desktop',
    build: { outDir: finished ?? folder.app, emptyOutDir: true },
  };
  await requireAllData(folder);
  if (finished === undefined || !existsSync(finished)) {
    tell('Building the app …');
    // Both parts, the app and the server. Vite's simpler build() makes only the first.
    await (await createBuilder({ ...options, logLevel: 'error' })).buildApp();
  }
  // Not before: when building fails, the version from yesterday can still use the data.
  await updateDatabase(folder);
  await tellStoppedApp(folder);
  // Not "localhost": where that has two addresses, Node may listen at one and look for the app at the other.
  await preview({
    ...options,
    preview: { host: '127.0.0.1', port, strictPort: true },
    customLogger: createLog(folder.errors),
    plugins: [plugin],
  });
}

/** The server and the page. Whether the data can be read was found out before. */
async function requireAnswer(address: string): Promise<void> {
  const answer = await askWhoIsThere(address);
  const page = await fetch(address);
  if (answer === null || answer === 'another program' || !page.ok) {
    throw new Error('The app was started, but does not answer.');
  }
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
    // Not only the first: Ctrl+C comes from the terminal and once more from `tools/versions/start.ts`, and Node would end
    // everything at once when nobody listens any more.
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
      process.on(signal, () => resolve());
    // Whoever has started it is gone, for example killed. Nobody could stop or update it any more.
    process.on('disconnect', () => resolve());
  });
