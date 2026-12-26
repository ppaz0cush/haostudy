import { execFile, type ChildProcess } from 'node:child_process';
import { delimiter, dirname } from 'node:path';
import { promisify } from 'node:util';

/** Git and npm tell the commands that they run where they were called, and those would work there instead of in `cwd`. */
const isAboutTheCaller = (name: string): boolean => /^(git|npm)_/i.test(name);

const environment = (): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !isAboutTheCaller(name))),
  // npm is next to Node, but not always where the system looks for programs.
  PATH: [dirname(process.execPath), process.env.PATH].filter(Boolean).join(delimiter),
});

const working = new Set<ChildProcess>();
// Whoever stops the app while a version is prepared does not want to hear the fan for another minute.
process.once('exit', () => working.forEach((program) => program.kill()));

const MOST_LINES = 20;

/** What a person can use of all that a failed program has said: from the first line about an error on, without where in the code it was. */
export function reasonIn(said: string): string {
  const lines = said.split('\n').filter((line) => line.trim() !== '' && !/^\s+at /.test(line));
  const first = lines.findIndex((line) => /error|cannot|fail|ENOSPC/i.test(line));
  return (first < 0 ? lines.slice(-MOST_LINES) : lines.slice(first, first + MOST_LINES)).join('\n');
}

/** Runs a program to its end and returns what it said. Fails with the reason that is in there. */
export async function run(cwd: string, program: string, ...words: string[]): Promise<string> {
  try {
    const work = promisify(execFile)(program, words, {
      cwd,
      env: environment(),
      maxBuffer: 1024 ** 3,
    });
    working.add(work.child);
    const { stdout } = await work.finally(() => working.delete(work.child));
    return stdout.trim();
  } catch (error) {
    const { stdout = '', stderr = '', message } = error as Error & Record<string, string>;
    throw new Error(reasonIn(`${stderr}\n${stdout}`) || message, { cause: error });
  }
}

/** Not as fast as possible, because the user may be working with the app at the same time. */
export const runQuietly = (cwd: string, program: string, ...words: string[]): Promise<string> =>
  run(cwd, 'nice', '-n', '15', program, ...words);
