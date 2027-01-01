import type { LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';
import type { ShownTableView } from './table-actions';

/** A way to show what is in a table view: as a table, or as cards. */
export interface LayoutKind {
  /** How a table view names it, as it is stored for ever. */
  id: string;
  /** “Cards”. */
  label: string;
  icon: LucideIcon;
  /** Fills the room below the head of the table view, and scrolls in it. */
  Content: ComponentType<{ view: ShownTableView }>;
}

/** Each is in a folder of its own here, and has a line. The first one is for a table view that names none, or one that only a later version of the app has. */
const LAYOUTS: readonly LayoutKind[] = [];

/** The only way to them. Undefined as long as there is none at all. */
export const layoutOf = (id: string | null): LayoutKind | undefined =>
  LAYOUTS.find((layout) => layout.id === id) ?? LAYOUTS[0];
