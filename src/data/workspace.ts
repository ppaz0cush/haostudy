import { create } from 'zustand';
import type { KeptWorkspace, Settings, WorkspaceCollections, WorkspaceSnapshot } from '@/contract';
import { ensureFallbackRelationshipType, type IsoDateTime } from '@/domain';
import { IS_WIKI } from '@/shared/config/space';
import { handOverInput } from '@/shared/lib/waiting-input';
import { createRecordingTx, replaceEntities } from './entity-store';
import type { DataGateway, ReplaceOptions, StorageChange, StoredWorkspace } from './gateway/types';
import { startLeads } from './leads';
import { connectGateway, getGateway, journal, persistence } from './persistence';
import { recoverUnsavedChanges } from './recovery';
import { restoreSettings } from './settings';
import { announceReplacement, checkNow, finishLate, startSync } from './sync';
import { clearHistory } from './transactions';

let current: Pick<StoredWorkspace, 'id' | 'createdAt' | 'source'> | null = null;
/** Earlier states of the data, latest first. */
export const useKeptWorkspaces = create<{ kept: readonly KeptWorkspace[] }>()(() => ({ kept: [] }));

/** Loads everything the app needs before its first screen. Returns false when there is no data yet. */
export async function startWorkspace(gateway: DataGateway): Promise<boolean> {
  connectGateway(gateway);
  const stored = await gateway.loadWorkspace();
  if (!stored) return false;
  current = stored;
  journal.open(stored.id);
  useKeptWorkspaces.setState({ kept: stored.kept });
  // Nothing may be saved before the changes of closed tabs are part of what is shown.
  await persistence.exclusive(async () => {
    showWorkspace(stored.collections);
    startSync(stored, { onReplaced: () => void leaveReplacedWorkspace() });
    await recoverUnsavedChanges(stored.id);
  });
  secureChangesWhenLeaving();
  // Other tabs may have saved something while this one was not listening yet.
  void checkNow();
  startLeads();
  return true;
}

function showWorkspace(collections: WorkspaceCollections): void {
  clearHistory();
  replaceEntities(collections);
  const tx = createRecordingTx();
  // The Wiki has no connections, and the server refuses kinds of them there.
  if (!IS_WIKI) ensureFallbackRelationshipType(tx);
  const changes = tx.changes();
  if (changes.length === 0) return;
  replaceEntities({ ...collections, relationshipTypes: tx.list('relationshipTypes') });
  persistence.enqueue(
    changes.map(
      ({ collection, id, after }) => ({ table: collection, id, value: after }) as StorageChange,
    ),
  );
}

function secureChangesWhenLeaving(): void {
  const secure = () => {
    handOverInput();
    if (persistence.useStatus.getState().unsaved === 0) return;
    persistence.secure();
    void persistence.flush();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') secure();
  });
  window.addEventListener('pagehide', secure);
  window.addEventListener('beforeunload', (event) => {
    // Fields listen as well, but this runs first: Chrome calls the listeners of a window in the order they were added.
    handOverInput();
    // Ask only when leaving would really lose something, for example when the browser has no space left.
    if (!persistence.secure()) event.preventDefault();
  });
}

interface RestoreOptions extends ReplaceOptions {
  /** They are part of a backup, and come back with it. */
  settings?: Settings;
}

/** Whether the server has data by now, for example because another tab has stored the first. */
export const hasWorkspace = async (): Promise<boolean> =>
  (await getGateway().loadWorkspace()) !== null;

/** Stores the first data on a server that has none. `startWorkspace` opens it afterwards. */
export async function createWorkspace(
  snapshot: WorkspaceSnapshot,
  { settings = {}, ...options }: RestoreOptions = {},
): Promise<string> {
  const id = await getGateway().replaceAll(snapshot, options);
  restoreSettings(settings);
  return id;
}

/** Replaces all data and restarts every tab. The current data can be brought back later. */
export const replaceWorkspace = (
  snapshot: WorkspaceSnapshot,
  options?: RestoreOptions,
): Promise<void> => exchangeWorkspace(() => createWorkspace(snapshot, options));

/** Goes back to an earlier state of the data; the current one is kept in its place. */
export const bringBackWorkspace = (keptId: string): Promise<void> =>
  exchangeWorkspace(async () => {
    await getGateway().bringBack(keptId);
    return keptId;
  });

export async function deleteKeptWorkspace(keptId: string): Promise<void> {
  await getGateway().deleteKept(keptId);
  useKeptWorkspaces.setState(({ kept }) => ({ kept: kept.filter(({ id }) => id !== keptId) }));
}

export interface EarlierImport {
  /** Otherwise it was put aside. */
  isCurrent: boolean;
  /** When it was imported or put aside. */
  at: IsoDateTime;
}

/** Whether the same data is here already. Importing it again would hide what was changed in it since then. */
export function findEarlierImport(source: string): EarlierImport | null {
  if (current?.source === source) return { isCurrent: true, at: current.createdAt };
  const kept = useKeptWorkspaces.getState().kept.find((entry) => entry.source === source);
  return kept ? { isCurrent: false, at: kept.at } : null;
}

async function exchangeWorkspace(exchange: () => Promise<string>): Promise<void> {
  await persistence.flush();
  await persistence.pause();
  // If this tab dies half-way, the next start knows which data these changes belong to.
  persistence.secure();
  let currentId: string;
  try {
    currentId = await exchange();
  } catch (error) {
    persistence.resume();
    throw error;
  }
  announceReplacement(currentId);
  await leaveReplacedWorkspace();
}

let leaving: Promise<void> | null = null;
/** Several messages can tell a tab at once that its data was replaced. */
const leaveReplacedWorkspace = (): Promise<void> =>
  (leaving ??= leave().finally(() => (leaving = null)));

async function leave(): Promise<void> {
  await finishLate();
  // The journal keeps what is left, together with the workspace it belongs to. The user may have gone on typing.
  persistence.secure();
  window.location.reload();
}

/** For another version of the app. What is not saved yet comes along. */
export async function reloadPage(): Promise<void> {
  await persistence.flush();
  await leaveReplacedWorkspace();
}
