import type {
  StoredRecords,
  TableName,
  WireRecord,
  WireRecords,
  WorkspaceCollections,
} from '@/contract';
import type { Attachment } from '@/domain';

/** A record in the form in which the server stores it. Files need their checksum. */
export function toWire(
  table: TableName,
  record: StoredRecords[TableName],
  sha256?: string,
): WireRecord {
  if (table === 'documents') {
    const { blocks, ...document } = record as StoredRecords['documents'];
    return { ...repairText(document), blocks: JSON.stringify(blocks) };
  }
  if (table === 'drawings') {
    const { content, conflicts, ...drawing } = record as StoredRecords['drawings'];
    return {
      ...drawing,
      content: JSON.stringify(content),
      conflicts: JSON.stringify(conflicts),
      plainText: content.plainText.toWellFormed(),
    };
  }
  if (table === 'attachments') {
    const { blob: _, ...file } = record as StoredRecords['attachments'];
    return { ...repairText(file), sha256: sha256 ?? '' };
  }
  return repairText(record as WireRecord);
}

/** The opposite. A file comes without its content (`FileInfo`). */
export function fromWire(table: TableName, record: WireRecord): StoredRecords[TableName] {
  if (table === 'documents') {
    const { blocks, ...document } = record as WireRecords['documents'];
    return { ...document, blocks: JSON.parse(blocks) };
  }
  if (table === 'drawings') {
    const { content, conflicts, plainText: _, ...drawing } = record as WireRecords['drawings'];
    return { ...drawing, content: JSON.parse(content), conflicts: JSON.parse(conflicts) };
  }
  if (table === 'attachments') {
    const { sha256: _, ...file } = record as WireRecords['attachments'];
    return file as Attachment;
  }
  return record as WorkspaceCollections[keyof WorkspaceCollections][number];
}

/**
 * Text that was cut in the middle of an emoji has a half character at its end, which a database cannot
 * store. It would come back as something else, so it is replaced the same way here.
 */
export function repairText<T extends object>(record: T): T {
  // JSON writes half characters, and only those, as an escape sequence.
  if (!/\\ud[89a-f]/.test(JSON.stringify(record))) return record;
  const repair = (value: unknown): unknown => {
    if (typeof value === 'string') return value.toWellFormed();
    if (Array.isArray(value)) return value.map(repair);
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, repair(item)]));
  };
  return repair(record) as T;
}
