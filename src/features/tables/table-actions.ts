import type { ComponentType } from 'react';
import type { Id, TablePracticeOrder, Space } from '@/domain';
import { createRegistry } from '@/shared/lib/registry';

/** A table view that is on the screen, for whoever does something with it. */
export interface ShownTableView {
  /** Null for one that is a block on a page, which is no record. */
  id: Id | null;
  name: string;
  /** What is in it now: after its filter, in the order in which it is shown, and all of it, not only what was scrolled to. */
  conceptIds: readonly Id[];
  practiceOrder: TablePracticeOrder;
  /** The table view remembers it: in its record, or in the properties of the block. */
  setPracticeOrder: (order: TablePracticeOrder) => void;
}

/** Something that can be done with a whole table view, such as practicing it. */
export interface TableAction {
  id: string;
  /** A button, beside “+ New”. It can have a menu or a number, and can be nothing at all when there is nothing to do. */
  Button: ComponentType<{ view: ShownTableView }>;
  /** In Tech and Life, if nothing is said. */
  spaces?: readonly Space[];
}

/** For the head of a table view (`TableViewActions.tsx`). `src/app/plugged-in.ts` fills it. */
export const TABLE_ACTIONS = createRegistry<TableAction>();
