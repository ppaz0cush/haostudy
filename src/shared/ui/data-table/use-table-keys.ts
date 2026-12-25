import type { KeyboardEvent, RefObject } from 'react';
import { SHORTCUTS, useShortcut } from '../../shortcuts';
import type { DataTableHandle } from './DataTable';

/**
 * The arrow keys reach the table that a page is about from everywhere on it. The returned handler is for its filter text,
 * where they lead to the first match.
 */
export function useTableKeys(table: RefObject<DataTableHandle | null>, enabled = true) {
  useShortcut(SHORTCUTS.tableEnter.keys, () => table.current?.focusNext(), {
    enabled,
    outsidePanel: true,
  });
  return (event: KeyboardEvent) => {
    if (event.key !== 'ArrowDown' || event.nativeEvent.isComposing) return;
    if (!(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    table.current?.focusFirst();
  };
}
