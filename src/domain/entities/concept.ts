import type { Archivable, EditableTimestamps, Id, Priority, Status } from './common';

export interface ExternalReference {
  id: Id;
  title: string;
  url: string;
}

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
  references: readonly ExternalReference[];
  /** Null until the user first writes something. */
  documentId: Id | null;
}
