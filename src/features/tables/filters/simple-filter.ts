import type { LucideIcon } from 'lucide-react';

/** One simple filter of a table view: a button in the row, or an entry of the menu where the row has no room. */
export interface SimpleFilter {
  name: string;
  label: string;
  icon: LucideIcon;
  /** Says what it does while it is off. */
  title?: string;
  /** What is chosen. Empty when it is off. */
  summary: string;
  open: (anchor: HTMLElement) => void;
  clear: () => void;
  /** For a field that the user has made. */
  isOwn?: boolean;
}
