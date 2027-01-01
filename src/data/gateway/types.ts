import type {
  ContentTable,
  FoundPage,
  KeptWorkspace,
  Leads,
  Mention,
  PlaceToLookAt,
  Position,
  RefusedRecord,
  Settings,
  StoredRecords,
  TableName,
  WorkspaceCollections,
  WorkspaceSnapshot,
} from '@/contract';
import type { Attachment, Id, IsoDateTime, Leading, SearchFilter } from '@/domain';
import type { ActivityGateway } from './activity';
import type { HistoryGateway } from './history';

/** One record as it should be, or is, stored; null when it is deleted. */
export type StorageChange = {
  [K in TableName]: { table: K; id: Id; value: StoredRecords[K] | null };
}[TableName];

/** A change with what the history has to know about it. */
export type SentChange = StorageChange & {
  /** Names a deletion. Everything with the same name is one entry in the trash, and comes back together. */
  step?: string | undefined;
  /** What this replaces becomes a version of its own, however soon this follows. */
  keepsVersion?: boolean | undefined;
  /**
   * How the record was right before the deletion that `step` names, if that was never stored. A record that was deleted goes
   * into the trash like this. One that only lost a link gets it back if the deletion does not happen after all.
   */
  last?: object | undefined;
};

/** A change that is not stored yet. */
export type UnsavedChange = SentChange & {
  /** When it was made, to decide between two edits of the same thing. */
  at: IsoDateTime;
  /** The record that was changed; undefined when the change created it. */
  base?: object | undefined;
  /**
   * The batches in which a version of this change was sent. When an answer gets lost, nobody here knows whether it
   * was stored. The server names the batch of everything it has, so the change is recognized then. An attempt that
   * follows without an answer uses the same name, because there can be hundreds of them while there is no connection.
   */
  sent?: readonly string[] | undefined;
  /** The value can be made again, so leaving the page without having saved it loses nothing. */
  isDerived?: boolean | undefined;
};

/** Something that was stored by somebody, maybe by this tab without knowing it. */
export interface RemoteChange {
  table: TableName;
  id: Id;
  /** The batch that wrote it, if that is known. */
  batch: string | null;
  /** Null when it was deleted. Missing for content, which has to be fetched if it is needed here. */
  value?: StorageChange['value'];
}
export type FoundChange = StorageChange & Pick<RemoteChange, 'batch'>;

/** A file without its content, which is loaded on its own. */
export type FileInfo = Omit<Attachment, 'blob'>;

/** Everything that is not in memory from the start. */
export interface LoadedRecords extends Pick<StoredRecords, ContentTable> {
  attachments: FileInfo;
}

/** Everything that has happened up to a position. */
export interface RemoteDelta {
  position: Position;
  changes: RemoteChange[];
}

export interface StoredWorkspace {
  /** Different after all data was replaced. */
  id: string;
  createdAt: IsoDateTime;
  /** Names where the data came from; null when it began here. */
  source: string | null;
  position: Position;
  /** Earlier states of the data, latest first. */
  kept: KeptWorkspace[];
  collections: WorkspaceCollections;
}

export interface Batch {
  id: string;
  workspaceId: string;
  /** What this tab knows. */
  since: Position;
  changes: readonly SentChange[];
  /** Edits that were overruled, for the history. */
  lost: readonly StorageChange[];
  /** Also save if all data was replaced since. */
  isLate?: boolean;
}

export type SaveResult =
  | { type: 'saved'; position: Position }
  /** Nothing was stored, because others have saved something. Null: everything has to be loaded again. */
  | { type: 'behind'; delta: RemoteDelta | null }
  /** Nothing was stored, because these records are not valid. */
  | { type: 'refused'; refused: readonly Pick<RefusedRecord, 'table' | 'id' | 'reason'>[] };

/** All data was replaced. Changes to the old data must not get into the new one. */
export class WorkspaceReplacedError extends Error {
  // The build shortens the names of classes, and the browser would report an error called "b7".
  override name = 'WorkspaceReplacedError';
  constructor() {
    super('All data was replaced');
  }
}

/** The app was updated on the server, and this page is still the old one. */
export class OutdatedAppError extends Error {
  override name = 'OutdatedAppError';
  constructor() {
    super('HaoStudy was updated. Reload this page to go on');
  }
}

/** Nobody is signed in, or the session has ended. */
export class SignedOutError extends Error {
  override name = 'SignedOutError';
  constructor() {
    super('You are signed out');
  }
}

/** The batch itself is the reason for the failure. Sending it again would fail again. */
export class UnsuitableBatchError extends Error {
  override name = 'UnsuitableBatchError';
}

/** The server is there, but could not do it. One of the changes may be too much for it. */
export class ServerFailureError extends Error {
  override name = 'ServerFailureError';
}

export interface ReplaceOptions {
  /** Names where the data comes from, to notice when the same is imported twice. */
  source?: string;
  /** From 0 to 1. */
  onProgress?: (done: number) => void;
}

/** Everything with its files, and the names of files that could not be read any more. */
export type CompleteSnapshot = WorkspaceSnapshot & { missingFiles: string[] };

/**
 * The only thing that knows where data is stored. Nothing above this interface would have to change for
 * another server.
 */
export interface DataGateway {
  /** All metadata, or null when there is no data at all yet. */
  loadWorkspace(): Promise<StoredWorkspace | null>;
  /** Stores all changes or none of them. */
  save(batch: Batch): Promise<SaveResult>;
  /** What others have stored since a position; null when everything has to be loaded again. */
  fetchChanges(workspaceId: string, since: Position): Promise<RemoteDelta | null>;
  /** Records as they are stored now, and by which batch. In any workspace. */
  findRecords(
    workspaceId: string,
    records: readonly { table: TableName; id: Id }[],
  ): Promise<FoundChange[]>;
  getContent<K extends ContentTable>(table: K, id: Id): Promise<StoredRecords[K] | undefined>;
  getFileInfo(id: Id): Promise<FileInfo | undefined>;
  getAll<K extends keyof LoadedRecords>(table: K): Promise<LoadedRecords[K][]>;
  getFile(id: Id): Promise<Blob | undefined>;
  /** The complete current workspace including documents and files, or a kept one. */
  exportAll(keptId?: string): Promise<CompleteSnapshot>;
  /** Replaces everything and returns the id of the new workspace. The old one is kept. */
  replaceAll(snapshot: WorkspaceSnapshot, options?: ReplaceOptions): Promise<string>;
  /** Exchanges the current workspace with a kept one. */
  bringBack(keptId: string): Promise<void>;
  deleteKept(keptId: string): Promise<void>;
  history: HistoryGateway;
  activity: ActivityGateway;
  /** Everything whose stored text links to a concept or question. Nothing when that is not stored itself. */
  findMentions(id: Id): Promise<Mention[]>;
  /** The stored texts and drawings that lead to any of these concepts, by what they belong to. */
  findLeading(conceptIds: readonly Id[]): Promise<Leading[]>;
  /** What the stored texts and drawings lead to: those that were stored since a position, or all of them. */
  readLeads(since: Position | null): Promise<Leads>;
  /** For each of these places the first block or node that leads to the concept, or null. */
  findParts(places: readonly PlaceToLookAt[]): Promise<(Id | null)[]>;
  /** Which of these texts have something besides drawings. */
  findWritten(documentIds: readonly Id[]): Promise<Id[]>;
  /** What is in use, fits the filter and has all of the words, but not all of them in its title. `query` as `LONGEST_QUERY` allows. */
  searchTexts(query: string, limit: number, filter: SearchFilter): Promise<FoundPage>;
  /** What the user has chosen. It does not belong to a workspace. */
  loadSettings(): Promise<Settings>;
  /** Changes the given settings, and returns all of them. */
  saveSettings(settings: Settings): Promise<Settings>;
}
