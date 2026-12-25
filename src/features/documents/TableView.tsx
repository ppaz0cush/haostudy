import { cellContent, type DocTable } from '@/domain';
import { alignment, colors } from './block-look';
import { InlineContent } from './InlineContent';

export function TableView({ table }: { table: DocTable }) {
  const { rows, columnWidths = [], headerRows = 0, headerCols = 0 } = table;
  return (
    <div className="doc-table">
      <table>
        <colgroup>
          {columnWidths.map((width, index) => (
            <col key={index} style={{ width: width ?? undefined }} />
          ))}
        </colgroup>
        <tbody>
          {rows.map(({ cells }, row) => (
            <tr key={row}>
              {cells.map((cell, column) => {
                const props = Array.isArray(cell) ? {} : (cell.props ?? {});
                const isColumnHeader = row < headerRows;
                const Cell = isColumnHeader || column < headerCols ? 'th' : 'td';
                return (
                  <Cell
                    key={column}
                    scope={Cell === 'td' ? undefined : isColumnHeader ? 'col' : 'row'}
                    colSpan={Number(props.colspan ?? 1)}
                    rowSpan={Number(props.rowspan ?? 1)}
                    style={{ ...colors(props), ...alignment(props) }}
                  >
                    <InlineContent content={cellContent(cell)} />
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
