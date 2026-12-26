import { rmSync } from 'node:fs';
import { constants } from 'node:os';

const unfinished = new Set<string>();
let isWatching = false;

const remove = (path: string) => rmSync(path, { recursive: true, force: true });

/**
 * For what must not outlive the command, also when Ctrl+C ends it in the middle: copies of the user's knowledge, and
 * half a file that somebody could take for a whole one. Returns what removes it earlier.
 */
export function removeAtTheEnd(path: string): () => void {
  watch();
  unfinished.add(path);
  return () => {
    remove(path);
    unfinished.delete(path);
  };
}

/** Not from the start, because the commands that serve the app have their own way to stop. */
function watch(): void {
  if (isWatching) return;
  isWatching = true;
  process.once('exit', () => unfinished.forEach(remove));
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.once(signal, () => process.exit(128 + constants.signals[signal]));
  }
}
