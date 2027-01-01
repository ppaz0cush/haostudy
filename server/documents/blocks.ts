import {
  BLOCK_KINDS,
  COLUMN,
  COLUMN_LIST,
  createId,
  fitsRule,
  isSameContent,
  propertiesOf,
  TEXT_STYLES,
  unknownContent,
  type DocBlock,
  type DocInline,
  type DocTableCell,
  type DocText,
} from '@/domain';
import { ApiError } from '../http/errors';
import type { SentBlock } from './schema';

type Fields = Record<string, unknown>;

/** `place` leads to the wrong part, such as "blocks.2.props.level". */
function refuse(place: string, problem: string): never {
  throw new ApiError('bad_request', `body.${place}: ${problem}`);
}

/** Also those that are nested below others. */
export function blocksById(
  blocks: readonly DocBlock[],
  found = new Map<string, DocBlock>(),
): Map<string, DocBlock> {
  for (const block of blocks) {
    found.set(block.id, block);
    blocksById(block.children, found);
  }
  return found;
}

/**
 * Turns blocks that somebody has sent into blocks that the app can edit. A block that is in the document already and was
 * sent back unchanged stays exactly as it is, even if nobody here knows what it is.
 */
export function acceptBlocks(
  sent: readonly SentBlock[],
  existing: ReadonlyMap<string, DocBlock> = new Map(),
  place = 'blocks',
): DocBlock[] {
  return sent.map((block, index): DocBlock => {
    const here = `${place}.${index}`;
    const before = existing.get(block.id ?? '');
    // Who leaves out what is nested in a block that is there keeps it.
    if (block.children || !before) requireColumnsFit(block, here);
    const children = acceptBlocks(block.children ?? [], existing, `${here}.children`);
    const isUnchanged =
      before && isSameContent({ ...block, children: [] }, { ...before, children: [] });
    return isUnchanged
      ? { ...before, children }
      : { ...acceptOwnPart(block, before, here), children };
  });
}

/** What does not fit would be taken apart without a word (`withFittingColumns`). */
function requireColumnsFit({ type, children = [] }: SentBlock, place: string): void {
  const inside = `${place}.children`;
  if (type === COLUMN_LIST && (children.length < 2 || children.some((it) => it.type !== COLUMN))) {
    refuse(
      inside,
      `"${COLUMN_LIST}" needs two or more blocks of the type "${COLUMN}", and no other`,
    );
  }
  if (type !== COLUMN) return;
  if (children.length === 0)
    refuse(inside, 'a column needs at least one block, such as a paragraph');
  if (hasColumns(children)) refuse(inside, 'there are no columns in columns');
}

const hasColumns = (blocks: readonly SentBlock[]): boolean =>
  blocks.some(({ type, children = [] }) => type === COLUMN_LIST || hasColumns(children));

function acceptOwnPart(
  { id, type, props = {}, content, ...others }: SentBlock,
  before: DocBlock | undefined,
  place: string,
): Omit<DocBlock, 'children'> {
  const unknownField = Object.keys(others).find((field) => field !== 'children');
  if (unknownField) {
    refuse(place, `a block has no "${unknownField}", only id, type, props, content and children`);
  }
  const kind = Object.hasOwn(BLOCK_KINDS, type) ? BLOCK_KINDS[type] : undefined;
  if (!kind) {
    const known = Object.keys(BLOCK_KINDS).join(', ');
    return refuse(
      place,
      before
        ? `the app does not know the kind "${type}", so this block can only stay as it is or be deleted`
        : `the app does not know the kind "${type}". Use one of ${known}`,
    );
  }
  const properties = propertiesOf(kind);
  for (const [name, value] of Object.entries(props)) {
    const rule = Object.hasOwn(properties, name) ? properties[name] : undefined;
    // Something that a newer version has added must not get in the way of correcting the text.
    if (!rule && before && before.props[name] === value) continue;
    if (!rule) {
      const known = Object.keys(properties).join(', ');
      refuse(`${place}.props`, `"${type}" has no "${name}". It has ${known}`);
    } else if (!fitsRule(value, rule)) {
      const needed = typeof rule === 'string' ? `a ${rule}` : `one of ${rule.join(', ')}`;
      refuse(`${place}.props.${name}`, `has to be ${needed}`);
    }
  }
  const own = { id: id ?? createId('blk'), type, props: props as DocBlock['props'] };
  const inside = `${place}.content`;
  if (kind.content === 'none') {
    if (content !== undefined) refuse(inside, `"${type}" has no content, only props`);
    return own;
  }
  if (kind.content === 'table') {
    const table = { ...own, props: {}, content: acceptTable(content, inside), children: [] };
    // The app would refuse to edit the whole text because of it.
    const unknown = unknownContent([table]);
    if (unknown.length > 0) refuse(inside, `a table has no "${unknown.join('", "')}"`);
    return { ...own, content: table.content };
  }
  const items = acceptInline(content ?? [], inside);
  const isPlain = items.every((item) => item.type === 'text' && isSameContent(item.styles, {}));
  if (kind.content === 'plain' && !isPlain) {
    refuse(
      inside,
      'code has no formatting, no links and no notes on its words. The whole block can have a note',
    );
  }
  return { ...own, content: items };
}

const asObject = (value: unknown, place: string): Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : refuse(place, 'has to be an object');

const asList = (value: unknown, place: string, of: string): unknown[] =>
  Array.isArray(value) ? value : refuse(place, `has to be a list of ${of}`);

function acceptInline(content: unknown, place: string): DocInline[] {
  return asList(content, place, '{"type":"text",…} and {"type":"link",…}').map((value, index) => {
    const here = `${place}.${index}`;
    const item = asObject(value, here);
    if (item.type !== 'link') return acceptText(item, here);
    if (typeof item.href !== 'string') refuse(`${here}.href`, 'has to be a text');
    const label = asList(item.content, `${here}.content`, '{"type":"text",…}').map((part, at) =>
      acceptText(asObject(part, `${here}.content.${at}`), `${here}.content.${at}`),
    );
    if (label.some(({ styles }) => styles.code)) refuse(here, 'code cannot be in a link');
    return { type: 'link', href: item.href, content: label };
  });
}

function acceptText({ type, text, styles = {}, ...others }: Fields, place: string): DocText {
  if (type !== 'text') refuse(`${place}.type`, 'has to be "text" or "link"');
  if (typeof text !== 'string') refuse(`${place}.text`, 'has to be a text');
  const unknownField = Object.keys(others).find((field) => field !== 'children');
  if (unknownField) refuse(place, `text has no "${unknownField}", only type, text and styles`);
  const chosen = asObject(styles, `${place}.styles`);
  for (const [name, value] of Object.entries(chosen)) {
    if (!(name in TEXT_STYLES)) {
      refuse(
        `${place}.styles`,
        `there is no "${name}", only ${Object.keys(TEXT_STYLES).join(', ')}`,
      );
    }
    const rule = TEXT_STYLES[name as keyof typeof TEXT_STYLES];
    if (!fitsRule(value, rule)) refuse(`${place}.styles.${name}`, `has to be a ${rule}`);
  }
  const { note: _, ...look } = chosen;
  if (look.code && Object.values(look).filter(Boolean).length > 1) {
    refuse(`${place}.styles`, 'code cannot have other formatting, only a note');
  }
  return { type: 'text', text, styles: chosen };
}

function acceptTable(content: unknown, place: string): DocBlock['content'] {
  const table = asObject(content, place);
  if (table.type !== 'tableContent') refuse(`${place}.type`, 'has to be "tableContent"');
  const rows = asList(table.rows, `${place}.rows`, '{"cells":[…]}').map((row, index) => {
    const here = `${place}.rows.${index}.cells`;
    const { cells } = asObject(row, `${place}.rows.${index}`);
    return {
      cells: asList(cells, here, 'cells').map((cell, at) =>
        Array.isArray(cell)
          ? acceptInline(cell, `${here}.${at}`)
          : acceptCell(asObject(cell, `${here}.${at}`), `${here}.${at}`),
      ),
    };
  });
  const width = rows[0]?.cells.length ?? 0;
  const hasMergedCells = rows.some(({ cells }) =>
    cells.some(
      (cell) =>
        !Array.isArray(cell) &&
        [cell.props?.colspan, cell.props?.rowspan].some((span) => Number(span ?? 1) > 1),
    ),
  );
  if (width === 0 || (!hasMergedCells && rows.some(({ cells }) => cells.length !== width))) {
    refuse(`${place}.rows`, 'a table needs at least one cell, and the same number in every row');
  }
  return { ...table, rows } as DocBlock['content'];
}

const acceptCell = (cell: Fields, place: string): DocTableCell => {
  if (cell.type !== 'tableCell') refuse(`${place}.type`, 'has to be "tableCell"');
  return {
    ...cell,
    type: 'tableCell' as const,
    content: acceptInline(cell.content, `${place}.content`),
  };
};
