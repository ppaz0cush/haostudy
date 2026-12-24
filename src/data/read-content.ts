import type { Attachment, Id } from '@/domain';
import type { ContentTable, StoredRecords } from './gateway/types';
import { getGateway, persistence } from './persistence';

/**
 * Reads content without showing it. The cache in `content-cache.ts` is only for what is on
 * screen: reading everything through it would push the open document out.
 */
export async function readContent<K extends ContentTable>(
  table: K,
  id: Id,
): Promise<StoredRecords[K] | undefined> {
  const unsaved = persistence.get(table, id);
  if (unsaved) return (unsaved.value as StoredRecords[K] | null) ?? undefined;
  return getGateway().getContent(table, id);
}

/** All records of a table, including changes that are not saved yet. */
export async function readAllContent<K extends ContentTable | 'attachments'>(
  table: K,
): Promise<StoredRecords[K][]> {
  const stored = await getGateway().getAll(table);
  const records = new Map(stored.map((record) => [record.id, record]));
  for (const change of persistence.pending()) {
    if (change.table !== table) continue;
    if (change.value) records.set(change.id, change.value as StoredRecords[K]);
    else records.delete(change.id);
  }
  return [...records.values()];
}

/** A stored file, also when it is not saved yet. */
export async function findAttachment(id: Id): Promise<Attachment | undefined> {
  const unsaved = persistence.get('attachments', id);
  if (unsaved) return (unsaved.value as Attachment | null) ?? undefined;
  return getGateway().getAttachment(id);
}
