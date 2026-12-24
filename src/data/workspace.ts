import { ensureFallbackRelationshipType, nowIso, type Id, type IsoDateTime } from '@/domain';
import { createPersistedStore } from '@/shared/lib/persisted-store';
import { createRecordingTx, replaceEntities, useEntities } from './entity-store';
import type {
  DataGateway,
  StorageChange,
  WorkspaceCollections,
  WorkspaceSnapshot,
} from './gateway/types';
import { mergeWithStored } from './merge';
import { connectGateway, getGateway, journal, persistence } from './persistence';
import { currentSnapshot } from './snapshot';
import { announceReplacement, startTabSync } from './tab-sync';
import { clearHistory } from './transactions';

interface StartOptions {
  gateway: DataGateway;
  /** Keeps the workspace that was replaced last, so that replacing can be reverted. */
  previous?: DataGateway;
  /** Provides the content of a workspace that is used for the first time. */
  createInitialWorkspace: () => Promise<WorkspaceSnapshot>;
}

/** Loads everything the app needs before its first screen. */
export async function startWorkspace({
  gateway,
  previous,
  createInitialWorkspace,
}: StartOptions): Promise<void> {
  connectGateway(gateway);
  previousGateway = previous ?? null;
  let collections = await gateway.loadWorkspace();
  if (!collections) {
    const initial = await createInitialWorkspace();
    await gateway.replaceAll(initial);
    collections = initial.collections;
  }
  showWorkspace(collections);
  await recoverUnsavedChanges();
  startTabSync(() => void persistence.discard().then(reload));
  secureChangesWhenLeaving();
}

function showWorkspace(collections: WorkspaceCollections): void {
  clearHistory();
  replaceEntities(collections);
  const tx = createRecordingTx();
  ensureFallbackRelationshipType(tx);
  const changes = tx.changes();
  if (changes.length === 0) return;
  replaceEntities({
    ...collections,
    relationshipTypes: tx.list('relationshipTypes'),
  });
  persistence.enqueue(
    changes.map(
      ({ collection, id, after }) => ({ table: collection, id, value: after }) as StorageChange,
    ),
  );
}

/** Brings back changes that an earlier session could not save, merged with what is stored now. */
async function recoverUnsavedChanges(): Promise<void> {
  const leftovers = journal.readAll();
  if (leftovers.length === 0) return;
  for (const change of leftovers) {
    const stored =
      change.table === 'documents'
        ? await getGateway().getDocument(change.id)
        : change.table === 'attachments'
          ? undefined
          : useEntities.getState()[change.table].get(change.id);
    const merged = mergeWithStored(change, stored);
    if (!merged) continue;
    persistence.enqueue([{ ...change, value: merged.value, base: stored } as typeof change]);
    if (change.table !== 'documents' && change.table !== 'attachments') {
      const entities = new Map<Id, unknown>(useEntities.getState()[change.table]);
      if (merged.value) entities.set(change.id, merged.value);
      else entities.delete(change.id);
      useEntities.setState({ [change.table]: entities });
    }
  }
  persistence.secure();
  journal.forgetOthers();
}

function secureChangesWhenLeaving(): void {
  const secure = () => {
    if (persistence.useStatus.getState().unsaved === 0) return;
    persistence.secure();
    void persistence.flush();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') secure();
  });
  window.addEventListener('pagehide', secure);
  window.addEventListener('beforeunload', (event) => {
    // Ask only when leaving would really lose something, e.g. an image that cannot be journaled.
    if (!persistence.secure()) event.preventDefault();
  });
}

/** When data was replaced last; null when there is nothing to go back to. */
export const useReplacedAt = createPersistedStore<{ at: IsoDateTime | null }>('replaced-at', {
  at: null,
});
let previousGateway: DataGateway | null = null;

/**
 * Replaces all data (restore, reset, start empty) and restarts this and all other tabs. The
 * current data is kept aside until the next replacement.
 */
export async function replaceWorkspace(snapshot: WorkspaceSnapshot): Promise<void> {
  if (previousGateway) {
    await previousGateway.replaceAll(await currentSnapshot());
    useReplacedAt.setState({ at: nowIso() });
  }
  await persistence.discard();
  await getGateway().replaceAll(snapshot);
  announceReplacement();
  reload();
}

/** Goes back to the data from before the last replacement; the current data takes its place. */
export async function bringBackPreviousWorkspace(): Promise<void> {
  if (previousGateway) await replaceWorkspace(await previousGateway.exportAll());
}

const reload = () => window.location.reload();
