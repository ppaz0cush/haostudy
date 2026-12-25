import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tell } from '../command.ts';

const run = promisify(execFile);
const UNTIL_IT_ANSWERS = '--silent --retry 20 --retry-delay 1 --retry-connrefused'.split(' ');

/** Shows an address of this WSL in the browser of Windows. */
export async function openInWindows(address: string): Promise<void> {
  try {
    // Windows reaches a new port of WSL only after a moment, and the browser would say that nothing is there.
    await run('curl.exe', [...UNTIL_IT_ANSWERS, address]);
    // It opens the page, and reports a failure nevertheless.
    await run('explorer.exe', [address]).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') throw error;
    });
  } catch {
    tell(`The browser cannot be opened from here. Open ${address} yourself.`);
  }
}
