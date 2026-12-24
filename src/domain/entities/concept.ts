import type { Archivable, EditableTimestamps, Id, Priority } from './common';

/** From just noted down, through writing about it and learning it, to known well. */
export const CONCEPT_STATUSES = ['new', 'editing', 'learning', 'solid'] as const;
export type ConceptStatus = (typeof CONCEPT_STATUSES)[number];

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
  status: ConceptStatus;
  priority: Priority;
  references: readonly ExternalReference[];
  /** Null until the user first writes something. */
  documentId: Id | null;
}
