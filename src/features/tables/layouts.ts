import type { LucideIcon } from 'lucide-react';
import type { ComponentType, ReactNode, Ref } from 'react';
import type { Concept, Id, TableContext } from '@/domain';
import type { NewConceptGiven } from '@/features/concepts';
import type { DataTableHandle } from '@/shared/ui/data-table';
import type { OpenTableView } from './open-view';
import { TABLE } from './table';

export interface LayoutProps {
  /** Lets the filters give the keyboard to what is shown. */
  handle: Ref<DataTableHandle>;
  /** With its columns, its sorting, and `change` for both. */
  view: OpenTableView;
  /** What is in it now: after its filter, in its order. */
  concepts: readonly Concept[];
  context: TableContext;
  selection: ReadonlySet<Id>;
  onSelectionChange: (selection: ReadonlySet<Id>) => void;
  /** What a concept gets that is made here. */
  given: NewConceptGiven;
  /** What to show while there is no concept. */
  empty: ReactNode;
}

/** A way to show what is in a table view: as a table, or as cards. */
export interface LayoutKind {
  /** How a table view names it, as it is stored for ever. */
  id: string;
  /** “Cards”. */
  label: string;
  icon: LucideIcon;
  /** Fills the room below the filters, and scrolls in it. It starts anew for each table view. */
  Content: ComponentType<LayoutProps>;
}

/** Each is in a folder of its own here, and has a line. The first one is for a table view that names one that only a later version of the app has. */
const LAYOUTS: readonly [LayoutKind, ...LayoutKind[]] = [TABLE];

/** The only way to them. */
export const layoutOf = (id: string): LayoutKind =>
  LAYOUTS.find((layout) => layout.id === id) ?? LAYOUTS[0];
