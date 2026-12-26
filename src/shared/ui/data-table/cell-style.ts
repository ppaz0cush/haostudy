import type { CSSProperties } from 'react';
import type { TableLayout } from '@/domain';
import type { DataTableColumn } from './table-model';

const widthVariable = (id: string): string => `--col-${id}`;
const growVariable = (id: string): string => `--grow-${id}`;

/** Column widths are CSS variables on the grid, shared by the header and every row. */
export const cellStyle = <T>(column: DataTableColumn<T>): CSSProperties => ({
  flex: `var(${growVariable(column.id)}) 0 var(${widthVariable(column.id)})`,
  minWidth: column.minWidth ?? 48,
});

/** A width that the user has chosen is exact: a column that went on growing would not follow the pointer. */
export const widthVariables = <T>(
  columns: readonly DataTableColumn<T>[],
  chosen: TableLayout['columnWidths'],
): Record<string, string> =>
  Object.fromEntries(
    columns.flatMap(({ id, width, grow }) => [
      [widthVariable(id), `${chosen[id] ?? width}px`],
      [growVariable(id), grow && chosen[id] === undefined ? '1' : '0'],
    ]),
  );
