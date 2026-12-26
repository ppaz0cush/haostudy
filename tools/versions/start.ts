import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { constants } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Refusal, tell } from '../command.ts';
import { userFolder } from '../data/home.ts';
import { takeLock } from '../data/lock.ts';
import { prepareVersion, toolOf } from './prepare.ts';
import { describeCommit, describeWork, readNewest } from './project.ts';
import {
  readInUse,
  removeOtherVersions,
  versionAt,
  versionsIn,
  writeInUse,
  type InUse,
} from './store.ts';

const PROJECT = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');

/**
 * `npm start` for the user's data. Agents work in the project, so nothing in it opens the data: this puts a finished
 * version next to the data, and that one does the rest. Only what Node can do on its own is used here, because the libraries
 * of the project may be anything.
 */
export async function startFinished(words: readonly string[]): Promise<number> {
  const home = userFolder();
  // Held until the app is stopped.
  const release = takeLock({ path: versionsIn(home) });
  try {
    const inUse = release ? await chooseVersion(home) : readInUse(home);
    if (!inUse) {
      throw new Refusal('HaoStudy is just being prepared for the first time, in another window.');
    }
    const { code, app } = versionAt(home, inUse.current);
    // When it is running already, this says so.
    return await runTool(code, ['start', ...words, '--data', home, '--app', app]);
  } finally {
    release?.();
  }
}

/** Runs a command on the user's data with the version that is in use. Null when this is that version, or there is none yet. */
export async function runWithVersionInUse(words: readonly string[]): Promise<number | null> {
  const home = userFolder();
  const inUse = readInUse(home);
  if (!inUse) return null;
  const { code } = versionAt(home, inUse.current);
  return realpathSync(code) === realpathSync(PROJECT) ? null : runTool(code, words);
}

/** The newest finished version, or the last one when there is something wrong with it. */
async function chooseVersion(home: string): Promise<InUse> {
  const last = readInUse(home);
  try {
    const newest = await readNewest(PROJECT);
    const work = await describeWork(PROJECT);
    if (work) {
      tell(
        `Somebody is working on HaoStudy in ${PROJECT} (${work}). It starts without that, with the finished version ${await describeCommit(PROJECT, newest)}.`,
      );
    }
    if (newest === last?.current) return last;
    tell(
      `Preparing the ${last ? 'new version' : 'app'}. This takes a minute, and your data is not touched before it works …`,
    );
    await prepareVersion(home, PROJECT, newest);
    const inUse = { project: PROJECT, current: newest, before: last?.current ?? null };
    writeInUse(home, inUse);
    removeOtherVersions(home, inUse);
    return inUse;
  } catch (error) {
    if (!last) throw error;
    const { code } = versionAt(home, last.current);
    tell(
      `The newest version cannot be used, so HaoStudy starts with the last one, ${await describeCommit(code, last.current)}. The reason:\n${(error as Error).message}\n`,
    );
    return last;
  }
}

function runTool(code: string, words: readonly string[]): Promise<number> {
  const tool = spawn(process.execPath, [...toolOf(code), ...words], { stdio: 'inherit' });
  // It decides what a signal means, and this process ends after it.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.on(signal, () => tool.kill(signal));
  }
  return new Promise((resolve, reject) => {
    tool.once('error', reject);
    tool.once('exit', (code_, signal) =>
      resolve(code_ ?? 128 + constants.signals[signal ?? 'SIGKILL']),
    );
  });
}
