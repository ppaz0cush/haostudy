import { createExtension } from '@blocknote/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, type Transaction } from '@tiptap/pm/state';
import { columnIsHeader, rowIsHeader, TableMap, tableNodeTypes } from '@tiptap/pm/tables';
import { ReplaceStep } from '@tiptap/pm/transform';
import { isOutside } from './outside-text';

/** Where the table begins in which something is added. */
function findChanging(tr: Transaction): number | null {
  const index = tr.steps.findIndex((step) => step instanceof ReplaceStep);
  const step = tr.steps[index] as ReplaceStep | undefined;
  if (!step) return null;
  const $place = tr.docs[index]!.resolve(step.from);
  for (let depth = $place.depth; depth > 0; depth--) {
    if ($place.node(depth).type.name === 'table') return $place.before(depth);
  }
  return null;
}

function headersOf(table: Node) {
  const map = TableMap.get(table);
  let [rows, columns] = [0, 0];
  while (rows < map.height && rowIsHeader(map, table, rows)) rows++;
  while (columns < map.width && columnIsHeader(map, table, columns)) columns++;
  // A header row that is the only row makes a header of every column, and the other way around. That says nothing about the cells that are added.
  if (rows === 1 && map.height === 1) columns = 0;
  else if (columns === 1 && map.width === 1) rows = 0;
  return { rows, columns };
}

/** The editor gives the new cells their widths only after this. */
const isWhole = ({ problems }: TableMap): boolean =>
  !problems?.some(({ type }) => type !== 'colwidth mismatch');

/**
 * “Header row” is the first row, also when it is a new one. BlockNote makes an ordinary row of what is added above it: the header would stand in the second row, which cannot be stored, and would be
 * gone when the text is opened the next time. The same is true for a column that is added in front of the header column.
 */
export const keepHeadersFirst = createExtension({
  key: 'headersFirst',
  prosemirrorPlugins: [
    new Plugin({
      appendTransaction([last], _, { doc, schema, tr }) {
        // The editor completes a row that is too short in a step of its own, after the one that has added it.
        const added = (last?.getMeta('appendedTransaction') as Transaction | undefined) ?? last;
        if (!added || isOutside(added) || added.getMeta('history$')) return null;
        const at = findChanging(added);
        const before = at === null ? null : added.before.nodeAt(at);
        const table = at === null ? null : doc.nodeAt(at);
        if (before?.type.name !== 'table' || table?.type.name !== 'table') return null;
        const [map, larger] = [TableMap.get(before), TableMap.get(table)];
        // Nearly always, a letter was written in it.
        if (larger.height <= map.height && larger.width <= map.width) return null;
        if (!isWhole(larger)) return null;
        const { rows, columns } = headersOf(before);
        const now = headersOf(table);
        if (now.rows >= rows && now.columns >= columns) return null;
        const types = tableNodeTypes(schema);
        for (const offset of new Set(larger.map)) {
          const { top, left } = larger.findCell(offset);
          const type = top < rows || left < columns ? types.header_cell : types.cell;
          const cell = table.nodeAt(offset)!;
          if (cell.type !== type) tr.setNodeMarkup(at! + 1 + offset, type, cell.attrs);
        }
        return tr;
      },
    }),
  ],
});
