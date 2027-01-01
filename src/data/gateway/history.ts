import type {
  ContentTable,
  ContentVersions,
  DrawingThen,
  EarlierState,
  OwnerlessList,
  PageChoice,
  PurgeRequest,
  StoredRecords,
  TrashPage,
} from '@/contract';
import type { CollectionName, Collections, Id, TrashedEntity } from '@/domain';

/** How a record was before somebody changed it, or an edit that was overruled. In the present data format. */
export type EarlierRecord<K extends CollectionName = CollectionName> = Omit<
  EarlierState,
  'value' | 'dataVersion'
> & { value: Collections[K] };

export interface RecordStates<K extends CollectionName = CollectionName> {
  /** Latest first. */
  states: EarlierRecord<K>[];
  next: number | null;
}

/** What was stored before, and what was deleted. Always about the current workspace. */
export interface HistoryGateway {
  readVersions(table: ContentTable, id: Id): Promise<ContentVersions>;
  /** Fails when the version is not kept any more. */
  readVersion<K extends ContentTable>(
    table: K,
    id: Id,
    revision: number,
  ): Promise<StoredRecords[K]>;
  /** How the drawings of a page were when it had this earlier text. */
  readDrawingsThen(documentId: Id, revision: number): Promise<DrawingThen[]>;
  /**
   * Gives the page of a concept an earlier text and earlier drawings, in one step of the server. `undo` takes it back, and is refused when somebody has changed the page since. Null when nothing
   * was replaced.
   */
  restorePage(conceptId: Id, choice: PageChoice): Promise<{ undo: PageChoice | null }>;
  /** Pass `next` of the page before as `before` to go on. */
  readHistory<K extends CollectionName>(
    collection: K,
    id: Id,
    before?: number,
  ): Promise<RecordStates<K>>;
  readTrash(after?: string): Promise<TrashPage>;
  /** In the present data format. Null when everything in it was restored or deleted for good. */
  readTrashEntry(step: string): Promise<TrashedEntity[] | null>;
  readOwnerless(): Promise<OwnerlessList>;
  /** Refused when the data was replaced since the user has looked at it. */
  deleteForGood(request: PurgeRequest): Promise<void>;
}
