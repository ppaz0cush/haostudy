import { create } from 'zustand';
import { ensureFallbackRelationshipType, type Id, type IsoDateTime } from '@/domain';
import { createRecordingTx, replaceEntities, useEntities } from './entity-store';
import type {
  DataGateway,
  StorageChange,
  UnsavedChange,
  WorkspaceCollections,
  WorkspaceSnapshot,
} from './gateway/types';
import { isSame, resolveChange } from './merge';
import {
  connectGateway,
  getGateway,
  journal,
  onChangesSaved,
  onWorkspaceReplaced,
  persistence,
} from './persistence';
import { announceReplacement, openTabChannel } from './tab-sync';
import { clearHistory } from './transactions';

interface StartOptions {
  gateway: DataGateway;
  /** Provides the content of a workspace that is used for the first time. */
  createInitialWorkspace: () => Promise<WorkspaceSnapshot>;
}

let workspaceId = '';
/** When the previous workspace was replaced; null when there is nothing to go back to. */
export const useReplacedAt = create<{ at: IsoDateTime | null }>()(() => ({ at: null }));

/** Loads everything the app needs before its first screen. */
export async function startWorkspace({
  gateway,
  createInitialWorkspace,
}: StartOptions): Promise<void> {
  connectGateway(gateway);
  const tabs = openTabChannel();
  let stored = await gateway.loadWorkspace();
  if (!stored) {
    await gateway.initialize(await createInitialWorkspace());
    stored = await gateway.loadWorkspace();
  }
  if (!stored) throw new Error('The workspace could not be created');
  workspaceId = stored.id;
  journal.open(workspaceId);
  useReplacedAt.setState({ at: stored.replacedAt });
  showWorkspace(stored.collections);
  await recoverUnsavedChanges();
  const onReplaced = () => void leaveReplacedWorkspace();
  onWorkspaceReplaced(onReplaced);
  tabs.start({ loadedRevision: stored.revision, onReplaced });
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
  const contents = journal.readAll();
  const isCurrent = (content: { workspaceId: string }) => content.workspaceId === workspaceId;
  for (const outdated of contents.filter((content) => !isCurrent(content))) {
    try {
      await getGateway().amendPrevious(outdated.workspaceId, outdated.changes);
      journal.forget([outdated]);
    } catch {
      // Not worth refusing to start; the next start tries again.
    }
  }

  const recovered = contents.filter(isCurrent);
  const changes = recovered.flatMap((content) => content.changes);
  for (const change of changes.toSorted((a, b) => a.at.localeCompare(b.at))) {
    const waiting = persistence.get(change.table, change.id);
    const stored = waiting
      ? waiting.value
      : change.table === 'documents'
        ? await getGateway().getDocument(change.id)
        : change.table === 'attachments'
          ? undefined
          : useEntities.getState()[change.table].get(change.id);
    const value = resolveChange(change, stored);
    if (isSame(value, stored ?? null)) continue;
    persistence.enqueue([{ ...change, value, base: stored ?? undefined } as UnsavedChange]);
    // Documents are loaded later, and then come from the queue.
    if (change.table !== 'documents' && change.table !== 'attachments') {
      const entities = new Map<Id, unknown>(useEntities.getState()[change.table]);
      if (value) entities.set(change.id, value);
      else entities.delete(change.id);
      useEntities.setState({ [change.table]: entities });
    }
  }
  // The old copies must stay until there is another one.
  if (persistence.secure()) journal.forget(recovered);
  else {
    const stop = onChangesSaved(() => {
      journal.forget(recovered);
      stop();
    });
  }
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

/** Replaces all data and restarts every tab. The current data can be brought back later. */
export const replaceWorkspace = (snapshot: WorkspaceSnapshot): Promise<void> =>
  exchangeWorkspace(() => getGateway().replaceAll(snapshot));

/** Goes back to the data from before the last replacement; the current data takes its place. */
export const bringBackPreviousWorkspace = (): Promise<void> =>
  exchangeWorkspace(() => getGateway().restorePrevious());

async function exchangeWorkspace(exchange: () => Promise<void>): Promise<void> {
  await persistence.pause();
  // If this tab dies half-way, the next start knows which data these changes belong to.
  persistence.secure();
  try {
    await exchange();
  } catch (error) {
    persistence.resume();
    throw error;
  }
  announceReplacement();
  await leaveReplacedWorkspace();
}

/** What this tab has not saved belongs to the data that was put aside. */
async function leaveReplacedWorkspace(): Promise<void> {
  await persistence.pause();
  try {
    await getGateway().amendPrevious(workspaceId, persistence.pending());
    persistence.discard();
  } catch {
    // The journal keeps them, together with the workspace they belong to.
    persistence.secure();
  }
  reload();
}

const reload = () => window.location.reload();
