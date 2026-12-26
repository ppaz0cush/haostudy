import { realpathSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Refusal, tell } from '../command.ts';
import { userFolder } from '../data/home.ts';
import { takeLock } from '../data/lock.ts';
import { bringBackDatabases, forgetDatabases, keepDatabases } from './databases.ts';
import { prepareVersion, toolOf } from './prepare.ts';
import { describeCommit, describeWork, readNewest, readNews } from './project.ts';
import { runTool, stopped, type Ended } from './run-tool.ts';
import {
  readInUse,
  removeOtherVersions,
  versionAt,
  versionsIn,
  writeInUse,
  type InUse,
} from './store.ts';

const HERE = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');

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
    const mayUpdate = words.includes('--update');
    const others = words.filter((word) => word !== '--update');
    if (release) return await keepRunning(home, await chooseVersion(home, mayUpdate), others);
    const inUse = readInUse(home);
    if (!inUse) {
      throw new Refusal('HaoStudy is just being prepared for the first time, in another window.');
    }
    // It says that it is running already.
    return (await startVersion(home, inUse, others)).code;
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
  if (realpathSync(code) === realpathSync(HERE)) return null;
  return (await runTool([...toolOf(code), ...words])).code;
}

/** The last version. The newest one only for the first start, or when the user wants it. */
async function chooseVersion(home: string, mayUpdate: boolean): Promise<InUse> {
  const last = readInUse(home);
  // A finished version can start the app as well, but new ones only come from where people work.
  const project = last && HERE.startsWith(versionsIn(home)) ? last.project : HERE;
  try {
    const newest = await readNewest(project);
    const work = await describeWork(project);
    if (work) {
      tell(
        `Somebody is working on HaoStudy in ${project} (${work}). It starts without that, with the finished version ${await describeCommit(project, last && !mayUpdate ? last.current : newest)}.`,
      );
    }
    if (last && !mayUpdate) {
      if ((await readNews(project, last.current, newest).catch(() => null)) !== null) {
        tell('There is a new version. The app shows what is in it, and waits for you to use it.');
      }
      const inUse = { ...last, project };
      if (project !== last.project) writeInUse(home, inUse);
      return inUse;
    }
    if (newest === last?.current) return last;
    tell(
      `Preparing the ${last ? 'new version' : 'app'}. This takes a minute, and your data is not touched before it works …`,
    );
    await prepareVersion(home, project, newest);
    const next: InUse = { project, current: newest, before: last?.current ?? null };
    const inUse = last ? { ...next, previous: last } : next;
    writeInUse(home, inUse);
    return inUse;
  } catch (error) {
    if (!last) throw error;
    if (mayUpdate) await tellLast(home, last, (error as Error).message);
    return last;
  }
}

/** Starts one version after the other, as long as the app or a failure says that it is the turn of another one. */
async function keepRunning(home: string, first: InUse, words: readonly string[]): Promise<number> {
  let inUse = first;
  let others = words;
  for (;;) {
    const { code, hasComeUp, reason } = await startVersion(home, inUse, others);
    if (stopped.aborted) return code;
    if (!hasComeUp && inUse.previous) {
      inUse = await undoChange(home, inUse, inUse.previous, reason);
    } else {
      const noted = readInUse(home);
      if (!noted || noted.current === inUse.current) return code;
      tell('\nChanging the version …');
      inUse = noted;
    }
    // The page is open already.
    others = others.filter((word) => word !== '--open');
  }
}

async function startVersion(home: string, inUse: InUse, words: readonly string[]): Promise<Ended> {
  const version = versionAt(home, inUse.current);
  try {
    if (inUse.previous) await keepDatabases(home, version);
  } catch (error) {
    return { code: 1, hasComeUp: false, reason: (error as Error).message };
  }
  const tool = [...toolOf(version.code), 'start', ...words, '--data', home, '--app', version.app];
  return runTool(tool, () => {
    // In this order: should the note stay, for example on a full disk, nothing old can come back.
    forgetDatabases(version);
    const { previous: _, ...settled } = inUse;
    if (inUse.previous) writeInUse(home, settled);
    removeOtherVersions(home, settled);
  });
}

/** The new version has worked with a copy, but not with the data. As if nothing had happened, except that the app says why. */
async function undoChange(
  home: string,
  { current }: InUse,
  previous: InUse,
  reason: string,
): Promise<InUse> {
  const version = versionAt(home, current);
  bringBackDatabases(home, version);
  // Its space may be what the version from before needs now.
  rmSync(version.folder, { recursive: true, force: true });
  const inUse = { ...previous, failed: { commit: current, reason } };
  writeInUse(home, inUse);
  await tellLast(home, inUse, reason);
  return inUse;
}

async function tellLast(home: string, { current }: InUse, reason: string): Promise<void> {
  tell(
    `The newest version cannot be used, so HaoStudy starts with the last one, ${await describeCommit(versionAt(home, current).code, current)}. The reason:\n${reason}\n`,
  );
}
