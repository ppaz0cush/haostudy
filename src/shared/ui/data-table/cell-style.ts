import type { CSSProperties } from 'react';
import type { DataTableColumn } from './table-model';

/** Column widths are CSS variables on the grid, shared by the header and every row. */
export const columnVariable = (id: string): string => `--col-${id}`;

export const cellStyle = <T>(column: DataTableColumn<T>): CSSProperties => ({
  flex: `${column.grow ? 1 : 0} 0 var(${columnVariable(column.id)})`,
  minWidth: column.minWidth ?? 48,
});
