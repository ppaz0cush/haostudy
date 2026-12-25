import type {
  ContentTable,
  ContentVersions,
  EarlierState,
  OwnerlessList,
  PurgeRequest,
  StoredRecords,
  TrashedRecord,
  TrashPage,
} from '@/contract';
import type { CollectionName, Collections, Id } from '@/domain';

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

/** What an entry of the trash consists of, in the present data format. */
export type DeletedRecord = {
  [K in CollectionName]: Pick<TrashedRecord, 'id' | 'kind'> & { table: K; value: Collections[K] };
}[CollectionName];

/** What was stored before, and what was deleted. Always about the current workspace. */
export interface HistoryGateway {
  readVersions(table: ContentTable, id: Id): Promise<ContentVersions>;
  /** Fails when the version is not kept any more. */
  readVersion<K extends ContentTable>(
    table: K,
    id: Id,
    revision: number,
  ): Promise<StoredRecords[K]>;
  /** Pass `next` of the page before as `before` to go on. */
  readHistory<K extends CollectionName>(
    collection: K,
    id: Id,
    before?: number,
  ): Promise<RecordStates<K>>;
  readTrash(after?: string): Promise<TrashPage>;
  /** Null when everything in it was restored or deleted for good. */
  readTrashEntry(step: string): Promise<DeletedRecord[] | null>;
  readOwnerless(): Promise<OwnerlessList>;
  /** Refused when the data was replaced since the user has looked at it. */
  deleteForGood(request: PurgeRequest): Promise<void>;
}
