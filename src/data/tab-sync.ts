import { COLLECTION_NAMES, type CollectionName } from '@/domain';
import { receiveDocument } from './documents';
import { applyEntityChanges, type EntityChange } from './entity-store';
import type { StorageChange } from './gateway/types';
import { mergeWithStored } from './merge';
import { onChangesSaved, persistence, type UnsavedChange } from './persistence';

type Message = { type: 'changes'; changes: StorageChange[] } | { type: 'replaced' };

const isCollection = (table: string): table is CollectionName =>
  (COLLECTION_NAMES as readonly string[]).includes(table);

let channel: BroadcastChannel | null = null;

/**
 * Keeps several tabs of the app consistent. Without this, a tab would later overwrite what
 * another one saved, because each tab holds the workspace in memory.
 */
export function startTabSync(onReplaced: () => void): () => void {
  channel = new BroadcastChannel('haostudy');
  channel.onmessage = ({ data }: MessageEvent<Message>) => {
    if (data.type === 'replaced') onReplaced();
    else applyRemoteChanges(data.changes);
  };
  const stopListening = onChangesSaved((changes) =>
    channel?.postMessage({
      type: 'changes',
      changes: changes.filter((change) => change.table !== 'attachments'),
    } satisfies Message),
  );
  return () => {
    stopListening();
    channel?.close();
    channel = null;
  };
}

export const announceReplacement = (): void =>
  channel?.postMessage({ type: 'replaced' } satisfies Message);

/** A record with unsaved changes in this tab is merged and saved again. */
export function applyRemoteChanges(changes: readonly StorageChange[]): void {
  const entityChanges: Pick<EntityChange, 'collection' | 'id' | 'after'>[] = [];
  for (const change of changes) {
    const local = persistence.get(change.table, change.id);
    if (change.table === 'documents') {
      if (!local) receiveDocument(change.id, change.value);
    } else if (isCollection(change.table)) {
      const merged = local && mergeWithStored(local, change.value);
      const value = merged ? merged.value : change.value;
      if (merged) {
        persistence.rebase({ ...local, value, base: change.value ?? undefined } as UnsavedChange);
      }
      entityChanges.push({
        collection: change.table,
        id: change.id,
        after: value ?? undefined,
      } as EntityChange);
    }
  }
  if (entityChanges.length > 0) applyEntityChanges(entityChanges);
}
