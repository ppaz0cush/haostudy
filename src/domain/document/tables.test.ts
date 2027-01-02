import { describe, expect, it } from 'vitest';
import type { DocBlock, DocTable, DocTableCell } from '../entities/document';
import { inlineToText } from './inline-text';
import { cellContent } from './plain-text';
import { columnsOf, withFittingTables, withHeadersCountedOnce } from './tables';

/** “a:2x1 b”: the first cell takes two columns and one row. */
const table = (rows: readonly string[], more: Partial<DocTable> = {}): DocTable => ({
  type: 'tableContent',
  ...more,
  rows: rows.map((row) => ({
    cells: row.split(' ').flatMap((cell): DocTableCell | [] => {
      const [text = '', colspan, rowspan] = cell.split(/[:x]/);
      if (!text) return [];
      const props = { colspan: Number(colspan ?? 1), rowspan: Number(rowspan ?? 1) };
      return { type: 'tableCell', content: [{ type: 'text', text, styles: {} }], props };
    }),
  })),
});
const sketch = ({ rows }: DocTable): string[] =>
  rows.map(({ cells }) =>
    cells
      .map((cell) => {
        const { colspan = 1, rowspan = 1 } = Array.isArray(cell) ? {} : (cell.props ?? {});
        const span = colspan === 1 && rowspan === 1 ? '' : `:${colspan}x${rowspan}`;
        return (inlineToText(cellContent(cell)) || '-') + span;
      })
      .join(' '),
  );
const block = (content: DocTable, children: DocBlock[] = []): DocBlock => ({
  id: 'table',
  type: 'table',
  props: {},
  content,
  children,
});
const contentOf = ([first]: readonly DocBlock[]) => first!.content as DocTable;

it('knows in which column a cell begins', () => {
  expect(columnsOf(table(['a:2x1 b c:1x2', 'd e:1x2 ', 'f g']))).toEqual([
    [0, 2, 3],
    [0, 1],
    [0, 2],
  ]);
});

describe('merged cells that do not fit together', () => {
  it.each([
    ['reach below the table', ['a:1x9 b', 'c'], ['a:1x2 b', 'c']],
    ['reach into another cell', ['a b:1x2', 'c:2x1'], ['a b:1x2', 'c']],
    ['are wider than all others', ['a:100x1', 'b c'], ['a:2x1', 'b c']],
    ['leave a row too short', ['a b c', 'd:2x1'], ['a b c', 'd:2x1 -']],
    ['leave a place beside one from above', ['a b c:1x2', 'd'], ['a b c:1x2', 'd -']],
    ['take nothing, or a part', ['a:0x1 b:1.5x1', 'c d:1x-1'], ['a b', 'c d']],
  ])('%s', (_, written, fitting) => {
    const inList = { ...block(table(['x'])), type: 'bulletListItem', content: [] };
    const nested = [{ ...inList, children: [block(table(written))] }];
    expect(sketch(contentOf(withFittingTables([block(table(written))])))).toEqual(fitting);
    expect(sketch(contentOf(withFittingTables(nested)[0]!.children))).toEqual(fitting);
  });

  it('are the only ones that change', () => {
    const fitting = [block(table(['a:2x1 b', 'c:1x2 d e', 'f g'], { headerRows: 1 }))];
    expect(withFittingTables(fitting)).toBe(fitting);
  });
});

describe('the number of header rows and columns', () => {
  const counted = (rows: string[], headerRows?: number, headerCols?: number) => {
    const given = table(rows, { headerRows, headerCols });
    const next = contentOf(withHeadersCountedOnce([block(given)]));
    return [next.headerRows, next.headerCols];
  };

  it.each([
    ['a column of headers that are two columns wide', ['a:2x1 b', 'c:2x1 d'], [undefined, 2, 1]],
    ['a row of headers that are two rows high', ['a:1x2 b:1x2', '', 'c d'], [2, undefined, 1]],
    ['the only row', ['a:3x1 b'], [1, 4, 1]],
  ])('counts %s once', (_, rows, [headerRows, headerCols]) => {
    const [nextRows, nextCols] = counted(rows, headerRows, headerCols);
    expect(nextRows ?? nextCols).toBe(1);
  });

  it('stays when fewer would mean other cells', () => {
    // The first header reaches beside “c”, which is none.
    expect(counted(['a:1x2 b', 'c', 'd e'], undefined, 1)).toEqual([undefined, 1]);
    expect(counted(['a b', 'c d'], 1, 1)).toEqual([1, 1]);
  });
});
