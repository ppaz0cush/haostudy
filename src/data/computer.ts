import { create } from 'zustand';
import {
  BACKUP_PATH,
  COMPUTER_PATH,
  computerProblem,
  computerStatus,
  GO_BACK_PATH,
  SECOND_FOLDER_PATH,
  UPDATE_PATH,
  type ComputerStatus,
  type SecondFolderRequest,
} from '@/contract';
import { BUILD } from '@/shared/config/build-info';
import { useLastBackup } from './last-backup';
import { persistence } from './persistence';

const EVERY = 5 * 60_000;
const WHILE_CHANGING = 1000;
/** For the start of the other version, also on a computer that is busy. */
const LONGEST_SILENCE = 3 * 60_000;

/** What the program around the app says. Null in a published app, which has none. */
export const useComputer = create<{ status: ComputerStatus | null }>()(() => ({ status: null }));

/** Whether the app was updated since this page was loaded. */
export const isPageOutdated = ({ status }: { status: ComputerStatus | null }): boolean =>
  Boolean(status?.version && !status.version.current.startsWith(BUILD.commit));

/** Other tabs, which would otherwise find out late that the version is changing. */
let channel: BroadcastChannel | null = null;

type Method = 'GET' | 'POST' | 'PUT';

async function fetchStatus(method: Method, path: string, body?: object): Promise<ComputerStatus> {
  const response = await fetch(path, {
    method,
    cache: 'no-store',
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const answer: unknown = await response.json();
  if (!response.ok) throw new Error(computerProblem.parse(answer).problem);
  return computerStatus.parse(answer);
}

async function ask(method: Method, path: string, body?: object): Promise<void> {
  accept(await fetchStatus(method, path, body));
  if (method !== 'GET') channel?.postMessage(null);
}

function accept(status: ComputerStatus): void {
  useComputer.setState({ status });
  const { at } = useLastBackup.getState();
  const made = status.backup.last?.at;
  // It cannot say so itself, because only the app may write into the data while it runs.
  if (made && (at === null || at < made)) useLastBackup.setState({ at: made });
  if (status.version?.isChanging) void (following ??= follow().finally(() => (following = null)));
}

let following: Promise<void> | null = null;

/** Until the other version runs, or has failed. In between, nobody answers for some seconds. */
async function follow(): Promise<void> {
  let answeredAt = performance.now();
  while (useComputer.getState().status?.version?.isChanging) {
    await new Promise((resolve) => setTimeout(resolve, WHILE_CHANGING));
    try {
      const status = await fetchStatus('GET', COMPUTER_PATH);
      answeredAt = performance.now();
      // What could not be saved meanwhile, before anybody has to hear about it.
      if (!status.version?.isChanging) await persistence.flush();
      accept(status);
    } catch {
      if (performance.now() - answeredAt > LONGEST_SILENCE) giveUp();
    }
  }
}

function giveUp(): void {
  const { status } = useComputer.getState();
  if (!status?.version) return;
  const problem = {
    title: 'HaoStudy does not answer any more',
    description: 'Start it again. What you have written stays in this browser until then.',
    reason: null,
  };
  useComputer.setState({
    status: { ...status, version: { ...status.version, isChanging: false, problem } },
  });
}

export const tryBackupAgain = (): Promise<void> => ask('POST', BACKUP_PATH);

/** Tries it at once, and fails with the reason in the words of the user. */
export const chooseSecondFolder = (folder: string | null): Promise<void> =>
  ask('PUT', SECOND_FOLDER_PATH, { folder } satisfies SecondFolderRequest);

/** Both only begin it. The status says how it goes on. */
export const updateApp = (): Promise<void> => ask('POST', UPDATE_PATH);
export const goBackToVersionBefore = (): Promise<void> => ask('POST', GO_BACK_PATH);

/** Call once when the app has started. */
export async function watchComputer(): Promise<void> {
  try {
    await ask('GET', COMPUTER_PATH);
  } catch {
    // The published app and that of development answer with a page.
    return;
  }
  // What it said last stays when it does not answer: then the app itself cannot save either, and says so.
  const askNow = () => void ask('GET', COMPUTER_PATH).catch(() => undefined);
  const askAgain = () => document.visibilityState === 'visible' && askNow();
  channel = new BroadcastChannel('haostudy-computer');
  channel.onmessage = askNow;
  setInterval(askAgain, EVERY);
  document.addEventListener('visibilitychange', askAgain);
}
