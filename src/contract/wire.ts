import type { Attachment, Drawing, RichDocument } from '@/domain';
import type { StoredRecords, TableName } from './stored';

/**
 * Records as the app and the server send them to each other. The content of documents and drawings is JSON
 * within a string: the server passes it on without taking it apart, for which it has no time (10 ms per request).
 */
export interface WireRecords extends Omit<StoredRecords, 'documents' | 'drawings' | 'attachments'> {
  documents: Omit<RichDocument, 'blocks'> & { blocks: string };
  drawings: Omit<Drawing, 'content' | 'conflicts'> & {
    content: string;
    conflicts: string;
    /** For search. */
    plainText: string;
  };
  /** The content of a file travels on its own. Its checksum names it. */
  attachments: Omit<Attachment, 'blob'> & { sha256: string };
}

export type WireRecord = WireRecords[TableName];
