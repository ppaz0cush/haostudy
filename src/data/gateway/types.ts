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

/** A complete workspace that was put aside, so that it can be brought back or downloaded. */
export interface KeptWorkspace {
  id: string;
  /** Which workspace it was. Null for data from before workspaces had an id. */
  workspaceId: string | null;
  /** All data was replaced, or a new version of the app was about to change how it is stored. */
  reason: 'replaced' | 'upgraded';
  at: IsoDateTime;
  /** It stays as it was. Bringing it back upgrades it. */
  schemaVersion: number;
  counts: { concepts: number; questions: number; boards: number };
}

export interface StoredWorkspace {
  /** Different after all data was replaced. */
  id: string;
  /** Grows with every saved batch. */
  revision: number;
  /** Earlier states of the data, latest first. */
  kept: KeptWorkspace[];
  collections: WorkspaceCollections;
}

export interface SavedBatch {
  revision: number;
  /** The records as they are stored now, which includes changes made elsewhere. */
  changes: StorageChange[];
}

/** Another tab replaced all data. Changes to the old data must not get into the new one. */
export class WorkspaceReplacedError extends Error {
  // The build shortens the names of classes, and the browser would report an error called "b7".
  override name = 'WorkspaceReplacedError';
  constructor() {
    super('The workspace was replaced in another tab');
  }
}

/** A newer version wrote the data. This one would damage it without anybody noticing. */
export class NewerDataError extends Error {
  override name = 'NewerDataError';
  constructor() {
    super('The data was last used with a newer version of HaoStudy');
  }
}

/** The data could not be brought into the form that this version needs, and stayed as it was. */
export class UpgradeError extends Error {
  override name = 'UpgradeError';
}

/**
 * The only thing that knows where data is stored. A REST implementation maps these calls to
 * endpoints; nothing above this interface has to change.
 */
export interface DataGateway {
  /**
   * All metadata, or null when nothing was ever stored. Fails with `NewerDataError` or `UpgradeError`
   * when this version of the app does not fit to the data.
   */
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
  /** Replaces everything and returns the id of the new workspace. The old one is kept, in one step. */
  replaceAll(snapshot: WorkspaceSnapshot): Promise<string>;
  /** Exchanges the current workspace with a kept one, in one step. Returns the id it has now. */
  bringBack(keptId: string): Promise<string>;
  /**
   * Stores late changes with the kept workspace they were made in, for when it is brought back.
   * Returns false, and stores nothing, when that workspace is not kept.
   */
  amendKept(workspaceId: string, changes: readonly UnsavedChange[]): Promise<boolean>;
  /** A kept workspace with all its files, for a backup. Not complete: without some late changes. */
  readKept(
    keptId: string,
  ): Promise<{ snapshot: WorkspaceSnapshot; schemaVersion: number; isComplete: boolean }>;
  deleteKept(keptId: string): Promise<void>;
  /** The files that kept workspaces refer to without having a copy of their own. */
  getKeptFileIds(): Promise<ReadonlySet<Id>>;
}
