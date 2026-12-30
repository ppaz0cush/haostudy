import { execFile } from 'node:child_process';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { ComputerStatus } from '@/contract';
import { reasonOf } from '@/shared/lib/format';
import { readLastBackup, type LastBackup } from '../backup/last-backup.ts';
import { requireFolder, storeBackup, tidy } from '../backup/store.ts';
import { sha256Of } from '../checksum.ts';
import { Refusal } from '../command.ts';
import { databaseIn, REPOSITORY, type DataFolder } from '../data/folder.ts';
import { readPath, showPath } from './paths.ts';

const MINUTE = 60_000;
/** The start of the app is not the moment for it. */
const FIRST_LOOK = MINUTE;
const EVERY = 10 * MINUTE;
const AFTER_FAILURE = 55 * MINUTE;

const failure = z.object({ at: z.string(), reason: z.string() }).nullable().catch(null);
const memory = z.object({
  /** What the data was when the last backup was made. */
  state: z.string().nullable().catch(null),
  failure,
  second: z.string().nullable().catch(null),
  copiedAt: z.string().nullable().catch(null),
  copyFailure: failure,
});
type Memory = z.infer<typeof memory>;
type Failure = Memory['failure'];

export interface DailyBackup {
  status: () => Promise<ComputerStatus['backup']>;
  /** Does what is due. Whoever has solved a problem does not want to wait for the next attempt. */
  look: (isImpatient?: boolean) => Promise<void>;
  /** Tries the folder at once, and changes nothing when that fails. */
  chooseSecond: (folder: string | null) => Promise<void>;
  start: () => void;
  /** Before the app ends or changes its version. What is being made is given up, and made another time. */
  stop: () => Promise<void>;
}

/** A backup every day on which something has changed, while the app is running. */
export function createDailyBackup(folder: DataFolder, make = runBackup): DailyBackup {
  const file = join(folder.path, 'daily-backup.json');
  const read = (): Memory => {
    try {
      return memory.parse(JSON.parse(readFileSync(file, 'utf8')));
    } catch {
      return memory.parse({});
    }
  };
  const remember = (news: Partial<Memory>): void => {
    // Losing the folder that the user has chosen would end the second copy without anybody noticing.
    writeFileSync(`${file}.part`, `${JSON.stringify({ ...read(), ...news }, null, 2)}\n`);
    renameSync(`${file}.part`, file);
  };
  const failed = (error: unknown): Failure => ({
    at: new Date().toISOString(),
    reason: reasonOf(error),
  });
  const present = (): LastBackup | null => {
    const last = readLastBackup(folder.path);
    return last && existsSync(last.file) ? last : null;
  };

  const backUp = async (isImpatient: boolean): Promise<void> => {
    const known = read();
    if (!isImpatient && isRecent(known.failure)) return;
    try {
      // Before the backup: what is saved meanwhile may be missing in it.
      const state = stateOf(folder);
      const last = present();
      const isDone = last !== null && (state === known.state || isToday(last.at));
      if (state === null || isDone) {
        if (known.failure) remember({ failure: null });
        return;
      }
      await make(folder, stopping.signal);
      remember({ state, failure: null });
    } catch (error) {
      if (!stopping.signal.aborted) remember({ failure: failed(error) });
    }
  };
  const copyTo = async (second: string): Promise<void> => {
    requireFolder(second);
    const last = present();
    if (!last) return;
    const target = join(second, basename(last.file));
    if (!existsSync(target)) await storeBackup(last.file, target);
    tidy(second);
    remember({ second, copiedAt: last.at, copyFailure: null });
  };
  const copy = async (isImpatient: boolean): Promise<void> => {
    const { second, copyFailure } = read();
    if (second === null || (!isImpatient && isRecent(copyFailure))) return;
    await copyTo(second).catch((error: unknown) => remember({ copyFailure: failed(error) }));
  };

  const stopping = new AbortController();
  // One after the other, because two would make the same backup twice.
  let last = Promise.resolve();
  const inTurn = (work: () => Promise<void>): Promise<void> => {
    const turn = last.then(() => (stopping.signal.aborted ? undefined : work()));
    last = turn.catch(() => undefined);
    return turn;
  };
  const look = (isImpatient = false) =>
    inTurn(async () => {
      await backUp(isImpatient);
      await copy(isImpatient);
    });

  return {
    look,
    async status() {
      const { failure: problem, second, copiedAt, copyFailure } = read();
      const known = present();
      return {
        last: known && { at: known.at, folder: await showPath(dirname(known.file)) },
        problem: problem?.reason ?? null,
        second:
          second === null
            ? null
            : {
                folder: await showPath(second),
                at: copiedAt,
                problem: copyFailure?.reason ?? null,
              },
      };
    },
    async chooseSecond(written) {
      if (written === null) {
        return inTurn(async () => remember({ second: null, copiedAt: null, copyFailure: null }));
      }
      const second = await readPath(written);
      if (!relative(folder.path, second).startsWith('..')) {
        throw new Refusal(
          'This folder is inside of that with your data. Choose one somewhere else.',
        );
      }
      // Whoever has mistyped it does not want to wait for a backup first.
      requireFolder(second);
      return inTurn(async () => {
        await backUp(true);
        const { failure: problem } = read();
        if (problem) throw new Refusal(problem.reason);
        await copyTo(second);
        // There is nothing to copy as long as the app is empty.
        remember({ second });
      });
    },
    start() {
      const lookQuietly = () => void look().catch(console.error);
      setTimeout(lookQuietly, FIRST_LOOK).unref();
      setInterval(lookQuietly, EVERY).unref();
    },
    stop() {
      stopping.abort();
      return last;
    },
  };
}

const isRecent = (problem: Failure): boolean =>
  problem !== null && Math.abs(Date.now() - Date.parse(problem.at)) < AFTER_FAILURE;

const isToday = (at: string): boolean => new Date(at).toDateString() === new Date().toDateString();

/** Changes with everything that belongs into a backup. Null as long as there is nothing. */
function stateOf({ state }: DataFolder): string | null {
  const file = databaseIn(state);
  if (!existsSync(file)) return null;
  const db = new DatabaseSync(file, { readOnly: true, timeout: 5000 });
  try {
    const workspaces = db
      .prepare('SELECT id, status, revision, head FROM workspaces ORDER BY id')
      .all();
    if (!workspaces.some(({ status }) => status === 'current')) return null;
    // The app notes there that a backup was made.
    const settings = db
      .prepare("SELECT name, value FROM settings WHERE name NOT LIKE 'last-backup.%' ORDER BY name")
      .all();
    const pages = db.prepare('SELECT * FROM render_pages ORDER BY id').all();
    return sha256Of(JSON.stringify([workspaces, settings, pages]));
  } finally {
    db.close();
  }
}

const result = z.union([
  z.object({ error: z.string() }),
  z.object({ verification: z.object({ problems: z.array(z.string()) }) }),
]);

/** In a process of its own with a low priority: a large backup takes minutes, and the app must not wait for it. */
async function runBackup({ path }: DataFolder, signal: AbortSignal): Promise<void> {
  const tool = [process.execPath, '--disable-warning=ExperimentalWarning', 'tools/cli.ts'];
  const words = ['backup', '--from', path, '--tidy', '--json'];
  const { stdout, stderr } = await promisify(execFile)('nice', ['-n', '15', ...tool, ...words], {
    cwd: REPOSITORY,
    maxBuffer: 1024 ** 3,
    signal,
  }).catch((error: Error & { stdout: string; stderr: string }) => error);
  let said: z.infer<typeof result>;
  try {
    said = result.parse(JSON.parse(stdout));
  } catch {
    throw new Error(stderr.trim().split('\n').at(-1) || 'The backup has stopped without a reason.');
  }
  if ('error' in said) throw new Error(said.error);
  if (said.verification.problems.length > 0) throw new Error(said.verification.problems.join(' '));
}
