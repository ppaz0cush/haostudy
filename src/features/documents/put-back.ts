import { Fragment, type Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { COLUMN } from '@/domain';
import { findContents, holdsBlocks, type Place } from './block-place';
import { replaceDifference } from './replace-difference';

/** A piece that was just removed, and where in the document it was. */
export interface LostPiece extends Place {
  /** The block above, if it was a nested one, or the column that it was in. */
  parentId: string | undefined;
  start: number;
  end: number;
}

/** A piece of the block that was at this position before the transaction, which has removed it. */
export function takeLost(tr: Transaction, place: Place, position: number): LostPiece {
  const $block = tr.before.resolve(position);
  const around = $block.node(-1).type.name === COLUMN ? $block.node(-1) : $block.node(-2);
  const parentId = around.attrs.id as string | undefined;
  return moveLost(
    { ...place, parentId, start: position + place.from, end: position + place.to },
    tr,
  );
}

/** Follows the place while the document changes. */
export const moveLost = (lost: LostPiece, tr: Transaction): LostPiece => ({
  ...lost,
  start: tr.mapping.map(lost.start, 1),
  end: tr.mapping.map(lost.end, -1),
});

/** A block that undo has brought back by mistake, and where it is. */
export interface UnwantedBlock {
  blockId: string;
  position: number;
}

/**
 * Finds blocks that undo has brought back by mistake. Some are still there, because they were moved
 * elsewhere, too: the one that undo did not touch stays, since it is where it was put last and has
 * the latest text. Others were `removed` elsewhere, for example by joining lines.
 */
export function findUnwanted(tr: Transaction, removed: ReadonlySet<string>): UnwantedBlock[] {
  const before = listBlocks(tr.before);
  return [...listBlocks(tr.doc)].flatMap(([blockId, positions]) => {
    const all = positions.map((position) => ({ blockId, position }));
    const previous = before.get(blockId);
    if (!previous) return removed.has(blockId) ? all : [];
    // Documents from before December 2026 can contain an id twice. Both are blocks of their own.
    if (positions.length < 2 || previous.length > 1) return [];
    const { pos, deleted } = tr.mapping.mapResult(previous[0]!);
    if (deleted || !positions.includes(pos)) return [];
    return all.filter(({ position }) => position !== pos);
  });
}

function listBlocks(doc: Node): Map<string, number[]> {
  const blocks = new Map<string, number[]>();
  doc.descendants((node, position) => {
    if (node.type.name !== 'blockContainer') return holdsBlocks(node);
    const id = node.attrs.id as string;
    blocks.set(id, [...(blocks.get(id) ?? []), position]);
    return true;
  });
  return blocks;
}

/** Follows the blocks while the document changes, except for those that are gone. */
export const moveUnwanted = (blocks: readonly UnwantedBlock[], tr: Transaction): UnwantedBlock[] =>
  blocks.flatMap(({ blockId, position }) => {
    const { pos, deleted } = tr.mapping.mapResult(position);
    return deleted ? [] : [{ blockId, position: pos }];
  });

/** What is below them stays, unless it is unwanted, too. */
export function removeUnwanted(tr: Transaction, blocks: readonly UnwantedBlock[]): void {
  // From back to front, so that the blocks below come first.
  for (const { position } of blocks.toSorted((a, b) => b.position - a.position)) {
    const $start = tr.doc.resolve(position);
    const block = $start.nodeAfter!;
    const below = block.childCount > 1 ? block.lastChild!.content : Fragment.empty;
    const isOnly = $start.parent.childCount === 1;
    if (below.size > 0 || !isOnly) tr.replaceWith(position, position + block.nodeSize, below);
    // An empty line stays in a column, so that the others stay where they are.
    else if ($start.parent.type.name === COLUMN) {
      const { blockContainer, paragraph } = tr.doc.type.schema.nodes;
      const line = blockContainer!.create(null, paragraph!.create());
      tr.replaceWith(position, position + block.nodeSize, line);
    }
    // Neither a document nor a list of nested blocks can be empty.
    else if ($start.depth > 1) tr.delete($start.before(), $start.after());
  }
}

export function putBack(tr: Transaction, lost: LostPiece): void {
  const { blockId, content, from, to } = lost;
  const position = findContents(tr.doc).get(blockId);
  if (position === undefined) {
    insertBlock(tr, lost);
    return;
  }
  const current = tr.doc.nodeAt(position)!;
  if (current.eq(content)) return;
  const { start, end } = moveLost(lost, tr);
  const isInPlace = position < start && end < position + current.nodeSize;
  const text = from > 0 && isInPlace ? content.slice(from - 1, to - 1).content : null;
  if (text?.firstChild?.isInline && tr.doc.resolve(start).parent.inlineContent) {
    tr.replaceWith(start, Math.max(start, end), text);
  } else {
    replaceDifference(tr, position, current, content);
  }
}

/** From before the first block in the column to behind the last one. */
function findColumn(doc: Node, columnId: string | undefined): { from: number; to: number } | null {
  let found: { from: number; to: number } | null = null;
  doc.descendants((node, position) => {
    if (found) return false;
    if (node.type.name === COLUMN && node.attrs.id === columnId) {
      found = { from: position + 1, to: position + node.nodeSize - 1 };
    }
    return holdsBlocks(node);
  });
  return found;
}

/** Back to where it was, or to the end of the block that it was below, or of its column. */
function insertBlock(tr: Transaction, { blockId, content, parentId, start }: LostPiece): void {
  const { blockContainer, blockGroup } = tr.doc.type.schema.nodes;
  const block = blockContainer!.create({ id: blockId }, content);
  const parentContent = parentId && findContents(tr.doc).get(parentId);
  let $near = tr.doc.resolve(tr.mapping.map(start));
  if (parentContent) {
    const $parent = tr.doc.resolve(parentContent);
    if ($parent.parent.childCount === 1) {
      tr.insert($parent.end(), blockGroup!.create(null, block));
      return;
    }
    if ($near.pos < $parent.start() || $near.pos > $parent.end()) {
      $near = tr.doc.resolve($parent.end() - 1);
    }
  }
  const column = findColumn(tr.doc, parentId);
  if (column && ($near.pos < column.from || $near.pos > column.to)) {
    $near = tr.doc.resolve(column.to);
  }
  let { depth } = $near;
  while (!['blockGroup', COLUMN].includes($near.node(depth).type.name)) depth--;
  tr.insert(depth === $near.depth ? $near.pos : $near.after(depth + 1), block);
}
