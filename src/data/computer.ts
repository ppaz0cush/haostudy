import { create } from 'zustand';
import {
  BACKUP_PATH,
  COMPUTER_PATH,
  computerProblem,
  computerStatus,
  SECOND_FOLDER_PATH,
  type ComputerStatus,
  type SecondFolderRequest,
} from '@/contract';
import { useLastBackup } from './last-backup';

const EVERY = 5 * 60_000;

/** What the program around the app says. Null in a published app, which has none. */
export const useComputer = create<{ status: ComputerStatus | null }>()(() => ({ status: null }));

async function ask(method: 'GET' | 'POST' | 'PUT', path: string, body?: object): Promise<void> {
  const response = await fetch(path, {
    method,
    cache: 'no-store',
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const answer: unknown = await response.json();
  if (!response.ok) throw new Error(computerProblem.parse(answer).problem);
  const status = computerStatus.parse(answer);
  useComputer.setState({ status });
  const { at } = useLastBackup.getState();
  const made = status.backup.last?.at;
  // It cannot say so itself, because only the app may write into the data while it runs.
  if (made && (at === null || at < made)) useLastBackup.setState({ at: made });
}

export const tryBackupAgain = (): Promise<void> => ask('POST', BACKUP_PATH);

/** Tries it at once, and fails with the reason in the words of the user. */
export const chooseSecondFolder = (folder: string | null): Promise<void> =>
  ask('PUT', SECOND_FOLDER_PATH, { folder } satisfies SecondFolderRequest);

/** Call once when the app has started. */
export async function watchComputer(): Promise<void> {
  try {
    await ask('GET', COMPUTER_PATH);
  } catch {
    // The published app and that of development answer with a page.
    return;
  }
  // What it said last stays when it does not answer: then the app itself cannot save either, and says so.
  const askAgain = () => {
    if (document.visibilityState === 'visible') ask('GET', COMPUTER_PATH).catch(() => undefined);
  };
  setInterval(askAgain, EVERY);
  document.addEventListener('visibilitychange', askAgain);
}
