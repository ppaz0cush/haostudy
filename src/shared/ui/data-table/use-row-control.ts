import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { keyOf, SHORTCUTS } from '../../shortcuts';
import type { MenuEntry, PopupAnchor } from '../menu-types';
import { openMenu } from '../overlays';
import type { RowActions } from './DataTableRow';

export interface RowControlProps<T extends { id: string }> {
  onOpen: (row: T) => void;
  selection: ReadonlySet<string>;
  onSelectionChange: (selection: ReadonlySet<string>) => void;
  /** Actions for the row that was clicked. */
  getMenu?: (row: T, anchor: PopupAnchor) => MenuEntry[];
  /** Extra keys for the active row. `cell` finds the element an editor should attach to. */
  onRowKey?: (
    event: KeyboardEvent,
    row: T,
    cell: (columnId: string) => HTMLElement,
  ) => void;
}

interface RowControlOptions<T extends { id: string }> extends RowControlProps<T> {
  orderedIds: readonly string[];
  /** Makes this row the active one. */
  activate: (id: string) => void;
  /** Gives the keyboard to the table. */
  focus: () => void;
  cellOf: (id: string, columnId: string) => HTMLElement;
}

/** What a click and the keys do with a row. */
export function useRowControl<T extends { id: string }>({
  orderedIds,
  selection,
  onSelectionChange,
  onOpen,
  getMenu,
  onRowKey,
  activate,
  focus,
  cellOf,
}: RowControlOptions<T>) {
  const rangeAnchor = useRef<string | null>(null);

  const toggle = (id: string, range: boolean) => {
    const next = new Set(selection);
    const from = rangeAnchor.current ? orderedIds.indexOf(rangeAnchor.current) : -1;
    if (range && from >= 0) {
      const to = orderedIds.indexOf(id);
      for (const rowId of orderedIds.slice(Math.min(from, to), Math.max(from, to) + 1)) {
        next.add(rowId);
      }
    } else if (!next.delete(id)) {
      next.add(id);
    }
    rangeAnchor.current = id;
    onSelectionChange(next);
  };

  const showMenu = (row: T, anchor: PopupAnchor) => {
    if (getMenu) openMenu(anchor, getMenu(row, anchor));
  };

  const doWithRow: RowActions<T> = {
    select: (row, event) => toggle(row.id, 'shiftKey' in event && Boolean(event.shiftKey)),
    click: (row, event) => {
      if (event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey) return toggle(row.id, false);
      if (event.shiftKey) return toggle(row.id, true);
      activate(row.id);
      onOpen(row);
    },
    openMenu: (row, event) => {
      if (!getMenu) return;
      event.preventDefault();
      activate(row.id);
      // The menu gives the focus back to it, and the keys act on this row.
      focus();
      showMenu(row, { x: event.clientX, y: event.clientY });
    },
  };
  const latest = useRef(doWithRow);
  useLayoutEffect(() => {
    latest.current = doWithRow;
  });
  const [actions] = useState<RowActions<T>>(() => ({
    select: (...args) => latest.current.select(...args),
    click: (...args) => latest.current.click(...args),
    openMenu: (...args) => latest.current.openMenu(...args),
  }));

  return {
    actions,
    /** Selects another row as well, for Shift with an arrow key. */
    extendTo: (from: T | undefined, to: T) =>
      onSelectionChange(new Set([...selection, ...(from ? [from.id] : []), to.id])),
    /** The keys that do not move to another row. */
    onKey: (event: KeyboardEvent, active: T | undefined) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'a') {
        event.preventDefault();
        onSelectionChange(new Set(orderedIds));
      } else if (event.key === 'Escape' && selection.size > 0) {
        event.preventDefault();
        onSelectionChange(new Set());
      } else if (active) {
        if (event.key === 'Enter') {
          event.preventDefault();
          onOpen(active);
        } else if (keyOf(event.nativeEvent) === SHORTCUTS.tableSelect.keys) {
          event.preventDefault();
          toggle(active.id, false);
        } else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
          event.preventDefault();
          const rect = cellOf(active.id, '').getBoundingClientRect();
          showMenu(active, { x: rect.left + 24, y: rect.bottom });
        } else {
          onRowKey?.(event, active, (columnId) => cellOf(active.id, columnId));
        }
      }
    },
  };
}
