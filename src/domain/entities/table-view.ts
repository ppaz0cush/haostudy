import type { TableFilter } from '../queries/table-filter';
import type { Id, Timestamps } from './common';
import type { Concept } from './concept';

/** How a table view is practiced: everything mixed without what was just practiced, or the weakest topics first. */
export const TABLE_PRACTICE_ORDERS = ['random', 'weak'] as const;
export type TablePracticeOrder = (typeof TABLE_PRACTICE_ORDERS)[number];

/** How a table view looks, apart from its columns. */
export interface TableViewLayout {
  /** By the first one, and among equal ones by the next. */
  sorting: readonly { id: string; desc: boolean }[];
  columnWidths: Readonly<Record<string, number>>;
}

/** What a new concept has from the beginning. */
export type ConceptDefaults = Partial<
  Pick<Concept, 'typeId' | 'topicIds' | 'status' | 'priority' | 'values'>
>;

/** A list of concepts, as a tab in a folder. It contains none: its filter says which. */
export interface TableView extends Timestamps {
  id: Id;
  folderId: Id;
  name: string;
  filter: TableFilter;
  /** The columns that are shown, from left to right. So a new field appears nowhere by itself. */
  columns: readonly string[];
  layout: TableViewLayout;
  /** For concepts that are made in it, where its filter asks for nothing else (`givenInTable`). */
  defaults: ConceptDefaults;
  practiceOrder: TablePracticeOrder;
  /** Among those in the same folder. */
  order: number;
}
