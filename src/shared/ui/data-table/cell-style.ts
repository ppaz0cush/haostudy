import type { CSSProperties } from 'react';
import type { TableLayout } from '@/domain';
import type { DataTableColumn } from './table-model';

/**
 * Text of the user in a cell, with his line breaks. A line that is too long ends with “…”, and so does the last one shown. On a
 * card, which is narrow, it goes on in the next line instead.
 */
export const CELL_TEXT =
  'line-clamp-5 min-w-0 text-ellipsis whitespace-pre in-data-card:whitespace-pre-wrap in-data-card:wrap-anywhere';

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
