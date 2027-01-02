import { TableBehaviorExtension } from '@blocknote/core/extensions';
import { Fragment, Slice } from '@tiptap/pm/model';
import { expect, it } from 'vitest';
import { documentToPlainText, type DocBlock, type DocTable, type DocTableCell } from '@/domain';
import type { DocumentEditor } from './editor-schema';
import { openEditor, shown } from './testing';

const cell = (text: string, colspan: unknown = 1, rowspan: unknown = 1) =>
  ({
    type: 'tableCell',
    content: [{ type: 'text', text, styles: {} }],
    props: {
      colspan,
      rowspan,
      backgroundColor: 'default',
      textColor: 'default',
      textAlignment: 'left',
    },
  }) as DocTableCell;
const table = (
  rows: DocTableCell[][],
  headers: Pick<DocTable, 'headerRows' | 'headerCols'> = {},
): DocBlock[] => [
  {
    id: 'table',
    type: 'table',
    props: { textColor: 'default' },
    content: { type: 'tableContent', ...headers, rows: rows.map((cells) => ({ cells })) },
    children: [],
  },
];

it.each([
  ['reaches below the table', [[cell('A', 1, 3), cell('B')], [cell('C')]]],
  ['reaches into another', [[cell('A'), cell('B', 1, 2)], [cell('C', 2)]]],
  ['leaves a row too short', [[cell('A', 3)], [cell('B'), cell('C')]]],
  ['takes what is no number', [[cell('A', '2', 0), cell('B', null)], [cell('C')]]],
])('opens a table with a merged cell that %s, with all its words', (_, rows) => {
  const words = documentToPlainText(shown(openEditor(table(rows))));
  expect(words.match(/[A-C]/g)).toEqual(['A', 'B', 'C']);
});

/** Otherwise it looks as if the user had changed the table, and two computers keep it twice. */
it.each([
  [
    'header column with cells that are two columns wide',
    table(
      [
        [cell('A', 2), cell('B')],
        [cell('C', 2), cell('D')],
      ],
      { headerCols: 1 },
    ),
  ],
  [
    'header row with cells that are two rows high',
    table([[cell('A', 1, 2), cell('B', 1, 2)], [], [cell('C'), cell('D')]], { headerRows: 1 }),
  ],
  [
    'header row with one cell that is two rows high',
    table([[cell('A', 1, 2), cell('B')], [cell('C')]], { headerRows: 1 }),
  ],
])('reads a %s as it is stored', (_, stored) => {
  const [read] = shown(openEditor(stored));
  const { headerRows, headerCols } = read!.content as DocTable;
  const { headerRows: rows, headerCols: cols } = stored[0]!.content as DocTable;
  expect({ headerRows, headerCols }).toEqual({ headerRows: rows, headerCols: cols });
});

const headersIn = (editor: DocumentEditor): string[] => {
  const names: string[] = [];
  editor.prosemirrorState.doc.descendants((node) => {
    if (node.type.name === 'tableHeader') names.push(node.textContent || 'new');
  });
  return names;
};

it.each([
  ['row', { headerRows: 1 }, ['new', 'new']],
  ['row', { headerCols: 1 }, ['new', 'A', 'C']],
  ['row', { headerRows: 1, headerCols: 1 }, ['new', 'new', 'A', 'C']],
  ['column', { headerCols: 1 }, ['new', 'new']],
  ['column', { headerRows: 1, headerCols: 1 }, ['new', 'A', 'B', 'new']],
] as const)('a new first %s with %j has the headers that are stored', (axis, headers, expected) => {
  const stored = table(
    [
      [cell('A'), cell('B')],
      [cell('C'), cell('D')],
    ],
    headers,
  );
  (stored[0]!.content as DocTable).columnWidths = [100, 200];
  const editor = openEditor(stored);
  const target = { id: 'table', targetCell: { row: 0, col: 0 }, axis };
  editor.getExtension(TableBehaviorExtension)!.insertAtHandle({ ...target, side: 'before' });
  expect(headersIn(editor)).toEqual(expected);
  // As it is when it is opened the next time.
  expect(headersIn(openEditor(shown(editor)))).toEqual(expected);
  expect(shown(editor)[0]!.content).toMatchObject(headers);

  editor.undo();
  expect(headersIn(editor)).not.toContain('new');
});

it.each([
  ['row', 'before', [[cell('A'), cell('B')]], { headerRows: 1 }, ['new', 'new']],
  ['row', 'after', [[cell('A'), cell('B')]], { headerRows: 1 }, ['A', 'B']],
  ['column', 'before', [[cell('A')], [cell('B')]], { headerCols: 1 }, ['new', 'new']],
  ['column', 'after', [[cell('A')], [cell('B')]], { headerCols: 1 }, ['A', 'B']],
] as const)(
  'a second %s %s the only one is no header as well',
  (axis, side, rows, headers, expected) => {
    const editor = openEditor(table(rows as unknown as DocTableCell[][], headers));
    const target = { id: 'table', targetCell: { row: 0, col: 0 }, axis };
    editor.getExtension(TableBehaviorExtension)!.insertAtHandle({ ...target, side });
    expect(headersIn(editor)).toEqual(expected);
    expect(headersIn(openEditor(shown(editor)))).toEqual(expected);
  },
);

it('words that are dropped above the header become the header', () => {
  const editor = openEditor(
    table(
      [
        [cell('A'), cell('B')],
        [cell('C'), cell('D')],
      ],
      { headerRows: 1 },
    ),
  );
  editor.transact((tr) => {
    let top = 0;
    tr.doc.descendants((node, place) => {
      if (node.type.name === 'table') top = place + 1;
    });
    tr.replaceRange(top, top, new Slice(Fragment.from(editor.pmSchema.text('E')), 0, 0));
  });
  expect(headersIn(editor).toSorted()).toEqual(['E', 'new']);
  editor.undo();
  expect(headersIn(editor)).toEqual(['A', 'B']);
});

it('a header row is switched off', () => {
  const editor = openEditor(table([[cell('A')], [cell('C')]], { headerRows: 1 }));
  const { content } = editor.getBlock('table')!;
  editor.updateBlock('table', {
    content: { ...(content as DocTable), headerRows: undefined } as never,
  });
  expect(headersIn(editor)).toEqual([]);
});
