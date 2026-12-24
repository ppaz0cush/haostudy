import type { Archivable, EditableTimestamps, Id, Priority } from './common';

export const CONCEPT_STATUSES = ['not-started', 'learning', 'needs-review', 'solid'] as const;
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
