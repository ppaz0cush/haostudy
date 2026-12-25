import type { Transaction } from '@tiptap/pm/state';
import { findContents, type Place } from './block-place';
import { replaceDifference } from './replace-difference';

/** A piece that was just removed, and where in the document it was. */
export interface LostPiece extends Place {
  /** The block above, if it was a nested one. */
  parentId: string | undefined;
  start: number;
  end: number;
}

/** A piece of the document before the transaction, which has removed it. */
export function takeLost(tr: Transaction, place: Place): LostPiece {
  const position = findContents(tr.before).get(place.blockId)!;
  const parentId = tr.before.resolve(position).node(-2).attrs.id as string | undefined;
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

/** Back to where it was, or to the end of the block that it was below. */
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
  let { depth } = $near;
  while ($near.node(depth).type.name !== 'blockGroup') depth--;
  tr.insert(depth === $near.depth ? $near.pos : $near.after(depth + 1), block);
}
