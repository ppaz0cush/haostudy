import type { Attachment, Id } from '@/domain';
import type { ContentTable, StoredRecords } from '@/contract';
import type { FileInfo, LoadedRecords } from './gateway/types';
import { getGateway, persistence } from './persistence';

function withoutContent(attachment: Attachment): FileInfo {
  const { blob: _, ...info } = attachment;
  return info;
}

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

/** All records of a table, including changes that are not saved yet. Files come without their content. */
export async function readAllContent<K extends keyof LoadedRecords>(
  table: K,
): Promise<LoadedRecords[K][]> {
  const stored = await getGateway().getAll(table);
  const records = new Map(stored.map((record) => [record.id, record]));
  for (const change of persistence.pending()) {
    if (change.table !== table) continue;
    if (!change.value) records.delete(change.id);
    else {
      const value = change.table === 'attachments' ? withoutContent(change.value) : change.value;
      records.set(change.id, value as LoadedRecords[K]);
    }
  }
  return [...records.values()];
}

/** What is known about a file, also when it is not saved yet. */
export async function findAttachment(id: Id): Promise<FileInfo | undefined> {
  const unsaved = persistence.get('attachments', id);
  if (!unsaved) return getGateway().getFileInfo(id);
  return unsaved.value ? withoutContent(unsaved.value as Attachment) : undefined;
}

/** The content of a file, also when it is not saved yet. */
export async function readAttachment(id: Id): Promise<Blob> {
  const unsaved = persistence.get('attachments', id);
  const file = unsaved
    ? (unsaved.value as Attachment | null)?.blob
    : await getGateway().getFile(id);
  if (!file) throw new Error('This file is no longer stored');
  return file;
}
