import type { Id, Timestamps } from './common';

/** The records that are listed on pages: those of Knowledge, Questions and Boards. */
export const SUBPAGE_SCOPES = ['concepts', 'questions', 'boards'] as const;
export type SubpageScope = (typeof SUBPAGE_SCOPES)[number];

/**
 * A page that the user has put into Knowledge, Questions or Boards, such as Java, or into another one of these, such as
 * Concurrency. The app calls it a page. What is on it was put there by hand (`subpageIds` of a concept, question or
 * board), and it has views of its own (`SavedView.subpageIds`).
 */
export interface Subpage extends Timestamps {
  id: Id;
  /** Which of the main pages it is in, and so what it lists. It never changes. */
  scope: SubpageScope;
  /** The subpage that it is in, which is itself in none: there are two levels. Null when it is directly in the main page. */
  parentId: Id | null;
  name: string;
  /** Among those in the same place. */
  order: number;
}
