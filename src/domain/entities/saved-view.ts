import type { ConceptFilter } from '../queries/concept-filter';
import type { QuestionFilter } from '../queries/question-filter';
import type { Id, Timestamps } from './common';

/** How a table is presented, independent of what it filters. */
export interface TableLayout {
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

export type SavedView = ConceptView | QuestionView;
