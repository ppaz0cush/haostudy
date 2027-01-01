import type { Archivable, EditableTimestamps, Id, IsoDateTime, Priority, Status } from './common';
import type { FieldValue } from './field';
import type { Rating } from './practice-result';

/**
 * A globally identifiable piece of knowledge. It exists independently of boards, and every
 * board, relationship and question refers to this one record.
 */
export interface Concept extends EditableTimestamps, Archivable {
  id: Id;
  title: string;
  description: string;
  topicIds: readonly Id[];
  /** The subpages of Knowledge that it was put on. It is always in Knowledge itself. */
  subpageIds: readonly Id[];
  status: Status;
  priority: Priority;
  /** Null until the user first writes something. */
  documentId: Id | null;
  /*
   * From here on, only in Tech and Life, which have neither `description`, `subpageIds` nor `archivedAt`.
   */
  /** A choice of the field `TYPE_FIELD_ID`. Null when its type was deleted. */
  typeId: Id | null;
  /** What the user did not remember when he practiced it. */
  missed: string;
  /** These three are the summary of its results, which is never set by hand: `summarizeResults` counts them again. */
  lastResult: Rating | null;
  practicedAt: IsoDateTime | null;
  practiceCount: number;
  /**
   * The fields that the user has made, by their ids. An empty one is not in it. A field or choice that was deleted still is, so that it comes back with its values: whoever
   * reads this leaves out what does not exist (`valueOf`).
   */
  values: Readonly<Record<Id, FieldValue>>;
}
