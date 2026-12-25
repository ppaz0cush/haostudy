import { create } from 'zustand';
import { ensureFallbackRelationshipType, summarizeReviews, type Id } from '@/domain';
import {
  applyEntityChanges,
  createRecordingTx,
  replaceEntities,
  useEntities,
} from './entity-store';
import { isContentTable, type WorkspaceCollections, type WorkspaceSnapshot } from '@/contract';
import {
  type DataGateway,
  type KeptWorkspace,
  type StorageChange,
  type UnsavedChange,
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
/** Earlier states of the data, latest first. */
export const useKeptWorkspaces = create<{ kept: readonly KeptWorkspace[] }>()(() => ({ kept: [] }));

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
  useKeptWorkspaces.setState({ kept: stored.kept });
  showWorkspace(stored.collections);
  await recoverUnsavedChanges();
  const onReplaced = () => void leaveReplacedWorkspace();
  onWorkspaceReplaced(onReplaced);
  tabs.start({ workspaceId, loadedRevision: stored.revision, onReplaced });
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
      const { workspaceId: id, changes } = outdated;
      // Otherwise it stays, in case that data is brought back.
      if (await getGateway().amendKept(id, changes)) journal.forget([outdated]);
    } catch {
      // Not worth refusing to start; the next start tries again.
    }
  }

  const recovered = contents.filter(isCurrent);
  const changes = recovered.flatMap((content) => content.changes);
  const failed = new Set<UnsavedChange>();
  for (const change of changes.toSorted((a, b) => a.at.localeCompare(b.at))) {
    let stored: object | null | undefined;
    let value: UnsavedChange['value'];
    try {
      stored = await findCurrent(change);
      value = resolveChange(change, stored as never);
    } catch (error) {
      // It is damaged or cannot be read. Refusing to start would put everything else out of reach.
      console.warn(error);
      failed.add(change);
      continue;
    }
    if (isSame(value, stored ?? null)) continue;
    persistence.enqueue([{ ...change, value, base: stored ?? undefined } as UnsavedChange]);
    // Content is loaded later, and then comes from the queue.
    if (!isContentTable(change.table) && change.table !== 'attachments') {
      const entities = new Map<Id, unknown>(useEntities.getState()[change.table]);
      if (value) entities.set(change.id, value);
      else entities.delete(change.id);
      useEntities.setState({ [change.table]: entities });
    }
  }
  recountReviews(changes);
  // The old copies must stay until there is another one.
  const isStored = () => changes.every(({ table, id }) => !persistence.get(table, id));
  if (persistence.secure() || isStored()) journal.forget(recovered, failed);
  else {
    const stop = onChangesSaved(() => {
      if (!isStored()) return;
      journal.forget(recovered, failed);
      stop();
    });
  }
}

/** The record as this tab knows it while it starts. */
async function findCurrent({ table, id }: UnsavedChange): Promise<object | null | undefined> {
  const waiting = persistence.get(table, id);
  if (waiting) return waiting.value;
  if (isContentTable(table)) return getGateway().getContent(table, id);
  // Files are never part of a journal.
  return table === 'attachments' ? undefined : useEntities.getState()[table].get(id);
}

/** A review that had been stored before it was recovered must not count twice. */
function recountReviews(recovered: readonly UnsavedChange[]): void {
  const tx = createRecordingTx();
  for (const { table, id } of recovered) {
    try {
      if (table === 'questions') summarizeReviews(tx, id);
    } catch (error) {
      // A damaged review is no reason to refuse to start either.
      console.warn(error);
    }
  }
  const changes = tx.changes().filter(({ before, after }) => !isSame(before, after));
  applyEntityChanges(changes);
  persistence.enqueue(
    changes.map(
      ({ collection, id, before, after }) =>
        ({ table: collection, id, value: after ?? null, base: before }) as UnsavedChange,
    ),
  );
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

/** Goes back to an earlier state of the data; the current one is kept in its place. */
export const bringBackWorkspace = (keptId: string): Promise<void> =>
  exchangeWorkspace(() => getGateway().bringBack(keptId));

export async function deleteKeptWorkspace(keptId: string): Promise<void> {
  await getGateway().deleteKept(keptId);
  useKeptWorkspaces.setState(({ kept }) => ({ kept: kept.filter(({ id }) => id !== keptId) }));
}

async function exchangeWorkspace(exchange: () => Promise<string>): Promise<void> {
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

/** What this tab has not saved belongs to the data that was put aside. */
async function leaveReplacedWorkspace(): Promise<void> {
  await persistence.pause();
  try {
    if (await getGateway().amendKept(workspaceId, persistence.pending())) {
      persistence.discard();
    }
  } catch {
    // Treated like changes that belong nowhere at the moment.
  }
  // The journal keeps what is left, together with the workspace it belongs to.
  persistence.secure();
  reload();
}

const reload = () => window.location.reload();
