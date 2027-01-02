import type { DocBlock, DocTable } from '../entities/document';
import { isSame } from '../same';
import { cellContent, isTable } from './plain-text';

type Cell = DocTable['rows'][number]['cells'][number];

/** Where a cell stands, and how many columns and rows it takes. */
interface Place {
  column: number;
  colspan: number;
  rowspan: number;
}

/** As much as HTML allows. */
const WIDEST = 1000;

/** What a program has written can be anything. */
function spanOf(cell: Cell, name: 'colspan' | 'rowspan'): number {
  const span = Array.isArray(cell) ? 1 : Number(cell.props?.[name] ?? 1);
  return Number.isInteger(span) && span > 0 ? Math.min(span, WIDEST) : 1;
}

/** No cell reaches below the table or into another one: then it takes only what is free. */
function placesIn({ rows }: DocTable): Place[][] {
  /** For each column, the first row into which no cell from above reaches. */
  const freeFrom: number[] = [];
  return rows.map(({ cells }, row) => {
    const isFree = (column: number) => (freeFrom[column] ?? 0) <= row;
    let next = 0;
    return cells.map((cell) => {
      while (!isFree(next)) next++;
      const column = next;
      const rowspan = Math.min(spanOf(cell, 'rowspan'), rows.length - row);
      const end = column + spanOf(cell, 'colspan');
      while (next < end && isFree(next)) freeFrom[next++] = row + rowspan;
      return { column, colspan: next - column, rowspan };
    });
  });
}

/** For each cell, the column in which it begins. That is not its place in the row when a merged cell is left of it or reaches into the row from above. */
export const columnsOf = (table: DocTable): number[][] =>
  placesIn(table).map((row) => row.map(({ column }) => column));

/**
 * Repairs tables whose merged cells do not fit together: a cell that reaches too far gets smaller, and a row that is too short gets empty cells. The editor does not open a text with them, and programs
 * can write them. No words are lost, and what fits stays the same object.
 */
export const withFittingTables = (blocks: readonly DocBlock[]): readonly DocBlock[] =>
  mapTables(blocks, fit);

function fit(table: DocTable): DocTable {
  const places = placesIn(table);
  const hasRightSpans = table.rows.every(({ cells }, row) =>
    cells.every((cell, at) => isAt(cell, places[row]![at]!)),
  );
  if (hasRightSpans && new Set(columnsTaken(places)).size < 2) return table;
  // Programs like to write 100 for “as wide as the table”. That makes no columns in which nothing begins.
  const width = Math.max(...places.flat().map(({ column }) => column)) + 1;
  const fitting = places.map((cells) =>
    cells.map((place) => ({ ...place, colspan: Math.min(place.colspan, width - place.column) })),
  );
  const taken = columnsTaken(fitting);
  const rows = table.rows.map((row, index) => ({
    ...row,
    cells: [
      ...row.cells.map((cell, at) => putAt(cell, fitting[index]![at]!)),
      ...Array.from({ length: width - taken[index]! }, (): Cell => []),
    ],
  }));
  return { ...table, rows };
}

/** For each row, in how many columns there is something, also from above. */
function columnsTaken(places: readonly Place[][]): number[] {
  const taken = places.map(() => 0);
  places.forEach((cells, row) => {
    for (const { colspan, rowspan } of cells) {
      for (let below = 0; below < rowspan; below++) taken[row + below]! += colspan;
    }
  });
  return taken;
}

function isAt(cell: Cell, { colspan, rowspan }: Place): boolean {
  const { colspan: wide = 1, rowspan: high = 1 } = Array.isArray(cell) ? {} : (cell.props ?? {});
  return wide === colspan && high === rowspan;
}

function putAt(cell: Cell, place: Place): Cell {
  if (isAt(cell, place)) return cell;
  const { colspan, rowspan } = place;
  const props = Array.isArray(cell) ? {} : cell.props;
  return { type: 'tableCell', content: cellContent(cell), props: { ...props, colspan, rowspan } };
}

/**
 * The editor counts a merged header for each column and row that it takes: “1 header column” comes back as 2 when its cells are two columns wide. That would be a change that nobody has made, and two
 * computers would keep the table twice. So each header counts once, as in everything that is stored, unless that would mean other cells.
 */
export const withHeadersCountedOnce = (blocks: readonly DocBlock[]): readonly DocBlock[] =>
  mapTables(blocks, countHeadersOnce);

function countHeadersOnce(table: DocTable): DocTable {
  const { headerRows = 0, headerCols = 0 } = table;
  if (headerRows + headerCols === 0) return table;
  const columns = columnsOf(table);
  const headersWith = (rows: number, cols: number) =>
    columns.map((cells, row) => cells.map((column) => row < rows || column < cols));
  const headers = headersWith(headerRows, headerCols);
  // Nothing begins in a row that is taken by the cells above it.
  const written = headers.filter((cells) => cells.length > 0);
  const rows = written.filter((cells) => cells.every(Boolean)).length;
  const cols = (written[0] ?? []).filter((_, at) => written.every((cells) => cells[at])).length;
  if (rows === headerRows && cols === headerCols) return table;
  if (!isSame(headersWith(rows, cols), headers)) return table;
  return { ...table, headerRows: rows || undefined, headerCols: cols || undefined };
}

/** What `change` leaves as it is stays the same object, and so does everything around it. */
function mapTables(
  blocks: readonly DocBlock[],
  change: (table: DocTable) => DocTable,
): readonly DocBlock[] {
  const next = blocks.map((block) => {
    const content = isTable(block.content) ? change(block.content) : block.content;
    const children = mapTables(block.children, change);
    if (content === block.content && children === block.children) return block;
    return { ...block, ...(content && { content }), children: [...children] };
  });
  return next.every((block, index) => block === blocks[index]) ? blocks : next;
}
