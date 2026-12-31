import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { keyOf, SHORTCUTS } from '../../shortcuts';
import type { MenuEntry, PopupAnchor } from '../menu-types';
import { openMenu } from '../overlays';
import type { RowActions } from './DataTableRow';

export interface RowControlProps<T extends { id: string }> {
  onOpen: (row: T) => void;
  selection: ReadonlySet<string>;
  onSelectionChange: (selection: ReadonlySet<string>) => void;
  /** Actions for the row that was clicked. `key` is the same as for `render` of a column. */
  getMenu?: (row: T, anchor: PopupAnchor, key: string) => MenuEntry[];
  /** Extra keys for the active row. `cell` finds the element an editor should attach to. */
  onRowKey?: (
    event: KeyboardEvent,
    row: T,
    cell: (columnId: string) => HTMLElement,
    key: string,
  ) => void;
}

interface RowControlOptions<T extends { id: string }> extends RowControlProps<T> {
  orderedIds: readonly string[];
  /** Makes the place with this key the active one. */
  activate: (key: string, row: T) => void;
  /** Gives the keyboard to the table. */
  focus: () => void;
  cellOf: (key: string, columnId: string) => HTMLElement;
}

/** What a click and the keys do with a row, whether it is drawn as a line or as a card. */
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

  const showMenu = (row: T, key: string, anchor: PopupAnchor) => {
    if (getMenu) openMenu(anchor, getMenu(row, anchor, key));
  };

  const doWithRow: RowActions<T> = {
    select: (row, event) => toggle(row.id, 'shiftKey' in event && Boolean(event.shiftKey)),
    click: (row, key, event) => {
      if (event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey) return toggle(row.id, false);
      if (event.shiftKey) return toggle(row.id, true);
      activate(key, row);
      onOpen(row);
    },
    openMenu: (row, key, event) => {
      if (!getMenu) return;
      event.preventDefault();
      activate(key, row);
      // The menu gives the focus back to it, and the keys act on this row.
      focus();
      showMenu(row, key, { x: event.clientX, y: event.clientY });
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
    onKey: (event: KeyboardEvent, active: { key: string; row: T } | null) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'a') {
        event.preventDefault();
        onSelectionChange(new Set(orderedIds));
      } else if (event.key === 'Escape' && selection.size > 0) {
        event.preventDefault();
        onSelectionChange(new Set());
      } else if (active) {
        const { key, row } = active;
        if (event.key === 'Enter') {
          event.preventDefault();
          onOpen(row);
        } else if (keyOf(event.nativeEvent) === SHORTCUTS.tableSelect.keys) {
          event.preventDefault();
          toggle(row.id, false);
        } else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
          event.preventDefault();
          const rect = cellOf(key, '').getBoundingClientRect();
          showMenu(row, key, { x: rect.left + 24, y: rect.bottom });
        } else {
          onRowKey?.(event, row, (columnId) => cellOf(key, columnId), key);
        }
      }
    },
  };
}
