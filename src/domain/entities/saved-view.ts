import type { BoardFilter } from '../queries/board-filter';
import type { ConceptFilter } from '../queries/concept-filter';
import type { QuestionFilter } from '../queries/question-filter';
import type { Id, Timestamps } from './common';

export const DISPLAYS = ['table', 'board'] as const;
export type Display = (typeof DISPLAYS)[number];

/** How a table is presented, independent of what it filters. */
export interface TableLayout {
  /** As rows, or as cards in a column for each value of `groupBy`. */
  display: Display;
  sorting: { id: string; desc: boolean }[];
  hiddenColumns: string[];
  columnOrder: string[];
  columnWidths: Record<string, number>;
  groupBy: string | null;
}

interface SavedViewBase extends Timestamps {
  id: Id;
  name: string;
  layout: TableLayout;
  /** The subpages that it is a tab of. Empty: of the main page. */
  subpageIds: readonly Id[];
  order: number;
}

export interface ConceptView extends SavedViewBase {
  scope: 'concepts';
  filter: ConceptFilter;
}

export interface QuestionView extends SavedViewBase {
  scope: 'questions';
  filter: QuestionFilter;
}

export interface BoardView extends SavedViewBase {
  scope: 'boards';
  filter: BoardFilter;
}

export type SavedView = ConceptView | QuestionView | BoardView;
