import { blockToNode } from '@blocknote/core';
import type { DocBlock } from '@/domain';
import { toEditor, type DocumentEditor } from './editor-schema';

type Transaction = Parameters<Parameters<DocumentEditor['transact']>[0]>[0];
type Node = ReturnType<typeof blockToNode>;

/**
 * Shows blocks that were changed somewhere else. The user has not written them here, so undo does
 * not take them back. Only what differs is replaced: the cursor and the undo steps belong to
 * positions in the document, and would be lost with the text around them.
 */
export function showOutsideChange(editor: DocumentEditor, blocks: readonly DocBlock[]): void {
  // A document cannot be without blocks, an empty one consists of an empty paragraph.
  const next = blocks.length > 0 ? toEditor(blocks) : [{ type: 'paragraph' } as const];
  const cursor = editor.isFocused() ? editor.getTextCursorPosition().block.id : null;
  editor.transact((tr) => {
    // Turning an address into a link is up to the one who writes it.
    tr.setMeta('addToHistory', false).setMeta('preventAutolink', true);
    replaceBlocks(
      tr,
      next.map((block) => blockToNode(block, editor.pmSchema)),
    );
  });
  if (!cursor || editor.getTextCursorPosition().block.id === cursor) return;
  // The block with the cursor was replaced as a whole.
  if (editor.getBlock(cursor)) editor.setTextCursorPosition(cursor, 'end');
}

function replaceBlocks(tr: Transaction, next: Node[]): void {
  const group = tr.doc.firstChild!;
  const starts = [1];
  group.forEach((node, offset) => starts.push(1 + offset + node.nodeSize));

  // From back to front, so that the positions of what comes before remain valid.
  let [end, nextEnd] = [group.childCount, next.length];
  for (const [index, nextIndex] of [...findCommonBlocks(group.children, next), [-1, -1]] as const) {
    const others = next.slice(nextIndex + 1, nextEnd);
    tr.replaceWith(starts[index + 1]!, starts[end]!, others);
    if (index >= 0) replaceDifference(tr, starts[index]!, group.child(index), next[nextIndex]!);
    [end, nextEnd] = [index, nextIndex];
  }

  const result = tr.doc.firstChild!;
  if (!result.eq(group.type.create(group.attrs, next))) {
    tr.replaceWith(1, 1 + result.content.size, next);
  }
}

interface Match {
  index: number;
  nextIndex: number;
  previous: Match | undefined;
}

/** Pairs the blocks that are in both lists and in the same order, starting with the last pair. */
function findCommonBlocks(blocks: readonly Node[], next: readonly Node[]): [number, number][] {
  const positions = new Map(blocks.map((node, index) => [node.attrs.id as string, index]));
  /** For each length, the chain of pairs that leaves the most blocks to continue with. */
  const chains: Match[] = [];
  next.forEach((node, nextIndex) => {
    const index = positions.get(node.attrs.id as string);
    if (index === undefined) return;
    const length = chains.findLastIndex((chain) => chain.index < index) + 1;
    chains[length] = { index, nextIndex, previous: chains[length - 1] };
  });
  const pairs: [number, number][] = [];
  for (let match = chains.at(-1); match; match = match.previous) {
    pairs.push([match.index, match.nextIndex]);
  }
  return pairs;
}

/** Replaces only the text that differs if the change is within one, otherwise the whole block. */
function replaceDifference(tr: Transaction, start: number, block: Node, next: Node): void {
  if (block.eq(next)) return;
  const from = block.content.findDiffStart(next.content);
  const to = block.content.findDiffEnd(next.content);
  if (from !== null && to) {
    // In "aa" → "aaa" the same letter is found from both sides.
    const overlap = Math.max(0, from - Math.min(to.a, to.b));
    const [end, nextEnd] = [to.a + overlap, to.b + overlap];
    const slice = next.slice(from, nextEnd);
    const isWithinOne = block.resolve(from).sameParent(block.resolve(end));
    if (isWithinOne && slice.openStart === 0 && slice.openEnd === 0) {
      tr.replace(start + 1 + from, start + 1 + end, slice);
      return;
    }
  }
  tr.replaceWith(start, start + block.nodeSize, next);
}
