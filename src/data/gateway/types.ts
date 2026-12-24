import type {
  Attachment,
  CollectionName,
  Collections,
  Drawing,
  Id,
  IsoDateTime,
  RichDocument,
} from '@/domain';

/** Everything that is stored: metadata collections plus content that is loaded on demand. */
export interface StoredRecords extends Collections {
  documents: RichDocument;
  drawings: Drawing;
  attachments: Attachment;
}

export type TableName = keyof StoredRecords;

/** Records that are only loaded when they are shown. Everything else is in memory. */
export const CONTENT_TABLES = ['documents', 'drawings'] as const satisfies readonly TableName[];
export type ContentTable = (typeof CONTENT_TABLES)[number];

export const isContentTable = (table: TableName): table is ContentTable =>
  (CONTENT_TABLES as readonly TableName[]).includes(table);

/** One record as it should be, or is, stored; null when it is deleted. */
export type StorageChange = {
  [K in TableName]: { table: K; id: Id; value: StoredRecords[K] | null };
}[TableName];

/** A change that is not stored yet. */
export type UnsavedChange = StorageChange & {
  /** When it was made, to recognize that something newer has been stored since. */
  at: IsoDateTime;
  /** The record that was changed; undefined when the change created it. */
  base?: object | undefined;
  /** Fingerprints of versions of this change that were sent before and may be stored already. */
  sent?: readonly string[] | undefined;
  /** The value can be made again, so leaving the page without having saved it loses nothing. */
  isDerived?: boolean | undefined;
};

export type WorkspaceCollections = { [K in CollectionName]: Collections[K][] };

export interface WorkspaceSnapshot {
  collections: WorkspaceCollections;
  documents: RichDocument[];
  drawings: Drawing[];
  attachments: Attachment[];
}

export interface StoredWorkspace {
  /** Different after all data was replaced. */
  id: string;
  /** Grows with every saved batch. */
  revision: number;
  /** When the previous workspace was replaced; null when there is nothing to go back to. */
  replacedAt: IsoDateTime | null;
  collections: WorkspaceCollections;
}

export interface SavedBatch {
  revision: number;
  /** The records as they are stored now, which includes changes made elsewhere. */
  changes: StorageChange[];
}

/** Another tab replaced all data. Changes to the old data must not get into the new one. */
export class WorkspaceReplacedError extends Error {
  constructor() {
    super('The workspace was replaced in another tab');
  }
}

/**
 * The only thing that knows where data is stored. A REST implementation maps these calls to
 * endpoints; nothing above this interface has to change.
 */
export interface DataGateway {
  /** All metadata, or null when nothing was ever stored. */
  loadWorkspace(): Promise<StoredWorkspace | null>;
  /** Stores the very first workspace, unless another tab was faster. */
  initialize(snapshot: WorkspaceSnapshot): Promise<void>;
  /**
   * Writes all changes or none of them. A record that was changed since the version a change is
   * based on is merged with `resolveChange`, in the same transaction.
   */
  applyChanges(changes: readonly UnsavedChange[]): Promise<SavedBatch>;
  getContent<K extends ContentTable>(table: K, id: Id): Promise<StoredRecords[K] | undefined>;
  getAttachment(id: Id): Promise<Attachment | undefined>;
  /** Every record of a table that is not part of `loadWorkspace`. */
  getAll<K extends ContentTable | 'attachments'>(table: K): Promise<StoredRecords[K][]>;
  /** The complete workspace including documents and files, for backups. */
  exportAll(): Promise<WorkspaceSnapshot>;
  /**
   * Replaces everything and returns the id of the new workspace. What was stored becomes the
   * previous workspace, in one step.
   */
  replaceAll(snapshot: WorkspaceSnapshot): Promise<string>;
  /** Exchanges the current and the previous workspace, in one step. Both keep their id. */
  restorePrevious(): Promise<string>;
  /**
   * Adds late changes to the previous workspace. Returns false, and stores nothing, when that is
   * not the workspace they were made in.
   */
  amendPrevious(workspaceId: string, changes: readonly UnsavedChange[]): Promise<boolean>;
}
