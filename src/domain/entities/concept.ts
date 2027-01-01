import type { EditableTimestamps, Id, IsoDateTime, Priority, Status } from './common';
import type { FieldValue } from './field';
import type { Rating } from './practice-result';

/** One thing to learn or practice. It exists once, and every line, link and drawing refers to this one record. */
export interface Concept extends EditableTimestamps {
  id: Id;
  title: string;
  /** What it is called as well, such as “K8s”. Each is one line, and no other concept is called like that. */
  otherNames: readonly string[];
  /** A choice of the field `TYPE_FIELD_ID`. Null when its type was deleted. */
  typeId: Id | null;
  /** Only the nearest ones: a concept about Redis is about everything above Redis as well. */
  topicIds: readonly Id[];
  status: Status;
  priority: Priority;
  /** Its page. Null until something is written on it. */
  documentId: Id | null;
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
