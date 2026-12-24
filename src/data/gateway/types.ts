import type { Attachment, CollectionName, Collections, Id, RichDocument } from '@/domain';

/** Everything that is stored: metadata collections plus content that is loaded on demand. */
export interface StoredRecords extends Collections {
  documents: RichDocument;
  attachments: Attachment;
}

export type TableName = keyof StoredRecords;

/** One record to write, or to delete when `value` is null. */
export type StorageChange = {
  [K in TableName]: { table: K; id: Id; value: StoredRecords[K] | null };
}[TableName];

export type WorkspaceCollections = { [K in CollectionName]: Collections[K][] };

export interface WorkspaceSnapshot {
  collections: WorkspaceCollections;
  documents: RichDocument[];
  attachments: Attachment[];
}

/**
 * The only thing that knows where data is stored. A REST implementation maps these calls to
 * endpoints; nothing above this interface has to change.
 */
export interface DataGateway {
  /** All metadata, or null when nothing was ever stored. */
  loadWorkspace(): Promise<WorkspaceCollections | null>;
  /** Writes all changes or none of them. */
  applyChanges(changes: readonly StorageChange[]): Promise<void>;
  getDocument(id: Id): Promise<RichDocument | undefined>;
  getAttachment(id: Id): Promise<Attachment | undefined>;
  /** The complete workspace including documents and files, for backups. */
  exportAll(): Promise<WorkspaceSnapshot>;
  /** Replaces everything that is stored. */
  replaceAll(snapshot: WorkspaceSnapshot): Promise<void>;
}
